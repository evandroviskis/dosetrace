'use strict';
// DI-22a (docs/specs/diario-insulina.md, plan section 3a): a rapid insulin "Sem horário fixo" is an
// explicit as-needed schedule — an insulin row (is_insulin) with no dose time. It expects 0 doses
// every day (also on its creation day, where the 1-dose floor of a normal protocol does not apply),
// has no slot, no next due date, nothing in the agenda or a backfill, and no ceiling on Taken rows.
// A basal with a habitual time stays a normal 1/day schedule. Built before any other insulin work.
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../lib/schedule');

const OLD = '2026-09-01T08:00:00';
const rapid = (extra = {}) => ({ id: 7, is_insulin: 1, insulin_kind: 'rapid', type: 'rtu', start_date: '2026-09-01', interval_days: 1, doses_per_day: 1, reminder_time: '', created_at: OLD, ...extra });
const basal = (extra = {}) => ({ id: 8, is_insulin: 1, insulin_kind: 'basal', type: 'rtu', start_date: '2026-09-01', interval_days: 1, doses_per_day: 1, reminder_time: '07:30', created_at: OLD, ...extra });
const DAY = new Date(2026, 11, 11, 12, 0);

test('isAsNeeded: an insulin with no time is as-needed; with a time, or not an insulin, it is not', () => {
  assert.equal(S.isAsNeeded(rapid()), true);
  assert.equal(S.isAsNeeded(rapid({ reminder_time: null })), true);
  assert.equal(S.isAsNeeded(rapid({ is_insulin: true })), true);
  assert.equal(S.isAsNeeded(basal()), false);
  assert.equal(S.isAsNeeded({ ...rapid(), is_insulin: 0 }), false, 'a normal protocol without a time keeps its old schedule');
  assert.equal(S.isAsNeeded(null), false);
});

test('as-needed: expects 0 doses and no slot every day, also on the creation day', () => {
  assert.equal(S.expectedDosesOn(rapid(), DAY), 0);
  assert.deepEqual(S.expectedSlotTimesOn(rapid(), DAY), []);
  const createdToday = rapid({ start_date: '2026-12-11', created_at: new Date(2026, 11, 11, 9, 0).toISOString() });
  assert.equal(S.expectedDosesOn(createdToday, DAY), 0, 'no creation-day floor of 1');
  assert.deepEqual(S.expectedSlotTimesOn(createdToday, DAY), []);
});

test('as-needed: no next due date, next dose at Infinity, nothing in the agenda or a backfill', () => {
  assert.equal(S.nextDueDate(rapid(), DAY), null);
  assert.equal(S.nextDoseAt(rapid(), 0, DAY), Infinity);
  assert.equal(S.nextDoseAt(rapid(), 3, DAY), Infinity);
  const ag = S.upcomingAgenda([rapid()], DAY);
  assert.deepEqual(ag, { tomorrow: [], next5: [], laterCount: 0 });
  assert.deepEqual(S.elapsedDoseSlots(rapid(), DAY.getTime()), []);
});

test('dailyDoseCap: no ceiling for as-needed, doses_per_day otherwise', () => {
  assert.equal(S.dailyDoseCap(rapid()), Infinity);
  assert.equal(S.dailyDoseCap(basal()), 1);
  assert.equal(S.dailyDoseCap({ doses_per_day: 3 }), 3);
  assert.equal(S.dailyDoseCap({}), 1);
});

test('a basal with a habitual time keeps a normal 1/day schedule', () => {
  assert.equal(S.expectedDosesOn(basal(), DAY), 1);
  assert.deepEqual(S.expectedSlotTimesOn(basal(), DAY), ['07:30']);
  assert.ok(S.nextDueDate(basal(), DAY));
});
