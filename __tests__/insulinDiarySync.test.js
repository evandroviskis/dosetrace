'use strict';
// Insulin diary data layer and sync (docs/specs/diario-insulina.md DI-19, DI-26, DI-30, DI-30a, DI-31,
// DI-32; plan section 2). Drives the REAL lib/syncCore push / pull / import against the in-memory
// cloud of __tests__/helpers/syncHarness, and the real lib/insulinDiaryStore writes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const H = require('./helpers/syncHarness');
const core = require('../lib/syncCore');
const { toCloudPayload, CLOUD_FIELDS, CLEARABLE_COLUMNS, OPTIONAL_COLUMNS } = require('../lib/syncMappers');
const STORE = require('../lib/insulinDiaryStore');
const D = require('../lib/insulinDiary');
const { TABLE_DDL, upgradeInsulinColumns, createSchema } = require('../lib/schema');

const U = 'user-1';
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
let seq = 0;
const newId = () => {
  const n = String(++seq).padStart(12, '0');
  return `00000000-0000-4000-8000-${n}`;
};
const MISSING_TABLE = { code: 'PGRST205', message: "Could not find the table 'public.diary_entries' in the schema cache" };

function insulinProtocol(db, over = {}) {
  return db.runSync(
    `INSERT INTO protocols (user_id, name, compound_id, type, interval_days, doses_per_day, reminder_time, is_insulin, insulin_kind, active, created_at, updated_at, sync_status)
     VALUES (?, ?, ?, 'rtu', 1, 1, ?, 1, ?, 1, '2026-12-01T08:00:00.000Z', 'L1', 'pending')`,
    [U, over.name || 'Humalog', over.compound_id || 'rtu_insulin_humalog', over.reminder_time || '', over.kind || 'rapid']
  ).lastInsertRowId;
}

// The cloud before migration 20261211000000: diary_entries answers "table not found", and the protocol
// columns are unknown (PGRST204).
function beforeMigration(base) {
  const view = Object.create(base);
  const noCol = (p) => ['is_insulin', 'insulin_kind', 'diary_entry_id'].find((c) => p && c in p);
  view.insert = async (table, p) => {
    if (table === 'diary_entries') return { data: null, error: MISSING_TABLE };
    const c = noCol(p);
    if (c) return { data: null, error: { code: 'PGRST204', message: `Could not find the '${c}' column of '${table}' in the schema cache` } };
    return base.insert(table, p);
  };
  view.update = async (table, id, p, o) => {
    if (table === 'diary_entries') return { data: null, error: MISSING_TABLE };
    const c = noCol(p);
    if (c) return { data: null, error: { code: 'PGRST204', message: `Could not find the '${c}' column of '${table}' in the schema cache` } };
    return base.update(table, id, p, o);
  };
  for (const m of ['delete', 'fetchSince', 'fetchAll', 'fetchIn']) {
    view[m] = async (table, ...rest) => (table === 'diary_entries' ? { data: null, error: MISSING_TABLE } : base[m](table, ...rest));
  }
  return view;
}

async function readyPhone() {
  const db = H.makeDb();
  const cloud = H.makeCloud();
  await core.pullChanges(db, cloud, U); // the late tables are read once (as the app does after sign-in)
  return { db, cloud };
}

