'use strict';
// Found 2026-11-30: a code applied before sign-in reaches an account that already has a different
// code on the server. The server keeps the first ("first touch wins", recorded:false), but the app had
// already sent the NEW code to RevenueCat as creator_code and kept re-sending it before every
// purchase, so RevenueCat disagreed with the commission record.
// The server (admin-panel api/creator.js, commit 9d76b7e7) now answers the attribution POST with
// recorded_code / creator_source (what is stored on the account) and has GET ?op=attribution (Bearer
// JWT) → { code, source } | { code: null, source: null }. The server record is the truth:
//  - after the POST, a recorded_code different from the local code replaces the local code (and its
//    source) and THAT goes to RevenueCat; no recorded_code (old server in production) = today exactly;
//  - after sign-in, with nothing pending, the GET (once, short timeout, best effort) brings the
//    account's code to the phone and to RevenueCat; 401 / 503 / 404 / network / odd answer = nothing;
//  - a failed GET never sends creator_code null to RevenueCat;
//  - the entry offer shows the account's real code (it re-reads the stored code after the sync).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const R = require('../lib/referralCode');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');
function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    m,
    getItem: async (k) => (m.has(k) ? m.get(k) : null),
    setItem: async (k, v) => { m.set(k, String(v)); },
    removeItem: async (k) => { m.delete(k); },
  };
}
const broken = { getItem: async () => { throw new Error('x'); }, setItem: async () => { throw new Error('x'); }, removeItem: async () => { throw new Error('x'); } };
function recorder() {
  const calls = [];
  const fn = async (a) => { calls.push(a); return true; };
  fn.calls = calls;
  return fn;
}
function mockFetch(answer) {
  const calls = [];
  const fn = async (url, opts = {}) => {
    calls.push({ url, opts });
    const a = answer(url, opts);
    if (a === 'offline') throw new TypeError('Network request failed');
    const status = a.status || 200;
    return { ok: status >= 200 && status < 300, status, json: async () => { if (a.body === undefined) throw new Error('no json'); return a.body; } };
  };
  fn.calls = calls;
  return fn;
}
const stored = (code, extra = {}) => JSON.stringify({ code, source: 'typed', savedAt: 1, valid: true, benefitText: null, ...extra });
const pending = (code, source = 'typed') => JSON.stringify({ code, source });
const local = (st) => JSON.parse(st.m.get(R.REFERRAL_KEY));

test('RR-1: recorded:false with a different recorded_code replaces the local code and its source, and THAT goes to RevenueCat last', async () => {
  const st = memStorage({ [R.REFERRAL_KEY]: stored('BETO-IG', { benefitText: 'Beto benefit' }), [R.PENDING_KEY]: pending('BETO-IG') });
  const rc = recorder();
  const f = mockFetch(() => ({ body: { ok: true, recorded: false, code: 'BETO-IG', recorded_code: 'ANA-YT', creator_source: 'link' } }));
  assert.equal(await R.flushPendingAttribution({ storage: st, setAttributes: rc, getAccessToken: async () => 'jwt', fetch: f, now: () => 5 }), 'already');
  const rec = local(st);
  assert.equal(rec.code, 'ANA-YT', 'the account\'s first code is the one on the phone');
  assert.equal(rec.source, 'link');
  assert.equal(rec.valid, true);
  assert.equal(rec.benefitText, null, 'the other code\'s benefit is never shown for this one');
  assert.deepEqual(rc.calls[rc.calls.length - 1], { creator_code: 'ANA-YT', creator_source: 'link' }, 'RevenueCat ends with the server record');
  assert.equal(st.m.has(R.PENDING_KEY), false);
  assert.deepEqual(await R.loadReferralCode(st), rec, 'reads back as the applied code');
  const before = rc.calls.length;
  assert.equal(await R.syncReferralAttributes({ storage: st, setAttributes: rc }), true);
  assert.deepEqual(rc.calls.slice(before), [{ creator_code: 'ANA-YT', creator_source: 'link' }], 'before a purchase the server record is re-sent, never the typed one');
});

