'use strict';
// Founder decision 96 A (2026-11-30, admin-panel docs/specs/creators-app-side.md AP3): the commission goes
// to the LAST code entered before the account's first purchase; after the first purchase it is locked.
// The server (admin-panel api/creator.js e2a9a67a) answers:
//  - POST op attribution: before a purchase { ok, recorded: true, recorded_code: <new>, locked: false };
//    after { ok, recorded: false, recorded_code: <stored>, locked: true };
//  - POST op attribution_remove: before { ok, removed: true, recorded_code: null, locked: false }; after a
//    purchase or with no code { ok, removed: false, recorded_code, locked }; no JWT = 401;
//  - GET ?op=attribution -> { code, source, locked }; Supabase down = 503 (nothing changes).
// The production server before e2a9a67a has no attribution_remove: it answers 403 { error: 'origin' }
// (the op is not one the app may send without the site origin); 404 / 400 are treated the same way.
// App side (this file): the local record keeps locked (true / false / unknown); Remover asks the server
// first when signed in; Aplicar on a locked record is refused on the phone; a failed call never sends
// creator_code null to RevenueCat.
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
    if (a === 'hang') return new Promise(() => {});
    const status = a.status || 200;
    return { ok: status >= 200 && status < 300, status, json: async () => { if (a.body === undefined) throw new Error('no json'); return a.body; } };
  };
  fn.calls = calls;
  return fn;
}
const stored = (code, extra = {}) => JSON.stringify({ code, source: 'typed', savedAt: 1, valid: true, benefitText: null, ...extra });
const pending = (code, source = 'typed') => JSON.stringify({ code, source });
const local = (st) => (st.m.has(R.REFERRAL_KEY) ? JSON.parse(st.m.get(R.REFERRAL_KEY)) : null);
const jwt = async () => 'jwt';
const nullCalls = (rc) => rc.calls.filter((c) => c.creator_code === null);

// --- locked is kept with the local record ---

test('RK-1: the POST before a purchase (recorded:true, the new code, locked:false) stores the new code with locked:false', async () => {
  const st = memStorage({ [R.REFERRAL_KEY]: stored('BETO-IG', { benefitText: 'Beto' }), [R.PENDING_KEY]: pending('BETO-IG') });
  const rc = recorder();
  const f = mockFetch(() => ({ body: { ok: true, recorded: true, code: 'BETO-IG', recorded_code: 'BETO-IG', creator_source: 'typed', locked: false } }));
  assert.equal(await R.flushPendingAttribution({ storage: st, setAttributes: rc, getAccessToken: jwt, fetch: f }), 'recorded');
  const rec = local(st);
  assert.equal(rec.code, 'BETO-IG');
  assert.equal(rec.locked, false);
  assert.equal(rec.benefitText, 'Beto', 'the same code keeps its benefit');
  assert.equal(await R.isReferralLocked(st), false);
});

test('RK-2: the POST after the first purchase (recorded:false, the stored code, locked:true) brings that code back, locked', async () => {
  const st = memStorage({ [R.REFERRAL_KEY]: stored('BETO-IG', { benefitText: 'Beto' }), [R.PENDING_KEY]: pending('BETO-IG') });
  const rc = recorder();
  const f = mockFetch(() => ({ body: { ok: true, recorded: false, code: 'BETO-IG', recorded_code: 'ANA-YT', creator_source: 'link', locked: true } }));
  assert.equal(await R.flushPendingAttribution({ storage: st, setAttributes: rc, getAccessToken: jwt, fetch: f, now: () => 9 }), 'already');
  const rec = local(st);
  assert.equal(rec.code, 'ANA-YT');
  assert.equal(rec.source, 'link');
  assert.equal(rec.locked, true);
  assert.equal(rec.benefitText, null);
  assert.deepEqual(rc.calls[rc.calls.length - 1], { creator_code: 'ANA-YT', creator_source: 'link' });
  assert.equal(await R.isReferralLocked(st), true);
});

test('RK-3: the same code answered locked:true keeps the record (benefit included) and only marks it locked', async () => {
  const st = memStorage({ [R.REFERRAL_KEY]: stored('ANA-IG', { benefitText: 'Ganhe 1 mês' }), [R.PENDING_KEY]: pending('ANA-IG') });
  const rc = recorder();
  const f = mockFetch(() => ({ body: { ok: true, recorded: false, code: 'ANA-IG', recorded_code: 'ANA-IG', creator_source: 'typed', locked: true } }));
  await R.flushPendingAttribution({ storage: st, setAttributes: rc, getAccessToken: jwt, fetch: f });
  assert.deepEqual(local(st), { ...JSON.parse(stored('ANA-IG', { benefitText: 'Ganhe 1 mês' })), locked: true });
  assert.equal(nullCalls(rc).length, 0);
});

