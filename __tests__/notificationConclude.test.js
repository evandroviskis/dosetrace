'use strict';
// Widget plan R9 / 6.1 items 1 and 2: the notification's "Concluir" is pinned BEFORE the shared conclude path is
// extracted (concludeSlot), then the same battery runs with source 'widget'. S-25 (an injectable only asks),
// DI-23a (an insulin never records without units), replay protection, the tap time.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadModule, response, TODAY } = require('./helpers/notificationModule');

const events = (m, name) => m.log.filter((e) => e[0] === name);

// ── pinned: the notification path as it is today ────────────────────────────────────────────────────
test('pin: a non-injectable Concluir writes once through recordDoseTaken with the tap key and applyRepeat, cancels reminders up to the slot, logs the analytics event with source notification', async () => {
  const m = loadModule();
  await m.handleNotificationResponse(response());
  const w = events(m, 'write');
  assert.equal(w.length, 1);
  assert.equal(w[0][1], 12);
  assert.equal(w[0][2].applyRepeat, true);
  assert.match(w[0][2].sourceKey, new RegExp(`^dose-12-${TODAY}-t1\\|MARK_TAKEN\\|`));
  assert.deepEqual(events(m, 'cancelToday')[0], ['cancelToday', 12, 2]);
  assert.deepEqual(events(m, 'analytics')[0][1], { name: 'Zinc', type: 'oral', outcome: 'Taken', source: 'notification' });
  assert.equal(events(m, 'changed')[0][1], 'dose_logs');
});

test('pin: S-25 an injectable never writes: it keeps the question with the tap time, the slot index and source notification', async () => {
  const m = loadModule({ getProtocolById: (id) => ({ id, name: 'Sema', type: 'rtu', active: 1 }), needsSiteQuestion: (t) => t === 'rtu' });
  await m.handleNotificationResponse(response());
  assert.equal(events(m, 'write').length, 0);
  const q = events(m, 'question')[0][1];
  assert.equal(q.protocolId, 12);
  assert.equal(q.source, 'notification');
  assert.equal(q.ti, 1);
  assert.ok(Number.isFinite(q.tapMs));
  assert.equal(events(m, 'analytics').length, 0);
});

test('pin: DI-23a an insulin never records a dose, asks nothing, and the analytics event never fires', async () => {
  const m = loadModule({ getProtocolById: (id) => ({ id, name: 'Lantus', type: 'rtu', is_insulin: 1, active: 1 }), isInsulinProtocol: (p) => !!(p && p.is_insulin) });
  await m.handleNotificationResponse(response());
  assert.equal(events(m, 'write').length, 0);
  assert.equal(events(m, 'question').length, 0);
  assert.equal(events(m, 'analytics').length, 0);
});

test('pin: nothing logged (paused, deleted, complete) says so on Android; a replay of the same tap is silent', async () => {
  const m = loadModule({ recordDoseTaken: () => ({ logId: null, alreadyLogged: true }) });
  await m.handleNotificationResponse(response());
  assert.ok(events(m, 'post').some((e) => e[1] === 'Nothing new logged'));
  const s = loadModule({ recordDoseTaken: () => ({ logId: null, alreadyLogged: true, sameTap: true }) });
  await s.handleNotificationResponse(response());
  assert.equal(events(s, 'post').length, 0);
  assert.equal(events(s, 'analytics').length, 0);
});

test('pin: a snoozed copy tapped long after its slot is logged now (atNow), inside the 12 h window it keeps its slot', async () => {
  const slotMs = Date.now() - 14 * 3600 * 1000;
  const late = loadModule();
  await late.handleNotificationResponse(response({ snoozed: true, slotMs, dayKey: '2000-01-01' }));
  assert.equal(events(late, 'write')[0][2].atNow, true);
  const soon = loadModule();
  await soon.handleNotificationResponse(response({ slotMs: Date.now() - 3600 * 1000 }));
  assert.equal(events(soon, 'write')[0][2].slotMs > 0, true);
  assert.equal(events(soon, 'write')[0][2].atNow, undefined);
});

