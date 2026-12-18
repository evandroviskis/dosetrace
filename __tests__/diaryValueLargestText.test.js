'use strict';
// iPhone SE at the largest accessibility text size (AX5), 2026-12-18: in the Measurements diary the value ("128/82")
// grew with the system text and left the name column a few points: "Pressao arterial" drew one syllable per line.
// The value and its unit stop growing at 1.4x like the row time, so the name keeps its room.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '../screens/components/InsulinDiarySection.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

test('the diary row value and unit are capped like the row time', () => {
  const num = src.match(/<Text style=\{s\.gluNum\}[^>]*>/);
  const unit = src.match(/<Text style=\{s\.gluUnit\}[^>]*>/);
  assert.ok(num && unit);
  assert.match(num[0], /maxFontSizeMultiplier=\{TIME_MAX_SCALE\}/);
  assert.match(unit[0], /maxFontSizeMultiplier=\{TIME_MAX_SCALE\}/);
});
