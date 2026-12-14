'use strict';
// Review finding: "The glucose of 95 mg/dL stays in the diary." reads wrong in English (glucose is the substance);
// the measurement is "the glucose reading". The other five languages already read natively.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '..', 'i18n', 'translations.js'), 'utf8');
const lines = src.split('\n').filter((l) => l.includes('log_delete_glucose_kept:'));

test('English says glucose reading; six languages keep the {value} {unit} placeholders', () => {
  assert.equal(lines.length, 6);
  assert.match(lines[0], /"The glucose reading of \{value\} \{unit\} stays in the diary\."/);
  lines.forEach((l) => { assert.match(l, /\{value\}/); assert.match(l, /\{unit\}/); });
});
