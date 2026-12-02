import Purchases from 'react-native-purchases';
import { Platform } from 'react-native';
import { attachPremiumUser, detachPremiumUser, refreshPremium } from './premiumState';
import { localISO } from './localDate';
import { purchasedFrom } from './purchaseHistory';

// RevenueCat API keys (public SDK keys — safe to ship in the client).
// android: production Google Play key from RevenueCat "DoseTrace (Play Store)".
const API_KEYS = {
  ios: 'appl_wEqFhReGUXDBQjgnBvegmxOHSxo',
  android: 'goog_YMaiOmLnpkDyUWlIgRMzOdmhCWx',
};

// Product identifiers — must match App Store Connect / Google Play Console
export const PRODUCT_IDS = {
  MONTHLY: 'monthly',
  THREE_MONTH: 'quarterly', // Google: base plan "p3m" (RevenueCat "quarterly:p3m")
  ANNUAL: 'yearly',
  LIFETIME: 'lifetime',
};

// Entitlement identifier — matches RevenueCat dashboard
const ENTITLEMENT_ID = 'DoseTrace Pro';

// Developer accounts — these emails always get premium access.
// appreview@dosetrace.io is the App Store / Play Store review account so
// reviewers can test paid features without needing sandbox purchases.
const DEVELOPER_EMAILS = [
  'jootaerre@gmail.com',
  'hello@dosetrace.io',
  'appreview@dosetrace.io',
  'victor.s.engenharia@gmail.com',
  'jootaerre@yahoo.com.br',
  'jeovane_m@live.com',
];

let _currentUserEmail = null;

function isDevAccount() {
  try {
    const normalized = (_currentUserEmail || '').trim().toLowerCase();
    const isDev = !!(normalized && DEVELOPER_EMAILS.includes(normalized));
    if (__DEV__) {
      console.log('[purchases] isDevAccount check', {
        rawEmail: _currentUserEmail,
        normalized,
        whitelist: DEVELOPER_EMAILS,
        isDev,
      });
    }
    return isDev;
  } catch {
    return false;
  }
}

/**
 * Initialize RevenueCat — called from App.js on startup and on SIGNED_IN
 */
// The RevenueCat app user id (= the Supabase user id) the SDK is configured with —
// lib/entitlement.js keys its offline cache on it (never on a network session call).
let _currentUserId = null;
export function currentPurchasesUserId() { return _currentUserId; }

export async function initPurchases(userId, email) {
  _currentUserEmail = email || null;
  _currentUserId = userId || null;
  if (__DEV__) {
    console.log('[purchases] initPurchases called', { userId, email, _currentUserEmail });
  }
  // A-164: the shared Premium state follows this user (one CustomerInfo listener per user).
  attachPremiumUser(userId);
  const key = Platform.OS === 'ios' ? API_KEYS.ios : API_KEYS.android;
  await Purchases.configure({ apiKey: key, appUserID: userId });
  refreshPremium().catch(() => {});
}

// A-164: RevenueCat pushes a new CustomerInfo (a panel grant/revoke, a renewal, an expiry, a
// refund) → fn. Returns the remover. Only lib/premiumState.js uses it.
export function addCustomerInfoListener(fn) {
  Purchases.addCustomerInfoUpdateListener(fn);
  return () => { try { Purchases.removeCustomerInfoUpdateListener(fn); } catch { /* already gone */ } };
}

// A-164: back in the foreground the next getCustomerInfo asks RevenueCat, not the SDK's
// ~5-minute cache. Offline, that read fails and lib/entitlement.js's per-user cache decides.
// Never throws.
export async function invalidateCustomerInfo() {
  try {
    if (typeof Purchases.invalidateCustomerInfoCache !== 'function') return;
    if (!(await Purchases.isConfigured())) return;
    await Purchases.invalidateCustomerInfoCache();
  } catch {
    // ignore — the re-read still answers (or the cache decides)
  }
}

