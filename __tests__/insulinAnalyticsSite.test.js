'use strict';
// DI-22 / DI-23a (plan section 3a): an insulin row sends no analytics dose event at any call site, and
// asks no injection-site question (DI-36 is not approved). Both read lib/insulinFlag, the one reader
// of is_insulin.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { needsSiteQuestion } = require('../lib/siteQuestion');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('site question: asked for an injectable as before, never for an insulin', () => {
  assert.equal(needsSiteQuestion('rtu'), true);
  assert.equal(needsSiteQuestion('recon', { type: 'recon', is_insulin: 0 }), true);
  assert.equal(needsSiteQuestion('oral'), false);
  assert.equal(needsSiteQuestion('rtu', { type: 'rtu', is_insulin: 1 }), false);
  assert.equal(needsSiteQuestion('rtu', { type: 'rtu', is_insulin: '1' }), false);
});

test('site question: every caller that has the protocol hands it over', () => {
  for (const f of ['screens/TodayScreen.js', 'screens/LogScreen.js', 'lib/notificationActions.js', 'lib/notifications.js']) {
    const calls = read(f).split('\n').filter((l) => /needsSiteQuestion\(/.test(l) && !/import /.test(l));
    assert.ok(calls.length, f);
    for (const l of calls) assert.match(l, /needsSiteQuestion\([^)]*,\s*[\w.?]+\)/, `${f}: ${l.trim()}`);
  }
});

test('analytics: every Analytics.doseLogged call site is guarded by isInsulinProtocol on the same line', () => {
  const files = ['screens/TodayScreen.js', 'lib/notificationActions.js'];
  let n = 0;
  for (const f of files) {
    for (const l of read(f).split('\n')) {
      if (!/Analytics\.doseLogged\(/.test(l)) continue;
      n += 1;
      assert.match(l, /isInsulinProtocol\(/, `${f}: ${l.trim()}`);
    }
    assert.match(read(f), /require\('\.\/insulinFlag'\)|from '\.\/insulinFlag'|from '\.\.\/lib\/insulinFlag'/, `${f} imports the flag reader`);
  }
  assert.equal(n, 3, 'the three call sites of the plan (Taken, Pular, notification Taken)');
});

test('analytics: no other file fires the dose event', () => {
  const walk = (d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  const hits = ['screens', 'lib', 'components'].flatMap(walk).filter((f) => /\.js$/.test(f) && /doseLogged\(/.test(read(f)) && f !== 'lib/analytics.js');
  assert.deepEqual(hits.sort(), ['lib/notificationActions.js', 'screens/TodayScreen.js']);
});
