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
  assert.match(PS, /const doseMissingNow = doseMissingFor\(dose, language, editedProtocol\(editingId, protocols, endedProtocols\)\)/);
  assert.match(PS, /function goNext\(\) \{[\s\S]*?if \(step === 3 && doseMissingNow\) \{\s*showMissingDose\(\);\s*return;\s*\}/);
  assert.match(PS, /async function saveProtocol\(arg\) \{[\s\S]*?if \(doseMissingNow\) \{\s*setStep\(3\);\s*showMissingDose\(\);\s*return;\s*\}/);
  assert.match(PS, /function showMissingDose\(\) \{\s*setWizSheet\(\{ title: t\('protocols_missing_dose'\), body: t\('protocols_missing_dose_msg'\)/);
  assert.equal((PS.match(/joinMeta\(/g) || []).length >= 2, true, 'both card lines');
  assert.doesNotMatch(PS, /\{sz \? `\$\{sz\} · ` : ''\}\s*\{isInjectable/);
});

// Review 2026-12-13: an insulin has no fixed dose on purpose (DI-12, lib/insulinCreate), so changing an insulin's
// reminder time must save with the dose empty; every other protocol keeps the required dose.
test('doseMissingFor: an insulin never needs a dose, every other protocol does', () => {
  const { doseMissingFor } = require('../lib/protocolDose');
  const insulin = { id: 1, name: 'Lantus', is_insulin: 1, dose: null };
  const other = { id: 2, name: 'Semaglutida', dose: 0.25 };
  assert.equal(doseMissingFor('', 'pt', insulin), false);
  assert.equal(doseMissingFor('', 'pt', other), true);
  assert.equal(doseMissingFor('', 'pt', null), true, 'a new protocol');
  assert.equal(doseMissingFor('0,5', 'pt', other), false);
});

test('an insulin with no dose: editing its time writes the time, never a dose', () => {
  const { formFromProtocol, editPatch, newProtocolForm } = require('../lib/protocolForm');
  const p = { id: 1, name: 'Lantus', type: 'rtu', is_insulin: 1, insulin_kind: 'basal', dose: null, dose_unit: 'U', times: '08:00', doses_per_day: 1, interval_days: 1 };
  const before = formFromProtocol(p, null, new Date(), 'pt');
  assert.equal(before.dose, '');
  const after = { ...before, doseTimes: ['21:00'], dose: '' };
  const patch = editPatch(before, after, () => 'Diariamente', 'pt');
  assert.equal('dose' in patch, false, JSON.stringify(patch));
  assert.ok(newProtocolForm);
});

test('the wizard asks for the dose only through doseMissingFor with the protocol being edited', () => {
  const PS = read('screens/ProtocolsScreen.js');
  assert.match(PS, /const doseMissingNow = doseMissingFor\(dose, language, editedProtocol\(editingId, protocols, endedProtocols\)\)/);
  assert.doesNotMatch(PS, /const doseMissingNow = doseMissing\(dose, language\)/);
});

test('review fix 3: an ENDED insulin being edited does not ask for a dose either (the lookup covers active + ended)', () => {
  const { editedProtocol, doseMissingFor } = require('../lib/protocolDose');
  const ended = { id: 7, name: 'Lantus', is_insulin: 1, insulin_kind: 'basal', dose: null };
  const active = { id: 3, name: 'Zinc', dose: 5 };
  assert.equal(editedProtocol(7, [active], [ended]), ended);
  assert.equal(editedProtocol(3, [active], [ended]), active);
  assert.equal(editedProtocol(null, [active], [ended]), undefined);
  assert.equal(doseMissingFor('', 'pt', editedProtocol(7, [active], [ended])), false);
  assert.equal(doseMissingFor('', 'pt', editedProtocol(3, [active], [ended])), true);
});
