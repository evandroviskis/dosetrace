'use strict';
// WG-21 on a cold start (found on the Android emulator dt1, 2026-12-16): the widget's "Registrar glicemia" link opened the
// glucose sheet before the diary unit was read from storage, so a person who had chosen mg/dL was asked "Qual unidade...?"
// again. Today now opens the shortcut's sheet only after the unit read has finished.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '..', 'screens', 'TodayScreen.js'), 'utf8');

test('WG-21: the glucose shortcut waits for the diary unit to be read before opening the sheet', () => {
  assert.match(src, /const \[glucoseUnitReady, setGlucoseUnitReady\] = useState\(false\)/);
  assert.match(src, /readGlucoseUnit\(\)\.then\(\(g\) => \{ setGlucoseUnit\(g\.unit\); setGlucoseUnitReady\(true\); \}\)\.catch\(\(\) => \{ setGlucoseUnitReady\(true\); \}\)/);
  const i = src.indexOf('if (!route.params?.glucoseSheet');
  assert.ok(i > 0, 'the glucose shortcut effect exists');
  const eff = src.slice(i, src.indexOf('eslint-disable-line', i));
  assert.match(eff, /!glucoseUnitReady/);
  assert.match(eff, /\[route\.params\?\.glucoseSheet, glucoseUnitReady\]/);
});

test('WG-21: a glucose request made while another Today question is open is kept and opens when it closes; the button never locks', () => {
  assert.match(src, /const pendingGlucoseRef = useRef\(false\)/);
  assert.match(src, /function requestGlucose\(\) \{\s*if \(glucoseOpen\) return;\s*if \(todayPopupBusy\(\)\) \{ pendingGlucoseRef\.current = true; return; \}\s*setGlucoseOpen\(true\);/);
  // the shortcut and the diary button both go through it
  assert.match(src, /onPress=\{requestGlucose\}/);
  const i = src.indexOf('if (!route.params?.glucoseSheet');
  assert.match(src.slice(i, src.indexOf('eslint-disable-line', i)), /requestGlucose\(\)/);
  // opens from openNextQuestion once nothing else is open
  const j = src.indexOf('async function openNextQuestion()');
  assert.match(src.slice(j, j + 1500), /if \(pendingGlucoseRef\.current\) \{ pendingGlucoseRef\.current = false; setGlucoseOpen\(true\); return; \}/);
});