/**
 * The store's LIVE answer — only lib/entitlement.js calls this; every Premium gate asks
 * that helper (S-06 / FX-16). { reachable, premium, expiresAt (ISO, null = lifetime),
 * endedOn (local day Premium ended, if it did) }. reachable:false when the SDK isn't
 * configured or the call failed. Never throws.
 */
export async function readLiveEntitlement() {
  try {
    if (isDevAccount()) return { reachable: true, premium: true, expiresAt: null, endedOn: null, appUserId: _currentUserId };
    const configured = await Purchases.isConfigured();
    if (!configured) return { reachable: false };
    const customerInfo = await Purchases.getCustomerInfo();
    // DV-082 (Gate B review 2026-10-31): whose answer this is — RevenueCat may still be on the previous
    // account (a failed logOut, a configure in flight); lib/entitlement takes it only for its owner.
    let appUserId = null;
    try { appUserId = await Purchases.getAppUserID(); } catch { appUserId = null; }
    const active = customerInfo.entitlements.active[ENTITLEMENT_ID];
    if (active !== undefined) {
      // Delete account (Gate B of 5cb065f, 2): which store bills it. The entitlement's own store and
      // willRenew, and the stores of the active subscriptions that will renew (a promo or a Lifetime
      // on top of a running subscription: that subscription still bills, PA-74).
      const renewingStores = (Array.isArray(customerInfo.activeSubscriptions) ? customerInfo.activeSubscriptions : [])
        .map((id) => customerInfo.subscriptionsByProductIdentifier?.[id])
        .filter((sub) => sub && sub.willRenew !== false)
        .map((sub) => sub.store || null);
      // DV-112 (AD-101): the plan and its state for Settings' subscription card (lib/subscriptionStatus).
      return {
        reachable: true, premium: true, expiresAt: active.expirationDate || null, endedOn: null, store: active.store || null, willRenew: active.willRenew !== false, renewingStores, appUserId,
        productId: active.productIdentifier || null,
        periodType: active.periodType || null,
        unsubscribeDetectedAt: active.unsubscribeDetectedAt || null,
        billingIssueDetectedAt: active.billingIssueDetectedAt || null,
      };
    }
    const exp = customerInfo.entitlements.all?.[ENTITLEMENT_ID]?.expirationDate;
    const d = exp ? new Date(exp) : null;
    if (!d || isNaN(d.getTime())) return { reachable: true, premium: false, expiresAt: null, endedOn: null, appUserId };
    return { reachable: true, premium: false, expiresAt: exp, endedOn: localISO(d), appUserId };
  } catch {
    return { reachable: false };
  }
}

/**
 * AP3 (decisions 209/210): did this account ever buy in a store (active or expired, a promo grant
 * is not a purchase)? Only lib/entitlement.js calls this (hasEverPurchased), for its owner.
 * { reachable, purchased: true | false | null, appUserId } | { reachable: false }. Never throws.
 */
export async function readPurchaseHistory() {
  try {
    if (isDevAccount()) return { reachable: true, purchased: null, appUserId: _currentUserId };
    if (!(await Purchases.isConfigured())) return { reachable: false };
    const customerInfo = await Purchases.getCustomerInfo();
    let appUserId = null;
    try { appUserId = await Purchases.getAppUserID(); } catch { appUserId = null; }
    return { reachable: true, purchased: purchasedFrom(customerInfo), appUserId };
  } catch {
    return { reachable: false };
  }
}

/**
 * Reset RevenueCat identity on sign-out. Never throws — Purchases.logOut()
 * rejects when the current user is anonymous or the SDK isn't configured.
 */
export async function logOutPurchases() {
  _currentUserEmail = null;
  _currentUserId = null;
  detachPremiumUser(); // A-164: the listener and the shared state go with the account
  try {
    const configured = await Purchases.isConfigured();
    if (!configured) return;
    // RevenueCat logs an error for logOut() on an anonymous user (seen on the Fold, A-119 sign-out).
    if (await Purchases.isAnonymous()) return;
    await Purchases.logOut();
  } catch {
    // ignore — nothing to log out of
  }
}

