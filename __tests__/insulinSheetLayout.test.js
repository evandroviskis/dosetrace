'use strict';
// Android + iOS walks: the keypad sits under the field it types into; the hint is not at the end; the check line
// aligns with the card's content; labels have room above their fields; the note's border is on a View.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'screens/components/InsulinSheets.js'), 'utf8');
const dose = SRC.slice(SRC.indexOf('export function InsulinDoseSheet'), SRC.indexOf('export function InsulinEditSheet'));

test('Concluir dose: the units keypad comes right after the insulin rows (with the "type the units" hint above it), the glucose keypad under the glucose field', () => {
  const iRows = dose.indexOf('{insulins.map((p) => {');
  const iHint = dose.indexOf("t('ins_units_needed')");
  const iKpUnits = dose.indexOf("active !== 'g' && <Keypad");
  const iWhen = dose.indexOf("t('ins_when')");
  const iGlucose = dose.indexOf("t('ins_glucose_opt')");
  const iKpG = dose.indexOf("active === 'g' && unit && <Keypad");
  assert.ok(iRows < iHint && iHint < iKpUnits && iKpUnits < iWhen, 'rows, hint, keypad, then When');
  assert.ok(iGlucose < iKpG && iKpG < dose.indexOf('picks.filter((x) => x.on).map'), 'glucose keypad right under the glucose field');
  assert.equal((dose.match(/<Keypad/g) || []).length, 2);
});

test('the check line aligns with the card content, the site label has room above its field, the note border is on a View', () => {
  assert.match(SRC, /check: \{[^}]*marginLeft: 12 \}/);
  assert.match(SRC, /siteBlock: \{ gap: 6 \}/);
  assert.match(SRC, /<View key=\{'site' \+ p\.id\} style=\{s\.siteBlock\}>/);
  assert.match(SRC, /function NoteField[\s\S]*<View style=\{s\.note\}>\s*<TextInput style=\{s\.noteIn\}/);
  assert.match(SRC, /noteIn: \{[^}]*padding: 0/);
  assert.doesNotMatch(SRC, /<TextInput style=\{s\.note\}/);
});
