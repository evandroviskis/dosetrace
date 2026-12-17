'use strict';
// Founder decision 99ab3212 A (2026-12-16): the widget letter size is fixed and does not grow with the phone's
// font scale. On Android that means dp (not sp) in every widget layout and no COMPLEX_UNIT_SP in the Kotlin.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', 'modules', 'dt-widget', 'android', 'src', 'main');
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}

test('no sp unit in the widget resources', () => {
  const bad = [];
  for (const f of walk(path.join(root, 'res')).filter((p) => p.endsWith('.xml'))) {
    fs.readFileSync(f, 'utf8').split('\n').forEach((l, i) => {
      if (/[0-9.]sp\b/.test(l)) bad.push(`${path.basename(f)}:${i + 1}`);
    });
  }
  assert.deepEqual(bad, []);
});

test('no COMPLEX_UNIT_SP or .sp in the widget Kotlin', () => {
  const bad = [];
  for (const f of walk(path.join(root, 'java')).filter((p) => /\.(kt|java)$/.test(p))) {
    const s = fs.readFileSync(f, 'utf8');
    if (/COMPLEX_UNIT_SP|\b\d+(\.\d+)?\.sp\b/.test(s)) bad.push(path.basename(f));
  }
  assert.deepEqual(bad, []);
});
