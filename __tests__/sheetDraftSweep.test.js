'use strict';
// Sweep of the Fold remount bug (2026-12-16): a sheet / window with typed fields whose "visible" (or "open on this
// item") effect resets the fields loses what was typed when the sheet remounts while still open (fold / unfold on
// Android). Each one keeps a draft through lib/sheetDraft: the instance that mounts already open takes it back, a fresh
// opening starts empty (or on the sheet's own initial values), closing or saving clears it. React components cannot be
// rendered in this repo, so the behaviour of the draft is tested on lib/sheetDraft and the wiring is pinned on source.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { clearAllDrafts } = require('../lib/draftStore');
const { createSheetDraft } = require('../lib/sheetDraft');

const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
// The source of one component: from its declaration to the next top-level declaration.
function body(src, decl) {
  const i = src.indexOf(decl);
  assert.ok(i >= 0, `${decl} exists`);
  const rest = src.slice(i + decl.length);
  const m = rest.search(/\n(export )?(default )?(async )?function [A-Za-z]|\nconst [A-Z][A-Za-z]* = /);
  return m < 0 ? src.slice(i) : src.slice(i, i + decl.length + m);
}

const SHEETS = [
  ['screens/components/InsulinSheets.js', 'export function InsulinEditSheet', 'insulinDiary:edit'],
  ['screens/components/DoseEditSheet.js', 'export default function DoseEditSheet', 'doseEdit'],
  ['screens/components/NewVialPrompt.js', 'export default function NewVialPrompt', 'vial:new'],
  ['screens/components/NewVialPrompt.js', 'export function EditVialPrompt', 'vial:edit'],
  ['screens/components/CopperSheets.js', 'export function GhkAmountSheet', 'copper:ghk'],
  ['screens/components/InsulinCreateFlow.js', 'export default function InsulinCreateFlow', 'insulinCreate'],
  ['screens/components/ProtocolParts.js', 'export function DTSheet', 'dtSheet:input'],
];

for (const [file, decl, key] of SHEETS) {
  test(`${decl.replace(/^export (default )?function /, '')} keeps what was typed across a remount while open`, () => {
    const src = body(read(file), decl);
    assert.ok(src.includes(`useRemountDraft('${key}`) || src.includes(`useRemountDraft(\`${key}`), `has its draft (${key})`);
    assert.ok(/\.take\(\)/.test(src), 'takes the draft back when it mounts open');
    assert.ok(/\.keep\(/.test(src), 'keeps what is typed');
    assert.ok(/\.sync\(/.test(src), 'clears it when the sheet closes (only the instance that saw it open)');
    assert.ok(/restored\.current/.test(src), 'the open effect does not reset a restored sheet');
  });
}

test('a draft is per sheet: another sheet or a fresh opening takes nothing', () => {
  clearAllDrafts();
  const a = createSheetDraft('vial:new');
  a.keep({ day: '7' }, true);
  assert.equal(createSheetDraft('vial:edit').take(), null, 'another sheet has no draft');
  assert.deepEqual(createSheetDraft('vial:new').take(), { day: '7' }, 'same sheet remounted takes it back');
  a.clear();
  assert.equal(createSheetDraft('vial:new').take(), null, 'closed or saved: empty');
});
