'use strict';
// Found 2026-12-19: renaming an insulin protocol back to "Lantus" in Edit protocol opened the create-insulin
// path and made a SECOND protocol. An edit always updates the same protocol: the insulin path is for new ones only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const PS = fs.readFileSync(path.join(__dirname, '..', 'screens/ProtocolsScreen.js'), 'utf8');
const body = (name) => { const i = PS.indexOf('function ' + name + '('); assert.ok(i > 0, name); return PS.slice(i, i + 900); };

test('picking a catalog insulin while editing never opens the insulin create path', () => {
  const b = body('selectCompound');
  assert.match(b, /if \(!editingId && isCatalogInsulinId\(key\)\)/);
});

test('typing a catalog insulin name while editing never opens the insulin create path', () => {
  const b = body('addCustomCompound');
  assert.match(b, /if \(!editingId && catalogInsulinForName\(custom\)\)/);
});

test('no other door into the insulin path is open while editing', () => {
  // the question under the name field and the type tile are already create-only
  assert.match(PS, /const insQName = \(!editingId &&/);
  assert.match(PS, /\.\.\.\(!editingId \? \[\{ val: 'insulin'/);
  assert.match(PS, /\{!editingId && aiDoor\('finish'/);
});
