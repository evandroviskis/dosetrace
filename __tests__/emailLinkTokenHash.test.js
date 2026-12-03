'use strict';
// Live-user sign-in problem, 2026-12-03 (one real user, iPhone + iPad on the same account): every
// emailed link today carries a PKCE code, and a PKCE code can only be exchanged (a) on the device that
// asked for the email (the code verifier lives in that device's Keychain) and (b) within 5 minutes of
// the request (the server's flow state). Server logs: the account was created on one device and the
// confirm link opened on the other (no exchange possible: verifier missing); a reset link opened 5 min
// 11 s after the request failed with "flow_state_expired".
//
// The fix the app needs whatever the email template does: understand a link that carries a TOKEN HASH
// (?token_hash=...&type=...) and verify it with verifyOtp, which needs no code verifier and has no
// 5-minute flow-state window (it lasts as long as the email OTP). Older shapes (code, tokens) still work.
// Runs the real parseAuthLink / linkKey, the real exchangeAuthCodeFromUrl and the real
// openRecoveryLink over the real GoTrueClient (auth-js 2.101.1) and a fake Supabase.
const test = require('node:test');
const assert = require('node:assert/strict');
const { GoTrueClient } = require('@supabase/auth-js');
const R = require('../lib/recoveryFlow');
const SW = require('../lib/signInWork');
const { loadFn } = require('./helpers/extractFn');

test.afterEach(() => { SW.setSignInHandler(null); });

const KEY = 'sb-x-auth-token';
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
const jwt = (sub) => `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({ sub, exp: Math.round(Date.now() / 1000) + 3600, aud: 'authenticated' })}.sig`;
const user = { id: 'u7', aud: 'authenticated', email: 'someone@x.io' };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// A fake Supabase: POST /verify with the right token_hash answers a session; /token (a PKCE exchange)
// is recorded so a test can prove none was attempted.
function fakeServer(goodHash) {
  const s = { verify: [], token: 0 };
  s.fetch = async (input, init) => {
    const u = String(input && input.url ? input.url : input);
    if (/\/auth\/v1\/verify/.test(u)) {
      const body = JSON.parse((init && init.body) || '{}');
      s.verify.push(body);
      if (body.token_hash !== goodHash) return json({ code: 403, error_code: 'otp_expired', msg: 'Email link is invalid or has expired' }, 403);
      return json({ access_token: jwt('u7'), refresh_token: 'rt1', token_type: 'bearer', expires_in: 3600, expires_at: Math.round(Date.now() / 1000) + 3600, user });
    }
    if (/\/token/.test(u)) { s.token += 1; return json({ error: 'unexpected' }, 400); }
    if (/\/auth\/v1\/user/.test(u)) return json(user);
    return json({}, 404);
  };
  return s;
}

function client(server, mem = {}) {
  const st = { getItem: async (k) => mem[k] ?? null, setItem: async (k, v) => { mem[k] = v; }, removeItem: async (k) => { delete mem[k]; } };
  return new GoTrueClient({ url: 'https://x.supabase.co/auth/v1', storageKey: KEY, storage: st, autoRefreshToken: false, persistSession: true, detectSessionInUrl: false, flowType: 'pkce', fetch: server.fetch });
}

test('parseAuthLink reads a token-hash link (query or fragment) and keeps the older shapes', () => {
  assert.deepEqual(R.parseAuthLink('dosetrace://reset-password?token_hash=TH1&type=recovery'), { tokenHash: 'TH1', type: 'recovery' });
  assert.deepEqual(R.parseAuthLink('dosetrace://confirm-email#token_hash=TH2&type=email'), { tokenHash: 'TH2', type: 'email' });
  assert.deepEqual(R.parseAuthLink('dosetrace://confirm-email?token_hash=TH3'), { tokenHash: 'TH3', type: null });
  // An error on the link still wins; the PKCE code and the token shape are unchanged.
  assert.deepEqual(R.parseAuthLink('dosetrace://reset-password?token_hash=TH1&error_description=Email+link+is+invalid'), { error: 'Email link is invalid' });
  assert.deepEqual(R.parseAuthLink('dosetrace://reset-password?code=abc'), { code: 'abc' });
  assert.equal(R.linkKey('dosetrace://reset-password?token_hash=TH1&type=recovery'), 'th:TH1');
});

