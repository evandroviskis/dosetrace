'use strict';
// DI-9, iOS Duo 2026-12-18: the answer "Nao" to "E uma insulina?" stayed for the life of the screen: after closing the new
// protocol sheet and opening it again, typing the same unknown name never asked again. A new protocol is a new question:
// resetForm (the start of every new protocol) forgets the earlier "Nao".
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '..', 'screens', 'ProtocolsScreen.js'), 'utf8');

test('resetForm forgets the earlier Nao answer', () => {
  const start = src.indexOf('function resetForm()');
  const body = src.slice(start, src.indexOf('function getCompoundKeys()'));
  assert.ok(start > 0);
  assert.match(body, /setInsulinNo\(null\)/);
});
