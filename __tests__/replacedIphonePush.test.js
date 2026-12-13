'use strict';
// One active device, iPhone part of OD-16 (founder 2026-12-12, panel 4a360586 "A"): at the takeover the
// server sends ONE silent push to the replaced iPhone before its token is removed; the iPhone wakes in
// the background, asks the server, stores the verdict and cancels every scheduled reminder.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { read } = require('./helpers/extractFn');

const planUrl = pathToFileURL(path.join(__dirname, '../supabase/functions/device-replaced-push/plan.js')).href;
const W = require('../lib/replacedWake');

test('server message builder: iOS only, silent, data only, one per token, nothing private', async () => {
  const P = await import(planUrl);
  assert.equal(P.REPLACED_TYPE, 'device_replaced');
  const out = P.replacedMessages([
    { expo_token: 'ExponentPushToken[a]', platform: 'ios' },
    { expo_token: 'ExponentPushToken[a]', platform: 'ios' },
    { expo_token: 'ExponentPushToken[b]', platform: 'android' },
    { expo_token: '', platform: 'ios' },
    null,
  ]);
  assert.equal(out.length, 1);
  assert.deepEqual(out[0], { to: 'ExponentPushToken[a]', data: { type: 'device_replaced' }, priority: 'high', _contentAvailable: true });
  for (const k of ['title', 'body', 'sound', 'badge', 'subtitle']) assert.ok(!(k in out[0]), k);
  assert.deepEqual(P.replacedMessages(null), []);
});

test('server: only fresh queue rows are sent; dead tokens are named', async () => {
  const P = await import(planUrl);
  const now = Date.UTC(2026, 11, 12, 12);
  assert.equal(P.MAX_AGE_MS, 10 * 60e3);
  assert.equal(P.isFresh(now - 60e3, now), true);
  assert.equal(P.isFresh(now - 11 * 60e3, now), false);
  assert.equal(P.isFresh(NaN, now), false);
  const slice = [{ to: 'x' }, { to: 'y' }];
  assert.deepEqual(P.deadTokens(slice, [{ status: 'ok' }, { status: 'error', details: { error: 'DeviceNotRegistered' } }]), ['y']);
});

test('migration: queue filled by a delete trigger only at a takeover, before the token goes; not applied', () => {
  const f = fs.readdirSync(path.join(__dirname, '../supabase/migrations')).find((x) => /device_replaced_push/.test(x));
  assert.ok(f, 'a new migration file');
  const sql = read('supabase/migrations/' + f);
  assert.match(sql, /STATUS: NOT APPLIED/);
  assert.match(sql, /create table if not exists public\.replaced_push_queue/);
  assert.match(sql, /alter table public\.replaced_push_queue enable row level security/);
  assert.match(sql, /before delete on public\.push_tokens/i);
  assert.match(sql, /dt\.in_claim/);
  assert.match(sql, /replaced_at = now\(\)/, 'only the device the takeover just replaced');
  assert.match(sql, /old\.platform is distinct from 'ios'/);
  assert.match(sql, /net\.http_post/);
  assert.match(sql, /exception\s+when others then/i, 'a push problem never fails the takeover');
  assert.match(sql, /drop trigger if exists/i, 're-runnable');
  assert.doesNotMatch(sql, /Authorization|Bearer|vault/i, 'no secret');
  assert.doesNotMatch(sql, /create or replace function public\.claim_device/i, 'the takeover function is untouched');
});

