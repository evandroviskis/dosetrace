'use strict';
// One active device, OD-16 iPhone part (founder 2026-12-12). PLAN: the server sends the replaced iPhone
// ONE silent push {type: 'device_replaced'} at the takeover (supabase/functions/device-replaced-push).
// The app wakes in the background and runs the SAME replaced-device path the Android background refresh
// uses (lib/deviceRuntime backgroundDeviceCheck: by the phone's secret, no session refresh → verdict
// stored outside the wiped stores → reminders cancelled), then cancels every scheduled notification
// once more. No UI, no sign-out, no pull, nothing scheduled. Plain CommonJS with injected dependencies
// (lib/replacedWakeTask wires the real ones). The next open shows the OD-4 notice and signs out as today.

const REPLACED_TYPE = 'device_replaced';

// Is this background notification the server's replaced-device push? It reaches the task in several
// shapes (direct data, a notification request, dataString / body JSON); a tap or a button never counts.
function isReplacedPush(p, depth = 0) {
  if (!p || typeof p !== 'object' || depth > 5) return false;
  if (p.actionIdentifier) return false;
  if (p.type === REPLACED_TYPE) return true;
  for (const k of ['dataString', 'body']) {
    if (typeof p[k] === 'string' && p[k].includes(REPLACED_TYPE)) {
      try { const o = JSON.parse(p[k]); if (o && o.type === REPLACED_TYPE) return true; } catch { /* not JSON */ }
    }
  }
  for (const k of ['data', 'notification', 'request', 'content', 'payload']) {
    if (p[k] && typeof p[k] === 'object' && isReplacedPush(p[k], depth + 1)) return true;
  }
  return false;
}

// → 'ignored' | 'wipe_pending' | 'db_closed' | 'replaced' | 'kept'
async function runReplacedWake(payload, d) {
  if (!isReplacedPush(payload)) return 'ignored';
  let wipe = null;
  try { wipe = await d.isWipePending(); } catch { wipe = null; }
  if (wipe) return 'wipe_pending';
  let dbOk = true;
  try { dbOk = d.ensureDb() !== false; } catch { dbOk = false; }
  if (!dbOk) return 'db_closed';
  let verdict = 'unknown';
  try { verdict = await d.deviceCheck(); } catch { verdict = 'unknown'; }
  if (verdict !== 'replaced') return 'kept'; // no answer is never a verdict (OD-5)
  try { await d.cancelAll(); } catch { /* the verdict path already cancelled them */ }
  return 'replaced';
}

module.exports = { REPLACED_TYPE, isReplacedPush, runReplacedWake };
