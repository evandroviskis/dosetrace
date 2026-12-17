'use strict';
// Pure, side-effect-free planning for dose reminders and the morning summary.
// No native modules or DB access here, so it can be unit-tested under `node --test`.
// notifications.js turns these plans into scheduled OS notifications.
//
// All dates are handled as local-midnight "YYYY-MM-DD" keys. That format sorts
// and compares correctly as plain strings, which keeps the lookahead logic simple.

const { slotAfterEnd } = require('./schedule'); // A-157: the one "after the end" rule (pure)
const { MAX_CATCHUP_DAYS } = require('./nutrition'); // FL-2 / FL-45: the 7-day catch-up rule (pure)
const { localISO } = require('./localDate');
const { MAX_MEALS, mealFromData } = require('./mealReminders'); // MR-11 / MR-12 (pure)
const { isInsulinProtocol } = require('./insulinFlag');
const { isCatalogInsulinId } = require('./insulinCatalog');


// Local-date key for a Date, e.g. "2026-08-11".
function ymd(d) {
  return localISO(d);
}

// Parse a "YYYY-MM-DD" key back to a local-midnight Date.
function parseYmd(key) {
  const [y, m, d] = String(key).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function addDays(d, n) {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

// Whole days from key a to key b (b - a). Negative if b is before a.
function dayDiff(aKey, bKey) {
  return Math.round((parseYmd(bKey) - parseYmd(aKey)) / 86400000);
}

// Due-dose date keys for one protocol within [fromKey, fromKey + horizonDays).
// Respects start_date, interval_days and an optional finite schedule_total.
function dueDateKeys(protocol, fromKey, horizonDays) {
  const interval = Math.max(1, protocol.interval_days || 1);
  const total = protocol.schedule_total || 0; // 0 / null = open-ended
  // DV-014 / DL-07: the same anchor as Today (start_date, else the creation day), never the re-plan day.
  const start = parseYmd(require('./schedule').scheduleAnchor(protocol) || fromKey);
  const from = parseYmd(fromKey);
  const end = addDays(from, horizonDays); // exclusive upper bound

  const keys = [];
  const cursor = new Date(start);
  let idx = 0;
  let guard = 0;
  while (cursor < end && guard++ < 4000) {
    if (total && idx >= total) break;
    if (cursor >= from) keys.push(ymd(cursor));
    idx++;
    cursor.setDate(cursor.getDate() + interval);
  }
  return keys;
}

// Reminder times of a protocol as [{ hour, minute }]. No time set → no reminder ([]): the app
// never picks a time for the person (founder 2026-11-04, manual-form-no-default-time MF-17). The
// server push sender has the same function (send-reminders/plan.ts reminderSlots).
function reminderTimes(reminderTime) {
  if (!reminderTime) return [];
  return String(reminderTime).split(',').filter(Boolean).map((t) => {
    const [h, m] = t.split(':').map((x) => (String(x).trim() === '' ? NaN : Number(x)));
    const hour = h, minute = Number.isFinite(m) ? m : 0;
    // Never a Date from a time that is not on the clock ("30:00", "08:60"): the slot keeps its
    // index (notification ids stay the same) and is marked, so nothing fires for it (N1).
    const ok = Number.isInteger(hour) && hour >= 0 && hour <= 23 && Number.isInteger(minute) && minute >= 0 && minute <= 59;
    return ok ? { hour, minute } : { hour, minute, invalid: true };
  });
}

// Per-day morning-summary plan for the next `windowDays` days.
// Each entry is one of:
//   { dateKey, kind: 'due',   list: [names] }   — doses are due that day
//   { dateKey, kind: 'next',  days }            — nothing that day; next dose is `days` (>=2) away
//   { dateKey, kind: 'next1' }                  — nothing that day; next dose is tomorrow
//   { dateKey, kind: 'none' }                   — nothing that day and nothing upcoming (stay quiet)
// `horizonDays` bounds how far ahead the "next dose" lookahead reaches.
function morningSummaryPlan(protocols, todayKey, windowDays, horizonDays) {
  const dueByDay = new Map();
  for (const p of (protocols || [])) {
    for (const k of dueDateKeys(p, todayKey, horizonDays)) {
      if (!dueByDay.has(k)) dueByDay.set(k, []);
      dueByDay.get(k).push(p.name || '');
    }
  }
  const allDueKeys = [...dueByDay.keys()].sort();

  const plans = [];
  for (let i = 0; i < windowDays; i++) {
    const dayKey = ymd(addDays(parseYmd(todayKey), i));
    const names = dueByDay.get(dayKey);
    if (names && names.length) {
      plans.push({ dateKey: dayKey, kind: 'due', list: names.filter(Boolean) });
      continue;
    }
    const next = allDueKeys.find((k) => k > dayKey);
    if (!next) {
      plans.push({ dateKey: dayKey, kind: 'none' });
    } else {
      const days = dayDiff(dayKey, next);
      plans.push(days === 1 ? { dateKey: dayKey, kind: 'next1' } : { dateKey: dayKey, kind: 'next', days });
    }
  }
  return plans;
}

// Days (local "YYYY-MM-DD", ascending) to send the 20:00 "anything else
// today?" question, looking `windowDays` calendar days ahead from todayKey.
// Rule (founder 2026-09-27, FL-18/42): while the reality check is OPEN — from its
// start until the user weighs in or stops it, including past day 21 (the check
// stays open until the weigh-in) — once a day at 20:00, unless the user already
// closed that local day ("Nothing else today" / "that's it"). Logging food no
// longer cancels the evening's question, and there is no every-other-day backoff.
// The caller passes no start when no check is open.
function foodNudgeDays(startKey, todayKey, closedKeys, windowDays) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(startKey)) || !/^\d{4}-\d{2}-\d{2}$/.test(String(todayKey))) return [];
  const closed = closedKeys instanceof Set ? closedKeys : new Set(closedKeys || []);
  const firstKey = todayKey < startKey ? startKey : todayKey;
  const out = [];
  for (let i = 0; i < windowDays; i++) {
    const d = ymd(addDays(parseYmd(firstKey), i));
    if (closed.has(d)) continue;
    out.push(d);
  }
  return out;
}

