'use strict';
// Fold / unfold on Android (2026-12-16, fold7 emulator, wm size 1968x2184 <-> 1080x2520): the dose log sheet and its
// "Alterar horario / Alterar dose" editor, the diary's "Editar registro" and the "GHK-Cu do frasco" window vanished when the
// layout changed, because the screen that owns them is built again (the Dose log moves between Today's page and its own
// screen, the diary between the My Body pane and its own screen) and the "open" choice lived in that screen's own state.
// lib/keptState keeps the open choice in lib/draftStore (memory, app lifetime) so the instance that mounts takes it back;
// closing or saving sets it to null, which clears it. Behaviour tests on lib/keptState plus source pins on the four owners
// (React components cannot be rendered in this repo).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { clearAllDrafts } = require('../lib/draftStore');
const { readKept, writeKept, nextKept } = require('../lib/keptState');

const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

test('an open choice survives a remount; closing it leaves nothing for the next screen', () => {
  clearAllDrafts();
  assert.equal(readKept('copper:sheet:7', null), null, 'a fresh screen starts closed');
  writeKept('copper:sheet:7', 'ghk');
  assert.equal(readKept('copper:sheet:7', null), 'ghk', 'the rebuilt screen takes the open sheet back');
  assert.equal(readKept('copper:sheet:8', null), null, 'another protocol is not affected');
  writeKept('copper:sheet:7', null);
  assert.equal(readKept('copper:sheet:7', null), null, 'closed or saved: the next screen starts closed');
});

test('a kept row comes back by value and a later change of the original does not leak in', () => {
  clearAllDrafts();
  const row = { key: 'r1', doses: [1, 2], mode: 'dose' };
  writeKept('log:doseEdit', row);
  row.mode = 'time';
  assert.equal(readKept('log:doseEdit', null).mode, 'dose');
});

test('a functional update reads the current value', () => {
  assert.deepEqual(nextKept({ id: 1, note: 'a' }, (cur) => (cur && cur.id === 1 ? { ...cur, note: 'b' } : cur)), { id: 1, note: 'b' });
  assert.equal(nextKept('x', 'y'), 'y');
  assert.equal(nextKept('x', null), null);
});

test('signing out forgets every kept open choice', () => {
  writeKept('insulinDiary:editing', { key: 'k' });
  clearAllDrafts();
  assert.equal(readKept('insulinDiary:editing', null), null);
});

const OWNERS = [
  ['screens/components/InsulinDiarySection.js', "useKeptState('insulinDiary:editing'", 'setEditing', /\[editing, setEditing\] = useKeptState/],
  ['screens/LogScreen.js', "useKeptState('log:doseSheet'", 'setDoseSheet', /\[doseSheet, setDoseSheet\] = useKeptState/],
  ['screens/LogScreen.js', "useKeptState('log:doseEdit'", 'setDoseEdit', /\[doseEdit, setDoseEdit\] = useKeptState/],
  ['screens/components/InsulinDiarySection.js', "useKeptState('measurements:new'", 'setMeasNew', /\[measNew, setMeasNew\] = useKeptState/], // DM-27: the new-measurement sheet survives a fold (the diary screen is rebuilt)
  ['screens/TodayScreen.js', "useKeptState('today:measurementNew'", 'setGlucoseOpen', /\[glucoseOpen, setGlucoseOpen\] = useKeptState/],
  ['screens/ProtocolsScreen.js', 'useKeptState(`copper:sheet:', 'setSheet', /\[sheet, setSheet\] = useKeptState/],
];
for (const [file, needle, setter, decl] of OWNERS) {
  test(`${file} keeps ${setter} across a remount`, () => {
    const src = read(file);
    assert.ok(src.includes(needle), `${needle} is used`);
    assert.ok(decl.test(src), 'the open choice is the kept state, not a plain useState');
    assert.ok(/import useKeptState from '\.\.?\/(\.\.\/)?components\/useKeptState'|import useKeptState from '\.\/components\/useKeptState'|import useKeptState from '\.\.\/\.\.\/components\/useKeptState'/.test(src), 'imports the hook');
  });
}

test('the Dose log gives a restored sheet back its protocol and its place in Today\'s popup queue', () => {
  const src = read('screens/LogScreen.js');
  assert.ok(/restoreKeptSheet|restoredRef/.test(src), 'a mount that finds the sheet open restores its protocol and holds the popup gate');
});