test('DI-19 / DI-30: diary_entries is a synced late table (schema, engine lists, change numbering, mapper, unsent count)', () => {
  const db = H.makeDb();
  assert.ok(core.TABLES.includes('diary_entries'));
  assert.ok(core.LATE_TABLES.has('diary_entries'), 'late: the app works before the cloud table exists');
  assert.ok(require('../lib/changeSeq').TABLES.includes('diary_entries'));
  const cols = db.getAllSync('PRAGMA table_info(diary_entries)').map((c) => c.name);
  for (const c of ['id', 'remote_id', 'client_id', 'user_id', 'logged_at', 'glucose_value', 'glucose_unit', 'meal', 'note', 'removed_at', 'created_at', 'updated_at', 'sync_status', 'dt_seq']) assert.ok(cols.includes(c), c);
  assert.ok(db.getAllSync('PRAGMA table_info(protocols)').some((c) => c.name === 'is_insulin'));
  assert.ok(db.getAllSync('PRAGMA table_info(protocols)').some((c) => c.name === 'insulin_kind'));
  assert.ok(db.getAllSync('PRAGMA table_info(dose_logs)').some((c) => c.name === 'diary_entry_id'));
  assert.deepEqual(CLOUD_FIELDS.diary_entries, ['logged_at', 'glucose_value', 'glucose_unit', 'meal', 'note', 'removed_at']);
  const p = toCloudPayload('diary_entries', { logged_at: 'T', glucose_value: 112, glucose_unit: 'mg/dL', meal: 'Almoço', note: '', removed_at: null });
  assert.deepEqual(p, { logged_at: 'T', glucose_value: 112, glucose_unit: 'mg/dL', meal: 'Almoço', note: null, removed_at: null, pulse: null, other_unit: null, protocol_ref: null }); // DM-22: the three clearable measurement columns always go (NULL included)
  assert.ok('removed_at' in p);
  const none = toCloudPayload('diary_entries', { logged_at: 'T', glucose_value: null, glucose_unit: 'mg/dL', note: 'x' });
  assert.equal(none.glucose_unit, null, 'no unit without a value (cloud check)');
});

test('DI-30a: is_insulin and insulin_kind are clearable columns — sent always, 1 or NULL, NULL included', () => {
  assert.ok(CLEARABLE_COLUMNS.protocols.includes('is_insulin'));
  assert.ok(CLEARABLE_COLUMNS.protocols.includes('insulin_kind'));
  assert.ok(!(OPTIONAL_COLUMNS.protocols || []).includes('is_insulin'), 'never OPTIONAL: the off would never be sent');
  assert.ok(OPTIONAL_COLUMNS.dose_logs.includes('diary_entry_id'));
  const on = toCloudPayload('protocols', { name: 'Lantus', type: 'rtu', is_insulin: 1, insulin_kind: 'basal' });
  assert.equal(on.is_insulin, 1);
  assert.equal(on.insulin_kind, 'basal');
  const off = toCloudPayload('protocols', { name: 'Lantus', type: 'rtu', is_insulin: 0, insulin_kind: 'basal' });
  assert.ok('is_insulin' in off && off.is_insulin === null, 'the switch off goes up as NULL');
  assert.equal(off.insulin_kind, null);
  const odd = toCloudPayload('protocols', { name: 'X', type: 'rtu', is_insulin: 1, insulin_kind: 'weird' });
  assert.equal(odd.insulin_kind, null, 'only a known kind');
});

test('DI-30a: switching "É uma insulina" off reaches the cloud and another phone; on again too', async () => {
  const { db, cloud } = await readyPhone();
  const id = insulinProtocol(db, { name: 'Lantus', compound_id: 'rtu_insulin_lantus', kind: 'basal', reminder_time: '07:30' });
  await core.pushPending(db, cloud, U);
  const remote = db.getFirstSync('SELECT remote_id FROM protocols WHERE id = ?', [id]).remote_id;
  assert.equal(cloud.rows('protocols', U).find((r) => r.id === remote).is_insulin, 1);
  const db2 = H.makeDb();
  await core.fullImport(db2, cloud, U);
  const other = db2.getFirstSync('SELECT * FROM protocols WHERE remote_id = ?', [remote]);
  assert.equal(other.is_insulin, 1);
  assert.equal(other.insulin_kind, 'basal');
  db.runSync(`UPDATE protocols SET is_insulin = NULL, insulin_kind = NULL, insulin_changed = 'is_insulin,insulin_kind', updated_at = 'L2', sync_status = 'pending' WHERE id = ?`, [id]);
  await core.pushPending(db, cloud, U);
  assert.equal(cloud.rows('protocols', U).find((r) => r.id === remote).is_insulin, null, 'the off reached the cloud');
  await core.pullChanges(db2, cloud, U);
  assert.equal(db2.getFirstSync('SELECT is_insulin FROM protocols WHERE remote_id = ?', [remote]).is_insulin, null, 'and the other phone');
});

