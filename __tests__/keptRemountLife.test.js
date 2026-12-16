'use strict';
// Senior review 2026-12-16 of the fold remount keepers (lib/keptState, lib/sheetDraft): behaviour only (React does not
// render in this repo, so the rules are tested on the pure functions the hooks call).
const test = require('node:test');
const assert = require('node:assert/strict');
const { clearAllDrafts, getDraft, setDraft } = require('../lib/draftStore');
const { readKept, writeKept, holdKept, releaseKept, makeKeptSetter } = require('../lib/keptState');
const { createSheetDraft } = require('../lib/sheetDraft');
const { restorableDoseSheet, restorableDiaryRow, restoreDecision } = require('../lib/keptRestore');

const SIZE_A = { width: 1968, height: 2184 };
const SIZE_B = { width: 1080, height: 2520 };

// 1a: a window is taken back only right after the old screen went away, or at another window size.
test('1a: a kept window comes back 300 ms after the old screen unmounted, not 5 s after, and not twice', () => {
  clearAllDrafts();
  holdKept('log:doseEdit');
  writeKept('log:doseEdit', { mode: 'dose', log: { id: 1 } });
  releaseKept('log:doseEdit', 10000, SIZE_A);
  assert.deepEqual(readKept('log:doseEdit', null, { now: 10300, size: SIZE_A }), { mode: 'dose', log: { id: 1 } });
  clearAllDrafts();
  holdKept('log:doseEdit');
  writeKept('log:doseEdit', { mode: 'dose', log: { id: 1 } });
  releaseKept('log:doseEdit', 10000, SIZE_A);
  assert.equal(readKept('log:doseEdit', null, { now: 15000, size: SIZE_A }), null, 'hours later, same size: a new visit');
  assert.equal(readKept('log:doseEdit', null, { now: 15001, size: SIZE_A }), null, 'and it was cleared, not just hidden');
});

test('1a: a changed window size (the fold itself) accepts the kept value even when slow', () => {
  clearAllDrafts();
  holdKept('k');
  writeKept('k', 'ghk');
  releaseKept('k', 1000, SIZE_A);
  assert.equal(readKept('k', null, { now: 9000, size: SIZE_B }), 'ghk');
});

test('1a: folding twice in a row keeps the window both times', () => {
  clearAllDrafts();
  holdKept('k'); writeKept('k', 'ghk'); // instance 1
  // fold 1: instance 2 renders before instance 1 is released
  assert.equal(readKept('k', null, { now: 5000, size: SIZE_B }), 'ghk');
  releaseKept('k', 5001, SIZE_A); holdKept('k'); // cleanups, then the new mount effect
  // fold 2, a long while later at the first size again: instance 3 renders before instance 2 is released
  assert.equal(readKept('k', null, { now: 60000, size: SIZE_A }), 'ghk');
});

// 1b / 1c
test('1b: the restored dose row is dropped when deleted or changed, kept when identical', () => {
  const kept = { id: 7, outcome: 'Taken', logged_at: '2026-12-16T10:00:00.000Z', dose_amount: 5, dose_unit: 'mg' };
  assert.equal(restorableDoseSheet(kept, null), null, 'deleted / gone');
  assert.equal(restorableDoseSheet(kept, { ...kept, sync_status: 'deleted' }), null);
  assert.equal(restorableDoseSheet(kept, { ...kept, outcome: 'Skipped' }), null, 'result changed');
  assert.equal(restorableDoseSheet(kept, { ...kept, dose_amount: 6 }), null, 'dose changed');
  assert.equal(restorableDoseSheet(kept, { ...kept, logged_at: '2026-12-16T11:00:00.000Z' }), null, 'time changed');
  assert.equal(restorableDoseSheet(kept, { ...kept, dose_amount: '5' }), kept, 'same dose stored as text');
  const edit = { mode: 'dose', log: kept, name: 'X' };
  assert.equal(restorableDoseSheet(edit, { ...kept }), edit, 'the editor holds the row in .log');
  assert.equal(restorableDoseSheet(edit, null), null);
});

