import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import connectDB from '../../../../lib/connectDB.js';
import User from '../../../../../server/models/User.js';
import Settlement from '../../../../../server/models/Settlement.js';
import Order from '../../../../../server/models/Order.js';
import PayoutAuditLog from '../../../../../server/models/PayoutAuditLog.js';
import { getAuthenticatedUser } from '../../../../lib/serverAuth.js';
import { executeEscrowPayout } from '../../../../lib/cashfree.js';

export const dynamic = 'force-dynamic';

/**
 * GET: Fetch live vendor ledger balances, bank details, and escrow treasury metrics
 */
export async function GET(req) {
  try {
    const auth = await getAuthenticatedUser(req);
    if (!auth || !auth.isAdmin) {
      return NextResponse.json({ error: 'Unauthorized: Admin access required' }, { status: 401 });
    }

    await connectDB();

    // Query all sellers without .lean() so payoutDetails encryption hook runs
    const sellerDocs = await User.find({
      $or: [
        { role: 'seller' },
        { isSeller: true },
        { sellerStatus: 'Approved' }
      ]
    }).select('-password');

    const sellers = (sellerDocs || []).map(d => typeof d.toObject === 'function' ? d.toObject() : { ...d });

    // Fetch settlements and in-transit orders for all these sellers
    const sellerIds = sellers.map(s => s._id);
    const [allSettlements, activeOrders] = await Promise.all([
      Settlement.find({ vendorId: { $in: sellerIds } }).lean(),
      Order.find({
        status: { $in: ['Placed', 'Pending', 'Processing', 'Packed', 'Shipped', 'In Transit', 'Out for Delivery'] },
        'orderItems.vendorId': { $in: sellerIds }
      }).select('orderItems status totalPrice isPaid paymentMethod').lean()
    ]);

    const formatted = sellers.map(s => {
      const sellerIdStr = String(s._id);
      
      // Calculate historical settlements
      const vendorSettlements = allSettlements.filter(st => String(st.vendorId) === sellerIdStr);
      const totalSettled = vendorSettlements
        .filter(st => st.type === 'WITHDRAWAL_PAYOUT' && st.status === 'Paid')
        .reduce((sum, st) => sum + (st.amount || 0), 0);

      const clearedBalance = Math.max(Number(s.walletCash) || 0, 0);

      // Calculate in-escrow quarantine (orders placed/shipped/in-transit not yet delivered)
      let inEscrowQuarantine = 0;
      activeOrders.forEach(order => {
        (order.orderItems || []).forEach(item => {
          if (String(item.vendorId) === sellerIdStr) {
            inEscrowQuarantine += (Number(item.price) || 0) * (Number(item.qty || item.quantity) || 1);
          }
        });
      });

      // Total lifetime sales earned
      const totalEarned = totalSettled + clearedBalance;

      // Extract bank and payout details
      const bankAcc = s.payoutDetails?.bankAccount || s.bankDetails?.accountNumber || '';
      const ifsc = s.payoutDetails?.ifsc || s.bankDetails?.ifsc || '';
      const upi = s.payoutDetails?.upiId || '';
      const accountHolder = s.payoutDetails?.accountHolderName || s.legalBusinessName || s.fullName || s.username || 'Partner Merchant';
      const bankName = s.payoutDetails?.bankName || (ifsc ? `${ifsc.slice(0, 4)} Bank` : 'Scheduled Commercial Bank');

      const sellerType = s.sellerType || (s.gstin ? 'gst' : 'non_gst');

      return {
        _id: s._id,
        name: s.shopName || s.legalBusinessName || s.fullName || s.username || 'Partner Vendor',
        legalBusinessName: s.legalBusinessName || s.shopName || s.fullName || 'Merchant Entity',
        email: s.email || `${s.username || 'vendor'}@abkharido.com`,
        phone: s.phone || '',
        sellerType, // 'gst' | 'non_gst' | 'composition'
        gstin: s.gstin || '',
        pan: s.pan || '',
        enrolmentId: s.enrolmentId || '',
        accountNumber: bankAcc,
        ifscCode: ifsc.toUpperCase(),
        upiId: upi,
        bankName,
        accountHolderName: accountHolder,
        hasValidBank: Boolean((bankAcc && ifsc) || upi),
        totalEarned,
        totalSettled,
        pendingBalance: clearedBalance, // Cleared & ready for Escrow Release
        inEscrowQuarantine, // In-transit quarantined funds in RBI Escrow
        status: (bankAcc && ifsc) || upi ? 'Active (KYC Verified)' : 'KYC Pending Bank Details'
      };
    });

    // Compute Treasury Summary
    const totalGrossGMV = formatted.reduce((sum, v) => sum + v.totalEarned + v.inEscrowQuarantine, 0);
    const totalPendingRelease = formatted.reduce((sum, v) => sum + v.pendingBalance, 0);
    const totalSettledToVendors = formatted.reduce((sum, v) => sum + v.totalSettled, 0);
    const totalQuarantinedEscrow = formatted.reduce((sum, v) => sum + v.inEscrowQuarantine, 0);

    return NextResponse.json({
      success: true,
      vendors: formatted,
      treasury: {
        totalGrossGMV,
        totalPendingRelease,
        totalSettledToVendors,
        totalQuarantinedEscrow,
        escrowNodalStatus: 'ONLINE - RBI REGULATED NODAL ESCROW (ICICI BANK / CASHFREE)',
        lastAuditTimestamp: new Date().toISOString()
      }
    });

  } catch (error) {
    console.error('[Admin Finance Vendors Balance GET Error]:', error);
    return NextResponse.json({ error: 'Failed to retrieve vendor financial balances' }, { status: 500 });
  }
}

