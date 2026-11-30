'use strict';
// Found 2026-11-30: the referral code and its pending server record (lib/referralCode REFERRAL_KEY,
// PENDING_KEY) were phone keys outside lib/accountKeys ACCOUNT_KEYS. After account A signed out and
// B signed in on the same phone, B's entry offer showed A's code as applied, and the code went to
// RevenueCat for B before B's purchase (and A's pending record was posted with B's token).
// The spec (admin-panel docs/specs/creators-app-side.md, "Trocou de aparelho") says the code is on
// the account (server and RevenueCat), not on the phone. So:
//  - an intended sign-out and the cross-account discard clear both keys (the account-key step);
//  - a spurious SIGNED_OUT (token refresh, re-auth of the same user) keeps them;
//  - the Play referrer flag stays on the phone (read once per install, RL-9);
//  - a code that arrived before any account (Play referrer on first open) survives to the first
//    sign-in and goes to that account (there is no sign-out before the first sign-in);
//  - the wipe only touches the phone: it never sends creator_code null to RevenueCat (that would
//    erase A's own attribute), and when A signs in again nothing stale is re-sent: the server and
//    RevenueCat hold A's code;
//  - the deliberate sign-out sends a still-pending record first, while A's session is there.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const R = require('../lib/referralCode');
const L = require('../lib/referralLink');
const { ACCOUNT_KEYS, clearAccountKeys } = require('../lib/accountKeys');
const { afterSignedOut } = require('../lib/signedOut');
const { discardPreviousAccount } = require('../lib/accountGuard');

function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    m,
    getItem: async (k) => (m.has(k) ? m.get(k) : null),
    setItem: async (k, v) => { m.set(k, String(v)); },
    removeItem: async (k) => { m.delete(k); },
    multiRemove: async (ks) => { for (const k of ks) m.delete(k); },
  };
}
function recorder() {
  const calls = [];
  const fn = async (a) => { calls.push(a); return true; };
  fn.calls = calls;
  return fn;
}
// The server: GET op=code says valid; POST op=attribution records once per token (first touch).
function server() {
  const recordedFor = new Map();
  const calls = [];
  const fn = async (url, opts = {}) => {
    calls.push({ url, opts });
    let body;
    if ((opts.method || 'GET') === 'GET') {
      const c = decodeURIComponent(String(url).split('c=')[1] || '');
      body = { valid: true, code: c, platform: 'instagram', benefit_text: null };
    } else {
      const tok = String((opts.headers || {}).Authorization || '').replace('Bearer ', '');
      const b = JSON.parse(opts.body);
      const first = !recordedFor.has(tok);
      if (first) recordedFor.set(tok, b.code);
      body = { ok: true, recorded: first, code: b.code };
    }
    return { ok: true, status: 200, json: async () => body };
  };
  fn.calls = calls;
  fn.recordedFor = recordedFor;
  fn.posts = () => calls.filter((c) => c.opts.method === 'POST');
  return fn;
}
const noop = () => {};
// The wipe deps of App.js with only the account-key step real (every other step a no-op).
const wipeDeps = (storage) => new Proxy(
  { clearAccountKeys: () => clearAccountKeys(storage), waitForSyncIdle: async () => {}, stopSyncEngine: noop },
  { get: (o, k) => (k in o ? o[k] : (typeof k === 'string' ? noop : undefined)) },
);

test('RA-1: the referral code and its pending record are account keys; the Play referrer flag is not', () => {
  assert.equal(R.REFERRAL_KEY, 'dosetrace_referral_code');
  assert.equal(R.PENDING_KEY, 'dosetrace_referral_attribution_pending');
  assert.ok(ACCOUNT_KEYS.includes(R.REFERRAL_KEY), 'the applied code goes with the account');
  assert.ok(ACCOUNT_KEYS.includes(R.PENDING_KEY), 'so does its unsent server record');
  assert.equal(ACCOUNT_KEYS.includes(L.REFERRER_CHECKED_KEY), false, 'the referrer is read once per install');
});

