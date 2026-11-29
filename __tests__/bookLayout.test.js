'use strict';
// S-26 book layout (docs/specs/book-layout.md, founder-signed 2026-10-01): the pure rules.
const test = require('node:test');
const assert = require('node:assert/strict');
const { isBook, paneWidths, defaultSelection, foldPlan, unfoldPlan, GUTTER } = require('../lib/bookLayout');
const sel = require('../lib/bookSelection');

test('BK-1: two pages only when the window is at least 700 wide and 560 tall', () => {
  assert.equal(isBook(830, 750), true, 'Z Fold 7 open');
  assert.equal(isBook(750, 830), true, 'Z Fold 7 open, turned');
  assert.equal(isBook(904, 640), true, 'iPhone Duo open (with a 27.1 SDK build)');
  assert.equal(isBook(412, 900), false, 'Z Fold 7 closed');
  assert.equal(isBook(440, 956), false, 'iPhone 17 Pro Max portrait');
  assert.equal(isBook(956, 440), false, 'iPhone 17 Pro Max landscape stays one column');
  assert.equal(isBook(699, 800), false);
  assert.equal(isBook(800, 559), false);
});

test('BK-9: two equal pages around a centred gutter (the fold lands in the gutter)', () => {
  const w = 830;
  const p = paneWidths(w);
  assert.equal(p.gutter, GUTTER);
  assert.equal(p.left, p.right);
  assert.ok(p.left + p.gutter + p.right <= w && w - (p.left + p.gutter + p.right) <= 1);
  const hingeX = w / 2;
  assert.ok(hingeX > p.left && hingeX < p.left + p.gutter, 'the hinge is inside the gutter');
});

// BK-9 on any horizontally opening phone (founder 2026-11-28 23:27: every Fold rule applies to every
// phone that opens like a book): the gutter sits on the physical hinge, the window centre, never
// shifted by a safe-area inset. The open iPhone Duo has a status column on its right edge (~84 pt
// inset): with two flex halves of the safe area the gutter sat ~42 pt left of the hinge.
const { pageWidth } = require('../lib/bookLayout');
test('BK-9: with side insets the gutter stays on the window centre; each page loses its own inset', () => {
  for (const [w, l, r] of [[951, 0, 84], [951, 84, 0], [951, 30, 60], [830, 0, 0]]) {
    const p = paneWidths(w, { left: l, right: r });
    const gutterStart = l + p.left;
    assert.ok(gutterStart <= w / 2 && w / 2 <= gutterStart + p.gutter, `hinge in the gutter (${w}, ${l}, ${r})`);
    assert.ok(Math.abs(gutterStart + p.gutter / 2 - w / 2) <= 1, 'gutter centred on the hinge');
    assert.ok(l + p.left + p.gutter + p.right + r <= w && w - (l + p.left + p.gutter + p.right + r) <= 2, 'the pages fill the window');
  }
  const duo = paneWidths(951, { left: 0, right: 84 });
  assert.equal(duo.left, 464);
  assert.equal(duo.right, 380);
});

test('BK-9: no side insets (Galaxy Z Fold) gives exactly the old equal halves', () => {
  for (const w of [830, 884, 904, 951, 1000]) {
    assert.deepEqual(paneWidths(w, { left: 0, right: 0 }), paneWidths(w));
    assert.deepEqual(paneWidths(w, undefined), { left: Math.floor((w - GUTTER) / 2), right: Math.floor((w - GUTTER) / 2), gutter: GUTTER });
  }
});

test('the width a page really has: the left page in the book, the safe area on one column', () => {
  assert.equal(pageWidth({ width: 466, insets: { left: 0, right: 100 }, book: false }), 366, 'closed Duo: the status column is not page');
  assert.equal(pageWidth({ width: 440, insets: { left: 0, right: 0 }, book: false }), 440, 'iPhone portrait unchanged');
  assert.equal(pageWidth({ width: 951, insets: { left: 0, right: 84 }, book: true }), 464);
  assert.equal(pageWidth({ width: 830, book: true }), paneWidths(830).left, 'Fold unchanged');
});

test('BK-9 wiring: BookPanes sizes the left page from the window and the safe-area insets', () => {
  const src = readSrc('components/BookPanes.js');
  assert.match(src, /import \{ useSafeAreaInsets \} from 'react-native-safe-area-context';/);
  assert.match(src, /export function usePaneWidths\(\) \{\s*const \{ width \} = useWindowSize\(\);\s*const insets = useSafeAreaInsets\(\);\s*return paneWidths\(width, insets\);\s*\}/);
  assert.match(src, /const panes = usePaneWidths\(\);/);
  assert.match(src, /<View style=\{\[s\.pane, \{ flex: 0, width: panes\.left \}\]\} key=\{leftKey\}/);
  // Every page width the screens use comes from the same rule (charts and titles fit the real page).
  for (const f of ['screens/ProgressScreen.js', 'screens/SerumCurveScreen.js', 'screens/BodyScreen.js', 'screens/TodayScreen.js', 'screens/ProtocolsScreen.js', 'components/SearchCorner.js']) {
    assert.doesNotMatch(readSrc(f), /paneWidths\((?:width|rawWindowWidth|windowWidth|winW|titleWinW)\)/, `${f}: no inset-blind page width`);
  }
});

