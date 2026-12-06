'use strict';
// 2026-12-06 (founder "1 a", panel 921f0c3a): Postgres 17.6.1.104 (production) crashes (signal 11, supautils) when a role
// calls a plpgsql function it may not execute; 17.12 only answers "permission denied" (proved by the Website session on the
// official images, docs/achados/2026-12-06-postgres-17.6-supautils-queda.md in website/codigo). Until production runs
// 17.12+, PostgREST's pre-request refuses /rpc/<f> for a function the current role cannot execute, BEFORE the call, and
// then runs the existing device guard dt_pre_request(). It must be SECURITY INVOKER: as definer current_user is the owner.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const MIG = path.join(__dirname, '..', 'supabase/migrations/20261206080000_pre_request_denied_rpc_guard.sql');

test('the guard refuses an rpc the current role cannot execute, before the call, and keeps the device guard', () => {
  const sql = fs.readFileSync(MIG, 'utf8');
  const fn = sql.slice(sql.indexOf('create or replace function public.dt_pre_request_guard()'), sql.indexOf('$$;') + 3);
  assert.match(fn, /security invoker/i);
  assert.doesNotMatch(fn, /security definer/i);
  assert.match(fn, /current_setting\('request\.path', true\)/);
  assert.match(fn, /like 'rpc\/%'/);
  assert.match(fn, /not has_function_privilege\(current_user, p\.oid, 'execute'\)/);
  assert.match(fn, /errcode = '42501'/);
  assert.ok(fn.indexOf("errcode = '42501'") < fn.indexOf('perform public.dt_pre_request()'), 'refuse first, then the device guard');
  assert.match(sql, /grant execute on function public\.dt_pre_request_guard\(\) to anon, authenticated, service_role/);
  assert.doesNotMatch(sql, /revoke [^;]*dt_pre_request_guard/i, 'every request role must be able to run the guard itself');
  assert.match(sql, /alter role authenticator set pgrst\.db_pre_request to 'public\.dt_pre_request_guard'/);
  assert.match(sql, /notify pgrst, 'reload config'/);
});
