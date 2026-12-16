'use strict';
// Insulin diary, update over a build without the columns (found 2026-12-16 in the iPhone pass: the app
// opened with 5 protocols and no Insulinas group while the cloud had 3 insulins). The older build pulled the
// rows without is_insulin and moved its watermark past them; the upgrade adds the column as NULL, and the
// next incremental pull starts AFTER those rows, so the column stayed NULL until the row changed in the cloud.
// The upgrade now asks for one pull from the beginning (protocols and dose_logs), like ends_on / dose_amount.
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeDb, makeCloud, seedLocalProtocol } = require('./helpers/syncHarness');
const { pushPending, pullChanges } = require('../lib/syncCore');
const { upgradeInsulinColumns, upgradeCopperColumns } = require('../lib/schema');

const USER = 'user-A';
const meta = (db, k) => db.getFirstSync('SELECT value FROM local_meta WHERE key = ?', [k]);
const dropInsulinColumns = (db) => {
  for (const c of ['is_insulin', 'insulin_kind', 'insulin_no_reminder']) db.execSync(`ALTER TABLE protocols DROP COLUMN ${c};`);
  db.execSync('ALTER TABLE dose_logs DROP COLUMN diary_entry_id;');
};

async function oldPhoneWithInsulinInCloud() {
  const cloud = makeCloud(); const db = makeDb();
  const pid = seedLocalProtocol(db, USER, { name: 'Lantus' });
  await pushPending(db, cloud, USER);
  const remote = cloud.rows('protocols', USER)[0];
  remote.is_insulin = 1; remote.insulin_kind = 'basal'; // set by another phone, updated_at untouched by the old build's pull
  dropInsulinColumns(db); // the old build's database: synced row, no column
  return { cloud, db, pid };
}

test('update over an older build: the first pull brings is_insulin onto a row already synced, once', async () => {
  const { cloud, db, pid } = await oldPhoneWithInsulinInCloud();
  upgradeInsulinColumns(db);
  assert.equal(meta(db, 'pull_rewind:protocols').value, 'pending', 'the upgrade asks for one rewind');
  assert.equal(meta(db, 'pull_rewind:dose_logs').value, 'pending');
  assert.equal(db.getFirstSync('SELECT is_insulin FROM protocols WHERE id = ?', [pid]).is_insulin, null);
  await pullChanges(db, cloud, USER);
  const row = db.getFirstSync('SELECT is_insulin, insulin_kind FROM protocols WHERE id = ?', [pid]);
  assert.equal(row.is_insulin, 1, 'the cloud value arrives although the watermark was past the row');
  assert.equal(row.insulin_kind, 'basal');
  assert.equal(meta(db, 'pull_rewind:protocols'), null, 'done once');
});

test('a fresh install asks for no rewind; a second start none', async () => {
  const fresh = makeDb();
  upgradeInsulinColumns(fresh);
  assert.equal(meta(fresh, 'pull_rewind:protocols'), null);
  assert.equal(meta(fresh, 'pull_rewind:dose_logs'), null);
  const second = (await oldPhoneWithInsulinInCloud()).db;
  upgradeInsulinColumns(second);
  second.runSync("DELETE FROM local_meta WHERE key LIKE 'pull_rewind:%'");
  upgradeInsulinColumns(second);
  assert.equal(meta(second, 'pull_rewind:protocols'), null, 'columns already there: nothing asked again');
});

test('a pending local edit is not overwritten by the rewind pull', async () => {
  const { cloud, db, pid } = await oldPhoneWithInsulinInCloud();
  upgradeInsulinColumns(db);
  db.runSync("UPDATE protocols SET name = 'Lantus (meu)', sync_status = 'pending' WHERE id = ?", [pid]);
  await pullChanges(db, cloud, USER);
  assert.equal(db.getFirstSync('SELECT name FROM protocols WHERE id = ?', [pid]).name, 'Lantus (meu)');
});

