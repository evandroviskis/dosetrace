'use strict';
// Delta council 1.3.2, backend engineer (2026-12-05, docs/review/council-1.3.2/delta-2026-12-05-backend-engineer.md):
// (1) an offline or forced sign-out left the push token row (removal was best effort and its error unread), so the
//     server would keep sending the account's reminders to a phone with nobody signed in (SR-16, privacy policy);
// (2) verify_jwt=false lived only on the deployed function: a plain redeploy turned it on, the cron call (no auth
//     header) was refused, and report_reminder_plan still answered covering=true, so phones dropped the AD-87 A
//     fallback while nothing was sent (SR-17);
// plus: delete-user names the two new tables, the sent-keys read is split like the others, plans read in order,
// the Expo call has a timeout, and the plan table has no direct insert/update path.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const PF = require('../lib/pushForget.js');

function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: async (k) => (m.has(k) ? m.get(k) : null), setItem: async (k, v) => { m.set(k, v); }, removeItem: async (k) => { m.delete(k); }, m };
}

test('SR-16 (1): a removal that fails offline remembers the token on the phone, outside the account keys', async () => {
  const storage = memStorage();
  const ok = await PF.removeToken({ token: 'ExponentPushToken[a]', storage, del: async () => ({ error: { message: 'Network request failed' } }) });
  assert.equal(ok, false);
  assert.deepEqual(JSON.parse(await storage.getItem(PF.FORGET_KEY)), ['ExponentPushToken[a]']);
  const thrown = await PF.removeToken({ token: 'ExponentPushToken[b]', storage, del: async () => { throw new Error('offline'); } });
  assert.equal(thrown, false);
  assert.deepEqual(JSON.parse(await storage.getItem(PF.FORGET_KEY)), ['ExponentPushToken[a]', 'ExponentPushToken[b]']);
  const { ACCOUNT_KEYS } = require('../lib/accountKeys');
  assert.ok(!ACCOUNT_KEYS.includes(PF.FORGET_KEY), 'it must survive the sign-out wipe');
});

test('SR-16 (1): a removal that works remembers nothing; no token known → nothing to do', async () => {
  const storage = memStorage();
  assert.equal(await PF.removeToken({ token: 'T', storage, del: async () => ({ error: null }) }), true);
  assert.equal(await storage.getItem(PF.FORGET_KEY), null);
  assert.equal(await PF.removeToken({ token: null, storage, del: async () => { throw new Error('never'); } }), true);
});

test('SR-16 (1): the next start forgets the remembered tokens on the server and keeps only the ones that failed again', async () => {
  const storage = memStorage({ [PF.FORGET_KEY]: JSON.stringify(['A', 'B']) });
  const calls = [];
  await PF.flushForget({ storage, rpc: async (name, args) => { calls.push([name, args.p_token]); return args.p_token === 'A' ? { error: null } : { error: { message: 'offline' } }; } });
  assert.deepEqual(calls, [['forget_push_token', 'A'], ['forget_push_token', 'B']]);
  assert.deepEqual(JSON.parse(await storage.getItem(PF.FORGET_KEY)), ['B']);
  await PF.flushForget({ storage, rpc: async () => ({ error: null }) });
  assert.equal(await storage.getItem(PF.FORGET_KEY), null);
  // At most a few kept (a phone never piles them up).
  const s2 = memStorage();
  for (let i = 0; i < 9; i++) await PF.removeToken({ token: 'T' + i, storage: s2, del: async () => ({ error: { message: 'x' } }) });
  assert.ok(JSON.parse(await s2.getItem(PF.FORGET_KEY)).length <= PF.MAX_KEPT);
});

