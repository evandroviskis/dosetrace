'use strict';
// Review of c5a61ffd: a size change reopens an old window only when the size at mount is the size at the stamp (the fold came
// back), within SIZE_GRACE_MS of the change. A rotation or split screen hours later never reopens it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { clearAllDrafts } = require('../lib/draftStore');
const life = require('../lib/draftLife');
const { readKept, writeKept, holdKept, releaseKept } = require('../lib/keptState');

const OPEN = { width: 1968, height: 2184 };
const FOLDED = { width: 1080, height: 2520 };
const OUTSIDE_SIDEWAYS = { width: 2520, height: 1080 };
const H = 3600000;

function setup() {
  clearAllDrafts();
  life.resetSizeNotes();
  life.noteSize(OPEN, 100);
  holdKept('log:doseEdit');
  writeKept('log:doseEdit', 'text');
}

test('stamp with the Fold open; 1 h later the outside screen turned sideways; mounting at that size: not back', () => {
  setup();
  releaseKept('log:doseEdit', 5000, OPEN);
  life.noteSize(OUTSIDE_SIDEWAYS, 5000 + H);
  assert.equal(readKept('log:doseEdit', null, { now: 5000 + H + 300, size: OUTSIDE_SIDEWAYS }), null);
});

test('stamp open; folded; 1 h later opened again at the same size: comes back', () => {
  setup();
  life.noteSize(FOLDED, 5000);
  releaseKept('log:doseEdit', 5010, OPEN);
  life.noteSize(OPEN, 5010 + H);
  assert.equal(readKept('log:doseEdit', null, { now: 5010 + H + 300, size: OPEN }), 'text');
});

test('stamp open; 1 h later changed to another size and mounted at that other size: not back', () => {
  setup();
  releaseKept('log:doseEdit', 5000, OPEN);
  life.noteSize(FOLDED, 5000 + H);
  assert.equal(readKept('log:doseEdit', null, { now: 5000 + H + 300, size: FOLDED }), null);
});

test('windowSize.js tells draftLife every layout (noteSize in onLayout)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'lib', 'windowSize.js'), 'utf8');
  assert.match(src, /import \{ noteSize \} from '\.\/draftLife'/);
  const onLayout = src.slice(src.indexOf('const onLayout'), src.indexOf('}, [])'));
  assert.match(onLayout, /noteSize\(\{ width, height \}, nowMs\(\)\)/);
  assert.match(src, /onLayout=\{onLayout\}/);
});
