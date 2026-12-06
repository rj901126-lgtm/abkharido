import crypto from 'crypto';

/**
 * Server-only Cashfree Payment Gateway Configuration & Helper
 */
export function getCashfreeConfig() {
  const appId = process.env.CASHFREE_APP_ID || process.env.NEXT_PUBLIC_CASHFREE_APP_ID || '';
  const secretKey = process.env.CASHFREE_SECRET_KEY || '';
  const webhookSecret = process.env.CASHFREE_WEBHOOK_SECRET || secretKey;
  const env = (process.env.CASHFREE_ENV || (process.env.NODE_ENV === 'production' && process.env.CASHFREE_PROD === 'true' ? 'production' : 'sandbox')).toLowerCase();
  const apiVersion = process.env.CASHFREE_API_VERSION || '2023-08-01';

  const baseUrl = env === 'production' 
    ? 'https://api.cashfree.com/pg' 
    : 'https://sandbox.cashfree.com/pg';

  return {
    appId,
    secretKey,
    webhookSecret,
    env,
    apiVersion,
    baseUrl,
    isConfigured: Boolean(appId && secretKey)
  };
}

/**
 * Create a new Order in Cashfree Payment Gateway
 */
export async function createCashfreePgOrder({ orderId, orderAmount, customer, returnUrl, notifyUrl }) {
  const config = getCashfreeConfig();

  if (!config.isConfigured) throw new Error('Cashfree Gateway credentials missing.');

  if (!Number.isFinite(Number(orderAmount)) || Number(orderAmount) <= 0 || typeof orderId !== 'string') throw new Error('Invalid gateway order');
  const payload = {
    order_id: orderId,
    order_amount: Number(orderAmount.toFixed(2)),
    order_currency: 'INR',
    customer_details: {
      customer_id: customer.id ? String(customer.id).replace(/[^a-zA-Z0-9_-]/g, '') : `cust_${Date.now()}`,
      customer_phone: customer.phone ? customer.phone.replace(/\D/g, '').slice(-10) : '9999999999',
      customer_email: customer.email || 'care@abkharido.com',
      customer_name: customer.name || 'Valued Customer'
    },
    order_meta: {
      return_url: returnUrl,
      notify_url: notifyUrl
    }
  };

  const response = await fetch(`${config.baseUrl}/orders`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-client-id': config.appId,
      'x-client-secret': config.secretKey,
      'x-api-version': config.apiVersion
    },
    body: JSON.stringify(payload)
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    console.error('[Cashfree Order Creation Error]:', response.status, data);
    throw new Error(data.message || data.error || 'Failed to create order on Cashfree Gateway');
  }

  if (data.order_id !== orderId || typeof data.payment_session_id !== 'string' || !data.payment_session_id) throw new Error('Invalid gateway session response');
  return {
    orderId: data.order_id,
    paymentSessionId: data.payment_session_id,
    cfOrderId: data.cf_order_id,
    simulated: false
  };
}

/**
 * Fetch Order Status directly from Cashfree API
 */
export async function getCashfreeOrderStatus(orderId) {
  const config = getCashfreeConfig();

  if (!config.isConfigured) throw new Error('Cashfree Gateway credentials missing.');

  const response = await fetch(`${config.baseUrl}/orders/${encodeURIComponent(orderId)}`, {
    method: 'GET',
    headers: {
      'x-client-id': config.appId,
      'x-client-secret': config.secretKey,
      'x-api-version': config.apiVersion
    }
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    console.error('[Cashfree Order Fetch Error]:', response.status, data);
    throw new Error(data.message || 'Failed to fetch order status from Cashfree');
  }

  return data;
}

/**
 * Verify Webhook Signature using HMAC-SHA256
 */
export function verifyCashfreeWebhookSignature({ rawBody, timestamp, signature }) {
  const config = getCashfreeConfig();
  const secret = config.webhookSecret || config.secretKey;

  if (!secret) return false;
  if (!timestamp || !signature || !rawBody) return false;

  // Timestamp freshness check: reject if older than 5 minutes
  const currentTime = Math.floor(Date.now() / 1000);
  const rawTime = Number(timestamp);
  const webhookTime = rawTime > 1e12 ? rawTime / 1000 : rawTime;
  if (!Number.isFinite(webhookTime) || Math.abs(currentTime - webhookTime) > 300) {
    console.warn('[SECURITY] Cashfree Webhook timestamp skew exceeded 300s');
    return false;
  }

  try {
    const payload = `${timestamp}${rawBody}`;
    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(payload)
      .digest('base64');

    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expectedSignature);
    if (sigBuf.length !== expBuf.length) return false;

    return crypto.timingSafeEqual(sigBuf, expBuf);
  } catch (err) {
    console.error('[Cashfree Webhook Signature Verification Error]:', err);
    return false;
  }
}

/**
 * Initiate an Instant/Standard Refund via Cashfree Payment Gateway
 */