// The 8 PM question only while the user can log food (FL-41): none when locked,
// and not past the last day logging stays open (end of free days / grace week).
function remindersForAccess(days, access) {
  if (!access || !access.canLog) return [];
  if (!access.until || access.mode === 'premium') return days;
  return (days || []).filter((d) => d <= access.until);
}

// Local day a food reminder is about: its data.dayKey, else its id
// ("food-log-2026-09-27"; a meal reminder "food-log-2026-09-27-1230", MR-7), else null.
function foodReminderDay(id, data) {
  const k = data && typeof data.dayKey === 'string' ? data.dayKey : null;
  if (k && /^\d{4}-\d{2}-\d{2}$/.test(k)) return k;
  const m = /^(?:snz-)?food-log-(\d{4}-\d{2}-\d{2})(?:-\d{4})?$/.exec(String(id || ''));
  return m ? m[1] : null;
}

// Where a tap on the 20:00 food reminder goes (FL-18/37) — the running listener AND
// the launch path (app was fully closed) both use this. Every entry point opens the
// ONE food chat (the 'FoodChat' route): body tap → the chat with that evening's
// 3-button question about the reminder's day; "Log it" → the chat's composer;
// "Nothing else today" / snooze → no navigation (lib/notificationActions).
// Returns FoodChat params or null (not a food reminder).
const FOOD_NO_NAV = new Set(['FOOD_DAY_DONE', 'FOOD_MEAL_SKIP', 'SNOOZE_HOUR', 'SNOOZE_TOMORROW', 'MARK_TAKEN']);
function foodTapParams(resp, nowMs) {
  const req = (resp && resp.notification && resp.notification.request) || {};
  const data = notifData(req);
  if (!data || data.type !== 'food_log') return null;
  const action = resp.actionIdentifier;
  if (FOOD_NO_NAV.has(action)) return null;
  // A-171 review: a launch tap has no age limit any more, so a question older than the catch-up
  // window (FL-2 / FL-45, lib/nutrition MAX_CATCHUP_DAYS) opens the chat on today (eveningDay null),
  // never on its own day — food is never written more than 7 days back from a tap.
  let day = foodReminderDay(data.origId || req.identifier, data) || null;
  if (day && dayDiff(day, ymd(new Date(nowMs))) > MAX_CATCHUP_DAYS) day = null;
  // MR-11 (docs/specs/meal-reminders.md): a meal reminder — its body or Log — opens the composer with
  // the chat asking for that meal, on the reminder's day (never the 8 PM 3-button question).
  const meal = mealFromData(data);
  if (meal) return { logIt: nowMs, mealDay: day, meal, nonce: nowMs };
  // DV-197 (FL-40): "Log it" opens the composer on the question's day too (it carried no day, so a meal
  // logged after midnight went on the next day).
  if (action === 'FOOD_LOG_IT') return { logIt: nowMs, eveningDay: day, nonce: nowMs };
  return { eveningDay: day, nonce: nowMs };
}
// What the food chat opens from its route params (the params above, or none). One rule, so a meal
// reminder never also opens the 20:00 three-button question (MR-11; Fold 2026-12-02: the meal tap's
// nonce opened it) and the 20:00 "Log it" opens the composer on the question's day (DV-197 / FL-40)
// instead of asking the three-button question again.
// Returns null (nothing to open) or { evening, meal, day, logDay, focus }:
// evening = day of the 20:00 question to show; meal = the meal to ask about (day = its day);
// logDay = an earlier day the entries land on (null = today); focus = open the composer.
const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;
function foodChatIntent(params, todayKey) {
  if (!params || typeof params !== 'object') return null;
  const dayOr = (d) => (YMD_RE.test(String(d || '')) ? d : todayKey);
  const earlier = (d) => (d === todayKey ? null : d);
  const meal = params.meal && typeof params.meal === 'object' && params.meal.at ? { at: params.meal.at, kind: params.meal.kind } : null;
  if (params.logIt && meal) {
    const day = dayOr(params.mealDay);
    return { evening: null, meal, day, logDay: earlier(day), focus: true };
  }
  if (params.logIt) return { evening: null, meal: null, day: null, logDay: earlier(dayOr(params.eveningDay)), focus: true };
  if (params.eveningDay != null || params.nonce != null) return { evening: dayOr(params.eveningDay), meal: null, day: null, logDay: null, focus: false };
  return null;
}
// SR-10 (docs/specs/server-reminders.md): a notification's data — a local one's content.data (Android may
// hand it over as dataString), a server-sent one's the same, or, if iOS left it only in the push payload,
// trigger.payload.body / trigger.payload. One reader for the taps, the buttons and the snooze.
function notifData(request) {
  const req = request || {};
  let data = (req.content && req.content.data) || null;
  if (data && typeof data.dataString === 'string') { try { data = JSON.parse(data.dataString); } catch { /* keep */ } }
  if (data && typeof data === 'object' && Object.keys(data).length) return data;
  const p = req.trigger && req.trigger.payload;
  if (p && typeof p === 'object') {
    let b = p.body;
    if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = null; } }
    if (b && typeof b === 'object' && b.type) return b;
    if (p.type) return p;
  }
  return data || {};
}
// A-44 (founder 2026-09-28): every notification tap lands on its reason. One router for the
// running listener and the tap that launched the app. Returns { screen, params } for the Main
// stack (tabs go through MainTabs), or null when the tap must not navigate (Snooze, "Nothing
// else today" — action buttons stay shortcuts). nonce: a repeat tap on the same item still acts.
const NO_NAV_ACTIONS = new Set(['SNOOZE_HOUR', 'SNOOZE_TOMORROW', 'FOOD_DAY_DONE', 'FOOD_MEAL_SKIP']);
function notifTapTarget(resp, nowMs) {
  const req = (resp && resp.notification && resp.notification.request) || {};
  const data = notifData(req);
  if (!data || !data.type) return null;
  const action = resp.actionIdentifier;
  if (NO_NAV_ACTIONS.has(action)) return null;
  const tab = (screen, params) => (params ? { screen: 'MainTabs', params: { screen, params } } : { screen: 'MainTabs', params: { screen } });
  if (data.type === 'food_log') {
    const p = foodTapParams(resp, nowMs);
    return p ? { screen: 'FoodChat', params: p } : null;
  }
  // DI-23a (insulin diary): an insulin reminder only ever opens its dose sheet on Today — the tap, its one
  // action (INS_LOG) or a Mark complete of a banner from before the update — never a dose without units.
  if (data.insulin && (data.type === 'dose_reminder' || data.type === 'dose_followup')) {
    return tab('Today', { insulinSheet: { protocolId: data.protocolId != null ? data.protocolId : null, nonce: nowMs } });
  }
  if (action === 'MARK_TAKEN') return tab('Today'); // an injectable asks its site there (S-25)
  switch (data.type) {
    case 'dose_reminder':
    case 'dose_followup':
      if (data.protocolId == null) return tab('Today');
      return tab('Today', { focusDose: { protocolId: data.protocolId, dayKey: data.dayKey || null, ti: data.ti != null ? data.ti : null, slotMs: data.slotMs != null ? data.slotMs : null, nonce: nowMs } });
    case 'vial_low':
    case 'vial_expiry':
      return tab('Protocols', data.protocolId != null ? { openProtocolId: data.protocolId } : { openVialId: data.vialId });
    case 'checkin_reminder':
      return { screen: 'Progress', params: { focus: 'weighin', nonce: nowMs } };
    case 'reality_check':
      return { screen: 'Progress', params: { focus: 'reality', nonce: nowMs } };
    case 'morning_summary':
      return tab('Today');
    case 'app_update': // A-127 UN-6: the version push opens the invitation over Today (App.js)
      return tab('Today');
    case 'reminder_test': // RC-5: the test reminder brings the user back to the Reminder check
      return { screen: 'ReminderCheck' };
    case 'team_message': // A-163 TM-13: Today opens that message (after a dose being logged)
      return tab('Today', { teamMessage: { id: data.id != null ? String(data.id) : null, nonce: nowMs } });
    default:
      return null;
  }
}

