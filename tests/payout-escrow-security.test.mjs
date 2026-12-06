import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('payout routes pass explicit _id + lockedCoins filter to User.findOneAndUpdate without comment swallowing', () => {
  for (const file of ['server/routes/legacyRoutes.js', 'src/app/api/payouts/route.js']) {
    const src = fs.readFileSync(file, 'utf8');
    assert.ok(!src.includes('// Keep the currently locked balance in the wallet after this atomic debit.\\n'), `${file} must not contain escaped \\n comment`);
    assert.match(
      src,
      /User\.findOneAndUpdate\(\s*(?:\/\/[^\n]*\n\s*)*\{\s*_id:\s*user\._id,\s*walletCoins:\s*\{\s*\$gte:\s*requestedAmount\s*\+\s*lockedCoins\s*\}\s*\},\s*\{\s*\$inc:\s*\{\s*walletCoins:\s*-requestedAmount\s*\}\s*\}/m,
      `${file} must pass {_id: user._id, walletCoins: {$gte: requestedAmount + lockedCoins}} as the first argument to findOneAndUpdate`
    );
  }
});

test('escrow settlement route reserves walletCash atomically before calling Cashfree and only refunds when safeToRefund is true', () => {
  const routeSrc = fs.readFileSync('src/app/api/finance/vendors-balance/route.js', 'utf8');
  const reserveIdx = routeSrc.indexOf('walletCash: { $gte: payoutAmount }');
  const payoutCallIdx = routeSrc.indexOf('await executeEscrowPayout(');

  assert.ok(reserveIdx !== -1, 'vendors-balance must atomically guard walletCash >= payoutAmount');
  assert.ok(payoutCallIdx !== -1, 'vendors-balance must invoke executeEscrowPayout');
  assert.ok(reserveIdx < payoutCallIdx, 'atomic wallet reservation must execute BEFORE executeEscrowPayout');
  assert.ok(!routeSrc.includes('$set: { walletCash: 0 }'), 'batch escrow must never overwrite concurrent earnings with $set walletCash: 0');
  assert.ok(routeSrc.includes('err.safeToRefund === true'), 'wallet refund must only execute when executeEscrowPayout marks err.safeToRefund === true');
});