// ── new: the shared conclude path (concludeSlot) the widget uses ───────────────────────────────────
const slotReq = (over = {}) => ({ id: `dose-12-${TODAY}-t1`, data: { protocolId: 12, dayKey: TODAY, ti: 1, slotMs: Date.now() - 1000, ...over }, claimKey: `widget|c-12|${TODAY}|1|0` });

test('concludeSlot is exported and markTaken stays a thin wrapper over it', () => {
  const m = loadModule();
  assert.equal(typeof m.concludeSlot, 'function');
  const src = require('./helpers/extractFn').read('lib/notificationActions.js');
  const wrapper = require('./helpers/extractFn').sliceBlock(src, 'async function markTaken(');
  assert.match(wrapper, /concludeSlot\(/);
  assert.ok(wrapper.split('\n').length <= 4, 'a wrapper, no second copy of the rules');
});

test('widget source, non-injectable: writes with the widget key and the tap time; analytics source widget; returns logged', async () => {
  const m = loadModule();
  const tapMs = Date.now() - 5000;
  const r = await m.concludeSlot(slotReq(), { source: 'widget', tapMs });
  assert.equal(r, 'logged');
  const w = events(m, 'write')[0];
  assert.equal(w[2].sourceKey, `widget|c-12|${TODAY}|1|0`);
  assert.equal(w[2].tapMs, tapMs);
  assert.equal(events(m, 'analytics')[0][1].source, 'widget');
});

test('widget source, injectable: only the question (source widget, tap time = tapMs), nothing written, returns asked (WG-11)', async () => {
  const m = loadModule({ getProtocolById: (id) => ({ id, type: 'recon', active: 1 }), needsSiteQuestion: (t) => t === 'recon' });
  const tapMs = Date.now() - 7000;
  assert.equal(await m.concludeSlot(slotReq(), { source: 'widget', tapMs }), 'asked');
  assert.equal(events(m, 'write').length, 0);
  const q = events(m, 'question')[0][1];
  assert.equal(q.source, 'widget');
  assert.equal(q.tapMs, tapMs);
});

test('widget source, insulin: returns insulin, writes nothing, no analytics (WG-12)', async () => {
  const m = loadModule({ getProtocolById: (id) => ({ id, is_insulin: 1 }), isInsulinProtocol: (p) => !!(p && p.is_insulin) });
  assert.equal(await m.concludeSlot(slotReq(), { source: 'widget', tapMs: Date.now() }), 'insulin');
  assert.equal(events(m, 'write').length, 0);
  assert.equal(events(m, 'analytics').length, 0);
});

test('widget source, nothing to log: returns nothing and posts no notification (the widget shows its refreshed state, WG-14)', async () => {
  const m = loadModule({ recordDoseTaken: () => ({ logId: null, alreadyLogged: true }) });
  assert.equal(await m.concludeSlot(slotReq(), { source: 'widget', tapMs: Date.now() }), 'nothing');
  assert.equal(events(m, 'post').length, 0);
  const gone = loadModule({ recordDoseTaken: () => null });
  assert.equal(await gone.concludeSlot(slotReq(), { source: 'widget', tapMs: Date.now() }), 'nothing');
});

test('widget source: the same tap replayed (key already written) returns same and logs nothing again', async () => {
  const m = loadModule({ recordDoseTaken: () => ({ logId: null, alreadyLogged: true, sameTap: true }) });
  assert.equal(await m.concludeSlot(slotReq(), { source: 'widget', tapMs: Date.now() }), 'same');
  assert.equal(events(m, 'analytics').length, 0);
});

test('widget source: a missing protocol id writes nothing', async () => {
  const m = loadModule();
  assert.equal(await m.concludeSlot({ id: 'x', data: {} }, { source: 'widget', tapMs: Date.now() }), 'nothing');
  assert.equal(events(m, 'write').length, 0);
});

test('the tap time decides the day rules: a slot long past with tapMs now is a normal logged dose, never moved to another day', async () => {
  const m = loadModule();
  const slotMs = Date.now() - 2 * 3600 * 1000;
  await m.concludeSlot(slotReq({ slotMs }), { source: 'widget', tapMs: Date.now() });
  const w = events(m, 'write')[0][2];
  assert.equal(w.dayKey, TODAY);
  assert.equal(w.slotMs, slotMs);
});