test('SR-16 (1): the app wires it — removePushToken reads the cached token when offline and goes through removeToken; registerPushToken flushes first and forgets the token for other accounts', () => {
  const n = read('lib/notifications.js');
  const rem = n.slice(n.indexOf('export async function removePushToken'), n.indexOf('// ── SERVER-SENT iPHONE REMINDERS'));
  assert.match(rem, /pushTokenOnPhone\(\)/);
  assert.match(rem, /removeToken\(/);
  const reg = n.slice(n.indexOf('export async function registerPushToken'), n.indexOf('export async function removePushToken'));
  assert.ok(reg.indexOf('flushPushForget()') > -1 && reg.indexOf('flushPushForget()') < reg.indexOf('getPermissionsAsync'), 'flushed before any early return');
  assert.match(n, /export async function flushPushForget[\s\S]*?flushForget\(/);
  assert.match(read('App.js'), /initNotifications\(\);[\s\S]{0,200}flushPushForget\(\);/);
  assert.match(reg, /rpc\('forget_push_token'/);
});

const MIG = 'supabase/migrations/20261205230000_server_reminders_hardening.sql';
test('SR-16 / SR-17 / SR-20: the hardening migration — forget_push_token, covering only while the sender runs, no direct plan writes', () => {
  const sql = read(MIG);
  assert.match(sql, /create or replace function public\.forget_push_token\(p_token text\)/);
  assert.match(sql, /security definer/);
  assert.match(sql, /delete from public\.push_tokens where expo_token = p_token and \(auth\.uid\(\) is null or user_id <> auth\.uid\(\)\)/);
  assert.match(sql, /grant execute on function public\.forget_push_token\(text\) to anon, authenticated/);
  assert.match(sql, /create or replace function public\.report_reminder_plan\(p jsonb\)/);
  assert.match(sql, /send_reminder_runs where ran_at > now\(\) - interval '5 minutes'/);
  assert.match(sql, /drop policy if exists "own plan insert"/);
  assert.match(sql, /drop policy if exists "own plan update"/);
});

test('SR-17 (2): verify_jwt off is pinned in the repo for every function the cron or the site calls without a user', () => {
  const cfg = read('supabase/config.toml');
  for (const fn of ['send-reminders', 'wake-refresh', 'health-probe', 'version-notice']) {
    assert.match(cfg, new RegExp(`\\[functions\\.${fn}\\]\\s*\\nverify_jwt = false`), fn);
  }
});

test('sender: sent keys read in chunks, plans read oldest first, the Expo call has a timeout', () => {
  const idx = read('supabase/functions/send-reminders/index.ts');
  assert.match(idx, /readIn\(admin, 'notification_sends', 'user_id, dedupe_key'/);
  assert.match(idx, /\.order\('min_until', \{ ascending: true \}\)\.limit\(2000\)/);
  assert.match(idx, /signal: AbortSignal\.timeout\(/);
});

test('DV-011: delete-user names reminder_device_plans and notification_sends (they cascade too)', () => {
  const src = read('supabase/functions/delete-user/index.ts');
  const list = src.slice(src.indexOf('const userDataTables'), src.indexOf('];', src.indexOf('const userDataTables')));
  assert.ok(list.indexOf("'reminder_device_plans'") > -1 && list.indexOf("'reminder_device_plans'") < list.indexOf("'push_tokens'"));
  assert.ok(list.indexOf("'notification_sends'") > -1);
});

// Delta council 1.3.2, senior engineer (Gate B second pass of c86739a4, 2026-12-05).
test('forget: a token remembered while a flush runs is kept (the list is read again before it is written)', async () => {
  const storage = memStorage({ [PF.FORGET_KEY]: JSON.stringify(['A']) });
  await PF.flushForget({ storage, rpc: async () => { await PF.removeToken({ token: 'NEW', storage, del: async () => ({ error: { message: 'offline' } }) }); return { error: null }; } });
  assert.deepEqual(JSON.parse(await storage.getItem(PF.FORGET_KEY)), ['NEW']);
});

test('forget: one flush at a time, and registerPushToken waits for it before writing (a signed-out forget can never land after the new account\'s row)', () => {
  const n = read('lib/notifications.js');
  const fl = n.slice(n.indexOf('export async function flushPushForget'), n.indexOf('export async function registerPushToken'));
  assert.match(fl, /if \(_forgetFlight\) return _forgetFlight;/);
  const reg = n.slice(n.indexOf('export async function registerPushToken'), n.indexOf('export async function removePushToken'));
  assert.ok(reg.indexOf('await flushPushForget()') > -1 && reg.indexOf('await flushPushForget()') < reg.indexOf("from('push_tokens').upsert"));
});

test('SR-2 / R2: plan reports go one at a time in call order, so the latest plan is the one the server keeps', () => {
  const n = read('lib/notifications.js');
  assert.match(n, /let _reportChain = Promise\.resolve\(\);/);
  assert.match(n, /function reportPlan\(bounds, cutMs\) \{\s*_reportChain = _reportChain\.then\(\(\) => reportPlanNow\(bounds, cutMs\)\)/);
});

// Delta council 1.3.2, QA (2026-12-05): SR-24 must be testable on the test account alone. A list of test
// accounts in app_flags gets real pushes while the switch stays in dry run for everyone else, and their phones
// see "covered"; the flag row is read with select('*') so the sender never turns itself off before the column exists.
test('SR-24: test accounts get real pushes in dry run, everyone else is only counted', () => {
  const sql = read(MIG);
  assert.match(sql, /alter table public\.app_flags add column if not exists test_users uuid\[\] not null default '\{\}'/);
  assert.match(sql, /\(not coalesce\(f\.dry_run, true\) or uid = any\(coalesce\(f\.test_users, '\{\}'::uuid\[\]\)\)\)/);
  const idx = read('supabase/functions/send-reminders/index.ts');
  assert.match(idx, /from\('app_flags'\)\.select\('\*'\)/);
  assert.match(idx, /const testUsers = new Set<string>\(Array\.isArray\(flag\.test_users\) \? flag\.test_users : \[\]\);/);
  assert.match(idx, /if \(dry\) \{\s*if \(!testUsers\.size\) return json\(\{ ok: true, dry, \.\.\.counts \}\);/);
  assert.match(idx, /work\.filter\(\(w\) => testUsers\.has\(w\.device\.user_id\)\)/);
});
