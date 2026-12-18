// At system text 1.3 on a 1080 px Android phone the Measurements diary header showed "< My B..." beside the long
// action "Sheet for the appointment": the back label (one line, shrinkable) gave its room to the action. The back
// label keeps its own width; the right-hand action is the one that shrinks and wraps at whole words.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SRC = fs.readFileSync(path.join(__dirname, '../screens/BodyScreen.js'), 'utf8');
const style = (name) => {
  const m = SRC.match(new RegExp('^  ' + name + ': \\{(.*)\\},$', 'm'));
  assert.ok(m, 'style ' + name + ' exists');
  return m[1];
};

test('the Body nav row never cuts the back label at large text', () => {
  assert.match(style('backBtn'), /flexShrink: 0/, 'the back link keeps its width');
  assert.match(style('headerActions'), /flexShrink: 1/, 'the action group is the one that shrinks');
  assert.match(style('txtBtn'), /flexShrink: 1/, 'the text action shrinks');
  const back = SRC.match(/<WholeWordText style=\{s\.backText\}[^>]*>/);
  assert.ok(back, 'back label found');
  assert.doesNotMatch(back[0], /numberOfLines/, 'the back label is not clamped to one line');
});