test('RR-2: a recorded_code equal to the local code changes nothing (the benefit stays)', async () => {
  const st = memStorage({ [R.REFERRAL_KEY]: stored('ANA-IG', { benefitText: 'Ganhe 1 mês' }), [R.PENDING_KEY]: pending('ANA-IG') });
  const rc = recorder();
  const f = mockFetch(() => ({ body: { ok: true, recorded: true, code: 'ANA-IG', recorded_code: 'ANA-IG', creator_source: 'typed' } }));
  assert.equal(await R.flushPendingAttribution({ storage: st, setAttributes: rc, getAccessToken: async () => 'jwt', fetch: f }), 'recorded');
  assert.equal(st.m.get(R.REFERRAL_KEY), stored('ANA-IG', { benefitText: 'Ganhe 1 mês' }));
  assert.deepEqual(rc.calls, [{ creator_code: 'ANA-IG', creator_source: 'typed' }]);
});

test('RR-3: an old server (no recorded_code, or null, or not a code) keeps today\'s behaviour exactly', async () => {
  for (const body of [
    { ok: true, recorded: false, code: 'ANA-IG' },
    { ok: true, recorded: false, code: 'ANA-IG', recorded_code: null, creator_source: null },
    { ok: true, recorded: false, code: 'ANA-IG', recorded_code: 'a_b', creator_source: 'typed' },
    { ok: true, recorded: false, code: 'ANA-IG', recorded_code: 42 },
  ]) {
    const st = memStorage({ [R.REFERRAL_KEY]: stored('BETO-IG'), [R.PENDING_KEY]: pending('BETO-IG') });
    const rc = recorder();
    assert.equal(await R.flushPendingAttribution({ storage: st, setAttributes: rc, getAccessToken: async () => 'jwt', fetch: mockFetch(() => ({ body })) }), 'already');
    assert.equal(st.m.get(R.REFERRAL_KEY), stored('BETO-IG'), JSON.stringify(body));
    assert.deepEqual(rc.calls, [{ creator_code: 'BETO-IG', creator_source: 'typed' }], JSON.stringify(body));
    assert.equal(st.m.has(R.PENDING_KEY), false);
  }
});

test('RR-4: a recorded_code with an unknown source is kept as typed (the three sources the server knows)', async () => {
  const st = memStorage({ [R.REFERRAL_KEY]: stored('BETO-IG'), [R.PENDING_KEY]: pending('BETO-IG') });
  const rc = recorder();
  await R.flushPendingAttribution({ storage: st, setAttributes: rc, getAccessToken: async () => 'jwt', fetch: mockFetch(() => ({ body: { ok: true, recorded: false, recorded_code: 'ANA-IG', creator_source: 'weird' } })) });
  assert.equal(local(st).code, 'ANA-IG');
  assert.equal(local(st).source, 'typed');
  assert.deepEqual(rc.calls[rc.calls.length - 1], { creator_code: 'ANA-IG', creator_source: 'typed' });
});

test('RR-5: the session changed while the POST was out: the answer is not written over the next account', async () => {
  const st = memStorage({ [R.REFERRAL_KEY]: stored('BETO-IG'), [R.PENDING_KEY]: pending('BETO-IG') });
  const rc = recorder();
  let tok = 'tokA';
  const f = mockFetch(() => { tok = null; return { body: { ok: true, recorded: false, recorded_code: 'ANA-IG', creator_source: 'typed' } }; });
  await R.flushPendingAttribution({ storage: st, setAttributes: rc, getAccessToken: async () => tok, fetch: f });
  assert.equal(local(st).code, 'BETO-IG');
  assert.ok(!rc.calls.some((a) => a.creator_code === 'ANA-IG'));
});

