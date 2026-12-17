// Server-sent iPhone reminders (AD-87 B, docs/specs/server-reminders.md). Pure — imported by index.ts
// (Deno) and by __tests__/serverReminders.test.js (node).
//
// Hand-over, not take-over: the iPhone keeps scheduling its own window and reports up to which moment
// it planned each kind ("planned until"). This module plans, for one reported iPhone, only what falls
// AFTER that moment, with the app's own rules and words (shared.gen.js, generated from lib/ and
// i18n/translations.js by scripts/gen-server-reminders.cjs — never a hand-kept copy).
//
// Wall clock: the app's rules work in the phone's LOCAL time (new Date(y, m, d, h, min)). The sender
// runs them on a UTC host, where local time = UTC, so every real moment is turned into the phone's wall
// clock first (wallOf) and every planned wall time back into a real moment (instantOf) with the same
// rule the phone's JavaScript uses (SR-12). hostIsUtc() guards that assumption.
import { plan as P, meals as M, foodThread as FT, localeFormat as LF, plural as PL, protocolName as PN, siteQuestion as SQ, text as TX, STRINGS } from './shared.gen.js';

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

// ── SR-8 / Question 1 (founder, open): does a server reminder carry the compound name? ───────────
// 'setting' = option A (as on the phone: the name only while "Show names in notifications" is on).
// 'never'   = option B (never a name, whatever the switch says). One line to switch.
export const SERVER_NAME_RULE = 'setting';
export function showServerNames(prefs, rule = SERVER_NAME_RULE) {
  return rule === 'setting' && !!prefs && prefs.notif_show_names !== false;
}

export const EXPO_BATCH = 100; // SR-19: at most 100 messages per Expo request
export const DOSE_EXPIRY_MS = 12 * HOUR; // SR-14: a slot is pending until slot + 12 h (A-40)
export const SUMMARY_EXPIRY = { hour: 12, minute: 0 }; // the morning summary: until 12:00 local
export const FOOD_EXPIRY = { hour: 23, minute: 59 }; // the food question: until 23:59 local
export const MEAL_EXPIRY_MS = 3 * HOUR; // a meal reminder other than the day's last: 3 h (decided by logic)
export const SENDS_KEPT_DAYS = 4;

// ── SR-25 (founder 2026-12-05, panel c5a44ab9, chat "2 a"): 30 days without the app → the server stops ──
// The phone reports its plan at every app open (reported_at). From reported_at + 30 days (720 hours of
// real time, whatever the clock changes) the server sends nothing more to that iPhone — a phone kept
// but never opened would otherwise be reminded forever (Apple prunes only an uninstalled app's token).
// The LAST dose slot the server sends before that moment (across all the device's protocols, by its
// reminder's moment; ties: the first protocol listed, as the phone) — its reminder and its +5/+10
// repeats that fall before the cut — ends with the app's own AD-87 A sentence (notif_window_end_body,
// "… Open DoseTrace to keep getting your reminders.") and data.windowEnd, exactly as the phone marks
// its own window end (lib/notificationPlan windowEndSlot), and like it only while a dose reminder is
// still owed at or after the cut (a course that ends before the cut gets none). Decided by logic: the
// morning summary and the food question never carry it (the phone puts it only on dose reminders, and
// their text is a list or a question); they too stop at the cut. A device with no dose slot left
// before the cut gets no sentence (nothing would carry it).
export const STALE_AFTER_MS = 30 * DAY;
export function staleCutoffMs(device) {
  const r = toMs(device && device.reported_at);
  return Number.isFinite(r) ? r + STALE_AFTER_MS : null;
}
export function deviceStale(device, nowMs) {
  const cut = staleCutoffMs(device);
  return cut != null && nowMs >= cut;
}

// The sender's own rule: the app's planning runs only on a UTC host (local time = wall clock).
export function hostIsUtc() {
  return [0, 2, 5, 8, 10].every((m) => new Date(2026, m, 15).getTimezoneOffset() === 0);
}

