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

test('a session that is only there AFTER the update proves nothing: nothing changes (before-check)', async () => {
  const base = H.makeCloud();
  const db = H.makeDb();
  const { id } = await waiting(db, base);
  const flaky = Object.create(base);
  flaky.update = async () => ({ data: [], error: null });
  let phase = 0; // the session reads: none before the update, the account after it
  const origUpdate = flaky.update;
  flaky.update = async (...a) => { const r = await origUpdate(...a); phase = 1; return r; };
  flaky.sessionUserId = async () => (phase === 0 ? null : U);
  for (let i = 0; i < 3; i++) { phase = 0; await core.pushPending(db, flaky, U); }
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

test('a protocol marker row whose cloud copy is gone stays active (never revived into Recently deleted) and counts as unsent', async () => {
  const base = H.makeCloud();
  const db = H.makeDb();
  const sess = Object.create(base);
  sess.sessionUserId = async () => U;
  const r = await base.insert('protocols', { user_id: U, name: 'P', active: true });
  db.runSync("INSERT INTO protocols (remote_id, client_id, user_id, name, active, created_at, updated_at, sync_status, optional_pending) VALUES (?, ?, ?, 'P', 1, 'a', ?, 'synced', 'ended_at')", [r.data.id, r.data.id, U, r.data.updated_at]);
  const pid = db.getFirstSync('SELECT id FROM protocols WHERE remote_id = ?', [r.data.id]).id;
  db.runSync("UPDATE protocols SET ended_at = '2026-12-01' WHERE id = ?", [pid]);
  await base.delete('protocols', r.data.id);
  for (let i = 0; i < 5; i++) await core.pushPending(db, sess, U);
  const p = db.getFirstSync('SELECT sync_status, deleted_at, active, optional_pending FROM protocols WHERE id = ?', [pid]);
  assert.ok(p, 'row kept');
  assert.equal(p.sync_status, 'synced');
  assert.equal(p.deleted_at, null);
  assert.equal(p.optional_pending, 'ended_at');
  assert.ok(core.getUnsentChanges(db, 'protocols', U).length >= 1, 'counts as unsent');
});

test('a dose_logs marker row (cloud copy gone, no local parent) stays and counts as unsent', async () => {
  const base = H.makeCloud();
  const db = H.makeDb();
  const sess = Object.create(base);
  sess.sessionUserId = async () => U;
  const r = await base.insert('dose_logs', { user_id: U, logged_at: '2026-12-16T10:00:00.000Z' });
  db.runSync("INSERT INTO dose_logs (remote_id, client_id, user_id, logged_at, updated_at, sync_status, optional_pending) VALUES (?, ?, ?, '2026-12-16T10:00:00.000Z', ?, 'synced', 'outcome_by_person')", [r.data.id, r.data.id, U, r.data.updated_at]);
  const lid = db.getFirstSync('SELECT id FROM dose_logs WHERE remote_id = ?', [r.data.id]).id;
  db.runSync("UPDATE dose_logs SET outcome_by_person = 1 WHERE id = ?", [lid]);
  await base.delete('dose_logs', r.data.id);
  for (let i = 0; i < 5; i++) await core.pushPending(db, sess, U);
  const l = db.getFirstSync('SELECT sync_status, optional_pending FROM dose_logs WHERE id = ?', [lid]);
  assert.ok(l, 'row kept locally');
  assert.equal(l.sync_status, 'synced');
  assert.equal(l.optional_pending, 'outcome_by_person');
  assert.ok(core.getUnsentChanges(db, 'dose_logs', U).length >= 1);
});
