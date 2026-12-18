// Found on the iPhone SE at extra large text (2026-12-18): the sheet title ("Nova medicao") wrapped
// wider than the head row and pushed the round close button off the right edge of the screen.
// The title must take only the room left of the close button, and the button must never shrink or leave.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'screens', 'components', 'InsulinSheets.js'), 'utf8');
const line = (name) => SRC.split('\n').find((l) => new RegExp('^\\s*' + name + ':\\s*\\{').test(l)) || '';

test('sheet head: the title shrinks inside the row (flex 1, min width 0) and the close button keeps its size', () => {
  assert.match(line('title'), /flex:\s*1/, 'title takes the room left of the close button');
  assert.match(line('title'), /minWidth:\s*0/, 'title can shrink below its text width');
  assert.match(line('x'), /flexShrink:\s*0/, 'close button never shrinks or leaves the sheet');
});
