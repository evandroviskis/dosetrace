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

const U = 'user-1';
const KEY = 'sb-x-auth-token';
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
const jwt = () => `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({ sub: U, exp: Math.round(Date.now() / 1000) + 3600, aud: 'authenticated' })}.sig`;
const user = { id: U, aud: 'authenticated', email: 'a@x.io' };
const json = (b) => new Response(JSON.stringify(b), { status: 200, headers: { 'Content-Type': 'application/json' } });

// The Duo as App.js wires it: the real auth client, SIGNED_IN reads the flag at once (noteExplicitSignIn),
// then the device step runs for that sign-in.
function duoAuth(duo) {
  const mem = {};
  const st = { getItem: async (k) => mem[k] ?? null, setItem: async (k, v) => { mem[k] = v; }, removeItem: async (k) => { delete mem[k]; } };
  const fetchStub = async (input) => {
    const u = String(input && input.url ? input.url : input);
    if (/\/verify/.test(u)) return json({ access_token: jwt(), refresh_token: 'rt', token_type: 'bearer', expires_in: 3600, expires_at: Math.round(Date.now() / 1000) + 3600, user });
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
  explicit: false, userId: U, flow: duo.flow, gate: (ctx) => duo.flow.gate(U, ctx), startSync: () => {},
  isLocalEmpty: () => false, fullImport: async () => {}, requestSync: () => {}, reload: () => {},
});

test('a phone replaced by another one, signed in again by an emailed link, becomes the active phone with no old notice', async () => {
  const cloud = makeDeviceCloud();
  cloud.addUser(U);
  const kv = memKv(); // survives the sign-out, as the app's device state does
  const duo = phone(cloud, 'dev-DUO', U, { kv, session: '2026-10-15T08:00:00.000Z' });
  assert.equal((await duo.signIn()).go, true);
  const iphone = phone(cloud, 'dev-IPHONE', U, { session: '2026-10-15T09:00:00.000Z' });
  assert.equal((await iphone.signIn()).go, true); // the iPhone replaces the Duo
  assert.equal((await duo.gate('foreground')).reason, 'verdict', 'the Duo is told it was replaced');
  assert.equal((await duo.state()).verdict.kind, 'replaced');
  await duo.flow.finishVerdict(); // "Continue": signed out
  // the new session of the same phone (same Keychain id, same storage), created after the iPhone's
  const duo2 = phone(cloud, 'dev-DUO', U, { kv, session: '2026-10-15T10:00:00.000Z' });

  const { c, explicit } = duoAuth(duo2);
  await c.initialize();
  const r = await (async () => { X.beginExplicitSignIn(); try { return await c.verifyOtp({ token_hash: 'abc', type: 'magiclink' }); } finally { X.endExplicitSignIn(); } })(); // as App.js's confirm branch does
  assert.equal(r.error, null);
  assert.equal(explicit(), true, 'the link sign-in is the person\'s own sign-in');
  const s = await step(duo2);
  assert.equal(s.held, false, 'no old notice');
  assert.equal((await duo2.state()).verdict, null);
  assert.equal((await duo2.gate('foreground')).go, true, 'the Duo syncs again');
  assert.equal((await iphone.gate('foreground')).reason, 'verdict', 'the other phone is now the replaced one');
  assert.equal(X.isExplicitSignIn(), false, 'the flag is ended');
});

test('without the flag the same link sign-in only checks and gets the old verdict (the defect)', async () => {
  const cloud = makeDeviceCloud();
  cloud.addUser(U);
  const kv = memKv();
  const duo = phone(cloud, 'dev-DUO', U, { kv, session: '2026-10-15T08:00:00.000Z' });
  await duo.signIn();
  await phone(cloud, 'dev-IPHONE', U, { session: '2026-10-15T09:00:00.000Z' }).signIn();
  await duo.gate('foreground');
  await duo.flow.finishVerdict();
  const duo2 = phone(cloud, 'dev-DUO', U, { kv, session: '2026-10-15T10:00:00.000Z' });
  const { c } = duoAuth(duo2);
  await c.initialize();
  await c.verifyOtp({ token_hash: 'abc', type: 'magiclink' }); // not armed
  const s = await step(duo2);
  assert.equal(s.held, true);
});

test('wired: App.js arms the flag around the link sign-in on a phone with no session', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', 'App.js'), 'utf8');
  assert.match(app, /beginExplicitSignIn\(\);\s+const \{ ok, error \} = await exchangeAuthCodeFromUrl\(u\);\s+endExplicitSignIn\(\);/);
});
