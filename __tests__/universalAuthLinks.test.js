'use strict';
// Panel nº 216 (founder 2026-12-03), live user who could not sign in on iPhone: iOS never offered to
// save her password and every emailed link opened in Safari, because the app had no associated
// domains and Android had no verified app link. Three things are proven here:
//  1. app.json declares webcredentials + applinks for dosetrace.io (iOS) and a verified https intent
//     filter for dosetrace.io/auth/reset and /auth/confirm (Android), next to the dosetrace:// scheme;
//  2. an https://dosetrace.io/auth/reset|confirm link that opens the app is routed exactly like the
//     dosetrace://reset-password|confirm-email one (lib/recoveryFlow authLinkKind, used by App.js);
//  3. the sign-in / sign-up / reset fields carry the content types iOS needs to offer to save.
// The site part (/.well-known/apple-app-site-association, assetlinks.json, /auth/* pages) is the
// Painel session's.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const R = require('../lib/recoveryFlow');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const expo = JSON.parse(read('app.json')).expo;

test('216: iOS associated domains for password saving (webcredentials) and universal links (applinks)', () => {
  const d = (expo.ios && expo.ios.associatedDomains) || [];
  assert.ok(d.includes('webcredentials:dosetrace.io'), 'webcredentials:dosetrace.io');
  assert.ok(d.includes('applinks:dosetrace.io'), 'applinks:dosetrace.io');
  assert.equal(expo.ios.bundleIdentifier, 'io.outcom.dosetrace');
});

test('216: Android verified app link for https://dosetrace.io/auth/reset and /auth/confirm, the dosetrace:// scheme kept', () => {
  assert.equal(expo.scheme, 'dosetrace', 'the custom scheme still opens the app');
  const filters = (expo.android && expo.android.intentFilters) || [];
  const f = filters.find((x) => x.autoVerify === true && (x.data || []).some((d) => d.scheme === 'https' && d.host === 'dosetrace.io'));
  assert.ok(f, 'an autoVerify https intent filter for dosetrace.io');
  assert.equal(f.action, 'VIEW');
  assert.deepEqual([...f.category].sort(), ['BROWSABLE', 'DEFAULT']);
  const prefixes = f.data.filter((d) => d.scheme === 'https' && d.host === 'dosetrace.io').map((d) => d.pathPrefix).sort();
  assert.deepEqual(prefixes, ['/auth/confirm', '/auth/reset'], 'only the auth paths open the app (the rest of the site stays in the browser)');
  assert.equal(expo.android.package, 'io.outcom.dosetrace');
});

test('216: the https auth links are routed like the dosetrace:// ones', () => {
  // Before: App.js looked for "reset-password" / "confirm-email" in the URL, so the https links did nothing.
  assert.equal(R.authLinkKind('dosetrace://reset-password?token_hash=T&type=recovery'), 'reset');
  assert.equal(R.authLinkKind('dosetrace://confirm-email#access_token=A&refresh_token=B'), 'confirm');
  assert.equal(R.authLinkKind('dosetrace://auth-callback?code=C'), 'apple');
  assert.equal(R.authLinkKind('https://dosetrace.io/auth/reset?token_hash=T&type=recovery'), 'reset');
  assert.equal(R.authLinkKind('https://dosetrace.io/auth/reset/?token_hash=T&type=recovery'), 'reset');
  assert.equal(R.authLinkKind('https://dosetrace.io/auth/confirm?token_hash=T&type=signup'), 'confirm');
  assert.equal(R.authLinkKind('https://dosetrace.io/auth/confirm?token_hash=T&type=email'), 'confirm');
  assert.equal(R.authLinkKind('https://dosetrace.io/auth/confirm#error=access_denied&error_description=expired'), 'confirm');
  // One confirm page for every email type (Supabase's own template): a recovery hash is a reset.
  assert.equal(R.authLinkKind('https://dosetrace.io/auth/confirm?token_hash=T&type=recovery'), 'reset');
  // Anything else on the site, another host or another scheme is not an auth link.
  assert.equal(R.authLinkKind('https://dosetrace.io/download'), null);
  assert.equal(R.authLinkKind('https://dosetrace.io/auth/resetx?token_hash=T'), null);
  assert.equal(R.authLinkKind('https://evil.example/auth/reset?token_hash=T&type=recovery'), null);
  assert.equal(R.authLinkKind('https://dosetrace.io.evil.example/auth/reset?token_hash=T'), null);
  assert.equal(R.authLinkKind('dosetrace://today'), null);
  assert.equal(R.authLinkKind(''), null);
  assert.equal(R.authLinkKind(null), null);
  // The token is read the same way from both shapes.
  assert.deepEqual(R.parseAuthLink('https://dosetrace.io/auth/reset?token_hash=T9&type=recovery'), { tokenHash: 'T9', type: 'recovery' });
  assert.equal(R.linkKey('https://dosetrace.io/auth/reset?token_hash=T9&type=recovery'), 'th:T9');
});

test('216: App.js routes emailed links through authLinkKind (no hand-written URL checks left)', () => {
  const app = read('App.js');
  assert.match(app, /const kind = authLinkKind\(u\);/);
  assert.ok(!/u\.includes\('reset-password'\)/.test(app), 'the old dosetrace://-only check is gone');
  assert.ok(!/u\.includes\('confirm-email'\)/.test(app));
});

test('216: sign-in / sign-up / reset fields carry the types iOS needs to offer to save the password', () => {
  const auth = read('screens/AuthScreen.js');
  // The account field is the username for Password AutoFill (Apple: use .username even for an email).
  assert.match(auth, /label=\{t\('onboarding_email'\)\}[\s\S]{0,600}textContentType="username"/);
  assert.match(auth, /autoComplete=\{isSignIn \? 'current-password' : 'new-password'\}/);
  assert.match(auth, /textContentType=\{isSignIn \? 'password' : 'newPassword'\}/);
  const reset = read('screens/ResetPasswordScreen.js');
  assert.equal((reset.match(/textContentType="newPassword"/g) || []).length, 2);
  assert.equal((reset.match(/autoComplete="new-password"/g) || []).length, 2);
});
