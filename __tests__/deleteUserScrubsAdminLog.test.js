// Founder panel 229 (ed079067) A, 2026-12-05: after an account is deleted, the admin panel's action log keeps the
// action (who, when, what) but drops the before/after copies of the person's data (council 1.3.2, backend).
// service_role only has SELECT on admin_actions_log, so a security-definer function does the scrub and
// delete-user calls it before the auth user goes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const fn = fs.readFileSync(path.join(root, 'supabase/functions/delete-user/index.ts'), 'utf8');
const migDir = path.join(root, 'supabase/migrations');
const mig = fs.readdirSync(migDir).map((f) => fs.readFileSync(path.join(migDir, f), 'utf8')).join('\n');

test('migration: scrub function nulls before/after for one user, security definer, service_role only', () => {
  const m = mig.match(/create or replace function public\.scrub_admin_actions_for_user\(([\s\S]*?)\$\$;/i);
  assert.ok(m, 'function missing');
  const body = m[0];
  assert.match(body, /security definer/i);
  assert.match(body, /set search_path/i);
  assert.match(body, /update public\.admin_actions_log\s+set before = null,\s*after = null,\s*reason = null,\s*result = null/i); // delta council 1.3.2: the free-text reason and the result too
  assert.match(body, /before is not null or after is not null or reason is not null or result is not null/i);
  assert.match(body, /where user_id = /i);
  assert.doesNotMatch(body, /delete from public\.admin_actions_log/i, 'the action itself stays');
  assert.match(mig, /revoke all on function public\.scrub_admin_actions_for_user\(uuid\) from public, anon, authenticated/i);
  assert.match(mig, /grant execute on function public\.scrub_admin_actions_for_user\(uuid\) to service_role/i);
});

test('delete-user calls the scrub before deleting the auth user, and fails closed on a real error', () => {
  const call = fn.indexOf("rpc('scrub_admin_actions_for_user'");
  const authDelete = fn.indexOf('auth.admin.deleteUser(user.id)');
  assert.ok(call > 0, 'scrub call missing');
  assert.ok(call < authDelete, 'scrub must run before the auth user is deleted');
  const after = fn.slice(call, call + 900);
  assert.match(after, /status: 500/);
});