test('edge function: reads and clears the queue, builds the messages, no secret, verify_jwt off', () => {
  const fn = read('supabase/functions/device-replaced-push/index.ts');
  assert.match(fn, /replaced_push_queue/);
  assert.match(fn, /replacedMessages\(/);
  assert.match(fn, /\.delete\(\)/);
  assert.doesNotMatch(fn, /console\.log\(.*token/i);
  assert.match(read('supabase/config.toml'), /\[functions\.device-replaced-push\]\s*\nverify_jwt = false/);
});

test('payload matcher: only the replaced type, in every shape iOS/Expo delivers it', () => {
  assert.equal(W.isReplacedPush({ type: 'device_replaced' }), true);
  assert.equal(W.isReplacedPush({ data: { type: 'device_replaced' } }), true);
  assert.equal(W.isReplacedPush({ notification: { request: { content: { data: { type: 'device_replaced' } } } } }), true);
  assert.equal(W.isReplacedPush({ body: JSON.stringify({ type: 'device_replaced' }) }), true);
  assert.equal(W.isReplacedPush({ data: { dataString: JSON.stringify({ type: 'device_replaced' }) } }), true);
  assert.equal(W.isReplacedPush({ data: { type: 'refresh_wake' } }), false);
  assert.equal(W.isReplacedPush({ actionIdentifier: 'MARK_TAKEN', data: { type: 'device_replaced' } }), false);
  assert.equal(W.isReplacedPush(null), false);
  assert.equal(W.isReplacedPush('device_replaced'), false);
});

function deps(over = {}) {
  const log = [];
  return {
    log,
    d: {
      isWipePending: async () => null,
      ensureDb: () => true,
      deviceCheck: async () => { log.push('check'); return 'replaced'; },
      cancelAll: async () => { log.push('cancel'); },
      ...over,
    },
  };
}

test('handler: another type is ignored, nothing runs', async () => {
  const { d, log } = deps();
  assert.equal(await W.runReplacedWake({ data: { type: 'refresh_wake' } }, d), 'ignored');
  assert.deepEqual(log, []);
});

test('handler: replaced → the shared verdict path ran, then every scheduled reminder cancelled', async () => {
  const { d, log } = deps();
  assert.equal(await W.runReplacedWake({ data: { type: 'device_replaced' } }, d), 'replaced');
  assert.deepEqual(log, ['check', 'cancel']);
});

test('handler: still active / unknown / failing check → nothing cancelled, nothing scheduled', async () => {
  for (const v of ['active', 'unknown']) {
    const { d, log } = deps({ deviceCheck: async () => { log.push('check'); return v; } });
    assert.equal(await W.runReplacedWake({ type: 'device_replaced' }, d), 'kept');
    assert.deepEqual(log, ['check']);
  }
  const { d, log } = deps({ deviceCheck: async () => { throw new Error('offline'); } });
  assert.equal(await W.runReplacedWake({ type: 'device_replaced' }, d), 'kept');
  assert.deepEqual(log, []);
});

test('handler: a pending wipe or a closed database does nothing; a failing cancel never throws', async () => {
  let a = deps({ isWipePending: async () => '1' });
  assert.equal(await W.runReplacedWake({ type: 'device_replaced' }, a.d), 'wipe_pending');
  assert.deepEqual(a.log, []);
  a = deps({ ensureDb: () => false });
  assert.equal(await W.runReplacedWake({ type: 'device_replaced' }, a.d), 'db_closed');
  assert.deepEqual(a.log, []);
  a = deps({ cancelAll: async () => { throw new Error('x'); } });
  assert.equal(await W.runReplacedWake({ type: 'device_replaced' }, a.d), 'replaced');
});

test('wiring: iOS task at module scope, shared verdict path, never signs out / pulls / awaits supabase', () => {
  const t = read('lib/replacedWakeTask.js');
  assert.match(t, /Platform\.OS !== 'ios'/);
  assert.match(t, /defineTask\(/);
  assert.match(t, /registerTaskAsync\(/);
  assert.match(t, /backgroundDeviceCheck\(\)/, 'the same device path as the Android background refresh');
  assert.match(t, /cancelAllScheduledNotificationsAsync/);
  for (const bad of [/signOut/, /supabase\./, /requestSync|pullAll|syncNow/, /onAuthStateChange/]) assert.doesNotMatch(t, bad);
  const idx = read('index.js');
  assert.match(idx, /defineReplacedWakeTask\(\)/);
  assert.ok(idx.indexOf('defineReplacedWakeTask()') < idx.indexOf("import App from './App'"), 'defined before the app mounts');
});

test('config: the iPhone declares remote-notification, and only that background mode', () => {
  const cfg = JSON.parse(read('app.json')).expo;
  const entry = cfg.plugins.find((p) => Array.isArray(p) && p[0] === 'expo-notifications');
  assert.equal(entry[1].enableBackgroundRemoteNotifications, true);
  // task-manager's auto plugin adds fetch; the strip plugin removes only that one.
  const plist = { UIBackgroundModes: ['fetch', 'remote-notification'] };
  const src = read('plugins/withoutIosBackgroundFetch.js');
  assert.match(src, /filter\(\(m\) => m !== 'fetch'\)/);
  assert.deepEqual(plist.UIBackgroundModes.filter((m) => m !== 'fetch'), ['remote-notification']);
});
