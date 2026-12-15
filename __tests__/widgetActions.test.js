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

function world(over = {}) {
  const m = new Map([[SECRET_KEY, 'sec']]);
  const storage = { getItem: async (k) => (m.has(k) ? m.get(k) : null), setItem: async (k, v) => { m.set(k, v); }, multiRemove: async (ks) => ks.forEach((k) => m.delete(k)) };
  const calls = { conclude: [], done: [], undoOps: [] };
  const protos = [ORAL, INJ, INS];
  let nowMs = at(20, 1);
  const w = {
    calls, storage, m, setNow: (v) => { nowMs = v; },
    now: () => nowMs, os: 'ios',
    mayShow: async () => true,
    localOwner: () => 'u1',
    findProtocol: (pid) => protos.find((p) => p.remote_id === pid || p.client_id === pid) || null,
    sharesSlot: () => false,
    takenCount: () => 0,
    concludeSlot: async (r, o) => { calls.conclude.push({ r, o }); o.onLogged({ logId: 55, vialId: null }); return 'logged'; },
    undoDeps: {
      getProtocolById: () => ({ id: 2, user_id: 'u1' }), getVialById: () => null, getActiveVials: () => [], updateDoseLog: () => {}, deleteDoseLog: (id) => calls.undoOps.push(['del', id]),
      updateVial: () => {}, updateProtocol: () => {}, wasDeleted: () => false,
    },
    afterUndo: async () => {},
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

test('WG-41 two protocols at the same time: opens Today, writes nothing', async () => {
  const w = world({ sharesSlot: () => true });
  assert.equal((await handleWidgetAction(link('conclude'), w)).result, 'open');
  assert.equal(w.calls.conclude.length, 0);
});

test('R5 a second tap of the same link (or a queue replay) writes once; a slot already Taken is refused', async () => {
  const w = world();
  assert.equal((await handleWidgetAction(link('conclude'), w)).result, 'done');
  assert.equal((await handleWidgetAction(link('conclude'), w)).result, 'duplicate');
  assert.equal(w.calls.conclude.length, 1);
  const taken = world({ takenCount: () => 1 });
  assert.equal((await handleWidgetAction(link('conclude'), taken)).result, 'already');
  assert.equal(taken.calls.conclude.length, 0);
});

test('WG-10 / WG-42 Desfazer: undoes through the shared executor, the mark is on disk first, and an old Concluir link no longer works', async () => {
  const w = world();
  await handleWidgetAction(link('conclude'), w);
  const st = await readState(w.storage);
  const u = link('undo', { rec: st.undo.rec });
  const r = await handleWidgetAction(u, w);
  assert.equal(r.result, 'undone');
  assert.deepEqual(w.calls.undoOps, [['del', 55]]);
  const after = await readState(w.storage);
  assert.equal(after.undone[55], true);
  assert.equal(after.undo, null);
  assert.equal((await handleWidgetAction(u, w)).result, 'nothing', 'the same Desfazer never undoes twice');
  assert.equal(w.calls.undoOps.length, 1);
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
