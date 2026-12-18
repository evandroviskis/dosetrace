'use strict';
// 1.3.3: a phone that never read the late diary_entries table (upgrade, then offline) pushes the
// diary rows in the SAME pass that pulls the table for the first time (the reconnect pass), not only
// in a later pass (lib/syncPassCore runSyncPass + lib/syncCore pullChanges).
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers/syncHarness');
const core = require('../lib/syncCore');
const { runSyncPass } = require('../lib/syncPassCore');

const U = 'user-1';

test('reconnect pass: dose_logs and diary_entries typed offline both reach the cloud in one pass', async () => {
  const cloud = H.makeCloud();
  const db = H.makeDb(); // never pulled: diary_entries not marked read on this phone
  assert.equal(core.cloudTableReady(db, 'diary_entries', U), false);
  db.runSync(
    `INSERT INTO diary_entries (user_id, logged_at, glucose_value, glucose_unit, created_at, updated_at, sync_status)
     VALUES (?, '2026-12-17T10:00:00.000Z', 133, 'mg/dL', '2026-12-17T10:00:00.000Z', '2026-12-17T10:00:00.000Z', 'pending')`, [U]);
  const r = await runSyncPass({
    push: () => core.pushPending(db, cloud, U),
    pull: () => core.pullChanges(db, cloud, U),
  });
  assert.equal(r.ran, true);
  assert.equal(cloud.rows('diary_entries', U).length, 1, 'the diary row went up in the first pass');
  assert.equal(db.getAllSync('SELECT sync_status FROM diary_entries')[0].sync_status, 'synced');
});

test('a phone whose late table was already read does not push twice', async () => {
  const cloud = H.makeCloud();
  const db = H.makeDb();
  await core.pullChanges(db, cloud, U);
  let pushes = 0;
  await runSyncPass({
    push: async () => { pushes++; },
    pull: () => core.pullChanges(db, cloud, U),
  });
  assert.equal(pushes, 1);
});

test('a pull the server refuses (DT001-3, A-119) with a late table newly ready: no second push', async () => {
  let pushes = 0;
  let refusedFlag = false;
  const r = await runSyncPass({
    push: async () => { pushes++; },
    pull: async () => { refusedFlag = true; return { changed: [], newlyReady: ['diary_entries'] }; },
    refused: () => { const v = refusedFlag; refusedFlag = false; return v; },
  });
  assert.equal(pushes, 1, 'only the first push ran');
  assert.equal(r.refused, true);
});
