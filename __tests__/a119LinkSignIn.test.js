'use strict';
// AD-77 / A-119: signing in AGAIN on a phone the server marked as replaced makes it the active phone
// and shows no old notice — also through an emailed link (sign-up confirmation, magic link), which used
// to be read as a silent check and got the old verdict back.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { GoTrueClient } = require('@supabase/auth-js');
const { makeDeviceCloud } = require('./helpers/syncHarness');
const { phone, memKv } = require('./helpers/devicePhone');
const X = require('../lib/explicitSignIn');
const { signInDeviceStep } = require('../lib/signInDevice');
const { confirmLinkSignIn, shouldArmLinkSignIn } = require('../lib/confirmLinkSignIn');
const { loadFn } = require('./helpers/extractFn');

const U = 'user-1';
const KEY = 'sb-x-auth-token';
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
const jwt = () => `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({ sub: U, exp: Math.round(Date.now() / 1000) + 3600, aud: 'authenticated' })}.sig`;
const user = { id: U, aud: 'authenticated', email: 'a@x.io' };
const json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });

// The Duo as App.js wires it: the real auth client, SIGNED_IN reads the flag at once (noteExplicitSignIn),
// then the device step runs for that sign-in.
function duoAuth(duo) {
  const mem = {};
  const st = { getItem: async (k) => mem[k] ?? null, setItem: async (k, v) => { mem[k] = v; }, removeItem: async (k) => { delete mem[k]; } };
  const fetchStub = async (input, init) => {
    const u = String(input && input.url ? input.url : input);
    if (/\/verify/.test(u) && /BAD/.test(String(init && init.body))) return json({ code: 403, error_code: 'otp_expired', msg: 'Email link is invalid or has expired' }, 403);
    if (/\/verify|\/token/.test(u)) return json({ access_token: jwt(), refresh_token: 'rt', token_type: 'bearer', expires_in: 3600, expires_at: Math.round(Date.now() / 1000) + 3600, user });
    return json(user);
  };
  const c = new GoTrueClient({ url: 'https://x.supabase.co/auth/v1', storageKey: KEY, storage: st, autoRefreshToken: false, persistSession: true, detectSessionInUrl: false, fetch: fetchStub });
  let explicit = null;
  c.onAuthStateChange((e, session) => {
    if (e === 'SIGNED_IN' && session?.user?.id) {
      explicit = X.consumeExplicitSignIn();
      if (explicit) duo.flow.noteExplicitSignIn(session.user.id);
    }
  });
  return { c, explicit: () => explicit };
}
const step = (duo, explicit) => signInDeviceStep({
  explicit, userId: U, flow: duo.flow, gate: (ctx) => duo.flow.gate(U, ctx), startSync: () => {},
  isLocalEmpty: () => false, fullImport: async () => {}, requestSync: () => {}, reload: () => {},
});

// The real exchangeAuthCodeFromUrl over this phone's auth client, and the real confirmLinkSignIn.
function wire(auth, flowType) {
  const exchange = loadFn('lib/supabase.js', 'export async function exchangeAuthCodeFromUrl(', 'exchangeAuthCodeFromUrl', {
    supabase: { auth: auth.c },
    setSessionSignedIn: async (a, t) => a.setSession(t),
  });
  return exchange;
}
const goodLink = 'dosetrace://confirm-email?token_hash=abc&type=magiclink';
const pkceLink = 'dosetrace://confirm-email?code=pkce-1';
const badLink = 'dosetrace://confirm-email?token_hash=BAD&type=magiclink';

async function replacedDuo() {
  const cloud = makeDeviceCloud();
  cloud.addUser(U);
  const kv = memKv(); // survives the sign-out, as the app's device state does
  const duo = phone(cloud, 'dev-DUO', U, { kv, session: '2026-10-15T08:00:00.000Z' });
  assert.equal((await duo.signIn()).go, true);
  const iphone = phone(cloud, 'dev-IPHONE', U, { session: '2026-10-15T09:00:00.000Z' });
  assert.equal((await iphone.signIn()).go, true); // the iPhone replaces the Duo
  assert.equal((await duo.gate('foreground')).reason, 'verdict', 'the Duo is told it was replaced');
  await duo.flow.finishVerdict(); // "Continue": signed out
  const duo2 = phone(cloud, 'dev-DUO', U, { kv, session: '2026-10-15T10:00:00.000Z' });
  return { duo2, iphone };
}
const noSession = { session: null, error: null };

