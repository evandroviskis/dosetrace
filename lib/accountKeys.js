'use strict';
// DV-081 (AD-05 + DL-52): the phone keys that belong to the signed-in ACCOUNT, not to the phone. They go
// with the account on an intended sign-out (lib/signedOut runWipeSteps) and when the cross-account
// guard discards a previous account's data (lib/accountGuard) — else account B inherited A's Missed-scan
// start, A's snoozed alerts, A's "vial running low" ids (local ids restart, so B's first one could be
// suppressed), A's Premium owner, food question and paywall count. Per-phone keys stay: the zone history
// (device-only on purpose), language, theme, time format, reminder setup, deep-sleep hints.
const ACCOUNT_KEYS = [
  'dosetrace_missed_since', 'dosetrace_missed_tz', 'dosetrace_missed_tz_since', // lib/doseActions
  'dosetrace_alert_snooze', 'dosetrace_snoozes', // alert and notification snoozes
  'dosetrace_vial_low_sent', // lib/notifications
  'dosetrace_entitlement_last_uid', // lib/entitlement (DV-082)
  'dosetrace_food_asked', 'dosetrace_food_local_pending', // FoodChatScreen, lib/foodLogActions
  'dosetrace_paywall_views', // PaywallScreen
  // lib/referralCode REFERRAL_KEY + PENDING_KEY: the creator code is the account's (server and RevenueCat,
  // creators-app-side.md), never the phone's — else B showed A's code and sent it to RevenueCat. A code
  // that arrives before any account (Play referrer) is untouched: no sign-out runs before the first
  // sign-in. The Play referrer flag (dosetrace_play_referrer_checked) stays: read once per install.
  'dosetrace_referral_code', 'dosetrace_referral_attribution_pending',
  'dosetrace_referral_unchecked', // lib/referralCode UNCHECKED_KEY: typed at purchase, not checked yet (Gate B)
  // lib/notifBlocked OB_DECLINED_KEY: "Agora não" on the onboarding reminders screen is the answer of the
  // account made right after it (OB-24); another account signed in later never saw that screen (AD-88 asks).
  'dosetrace_ob_reminders_declined',
  // lib/notifications SERVER_COVER_KEY (SR-17): "the server covers this phone" was the account's report.
  'dosetrace_server_cover',
  // lib/widgetGuard: the widget's per-account secret, and its undo records / undo marks (the data of that account).
  'dosetrace_widget_secret', 'dosetrace_widget_state',
];

// "Vial running low" sent ids: the local ids go (they restart and could match the next account's vials);
// the r:<cloud id> entries stay — they can never match another account's vial, and dropping them made the
// same user's already-announced vials notify again after every sign-in (A-66; Gate B review 2026-10-31).
const VIAL_LOW_SENT_KEY = 'dosetrace_vial_low_sent';
function keepCloudIds(raw) {
  try {
    const v = raw ? JSON.parse(raw) : null;
    if (!v || typeof v !== 'object') return null;
    const kept = {};
    for (const k of Object.keys(v)) if (k.startsWith('r:') && v[k]) kept[k] = true;
    return Object.keys(kept).length ? kept : null;
  } catch { return null; }
}

async function clearAccountKeys(storage) {
  let kept = null;
  try { kept = keepCloudIds(await storage.getItem(VIAL_LOW_SENT_KEY)); } catch { kept = null; }
  try { await storage.multiRemove(ACCOUNT_KEYS); } catch { /* the next sign-out retries */ }
  if (kept) { try { await storage.setItem(VIAL_LOW_SENT_KEY, JSON.stringify(kept)); } catch { /* best effort */ } }
}

module.exports = { ACCOUNT_KEYS, clearAccountKeys, keepCloudIds };
