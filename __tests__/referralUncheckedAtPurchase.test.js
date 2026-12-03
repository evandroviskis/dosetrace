'use strict';
// Gate B (b019bb42): a creator-API outage never blocks a sale. A code typed but not applied, whose check
// failed at purchase (offline / save), goes ahead with the purchase and is kept UNCHECKED on the phone
// (lib/referralCode deferReferralCode, its own key). The existing pending path checks it later:
// flushPendingAttribution (every app open, after sign-in, before a purchase) asks the server first
// (GET op=code, the same check as Aplicar); only a valid answer applies it (RevenueCat + pending record
// + POST), unknown / ended drop it, offline keeps it for the next open. An unchecked code never reaches
// RevenueCat before the server said it is valid. It is an account key (goes on an intended sign-out).
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../lib/referralCode');
const { ACCOUNT_KEYS } = require('../lib/accountKeys');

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
// GET op=code answers `check`; POST op=attribution records it.
function server(check) {
  const calls = [];
  const fn = async (url, opts = {}) => {
    calls.push({ url, method: opts.method });
    if (check === 'offline') throw new TypeError('Network request failed');
    if ((opts.method || 'GET') === 'GET') {
      const body = check === 'valid' ? { valid: true, code: 'ANA-IG' } : { valid: false, reason: check };
      return { ok: true, status: 200, json: async () => body };
    }
    const b = JSON.parse(opts.body);
    return { ok: true, status: 200, json: async () => ({ ok: true, recorded: true, code: b.code, recorded_code: b.code, creator_source: b.source, locked: false }) };
  };
  fn.calls = calls;
  return fn;
}
const token = async () => 'tok';

test('RU-1: deferReferralCode keeps a well-shaped code unchecked (its own key, never the applied one); a bad shape is not kept', async () => {
  const storage = memStorage();
  assert.equal(await R.deferReferralCode(' ana-ig ', { storage }), true);
  assert.equal(JSON.parse(storage.m.get(R.UNCHECKED_KEY)).code, 'ANA-IG');
  assert.equal(storage.m.has(R.REFERRAL_KEY), false, 'not applied');
  assert.equal(storage.m.has(R.PENDING_KEY), false, 'not a verified pending record');
  assert.equal(await R.loadReferralCode(storage), null);
  assert.equal(await R.deferReferralCode('a', { storage: memStorage() }), false);
});

test('RU-2: the next flush checks it first; valid → applied, sent to RevenueCat and recorded; the unchecked record goes', async () => {
  const storage = memStorage();
  await R.deferReferralCode('ANA-IG', { storage });
  const rc = recorder();
  const f = server('valid');
  assert.equal(await R.flushPendingAttribution({ storage, setAttributes: rc, getAccessToken: token, fetch: f }), 'recorded');
  assert.equal(f.calls[0].method, 'GET', 'the server check comes before anything is sent');
  assert.ok(f.calls.some((c) => c.method === 'POST'));
  assert.equal((await R.loadReferralCode(storage)).code, 'ANA-IG');
  assert.equal(storage.m.has(R.UNCHECKED_KEY), false);
  assert.ok(rc.calls.length > 0 && rc.calls.every((a) => a.creator_code === 'ANA-IG'));
});

test('RU-3: offline again → kept for the next open; nothing goes to RevenueCat or the server record', async () => {
  const storage = memStorage();
  await R.deferReferralCode('ANA-IG', { storage });
  const rc = recorder();
  const f = server('offline');
  assert.equal(await R.flushPendingAttribution({ storage, setAttributes: rc, getAccessToken: token, fetch: f }), 'none');
  assert.equal(rc.calls.length, 0, 'an unchecked code never reaches RevenueCat');
  assert.ok(f.calls.every((c) => (c.method || 'GET') === 'GET'), 'no POST of an unchecked code');
  assert.equal(JSON.parse(storage.m.get(R.UNCHECKED_KEY)).code, 'ANA-IG');
  assert.equal(await R.loadReferralCode(storage), null);
});

for (const reason of ['unknown', 'ended']) {
  test(`RU-4: the server says ${reason} → dropped, nothing applied or sent`, async () => {
    const storage = memStorage();
    await R.deferReferralCode('ANA-IG', { storage });
    const rc = recorder();
    assert.equal(await R.flushPendingAttribution({ storage, setAttributes: rc, getAccessToken: token, fetch: server(reason) }), 'none');
    assert.equal(storage.m.has(R.UNCHECKED_KEY), false);
    assert.equal(rc.calls.length, 0);
    assert.equal(await R.loadReferralCode(storage), null);
  });
}

test('RU-5: a locked code on the phone (bought with it) drops the unchecked one without asking', async () => {
  const storage = memStorage({ [R.REFERRAL_KEY]: JSON.stringify({ code: 'BETO', source: 'typed', savedAt: 1, valid: true, locked: true }) });
  await R.deferReferralCode('ANA-IG', { storage });
  const rc = recorder();
  const f = server('valid');
  await R.flushPendingAttribution({ storage, setAttributes: rc, getAccessToken: token, fetch: f });
  assert.equal(storage.m.has(R.UNCHECKED_KEY), false);
  assert.equal((await R.loadReferralCode(storage)).code, 'BETO');
  assert.equal(rc.calls.length, 0);
});

test('RU-6: Aplicar of a valid code later clears an older unchecked one (the newer code is the one she meant)', async () => {
  const storage = memStorage();
  await R.deferReferralCode('OLD1', { storage });
  const r = await R.applyReferralCode('ANA-IG', { storage, setAttributes: recorder(), fetch: server('valid') });
  assert.equal(r.ok, true);
  assert.equal(storage.m.has(R.UNCHECKED_KEY), false);
});

test('RU-7: the unchecked code is an account key (goes with the account on an intended sign-out)', () => {
  assert.equal(R.UNCHECKED_KEY, 'dosetrace_referral_unchecked');
  assert.ok(ACCOUNT_KEYS.includes(R.UNCHECKED_KEY));
});
