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

export function replacedMessages(rows) {
  const seen = new Set();
  const out = [];
  for (const t of rows || []) {
    if (!t || t.platform !== 'ios' || !t.expo_token || seen.has(t.expo_token)) continue;
    seen.add(t.expo_token);
    out.push({ to: t.expo_token, data: { type: REPLACED_TYPE }, priority: 'high', _contentAvailable: true });
  }
  return out;
}

// A queued token older than this is never sent (the person has opened the app or the moment passed).
export const MAX_AGE_MS = 10 * 60e3;
export function isFresh(queuedAtMs, nowMs) {
  return Number.isFinite(queuedAtMs) && nowMs - queuedAtMs >= 0 && nowMs - queuedAtMs <= MAX_AGE_MS;
}

// Tokens Expo says no longer exist — nothing to remove here (the takeover already removed them); kept for logs.
export function deadTokens(slice, receipts) {
  const dead = [];
  for (let i = 0; i < (slice || []).length; i++) {
    const r = (receipts || [])[i];
    if (r && r.details && r.details.error === 'DeviceNotRegistered') dead.push(slice[i].to);
  }
  return dead;
}
