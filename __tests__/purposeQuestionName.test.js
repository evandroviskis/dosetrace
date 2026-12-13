'use strict';
// iPhone 2026-12-12: "Para que você usa Testosterone Cypionate?" on a protocol named "Cipionato de testosterona".
// The question names the product the way the rest of the app does: the translated catalogue compound when there
// is one (protocolDisplayName rule), else what the person typed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { purposeName } = require('../lib/protocolPurpose');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const t = (k) => ({ c_cyp: 'Cipionato de testosterona' }[k] || k);

test('purposeName: a catalogue compound shows its translation, a typed name stays as typed', () => {
  assert.equal(purposeName('Testosterone Cypionate', 'c_cyp', t), 'Cipionato de testosterona');
  assert.equal(purposeName('Meu manipulado', null, t), 'Meu manipulado');
  assert.equal(purposeName('', null, t), '');
});

test('both question sites pass the compound id and the tiles title uses purposeName', () => {
  const tiles = read('components/PurposeTiles.js');
  assert.match(tiles, /purposeName\(name, compoundId, t\)/);
  assert.match(read('screens/ProtocolsScreen.js'), /<PurposeTiles key=\{type[^>]*name=\{name\} compoundId=\{compoundId\}/);
  assert.match(read('screens/components/ProtocolAssistant.js'), /name=\{conv\.draft\.name\}\s*compoundId=\{conv\.draft\.compoundId \|\| null\}/);
});
