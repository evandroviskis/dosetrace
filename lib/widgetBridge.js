'use strict';
// The widget's side of the app: build the snapshot from the phone's own data and hand it to the native module, or
// wipe it. The data reads are real in the app and injectable in tests (deps). Rules (docs/specs/widget-plano.md):
//  - the neutral snapshot is written whenever the widget may not show data (signed out, replaced phone, wipe);
//  - a wipe point calls clearWidgetData FIRST (generation bump), so a refresh already running never writes after it;
//  - Nivel estimado reads the saved curve selection only, never writes it.
const { widgetMayShowFrom, bumpWidgetGeneration, widgetGeneration, SECRET_KEY, STATE_KEY } = require('./widgetGuard');
const { buildWidgetSnapshot, neutralSnapshot, ownerTag } = require('./widgetData');

function randomSecret(rand = Math.random) {
  let s = '';
  for (let i = 0; i < 4; i++) s += Math.floor(rand() * 0x100000000).toString(16).padStart(8, '0');
  return s;
}

async function readState(storage) {
  try { const raw = await storage.getItem(STATE_KEY); const v = raw ? JSON.parse(raw) : null; const e = { undo: null, gens: {}, undone: {}, handled: {}, records: {} }; return v && typeof v === 'object' ? { ...e, undo: v.undo || null, gens: v.gens || {}, undone: v.undone || {}, handled: v.handled || {}, records: v.records || {} } : e; } catch { return { undo: null, gens: {}, undone: {}, handled: {}, records: {} }; }
}
async function writeState(storage, st) {
  try { await storage.setItem(STATE_KEY, JSON.stringify(st)); } catch { /* best effort */ }
}
async function getSecret(storage, rand) {
  try { const s = await storage.getItem(SECRET_KEY); if (s) return s; } catch { /* make a new one */ }
  const s = randomSecret(rand);
  try { await storage.setItem(SECRET_KEY, s); } catch { /* best effort */ }
  return s;
}

// Wipe: the generation bumps before anything else, so an in-flight refresh sees it and writes nothing.
async function clearWidgetData({ native, storage } = {}) {
  bumpWidgetGeneration();
  try { if (native) native.clear(); } catch { /* none */ }
  try { if (storage) await storage.multiRemove([SECRET_KEY, STATE_KEY]); } catch { /* the next sign-out retries */ }
}

// deps: { native, storage, now(), mayShow() -> bool, read() -> inputs (see widgetData), tz() , rand }
async function refreshWidget(deps) {
  const g = widgetGeneration();
  const now = deps.now();
  const nativeWrite = (snap) => { try { deps.native.writeSnapshot(JSON.stringify(snap)); } catch { /* the widget keeps the last one */ } };
  let may = false;
  try { may = await deps.mayShow(); } catch { may = false; }
  if (g !== widgetGeneration()) return 'stale';
  const base = await deps.readBase();
  if (g !== widgetGeneration()) return 'stale';
  if (!may) { nativeWrite(neutralSnapshot({ ...base, now })); return 'neutral'; }
  const secret = await getSecret(deps.storage, deps.rand);
  const st = await readState(deps.storage);
  const input = await deps.read();
  if (g !== widgetGeneration()) return 'stale';
  const snap = buildWidgetSnapshot({ ...base, ...input, now, secret, owner: ownerTag(input.ownerId), undo: st.undo, undoGens: st.gens, rev: now, gen: g });
  // the last gate: nothing awaits between this check and the write
  if (g !== widgetGeneration()) return 'stale';
  nativeWrite(snap);
  return 'written';
}

// The real wipe (the phone's native module and storage), for the wipe points in App.js / lib/deviceRuntime.
function clearWidgetDataNow() {
  const AsyncStorage = require('@react-native-async-storage/async-storage').default;
  return clearWidgetData({ native: require('../modules/dt-widget'), storage: AsyncStorage });
}

module.exports = { clearWidgetDataNow, refreshWidget, clearWidgetData, readState, writeState, getSecret, randomSecret, widgetMayShowFrom };
