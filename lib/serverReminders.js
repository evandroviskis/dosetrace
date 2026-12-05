'use strict';
// Server-sent iPhone reminders (AD-87 B, docs/specs/server-reminders.md) — the phone's side, pure.
// The iPhone keeps planning its own window; after every full resync it tells the server up to which
// moment it planned each kind ("planned until", exclusive: every reminder before it is on the phone),
// and the server sends only what comes after (supabase/functions/send-reminders). CommonJS, tested
// under node --test.

// Local midnight `days` days after now's day: the end of a window of `days` calendar days.
function windowBoundMs(now, days) {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, 0, 0, 0, 0).getTime();
}

// SR-2 / SR-18: the report. Ids, moments, time zone, language, app version and permission — never a
// name, a dose or a health value. Only protocols the cloud knows (remote_id) can be covered.
//   protocols: the phone's active protocols ({ id, remote_id }); untilById: { local id: slot ms of its
//   first slot left out, or null } (allocateSoonest); doseBound: the dose window's end;
//   cutMs: the first request the 64 safety cut removed this run (everything from it was removed).
function buildPlanReport({ token, deviceId = null, timezone, language, appVersion = null, permission, protocols = [], untilById = {}, doseBound, summaryUntil, foodUntil, mealUntil = null, cutMs = null }) {
  if (!token || !timezone) return null;
  const cut = Number.isFinite(cutMs) ? cutMs : Infinity;
  const lower = (ms) => (Number.isFinite(ms) ? Math.min(ms, cut) : null);
  const dose = {};
  for (const p of protocols || []) {
    if (!p || !p.remote_id) continue;
    const own = untilById && untilById[p.id];
    dose[String(p.remote_id)] = { u: lower(Number.isFinite(own) ? own : doseBound), l: p.id };
  }
  return {
    expo_token: token, device_id: deviceId, timezone, language: language || 'en', app_version: appVersion,
    permission: permission || 'undetermined',
    dose_until: dose,
    summary_until: lower(summaryUntil), food_until: lower(foodUntil),
    meal_until: lower(Number.isFinite(mealUntil) ? mealUntil : foodUntil),
  };
}

// SR-17: the server covers this iPhone when its latest report was accepted while the switch was on,
// not more than 2 days ago, for the token it has now and with notifications allowed. Otherwise the
// AD-87 A fallback stays (the window's last reminder says "Open DoseTrace…", Today warns).
const COVER_MAX_AGE_MS = 2 * 24 * 60 * 60 * 1000;
function serverCovers(rec, { nowMs = Date.now(), token = null, permission = null } = {}) {
  if (!rec || rec.covering !== true || !Number.isFinite(rec.at)) return false;
  if (!token || rec.token !== token) return false;
  if (permission !== 'granted') return false;
  return nowMs - rec.at <= COVER_MAX_AGE_MS && rec.at <= nowMs + 60 * 1000;
}

// A report identical to the one accepted less than a minute ago is not sent again (several resyncs in a
// row: the app's start, its foreground top-up and a sync). Moments that move with the clock (meal_until
// = now + 24 h) make most reports new, which is right: the server must know.
const REPORT_REPEAT_MS = 60 * 1000;
function reportDue(prev, report, nowMs = Date.now()) {
  if (!report) return false;
  if (!prev || !Number.isFinite(prev.at) || nowMs - prev.at > REPORT_REPEAT_MS) return true;
  return prev.print !== JSON.stringify(report);
}

module.exports = { windowBoundMs, buildPlanReport, serverCovers, reportDue, COVER_MAX_AGE_MS, REPORT_REPEAT_MS };
