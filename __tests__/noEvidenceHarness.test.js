'use strict';
// Found 2026-12-03: commit 9c855ee3 (panel 219) carried the evidence-only harness of the "Leituras com IA"
// captures into App.js: a once-per-launch jump to the entry offer and the paywall 2.5 s and 4.5 s after the
// navigator is ready, and those two screens added to the signed-out first-launch stack. A real user would
// have been thrown onto the offer and the paywall at every launch. Evidence patches live only in a scratch
// copy of the bundle, never in the repo.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('NEH-1: no evidence harness in App.js: no jump to the offer or the paywall at launch', () => {
  const app = read('App.js');
  assert.doesNotMatch(app, /__evidence/);
  assert.doesNotMatch(app, /source: 'evidence'/);
  const ready = app.slice(app.indexOf('const onRootNavReady = useCallback'), app.indexOf('}, [flushPendingNav]);'));
  assert.ok(ready.length > 0, 'onRootNavReady found');
  assert.doesNotMatch(ready, /setTimeout|navigate\('EntryOffer'|navigate\('Paywall'/);
});

test('NEH-2: the signed-out first launch has the onboarding only (no entry offer or paywall before an account)', () => {
  const app = read('App.js');
  const start = app.indexOf('// First launch: the value-first intro flow');
  const end = app.indexOf(') : accountHeld ?', start);
  assert.ok(start > 0 && end > start, 'the first-launch branch found');
  const branch = app.slice(start, end);
  assert.match(branch, /<Stack\.Screen name="OnboardingFlow">/);
  assert.doesNotMatch(branch, /name="EntryOffer"|name="Paywall"/);
});

test('NEH-3: no source file carries a global evidence flag', () => {
  const dirs = ['screens', 'components', 'lib'];
  const hits = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.js$/.test(e.name) && /global\.__evidence/.test(read(p))) hits.push(p);
    }
  };
  dirs.forEach(walk);
  assert.deepEqual(hits, []);
});
