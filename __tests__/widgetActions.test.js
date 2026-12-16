'use strict';
// What a widget tap may write (plan R3-R9, WG-7..14, WG-40..42): guards, secret, owner, today-only, early, shared slot,
// injectable / insulin only open, Taken-count, duplicates with undoGen, undo with the disk mark, Android queue.
const test = require('node:test');
const assert = require('node:assert/strict');
const { handleWidgetAction, drainWidgetQueue } = require('../lib/widgetActions');
const { parseWidgetUrl, targetFor } = require('../lib/widgetLinks');
const { ownerTag } = require('../lib/widgetData');
const { SECRET_KEY } = require('../lib/widgetGuard');
const { readState } = require('../lib/widgetBridge');

const at = (h, m = 0) => new Date(2026, 11, 15, h, m).getTime();
const DAY = '2026-12-15';
const ORAL = { id: 2, remote_id: 'rid-2', type: 'oral', user_id: 'u1' };
const INJ = { id: 1, remote_id: 'rid-1', type: 'rtu', user_id: 'u1' };
const INS = { id: 7, remote_id: 'rid-7', type: 'rtu', is_insulin: 1, insulin_kind: 'basal', user_id: 'u1' };

// A small phone database: dose rows keyed by id with their source_key, the tap ledger, one vial. The fakes mirror the
// real contracts: concludeSlot finds a replayed key (the ledger survives an Undo), undo functions write the same rows.
function world(over = {}) {
  const m = new Map([[SECRET_KEY, 'sec']]);
  const storage = { getItem: async (k) => (m.has(k) ? m.get(k) : null), setItem: async (k, v) => { m.set(k, v); }, multiRemove: async (ks) => ks.forEach((k) => m.delete(k)) };
  const calls = { conclude: [], done: [], undoOps: [], tx: 0, after: 0 };
  const db = { rows: new Map(), ledger: new Set(), nextId: 55, vial: { id: 5, doses_taken: 3, active: 1 }, open: true };
  const protos = [ORAL, INJ, INS];
  let nowMs = at(20, 1);
  const w = {
    calls, storage, m, db, setNow: (v) => { nowMs = v; },
    now: () => nowMs, os: 'ios',
    mayShow: async () => true,
    localOwner: () => 'u1',
    findProtocol: (pid) => protos.find((p) => p.remote_id === pid || p.client_id === pid) || null,
    sharesSlot: () => false,
    slotOpen: () => db.open,
    keyUsed: (k) => db.ledger.has(k), // the tap ledger and the rows: a deleted row's key stays
    concludeSlot: async (r, o) => {
      calls.conclude.push({ r, o });
      if (db.ledger.has(r.claimKey)) return 'same';
      const id = db.nextId++;
      db.ledger.add(r.claimKey);
      db.rows.set(id, { id, outcome: 'Taken', sync_status: 'pending', source_key: r.claimKey });
      db.vial.doses_taken += 1;
      o.onLogged({ logId: id, vialId: 5, prevVialDosesTaken: db.vial.doses_taken - 1 });
      return 'logged';
    },
    withTransaction: (fn) => { calls.tx += 1; return fn(); },
    getDoseLog: (id) => db.rows.get(id) || null,
    undoDeps: {
      getProtocolById: () => ({ id: 2, user_id: 'u1' }), getVialById: () => db.vial, getActiveVials: () => [db.vial],
      updateDoseLog: () => {}, deleteDoseLog: (id) => { calls.undoOps.push(['del', id]); db.rows.get(id).sync_status = 'deleted'; },
      updateVial: (id, f) => { calls.undoOps.push(['vial', id, f]); Object.assign(db.vial, f); }, updateProtocol: () => {}, wasDeleted: () => false,
    },
    afterUndo: async () => { calls.after += 1; },
    native: { readQueue: () => [], done: (id, o) => calls.done.push([id, o]) },
    ...over,
  };
  return w;
}
const link = (name, o = {}) => {
  const q = { pid: 'rid-2', day: DAY, ti: 0, slot: at(20), o: ownerTag('u1'), s: 'sec', g: 0, ...o };
  return `dosetrace://widget/${name}?` + Object.entries(q).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
};

