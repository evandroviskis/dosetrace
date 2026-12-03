'use strict';
// OB-24 (docs/specs/onboarding-protocol.md, founder-signed 2026-11-20): "The permission is asked only
// here." Found on the iPhone Duo simulator 2026-12-03: a new account taps "Agora não" on "Lembrar da sua
// dose?", and right after the sign-up iOS showed its own permission dialog anyway (the AD-88 ask at the
// first save of the onboarding protocol and when the account's protocols arrive). The later signed rule
// wins: "Agora não" on the onboarding reminders screen is this person's answer on this phone — no
// automatic ask (AD-88: the first save, the arrival by sync) and no automatic opening of the Android
// reminder conversation (SP-5, whose first item is the same permission) follow it. Explicit doors stay:
// Settings › Notifications, Today's reminder card → the Reminder check, the conversation's own chips.
// AD-88 still applies to an account that never saw the onboarding reminders screen (protocols synced from
// another phone): the answer goes with the account on an intended sign-out (lib/accountKeys).
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFn, read, sliceBlock } = require('./helpers/extractFn');
const plan = require('../lib/notificationPlan');
const nb = require('../lib/notifBlocked');
const { ACCOUNT_KEYS } = require('../lib/accountKeys');
const { shouldOpenSetup } = require('../lib/reminderSetupRule');

const memStore = (init = {}) => { const m = { ...init }; return { m, getItem: async (k) => (k in m ? m[k] : null), setItem: async (k, v) => { m[k] = String(v); }, removeItem: async (k) => { delete m[k]; } }; };

// A phone: the OS permission state, what this phone keeps, and the account's protocols.
function phone({ status = 'undetermined', protocols = [], kept = {} } = {}) {
  const st = { status, dialogs: 0 };
  const store = memStore(kept);
  const N = {
    getPermissionsAsync: async () => ({ status: st.status }),
    requestPermissionsAsync: async () => { st.dialogs++; st.status = 'granted'; return { status: 'granted' }; },
  };
  const askNotificationPermission = loadFn('lib/notifications.js', 'export async function askNotificationPermission(', 'askNotificationPermission', {
    getNotifications: () => N, AsyncStorage: store, DEVICE_VERDICT_KEY: 'V', _askInFlight: null,
    syncAllNotifications: async () => {}, registerPushToken: async () => {}, rememberDialogAnswer: nb.rememberDialogAnswer,
  });
  const askPermissionForReminders = loadFn('lib/notifications.js', 'export async function askPermissionForReminders(', 'askPermissionForReminders', {
    askNotificationPermission, reminderTimes: plan.reminderTimes, AsyncStorage: store, declinedInOnboarding: nb.declinedInOnboarding,
  });
  const arrived = loadFn('lib/notifications.js', 'export async function askPermissionForArrivedProtocols(', 'askPermissionForArrivedProtocols', {
    getCachedUser: async () => ({ id: 'u1' }), getActiveProtocols: () => protocols, askPermissionForReminders,
  });
  return { st, store, saved: (p) => askPermissionForReminders([p]), arrived, askNotificationPermission };
}
const TIMED = { id: 1, user_id: 'u1', reminder_time: '08:00' };

test('OBD-1: "Agora não" on the onboarding reminders screen → the first save of her protocol never raises the system dialog', async () => {
  const p = phone({ kept: { [nb.OB_DECLINED_KEY]: '1' } });
  assert.equal(await p.saved(TIMED), false);
  assert.equal(p.st.dialogs, 0);
});

test('OBD-2: … nor the arrival of the account\'s protocols by sync / import', async () => {
  const p = phone({ protocols: [TIMED], kept: { [nb.OB_DECLINED_KEY]: '1' } });
  assert.equal(await p.arrived(), false);
  assert.equal(p.st.dialogs, 0);
});

test('OBD-3: AD-88 still asks an account that never saw the onboarding reminders screen (protocols from another phone)', async () => {
  const p = phone({ protocols: [TIMED] });
  assert.equal(await p.arrived(), true);
  assert.equal(p.st.dialogs, 1);
});

