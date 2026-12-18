'use strict';
// Council 1.3.3 finding 4: a re-send marker of a row the cloud no longer has is dropped after N confirmed-gone syncs
// (never while offline, never on a failing request), with a breadcrumb; a normal re-send still clears at once.
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers/syncHarness');
const core = require('../lib/syncCore');

const U = 'user-1';
async function waiting(db, base) {
  const r = await base.insert('diary_entries', { user_id: U, logged_at: '2026-12-16T10:00:00.000Z', note: null, removed_at: null });
  db.runSync(`INSERT INTO diary_entries (remote_id, client_id, user_id, logged_at, created_at, updated_at, sync_status, kind, systolic, diastolic, optional_pending) VALUES (?, ?, ?, '2026-12-16T10:00:00.000Z', 'a', ?, 'synced', 'pressure', 128, 82, 'kind,systolic,diastolic')`, [r.data.id, r.data.id, U, r.data.updated_at]);
  return db.getFirstSync('SELECT id FROM diary_entries WHERE remote_id = ?', [r.data.id]).id;
}
const marker = (db, id) => db.getFirstSync('SELECT optional_pending FROM diary_entries WHERE id = ?', [id]).optional_pending;
const crumbs = [];
core.setBreadcrumbLogger((name, props) => crumbs.push({ name, props }));

test('stays while offline or on a failing request, however many syncs', async () => {
  const base = H.makeCloud();
  const db = H.makeDb();
  const id = await waiting(db, base);
  const offline = Object.create(base);
  offline.update = async () => { throw new Error('offline'); };
  const failing = Object.create(base);
  failing.update = async () => ({ data: null, error: { message: 'boom', code: '500' } });
  for (let i = 0; i < 12; i++) { await core.pushPending(db, i % 2 ? offline : failing, U); }
  assert.equal(marker(db, id), 'kind,systolic,diastolic');
  assert.equal(core.getUnsentChanges(db, 'diary_entries', U).length, 1);
});

test('stays when 0 rows came without the account session (RLS also says 0 rows then)', async () => {
  const base = H.makeCloud();
  const db = H.makeDb();
  const id = await waiting(db, base);
  const noSession = Object.create(base);
  noSession.update = async () => ({ data: [], error: null });
  noSession.sessionUserId = async () => null;
  for (let i = 0; i < 12; i++) await core.pushPending(db, noSession, U);
  assert.equal(marker(db, id), 'kind,systolic,diastolic');
});

test('cleared after N confirmed-gone syncs, with one breadcrumb; before N it stays', async () => {
  crumbs.length = 0;
  const base = H.makeCloud();
  const db = H.makeDb();
  const id = await waiting(db, base);
  const gone = Object.create(base);
  gone.update = async () => ({ data: [], error: null });
  gone.sessionUserId = async () => U;
  for (let i = 0; i < 4; i++) await core.pushPending(db, gone, U);
  assert.equal(marker(db, id), 'kind,systolic,diastolic', 'four syncs: still waiting');
  assert.equal(crumbs.length, 0);
  await core.pushPending(db, gone, U);
  assert.equal(marker(db, id), null, 'the fifth drops it');
  assert.equal(core.getUnsentChanges(db, 'diary_entries', U).length, 0);
  assert.equal(crumbs.length, 1);
  assert.equal(crumbs[0].props.table, 'diary_entries');
  assert.equal(JSON.stringify(crumbs[0]).includes('128'), false, 'no health value in the breadcrumb');
});

test('a sync in between that is offline neither counts nor resets', async () => {
  const base = H.makeCloud();
  const db = H.makeDb();
  const id = await waiting(db, base);
  const gone = Object.create(base);
  gone.update = async () => ({ data: [], error: null });
  gone.sessionUserId = async () => U;
  const offline = Object.create(base);
  offline.update = async () => { throw new Error('offline'); };
  for (let i = 0; i < 4; i++) await core.pushPending(db, gone, U);
  for (let i = 0; i < 3; i++) await core.pushPending(db, offline, U);
  assert.equal(marker(db, id), 'kind,systolic,diastolic');
  await core.pushPending(db, gone, U);
  assert.equal(marker(db, id), null);
});

test('a normal re-send still clears the marker at once', async () => {
  const base = H.makeCloud();
  const db = H.makeDb();
  const id = await waiting(db, base);
  await core.pushPending(db, base, U);
  assert.equal(marker(db, id), null);
});
