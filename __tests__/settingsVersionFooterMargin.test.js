'use strict';
// Found on the iPhone Duo simulator 2026-12-18: at the foot of Ajustes the version line and "Nao e aconselhamento
// medico. Apenas para fins informativos." ran to the left edge of the screen (no side margin): the centered text had
// no horizontal padding while every row above keeps 16 to 20 pt.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '../screens/SettingsScreen.js'), 'utf8');

test('the version footer keeps the screen margin on both sides', () => {
  const m = src.match(/^  version: \{(.*)\},$/m);
  assert.ok(m, 'style version exists');
  assert.match(m[1], /paddingHorizontal: 20/);
});
