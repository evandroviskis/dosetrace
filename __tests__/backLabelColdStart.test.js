'use strict';
// Found on the Fold emulator 2026-12-03 (fold7 open, +qa4, pt): an "Entenda os números" hit from the
// search on Today's right page opened Progress reading "‹ Evolução" the first time and "‹ Hoje" after a
// tab had been tapped, while Back returned to Today (with the search on its right page) both times.
// Same cause folded: right after the app starts, Today's "Ver histórico" opened the Dose log reading
// "‹ Voltar" instead of "‹ Hoje" (AS-9 / BK-10).
// Cause: React Navigation keeps a tab navigator's first state out of its parent route until the first tab
// change, so the MainTabs route under the pushed screen has no `state`, and the back row fell back to
// Journey (Progress) or "Back" (Dose log, Dose accumulation). The tab under the stack is then the tab the
// navigator was opened on (params.screen) or its first tab, Today — the same rule the glass tab bar uses
// (lib/mainBar.js mainBarState), so the back row and the highlighted tab always agree.
// Rule kept: the back row names the tab Back returns to (STATE.md 1.3.0 pre-build pass round 2, "Progress
// back row names the tab it returns to"; docs/specs/app-search.md AS-9); over the phone search it reads
// "Back" (docs/specs/app-search.md AS-27).
const test = require('node:test');
const assert = require('node:assert/strict');
const { backTabKey, tabUnder } = require('../lib/navBack');
const { read } = require('./helpers/extractFn');

const TABS = ['Today', 'Protocols', 'Journey', 'Body', 'Settings'];
const cold = (top, extra = {}) => ({ index: 1, routes: [{ name: 'MainTabs', ...extra }, { name: top }] });
const warm = (tab, top) => ({ index: 1, routes: [{ name: 'MainTabs', state: { index: TABS.indexOf(tab), routes: TABS.map((name) => ({ name })) } }, { name: top }] });

test('right after the start (no nested tab state yet) the tab under the stack is Today, not Journey', () => {
  assert.equal(tabUnder(cold('Progress')), 'Today');
  assert.equal(backTabKey(cold('Progress')), 'tab_today');
});

test('the same screen reads the same label before and after a tab was tapped (Fold, search on Today\'s right page)', () => {
  assert.equal(backTabKey(cold('Progress')), backTabKey(warm('Today', 'Progress')));
});

test('a MainTabs opened on a given tab (params.screen) without its state yet names that tab', () => {
  assert.equal(backTabKey(cold('Progress', { params: { screen: 'Body' } })), 'tab_body');
  assert.equal(tabUnder(cold('Log', { params: { screen: 'Protocols' } })), 'Protocols');
});

test('the nested state wins once it exists', () => {
  for (const tab of TABS) assert.equal(tabUnder(warm(tab, 'Log')), tab);
  assert.equal(backTabKey(warm('Journey', 'Progress', { params: { screen: 'Today' } })), 'tab_journey');
});

test('over the phone search it still reads Back; nothing known still reads Journey', () => {
  const overSearch = { index: 2, routes: [{ name: 'MainTabs' }, { name: 'AppSearch' }, { name: 'Progress' }] };
  assert.equal(backTabKey(overSearch), 'back');
  assert.equal(tabUnder(overSearch), null);
  assert.equal(backTabKey(null), 'tab_journey');
  assert.equal(backTabKey({ index: 1, routes: [{ name: 'Paywall' }, { name: 'Progress' }] }), 'tab_journey');
});

test('the Dose log and Dose accumulation read their back row through the same rule', () => {
  const log = read('screens/LogScreen.js');
  const curve = read('screens/SerumCurveScreen.js');
  for (const src of [log, curve]) {
    assert.match(src, /require\('\.\.\/lib\/navBack'\)|from '\.\.\/lib\/navBack'/);
    assert.match(src, /tabUnder\(/);
    assert.doesNotMatch(src, /prev\.state && prev\.state\.routes/);
  }
});