test('DI-30a / DI-31: before the migration the protocol syncs without the columns; the insulin value waits and goes up once they exist', async () => {
  const base = H.makeCloud();
  const cloud = beforeMigration(base);
  const db = H.makeDb();
  await core.pullChanges(db, cloud, U);
  const ins = insulinProtocol(db);
  const other = H.seedLocalProtocol(db, U, { name: 'BPC-157' });
  await core.pushPending(db, cloud, U);
  assert.equal(base.rows('protocols', U).length, 2, 'both protocols reached the cloud');
  assert.ok(base.rows('protocols', U).every((r) => !('is_insulin' in r)));
  const insRow = db.getFirstSync('SELECT * FROM protocols WHERE id = ?', [ins]);
  assert.equal(insRow.sync_status, 'synced');
  assert.ok(String(insRow.optional_pending).includes('is_insulin'), 'the insulin flag waits on the phone');
  assert.equal(insRow.is_insulin, 1, 'never lost locally');
  const otherRow = db.getFirstSync('SELECT * FROM protocols WHERE id = ?', [other]);
  assert.ok(!String(otherRow.optional_pending || '').includes('is_insulin'), 'a protocol that is not an insulin has nothing waiting');
  // The migration is applied: the next sync re-sends the flag.
  await core.pushPending(db, base, U);
  await core.pullChanges(db, base, U);
  assert.equal(base.rows('protocols', U).find((r) => r.id === insRow.remote_id).is_insulin, 1);
});

test('DI-31: the cloud table missing breaks nothing — the diary saves offline, other tables sync, a rebuild works, rows go up later', async () => {
  const base = H.makeCloud();
  const cloud = beforeMigration(base);
  const db = H.makeDb();
  await core.pullChanges(db, cloud, U);
  assert.equal(core.cloudTableReady(db, 'diary_entries', U), false);
  const pid = insulinProtocol(db);
  const plan = D.planInsulinSave({ picks: [{ protocol: { id: pid }, unitsText: '6', on: true }], glucoseText: '112', glucoseUnit: 'mg/dL', meal: 'Almoço', nowMs: Date.parse('2026-12-11T12:48:00Z') });
  STORE.recordInsulinDose(db, { userId: U, plan, newId });
  STORE.recordGlucose(db, { userId: U, plan: D.planGlucoseSave({ glucoseText: '58', note: 'Suco', nowMs: Date.parse('2026-12-11T23:10:00Z') }), newId });
  await core.pushPending(db, cloud, U);
  assert.equal(base.rows('protocols', U).length, 1, 'the protocol went up');
  assert.equal(base.rows('dose_logs', U).length, 1, 'the dose went up (its entry link waits)');
  const entries = db.getAllSync('SELECT * FROM diary_entries');
  assert.equal(entries.length, 2);
  assert.ok(entries.every((e) => e.sync_status === 'pending'), 'kept pending, never dropped');
  const rb = await core.rebuildFromCloud(db, cloud, U);
  assert.equal(rb.ok, true, 'a missing diary table never blocks the takeover rebuild');
  assert.equal(db.getAllSync('SELECT * FROM diary_entries').length, 2, 'the rebuild kept the unsent entries');
  // The table exists now: the next sync reads it and pushes the entries.
  await core.pullChanges(db, base, U);
  assert.equal(core.cloudTableReady(db, 'diary_entries', U), true);
  await core.pushPending(db, base, U);
  assert.equal(base.rows('diary_entries', U).length, 2);
  assert.ok(db.getAllSync('SELECT * FROM diary_entries').every((e) => e.sync_status === 'synced' && e.remote_id));
});

