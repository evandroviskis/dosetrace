'use strict';
// iPhone SE at the largest accessibility text size (AX5), 2026-12-18, dark: in Settings, the glucose unit row let its
// value "mg/dL" grow with the system text and take the room of the label, which drew "Unidad / e da / glicemi / a".
// The value and the arrow stop at 1.4x, on one line, so the label keeps its words whole.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '../screens/components/GlucoseUnitRow.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

test('the glucose unit value and the arrow are capped at 1.4x and stay on one line', () => {
  const value = src.match(/<Text style=\{\[s\.rowLabel, \{ color: colors\.ink2 \}\]\}[^>]*>\{unit \|\|/);
  const arrow = src.match(/<Text style=\{\[s\.rowLabel, \{ color: colors\.ink2 \}\]\}[^>]*>\{'›'\}/);
  assert.ok(value && arrow);
  for (const m of [value[0], arrow[0]]) {
    assert.match(m, /maxFontSizeMultiplier=\{1\.4\}/);
    assert.match(m, /numberOfLines=\{1\}/);
  }
});

test('the reminders value in the Settings diary group stops at 1.4x so its label keeps its words whole', () => {
  const settings = fs.readFileSync(path.join(__dirname, '../screens/SettingsScreen.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(settings, /<WholeWordText style=\{\[s\.rowLabel, \{ color: colors\.ink2 \}\]\} maxScale=\{1\.4\}>\{doseReminders \?/);
});