for (const [name, link] of [['token hash', goodLink], ['PKCE code', pkceLink]]) {
  test('a phone replaced by another one, signed in again by an emailed link (' + name + '), becomes the active phone with no old notice', async () => {
    const { duo2, iphone } = await replacedDuo();
    const auth = duoAuth(duo2);
    await auth.c.initialize();
    const r = await confirmLinkSignIn({ url: link, sessionResult: noSession, exchange: wire(auth) });
    assert.equal(r.ok, true);
    assert.equal(auth.explicit(), true, 'the link sign-in is the person\'s own sign-in');
    const s = await step(duo2, auth.explicit());
    assert.equal(s.held, false, 'no old notice');
    assert.equal((await duo2.state()).verdict, null);
    assert.equal((await duo2.gate('foreground')).go, true, 'the Duo syncs again');
    assert.equal((await iphone.gate('foreground')).reason, 'verdict', 'the other phone is now the replaced one');
    assert.equal(X.isExplicitSignIn(), false, 'the flag is ended');
  });
}

test('a link that fails takes nothing and leaves the flag off', async () => {
  const { duo2, iphone } = await replacedDuo();
  const auth = duoAuth(duo2);
  await auth.c.initialize();
  const r = await confirmLinkSignIn({ url: badLink, sessionResult: noSession, exchange: wire(auth) });
  assert.equal(r.ok, undefined);
  assert.ok(r.error);
  assert.equal(auth.explicit(), null, 'no sign-in, nothing taken');
  assert.equal(X.isExplicitSignIn(), false, 'the flag ends even on a failed link');
  assert.equal((await iphone.gate('foreground')).go, true, 'the other phone is still the active one');
});

test('a phone with a session never arms the flag (App.js verifies the link in the isolated client)', () => {
  assert.equal(shouldArmLinkSignIn({ session: { user: { id: U } }, error: null }), false);
  const app = fs.readFileSync(path.join(__dirname, '..', 'App.js'), 'utf8');
  assert.match(app, /if \(hasSession\) \{\s+const r = await confirmLinkIsolated\(u\);[\s\S]*?return;\s+\}[\s\S]*?confirmLinkSignIn\(/, 'the session branch returns before the sign-in');
});

test('a session read that failed counts as a session: never a takeover on a maybe', async () => {
  const armed = [];
  const r = await confirmLinkSignIn({
    url: goodLink, sessionResult: { session: null, error: new Error('storage unreadable') },
    exchange: async () => { armed.push(X.isExplicitSignIn()); return { ok: true }; },
  });
  assert.deepEqual(armed, [false], 'the flag is not armed');
  assert.equal(r.ok, true);
  assert.equal(shouldArmLinkSignIn({ session: null, error: null }), true);
  assert.equal(shouldArmLinkSignIn({ session: null, error: new Error('x') }), false);
});

test('without the flag the same link sign-in only checks and gets the old verdict (the defect)', async () => {
  const { duo2 } = await replacedDuo();
  const auth = duoAuth(duo2);
  await auth.c.initialize();
  const r = await wire(auth)(goodLink); // not armed
  assert.deepEqual(r, { ok: true });
  assert.equal(auth.explicit(), false);
  const s = await step(duo2, auth.explicit());
  assert.equal(s.held, true);
});

test('wired: App.js sends the confirm link through confirmLinkSignIn with the real exchange and the session read result', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', 'App.js'), 'utf8');
  assert.match(app, /confirmLinkSignIn\(\{\s+url: u, sessionResult, exchange: exchangeAuthCodeFromUrl \}\)/);
  assert.match(app, /readSession = \(\) => supabase\.auth\.getSession\(\)\.then\(\(\{ data, error \}\)/);
  assert.doesNotMatch(app, /beginExplicitSignIn\(\);\s+const \{ ok, error \} = await exchangeAuthCodeFromUrl/);
});