// ── Time zones (SR-12) ──────────────────────────────────────────────────────────────────────────
const fmts = new Map();
function fmt(tz) {
  if (!fmts.has(tz)) {
    fmts.set(tz, new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }));
  }
  return fmts.get(tz);
}
export function validZone(tz) {
  if (!tz || typeof tz !== 'string') return false;
  try { fmt(tz); return true; } catch { return false; }
}
// The phone's wall clock at the real moment ms, as a UTC-based number (Date.UTC of the local fields).
export function wallOf(ms, tz) {
  const p = {};
  for (const x of fmt(tz).formatToParts(new Date(ms))) p[x.type] = x.value;
  const sec = Math.floor(ms / 1000) * 1000;
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) + (ms - sec);
}
function offsetAt(ms, tz) { return wallOf(ms, tz) - ms; }
// The real moment of a wall time, as the phone's JavaScript reads new Date(y, m, d, h, min): a time
// that happens twice (fall back) is the first one; a time that does not exist (spring forward) uses
// the offset before the change (02:30 → 03:30 in New York).
export function instantOf(wallMs, tz) {
  const before = offsetAt(wallMs - 36 * HOUR, tz);
  const after = offsetAt(wallMs + 36 * HOUR, tz);
  if (before === after) return wallMs - before;
  const a = wallMs - before;
  const b = wallMs - after;
  const okA = wallOf(a, tz) === wallMs;
  const okB = wallOf(b, tz) === wallMs;
  if (okA && okB) return Math.min(a, b);
  if (okA) return a;
  if (okB) return b;
  return a; // a gap: the offset before the change
}
// A real ISO moment as the phone's local time (no zone): Date.parse reads it as local = wall on UTC.
function wallIso(iso, tz) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Date(wallOf(ms, tz)).toISOString().replace('Z', '');
}
function wallAt(dayKey, hour, minute) {
  const [y, m, d] = String(dayKey).split('-').map(Number);
  return Date.UTC(y, m - 1, d, hour, minute, 0, 0);
}
// The phone's local day of a real moment.
export function wallDay(ms, tz) { return new Date(wallOf(ms, tz)).toISOString().slice(0, 10); }

// A short stable hash of the token for the send key (the key never holds the token itself).
export function tokenHash(token) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  const s = String(token || '');
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

const toMs = (v) => (v == null ? null : (typeof v === 'number' ? v : Date.parse(v)));
const LANGS = ['en', 'es', 'pt', 'fr', 'de', 'it'];
export function tFor(language) {
  const lang = LANGS.includes(language) ? language : 'en';
  const t = (k) => (STRINGS[lang] && STRINGS[lang][k]) || STRINGS.en[k] || k;
  t.language = lang;
  return t;
}

// SR-1 / SR-16 / A-119: who may get a server reminder at all.
export function deviceEligible({ device, platform, activeDevice }) {
  if (!device || platform !== 'ios') return false;
  if (device.permission !== 'granted') return false;
  if (!validZone(device.timezone)) return false;
  if (activeDevice && device.device_id && activeDevice !== device.device_id) return false; // replaced phone
  if (activeDevice && !device.device_id) return false;
  return true;
}

// The planned-until of a protocol: its own, else the latest the device reported (SR-3).
function doseUntilOf(device, protocolId) {
  const map = (device && device.dose_until) || {};
  const own = map[protocolId];
  if (own && Number.isFinite(Number(own.u))) return { until: Number(own.u), local: own.l != null ? own.l : null };
  const all = Object.values(map).map((x) => Number(x && x.u)).filter(Number.isFinite);
  const latest = all.length ? Math.max(...all) : toMs(device && device.summary_until);
  return { until: Number.isFinite(latest) ? latest : null, local: null };
}

