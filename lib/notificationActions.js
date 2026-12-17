// Notification action buttons — "Mark as taken", "In 1 hour", "Tomorrow", and the
// food log's "Nothing else today" (closes that local day, FL-18) — handled
// in ONE place at module scope (imported by index.js before the app mounts), so a
// tap works whether the app is open, backgrounded or killed:
//   • Android: a TaskManager task runs this headless when the app isn't in the
//     foreground (expo-notifications runs task-manager tasks for action presses).
//   • iOS: the response listener + a drain of the last response on launch and on
//     every return to the foreground. "Mark as taken" opens the app on iOS (see
//     syncNotificationCategories), so it never silently fails there.
// Every response is handled at most once (persisted key), so the task, the
// listener and the drain can all see it without double-logging a dose.
// Plain taps (no button) stay with App.js, which navigates.
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { initDatabase, getProtocolById } from './database';
import { recordDoseTaken } from './doseActions';
import { notificationTakeTarget } from './markTaken';
import { isInsulinProtocol } from './insulinFlag';
import { needsSiteQuestion, newQuestion, saveQuestion } from './siteQuestion';
import { snoozeNotification, cancelTodaysDoseReminders, syncAllNotifications, closeFoodDay, postInfoNotice, enterBackgroundRun, leaveBackgroundRun, resetBackgroundRun } from './notifications';
import { readAppLanguage } from './appLanguage';
import { parseDoseId, foodReminderDay, notifData } from './notificationPlan';
import { requestSync, notifyDataChanged } from './sync';
import { Analytics } from './analytics';

import { isWakePayload } from './reminderRefresh';
import { refreshNow } from './backgroundTasks';
import { localISO } from './localDate';

export const TASK_NAME = 'dosetrace-notification-actions';
const HANDLED_KEY = 'dosetrace_notif_handled';
const ACTIONS = new Set(['MARK_TAKEN', 'SNOOZE_HOUR', 'SNOOZE_TOMORROW', 'FOOD_DAY_DONE', 'FOOD_MEAL_SKIP']);

let dbReady = false;
function ensureDb() {
  if (dbReady) return;
  // DV-184: marked ready only when it opened (as the reminder refresh): a failed open is tried again
  // on the next tap; the action's reads then fail, and a failed action is never claimed.
  try { initDatabase(); dbReady = true; } catch { /* not ready: retried next time */ }
}

// The Android task hands over a serialized response; the listener a live one.
// Normalise both to { action, id, date, request, data }.
function normalize(resp) {
  if (!resp || typeof resp !== 'object') return null;
  const action = resp.actionIdentifier;
  const notification = resp.notification || {};
  const request = notification.request || {};
  const content = request.content || {};
  // SR-10: a server-sent reminder's data is read the same way (lib/notificationPlan notifData); its
  // slot is data.origId (markTaken, the snooze), never Apple's own id.
  const data = notifData(request);
  return { action, id: request.identifier || '', date: notification.date || 0, request: { ...request, content: { ...content, data } }, data };
}

// DV-184: a tap is looked up before the action and stored as handled only AFTER the action
// succeeded, so a failed write is retried (the banner stays, the next launch drains it again).
async function isHandled(key) {
  try {
    const raw = await AsyncStorage.getItem(HANDLED_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) && list.includes(key);
  } catch { return false; }
}
async function markHandled(key) {
  try {
    const raw = await AsyncStorage.getItem(HANDLED_KEY);
    const list = raw ? JSON.parse(raw) : [];
    if (Array.isArray(list) && list.includes(key)) return;
    const next = [...(Array.isArray(list) ? list : []), key].slice(-60);
    await AsyncStorage.setItem(HANDLED_KEY, JSON.stringify(next));
  } catch { /* harmless: a Mark complete replayed finds its own dose row by source_key (markTaken) */ }
}