test('RK-4: an answer without locked (the server in production today) leaves locked unknown: null', async () => {
  const st = memStorage({ [R.REFERRAL_KEY]: stored('ANA-IG'), [R.PENDING_KEY]: pending('ANA-IG') });
  const f = mockFetch(() => ({ body: { ok: true, recorded: true, code: 'ANA-IG', recorded_code: 'ANA-IG', creator_source: 'typed' } }));
  await R.flushPendingAttribution({ storage: st, setAttributes: recorder(), getAccessToken: jwt, fetch: f });
  assert.equal(st.m.get(R.REFERRAL_KEY), stored('ANA-IG'), 'record untouched');
  assert.equal(await R.isReferralLocked(st), null);
  assert.equal(await R.isReferralLocked(memStorage()), null, 'no code = unknown');
  const broken = { getItem: async () => { throw new Error('x'); } };
  assert.equal(await R.isReferralLocked(broken), null, 'never throws');
});

test('RK-5: the sign-in GET carries locked: true / false stored with the code; no locked = unknown', async () => {
  for (const [locked, want] of [[true, true], [false, false], [undefined, null]]) {
    const st = memStorage();
    const body = { code: 'ANA-YT', source: 'link' };
    if (locked !== undefined) body.locked = locked;
    const f = mockFetch(() => ({ body }));
    assert.equal(await R.restoreAccountAttribution({ storage: st, setAttributes: recorder(), getAccessToken: jwt, fetch: f }), 'restored');
    assert.equal(local(st).code, 'ANA-YT');
    assert.equal(await R.isReferralLocked(st), want, `locked ${locked}`);
  }
  // The same code already on the phone gets only the flag.
  const st = memStorage({ [R.REFERRAL_KEY]: stored('ANA-YT', { source: 'link', benefitText: 'b' }) });
  await R.restoreAccountAttribution({ storage: st, setAttributes: recorder(), getAccessToken: jwt, fetch: mockFetch(() => ({ body: { code: 'ANA-YT', source: 'link', locked: true } })) });
  assert.equal(local(st).benefitText, 'b');
  assert.equal(local(st).locked, true);
});

// --- Aplicar on a locked record ---

test('RK-6: Aplicar with a locked record is refused on the phone: no server, no RevenueCat, nothing written', async () => {
  const before = stored('ANA-YT', { locked: true });
  const st = memStorage({ [R.REFERRAL_KEY]: before });
  const rc = recorder();
  const f = mockFetch(() => ({ body: { valid: true, code: 'BETO-IG', benefit_text: null } }));
  assert.deepEqual(await R.applyReferralCode('beto-ig', { storage: st, setAttributes: rc, fetch: f }), { ok: false, reason: 'locked' });
  assert.equal(f.calls.length, 0);
  assert.equal(rc.calls.length, 0);
  assert.equal(st.m.get(R.REFERRAL_KEY), before);
  assert.equal(st.m.has(R.PENDING_KEY), false);
});

test('RK-7: Aplicar with locked false or unknown works as before', async () => {
  for (const extra of [{ locked: false }, {}]) {
    const st = memStorage({ [R.REFERRAL_KEY]: stored('ANA-YT', extra) });
    const f = mockFetch(() => ({ body: { valid: true, code: 'BETO-IG', benefit_text: null } }));
    const r = await R.applyReferralCode('beto-ig', { storage: st, setAttributes: recorder(), fetch: f });
    assert.equal(r.ok, true);
    assert.equal(local(st).code, 'BETO-IG');
  }
});

// --- Remover ---

const removeFetch = (body, status = 200) => mockFetch((url, opts) => {
  assert.equal(url, R.CREATOR_API);
  assert.equal(opts.method, 'POST');
  assert.equal(opts.headers.Authorization, 'Bearer jwt');
  assert.deepEqual(JSON.parse(opts.body), { op: 'attribution_remove' });
  return { status, body };
});