test('the push before the first full pull does not erase the insulin mark in the cloud', async () => {
  const { cloud, db, pid } = await oldPhoneWithInsulinInCloud();
  upgradeInsulinColumns(db);
  db.runSync("UPDATE protocols SET name = 'Lantus (meu)', sync_status = 'pending' WHERE id = ?", [pid]);
  await pushPending(db, cloud, USER);
  const remote = cloud.rows('protocols', USER)[0];
  assert.equal(remote.is_insulin, 1, 'the cloud keeps its mark');
  assert.equal(remote.insulin_kind, 'basal');
  assert.equal(remote.name, 'Lantus (meu)', 'the edit went up');
  await pullChanges(db, cloud, USER);
  const row = db.getFirstSync('SELECT name, is_insulin, insulin_kind FROM protocols WHERE id = ?', [pid]);
  assert.equal(row.is_insulin, 1);
  assert.equal(row.name, 'Lantus (meu)');
});

test('copper columns: an update over an older build rewinds once and the push does not erase the cloud copper', async () => {
  const cloud = makeCloud(); const db = makeDb();
  const pid = seedLocalProtocol(db, USER, { name: 'GHK-Cu' });
  await pushPending(db, cloud, USER);
  const remote = cloud.rows('protocols', USER)[0];
  remote.copper_form = 'acetate'; remote.ghk_cu_mg = 50;
  for (const c of ['copper_form', 'ghk_cu_mg']) db.execSync(`ALTER TABLE protocols DROP COLUMN ${c};`);
  upgradeCopperColumns(db);
  assert.equal(meta(db, 'pull_rewind:protocols').value, 'pending');
  db.runSync("UPDATE protocols SET name = 'GHK-Cu (meu)', sync_status = 'pending' WHERE id = ?", [pid]);
  await pushPending(db, cloud, USER);
  assert.equal(remote.copper_form, 'acetate');
  assert.equal(remote.ghk_cu_mg, 50);
  await pullChanges(db, cloud, USER);
  const row = db.getFirstSync('SELECT name, copper_form, ghk_cu_mg FROM protocols WHERE id = ?', [pid]);
  assert.equal(row.copper_form, 'acetate');
  assert.equal(row.ghk_cu_mg, 50);
  assert.equal(row.name, 'GHK-Cu (meu)');
});

// ── Round 2026-12-16 (senior review of e0535769): "changed here" marks (insulin_changed / copper_changed) ──
const { toCloudPayload } = require('../lib/syncMappers');
const { changeMarks } = require('../lib/insulinMarks');

test('H1: upgrade, pending row, pull (rewind done), push: the cloud insulin mark is kept (and the cloud value comes down)', async () => {
  const { cloud, db, pid } = await oldPhoneWithInsulinInCloud();
  upgradeInsulinColumns(db);
  db.runSync("UPDATE protocols SET name = 'Lantus (meu)', sync_status = 'pending' WHERE id = ?", [pid]);
  await pullChanges(db, cloud, USER);
  assert.equal(meta(db, 'pull_rewind:protocols'), null, 'the rewind is done');
  await pushPending(db, cloud, USER);
  const remote = cloud.rows('protocols', USER)[0];
  assert.equal(remote.is_insulin, 1, 'the push after the rewind does not zero the cloud');
  assert.equal(remote.insulin_kind, 'basal');
  assert.equal(remote.name, 'Lantus (meu)');
  const row = db.getFirstSync('SELECT is_insulin, insulin_kind FROM protocols WHERE id = ?', [pid]);
  assert.equal(row.is_insulin, 1, 'the pending merge took what this phone did not change');
  assert.equal(row.insulin_kind, 'basal');
});

test('H1: the same for copper (form and GHK-Cu)', async () => {
  const cloud = makeCloud(); const db = makeDb();
  const pid = seedLocalProtocol(db, USER, { name: 'GHK-Cu' });
  await pushPending(db, cloud, USER);
  const remote = cloud.rows('protocols', USER)[0];
  remote.copper_form = 'acetate'; remote.ghk_cu_mg = 50;
  for (const c of ['copper_form', 'ghk_cu_mg']) db.execSync(`ALTER TABLE protocols DROP COLUMN ${c};`);
  upgradeCopperColumns(db);
  db.runSync("UPDATE protocols SET name = 'GHK-Cu (meu)', sync_status = 'pending' WHERE id = ?", [pid]);
  await pullChanges(db, cloud, USER);
  await pushPending(db, cloud, USER);
  assert.equal(remote.copper_form, 'acetate');
  assert.equal(remote.ghk_cu_mg, 50);
  const row = db.getFirstSync('SELECT copper_form, ghk_cu_mg FROM protocols WHERE id = ?', [pid]);
  assert.equal(row.copper_form, 'acetate');
  assert.equal(row.ghk_cu_mg, 50);
});

