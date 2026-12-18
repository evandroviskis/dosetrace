'use strict';
// DM-27 second senior review (2026-12-18): behaviour of the real lib modules (no source pins).
const test = require('node:test');
const assert = require('node:assert/strict');
const ds = require('../lib/draftStore');
const { clearAllDrafts, clearDraft, getDraft, keepDraft, setDraft } = ds;
const { createSheetDraft } = require('../lib/sheetDraft');
const pd = require('../lib/persistedDrafts');
const cr = require('../lib/coldRestore');
const prog = require('../lib/progressDraft');

function fakeStorage() {
  const m = new Map();
  const gate = { hold: null };
  return {
    m, gate,
    getItem: async (k) => { if (gate.hold) await gate.hold; return m.has(k) ? m.get(k) : null; },
    setItem: async (k, v) => { m.set(k, v); },
    removeItem: async (k) => { m.delete(k); },
  };
}
let clock = 1_800_000_000_000;
let user = 'user-a';
const boot = (storage) => pd.configure({ storage, getUserId: () => user, now: () => clock });
const kill = (storage, keys = []) => { ds.setPersistence(null); for (const k of keys) clearDraft(k); pd.bindDraftStore(); boot(storage); };
const fresh = () => { user = 'user-a'; clearAllDrafts(); };
const hold = (st) => { let release; st.gate.hold = new Promise((r) => { release = r; }); return () => { st.gate.hold = null; release(); }; };

// ── 1. weigh-in on the wrong day, units ──
test('finding 1: a weigh-in typed on day 1 is dropped on day 2 and never written to the wrong day', async () => {
  fresh(); const st = fakeStorage(); boot(st);
  prog.keepProgress('progress:todayWeigh', { weight: '82,4', bf: '', waist: '', open: true }, { unit: 'metric', day: '2026-12-17' });
  await pd.settled();
  kill(st, ['progress:todayWeigh']); await pd.hydrate('user-a');
  assert.equal(prog.readProgress('progress:todayWeigh', { unit: 'metric', today: '2026-12-18' }), undefined);
  assert.equal(getDraft('progress:todayWeigh'), undefined);
  await pd.settled();
  kill(st, ['progress:todayWeigh']); await pd.hydrate('user-a');
  assert.equal(prog.readProgress('progress:todayWeigh', { unit: 'metric', today: '2026-12-17' }), undefined, 'gone from the phone too');
  fresh();
});
test('review 3 finding 4: a today weigh-in typed before midnight comes back as the past weigh-in of its day, on the phone too', async () => {
  fresh(); const st = fakeStorage(); boot(st);
  prog.keepProgress('progress:todayWeigh', { weight: '82,4', bf: '18', waist: '90', open: true }, { unit: 'metric', day: '2026-12-17' });
  await pd.settled();
  kill(st, ['progress:todayWeigh', 'progress:pastWeighIn']); await pd.hydrate('user-a');
  assert.equal(prog.moveStaleToday({ today: '2026-12-18', earliest: '2026-12-11' }), true);
  assert.equal(getDraft('progress:todayWeigh'), undefined);
  assert.deepEqual(prog.readProgress('progress:pastWeighIn', { unit: 'metric', today: '2026-12-18' }), { date: '2026-12-17', weight: '82,4', bf: '18', open: true });
  await pd.settled();
  kill(st, ['progress:todayWeigh', 'progress:pastWeighIn']); await pd.hydrate('user-a');
  assert.equal(getDraft('progress:todayWeigh'), undefined);
  assert.equal(prog.readProgress('progress:pastWeighIn', { unit: 'metric', today: '2026-12-18' }).date, '2026-12-17');
  fresh();
});
test('review 3 finding 4: older than the past weigh-in window, the same day, or a past draft already typed: nothing moves over it', async () => {
  fresh(); const st = fakeStorage(); boot(st);
  prog.keepProgress('progress:todayWeigh', { weight: '82', bf: '', waist: '', open: false }, { unit: 'metric', day: '2026-12-01' });
  assert.equal(prog.moveStaleToday({ today: '2026-12-18', earliest: '2026-12-11' }), false);
  assert.equal(getDraft('progress:todayWeigh'), undefined, 'too old: dropped');
  prog.keepProgress('progress:todayWeigh', { weight: '82', bf: '', waist: '', open: false }, { unit: 'metric', day: '2026-12-18' });
  assert.equal(prog.moveStaleToday({ today: '2026-12-18', earliest: '2026-12-11' }), false);
  assert.ok(getDraft('progress:todayWeigh'), 'same day: untouched');
  prog.keepProgress('progress:todayWeigh', { weight: '83', bf: '', waist: '', open: true }, { unit: 'metric', day: '2026-12-17' });
  prog.keepProgress('progress:pastWeighIn', { date: '2026-12-15', weight: '80', bf: '', open: true }, { unit: 'metric' });
  assert.equal(prog.moveStaleToday({ today: '2026-12-18', earliest: '2026-12-11' }), false);
  assert.equal(prog.readProgress('progress:pastWeighIn', { unit: 'metric' }).weight, '80', 'a typed past weigh-in is never overwritten');
  fresh();
});
test('finding 1: the same day restores the typed values without the stamps', async () => {
  fresh(); const st = fakeStorage(); boot(st);
  prog.keepProgress('progress:todayWeigh', { weight: '82,4', bf: '', waist: '90', open: true }, { unit: 'metric', day: '2026-12-17' });
  await pd.settled();
  kill(st, ['progress:todayWeigh']); await pd.hydrate('user-a');
  assert.deepEqual(prog.readProgress('progress:todayWeigh', { unit: 'metric', today: '2026-12-17' }), { weight: '82,4', bf: '', waist: '90', open: true });
  fresh();
});
test('finding 1: a progress draft typed in kg is dropped when the unit is lb, and the unit of a draft is found', async () => {
  fresh(); const st = fakeStorage(); boot(st);
  prog.keepProgress('progress:target', { weight: '80', bf: '', date: null }, { unit: 'metric' });
  prog.keepProgress('progress:pastWeighIn', { date: '2026-12-10', weight: '180', bf: '', open: true }, { unit: 'imperial' });
  await pd.settled();
  kill(st, ['progress:target', 'progress:pastWeighIn']); await pd.hydrate('user-a');
  assert.equal(prog.draftUnit(['progress:target', 'progress:pastWeighIn']), 'metric');
  assert.equal(prog.readProgress('progress:pastWeighIn', { unit: 'metric', today: '2026-12-18' }), undefined);
  assert.deepEqual(prog.readProgress('progress:target', { unit: 'metric', today: '2026-12-18' }), { weight: '80', bf: '', date: null });
  // at load the saved unit is another one: the drafts typed in the other unit go, and are reported
  assert.deepEqual(prog.dropUnitMismatch(['progress:target'], 'imperial'), ['progress:target']);
  assert.equal(getDraft('progress:target'), undefined);
  fresh();
});

