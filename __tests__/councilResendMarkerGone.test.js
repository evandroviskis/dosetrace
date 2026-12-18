'use strict';
// Council 1.3.3 BLOCK: a re-send marker of a row the cloud no longer has is NEVER dropped (the row would stay
// "synced" without a cloud copy and the sign-out wipe would delete it for good). Cloud row gone under the same
// session (read before AND after the update) → the row becomes pending, keeps its marker, and pushRow's per-table
// rule re-inserts it. Offline / failing / no session: nothing changes. A normal re-send still clears at once.
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers/syncHarness');
const core = require('../lib/syncCore');

const U = 'user-1';
const MARK = 'kind,systolic,diastolic';
async function waiting(db, base) {
  await core.pullChanges(db, base, U); // the late table is read on this phone (else its rows are not pushed yet)
  const r = await base.insert('diary_entries', { user_id: U, logged_at: '2026-12-16T10:00:00.000Z', note: null, removed_at: null });
  db.runSync(`INSERT INTO diary_entries (remote_id, client_id, user_id, logged_at, created_at, updated_at, sync_status, kind, systolic, diastolic, optional_pending) VALUES (?, ?, ?, '2026-12-16T10:00:00.000Z', 'a', ?, 'synced', 'pressure', 128, 82, '${MARK}')`, [r.data.id, r.data.id, U, r.data.updated_at]);
  return { id: db.getFirstSync('SELECT id FROM diary_entries WHERE remote_id = ?', [r.data.id]).id, remote: r.data.id };
}
const row = (db, id) => db.getFirstSync('SELECT optional_pending, sync_status FROM diary_entries WHERE id = ?', [id]);

test('stays while offline or on a failing request, however many syncs', async () => {
  const base = H.makeCloud();
  const db = H.makeDb();
  const { id } = await waiting(db, base);
  const offline = Object.create(base);
  offline.update = async () => { throw new Error('offline'); };
  const failing = Object.create(base);
  failing.update = async () => ({ data: null, error: { message: 'boom', code: '500' } });
  for (let i = 0; i < 12; i++) { await core.pushPending(db, i % 2 ? offline : failing, U); }
  assert.equal(row(db, id).optional_pending, MARK);
  assert.equal(row(db, id).sync_status, 'synced');
  assert.equal(core.getUnsentChanges(db, 'diary_entries', U).length, 1);
});

test('0 rows without the account session (RLS also says 0 rows then): nothing changes', async () => {
  const base = H.makeCloud();
  const db = H.makeDb();
  const { id } = await waiting(db, base);
  const noSession = Object.create(base);
  noSession.update = async () => ({ data: [], error: null });
  noSession.sessionUserId = async () => null;
  for (let i = 0; i < 12; i++) await core.pushPending(db, noSession, U);
  assert.deepEqual(row(db, id), { optional_pending: MARK, sync_status: 'synced' });
});

test('a session that is only there AFTER the update proves nothing: nothing changes', async () => {
  const base = H.makeCloud();
  const db = H.makeDb();
  const { id } = await waiting(db, base);
  let calls = 0;
  const flaky = Object.create(base);
  flaky.update = async () => ({ data: [], error: null });
  flaky.sessionUserId = async () => (++calls % 2 === 1 ? null : U); // before: none, after: ok
  await core.pushPending(db, flaky, U);
  assert.equal(row(db, id).sync_status, 'synced');
  assert.equal(row(db, id).optional_pending, MARK);
});

test('after the cloud lost the row, the next push re-inserts it with the same values (BP 128/82), never wiped', async () => {
  const base = H.makeCloud();
  const db = H.makeDb();
  const { id, remote } = await waiting(db, base);
  await base.delete('diary_entries', remote);
  const sess = Object.create(base);
  sess.sessionUserId = async () => U;
  // Many syncs: at no point may the row look "synced" with no cloud copy and nothing unsent.
  for (let i = 0; i < 7; i++) {
    await core.pushPending(db, sess, U);
    const r = row(db, id);
    assert.ok(r.sync_status === 'pending' || base.rows('diary_entries', U).length === 1, `sync ${i}: not lost`);
    assert.ok(core.getUnsentChanges(db, 'diary_entries', U).length >= 1 || base.rows('diary_entries', U).length === 1);
  }
  const rows = base.rows('diary_entries', U);
  assert.equal(rows.length, 1, 're-inserted exactly once');
  assert.equal(rows[0].systolic, 128);
  assert.equal(rows[0].diastolic, 82);
  assert.equal(row(db, id).sync_status, 'synced');
});

test('sign-out guard: the row whose cloud copy is gone counts as unsent', async () => {
  const base = H.makeCloud();
  const db = H.makeDb();
  const { id, remote } = await waiting(db, base);
  await base.delete('diary_entries', remote);
  const sess = Object.create(base);
  sess.sessionUserId = async () => U;
  const dead = Object.create(sess);
  dead.insert = async () => ({ data: null, error: { message: 'offline' } }); // the re-insert cannot happen yet
  await core.pushPending(db, dead, U);
  assert.equal(row(db, id).sync_status, 'pending');
  assert.ok(core.getUnsentChanges(db, 'diary_entries', U).length >= 1, 'the wipe guard sees it');
});

test('a normal re-send still clears the marker at once', async () => {
  const base = H.makeCloud();
  const db = H.makeDb();
  const { id } = await waiting(db, base);
  await core.pushPending(db, base, U);
  assert.equal(row(db, id).optional_pending, null);
});