test('H1: a field this phone changed is not replaced by the cloud on the pending merge', async () => {
  const { cloud, db, pid } = await oldPhoneWithInsulinInCloud();
  upgradeInsulinColumns(db);
  db.runSync("UPDATE protocols SET is_insulin = 1, insulin_kind = 'rapid', insulin_changed = 'is_insulin,insulin_kind', sync_status = 'pending' WHERE id = ?", [pid]);
  await pullChanges(db, cloud, USER);
  assert.equal(db.getFirstSync('SELECT insulin_kind FROM protocols WHERE id = ?', [pid]).insulin_kind, 'rapid');
  await pushPending(db, cloud, USER);
  assert.equal(cloud.rows('protocols', USER)[0].insulin_kind, 'rapid');
});

// A synced protocol (cloud has the insulin mark, optional reminder flag and copper) edited on this phone.
async function syncedWithCloudValues() {
  const cloud = makeCloud(); const db = makeDb();
  const pid = seedLocalProtocol(db, USER, { name: 'X' });
  await pushPending(db, cloud, USER);
  const remote = cloud.rows('protocols', USER)[0];
  Object.assign(remote, { is_insulin: 1, insulin_kind: 'basal', insulin_no_reminder: 1, copper_form: 'bis', ghk_cu_mg: 40 });
  db.runSync("UPDATE protocols SET is_insulin = 1, insulin_kind = 'basal', insulin_no_reminder = 1, copper_form = 'bis', ghk_cu_mg = 40 WHERE id = ?", [pid]);
  return { cloud, db, pid, remote };
}
// The real updateProtocol (cut out of lib/database.js), not a copy: it writes the fields and the marks.
const { loadFn } = require('./helpers/extractFn');
const edit = (db, pid, fields) => loadFn('lib/database.js', 'export function updateProtocol(', 'updateProtocol', { getDB: () => db })(pid, fields);

test('H2 (i): turning the insulin on and then off before the first full pull reaches the cloud as NULL', async () => {
  const { cloud, db, pid } = await syncedWithCloudValues();
  const remote = new Proxy({}, { get: (_, k) => cloud.rows('protocols', USER)[0][k] }); // the cloud row as it is now
  db.runSync("INSERT OR REPLACE INTO local_meta (key, value) VALUES ('pull_rewind:protocols', 'pending')");
  edit(db, pid, { is_insulin: 1, insulin_kind: 'rapid' });
  edit(db, pid, { is_insulin: null, insulin_kind: null, insulin_no_reminder: null });
  await pushPending(db, cloud, USER);
  assert.equal(remote.is_insulin ?? null, null);
  assert.equal(remote.insulin_kind ?? null, null);
  assert.equal(remote.insulin_no_reminder ?? null, null);
});

test('H2 (ii): marking the insulin without touching the reminder keeps the cloud insulin_no_reminder', async () => {
  const { cloud, db, pid } = await syncedWithCloudValues();
  const remote = new Proxy({}, { get: (_, k) => cloud.rows('protocols', USER)[0][k] }); // the cloud row as it is now
  db.runSync("UPDATE protocols SET insulin_no_reminder = NULL WHERE id = ?", [pid]); // this phone never read it
  db.runSync("INSERT OR REPLACE INTO local_meta (key, value) VALUES ('pull_rewind:protocols', 'pending')");
  const payload = toCloudPayload('protocols', { ...db.getFirstSync('SELECT * FROM protocols WHERE id = ?', [pid]), ...changeMarks({ is_insulin: 1, insulin_kind: 'rapid' }, 'T'), is_insulin: 1, insulin_kind: 'rapid' });
  assert.ok('is_insulin' in payload && 'insulin_kind' in payload);
  edit(db, pid, { is_insulin: 1, insulin_kind: 'rapid' });
  await pushPending(db, cloud, USER);
  assert.equal(remote.insulin_kind, 'rapid');
  assert.equal(remote.insulin_no_reminder, 1, 'the reminder flag was not sent as NULL over the cloud value');
});