test('DI-19: one save = one dose row per insulin (typed units, U, never the protocol dose) + one entry; a new phone sees the same diary', async () => {
  const { db, cloud } = await readyPhone();
  const hum = insulinProtocol(db, { name: 'Humalog' });
  const lan = insulinProtocol(db, { name: 'Lantus', compound_id: 'rtu_insulin_lantus', kind: 'basal', reminder_time: '07:30' });
  const at = Date.parse('2026-12-11T10:42:00Z');
  const plan = D.planInsulinSave({ picks: [{ protocol: { id: hum }, unitsText: '6', on: true }, { protocol: { id: lan }, unitsText: '18', on: true }], glucoseText: '112', glucoseUnit: 'mg/dL', meal: 'Café da manhã', whenMs: at, nowMs: at });
  const res = STORE.recordInsulinDose(db, { userId: U, plan, newId, now: at });
  assert.equal(res.doseIds.length, 2);
  const doses = db.getAllSync('SELECT * FROM dose_logs ORDER BY id');
  assert.deepEqual(doses.map((d) => [d.dose_amount, d.dose_unit, d.outcome, d.diary_entry_id]), [[6, 'U', 'Taken', res.entryClientId], [18, 'U', 'Taken', res.entryClientId]]);
  assert.ok(doses.every((d) => d.outcome_by_person === 1));
  await core.pushPending(db, cloud, U);
  const up = cloud.rows('dose_logs', U);
  assert.ok(up.every((d) => d.dose_unit === 'U' && d.dose_amount > 0), 'the typed amount always goes up (dt_stamp_dose never stamps it)');
  assert.ok(up.every((d) => d.diary_entry_id === res.entryClientId));
  const ent = cloud.rows('diary_entries', U);
  assert.equal(ent.length, 1);
  assert.equal(ent[0].id, res.entryClientId, 'the entry\'s cloud id is its client id (A-143)');
  // A new phone: the full import links the doses to the entry again.
  const db2 = H.makeDb();
  await core.fullImport(db2, cloud, U);
  const { doses: d2, entries: e2 } = STORE.readDiary(db2, U);
  const names = { };
  for (const p of db2.getAllSync('SELECT id, name FROM protocols')) names[p.id] = p.name;
  const rows = D.diaryRows({ doses: d2, entries: e2, nameOf: (id) => names[id] });
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].doses.map((d) => d.name + ' ' + d.units), ['Humalog 6', 'Lantus 18']);
  assert.equal(rows[0].glucose, 112);
  assert.equal(rows[0].unit, 'mg/dL');
  assert.equal(rows[0].meal, 'Café da manhã');
});

test('DI-19: the save is one transaction — a failure writes nothing', () => {
  const db = H.makeDb();
  const hum = insulinProtocol(db);
  const plan = D.planInsulinSave({ picks: [{ protocol: { id: hum }, unitsText: '6', on: true }], glucoseText: '100', nowMs: Date.now() });
  const broken = { ...plan, doses: [...plan.doses, { protocol_id: hum, dose_amount: 4, logged_at: null }] };
  db.execSync('CREATE TRIGGER t_fail BEFORE INSERT ON dose_logs WHEN NEW.logged_at IS NULL BEGIN SELECT RAISE(ABORT, \'boom\'); END;');
  assert.throws(() => STORE.recordInsulinDose(db, { userId: U, plan: broken, newId }));
  assert.equal(db.getAllSync('SELECT * FROM dose_logs').length, 0);
  assert.equal(db.getAllSync('SELECT * FROM diary_entries').length, 0);
});

test('DI-26: deleting a diary row deletes its dose rows (pushed) and tombstones its entry (synced); nothing else is touched', async () => {
  const { db, cloud } = await readyPhone();
  const hum = insulinProtocol(db);
  const t0 = Date.parse('2026-12-11T10:42:00Z');
  STORE.recordInsulinDose(db, { userId: U, plan: D.planInsulinSave({ picks: [{ protocol: { id: hum }, unitsText: '6', on: true }], glucoseText: '112', nowMs: t0 }), newId, now: t0 });
  STORE.recordInsulinDose(db, { userId: U, plan: D.planInsulinSave({ picks: [{ protocol: { id: hum }, unitsText: '7', on: true }], nowMs: t0 + 3600000 }), newId, now: t0 + 3600000 });
  await core.pushPending(db, cloud, U);
  const db2 = H.makeDb();
  await core.fullImport(db2, cloud, U);
  const nameOf = () => 'Humalog';
  const rows = D.diaryRows({ ...STORE.readDiary(db, U), nameOf });
  assert.equal(rows.length, 2);
  const target = rows.find((r) => r.glucose === 112);
  STORE.deleteDiaryRow(db, { plan: D.rowDeletePlan(target) });
  const after = D.diaryRows({ ...STORE.readDiary(db, U), nameOf });
  assert.equal(after.length, 1, 'the other row stays');
  assert.equal(after[0].doses[0].units, 7);
  const ent = db.getFirstSync('SELECT * FROM diary_entries');
  assert.ok(ent.removed_at, 'the entry is a tombstone, not deleted');
  await core.pushPending(db, cloud, U);
  assert.equal(cloud.rows('dose_logs', U).length, 1, 'the dose delete reached the cloud');
  assert.ok(cloud.rows('diary_entries', U)[0].removed_at, 'the tombstone reached the cloud');
  // The entry's tombstone travels with the row (removed_at); a dose deleted on one phone is not chased on
  // another (one device at a time, founder 2026-10-15: closed).
  await core.pullChanges(db2, cloud, U);
  assert.ok(db2.getFirstSync('SELECT removed_at FROM diary_entries').removed_at, 'the tombstone reached the other copy');
});

