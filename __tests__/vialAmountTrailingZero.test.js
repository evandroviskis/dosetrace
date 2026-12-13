'use strict';
// Found on the iPhone Duo simulator 2026-12-03 (OB-25, a protocol saved by the onboarding, pt): the protocol
// page and its card read "10,0 mg frasco" where Android reads "10 mg frasco". The form saves the amount and
// the dose as numbers; on iOS the local database keeps the number 10 as the text "10.0" (seen in its
// protocols table), and the page printed it as stored. Founder 2026-10-02: a shown amount drops its trailing
// zeros (lib/doseMath trimZeros, already used for the diluent and the concentration).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'screens', 'ProtocolsScreen.js'), 'utf8');
const { decimalText } = require('../lib/localeFormat');
const { trimZeros } = require('../lib/doseMath');

test('VTZ-1: a stored "10.0" reads "10" and "0.250" reads "0,25"; "0.25" and "1.5" stay', () => {
  assert.equal(decimalText(trimZeros('10.0'), 'pt'), '10');
  assert.equal(decimalText(trimZeros('0.250'), 'pt'), '0,25');
  assert.equal(decimalText(trimZeros('0.25'), 'pt'), '0,25');
  assert.equal(decimalText(trimZeros(1.5), 'en'), '1.5');
});

test('VTZ-2: the vial amount (card, page title line, Compound amount row) and the dose (card, title line, Desired dose row) are drawn through trimZeros', () => {
  assert.doesNotMatch(SRC, /decimalText\(p\.amount, language\)/, 'no raw vial amount');
  assert.doesNotMatch(SRC, /decimalText\(p\.dose, language\)/, 'no raw dose');
  assert.match(SRC, /return `\$\{decimalText\(trimZeros\(p\.amount\), language\)\}\\u00A0\$\{unitText\(p\.unit \|\| 'mg', language\)\} \$\{t\('protocols_vial_noun'\)\}`;/);
  assert.match(SRC, /label: t\('protocols_compound_amount'\), value: `\$\{decimalText\(trimZeros\(p\.amount\), language\)\}/);
  assert.match(SRC, /label: t\('protocols_desired_dose'\), value: `\$\{decimalText\(trimZeros\(p\.dose\), language\)\}/);
  assert.equal((SRC.match(/const amount = `\$\{decimalText\(trimZeros\(p\.dose\), language\)\}/g) || []).length, 1, 'doseTextOf is the one place the dose is drawn on a card');
});
