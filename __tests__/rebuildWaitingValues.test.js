'use strict';
// A rebuild from the cloud (lib/syncCore rebuildFromCloud) must not lose the values that still wait in
// optional_pending because the cloud lacks the column (senior review 2026-12-11, finding 1): the insulin
// columns (is_insulin, insulin_kind, dose_logs.diary_entry_id) and the copper ones (copper_form, ghk_cu_mg).
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeDb, makeCloud } = require('./helpers/syncHarness');
const { rebuildFromCloud } = require('../lib/syncCore');

const U = 'u-rb';
const T = '2026-12-01T08:00:00.000Z';

function seedWaiting(db, cloud, { protoCols, protoPending, doseCols, dosePending }) {
  // The cloud rows carry NO key for the waiting columns (the cloud lacks them).
  cloud._store.protocols.set('P1', { id: 'P1', user_id: U, name: 'X', type: 'rtu', active: true, created_at: T, updated_at: T });
  cloud._store.dose_logs.set('D1', { id: 'D1', user_id: U, protocol_id: 'P1', outcome: 'Taken', logged_at: T, created_at: T, updated_at: T });
  db.runSync(`INSERT INTO protocols (remote_id, user_id, name, type, color, dose, dose_unit, interval_days, doses_per_day, active, created_at, updated_at, sync_status, optional_pending)
    VALUES ('P1', ?, 'X', 'rtu', '#185FA5', '1', 'mg', 1, 1, 1, ?, ?, 'synced', ?)`, [U, T, T, protoPending]);
  const pid = db.getFirstSync('SELECT id FROM protocols').id;
  for (const [c, v] of Object.entries(protoCols)) db.runSync(`UPDATE protocols SET ${c} = ? WHERE id = ?`, [v, pid]);
  db.runSync(`INSERT INTO dose_logs (remote_id, user_id, protocol_id, protocol_remote_id, outcome, logged_at, updated_at, sync_status, optional_pending)
    VALUES ('D1', ?, ?, 'P1', 'Taken', ?, ?, 'synced', ?)`, [U, pid, T, T, dosePending]);
  for (const [c, v] of Object.entries(doseCols)) db.runSync(`UPDATE dose_logs SET ${c} = ? WHERE remote_id = 'D1'`, [v]);
}

test('rebuild keeps the insulin values still waiting for the cloud (is_insulin, insulin_kind, diary_entry_id)', async () => {
  const db = makeDb(); const cloud = makeCloud();
  seedWaiting(db, cloud, { protoCols: { is_insulin: 1, insulin_kind: 'rapid' }, protoPending: 'is_insulin,insulin_kind', doseCols: { diary_entry_id: 'entry-1', dose_amount: 4, dose_unit: 'U' }, dosePending: 'diary_entry_id,dose_amount,dose_unit' });
  const r = await rebuildFromCloud(db, cloud, U);
  assert.equal(r.ok, true);
  const p = db.getFirstSync(`SELECT * FROM protocols WHERE remote_id = 'P1'`);
  assert.equal(p.is_insulin, 1);
  assert.equal(p.insulin_kind, 'rapid');
  assert.equal(p.optional_pending, 'is_insulin,insulin_kind', 'still marked: the next sync sends them');
  const d = db.getFirstSync(`SELECT * FROM dose_logs WHERE remote_id = 'D1'`);
  assert.equal(d.diary_entry_id, 'entry-1');
  assert.equal(d.dose_amount, 4);
  assert.equal(d.optional_pending, 'diary_entry_id,dose_amount,dose_unit');
  assert.equal(d.protocol_id, p.id);
});

test('rebuild keeps the copper values still waiting for the cloud (copper_form, ghk_cu_mg)', async () => {
  const db = makeDb(); const cloud = makeCloud();
  seedWaiting(db, cloud, { protoCols: { copper_form: 'acetate', ghk_cu_mg: 1.5 }, protoPending: 'copper_form,ghk_cu_mg', doseCols: {}, dosePending: null });
  const r = await rebuildFromCloud(db, cloud, U);
  assert.equal(r.ok, true);
  const p = db.getFirstSync(`SELECT * FROM protocols WHERE remote_id = 'P1'`);
  assert.equal(p.copper_form, 'acetate');
  assert.equal(p.ghk_cu_mg, 1.5);
  assert.equal(p.optional_pending, 'copper_form,ghk_cu_mg');
});

test('rebuild with a keep.all claim also keeps the waiting values of the synced rows', async () => {
  const db = makeDb(); const cloud = makeCloud();
  seedWaiting(db, cloud, { protoCols: { is_insulin: 1 }, protoPending: 'is_insulin', doseCols: {}, dosePending: null });
  const r = await rebuildFromCloud(db, cloud, U, { keep: { all: true } });
  assert.equal(r.ok, true);
  assert.equal(db.getFirstSync(`SELECT is_insulin FROM protocols WHERE remote_id = 'P1'`).is_insulin, 1);
});