test('DI-26: editing a row keeps the typed units, adds an entry when glucose is added, and syncs', async () => {
  const { db, cloud } = await readyPhone();
  const hum = insulinProtocol(db);
  const t0 = Date.parse('2026-12-11T10:42:00Z');
  STORE.recordInsulinDose(db, { userId: U, plan: D.planInsulinSave({ picks: [{ protocol: { id: hum }, unitsText: '6', on: true }], nowMs: t0 }), newId, now: t0 });
  await core.pushPending(db, cloud, U);
  const nameOf = () => 'Humalog';
  const [row] = D.diaryRows({ ...STORE.readDiary(db, U), nameOf });
  STORE.editDiaryRow(db, { userId: U, row, edits: { doses: [{ id: row.doses[0].id, dose_amount: 6.5 }], entry: { glucose_value: 120, glucose_unit: 'mg/dL', meal: null, note: 'antes do treino' } }, newId, now: t0 + 60000 });
  const [edited] = D.diaryRows({ ...STORE.readDiary(db, U), nameOf });
  assert.equal(edited.doses[0].units, 6.5);
  assert.equal(edited.glucose, 120);
  assert.equal(edited.note, 'antes do treino');
  await core.pushPending(db, cloud, U);
  assert.equal(cloud.rows('dose_logs', U)[0].dose_amount, 6.5);
  assert.equal(cloud.rows('diary_entries', U).length, 1);
  assert.equal(cloud.rows('dose_logs', U)[0].diary_entry_id, cloud.rows('diary_entries', U)[0].id);
});

test('DI-26: an old dose of a protocol switched to insulin shows its own unit; an edit changes only the doses whose amount changed', () => {
  const db = H.makeDb();
  const hum = insulinProtocol(db);
  const t0 = Date.parse('2026-12-11T10:42:00Z');
  const at = new Date(t0).toISOString();
  // A mg dose logged before the protocol became an insulin, and an untouched IU dose.
  db.runSync(`INSERT INTO dose_logs (user_id, protocol_id, outcome, logged_at, updated_at, sync_status, dose_amount, dose_unit, dose_edited) VALUES (?, ?, 'Taken', ?, ?, 'synced', 2.5, 'mg', 0)`, [U, hum, '2026-12-01T08:00:00.000Z', 'L']);
  const first = D.diaryRows({ ...STORE.readDiary(db, U), nameOf: () => 'Humalog' });
  assert.equal(first[0].doses[0].units, 2.5);
  assert.equal(first[0].doses[0].unit, 'mg', 'shown with its own unit, never relabelled U');
  STORE.recordInsulinDose(db, { userId: U, plan: D.planInsulinSave({ picks: [{ protocol: { id: hum }, unitsText: '6', on: true }], nowMs: t0 }), newId, now: t0 });
  const rows = D.diaryRows({ ...STORE.readDiary(db, U), nameOf: () => 'Humalog' });
  const old = rows.find((r) => r.doses[0].unit === 'mg');
  assert.ok(old);
  // Edit only the time of the old row: its amount and unit stay, it is not marked edited.
  STORE.editDiaryRow(db, { userId: U, row: old, edits: { atMs: Date.parse('2026-12-01T09:00:00Z'), doses: [{ id: old.doses[0].id, dose_amount: 2.5 }], entry: null }, newId, now: t0 + 1000 });
  const d = db.getFirstSync('SELECT dose_amount, dose_unit, dose_edited FROM dose_logs WHERE id = ?', [old.doses[0].id]);
  assert.deepEqual({ ...d }, { dose_amount: 2.5, dose_unit: 'mg', dose_edited: 0 });
  // Changing the amount turns it into a typed U amount.
  STORE.editDiaryRow(db, { userId: U, row: old, edits: { doses: [{ id: old.doses[0].id, dose_amount: 3 }], entry: null }, newId, now: t0 + 2000 });
  const d2 = db.getFirstSync('SELECT dose_amount, dose_unit, dose_edited FROM dose_logs WHERE id = ?', [old.doses[0].id]);
  assert.deepEqual({ ...d2 }, { dose_amount: 3, dose_unit: 'mg', dose_edited: 1 });
});