/**
 * Atomically reserve vendor walletCash, create an idempotent Processing Settlement,
 * invoke Cashfree Payouts with a deterministic transferId, and finalize or refund safely.
 */
async function disburseSingleVendorEscrow({ vendor, payoutAmount, transferMode, remarks, actorId, idempotencyKey, actionLabel }) {
  const bankAcc = vendor.payoutDetails?.bankAccount || vendor.bankDetails?.accountNumber;
  const ifsc = vendor.payoutDetails?.ifsc || vendor.bankDetails?.ifsc;
  const upi = vendor.payoutDetails?.upiId;

  if (!((bankAcc && ifsc) || upi)) {
    const err = new Error('Vendor has not configured a valid Bank Account (IFSC) or UPI ID in KYC settings');
    err.statusCode = 400;
    throw err;
  }

  const cleanIdempotencyKey = typeof idempotencyKey === 'string' && idempotencyKey.trim()
    ? idempotencyKey.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40)
    : null;

  if (cleanIdempotencyKey) {
    const existing = await Settlement.findOne({
      vendorId: vendor._id,
      type: 'WITHDRAWAL_PAYOUT',
      transactionId: cleanIdempotencyKey
    });
    if (existing) {
      return {
        idempotentReplay: true,
        settlement: existing,
        remainingBalance: Number(vendor.walletCash) || 0,
        destination: existing.payoutDestination
      };
    }
  }

  // 1. Atomic wallet reservation BEFORE touching any external payout rail
  const reservedVendor = await User.findOneAndUpdate(
    { _id: vendor._id, walletCash: { $gte: payoutAmount } },
    { $inc: { walletCash: -payoutAmount } },
    { new: true }
  );

  if (!reservedVendor) {
    const err = new Error(`Insufficient cleared escrow balance for ${vendor.shopName || vendor.fullName}.`);
    err.statusCode = 409;
    throw err;
  }

  const destinationLabel = upi || `${bankAcc} (${ifsc})`;
  const validActorObjectId = mongoose.Types.ObjectId.isValid(actorId) ? actorId : undefined;
  const settlementId = new mongoose.Types.ObjectId();
  const transferId = cleanIdempotencyKey || `ESC_${String(settlementId)}`;

  // 2. Persist Processing settlement ledger entry prior to network call
  const settlement = await Settlement.create({
    _id: settlementId,
    vendorId: vendor._id,
    amount: payoutAmount,
    grossSale: payoutAmount,
    netAmount: payoutAmount,
    type: 'WITHDRAWAL_PAYOUT',
    status: 'Processing',
    payoutDestination: destinationLabel,
    transactionId: transferId,
    notes: `Escrow transfer ${transferId} initiated via Cashfree ${transferMode}; awaiting confirmation`,
    settledBy: validActorObjectId
  });

  try {
    const payoutResult = await executeEscrowPayout({
      transferId,
      amount: payoutAmount,
      beneficiary: {
        accountNumber: bankAcc,
        ifsc,
        upiId: upi,
        accountHolderName: vendor.legalBusinessName || vendor.fullName
      },
      transferMode,
      remarks: remarks || 'AbKharido RBI Escrow Direct Settlement'
    });

    if (payoutResult.status === 'SUCCESS' && payoutResult.utrNumber) {
      settlement.status = 'Paid';
      settlement.utrNumber = payoutResult.utrNumber;
      settlement.notes = `Direct RBI Nodal Escrow Disbursement via Cashfree ${transferMode} (UTR: ${payoutResult.utrNumber})`;
      await settlement.save();

      await PayoutAuditLog.create({
        action: actionLabel,
        userId: vendor._id,
        amount: payoutAmount,
        settlementId: settlement._id,
        performedBy: validActorObjectId,
        details: {
          actor: String(actorId || 'super_admin'),
          transferId,
          utr: payoutResult.utrNumber,
          transferMode,
          escrowPool: payoutResult.escrowBankReference,
          destination: destinationLabel,
          remainingBalance: reservedVendor.walletCash
        }
      });

      return {
        settlement,
        payoutResult,
        remainingBalance: reservedVendor.walletCash,
        destination: destinationLabel
      };
    }

    // Pending / ambiguous provider response: keep reservation intact for webhook/manual reconciliation
    settlement.status = 'Processing';
    settlement.notes = `Escrow transfer ${transferId} submitted via ${transferMode}; pending bank UTR reconciliation`;
    await settlement.save();

    await PayoutAuditLog.create({
      action: 'PROCESSING',
      userId: vendor._id,
      amount: payoutAmount,
      settlementId: settlement._id,
      performedBy: validActorObjectId,
      details: {
        actor: String(actorId || 'super_admin'),
        transferId,
        referenceId: payoutResult.referenceId || null,
        transferMode,
        destination: destinationLabel,
        remainingBalance: reservedVendor.walletCash,
        reconciliationReason: payoutResult.reconciliationReason || 'Awaiting bank UTR confirmation'
      }
    });

    return {
      settlement,
      payoutResult,
      remainingBalance: reservedVendor.walletCash,
      destination: destinationLabel
    };
  } catch (err) {
    // Only refund walletCash when executeEscrowPayout guarantees no transfer was queued
    if (err.safeToRefund === true) {
      const refundedVendor = await User.findByIdAndUpdate(
        vendor._id,
        { $inc: { walletCash: payoutAmount } },
        { new: true }
      );
      settlement.status = 'Failed';
      settlement.notes = `Escrow payout aborted prior to bank dispatch (${err.message}); wallet balance restored`;
      await settlement.save();

      await PayoutAuditLog.create({
        action: 'FAILED',
        userId: vendor._id,
        amount: payoutAmount,
        settlementId: settlement._id,
        performedBy: validActorObjectId,
        details: {
          actor: String(actorId || 'super_admin'),
          transferId,
          reason: err.message,
          walletRefunded: true,
          remainingBalance: refundedVendor?.walletCash
        }
      });
    }
    throw err;
  }
}

