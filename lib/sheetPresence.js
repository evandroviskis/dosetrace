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

// Unmounted while on screen: the native window goes with it and nothing reports the end, so the turn is freed by a
// timer (iOS needs ~0.5 s for a full-screen Modal; Android one frame).
function unmountReleaseMs() {
  try { return require('react-native').Platform.OS === 'ios' ? 500 : 16; } catch { return 500; }
}

function createSheetQueue({ onChange, setTimer = (fn, ms) => setTimeout(fn, ms), unmountMs = unmountReleaseMs } = {}) {
  // state: waiting | live | closing (animation running) | dismissing (native window taken away, onDismiss awaited)
  const entries = new Map(); // id → { id, root, parent, seq, front, again, state }
  const subs = new Set();
  let seq = 0; let frontSeq = 0;
  const notify = () => { for (const fn of [...subs]) { try { fn(); } catch { /* UI only */ } } if (onChange) onChange(); };
  const holding = (e) => e.state === 'live' || e.state === 'closing' || e.state === 'dismissing';
  const parentUp = (e) => { const p = entries.get(e.parent); return !!p && (p.state === 'live' || p.state === 'closing'); };
  function pump() {
    let again = true;
    while (again) {
      again = false;
      // a child goes as soon as its mother is on screen, one child at a time per mother
      for (const e of entries.values()) {
        if (e.state !== 'waiting' || !e.parent || !parentUp(e)) continue;
        const sibling = [...entries.values()].some((o) => o !== e && o.parent === e.parent && holding(o));
        if (!sibling) { e.state = 'live'; again = true; }
      }
      const busy = [...entries.values()].some((e) => !e.parent && holding(e));
      if (busy) continue;
      let best = null;
      for (const e of entries.values()) {
        if (e.state !== 'waiting' || e.parent) continue;
        if (!best || (e.front && !best.front) || (e.front === best.front && ((e.root && !best.root) || (e.root === best.root && e.seq < best.seq)))) best = e;
      }
      if (best) { best.state = 'live'; again = true; }
    }
  }
  const api = {
    // The window wants to be on screen. A repeated request of a window that is closing takes it back; one whose
    // native window was already taken away waits for release() and then goes first.
    request(id, { root = false, parent = null } = {}) {
      const e = entries.get(id);
      if (e) {
        if (e.detached) return;
        if (e.state === 'closing') e.state = 'live';
        else if (e.state === 'dismissing') { e.again = true; return; }
        else return;
      } else entries.set(id, { id, root: !!root, parent: parent || null, seq: seq++, front: false, again: false, state: 'waiting' });
      pump();
      notify();
    },
    // No longer wanted: a waiting window leaves at once; a live one is closing and keeps the turn until release().
    withdraw(id) {
      const e = entries.get(id);
      if (!e) return;
      if (e.state === 'waiting') entries.delete(id);
      else if (e.state === 'dismissing') e.again = false;
      else e.state = 'closing';
      pump();
      notify();
    },
    // done(): the native window was taken away (the close ended); only its onDismiss is awaited. No new request takes
    // the turn back from here.
    dismissing(id) {
      const e = entries.get(id);
      if (!e || e.detached || (e.state !== 'closing' && e.state !== 'live')) return;
      e.state = 'dismissing';
    },
    // The native dismissal has ended (only a closing / dismissing window is released).
    release(id) {
      const e = entries.get(id);
      if (!e || e.detached || (e.state !== 'closing' && e.state !== 'dismissing')) return;
      if (e.again) { e.again = false; e.state = 'waiting'; e.front = true; e.seq = --frontSeq; } else entries.delete(id);
      pump();
      notify();
    },
    // Unmounted: a waiting window leaves at once; one that is on screen (or leaving) frees the turn by a timer,
    // as nothing will report its native dismissal.
    remove(id) {
      const e = entries.get(id);
      if (!e) return;
      for (const c of [...entries.values()]) if (c.parent === id) entries.delete(c.id);
      if (e.state === 'waiting') entries.delete(id);
      else if (!e.detached) {
        e.detached = true; e.state = 'dismissing'; e.again = false;
        setTimer(() => { if (entries.get(id) === e) { entries.delete(id); pump(); notify(); } }, unmountMs());
      }
      pump();
      notify();
    },
    isGranted: (id) => { const e = entries.get(id); return !!e && e.state === 'live'; },
    // Requested, on screen or still leaving: what the update invitation and the discovery sheets wait for.
    count: () => entries.size,
    rootCount: () => [...entries.values()].filter((e) => e.root).length,
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
  return api;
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
// Calls onGone() once each time the blocking signal falls: the root window has had its native dismissal (and, on the
// next turn, nothing else asked for a root sheet in the meantime).
// → off().
function onRootSheetsGone(onGone) {
  let was = rootSheetBlocking();
  // Delivered on the next turn of the event loop and checked again: the window's own onDismiss (the button's action,
  // which may ask another root sheet) runs right after the release, and Today's question must not go ahead of it.
  const check = () => {
    const now = rootSheetBlocking();
    const fell = was && !now;
    was = now;
    if (fell) setTimeout(() => { if (!rootSheetBlocking()) onGone(); }, 0);
  };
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
  return { id, granted: !!wanted && granted, release: () => sheetQueue.release(id), dismissing: () => sheetQueue.dismissing(id) };
}

module.exports = { createSheetQueue, sheetQueue, openSheetCount, onSheetsChange, useSheetSlot, setRootSheetPending, rootSheetPending, setRootDeviceHeld, rootSheetBlocking, onRootSheetsGone, mayShowDiscovery };
