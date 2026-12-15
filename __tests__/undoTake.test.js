'use strict';
// Widget R1 / WG-42: ONE undo executor (lib/undoTake.js), used by Today and by the widget's Desfazer.
// Restores a flipped Skipped / Missed / NoDose row exactly, gives the dose back to the vial (reopening one this
// dose finished) or to the oral bottle, and never undoes the same dose twice.
const test = require('node:test');
const assert = require('node:assert/strict');
const { undoDoseTake, undoRecordFrom } = require('../lib/undoTake');

function fake({ vial = null, protocol = { id: 1, user_id: 'u', units_taken: 0 }, active = [], deleted = new Set() } = {}) {
  const calls = [];
  const undone = new Set();
  return {
    calls,
    deps: {
      getProtocolById: () => protocol,
      getVialById: () => vial,
      getActiveVials: () => active,
      updateDoseLog: (id, f) => calls.push(['updateLog', id, f]),
      deleteDoseLog: (id) => calls.push(['deleteLog', id]),
      updateVial: (id, f) => calls.push(['updateVial', id, f]),
      updateProtocol: (id, f) => calls.push(['updateProtocol', id, f]),
      wasDeleted: (id) => deleted.has(id),
      isUndone: (id) => undone.has(id),
      markUndone: (id) => undone.add(id),
    },
  };
}
const rec = (o = {}) => ({ logId: 10, flipped: false, protocolId: 1, extraDeleteIds: [], vialId: null, prevDosesTaken: null, vialFinished: false, oralPrevUnitsTaken: null, ...o });

test('a plain take: its row is deleted, nothing else moves', () => {
  const f = fake();
  const r = undoDoseTake(rec(), f.deps);
  assert.equal(r.undone, true);
  assert.deepEqual(f.calls, [['deleteLog', 10]]);
});

test('a flipped Skipped row goes back as it was: outcome, time, site, who wrote it (WG-42)', () => {
  const f = fake();
  undoDoseTake(rec({ flipped: true, flippedFrom: 'Skipped', prevLoggedAt: '2026-12-15T11:00:00.000Z', prevInjectionSite: 'abdomen-l', prevOutcomeByPerson: 1 }), f.deps);
  assert.deepEqual(f.calls, [['updateLog', 10, { outcome: 'Skipped', outcome_by_person: 1, injection_site: 'abdomen-l', logged_at: '2026-12-15T11:00:00.000Z' }]]);
});

test('a flipped Missed row goes back to Missed, never deleted; NoDose goes back to NoDose', () => {
  const a = fake();
  undoDoseTake(rec({ flipped: true }), a.deps);
  assert.equal(a.calls[0][2].outcome, 'Missed');
  assert.ok(!a.calls.some((c) => c[0] === 'deleteLog'));
  const b = fake();
  undoDoseTake(rec({ flipped: true, flippedFrom: 'NoDose' }), b.deps);
  assert.equal(b.calls[0][2].outcome, 'NoDose');
});

test('the vial gets its dose back from what it is now, and a vial this dose finished is reopened', () => {
  const f = fake({ vial: { id: 5, doses_taken: 10, active: 0 }, active: [] });
  undoDoseTake(rec({ vialId: 5, prevDosesTaken: 9, vialFinished: true }), f.deps);
  assert.deepEqual(f.calls.find((c) => c[0] === 'updateVial'), ['updateVial', 5, { doses_taken: 9, active: 1 }]);
});

test('a finished vial is NOT reopened when a newer vial is already active (never two)', () => {
  const f = fake({ vial: { id: 5, doses_taken: 10, active: 0 }, active: [{ id: 6, protocol_id: 1 }] });
  undoDoseTake(rec({ vialId: 5, prevDosesTaken: 9, vialFinished: true }), f.deps);
  assert.deepEqual(f.calls.find((c) => c[0] === 'updateVial'), ['updateVial', 5, { doses_taken: 9 }]);
});

test('an oral dose gives back exactly the units it used, from what the bottle is now', () => {
  const f = fake({ protocol: { id: 1, user_id: 'u', units_taken: 8 } });
  undoDoseTake(rec({ oralPrevUnitsTaken: 6, oralUnitsAdded: 2 }), f.deps);
  assert.deepEqual(f.calls.find((c) => c[0] === 'updateProtocol'), ['updateProtocol', 1, { units_taken: 6 }]);
});

test('extra rows written with the dose (today dose, skip yesterday) are removed too', () => {
  const f = fake();
  undoDoseTake(rec({ extraDeleteIds: [11] }), f.deps);
  assert.deepEqual(f.calls.filter((c) => c[0] === 'deleteLog').map((c) => c[1]), [10, 11]);
});

test('a second Desfazer on the same dose does nothing (already undone)', () => {
  const f = fake({ vial: { id: 5, doses_taken: 10, active: 1 } });
  assert.equal(undoDoseTake(rec({ vialId: 5, prevDosesTaken: 9 }), f.deps).undone, true);
  const n = f.calls.length;
  const again = undoDoseTake(rec({ vialId: 5, prevDosesTaken: 9 }), f.deps);
  assert.equal(again.undone, false);
  assert.equal(f.calls.length, n);
});

test('a dose deleted in the Dose log, a missing record or a record without a log id is never undone', () => {
  const f = fake({ deleted: new Set([10]) });
  assert.equal(undoDoseTake(rec(), f.deps).undone, false);
  assert.equal(undoDoseTake(null, f.deps).undone, false);
  assert.equal(undoDoseTake(rec({ logId: null }), f.deps).undone, false);
  assert.deepEqual(f.calls, []);
});

test('the result carries the plan Today needs (count bump, vial prompt)', () => {
  const f = fake();
  const r = undoDoseTake(rec({ vialFinished: true, vialId: 5, prevDosesTaken: 1, fx: { applied: true } }), f.deps);
  assert.equal(r.plan.todayCount, 'decrement');
  assert.equal(r.plan.closeVialPrompt, true);
});

test('undoRecordFrom keeps everything the undo needs from recordDoseTaken, and nothing else', () => {
  const res = { logId: 3, flipped: true, flippedFrom: 'Missed', prevLoggedAt: 'x', prevInjectionSite: null, prevOutcomeByPerson: 0, vialId: 5, prevVialDosesTaken: 2, vialFinished: true, oralPrevUnitsTaken: null, oralUnitsAdded: null, protocol: { name: 'SECRET NAME' }, takenAfter: 1 };
  const r = undoRecordFrom(res, 12);
  assert.equal(r.logId, 3); assert.equal(r.protocolId, 12); assert.equal(r.prevDosesTaken, 2); assert.equal(r.vialFinished, true);
  assert.equal(r.protocol, undefined);
  assert.equal(JSON.stringify(r).includes('SECRET'), false);
});