test('H2 (iii): filling only ghk_cu_mg keeps the cloud copper_form', async () => {
  const { cloud, db, pid } = await syncedWithCloudValues();
  const remote = new Proxy({}, { get: (_, k) => cloud.rows('protocols', USER)[0][k] }); // the cloud row as it is now
  db.runSync("UPDATE protocols SET copper_form = NULL WHERE id = ?", [pid]);
  edit(db, pid, { ghk_cu_mg: 25 });
  await pushPending(db, cloud, USER);
  assert.equal(remote.ghk_cu_mg, 25);
  assert.equal(remote.copper_form, 'bis');
});

test('H2 (iv): a row without the marks never sends these fields on an update', async () => {
  const { db, pid } = await syncedWithCloudValues();
  const row = { ...db.getFirstSync('SELECT * FROM protocols WHERE id = ?', [pid]), remote_id: 'r1', insulin_changed: null, copper_changed: null };
  const p = toCloudPayload('protocols', row);
  for (const k of ['is_insulin', 'insulin_kind', 'insulin_no_reminder', 'copper_form', 'ghk_cu_mg']) assert.ok(!(k in p), k);
});

test('H2 (v): the insert sends everything, and the marks settle after a push (guarded by updated_at)', async () => {
  const cloud = makeCloud(); const db = makeDb();
  const pid = seedLocalProtocol(db, USER, { name: 'New' });
  db.runSync("UPDATE protocols SET is_insulin = 1, insulin_kind = 'basal', copper_form = 'bis', ghk_cu_mg = 12 WHERE id = ?", [pid]);
  const row = db.getFirstSync('SELECT * FROM protocols WHERE id = ?', [pid]);
  const p = toCloudPayload('protocols', { ...row, remote_id: null });
  for (const k of ['is_insulin', 'insulin_kind', 'insulin_no_reminder', 'copper_form', 'ghk_cu_mg']) assert.ok(k in p, k);
  edit(db, pid, { is_insulin: 1, insulin_kind: 'basal', ghk_cu_mg: 12 });
  await pushPending(db, cloud, USER);
  const after = db.getFirstSync('SELECT insulin_changed, copper_changed, sync_status FROM protocols WHERE id = ?', [pid]);
  assert.equal(after.sync_status, 'synced');
  assert.equal(after.insulin_changed, null);
  assert.equal(after.copper_changed, null);
});

test('H2: changeMarks marks only the group written; updateProtocol uses it', () => {
  assert.deepEqual(changeMarks({ name: 'x' }, 'T'), {});
  assert.deepEqual(changeMarks({ insulin_no_reminder: 1 }, 'T'), { insulin_changed: 'insulin_no_reminder' });
  assert.deepEqual(changeMarks({ ghk_cu_mg: 3 }, 'T'), { copper_changed: 'ghk_cu_mg' });
  assert.deepEqual(changeMarks({ copper_form: null, is_insulin: null }, 'T'), { insulin_changed: 'is_insulin', copper_changed: 'copper_form' });
  assert.deepEqual(changeMarks({ insulin_kind: 'basal' }, 'T', { insulin_changed: 'is_insulin' }), { insulin_changed: 'is_insulin,insulin_kind' }, 'extends the mark');
  const src = require('fs').readFileSync(require('path').join(__dirname, '../lib/database.js'), 'utf8');
  assert.ok(/changeMarks\(safe, now, prev\)/.test(src), 'updateProtocol marks the change');
});

test('H2: upgrade adds the mark columns without asking for a rewind; pending rows with values get marked', () => {
  const db = makeDb();
  for (const c of ['insulin_changed', 'copper_changed']) db.execSync(`ALTER TABLE protocols DROP COLUMN ${c};`);
  db.runSync("INSERT INTO protocols (user_id, remote_id, name, type, is_insulin, copper_form, updated_at, sync_status) VALUES (?, 'r1', 'P', 'rtu', 1, 'bis', 'T1', 'pending')", [USER]);
  upgradeInsulinColumns(db); upgradeCopperColumns(db);
  assert.equal(meta(db, 'pull_rewind:protocols'), null, 'the marks alone ask for no rewind');
  const r = db.getFirstSync("SELECT insulin_changed, copper_changed FROM protocols WHERE remote_id = 'r1'");
  assert.equal(r.insulin_changed, 'is_insulin,insulin_kind,insulin_no_reminder');
  assert.equal(r.copper_changed, 'copper_form,ghk_cu_mg');
});

