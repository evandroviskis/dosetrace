'use strict';
// The one queue of the app's windows (founder decision c082fe4e, 2026-12-16). On iPhone two native Modals at the
// same time leave one invisible and holding every touch (frozen app, proven on the iPhone Duo), so EVERY window
// (components/PresenceModal; __tests__/updateNoticeReview.test.js fails on any <Modal that does not come from it)
// asks this queue for the slot and presents only when it is given:
//  - one window at a time. A window counts from the moment it is requested until its native dismissal has ended
//    (PresenceModal releases it from onDismiss; on Android after the close animation and a frame), never only while
//    its visible prop is true;
//  - the root sheets (App.js: device / takeover, link, account, onboarding, dropped edit) go before the ordinary
//    ones; then the order of the request;
//  - a window that is no longer wanted while it waits leaves the queue and never appears; one that unmounts frees
//    its turn; a window that is live is never taken away or covered (what was typed in it stays);
//  - a window rendered INSIDE another one (the country list inside Edit profile) is a child of it and is presented
//    from it, as iOS requires (modalStacking test): the context in PresenceModal gives its parent id.
// Plain CommonJS; the React hook (useSheetSlot) is a thin wrapper so the queue runs under node.

function createSheetQueue({ onChange } = {}) {
  const entries = new Map(); // id → { id, root, parent, seq, state: 'waiting' | 'live' | 'closing' }
  const subs = new Set();
  let seq = 0;
  const notify = () => { for (const fn of [...subs]) { try { fn(); } catch { /* UI only */ } } if (onChange) onChange(); };
  const holding = (e) => e.state === 'live' || e.state === 'closing';
  const parentUp = (e) => { const p = entries.get(e.parent); return !!p && holding(p); };
  function pump() {
    let again = true;
    while (again) {
      again = false;
      // a child goes as soon as its parent is on screen
      for (const e of entries.values()) {
        if (e.state === 'waiting' && e.parent && parentUp(e)) { e.state = 'live'; again = true; }
      }
      const busy = [...entries.values()].some((e) => !e.parent && holding(e));
      if (busy) continue;
      let best = null;
      for (const e of entries.values()) {
        if (e.state !== 'waiting' || e.parent) continue;
        if (!best || (e.root && !best.root) || (e.root === best.root && e.seq < best.seq)) best = e;
      }
      if (best) { best.state = 'live'; again = true; }
    }
  }
  return {
    // The window wants to be on screen. A repeated request of a window that is closing takes it back.
    request(id, { root = false, parent = null } = {}) {
      const e = entries.get(id);
      if (e) { if (e.state === 'closing') e.state = 'live'; else return; } else entries.set(id, { id, root: !!root, parent: parent || null, seq: seq++, state: 'waiting' });
      pump();
      notify();
    },
    // No longer wanted: a waiting window leaves at once; a live one is closing and keeps the turn until release().
    withdraw(id) {
      const e = entries.get(id);
      if (!e) return;
      if (e.state === 'waiting') entries.delete(id); else e.state = 'closing';
      pump();
      notify();
    },
    // The native dismissal has ended (only a closing window is released).
    release(id) {
      const e = entries.get(id);
      if (!e || e.state !== 'closing') return;
      entries.delete(id);
      pump();
      notify();
    },
    // Unmounted: the turn is free whatever its state.
    remove(id) {
      if (!entries.delete(id)) return;
      for (const e of [...entries.values()]) if (e.parent === id) entries.delete(e.id);
      pump();
      notify();
    },
    isGranted: (id) => { const e = entries.get(id); return !!e && e.state === 'live'; },
    // Requested, on screen or still leaving: what the update invitation and the discovery sheets wait for.
    count: () => entries.size,
    rootCount: () => [...entries.values()].filter((e) => e.root).length,
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}

// Everyone who re-checks when anything about the windows changes (the queue, the two signals below).
const changeSubs = new Set();
function emit() { for (const fn of [...changeSubs]) { try { fn(); } catch { /* UI only */ } } }
const sheetQueue = createSheetQueue({ onChange: emit });
const openSheetCount = () => sheetQueue.count();
function onSheetsChange(fn) { changeSubs.add(fn); return () => changeSubs.delete(fn); }

// The takeover notice is awaited with no sheet at all (up to 3 minutes, App.js noticeHold): only the feature
// discovery sheets wait for it (mayShowDiscovery), the queue never does.
let rootPending = false;
function setRootSheetPending(v) { const b = !!v; if (b === rootPending) return; rootPending = b; emit(); }
function rootSheetPending() { return rootPending; }
// A device sheet's button is still being answered (App.js deviceHeld): no other window of Today may start; this is a
// wait for the device's ANSWER, not for a window.
let deviceHeld = false;
function setRootDeviceHeld(v) { const b = !!v; if (b === deviceHeld) return; deviceHeld = b; emit(); }
// Today's questions wait for a root sheet requested or on screen (queue) or a device answer in flight.
function rootSheetBlocking() { return deviceHeld || sheetQueue.rootCount() > 0; }
// Calls onGone() once each time the blocking signal falls: the root window has had its native dismissal.
// → off().
function onRootSheetsGone(onGone) {
  let was = rootSheetBlocking();
  const check = () => { const now = rootSheetBlocking(); if (was && !now) { was = now; onGone(); } else was = now; };
  return onSheetsChange(check);
}
// May a feature-discovery sheet present now?
function mayShowDiscovery({ rootPending: rp = false, otherSheetsOpen = false } = {}) { return !rp && !otherSheetsOpen; }

// React: the turn of one window. wanted = its visible prop; → { id, granted, release }.
let idSeq = 0;
function useSheetSlot(wanted, { root = false, parent = null } = {}) {
  const { useEffect, useRef, useState } = require('react');
  const idRef = useRef(null);
  if (!idRef.current) idRef.current = 'sheet' + (++idSeq);
  const id = idRef.current;
  const [granted, setGranted] = useState(false);
  useEffect(() => {
    const sync = () => setGranted(sheetQueue.isGranted(id));
    const off = sheetQueue.subscribe(sync);
    return () => { off(); sheetQueue.remove(id); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (wanted) sheetQueue.request(id, { root, parent }); else sheetQueue.withdraw(id);
    setGranted(sheetQueue.isGranted(id));
  }, [!!wanted]); // eslint-disable-line react-hooks/exhaustive-deps
  return { id, granted: !!wanted && granted, release: () => sheetQueue.release(id) };
}

module.exports = { createSheetQueue, sheetQueue, openSheetCount, onSheetsChange, useSheetSlot, setRootSheetPending, rootSheetPending, setRootDeviceHeld, rootSheetBlocking, onRootSheetsGone, mayShowDiscovery };