// ── The plan for one iPhone (SR-3..SR-11, SR-14) ────────────────────────────────────────────────
// device: { expo_token, timezone, language, dose_until: { uuid: { u, l } }, summary_until, food_until, meal_until }
// protocols: the account's ACTIVE cloud rows (not deleted, not purged); logs: dose_logs of the last ~2 days
// prefs: reminder_prefs(); food: { rcStart, closedDays, entries, access } (access null = unknown: keep the plan)
// → [{ key, group, kind, protocolId, momentMs, expiresMs, title, body, data, categoryId }]
export function planDevice({ device, protocols = [], logs = [], prefs = {}, food = null, nowMs = Date.now(), nameRule = SERVER_NAME_RULE }) {
  const tz = device && device.timezone;
  if (!validZone(tz) || !prefs || prefs.silent_mode === true) return []; // SR-9: Silent mode
  const cut = staleCutoffMs(device);
  if (cut != null && nowMs >= cut) return []; // SR-25: 30 days without the app → nothing more
  const t = tFor(device.language);
  const lang = t.language;
  const showNames = showServerNames(prefs, nameRule);
  const h = tokenHash(device.expo_token);
  const W = wallOf(nowMs, tz);
  const todayKey = new Date(W).toISOString().slice(0, 10);
  const yesterdayKey = new Date(W - DAY).toISOString().slice(0, 10);
  const out = [];
  const wallProtocols = (protocols || []).map((p) => ({ ...p, created_at: p.created_at ? wallIso(p.created_at, tz) : p.created_at }));

  // Dose reminders and repeats (SR-6). Off → none, and no morning summary (A-109).
  if (prefs.dose_reminders !== false) {
    const wallLogs = (logs || []).map((l) => ({ protocol_id: l.protocol_id, outcome: l.outcome, logged_at: wallIso(l.logged_at, tz) }));
    const from = new Date(wallAt(yesterdayKey, 0, 0) - 1); // the plan of yesterday and today (wall clock)
    const owned = []; // SR-25: the protocols the server covers, for the last slot before the cut
    for (const p of wallProtocols) {
      const { until, local } = doseUntilOf(device, p.id);
      if (!Number.isFinite(until)) continue; // no plan reported: the phone's window is all there is
      const slots = P.doseSlots({ protocol: p, now: from, windowDays: 3, persistent: prefs.persistent_reminders === true, followupDelays: TX.FOLLOWUP_DELAYS, wholeSlots: true })
        .filter((s) => s.dayKey === yesterdayKey || s.dayKey === todayKey);
      const handled = {};
      for (const day of [yesterdayKey, todayKey]) handled[day] = P.handledSlotIndexes({ reminderTime: p.reminder_time, logs: wallLogs, protocolId: p.id, dayKey: day, protocol: p });
      owned.push({ p, until, handled });
      // DI-23 / DI-23a (insulin diary): an insulin reminder has no dose or units and only opens its dose sheet.
      const ins = P.insulinReminder({ protocol: p, t, showNames });
      const inj = !ins && SQ.needsSiteQuestion(p.type, p);
      const category = ins ? ins.category : ((p.interval_days || 1) > 1 ? 'dose-reminder-long' : 'dose-reminder') + (inj ? '-inj' : '');
      const doseVars = { dose: p.dose ? LF.decimalText(Number(p.dose), lang) : '', unit: p.dose_unit ? LF.unitText(p.dose_unit, lang) : '' };
      const title = ins ? ins.title : (showNames ? PN.protocolDisplayName(p, t) : t('notif_dose_title_private'));
      for (const s of slots) {
        if (handled[s.dayKey].has(s.ti)) continue; // Taken / Skipped (A-141 (6))
        const slotAt = instantOf(s.slotMs, tz);
        if (slotAt < until) continue; // the phone planned this slot (whole slots, SR-4)
        const main = s.kind === 'main';
        const momentMs = main ? slotAt : slotAt + TX.FOLLOWUP_DELAYS[s.fi] * MIN;
        const suffix = main ? '' : `-f${s.fi}`;
        const data = local != null
          ? { type: main ? 'dose_reminder' : 'dose_followup', protocolId: local, dayKey: s.dayKey, ti: s.ti, slotMs: slotAt, inj, ...(ins && { insulin: 1 }), origId: `dose-${local}-${s.dayKey}-t${s.ti}${suffix}`, server: 1 }
          : { type: main ? 'dose_reminder' : 'dose_followup', dayKey: s.dayKey, ti: s.ti, slotMs: slotAt, ...(ins && { insulin: 1 }), server: 1 }; // no local id: a plain tap opens Today
        out.push({
          key: `${h}:dose:${p.id}:${s.dayKey}:t${s.ti}:${main ? 'm' : `f${s.fi}`}`,
          group: `${p.id}:${s.dayKey}:t${s.ti}`,
          kind: main ? 'dose' : 'followup', protocolId: p.id, momentMs, expiresMs: slotAt + DOSE_EXPIRY_MS,
          title, body: ins ? ins.body : TX.fill(t(main ? 'notif_dose_body' : 'notif_followup_body'), doseVars), data,
          categoryId: local != null ? category : null,
        });
      }
    }
    // SR-25: the last dose slot before the cut ends with the phone's AD-87 A sentence (it and its repeats).
    if (cut != null && out.length) {
      const last = lastSlotBeforeCut({ owned, from, cut, tz });
      for (const it of out) {
        if (it.group !== last) continue;
        it.body = TX.fill(t('notif_window_end_body'), { body: it.body });
        it.data = { ...it.data, windowEnd: true };
      }
    }

    // The 07:00 morning summary (A-134 names as on Today; the private count when names are off).
    const summaryUntil = toMs(device.summary_until);
    if (Number.isFinite(summaryUntil)) {
      for (const day of [todayKey]) { // yesterday's summary expired at 12:00 yesterday
        const named = wallProtocols.map((p) => ({ ...p, name: PN.protocolDisplayName(p, t) }));
        const d = P.morningSummaryPlan(named, day, 1, TX.SUMMARY_HORIZON_DAYS)[0];
        if (!d || d.kind === 'none') continue;
        const momentMs = instantOf(wallAt(day, TX.MORNING_HOUR, TX.MORNING_MIN), tz);
        if (momentMs < summaryUntil) continue;
        let body;
        if (d.kind === 'due') {
          body = showNames
            ? TX.fill(t('notif_morning_due_body'), { list: TX.formatList(d.list) })
            : TX.fill(t(PL.pluralKey('notif_morning_due_private', d.list.length, lang)), { n: d.list.length });
        } else if (d.kind === 'next1') body = t('notif_morning_next1_body');
        else body = TX.fill(t('notif_morning_next_body'), { days: d.days });
        out.push({
          key: `${h}:summary:${day}`, group: `summary:${day}`, kind: 'summary', protocolId: null, momentMs,
          expiresMs: instantOf(wallAt(day, SUMMARY_EXPIRY.hour, SUMMARY_EXPIRY.minute), tz),
          title: t('notif_morning_title'), body, data: { type: 'morning_summary', server: 1 }, categoryId: null,
        });
      }
    }
  }

  // The food question (SR-11): while a check is open, not on a closed day, only while the log is open.
  if (prefs.food_reminders !== false && food && food.rcStart) {
    const closed = new Set(food.closedDays || []);
    let days = P.foodNudgeDays(String(food.rcStart).slice(0, 10), todayKey, closed, 1);
    if (food.access) days = P.remindersForAccess(days, food.access);
    const foodUntil = toMs(device.food_until);
    const mealUntil = toMs(device.meal_until);
    const choice = M.normalizeMeals(prefs.food_meals);
    const endOfDay = (day) => instantOf(wallAt(day, FOOD_EXPIRY.hour, FOOD_EXPIRY.minute), tz);
    if (choice && days.length) {
      const entries = (food.entries || []).map((e) => ({ ...e, created_at: e.created_at ? wallIso(e.created_at, tz) : e.created_at }));
      const items = M.mealReminderPlan({ meals: choice.meals, days, todayKey, nowMs: wallAt(todayKey, 0, 0) - 1, entries });
      for (const item of items) {
        const until = item.last ? foodUntil : (Number.isFinite(mealUntil) ? mealUntil : foodUntil);
        if (!Number.isFinite(until)) continue;
        const momentMs = instantOf(item.fireMs, tz);
        if (momentMs < until) continue;
        const c = M.mealReminderContent({ t, language: lang, timeFormat: 'auto', item, totals: M.mealDayTotals(entries, item.dayKey), plan: null });
        out.push({
          key: `${h}:meal:${item.dayKey}:${String(item.meal.at).replace(':', '')}`, group: `meal:${item.id}`, kind: item.last ? 'food' : 'meal', protocolId: null, momentMs,
          expiresMs: item.last ? endOfDay(item.dayKey) : Math.min(endOfDay(item.dayKey), momentMs + MEAL_EXPIRY_MS),
          title: c.title, body: c.body, data: { type: 'food_log', dayKey: item.dayKey, meal: item.meal, origId: item.id, server: 1 }, categoryId: c.category,
        });
      }
    } else if (Number.isFinite(foodUntil)) {
      for (const day of days) {
        const momentMs = instantOf(wallAt(day, TX.FOOD_HOUR, TX.FOOD_MIN), tz);
        if (momentMs < foodUntil) continue;
        out.push({
          key: `${h}:food:${day}`, group: `food:${day}`, kind: 'food', protocolId: null, momentMs, expiresMs: endOfDay(day),
          title: t('notif_food_title'), body: t('notif_food_body'), data: { type: 'food_log', dayKey: day, origId: `food-log-${day}`, server: 1 }, categoryId: 'food-evening',
        });
      }
    }
  }
  return cut != null ? out.filter((it) => it.momentMs < cut) : out; // SR-25: nothing at or after the cut
}