test('a confirm link with a token hash signs in on a device that never asked for it (no code verifier), once', async () => {
  const server = fakeServer('GOOD');
  const c = client(server); // empty storage: this phone did not sign up, no code verifier here
  const runs = [];
  const onSignedIn = (session) => { SW.noteSignedIn(); runs.push(session.user.id); };
  SW.setSignInHandler(onSignedIn);
  c.onAuthStateChange((e, session) => { if (e === 'SIGNED_IN' && session?.user?.id) onSignedIn(session); });
  const exchange = loadFn('lib/supabase.js', 'export async function exchangeAuthCodeFromUrl(', 'exchangeAuthCodeFromUrl', {
    supabase: { auth: c },
    setSessionSignedIn: SW.setSessionSignedIn,
  });
  const r = await exchange('dosetrace://confirm-email?token_hash=GOOD&type=email');
  assert.deepEqual(r, { ok: true });
  assert.equal(server.token, 0, 'no PKCE exchange');
  assert.deepEqual(server.verify.map((b) => [b.token_hash, b.type]), [['GOOD', 'email']]);
  assert.deepEqual(runs, ['u7']);
  // A used / expired hash reports the error instead of doing nothing.
  const bad = await exchange('dosetrace://confirm-email?token_hash=OLD&type=signup');
  assert.ok(bad.error);
  assert.equal(server.verify[1].type, 'signup');
});

test('a reset link with a token hash opens the reset in the isolated client, with no code verifier and no 5-minute window', async () => {
  const server = fakeServer('RESET');
  const written = [];
  const open = loadFn('lib/recoveryLink.js', 'export async function openRecoveryLink(', 'openRecoveryLink', {
    parseAuthLink: R.parseAuthLink,
    buildPending: R.buildPending,
    supabase: { auth: { storageKey: KEY } },
    SecureStoreAdapter: { getItem: async () => null, removeItem: async () => {} },
    isolatedClient: () => ({ auth: client(server) }), // the real one is a supabase client
    writePending: async (p) => { written.push(p); },
  });
  const r = await open('dosetrace://reset-password?token_hash=RESET&type=recovery');
  assert.ok(r.pending, JSON.stringify(r));
  assert.equal(r.pending.userId, 'u7');
  assert.equal(r.pending.refresh_token, 'rt1');
  assert.equal(written.length, 1);
  assert.equal(server.token, 0);
  assert.deepEqual(server.verify.map((b) => [b.token_hash, b.type]), [['RESET', 'recovery']]);
  // The reset path always verifies as a recovery, whatever type the link names.
  await open('dosetrace://reset-password?token_hash=RESET&type=email');
  assert.equal(server.verify[1].type, 'recovery');
  // A dead hash comes back as an error (App.js shows the link-failed sheet).
  const bad = await open('dosetrace://reset-password?token_hash=GONE&type=recovery');
  assert.ok(bad.error);
});

