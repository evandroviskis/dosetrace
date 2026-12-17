'use strict';
// Measurements diary: storage, sync and the upgrade of an older install (docs/specs/diario-medicoes.md DM-9, DM-14,
// DM-22..DM-25). Drives the REAL lib/syncCore against the in-memory cloud of __tests__/helpers/syncHarness.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const H = require('./helpers/syncHarness');
const core = require('../lib/syncCore');
const { toCloudPayload, OPTIONAL_COLUMNS, CLEARABLE_COLUMNS } = require('../lib/syncMappers');
const STORE = require('../lib/insulinDiaryStore');
const D = require('../lib/insulinDiary');
const M = require('../lib/measurements');
const { upgradeDiaryMeasurements, createSchema } = require('../lib/schema');

const U = 'user-1';
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
let seq = 0;
const newId = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`;
const NOW = new Date(2026, 11, 16, 9, 30).getTime();

async function readyPhone() {
  const db = H.makeDb();
  const cloud = H.makeCloud();
  await core.pullChanges(db, cloud, U);
  return { db, cloud };
}
const pressure = (over = {}) => M.planMeasurement({ kind: 'pressure', sysText: '128', diaText: '82', pulseText: '68', nowMs: NOW, whenMs: NOW - 3600000, ...over });
const other = (over = {}) => M.planMeasurement({ kind: 'other', name: 'Temperatura', valueText: '36,8', unitText: '°C', nowMs: NOW, whenMs: NOW - 3600000, language: 'pt', ...over });

test('DM-22: diary_entries has the measurement columns, in a new install and on the optional / clearable lists', () => {
  const db = H.makeDb();
  const cols = db.getAllSync('PRAGMA table_info(diary_entries)').map((c) => c.name);
  for (const c of ['kind', 'systolic', 'diastolic', 'pulse', 'other_name', 'other_value', 'other_unit', 'protocol_ref', 'optional_pending']) assert.ok(cols.includes(c), c);
  assert.deepEqual(OPTIONAL_COLUMNS.diary_entries, ['kind', 'systolic', 'diastolic', 'other_name', 'other_value']);
  assert.deepEqual(CLEARABLE_COLUMNS.diary_entries, ['pulse', 'other_unit', 'protocol_ref']);
});

test('DM-22 / DM-9: a measurement is saved as a pending diary row; the remedy link is the protocol cloud id and survives the protocol being removed', () => {
  const db = H.makeDb();
  const pid = H.seedSyncedProtocol(db, U, { remote_id: 'proto-remote-1', updated_at: 'C1', name: 'Losartana' });
  const r = STORE.recordMeasurement(db, { userId: U, plan: pressure(), protocolId: pid, newId, now: NOW });
  const row = db.getFirstSync('SELECT * FROM diary_entries WHERE id = ?', [r.entryId]);
  assert.deepEqual([row.kind, row.systolic, row.diastolic, row.pulse, row.protocol_ref, row.sync_status], ['pressure', 128, 82, 68, 'proto-remote-1', 'pending']);
  assert.equal(row.glucose_value, null);
  // A protocol with no cloud id yet gets the client id its first insert will send, so the link is stable.
  const local = H.seedLocalProtocol(db, U, { name: 'Lantus' });
  const r2 = STORE.recordMeasurement(db, { userId: U, plan: other(), protocolId: local, newId, now: NOW });
  const ref = db.getFirstSync('SELECT protocol_ref FROM diary_entries WHERE id = ?', [r2.entryId]).protocol_ref;
  assert.ok(ref);
  assert.equal(db.getFirstSync('SELECT client_id FROM protocols WHERE id = ?', [local]).client_id, ref);
  // "Nenhum" and a removed protocol: no link, no error.
  const r3 = STORE.recordMeasurement(db, { userId: U, plan: other(), protocolId: null, newId, now: NOW });
  assert.equal(db.getFirstSync('SELECT protocol_ref FROM diary_entries WHERE id = ?', [r3.entryId]).protocol_ref, null);
  db.runSync(`UPDATE protocols SET active = 0, deleted_at = 'x', sync_status = 'deleted' WHERE id = ?`, [pid]);
  const rows = D.diaryRows({ entries: STORE.readDiary(db, U).entries, remedyOf: () => '' });
  assert.equal(rows.length, 3, 'archiving or deleting the protocol never deletes the measurement');
});

test('DM-23: a measurement goes up (as typed), reaches another phone, an edit that empties pulse / remedy reaches both, a delete is a tombstone', async () => {
  const { db, cloud } = await readyPhone();
  const pid = H.seedSyncedProtocol(db, U, { remote_id: 'proto-remote-1', updated_at: 'C1', name: 'Losartana' });
  const a = STORE.recordMeasurement(db, { userId: U, plan: pressure(), protocolId: pid, newId, now: NOW });
  const b = STORE.recordMeasurement(db, { userId: U, plan: other({ unitText: '' }), protocolId: null, newId, now: NOW });
  await core.pushPending(db, cloud, U);
  const up = cloud.rows('diary_entries', U);
  assert.equal(up.length, 2);
  const p = up.find((r) => r.kind === 'pressure');
  assert.deepEqual([p.systolic, p.diastolic, p.pulse, p.protocol_ref], [128, 82, 68, 'proto-remote-1']);
  const o = up.find((r) => r.kind === 'other');
  assert.deepEqual([o.other_name, o.other_value, o.other_unit], ['Temperatura', '36,8', null]);
  // Another phone sees both, with the same values.
  const db2 = H.makeDb();
  await core.fullImport(db2, cloud, U);
  const got = db2.getAllSync('SELECT * FROM diary_entries ORDER BY id');
  assert.equal(got.length, 2);
  const gp = got.find((r) => r.kind === 'pressure');
  assert.deepEqual([gp.systolic, gp.diastolic, gp.pulse, gp.protocol_ref], [128, 82, 68, 'proto-remote-1']);
  assert.equal(got.find((r) => r.kind === 'other').other_value, '36,8');
  // Edit: empty the pulse and the remedy.
  const row = D.diaryRows({ entries: STORE.readDiary(db, U).entries }).find((r) => r.kind === 'pressure');
  STORE.editMeasurementRow(db, { row, plan: M.planMeasurement({ kind: 'pressure', sysText: '130', diaText: '84', pulseText: '', nowMs: NOW, whenMs: NOW - 3600000 }), protocolId: null, newId, now: NOW + 1000 });
  await core.pushPending(db, cloud, U);
  const after = cloud.rows('diary_entries', U).find((r) => r.kind === 'pressure');
  assert.deepEqual([after.systolic, after.pulse, after.protocol_ref], [130, null, null], 'the clears reached the cloud');
  await core.pullChanges(db2, cloud, U);
  const gp2 = db2.getFirstSync(`SELECT * FROM diary_entries WHERE kind = 'pressure'`);
  assert.deepEqual([gp2.systolic, gp2.pulse, gp2.protocol_ref], [130, null, null], 'and the other phone');
  // Delete: a tombstone, never a hard delete.
  const rows = D.diaryRows({ entries: STORE.readDiary(db, U).entries });
  STORE.deleteDiaryRow(db, { plan: { doseIds: [], entryId: rows.find((r) => r.kind === 'pressure').entryId }, now: NOW + 2000 });
  await core.pushPending(db, cloud, U);
  const gone = cloud.rows('diary_entries', U).find((r) => r.kind === 'pressure');
  assert.ok(gone && gone.removed_at, 'removed_at set in the cloud, the row stays');
  await core.pullChanges(db2, cloud, U);
  assert.equal(D.diaryRows({ entries: STORE.readDiary(db2, U).entries }).filter((r) => r.kind === 'pressure').length, 0);
  assert.equal(b.entryClientId.length > 0, true);
  assert.ok(a.entryId);
});

test('DM-24: before the migration the cloud lacks the columns: a glucose entry still syncs, a measurement stays on the phone and goes up once they exist', async () => {
  const base = H.makeCloud();
  const cloud = Object.create(base);
  const MISSING = ['kind', 'systolic', 'diastolic', 'pulse', 'other_name', 'other_value', 'other_unit', 'protocol_ref'];
  const noCol = (p) => MISSING.find((c) => p && c in p);
  const refuse = (c, table) => ({ data: null, error: { code: 'PGRST204', message: `Could not find the '${c}' column of '${table}' in the schema cache` } });
  cloud.insert = async (table, p) => { const c = table === 'diary_entries' && noCol(p); return c ? refuse(c, table) : base.insert(table, p); };
  cloud.update = async (table, id, p, o) => { const c = table === 'diary_entries' && noCol(p); return c ? refuse(c, table) : base.update(table, id, p, o); };
  const db = H.makeDb();
  await core.pullChanges(db, cloud, U);
  const g = STORE.recordMeasurement(db, { userId: U, plan: M.planMeasurement({ kind: 'glucose', glucoseText: '112', glucoseUnit: 'mg/dL', nowMs: NOW, whenMs: NOW - 60000 }), newId, now: NOW });
  const m = STORE.recordMeasurement(db, { userId: U, plan: pressure(), newId, now: NOW });
  await core.pushPending(db, cloud, U);
  const rows = base.rows('diary_entries', U);
  assert.ok(rows.length >= 1, 'the glucose entry reached the old cloud');
  assert.ok(rows.some((r) => r.glucose_value === 112));
  assert.ok(rows.every((r) => !('systolic' in r) && !('protocol_ref' in r)));
  const mine = db.getFirstSync('SELECT * FROM diary_entries WHERE id = ?', [m.entryId]);
  assert.equal(mine.systolic, 128, 'never lost on the phone');
  assert.equal(mine.sync_status !== 'deleted', true);
  assert.ok(g.entryId);
  // The migration is applied (the cloud takes the columns): the values go up.
  await core.pushPending(db, base, U);
  await core.pullChanges(db, base, U);
  const final = base.rows('diary_entries', U).find((r) => r.kind === 'pressure');
  assert.ok(final, 'the pressure entry is in the cloud now');
  assert.equal(final.systolic, 128);
});

test('DM-25: an install from the previous build keeps every row — insulin, glucose, meal and note — with the same values and text after the upgrade', () => {
  // The table as the 1.3.2 / 1.3.3-test build made it: no measurement column.
  const raw = new Database(':memory:');
  const db = { execSync: (s) => raw.exec(s), runSync: (s, p = []) => { const i = raw.prepare(s).run(...p); return { lastInsertRowId: Number(i.lastInsertRowid), changes: i.changes }; }, getFirstSync: (s, p = []) => raw.prepare(s).get(...p) ?? null, getAllSync: (s, p = []) => raw.prepare(s).all(...p) };
  db.execSync(`CREATE TABLE diary_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, remote_id TEXT, client_id TEXT, user_id TEXT, logged_at TEXT, glucose_value REAL, glucose_unit TEXT, meal TEXT, note TEXT, removed_at TEXT, created_at TEXT, updated_at TEXT, sync_status TEXT DEFAULT 'pending')`);
  db.runSync(`INSERT INTO diary_entries (remote_id, client_id, user_id, logged_at, glucose_value, glucose_unit, meal, note, created_at, updated_at, sync_status) VALUES ('r1','c1','u','2026-12-15T10:00:00.000Z',112,'mg/dL','Almoço','depois do café','a','b','synced')`);
  db.runSync(`INSERT INTO diary_entries (remote_id, client_id, user_id, logged_at, glucose_value, glucose_unit, meal, note, created_at, updated_at, sync_status) VALUES (NULL,'c2','u','2026-12-15T12:00:00.000Z',NULL,NULL,NULL,'só uma nota','a','b','pending')`);
  const before = db.getAllSync('SELECT * FROM diary_entries ORDER BY id');
  upgradeDiaryMeasurements(db);
  upgradeDiaryMeasurements(db); // a second start does nothing
  const after = db.getAllSync('SELECT * FROM diary_entries ORDER BY id');
  assert.equal(after.length, 2);
  for (let i = 0; i < before.length; i++) for (const k of Object.keys(before[i])) assert.equal(after[i][k], before[i][k], k);
  assert.ok(after.every((r) => r.kind == null && r.systolic == null && r.protocol_ref == null));
  const rowsBefore = D.diaryRows({ entries: before });
  const rowsAfter = D.diaryRows({ entries: after });
  assert.deepEqual(rowsAfter.map((r) => [r.glucose, r.meal, r.note, r.atMs, r.kind]), rowsBefore.map((r) => [r.glucose, r.meal, r.note, r.atMs, r.kind]));
  // The export shows the same text.
  assert.equal(rowsAfter.find((r) => r.glucose === 112).meal, 'Almoço');
  assert.equal(rowsAfter.find((r) => r.glucose == null).note, 'só uma nota');
});

test('DM-25 / DM-22: createSchema and the app start both run the upgrade (database.js wires it)', () => {
  assert.match(read('lib/database.js'), /upgradeDiaryMeasurements\(db\)/);
  const db = H.makeDb();
  createSchema(db); // twice: idempotent
  assert.ok(db.getAllSync('PRAGMA table_info(diary_entries)').some((c) => c.name === 'protocol_ref'));
});

test('DM-14: a measurement edit never changes its kind, and a deleted one leaves the list', () => {
  const db = H.makeDb();
  const r = STORE.recordMeasurement(db, { userId: U, plan: other(), newId, now: NOW });
  const row = D.diaryRows({ entries: STORE.readDiary(db, U).entries })[0];
  STORE.editMeasurementRow(db, { row, plan: M.planMeasurement({ kind: 'other', name: 'Peso', valueText: '70,2', unitText: 'kg', nowMs: NOW, language: 'pt' }), newId, now: NOW + 5 });
  const e = db.getFirstSync('SELECT * FROM diary_entries WHERE id = ?', [r.entryId]);
  assert.deepEqual([e.kind, e.other_name, e.other_value, e.other_unit, e.sync_status], ['other', 'Peso', '70,2', 'kg', 'pending']);
  STORE.deleteDiaryRow(db, { plan: { doseIds: [], entryId: r.entryId }, now: NOW + 10 });
  assert.equal(D.diaryRows({ entries: STORE.readDiary(db, U).entries }).length, 0);
  assert.equal(db.getFirstSync('SELECT removed_at FROM diary_entries WHERE id = ?', [r.entryId]).removed_at != null, true);
});

test('DM-19: editing a time never goes past the 7 days back or into the future', () => {
  const db = H.makeDb();
  const r = STORE.recordMeasurement(db, { userId: U, plan: other(), newId, now: NOW });
  const row = D.diaryRows({ entries: STORE.readDiary(db, U).entries })[0];
  const plan = other();
  STORE.editMeasurementRow(db, { row, plan, atMs: new Date(2026, 10, 1, 8).getTime(), newId, now: NOW });
  assert.equal(db.getFirstSync('SELECT logged_at FROM diary_entries WHERE id = ?', [r.entryId]).logged_at, new Date(M.earliestMs(NOW)).toISOString());
  STORE.editMeasurementRow(db, { row, plan, atMs: NOW + 99999, newId, now: NOW });
  assert.equal(db.getFirstSync('SELECT logged_at FROM diary_entries WHERE id = ?', [r.entryId]).logged_at, new Date(NOW).toISOString());
});

test('DM-23: the payload sends pressure as typed numbers and an other measure value as the exact text', () => {
  const p = toCloudPayload('diary_entries', { logged_at: 'T', kind: 'other', other_name: 'Temperatura', other_value: '36,8', other_unit: '°C', protocol_ref: null });
  assert.equal(p.other_value, '36,8');
  assert.equal(p.kind, 'other');
  assert.ok('protocol_ref' in p && p.protocol_ref === null && 'pulse' in p && p.pulse === null, 'the clearable ones are always sent');
  const g = toCloudPayload('diary_entries', { logged_at: 'T', glucose_value: 90, glucose_unit: 'mg/dL' });
  assert.ok(!('kind' in g) && !('systolic' in g), 'a glucose entry sends no kind');
});

test('DM-24b: a pressure row made before the migration keeps its values through a pull, stays marked, and goes up once the columns exist (a cloud NULL never erases it)', async () => {
  const base = H.makeCloud();
  const MEASURE = ['kind', 'systolic', 'diastolic', 'pulse', 'other_name', 'other_value', 'other_unit', 'protocol_ref'];
  let migrated = false;
  const cloud = Object.create(base);
  const noCol = (p) => (migrated ? null : MEASURE.find((c) => p && c in p));
  const refuse = (c, table) => ({ data: null, error: { code: 'PGRST204', message: `Could not find the '${c}' column of '${table}' in the schema cache` } });
  cloud.insert = async (table, p) => { const c = table === 'diary_entries' && noCol(p); return c ? refuse(c, table) : base.insert(table, p); };
  cloud.update = async (table, id, p, o) => { const c = table === 'diary_entries' && noCol(p); return c ? refuse(c, table) : base.update(table, id, p, o); };
  // Once migrated, Postgres returns every row with the new columns, NULL on the old ones.
  const withCols = (res, table) => (migrated && table === 'diary_entries' && res && res.data ? { ...res, data: res.data.map((r) => { const o = { ...r }; for (const c of MEASURE) if (!(c in o)) o[c] = null; return o; }) } : res);
  cloud.fetchSince = async (table, u, s) => withCols(await base.fetchSince(table, u, s), table);
  cloud.fetchAll = async (table, u) => withCols(await base.fetchAll(table, u), table);
  cloud.fetchIn = async (table, c, v, u) => withCols(await base.fetchIn(table, c, v, u), table);
  const db = H.makeDb();
  await core.pullChanges(db, cloud, U);
  const m = STORE.recordMeasurement(db, { userId: U, plan: pressure(), newId, now: NOW });
  const get = () => db.getFirstSync('SELECT * FROM diary_entries WHERE id = ?', [m.entryId]);
  const vals = (r) => [r.kind, r.systolic, r.diastolic, r.pulse];
  await core.pushPending(db, cloud, U);
  await core.pullChanges(db, cloud, U);
  assert.deepEqual(vals(get()), ['pressure', 128, 82, 68], 'intact after the push and a pull against the old cloud');
  assert.ok(get().optional_pending, 'still marked as waiting');
  // The migration is applied: the old row now reads back with NULL columns.
  migrated = true;
  await core.pullChanges(db, cloud, U);
  assert.deepEqual(vals(get()), ['pressure', 128, 82, 68], 'a cloud NULL never overwrites the local value');
  await core.pushPending(db, cloud, U);
  await core.pullChanges(db, cloud, U);
  const up = base.rows('diary_entries', U).find((r) => r.kind === 'pressure');
  assert.ok(up, 'the cloud has the values');
  assert.deepEqual([up.systolic, up.diastolic, up.pulse], [128, 82, 68]);
  assert.deepEqual(vals(get()), ['pressure', 128, 82, 68]);
  assert.equal(get().optional_pending, null);
});

test('DM-24c: a measurement still waiting for the cloud columns counts as unsent (sign-out guard), survives a rebuild, and a waiting NULL owes nothing', async () => {
  const base = H.makeCloud();
  const MEASURE = ['kind', 'systolic', 'diastolic', 'pulse', 'other_name', 'other_value', 'other_unit', 'protocol_ref'];
  const cloud = Object.create(base);
  const refuse = (c, table) => ({ data: null, error: { code: 'PGRST204', message: `Could not find the '${c}' column of '${table}' in the schema cache` } });
  cloud.insert = async (table, p) => { const c = table === 'diary_entries' && MEASURE.find((k) => k in p); return c ? refuse(c, table) : base.insert(table, p); };
  cloud.update = async (table, id, p, o) => { const c = table === 'diary_entries' && MEASURE.find((k) => k in p); return c ? refuse(c, table) : base.update(table, id, p, o); };
  const db = H.makeDb();
  await core.pullChanges(db, cloud, U);
  const g = STORE.recordMeasurement(db, { userId: U, plan: M.planMeasurement({ kind: 'glucose', glucoseText: '112', glucoseUnit: 'mg/dL', nowMs: NOW, whenMs: NOW - 60000 }), newId, now: NOW });
  const m = STORE.recordMeasurement(db, { userId: U, plan: pressure(), newId, now: NOW });
  await core.pushPending(db, cloud, U);
  assert.equal(db.getFirstSync('SELECT sync_status FROM diary_entries WHERE id = ?', [m.entryId]).sync_status, 'synced');
  const unsent = core.getUnsentChanges(db, 'diary_entries', U);
  assert.deepEqual(unsent.map((r) => r.id), [m.entryId], 'only the pressure row (the glucose entry owes nothing)');
  assert.ok(g.entryId);
  // A takeover rebuild puts the waiting values back and does not call them discarded.
  const res = await core.rebuildFromCloud(db, cloud, U, { keep: { seq: 0 } });
  assert.equal(res.ok, true);
  assert.equal(res.discarded.count, 0);
  const row = db.getFirstSync(`SELECT * FROM diary_entries WHERE kind = 'pressure'`);
  assert.deepEqual([row.systolic, row.diastolic, row.pulse], [128, 82, 68]);
  assert.ok(row.optional_pending);
});
