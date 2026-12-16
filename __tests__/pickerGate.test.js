'use strict';
// Two taps 0.15 s apart opened the native date / time picker twice, stacked (Editar protocolo, passo do cronograma).
// Behaviour tests on lib/pickerGate plus source pins: every opener of a native picker goes through openPicker.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createPickerGate, WINDOW_MS } = require('../lib/pickerGate');

const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

test('a second tap 150 ms after the first opens nothing, even when the state has not committed (isOpen still false)', () => {
  let clock = 1000;
  const gate = createPickerGate(() => clock);
  let opened = 0;
  assert.equal(gate.open(false, () => { opened += 1; }), true);
  clock += 150;
  assert.equal(gate.open(false, () => { opened += 1; }), false);
  assert.equal(opened, 1);
});

test('while a picker is open a tap opens nothing; after it closed (and the window passed) it opens again', () => {
  let clock = 0;
  const gate = createPickerGate(() => clock);
  let opened = 0;
  const go = (isOpen) => gate.open(isOpen, () => { opened += 1; });
  assert.equal(go(false), true);
  clock += 5000;
  assert.equal(go(true), false, 'open: ignored');
  assert.equal(go(false), true, 'closed again: opens');
  assert.equal(opened, 2);
  clock += WINDOW_MS;
  assert.equal(go(false), true, 'the window is short: a deliberate second opening works');
});

const SITES = [
  ['screens/ProtocolsScreen.js', 2],
  ['screens/components/OnboardingProtocolSteps.js', 2],
  ['screens/components/MealTimesSheet.js', 1],
  ['screens/components/InsulinSheets.js', 1],
  ['screens/components/InsulinCreateFlow.js', 1],
  ['screens/components/DoseEditSheet.js', 2],
  ['screens/SerumCurveScreen.js', 1],
  ['screens/components/CalculatorSection.js', 2],
];
for (const [file, min] of SITES) {
  test(`${file}: the buttons that open a picker go through openPicker`, () => {
    const src = read(file);
    assert.ok(src.includes("from '../lib/pickerGate'") || src.includes("from '../../lib/pickerGate'"), 'imports the gate');
    const n = (src.match(/openPicker\(/g) || []).length;
    assert.ok(n >= min, `at least ${min} opener(s) gated, found ${n}`);
  });
}

test('the start-date button of Editar protocolo is no toggle (a second tap never closes the picker under the first)', () => {
  assert.ok(!/setShowStartPicker\(v => !v\)/.test(read('screens/ProtocolsScreen.js')));
});
