'use strict';
// Fold / unfold on Android (2026-12-16, fold7c emulator, wm size 1080x2520 <-> 1968x2184): the Glucose sheet and the
// insulin dose sheet of Today stayed open but lost what was typed, because the sheet remounts when the layout changes and
// its "visible" effect reset every field. Founder decision 2026-10-01 (lib/draftStore): text typed and not saved is kept
// per item until saved or closed. Behaviour tests on lib/sheetDraft (what a remounted sheet takes back) plus source pins
// on the two sheets (React components cannot be rendered in this repo).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { clearAllDrafts } = require('../lib/draftStore');
const { createSheetDraft } = require('../lib/sheetDraft');

const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

test('a remounted sheet takes back what was typed; a fresh open takes nothing', () => {
  clearAllDrafts();
  const first = createSheetDraft('insulinDiary:glucose');
  assert.equal(first.take(), null, 'nothing kept: a fresh open starts empty');
  first.keep({ value: '15', note: '' }, true);
  const remounted = createSheetDraft('insulinDiary:glucose'); // the fold changed the layout: a new instance
  assert.deepEqual(remounted.take(), { value: '15', note: '' });
});

test('keeping a blank state, saving or closing clears the draft', () => {
  clearAllDrafts();
  const d = createSheetDraft('insulinDiary:dose');
  d.keep({ units: { a: '10' } }, true);
  d.keep({ units: {} }, false);
  assert.equal(d.take(), null, 'erased to blank: no draft');
  d.keep({ units: { a: '10' } }, true);
  d.clear();
  assert.equal(createSheetDraft('insulinDiary:dose').take(), null, 'closed or saved: the next open is empty');
});

test('the sheets keep and restore the draft across a remount (the dose sheet and the measurement sheet)', () => {
  const src = read('screens/components/InsulinSheets.js') + '\n' + read('screens/components/MeasurementSheet.js').replace('export default function MeasurementSheet', 'export function MeasurementSheet');
  for (const [name, key] of [['InsulinDoseSheet', 'insulinDiary:dose'], ['MeasurementSheet', 'measurements:sheet']]) {
    const i = src.indexOf(`export function ${name}`);
    const body = src.slice(i, src.indexOf('\nexport function', i + 10) > 0 ? src.indexOf('\nexport function', i + 10) : undefined);
    assert.ok(body.includes(`useRemountDraft('${key}')`), `${name} has its draft`);
    assert.ok(/\.take\(\)/.test(body), `${name} takes the draft back when it mounts open`);
    assert.ok(/\.keep\(/.test(body), `${name} keeps what is typed`);
    assert.ok(/\.sync\(/.test(body), `${name} clears it when the sheet closes`);
  }
});
