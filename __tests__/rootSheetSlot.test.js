'use strict';
// Frozen app on the old phone after a takeover (iPhone Duo simulator, 2026-12-16): the takeover notice
// ("Sua conta estava em outro aparelho") became known while Today's "doses sem registro" question was open. Two
// React Native Modals at once on iOS: the root notice stayed mounted, invisible, and its touch layer swallowed every
// tap (tabs included) until the app was restarted. Same family as discoverySheetWaits, which only covered the
// feature-discovery sheets. Now: (1) a root sheet (device / link / account / onboarding / dropped-edit sheet) only
// presents when no other sheet is open and the last one has finished its native dismissal; (2) Today's questions
// wait while a root sheet is pending and ask again when it is gone.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const sp = require('../lib/sheetPresence');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('rootSlotStep: a wanted root sheet waits while any other sheet is open, then arms the settle timer', () => {
  assert.deepEqual(sp.rootSlotStep({ wanted: false, granted: true, open: 0 }), { granted: false, arm: false });
  assert.deepEqual(sp.rootSlotStep({ wanted: true, granted: false, open: 1 }), { granted: false, arm: false });
  assert.deepEqual(sp.rootSlotStep({ wanted: true, granted: false, open: 0 }), { granted: false, arm: true });
  // once presented it keeps the slot (its own Modal counts as an open sheet) until it is no longer wanted
  assert.deepEqual(sp.rootSlotStep({ wanted: true, granted: true, open: 1 }), { granted: true, arm: false });
  assert.deepEqual(sp.rootSlotStep({ wanted: true, granted: true, open: 0 }), { granted: true, arm: false });
});

test('the settle time covers the native dismissal on iOS', () => {
  assert.ok(sp.ROOT_SLOT_SETTLE_MS.ios >= 600, 'iOS: the previous sheet is still being dismissed natively for ~0.5 s');
  assert.ok(sp.ROOT_SLOT_SETTLE_MS.android >= 0);
});

test('App: every DTSheet of App.js gets its config through the slot (never straight)', () => {
  const a = fs.readFileSync(path.join(__dirname, '..', 'App.js'), 'utf8');
  assert.match(a, /DTSheet as BaseDTSheet/);
  assert.match(a, /function DTSheet\(\{ config, onClose \}\) \{\s*return <BaseDTSheet config=\{useRootSheetSlot\(config\)\}/);
  assert.doesNotMatch(a, /<BaseDTSheet config=\{(?!useRootSheetSlot)/);
});

test('Today: the questions wait while a root sheet is pending and come back when it is gone', () => {
  const t = src('screens/TodayScreen.js');
  assert.match(t, /rootSheetPending/);
  const busy = t.slice(t.indexOf('function todayPopupBusy()'), t.indexOf('function todayPopupBusy()') + 400);
  assert.match(busy, /rootSheetPending\(\)/);
  assert.match(t, /onSheetsChange\(/);
  assert.match(t, /setTimeout\(\(\) => openNextRef\.current && openNextRef\.current\(\), \d+\)/);
});
