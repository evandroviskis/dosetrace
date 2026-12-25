// The widget's real wiring (the pure parts are lib/widgetData, lib/widgetBridge, lib/widgetActions and are tested
// with injected data). This file only reads the phone: the database, the profile, Premium, the saved curve view, the
// language and the theme, and hands them to those modules. Safe to call at any time: with no native module (iOS
// without the extension, Android without the widget, Expo Go) the writes are no-ops.
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Localization from 'expo-localization';
import { getCachedUser, readStoredUser } from './supabase';
import * as Crypto from 'expo-crypto';
import { initDatabase, getActiveProtocols, getHistoryProtocols, getActiveVials, getLogsSince, getLocalDataUserId, getProtocolById, getVialById, updateDoseLog, deleteDoseLog, updateVial, updateProtocol, withImmediateTransaction, getDoseLogState, doseLogBySourceKey } from './database';
import { getPremiumSnapshot, subscribePremium } from './premiumState';
import { loadCurveView } from './curveViewStore';
import { CURVE_LOG_LOOKBACK_DAYS } from './serumModel';
import { addSyncListener } from './sync';
import { wasDeleted } from './deleteDose';
import { translations } from '../i18n/translations';
import { resolveLanguage, readStoredLanguage, deviceLanguage } from './appLanguage';
import { storedTimeFormat } from './timeFormat';
import { refreshWidget, onWidgetClear } from './widgetBridge';
import { availableKinds, buildWidgetSnapshot, neutralSnapshot } from './widgetData';
import { widgetMayShowFrom } from './widgetGuard';
import { levelCombined, levelSelection, makeLevelCalc } from './widgetLevel';
import { handleWidgetAction, drainWidgetQueue, rowIsOurs } from './widgetActions';
import { makeActionDeps, makeUndoFollowUp } from './widgetDeps';
import { coalesce, makeScheduler, makeWidgetHandlers } from './widgetFlight';
import { syncAllNotifications } from './notifications';
import { parseWidgetUrl } from './widgetLinks';
import { concludeSlot } from './notificationActions';

const native = require('../modules/dt-widget');
const THEME_KEY = 'dosetrace_theme_mode';
const TIME_FORMAT_KEY = 'dosetrace_time_format';
const WIPE_PENDING_KEY = 'dosetrace_wipe_pending';
const VERDICT_KEY = 'dosetrace_device_verdict';

let dbReady = false;
function ensureDb() {
  if (dbReady) return true;
  try { initDatabase(); dbReady = true; } catch { /* a locked database: the next call retries */ }
  return dbReady;
}

async function mayShow() {
  let user = null;
  try { user = await readStoredUser(); } catch { user = null; }
  if (!user) return false;
  let localOwner = null; let ownerUnread = false;
  if (ensureDb()) { try { localOwner = getLocalDataUserId(); } catch { ownerUnread = true; } } else ownerUnread = true;
  let verdict = null;
  try { const raw = await AsyncStorage.getItem(VERDICT_KEY); verdict = raw ? JSON.parse(raw) : null; } catch { verdict = null; }
  let wipePending = null;
  try { wipePending = await AsyncStorage.getItem(WIPE_PENDING_KEY); } catch { wipePending = 'unknown'; }
  return widgetMayShowFrom({ user, localOwner, ownerUnread, verdict, wipePending });
}

async function readBase() {
  const stored = await readStoredLanguage(AsyncStorage);
  const language = resolveLanguage(stored, deviceLanguage(Localization));
  let theme = 'system';
  let timeFormat = 'auto';
  try { const v = await AsyncStorage.getItem(THEME_KEY); if (v === 'light' || v === 'dark' || v === 'system') theme = v; } catch { /* system */ }
  try { timeFormat = storedTimeFormat(await AsyncStorage.getItem(TIME_FORMAT_KEY)); } catch { /* auto */ }
  let tz = '';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { tz = ''; }
  let profile = {};
  try { const u = await getCachedUser(); profile = (u && u.user_metadata) || {}; } catch { profile = {}; }
  return { language, t: (k) => (translations[language] && translations[language][k]) || (translations.en && translations.en[k]) || k, theme, timeFormat, tz, widgetKind: profile.widgetKind || 'next', showName: profile.widgetShowName === true };
}

// needLevel: the saved estimate selection and its calculator are read too (the widget set to Quantidade estimada, or the
// Ajustes list asking which options have content). A free person gets them as well: the row keeps its Premium mark.
async function readData(kindOverride, needLevel = false) {
  const user = await getCachedUser();
  if (!user || !user.id || !ensureDb()) throw new Error('no data');
  const uid = user.id;
  const now = Date.now();
  const protocols = getActiveProtocols(uid);
  const history = getHistoryProtocols(uid);
  const logs = getLogsSince(uid, new Date(now - CURVE_LOG_LOOKBACK_DAYS * 24 * 3600 * 1000).toISOString()) || [];
  const vialRows = getActiveVials(uid) || [];
  const premium = (() => { const s = getPremiumSnapshot(); return !!(s && s.uid === uid && s.premium); })();
  const profile = user.user_metadata || {};
  const base = await readBase();
  let level = null;
  if (needLevel || (kindOverride || profile.widgetKind) === 'level') {
    const saved = await loadCurveView(uid); // read only: the widget never changes the person's selection
    level = { protocols: levelSelection({ saved, historyProtocols: history, now }), showCombined: levelCombined(saved), calc: makeLevelCalc({ anchor: now, logs, historyProtocols: history, language: base.language, t: base.t }) };
  }
  return { ownerId: uid, protocols, logs, vials: vialRows, premium, level };
}

