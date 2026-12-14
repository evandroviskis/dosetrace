'use strict';
// Review fix 2 (feat/diario-insulina): the replaced-phone verdict came back after "Continue".
//  A. finishDeletionCore returned { failed: true } and App.js ignored it: the same locked sheet
//     reappeared silently. Now the existing "Couldn't sign out" sheet is said first.
//  B. refreshVerdict re-wrote a verdict that finishVerdict had cleared meanwhile; onVerdict /
//     backgroundCheck could write one over a wipe in progress.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createDeviceFlow } = require('../lib/deviceFlow');
const { rootSheetConfig } = require('../lib/rootSheet');

const U = 'user-1';
function memKv(seed) {
  const m = new Map(Object.entries(seed || {}));
  return { _m: m, getItem: async (k) => (m.has(k) ? m.get(k) : null), setItem: async (k, v) => { m.set(k, String(v)); }, removeItem: async (k) => { m.delete(k); } };
}
const VERDICT = { kind: 'replaced', userId: U, at: '2026-12-13T10:00:00.000Z', summary: { count: 1 }, unknown: true };
function mk(kv, extra = {}) {
  return createDeviceFlow({
    rpc: async () => ({ data: null, error: null }),
    rpcAnon: async () => ({ data: { status: 'replaced', user_id: U, at: '2026-12-13T10:00:00.000Z' }, error: null }),
    deviceId: async () => 'dev', deviceInfo: () => ({}), appVersion: '1.0.0', store: kv,
    secret: { get: async () => 's', set: async () => {}, remove: async () => {} },
    summarize: async () => ({ count: 3 }), changeSeq: () => 0, rebuild: async () => ({ ok: true }),
    stopSync: () => {}, cancelReminders: async () => {}, onChange: () => {}, ...extra,
  });
}
const raw = (kv) => kv._m.get('dosetrace_device_verdict');

test('B: refreshVerdict does not bring the verdict back when finishVerdict cleared it while the count ran', async () => {
  const kv = memKv({ dosetrace_device_verdict: JSON.stringify(VERDICT) });
  let flow;
  flow = mk(kv, { summarize: async () => { await flow.finishVerdict(); return { count: 3 }; } });
  await flow.refreshVerdict(U);
  assert.equal(raw(kv), undefined, 'the cleared verdict stays cleared');
});

test('B: refreshVerdict does not overwrite a different verdict (another at) written meanwhile', async () => {
  const kv = memKv({ dosetrace_device_verdict: JSON.stringify(VERDICT) });
  const newer = { ...VERDICT, at: '2026-12-13T11:00:00.000Z', summary: { count: 9 } };
  const flow = mk(kv, { summarize: async () => { kv._m.set('dosetrace_device_verdict', JSON.stringify(newer)); return { count: 3 }; } });
  await flow.refreshVerdict(U);
  assert.deepEqual(JSON.parse(raw(kv)), newer);
});

test('B: refreshVerdict still updates the count when nothing changed meanwhile', async () => {
  const kv = memKv({ dosetrace_device_verdict: JSON.stringify(VERDICT) });
  await mk(kv).refreshVerdict(U);
  assert.deepEqual(JSON.parse(raw(kv)).summary, { count: 3 });
  assert.equal(JSON.parse(raw(kv)).unknown, false);
});

test('B: the background check writes no verdict while the wipe-pending marker names the account', async () => {
  const kv = memKv();
  const flow = mk(kv, { wipePending: async () => `wipe:${U}` });
  assert.equal(await flow.backgroundCheck(U), 'replaced', 'the server answer is still returned');
  assert.equal(raw(kv), undefined);
});

test('B: the background check writes no verdict with no stored session', async () => {
  const kv = memKv();
  const flow = mk(kv, { hasStoredSession: async () => false });
  await flow.backgroundCheck(U);
  assert.equal(raw(kv), undefined);
});