test('RR-6: after sign-in, nothing pending: GET op=attribution with the token brings the account\'s code to the phone and RevenueCat', async () => {
  const st = memStorage();
  const rc = recorder();
  const f = mockFetch(() => ({ body: { code: 'ANA-IG', source: 'play_referrer' } }));
  assert.equal(await R.restoreAccountAttribution({ storage: st, setAttributes: rc, getAccessToken: async () => 'jwt-9', fetch: f, now: () => 7 }), 'restored');
  assert.equal(f.calls.length, 1, 'once');
  assert.equal(f.calls[0].url, 'https://dosetrace.io/api/creator?op=attribution');
  assert.equal(f.calls[0].opts.method, 'GET');
  assert.equal(f.calls[0].opts.headers.Authorization, 'Bearer jwt-9');
  assert.deepEqual(local(st), { code: 'ANA-IG', source: 'play_referrer', savedAt: 7, valid: true, benefitText: null });
  assert.equal(st.m.has(R.PENDING_KEY), false, 'nothing to post back: it came from the server');
  assert.deepEqual(rc.calls, [{ creator_code: 'ANA-IG', creator_source: 'play_referrer' }]);
});

test('RR-7: the server code replaces a different local code; the same code keeps its benefit and is still set on RevenueCat', async () => {
  const st = memStorage({ [R.REFERRAL_KEY]: stored('BETO-IG', { benefitText: 'x' }) });
  const rc = recorder();
  assert.equal(await R.restoreAccountAttribution({ storage: st, setAttributes: rc, getAccessToken: async () => 'jwt', fetch: mockFetch(() => ({ body: { code: 'ANA-IG', source: 'typed' } })) }), 'restored');
  assert.equal(local(st).code, 'ANA-IG');
  assert.equal(local(st).benefitText, null);
  const same = memStorage({ [R.REFERRAL_KEY]: stored('ANA-IG', { benefitText: 'Ganhe 1 mês' }) });
  const rc2 = recorder();
  assert.equal(await R.restoreAccountAttribution({ storage: same, setAttributes: rc2, getAccessToken: async () => 'jwt', fetch: mockFetch(() => ({ body: { code: 'ANA-IG', source: 'typed' } })) }), 'restored');
  assert.equal(same.m.get(R.REFERRAL_KEY), stored('ANA-IG', { benefitText: 'Ganhe 1 mês' }));
  assert.deepEqual(rc2.calls, [{ creator_code: 'ANA-IG', creator_source: 'typed' }]);
});

test('RR-8: a pending local record is never overridden by the GET (the POST goes first)', async () => {
  const st = memStorage({ [R.REFERRAL_KEY]: stored('BETO-IG'), [R.PENDING_KEY]: pending('BETO-IG') });
  const f = mockFetch(() => ({ body: { code: 'ANA-IG', source: 'typed' } }));
  const rc = recorder();
  assert.equal(await R.restoreAccountAttribution({ storage: st, setAttributes: rc, getAccessToken: async () => 'jwt', fetch: f }), 'pending_local');
  assert.equal(f.calls.length + rc.calls.length, 0);
});

test('RR-9: 401 / 503 / 404 (old server) / network / timeout / odd body / no code = nothing written, nothing sent, never creator_code null', async () => {
  const slow = () => new Promise(() => {});
  const cases = [
    mockFetch(() => ({ status: 401, body: { error: 'denied' } })),
    mockFetch(() => ({ status: 503, body: { error: 'unavailable' } })),
    mockFetch(() => ({ status: 404, body: undefined })),
    mockFetch(() => ({ status: 400, body: { error: 'unknown op' } })),
    mockFetch(() => 'offline'),
    slow,
    mockFetch(() => ({ body: undefined })),
    mockFetch(() => ({ body: { code: 'a_b', source: 'typed' } })),
    mockFetch(() => ({ body: { valid: true, code: 'ANA-IG' } })),
    mockFetch(() => ({ body: { code: null, source: null } })),
  ];
  for (const [i, f] of cases.entries()) {
    const st = memStorage({ [R.REFERRAL_KEY]: stored('BETO-IG') });
    const rc = recorder();
    const r = await R.restoreAccountAttribution({ storage: st, setAttributes: rc, getAccessToken: async () => 'jwt', fetch: f, timeoutMs: 10 });
    assert.ok(['none', 'skipped'].includes(r), `case ${i}: ${r}`);
    assert.equal(st.m.get(R.REFERRAL_KEY), stored('BETO-IG'), `case ${i}: local untouched`);
    assert.deepEqual(rc.calls, [], `case ${i}: RevenueCat untouched`);
  }
});

