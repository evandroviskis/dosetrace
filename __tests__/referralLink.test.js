'use strict';
// A creator's code reaches the account without being typed (founder 2026-11-30; admin-panel spec
// creators-app-side.md AP6/AP7): lib/referralLink.js.
//  - Android (AP7): the Play Install Referrer is read once. It is a utm query string
//    (utm_source=<platform>&utm_medium=creator&utm_campaign=<slug>&utm_content=<CODE-SUF>); only when
//    utm_medium=creator the code comes from utm_content, nothing else is read. A valid code is applied
//    with creator_source 'play_referrer', never over a code she already has; offline = retried later.
//  - iPhone: the dosetrace.io/download page copies "DTCODE:<CODE>"; the app never reads the clipboard
//    by itself: the system Paste button (UIPasteControl) hands the text over, it is parsed and applied.
//    The server only knows typed | link | play_referrer (api/creator.js), so a pasted code is 'link'.
// Storage and the network are mocks; no test depends on a live code.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const L = require('../lib/referralLink');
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
function mockFetch(answer) {
  const calls = [];
  const fn = async (url, opts = {}) => {
    calls.push({ url, opts });
    const a = answer(url, opts);
    if (a === 'offline') throw new TypeError('Network request failed');
    const status = a.status || 200;
    return { ok: status >= 200 && status < 300, status, json: async () => a.body };
  };
  fn.calls = calls;
  return fn;
}
const VALID = mockFetch((url) => ({ body: { valid: true, code: decodeURIComponent(url.split('c=')[1]), platform: 'instagram', benefit_text: null } }));
const UNKNOWN = mockFetch(() => ({ body: { valid: false, reason: 'unknown' } }));
const OFFLINE = mockFetch(() => 'offline');

// The real applyReferralCode with mocks, as lib/referralSync wires it.
function deps({ storage = memStorage(), fetch = VALID, referrer = async () => 'utm_source=instagram&utm_medium=creator&utm_campaign=ana&utm_content=ANA-IG', platform = 'android' } = {}) {
  const attrs = [];
  const flushed = [];
  const reads = [];
  return {
    storage,
    attrs,
    flushed,
    reads,
    platform,
    getInstallReferrer: async () => { reads.push(1); return referrer(); },
    apply: (raw, o) => R.applyReferralCode(raw, { storage, setAttributes: async (a) => { attrs.push(a); return true; }, fetch, now: () => 5, ...o }),
    loadCode: () => R.loadReferralCode(storage),
    flush: async () => { flushed.push(1); return 'pending'; },
    now: () => 7,
  };
}

test('RL-1: the Play referrer gives the code only when utm_medium=creator, from utm_content (plain and URL-encoded)', () => {
  const plain = 'utm_source=instagram&utm_medium=creator&utm_campaign=ana&utm_content=ANA-IG';
  assert.equal(L.parsePlayReferrer(plain), 'ANA-IG');
  assert.equal(L.parsePlayReferrer(encodeURIComponent(plain)), 'ANA-IG', 'encoded once more than expected');
  assert.equal(L.parsePlayReferrer('utm_medium=creator&utm_content=ana-ig'), 'ANA-IG', 'upper-cased like a typed code');
  assert.equal(L.parsePlayReferrer('utm_content=TESTE-YT&utm_medium=creator'), 'TESTE-YT', 'any order');
  assert.equal(L.parsePlayReferrer('utm_medium=Creator&utm_content=ANA10'), 'ANA10', 'medium case does not matter');
  assert.equal(L.parsePlayReferrer('utm_medium=creator&utm_content=ANA%2DIG'), 'ANA-IG', 'an encoded value');
  assert.equal(L.parsePlayReferrer('utm_source=youtube&utm_medium=creator&utm_campaign=ana&utm_content=ANA-YT&utm_term=x&gclid=abc'), 'ANA-YT', 'extra params are ignored');
});

test('RL-2: a referrer without utm_medium=creator, without utm_content, or junk gives nothing', () => {
  for (const bad of [
    'utm_source=google-play&utm_medium=organic', // the default Play referrer
    'utm_source=instagram&utm_campaign=ana&utm_content=ANA-IG', // medium missing
    'utm_medium=cpc&utm_content=ANA-IG', // another medium
    'utm_medium=creators&utm_content=ANA-IG',
    'utm_medium=creator', // content missing
    'utm_medium=creator&utm_content=',
    'utm_medium=creator&utm_content=a_b', // not a code shape
    'utm_medium=creator&utm_content=ANA-IG-X',
    'code=ANA-IG', // not the contract: nothing else is read
    'utm_medium=creator&code=ANA-IG',
    '%E0%A4%A', // malformed encoding
    'utm_medium=creator&utm_content=%E0%A4%A',
    '&&&===',
    '', null, undefined, 42, {},
  ]) assert.equal(L.parsePlayReferrer(bad), null, String(bad));
});

