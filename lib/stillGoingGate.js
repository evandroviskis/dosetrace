// A-122 (founder 2026-10-15): "Still going?" asked about a protocol taken yesterday on the other
// phone. Today decided "no dose for N days" from the phone's local dose_logs before the session's
// startup download from the cloud had brought that dose. The decision now waits for the session's
// first sync result (success OR error), or for a known-offline state (no download is coming, so an
// offline user is still asked from what the phone has). No imports: lib/sync's listener bus and
// connectivity are passed in (pure, runs under plain node).

// May Today decide "no dose for N days" now?
export function mayCheckStillGoing({ firstSyncSettled, online } = {}) {
  if (firstSyncSettled) return true;
  return online === false;
}

// Review fix (feat/diario-insulina): an EMPTY list is the empty state only once the first pull has
// had its say; before that (a new phone after "Usar aqui", a fresh sign-in) the screens show Today's
// skeleton. count: the protocols the screen holds; settledOnce: gate.hasSettledOnce().
// One-frame empty card after a takeover: the gate settles on import_complete BEFORE the screen's
// (coalesced, async) reload has refilled the list, so count was 0 and settledOnce true for a moment.
// settleEpoch: gate.settleEpoch() now; listedEpoch: the epoch read at the START of the screen's last
// completed list read (-1 before any). The empty state needs a read that began after the settle.
export function showFirstPullPlaceholder({ count, loading, settledOnce, settleEpoch = 0, listedEpoch = 0 } = {}) {
  if (loading || count !== 0) return false;
  return !settledOnce || listedEpoch < settleEpoch;
}

// Review fix 1b: sync_error / import_error / the foreground cap raise the settle epoch with no list reload of
// their own, so a screen reloads once whenever the epoch rises above its last read (and above the epoch it
// already asked a reload for).
export function needsSettleReload({ settleEpoch = 0, listedEpoch = 0, requestedEpoch = 0 } = {}) {
  return settleEpoch > listedEpoch && settleEpoch > requestedEpoch;
}

const SETTLES = ['sync_complete', 'sync_error', 'import_complete', 'import_error'];
// A-123 F4: App.js asks for a sync on return to the foreground at most once a minute; a sync result
// newer than that is fresh enough, so the gate stays open for it (and never waits on a sync that
// App.js's throttle will not ask for). Keep equal to App.js's throttle (missedScanGate test).
const FOREGROUND_FRESH_MS = 60000;
// Council fix 1 (founder 2026-10-16): the gate never stays closed. Closed on foreground, it asks
// lib/sync for the sync it waits on (App.js asks none without a session); if no pass starts within
// this cap (no pass will run), it opens again. A pass that started keeps it closed until its result.
const FOREGROUND_CAP_MS = 15000;

// Is a sync result (or App.js's last foreground sync) at lastTs stale at nowTs? A minute or more —
// or a clock that moved back (lastTs in the future), which would otherwise look "fresh" forever.
export function isForegroundStale(nowTs, lastTs, freshMs = FOREGROUND_FRESH_MS) {
  if (lastTs == null || nowTs < lastTs) return true;
  return nowTs - lastTs >= freshMs;
}

// One gate for the app session, over lib/sync's events. Created when the screen module loads, so
// it hears the first pass even when Today mounts after it. A full import (new device / another
// account) replaces the local data: the gate closes until it ends.
// A-123 F4: back in the foreground (addForegroundListener: AppState 'active') after a while, the phone
// may have slept through a night and doses logged on the other phone: the gate closes again until
// the foreground sync's result (success or error) or a known-offline state — unless the last result
// is under FOREGROUND_FRESH_MS old (council fix 1: then it asks requestSync for that sync and opens
// after FOREGROUND_CAP_MS if no pass starts). now / setTimer / clearTimer: the clock (tests).
export function createFirstSyncGate({
  addSyncListener, isOnlineNow, addForegroundListener, requestSync,
  now = () => Date.now(), setTimer = setTimeout, clearTimer = clearTimeout,
}) {
  let settled = false;
  let settledOnce = false; // latched: a result, a cap opening or known-offline; a full import resets it
  let settledAt = null;
  let epoch = 0; // counts first settles (settledOnce false -> true); screens compare it with their last list read
  const markSettledOnce = () => { if (!settledOnce) epoch++; settledOnce = true; };
  const subs = [];
  const notify = () => { for (const fn of subs.slice()) { try { fn(); } catch { /* a screen's callback never breaks the gate */ } } };
  let waiters = [];
  let capTimer = null;
  const stopCap = () => { if (capTimer != null) { clearTimer(capTimer); capTimer = null; } };
  const online = () => { try { return isOnlineNow(); } catch { return null; } };
  const isOpen = () => mayCheckStillGoing({ firstSyncSettled: settled, online: online() });
  function flush() {
    if (!waiters.length || !isOpen()) return;
    const ready = waiters;
    waiters = [];
    for (const resolve of ready) resolve();
  }
  addSyncListener((e) => {
    if (!e) return;
    // A pass (or an import) is running: its result is coming, so the cap must not open the gate first.
    if (e.type === 'sync_start') { stopCap(); return; }
    if (e.type === 'import_start') { stopCap(); settled = false; settledOnce = false; notify(); return; }
    if (SETTLES.includes(e.type)) { stopCap(); settled = true; markSettledOnce(); settledAt = now(); }
    flush();
    notify();
  });
  if (typeof addForegroundListener === 'function') {
    addForegroundListener(() => {
      // Before the session's first result the startup sync is still coming (App.js, once the session
      // is restored): wait for it as before — an early pass with no user yet would settle the gate
      // before the real download.
      if (settledAt == null) { settled = false; return; }
      if (settled && !isForegroundStale(now(), settledAt)) return;
      settled = false;
      if (typeof requestSync === 'function') { try { requestSync(); } catch { /* the cap still opens it */ } }
      stopCap();
      capTimer = setTimer(() => { capTimer = null; settled = true; markSettledOnce(); flush(); notify(); }, FOREGROUND_CAP_MS);
      if (capTimer && typeof capTimer.unref === 'function') capTimer.unref();
    });
  }
  return {
    isOpen,
    // Sign-out: the next session (same or another account, same app run) starts as a fresh one — the
    // screens show the skeleton until its first result, not the empty state. Waiters stay queued.
    reset: () => { stopCap(); settled = false; settledOnce = false; settledAt = null; notify(); },
    // True once the gate has settled at least once (a sync / import result, a cap opening) or the
    // phone is known offline (no pull is coming). NOT isOpen(): a foreground closes the gate again,
    // and an empty account must not flash a loader every time.
    settleEpoch: () => epoch,
    hasSettledOnce: () => settledOnce || online() === false,
    subscribe: (fn) => { subs.push(fn); return () => { const i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; },
    whenOpen: () => (isOpen() ? Promise.resolve() : new Promise((resolve) => { waiters.push(resolve); })),
    // A-123: the same wait with a cap (the Settings report must never hang): true when the gate
    // opened in time, false when the cap ran out first.
    whenOpenWithin: (maxMs) => (isOpen() ? Promise.resolve(true) : new Promise((resolve) => {
      const timer = setTimeout(() => resolve(false), maxMs);
      waiters.push(() => { clearTimeout(timer); resolve(true); });
    })),
  };
}