// The ONE conclude path of a dose slot (S-25, DI-23a, replay key, the tap time rules). The notification's Mark as
// taken and the home-screen widget's Concluir (docs/specs/widget-plano.md R9) both come here; no second copy of
// the rules. source: 'notification' | 'widget'. tapMs: the tap time (default now). Returns
// 'asked' (S-25 question kept) | 'insulin' (DI-23a, nothing written) | 'logged' | 'nothing' | 'same' (this very tap was written).
export async function concludeSlot(r, { source = 'notification', tapMs, onLogged } = {}) {
  const slot = parseDoseId(r.data.origId || r.id) || {};
  const protocolId = r.data.protocolId || slot.protocolId;
  if (!protocolId) return 'nothing';
  // A SNOOZED copy is taken when tapped, not at the original slot: log it now (a
  // weekly shot snoozed to tomorrow is logged tomorrow, honestly late); the
  // original day keeps whatever it had (e.g. its Missed row).
  const origDay = r.data.dayKey || slot.dayKey;
  const d0 = new Date(Number.isFinite(tapMs) ? tapMs : Date.now());
  const today0 = localISO(d0);
  // Founder 2026-09-28: inside slot + 12 h the dose goes to the slot it was for,
  // even when a snoozed copy is tapped after midnight; later than that a snoozed
  // copy is logged now (lib/markTaken.js notificationTakeTarget).
  const target = notificationTakeTarget({ dayKey: origDay, slotMs: r.data.slotMs, snoozed: !!(r.data.snoozed && origDay && origDay < today0), nowMs: d0.getTime() });
  // S-25 (founder 2026-10-01): an injectable is written only after the app asks where
  // it was injected — never here. Keep the question (tap time = the dose's time) for
  // Today, which asks it as soon as the app is open (this button opens the app for
  // injectables; a banner delivered before the update is asked on the next open).
  let protocol = null;
  try { protocol = getProtocolById(protocolId); } catch { protocol = null; }
  if (isInsulinProtocol(protocol)) return 'insulin'; // DI-23a: never a dose without units — the tap opens its dose sheet
  if (protocol && needsSiteQuestion(protocol.type, protocol)) {
    const ti = Number.isFinite(r.data.ti) ? r.data.ti : (slot.ti || 0);
    await saveQuestion(AsyncStorage, newQuestion({
      protocolId, tapMs: d0.getTime(), source, ti,
      dayKey: target.atNow ? null : target.dayKey, slotMs: target.atNow ? null : target.slotMs, atNow: !!target.atNow,
    }));
    return 'asked';
  }
  // Re-verification C (DV-184): the tap's key goes into the dose row itself (dose_logs.source_key,
  // local only, written in the same transaction). A replay of this tap — a kill before the handled
  // mark below, or a lost mark — finds it and logs nothing, also after an Undo; planMarkTaken alone
  // refuses only at doses_per_day (a 2x/day protocol would get a second Taken row). The handled
  // list (claimed after the write) is only an early exit now.
  const sourceKey = r.claimKey || null;
  const tapOpt = Number.isFinite(tapMs) ? { tapMs } : {}; // a widget tap names its own time; the notification keeps "now"
  const result = target.atNow
    ? recordDoseTaken(protocolId, { atNow: true, sourceKey, applyRepeat: true, ...tapOpt })
    : recordDoseTaken(protocolId, { dayKey: target.dayKey, slotMs: target.slotMs, sourceKey, applyRepeat: true, ...tapOpt }); // DO-21
  try { if (onLogged && result && result.logId) onLogged(result); } catch { /* the caller's own bookkeeping */ }
  if (result && result.sameTap) return 'same'; // this very tap is already written: nothing to say, banner cleared
  if (!result || !result.logId) { if (source !== 'widget') await notifyNothingLogged(); return 'nothing'; } // deleted/paused, or already complete
  try {
    const d = new Date();
    const todayKey = localISO(d);
    if (result.dayKey === todayKey && (!origDay || origDay === todayKey)) {
      // Everything up to and including the tapped slot is done for today.
      const ti = Number.isFinite(r.data.ti) ? r.data.ti : (slot.ti || 0);
      await cancelTodaysDoseReminders(protocolId, ti + 1);
    }
  } catch { /* best-effort */ }
  try { if (!isInsulinProtocol(result.protocol)) Analytics.doseLogged({ name: result.protocol.name, type: result.protocol.type, outcome: 'Taken', source }); } catch { /* ignore */ }
  notifyDataChanged('dose_logs');
  if (source === 'notification') await refreshWidgetFromTask();
  // Sync only in the foreground: a headless Android task can be killed between
  // the cloud insert and the remote_id write-back, and the retry would duplicate
  // the row. Pending rows sync safely on the next launch.
  if (AppState.currentState === 'active') requestSync(); else syncWhenActive = true;
  // The full reminder resync only in the foreground (council 2): a killed headless task would leave
  // protocols cancelled and not rescheduled. Today's slot is already cancelled above.
  if (AppState.currentState === 'active') syncAllNotifications().catch(() => {});
  return 'logged';
}