test('links: parse, unknown names are ignored, a non-widget link is not ours', () => {
  assert.equal(parseWidgetUrl('dosetrace://widget/nope'), null);
  assert.equal(parseWidgetUrl('dosetrace://confirm-email?token_hash=x'), null);
  assert.equal(parseWidgetUrl(link('conclude')).params.pid, 'rid-2');
  assert.deepEqual(targetFor('food').screen, 'FoodChat');
  assert.equal(targetFor('glucose').params.params.glucoseSheet.nonce > 0, true);
});

test('WG-7 a valid Concluir on a plain dose writes one Taken at the tap time, from the widget', async () => {
  const w = world();
  const r = await handleWidgetAction(link('conclude'), w);
  assert.equal(r.result, 'done');
  assert.equal(w.calls.conclude.length, 1);
  assert.equal(w.calls.conclude[0].o.source, 'widget');
  assert.equal(w.calls.conclude[0].o.tapMs, at(20, 1));
  assert.equal(w.calls.conclude[0].r.data.protocolId, 2, 'resolved from the cloud id, not a local id in the link');
  const st = await readState(w.storage);
  assert.equal(st.undo.pid, 'rid-2');
  assert.ok(st.records[st.undo.rec]);
});

test('a wrong or missing secret, a wrong owner, or a blocked phone write nothing', async () => {
  for (const [name, over, o] of [['secret', {}, { s: 'bad' }], ['owner', {}, { o: ownerTag('u2') }], ['blocked', { mayShow: async () => false }, {}], ['no local owner', { localOwner: () => null }, {}], ['unknown protocol', {}, { pid: 'ghost' }]]) {
    const w = world(over);
    const r = await handleWidgetAction(link('conclude', o), w);
    assert.notEqual(r.result, 'done', name);
    assert.equal(w.calls.conclude.length, 0, name);
  }
});

test('WG-40 the guard runs at the TAP time: before slot - 2 h, or a slot of another day, only opens the app', async () => {
  const early = world(); early.setNow(at(17, 0));
  const r1 = await handleWidgetAction(link('conclude'), early);
  assert.equal(r1.result, 'open');
  assert.equal(r1.target.params.screen, 'Today');
  assert.equal(early.calls.conclude.length, 0);
  const ok = world(); ok.setNow(at(18, 0));
  assert.equal((await handleWidgetAction(link('conclude'), ok)).result, 'done', 'exactly 2 h before is allowed');
  const yesterday = world();
  assert.equal((await handleWidgetAction(link('conclude', { day: '2026-12-14', slot: at(20) - 86400000 }), yesterday)).result, 'open');
  assert.equal(yesterday.calls.conclude.length, 0);
});

test('WG-12 / S-25 an insulin or an injectable only opens the app (its dose sheet or its site question), never writes', async () => {
  const ins = world();
  const a = await handleWidgetAction(link('conclude', { pid: 'rid-7' }), ins);
  assert.equal(a.result, 'open');
  assert.ok(a.target.params.params.insulinSheet);
  const inj = world();
  const b = await handleWidgetAction(link('conclude', { pid: 'rid-1' }), inj);
  assert.equal(b.result, 'open');
  assert.equal(inj.calls.conclude.length + ins.calls.conclude.length, 0);
});

test('WG-11 an injectable Concluir asks the site question (take focus); an early or shared one only focuses Today', async () => {
  const inj = world();
  const b = await handleWidgetAction(link('conclude', { pid: 'rid-1' }), inj);
  const f = b.target.params.params.focusDose;
  assert.equal(f.take, true, 'the app opens straight on the where-was-it-injected question');
  assert.equal(inj.calls.conclude.length, 0);
  const early = world(); early.setNow(at(10, 0));
  const e = await handleWidgetAction(link('conclude', { pid: 'rid-1' }), early);
  assert.equal(e.result, 'open');
  assert.notEqual(e.target.params.params.focusDose && e.target.params.params.focusDose.take, true, 'an early dose only opens Today');
});

