'use strict';
// A long fold: the sheet of Today does not mount while folded, so the stamp keeps the size from before the fold. Opening
// again must bring the window back when the size changed after the stamp, recently; not when nothing changed.
const test = require('node:test');
const assert = require('node:assert/strict');
const { clearAllDrafts } = require('../lib/draftStore');
const life = require('../lib/draftLife');
const { readKept, writeKept, holdKept, releaseKept } = require('../lib/keptState');

const OPEN = { width: 1968, height: 2184 };
const FOLDED = { width: 1080, height: 2520 };

function setup() {
  clearAllDrafts();
  life.resetSizeNotes();
  life.noteSize(OPEN, 100); // first measure: not a change
  holdKept('log:doseEdit');
  writeKept('log:doseEdit', 'text');
}

for (const gap of [4000, 60000, 3600000]) {
  test(`folded ${gap} ms then opened: the window comes back`, () => {
    setup();
    life.noteSize(FOLDED, 5000); // the fold
    releaseKept('log:doseEdit', 5010, OPEN); // stamp with the size before
    life.noteSize(OPEN, 5010 + gap); // the unfold, then the mount right after
    assert.equal(readKept('log:doseEdit', null, { now: 5010 + gap + 300, size: OPEN }), 'text');
  });
}

test('same size 4 s, no size change in between: does not come back', () => {
  setup();
  releaseKept('log:doseEdit', 5000, OPEN);
  assert.equal(readKept('log:doseEdit', null, { now: 9000, size: OPEN }), null);
});

test('size change BEFORE the stamp does not count', () => {
  setup();
  life.noteSize(FOLDED, 2000);
  life.noteSize(OPEN, 3000);
  releaseKept('log:doseEdit', 5000, OPEN);
  assert.equal(readKept('log:doseEdit', null, { now: 9000, size: OPEN }), null);
});

test('size change long before the mount (older than the grace) does not count', () => {
  setup();
  releaseKept('log:doseEdit', 5000, OPEN);
  life.noteSize(FOLDED, 6000);
  assert.equal(readKept('log:doseEdit', null, { now: 6000 + life.SIZE_GRACE_MS + 1, size: FOLDED }), null);
});