test('BK-3…BK-7: the default right page per tab', () => {
  assert.equal(defaultSelection('Today'), 'log');
  assert.equal(defaultSelection('Protocols', { protocolIds: ['a', 'b'] }), 'a');
  assert.equal(defaultSelection('Protocols', { protocolIds: ['a', 'b'], openProtocolId: 'b' }), 'b', 'a deep link wins');
  assert.equal(defaultSelection('Journey'), 'progress');
  // A-125 (docs/specs/my-body-tiles.md MB2-4): My Body's right page opens on the lab journal (was the newest test).
  assert.equal(defaultSelection('Body'), 'labs');
  assert.equal(defaultSelection('Body', { newestReportKey: '2026-09-28|t1' }), 'labs');
  // Preferences ('account'), the first Settings group in the approved prototype (2026-10-01).
  assert.equal(defaultSelection('Settings'), 'account');
});

test('BK-10: folding pushes only an item the user opened that lives on a stack screen', () => {
  assert.deepEqual(foldPlan({ tab: 'Today', sel: 'log', explicit: true }), { route: 'Log' });
  assert.deepEqual(foldPlan({ tab: 'Journey', sel: 'curve', explicit: true }), { route: 'SerumCurve' });
  assert.deepEqual(foldPlan({ tab: 'Journey', sel: 'food', explicit: true }), { route: 'FoodChat' });
  assert.equal(foldPlan({ tab: 'Today', sel: 'log', explicit: false }), null, 'a default is never pushed');
  assert.equal(foldPlan({ tab: 'Today', sel: 'dose:p1', explicit: true }), null, 'a dose lives on Today itself');
  assert.equal(foldPlan({ tab: 'Protocols', sel: 'p1', explicit: true }), null, 'the protocol screen is inside the tab');
  assert.equal(foldPlan({ tab: 'Settings', sel: 'privacy', explicit: true }), null);
});

test('BK-10: unfolding moves a pushed screen onto its tab page', () => {
  assert.deepEqual(unfoldPlan('Log', 'Today'), { tab: 'Today', sel: 'log' });
  assert.deepEqual(unfoldPlan('Progress', 'Journey'), { tab: 'Journey', sel: 'progress' });
  assert.deepEqual(unfoldPlan('SerumCurve', 'Journey'), { tab: 'Journey', sel: 'curve' });
  assert.deepEqual(unfoldPlan('FoodChat', 'Journey'), { tab: 'Journey', sel: 'food' });
  assert.equal(unfoldPlan('Paywall', 'Today'), null, 'BK-11: the paywall stays a full screen');
  assert.equal(unfoldPlan('FAQ', 'Settings'), null);
});

test('BK-8: each tab keeps its own open item; listeners hear changes', () => {
  sel.resetAllSelections();
  const heard = [];
  const off = sel.onSelectionChange((tab, v) => heard.push([tab, v && v.sel]));
  sel.setSelection('Protocols', 'p2');
  sel.setSelection('Journey', 'curve');
  assert.equal(sel.getSelection('Protocols').sel, 'p2');
  assert.equal(sel.getSelection('Journey').sel, 'curve');
  assert.equal(sel.getSelection('Today'), null);
  sel.setSelection('Protocols', 'p2'); // same value: no second event
  off();
  sel.setSelection('Protocols', 'p3');
  assert.deepEqual(heard, [['Protocols', 'p2'], ['Journey', 'curve']]);
  sel.resetAllSelections();
});

// Journey review 2026-10-01 (F1, F2, F3, F10): defects in the shared foundation, red first.
const fs = require('fs');
const path = require('path');
const readSrc = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

test('BK-10 (F3): unfolding moves a pushed screen only onto the page of the tab it was opened from', () => {
  assert.deepEqual(unfoldPlan('Log', 'Today'), { tab: 'Today', sel: 'log' });
  assert.equal(unfoldPlan('Log', 'Protocols'), null, 'Log opened from My Protocols stays where it is');
  assert.deepEqual(unfoldPlan('SerumCurve', 'Body'), { tab: 'Body', sel: 'curve' }, 'the Curve from My Body goes back to My Body');
  assert.deepEqual(unfoldPlan('SerumCurve', 'Journey'), { tab: 'Journey', sel: 'curve' });
  assert.equal(unfoldPlan('SerumCurve', 'Today'), null, 'Curve opened from the Dose log on Today stays');
  assert.equal(unfoldPlan('FoodChat', 'Today'), null, 'the chat opened from Today stays');
  assert.deepEqual(unfoldPlan('FoodChat', 'Journey'), { tab: 'Journey', sel: 'food' });
});