test('RR-10: no session = no request; the session changing during the GET = nothing written; never throws', async () => {
  const f = mockFetch(() => ({ body: { code: 'ANA-IG', source: 'typed' } }));
  const st = memStorage();
  assert.equal(await R.restoreAccountAttribution({ storage: st, setAttributes: recorder(), getAccessToken: async () => null, fetch: f }), 'skipped');
  assert.equal(await R.restoreAccountAttribution({ storage: st, setAttributes: recorder(), getAccessToken: async () => { throw new Error('no'); }, fetch: f }), 'skipped');
  assert.equal(f.calls.length, 0);
  let tok = 'tokA';
  const rc = recorder();
  const swap = mockFetch(() => { tok = 'tokB'; return { body: { code: 'ANA-IG', source: 'typed' } }; });
  assert.equal(await R.restoreAccountAttribution({ storage: st, setAttributes: rc, getAccessToken: async () => tok, fetch: swap }), 'skipped');
  assert.equal(st.m.size, 0);
  assert.deepEqual(rc.calls, []);
  assert.equal(await R.restoreAccountAttribution({ storage: broken, setAttributes: recorder(), getAccessToken: async () => 'jwt', fetch: f }), 'skipped');
});

test('RR-11: the app runs the GET after sign-in only when nothing was pending, never blocking the sign-in', () => {
  const sync = read('lib', 'referralSync.js');
  assert.match(sync, /export function restoreAccountAttribution\(/);
  assert.match(sync, /export function syncAccountReferral\(/);
  assert.match(sync, /flushPendingAttribution\(\)[\s\S]{0,200}=== 'none'[\s\S]{0,80}restoreAccountAttribution\(/, 'the GET only when flush found nothing pending');
  assert.match(sync, /export function accountReferralSynced\(/);
  const app = read('App.js');
  const run = app.slice(app.indexOf('obRunImpl.current = async'), app.indexOf('onboardingFunnel.flush(logEvent)'));
  assert.match(run, /checkPlayReferrerOnce\(\)[\s\S]{0,80}\.then\(\(\) => syncAccountReferral\(\)\)/);
  assert.doesNotMatch(run, /await[^\n]*syncAccountReferral/, 'not awaited: a slow network never holds the sign-in');
  assert.match(app, /import \{[^}]*syncAccountReferral[^}]*\} from '\.\/lib\/referralSync'/);
});

test('RR-12: the entry offer shows the account\'s real code: it re-reads the stored code after the sign-in sync and after Apply', () => {
  assert.match(read('screens', 'EntryOfferScreen.js'), /<ReferralCodeCard\b/, 'the entry offer renders the shared card (decision 209)');
  const src = read('components', 'ReferralCodeCard.js');
  assert.match(src, /accountReferralSynced\(\)\.then\(\(\) => (refreshCode|loadReferralCode)\(\)/, 'after the sign-in sync');
  const apply = src.slice(src.indexOf('async function applyCode'), src.indexOf('async function removeCode'));
  assert.match(apply, /flushPendingAttribution\(\)\.then\(/, 'after the POST answered (recorded_code may replace it)');
  assert.match(src, /from '\.\.\/lib\/referralSync'/);
});
