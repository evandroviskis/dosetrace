'use strict';
// A-127 UN-2 "never over another sheet", and the required screen never swapped in over a form: every
// Modal in the app reports while it is visible (components/PresenceModal wraps React Native's Modal;
// __tests__/updateNoticeReview.test.js fails on any <Modal that does not come from it). The update
// notice waits while the count is above 0 and re-checks when it changes (onSheetsChange).
// Plain CommonJS; the React hook is a thin wrapper (useSheetPresence) so the counter runs under node.

let open = 0;
const subs = new Set();
function changed() { for (const fn of subs) { try { fn(open); } catch { /* UI only */ } } }

// → close(): call once when the sheet closes (a second call does nothing).
function markSheet(isOpen) {
  if (!isOpen) return () => {};
  open += 1;
  changed();
  let done = false;
  return () => { if (!done) { done = true; open = Math.max(0, open - 1); changed(); } };
}

function openSheetCount() { return open; }

// A root sheet (App.js: a device sheet such as the takeover notice, a link sheet, the cross-account sheet)
// can be PENDING before its Modal is visible. Two RN Modals presented at once on iOS leave one invisible
// and still touch-blocking, so a feature-discovery sheet waits for it (mayShowDiscovery).
let rootPending = false;
function setRootSheetPending(v) { const b = !!v; if (b === rootPending) return; rootPending = b; changed(); }
function rootSheetPending() { return rootPending; }
// May a feature-discovery sheet present now?
function mayShowDiscovery({ rootPending: rp = false, otherSheetsOpen = false } = {}) { return !rp && !otherSheetsOpen; }
function onSheetsChange(fn) { subs.add(fn); return () => subs.delete(fn); }

// React: counts this sheet while `visible` is true (and stops on unmount).
function useSheetPresence(visible) {
  const { useEffect } = require('react');
  useEffect(() => markSheet(!!visible), [!!visible]); // eslint-disable-line react-hooks/exhaustive-deps
}

module.exports = { markSheet, openSheetCount, setRootSheetPending, rootSheetPending, mayShowDiscovery, onSheetsChange, useSheetPresence };
