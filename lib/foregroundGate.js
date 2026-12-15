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

// A link tapped while the gate is closed (iOS launched the app in the background — the silent push, "Skip this
// meal" — and the person taps a confirm-email / reset-password / universal link before opening the app) has no
// listener: AppMain subscribes to Linking only once mounted, and Linking.getInitialURL only knows the launch
// options. So the gate listens while closed and keeps the latest few URLs here; AppMain hands them to its own
// handler (which dedupes by link key) when it mounts.
const MAX_BUFFERED = 5;
let buffered = [];

// Starts keeping Linking 'url' events. Returns stop(): removes the listener (what was kept stays for AppMain).
function holdUrls(linking) {
  let sub = null;
  try {
    sub = linking.addEventListener('url', (e) => {
      const u = e && e.url ? String(e.url) : '';
      if (!u) return;
      buffered = [...buffered.filter((x) => x !== u), u].slice(-MAX_BUFFERED);
    });
  } catch { sub = null; }
  return () => { if (sub) { try { sub.remove(); } catch { /* gone */ } sub = null; } };
}

// The kept URLs, oldest first; they are handed over once.
function takeBufferedUrls() { const out = buffered; buffered = []; return out; }

// AppMain's links to handle at mount: the launch URL (if any), then what the gate kept, each once.
// getInitialURL: () => Promise<string | null>. A failing read never loses the kept links.
async function urlsToHandle(getInitialURL) {
  let initial = null;
  try { initial = await getInitialURL(); } catch { initial = null; }
  const out = [];
  for (const u of [initial, ...takeBufferedUrls()]) if (u && !out.includes(String(u))) out.push(String(u));
  return out;
}

// takeBufferedUrls EMPTIES the buffer, so two readers (the auth links and the widget links in App.js) calling
// urlsToHandle each would steal the other's held links (a reset-password or confirm-email link dropped). The first
// call reads once; every later call gets the same list, each reader keeping what is its own.
let shared = null;
function sharedUrlsToHandle(getInitialURL) {
  if (!shared) shared = urlsToHandle(getInitialURL);
  return shared;
}
function resetSharedUrls() { shared = null; }

module.exports = { launchedInBackground, watchForeground, holdUrls, takeBufferedUrls, urlsToHandle, sharedUrlsToHandle, resetSharedUrls };
