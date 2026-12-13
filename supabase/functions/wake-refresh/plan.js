// A-110 RG-6 (founder 2026-10-07): the daily silent wake-up. Pure — imported by index.ts (Deno)
// and by __tests__/remindersGuaranteed.test.js (node).
//
// One data-only, high-priority message per Android device: no title, no body, no sound — nothing is
// shown and nothing private travels. It only wakes the app's background task, which runs the same
// reminder refresh as the 6-hourly Android task (lib/backgroundTasks). iOS is never sent this one (it
// keeps its local reminders; its only silent push is the one-off device_replaced, supabase/functions/device-replaced-push).
export const WAKE_TYPE = 'refresh_wake';

export function wakeMessages(tokens) {
  const seen = new Set();
  const out = [];
  for (const t of tokens || []) {
    if (!t || t.platform !== 'android' || !t.expo_token || seen.has(t.expo_token)) continue;
    seen.add(t.expo_token);
    out.push({ to: t.expo_token, data: { type: WAKE_TYPE }, priority: 'high', _contentAvailable: true });
  }
  return out;
}

// Tokens Expo says no longer exist (app uninstalled) — removed so they stop being sent to.
export function deadTokens(slice, receipts) {
  const dead = [];
  for (let i = 0; i < (slice || []).length; i++) {
    const r = (receipts || [])[i];
    if (r && r.details && r.details.error === 'DeviceNotRegistered') dead.push(slice[i].to);
  }
  return dead;
}

// At most one wake-up per 20 hours (the database decides with claim_wake_refresh; this mirrors the
// rule for the tests). The function needs no secret: anyone calling it early gets nothing.
export const MIN_GAP_MS = 20 * 3600e3;
export function mayRun(lastRunMs, nowMs) {
  return !Number.isFinite(lastRunMs) || nowMs - lastRunMs >= MIN_GAP_MS;
}
