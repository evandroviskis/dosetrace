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
const { installFakeReact, mount } = require('./helpers/hookRuntime');
installFakeReact({ os: 'ios' });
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

const cfg = { title: 'notice' };

test('hook: with one Modal open the slot is never granted, however long it waits', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const modal = sp.markSheet(true);
  const h = mount(() => sp.useRootSheetSlot(cfg));
  t.mock.timers.tick(60000);
  assert.equal(h.value, null);
  h.unmount(); modal();
});

test('hook: with no Modal open the slot is granted after 700 ms on iOS, not at 699', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = mount(() => sp.useRootSheetSlot(cfg));
  t.mock.timers.tick(699);
  assert.equal(h.value, null);
  t.mock.timers.tick(1);
  assert.equal(h.value, cfg);
  h.unmount();
});

test('hook: Android settles in 150 ms', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  installFakeReact({ os: 'android' });
  const h = mount(() => sp.useRootSheetSlot(cfg));
  t.mock.timers.tick(149);
  assert.equal(h.value, null);
  t.mock.timers.tick(1);
  assert.equal(h.value, cfg);
  h.unmount();
  installFakeReact({ os: 'ios' });
});

test('hook: a Modal that opens and closes in the middle restarts the count', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = mount(() => sp.useRootSheetSlot(cfg));
  t.mock.timers.tick(400);
  const modal = sp.markSheet(true); // another sheet comes up
  t.mock.timers.tick(5000);
  assert.equal(h.value, null);
  modal(); // and goes away: the native dismissal needs its own 700 ms
  t.mock.timers.tick(699);
  assert.equal(h.value, null);
  t.mock.timers.tick(1);
  assert.equal(h.value, cfg);
  h.unmount();
});

test('hook: unmounting in the middle never grants', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = mount(() => sp.useRootSheetSlot(cfg));
  t.mock.timers.tick(500);
  h.unmount();
  t.mock.timers.tick(60000);
  assert.equal(sp.rootSheetBlocking(), false, 'the request was withdrawn');
  const other = mount(() => sp.useRootSheetSlot({ title: 'next' }));
  t.mock.timers.tick(700);
  assert.equal(other.value.title, 'next', 'and the slot was never taken');
  other.unmount();
});

test('App: every DTSheet of App.js gets its config through the slot (never straight)', () => {
  const a = fs.readFileSync(path.join(__dirname, '..', 'App.js'), 'utf8');
  assert.match(a, /DTSheet as BaseDTSheet/);
  assert.match(a, /function DTSheet\(\{ config, onClose \}\) \{\s*return <BaseDTSheet config=\{useRootSheetSlot\(config\)\}/);
  assert.doesNotMatch(a, /<BaseDTSheet config=\{(?!useRootSheetSlot)/);
});
