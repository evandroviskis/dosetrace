'use strict';
// iPhone re-check DI-9: typing an unknown name ("Zorbalix") never showed "É uma insulina?" because the name field
// is select-first (name stays '' until a suggestion or the add row is tapped) and the question read only `name`.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const D = require('../lib/insulinDiary');
const PS = fs.readFileSync(path.join(__dirname, '..', 'screens', 'ProtocolsScreen.js'), 'utf8');

test('the question is about the typed text when nothing is committed and no catalog suggestion matches', () => {
  assert.equal(D.insulinQuestionName({ typed: 'Zorbalix', suggestionCount: 0 }), 'Zorbalix');
  assert.equal(D.insulinQuestionName({ typed: '  Zorbalix ', suggestionCount: 0 }), 'Zorbalix');
  assert.equal(D.insulinQuestionName({ typed: 'Te', suggestionCount: 3 }), '');
  assert.equal(D.insulinQuestionName({ typed: 'Z', suggestionCount: 0 }), '');
  assert.equal(D.insulinQuestionName({ typed: '', suggestionCount: 0 }), '');
  assert.equal(D.insulinQuestionName({ compoundId: 'x', typed: 'Zorbalix' }), '');
  assert.equal(D.insulinQuestionName({ name: 'Zorbalix', typed: 'Zorbalix', suggestionCount: 1 }), 'Zorbalix');
});

test('the same condition the screen uses asks for an unknown typed name and never for a catalog insulin', () => {
  const ask = (typed) => { const n = D.insulinQuestionName({ typed, suggestionCount: 0 }); return !!n && D.needsInsulinQuestion({ compoundId: null, name: n }, { isKnownName: () => false }); };
  assert.equal(ask('Zorbalix'), true);
  assert.equal(ask('Lantus'), false);
});

test('the screen feeds the typed text into the question and answers with that name', () => {
  assert.match(PS, /insulinQuestionName\(\{ compoundId, name, typed: searchQuery, suggestionCount:/);
  assert.match(PS, /startFromName\(\{ name: insQName \}/);
  assert.match(PS, /setInsulinNo\(insQName\)/);
});
