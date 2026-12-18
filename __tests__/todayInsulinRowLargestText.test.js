'use strict';
// iPhone SE at the largest accessibility text size (AX5), 2026-12-18, dark: on Today the insulin rows gave the Concluir
// button most of the row, so the name and the line under it drew one syllable per line ("Tre / siba · bas / al",
// "Unid / ades a cada aplic / ação"). The row wraps: when the text column would be under its minimum, the buttons
// drop under the text; the button word stops at 1.4x like the other bars.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '../screens/TodayScreen.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

const style = (name) => { const m = src.match(new RegExp('\\n\\s*' + name + ': \\{([^}]*)\\}')); assert.ok(m, name); return m[1]; };

test('the Today insulin row wraps and keeps a minimum width for its text column', () => {
  assert.match(style('insRow'), /flexWrap: 'wrap'/);
  assert.match(style('insText'), /minWidth: \d+/);
});

test('the Concluir word on an insulin row stops at 1.4x', () => {
  assert.match(src, /<WholeWordText style=\{s\.insTakeText\} maxScale=\{1\.4\}>/);
});
