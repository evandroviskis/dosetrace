'use strict';
// 2026-12-02: every account deletion failed in production ("permission denied for table team_messages")
// because service_role, which delete-user runs as, had only SELECT on tables the function deletes from.
// Every table delete-user deletes from that came from a migration without a service_role DELETE grant
// must get one here.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase/migrations/20261202170000_delete_user_grants.sql'), 'utf8');
for (const t of ['team_messages', 'creator_attributions', 'rc_events']) {
  test(`service_role may delete from ${t} (account deletion)`, () => {
    assert.match(sql, new RegExp(`grant delete on table public\\.${t} to service_role;`));
  });
}
test('no grant to app users', () => {
  assert.doesNotMatch(sql, /to (authenticated|anon|public)\b/);
});