export async function createCashfreeRefund({ orderId, refundAmount, refundId, refundNote = 'Customer Return Refund' }) {
  const config = getCashfreeConfig();

  if (!config.isConfigured) throw new Error('Cashfree Gateway credentials missing.');

  const payload = {
    refund_amount: Number(refundAmount.toFixed(2)),
    refund_id: refundId || `ref_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    refund_note: refundNote,
    refund_speed: 'STANDARD'
  };

  const response = await fetch(`${config.baseUrl}/orders/${encodeURIComponent(orderId)}/refunds`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-client-id': config.appId,
      'x-client-secret': config.secretKey,
      'x-api-version': config.apiVersion
    },
    body: JSON.stringify(payload)
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    console.error('[Cashfree Refund Error]:', response.status, data);
    throw new Error(data.message || data.error || 'Failed to initiate Cashfree refund');
  }

  return data;
}

/**
 * Execute Direct Payout from RBI Nodal / Escrow Account to Seller Bank/UPI
 * In strict compliance with RBI Payment Aggregator Guidelines (DPSS.CO.PD.No.1810/02.14.008/2019-20)
 * Money is disbursed DIRECTLY from the Escrow pool to the seller's verified beneficiary account.
 */
export async function executeEscrowPayout({ transferId, amount, beneficiary, transferMode = 'IMPS', remarks = 'AbKharido Escrow Payout' }) {
  const payoutClientId = process.env.CASHFREE_PAYOUT_CLIENT_ID || process.env.CASHFREE_APP_ID || '';
  const payoutClientSecret = process.env.CASHFREE_PAYOUT_CLIENT_SECRET || process.env.CASHFREE_SECRET_KEY || '';
  const env = (process.env.CASHFREE_ENV || (process.env.NODE_ENV === 'production' ? 'production' : 'sandbox')).toLowerCase();
  
  const payoutBaseUrl = env === 'production' 
    ? 'https://payout-api.cashfree.com' 
    : 'https://payout-gamma.cashfree.com';

  const cleanTransferId = transferId || ('ESC_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7));
  const cleanAmount = Number(amount);

  if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
    throw new Error('Invalid payout amount: must be greater than zero');
  }

  // Require real Cashfree Payout API credentials
  if (!payoutClientId || !payoutClientSecret || payoutClientId.includes('placeholder')) {
    const cfgErr = new Error('Cashfree Payout credentials are not configured on the server.');
    cfgErr.safeToRefund = true;
    cfgErr.statusCode = 503;
    throw cfgErr;
  }

  let token;
  try {
    const authRes = await fetch(payoutBaseUrl + '/payout/v1/authorize', {
      method: 'POST',
      headers: {
        'X-Client-Id': payoutClientId,
        'X-Client-Secret': payoutClientSecret
      }
    });
    const authData = await authRes.json().catch(() => ({}));
    if (!authRes.ok || !authData?.data?.token) {
      const authErr = new Error(authData?.message || 'Cashfree Payout authorization failed prior to transfer dispatch.');
      authErr.safeToRefund = true;
      authErr.statusCode = 502;
      throw authErr;
    }
    token = authData.data.token;
  } catch (err) {
    if (err.safeToRefund !== undefined) throw err;
    const netErr = new Error(`Unable to authorize Cashfree Payout gateway: ${err.message}`);
    netErr.safeToRefund = true;
    netErr.statusCode = 502;
    throw netErr;
  }

  const transferPayload = {
    beneId: beneficiary?.beneId || ('bene_' + (beneficiary?.accountNumber || beneficiary?.upiId || 'vendor')).replace(/[^a-zA-Z0-9_-]/g, ''),
    amount: cleanAmount.toFixed(2),
    transferId: cleanTransferId,
    transferMode: transferMode || 'IMPS',
    remarks: remarks || 'AbKharido Escrow Settlement'
  };

  try {
    const transferRes = await fetch(payoutBaseUrl + '/payout/v1/requestTransfer', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(transferPayload)
    });
    const transferData = await transferRes.json().catch(() => ({}));
    const subCode = String(transferData?.subCode || '');

    if (transferRes.ok && subCode === '200' && transferData.data?.utr) {
      return {
        success: true,
        status: 'SUCCESS',
        utrNumber: transferData.data.utr,
        transferId: cleanTransferId,
        amount: cleanAmount,
        settledAt: new Date().toISOString(),
        escrowBankReference: 'RBI-REGULATED-NODAL-ESCROW-CASHFREE',
        transferMode,
        acknowledged: true
      };
    }

    // Accepted / queued / pending confirmation: keep funds reserved for reconciliation
    if (transferRes.ok || subCode === '201' || subCode === '202' || transferData?.status === 'PENDING') {
      return {
        success: true,
        status: 'PENDING',
        utrNumber: null,
        referenceId: transferData?.data?.referenceId || null,
        transferId: cleanTransferId,
        amount: cleanAmount,
        settledAt: null,
        escrowBankReference: 'RBI-REGULATED-NODAL-ESCROW-CASHFREE',
        transferMode,
        acknowledged: true
      };
    }

    // Explicit synchronous rejection from Cashfree (e.g. invalid beneId / insufficient nodal balance)
    const explicitRejectCodes = new Set(['400', '401', '403', '404', '412', '422']);
    if (explicitRejectCodes.has(subCode) && transferData?.status === 'ERROR') {
      const rejErr = new Error(transferData?.message || `Cashfree rejected payout (${subCode}).`);
      rejErr.safeToRefund = true;
      rejErr.statusCode = 422;
      throw rejErr;
    }

    // Ambiguous provider response: preserve reservation for reconciliation
    return {
      success: true,
      status: 'PENDING',
      utrNumber: null,
      transferId: cleanTransferId,
      amount: cleanAmount,
      settledAt: null,
      escrowBankReference: 'RBI-REGULATED-NODAL-ESCROW-CASHFREE',
      transferMode,
      acknowledged: false
    };
  } catch (err) {
    if (err.safeToRefund !== undefined) throw err;
    // Network drop after requestTransfer was sent: NEVER auto-refund; preserve Processing record for reconciliation
    return {
      success: true,
      status: 'PENDING',
      utrNumber: null,
      transferId: cleanTransferId,
      amount: cleanAmount,
      settledAt: null,
      escrowBankReference: 'RBI-REGULATED-NODAL-ESCROW-CASHFREE',
      transferMode,
      acknowledged: false,
      reconciliationReason: err.message
    };
  }
}
