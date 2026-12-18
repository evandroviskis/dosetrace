'use strict';
// Found on the iPhone Duo simulator 2026-12-18 at Accessibility extra large text: the shared date wheel (the curve
// "Outra data" sheet, and every other DTWheel) drew its rows at the full text size inside rows 40 pt high, so the
// month and day were cut in half ("out.", "dez.", "24"); the Concluir button grew to 1x of the largest size while
// the sheet title was held small by its longest word. The wheel rows stop at 1.2x (they always fit their 40 pt) and
// the sheet bar stops at 1.4x, as the other sheet bars do.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '../screens/components/ProtocolParts.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

test('the wheel rows stop at 1.2x so the chosen row is never cut', () => {
  assert.match(src, /<WholeWordText style=\{\[s\.wheelText, i === live && s\.wheelTextOn\]\} numberOfLines=\{1\} maxScale=\{1\.2\}>\{v\}<\/WholeWordText>/);
});

test('the picker sheet bar (question and Done) stops at 1.4x', () => {
  const sheet = src.slice(src.indexOf('export function DTPickerSheet('), src.indexOf('export function DTWheel('));
  assert.match(sheet, /<WholeWordText style=\{s\.pickTitle\} maxScale=\{1\.4\}>\{title\}<\/WholeWordText>/);
  assert.match(sheet, /<WholeWordText style=\{s\.pickDone\} maxScale=\{1\.4\}>\{doneLabel\}<\/WholeWordText>/);
});