/**
 * Check trial/introductory-price eligibility for the given product ids.
 * iOS-only API: returns { [productId]: boolean } on iOS, or null on
 * Android / error / unconfigured SDK (treat null as "unknown").
 */
export async function checkTrialEligibility(productIds) {
  if (Platform.OS !== 'ios') return null;
  try {
    const configured = await Purchases.isConfigured();
    if (!configured) return null;
    const result = await Purchases.checkTrialOrIntroductoryPriceEligibility(productIds);
    const ELIGIBLE = Purchases.INTRO_ELIGIBILITY_STATUS?.INTRO_ELIGIBILITY_STATUS_ELIGIBLE ?? 2;
    const eligibility = {};
    for (const id of productIds) {
      eligibility[id] = result?.[id]?.status === ELIGIBLE;
    }
    return eligibility;
  } catch {
    return null;
  }
}

/**
 * The creators program attributes (creator_code / creator_source; a null value deletes one),
 * set BEFORE any purchase so RevenueCat's webhook can credit it (creators-app-side.md AP4).
 * Only lib/referralCode.js decides what goes in. true = set; never throws.
 */
export async function setCreatorAttributes(attrs) {
  try {
    if (!(await Purchases.isConfigured())) return false;
    await Purchases.setAttributes(attrs);
    return true;
  } catch {
    return false;
  }
}

/**
 * Get available packages (monthly, annual, single bloodwork)
 */
export async function getOfferings() {
  try {
    const offerings = await Purchases.getOfferings();
    if (offerings.current) {
      return offerings.current.availablePackages;
    }
    return [];
  } catch {
    return [];
  }
}

/**
 * Purchase a package (subscription or consumable)
 */
export async function purchasePackage(pkg) {
  try {
    const { customerInfo } = await Purchases.purchasePackage(pkg);
    const premium = customerInfo.entitlements.active[ENTITLEMENT_ID] !== undefined;
    // Auto-renewing subscriptions still running (a Lifetime bought on top keeps billing
    // until the user cancels it in the store — the paywall says so, PA-74).
    // Only the ones that will renew: a subscription already cancelled but not yet expired is
    // still "active" in RevenueCat, and needs no cancelling (Gate B re-review).
    const activeSubscriptions = (Array.isArray(customerInfo.activeSubscriptions) ? customerInfo.activeSubscriptions : [])
      .filter((id) => customerInfo.subscriptionsByProductIdentifier?.[id]?.willRenew !== false);
    return { success: true, premium, activeSubscriptions };
  } catch (err) {
    if (err.userCancelled) {
      return { success: false, cancelled: true };
    }
    // Ask to Buy / a deferred payment: the store holds the purchase for approval. It is
    // not a failure — saying "Purchase failed" invites a second purchase (journey review
    // 2026-10-03). RevenueCat PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR = "20".
    if (isPendingError(err)) return { success: false, pending: true };
    return { success: false, error: err.message };
  }
}

export function isPendingError(err) {
  const pendingCode = Purchases.PURCHASES_ERROR_CODE?.PAYMENT_PENDING_ERROR ?? '20';
  return !!err && (String(err.code) === String(pendingCode) || err.readableErrorCode === 'PAYMENT_PENDING_ERROR' || err.userInfo?.readableErrorCode === 'PAYMENT_PENDING_ERROR');
}

/**
 * Restore previous purchases (required by Apple)
 */
export async function restorePurchases() {
  try {
    const customerInfo = await Purchases.restorePurchases();
    const premium = customerInfo.entitlements.active[ENTITLEMENT_ID] !== undefined;
    return { success: true, premium };
  } catch (err) {
    return { success: false, error: err.message };
  }
}
