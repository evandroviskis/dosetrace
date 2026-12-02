'use strict';
// AP3 (rule 96 A, founder decisions 209/210, 2026-12-02): after the account's first purchase the
// referral card is read-only, also for someone who bought WITHOUT a code. Whether the account ever
// bought comes from the store history RevenueCat keeps (customer info), the same events the server
// counts (admin-panel api/creator.js purchased: INITIAL_PURCHASE, trials included, or any purchase).
// A RevenueCat promotional grant (product id rc_promo_..., store PROMOTIONAL) is not a purchase.
// Pure: lib/purchases passes the customer info in (it is the one file that reads RevenueCat).

const isPromo = (id) => /^rc_promo/i.test(String(id || ''));

// customer info → true (a store purchase, active or expired) | false (none) | null (nothing to read).
function purchasedFrom(info) {
  if (!info || typeof info !== 'object') return null;
  const ids = Array.isArray(info.allPurchasedProductIdentifiers) ? info.allPurchasedProductIdentifiers : [];
  if (ids.some((id) => typeof id === 'string' && id && !isPromo(id))) return true;
  const all = info.entitlements && info.entitlements.all && typeof info.entitlements.all === 'object' ? Object.values(info.entitlements.all) : [];
  if (all.some((e) => e && e.store && e.store !== 'PROMOTIONAL' && !isPromo(e.productIdentifier))) return true;
  const txs = Array.isArray(info.nonSubscriptionTransactions) ? info.nonSubscriptionTransactions : [];
  if (txs.some((tx) => tx && !isPromo(tx.productIdentifier))) return true;
  return false;
}

module.exports = { purchasedFrom };