test('RA-2: A applies a code, signs out (intended), B signs in: B has no code and nothing of A goes to RevenueCat or the server for B', async () => {
  const storage = memStorage();
  const srv = server();
  const rcA = recorder();
  assert.equal((await R.applyReferralCode('ana-ig', { storage, setAttributes: rcA, fetch: srv })).ok, true);
  assert.equal(await R.flushPendingAttribution({ storage, setAttributes: rcA, getAccessToken: async () => 'tokA', fetch: srv }), 'recorded');
  assert.equal(srv.recordedFor.get('tokA'), 'ANA-IG');

  storage.m.set(L.REFERRER_CHECKED_KEY, JSON.stringify({ done: true, result: 'no_code', at: 1 }));
  assert.equal(await afterSignedOut(true, wipeDeps(storage)), true);
  assert.equal(storage.m.has(R.REFERRAL_KEY), false);
  assert.equal(storage.m.has(R.PENDING_KEY), false);
  assert.ok(storage.m.has(L.REFERRER_CHECKED_KEY), 'the phone flag stays');

  const rcB = recorder();
  assert.equal(await R.loadReferralCode(storage), null, 'B\'s entry offer shows no code');
  assert.equal(await R.syncReferralAttributes({ storage, setAttributes: rcB }), false, 'nothing sent before B\'s purchase');
  assert.equal(await R.flushPendingAttribution({ storage, setAttributes: rcB, getAccessToken: async () => 'tokB', fetch: srv }), 'none');
  assert.deepEqual(rcB.calls, []);
  assert.equal(srv.recordedFor.has('tokB'), false);
});

test('RA-3: A applied a code offline (record pending) and signs out: B never posts A\'s record with B\'s token', async () => {
  const storage = memStorage({
    [R.REFERRAL_KEY]: JSON.stringify({ code: 'ANA-IG', source: 'typed', savedAt: 1, valid: true, benefitText: null }),
    [R.PENDING_KEY]: JSON.stringify({ code: 'ANA-IG', source: 'typed' }),
  });
  await afterSignedOut(true, wipeDeps(storage));
  const srv = server();
  const rcB = recorder();
  assert.equal(await R.flushPendingAttribution({ storage, setAttributes: rcB, getAccessToken: async () => 'tokB', fetch: srv }), 'none');
  assert.deepEqual(srv.posts(), []);
  assert.deepEqual(rcB.calls, []);
});

test('RA-4: the cross-account discard (DV-242) clears the previous account\'s code too', async () => {
  const storage = memStorage({
    [R.REFERRAL_KEY]: JSON.stringify({ code: 'ANA-IG', source: 'typed', savedAt: 1, valid: true, benefitText: null }),
    [R.PENDING_KEY]: JSON.stringify({ code: 'ANA-IG', source: 'typed' }),
    [L.REFERRER_CHECKED_KEY]: JSON.stringify({ done: true }),
  });
  await discardPreviousAccount(wipeDeps(storage));
  assert.equal(await R.loadReferralCode(storage), null);
  assert.equal(storage.m.has(R.PENDING_KEY), false);
  assert.ok(storage.m.has(L.REFERRER_CHECKED_KEY));
});

test('RA-5: a spurious SIGNED_OUT (token refresh, re-auth of the same user) keeps the code and its pending record', async () => {
  const storage = memStorage({
    [R.REFERRAL_KEY]: JSON.stringify({ code: 'ANA-IG', source: 'typed', savedAt: 1, valid: true, benefitText: null }),
    [R.PENDING_KEY]: JSON.stringify({ code: 'ANA-IG', source: 'typed' }),
  });
  assert.equal(await afterSignedOut(false, wipeDeps(storage)), false);
  assert.equal((await R.loadReferralCode(storage)).code, 'ANA-IG');
  const srv = server();
  assert.equal(await R.flushPendingAttribution({ storage, setAttributes: recorder(), getAccessToken: async () => 'tokA', fetch: srv }), 'recorded');
  assert.equal(srv.recordedFor.get('tokA'), 'ANA-IG');
});

