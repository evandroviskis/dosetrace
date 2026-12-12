'use strict';
// Android walk 2: the sheet's PDF button never spins forever when the Premium check does not answer.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { withTimeout } = require('../lib/withTimeout');
const SHEET = fs.readFileSync(path.join(__dirname, '..', 'screens/components/InsulinConsultSheet.js'), 'utf8');

test('withTimeout: the answer when it comes in time, the fallback when it never comes or fails', async () => {
  assert.equal(await withTimeout(Promise.resolve(true), 50, 'late'), true);
  assert.equal(await withTimeout(new Promise(() => {}), 20, 'late'), 'late');
  assert.equal(await withTimeout(Promise.reject(new Error('x')), 50, 'failed'), 'failed');
});

test('the sheet: the Premium check is raced against a timeout, ends in a neutral error, and always frees the buttons', () => {
  assert.match(SHEET, /withTimeout\(hasPremium\(\), \d+, null\)/);
  assert.match(SHEET, /setBusy\('pdf'\)[\s\S]*withTimeout/, 'the PDF button shows its spinner only while the check runs');
  assert.match(SHEET, /premium === null\) \{ setBusy\(null\); failed\(\)/, 'no answer: a neutral error, never the paywall by guess');
  assert.match(SHEET, /finally \{ setBusy\(null\); \}|setBusy\(null\);\s*\n\s*\}\s*\n\s*\n\s*return \(/);
  // CSV never asks Premium.
  const csvPath = SHEET.slice(SHEET.indexOf('async function share(kind)'), SHEET.indexOf("setBusy(kind)"));
  assert.ok(csvPath.includes("kind === 'pdf'"), 'only the PDF asks Premium');
});

test('iOS walk 2: the sheet\'s PDF gate opens the insulin diary preview, not the records one', () => {
  const body = fs.readFileSync(path.join(__dirname, '..', 'screens/BodyScreen.js'), 'utf8');
  assert.match(body, /<InsulinConsultSheet[^\n]*onPremium=\{\(\) => setPreviewKey\('insulinpdf'\)\}/);
  const fp = fs.readFileSync(path.join(__dirname, '..', 'components/FeaturePreviews.js'), 'utf8');
  assert.match(fp, /key: 'insulinpdf'[^\n]*ins_pdf_prev_title[^\n]*ins_pdf_prev_body/);
});
