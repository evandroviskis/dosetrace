'use strict';
// What a widget tap does (docs/specs/widget-plano.md R3-R9, WG-7..14, WG-40..42). ONE core for the three ways in:
// an iOS link (the app is opened by the system), an Android link (open only, writes nothing) and the Android queue
// drain (the widget's own tap, written by the app in the background). Nothing is written unless: the phone may show
// the widget (guard), the secret and the owner of the link are this account's, the dose is today's, not early, not
// shared by another protocol, not an injectable or insulin (those only open the app, which asks), not already
// concluded, and not handled before. Every effect is in deps so the rules run under node --test.
const { parseWidgetUrl, targetFor } = require('./widgetLinks');
const { SECRET_KEY } = require('./widgetGuard');
const { readState, writeState } = require('./widgetBridge');
const { isEarlyTake } = require('./earlyDose');
const { isInsulinProtocol } = require('./insulinFlag');
const { needsSiteQuestion } = require('./siteQuestion');
const { undoDoseTake, undoRecordFrom } = require('./undoTake');
const { localISO } = require('./localDate');
const { ownerTag } = require('./widgetData');

const sameDay = (ms, dayKey) => localISO(new Date(ms)) === dayKey;
const keyOf = (pid, day, ti, gen) => `widget|${pid}|${day}|${ti}|${gen || 0}`;

// action: { name, pid, day, ti, slot, g, rec, o, s, tapMs }; deps (see tests).
// → { result, target? } with result one of: 'blocked' | 'refused' | 'open' | 'done' | 'duplicate' | 'already' | 'undone' | 'nothing'
async function runWidgetAction(a, deps) {
  const open = (extra = {}) => ({ result: 'open', target: targetFor(a.name === 'undo' ? 'today' : a.name, { nonce: deps.now(), ...extra }) });
  let may = false;
  try { may = await deps.mayShow(); } catch { may = false; }
  if (!may) return { result: 'blocked' };
  // The secret and the owner of this link are this account's (a link kept from another account, a shared screenshot,
  // or another app calling dosetrace://widget/... writes nothing).
  const stored = await deps.storage.getItem(SECRET_KEY);
  if (!stored || a.s !== stored) return { result: 'refused' };
  const ownerId = deps.localOwner();
  if (!ownerId || a.o !== ownerTag(ownerId)) return { result: 'refused' };

  if (a.name === 'conclude') return conclude(a, deps, open);
  if (a.name === 'undo') return undo(a, deps);
  return { result: 'refused' };
}

async function conclude(a, deps, open) {
  const tapMs = Number.isFinite(a.tapMs) ? a.tapMs : deps.now();
  const p = deps.findProtocol(a.pid); // by the cloud / client id, never a local SQLite id
  if (!p) return { result: 'refused' };
  const slot = Number(a.slot);
  const ti = Number(a.ti);
  const ctx = { protocolId: p.id, day: a.day, ti, slot, insulin: isInsulinProtocol(p) };
  // WG-40: only today's slot, and not more than 2 h before it: re-decided at the TAP time, not at the render time.
  if (!sameDay(tapMs, a.day) || !Number.isFinite(slot) || isEarlyTake(slot, tapMs)) return open(ctx);
  // WG-12 / S-25: insulin needs units, an injectable needs its site: the app opens and asks.
  if (isInsulinProtocol(p) || needsSiteQuestion(p.type, p)) return open(ctx);
  // WG-41: another protocol at the same time: Today lets the person choose.
  if (deps.sharesSlot(p, a.day, slot)) return open(ctx);
  const st = await readState(deps.storage);
  const gen = (st.gens && st.gens[`${a.pid}|${a.day}|${ti}`]) || 0;
  const key = keyOf(a.pid, a.day, ti, gen);
  if (st.handled[key]) return { result: 'duplicate' };
  if (Number(a.g || 0) !== gen) return { result: 'duplicate' }; // an older link of a dose that was undone since
  // The slot already has its Taken (Today, a notification, another tap): never a second one.
  if (deps.takenCount(p.id, a.day) > ti) return { result: 'already' };
  st.handled[key] = tapMs;
  const keys = Object.keys(st.handled);
  if (keys.length > 60) for (const k of keys.slice(0, keys.length - 60)) delete st.handled[k];
  await writeState(deps.storage, st);
  let logged = null;
  const code = await deps.concludeSlot({ id: null, claimKey: key, data: { protocolId: p.id, dayKey: a.day, slotMs: slot, ti } }, {
    source: 'widget', tapMs, onLogged: (res) => { logged = res; },
  });
  if (code !== 'logged' || !logged) return { result: code === 'same' ? 'duplicate' : 'nothing' };
  const recId = `${tapMs}-${logged.logId}`;
  const fresh = await readState(deps.storage);
  fresh.undo = { at: tapMs, pid: a.pid, day: a.day, ti, slot, rec: recId, undoGen: gen };
  fresh.records = { ...(fresh.records || {}), [recId]: undoRecordFrom(logged, p.id) };
  const recKeys = Object.keys(fresh.records);
  if (recKeys.length > 5) for (const k of recKeys.slice(0, recKeys.length - 5)) delete fresh.records[k];
  await writeState(deps.storage, fresh);
  return { result: 'done' };
}

