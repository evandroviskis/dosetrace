'use strict';
// One active device, OD-16 iPhone part (founder 2026-12-12). PLAN: the server sends the replaced iPhone
// ONE silent push {type: 'device_replaced'} at the takeover (supabase/functions/device-replaced-push).
// The app wakes in the background and runs the SAME replaced-device path the Android background refresh
// uses (lib/deviceRuntime backgroundDeviceCheck: by the phone's secret, no session refresh → verdict
// stored outside the wiped stores → reminders cancelled), then cancels every scheduled notification
// once more. No UI, no sign-out, no pull, nothing scheduled. Plain CommonJS with injected dependencies
// (lib/replacedWakeTask wires the real ones). The next open shows the OD-4 notice and signs out as today.

const REPLACED_TYPE = 'device_replaced';

// The type a payload carries, read from its direct field, its parsed dataString or its body (an object, or
// a JSON string). Never throws.
function typeOf(o) {
  if (!o || typeof o !== 'object') return null;
  if (typeof o.type === 'string') return o.type;
  for (const raw of [o.dataString, o.body]) {
    if (raw && typeof raw === 'object' && typeof raw.type === 'string') return raw.type;
    if (typeof raw === 'string') { try { const j = JSON.parse(raw); if (j && typeof j.type === 'string') return j.type; } catch { /* not JSON */ } }
  }
  return null;
}

// Is this background notification the server's replaced-device push? On iOS the task gets
// {data: {body: {type}, dataString: '{"type":...}'}, notification: null, aps} (expo-notifications
// BackgroundEventTransformer.swift); a direct {type}, or an Android-style notification request, also match.
// A tap or a button (actionIdentifier) never counts.
function isReplacedPush(p) {
  if (!p || typeof p !== 'object' || p.actionIdentifier) return false;
  const content = p.notification && p.notification.request && p.notification.request.content;
  return [p, p.data, content && content.data].some((c) => typeOf(c) === REPLACED_TYPE);
}

// → 'ignored' | 'wipe_pending' | 'db_closed' | 'replaced' | 'kept'
// d.enterBackground() / d.leaveBackground(token): the background-run mode of lib/backgroundMode around the
// device check only (stored session, no token refresh, the XHR-based fetch that needs no JS timer).
async function runReplacedWake(payload, d) {
  if (!isReplacedPush(payload)) return 'ignored';
  let wipe = null;
  try { wipe = await d.isWipePending(); } catch { wipe = null; }
  if (wipe) return 'wipe_pending';
  let dbOk = true;
  try { dbOk = d.ensureDb() !== false; } catch { dbOk = false; }
  if (!dbOk) return 'db_closed';
  let verdict = 'unknown';
  let token;
  try {
    if (d.enterBackground) token = d.enterBackground();
    verdict = await d.deviceCheck();
  } catch { verdict = 'unknown'; } finally {
    // Only a run that entered leaves: leave(undefined) would end another run's mode (lib/backgroundMode).
    try { if (d.leaveBackground && token !== null && token !== undefined) d.leaveBackground(token); } catch { /* the foreground resets it */ }
  }
  if (verdict !== 'replaced') return 'kept'; // no answer is never a verdict (OD-5)
  // Which verdict THIS run stored (its `at`): the second cancel below acts only on that one.
  let mine = null;
  try { if (d.verdictAt) mine = (await d.verdictAt()) || null; } catch { mine = null; }
  try { await d.cancelAll(); } catch { /* the verdict path already cancelled them */ }
  // A resync already running while the verdict arrived may schedule after the cancel above: wait for it,
  // then cancel again if the verdict is stored (the resync itself also re-checks after scheduling).
  try {
    if (d.settle) await d.settle();
    // A takeback + a resync in between (verdict cleared, reminders rebuilt for the active phone) must never
    // be cancelled here: only the verdict this run stored counts.
    if (mine && d.verdictAt && (await d.verdictAt()) === mine) await d.cancelAll();
  } catch { /* the next open shows the notice and cancels */ }
  return 'replaced';
}

// The background-run entry of the wake task: only when the app is not in the foreground (a foreground app
// reads the session through the auth client as always). → () => token | null
function backgroundEnterer(appState, enter) {
  return () => (appState.currentState !== 'active' ? enter() : null);
}

// The resync's own guard (lib/notifications syncAllNotificationsNow): checked after it scheduled. A replaced
// verdict stored meanwhile (the wake, a foreground check) → cancel what was just scheduled.
// d: { readVerdict() → the stored verdict or null, cancelAll() } → true when it cancelled.
async function cancelIfReplacedAfterScheduling(d) {
  let stored = null;
  try { stored = await d.readVerdict(); } catch { stored = null; }
  if (!stored) return false;
  try { await d.cancelAll(); } catch { /* the verdict path cancels too */ }
  return true;
}

module.exports = { backgroundEnterer, REPLACED_TYPE, isReplacedPush, runReplacedWake, cancelIfReplacedAfterScheduling };