test('WG-41 two protocols at the same time: opens Today, writes nothing', async () => {
  const w = world({ sharesSlot: () => true });
  assert.equal((await handleWidgetAction(link('conclude'), w)).result, 'open');
  assert.equal(w.calls.conclude.length, 0);
});

test('R5 a second tap of the same link (or a queue replay) writes once; a slot already Taken is refused', async () => {
  const w = world();
  assert.equal((await handleWidgetAction(link('conclude'), w)).result, 'done');
  w.db.open = false; // the slot is filled now: a replay of the very same tap finds it taken
  assert.equal((await handleWidgetAction(link('conclude'), w)).result, 'already');
  assert.equal(w.db.rows.size, 1);
  const taken = world(); taken.db.open = false;
  assert.equal((await handleWidgetAction(link('conclude'), taken)).result, 'already');
  assert.equal(taken.calls.conclude.length, 0);
});

test('R5 a dose deleted in the Dose log: a fresh Concluir writes again (the old key stays in the ledger), the old link does not', async () => {
  const w = world();
  assert.equal((await handleWidgetAction(link('conclude'), w)).result, 'done');
  w.db.rows.get(55).sync_status = 'deleted'; // deleted in the Dose log; the slot is open again, the key is still in the ledger
  w.db.open = true;
  assert.equal((await handleWidgetAction(link('conclude'), w)).result, 'done', 'the link of the open slot writes with a new key');
  assert.equal(w.db.rows.size, 2);
  assert.equal((await readState(w.storage)).gens['rid-2|' + DAY + '|0'], 1, 'the slot moved to the next version');
  assert.equal((await handleWidgetAction(link('conclude'), w)).result, 'duplicate', 'a replay of the old link (g 0) is refused by the version check');
  w.db.open = false;
  assert.equal((await handleWidgetAction(link('conclude', { g: 1 }), w)).result, 'already', 'and the slot is filled now');
  assert.equal(w.db.rows.size, 2);
});

test('R5 a revoke wiped the widget state but the ledger survives: the same day Concluir still writes', async () => {
  const w = world();
  assert.equal((await handleWidgetAction(link('conclude'), w)).result, 'done');
  w.db.rows.get(55).sync_status = 'deleted';
  w.m.delete(require('../lib/widgetGuard').STATE_KEY); // gens are back to 0
  w.m.set(SECRET_KEY, 'sec');
  assert.equal((await handleWidgetAction(link('conclude'), w)).result, 'done');
  assert.equal(w.db.rows.size, 2);
  assert.equal((await readState(w.storage)).gens['rid-2|' + DAY + '|0'], 1);
});

test('WG-10 / WG-42 Desfazer: undoes through the shared executor, the mark is on disk first, and an old Concluir link no longer works', async () => {
  const w = world();
  await handleWidgetAction(link('conclude'), w);
  const st = await readState(w.storage);
  const u = link('undo', { rec: st.undo.rec });
  const r = await handleWidgetAction(u, w);
  assert.equal(r.result, 'undone');
  assert.deepEqual(w.calls.undoOps.map((o) => o[0]), ['del', 'vial']);
  const after = await readState(w.storage);
  assert.equal(after.undo, null);
  assert.equal((await handleWidgetAction(u, w)).result, 'nothing', 'the same Desfazer never undoes twice');
  assert.equal(w.calls.undoOps.length, 2);
  assert.equal((await handleWidgetAction(link('conclude'), w)).result, 'duplicate', 'the old link (undoGen 0) is dead after an undo');
  assert.equal((await handleWidgetAction(link('conclude', { g: 1 }), w)).result, 'done', 'the new link (undoGen 1) works again');
});

test('shortcuts and Premium links open their screen; blocked when the phone may not show data', async () => {
  const w = world();
  assert.equal((await handleWidgetAction(link('food'), w)).target.screen, 'FoodChat');
  assert.equal((await handleWidgetAction(link('premium'), w)).target.screen, 'Paywall');
  const b = world({ mayShow: async () => false });
  assert.equal((await handleWidgetAction(link('food'), b)).result, 'blocked');
});