// One key per tap, so the launch path and the listener never both navigate.
function responseKey(resp) {
  const n = (resp && resp.notification) || {};
  return String((n.request && n.request.identifier) || '') + '|' + String((resp && resp.actionIdentifier) || '') + '|' + String(n.date || 0);
}

// A-171 (1.3.2): a tap that launched the app has no age limit — it routes like a background tap
// (App.js routeTap), so the launch-tap age check of A-168 (iOS seconds vs Android ms) is gone.

// ── Snooze + notification actions (founder 2026-09-24) ─────────────
// "In 1 hour" is exactly that. "Tomorrow" is the same time tomorrow — except
// late-evening / night snoozes, which land at 09:00 instead of the middle of the night.
const SNOOZE_HOUR_MS = 60 * 60 * 1000;
function snoozeFireAt(kind, nowMs) {
  if (kind === 'hour') return nowMs + SNOOZE_HOUR_MS;
  const n = new Date(nowMs);
  const h = n.getHours();
  if (h >= 7 && h < 21) return nowMs + 24 * SNOOZE_HOUR_MS;
  const t = new Date(n.getFullYear(), n.getMonth(), n.getDate() + (h >= 21 ? 1 : 0), 9, 0, 0, 0);
  return t.getTime();
}

// Snoozed copy id. Its own prefix, so no routine resync (which clears "dose-",
// "vial-", "food-log-"…) ever wipes it; re-snoozing a copy keeps one id.
function snoozeId(origId) {
  const id = String(origId || '');
  return id.startsWith('snz-') ? id : 'snz-' + id;
}

// Protocol/day/slot of a dose reminder id ("dose-12-2026-09-24-t1[-f0]",
// optionally "snz-"-prefixed). null for anything else.
function parseDoseId(id) {
  const m = /^(?:snz-)?dose-(\d+)-(\d{4}-\d{2}-\d{2})-t(\d+)(?:-f\d+)?$/.exec(String(id || ''));
  return m ? { protocolId: Number(m[1]), dayKey: m[2], ti: Number(m[3]) } : null;
}

// Founder's phone 2026-12-01: the delivered reminders of ONE slot (its banner, follow-ups and snoozed
// copies), so answering it in Pendente de ontem clears them. presented: [{ identifier, data }]. A
// reminder carries its slot time (data.slotMs); a snoozed copy may not: then the id's day and slot index.
function slotReminderIds(presented, { protocolId, dayKey, ti, slotMs } = {}) {
  const out = [];
  for (const n of presented || []) {
    const id = String((n && n.identifier) || '');
    // SR-10: a server-sent reminder has Apple's id; its slot is in data.origId.
    const d = parseDoseId(id) || parseDoseId(n && n.data && n.data.origId);
    if (!d || String(d.protocolId) !== String(protocolId)) continue;
    const at = Number(n.data && n.data.slotMs);
    const hit = Number.isFinite(at) && Number.isFinite(slotMs)
      ? Math.abs(at - slotMs) < 60000
      : d.dayKey === dayKey && Number.isFinite(ti) && d.ti === Number(ti);
    if (hit) out.push(id);
  }
  return out;
}

// Keep only snoozes still in the future and still wanted, newest 4 (iOS caps
// pending local notifications at 64; the regular plan uses ~56).
const MAX_SNOOZES = 4;
function pruneSnoozes(records, nowMs, stillWanted) {
  return (records || [])
    .filter((r) => r && r.id && r.fireAt > nowMs && (!stillWanted || stillWanted(r)))
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, MAX_SNOOZES);
}