test('RL-3: a valid referrer code is applied once with creator_source play_referrer, then never read again', async () => {
  const d = deps();
  assert.equal(await L.checkPlayReferrerOnce(d), 'applied');
  assert.deepEqual(JSON.parse(d.storage.m.get(R.REFERRAL_KEY)), { code: 'ANA-IG', source: 'play_referrer', savedAt: 5, valid: true, benefitText: null });
  assert.deepEqual(JSON.parse(d.storage.m.get(R.PENDING_KEY)), { code: 'ANA-IG', source: 'play_referrer' }, 'pending for the server record (AP5)');
  assert.deepEqual(d.attrs, [{ creator_code: 'ANA-IG', creator_source: 'play_referrer' }], 'AP4');
  assert.equal(d.flushed.length, 1, 'the record is sent at once when there is a session (pending otherwise)');
  assert.equal(await L.checkPlayReferrerOnce(d), 'done');
  assert.equal(d.reads.length, 1, 'the referrer is read once');
});

test('RL-4: a code she already has (typed or applied) is never overwritten; the referrer is then closed', async () => {
  const typed = JSON.stringify({ code: 'MEU-IG', source: 'typed', savedAt: 1, valid: true, benefitText: null });
  const d = deps({ storage: memStorage({ [R.REFERRAL_KEY]: typed }) });
  assert.equal(await L.checkPlayReferrerOnce(d), 'has_code');
  assert.equal(d.storage.m.get(R.REFERRAL_KEY), typed);
  assert.equal(d.reads.length, 0, 'not even read');
  assert.equal(d.attrs.length, 0);
  assert.equal(await L.checkPlayReferrerOnce(d), 'done');
  // A code typed while the referrer was being checked wins too.
  const st = memStorage();
  const late = deps({ storage: st, referrer: async () => { await st.setItem(R.REFERRAL_KEY, typed); return 'utm_medium=creator&utm_content=ANA-IG'; } });
  assert.equal(await L.checkPlayReferrerOnce(late), 'has_code');
  assert.equal(st.m.get(R.REFERRAL_KEY), typed);
});

test('RL-5: offline (the code check or the referrer service) = retried on a later open; then it applies', async () => {
  const st = memStorage();
  assert.equal(await L.checkPlayReferrerOnce(deps({ storage: st, fetch: OFFLINE })), 'retry');
  assert.equal(st.m.has(R.REFERRAL_KEY), false);
  assert.equal(await L.checkPlayReferrerOnce(deps({ storage: st, referrer: async () => { throw new Error('SERVICE_UNAVAILABLE'); } })), 'retry');
  assert.equal(await L.checkPlayReferrerOnce(deps({ storage: st })), 'applied');
  assert.equal(await L.checkPlayReferrerOnce(deps({ storage: st })), 'done');
});

test('RL-6: the referrer service failing for good stops after a few opens (no read on every open forever)', async () => {
  const st = memStorage();
  const failing = () => deps({ storage: st, referrer: async () => { throw new Error('FEATURE_NOT_SUPPORTED'); } });
  for (let i = 1; i < L.REFERRER_MAX_TRIES; i++) assert.equal(await L.checkPlayReferrerOnce(failing()), 'retry', `try ${i}`);
  assert.equal(await L.checkPlayReferrerOnce(failing()), 'gave_up');
  const d = failing();
  assert.equal(await L.checkPlayReferrerOnce(d), 'done');
  assert.equal(d.reads.length, 0);
});

test('RL-7: no creator code in the referrer, or a code the server refuses, closes it without applying anything', async () => {
  const a = deps({ referrer: async () => 'utm_source=google-play&utm_medium=organic' });
  assert.equal(await L.checkPlayReferrerOnce(a), 'no_code');
  assert.equal(await L.checkPlayReferrerOnce(a), 'done');
  const b = deps({ fetch: UNKNOWN });
  assert.equal(await L.checkPlayReferrerOnce(b), 'refused');
  assert.equal(b.storage.m.has(R.REFERRAL_KEY), false);
  assert.equal(b.attrs.length, 0);
  assert.equal(await L.checkPlayReferrerOnce(b), 'done');
  const c = deps({ referrer: async () => null });
  assert.equal(await L.checkPlayReferrerOnce(c), 'no_code');
});

test('RL-8: only on Android; never throws (broken storage, a throwing apply)', async () => {
  const ios = deps({ platform: 'ios' });
  assert.equal(await L.checkPlayReferrerOnce(ios), 'not_android');
  assert.equal(ios.reads.length, 0);
  assert.equal(ios.storage.m.size, 0);
  assert.equal(await L.checkPlayReferrerOnce({ ...deps(), storage: broken, loadCode: () => R.loadReferralCode(broken) }), 'retry', 'cannot read the flag: try again later');
  const boom = { ...deps(), apply: async () => { throw new Error('x'); } };
  assert.equal(await L.checkPlayReferrerOnce(boom), 'retry');
  assert.equal(await L.checkPlayReferrerOnce({}), 'not_android');
});

