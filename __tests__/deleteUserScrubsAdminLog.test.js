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
const mig = fs.readdirSync(migDir).sort().map((f) => fs.readFileSync(path.join(migDir, f), 'utf8')).join('\n');
// The live definition is the LAST create or replace of the function across the migrations, in file order.
const defs = [...mig.matchAll(/create or replace function public\.scrub_admin_actions_for_user\(([\s\S]*?)\$\$;/gi)].map((m) => m[0]);

test('migration: scrub function nulls before/after for one user, security definer, service_role only', () => {
  assert.ok(defs.length, 'function missing');
  const body = defs[defs.length - 1];
  assert.match(body, /security definer/i);
  assert.match(body, /set search_path/i);
  assert.match(body, /update public\.admin_actions_log\s+set before = null,\s*after = null,/i);
  assert.match(body, /result = null/i); // delta council 1.3.2: the free-text reason and the result too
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

// Device/production check 2026-12-05 (1.3.2 publication day): deleting a throwaway account that had a premium_grant
// row answered 500 "violates check constraint admin_actions_log_reason_check" — premium_* rows must keep a reason of
// 1..200 characters, so "reason = null" broke the delete for every account the panel ever granted Premium to.
test('scrub keeps the reason check: premium_* rows get a fixed neutral reason, the others null; and it is repeatable', () => {
  const body = defs[defs.length - 1];
  assert.match(body, /reason = case when action like 'premium\\_%' then '[^']{1,200}' else null end/i);
  assert.doesNotMatch(body, /reason = null/i);
  const placeholder = body.match(/then '([^']{1,200})' else null end/i)[1];
  assert.ok(!/[@]/.test(placeholder), 'no personal data in the placeholder');
  assert.match(body, /reason is distinct from \(case when action like 'premium\\_%' then '[^']+' else null end\)/i, 'only rows still holding data are touched');
});