// "Vial running low" (pre-build pass m10): announced ONCE per vial when it becomes low, never
// again on the next launch. sent = { [vialId]: true } kept on the device. Vials no longer active
// are forgotten; a newly mixed vial is a new row (new id), so it is announced when it runs low.
//   lowIds: vials low now · activeIds: every active vial · sent: what was announced before
// Returns { send: [ids to announce now], sent: the map to keep }.
// A-66 (2026-10-25): the vial is also remembered by its cloud id ("r:<remote_id>"), so a re-import
// of the same account (new local ids) or a sync that runs before the vials are back announces
// nothing again; cloud ids are never reused, so they are kept (newest REMOTE_KEPT) whether the vial
// is in the list or not. A vial seen full again and not low (doses_taken 0: started again on the
// same row, refillVial, DV-199) is re-armed, so its next crossing is announced once; an Undo that
// lifts it above the line is not a new crossing (m10).
//   remoteOf: { [vialId]: remote_id } · freshIds: vials full and not low now
const REMOTE_KEPT = 200;
function vialLowToSend({ lowIds = [], activeIds = [], sent = {}, remoteOf = {}, freshIds = [] }) {
  const active = new Set(activeIds.map(String));
  const rKey = (id) => (remoteOf && remoteOf[id] ? `r:${remoteOf[id]}` : null);
  const next = {};
  for (const id of Object.keys(sent || {})) {
    if (!sent[id]) continue;
    if (id.startsWith('r:') || active.has(String(id))) next[id] = true;
  }
  for (const id of freshIds) { delete next[String(id)]; const r = rKey(id); if (r) delete next[r]; }
  const send = [];
  for (const id of lowIds) {
    const r = rKey(id);
    if (!next[String(id)] && !(r && next[r])) send.push(id);
    next[String(id)] = true;
    if (r) { delete next[r]; next[r] = true; } // newest last, for the cap below
  }
  const remote = Object.keys(next).filter((k) => k.startsWith('r:'));
  for (const k of remote.slice(0, Math.max(0, remote.length - REMOTE_KEPT))) delete next[k];
  return { send, sent: next };
}

// A-45 (founder 2026-09-28): the vial EXPIRY reminders. Lead time = Today's own rule (a vial
// within 7 days is flagged): 7 days before and on the expiry day, at 09:00 local. Only the NEXT
// future reminder per vial is planned, so expiry alerts take at most one of iOS's 64 pending
// slots per active vial. Recon: mixed_on + the protocol's vial_valid_days (default 30, as on
// screen); ready to use: vials.expires_on (the box date). Pure.
const EXPIRY_LEAD_DAYS = 7;
function vialExpiryPlan({ vials = [], protocolsById = {}, nowMs = Date.now() }) {
  const { parseDateOnly, DEFAULT_VALID_DAYS } = require('./vialExpiry');
  const out = [];
  for (const v of vials || []) {
    const p = v && protocolsById[v.protocol_id];
    if (!p) continue;
    let expiry = null;
    let validDays = null; // founder 2026-10-27: the validity the person gave, named in the alert
    if (p.type === 'recon') {
      const mixed = parseDateOnly(v.mixed_on);
      const days = parseInt(p.vial_valid_days || DEFAULT_VALID_DAYS, 10);
      if (mixed && days > 0) { expiry = new Date(mixed); expiry.setDate(expiry.getDate() + days); validDays = Number(p.vial_valid_days) > 0 ? days : null; } // the default (30) is never quoted as the person's
    } else if (v.expires_on) {
      // Journey 2026-10-27 (F2): the box date is the last good day — expired from the next day.
      expiry = parseDateOnly(v.expires_on);
      if (expiry) expiry.setDate(expiry.getDate() + 1);
    }
    if (!expiry) continue;
    for (const lead of [EXPIRY_LEAD_DAYS, 0]) {
      const fire = new Date(expiry.getFullYear(), expiry.getMonth(), expiry.getDate() - lead, 9, 0, 0, 0).getTime();
      if (fire > nowMs) { out.push({ id: `vial-exp-${v.id}-${lead}`, vialId: v.id, protocolId: v.protocol_id, fireAtMs: fire, daysLeft: lead, validDays }); break; }
    }
  }
  return out;
}

// Scheduled dose reminders (not snoozed copies, which restoreSnoozes owns) of protocols that are
// no longer active on this device — e.g. ended or deleted on another device and pulled here.
function orphanDoseIds(ids, activeProtocolIds) {
  const live = new Set((activeProtocolIds || []).map(Number));
  return (ids || []).filter((id) => {
    if (!String(id).startsWith('dose-')) return false;
    const d = parseDoseId(id);
    return !!d && !live.has(d.protocolId);
  });
}

