'use strict';
// Senior review of 22871e31, fix 1 + 2: Today's questions wait for a root sheet that is WANTED or on screen
// (the hook of every App.js DTSheet reports it: obSheet and droppedSheet too), and for a device sheet's pending
// action (deviceHeld) — NOT for the takeover-notice hold (noticeHold: up to 3 min with no sheet at all, which kept
// the Glucose button, the site picker and the Log editor dead). Behavior tests: the real hook and the real Today functions.
const test = require('node:test');
const assert = require('node:assert/strict');
const { installFakeReact, mount } = require('./helpers/hookRuntime');
const { loadFn } = require('./helpers/extractFn');
installFakeReact({ os: 'ios' });
const sp = require('../lib/sheetPresence');

const sheet = { title: 'x' };
function todayHarness() {
  const refs = {};
  const r = (k) => (refs[k] = refs[k] || { current: false });
  const state = { glucoseOpen: false, glucoseOpens: 0 };
  const deps = {
    rootSheetBlocking: sp.rootSheetBlocking,
    teamSheetOpenRef: r('team'), bodyMapOpenRef: r('body'), vialPromptOpenRef: r('vial'), inactivePromptOpenRef: r('inactive'),
    skipSheetOpenRef: r('skip'), todaySheetOpenRef: r('today'), unrecOpenRef: r('unrec'), insulinPopupRef: r('ins'),
    logPopupOpenRef: r('log'), focusedRef: { current: true }, pendingGlucoseRef: { current: false },
    get glucoseOpen() { return state.glucoseOpen; },
    setGlucoseOpen: (v) => { state.glucoseOpen = v; if (v) state.glucoseOpens += 1; },
  };
  // the real functions, cut out of TodayScreen.js
  const todayPopupBusy = loadFn('screens/TodayScreen.js', 'function todayPopupBusy(', 'todayPopupBusy', deps);
  deps.todayPopupBusy = todayPopupBusy;
  const requestGlucose = loadFn('screens/TodayScreen.js', 'function requestGlucose(', 'requestGlucose', { ...deps, glucoseOpen: false });
  const openNextQuestion = loadFn('screens/TodayScreen.js', 'async function openNextQuestion(', 'openNextQuestion', deps);
  return { deps, state, requestGlucose, openNextQuestion, todayPopupBusy };
}

test('1 noticeHold alone (no sheet at all) never blocks Today: the Glucose button opens at once', () => {
  sp.setRootSheetPending(true); // App.js: noticeHold is part of the discovery signal only
  const h = todayHarness();
  h.requestGlucose();
  assert.equal(h.state.glucoseOpens, 1);
  assert.equal(h.todayPopupBusy(), false);
  sp.setRootSheetPending(false);
});

test('1 a device sheet whose action is pending (deviceHeld) still blocks Today', () => {
  sp.setRootDeviceHeld(true);
  const h = todayHarness();
  h.requestGlucose();
  assert.equal(h.state.glucoseOpens, 0);
  assert.equal(h.deps.pendingGlucoseRef.current, true);
  sp.setRootDeviceHeld(false);
});

test('1 a root sheet wanted: Glucose is kept; it opens ONCE, 900 ms after the sheet is gone', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = todayHarness();
  const off = sp.watchRootSheetGone(() => h.openNextQuestion(), 900);
  const root = mount(() => sp.useRootSheetSlot(sheet));
  assert.equal(sp.rootSheetBlocking(), true);
  h.requestGlucose();
  assert.equal(h.state.glucoseOpens, 0);
  root.rerender(); // still wanted
  t.mock.timers.tick(5000);
  assert.equal(h.state.glucoseOpens, 0, 'never while the sheet is up');
  root.unmount(); // the sheet is no longer wanted
  assert.equal(sp.rootSheetBlocking(), false);
  t.mock.timers.tick(899);
  assert.equal(h.state.glucoseOpens, 0);
  t.mock.timers.tick(1);
  assert.equal(h.state.glucoseOpens, 1);
  t.mock.timers.tick(5000);
  assert.equal(h.state.glucoseOpens, 1, 'once');
  off();
});

test('2 obSheet / droppedSheet (DTSheet too) on screen: Today waits; after it closes it asks once', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = todayHarness();
  let asked = 0;
  const off = sp.watchRootSheetGone(() => { asked += 1; }, 900);
  const ob = mount(() => sp.useRootSheetSlot({ title: 'ob' })); // obSheet, with no device / link sheet
  t.mock.timers.tick(700); // the slot is granted: the sheet is on screen
  assert.equal(h.todayPopupBusy(), true);
  ob.unmount();
  t.mock.timers.tick(899);
  assert.equal(asked, 0);
  t.mock.timers.tick(1);
  assert.equal(asked, 1);
  t.mock.timers.tick(5000);
  assert.equal(asked, 1);
  off();
});