test('OBD-4: her own explicit doors still ask (Settings › Notifications, the conversation\'s chip): askNotificationPermission ignores the onboarding answer', async () => {
  const p = phone({ kept: { [nb.OB_DECLINED_KEY]: '1' } });
  assert.equal(await p.askNotificationPermission(), true);
  assert.equal(p.st.dialogs, 1);
});

test('OBD-5: the onboarding screen keeps the answer before going on; "Ativar" clears it', async () => {
  const ONB = read('screens/OnboardingFlowScreen.js');
  const decline = sliceBlock(ONB, 'async function declineNotifications(');
  assert.match(decline, /await rememberOnboardingDecline\(AsyncStorage\);\s*\n\s*toAuth\('create'\);/);
  assert.match(ONB, /onPress=\{declineNotifications\}[\s\S]{0,140}t\('ob_not_now'\)/, '"Agora não" goes through declineNotifications');
  assert.match(sliceBlock(ONB, 'async function enableNotifications('), /await clearOnboardingDecline\(AsyncStorage\);/);
  const s = memStore();
  await nb.rememberOnboardingDecline(s);
  assert.equal(await nb.declinedInOnboarding(s), true);
  await nb.clearOnboardingDecline(s);
  assert.equal(await nb.declinedInOnboarding(s), false);
  // A storage that cannot be read never blocks the AD-88 ask (unknown is not an answer).
  assert.equal(await nb.declinedInOnboarding({ getItem: async () => { throw new Error('x'); } }), false);
});

test('OBD-6: Android — the reminder conversation does not open by itself on Today after "Agora não" in onboarding (SP-5 narrowed by OB-24)', () => {
  assert.equal(shouldOpenSetup({ os: 'android', seen: false, activeWithTime: 1, declined: true }), false);
  assert.equal(shouldOpenSetup({ os: 'android', seen: false, activeWithTime: 1, declined: false }), true, 'never-asked accounts still get it once');
  const src = sliceBlock(read('lib/reminderSetup.js'), 'export async function maybeOpenSetupForExisting(');
  assert.match(src, /declined = await declinedInOnboarding\(AsyncStorage\)/);
  assert.match(src, /shouldOpenSetup\(\{ os: Platform\.OS, seen, activeWithTime, declined \}\)/);
});

test('OBD-7: the answer is the account\'s — it goes on an intended sign-out and with a discarded previous account', () => {
  assert.ok(ACCOUNT_KEYS.includes(nb.OB_DECLINED_KEY));
});

// Found on the Fold emulator 2026-12-03 (fresh install, Android 16, "Agora não" in onboarding, then signed in):
// "Seus lembretes não podem chegar" opened on the first Today, over "E-mail confirmado". On Android 13+ a
// permission never asked reads 'denied' (expo-notifications: notifications not enabled), so NB-2's "never
// asked → never" did not hold there. "Agora não" is her own answer seen seconds ago, like "Não permitir" in
// the system dialog (NB-2): remembered as seen, so the sheet only follows a later change (on, then off again).
test('OBD-8: "Agora não" in onboarding is remembered as seen by the blocked sheet (NB-2): no sheet right after', async () => {
  const s = memStore();
  await nb.rememberOnboardingDecline(s);
  const h = { permission: 'denied', remindersOn: true, silent: false, activeWithTime: 1 };
  assert.deepEqual(nb.blockedSheetStep(h, await s.getItem(nb.NOTIF_BLOCKED_KEY)), { show: false, save: null });
  // Turned on later, then off again → the sheet once (the rule is unchanged).
  const on = nb.blockedSheetStep({ ...h, permission: 'granted' }, 'denied');
  assert.equal(on.save, 'granted');
  assert.equal(nb.blockedSheetStep(h, 'granted').show, true);
  // A storage that cannot be written never throws.
  await nb.rememberOnboardingDecline({ setItem: async () => { throw new Error('full'); } });
});