// SR-25: the group of the last dose slot the server sends before the cut — the latest reminder moment
// before it, after the protocol's "planned until", not Taken / Skipped; ties: the first protocol listed
// (strictly later wins, as windowEndSlot). Only while a dose reminder is still owed at or after the cut
// (some protocol has a slot there): a course that ends before the cut gets no sentence, as the phone's
// own window end (the sentence would promise reminders that would not come anyway). Each protocol's
// slots run one interval past the cut (an open-ended one always has a slot there) and are read from the
// latest backwards, so only a few real moments are computed per run.
function lastSlotBeforeCut({ owned, from, cut, tz }) {
  const days = Math.ceil((wallOf(cut, tz) - from.getTime()) / DAY) + 2;
  let best = null;
  let owedAfter = false;
  for (const { p, until, handled } of owned) {
    const mains = P.doseSlots({ protocol: p, now: from, windowDays: days + Math.max(1, Number(p.interval_days) || 1), wholeSlots: true }).filter((s) => s.kind === 'main');
    if (mains.length && instantOf(mains[mains.length - 1].slotMs, tz) >= cut) owedAfter = true;
    for (let i = mains.length - 1; i >= 0; i--) {
      const s = mains[i];
      const at = instantOf(s.slotMs, tz);
      if (at >= cut) continue;
      if (at < until) break; // the phone planned it and every earlier one
      if (handled[s.dayKey] && handled[s.dayKey].has(s.ti)) continue;
      if (!best || at > best.at) best = { at, group: `${p.id}:${s.dayKey}:t${s.ti}` };
      break;
    }
  }
  return best && owedAfter ? best.group : null;
}

