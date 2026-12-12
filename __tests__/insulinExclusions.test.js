'use strict';
// DI-12 / DI-22 (docs/specs/diario-insulina.md, plan section 3a): what never applies to an insulin
// protocol — also a basal WITH a habitual time (07:30), which keeps its normal 1/day schedule for
// Today (DI-13: Concluir and Pular) but is never judged: no curve (also by a catalog or typed name
// the curve table knows), no vial or supply block, no auto-Missed row, no pending-from-yesterday
// slot, no unrecorded-period question, no early-dose question, no ring, streak or adherence count.
// Each exclusion has its own test (plan section 9, risk 1).
const test = require('node:test');
const assert = require('node:assert/strict');

const NOW = new Date(2026, 11, 11, 13, 0);
const NOW_MS = NOW.getTime();
const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).toISOString();
const basal = (extra = {}) => ({ id: 8, remote_id: 'r8', name: 'Lantus', compound_id: 'rtu_insulin_glargine', is_insulin: 1, insulin_kind: 'basal', type: 'rtu', active: 1, start_date: '2026-09-01', interval_days: 1, doses_per_day: 1, reminder_time: '07:30', created_at: '2026-09-01T08:00:00.000Z', dose: '', dose_unit: 'U', ...extra });
const taken = (d, h, m = 0) => ({ id: d * 100 + h, protocol_id: 8, outcome: 'Taken', logged_at: at(d, h, m), dose_amount: 18, dose_unit: 'U' });

test('curve: an insulin never has a curve entry, even under a name the half-life table knows', () => {
  const { curveEntryOf, splitCurveProtocols } = require('../lib/serumModel');
  const { getHalfLifeEntry } = require('../lib/halfLives');
  const asNormal = { ...basal(), is_insulin: 0, compound_id: null, name: 'BPC-157', dose: '250', dose_unit: 'mcg' };
  assert.ok(getHalfLifeEntry('BPC-157'), 'the name has a curve entry');
  assert.ok(curveEntryOf(asNormal), 'a normal protocol of that name draws');
  const ins = { ...asNormal, is_insulin: 1 };
  assert.equal(curveEntryOf(ins), null);
  const split = splitCurveProtocols([ins]);
  assert.equal(split.active.length, 0);
  for (const k of Object.keys(split)) {
    if (Array.isArray(split[k])) assert.ok(!split[k].some((x) => (x && (x.id === 8 || x === 'BPC-157'))), 'not listed in ' + k);
  }
});

