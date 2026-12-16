'use strict';
// What a widget tap does (docs/specs/widget-plano.md R3-R9, WG-7..14, WG-40..42). ONE core for the three ways in:
// an iOS link (the app is opened by the system), an Android link (open only, writes nothing) and the Android queue
// drain (the widget's own tap, written by the app in the background). Nothing is written unless: the phone may show
// the widget (guard), the secret and the owner of the link are this account's, the dose is today's, not early, not
// shared by another protocol, not an injectable or insulin (those only open the app, which asks), and that exact slot
// is still open. The DATABASE decides, never a note kept beside it: a conclude is one row keyed by its source_key
// (a replay finds it and writes nothing), an undo runs only if the dose row it wrote is still there, still Taken, and
// still carries that key, all inside one transaction. Every effect is in deps so the rules run under node --test.
const { parseWidgetUrl, targetFor } = require('./widgetLinks');
const { SECRET_KEY } = require('./widgetGuard');
const { readState, writeState } = require('./widgetBridge');
const { isEarlyTake } = require('./earlyDose');
const { isInsulinProtocol } = require('./insulinFlag');
const { needsSiteQuestion } = require('./siteQuestion');
const { undoDoseTake, undoRecordFrom } = require('./undoTake');
const { localISO } = require('./localDate');
const { ownerTag, UNDO_MS } = require('./widgetData');
const { keyOf, freeGen, serial } = require('./widgetSerial');

const sameDay = (ms, dayKey) => localISO(new Date(ms)) === dayKey;

// WG-11: Today may be sent straight to the site question (take) only for an injectable whose drawn slot is, at the tap
// time, still the open one: Today takes cardPlan(...).next, so any other slot (already taken, another position of a
// twice-daily dose) must open a plain focus. A malformed slot (empty -> 0) never takes.
function mayTake(p, day, slot, ti, tapMs, deps) {
  return needsSiteQuestion(p.type, p) && Number.isFinite(slot) && slot > 0 && Number.isFinite(ti) && ti >= 0 && !deps.sharesSlot(p, day, slot)
    && !!deps.slotOpen(p, day, slot, ti, tapMs);
}

// action: { name, pid, day, ti, slot, g, rec, o, s, tapMs }; deps (see tests).
// → { result, target? } with result one of: 'blocked' | 'refused' | 'open' | 'done' | 'duplicate' | 'already' | 'undone' | 'nothing'
function runWidgetAction(a, deps) { return serial(() => runOne(a, deps)); }

async function runOne(a, deps) {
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
  const slot = a.slot === '' || a.slot == null ? NaN : Number(a.slot);
  const ti = Number(a.ti);
  const ctx = { protocolId: p.id, day: a.day, ti, slot, insulin: isInsulinProtocol(p) };
  // WG-40: only today's slot, and not more than 2 h before it: re-decided at the TAP time, not at the render time.
  if (!sameDay(tapMs, a.day) || !(slot > 0) || isEarlyTake(slot, tapMs)) return open(ctx);
  // WG-12 / S-25: insulin needs units, an injectable needs its site: the app opens and asks.
  if (isInsulinProtocol(p)) return open(ctx);
  // An injectable: Today opens straight on the site question (focusDose.take, the same path as Mark complete); the dose is
  // written only after the answer there.
  // WG-41: a shared slot lets Today choose; a slot that is not the open one opens a plain focus (Today says already taken).
  if (needsSiteQuestion(p.type, p)) return mayTake(p, a.day, slot, ti, tapMs, deps) ? open({ ...ctx, take: true, tapMs }) : open(ctx);
  // A link drawn as open (snapshot mode 'open') only opens the app, here as on Android: never a silent write from it.
  if (a.m === 'o') return open(ctx);
  // WG-41: another protocol at the same time: Today lets the person choose.
  if (deps.sharesSlot(p, a.day, slot)) return open(ctx);
  const st = await readState(deps.storage);
  const gen = (st.gens && st.gens[`${a.pid}|${a.day}|${ti}`]) || 0;
  if (Number(a.g || 0) !== gen) return { result: 'duplicate' }; // an older link of a dose that was undone since
  // WG-12: that exact slot (not "how many doses are Taken") is still the card's open slot: Today, a notification or
  // another tap may have taken it already. The key in the row (source_key, written in the dose's own transaction)
  // is what stops a replay of this very tap, also after a kill between the write and anything noted afterwards.
  if (!deps.slotOpen(p, a.day, slot, ti, tapMs)) return { result: 'already' };
  // The slot is open but this version's key may already be used (the dose row was deleted or changed in the Dose log, or
  // a revoke wiped the state while the tap ledger survived): move to the next version, never stay stuck on a key that
  // only ever answers 'same'. A replay of an old link was refused above; a replay of this very tap finds the slot filled.
  const { gen: useGen } = freeGen(gen, a.pid, a.day, ti, deps.keyUsed);
  const key = keyOf(a.pid, a.day, ti, useGen);
  let logged = null;
  const code = await deps.concludeSlot({ id: null, claimKey: key, data: { protocolId: p.id, dayKey: a.day, slotMs: slot, ti } }, {
    source: 'widget', tapMs, onLogged: (res) => { logged = res; },
  });
  if (code !== 'logged' || !logged) return { result: code === 'same' ? 'duplicate' : 'nothing' };
  const recId = `${tapMs}-${logged.logId}`;
  const fresh = await readState(deps.storage);
  fresh.undo = { at: tapMs, pid: a.pid, day: a.day, ti, slot, rec: recId, undoGen: useGen };
  fresh.gens = { ...(fresh.gens || {}), [`${a.pid}|${a.day}|${ti}`]: useGen };
  fresh.records = { ...(fresh.records || {}), [recId]: undoRecordFrom(logged, p.id, { at: tapMs, sourceKey: key }) };
  const recKeys = Object.keys(fresh.records);
  if (recKeys.length > 5) for (const k of recKeys.slice(0, recKeys.length - 5)) delete fresh.records[k];
  await writeState(deps.storage, fresh);
  return { result: 'done' };
}

