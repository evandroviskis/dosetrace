'use strict';
// One-hand layout, block 3 (founder 2026-12-12): editing a protocol keeps Save top-right (approved
// 2026-09-29) and adds a full-width Save in the bottom footer: same action, same disabled state.
const test = require('node:test');
const assert = require('node:assert/strict');
const { read } = require('./helpers/extractFn');

const SRC = read('screens/ProtocolsScreen.js');

test('ERG-10: the top-right Save stays, with its disabled state', () => {
  assert.match(SRC, /onPress=\{saveProtocol\} disabled=\{saving\} hitSlop=\{\{ top: 12, bottom: 12, left: 12, right: 12 \}\} accessibilityRole="button" accessibilityState=\{\{ disabled: saving, busy: saving \}\}>\s*\{\/\* A-134/);
});

test('ERG-11: a full-width Save sits in the footer while editing, same action and disabled state', () => {
  const i = SRC.indexOf('testID="protocol-edit-save-footer"');
  assert.ok(i > 0);
  const blk = SRC.slice(i, i + 700);
  assert.match(blk, /onPress=\{saveProtocol\} disabled=\{saving\}/);
  assert.match(blk, /t\('save'\)/);
  assert.match(SRC.slice(i - 400, i), /editingId && step < totalSteps/);
  assert.ok(i > SRC.indexOf('</ScrollView>', SRC.lastIndexOf('protocols_summary')), 'after the page content, in the footer area');
  assert.ok(i < SRC.indexOf('<View style={[s.wfoot,'), 'above Back / Next');
});

test('ERG-12: the footer Save uses theme tokens only', () => {
  for (const k of ['wfootSave', 'wfootSaveOff', 'wfootUnder']) {
    const m = SRC.match(new RegExp(`  ${k}: \\{[^\\n]*\\}`))[0];
    assert.ok(!/#[0-9a-fA-F]{3,6}|'white'|'black'|rgba?\(/.test(m), k);
  }
  assert.match(SRC, /wfootSave: \{[^}]*c\.ground/);
});
