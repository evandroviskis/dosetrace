'use strict';
// Android 2026-12-13: a new protocol (Pronto para uso, Cipionato de testosterona) went past "Detalhes da dose"
// with the dose empty and saved; the card read "Dose de  mg · Diariamente" (blank value, double space).
// No signed spec makes the dose optional, and every later part needs it (the curve, "Hora da dose", the draw,
// the vial count): Next on the dose step and Save stop on the "Falta a dose" sheet until a dose is typed. A
// protocol already stored without one (old or synced rows) never prints an empty dose phrase on its card.
const test = require('node:test');
const assert = require('node:assert/strict');
const { doseMissing, hasDose, joinMeta } = require('../lib/protocolDose');
const { read } = require('./helpers/extractFn');

test('doseMissing: empty, spaces, zero, text and a minus are missing; a typed number is not (app language)', () => {
  for (const v of ['', '  ', '0', '0,0', 'abc', null, undefined, '-5']) assert.equal(doseMissing(v, 'pt'), true, String(v));
  for (const v of ['100', '0,5', '1.250', 100, 0.25]) assert.equal(doseMissing(v, 'pt'), false, String(v));
  assert.equal(doseMissing('0.5', 'en'), false);
  assert.equal(doseMissing('1,125', 'pt'), false);
});

test('hasDose reads a stored row: a positive number or numeric string', () => {
  assert.equal(hasDose({ dose: 100 }), true);
  assert.equal(hasDose({ dose: '0.5' }), true);
  for (const d of [null, undefined, '', 0, '0', 'x']) assert.equal(hasDose({ dose: d }), false, String(d));
});

test('joinMeta joins what is there with " · ": no empty piece, no double space', () => {
  assert.equal(joinMeta(['', 'Dose de 100 mg', 'Diariamente']), 'Dose de 100 mg · Diariamente');
  assert.equal(joinMeta(['10 ml', '', 'Diariamente']), '10 ml · Diariamente');
  assert.equal(joinMeta([null, '', undefined]), '');
});

test('the wizard stops on the dose step (Next, Save) and the cards use the helpers', () => {
  const PS = read('screens/ProtocolsScreen.js');
  assert.match(PS, /const doseMissingNow = doseMissing\(dose, language\)/);
  assert.match(PS, /function goNext\(\) \{[\s\S]*?if \(step === 3 && doseMissingNow\) \{\s*showMissingDose\(\);\s*return;\s*\}/);
  assert.match(PS, /async function saveProtocol\(arg\) \{[\s\S]*?if \(doseMissingNow\) \{\s*setStep\(3\);\s*showMissingDose\(\);\s*return;\s*\}/);
  assert.match(PS, /function showMissingDose\(\) \{\s*setWizSheet\(\{ title: t\('protocols_missing_dose'\), body: t\('protocols_missing_dose_msg'\)/);
  assert.equal((PS.match(/joinMeta\(/g) || []).length >= 2, true, 'both card lines');
  assert.doesNotMatch(PS, /\{sz \? `\$\{sz\} · ` : ''\}\s*\{isInjectable/);
});