// Android: a dose taken from a notification while the app is closed has no widget listener (startWidgetSync lives in App),
// so the widget is refreshed here, inside the task, as registerHeadlessWidgetAction does. Lazy require (widgetRuntime imports
// this file); never throws into the notification task.
async function refreshWidgetFromTask() {
  if (Platform.OS !== 'android') return;
  try { await require('./widgetRuntime').refreshWidgetNow(); } catch { /* the widget catches up on the next refresh */ }
}

// The notification's Mark as taken: a thin wrapper (the rules live in concludeSlot).
async function markTaken(r) {
  return concludeSlot(r, { source: r.source || 'notification' });
}

// "Nothing else today" on the 20:00 food question: close the day the reminder
// was about (a tap after midnight still closes that evening's day), durably —
// a synced 'day_closed' marker row, so the app never asks about it again.
async function closeFoodDayFromNotification(r) {
  const d = new Date();
  const todayKey = localISO(d);
  const dayKey = foodReminderDay(r.data.origId || r.id, r.data) || todayKey;
  // Throws when the day marker could not be written (Gate B 1.3.1 item 2): not claimed, banner kept.
  // false = nothing to close (signed out, bad day): handled.
  const ok = await closeFoodDay(dayKey, null, { throwOnFail: true });
  if (!ok) return;
  notifyDataChanged('food_logs');
  // Same rule as a dose: sync only in the foreground (a headless task can be
  // killed mid-push); the marker row syncs on the next launch otherwise.
  if (AppState.currentState === 'active') requestSync(); else syncWhenActive = true;
}

// Android dismisses the banner either way — say so when nothing was logged, so
// a tap on an already-logged or paused dose never looks like it worked.
// DV-048 (AD-25): through the one scheduling gate (postInfoNotice → scheduleReq): nothing while Silent
// mode is on, and on the dose channel. DV-196: in the app language (the phone's when none was chosen).
async function notifyNothingLogged() {
  if (Platform.OS !== 'android' || !N) return;
  try {
    const { translations } = require('../i18n/translations');
    const lang = await readAppLanguage();
    const tr = (translations[lang] || translations.en);
    await postInfoNotice({ title: tr.notif_taken_nothing_title || translations.en.notif_taken_nothing_title, body: tr.notif_taken_nothing_body || translations.en.notif_taken_nothing_body });
  } catch { /* ignore */ }
}

// Taps being handled right now, checked BEFORE any await: the Android task, the
// listener and the launch drain can all deliver the same tap at the same moment.
const inFlight = new Set();
// A dose logged while the app wasn't active syncs as soon as it is.
let syncWhenActive = false;

