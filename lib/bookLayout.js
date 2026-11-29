// Book layout on foldables (S-26, docs/specs/book-layout.md, founder-signed 2026-10-01).
// Pure rules, CommonJS so plain Node tests can load them (no React Native imports).
//
// Wide enough (BK-1) → two pages: the list on the left, the opened item on the right, a
// gutter over the hinge (BK-9). Otherwise one column, exactly as today (BK-2).

const BOOK_MIN_W = 700;
const BOOK_MIN_H = 560;
const GUTTER = 22;

// BK-1: both sides must be large. An iPhone in landscape (956 × 440) and a folded Fold stay one
// column. A-161 (founder 2026-10-22): the open Fold is nearly square both ways, so it shows two pages
// held upright AND on its side (the 2026-10-01 BK-13 posture rule is reversed).
function isBook(width, height) {
  const w = Number(width), h = Number(height);
  return w >= BOOK_MIN_W && h >= BOOK_MIN_H;
}

// Two pages around a gutter on the window centre, so the fold lands in the gutter (BK-9). The
// gutter stays on the hinge whatever the safe area: each page loses only its own side's inset (the
// open iPhone Duo has a status column on one edge; founder 2026-11-28: every Fold rule applies to any
// phone that opens like a book). No side insets (Galaxy Z Fold): two equal halves, as before.
function paneWidths(width, insets) {
  const w = Number(width);
  const l = Math.max(0, Number(insets && insets.left) || 0);
  const r = Math.max(0, Number(insets && insets.right) || 0);
  const half = (w - GUTTER) / 2;
  return { left: Math.max(0, Math.floor(half - l)), right: Math.max(0, Math.floor(half - r)), gutter: GUTTER };
}

// The width a screen's (left) page really has: the left page in the book, the window minus the
// side insets on one column (the closed Duo's status column is not page).
function pageWidth({ width, insets, book }) {
  if (book) return paneWidths(width, insets).left;
  const l = Math.max(0, Number(insets && insets.left) || 0);
  const r = Math.max(0, Number(insets && insets.right) || 0);
  return Math.max(0, Number(width) - l - r);
}

// The right page when the user has not chosen anything yet in that tab (BK-3…BK-7).
function defaultSelection(tab, data = {}) {
  switch (tab) {
    case 'Today': return 'log';
    case 'Protocols': return data.openProtocolId || (data.protocolIds && data.protocolIds[0]) || null;
    case 'Journey': return 'progress';
    case 'Body': return 'labs'; // A-125 MB2-4: the lab journal, so the right page is never blank
    case 'Settings': return 'account'; // Preferences, the first group (prototype order)
    default: return null;
  }
}

// Right-page items that live on a pushed stack screen when the app is one column.
const STACK_ROUTE = {
  Today: { log: 'Log' },
  Journey: { progress: 'Progress', curve: 'SerumCurve', food: 'FoodChat' },
  Body: { curve: 'SerumCurve' },
};

// BK-10, folding: the item the user opened on the right page becomes a pushed screen.
// Items that live inside the tab's own screen (a protocol, a lab test, a Settings group,
// a dose) need no push: the tab shows them itself. A default nobody chose is not pushed.
function foldPlan({ tab, sel, explicit }) {
  if (!explicit || !sel) return null;
  const route = STACK_ROUTE[tab] && STACK_ROUTE[tab][sel];
  return route ? { route } : null;
}

// BK-10, unfolding: a pushed stack screen moves onto the right page of the tab it was
// opened from (`underTab`, the tab showing under the stack), when that tab has a page for
// it. Otherwise it stays where it is, so the user never lands on another tab (F3).
const ROUTE_PAGE = {
  Log: { Today: 'log' },
  Progress: { Journey: 'progress' },
  SerumCurve: { Journey: 'curve', Body: 'curve' },
  FoodChat: { Journey: 'food' },
};
function unfoldPlan(routeName, underTab) {
  const pages = ROUTE_PAGE[routeName];
  const sel = pages && underTab ? pages[underTab] : null;
  return sel ? { tab: underTab, sel } : null;
}

// Fold 2026-10-07: the measured root size (laidOut) wins over the window size React Native reports,
// which can stay at the unfolded size after closing the phone. Before the first layout: the window.
function pickWindowSize(laidOut, win) {
  if (laidOut && Number(laidOut.width) > 0 && Number(laidOut.height) > 0) return { ...win, width: laidOut.width, height: laidOut.height };
  return win;
}

module.exports = { pickWindowSize, BOOK_MIN_W, BOOK_MIN_H, GUTTER, isBook, paneWidths, pageWidth, defaultSelection, foldPlan, unfoldPlan };
