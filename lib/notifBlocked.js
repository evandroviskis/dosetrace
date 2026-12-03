'use strict';
// Notifications blocked on the phone (docs/specs/notifications-blocked.md; founder 2026-10-20
// "1.3.2 recommendations accepted": "a short sheet when notifications are blocked on the phone").
// Today reads the permission with the reminder health (lib/notifications readReminderHealth); when
// the phone says DoseTrace's notifications are blocked ('denied') while dose reminders matter, one
// short DoseTrace sheet says reminders cannot arrive and offers the phone's settings — once per
// state change (remembered on this phone), never nagging. Today's "Your reminders are blocked" card
// is unchanged. Pure (no React Native).
//   'undetermined' (never asked) and null (unreadable) are not "blocked on the phone": no sheet,
//   nothing remembered (DV-214: unknown is never a block). Silent mode, dose reminders off or no
//   protocol with a reminder time: no sheet (RC-6 / BR-4), nothing remembered, so it can come once
//   when the reminders matter again.

const NOTIF_BLOCKED_KEY = 'dosetrace_notif_blocked_seen';

// h: the reminder health ({ permission, remindersOn, silent, activeWithTime }); last: the state
// remembered on this phone ('denied' | 'granted' | null). → { show, save } (save: what to remember,
// or null to leave it).
function blockedSheetStep(h, last) {
  const p = h && h.permission;
  if (p === 'granted') return { show: false, save: last === 'granted' ? null : 'granted' };
  if (p !== 'denied') return { show: false, save: null };
  const matter = !!h.remindersOn && !h.silent && (h.activeWithTime || 0) > 0;
  if (!matter || last === 'denied') return { show: false, save: null };
  return { show: true, save: 'denied' };
}

// Never nagging (coordinator 2026-10-26): the answer to a system dialog the app itself just showed is
// the person's own choice, seen seconds ago — remembered as seen, so "Não permitir" there is never
// followed by the sheet. Only a later change counts: turned off afterwards in the phone's settings,
// or still off at a later open after it had been on ('granted' remembered, then 'denied').
// Anything but 'denied' / 'granted' leaves the record alone; a storage failure never throws.
async function rememberDialogAnswer(storage, status) {
  if (status !== 'denied' && status !== 'granted') return;
  try { await storage.setItem(NOTIF_BLOCKED_KEY, status); } catch { /* the sheet may show once later */ }
}

// Shows the system dialog (N = expo-notifications) and remembers the answer. → the status, or null.
async function askAndRemember(N, storage) {
  let status = null;
  try { status = (await N.requestPermissionsAsync()).status; } catch { status = null; }
  await rememberDialogAnswer(storage, status);
  return status;
}

// OB-24 (docs/specs/onboarding-protocol.md, signed 2026-11-20: "The permission is asked only here"):
// "Agora não" on the onboarding reminders screen ("Lembrar da sua dose?") is this person's answer on this
// phone. No automatic ask follows it — not the AD-88 ask at the first save of her protocol or when the
// account's protocols arrive (lib/notifications askPermissionForReminders), not the Android reminder
// conversation opening by itself on Today (SP-5, lib/reminderSetup) — only her own doors (Settings ›
// Notifications, Today's reminder card, the Reminder check). It belongs to the account (lib/accountKeys):
// an intended sign-out takes it, so AD-88 still asks an account that never saw that screen. An unreadable
// store is not an answer (the AD-88 ask stays).
const OB_DECLINED_KEY = 'dosetrace_ob_reminders_declined';
// Also seen by the blocked sheet (NB-2): on Android 13+ a permission never asked reads 'denied', so without
// this the sheet "Seus lembretes não podem chegar" opened on her first Today right after "Agora não" (Fold
// emulator 2026-12-03). Her own answer seen seconds ago, like "Não permitir" in the system dialog.
async function rememberOnboardingDecline(storage) {
  try { await storage.setItem(OB_DECLINED_KEY, '1'); } catch { /* the AD-88 ask may come once */ }
  await rememberDialogAnswer(storage, 'denied');
}
async function clearOnboardingDecline(storage) {
  try { await storage.removeItem(OB_DECLINED_KEY); } catch { /* best effort */ }
}
async function declinedInOnboarding(storage) {
  try { return (await storage.getItem(OB_DECLINED_KEY)) === '1'; } catch { return false; }
}

// The DoseTrace sheet (DTSheet config). "Agora não" (and a tap outside) only closes.
function blockedSheet({ t, onOpen }) {
  return {
    icon: 'bell',
    title: t('nb_title'),
    body: t('nb_body'),
    buttons: [
      { label: t('nb_later'), kind: 'secondary' },
      { label: t('nb_open'), kind: 'primary', onPress: onOpen },
    ],
  };
}

module.exports = { blockedSheetStep, blockedSheet, rememberDialogAnswer, askAndRemember, NOTIF_BLOCKED_KEY, OB_DECLINED_KEY, rememberOnboardingDecline, clearOnboardingDecline, declinedInOnboarding };