test('the Copper windows are drawn outside the collapsed section, so a kept one shows even while the section is closed', () => {
  const src = read('screens/ProtocolsScreen.js');
  const i = src.indexOf('function CopperSection');
  const end = src.indexOf('\n}\n', i);
  const body = src.slice(i, end);
  const closeAt = body.indexOf('</CollapsibleSection>');
  assert.ok(closeAt > 0, 'the section exists');
  assert.ok(body.indexOf('<CopperFormSheet') > closeAt, 'form window after the section closes');
  assert.ok(body.indexOf('<GhkAmountSheet') > closeAt, 'GHK window after the section closes');
});

// "Suas refeicoes" (Settings > Notifications): the window and the plan / times chosen in it survive the fold (2026-12-16).
test('the meals window: the open choice and the unsaved plan and times come back after a remount, closing clears both', () => {
  const { createSheetDraft } = require('../lib/sheetDraft');
  clearAllDrafts();
  assert.equal(readKept('meals:row:open', false), false);
  writeKept('meals:row:open', true);
  const d = createSheetDraft('meals:sheet');
  assert.equal(d.take(), null, 'a fresh open starts from the saved choice');
  d.keep({ plan: 'custom', custom: [{ at: '08:30', kind: 'meal' }], editing: 0 }, true);
  assert.equal(readKept('meals:row:open', false), true, 'the rebuilt row still has the window open');
  const back = createSheetDraft('meals:sheet').take();
  assert.equal(back.plan, 'custom');
  assert.equal(back.custom[0].at, '08:30');
  assert.equal(back.editing, 0);
  d.clear();
  writeKept('meals:row:open', null);
  assert.equal(createSheetDraft('meals:sheet').take(), null);
  assert.equal(readKept('meals:row:open', false), false);
});

test('MealTimesSheet and its row use the kept open choice and the sheet draft', () => {
  const src = read('screens/components/MealTimesSheet.js');
  assert.ok(/\[open, setOpen\] = useKeptState\(`meals:row:open:\$\{variant\}`/.test(src));
  assert.ok(src.includes("useRemountDraft('meals:sheet')"));
  assert.ok(/useState\(k0 \? k0\.plan/.test(src), 'the plan starts from the kept draft');
  assert.ok(/restored\.current/.test(src), 'a restored sheet does not overwrite the draft with the saved choice');
  assert.ok(/\[mealsOpen, setMealsOpen\] = useKeptState/.test(read('screens/components/CalculatorSection.js')));
});

// The Curve "Other date" and the calculator date dialogs (2026-12-16, fold7: the Android date dialog closed and the
// chosen date was forgotten when the layout changed).
test('the Curve date choice and its dialog survive a remount; picking the same day again clears it', () => {
  clearAllDrafts();
  assert.equal(readKept('curve:readoutDate', null), null);
  writeKept('curve:readoutDate', nextKept(readKept('curve:readoutDate', null), (prev) => (prev === '2026-12-10' ? null : '2026-12-10')));
  writeKept('curve:readoutPicker', true);
  assert.equal(readKept('curve:readoutDate', null), '2026-12-10');
  assert.equal(readKept('curve:readoutPicker', false), true);
  writeKept('curve:readoutDate', nextKept(readKept('curve:readoutDate', null), (prev) => (prev === '2026-12-10' ? null : '2026-12-10')));
  assert.equal(readKept('curve:readoutDate', null), null);
  clearAllDrafts();
});

test('Curve and calculator date dialogs use the kept open choice', () => {
  const curve = read('screens/SerumCurveScreen.js');
  assert.ok(/\[readoutDate, setReadoutDate\] = useKeptState\('curve:readoutDate'/.test(curve));
  assert.ok(/\[showReadoutPicker, setShowReadoutPicker\] = useState\(false\)/.test(curve), 'the open dialog is not kept');
  const calc = read('screens/components/CalculatorSection.js');
  assert.ok(/\[showTgtDatePicker, setShowTgtDatePicker\] = useState\(false\)/.test(calc));
  assert.ok(/\[showBfDatePicker, setShowBfDatePicker\] = useState\(false\)/.test(calc));
});
