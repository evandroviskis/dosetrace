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

// What Today's questions wait for (senior review of 22871e31): a root sheet WANTED or on screen (every App.js
// DTSheet reports it through useRootSheetSlot: device, link, account, onboarding, dropped-edit sheets) or a device
// sheet's button still being answered (deviceHeld). NOT the takeover-notice hold (rootSheetPending above: up to
// 3 minutes with no sheet at all, only the discovery sheets wait for it).
const rootWanted = new Set();
let deviceHeld = false;
function setRootSheetWanted(token, on) {
  if (on === rootWanted.has(token)) return;
  if (on) rootWanted.add(token); else rootWanted.delete(token);
  changed();
}
function setRootDeviceHeld(v) { const b = !!v; if (b === deviceHeld) return; deviceHeld = b; changed(); }
function rootSheetBlocking() { return deviceHeld || rootWanted.size > 0; }
// Calls onGone() `delayMs` after the blocking signal falls (the native dismissal of the root sheet has ended).
// → off().
function watchRootSheetGone(onGone, delayMs = 900) {
  let was = rootSheetBlocking();
  let timer = null;
  const off = onSheetsChange(() => {
    const now = rootSheetBlocking();
    if (was && !now) { if (timer) clearTimeout(timer); timer = setTimeout(() => { timer = null; onGone(); }, delayMs); }
    if (now && timer) { clearTimeout(timer); timer = null; }
    was = now;
  });
  return () => { off(); if (timer) clearTimeout(timer); };
}
// May a feature-discovery sheet present now?
function mayShowDiscovery({ rootPending: rp = false, otherSheetsOpen = false } = {}) { return !rp && !otherSheetsOpen; }
function onSheetsChange(fn) { subs.add(fn); return () => subs.delete(fn); }

// React: counts this sheet while `visible` is true (and stops on unmount).
function useSheetPresence(visible) {
  const { useEffect } = require('react');
  useEffect(() => markSheet(!!visible), [!!visible]); // eslint-disable-line react-hooks/exhaustive-deps
}

// Frozen app after a takeover (iPhone Duo, 2026-12-16): a ROOT sheet (App.js: device, link, cross-account, onboarding,
// dropped-edit) that mounted while another sheet was open — or while one was still being dismissed natively — stayed
// invisible and its touch layer swallowed every tap. A root sheet only presents when no other sheet is open and the
// last one has been gone for ROOT_SLOT_SETTLE_MS (the native UIKit dismissal, ~0.5 s). Once presented it keeps the slot
// (its own Modal counts as an open sheet) until it is no longer wanted. Pure step + a thin hook.
const ROOT_SLOT_SETTLE_MS = { ios: 700, android: 150 };
// taken: another root sheet owns the slot (one owner at a time: two requested in the same render never both get it).
let slotOwner = null;
function rootSlotStep({ wanted, granted, open, taken }) {
  if (!wanted) return { granted: false, arm: false };
  if (granted) return { granted: true, arm: false };
  return { granted: false, arm: !(open > 0) && !taken };
}
// React: the config to hand to the root DTSheet — the wanted one once the slot is free, else null.
function useRootSheetSlot(config) {
  const { useEffect, useRef, useState } = require('react');
  const tokenRef = useRef(null);
  if (!tokenRef.current) tokenRef.current = {};
  const { Platform } = require('react-native');
  const [granted, setGranted] = useState(false);
  const grantedRef = useRef(false);
  grantedRef.current = granted;
  const wanted = !!config;
  useEffect(() => {
    const token = tokenRef.current;
    if (wanted) setRootSheetWanted(token, true);
    let timer = null;
    const settle = Platform.OS === 'ios' ? ROOT_SLOT_SETTLE_MS.ios : ROOT_SLOT_SETTLE_MS.android;
    const evaluate = () => {
      if (timer) { clearTimeout(timer); timer = null; }
      const step = rootSlotStep({ wanted, granted: grantedRef.current, open: openSheetCount(), taken: !!slotOwner && slotOwner !== token });
      if (step.granted !== grantedRef.current) { grantedRef.current = step.granted; setGranted(step.granted); }
      if (step.arm) timer = setTimeout(() => { timer = null; if (openSheetCount() > 0 || (slotOwner && slotOwner !== token)) return; slotOwner = token; grantedRef.current = true; setGranted(true); }, settle);
    };
    const off = onSheetsChange(evaluate);
    evaluate();
    return () => { off(); if (timer) clearTimeout(timer); if (slotOwner === token) slotOwner = null; setRootSheetWanted(token, false); };
  }, [wanted]); // eslint-disable-line react-hooks/exhaustive-deps
  return wanted && granted ? config : null;
}

module.exports = { rootSlotStep, ROOT_SLOT_SETTLE_MS, useRootSheetSlot, markSheet, openSheetCount, setRootSheetPending, rootSheetPending, setRootSheetWanted, setRootDeviceHeld, rootSheetBlocking, watchRootSheetGone, mayShowDiscovery, onSheetsChange, useSheetPresence };