export async function handleNotificationResponse(resp) {
  const r = normalize(resp);
  if (!r || !ACTIONS.has(r.action)) return false;
  const key = `${r.id}|${r.action}|${r.date}`;
  if (inFlight.has(key)) return true;
  inFlight.add(key);
  let done = false;
  try {
    if (await isHandled(key)) { done = true; return true; }
    r.claimKey = key; // a Mark complete writes it into its dose row (source_key, markTaken)
    if (await runAction(r)) { await markHandled(key); done = true; }
  } finally {
    inFlight.delete(key);
    // A failed action keeps the last response, so the next launch / return to the app tries again.
    if (done) { try { if (N && N.clearLastNotificationResponseAsync) await N.clearLastNotificationResponseAsync(); } catch { /* ignore */ } }
  }
  return true;
}

// → true when the action completed (then the tap is claimed), false when it threw (not claimed:
// the banner stays and nothing is posted, so a dose that was not written never looks logged).
async function runAction(r) {
  // DV-184 / INV-06: headless (app not in the foreground), the user is read as stored on this phone
  // (lib/supabase readStoredUser), never through the auth client's session read, which may rotate
  // the token in the background and end the session. Entered and left (a counter, lib/backgroundMode).
  const headless = AppState.currentState !== 'active';
  const bgToken = headless ? enterBackgroundRun() : null;
  let keepBanner = false;
  let ok = false;
  try {
    ensureDb();
    // An injectable's Taken only keeps a question (S-25): on Android, a banner from before the
    // update (no foreground button) stays up, so the dose is not silently forgotten.
    if (r.action === 'MARK_TAKEN') keepBanner = (await markTaken(r)) === 'asked' && AppState.currentState !== 'active';
    else if (r.action === 'FOOD_DAY_DONE') await closeFoodDayFromNotification(r);
    else if (r.action === 'FOOD_MEAL_SKIP') { /* nothing to write: "Skip this meal" only clears this one reminder (MR-8) */ }
    else await snoozeNotification(r.request, r.action === 'SNOOZE_HOUR' ? 'hour' : 'tomorrow');
    ok = true;
    try { Analytics.notifAction({ action: r.action, type: r.data.type || null }); } catch { /* ignore */ }
  } catch { /* never throw out of a notification handler */ } finally {
    if (headless) leaveBackgroundRun(bgToken);
  }
  // Android only auto-dismisses a notification when its BODY is tapped, not a
  // button — clear it so a handled reminder never lingers looking un-acted.
  if (ok && Platform.OS === 'android' && r.id && N && !keepBanner) { try { await N.dismissNotificationAsync(r.id); } catch { /* ignore */ } }
  return ok;
}

// ── Module-scope registration (runs once, when index.js imports this file) ──
let N = null;
try { N = require('expo-notifications'); } catch { N = null; }

async function drainLast() {
  if (!N || !N.getLastNotificationResponseAsync) return;
  try {
    const last = await N.getLastNotificationResponseAsync();
    if (last) await handleNotificationResponse(last);
  } catch { /* ignore */ }
}

if (N) {
  // expo-notifications runs task-manager tasks for button presses on Android
  // only; iOS never does, so don't register there.
  if (Platform.OS === 'android') try {
    const TaskManager = require('expo-task-manager');
    if (!TaskManager.isTaskDefined(TASK_NAME)) {
      TaskManager.defineTask(TASK_NAME, async ({ data }) => {
        // A-110 RG-6: the server's daily silent wake-up → refresh the reminders, nothing else.
        if (isWakePayload(data)) { await refreshNow().catch(() => {}); return; }
        await handleNotificationResponse(data);
      });
    }
    N.registerTaskAsync(TASK_NAME).catch(() => {});
  } catch { /* task-manager unavailable (e.g. Expo Go) — listener + drain still work */ }
  try { N.addNotificationResponseReceivedListener((resp) => { handleNotificationResponse(resp); }); } catch { /* ignore */ }
  drainLast();
  try {
    AppState.addEventListener('change', (st) => {
      if (st !== 'active') return;
      // Gate B 1.3.1 item 7: in the foreground no background run owns the mode any more.
      try { resetBackgroundRun(); } catch { /* ignore */ }
      drainLast();
      if (syncWhenActive) { syncWhenActive = false; requestSync(); }
    });
  } catch { /* ignore */ }
}