test('Android: a conclude link only opens (the queue writes); the queue drains with the tap time and answers done()', async () => {
  const w = world({ os: 'android' });
  const r = await handleWidgetAction(link('conclude'), w);
  assert.equal(r.result, 'open');
  assert.equal(w.calls.conclude.length, 0);
  w.native = { readQueue: () => [{ id: 'q1', action: 'conclude', pid: 'rid-2', day: DAY, ti: 0, slot: at(20), undoGen: 0, tapMs: at(19, 58), owner: ownerTag('u1'), secret: 'sec' }, { id: 'q2', action: 'conclude', pid: 'rid-2', day: DAY, ti: 0, slot: at(20), undoGen: 0, tapMs: at(19, 59), owner: ownerTag('u1'), secret: 'bad' }], done: (id, o) => w.calls.done.push([id, o]) };
  const out = await drainWidgetQueue(w);
  assert.deepEqual(out.map((x) => x.result), ['done', 'refused']);
  assert.equal(w.calls.conclude[0].o.tapMs, at(19, 58), 'the dose is stamped with the tap, not with the drain');
  assert.deepEqual(w.calls.done.map((d) => d[0]), ['q1', 'q2']);
});

// ── senior review fixes: the dose row decides ─────────────────────────────────────────────────────────────────────

test('two Desfazer taps running at once credit the vial once (the link delivered twice, or the queue and a link)', async () => {
  const w = world();
  await handleWidgetAction(link('conclude'), w);
  const st = await readState(w.storage);
  const u = link('undo', { rec: st.undo.rec });
  const before = w.db.vial.doses_taken;
  const rs = await Promise.all([handleWidgetAction(u, w), handleWidgetAction(u, w), handleWidgetAction(u, w)]);
  assert.deepEqual(rs.map((r) => r.result).sort(), ['nothing', 'nothing', 'undone']);
  assert.equal(w.calls.undoOps.filter((o) => o[0] === 'vial').length, 1);
  assert.equal(w.db.vial.doses_taken, before - 1, 'one dose given back, not three');
  assert.equal(w.calls.after, 1);
});

test('after a restart the Desfazer of a dose deleted in the Dose log does nothing (the row decides, not a memory)', async () => {
  const w = world();
  await handleWidgetAction(link('conclude'), w);
  const st = await readState(w.storage);
  w.db.rows.get(55).sync_status = 'deleted'; // deleted in the Dose log; the widget's own state still holds the record
  const r = await handleWidgetAction(link('undo', { rec: st.undo.rec }), w);
  assert.equal(r.result, 'nothing');
  assert.deepEqual(w.calls.undoOps, [], 'no vial credit, no row written back');
  const after = await readState(w.storage);
  assert.equal(after.undo, null, 'the Desfazer is gone with its dose');
  assert.equal((await handleWidgetAction(link('conclude', { g: 1 }), w)).result, 'done', 'and the slot can be concluded again with a new key');
});

test('a row hard-deleted by a pushed undo, a row turned back to Skipped, or another key: nothing is undone', async () => {
  for (const mutate of [(db) => db.rows.delete(55), (db) => { db.rows.get(55).outcome = 'Skipped'; }, (db) => { db.rows.get(55).source_key = 'someone-else'; }]) {
    const w = world();
    await handleWidgetAction(link('conclude'), w);
    const st = await readState(w.storage);
    mutate(w.db);
    assert.equal((await handleWidgetAction(link('undo', { rec: st.undo.rec }), w)).result, 'nothing');
    assert.deepEqual(w.calls.undoOps, []);
  }
});

test('the check and the undo run inside one transaction; a failing write rolls back and keeps the Desfazer', async () => {
  const w = world();
  await handleWidgetAction(link('conclude'), w);
  const st = await readState(w.storage);
  assert.equal(w.calls.tx, 0);
  w.withTransaction = (fn) => { w.calls.tx += 1; throw new Error('database is locked'); };
  assert.equal((await handleWidgetAction(link('undo', { rec: st.undo.rec }), w)).result, 'nothing');
  assert.equal(w.calls.tx, 1);
  const kept = await readState(w.storage);
  assert.ok(kept.undo && kept.records[kept.undo.rec], 'still there for a retry');
});

