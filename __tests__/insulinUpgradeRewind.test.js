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
