'use strict';
// One active device, iPhone part of OD-16 (founder 2026-12-12, panel 4a360586 "A"): at the takeover the
// server sends ONE silent push to the replaced iPhone before its token is removed; the iPhone wakes in
// the background, asks the server, stores the verdict and cancels every scheduled reminder.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { read } = require('./helpers/extractFn');

const planUrl = pathToFileURL(path.join(__dirname, '../supabase/functions/device-replaced-push/plan.js')).href;
const W = require('../lib/replacedWake');

test('server message builder: iOS only, silent, data only, one per token, nothing private, priority normal (F2)', async () => {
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
  // Apple wants priority 5 ('normal') for a content-available-only push; only the documented Expo field
  // _contentAvailable is sent (the same as wake-refresh), never a second spelling beside it.
  assert.deepEqual(out[0], { to: 'ExponentPushToken[a]', data: { type: 'device_replaced' }, priority: 'normal', _contentAvailable: true });
  assert.equal('contentAvailable' in out[0], false);
  for (const k of ['title', 'body', 'sound', 'badge', 'subtitle', 'channelId']) assert.ok(!(k in out[0]), k);
  assert.deepEqual(P.replacedMessages(null), []);
});

test('server: only fresh queue rows are sent; Expo tickets are summed by error name, never by token (F3)', async () => {
  const P = await import(planUrl);
  const now = Date.UTC(2026, 11, 12, 12);
  assert.equal(P.MAX_AGE_MS, 10 * 60e3);
  assert.equal(P.isFresh(now - 60e3, now), true);
  assert.equal(P.isFresh(now - 11 * 60e3, now), false);
  assert.equal(P.isFresh(NaN, now), false);
  assert.equal(P.deadTokens, undefined, 'the dead-token list had no caller: removed');
  const sum = P.summarizeTickets([
    { status: 'ok', id: 'receipt-id-1' },
    { status: 'error', message: 'ExponentPushToken[secret] is not registered', details: { error: 'DeviceNotRegistered' } },
    { status: 'error', details: { error: 'DeviceNotRegistered' } },
    { status: 'error', details: { error: 'MessageRateExceeded' } },
    { status: 'error' },
    null,
  ]);
  assert.deepEqual(sum, { ok: 1, errors: { DeviceNotRegistered: 2, MessageRateExceeded: 1, unknown: 2 } });
  assert.doesNotMatch(JSON.stringify(sum), /ExponentPushToken|receipt-id/);
  assert.deepEqual(P.summarizeTickets(undefined), { ok: 0, errors: {} });
  assert.deepEqual(P.summarizeTickets([{ status: 'error', details: { error: 'x'.repeat(200) + '[token]' } }]).errors, { ['x'.repeat(40)]: 1 });
});

