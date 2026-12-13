'use strict';
// F1 (senior review of 84d92cc2): with UIBackgroundModes remote-notification, iOS can launch the whole app
// in the BACKGROUND for the silent device_replaced push. App.js's cold start (session read / token refresh,
// purchases, sync engine, account check, the auth listener) must not run then — iOS can suspend the app in
// the middle of a token rotation. So on iOS, an App that mounts while the app is in the background renders
// nothing and mounts its real body at the first 'active'. Module-scope code is untouched (index.js): the
// notification actions and the background tasks never wait for this gate.
// Only 'background' defers: 'inactive' and 'unknown' are what a normal foreground launch can report for a
// moment, and a gate that never opened would be a blank app.
function launchedInBackground(os, state) {
  return os === 'ios' && state === 'background';
}

// Calls onActive ONCE, at the first 'active' (also when it became active between the first read and the
// subscription). Returns stop(): removes the listener (no call after it).
// deps: { getState(), subscribe(cb) → { remove() }, onActive() }
function watchForeground({ getState, subscribe, onActive }) {
  let done = false;
  let sub = null;
  const stop = () => { done = true; if (sub) { try { sub.remove(); } catch { /* gone */ } sub = null; } };
  const fire = () => { if (done) return; stop(); onActive(); };
  sub = subscribe((state) => { if (state === 'active') fire(); });
  if (done) { stop(); return stop; }
  let now = null;
  try { now = getState(); } catch { now = null; }
  if (now === 'active') fire();
  return stop;
}

module.exports = { launchedInBackground, watchForeground };