/**
 * POST: Execute Direct Escrow Disbursement from RBI Nodal Account to Seller Bank
 * Adheres strictly to RBI Payment Aggregator & Payment Gateway Guidelines
 */
export async function POST(req) {
  try {
    const auth = await getAuthenticatedUser(req);
    if (!auth || auth.user?.role !== 'super_admin') {
      return NextResponse.json({ error: 'Unauthorized: Super Admin access required for Escrow Release' }, { status: 401 });
    }

    const body = await req.json();
    const { vendorId, amount, batchAll, transferMode = 'IMPS', remarks, idempotencyKey: bodyIdemKey } = body;
    const headerIdemKey = req.headers.get('x-idempotency-key');
    const idempotencyKey = headerIdemKey || bodyIdemKey || null;

    await connectDB();

    // -------------------------------------------------------------
    // SCENARIO 1: BATCH SETTLE ALL VENDORS WITH CLEARED ESCROW FUNDS
    // -------------------------------------------------------------
    if (batchAll === true) {
      const eligibleVendors = await User.find({
        $or: [{ role: 'seller' }, { isSeller: true }, { sellerStatus: 'Approved' }],
        walletCash: { $gt: 0 }
      });

      if (!eligibleVendors || eligibleVendors.length === 0) {
        return NextResponse.json({ error: 'No vendors currently have cleared escrow balances ready for settlement' }, { status: 400 });
      }

      const results = [];
      let totalDisbursed = 0;
      let totalPending = 0;

      for (const vendor of eligibleVendors) {
        const payoutAmount = Number(vendor.walletCash);
        if (!payoutAmount || payoutAmount <= 0) continue;

        const bankAcc = vendor.payoutDetails?.bankAccount || vendor.bankDetails?.accountNumber;
        const ifsc = vendor.payoutDetails?.ifsc || vendor.bankDetails?.ifsc;
        const upi = vendor.payoutDetails?.upiId;

        if (!((bankAcc && ifsc) || upi)) {
          results.push({
            vendorId: vendor._id,
            name: vendor.shopName || vendor.fullName,
            status: 'SKIPPED',
            reason: 'Missing KYC bank account or UPI ID'
          });
          continue;
        }

        const vendorBatchKey = idempotencyKey ? `${idempotencyKey}_${String(vendor._id).slice(-6)}` : null;

        try {
          const outcome = await disburseSingleVendorEscrow({
            vendor,
            payoutAmount,
            transferMode,
            remarks: remarks || 'AbKharido Batch Escrow Disbursement',
            actorId: auth.user._id,
            idempotencyKey: vendorBatchKey,
            actionLabel: 'BATCH_ESCROW_RELEASED'
          });

          const isPaid = outcome.settlement.status === 'Paid';
          if (isPaid) totalDisbursed += payoutAmount;
          else totalPending += payoutAmount;

          results.push({
            vendorId: vendor._id,
            name: vendor.shopName || vendor.fullName,
            amount: payoutAmount,
            utrNumber: outcome.settlement.utrNumber || null,
            transferId: outcome.settlement.transactionId,
            status: isPaid ? 'SUCCESS' : 'PROCESSING'
          });
        } catch (vendorErr) {
          results.push({
            vendorId: vendor._id,
            name: vendor.shopName || vendor.fullName,
            amount: payoutAmount,
            status: 'FAILED',
            reason: vendorErr.message
          });
        }
      }

      const paidCount = results.filter(r => r.status === 'SUCCESS').length;
      const pendingCount = results.filter(r => r.status === 'PROCESSING').length;

      return NextResponse.json({
        success: paidCount > 0 || pendingCount > 0,
        message: `Processed ${results.length} vendors: ₹${totalDisbursed.toLocaleString('en-IN')} settled (${paidCount} paid), ₹${totalPending.toLocaleString('en-IN')} queued for bank reconciliation (${pendingCount} processing).`,
        totalDisbursed,
        totalPending,
        processedCount: results.length,
        results
      }, { headers: { 'Cache-Control': 'no-store' } });
    }

    // -------------------------------------------------------------
    // SCENARIO 2: SINGLE VENDOR ESCROW SETTLEMENT RELEASE
    // -------------------------------------------------------------
    if (!vendorId) {
      return NextResponse.json({ error: 'Vendor ID is required for settlement' }, { status: 400 });
    }

    const vendor = await User.findById(vendorId);
    if (!vendor) {
      return NextResponse.json({ error: 'Vendor account not found' }, { status: 404 });
    }

    const availableBalance = Number(vendor.walletCash) || 0;
    const payoutAmount = amount ? Number(amount) : availableBalance;

    if (!Number.isFinite(payoutAmount) || payoutAmount <= 0) {
      return NextResponse.json({ error: 'Settlement amount must be greater than zero' }, { status: 400 });
    }

    if (payoutAmount > availableBalance) {
      return NextResponse.json({
        error: `Requested settlement ₹${payoutAmount.toLocaleString('en-IN')} exceeds vendor's cleared escrow balance ₹${availableBalance.toLocaleString('en-IN')}`
      }, { status: 400 });
    }

    const outcome = await disburseSingleVendorEscrow({
      vendor,
      payoutAmount,
      transferMode,
      remarks: remarks || 'AbKharido RBI Escrow Direct Settlement',
      actorId: auth.user._id,
      idempotencyKey,
      actionLabel: 'ADMIN_ESCROW_RELEASED'
    });

    const isPaid = outcome.settlement.status === 'Paid';
    const bankAcc = vendor.payoutDetails?.bankAccount || vendor.bankDetails?.accountNumber;
    const ifsc = vendor.payoutDetails?.ifsc || vendor.bankDetails?.ifsc;
    const upi = vendor.payoutDetails?.upiId;

    return NextResponse.json({
      success: true,
      idempotentReplay: Boolean(outcome.idempotentReplay),
      message: isPaid
        ? `Direct Escrow Settlement of ₹${payoutAmount.toLocaleString('en-IN')} disbursed to ${vendor.shopName || vendor.fullName}! Bank UTR: ${outcome.settlement.utrNumber}`
        : `Escrow Settlement of ₹${payoutAmount.toLocaleString('en-IN')} reserved & submitted (Ref: ${outcome.settlement.transactionId}). Pending bank UTR confirmation.`,
      payout: {
        settlementId: outcome.settlement._id,
        vendorId: vendor._id,
        vendorName: vendor.shopName || vendor.fullName,
        amount: payoutAmount,
        status: outcome.settlement.status,
        utrNumber: outcome.settlement.utrNumber || null,
        transferId: outcome.settlement.transactionId,
        transferMode,
        escrowSource: outcome.payoutResult?.escrowBankReference || 'RBI-REGULATED-NODAL-ESCROW-CASHFREE',
        destination: upi || `A/C ending in ${String(bankAcc).slice(-4)} (${ifsc})`,
        settledAt: outcome.payoutResult?.settledAt || null,
        remainingBalance: outcome.remainingBalance
      }
    }, { status: isPaid ? 200 : 202, headers: { 'Cache-Control': 'no-store' } });

  } catch (error) {
    console.error('[Admin Finance Escrow Settlement POST Error]:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to process escrow settlement disbursement' },
      { status: error.statusCode || 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