test('a kill between the claim and the write does not block the slot: nothing was claimed, the next tap writes', async () => {
  const w = world();
  const real = w.concludeSlot;
  w.concludeSlot = async () => { throw new Error('killed'); };
  await assert.rejects(handleWidgetAction(link('conclude'), w));
  w.concludeSlot = real;
  assert.equal((await handleWidgetAction(link('conclude'), w)).result, 'done');
  assert.equal(w.db.rows.size, 1);
});

test('the same tap replayed after the app was killed right after the write writes nothing (the key is in the row)', async () => {
  const w = world();
  await handleWidgetAction(link('conclude'), w);
  w.m.delete('dosetrace_widget_state'); // the state the widget kept is gone; the row and its key are not
  w.db.open = false; // and the dose is in the row, so the slot is filled
  assert.equal((await handleWidgetAction(link('conclude'), w)).result, 'already');
  assert.equal(w.db.rows.size, 1);
});

test('the Desfazer only lives for its window: a queued tap later than 10 minutes after the take does nothing', async () => {
  const w = world();
  await handleWidgetAction(link('conclude'), w);
  const st = await readState(w.storage);
  w.setNow(at(20, 1) + 10 * 60 * 1000 + 1000);
  assert.equal((await handleWidgetAction(link('undo', { rec: st.undo.rec }), w)).result, 'nothing');
  assert.deepEqual(w.calls.undoOps, []);
  const inTime = world();
  await handleWidgetAction(link('conclude'), inTime);
  const st2 = await readState(inTime.storage);
  inTime.setNow(at(20, 1) + 9 * 60 * 1000);
  assert.equal((await handleWidgetAction(link('undo', { rec: st2.undo.rec }), inTime)).result, 'undone');
});

test('a queued Desfazer is judged at ITS tap time, not at the drain time', async () => {
  const w = world();
  await handleWidgetAction(link('conclude'), w);
  const st = await readState(w.storage);
  w.setNow(at(21, 30)); // the drain runs much later
  w.native = { readQueue: () => [{ id: 'u1', action: 'undo', pid: 'rid-2', day: DAY, ti: 0, slot: at(20), rec: st.undo.rec, tapMs: at(20, 5), owner: ownerTag('u1'), secret: 'sec' }], done: (id, o) => w.calls.done.push([id, o]) };
  assert.deepEqual((await drainWidgetQueue(w)).map((x) => x.result), ['undone']);
});

test('a slot that is not open any more (another take, another position) is refused; nothing is written', async () => {
  const w = world();
  w.db.open = false;
  assert.equal((await handleWidgetAction(link('conclude'), w)).result, 'already');
  assert.equal(w.calls.conclude.length, 0);
  const asked = [];
  const v = world({ slotOpen: (p, day, slot, ti, tapMs) => { asked.push([p.id, day, slot, ti, tapMs]); return true; } });
  await handleWidgetAction(link('conclude', { ti: 1 }), v);
  assert.deepEqual(asked, [[2, DAY, at(20), 1, at(20, 1)]], 'the exact slot and tap time are checked');
});

test('a widget action that hangs is given up on after the guard, and the ones behind it still run', async () => {
  const { makeSerial } = require('../lib/widgetSerial');
  const serial = makeSerial({ timeoutMs: 20 });
  const hung = serial(() => new Promise(() => {}));
  const next = serial(async () => 'ran');
  await assert.rejects(hung, /timed out/);
  assert.equal(await next, 'ran');
  assert.equal(await serial(async () => 'again'), 'again', 'a fast run is not cut');
});

// ── senior review round 4: a temporary failure never drops a tap ─────────────────────────────────────────────────────