// ── Round 2026-12-16 (senior review of 922fd419, items 2 to 4) ──
const dropMarkColumns = (db) => { for (const c of ['insulin_changed', 'copper_changed']) db.execSync(`ALTER TABLE protocols DROP COLUMN ${c};`); };

test('R2a: updateProtocol still saves when the marks cannot be read (database without the mark columns)', () => {
  const db = makeDb();
  const pid = seedLocalProtocol(db, USER, { name: 'X' });
  dropMarkColumns(db);
  edit(db, pid, { is_insulin: 1, insulin_kind: 'rapid' });
  const row = db.getFirstSync('SELECT is_insulin, insulin_kind, sync_status FROM protocols WHERE id = ?', [pid]);
  assert.equal(row.is_insulin, 1);
  assert.equal(row.insulin_kind, 'rapid');
  assert.equal(row.sync_status, 'pending');
});

test('R2b: the settle after a push does not throw without the mark columns (insert and update paths), and still clears ends_on_changed', async () => {
  const cloud = makeCloud(); const db = makeDb();
  const pid = seedLocalProtocol(db, USER, { name: 'X' });
  dropMarkColumns(db);
  db.runSync("UPDATE protocols SET ends_on_changed = '1' WHERE id = ?", [pid]);
  await pushPending(db, cloud, USER); // insert path
  let row = db.getFirstSync('SELECT sync_status, ends_on_changed FROM protocols WHERE id = ?', [pid]);
  assert.equal(row.sync_status, 'synced');
  assert.equal(row.ends_on_changed, null, 'insert path');
  db.runSync("UPDATE protocols SET name = 'Y', ends_on_changed = '1', sync_status = 'pending', updated_at = '2999-01-01T00:00:00.000Z' WHERE id = ?", [pid]);
  await pushPending(db, cloud, USER); // update path
  row = db.getFirstSync('SELECT sync_status, ends_on_changed FROM protocols WHERE id = ?', [pid]);
  assert.equal(row.sync_status, 'synced');
  assert.equal(row.ends_on_changed, null, 'update path');
});

test('R3: marked() without a listed field of the group is false (no legacy whole-group mark)', () => {
  const { marked, INSULIN_FIELDS } = require('../lib/insulinMarks');
  assert.equal(marked('is_insulin', 'is_insulin', INSULIN_FIELDS), true);
  assert.equal(marked('is_insulin', 'insulin_kind', INSULIN_FIELDS), false);
  assert.equal(marked('ghk_cu_mg', 'is_insulin', INSULIN_FIELDS), false, 'a mark of another group lists no field of this one');
  assert.equal(marked(null, 'is_insulin', INSULIN_FIELDS), false);
});

test('R4: the resend of optional_pending maps the columns like the ordinary push (normalized), even without marks', async () => {
  const cloud = makeCloud(); const db = makeDb();
  const pid = seedLocalProtocol(db, USER, { name: 'GHK-Cu' });
  await pushPending(db, cloud, USER);
  db.runSync("UPDATE protocols SET ghk_cu_mg = '25', copper_form = 'bis', insulin_kind = 'basal', is_insulin = 0, optional_pending = 'ghk_cu_mg', sync_status = 'synced', copper_changed = NULL WHERE id = ?", [pid]);
  await pushPending(db, cloud, USER);
  const remote = cloud.rows('protocols', USER)[0];
  assert.strictEqual(remote.ghk_cu_mg, 25, 'the amount goes as a number, not the stored text');
  assert.equal(db.getFirstSync('SELECT optional_pending FROM protocols WHERE id = ?', [pid]).optional_pending, null);
});

test('R4: the optional_pending resend asks the mapper for the whole row (no column lost to a missing mark)', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../lib/syncCore.js'), 'utf8');
  const at = src.indexOf('async function resendOptional');
  assert.ok(/toCloudPayload\(table, row, \{ status: true \}\)/.test(src.slice(at, at + 4000)));
});
