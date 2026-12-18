'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { axisPlacement } = require('../lib/curveAxis');

const spans = (p, w) => ['left', 'right', 'now'].map((k) => ({ k, row: p[k].row, a: p[k].x, b: p[k].x + w[k] }));
function noOverlap(p, w) {
  const s = spans(p, w);
  for (const x of s) for (const y of s) if (x.k < y.k && x.row === y.row) assert.ok(x.b <= y.a || y.b <= x.a, `${x.k} touches ${y.k}`);
}

test('Now is centred on its line, nothing dropped, normal text', () => {
  const w = { left: 22, now: 28, right: 32 };
  const p = axisPlacement({ plotW: 300, nowCenter: 150, nowW: w.now, leftW: w.left, rightW: w.right });
  assert.equal(p.now.x + w.now / 2, 150);
  assert.equal(p.left.x, 0);
  assert.equal(p.right.x + w.right, 300);
  assert.equal(p.rows, 1);
  noOverlap(p, w);
});

test('largest text with Now near the left end: both labels kept, Now still centred on the line (own row)', () => {
  const w = { left: 60, now: 70, right: 80 };
  const p = axisPlacement({ plotW: 280, nowCenter: 40, nowW: w.now, leftW: w.left, rightW: w.right });
  assert.equal(p.left.x, 0);
  assert.equal(p.left.row, 0);
  assert.ok(p.now.row > p.left.row, 'Now moves down instead of dropping -3d');
  assert.equal(p.now.x, 5); // centre 40, half width 35
  noOverlap(p, w);
});

test('Now clamped inside the row at both ends, never off the edge', () => {
  const w = { left: 22, now: 30, right: 32 };
  assert.equal(axisPlacement({ plotW: 300, nowCenter: 2, nowW: 30, leftW: 22, rightW: 32 }).now.x, 0);
  const p = axisPlacement({ plotW: 300, nowCenter: 299, nowW: 30, leftW: 22, rightW: 32 });
  assert.equal(p.now.x, 270);
  noOverlap(p, w);
});

test('ends that cannot share a row: right end drops a row, still under its own tick', () => {
  const w = { left: 120, now: 40, right: 120 };
  const p = axisPlacement({ plotW: 200, nowCenter: 100, nowW: 40, leftW: 120, rightW: 120 });
  assert.equal(p.right.x + 120, 200);
  noOverlap(p, w);
});

test('property: any widths and Now position never overlap and always return every label', () => {
  for (let plotW = 160; plotW <= 340; plotW += 60) for (let c = 0; c <= plotW; c += 17) for (const k of [1, 1.5, 2.4, 3]) {
    const w = { left: 22 * k, now: 28 * k, right: 32 * k };
    const p = axisPlacement({ plotW, nowCenter: c, nowW: w.now, leftW: w.left, rightW: w.right });
    noOverlap(p, w);
    for (const key of ['left', 'right', 'now']) assert.ok(p[key] && Number.isFinite(p[key].x));
    assert.ok(p.now.x >= 0 && p.now.x + w.now <= Math.max(plotW, w.now));
  }
});

test('before measuring: everything on one row', () => {
  const p = axisPlacement({ plotW: 300, nowCenter: 10, nowW: 0, leftW: 0, rightW: 0 });
  assert.equal(p.rows, 1);
});

test('the screen uses axisPlacement, not a fixed offset or a hidden label', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'screens', 'SerumCurveScreen.js'), 'utf8');
  assert.match(src, /axisPlacement\(\{/);
  assert.doesNotMatch(src, /nowLabelLeft/);
  assert.doesNotMatch(src, /axisShow\.show/);
});
