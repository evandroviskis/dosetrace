'use strict';
// How-to recordings 2026-11-28 and 2026-11-30 (iPhone simulator): a protocol renamed on the server still
// showed its old name on Today after the app was relaunched, and only "later" the new one. Measured on
// the Duo simulator (2026-11-30 14:26): the renamed row was in the phone's database 8 s after launch
// (protocols is the first table the pull reads), but Today reloads only on sync_complete, after all 13
// tables were pulled one after another (~1 s each on that network), so the new name appeared ~20 s
// after launch. Android looked fine only because its requests were faster.
// Now the pull reports each table as soon as it is merged (onTable), the engine broadcasts it
// ({ type: 'pull_table', table }), and Today reloads as soon as protocols, vials or dose logs arrive.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { makeDb, makeCloud } = require('./helpers/syncHarness');
const { pushPending, pullChanges } = require('../lib/syncCore');

const USER = 'u1';
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

function seed(db, name) {
  const at = new Date(Date.now() - 86400000).toISOString();
  db.runSync(
    `INSERT INTO protocols (user_id, name, type, interval_days, doses_per_day, reminder_time, active, created_at, updated_at, sync_status) VALUES (?, ?, 'oral', 1, 1, '08:00', 1, ?, ?, 'pending')`,
    [USER, name, at, at],
  );
}

test('the pull reports a table the moment it is merged, before the next table is fetched', async () => {
  const cloud = makeCloud();
  const phone = makeDb();
  seed(phone, 'Composto 1');
  await pushPending(phone, cloud, USER);
  // Another device (or the server) renames it.
  const other = makeDb();
  await pullChanges(other, cloud, USER);
  other.runSync(`UPDATE protocols SET name = 'Compound 1', updated_at = ?, sync_status = 'pending'`, [new Date(Date.now() + 1000).toISOString()]);
  await pushPending(other, cloud, USER);

  const seen = [];
  const origFetch = cloud.fetchSince.bind(cloud);
  cloud.fetchSince = async (table, ...rest) => { seen.push(`fetch:${table}`); return origFetch(table, ...rest); };
  const res = await pullChanges(phone, cloud, USER, {
    onTable: (table) => {
      seen.push(`merged:${table}`);
      if (table === 'protocols') {
        // At that moment the new name is already readable on the phone.
        assert.equal(phone.getFirstSync('SELECT name FROM protocols').name, 'Compound 1');
      }
    },
  });
  assert.ok(res.changed.includes('protocols'));
  const i = seen.indexOf('merged:protocols');
  assert.ok(i >= 0, `protocols reported (${seen.join(', ')})`);
  assert.equal(seen[i - 1], 'fetch:protocols', 'reported right after its own fetch');
  assert.ok(seen.indexOf('fetch:vials') > i, 'before the next table is fetched');
});

test('only tables that brought rows are reported, and a throwing listener never breaks the pull', async () => {
  const cloud = makeCloud();
  const phone = makeDb();
  seed(phone, 'Composto 1');
  await pushPending(phone, cloud, USER);
  const fresh = makeDb();
  const reported = [];
  const res = await pullChanges(fresh, cloud, USER, { onTable: (t) => { reported.push(t); throw new Error('listener'); } });
  assert.deepEqual(reported, res.changed.filter((t) => reported.includes(t)));
  assert.ok(reported.includes('protocols'));
  assert.equal(fresh.getFirstSync('SELECT name FROM protocols').name, 'Composto 1', 'the pull still merged everything');
  // Nothing new on the cloud: nothing reported.
  const again = [];
  await pullChanges(fresh, cloud, USER, { onTable: (t) => again.push(t) });
  assert.deepEqual(again.filter((t) => t === 'protocols'), []);
});

test('the sync engine broadcasts each merged table as pull_table', () => {
  const src = read('lib/sync.js');
  assert.match(src, /pullChanges\(getDB\(\), trackedCloud, user\.id, \{ onTable: \(table\) => notifyListeners\(\{ type: 'pull_table', table \}\) \}\)/);
});

test('Today reloads its doses as soon as protocols, vials or dose logs arrive (not only at sync_complete)', () => {
  const src = read('screens/TodayScreen.js');
  assert.match(src, /e\.type === 'pull_table' && TODAY_PULL_TABLES\.has\(e\.table\)/);
  assert.match(src, /const TODAY_PULL_TABLES = new Set\(\['protocols', 'vials', 'dose_logs'\]\)/);
});