// How many dose reminders to schedule (docs/specs/reminder-check.md RC-7). iPhone keeps an app to
// 64 pending notifications, so its dose budget is shared and modest — and the vial-expiry alerts
// (one per vial, up to 8 counted) now come out of it. Android has no such cap (≈500 alarms per
// app): the founder's Fold (10 protocols, persistent reminders) got 1–2 reminders per protocol
// under the iPhone budget and none at all a week later. Android gets 21 days and a far larger share.
// DV-053: iPhone keeps 64 pending notifications of an app and silently drops the rest. The TOTAL of
// every kind stays under it: the dose reminders get what is left after one expiry alert per vial and
// the most the other kinds can hold (IOS_OTHER_RESERVED); the full resync shares that total soonest
// first across protocols (allocateSoonest), never a floor per protocol that overflows the cap.
const IOS_PENDING_CAP = 64;
// Re-verification 2026-10-20: iPhone schedules the soonest 8 vial-expiry alerts (the old rule's
// number); the others come as they get closer. Android has no 64 cap: all of them.
const IOS_EXPIRY_CAP = 8;
function capExpiryAlerts(alerts, os) {
  if (os !== 'ios') return alerts || [];
  return [...(alerts || [])].sort((a, b) => a.fireAtMs - b.fireAtMs).slice(0, IOS_EXPIRY_CAP);
}
// The snoozes (MAX_SNOOZES, pruneSnoozes) are always reserved — a user can add one any time.
// What the other kinds can hold at most: 7 morning summaries + the repeating weekly check-in + the
// day-21 weigh-in + the food reminders + the snoozes. Used when the real counts are not known.
// MR-12 (docs/specs/meal-reminders.md): food = the last reminder of each of the 7 days + each other
// meal once in the next 24 hours, at most 7 + (MAX_MEALS - 1) = 14 (was 7 evening questions).
const IOS_OTHER_RESERVED = 7 + 1 + 1 + (7 + MAX_MEALS - 1) + MAX_SNOOZES;
// Gate B F6: what the other kinds really schedule on this phone right now (a kind switched off or
// with nothing to say holds no slot), plus the snoozes a user can still add.
function iosOtherPending({ summaries = 0, checkin = 0, weighIn = 0, food = 0, snoozes = MAX_SNOOZES } = {}) {
  return Math.max(0, summaries) + Math.max(0, checkin) + Math.max(0, weighIn) + Math.max(0, food) + Math.max(0, snoozes);
}
// expiryAlerts: the vials that really get an expiry alert (vialExpiryPlan(...).length), not every vial.
// otherPending: iosOtherPending(...) when known, else the most the other kinds can hold.
function doseBudget({ os, protocolCount, expiryAlerts = 0, otherPending = null }) {
  const n = Math.max(1, protocolCount || 1);
  if (os === 'android') {
    const total = 400;
    return { total, windowDays: 21, perProtocol: Math.min(60, Math.max(2, Math.floor(total / n))) };
  }
  const other = Number.isFinite(otherPending) ? otherPending : IOS_OTHER_RESERVED;
  // At most IOS_EXPIRY_CAP expiry alerts are scheduled on iPhone (capExpiryAlerts), so dose reminders
  // keep a floor however many vials there are.
  const total = Math.max(0, IOS_PENDING_CAP - other - Math.min(IOS_EXPIRY_CAP, Math.max(0, expiryAlerts || 0)));
  // A standalone call (one protocol) keeps 2 only while 2 each still fits the total.
  return { total, windowDays: 10, perProtocol: Math.min(24, Math.max(total >= 2 * n ? 2 : 1, Math.floor(total / n))) };
}

// Gate B F6: the order dose reminders are kept in when the budget is short — every main reminder and
// the +5/+10 repeats of the next 24 hours first (soonest first), the repeats days out after them, so
// the main reminders cover the most days.
const REPEAT_HORIZON_MS = 24 * 60 * 60 * 1000;
function slotTier(s, nowMs) { return s.kind === 'followup' && s.fireMs - nowMs > REPEAT_HORIZON_MS ? 1 : 0; }
function bySlotPriority(nowMs) { return (a, b) => slotTier(a, nowMs) - slotTier(b, nowMs) || a.fireMs - b.fireMs; }

// The dose reminders of one protocol in the order they fire (lib/notifications scheduleDoseReminder
// schedules the first maxNotifs of them). Today's handled slots (Taken / Skipped) are left out; a
// slot that already fired keeps its future +5/+10 repeats (A-107 AC3) unless the slot has a live
// snooze (DV-224: the snooze replaced them).
//   → [{ id, kind: 'main' | 'followup', dayKey, ti, fi?, slotMs, fireMs }]
// SR-4 (docs/specs/server-reminders.md): wholeSlots (iPhone) orders by slot — each slot's reminder then
// its +5/+10 repeats — so a share (a prefix of this list) always holds whole slots and the moment up to
// which this phone planned is exact (the server takes over from the first slot left out).
// THE reminder times of a protocol (doseSlots, reminderProtocolCount and the Reminder check all read it): an
// insulin whose "Lembrete neste horário" is off (insulin_no_reminder = 1) has none, like an as-needed rapid
// with no habitual time.
function protocolReminderTimes(protocol) {
  if (!protocol) return [];
  return isInsulinProtocol(protocol) && Number(protocol.insulin_no_reminder) === 1 ? [] : reminderTimes(protocol.reminder_time);
}
function doseSlots({ protocol, now = new Date(), windowDays = 10, handledToday = new Set(), persistent = false, followupDelays = [5, 10], snoozedSlots = new Set(), wholeSlots = false }) {
  const todayKey = ymd(now);
  // Insulin diary (picture 3b): a habitual time with "Lembrete neste horário" off has no reminder.
  const times = protocolReminderTimes(protocol);
  const out = [];
  for (const dayKey of dueDateKeys(protocol, todayKey, windowDays)) {
    for (let ti = 0; ti < times.length; ti++) {
      if (dayKey === todayKey && handledToday.has(ti)) continue;
      if (times[ti].invalid) continue; // never setHours with a time off the clock
      const fire = parseYmd(dayKey);
      fire.setHours(times[ti].hour, times[ti].minute, 0, 0);
      const slotMs = fire.getTime();
      if (slotAfterEnd(protocol, slotMs)) continue; // A-157: never a reminder after the end
      const base = `dose-${protocol.id}-${dayKey}-t${ti}`;
      if (slotMs > now.getTime()) out.push({ id: base, kind: 'main', dayKey, ti, slotMs, fireMs: slotMs });
      if (persistent && !snoozedSlots.has(base)) {
        for (let fi = 0; fi < followupDelays.length; fi++) {
          const fireMs = slotMs + followupDelays[fi] * 60 * 1000;
          if (fireMs > now.getTime()) out.push({ id: `${base}-f${fi}`, kind: 'followup', dayKey, ti, fi, slotMs, fireMs });
        }
      }
    }
  }
  const cmp = wholeSlots ? bySlot : bySlotPriority(now.getTime());
  return out.map((s, i) => ({ s, i })).sort((a, b) => cmp(a.s, b.s) || a.i - b.i).map((x) => x.s);
}
function bySlot(a, b) { return a.slotMs - b.slotMs || (a.kind === 'main' ? -1 : a.fi) - (b.kind === 'main' ? -1 : b.fi); }