test('a drain whose dependencies throw leaves the item queued (done() is not called); an open tap keeps its flag; a final refusal is removed', async () => {
  const w = world({ os: 'android' });
  const item = (id, extra = {}) => ({ id, action: 'conclude', pid: 'rid-2', day: DAY, ti: 0, slot: at(20), undoGen: 0, tapMs: at(19, 58), owner: ownerTag('u1'), secret: 'sec', ...extra });
  w.native = { readQueue: () => [item('t1')], done: (id, o) => w.calls.done.push([id, o]) };
  w.mayShow = async () => false; // a temporary ensureDb failure answers blocked
  let out = await drainWidgetQueue(w);
  assert.equal(out[0].result, 'blocked');
  assert.deepEqual(w.calls.done, [], 'blocked: the item stays queued');
  w.mayShow = async () => { throw new Error('db locked'); };
  out = await drainWidgetQueue(w);
  assert.deepEqual(w.calls.done, [], 'a thrown dependency: the item stays queued');
  // open (re-decided at the tap time): nothing is written and it is NOT kept (a kept one could write hours later, alone)
  w.mayShow = async () => true;
  w.native = { readQueue: () => [item('t2', { tapMs: at(17, 0) })], done: (id, o) => w.calls.done.push([id, o]) }; // 3 h early
  out = await drainWidgetQueue(w);
  assert.equal(out[0].result, 'open');
  assert.deepEqual(w.calls.done, [['t2', 'open']], 'open: removed, never kept');
  w.calls.done.length = 0;
  // final answers are removed
  w.native = { readQueue: () => [item('t3', { secret: 'bad' }), item('t4')], done: (id, o) => w.calls.done.push([id, o]) };
  out = await drainWidgetQueue(w);
  assert.deepEqual(w.calls.done.map((d) => d[0]), ['t3', 't4']);
  assert.deepEqual(out.map((x) => x.result), ['refused', 'done']);
});

test('once the cause is gone the next drain empties the queue', async () => {
  const w = world({ os: 'android' });
  const queue = [{ id: 'k1', action: 'conclude', pid: 'rid-2', day: DAY, ti: 0, slot: at(20), undoGen: 0, tapMs: at(19, 58), owner: ownerTag('u1'), secret: 'sec' }];
  w.native = { readQueue: () => queue.slice(), done: (id) => { const i = queue.findIndex((q) => q.id === id); if (i >= 0) queue.splice(i, 1); } };
  w.mayShow = async () => { throw new Error('db locked'); };
  await drainWidgetQueue(w);
  assert.equal(queue.length, 1);
  w.mayShow = async () => true;
  const out = await drainWidgetQueue(w);
  assert.equal(out[0].result, 'done');
  assert.equal(queue.length, 0);
});

test('Android: an injectable Concluir link opens Today straight on the site question (take), writing nothing; early or shared only focuses', async () => {
  const inj = world({ os: 'android' });
  const b = await handleWidgetAction(link('conclude', { pid: 'rid-1' }), inj);
  assert.equal(b.result, 'open');
  assert.equal(b.target.params.params.focusDose.take, true);
  assert.equal(inj.calls.conclude.length, 0);
  const early = world({ os: 'android' }); early.setNow(at(10, 0));
  const e = await handleWidgetAction(link('conclude', { pid: 'rid-1' }), early);
  assert.notEqual(e.target.params.params.focusDose && e.target.params.params.focusDose.take, true);
  const shared = world({ os: 'android', sharesSlot: () => true });
  const s = await handleWidgetAction(link('conclude', { pid: 'rid-1' }), shared);
  assert.notEqual(s.target.params.params.focusDose && s.target.params.params.focusDose.take, true);
});

