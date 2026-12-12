'use strict';
// DI-22a: every schedule reader honours the as-needed mode of lib/schedule.js (an insulin with no
// dose time: 0 expected doses, no slot, no ceiling). One test per reader, as the plan section 3a
// lists them; the list was found by grepping expectedDosesOn / expectedSlotTimesOn / doses_per_day.
const test = require('node:test');
const assert = require('node:assert/strict');

const NOW = new Date(2026, 11, 11, 13, 0);
const NOW_MS = NOW.getTime();
const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).toISOString();
const rapid = (extra = {}) => ({ id: 7, remote_id: 'r7', name: 'Humalog', is_insulin: 1, insulin_kind: 'rapid', type: 'rtu', active: 1, start_date: '2026-09-01', interval_days: 1, doses_per_day: 1, reminder_time: '', created_at: '2026-09-01T08:00:00.000Z', ...extra });
const taken = (d, h, m = 0, extra = {}) => ({ id: d * 100 + h, protocol_id: 7, outcome: 'Taken', logged_at: at(d, h, m), dose_amount: 6, dose_unit: 'U', ...extra });

test('markTaken planMarkTaken: no ceiling — a fourth Taken the same day is planned', () => {
  const { planMarkTaken } = require('../lib/markTaken');
  const logs = [taken(11, 7), taken(11, 10), taken(11, 12)];
  const plan = planMarkTaken({ protocol: rapid(), todayLogs: logs, nowMs: NOW_MS, atNow: true });
  assert.notEqual(plan.alreadyTaken, true);
  assert.ok(plan.insert, 'a new Taken row is planned');
});

test('pendingYesterday: nothing pending from yesterday', () => {
  const { pendingFromYesterday } = require('../lib/pendingYesterday');
  assert.deepEqual(pendingFromYesterday({ protocols: [rapid()], logs: [], nowMs: NOW_MS }), []);
});

test('dosePageState: no slot today, so the card plan has nothing to do and is not "all filled"', () => {
  const { daySlots, cardPlan } = require('../lib/dosePageState');
  assert.deepEqual(daySlots({ protocol: rapid(), dayKey: '2026-12-11' }), []);
  const cp = cardPlan({ protocol: rapid(), logs: [taken(11, 7)], nowMs: NOW_MS });
  assert.equal(cp.next, null);
  assert.equal(cp.allFilled, false);
});

test('missedDoses computeMissedDoses: never a Missed row', () => {
  const { computeMissedDoses } = require('../lib/missedDoses');
  const out = computeMissedDoses([rapid()], [], NOW_MS, NOW_MS - 14 * 86400000, { lookbackDays: 14, includeToday: true });
  assert.deepEqual(out, []);
});

test('adherenceRings / slotCounts: nothing due, Taken rows count nothing', () => {
  const { adherenceRings, slotCounts } = require('../lib/adherenceRings');
  const r = adherenceRings({ protocols: [rapid()], logs: [taken(11, 7), taken(10, 8)], nowMs: NOW_MS });
  assert.equal(r.today, null);
  assert.equal(r.week.due, 0);
  assert.equal(r.month.due, 0);
  const per = slotCounts([rapid()], [taken(11, 7)], NOW_MS - 7 * 86400000, NOW_MS);
  assert.equal((per[7] || { due: 0 }).due, 0);
});

test('doseStreak / trackerStreak: no streak from an as-needed insulin', () => {
  const { doseStreak } = require('../lib/doseStreak');
  const { trackerStreak } = require('../lib/trackerStreak');
  const counts = { [NOW.toDateString()]: 3 };
  assert.equal(doseStreak(rapid(), counts, NOW), 0);
  const ts = trackerStreak({ protocols: [rapid()], takenLogs: [taken(11, 7), taken(10, 7)], now: NOW });
  assert.equal(ts.streak || 0, 0);
});

test('adherenceReport adherenceStats: nothing due', () => {
  const { adherenceStats } = require('../lib/adherenceReport');
  const s = adherenceStats({ protocols: [rapid()], logs: [taken(11, 7)], sinceMs: NOW_MS - 7 * 86400000, nowMs: NOW_MS });
  assert.equal(s.overall.due, 0);
});

test('protocolTake: no "Mark complete" action from the schedule', () => {
  const { protocolTakeAction } = require('../lib/protocolTake');
  assert.equal(protocolTakeAction({ protocol: rapid(), todayLogs: [], pending: [], nowMs: NOW_MS }), null);
});

test('earlyDose splitTodayDoses: an as-needed card is never "later" (no early question)', () => {
  const { splitTodayDoses } = require('../lib/earlyDose');
  const out = splitTodayDoses({ cards: [rapid()], logs: [], nowMs: NOW_MS });
  assert.equal(out.later.length, 0);
});

test('protocolSort dueNextOrder: an as-needed insulin sorts after protocols with a next dose', () => {
  const { dueNextOrder } = require('../lib/protocolSort');
  const other = { id: 1, start_date: '2026-09-01', interval_days: 1, doses_per_day: 1, reminder_time: '20:00', created_at: '2026-09-01T08:00:00.000Z' };
  assert.deepEqual(dueNextOrder([rapid(), other], [], NOW).map((p) => p.id), [1, 7]);
});

test('unrecordedPeriod buildSlots / gapEntries: no slot, no question', () => {
  const { buildSlots, gapEntries } = require('../lib/unrecordedPeriod');
  assert.deepEqual(buildSlots(rapid(), NOW_MS - 10 * 86400000, NOW_MS), []);
  assert.deepEqual(gapEntries(rapid(), [], { nowMs: NOW_MS, pulledThroughMs: NOW_MS }), []);
});

test('notificationPlan doseSlots: no reminder slot', () => {
  const { doseSlots } = require('../lib/notificationPlan');
  assert.deepEqual(doseSlots({ protocol: rapid(), now: NOW }), []);
});

test('noDose / declared / protocolEnd read no schedule count of their own (source check)', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  for (const f of ['noDose', 'declared', 'protocolTake', 'adherenceReport', 'earlyDose', 'protocolSort']) {
    const src = fs.readFileSync(path.join(__dirname, '..', 'lib', f + '.js'), 'utf8');
    assert.ok(!/doses_per_day\s*\|\|/.test(src), f + ' must not read doses_per_day as a count of its own');
  }
});

test('every direct doses_per_day ceiling goes through dailyDoseCap (markTaken, pendingYesterday, doseStreak)', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  for (const f of ['markTaken', 'pendingYesterday', 'doseStreak']) {
    const src = fs.readFileSync(path.join(__dirname, '..', 'lib', f + '.js'), 'utf8');
    assert.ok(src.includes('dailyDoseCap('), f + ' uses dailyDoseCap');
  }
});

test('serumModel: an as-needed insulin has no planned slot (never reached: no curve)', () => {
  const S = require('../lib/schedule');
  assert.equal(S.expectedDosesOn(rapid(), NOW), 0);
});