// Is this record's dose row still the one the widget wrote: present, not deleted, still Taken, same source_key.
// A row deleted in the Dose log, undone from Today, or flipped back is not: its Undo would credit the vial again.
function rowIsOurs(row, record) {
  return !!(row && row.sync_status !== 'deleted' && row.outcome === 'Taken' && record.sourceKey && row.source_key === record.sourceKey);
}

async function undo(a, deps) {
  const st = await readState(deps.storage);
  const record = st.records && st.records[a.rec];
  if (!record) return { result: 'nothing' };
  const tapMs = Number.isFinite(a.tapMs) ? a.tapMs : deps.now();
  // WG-42: the Desfazer lives for UNDO_MS from the take; a tap queued past it does nothing.
  if (Number.isFinite(record.at) && tapMs - record.at > UNDO_MS) return { result: 'nothing' };
  let r = { undone: false };
  try {
    // The check and the whole undo (row, vial, oral units) in ONE transaction: nothing can run between them.
    r = deps.withTransaction(() => {
      if (!rowIsOurs(deps.getDoseLog(record.logId), record)) return { undone: false };
      return undoDoseTake(record, { ...deps.undoDeps, isUndone: () => false, markUndone: () => {} });
    });
  } catch { return { result: 'nothing' }; } // rolled back: the Desfazer stays for a retry
  const after = await readState(deps.storage);
  const gk = `${a.pid}|${a.day}|${a.ti}`;
  // The row is gone either way (undone now, or already undone / deleted before): a Concluir link of this slot must be
  // a NEW key, the old key stays in the tap ledger.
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
  const a = { name, pid: params.pid, day: params.day, ti: Number(params.ti), slot: params.slot === '' || params.slot == null ? NaN : Number(params.slot), m: params.m, g: params.g, rec: params.rec, o: params.o, s: params.s, tapMs: deps.now() };
  if (name === 'conclude' || name === 'undo') {
    if (deps.os === 'android') {
      const p = a.pid ? deps.findProtocol(a.pid) : null;
      // An injectable inside its window and alone at its time: Today opens straight on the site question, like iOS (nothing is written here).
      const take = !!(a.name === 'conclude' && p && !isInsulinProtocol(p) && sameDay(a.tapMs, a.day)
        && Number.isFinite(a.slot) && !isEarlyTake(a.slot, a.tapMs) && mayTake(p, a.day, a.slot, a.ti, a.tapMs, deps));
      return { result: 'open', target: targetFor('conclude', { protocolId: p ? p.id : null, insulin: !!(p && isInsulinProtocol(p)), take, ...(take ? { tapMs: a.tapMs } : {}), day: a.day, ti: a.ti, slot: a.slot, nonce: deps.now() }) };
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
// when the app wakes (headless task) and when it comes to the front. An item leaves the queue (done) only when it was
// written or refused for good (wrong owner / secret / shape, a dose that is not open any more). A temporary failure (a
// locked database, the guard not ready: 'blocked', a thrown dependency) keeps it queued: the next drain retries, and the
// native busy flag turns into "open the app" after its time. An 'open' (re-decided at the tap time) writes nothing and is
// removed: kept, it could write hours later by itself once the slot stopped being shared. A retry that is
// older than RETRY_MAX_MS is dropped, so a permanent block (signed out) cannot keep an item forever.
const RETRY_MAX_MS = 24 * 60 * 60 * 1000;
const KEEP = new Set(['blocked']); // never 'open': it writes nothing, and a kept one could write hours later, on its own

async function drainWidgetQueue(deps) {
  let items = [];
  try { const raw = deps.native.readQueue(); items = Array.isArray(raw) ? raw : JSON.parse(raw || '[]'); } catch { items = []; }
  const out = [];
  for (const it of items) {
    let r = { result: 'refused' };
    let thrown = false;
    try {
      r = await runWidgetAction({ name: it.action, pid: it.pid, day: it.day, ti: Number(it.ti), slot: Number(it.slot), g: it.undoGen, rec: it.rec, o: it.owner, s: it.secret, tapMs: Number(it.tapMs) }, deps);
    } catch { r = { result: 'nothing' }; thrown = true; }
    const tapMs = Number(it.tapMs);
    const stale = Number.isFinite(tapMs) && deps.now() - tapMs > RETRY_MAX_MS;
    const keep = (thrown || KEEP.has(r.result)) && !stale;
    if (!keep) { try { deps.native.done(it.id, r.result); } catch { /* the native side keeps it for the next drain */ } }
    out.push({ id: it.id, result: r.result, kept: keep });
  }
  return out;
}

module.exports = { handleWidgetAction, drainWidgetQueue, runWidgetAction, keyOf, rowIsOurs };