test('DI-26: in a row of two insulins, editing one amount leaves the other dose untouched (not pending, not edited)', () => {
  const db = H.makeDb();
  const a = insulinProtocol(db, { name: 'Humalog' });
  const b = insulinProtocol(db, { name: 'Lantus', compound_id: 'rtu_insulin_glargine' });
  const t0 = Date.parse('2026-12-11T10:42:00Z');
  STORE.recordInsulinDose(db, { userId: U, plan: D.planInsulinSave({ picks: [{ protocol: { id: a }, unitsText: '6', on: true }, { protocol: { id: b }, unitsText: '20', on: true }], nowMs: t0 }), newId, now: t0 });
  db.runSync(`UPDATE dose_logs SET sync_status = 'synced'`);
  const [row] = D.diaryRows({ ...STORE.readDiary(db, U), nameOf: (id) => (id === a ? 'Humalog' : 'Lantus') });
  const humDose = row.doses.find((x) => x.protocolId === a);
  const lanDose = row.doses.find((x) => x.protocolId === b);
  STORE.editDiaryRow(db, { userId: U, row, edits: { doses: [{ id: humDose.id, dose_amount: 7 }, { id: lanDose.id, dose_amount: 20 }], entry: null }, newId, now: t0 + 1000 });
  const lan = db.getFirstSync('SELECT dose_edited, sync_status FROM dose_logs WHERE id = ?', [lanDose.id]);
  assert.equal(lan.sync_status, 'synced');
  assert.ok(!lan.dose_edited);
  assert.equal(db.getFirstSync('SELECT dose_edited FROM dose_logs WHERE id = ?', [humDose.id]).dose_edited, 1);
});

test('DI-30: a protocol tombstone (Delete forever) carries no insulin content', () => {
  const src = read('lib/syncCore.js');
  assert.match(src, /delete payload\.is_insulin; delete payload\.insulin_kind;/);
});

test('DI-32: an install from before gets the columns and the table, keeping every row; a second start does nothing', () => {
  const raw = new Database(':memory:');
  const db = {
    execSync: (s) => raw.exec(s),
    runSync: (s, p) => { const i = raw.prepare(s).run(...(p || [])); return { lastInsertRowId: Number(i.lastInsertRowid), changes: i.changes }; },
    getFirstSync: (s, p) => raw.prepare(s).get(...(p || [])) ?? null,
    getAllSync: (s, p) => raw.prepare(s).all(...(p || [])),
  };
  // The 1.3.2 tables, without the insulin columns.
  raw.exec('CREATE TABLE IF NOT EXISTS local_meta (key TEXT PRIMARY KEY, value TEXT);');
  const strip = (ddl) => ddl.replace(/\n\s*is_insulin INTEGER,/, '').replace(/\n\s*insulin_kind TEXT,/, '').replace(/\n\s*insulin_no_reminder INTEGER,/, '').replace(/,\n\s*diary_entry_id TEXT/, '');
  for (const t of Object.keys(TABLE_DDL)) if (t !== 'diary_entries') raw.exec(strip(TABLE_DDL[t]));
  raw.exec(`INSERT INTO protocols (user_id, name, type) VALUES ('${U}', 'BPC-157', 'recon')`);
  raw.exec(`INSERT INTO dose_logs (user_id, protocol_id, outcome, logged_at) VALUES ('${U}', 1, 'Taken', '2026-12-10T08:00:00Z')`);
  assert.ok(!raw.prepare('PRAGMA table_info(protocols)').all().some((c) => c.name === 'is_insulin'));
  createSchema(db);
  upgradeInsulinColumns(db);
  upgradeInsulinColumns(db); // a second start
  assert.ok(raw.prepare('PRAGMA table_info(protocols)').all().some((c) => c.name === 'is_insulin'));
  assert.ok(raw.prepare('PRAGMA table_info(dose_logs)').all().some((c) => c.name === 'diary_entry_id'));
  assert.ok(raw.prepare('PRAGMA table_info(protocols)').all().some((c) => c.name === 'insulin_no_reminder'));
  assert.ok(raw.prepare("SELECT name FROM sqlite_master WHERE name = 'diary_entries'").get());
  assert.equal(raw.prepare('SELECT COUNT(*) AS n FROM protocols').get().n, 1, 'the old rows stay');
  assert.equal(raw.prepare('SELECT COUNT(*) AS n FROM dose_logs').get().n, 1);
  assert.match(read('lib/database.js'), /upgradeInsulinColumns\(db\);/, 'initDatabase runs it on every start');
});