test('B: without a marker and with a session the background check stores the verdict as before', async () => {
  const kv = memKv();
  const flow = mk(kv, { wipePending: async () => null, hasStoredSession: async () => true });
  await flow.backgroundCheck(U);
  assert.equal(JSON.parse(raw(kv)).kind, 'replaced');
});

test('B: a marker of ANOTHER account does not block this account\'s verdict', async () => {
  const kv = memKv();
  const flow = mk(kv, { wipePending: async () => 'wipe:someone-else' });
  await flow.backgroundCheck(U);
  assert.equal(JSON.parse(raw(kv)).kind, 'replaced');
});

test('B wiring: deviceRuntime passes the wipe marker and the stored-session check to the flow', () => {
  const s = fs.readFileSync(path.join(__dirname, '..', 'lib/deviceRuntime.js'), 'utf8');
  assert.match(s, /wipePending: \(\) => AsyncStorage\.getItem\(WIPE_PENDING_KEY\)/);
  assert.match(s, /hasStoredSession:/);
});

test('A: a failed sign-out after "Continue" says "Couldn\'t sign out" before the locked sheet comes back', () => {
  const dev = { icon: 'x', title: 'verdict' };
  const link = { icon: 'x', title: 'signout' };
  assert.equal(rootSheetConfig({ deviceSheet: dev, linkSheet: link, deviceHeld: false }), dev, 'unchanged by default');
  assert.equal(rootSheetConfig({ deviceSheet: dev, linkSheet: link, deviceHeld: false, linkFirst: true }), link);
  assert.equal(rootSheetConfig({ deviceSheet: dev, linkSheet: null, deviceHeld: false, linkFirst: true }), dev);
  const app = fs.readFileSync(path.join(__dirname, '..', 'App.js'), 'utf8');
  assert.match(app, /continueAfterVerdict\(\)\.then\(\(r\) => \{ if \(r && r\.failed\) setLinkFailed\('signout_failed'\); \}\)/);
  assert.match(app, /linkFirst: linkFailed === 'signout_failed' && !!dev\.verdict/);
  assert.match(app, /onClose=\{rootSheet === deviceSheet \? closeDeviceSheet : closeLinkSheet\}/);
});

test('C: a background check in flight when the session ends (Continue, sign-out) writes no verdict afterwards', async () => {
  const kv = memKv();
  let session = true;
  const flow = mk(kv, {
    hasStoredSession: async () => session,
    rpcAnon: async () => { session = false; return { data: { status: 'replaced', user_id: U, at: '2026-12-13T10:00:00.000Z' }, error: null }; },
  });
  assert.equal(await flow.backgroundCheck(U), 'replaced');
  assert.equal(raw(kv), undefined, 'no locked screen on a signed-out phone');
});

test('C: the session ending during the summary count also stops the write', async () => {
  const kv = memKv();
  let session = true;
  const flow = mk(kv, { hasStoredSession: async () => session, summarize: async () => { session = false; return { count: 1 }; } });
  await flow.backgroundCheck(U);
  assert.equal(raw(kv), undefined);
});

test('C: the wipe marker appearing during the summary count stops the write', async () => {
  const kv = memKv();
  let marker = null;
  const flow = mk(kv, { wipePending: async () => marker, summarize: async () => { marker = `wipe:${U}`; return { count: 1 }; } });
  await flow.backgroundCheck(U);
  assert.equal(raw(kv), undefined);
});

test('C: checkAccountGone still writes its verdict after the session ended', async () => {
  const kv = memKv();
  const flow = mk(kv, {
    hasStoredSession: async () => false,
    rpcAnon: async () => ({ data: false, error: null }),
  });
  assert.equal(await flow.checkAccountGone(U), true);
  assert.equal(JSON.parse(raw(kv)).kind, 'gone');
});

test('C: with the session present the verdict is still written', async () => {
  const kv = memKv();
  const flow = mk(kv, { hasStoredSession: async () => true });
  await flow.backgroundCheck(U);
  assert.equal(JSON.parse(raw(kv)).kind, 'replaced');
});
