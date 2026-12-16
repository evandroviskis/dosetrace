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
const { createPendingSheets } = require('../lib/pendingSheet');

const sheet = { title: 'x' };
function todayHarness() {
  const refs = {};
  const r = (k) => (refs[k] = refs[k] || { current: false });
  const state = { glucoseOpen: false, glucoseOpens: 0 };
  const deps = {
    rootSheetBlocking: sp.rootSheetBlocking,
    teamSheetOpenRef: r('team'), bodyMapOpenRef: r('body'), vialPromptOpenRef: r('vial'), inactivePromptOpenRef: r('inactive'),
    skipSheetOpenRef: r('skip'), todaySheetOpenRef: r('today'), unrecOpenRef: r('unrec'), insulinPopupRef: r('ins'),
    logPopupOpenRef: r('log'), vialDeferredRef: r('vialDeferred'), pendingSheetsRef: { current: createPendingSheets() }, presentVialPrompt: () => {}, setInsulinSheet: () => {}, focusedRef: { current: true },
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
  assert.deepEqual(h.deps.pendingSheetsRef.current.take(), { kind: 'glucose' });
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

// ── fix 4: the openings that had no guard ───────────────────────────────────────────────────────────────────
function extra(h) {
  const state = { insulin: null, vialShown: 0 };
  h.deps.insulinSheet = null;
  h.deps.setInsulinSheet = (v) => { state.insulin = v; };
  h.deps.setShowVialPrompt = (v) => { if (v) state.vialShown += 1; };
  h.deps.vialDeferredRef = { current: false };
  h.deps.vialTimerRef = { current: null };
  h.deps.vialPromptPendingRef = { current: false };
  h.deps.setContinuationProtocol = () => {}; h.deps.setVialPromptMode = () => {};
  const requestInsulinSheet = loadFn('screens/TodayScreen.js', 'function requestInsulinSheet(', 'requestInsulinSheet', h.deps);
  h.deps.presentVialPrompt = loadFn('screens/TodayScreen.js', 'function presentVialPrompt(', 'presentVialPrompt', h.deps);
  const showVialPromptFor = loadFn('screens/TodayScreen.js', 'function showVialPromptFor(', 'showVialPromptFor', { ...h.deps, vialPromptShownRef: { current: false }, clearTimeout });
  const openNextQuestion = loadFn('screens/TodayScreen.js', 'async function openNextQuestion(', 'openNextQuestion', h.deps);
  return { state, requestInsulinSheet, showVialPromptFor, openNextQuestion };
}

test('4a the Insulin sheet asked by the widget / a notification is kept while a root sheet is wanted, and opens after it is gone', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = todayHarness(); const e = extra(h);
  const off = sp.watchRootSheetGone(() => e.openNextQuestion(), 900);
  const root = mount(() => sp.useRootSheetSlot(sheet));
  e.requestInsulinSheet(7);
  assert.equal(e.state.insulin, null, 'not over the root sheet');
  t.mock.timers.tick(5000);
  assert.equal(e.state.insulin, null);
  root.unmount();
  t.mock.timers.tick(900);
  assert.deepEqual(e.state.insulin, { preselect: 7 });
  off();
});

test('4a with nothing open the Insulin sheet opens at once', () => {
  const h = todayHarness(); const e = extra(h);
  e.requestInsulinSheet(null);
  assert.deepEqual(e.state.insulin, { preselect: null });
});

test('4b the empty-vial prompt\'s timer never opens it over a root sheet on screen; it opens after the sheet is gone', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = todayHarness(); const e = extra(h);
  const off = sp.watchRootSheetGone(() => e.openNextQuestion(), 900);
  e.showVialPromptFor({ id: 1 }, 450);
  const root = mount(() => sp.useRootSheetSlot(sheet)); // the sheet comes up during the 450 ms
  t.mock.timers.tick(450);
  assert.equal(e.state.vialShown, 0, 'the timer did not open it');
  t.mock.timers.tick(5000);
  assert.equal(e.state.vialShown, 0);
  root.unmount();
  t.mock.timers.tick(900);
  assert.equal(e.state.vialShown, 1);
  t.mock.timers.tick(5000);
  assert.equal(e.state.vialShown, 1, 'once');
  off();
});

test('4b with no root sheet the vial prompt opens by its timer as before', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = todayHarness(); const e = extra(h);
  e.showVialPromptFor({ id: 1 }, 450);
  t.mock.timers.tick(450);
  assert.equal(e.state.vialShown, 1);
});