// DV-053 + SR-4 (docs/specs/server-reminders.md): share `total` dose reminders across protocols on iPhone,
// WHOLE SLOTS ONLY — a slot's reminder and its +5/+10 repeats are kept together or not at all — soonest
// slot first, and the first slot that does not fit ends the plan (so every slot before it is planned:
// the server sends from there on, never a gap, never twice). slotsById: { id: doseSlots(…, wholeSlots) }
// (each a list in slot order, so a protocol's share is a prefix of its list).
// → { counts: { id: n }, untilMs: when the first MAIN reminder left out would have fired (null: every
//   main reminder fits), untilById: { id: slot time of its first slot left out (null: all fit) }, dropped }.
function allocateSoonest(slotsById, total, nowMs = Date.now()) { // eslint-disable-line no-unused-vars
  const units = [];
  const counts = {};
  const untilById = {};
  for (const id of Object.keys(slotsById || {})) {
    counts[id] = 0;
    untilById[id] = null;
    let cur = null;
    for (const s of slotsById[id] || []) {
      const key = s.slotMs != null ? `${s.dayKey}|${s.ti}|${s.slotMs}` : null;
      if (!cur || key == null || cur.key !== key) { cur = { id, key, slotMs: s.slotMs != null ? s.slotMs : s.fireMs, first: s.fireMs, items: [] }; units.push(cur); }
      cur.items.push(s);
    }
  }
  units.sort((a, b) => a.slotMs - b.slotMs || a.first - b.first);
  let left = Math.max(0, total || 0);
  let i = 0;
  for (; i < units.length; i++) {
    if (units[i].items.length > left) break;
    left -= units[i].items.length;
    counts[units[i].id] += units[i].items.length;
  }
  const out = units.slice(i);
  for (const u of out) if (untilById[u.id] == null) untilById[u.id] = u.slotMs;
  const leftMains = out.flatMap((u) => u.items).filter((s) => s.kind !== 'followup').map((s) => s.fireMs);
  return { counts, untilMs: leftMains.length ? Math.min(...leftMains) : null, untilById, dropped: out.reduce((a, u) => a + u.items.length, 0) };
}

// SR-4 / delta council 1.3.2 B1: what one protocol schedules on the phone. On iPhone the hand-over to the server
// is by the slot's time: only slots before the limit the report gave the server (untilMs, exclusive) are kept,
// and the count is only a cap — a list rebuilt a moment later (a slot passed, a dose marked or snoozed meanwhile)
// can never schedule a slot the server also sends. untilMs null: the count alone (Android, or everything fits).
function handOverSlots(slots, { untilMs = null, count = 0 } = {}) {
  const kept = untilMs == null ? (slots || []) : (slots || []).filter((s) => (s.slotMs != null ? s.slotMs : s.fireMs) < untilMs);
  return kept.slice(0, Math.max(0, count || 0));
}

// AD-87 A (founder 2026-10-15, OPEN-06 = A; picture ad87a-reminder-window-end, 2026-10-20 "A = A"):
// iPhone has no background refresh, so its reminders end with the window the last app open planned.
// The LAST main dose reminder the plan keeps (the cap's share, slotsById prefixes of counts) carries
// "Open DoseTrace to keep getting your reminders." — it and its +5/+10 repeats (same base id). Only
// while a dose reminder is still owed after it: the 64 cap cut the plan (untilMs), or some protocol
// has a slot past the window; a course that ends inside the window gets no sentence (decided by
// logic: the sentence would promise reminders that will not come). Ties: the first protocol listed.
// → { id, protocolId, fireMs } | null
const WINDOW_END_LOOKAHEAD_DAYS = 400;
function windowEndSlot({ slotsById, counts, protocols, now = new Date(), windowDays = 10, untilMs = null }) {
  let last = null;
  for (const id of Object.keys(slotsById || {})) {
    const kept = (slotsById[id] || []).slice(0, Math.max(0, (counts && counts[id]) || 0));
    for (const s of kept) if (s.kind === 'main' && (!last || s.fireMs > last.fireMs)) last = { id: s.id, protocolId: String(id), fireMs: s.fireMs };
  }
  if (!last) return null;
  if (Number.isFinite(untilMs)) return last;
  const later = (protocols || []).some((p) => doseSlots({ protocol: p, now, windowDays: windowDays + WINDOW_END_LOOKAHEAD_DAYS })
    .some((s) => s.kind === 'main' && s.fireMs > last.fireMs));
  return later ? last : null;
}

