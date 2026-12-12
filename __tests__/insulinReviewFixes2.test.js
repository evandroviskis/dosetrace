'use strict';
// Senior review fixes (2026-12-12): edit-sheet discard question, failed delete says so, switching an insulin OFF
// goes through the free-plan gate. (Fix 1, the stored unit kept on an edit: __tests__/insulinDiarySync.test.js.)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const D = require('../lib/insulinDiary');

test('fix 1: an amount edit keeps the stored unit (COALESCE), never forces U', () => {
  const src = read('lib/insulinDiaryStore.js');
  assert.match(src, /dose_unit = COALESCE\(dose_unit, 'U'\)/);
  assert.doesNotMatch(src, /dose_unit = 'U', dose_edited/);
});

test('fix 2: the edit sheet asks before discarding when anything changed (scrim, X, back, escape)', () => {
  const src = read('screens/components/InsulinSheets.js');
  const edit = src.slice(src.indexOf('export function InsulinEditSheet'));
  assert.match(edit, /<DTSheet config=\{discardEdit\}/);
  assert.equal((edit.match(/onPress=\{tryCloseEdit\}/g) || []).length, 2, 'scrim and X');
  assert.match(edit, /onRequestClose=\{tryCloseEdit\}/);
  assert.match(edit, /onAccessibilityEscape=\{tryCloseEdit\}/);
  assert.match(edit, /JSON\.stringify\(draft\) !== JSON\.stringify\(initial\)/);
  assert.doesNotMatch(edit, /onPress=\{onClose\}|onRequestClose=\{onClose\}/);
});

test('fix 3: a failed delete shows the app error sheet, nothing is announced as deleted', () => {
  const src = read('screens/components/InsulinDiarySection.js');
  const fn = src.slice(src.indexOf('function doDelete(row)'), src.indexOf('async function saveEdit'));
  assert.match(fn, /catch \(err\)[^]*setConfirm\(errorSheet\(t, 'save'/);
  assert.match(fn, /afterWrite\(\)/);
  assert.ok(fn.indexOf("errorSheet(t, 'save'") < fn.indexOf('afterWrite()'), 'error returns before the success path');
  assert.match(src, /import \{ errorSheet \} from '..\/..\/lib\/errorSheet'/);
});

test('fix 4: switchOffBlocks — the freed insulin counts as a normal protocol', () => {
  const ins = (id) => ({ id, is_insulin: 1, active: 1 });
  const oth = (id) => ({ id, type: 'oral', active: 1 });
  // only insulin + one other, limit 2: turning it off keeps the count at 2, fine
  assert.equal(D.switchOffBlocks({ protocols: [ins(1), oth(2)], protocol: ins(1), limit: 2 }), false);
  // two insulins + one other, limit 2 (count 2): one insulin off would make 3
  assert.equal(D.switchOffBlocks({ protocols: [ins(1), ins(2), oth(3)], protocol: ins(1), limit: 2 }), true);
  // premium never blocks
  assert.equal(D.switchOffBlocks({ protocols: [ins(1), ins(2), oth(3)], protocol: ins(1), limit: 2, premium: true }), false);
  // limit 3 has room
  assert.equal(D.switchOffBlocks({ protocols: [ins(1), ins(2), oth(3)], protocol: ins(1), limit: 3 }), false);
});

test('fix 4: the switch OFF asks the gate first; declined, nothing is written', () => {
  const src = read('screens/ProtocolsScreen.js');
  const fn = src.slice(src.indexOf('async function switchInsulin(p, on)'), src.indexOf('// Drawn inside the new-protocol window'));
  assert.match(fn, /switchOffBlocks\(/);
  assert.match(fn, /promptUpgrade\(\); return;/);
  assert.ok(fn.indexOf('switchOffBlocks(') < fn.indexOf('writeInsulinMode(p, { is_insulin: null'));
});