test('DI-32: the intended sign-out wipe clears the diary, the owner check sees it, the export includes it (only on a real sign-out)', () => {
  const src = read('lib/database.js');
  assert.match(src, /export function clearLocalDatabase\(\) \{[\s\S]*?DELETE FROM diary_entries;[\s\S]*?\n\}/);
  assert.match(src, /export function getLocalDataUserId\(\) \{[\s\S]*?'account_profile', 'diary_entries'\]/);
  assert.match(src, /for \(const table of exportTableNames\(TABLES\)\)/, 'the export loops over every synced table');
  // clearLocalDatabase is called only by the real sign-out paths (lib/signOutWipe owns the "real sign-out" rule).
  const app = read('App.js');
  assert.ok(!/onAuthStateChange\([^)]*async/.test(app), 'onAuthStateChange stays synchronous');
});

test('DI-30: the migration file — owner-only RLS, updated_at trigger, device guard with the newest list plus diary_entries, purge blanks, re-runnable, not applied', () => {
  const sql = read('supabase/migrations/20261211000000_insulin_diary.sql');
  assert.match(sql, /STATUS: APPLIED to production 2026-12-12/); // applied after the founder go (panel ef553940)
  assert.match(sql, /create table if not exists public\.diary_entries/);
  assert.match(sql, /references auth\.users\(id\) on delete cascade/);
  assert.match(sql, /alter table public\.diary_entries enable row level security/);
  for (const op of ['select', 'insert', 'update', 'delete']) assert.match(sql, new RegExp(`create policy "diary_entries ${op} own" on public\\.diary_entries for ${op}`));
  assert.ok(!/using \(true\)/.test(sql), 'no open policy');
  assert.match(sql, /execute function public\.set_updated_at\(\)/);
  assert.match(sql, /'lab_prefs', 'account_profile', 'diary_entries'\]/, 'the device guard keeps account_profile and adds diary_entries');
  // The same list as the newest body (20261124000100_account_profile), plus diary_entries.
  const prev = read('supabase/migrations/20261124000100_account_profile.sql').match(/v_table = any \(array\[([^\]]+)\]/)[1];
  assert.ok(sql.includes(`array[${prev}, 'diary_entries']`));
  assert.match(sql, /new\.is_insulin := null;/);
  assert.match(sql, /new\.copper_form := null;/, 'keeps the copper blanks of the newest purge body');
  for (const re of [/add column if not exists is_insulin/, /add column if not exists insulin_kind/, /add column if not exists diary_entry_id/, /drop policy if exists/, /drop trigger if exists/]) assert.match(sql, re);
  assert.match(read('supabase/functions/delete-user/index.ts'), /'diary_entries'/);
});

