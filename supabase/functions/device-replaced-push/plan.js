// One active device, OD-16 iPhone part (founder 2026-12-12). Pure — imported by index.ts (Deno) and by
// __tests__/replacedIphonePush.test.js (node).
//
// PLAN: the takeover (public.claim_device) deletes the replaced phone's push token. A trigger on that
// delete queues the replaced iPhone's token (public.replaced_push_queue) and pings this function
// (pg_net, no secret, like wake-refresh). The function sends ONE silent push per queued iPhone token:
// content-available, data only {type: 'device_replaced'}, no title/body/sound — nothing private. The
// iPhone wakes (lib/replacedWakeTask), asks the server, stores the verdict, cancels its reminders. If
// Apple delays or drops the push, the phone behaves as before: the next open shows the OD-4 notice.
export const REPLACED_TYPE = 'device_replaced';

// Apple wants priority 5 ('normal' in Expo's API) for a push that only has content-available: priority 10
// is for pushes the user sees, and APNs may throttle or drop a silent one sent at 10. The Expo field for
// content-available is contentAvailable (the older name is _contentAvailable, which the wake-refresh push
// still sends). Both are set: Expo ignores the one it does not know, and the push never depends on which
// name the deployed Expo service reads — this could not be checked against Expo's docs offline.
export function replacedMessages(rows) {
  const seen = new Set();
  const out = [];
  for (const t of rows || []) {
    if (!t || t.platform !== 'ios' || !t.expo_token || seen.has(t.expo_token)) continue;
    seen.add(t.expo_token);
    out.push({ to: t.expo_token, data: { type: REPLACED_TYPE }, priority: 'normal', contentAvailable: true, _contentAvailable: true });
  }
  return out;
}

// A queued token older than this is never sent (the person has opened the app or the moment passed).
export const MAX_AGE_MS = 10 * 60e3;
export function isFresh(queuedAtMs, nowMs) {
  return Number.isFinite(queuedAtMs) && nowMs - queuedAtMs >= 0 && nowMs - queuedAtMs <= MAX_AGE_MS;
}

// What Expo's tickets say, as counts only: { ok, errors: { <details.error>: n } } — never a token or an id.
// Receipts are not fetched: the queue row is gone once it is sent, and a token Expo no longer knows was
// already removed by the takeover, so a receipt could change nothing here.
export function summarizeTickets(tickets) {
  const out = { ok: 0, errors: {} };
  for (const t of Array.isArray(tickets) ? tickets : []) {
    if (t && t.status === 'ok') { out.ok += 1; continue; }
    const raw = t && t.details && typeof t.details.error === 'string' ? t.details.error : 'unknown';
    const key = raw.replace(/[^A-Za-z]/g, '').slice(0, 40) || 'unknown';
    out.errors[key] = (out.errors[key] || 0) + 1;
  }
  return out;
}