async function undo(a, deps) {
  const st = await readState(deps.storage);
  const record = st.records && st.records[a.rec];
  if (!record) return { result: 'nothing' };
  if (st.undone && st.undone[record.logId]) return { result: 'nothing' };
  // The already-undone mark goes to the disk BEFORE the data is touched: a kill in between can never undo twice.
  st.undone = { ...(st.undone || {}), [record.logId]: true };
  await writeState(deps.storage, st);
  const r = undoDoseTake(record, { ...deps.undoDeps, isUndone: () => false, markUndone: () => {} });
  const after = await readState(deps.storage);
  const gk = `${a.pid}|${a.day}|${a.ti}`;
  after.gens = { ...(after.gens || {}), [gk]: ((after.gens && after.gens[gk]) || 0) + 1 };
  if (after.undo && after.undo.rec === a.rec) after.undo = null;
  if (after.records) delete after.records[a.rec];
  await writeState(deps.storage, after);
  if (r.undone && deps.afterUndo) { try { await deps.afterUndo(r.plan); } catch { /* the data is already back */ } }
  return { result: r.undone ? 'undone' : 'nothing' };
}

// A link: iOS runs everything; Android opens only (the queue does the writing), so a link and a queue item for the
// same tap can never write twice.
async function handleWidgetAction(url, deps) {
  const parsed = parseWidgetUrl(url);
  if (!parsed) return { result: 'ignored' };
  const { name, params } = parsed;
  const a = { name, pid: params.pid, day: params.day, ti: Number(params.ti), slot: Number(params.slot), g: params.g, rec: params.rec, o: params.o, s: params.s, tapMs: deps.now() };
  if (name === 'conclude' || name === 'undo') {
    if (deps.os === 'android') {
      const p = a.pid ? deps.findProtocol(a.pid) : null;
      return { result: 'open', target: targetFor('conclude', { protocolId: p ? p.id : null, insulin: !!(p && isInsulinProtocol(p)), day: a.day, ti: a.ti, slot: a.slot, nonce: deps.now() }) };
    }
    return runWidgetAction(a, deps);
  }
  let may = false;
  try { may = await deps.mayShow(); } catch { may = false; }
  if (!may) return { result: 'blocked' };
  const p = params.pid ? deps.findProtocol(params.pid) : null;
  return { result: 'open', target: targetFor(name, { protocolId: p ? p.id : null, nonce: deps.now() }) };
}

// Android: the widget's own tap, kept by the native side as a queue item (docs/specs/widget-snapshot.md). Drained
// when the app wakes (headless task) and when it comes to the front. Each item is answered with done(id, outcome).
async function drainWidgetQueue(deps) {
  let items = [];
  try { const raw = deps.native.readQueue(); items = Array.isArray(raw) ? raw : JSON.parse(raw || '[]'); } catch { items = []; }
  const out = [];
  for (const it of items) {
    let r = { result: 'refused' };
    try {
      r = await runWidgetAction({ name: it.action, pid: it.pid, day: it.day, ti: Number(it.ti), slot: Number(it.slot), g: it.undoGen, rec: it.rec, o: it.owner, s: it.secret, tapMs: Number(it.tapMs) }, deps);
    } catch { r = { result: 'nothing' }; }
    try { deps.native.done(it.id, r.result); } catch { /* the native side expires it */ }
    out.push({ id: it.id, result: r.result });
  }
  return out;
}

module.exports = { handleWidgetAction, drainWidgetQueue, runWidgetAction, keyOf };