// One refresh at a time; a call that arrives meanwhile asks for ONE more run, which reads fresh data (review of 1.3.3:
// overlapping refreshes could finish out of order). refreshWidgetCoalesced is defined after the function below.
export function refreshWidgetNow() {
  return refreshWidgetCoalesced();
}

function refreshWidgetOnce() {
  return refreshWidget({
    native, storage: AsyncStorage, now: () => Date.now(), mayShow, readBase, read: readData,
    randomBytes: (n) => Crypto.getRandomBytes(n),
    keyUsed: (k) => { try { return !!doseLogBySourceKey(k); } catch { return false; } },
    undoLive: (record) => { try { return !!record && rowIsOurs(getDoseLogState(record.logId), record); } catch { return true; } },
  });
}

const refreshWidgetCoalesced = coalesce(refreshWidgetOnce);

// Ajustes > Widget: the same builder, for the person's own data and the choice being made (nothing is written to the
// phone's widget). The first entry is what the widget shows right now.
export async function previewWidget({ widgetKind, showName }) {
  const base = { ...(await readBase()), widgetKind, showName };
  const now = Date.now();
  let data = null;
  try { data = await readData(widgetKind); } catch { data = null; }
  if (!data) return neutralSnapshot({ ...base, now });
  return buildWidgetSnapshot({ ...base, ...data, now, secret: '', owner: '', undo: null, undoGens: {}, rev: now, gen: 0 });
}

// Ajustes > Widget: the options that have something to show for this person (lib/widgetData availableKinds, the widget's own
// rules). null when the data cannot be read (the screen then lists every option, as before).
export async function availableWidgetKinds() {
  try {
    const base = await readBase();
    const data = await readData(undefined, true);
    return availableKinds({ ...base, ...data, now: Date.now(), secret: '', owner: '', undo: null, undoGens: {}, rev: 0, gen: 0 });
  } catch { return null; }
}

// Debounced: a burst of changes (a sync pass, several edits) makes one snapshot. A wipe cancels a pending one.
const scheduler = makeScheduler(() => refreshWidgetNow());
onWidgetClear(() => scheduler.cancel());
export function scheduleWidgetRefresh(ms = 1200) { scheduler.schedule(ms); }

// The triggers (WG-24 / plan section 2.4): data changes (a sync pass, a dose, the curve selection), the app to the
// front, Premium. Language, theme and the two Ajustes keys call scheduleWidgetRefresh from where they change.
export function startWidgetSync() {
  const offSync = addSyncListener(() => scheduleWidgetRefresh());
  const offPremium = subscribePremium(() => scheduleWidgetRefresh());
  const app = AppState.addEventListener('change', (s) => { if (s === 'active') { scheduleWidgetRefresh(300); undoFollowUp.onActive().catch(() => {}); if (Platform.OS === 'android') drainWidgetQueueNow().catch(() => {}); } });
  undoFollowUp.onActive().catch(() => {});
  scheduleWidgetRefresh(2500);
  return () => { offSync(); offPremium(); app.remove(); scheduler.cancel(); };
}

// WG-42: the widget's Desfazer re-plans the reminders and syncs like Today's own Undo (lib/widgetDeps).
const undoFollowUp = makeUndoFollowUp({
  storage: AsyncStorage,
  isActive: () => AppState.currentState === 'active',
  replanLocal: () => syncAllNotifications(),
  replan: async () => { await syncAllNotifications(); require('./sync').requestSync(); },
  notifyDataChanged: () => require('./sync').notifyDataChanged('dose_logs'),
});

function actionDeps(os) {
  const reads = makeActionDeps({
    now: () => Date.now(), ensureDb, getLocalDataUserId, getActiveProtocols, getProtocolById, getLogsSince,
  });
  return {
    ...reads, os, storage: AsyncStorage, native, mayShow, concludeSlot,
    keyUsed: (k) => { try { return !!doseLogBySourceKey(k); } catch { return false; } },
    withTransaction: withImmediateTransaction,
    getDoseLog: getDoseLogState,
    undoDeps: { getProtocolById, getVialById, getActiveVials, updateDoseLog, deleteDoseLog, updateVial, updateProtocol, wasDeleted },
    afterUndo: undoFollowUp.afterUndo,
  };
}

// A widget link tapped (App.js) → { result, target? }; the caller navigates to target when present. A link delivered
// twice runs once; the queue of the Android widget drains one run at a time (lib/widgetFlight).
const handlers = makeWidgetHandlers({
  handleWidgetAction, drainWidgetQueue, parseWidgetUrl, buildDeps: actionDeps, platform: Platform.OS,
  afterRun: () => scheduleWidgetRefresh(200), now: () => Date.now(),
});
export const handleWidgetUrl = handlers.handleWidgetUrl;
export const drainWidgetQueueNow = handlers.drainWidgetQueueNow;

// index.js (Android): the headless task the native widget starts after a tap while the app is not running.
export function registerHeadlessWidgetAction() {
  if (Platform.OS !== 'android') return;
  try {
    const { AppRegistry } = require('react-native');
    // The widget is refreshed here, inside the task, not by the debounced timer afterRun sets: React Native stops the JS
    // timers once the task ends, so a timer-driven refresh would never show the result (Desfazer, the next dose).
    AppRegistry.registerHeadlessTask(native.HEADLESS_TASK, () => async () => {
      try { const done = await drainWidgetQueueNow(); if (done && done.length) await refreshWidgetNow(); } catch { /* the queue stays for the next wake */ }
    });
  } catch { /* already registered */ }
}