test('RA-6: a Play referrer code applied before any account survives to the first sign-in and goes to that account', async () => {
  const storage = memStorage();
  const srv = server();
  const rc = recorder();
  let token = null; // no account yet on the first open
  const flush = () => R.flushPendingAttribution({ storage, setAttributes: rc, getAccessToken: async () => token, fetch: srv });
  const r = await L.checkPlayReferrerOnce({
    platform: 'android',
    storage,
    getInstallReferrer: async () => 'utm_source=instagram&utm_medium=creator&utm_campaign=ana&utm_content=ANA-IG',
    apply: (code, o) => R.applyReferralCode(code, { storage, setAttributes: rc, fetch: srv, ...o }),
    loadCode: () => R.loadReferralCode(storage),
    flush,
  });
  assert.equal(r, 'applied');
  assert.ok(storage.m.has(R.PENDING_KEY), 'no token yet: the record waits');
  assert.deepEqual(srv.posts(), []);
  // First sign-in (no sign-out ever ran): the record goes to this account.
  token = 'tokFirst';
  assert.equal(await flush(), 'recorded');
  assert.equal(srv.recordedFor.get('tokFirst'), 'ANA-IG');
  assert.equal(JSON.parse(srv.posts()[0].opts.body).source, 'play_referrer');
  assert.equal((await R.loadReferralCode(storage)).code, 'ANA-IG', 'shown on that account\'s entry offer');
  // That account signs out: the code goes with it; the referrer is not read again for the next one.
  await afterSignedOut(true, wipeDeps(storage));
  assert.equal(await R.loadReferralCode(storage), null);
  let reads = 0;
  const again = await L.checkPlayReferrerOnce({
    platform: 'android', storage,
    getInstallReferrer: async () => { reads += 1; return 'utm_medium=creator&utm_content=ANA-IG'; },
    apply: async () => ({ ok: true }), loadCode: () => R.loadReferralCode(storage), flush,
  });
  assert.equal(again, 'done');
  assert.equal(reads, 0);
});

test('RA-7: the wipe never touches RevenueCat, and when A signs in again nothing stale is re-sent (the server and RevenueCat hold A\'s code)', async () => {
  const storage = memStorage();
  const srv = server();
  const rc = recorder();
  await R.applyReferralCode('ANA-IG', { storage, setAttributes: rc, fetch: srv });
  await R.flushPendingAttribution({ storage, setAttributes: rc, getAccessToken: async () => 'tokA', fetch: srv });
  const before = rc.calls.length;
  await afterSignedOut(true, wipeDeps(storage));
  assert.equal(rc.calls.length, before, 'no creator_code null sent: A\'s attribute stays on A\'s RevenueCat customer');
  assert.ok(!rc.calls.some((a) => a.creator_code === null));
  // A signs in again later.
  const postsBefore = srv.posts().length;
  assert.equal(await R.flushPendingAttribution({ storage, setAttributes: rc, getAccessToken: async () => 'tokA', fetch: srv }), 'none');
  assert.equal(await R.syncReferralAttributes({ storage, setAttributes: rc }), false);
  assert.equal(rc.calls.length, before);
  assert.equal(srv.posts().length, postsBefore);
  assert.equal(srv.recordedFor.get('tokA'), 'ANA-IG', 'the server record is untouched');
});

test('RA-8: the deliberate sign-out sends a still-pending referral record first, while the session is there', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'lib', 'accountActions.js'), 'utf8');
  const fn = src.slice(src.indexOf('export async function signOutIntended'));
  const forceSync = fn.slice(fn.indexOf('forceSync:'), fn.indexOf('pendingCount:'));
  assert.match(forceSync, /referralSync'\)\.flushPendingAttribution\(/, 'flushed inside forceSync, before the session goes');
});
