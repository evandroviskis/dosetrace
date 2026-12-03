// Item 216 (founder 2026-12-03, app 214-216 "3 sim"): the site serves the files that let the iPhone keep the password
// (webcredentials) and open /auth/reset and /auth/confirm in the app (applinks / Android App Links). Values from the app
// session (commit 26245e5b): team A4X4HHAKG7, bundle and package io.outcom.dosetrace, Play signing + EAS upload keys.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const WEB = path.join(__dirname, '..', 'web');
const APP = 'A4X4HHAKG7.io.outcom.dosetrace';

test('216: apple-app-site-association — no extension, JSON, webcredentials and applinks only for /auth/reset* and /auth/confirm*', () => {
  const j = JSON.parse(fs.readFileSync(path.join(WEB, '.well-known', 'apple-app-site-association'), 'utf8'));
  assert.deepEqual(j.webcredentials, { apps: [APP] });
  assert.equal(j.applinks.details.length, 1);
  assert.deepEqual(j.applinks.details[0].appIDs, [APP]);
  assert.deepEqual(j.applinks.details[0].components, [{ '/': '/auth/reset*' }, { '/': '/auth/confirm*' }]);
});

test('216: assetlinks.json — the app package, both certificate fingerprints, links and login credentials', () => {
  const j = JSON.parse(fs.readFileSync(path.join(WEB, '.well-known', 'assetlinks.json'), 'utf8'));
  assert.equal(j.length, 1);
  assert.deepEqual(j[0].relation, ['delegate_permission/common.handle_all_urls', 'delegate_permission/common.get_login_creds']);
  assert.equal(j[0].target.namespace, 'android_app');
  assert.equal(j[0].target.package_name, 'io.outcom.dosetrace');
  assert.deepEqual(j[0].target.sha256_cert_fingerprints, [
    'EF:A6:B3:B0:2B:01:9E:59:50:98:CE:9E:86:4A:2E:18:AC:7A:EF:BA:7D:2C:7F:42:BB:4D:E8:C0:54:04:29:4F',
    'A9:19:04:42:7C:E7:77:34:6C:E0:C0:42:DD:4A:C0:1B:01:90:3A:9E:EF:5C:30:49:66:95:E6:D4:9C:97:14:44',
  ]);
  for (const f of j[0].target.sha256_cert_fingerprints) assert.match(f, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
});

test('216: vercel serves both files as application/json, never redirected', () => {
  const v = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'vercel.json'), 'utf8'));
  for (const src of ['/.well-known/apple-app-site-association', '/.well-known/assetlinks.json']) {
    const h = (v.headers || []).find((x) => x.source === src);
    assert.ok(h, src);
    assert.equal(h.headers.find((x) => x.key === 'Content-Type').value, 'application/json');
    assert.ok(!(v.redirects || []).some((r) => r.source.startsWith('/.well-known')), 'no redirect');
  }
});