// ── 2. late restore on the wrong row ──
test('finding 2: a read that finishes after row A was closed and row B opened applies nothing to B', async () => {
  fresh(); const st = fakeStorage(); boot(st);
  const dA = createSheetDraft('measurements:sheet'); dA.sync(true);
  dA.keep({ f: { x: 'a' }, rowKey: 'A' }, true, { id: 'row:A', v: 1 }); await pd.settled(); // (the app is killed with both windows open)
  const dB = createSheetDraft('measurements:sheet'); dB.sync(true);
  dB.keep({ f: { x: 'b' }, rowKey: 'B' }, true, { id: 'row:B', v: 1 }); await pd.settled();
  kill(st, ['measurements:sheet']); const release = hold(st); pd.prefetch(); const h = pd.hydrate('user-a');
  const d = createSheetDraft('measurements:sheet');
  const applied = [];
  // the screens' real order in the open effect: takeCold first, then the keep effect's sync(true)
  assert.equal(d.takeCold({ id: 'row:A', v: 1, match: (s) => s.rowKey === 'A', apply: (x) => applied.push(['A', x.state.rowKey]) }), null);
  d.sync(true); // opens row A, untouched
  d.sync(false); // closes
  assert.equal(d.takeCold({ id: 'row:B', v: 1, match: (s) => s.rowKey === 'B', apply: (x) => applied.push(['B', x.state.rowKey]) }), null);
  d.sync(true); // opens row B
  release(); await h;
  assert.deepEqual(applied, [['B', 'B']], 'only the sheet that is open now gets its own row');
  fresh();
});
test('finding 2: still applied when the same opening is still the open one', async () => {
  fresh(); const st = fakeStorage(); boot(st);
  const dA = createSheetDraft('measurements:sheet'); dA.sync(true);
  dA.keep({ f: { x: 'a' }, rowKey: 'A' }, true, { id: 'row:A', v: 1 }); await pd.settled();
  kill(st, ['measurements:sheet']); const release = hold(st); pd.prefetch(); const h = pd.hydrate('user-a');
  const d = createSheetDraft('measurements:sheet'); const applied = [];
  d.takeCold({ id: 'row:A', v: 1, match: (s) => s.rowKey === 'A', apply: (x) => applied.push(x.state.rowKey) }); // production order: takeCold, then sync
  d.sync(true);
  release(); await h;
  assert.deepEqual(applied, ['A']);
  fresh();
});