// DV-139 / DV-053: when a scheduled request fires. Since 1.3.2 every request carries data.fireMs
// (withFireMs); older ones: a snooze record's fireAt, Android's date trigger value, a dose
// reminder's own slot time. Unknown → null.
// A repeating weekly trigger's next fire time after nowMs (expo weekday: 1 = Sunday … 7 = Saturday).
function nextWeekly(weekday, hour, minute, nowMs) {
  const now = new Date(nowMs);
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, 0, 0);
  d.setDate(d.getDate() + ((((weekday - 1) - d.getDay()) % 7) + 7) % 7);
  if (d.getTime() <= nowMs) d.setDate(d.getDate() + 7);
  return d.getTime();
}
function fireAtOf(n, snoozeFireById, nowMs = Date.now()) {
  const d = (n && n.content && n.content.data) || {};
  if (d.fireMs != null && Number.isFinite(Number(d.fireMs))) return Number(d.fireMs);
  const id = String((n && n.identifier) || '');
  if (snoozeFireById && Number.isFinite(snoozeFireById[id])) return snoozeFireById[id];
  const tr = n && n.trigger;
  if (tr && tr.type === 'date' && tr.value != null && Number.isFinite(Number(tr.value))) return Number(tr.value);
  // The repeating weekly check-in: Android reports { type: 'weekly', weekday, hour, minute }, iPhone a
  // repeating calendar trigger; without the trigger, the check-in's own rule (Sunday 10:00).
  const wk = tr && tr.type === 'weekly' ? tr : (tr && tr.type === 'calendar' && tr.dateComponents ? tr.dateComponents : null);
  if (wk && Number.isFinite(wk.weekday) && Number.isFinite(wk.hour)) return nextWeekly(wk.weekday, wk.hour, wk.minute || 0, nowMs);
  if (d.type === 'checkin_reminder') return nextWeekly(1, 10, 0, nowMs);
  if (d.type === 'dose_reminder' && !id.startsWith('snz-') && d.slotMs != null && Number.isFinite(Number(d.slotMs))) return Number(d.slotMs);
  return null;
}
// Every dated request records when it fires (iPhone reports a date trigger only as a time interval).
function withFireMs(req) {
  const at = req && req.trigger ? req.trigger.date : null;
  if (at == null) return req;
  const ms = at instanceof Date ? at.getTime() : Number(at);
  if (!Number.isFinite(ms)) return req;
  const content = req.content || {};
  return { ...req, content: { ...content, data: { ...(content.data || {}), fireMs: ms } } };
}
// DV-139: the next reminder = the earliest scheduled one of ANY kind (snoozed copies, repeats, the
// morning summary, the food question…), never the user's own test reminder.
function nextScheduled(list, nowMs, snoozeFireById) {
  let best = null;
  for (const n of list || []) {
    const d = n && n.content && n.content.data;
    if (!d || !d.type || d.type === 'reminder_test') continue;
    const at = fireAtOf(n, snoozeFireById, nowMs);
    if (at != null && at > nowMs && (!best || at < best.atMs)) best = { atMs: at, title: (n.content && n.content.title) || '', protocolId: d.protocolId != null ? d.protocolId : null, type: d.type };
  }
  return best;
}
// DV-053 guard: more than `cap` pending → the latest ones are cancelled (the soonest kept) and the
// time of the first one cut is recorded, so nothing is dropped silently. Unknown times go first.
// Gate B F8: a user's snoozed copy ("snz-") is never cut before an ordinary reminder.
function trimToCap(list, cap = IOS_PENDING_CAP, snoozeFireById, nowMs = Date.now()) {
  const items = (list || []).map((n) => ({ id: n.identifier, snz: String(n.identifier || '').startsWith('snz-'), at: fireAtOf(n, snoozeFireById, nowMs) }));
  if (items.length <= cap) return { cancel: [], untilMs: null };
  items.sort((a, b) => (b.snz - a.snz) || (a.at == null ? Infinity : a.at) - (b.at == null ? Infinity : b.at));
  const cut = items.slice(cap);
  const known = cut.map((x) => x.at).filter((x) => x != null);
  return { cancel: cut.map((x) => x.id), untilMs: known.length ? Math.min(...known) : null };
}

// AD-87 A × DV-053 (2026-10-31): the 64 safety cut cancels the latest requests, so it can cancel the
// window-end reminder that carries "Open DoseTrace to keep getting your reminders.". The sentence then
// moves to the last dose reminder still scheduled — it and its +5/+10 repeats (same base id).
// → [{ identifier, content, fireMs }] to re-arm with the sentence (empty: nothing to move)
function windowEndMove(all, cancelIds) {
  const cut = new Set(cancelIds || []);
  const data = (n) => (n && n.content && n.content.data) || {};
  const snz = (n) => String(n.identifier || '').startsWith('snz-'); // a snoozed copy keeps old data: never counts
  if (!(all || []).some((n) => cut.has(n.identifier) && !snz(n) && data(n).windowEnd)) return [];
  const kept = (all || []).filter((n) => !cut.has(n.identifier));
  if (kept.some((n) => !snz(n) && data(n).windowEnd)) return [];
  let last = null;
  for (const n of kept) {
    if (data(n).type !== 'dose_reminder' || String(n.identifier).startsWith('snz-')) continue;
    const at = fireAtOf(n);
    if (at != null && (!last || at > last.at)) last = { id: String(n.identifier), at };
  }
  if (!last) return [];
  return kept
    .filter((n) => n.identifier === last.id || String(n.identifier).startsWith(last.id + '-f'))
    .map((n) => ({ identifier: n.identifier, content: { ...n.content, data: { ...data(n), windowEnd: true } }, fireMs: fireAtOf(n) }))
    .filter((m) => m.fireMs != null);
}

// DV-225: a snoozed copy whose reminder kind the user switched off in Settings is not re-armed.
function snoozeKindOff(r, meta) {
  const m = meta || {};
  const type = (r && r.data && r.data.type) || '';
  const id = String((r && (r.origId || r.id)) || '').replace(/^snz-/, '');
  if ((r && r.dose) || type === 'dose_reminder' || type === 'dose_followup' || type === 'morning_summary' || id.startsWith('dose-') || id.startsWith('summary-')) return m.dose_reminders === false;
  if (type === 'vial_low' || type === 'vial_expiry' || id.startsWith('vial-')) return m.vial_alerts === false;
  if (type === 'checkin_reminder' || id.startsWith('checkin-')) return m.checkin_reminders === false;
  if (type === 'food_log' || id.startsWith('food-log-')) return m.food_reminders === false;
  return false;
}

// DV-052: a sync that brought dose logs, protocols or vials from another device re-plans the
// reminders (a dose taken on phone A stops reminding on phone B). An import always does.
const RESYNC_TABLES = ['dose_logs', 'protocols', 'vials'];
function syncEventNeedsResync(e) {
  if (!e) return false;
  if (e.type === 'import_complete') return true;
  return e.type === 'sync_complete' && Array.isArray(e.changed) && e.changed.some((t) => RESYNC_TABLES.includes(t));
}

// expo-notifications 0.32 reads an Android channel ONLY from the trigger (council 2, 2026-10-05):
// the content's channelId is moved there; an immediate notification gets a channel-only trigger.
// iPhone has no channels: the key is dropped.
function androidChannelRequest(req, os) {
  const content = { ...(req.content || {}) };
  const channelId = content.channelId;
  delete content.channelId;
  if (os !== 'android' || !channelId) return { ...req, content };
  const trigger = req.trigger == null ? { channelId } : { ...req.trigger, channelId };
  return { ...req, content, trigger };
}