test('BK-10 (F3): folding with the Curve open on the My Body page pushes the Curve', () => {
  assert.deepEqual(foldPlan({ tab: 'Body', sel: 'curve', explicit: true }), { route: 'SerumCurve' });
});

test('BK-10 (F1): only the focused tab pushes on fold, and never over another stack screen', () => {
  const src = readSrc('components/BookPanes.js');
  const fold = src.slice(src.indexOf('export function useFoldPush'), src.indexOf('export function useUnfoldToPage'));
  assert.match(fold, /navigation\.isFocused\(\)/, 'focus check');
  assert.match(fold, /topRouteName\(/, 'checks that MainTabs is the top of the stack');
});

test('BK-10 (F2): unfolding pops back to the tabs instead of pushing a second copy of them', () => {
  const src = readSrc('components/BookPanes.js');
  const unfold = src.slice(src.indexOf('export function useUnfoldToPage'));
  assert.match(unfold, /navigation\.popTo\('MainTabs'/);
  assert.doesNotMatch(unfold, /navigation\.navigate\('MainTabs'/);
  assert.match(unfold, /navigation\.isFocused\(\)/, 'only the screen on top moves');
});

test('F10: a real sign-out clears every open right-page item', () => {
  // The wipe steps live in lib/signedOut (runWipeSteps) and lib/accountGuard (the cross-account
  // discard, DV-242 in 1.3.1); App hands both the function.
  const app = readSrc('App.js');
  assert.match(app, /resetAllSelections, \/\/ S-26: the next account starts with no open right-page items/);
  assert.match(readSrc('lib/signedOut.js'), /d\.resetAllSelections/);
  assert.match(readSrc('lib/accountGuard.js'), /d\.resetAllSelections/);
});

// A-161 (founder 2026-10-22, on the Fold): the open Fold is nearly square both ways, so it shows two
// pages in either orientation; BK-13 (one column on its side) is reversed. Folded / iPhone: one column.
test('BK-13 (A-161): the open Fold shows two pages held upright AND on its side', () => {
  assert.equal(isBook(750, 790), true, 'Z Fold 7 open, upright');
  assert.equal(isBook(832, 690), true, 'Z Fold 7 open, on its side (taskbar shown)');
  assert.equal(isBook(832, 690, 'android', { width: 832, height: 750 }), true, 'extra posture arguments from an old caller change nothing');
  assert.equal(isBook(904, 640), true, 'any window at least 700 x 560');
  assert.equal(isBook(412, 900), false, 'Fold folded / a phone in portrait');
  assert.equal(isBook(956, 440), false, 'iPhone in landscape');
});

test('BK-21: BookPanes moves screen-reader focus to the right page when another item opens', () => {
  const src = readSrc('components/BookPanes.js');
  assert.match(src, /AccessibilityInfo\.setAccessibilityFocus/);
  assert.match(src, /\[leftKey, rightKey\]/); // FT-3: the left page too, when its key changes
  assert.match(src, /isBook\(width, height\)/, 'A-161: the window size alone decides');
});

// BK-22: a screen shown on a right page never navigates back or replaces the screen under it.
for (const [file, prop] of [['screens/LogScreen.js', 'embedded'], ['screens/ProgressScreen.js', 'embedded'], ['screens/SerumCurveScreen.js', 'embedded'], ['screens/FoodChatScreen.js', 'embedded']]) {
  test(`BK-22: ${file} guards goBack and replace when ${prop}`, () => {
    const src = readSrc(file);
    const lines = src.split('\n');
    lines.forEach((line, i) => {
      if (/navigation\.(goBack|replace)\(/.test(line)) {
        const ctx = lines.slice(Math.max(0, i - 6), i + 1).join('\n');
        assert.match(ctx, /embedded/, `${file}:${i + 1} calls ${line.trim()} without an embedded guard nearby`);
      }
    });
  });
}

test('BK-14: a real sign-out also clears every kept draft (the next account never sees them)', () => {
  // Same wipe steps as F10 (lib/signedOut runWipeSteps; DV-242 lib/accountGuard discard).
  const app = readSrc('App.js');
  assert.match(app, /clearAllDrafts, \/\/ S-26 BK-14: typed-but-unsaved drafts stay with their account/);
  assert.match(readSrc('lib/signedOut.js'), /d\.clearAllDrafts/);
  assert.match(readSrc('lib/accountGuard.js'), /d\.clearAllDrafts/);
});

test('A-161: useBook no longer reads the screen posture (the old BK-13 rule is gone, not kept as a fallback)', () => {
  const src = readSrc('components/BookPanes.js');
  assert.doesNotMatch(src, /Dimensions\.get\('screen'\)/);
  assert.doesNotMatch(readSrc('lib/bookLayout.js'), /screen\.height|platform !== 'android'/);
});