test('finding 2: row changed while open (no close in between) applies only to the newest ask, production order', async () => {
  fresh(); const st = fakeStorage(); boot(st);
  const dA = createSheetDraft('measurements:sheet'); dA.sync(true);
  dA.keep({ f: { x: 'a' }, rowKey: 'A' }, true, { id: 'row:A', v: 1 }); await pd.settled();
  dA.keep({ f: { x: 'b' }, rowKey: 'B' }, true, { id: 'row:B', v: 1 }); await pd.settled();
  kill(st, ['measurements:sheet']); const release = hold(st); pd.prefetch(); const h = pd.hydrate('user-a');
  const d = createSheetDraft('measurements:sheet'); const applied = [];
  d.takeCold({ id: 'row:A', v: 1, match: (s) => s.rowKey === 'A', apply: (x) => applied.push(['A', x.state.rowKey]) });
  d.sync(true);
  d.takeCold({ id: 'row:B', v: 1, match: (s) => s.rowKey === 'B', apply: (x) => applied.push(['B', x.state.rowKey]) });
  d.sync(true);
  release(); await h;
  assert.deepEqual(applied, [['B', 'B']]);
  fresh();
});
test('review 3 finding 5: no unit is guessed when the saved unit could not be read', () => {
  fresh();
  prog.keepProgress('progress:target', { weight: '180', bf: '', date: null }, { unit: 'imperial' });
  assert.equal(prog.savedUnitOf(null, true), null);
  assert.equal(prog.savedUnitOf(null, false), 'metric');
  assert.equal(prog.savedUnitOf({ unit: 'imperial' }, false), 'imperial');
  assert.deepEqual(prog.dropUnitMismatch(['progress:target'], prog.savedUnitOf(null, true)), [], 'read error: nothing dropped');
  assert.ok(getDraft('progress:target'));
  assert.deepEqual(prog.dropUnitMismatch(['progress:target'], 'metric'), ['progress:target']);
  fresh();
});

// ── 3. plain drafts deleted before the read finishes ──
test('finding 3: clearing a plain draft while the read runs does not delete what the phone kept', async () => {
  fresh(); const st = fakeStorage(); boot(st);
  setDraft('progress:todayWeigh', { weight: '82', bf: '', waist: '', open: true }); await pd.settled();
  kill(st, ['progress:todayWeigh']); const release = hold(st); pd.prefetch(); const h = pd.hydrate('user-a');
  keepDraft('progress:todayWeigh', null); // CalculatorSection on mount
  clearDraft('progress:target');
  release(); await h; await pd.settled();
  assert.deepEqual(getDraft('progress:todayWeigh'), { weight: '82', bf: '', waist: '', open: true });
  fresh();
});
test('finding 3: a key typed in this run and cleared while the read runs stays cleared', async () => {
  fresh(); const st = fakeStorage(); boot(st);
  setDraft('progress:todayWeigh', { weight: '82', bf: '', waist: '', open: true }); await pd.settled();
  kill(st, ['progress:todayWeigh']); const release = hold(st); pd.prefetch(); const h = pd.hydrate('user-a');
  setDraft('progress:todayWeigh', { weight: '83', bf: '', waist: '', open: true });
  clearDraft('progress:todayWeigh'); // Salvar
  release(); await h; await pd.settled();
  assert.equal(getDraft('progress:todayWeigh'), undefined);
  assert.equal(JSON.parse(st.m.get(pd.STORAGE_KEY) || '{"entries":{}}').entries['progress:todayWeigh'], undefined);
  fresh();
});
test('finding 3: the app gate closes again while a read runs for a user that is not read yet, and not for the same user', async () => {
  fresh(); const st = fakeStorage(); boot(st);
  setDraft('progress:target', { weight: '80', bf: '', date: null }); await pd.settled();
  assert.equal(pd.isReadyFor('user-a'), true);
  await pd.hydrate('user-a');
  assert.equal(pd.isReadyFor('user-a'), true, 'token refresh / same user: still ready');
  kill(st, ['progress:target']); const release = hold(st); pd.prefetch();
  assert.equal(pd.isReadyFor('user-a'), false, 'read not done yet');
  const h = pd.hydrate('user-a'); release(); await h;
  assert.equal(pd.isReadyFor('user-a'), true);
  user = 'user-b'; assert.equal(pd.isReadyFor('user-b'), false, 'another user is read first');
  fresh();
});