test('RK-8: signed in, before a purchase (removed:true): the server takes it out, then the phone and RevenueCat (creator_code null)', async () => {
  const st = memStorage({ [R.REFERRAL_KEY]: stored('ANA-IG', { locked: false }), [R.PENDING_KEY]: pending('ANA-IG') });
  const rc = recorder();
  const f = removeFetch({ ok: true, removed: true, recorded_code: null, locked: false });
  assert.deepEqual(await R.removeReferralCode({ storage: st, setAttributes: rc, getAccessToken: jwt, fetch: f }), { ok: true });
  assert.equal(f.calls.length, 1);
  assert.equal(st.m.size, 0);
  assert.deepEqual(rc.calls, [{ creator_code: null, creator_source: null }]);
});

test('RK-9: signed in, after the first purchase (removed:false, recorded_code): the account\'s code stays/comes back, locked; never a null', async () => {
  const st = memStorage({ [R.REFERRAL_KEY]: stored('BETO-IG', { benefitText: 'Beto' }), [R.PENDING_KEY]: pending('BETO-IG') });
  const rc = recorder();
  const f = removeFetch({ ok: true, removed: false, recorded_code: 'ANA-YT', locked: true });
  assert.deepEqual(await R.removeReferralCode({ storage: st, setAttributes: rc, getAccessToken: jwt, fetch: f }), { ok: false, reason: 'locked', code: 'ANA-YT' });
  const rec = local(st);
  assert.equal(rec.code, 'ANA-YT');
  assert.equal(rec.locked, true);
  assert.equal(rec.valid, true);
  assert.equal(st.m.has(R.PENDING_KEY), false, 'the typed code would never be taken: no pending left');
  assert.equal(nullCalls(rc).length, 0);
  assert.deepEqual(rc.calls[rc.calls.length - 1].creator_code, 'ANA-YT');
  // The same code: kept as it was, benefit included, now locked.
  const st2 = memStorage({ [R.REFERRAL_KEY]: stored('ANA-YT', { benefitText: 'b' }) });
  const rc2 = recorder();
  const r2 = await R.removeReferralCode({ storage: st2, setAttributes: rc2, getAccessToken: jwt, fetch: removeFetch({ ok: true, removed: false, recorded_code: 'ANA-YT', locked: true }) });
  assert.equal(r2.reason, 'locked');
  assert.equal(local(st2).benefitText, 'b');
  assert.equal(local(st2).locked, true);
  assert.equal(nullCalls(rc2).length, 0);
  assert.equal(await R.isReferralLocked(st2), true);
});

test('RK-10: signed in, the server has no code (removed:false, recorded_code null): the phone is cleared as today', async () => {
  const st = memStorage({ [R.REFERRAL_KEY]: stored('ANA-IG'), [R.PENDING_KEY]: pending('ANA-IG') });
  const rc = recorder();
  const r = await R.removeReferralCode({ storage: st, setAttributes: rc, getAccessToken: jwt, fetch: removeFetch({ ok: true, removed: false, recorded_code: null, locked: false }) });
  assert.deepEqual(r, { ok: true });
  assert.equal(st.m.size, 0);
  assert.deepEqual(rc.calls, [{ creator_code: null, creator_source: null }]);
});

test('RK-11: the server in production today (no attribution_remove: 403 origin, or 404 / 400): exactly today\'s behaviour', async () => {
  for (const [status, body] of [[403, { error: 'origin' }], [404, { error: 'not_found' }], [400, { error: 'invalid' }]]) {
    const st = memStorage({ [R.REFERRAL_KEY]: stored('ANA-IG'), [R.PENDING_KEY]: pending('ANA-IG') });
    const rc = recorder();
    assert.deepEqual(await R.removeReferralCode({ storage: st, setAttributes: rc, getAccessToken: jwt, fetch: removeFetch(body, status) }), { ok: true }, `${status}`);
    assert.equal(st.m.size, 0);
    assert.deepEqual(rc.calls, [{ creator_code: null, creator_source: null }]);
  }
});