// SR-13 / SR-14: what to send now — due (moment passed, not expired) and not sent before; of one slot
// only the latest due item (a phone back online gets one reminder, never a pile); the earlier ones are
// recorded as skipped. sent: Set of keys already claimed.
export function dueItems(items, nowMs, sent = new Set()) {
  const byGroup = new Map();
  for (const it of items || []) {
    if (it.momentMs > nowMs || nowMs >= it.expiresMs || sent.has(it.key)) continue;
    if (!byGroup.has(it.group)) byGroup.set(it.group, []);
    byGroup.get(it.group).push(it);
  }
  const send = [];
  const skip = [];
  for (const list of byGroup.values()) {
    list.sort((a, b) => a.momentMs - b.momentMs);
    send.push(list[list.length - 1]);
    skip.push(...list.slice(0, -1));
  }
  send.sort((a, b) => a.momentMs - b.momentMs);
  return { send, skip };
}

// The Expo message: same title, text, data and buttons (category) as the phone's own reminder; the
// time-to-live ends where the reminder expires (SR-14).
export function expoMessage(item, token, nowMs) {
  const msg = {
    to: token, title: item.title, body: item.body, data: item.data, sound: 'default', priority: 'high',
    ttl: Math.max(60, Math.floor((item.expiresMs - nowMs) / 1000)),
  };
  if (item.categoryId) msg.categoryId = item.categoryId;
  return msg;
}

