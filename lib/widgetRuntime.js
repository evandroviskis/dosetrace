// The widget's real wiring (the pure parts are lib/widgetData, lib/widgetBridge, lib/widgetActions and are tested
// with injected data). This file only reads the phone: the database, the profile, Premium, the saved curve view, the
// language and the theme, and hands them to those modules. Safe to call at any time: with no native module (iOS
// without the extension, Android without the widget, Expo Go) the writes are no-ops.
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Localization from 'expo-localization';
import { getCachedUser, readStoredUser } from './supabase';
import { initDatabase, getActiveProtocols, getHistoryProtocols, getActiveVials, getLogsSince, getLocalDataUserId, getProtocolById, getVialById, updateDoseLog, deleteDoseLog, updateVial, updateProtocol } from './database';
import { getPremiumSnapshot, subscribePremium } from './premiumState';
import { loadCurveView } from './curveViewStore';
import { CURVE_LOG_LOOKBACK_DAYS } from './serumModel';
import { addSyncListener } from './sync';
import { wasDeleted } from './deleteDose';
import { translations } from '../i18n/translations';
import { resolveLanguage, readStoredLanguage, deviceLanguage } from './appLanguage';
import { refreshWidget } from './widgetBridge';
import { buildWidgetSnapshot, neutralSnapshot } from './widgetData';
import { widgetMayShowFrom } from './widgetGuard';
import { levelSelection, makeLevelCalc } from './widgetLevel';
import { handleWidgetAction, drainWidgetQueue } from './widgetActions';
import { parseWidgetUrl } from './widgetLinks';
import { cardPlan } from './dosePageState';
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
  let timeFormat = '24h';
  try { const v = await AsyncStorage.getItem(THEME_KEY); if (v === 'light' || v === 'dark' || v === 'system') theme = v; } catch { /* system */ }
  try { const v = await AsyncStorage.getItem(TIME_FORMAT_KEY); if (v === '12h' || v === '24h') timeFormat = v; } catch { /* 24 h */ }
  let tz = '';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { tz = ''; }
  let profile = {};
  try { const u = await getCachedUser(); profile = (u && u.user_metadata) || {}; } catch { profile = {}; }
  return { language, t: (k) => (translations[language] && translations[language][k]) || (translations.en && translations.en[k]) || k, theme, timeFormat, tz, widgetKind: profile.widgetKind || 'next', showName: profile.widgetShowName === true };
}

async function readData(kindOverride) {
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
  if ((kindOverride || profile.widgetKind) === 'level' && premium) {
    const saved = await loadCurveView(uid); // read only: the widget never changes the person's selection
    level = { protocols: levelSelection({ saved, historyProtocols: history, now }), calc: makeLevelCalc({ anchor: now, logs, historyProtocols: history, language: base.language }) };
  }
  return { ownerId: uid, protocols, logs, vials: vialRows, premium, level };
}

export function refreshWidgetNow() {
  return refreshWidget({ native, storage: AsyncStorage, now: () => Date.now(), mayShow, readBase, read: readData });
}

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

let timer = null;
// Debounced: a burst of changes (a sync pass, several edits) makes one snapshot.
export function scheduleWidgetRefresh(ms = 1200) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { timer = null; refreshWidgetNow().catch(() => {}); }, ms);
}

// The triggers (WG-24 / plan section 2.4): data changes (a sync pass, a dose, the curve selection), the app to the
// front, Premium. Language, theme and the two Ajustes keys call scheduleWidgetRefresh from where they change.
export function startWidgetSync() {
  const offSync = addSyncListener(() => scheduleWidgetRefresh());
  const offPremium = subscribePremium(() => scheduleWidgetRefresh());
  const app = AppState.addEventListener('change', (s) => { if (s === 'active') { scheduleWidgetRefresh(300); if (Platform.OS === 'android') drainWidgetQueueNow().catch(() => {}); } });
  scheduleWidgetRefresh(2500);
  return () => { offSync(); offPremium(); app.remove(); if (timer) { clearTimeout(timer); timer = null; } };
}

function actionDeps(os) {
  const sharesSlot = (p, day, slot) => {
    const uid = p.user_id;
    return getActiveProtocols(uid).some((q) => {
      if (q.id === p.id) return false;
      try { const cp = cardPlan({ protocol: q, logs: getLogsSince(uid, new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString()) || [], nowMs: Date.now() }); return !!(cp && cp.next && cp.next.slotMs === slot); } catch { return false; }
    });
  };
  return {
    os, now: () => Date.now(), storage: AsyncStorage, native,
    mayShow,
    localOwner: () => { try { ensureDb(); return getLocalDataUserId(); } catch { return null; } },
    findProtocol: (pid) => { try { ensureDb(); const u = getLocalDataUserId(); return getActiveProtocols(u).find((p) => p.remote_id === pid || p.client_id === pid) || null; } catch { return null; } },
    sharesSlot,
    takenCount: (protocolId, day) => { try { const p = getProtocolById(protocolId); return (getLogsSince(p.user_id, new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString()) || []).filter((l) => l.protocol_id === protocolId && l.outcome === 'Taken' && String(l.slot_at || l.logged_at).slice(0, 10) === day).length; } catch { return 0; } },
    concludeSlot,
    undoDeps: { getProtocolById, getVialById, getActiveVials, updateDoseLog, deleteDoseLog, updateVial, updateProtocol, wasDeleted },
    afterUndo: async () => { try { require('./sync').notifyDataChanged('dose_logs'); } catch { /* ignore */ } },
  };
}

// A widget link tapped (App.js). → { result, target? }; the caller navigates to target when present.
export async function handleWidgetUrl(url) {
  if (!parseWidgetUrl(url)) return { result: 'ignored' };
  const r = await handleWidgetAction(url, actionDeps(Platform.OS));
  scheduleWidgetRefresh(200);
  return r;
}

// Android: the widget's own taps, kept by the native side; written here when the app wakes or comes to the front.
export async function drainWidgetQueueNow() {
  if (Platform.OS !== 'android') return [];
  const r = await drainWidgetQueue(actionDeps('android'));
  if (r.length) scheduleWidgetRefresh(200);
  return r;
}

// index.js (Android): the headless task the native widget starts after a tap while the app is not running.
export function registerHeadlessWidgetAction() {
  if (Platform.OS !== 'android') return;
  try {
    const { AppRegistry } = require('react-native');
    AppRegistry.registerHeadlessTask(native.HEADLESS_TASK, () => async () => { try { await drainWidgetQueueNow(); } catch { /* the queue stays for the next wake */ } });
  } catch { /* already registered */ }
}
