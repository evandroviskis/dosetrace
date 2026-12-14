'use strict';
// A cloud row can arrive with active = true AND deleted_at set (the pull applies both as they are).
// deleted_at wins: that protocol is deleted — never on the Protocolos list / hub, Today, reminders,
// history (rings, report, curve), the Dose log or the free-plan count; it is in Recently deleted.
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeDb } = require('./helpers/syncHarness');
const E = require('../lib/protocolEnd');

function seed(db) {
  const rows = [['LIVE', 1, null], ['GHOST', 1, '2026-12-01T00:00:00Z'], ['GONE', 0, '2026-12-01T00:00:00Z']];
  for (const [name, active, deleted] of rows) {
    db.runSync(`INSERT INTO protocols (user_id, name, type, active, deleted_at, created_at, updated_at, sync_status) VALUES ('u1', ?, 'recon', ?, ?, '2026-09-01T00:00:00Z', '2026-12-01T00:00:00Z', 'synced')`, [name, active, deleted]);
    const pid = db.getFirstSync('SELECT id FROM protocols WHERE name = ?', [name]).id;
    db.runSync(`INSERT INTO dose_logs (user_id, protocol_id, outcome, logged_at, sync_status) VALUES ('u1', ?, 'Taken', '2026-12-02T08:00:00Z', 'synced')`, [pid]);
  }
}
const names = (db, sql, params) => db.getAllSync(sql, ['u1', ...(params || [])]).map((r) => r.name).sort();

test('active + deleted_at: not in the active list, history or Dose log', () => {
  const db = makeDb(); seed(db);
  assert.deepEqual(names(db, E.SQL_ACTIVE), ['LIVE']);
  assert.deepEqual(names(db, E.SQL_HISTORY), ['LIVE']);
  const logs = db.getAllSync(E.SQL_ALL_LOGS, ['u1']).map((r) => r.protocol_name);
  assert.deepEqual(logs, ['LIVE']);
});

test('active + deleted_at: listed in Recently deleted (so it can be restored)', () => {
  const db = makeDb(); seed(db);
  const q = E.recentlyDeletedQuery('2026-12-05T00:00:00Z');
  assert.deepEqual(names(db, q.sql, q.params), ['GHOST', 'GONE']);
  const q7 = E.recentlyDeletedQuery('2026-12-05T00:00:00Z', { paused: false });
  assert.deepEqual(names(db, q7.sql, q7.params), ['GHOST', 'GONE']);
});
