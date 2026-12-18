'use strict';
// Council 1.3.3 (DM-27): a parked stale weigh-in follows a kg -> lb switch (never dropped by the unit check), the draft unit is read
// AFTER the stale one moved in, and a second stale today-draft while the parked slot is taken is kept, not dropped.
const test = require('node:test');
const assert = require('node:assert/strict');
const { clearAllDrafts, getDraft } = require('../lib/draftStore');
const prog = require('../lib/progressDraft');

const opts = { today: '2026-12-20', earliest: '2026-12-13' };
const kg2lb = (t, from, to) => (from === 'metric' && to === 'imperial' ? String(Math.round(Number(t) * 2.20462 * 10) / 10) : t);

test('a parked stale weigh-in is converted and re-stamped on a kg to lb switch, then moves in and survives the unit check', () => {
  clearAllDrafts();
  prog.keepProgress('progress:pastWeighIn', { date: '2026-12-15', weight: '80', bf: '' }, { unit: 'metric' });
  prog.keepProgress('progress:todayWeigh', { weight: '83', bf: '' }, { unit: 'metric', day: '2026-12-18' });
  prog.moveStaleToday(opts); // slot taken: it waits
  assert.ok(getDraft('progress:staleWeighIn'));
  assert.equal(prog.restampWaiting('imperial', kg2lb), true);
  const w = getDraft('progress:staleWeighIn');
  assert.equal(w._u, 'imperial');
  assert.equal(w.weight, '183');
  // The unit check (saved unit imperial) does not drop it, and when the slot frees it moves in readable in lb.
  assert.deepEqual(prog.dropUnitMismatch(['progress:staleWeighIn'], 'imperial'), []);
  clearAllDrafts();
});

test('the draft unit sees a moved stale weigh-in: moveStaleToday runs before draftUnit is read (behaviour)', () => {
  clearAllDrafts();
  prog.keepProgress('progress:todayWeigh', { weight: '180', bf: '' }, { unit: 'imperial', day: '2026-12-18' });
  prog.moveStaleToday(opts);
  assert.equal(prog.draftUnit(['progress:numbersWeight', 'progress:pastWeighIn']), 'imperial');
  clearAllDrafts();
});

test('a second stale today-draft while the parked slot is taken is kept in a list, and both move in later, oldest first', () => {
  clearAllDrafts();
  prog.keepProgress('progress:pastWeighIn', { date: '2026-12-15', weight: '80', bf: '' }, { unit: 'metric' });
  prog.keepProgress('progress:todayWeigh', { weight: '83', bf: '' }, { unit: 'metric', day: '2026-12-17' });
  prog.moveStaleToday({ today: '2026-12-18', earliest: '2026-12-11' });
  prog.keepProgress('progress:todayWeigh', { weight: '84', bf: '' }, { unit: 'metric', day: '2026-12-18' });
  prog.moveStaleToday({ today: '2026-12-19', earliest: '2026-12-11' });
  assert.equal(getDraft('progress:todayWeigh'), undefined, 'not left under the today key (readProgress would drop it)');
  const parked = getDraft('progress:staleWeighIn');
  assert.equal(Array.isArray(parked), true);
  assert.deepEqual(parked.map((x) => x.weight).sort(), ['83', '84']);
  clearAllDrafts();
  prog.keepProgress('progress:todayWeigh', { weight: '83', bf: '' }, { unit: 'metric', day: '2026-12-17' });
  prog.keepProgress('progress:pastWeighIn', { date: '2026-12-15', weight: '80', bf: '' }, { unit: 'metric' });
  prog.moveStaleToday({ today: '2026-12-18', earliest: '2026-12-11' });
  prog.keepProgress('progress:todayWeigh', { weight: '84', bf: '' }, { unit: 'metric', day: '2026-12-18' });
  prog.moveStaleToday({ today: '2026-12-19', earliest: '2026-12-11' });
  getDraft('progress:pastWeighIn') && require('../lib/draftStore').clearDraft('progress:pastWeighIn'); // saved
  assert.equal(prog.moveStaleToday({ today: '2026-12-19', earliest: '2026-12-11' }), true);
  assert.equal(prog.readProgress('progress:pastWeighIn', { unit: 'metric' }).weight, '83', 'the oldest first');
  assert.equal(getDraft('progress:staleWeighIn').weight, '84', 'the other still waits');
  clearAllDrafts();
});

test('a moved weigh-in stamped with the other unit (unit save lost) is converted, never dropped by the unit check', () => {
  clearAllDrafts();
  const lb2kg = (t, from, to) => (from === 'imperial' && to === 'metric' ? String(Math.round(Number(t) / 2.20462 * 10) / 10) : t);
  prog.keepProgress('progress:todayWeigh', { weight: '180', bf: '' }, { unit: 'imperial', day: '2026-12-17' });
  prog.moveStaleToday({ today: '2026-12-18', earliest: '2026-12-11' }); // moved into pastWeighIn, stamped imperial
  prog.keepProgress('progress:todayWeigh', { weight: '181', bf: '' }, { unit: 'imperial', day: '2026-12-18' });
  assert.equal(prog.restampWaiting('metric', lb2kg, { alsoKeys: ['progress:pastWeighIn', 'progress:todayWeigh'] }), true);
  assert.deepEqual(prog.dropUnitMismatch(['progress:pastWeighIn', 'progress:todayWeigh'], 'metric'), []);
  assert.equal(prog.readProgress('progress:pastWeighIn', { unit: 'metric' }).weight, '81.6');
  assert.equal(prog.readProgress('progress:todayWeigh', { unit: 'metric', today: '2026-12-18' }).weight, '82.1');
  clearAllDrafts();
});
