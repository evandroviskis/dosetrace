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
  assert.equal(restorableDoseSheet(kept, { ...kept, logged_at: '2026-12-16T10:00:00Z' }), kept, 'same instant, written another way');
  const edit = { mode: 'dose', log: kept, name: 'X' };
  assert.equal(restorableDoseSheet(edit, { ...kept }), edit, 'the editor holds the row in .log');
  assert.equal(restorableDoseSheet(edit, null), null);
});

test('1c: the diary edit restores only a row that still exists unchanged', () => {
  const row = { key: 'd3', atMs: 100, glucose: null, unit: null, meal: null, note: null, doses: [{ id: 3, protocolId: 1, units: 8, unit: 'U' }] };
  assert.equal(restorableDiaryRow(row, []), null, 'row deleted');
  assert.equal(restorableDiaryRow(row, [{ ...row, doses: [{ id: 3, protocolId: 1, units: 9, unit: 'U' }] }]), null, 'dose edited');
  const same = { ...row };
  assert.equal(restorableDiaryRow(row, [same]), row, 'the kept row itself comes back (same identity: the sheet does not redraw)');
  assert.equal(restorableDiaryRow(row, [{ ...row, doses: [{ id: 3, protocolId: 1, units: 8, unit: 'U', site: 'abdomen' }] }]), null, 'site edited');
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
  assert.equal(restoreDecision({ showing: () => true, busy: () => false }), 'discard');
  assert.equal(restoreDecision({ showing: () => false, busy: () => true }), 'restore', 'a queued site question is not a popup on screen');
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

// ---- Re-review 2026-12-16 ----
const fs = require('node:fs');
const path = require('node:path');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('R1: the diary edit sheet never re-draws its draft: the kept row, not a new object, and no setEditing with a valid row', () => {
  const sec = src('screens/components/InsulinDiarySection.js');
  assert.ok(!/setEditing\(\s*restorableDiaryRow/.test(sec), 'setEditing is only called to discard');
  assert.ok(/restorableDiaryRow\(editing, diary\.rows\)\)\s*setEditing\(null\)/.test(sec));
  assert.ok(/!restoredEdit\.current \|\| \(diary\.ready && restorableDiaryRow\(editing, diary\.rows\) != null\)/.test(sec), 'the sheet draws only for a valid row (wiring; the rule is run in R1 run)');
  assert.ok(/useKeptState\('insulinDiary:editing', null, diary\.ready/.test(sec), 'validated before the first draw when the rows are ready');
});

test('R2: a window kept hours ago at another size, or with the clock set back, is not taken back', () => {
  clearAllDrafts();
  holdKept('r2k'); writeKept('r2k', 'v'); releaseKept('r2k', 1000, SIZE_A);
  assert.equal(readKept('r2k', null, { now: 1000 + 3 * 3600 * 1000, size: SIZE_B }), null, '3 h later, other size');
  clearAllDrafts();
  holdKept('r2k'); writeKept('r2k', 'v'); releaseKept('r2k', 100000, SIZE_A);
  assert.equal(readKept('r2k', null, { now: 50000, size: SIZE_B }), null, 'clock set back');
  clearAllDrafts();
  holdKept('r2k'); writeKept('r2k', 'v'); releaseKept('r2k', 1000, SIZE_A);
  assert.equal(readKept('r2k', null, { now: 10000, size: SIZE_B }), 'v', '9 s, other size: still the fold');
});

test('R2: stamps and reads use the monotonic clock', () => {
  for (const f of ['components/useKeptState.js', 'components/useRemountDraft.js', 'lib/sheetDraft.js', 'lib/keptState.js']) {
    assert.ok(!/Date\.now\(\)/.test(src(f)), f + ' has no Date.now');
    assert.ok(/nowMs/.test(src(f)), f + ' uses nowMs');
  }
  const { nowMs } = require('../lib/monoClock');
  assert.ok(nowMs() <= nowMs() + 0 && typeof nowMs() === 'number');
});

test('R3: the busy queue does not discard the editor that is the queue; the decision is made before the first draw', () => {
  assert.equal(restoreDecision({ showing: () => false, busy: () => true }), 'restore');
  const log = src('screens/LogScreen.js');
  assert.ok(!/useEffect\(\(\) => \{[^]{0,200}restoreDecision/.test(log), 'no discard in an effect');
  assert.ok(/restoreDecision\(embedded && popupGate \? popupGate : null\)/.test(log), 'the decision is in the validate, from the props (the const gate is declared further down)');
  const today = src('screens/TodayScreen.js');
  assert.ok(/showing: \(\) => todayPopupBusy\(\)/.test(today));
  const fn = today.slice(today.indexOf('function todayPopupBusy'), today.indexOf('function todayPopupBusy') + 500);
  assert.ok(!fn.includes('logPopupOpenRef'), 'showing never reads the log popup flag');
});

test('R4: no key is held by two live owners at once', () => {
  const row = src('screens/components/MealTimesSheet.js');
  assert.ok(/useKeptState\(`meals:row:open:\$\{variant\}`/.test(row), 'one key per variant');
  assert.ok(/variant = 'card'/.test(row));
  const nut = src('screens/components/NutritionLogger.js');
  assert.ok(!/MealTimesRow variant="settings"/.test(nut));
  const keys = [];
  const walk = (d) => fs.readdirSync(path.join(__dirname, '..', d), { withFileTypes: true }).forEach((e) => {
    const rel = d + '/' + e.name;
    if (e.isDirectory()) { if (!/node_modules|\.claude|android|ios|__tests__/.test(e.name)) walk(rel); return; }
    if (!/\.js$/.test(e.name)) return;
    const t = src(rel);
    for (const m of t.matchAll(/useKeptState\((['`])([^'`$]+)\1/g)) keys.push(m[2]);
  });
  ['screens', 'components'].forEach(walk);
  assert.equal(new Set(keys).size, keys.length, 'static keys are unique: ' + keys.join(','));
});

test('R5: the diary signature sees the injection site', () => {
  const row = { key: 'd3', atMs: 100, glucose: null, unit: null, meal: null, note: null, doses: [{ id: 3, protocolId: 1, units: 8, unit: 'U', site: 'a' }] };
  assert.equal(restorableDiaryRow(row, [{ ...row, doses: [{ ...row.doses[0], site: 'b' }] }]), null);
});

test('R6: a failing database wipe still empties the drafts, then throws', () => {
  const { wipeNowWithFallback } = require('../lib/signedOut');
  clearAllDrafts();
  setDraft('protocolNote:1', { text: 'a', base: '' });
  assert.throws(() => wipeNowWithFallback({ clearLocalDatabase: () => { throw new Error('db'); }, clearAllDrafts }), /db/);
  assert.equal(getDraft('protocolNote:1'), undefined);
});

// R7 is now run in T2 (user_id compared by sameLog).

// ---- Third review 2026-12-16 ----
test('T1: Continue with no session and a failing wipe says failed and keeps the verdict', async () => {
  const { continueWithoutSession } = require('../lib/signedOut');
  const calls = [];
  const flow = { clearOnSignOut: async () => { calls.push('clear'); }, finishVerdict: async () => { calls.push('finish'); } };
  const r = await continueWithoutSession({ wipeNow: () => { throw new Error('db'); }, flow });
  assert.deepEqual(r, { failed: true });
  assert.deepEqual(calls, [], 'the verdict is not removed');
  const ok = await continueWithoutSession({ wipeNow: () => {}, flow });
  assert.deepEqual(ok, { ok: true });
  assert.deepEqual(calls, ['clear', 'finish']);
});

test('T2: a dose row of another account is not the kept one', () => {
  const kept = { id: 7, outcome: 'Taken', logged_at: '2026-12-16T10:00:00.000Z', dose_amount: 5, dose_unit: 'mg' };
  assert.equal(restorableDoseSheet({ ...kept, user_id: 'A' }, { ...kept, user_id: 'B' }), null);
  const same = { ...kept, user_id: 'A' };
  assert.equal(restorableDoseSheet(same, { ...kept, user_id: 'A' }), same);
  assert.equal(restorableDoseSheet({ ...kept }, { ...kept, user_id: null }) !== null, true, 'a legacy row without owner on both sides');
  const db = src('lib/database.js');
  const fn = db.slice(db.indexOf('export function getDoseLogForRestore'), db.indexOf('export function getDoseLogForRestore') + 600);
  assert.ok(/SELECT id, user_id,/.test(fn) && !/getLocalDataUserId/.test(fn));
});

test('T3: a remount of the whole screen takes the typed text when the sheet first opens', () => {
  clearAllDrafts();
  const first = createSheetDraft('t3k', { now: 1000, size: SIZE_A });
  first.sync(true); first.keep({ rowKey: 'd1', text: 'typed' }, true);
  first.unmounted(1000, SIZE_A);
  withClock(1300);
  const second = createSheetDraft('t3k', { now: 1200, size: SIZE_A }); // mounted closed: no take at mount
  assert.deepEqual(second.takeIfNotTaken(), { rowKey: 'd1', text: 'typed' });
  assert.equal(second.takeIfNotTaken(), null, 'only once');
});

test('R1 (run): the kept diary row is returned as the same object, never a copy', () => {
  const row = { key: 'd3', atMs: 100, glucose: 5, unit: 'mmol', meal: null, note: 'x', doses: [] };
  assert.equal(restorableDiaryRow(row, [{ ...row }]), row);
  assert.equal(restorableDiaryRow(row, [{ ...row, note: 'y' }]), null);
  assert.equal(restorableDiaryRow(row, []), null);
});

// A simulated monotonic clock: lib/monoClock reads global.performance.now.
const REAL_PERF_NOW = global.performance.now;
test.afterEach(() => { Object.defineProperty(global.performance, 'now', { value: REAL_PERF_NOW, configurable: true, writable: true }); }); // withClock never outlives its test
function withClock(ms) { Object.defineProperty(global.performance, 'now', { value: () => ms, configurable: true, writable: true }); }

test('T4: a sheet that mounted closed does not take a draft that was discarded minutes ago', () => {
  clearAllDrafts();
  const first = createSheetDraft('t4k', { now: 1000, size: SIZE_A });
  first.sync(true); first.keep({ rowKey: 'd1', text: 'old' }, true);
  first.unmounted(1000, SIZE_A);
  const second = createSheetDraft('t4k', { now: 1200, size: SIZE_A, getSize: () => SIZE_A });
  withClock(61200); // a minute later, the next tap on Edit
  assert.equal(second.takeIfNotTaken(), null);
});

test('T4: takeIfNotTaken is called only under lateRestore', () => {
  const fs = require('fs');
  const sheets = fs.readFileSync(require('path').join(__dirname, '../screens/components/InsulinSheets.js'), 'utf8');
  const sec = fs.readFileSync(require('path').join(__dirname, '../screens/components/InsulinDiarySection.js'), 'utf8');
  assert.ok(/lateRestore \? editKept\.takeIfNotTaken\(\) : null/.test(sheets));
  assert.ok(/lateRestore=\{restoredEdit\.current\}/.test(sec));
});

test('withClock never leaks: performance.now is the real one again after the tests that moved it', () => {
  assert.equal(global.performance.now, REAL_PERF_NOW);
});