test('review 3 finding 3: the gate is derived in the render: a sign-in is closed in its very first render, never open for one frame', async () => {
  const { draftsGateOpen } = require('../lib/draftsGate');
  fresh(); const st = fakeStorage(); boot(st);
  assert.equal(draftsGateOpen({ loading: true, userId: null, openFor: null, ready: false }), false, 'loading');
  assert.equal(draftsGateOpen({ loading: false, userId: null, openFor: null, ready: false }), true, 'signed out: nothing to wait for');
  // signed-out screen -> sign-in of user-a, whose drafts are not read: closed already in the render of the sign-in
  assert.equal(draftsGateOpen({ loading: false, userId: 'user-a', openFor: null, ready: pd.isReadyFor('user-a') }), false);
  const h = pd.hydrate('user-a'); await h;
  assert.equal(draftsGateOpen({ loading: false, userId: 'user-a', openFor: null, ready: pd.isReadyFor('user-a') }), true, 'read finished: open');
  // token refresh / same user: the read is kept, the gate stays open without the effect
  assert.equal(draftsGateOpen({ loading: false, userId: 'user-a', openFor: 'user-a', ready: true }), true);
  // another user not read yet: closed at once; the timer's openFor opens it
  assert.equal(draftsGateOpen({ loading: false, userId: 'user-b', openFor: 'user-a', ready: pd.isReadyFor('user-b') }), false);
  assert.equal(draftsGateOpen({ loading: false, userId: 'user-b', openFor: 'user-b', ready: false }), true, 'the 1.5 s timer always opens');
  fresh();
});

// ── 4. duplicate insulin on restore ──
test('finding 4: a restored create window drops the insulins already in the diary and falls back to the picker when none is left', () => {
  const start = null;
  const st = { step: 'schedule', query: '', picked: ['ins_a', 'ins_b'], other: { on: false, name: '', kind: null }, lines: {}, mode: {}, fromStart: false, startSig: cr.startSig(start) };
  const hit = { state: st, at: clock };
  const ctx = { start, emptyOther: { on: false, name: '', kind: null }, activeIds: new Set(['ins_a']) };
  assert.deepEqual(cr.restoreInsulinCreate(hit, ctx).picked, ['ins_b']);
  const none = cr.restoreInsulinCreate(hit, { ...ctx, activeIds: new Set(['ins_a', 'ins_b']) });
  assert.deepEqual(none.picked, []);
  assert.equal(none.step, 'pick');
  assert.deepEqual(cr.restoreInsulinCreate(hit, { ...ctx, activeIds: null }).picked, ['ins_a', 'ins_b']);
});