test('RL-9: the flag lives on the phone, not the account: a sign-out does not clear it (the referrer belongs to this install)', () => {
  const { ACCOUNT_KEYS } = require('../lib/accountKeys');
  assert.equal(L.REFERRER_CHECKED_KEY, 'dosetrace_play_referrer_checked');
  assert.equal(ACCOUNT_KEYS.includes(L.REFERRER_CHECKED_KEY), false);
});

test('RL-10: the clipboard text DTCODE:<CODE> gives the code (space and case tolerant); anything else gives nothing', () => {
  assert.equal(L.parseClipboardCode('DTCODE:ANA-IG'), 'ANA-IG');
  assert.equal(L.parseClipboardCode('  dtcode : ana-ig \n'), 'ANA-IG');
  assert.equal(L.parseClipboardCode('DtCode:TESTE-YT'), 'TESTE-YT');
  assert.equal(L.parseClipboardCode('DTCODE:ANA10'), 'ANA10');
  for (const bad of ['ANA-IG', 'DTCODE:', 'DTCODE: a_b', 'DTCODE:ANA-IG-X', 'Use DTCODE:ANA-IG', 'DTCODE:ANA-IG extra', 'DTCODE:ANA-IG\nDTCODE:BOB-IG',
    'CODE:ANA-IG', 'https://dosetrace.io/c/ANA-IG', '', '   ', null, undefined, 7, {}]) assert.equal(L.parseClipboardCode(bad), null, String(bad));
});

test('RL-11: the system Paste button hands over the text; a DTCODE is applied as link; anything else is refused without a request', async () => {
  const d = deps();
  assert.deepEqual(await L.applyPastedCode({ type: 'text', text: 'DTCODE:ANA-IG' }, d), { ok: true, code: 'ANA-IG', benefitText: null });
  assert.deepEqual(JSON.parse(d.storage.m.get(R.PENDING_KEY)), { code: 'ANA-IG', source: 'link' }, 'the server takes typed | link | play_referrer only');
  assert.deepEqual(d.attrs, [{ creator_code: 'ANA-IG', creator_source: 'link' }]);
  assert.equal(d.flushed.length, 1);
  const calls = VALID.calls.length;
  const e = deps();
  for (const p of [{ type: 'text', text: 'hello' }, { type: 'image', data: 'x' }, null, 'DTCODE', {}]) {
    assert.deepEqual(await L.applyPastedCode(p, e), { ok: false, reason: 'not_code' });
  }
  assert.equal(VALID.calls.length, calls, 'no request for a text that is not a code');
  assert.equal(e.storage.m.size, 0);
  assert.deepEqual(await L.applyPastedCode('DTCODE:ANA-IG', deps({ fetch: UNKNOWN })), { ok: false, reason: 'unknown' });
  assert.deepEqual(await L.applyPastedCode({ type: 'text', text: 'DTCODE:ANA-IG' }, { ...deps(), apply: async () => { throw new Error('x'); } }), { ok: false, reason: 'offline' }, 'never throws');
});

test('RL-12: the Paste button shows only on iPhone with UIPasteControl (iOS 16+), text on the clipboard and no code yet', () => {
  assert.equal(L.shouldOfferPaste({ platform: 'ios', pasteButtonAvailable: true, hasString: true, hasCode: false }), true);
  assert.equal(L.shouldOfferPaste({ platform: 'ios', pasteButtonAvailable: false, hasString: true, hasCode: false }), false);
  assert.equal(L.shouldOfferPaste({ platform: 'ios', pasteButtonAvailable: true, hasString: false, hasCode: false }), false);
  assert.equal(L.shouldOfferPaste({ platform: 'ios', pasteButtonAvailable: true, hasString: true, hasCode: true }), false);
  assert.equal(L.shouldOfferPaste({ platform: 'android', pasteButtonAvailable: true, hasString: true, hasCode: false }), false);
  assert.equal(L.shouldOfferPaste({}), false);
});

test('RL-13: the app wiring: the referrer runs on open and before the sign-in record; the clipboard is never read silently', () => {
  const sync = read('lib', 'referralSync.js');
  assert.match(sync, /getInstallReferrerAsync\(\)/);
  assert.match(sync, /Clipboard\.hasStringAsync\(\)/);
  assert.match(sync, /Clipboard\.isPasteButtonAvailable/);
  for (const silent of ['getStringAsync', 'getUrlAsync', 'getImageAsync']) assert.doesNotMatch(sync, new RegExp(silent), `${silent} reads the clipboard (iOS shows the paste prompt)`);
  const app = read('App.js');
  assert.match(app, /checkPlayReferrerOnce\(\)/, 'on app open');
  assert.match(app, /checkPlayReferrerOnce\(\)\.catch\(\(\) => \{\}\)\.then\(\(\) => syncAccountReferral\(\)\)/, 'at sign-in the referrer code is in before the record goes to the server (syncAccountReferral flushes it first)');
  assert.doesNotMatch(app, /await checkPlayReferrerOnce/, 'never holds the sign-in');
});
