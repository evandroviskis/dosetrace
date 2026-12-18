'use strict';
// Council 1.3.3 senior-engineer finding 1: a deleted measurement / diary entry keeps no health value on the phone.
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers/syncHarness');
const core = require('../lib/syncCore');
const { toCloudPayload } = require('../lib/syncMappers');
const STORE = require('../lib/insulinDiaryStore');
const M = require('../lib/measurements');

const U = 'user-1';
let seq = 0;
const newId = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`;
const NOW = new Date(2026, 11, 16, 9, 30).getTime();
const HEALTH = ['glucose_value', 'glucose_unit', 'meal', 'note', 'kind', 'systolic', 'diastolic', 'pulse', 'other_name', 'other_value', 'other_unit', 'protocol_ref'];
const pressure = () => M.planMeasurement({ kind: 'pressure', sysText: '128', diaText: '82', pulseText: '68', nowMs: NOW, whenMs: NOW - 3600000 });

function assertBlank(row) {
  for (const k of HEALTH) assert.equal(row[k], null, `${k} is NULL on a removed row`);
}

test('deleting a measurement blanks every health column on the phone, the tombstone still reaches the cloud with no health key', async () => {
  const db = H.makeDb();
  const base = H.makeCloud();
  await core.pullChanges(db, base, U);
  const r = STORE.recordMeasurement(db, { userId: U, plan: pressure(), protocolId: null, newId, now: NOW });
  await core.pushPending(db, base, U);
  const bodies = [];
  const cloud = Object.create(base);
  cloud.update = async (t, id, p, o) => { bodies.push(p); return base.update(t, id, p, o); };
  STORE.deleteDiaryRow(db, { plan: { doseIds: [], entryId: r.entryId }, now: NOW + 1000 });
  const row = db.getFirstSync('SELECT * FROM diary_entries WHERE id = ?', [r.entryId]);
  assert.ok(row.removed_at);
  assertBlank(row);
  await core.pushPending(db, cloud, U);
  assert.ok(base.rows('diary_entries', U)[0].removed_at, 'removed in the cloud');
  assert.ok(bodies.length >= 1);
  for (const b of bodies) for (const k of HEALTH) assert.equal(k in b, false, `no ${k} in the tombstone push`);
  assert.equal('systolic' in toCloudPayload('diary_entries', { ...row, systolic: 120, kind: 'pressure', removed_at: 'x' }), false);
});

test('emptying a diary entry in the edit sheet blanks its health columns too', () => {
  const db = H.makeDb();
  db.runSync(`INSERT INTO diary_entries (client_id, user_id, logged_at, glucose_value, glucose_unit, meal, note, created_at, updated_at, sync_status) VALUES ('e1', ?, ?, 110, 'mg/dL', 'fasting', 'x', 'a', 'a', 'synced')`, [U, new Date(NOW - 3600000).toISOString()]);
  const id = db.getFirstSync('SELECT id FROM diary_entries').id;
  STORE.editDiaryRow(db, { userId: U, row: { entryId: id, entryClientId: 'e1', atMs: NOW - 3600000, doses: [] }, edits: { atMs: NOW - 3600000, doses: [], entry: null }, newId, now: NOW });
  const row = db.getFirstSync('SELECT * FROM diary_entries WHERE id = ?', [id]);
  assert.ok(row.removed_at);
  assertBlank(row);
});

test('a removed row pulled from the cloud (update and first import) is blanked locally even when the cloud still holds values', async () => {
  const base = H.makeCloud();
  const db = H.makeDb();
  await core.pullChanges(db, base, U);
  const r = STORE.recordMeasurement(db, { userId: U, plan: pressure(), protocolId: null, newId, now: NOW });
  await core.pushPending(db, base, U);
  const remote = base.rows('diary_entries', U)[0];
  // Another phone / an older build left a removed row that still carries values in the cloud.
  Object.assign(base._store.diary_entries.get(remote.id), { removed_at: '2026-12-16T11:00:00.000Z', updated_at: base._stamp(), kind: 'pressure', systolic: 128, diastolic: 82, pulse: 68, note: 'n', glucose_value: 100, other_name: 'o', other_value: '1', other_unit: 'u', protocol_ref: 'p' });
  await core.pullChanges(db, base, U);
  assertBlank(db.getFirstSync('SELECT * FROM diary_entries WHERE id = ?', [r.entryId]));
  const db2 = H.makeDb();
  await core.fullImport(db2, base, U);
  const got = db2.getFirstSync('SELECT * FROM diary_entries');
  assert.ok(got.removed_at);
  assertBlank(got);
});