// ── 5. entry-only clear, preselect, versions per family ──
test('finding 5: closing the create window of one entry removes only that entry from the phone', async () => {
  fresh(); const st = fakeStorage(); boot(st);
  const s1 = { picked: ['x'] }, s2 = { picked: ['y'] };
  for (const s of [s1, s2]) {
    const d = createSheetDraft('insulinCreate'); d.sync(true);
    d.keep({ step: 'pick', picked: s.picked, startSig: cr.startSig(s) }, true, { id: cr.insulinCreateId(s), v: cr.V.insulinCreate, persist: true });
  }
  await pd.settled();
  createSheetDraft('insulinCreate').clear(cr.insulinCreateId(s1)); await pd.settled();
  const stored = JSON.parse(st.m.get(pd.STORAGE_KEY)).entries;
  assert.deepEqual(Object.keys(stored), [`insulinCreate#${cr.insulinCreateId(s2)}`]);
  fresh();
});
test('finding 5: the insulin dose sheet restores only for the insulin it was opened on', () => {
  const st = { on: { 7: true }, units: { 7: '10' }, preselect: 7 };
  assert.equal(cr.insulinDoseMatch(7)(st), true);
  assert.equal(cr.insulinDoseMatch(8)(st), false);
  assert.equal(cr.insulinDoseMatch(null)(st), false);
  assert.equal(cr.insulinDoseMatch(null)({ on: {}, units: {} }), true, 'a draft without a preselect belongs to the open without one');
  assert.equal(cr.restoreInsulinDose({ state: st, at: clock }, { glucoseUnit: null, preselect: 8 }), null);
  assert.ok(cr.restoreInsulinDose({ state: st, at: clock }, { glucoseUnit: null, preselect: 7 }));
});
test('finding 5: every family of plain drafts has its own pinned shape version, and a mismatch drops only that family', async () => {
  assert.deepEqual(pd.FAMILY_V, { protocolNote: 1, doseNote: 1, progress: 1, logSite: 1, foodChat: 1 });
  fresh(); const st = fakeStorage(); boot(st);
  setDraft('progress:target', { weight: '80', bf: '', date: null }); setDraft('foodChat:answer:1:0', 'x'); await pd.settled();
  const raw = JSON.parse(st.m.get(pd.STORAGE_KEY)); raw.entries['foodChat:answer:1:0'].v = 2; st.m.set(pd.STORAGE_KEY, JSON.stringify(raw));
  kill(st, ['progress:target', 'foodChat:answer:1:0']); await pd.hydrate('user-a');
  assert.deepEqual(getDraft('progress:target'), { weight: '80', bf: '', date: null });
  assert.equal(getDraft('foodChat:answer:1:0'), undefined);
  fresh();
});

// Never lose typed data: a stale today weigh-in is not dropped when a past weigh-in is already typed (it waits, then moves in).
test('a stale today weigh-in with a typed value survives a typed past weigh-in and moves in once the slot is free', async () => {
  fresh(); const st = fakeStorage(); boot(st);
  const opts = { today: '2026-12-18', earliest: '2026-12-11' };
  prog.keepProgress('progress:todayWeigh', { weight: '83', bf: '', waist: '', open: true }, { unit: 'metric', day: '2026-12-17' });
  prog.keepProgress('progress:pastWeighIn', { date: '2026-12-15', weight: '80', bf: '', open: true }, { unit: 'metric' });
  assert.equal(prog.moveStaleToday(opts), false);
  assert.equal(prog.readProgress('progress:pastWeighIn', { unit: 'metric' }).weight, '80', 'the typed past weigh-in is untouched');
  await pd.settled();
  kill(st, ['progress:todayWeigh', 'progress:pastWeighIn', 'progress:staleWeighIn']); await pd.hydrate('user-a');
  assert.equal(prog.moveStaleToday(opts), false, 'slot still taken: the stale one keeps waiting');
  clearDraft('progress:pastWeighIn'); // the past weigh-in was saved or cleared
  assert.equal(prog.moveStaleToday(opts), true);
  assert.deepEqual(prog.readProgress('progress:pastWeighIn', { unit: 'metric', today: '2026-12-18' }), { date: '2026-12-17', weight: '83', bf: '', open: true });
  assert.equal(getDraft('progress:staleWeighIn'), undefined);
  fresh();
});
test('a waiting stale weigh-in older than the past window, or without weight / body fat, is dropped', () => {
  fresh();
  const opts = { today: '2026-12-18', earliest: '2026-12-11' };
  prog.keepProgress('progress:todayWeigh', { weight: '83', bf: '', waist: '', open: true }, { unit: 'metric', day: '2026-12-10' });
  prog.keepProgress('progress:pastWeighIn', { date: '2026-12-15', weight: '80', bf: '', open: true }, { unit: 'metric' });
  assert.equal(prog.moveStaleToday(opts), false);
  assert.equal(getDraft('progress:staleWeighIn'), undefined, 'older than earliest: dropped');
  assert.equal(getDraft('progress:todayWeigh'), undefined);
  fresh();
});