// SR-15: tokens Apple / Expo say are gone — in the send answer (tickets, same order as the batch) or
// in a later receipt ({ [ticketId]: receipt }).
export function deadTokens(slice, tickets) {
  const dead = [];
  for (let i = 0; i < (slice || []).length; i++) {
    const r = (tickets || [])[i];
    if (r && r.status === 'error' && r.details && r.details.error === 'DeviceNotRegistered') dead.push(slice[i].to);
  }
  return [...new Set(dead)];
}
export function deadFromReceipts(rows, receipts) {
  const dead = [];
  for (const row of rows || []) {
    const r = receipts && receipts[row.ticket_id];
    if (r && r.status === 'error' && r.details && r.details.error === 'DeviceNotRegistered') dead.push(row.expo_token);
  }
  return [...new Set(dead)];
}

// ── Premium and the food log's access (SR-11) ───────────────────────────────────────────────────
export const ENTITLEMENT_ID = 'DoseTrace Pro'; // the RevenueCat entitlement (as extract-bloodwork)
// RevenueCat REST v1 GET /subscribers/{id} → { state: 'active' | 'inactive', expiresMs }.
export function entitlementInfo(body, nowMs) {
  const ent = body && body.subscriber && body.subscriber.entitlements && body.subscriber.entitlements[ENTITLEMENT_ID];
  if (!ent || typeof ent !== 'object') return { state: 'inactive', expiresMs: null };
  if (ent.expires_date == null) return { state: 'active', expiresMs: null };
  const ends = [ent.expires_date, ent.grace_period_expires_date].map((d) => (typeof d === 'string' ? Date.parse(d) : NaN)).filter(Number.isFinite);
  const last = ends.length ? Math.max(...ends) : null;
  return { state: last != null && last > nowMs ? 'active' : 'inactive', expiresMs: last };
}
// The phone's own rule (lib/foodThread foodLogAccess) from the server's rows. rc: entitlementInfo() or
// null (RevenueCat could not be read → null: keep the plan, as the phone does).
// markerDays: 'free_start' entry dates; firstTyped: the earliest real entry { created_at, entry_date }.
export function foodAccess({ rc, rcStart, markerDays = [], firstTyped = null, tz, nowMs }) {
  if (!rc || (rc.state !== 'active' && rc.state !== 'inactive')) return null;
  const typedDays = firstTyped ? [firstTyped.created_at ? wallDay(Date.parse(firstTyped.created_at), tz) : String(firstTyped.entry_date || '').slice(0, 10)] : [];
  const { firstUse } = FT.freeStartDay({ markerDays, typedDays: typedDays.filter(Boolean) });
  const premium = rc.state === 'active';
  const premiumEndedOn = !premium && Number.isFinite(rc.expiresMs) ? wallDay(rc.expiresMs, tz) : null;
  return FT.foodLogAccess({ premium, firstUse, premiumEndedOn, rcStart: rcStart ? { date: rcStart } : null, todayISO: wallDay(nowMs, tz) });
}