// Senior review (2026-12-15): take only when Today will take exactly the drawn slot; the tap time travels to the take;
// an "open" link never writes an oral dose, on both platforms.
for (const os of ['ios', 'android']) {
  test(`${os}: take only when the drawn slot is still the open one (WG-11); a stale slot opens a plain focus so Today says already taken`, async () => {
    const stale = world({ os, slotOpen: () => false });
    const r = await handleWidgetAction(link('conclude', { pid: 'rid-1' }), stale);
    assert.equal(r.result, 'open');
    assert.notEqual(r.target.params.params.focusDose.take, true, 'already taken elsewhere: no take, the already-taken toast path runs');
    assert.equal(stale.calls.conclude.length, 0);
    const ok = world({ os });
    assert.equal((await handleWidgetAction(link('conclude', { pid: 'rid-1' }), ok)).target.params.params.focusDose.take, true, 'normal case still takes');
  });

  test(`${os}: a twice-daily injectable whose next slot is not the drawn one gets no take (slotOpen asked with the drawn slot, position and tap time)`, async () => {
    const asked = [];
    const w = world({ os, slotOpen: (p, day, slot, ti, tapMs) => { asked.push([day, slot, ti, tapMs]); return slot === at(20); } });
    const drawn = await handleWidgetAction(link('conclude', { pid: 'rid-1', slot: at(21), ti: 1 }), w);
    assert.notEqual(drawn.target.params.params.focusDose.take, true);
    assert.deepEqual(asked[0], [DAY, at(21), 1, at(20, 1)]);
  });

  test(`${os}: an empty or malformed slot never gets take`, async () => {
    for (const slot of ['', 'abc']) {
      const w = world({ os });
      const r = await handleWidgetAction(link('conclude', { pid: 'rid-1', slot }), w);
      assert.equal(r.result, 'open');
      assert.notEqual(r.target.params.params.focusDose && r.target.params.params.focusDose.take, true);
      assert.equal(w.calls.conclude.length, 0);
    }
  });

  test(`${os}: WG-11 the take carries the tap time, the dose's time`, async () => {
    const w = world({ os });
    const r = await handleWidgetAction(link('conclude', { pid: 'rid-1' }), w);
    assert.equal(r.target.params.params.focusDose.tapMs, at(20, 1));
  });

  test(`${os}: a Concluir link drawn as open (m=o) never writes an oral dose: it opens Today focused (snapshot spec: open = the tap only opens the app)`, async () => {
    const w = world({ os });
    const r = await handleWidgetAction(link('conclude', { m: 'o' }), w);
    assert.equal(r.result, 'open');
    assert.equal(r.target.params.params.focusDose.protocolId, 2);
    assert.notEqual(r.target.params.params.focusDose.take, true);
    assert.equal(w.calls.conclude.length, 0);
  });
}

test('the queue keeps a tap time: an Android queued injectable open is not re-timed by the drain', async () => {
  const w = world({ os: 'android', native: { readQueue: () => [{ id: 1, action: 'conclude', pid: 'rid-1', day: DAY, ti: 0, slot: at(20), owner: ownerTag('u1'), secret: 'sec', undoGen: 0, tapMs: at(19, 59) }], done: () => {} } });
  const out = await drainWidgetQueue(w);
  assert.equal(out[0].result, 'open');
});

test('WG-11 Today uses the link tap time as the dose time for a widget take (focusDose.tapMs reaches handleTake)', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'screens', 'TodayScreen.js'), 'utf8');
  assert.match(src, /handleTake\(focusCard, null, 0, \{ slot: cp\.next, \.\.\.\(Number\.isFinite\(notifFocus\.tapMs\) \? \{ tapMs: notifFocus\.tapMs \} : \{\}\) \}\)/);
});

test('an item that came back "open" is not kept: once the slot is no longer shared, a later drain writes nothing', async () => {
  const w = world({ os: 'android', sharesSlot: () => true });
  const queue = [{ id: 'q1', action: 'conclude', pid: 'rid-2', day: DAY, ti: 0, slot: at(20), undoGen: 0, tapMs: at(19, 58), owner: ownerTag('u1'), secret: 'sec' }];
  w.native = { readQueue: () => queue.slice(), done: (id, o) => { w.calls.done.push([id, o]); const i = queue.findIndex((q) => q.id === id); if (i >= 0) queue.splice(i, 1); } };
  const first = await drainWidgetQueue(w);
  assert.equal(first[0].result, 'open');
  assert.equal(first[0].kept, false);
  assert.deepEqual(w.calls.done, [['q1', 'open']], 'the native side is told open exactly once (it opens the app)');
  w.sharesSlot = () => false;
  const second = await drainWidgetQueue(w);
  assert.deepEqual(second, []);
  assert.equal(w.calls.conclude.length, 0, 'nothing was written, then or later');
  assert.equal(w.calls.done.length, 1, 'the second drain opens nothing');
});
