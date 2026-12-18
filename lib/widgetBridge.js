'use strict';
// The widget's side of the app: build the snapshot from the phone's own data and hand it to the native module, or
// wipe it. The data reads are real in the app and injectable in tests (deps). Rules (docs/specs/widget-plano.md):
//  - the neutral snapshot is written whenever the widget may not show data (signed out, replaced phone, wipe);
//  - a wipe point calls clearWidgetData FIRST (generation bump), so a refresh already running never writes after it;
//  - Estimated amount now reads the saved curve selection only, never writes it.
const { widgetMayShowFrom, bumpWidgetGeneration, widgetGeneration, SECRET_KEY, STATE_KEY, REPLAN_KEY } = require('./widgetGuard');
const { buildWidgetSnapshot, neutralSnapshot, ownerTag } = require('./widgetData');
const { validateSnapshot, hasName } = require('./widgetSchema');
const { freeGen, serial } = require('./widgetSerial');

// 16 random bytes as hex (32 characters). randomBytes(n) -> Uint8Array: expo-crypto in the app (lib/widgetRuntime).
function randomSecret(randomBytes) {
  const bytes = randomBytes(16);
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += (bytes[i] & 0xff).toString(16).padStart(2, '0');
  return s;
}

// What the widget keeps between taps: the Desfazer on show (undo), the version of each slot's links (gens), the few
// last takes it can undo (records). Nothing here decides whether a dose is written or undone: the dose row does.
const emptyState = () => ({ undo: null, gens: {}, records: {} });
async function readState(storage) {
  try {
    const raw = await storage.getItem(STATE_KEY);
    const v = raw ? JSON.parse(raw) : null;
    return v && typeof v === 'object' ? { undo: v.undo || null, gens: v.gens || {}, records: v.records || {} } : emptyState();
  } catch { return emptyState(); }
}
async function writeState(storage, st) {
  try { await storage.setItem(STATE_KEY, JSON.stringify(st)); } catch { /* best effort */ }
}
async function getSecret(storage, randomBytes) {
  try { const s = await storage.getItem(SECRET_KEY); if (s) return s; } catch { /* make a new one */ }
  if (!randomBytes) return null; // no source of randomness: no secret, no direct actions
  const s = randomSecret(randomBytes);
  try { await storage.setItem(SECRET_KEY, s); } catch { /* best effort */ }
  return s;
}

// Things to stop when a wipe starts (the debounced refresh timer, lib/widgetRuntime).
const clearHooks = new Set();
function onWidgetClear(fn) { clearHooks.add(fn); return () => clearHooks.delete(fn); }

// Wipe: the generation bumps before anything else, so an in-flight refresh sees it and writes nothing.
async function clearWidgetData({ native, storage } = {}) {
  bumpWidgetGeneration();
  for (const fn of clearHooks) { try { fn(); } catch { /* keep going */ } }
  try { if (native) native.clear(); } catch { /* none */ }
  try { if (storage) await storage.multiRemove([SECRET_KEY, STATE_KEY, REPLAN_KEY]); } catch { /* the next sign-out retries */ }
}

// deps: { native, storage, now(), mayShow() -> bool, readBase(), read() -> inputs (see widgetData), randomBytes(n),
//         undoLive(record) -> bool (optional: is the dose row of a kept Desfazer still the widget's own) }
async function refreshWidget(deps) {
  const g = widgetGeneration();
  const now = deps.now();
  const nativeWrite = (snap) => { try { deps.native.writeSnapshot(JSON.stringify(snap)); } catch { /* the widget keeps the last one */ } };
  let may = false;
  try { may = await deps.mayShow(); } catch { may = false; }
  if (g !== widgetGeneration()) return 'stale';
  const base = await deps.readBase();
  if (g !== widgetGeneration()) return 'stale';
  // WG-23: nothing leaves the app that is outside the closed field list; a discreet snapshot never carries a name.
  const neutral = () => { const n = neutralSnapshot({ ...base, now }); if (!validateSnapshot(n).length && !hasName(n)) nativeWrite(n); return 'neutral'; };
  if (!may) return neutral();
  const secret = await getSecret(deps.storage, deps.randomBytes);
  // A wipe that started while the secret was being made: what was just kept goes too.
  if (g !== widgetGeneration()) { try { await deps.storage.multiRemove([SECRET_KEY]); } catch { /* the next wipe retries */ } return 'stale'; }
  if (!secret) return neutral();
  // The state is read, changed and written inside the same one-at-a-time queue the taps use (lib/widgetSerial), so a
  // Concluir / Desfazer that lands meanwhile is never overwritten. The dose data is read inside the queue too (review of
  // 1.3.3): overlapping refreshes run one after another, each reading fresh data and stamping its own time, so an older
  // snapshot is never written after a newer one.
  let neutralName = null; // the discreet "Total combinado" label of this snapshot's language (lib/widgetSchema)
  const snap = await serial(async () => {
    const input = await deps.read();
    if (g !== widgetGeneration()) return null;
    const at = deps.now();
    const st = await readState(deps.storage);
    let changed = false;
    // A kept Desfazer whose dose row is gone (deleted in the Dose log, undone from Today) goes away with it.
    if (st.undo && deps.undoLive) {
      let live = false;
      try { live = !!deps.undoLive((st.records || {})[st.undo.rec]); } catch { live = false; }
      if (!live) { st.undo = null; changed = true; }
    }
    // A slot whose Concluir key is already used (its dose row deleted or changed in the Dose log, a revoke that reset
    // the versions) gets its next version, so the button keeps working; the tap reads the same number.
    const genFor = (pid, day, ti) => {
      const k = pid + '|' + day + '|' + ti;
      const { gen, rolled } = freeGen(st.gens[k], pid, day, ti, deps.keyUsed);
      if (rolled) { st.gens[k] = gen; changed = true; }
      return gen;
    };
    const built = buildWidgetSnapshot({ ...base, ...input, now: at, secret, owner: ownerTag(input.ownerId), undo: st.undo, undoGens: st.gens, genFor, rev: at, gen: g });
    if (changed && g === widgetGeneration()) await writeState(deps.storage, st);
    try { const tt = input.t || base.t; neutralName = tt ? tt('curve_combined') : null; } catch { neutralName = null; }
    return built;
  });
  if (!snap) return 'stale';
  const problems = validateSnapshot(snap, neutralName);
  // the last gate: nothing awaits between this check and the write
  if (g !== widgetGeneration()) return 'stale';
  if (problems.length || (snap.discreet === true && hasName(snap, neutralName))) return neutral();
  nativeWrite(snap);
  return 'written';
}

// The real wipe (the phone's native module and storage), for the wipe points in App.js / lib/deviceRuntime.
function clearWidgetDataNow() {
  const AsyncStorage = require('@react-native-async-storage/async-storage').default;
  return clearWidgetData({ native: require('../modules/dt-widget'), storage: AsyncStorage });
}

module.exports = { clearWidgetDataNow, refreshWidget, clearWidgetData, onWidgetClear, readState, writeState, getSecret, randomSecret, widgetMayShowFrom };