test('1c: the diary edit restores only a row that still exists unchanged', () => {
  const row = { key: 'd3', atMs: 100, glucose: null, unit: null, meal: null, note: null, doses: [{ id: 3, protocolId: 1, units: 8, unit: 'U' }] };
  assert.equal(restorableDiaryRow(row, []), null, 'row deleted');
  assert.equal(restorableDiaryRow(row, [{ ...row, doses: [{ id: 3, protocolId: 1, units: 9, unit: 'U' }] }]), null, 'dose edited');
  const same = { ...row };
  assert.equal(restorableDiaryRow(row, [same]), same);
});

// 2: several instances share a key.
test('2: an instance that mounts closed never clears the draft of the open one', () => {
  clearAllDrafts();
  const a = createSheetDraft('dtSheet:input');
  assert.equal(a.sync(true), true);
  a.keep({ title: 'T', text: 'typed' }, true);
  const b = createSheetDraft('dtSheet:input'); // the second DTSheet, mounted hidden
  assert.equal(b.sync(false), false);
  assert.deepEqual(a.take(), { title: 'T', text: 'typed' }, 'A text is still there');
  assert.deepEqual(createSheetDraft('dtSheet:input').take(), { title: 'T', text: 'typed' }, 'and survives the next fold');
});

test('2: the instance that saw the sheet open clears the draft when it closes', () => {
  clearAllDrafts();
  const a = createSheetDraft('vial:new');
  a.sync(true); a.keep({ day: '7' }, true);
  a.sync(false);
  assert.equal(createSheetDraft('vial:new').take(), null);
});

test('2: a sheet draft too is dropped when its instance went away long ago', () => {
  clearAllDrafts();
  const a = createSheetDraft('meals:sheet', { now: 0, size: SIZE_A });
  a.sync(true); a.keep({ plan: 'custom' }, true);
  a.unmounted(1000, SIZE_A);
  assert.equal(createSheetDraft('meals:sheet', { now: 1300, size: SIZE_A }).take().plan, 'custom');
  clearAllDrafts();
  const c = createSheetDraft('copper:ghk', { now: 0, size: SIZE_A });
  c.sync(true); c.keep({ text: '1' }, true);
  c.unmounted(1000, SIZE_A);
  assert.equal(createSheetDraft('copper:ghk', { now: 9000, size: SIZE_A }).take(), null);
});

// 3
test('3: a restored window is dropped when Today\'s queue is busy', () => {
  assert.equal(restoreDecision({ busy: () => true }), 'discard');
  assert.equal(restoreDecision({ busy: () => false }), 'restore');
  assert.equal(restoreDecision(null), 'restore', 'a screen of its own has no queue');
});

// 4
test('4: a late setter call after the screen unmounted writes nothing', () => {
  clearAllDrafts();
  let mounted = true;
  const ref = { current: null };
  let state = null;
  const set = makeKeptSetter({ key: 'meals:row:open', ref, isMounted: () => mounted, setValue: (v) => { state = v; } });
  set(true);
  assert.equal(readKept('meals:row:open', false), true);
  mounted = false;
  set(null);
  assert.equal(readKept('meals:row:open', false), true, 'unchanged after unmount');
  assert.equal(state, true);
  assert.equal(getDraft('kept:meals:row:open'), true);
  setDraft('x', 1);
});

// 5
test('5: with the full wipe not registered, wipeNow also empties the drafts', () => {
  const { wipeNowWithFallback } = require('../lib/signedOut');
  clearAllDrafts();
  setDraft('protocolNote:1', { text: 'a', base: '' });
  let db = 0;
  wipeNowWithFallback({ clearLocalDatabase: () => { db += 1; }, clearAllDrafts });
  assert.equal(db, 1);
  assert.equal(getDraft('protocolNote:1'), undefined);
});

test('account data never reaches the next account: sign-out clears the stamps with the values', () => {
  clearAllDrafts();
  holdKept('k'); writeKept('k', 'v'); releaseKept('k', 1, SIZE_A);
  clearAllDrafts();
  assert.equal(readKept('k', null, { now: 2, size: SIZE_A }), null);
});