// Insulin (senior review of 1.3.3): doses are logged at any typed time, several a day, so the earliest-free-slot
// credit below would let a correction dose at 10:30 cancel the 12:00 reminder. A dose counts for a slot only
// inside its window: INSULIN_SLOT_BEFORE_MS before to INSULIN_SLOT_AFTER_MS after the slot time, never past the
// midpoint to the neighbouring slot; with several windows the closest slot wins; no window, no credit.
// (No existing constant fits: earlyDose EARLY_LIMIT_MS is 2 h and not used for insulin, missedDoses uses 3 h / 12 h.)
const INSULIN_SLOT_BEFORE_MS = 60 * 60 * 1000;
const INSULIN_SLOT_AFTER_MS = 120 * 60 * 1000;
function insulinHandledSlots(slots, rows) {
  const out = new Set();
  for (const r of rows) {
    if (r.l.outcome !== 'Taken' && r.l.outcome !== 'Skipped') continue;
    let best = null;
    slots.forEach((s, i) => {
      const lo = Math.max(s.ms - INSULIN_SLOT_BEFORE_MS, i > 0 ? (slots[i - 1].ms + s.ms) / 2 : -Infinity);
      const hi = Math.min(s.ms + INSULIN_SLOT_AFTER_MS, i < slots.length - 1 ? (s.ms + slots[i + 1].ms) / 2 : Infinity);
      if (r.t < lo || r.t > hi) return;
      const d = Math.abs(r.t - s.ms);
      if (!best || d < best.d) best = { ti: s.ti, d };
    });
    if (best) out.add(best.ti);
  }
  return out;
}

// A-141 (6) (DV-035, DL-08): which of a day's reminder slots are already handled — a slot holding a
// Taken OR Skipped row (a dose the user declared skipped is never reminded; reminders used to count
// Taken rows only, so every resync re-armed a skipped slot). Rows map to slots the way Today's card
// reads them (lib/dosePageState assignRows): a row written at a slot's time (±1 min: a skip, a
// flipped Missed row) is that slot's; the other rows (tap time) fill the earliest open slots in the
// order they were written. ti is the index in reminderTimes(reminderTime), as in the notification
// ids. → Set of ti.
function handledSlotIndexes({ reminderTime, logs, protocolId, dayKey, protocol }) {
  const day = parseYmd(dayKey);
  const start = day.getTime();
  const end = addDays(day, 1).getTime();
  const slots = reminderTimes(reminderTime).map((t, ti) => (t.invalid ? null : {
    ti, ms: new Date(day.getFullYear(), day.getMonth(), day.getDate(), t.hour, t.minute, 0, 0).getTime(),
  })).filter(Boolean).sort((a, b) => a.ms - b.ms || a.ti - b.ti);
  const rows = (logs || [])
    .filter((l) => l && l.protocol_id === protocolId)
    .map((l) => ({ l, t: Date.parse(l.logged_at) }))
    .filter((r) => Number.isFinite(r.t) && r.t >= start && r.t < end);
  if (isInsulinProtocol(protocol)) return insulinHandledSlots(slots, rows);
  const used = new Set();
  const byTi = new Map();
  for (const s of slots) {
    const hit = rows.find((r) => !used.has(r) && Math.abs(r.t - s.ms) < 60 * 1000);
    if (hit) { used.add(hit); byTi.set(s.ti, hit.l); }
  }
  const rest = rows.filter((r) => !used.has(r)).sort((a, b) => a.t - b.t || (a.l.id || 0) - (b.l.id || 0));
  for (const s of slots) {
    if (byTi.has(s.ti)) continue;
    const r = rest.shift();
    if (!r) break;
    byTi.set(s.ti, r.l);
  }
  const out = new Set();
  for (const [ti, l] of byTi) if (l.outcome === 'Taken' || l.outcome === 'Skipped') out.add(ti);
  return out;
}

// DI-23 / DI-23a (docs/specs/diario-insulina.md): the reminder of an insulin (local and the server sender).
// No dose, no units, no glucose: the title is the insulin's name (or the private title while "Show names in
// notifications" is off) and the body asks to log the units; the category's only action opens the dose
// sheet. Where the row has no is_insulin key at all (the server reading a cloud before migration
// 20261211000000) a catalog insulin id counts as an insulin; a row with the key follows it (the "É uma
// insulina" switch). → { title, body, category } or null (not an insulin: the normal one).
function insulinReminder({ protocol, t, showNames }) {
  if (!protocol) return null;
  const insulin = 'is_insulin' in protocol ? isInsulinProtocol(protocol) : isCatalogInsulinId(protocol.compound_id);
  if (!insulin) return null;
  const name = protocol.compound_id ? t(protocol.compound_id) : (protocol.name || '');
  return { title: showNames && name ? name : t('notif_dose_title_private'), body: t('notif_ins_body'), category: 'insulin-reminder' };
}

// The protocols the reminder budget is shared by (doseBudget protocolCount): every active protocol, except
// an insulin without a dose time (a rapid "Sem horário fixo" has no reminder, so it takes no share of the 64).
function reminderProtocolCount(protocols) {
  return (protocols || []).filter((p) => p && !(isInsulinProtocol(p) && protocolReminderTimes(p).length === 0)).length;
}

module.exports = { INSULIN_SLOT_BEFORE_MS, INSULIN_SLOT_AFTER_MS, protocolReminderTimes, insulinReminder, reminderProtocolCount, notifData, handOverSlots, windowEndSlot, windowEndMove, IOS_EXPIRY_CAP, capExpiryAlerts, IOS_PENDING_CAP, IOS_OTHER_RESERVED, iosOtherPending, doseSlots, allocateSoonest, fireAtOf, withFireMs, nextScheduled, trimToCap, snoozeKindOff, syncEventNeedsResync, handledSlotIndexes, androidChannelRequest, doseBudget, orphanDoseIds, vialExpiryPlan, EXPIRY_LEAD_DAYS, notifTapTarget, vialLowToSend, reminderTimes, ymd, parseYmd, addDays, dayDiff, dueDateKeys, morningSummaryPlan, foodNudgeDays, remindersForAccess, foodReminderDay, foodTapParams, foodChatIntent, responseKey, snoozeFireAt, snoozeId, parseDoseId, slotReminderIds, pruneSnoozes, MAX_SNOOZES };
