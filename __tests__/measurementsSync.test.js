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

test('DM-24b: a pressure row made before the migration keeps its values through a pull, stays pending (never written in part), and goes up once the columns exist (a cloud NULL never erases it)', async () => {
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
  assert.equal(get().sync_status, 'pending', 'still waiting, whole');
  assert.equal(base.rows('diary_entries', U).length, 0, 'nothing of it in the old cloud');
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

test('DM-24c: a measurement still waiting for the cloud columns counts as unsent (sign-out guard) and survives a rebuild that keeps the phone rows', async () => {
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
  assert.equal(db.getFirstSync('SELECT sync_status FROM diary_entries WHERE id = ?', [m.entryId]).sync_status, 'pending');
  const unsent = core.getUnsentChanges(db, 'diary_entries', U);
  assert.deepEqual(unsent.map((r) => r.id), [m.entryId], 'only the pressure row (the glucose entry owes nothing)');
  assert.ok(g.entryId);
  // A rebuild that keeps what this phone holds (stale copy, nobody else) does not discard it.
  const res = await core.rebuildFromCloud(db, cloud, U, { keep: { all: true } });
  assert.equal(res.ok, true);
  assert.equal(res.discarded.count, 0);
  const row = db.getFirstSync(`SELECT * FROM diary_entries WHERE kind = 'pressure'`);
  assert.deepEqual([row.systolic, row.diastolic, row.pulse], [128, 82, 68]);
  assert.equal(row.sync_status, 'pending');
});

// ── Senior review 2026-12-17: a measurement is written whole or not at all, and a waiting value is cleared only by a real write ──
const MEASURE_COLS = ['kind', 'systolic', 'diastolic', 'pulse', 'other_name', 'other_value', 'other_unit', 'protocol_ref'];
const refusePG = (c, table) => ({ data: null, error: { code: 'PGRST204', message: `Could not find the '${c}' column of '${table}' in the schema cache` } });
function oldCloudFor(base, state) {
  const cloud = Object.create(base);
  const noCol = (table, p) => (state.migrated || table !== 'diary_entries' ? null : MEASURE_COLS.find((c) => p && c in p));
  cloud.insert = async (table, p) => { const c = noCol(table, p); return c ? refusePG(c, table) : base.insert(table, p); };
  cloud.update = async (table, id, p, o) => { const c = noCol(table, p); return c ? refusePG(c, table) : base.update(table, id, p, o); };
  return cloud;
}

test('DM-24d: a pressure or other measure is never written in part: before the migration the cloud gets no row for it (no blank Nota), the row stays pending and counted, and after the migration the whole row goes up', async () => {
  const base = H.makeCloud();
  const state = { migrated: false };
  const cloud = oldCloudFor(base, state);
  const db = H.makeDb();
  await core.pullChanges(db, cloud, U);
  STORE.recordMeasurement(db, { userId: U, plan: M.planMeasurement({ kind: 'glucose', glucoseText: '112', glucoseUnit: 'mg/dL', nowMs: NOW, whenMs: NOW - 60000 }), newId, now: NOW });
  const p = STORE.recordMeasurement(db, { userId: U, plan: pressure(), newId, now: NOW });
  const o = STORE.recordMeasurement(db, { userId: U, plan: other(), newId, now: NOW });
  await core.pushPending(db, cloud, U);
  assert.equal(base.rows('diary_entries', U).length, 1, 'only the glucose entry is in the cloud: no contentless row for the measurements');
  assert.ok(base.rows('diary_entries', U).every((r) => r.glucose_value === 112));
  for (const id of [p.entryId, o.entryId]) assert.equal(db.getFirstSync('SELECT sync_status FROM diary_entries WHERE id = ?', [id]).sync_status, 'pending');
  assert.deepEqual(core.getUnsentChanges(db, 'diary_entries', U).map((r) => r.id).sort(), [p.entryId, o.entryId].sort(), 'the sign-out guard counts both');
  state.migrated = true;
  await core.pushPending(db, cloud, U);
  const pr = base.rows('diary_entries', U).find((r) => r.kind === 'pressure');
  assert.deepEqual([pr.systolic, pr.diastolic, pr.pulse], [128, 82, 68]);
  assert.ok(base.rows('diary_entries', U).find((r) => r.kind === 'other' && r.other_name));
  assert.equal(core.getUnsentChanges(db, 'diary_entries', U).length, 0);
});

// A synced local diary row whose pressure values still wait (the state an older build left), with its cloud row.
async function waitingDiary(db, base, { removed_at = null } = {}) {
  const r = await base.insert('diary_entries', { user_id: U, logged_at: '2026-12-16T10:00:00.000Z', note: null, removed_at });
  db.runSync(`INSERT INTO diary_entries (remote_id, client_id, user_id, logged_at, removed_at, created_at, updated_at, sync_status, kind, systolic, diastolic, optional_pending) VALUES (?, ?, ?, '2026-12-16T10:00:00.000Z', ?, 'a', ?, 'synced', 'pressure', 128, 82, 'kind,systolic,diastolic')`, [r.data.id, r.data.id, U, removed_at, r.data.updated_at]);
  return { remote: r.data.id, local: db.getFirstSync('SELECT id FROM diary_entries WHERE remote_id = ?', [r.data.id]).id };
}

test('DM-24e: the waiting marker is cleared only when the update really changed a row (RLS matching nothing keeps the value and the count)', async () => {
  const base = H.makeCloud();
  const cloud = Object.create(base);
  cloud.update = async () => ({ data: [], error: null });
  const db = H.makeDb();
  const w = await waitingDiary(db, base);
  await core.pushPending(db, cloud, U);
  const row = db.getFirstSync('SELECT * FROM diary_entries WHERE id = ?', [w.local]);
  assert.equal(row.optional_pending, 'kind,systolic,diastolic');
  assert.equal(core.getUnsentChanges(db, 'diary_entries', U).length, 1);
  await core.pushPending(db, base, U);
  assert.equal(db.getFirstSync('SELECT optional_pending FROM diary_entries WHERE id = ?', [w.local]).optional_pending, null);
  assert.equal(base.rows('diary_entries', U).find((r) => r.id === w.remote).systolic, 128);
});

test('DM-24f: one table the cloud lacks a column for (protocols) never blocks the diary values after it', async () => {
  const base = H.makeCloud();
  const cloud = Object.create(base);
  cloud.update = async (table, id, p, o) => (table === 'protocols' && 'copper_form' in p ? refusePG('copper_form', 'protocols') : base.update(table, id, p, o));
  const db = H.makeDb();
  const pid = H.seedSyncedProtocol(db, U, { remote_id: 'p-remote', updated_at: '000001' });
  await base.insert('protocols', { id: 'p-remote', user_id: U, name: 'X' });
  db.runSync(`UPDATE protocols SET copper_form = 'complex', optional_pending = 'copper_form' WHERE id = ?`, [pid]);
  const w = await waitingDiary(db, base);
  await core.pushPending(db, cloud, U);
  assert.equal(db.getFirstSync('SELECT optional_pending FROM protocols WHERE id = ?', [pid]).optional_pending, 'copper_form', 'the protocol value still waits');
  assert.equal(db.getFirstSync('SELECT optional_pending FROM diary_entries WHERE id = ?', [w.local]).optional_pending, null, 'the diary values went up');
  assert.equal(base.rows('diary_entries', U).find((r) => r.id === w.remote).systolic, 128);
});

test('DM-24g: a measurement deleted by the person is never sent as health values; its marker is cleared and it owes nothing', async () => {
  const base = H.makeCloud();
  const db = H.makeDb();
  const w = await waitingDiary(db, base, { removed_at: '2026-12-16T11:00:00.000Z' });
  assert.equal(core.getUnsentChanges(db, 'diary_entries', U).length, 0, 'a deleted row owes the account nothing');
  const sent = [];
  const cloud = Object.create(base);
  cloud.update = async (table, id, p, o) => { sent.push({ table, p }); return base.update(table, id, p, o); };
  await core.pushPending(db, cloud, U);
  assert.equal(sent.filter((s) => s.table === 'diary_entries' && 'systolic' in s.p).length, 0);
  assert.equal(base.rows('diary_entries', U).find((r) => r.id === w.remote).systolic, undefined);
  assert.equal(db.getFirstSync('SELECT optional_pending FROM diary_entries WHERE id = ?', [w.local]).optional_pending, null);
});

test('DM-24i: a measurement deleted before it ever went up, with the cloud lacking the measurement columns, goes up as a tombstone with no health value (unsent 0)', async () => {
  const base = H.makeCloud();
  const state = { migrated: false };
  const cloud = oldCloudFor(base, state);
  const bodies = [];
  const spy = Object.create(cloud);
  spy.insert = async (t, p) => { bodies.push(JSON.stringify(p)); return cloud.insert(t, p); };
  spy.update = async (t, id, p, o) => { bodies.push(JSON.stringify(p)); return cloud.update(t, id, p, o); };
  const db = H.makeDb();
  await core.pullChanges(db, spy, U);
  const m = STORE.recordMeasurement(db, { userId: U, plan: pressure({ note: 'segredo' }), newId, now: NOW });
  const rows = D.diaryRows({ entries: STORE.readDiary(db, U).entries });
  STORE.deleteDiaryRow(db, { plan: { doseIds: [], entryId: rows.find((r) => r.kind === 'pressure').entryId }, now: NOW + 1000 });
  await core.pushPending(db, spy, U);
  const up = base.rows('diary_entries', U);
  assert.equal(up.length, 1, 'the tombstone is in the cloud');
  assert.ok(up[0].removed_at);
  assert.equal(core.getUnsentChanges(db, 'diary_entries', U).length, 0, 'owes nothing');
  assert.equal(db.getFirstSync('SELECT sync_status FROM diary_entries WHERE id = ?', [m.entryId]).sync_status, 'synced');
  for (const b of bodies) for (const k of ['systolic', 'diastolic', 'pulse', 'kind', 'glucose_value', 'note', 'meal', 'protocol_ref']) assert.equal(k in JSON.parse(b), false, 'no ' + k + ' in ' + b);
});

test('DM-24j: a row an older build uploaded with its values still waiting, then deleted, gets removed_at in the cloud and sends no health value', async () => {
  const base = H.makeCloud();
  const db = H.makeDb();
  await core.pullChanges(db, base, U);
  const w = await waitingDiary(db, base);
  const bodies = [];
  const cloud = Object.create(base);
  cloud.update = async (t, id, p, o) => { bodies.push(JSON.stringify(p)); return base.update(t, id, p, o); };
  cloud.insert = async (t, p) => { bodies.push(JSON.stringify(p)); return base.insert(t, p); };
  STORE.deleteDiaryRow(db, { plan: { doseIds: [], entryId: w.local }, now: NOW });
  await core.pushPending(db, cloud, U);
  assert.ok(base.rows('diary_entries', U).find((r) => r.id === w.remote).removed_at, 'removed_at reached the cloud');
  assert.equal(core.getUnsentChanges(db, 'diary_entries', U).length, 0);
  for (const b of bodies) for (const k of ['systolic', 'diastolic', 'kind', 'note', 'glucose_value']) assert.equal(k in JSON.parse(b), false, 'no ' + k + ' in ' + b);
});

test('DM-24c2: a takeover rebuild (keep seq null or 5) keeps a synced row still waiting for its values', async () => {
  for (const keep of [{ seq: null }, { seq: 5 }]) {
    const base = H.makeCloud();
    const db = H.makeDb();
    const w = await waitingDiary(db, base);
    const res = await core.rebuildFromCloud(db, base, U, { keep });
    assert.equal(res.ok, true, JSON.stringify(keep));
    const row = db.getFirstSync('SELECT * FROM diary_entries WHERE remote_id = ?', [w.remote]);
    assert.ok(row, 'row survives ' + JSON.stringify(keep));
    assert.deepEqual([row.kind, row.systolic, row.diastolic, row.optional_pending], ['pressure', 128, 82, 'kind,systolic,diastolic'], JSON.stringify(keep));
  }
});

test('DM-24h: a measurement waiting to go up reads as a diary record, never as a dose, on the sign-out and replaced-phone words (6 languages)', () => {
  const { summarizeUnsent } = require('../lib/unsentSummary');
  const T = require('../i18n/translations').translations || require('../i18n/translations');
  const db = H.makeDb();
  STORE.recordMeasurement(db, { userId: U, plan: pressure(), newId, now: NOW });
  const s = summarizeUnsent(db, [U]);
  assert.deepEqual(s.byKind, { diary: 1 });
  for (const l of ['en', 'es', 'pt', 'fr', 'de', 'it']) {
    assert.ok(T[l].dev_kind_diary_one && !T[l].dev_kind_diary_one.includes('{n}'), l);
    assert.ok(T[l].dev_kind_diary_many.includes('{n}'), l);
  }
  assert.equal(T.pt.dev_kind_diary_one, '1 registro do diário');
  assert.equal(T.pt.dev_kind_diary_many, '{n} registros do diário');
});
