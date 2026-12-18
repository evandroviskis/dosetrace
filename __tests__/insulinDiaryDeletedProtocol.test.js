'use strict';
// DI-38: a DELETED insulin protocol's doses leave the diary list and the consultation sheet, exactly like the Dose
// log (lib/protocolEnd SQL_ALL_LOGS); Restore brings them back; an ENDED (not deleted) insulin keeps its rows.
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers/syncHarness');
const STORE = require('../lib/insulinDiaryStore');
const D = require('../lib/insulinDiary');
const SHEET = require('../lib/insulinSheet');
const PE = require('../lib/protocolEnd');

const U = 'user-1';
let seq = 0;
const newId = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`;

function setup() {
  const db = H.makeDb();
  const hum = db.runSync(
    `INSERT INTO protocols (user_id, name, compound_id, type, interval_days, doses_per_day, reminder_time, is_insulin, insulin_kind, active, created_at, updated_at, sync_status)
     VALUES (?, 'Humalog', 'rtu_insulin_humalog', 'rtu', 1, 1, '', 1, 'rapid', 1, '2026-12-01T08:00:00.000Z', 'L1', 'pending')`, [U]).lastInsertRowId;
  const t0 = Date.parse('2026-12-17T10:00:00Z');
  STORE.recordInsulinDose(db, { userId: U, plan: D.planInsulinSave({ picks: [{ protocol: { id: hum }, unitsText: '6', on: true }], nowMs: t0 }), newId, now: t0 });
  return { db, hum, t0 };
}
const counts = (db, t0) => {
  const rows = D.diaryRows({ ...STORE.readDiary(db, U), nameOf: () => 'Humalog' });
  const sheet = SHEET.sheetRows({ rows, days: 'all', nowMs: t0 + 3600000 });
  const log = db.getAllSync(PE.SQL_ALL_LOGS, [U]).length;
  return { diary: rows.length, sheet: sheet.rows.length, log };
};

test('DI-38: deleting the insulin protocol hides its doses in the diary, the sheet and the Dose log; Restore brings them back', () => {
  const { db, hum, t0 } = setup();
  assert.deepEqual(counts(db, t0), { diary: 1, sheet: 1, log: 1 });
  PE.softDeleteRow(db, hum);
  assert.deepEqual(counts(db, t0), { diary: 0, sheet: 0, log: 0 });
  PE.restoreDeleted(db, hum);
  assert.deepEqual(counts(db, t0), { diary: 1, sheet: 1, log: 1 });
});

test('DI-38: ending (not deleting) the insulin protocol keeps its rows everywhere', () => {
  const { db, hum, t0 } = setup();
  PE.endProtocol(db, hum);
  assert.deepEqual(counts(db, t0), { diary: 1, sheet: 1, log: 1 });
});

test('DI-38: a measurement that references a deleted protocol stays and reads as no remedy', () => {
  const { db, hum, t0 } = setup();
  db.runSync(`INSERT INTO diary_entries (user_id, logged_at, glucose_value, glucose_unit, protocol_ref, updated_at, sync_status) VALUES (?, ?, 100, 'mg/dL', 'ref-x', ?, 'pending')`, [U, new Date(t0).toISOString(), new Date(t0).toISOString()]);
  PE.softDeleteRow(db, hum);
  const rows = D.diaryRows({ ...STORE.readDiary(db, U), nameOf: () => '', remedyOf: () => '' });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].remedy, '');
});