test('migration: queue filled by a delete trigger only at a takeover, before the token goes; applied 2026-12-19', () => {
  const f = fs.readdirSync(path.join(__dirname, '../supabase/migrations')).find((x) => /device_replaced_push/.test(x));
  assert.ok(f, 'a new migration file');
  const sql = read('supabase/migrations/' + f);
  assert.match(sql, /STATUS: APPLIED 2026-12-19/);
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

test('edge function: reads and clears the queue, builds the messages, logs counts only, answers an empty 204, verify_jwt off', () => {
  const fn = read('supabase/functions/device-replaced-push/index.ts');
  assert.match(fn, /replaced_push_queue/);
  assert.match(fn, /replacedMessages\(/);
  assert.match(fn, /\.delete\(\)/);
  assert.match(fn, /summarizeTickets\(/, 'the log groups the tickets by Expo error name');
  assert.doesNotMatch(fn, /deadTokens/, 'the unused dead-token list is gone');
  assert.doesNotMatch(fn, /console\.(log|error)\([^)]*(expo_token|\.to\b|msgs\b)/i, 'no token in a log');
  assert.doesNotMatch(fn, /const json = |json\(\{/, 'nothing about the queue is returned');
  assert.match(fn, /new Response\(null, \{ status: 204 \}\)/);
  assert.match(fn, /new Response\(null, \{ status: 500 \}\)/);
  assert.match(read('supabase/config.toml'), /\[functions\.device-replaced-push\]\s*\nverify_jwt = false/);
  assert.match(read('supabase/config.toml'), /device-replaced-push[\s\S]{0,200}(confirm|deploy)/i, 'config.toml reminds to confirm verify_jwt=false at deploy');
});

// What iOS hands to the task for Expo's push {to, data: {type}, contentAvailable}: the exact shape built by
// node_modules/expo-notifications/ios/.../BackgroundEventTransformer.swift (body = Expo's data, dataString = its JSON,
// notification = aps.alert or null, aps kept).
const IOS_TASK_PAYLOAD = { data: { body: { type: 'device_replaced' }, dataString: '{"type":"device_replaced"}' }, notification: null, aps: { 'content-available': 1 } };

test('payload matcher: the exact iOS background payload shape (BackgroundEventTransformer.swift) is the replaced push', () => {
  const swift = read('node_modules/expo-notifications/ios/ExpoNotifications/Notifications/Background/BackgroundEventTransformer.swift');
  assert.match(swift, /"data": payload\.filter \{ \$0\.key as\? String != "aps" \}/, 'the shape this test mirrors is still the one the module builds');
  assert.match(swift, /data\["dataString"\] = jsonData/);
  assert.equal(W.isReplacedPush(IOS_TASK_PAYLOAD), true);
  // either half alone is enough, and a body that is only a JSON string works too
  assert.equal(W.isReplacedPush({ data: { dataString: '{"type":"device_replaced"}' }, notification: null }), true);
  assert.equal(W.isReplacedPush({ data: { body: { type: 'device_replaced' } }, notification: null }), true);
  assert.equal(W.isReplacedPush({ data: { body: '{"type":"device_replaced"}' } }), true);
});

test('payload matcher: only the replaced type; other pushes, taps and buttons never count', () => {
  assert.equal(W.isReplacedPush({ type: 'device_replaced' }), true);
  assert.equal(W.isReplacedPush({ data: { type: 'device_replaced' } }), true);
  assert.equal(W.isReplacedPush({ notification: { request: { content: { data: { type: 'device_replaced' } } } } }), true);
  assert.equal(W.isReplacedPush({ body: JSON.stringify({ type: 'device_replaced' }) }), true);
  assert.equal(W.isReplacedPush({ data: { body: { type: 'refresh_wake' }, dataString: '{"type":"refresh_wake"}' }, notification: null, aps: { 'content-available': 1 } }), false);
  assert.equal(W.isReplacedPush({ data: { type: 'refresh_wake' } }), false);
  assert.equal(W.isReplacedPush({ data: { dataString: '{not json device_replaced' } }), false);
  assert.equal(W.isReplacedPush({ actionIdentifier: 'MARK_TAKEN', data: { type: 'device_replaced' } }), false);
  assert.equal(W.isReplacedPush({ ...IOS_TASK_PAYLOAD, actionIdentifier: 'expo.modules.notifications.actions.DEFAULT' }), false);
  assert.equal(W.isReplacedPush(null), false);
  assert.equal(W.isReplacedPush('device_replaced'), false);
  assert.equal(W.isReplacedPush({}), false);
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

test('handler: the background run is entered and always left, around the device check only (F4)', async () => {
  const log = [];
  const { d } = deps({ enterBackground: () => { log.push('enter'); return 7; }, leaveBackground: (t) => log.push('leave:' + t), deviceCheck: async () => { log.push('check'); return 'replaced'; }, cancelAll: async () => { log.push('cancel'); } });
  assert.equal(await W.runReplacedWake(IOS_TASK_PAYLOAD, d), 'replaced');
  assert.deepEqual(log, ['enter', 'check', 'leave:7', 'cancel']);
  log.length = 0;
  const bad = deps({ enterBackground: () => { log.push('enter'); return 1; }, leaveBackground: () => log.push('leave'), deviceCheck: async () => { throw new Error('offline'); } });
  assert.equal(await W.runReplacedWake(IOS_TASK_PAYLOAD, bad.d), 'kept');
  assert.deepEqual(log, ['enter', 'leave'], 'left even when the check throws');
  const ign = deps({ enterBackground: () => { log.push('never'); } });
  log.length = 0;
  assert.equal(await W.runReplacedWake({ data: { type: 'refresh_wake' } }, ign.d), 'ignored');
  assert.deepEqual(log, [], 'an ignored push enters nothing');
});

test('handler: a run that did not enter background mode (app in the foreground) never leaves it either; leave gets exactly the token enter gave', async () => {
  const log = [];
  const none = deps({ enterBackground: () => null, leaveBackground: (t) => log.push('leave:' + t), deviceCheck: async () => 'kept' });
  assert.equal(await W.runReplacedWake(IOS_TASK_PAYLOAD, none.d), 'kept');
  assert.deepEqual(log, [], 'no token → no leave (BG.leave(undefined) would decrement another run\'s count)');
  const undef = deps({ enterBackground: () => undefined, leaveBackground: (t) => log.push('leave:' + t), deviceCheck: async () => 'kept' });
  await W.runReplacedWake(IOS_TASK_PAYLOAD, undef.d);
  assert.deepEqual(log, []);
  const zero = deps({ enterBackground: () => 0, leaveBackground: (t) => log.push('leave:' + t), deviceCheck: async () => 'kept' });
  await W.runReplacedWake(IOS_TASK_PAYLOAD, zero.d);
  assert.deepEqual(log, ['leave:0'], 'generation 0 is a real token');
});

test('wake task: background mode is entered only when the app is not in the foreground', () => {
  const calls = [];
  const enter = () => { calls.push('enter'); return 3; };
  const fg = W.backgroundEnterer({ currentState: 'active' }, enter);
  assert.equal(fg(), null);
  assert.deepEqual(calls, []);
  for (const st of ['background', 'inactive']) assert.equal(W.backgroundEnterer({ currentState: st }, enter)(), 3, st);
  assert.deepEqual(calls, ['enter', 'enter']);
  // the state is read when the task runs, not when the task was defined
  const app = { currentState: 'background' };
  const late = W.backgroundEnterer(app, enter);
  app.currentState = 'active';
  assert.equal(late(), null);
});

test('handler: replaced → waits for a resync in flight, then cancels again when the verdict is stored, so nothing a racing resync scheduled survives (F1)', async () => {
  const log = [];
  const { d } = deps({
    cancelAll: async () => { log.push('cancel'); },
    settle: async () => { log.push('settle'); },
    verdictAt: async () => { log.push('at'); return '2026-12-12T10:00:00Z'; },
  });
  assert.equal(await W.runReplacedWake(IOS_TASK_PAYLOAD, d), 'replaced');
  assert.deepEqual(log, ['at', 'cancel', 'settle', 'at', 'cancel']);
  const { d: d2, log: l2 } = deps({ settle: async () => { throw new Error('x'); } });
  assert.equal(await W.runReplacedWake(IOS_TASK_PAYLOAD, d2), 'replaced', 'a failing settle never throws');
  assert.deepEqual(l2, ['check', 'cancel']);
});

test('handler: the second cancel only when the stored verdict is the one THIS run stored — a takeback and a resync in between must never cancel reminders on the now-active phone', async () => {
  const run = async (reads) => {
    const log = []; let i = 0;
    const { d } = deps({ cancelAll: async () => { log.push('cancel'); }, settle: async () => {}, verdictAt: async () => reads[Math.min(i++, reads.length - 1)] });
    assert.equal(await W.runReplacedWake(IOS_TASK_PAYLOAD, d), 'replaced');
    return log;
  };
  assert.deepEqual(await run(['T1', 'T1']), ['cancel', 'cancel'], 'same verdict: cancelled again');
  assert.deepEqual(await run(['T1', null]), ['cancel'], 'taken back (verdict cleared) and resynced: the reminders are the active phone\'s');
  assert.deepEqual(await run(['T1', 'T2']), ['cancel'], 'a different, newer verdict is not this run\'s to act on');
  assert.deepEqual(await run([null, null]), ['cancel'], 'this run stored nothing: nothing to re-check');
});

test('sync: a resync that scheduled after a replaced verdict was stored cancels what it scheduled (F1)', async () => {
  let stored = null; const log = [];
  const d = { readVerdict: async () => stored, cancelAll: async () => { log.push('cancel'); } };
  assert.equal(await W.cancelIfReplacedAfterScheduling(d), false);
  assert.deepEqual(log, []);
  stored = '{"kind":"replaced"}';
  assert.equal(await W.cancelIfReplacedAfterScheduling(d), true);
  assert.deepEqual(log, ['cancel']);
  assert.equal(await W.cancelIfReplacedAfterScheduling({ readVerdict: async () => { throw new Error('x'); }, cancelAll: async () => { log.push('no'); } }), false, 'unreadable: as before');
  const n = require('./helpers/extractFn').read('lib/notifications.js');
  const body = require('./helpers/extractFn').sliceBlock(n, 'async function syncAllNotificationsNow(');
  assert.match(body, /cancelIfReplacedAfterScheduling\(/);
  assert.ok(body.indexOf('cancelIfReplacedAfterScheduling(') > body.indexOf('enforcePendingCap('), 'checked after the scheduling');
  assert.ok(body.indexOf('cancelIfReplacedAfterScheduling(') < body.indexOf('reportPlan('), 'before the plan is reported');
});

test('device flow: the server said replaced but handling the verdict throws (here: the clock read) → still replaced, reminders still cancelled (nit)', async () => {
  const { createDeviceFlow } = require('../lib/deviceFlow');
  const kv = new Map();
  let cancelled = 0;
  const store = { getItem: async (k) => (kv.has(k) ? kv.get(k) : null), setItem: async (k, v) => { kv.set(k, v); }, removeItem: async (k) => { kv.delete(k); } };
  const flow = createDeviceFlow({
    rpcAnon: async () => ({ data: { status: 'replaced', at: '2026-12-12T10:00:00Z', user_id: 'U' }, error: null }),
    rpc: async () => ({}), deviceId: async () => 'i:dev', store, summarize: async () => ({ count: 0 }),
    cancelReminders: async () => { cancelled += 1; }, now: () => { throw new Error('clock'); }, onChange: () => {},
    secret: { get: async () => 'x'.repeat(48), set: async () => {}, remove: async () => {} },
  });
  assert.equal(await flow.backgroundCheck('U'), 'replaced');
  assert.equal(cancelled >= 1, true, 'the reminders were cancelled although the verdict path threw before its cancel');
});

test('wiring: iOS task at module scope, shared verdict path in a background-safe run, never signs out / pulls / awaits supabase', () => {
  const t = read('lib/replacedWakeTask.js');
  assert.match(t, /Platform\.OS !== 'ios'/);
  assert.match(t, /defineTask\(/);
  assert.match(t, /registerTaskAsync\(/);
  assert.match(t, /backgroundDeviceCheck\(\)/, 'the same device path as the Android background refresh');
  assert.match(t, /cancelAllScheduledNotificationsAsync/);
  assert.match(t, /leaveBackground: \(token\) => require\('\.\/notifications'\)\.leaveBackgroundRun\(token\)/);
  assert.match(t, /settle: \(\) => require\('\.\/notifications'\)\.waitForNotificationSync\(\)/);
  assert.match(t, /verdictAt/);
  assert.match(t, /backgroundEnterer\(AppState/);
  for (const bad of [/signOut/, /supabase\./, /requestSync|pullAll|syncNow/, /onAuthStateChange/]) assert.doesNotMatch(t, bad);
  const idx = read('index.js');
  assert.match(idx, /defineReplacedWakeTask\(\)/);
  assert.ok(idx.indexOf('defineReplacedWakeTask()') < idx.indexOf("import App from './App'"), 'defined before the app mounts');
  // the background-safe XHR fetch is installed on iOS as well (F4): only while a background run is active
  const bg = read('lib/bgSafeFetch.js');
  assert.match(bg, /Platform\.OS !== 'android' && Platform\.OS !== 'ios'/);
});

test('config: the REAL iOS config (expo config introspect, plugins applied) declares remote-notification and no fetch mode (F5)', () => {
  const out = execFileSync(path.join(__dirname, '../node_modules/.bin/expo'), ['config', '--type', 'introspect', '--json'], { cwd: path.join(__dirname, '..'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000 });
  const cfg = JSON.parse(out);
  assert.deepEqual(cfg.ios.infoPlist.UIBackgroundModes, ['remote-notification']);
  assert.ok(!JSON.stringify(cfg.ios.infoPlist).includes('"fetch"'), 'task-manager\'s fetch mode is stripped');
  assert.equal(JSON.parse(read('app.json')).expo.plugins.find((p) => Array.isArray(p) && p[0] === 'expo-notifications')[1].enableBackgroundRemoteNotifications, true);
});

test('scheduleReq: refuses every schedule (snooze, restored snooze, info notice, test) while a replaced verdict is stored; schedules again once it is gone', async () => {
  const { loadFn } = require('./helpers/extractFn');
  const store = new Map();
  const added = [];
  const N = { scheduleNotificationAsync: async (r) => { added.push(r); return r.identifier; } };
  const scheduleReq = loadFn('lib/notifications.js', 'async function scheduleReq(', 'scheduleReq', {
    silentNow: async () => false, androidChannelRequest: (r) => r, withFireMs: (r) => r, Platform: { OS: 'ios' },
    AsyncStorage: { getItem: async (k) => (store.has(k) ? store.get(k) : null) }, DEVICE_VERDICT_KEY: 'verdict',
  });
  const snooze = { identifier: 'snooze-1', content: { data: { type: 'dose_reminder' } }, trigger: null };
  assert.equal(await scheduleReq(N, snooze), 'snooze-1');
  store.set('verdict', '{"kind":"replaced","userId":"U","at":"T"}');
  assert.equal(await scheduleReq(N, { ...snooze, identifier: 'snooze-2' }), null);
  assert.equal(await scheduleReq(N, { identifier: 'test', content: { data: { type: 'reminder_test' } }, trigger: null }), null);
  assert.deepEqual(added.map((r) => r.identifier), ['snooze-1']);
  store.delete('verdict');
  assert.equal(await scheduleReq(N, { ...snooze, identifier: 'snooze-3' }), 'snooze-3');
  // an unreadable store never blocks (as before)
  const broken = loadFn('lib/notifications.js', 'async function scheduleReq(', 'scheduleReq', {
    silentNow: async () => false, androidChannelRequest: (r) => r, withFireMs: (r) => r, Platform: { OS: 'ios' },
    AsyncStorage: { getItem: async () => { throw new Error('x'); } }, DEVICE_VERDICT_KEY: 'verdict',
  });
  assert.equal(await broken(N, snooze), 'snooze-1');
});
