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

// Found on dt1 (2026-12-16): app closed, "Registrar glicemia" opened Today without the sheet. The unit read waited for
// the retry of an unsent account write (supabase updateUser), which does not answer on a cold start, so the shortcut
// waited for a unit that never came. The read answers from storage and the session; the retry runs on the side.
test('WG-21: reading the glucose unit never waits for the account write retry', async () => {
  const { createGlucoseUnitStore, LOCAL_KEY } = require('../lib/glucoseUnit');
  const mem = { [LOCAL_KEY]: JSON.stringify({ userId: 'u1', unit: 'mg/dL', sent: false }) };
  const storage = { getItem: async (k) => mem[k] ?? null, setItem: async (k, v) => { mem[k] = v; } };
  const store = createGlucoseUnitStore({ storage, writeMeta: () => new Promise(() => {}) }); // never answers
  const r = await Promise.race([
    store.readNow({ userId: 'u1', meta: {} }),
    new Promise((res) => setTimeout(() => res('hung'), 500)),
  ]);
  assert.deepEqual(r, { unit: 'mg/dL', skipped: false });
});

// The real cause (dt1, 2026-12-16): glucoseUnitReady was declared BELOW the effect that lists it in its dependencies.
// The compiled bundle (const -> var) read it as undefined at every render, so the dependency never changed and the
// shortcut's effect did not run again when the unit was read: the sheet only opened if the link arrived after the read.
test('WG-21: glucoseUnitReady is declared before the effect that depends on it', () => {
  const decl = src.indexOf('const [glucoseUnitReady, setGlucoseUnitReady] = useState(false)');
  const eff = src.indexOf('if (!route.params?.glucoseSheet');
  assert.ok(decl > 0 && eff > 0);
  assert.ok(decl < eff, 'declared above the effect');
});