// Council 1.3.2 (senior + QA, 2026-12-03): a confirm link tapped while ANOTHER account is signed in used
// to be dropped ("the server confirmed before redirecting" holds for PKCE, not for a token hash: nothing
// is confirmed until verifyOtp runs). It is now verified in an isolated client: the address is
// confirmed and the account the app is signed in to is untouched.
test('a token-hash confirm link while signed in is verified in an isolated client, never in the main one', async () => {
  const server = fakeServer('CONF');
  const fs = require('node:fs');
  const path = require('node:path');
  const mainCalls = [];
  const confirm = loadFn('lib/recoveryLink.js', 'export async function confirmLinkIsolated(', 'confirmLinkIsolated', {
    parseAuthLink: R.parseAuthLink,
    isolatedClient: () => ({ auth: client(server) }),
    withLinkCeiling: R.withLinkCeiling,
    supabase: { auth: new Proxy({}, { get: (_, k) => { mainCalls.push(k); return () => ({}); } }) },
  });
  assert.deepEqual(await confirm('dosetrace://confirm-email?token_hash=CONF&type=signup'), { ok: true });
  assert.deepEqual(server.verify.map((b) => [b.token_hash, b.type]), [['CONF', 'signup']]);
  // An unknown type falls back to email, like the signed-out path.
  await confirm('https://dosetrace.io/auth/confirm?token_hash=CONF&type=weird');
  assert.equal(server.verify[1].type, 'email');
  assert.ok((await confirm('dosetrace://confirm-email?token_hash=OLD&type=email')).error);
  // A PKCE link: nothing to do (the server already confirmed), no network call.
  const before = server.verify.length;
  assert.deepEqual(await confirm('dosetrace://confirm-email?code=abc'), { ok: true, skipped: true });
  assert.equal(server.verify.length, before);
  assert.deepEqual(mainCalls, [], 'the main client is never touched');
  // App.js: the signed-in confirm branch goes through it.
  const app = fs.readFileSync(path.join(__dirname, '..', 'App.js'), 'utf8');
  const branch = app.slice(app.indexOf('if (isConfirm) {'), app.indexOf('const { ok, error } = await exchangeAuthCodeFromUrl(u);'));
  assert.match(branch, /if \(hasSession\) \{[\s\S]*await confirmLinkIsolated\(u\)/);
});

// Gate B (c7cde9db, LOW): the isolated verify of a confirm link had no ceiling; a network that is up but
// carries nothing held it forever and the link could not be tapped again. verifyOtp now races 10 s and
// answers { error: { message: 'timeout' } }, which isTransientLinkError lets be tapped again.
test('GB-L1: confirmLinkIsolated gives up after the ceiling with a transient timeout error', async () => {
  assert.equal(R.LINK_CEILING_MS, 10000);
  assert.equal(R.isTransientLinkError({ message: 'timeout' }), true, 'the link can be tapped again');
  // withLinkCeiling: the answer when it comes in time, the timeout error otherwise.
  assert.deepEqual(await R.withLinkCeiling(Promise.resolve({ data: 1 }), 50), { data: 1 });
  assert.deepEqual(await R.withLinkCeiling(new Promise(() => {}), 10), { error: { message: 'timeout' } });
  const hang = { auth: { verifyOtp: () => new Promise(() => {}), signOut: async () => ({}) } };
  const confirm = loadFn('lib/recoveryLink.js', 'export async function confirmLinkIsolated(', 'confirmLinkIsolated', {
    parseAuthLink: R.parseAuthLink,
    isolatedClient: () => hang,
    withLinkCeiling: (p) => R.withLinkCeiling(p, 20),
    supabase: {},
  });
  const t0 = Date.now();
  const r = await confirm('dosetrace://confirm-email?token_hash=SLOW&type=signup');
  assert.deepEqual(r, { error: { message: 'timeout' } });
  assert.ok(Date.now() - t0 < 1000);
  assert.equal(R.isTransientLinkError(r.error), true);
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'lib', 'recoveryLink.js'), 'utf8');
  const fn = src.slice(src.indexOf('export async function confirmLinkIsolated('), src.indexOf('async function writePending('));
  assert.match(fn, /await withLinkCeiling\(temp\.auth\.verifyOtp\(/);
  assert.match(src, /import \{[^}]*withLinkCeiling[^}]*\} from '\.\/recoveryFlow'/);
});

// Gate B (c7cde9db, LOW): the isolated verify of a confirm link left a live throwaway session on the
// server. After it worked, the temp client signs out (scope local), best effort and not awaited; never
// the main client, never after a failed verify.
test('GB-L2: after a confirm link worked, the throwaway session is signed out on the temp client only, not awaited', async () => {
  const server = fakeServer('CONF');
  const signOuts = [];
  const gc = client(server);
  gc.signOut = (o) => { signOuts.push(o); return new Promise(() => {}); }; // never answers: not awaited
  const mainCalls = [];
  const confirm = loadFn('lib/recoveryLink.js', 'export async function confirmLinkIsolated(', 'confirmLinkIsolated', {
    parseAuthLink: R.parseAuthLink,
    isolatedClient: () => ({ auth: gc }),
    withLinkCeiling: R.withLinkCeiling,
    supabase: { auth: new Proxy({}, { get: (_, k) => { mainCalls.push(k); return () => ({}); } }) },
  });
  assert.deepEqual(await confirm('dosetrace://confirm-email?token_hash=CONF&type=signup'), { ok: true });
  assert.deepEqual(signOuts, [{ scope: 'local' }]);
  // A failed verify: no session, nothing to sign out.
  assert.ok((await confirm('dosetrace://confirm-email?token_hash=OLD&type=signup')).error);
  assert.equal(signOuts.length, 1);
  // A sign-out that fails (rejects or throws) changes nothing.
  gc.signOut = () => Promise.reject(new Error('net'));
  assert.deepEqual(await confirm('dosetrace://confirm-email?token_hash=CONF&type=signup'), { ok: true });
  gc.signOut = () => { throw new Error('sync'); };
  assert.deepEqual(await confirm('dosetrace://confirm-email?token_hash=CONF&type=signup'), { ok: true });
  assert.deepEqual(mainCalls, [], 'the main client is never touched');
  await new Promise((r) => setImmediate(r)); // an unhandled rejection would fail the run
});