test('RK-12: 401, 503, 500, another 403, network, timeout or an odd answer: nothing cleared, nothing sent to RevenueCat, offline', async () => {
  const cases = [
    () => ({ status: 401, body: { error: 'auth' } }),
    () => ({ status: 503, body: { error: 'unavailable' } }),
    () => ({ status: 500, body: undefined }),
    () => ({ status: 403, body: { error: 'forbidden' } }),
    () => 'offline',
    () => 'hang',
    () => ({ body: undefined }),
    () => ({ body: [1] }),
    () => ({ body: { ok: true } }),
    () => ({ body: { ok: false, error: 'x' } }),
    () => ({ body: { ok: true, removed: false, recorded_code: 'a_b', locked: true } }),
  ];
  for (const [i, c] of cases.entries()) {
    const before = stored('ANA-IG');
    const st = memStorage({ [R.REFERRAL_KEY]: before, [R.PENDING_KEY]: pending('ANA-IG') });
    const rc = recorder();
    const r = await R.removeReferralCode({ storage: st, setAttributes: rc, getAccessToken: jwt, fetch: mockFetch(c), timeoutMs: 20 });
    assert.deepEqual(r, { ok: false, reason: 'offline' }, `case ${i}`);
    assert.equal(st.m.get(R.REFERRAL_KEY), before, `case ${i}: code kept`);
    assert.equal(st.m.get(R.PENDING_KEY), pending('ANA-IG'), `case ${i}: pending kept`);
    assert.equal(rc.calls.length, 0, `case ${i}: RevenueCat untouched`);
  }
});

test('RK-13: not signed in (the code only on the phone, pending): cleared locally as today, no request', async () => {
  for (const getAccessToken of [async () => null, undefined]) {
    const st = memStorage({ [R.REFERRAL_KEY]: stored('ANA-IG'), [R.PENDING_KEY]: pending('ANA-IG') });
    const rc = recorder();
    const f = mockFetch(() => { throw new Error('no request expected'); });
    assert.deepEqual(await R.removeReferralCode({ storage: st, setAttributes: rc, getAccessToken, fetch: f }), { ok: true });
    assert.equal(f.calls.length, 0);
    assert.equal(st.m.size, 0);
    assert.deepEqual(rc.calls, [{ creator_code: null, creator_source: null }]);
  }
  const broken = { getItem: async () => null, setItem: async () => { throw new Error('x'); }, removeItem: async () => { throw new Error('x'); } };
  const failRc = async () => false;
  assert.deepEqual(await R.removeReferralCode({ storage: broken, setAttributes: failRc }), { ok: false, reason: 'save' });
});

test('RK-14: the session changed while the remove was out: nothing changed, offline', async () => {
  const before = stored('ANA-IG');
  const st = memStorage({ [R.REFERRAL_KEY]: before });
  const rc = recorder();
  let n = 0;
  const tok = async () => (n++ === 0 ? 'jwt' : 'other');
  for (const body of [{ ok: true, removed: true, recorded_code: null, locked: false }, { ok: true, removed: false, recorded_code: 'ANA-YT', locked: true }]) {
    n = 0;
    assert.deepEqual(await R.removeReferralCode({ storage: st, setAttributes: rc, getAccessToken: tok, fetch: removeFetch(body) }), { ok: false, reason: 'offline' });
    assert.equal(st.m.get(R.REFERRAL_KEY), before);
    assert.equal(rc.calls.length, 0);
  }
});

// --- the app wiring ---

test('RK-15: referralSync passes the session token to Remover, exposes isReferralLocked, and a thrown error is offline (never a clear)', () => {
  const sync = read('lib', 'referralSync.js');
  const rm = sync.slice(sync.indexOf('export function removeReferralCode'), sync.indexOf('export function loadReferralCode'));
  assert.match(rm, /getAccessToken: sessionAccessToken/);
  assert.match(rm, /fetch: netFetch/);
  assert.match(rm, /\.catch\(\(\) => \(\{ ok: false, reason: 'offline' \}\)\)/);
  assert.match(sync, /export function isReferralLocked\(/);
});

// Since frame 5 was approved (2026-11-30, "1 A") locked is no longer a generic error: Aplicar, Paste and
// Remover read the stored record again and the card turns locked (__tests__/referralCardLocked.test.js).
test('RK-16: the entry offer does not crash on the new reasons: locked turns the card locked, and Remover clears the screen only when it worked', () => {
  assert.match(read('screens', 'EntryOfferScreen.js'), /<ReferralCodeCard\b/, 'the entry offer renders the shared card (decision 209)');
  const src = read('components', 'ReferralCodeCard.js');
  const apply = src.slice(src.indexOf('async function applyCode'), src.indexOf('async function removeCode'));
  assert.match(apply, /r\.reason === 'locked'\) \{ refreshCode\(\); return(?: r)?; \}/);
  const rm = src.slice(src.indexOf('async function removeCode'), src.indexOf('async function pasteCode'));
  assert.match(rm, /const r = await removeReferralCode\(\)/);
  assert.match(rm, /r && r\.ok/);
  assert.match(rm, /refreshCode\(\)/, 'locked: the account\'s code is shown again');
});