test('curve: every curve reader goes through curveEntryOf (no getHalfLifeEntry(matchName(...)) left)', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  for (const f of ['lib/serumModel.js', 'lib/declared.js', 'lib/doseActions.js', 'screens/SerumCurveScreen.js']) {
    const src = fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
    const n = (src.match(/getHalfLifeEntry\(matchName\(/g) || []).length;
    assert.equal(n, f === 'lib/serumModel.js' ? 1 : 0, f + ' (only the curveEntryOf helper itself may call it)');
  }
});

test('history question (declared): none for an insulin', () => {
  const { historyQuestion } = require('../lib/declared');
  assert.equal(historyQuestion({ ...basal(), is_insulin: 1, compound_id: null, name: 'BPC-157', start_date: '2026-11-01' }, NOW_MS), null);
});

test('supply: no vial or supply block on the protocol page, no vial notice', () => {
  const { detailBlocks, supplyNotice } = require('../lib/supplyNotice');
  assert.deepEqual(detailBlocks(basal()), { draw: false, vialBlock: false });
  assert.equal(supplyNotice(basal(), null), null);
});

test('Missed scan: never a Missed row for an insulin with a habitual time', () => {
  const { computeMissedDoses } = require('../lib/missedDoses');
  const out = computeMissedDoses([basal()], [], NOW_MS, NOW_MS - 10 * 86400000, { lookbackDays: 14, includeToday: true });
  assert.deepEqual(out, []);
});

test('pending from yesterday: no slot offered for an insulin', () => {
  const { pendingFromYesterday } = require('../lib/pendingYesterday');
  const early = new Date(2026, 11, 11, 1, 0).getTime();
  assert.deepEqual(pendingFromYesterday({ protocols: [basal({ reminder_time: '20:00' })], logs: [], nowMs: early }), []);
  const zh = [{ tz: 'UTC', sinceMs: 0 }];
  assert.deepEqual(pendingFromYesterday({ protocols: [basal({ reminder_time: '20:00' })], logs: [], nowMs: early, zoneHistory: zh }), []);
});

test('unrecorded period: no question for an insulin', () => {
  const { gapEntries, unrecordedAsks } = require('../lib/unrecordedPeriod');
  assert.deepEqual(gapEntries(basal(), [], { nowMs: NOW_MS, pulledThroughMs: NOW_MS }), []);
  assert.deepEqual(unrecordedAsks([basal()], [], { nowMs: NOW_MS, pulledThroughMs: NOW_MS }), []);
});

test('early dose: an insulin card is never held as "later" (no early-dose question)', () => {
  const { splitTodayDoses } = require('../lib/earlyDose');
  const morning = new Date(2026, 11, 11, 3, 0).getTime(); // 07:30 is 4.5 h away
  const out = splitTodayDoses({ cards: [basal()], logs: [], nowMs: morning });
  assert.equal(out.later.length, 0);
  assert.equal(out.now.length, 1);
});

test('rings: an insulin counts in no ring, Taken or not', () => {
  const { adherenceRings, slotCounts } = require('../lib/adherenceRings');
  const r = adherenceRings({ protocols: [basal()], logs: [taken(11, 7, 30)], nowMs: NOW_MS });
  assert.equal(r.today, null);
  assert.equal(r.week.due, 0);
  assert.equal(r.week.taken, 0);
  assert.equal(r.month.due, 0);
  assert.equal((slotCounts([basal()], [taken(11, 7, 30)], NOW_MS - 7 * 86400000, NOW_MS)[8] || { due: 0 }).due, 0);
});

test('streaks: no dose streak and no tracker streak from an insulin', () => {
  const { doseStreak } = require('../lib/doseStreak');
  const { trackerStreak } = require('../lib/trackerStreak');
  const counts = {};
  for (let i = 0; i < 5; i++) { const d = new Date(NOW); d.setDate(d.getDate() - i); counts[d.toDateString()] = 1; }
  assert.equal(doseStreak(basal(), counts, NOW), 0);
  const logs = [0, 1, 2, 3].map((i) => taken(11 - i, 7, 30));
  const ts = trackerStreak({ protocols: [basal()], takenLogs: logs, now: NOW });
  assert.equal(ts.streak || 0, 0);
});

test('adherence report: an insulin is not in the report', () => {
  const { adherenceStats } = require('../lib/adherenceReport');
  const s = adherenceStats({ protocols: [basal()], logs: [taken(11, 7, 30), { ...taken(10, 7, 30), outcome: 'Missed' }], sinceMs: NOW_MS - 7 * 86400000, nowMs: NOW_MS });
  assert.equal(s.overall.due, 0);
  assert.equal(s.overall.missed, 0);
  assert.equal(s.overall.taken, 0);
  assert.equal(s.perProtocol.length, 0);
});

test('DI-12: a catalog insulin id never charts, also with the switch off (is_insulin 0)', () => {
  const { curveEntryOf } = require('../lib/serumModel');
  const { INSULIN_PICKER, INSULIN_LEGACY } = require('../lib/insulinCatalog');
  for (const e of [...INSULIN_PICKER, ...INSULIN_LEGACY]) {
    assert.equal(curveEntryOf({ compound_id: e.id, name: '', type: 'rtu', is_insulin: 0 }), null, e.id);
  }
});

test('DI-22: the app search never reads the diary (no glucose value, meal or note can be listed)', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  for (const f of ['appSearch', 'appSearchCatalog', 'appSearchNav', 'appSearchRecords', 'appSearchStore', 'appSearchText']) {
    const src = fs.readFileSync(path.join(__dirname, '..', 'lib', f + '.js'), 'utf8');
    assert.ok(!/diary_entries|glucose|readInsulinDiary/.test(src), f);
  }
});