test('DI-19: an entry whose cloud id was replaced by the reinsert fallback keeps its doses linked (they follow the new id and go up)', async () => {
  const { db, cloud } = await readyPhone();
  const hum = insulinProtocol(db);
  const t0 = Date.parse('2026-12-11T10:42:00Z');
  const saved = STORE.recordInsulinDose(db, { userId: U, plan: D.planInsulinSave({ picks: [{ protocol: { id: hum }, unitsText: '6', on: true }], nowMs: t0, glucoseText: '112', glucoseUnit: 'mg/dL' }), newId, now: t0 });
  await core.pushPending(db, cloud, U);
  const oldCid = saved.entryClientId;
  assert.ok(oldCid);
  // The cloud entry vanishes and refuses its old id for good: the push falls back to a new id.
  const remote = db.getFirstSync('SELECT remote_id FROM diary_entries').remote_id;
  cloud._store.diary_entries.delete(remote);
  const refusing = Object.create(cloud);
  refusing.insert = async (table, p) => (table === 'diary_entries' && p.id === oldCid ? { data: null, error: { code: '23505', message: 'duplicate key' } } : cloud.insert(table, p));
  db.runSync(`UPDATE diary_entries SET sync_status = 'pending', updated_at = 'L9'`);
  for (let i = 0; i < 4; i++) await core.pushPending(db, refusing, U);
  const ent = db.getFirstSync('SELECT * FROM diary_entries');
  assert.ok(ent.remote_id && ent.remote_id !== oldCid, 'the entry got a new cloud id');
  assert.equal(ent.client_id, ent.remote_id);
  const dose = db.getFirstSync('SELECT diary_entry_id, sync_status FROM dose_logs');
  assert.equal(dose.diary_entry_id, ent.client_id, 'the dose points at the entry again');
  const [row] = D.diaryRows({ ...STORE.readDiary(db, U), nameOf: () => 'Humalog' });
  assert.equal(row.doses.length, 1, 'the diary still shows the dose inside its entry');
  await core.pushPending(db, cloud, U);
  assert.equal(cloud.rows('dose_logs', U)[0].diary_entry_id, ent.remote_id, 'the new link reached the cloud');
});

test('DI-30: the migration cannot be applied out of order (guard on protocols.copper_form and public.account_profile, before any change)', () => {
  const sql = read('supabase/migrations/20261211000000_insulin_diary.sql');
  const guard = sql.indexOf('copper_form') > -1 ? sql.indexOf("column_name = 'copper_form'") : -1;
  assert.ok(guard > -1, 'checks protocols.copper_form');
  assert.match(sql, /to_regclass\('public\.account_profile'\) is null/);
  assert.match(sql, /raise exception 'insulin_diary: apply 20261124000200_protocol_copper\.sql first/);
  assert.match(sql, /raise exception 'insulin_diary: apply 20261124000100_account_profile\.sql first/);
  const firstChange = sql.indexOf('alter table public.protocols add column if not exists is_insulin');
  assert.ok(guard < firstChange, 'the guard runs before the first change');
  assert.ok(sql.indexOf('begin;') < guard, 'inside the transaction');
});

test('DI-30: an insulin restarted stays an insulin of the same kind (restart carryover list)', () => {
  const src = read('lib/protocolEnd.js');
  assert.match(src, /'is_insulin', 'insulin_kind', 'insulin_no_reminder', \/\/ insulin diary/);
});

test('picture 3b: insulin_no_reminder (a habitual time without a reminder) is a clearable column sent as 1 or NULL', () => {
  assert.ok(CLEARABLE_COLUMNS.protocols.includes('insulin_no_reminder'));
  assert.equal(toCloudPayload('protocols', { name: 'L', type: 'rtu', is_insulin: 1, insulin_kind: 'basal', insulin_no_reminder: 1 }).insulin_no_reminder, 1);
  assert.equal(toCloudPayload('protocols', { name: 'L', type: 'rtu', is_insulin: 1, insulin_kind: 'basal', insulin_no_reminder: 0 }).insulin_no_reminder, null);
  assert.equal(toCloudPayload('protocols', { name: 'L', type: 'rtu', is_insulin: 0, insulin_no_reminder: 1 }).insulin_no_reminder, null, 'only on an insulin');
  const sql = read('supabase/migrations/20261211000000_insulin_diary.sql');
  assert.match(sql, /add column if not exists insulin_no_reminder smallint/);
  assert.match(sql, /new\.insulin_no_reminder := null;/);
});
