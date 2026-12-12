'use strict';
// Today v2.1 tracker rings (founder approved 2026-09-29; docs/design/today-build-handoff.md
// §2). DOSES, not days: scheduled doses taken ÷ doses scheduled.
//   today   — every dose scheduled today (day progress); none → null ("Nothing due").
//   week    — the last 7 days (today included), doses whose time has passed.
//   month   — the last 30 days, same rule.
// A protocol counts from its start_date and the moment it was added (the creation-day
// rule of lib/schedule.js); paused / deleted protocols are left out.
// A logged dose matches the nearest unmatched scheduled dose within ± half its interval
// (a weekly dose taken a day late counts); each scheduled dose matches at most once, so
// an extra Taken never adds and a ring never passes 100%. A skip is not taken.
// Pure — runs under plain node --test (__tests__/adherenceRings.test.js).
const { expectedSlotTimesOn, expectedDosesOn } = require('./schedule');
const { endedAtMs } = require('./protocolEnd');
const { isInsulinProtocol } = require('./insulinFlag');

const { isDeclared, CREATION_GRACE_MS } = require('./declared');
// DV-247 (AD-95): each day is counted with the schedule in force that day (lib/scheduleHistory).
const { scheduleOn } = require('./scheduleHistory');
const { isNoDose, noDoseMs, dropAnsweredSlots } = require('./noDose');

const DAY = 86400000;

function startOfDay(ms) { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); }

// Scheduled moments of p from fromMs to toMs (day by day).
function slotsBetween(p, fromMs, toMs) {
  const out = [];
  const c = p.created_at ? Date.parse(p.created_at) : NaN;
  const createdFloor = Number.isFinite(c) ? c - CREATION_GRACE_MS : -Infinity;
  for (let day = startOfDay(fromMs); day <= toMs; day = startOfDay(day + DAY + 3600000)) {
    const date = new Date(day);
    const pd = scheduleOn(p, date);
    let times = expectedSlotTimesOn(pd, date);
    // A protocol without reminder times still has doses that day: place them at noon. DV-029 (DL-04): on
    // the day it was added after its dose time, the creation-day floor dose (lib/schedule expectedDosesOn,
    // the dose just taken stays loggable) sits at the moment of the add — at noon it fell before the add,
    // was dropped, and the ring said "Nothing due" while the header counted it.
    if (!times.length) {
      const n = expectedDosesOn(pd, date);
      const addedToday = Number.isFinite(c) && startOfDay(c) === day;
      const at = addedToday ? `${String(new Date(c).getHours()).padStart(2, '0')}:${String(new Date(c).getMinutes()).padStart(2, '0')}` : '12:00';
      times = Array.from({ length: n }, () => at);
    }
    for (const t24 of times) {
      const [h, m] = t24.split(':').map(Number);
      const slot = new Date(day); slot.setHours(h, m, 0, 0);
      const ms = slot.getTime();
      // A-30: never a slot from before the protocol was added (created_at − 1 h).
      if (ms >= fromMs && ms <= toMs && ms >= createdFloor) out.push(ms);
    }
  }
  return out;
}

// A-192: which dose fills which slot. 1) the dose's own slot (slot_at, a corrected time keeps its
// slot); 2) a dose taken the same day as a slot (the card counts it for that day: an evening dose
// taken in the morning); 3) the nearest dose within half the interval — only a dose whose own day
// has no slot of this protocol (a weekly dose taken a day late), so yesterday's late dose never
// fills today. Steps 2 and 3 place a dose by its slot_at when it has one (the original time of a
// re-timed dose, often the tap time rather than the exact scheduled minute), else by logged_at.
function countWindow(protocols, logs, fromMs, toMs) {
  let taken = 0, due = 0;
  const per = {}; // DV-033: each protocol's own { taken, due } (the adherence report reads them)
  for (const p of protocols) {
    if (isInsulinProtocol(p)) continue; // DI-22: an insulin counts in no ring or adherence figure
    // DV-243: a slot answered "no dose" (lib/noDose) was never owed — it leaves the count.
    const noDose = logs.filter((l) => l.protocol_id === p.id && isNoDose(l)).map(noDoseMs);
    // A "no dose" row that matches no slot to the minute (a Missed row written in the time zone of its
    // own day, a reminder time changed before 1.3.1 with no schedule_history) answers, after the taken
    // doses are placed, the nearest still-unfilled slot of this protocol on its own LOCAL day — the
    // by-day rule the streaks use (lib/noDose noDoseByDay) — so the report's count and % agree.
    const { slots, unused } = dropAnsweredSlots(slotsBetween(p, fromMs, toMs), noDose);
    const own = (per[p.id] = { taken: 0, due: slots.length });
    if (!slots.length) continue;
    const half = ((p.interval_days || 1) * DAY) / 2;
    const pool = logs
      .filter((l) => l.protocol_id === p.id && l.outcome === 'Taken' && !isDeclared(l, p.created_at))
      .map((l) => ({ t: Date.parse(l.logged_at), slot: l.slot_at ? Date.parse(l.slot_at) : NaN }))
      .filter((x) => Number.isFinite(x.t))
      .map((x) => ({ ...x, at: Number.isFinite(x.slot) ? x.slot : x.t }));
    const usedLog = new Set();
    const filled = new Set();
    const fill = (si, li) => { filled.add(si); usedLog.add(li); taken++; own.taken++; };
    // 1) own slot
    pool.forEach((x, li) => {
      if (!Number.isFinite(x.slot)) return;
      const si = slots.findIndex((s, k) => !filled.has(k) && Math.abs(s - x.slot) < 60000);
      if (si >= 0) fill(si, li);
    });
    // 2) same day, nearest slot of that day
    pool.forEach((x, li) => {
      if (usedLog.has(li)) return;
      const day = startOfDay(x.at);
      let best = -1, gap = Infinity;
      slots.forEach((s, k) => {
        if (filled.has(k) || startOfDay(s) !== day) return;
        const g = Math.abs(s - x.at);
        if (g < gap) { best = k; gap = g; }
      });
      if (best >= 0) fill(best, li);
    });
    // 3) nearest within half the interval, from a day with no slot of its own
    slots.forEach((s, k) => {
      if (filled.has(k)) return;
      let best = -1, gap = Infinity;
      pool.forEach((x, li) => {
        if (usedLog.has(li)) return;
        const d = new Date(startOfDay(x.at));
        const pd = scheduleOn(p, d);
        if (expectedSlotTimesOn(pd, d).length || expectedDosesOn(pd, d) > 0) return;
        const g = Math.abs(x.at - s);
        if (g <= half && g < gap) { best = li; gap = g; }
      });
      if (best >= 0) fill(k, best);
    });
    // DV-243 F1: an off-minute "no dose" takes the nearest unfilled slot of its own local day.
    const answered = new Set();
    for (const t of unused) {
      const day = startOfDay(t);
      let best = -1, gap = Infinity;
      slots.forEach((s, k) => {
        if (filled.has(k) || answered.has(k) || startOfDay(s) !== day) return;
        const g = Math.abs(s - t);
        if (g < gap) { best = k; gap = g; }
      });
      if (best >= 0) answered.add(best);
    }
    own.due = slots.length - answered.size;
    due += own.due;
  }
  return { taken, due, per };
}

// The month ring's window starts at local midnight 29 days before today (30 calendar days with today);
// the adherence report uses the same window (DV-033).
function monthStart(nowMs) { return startOfDay(startOfDay(nowMs) - 29 * DAY + 3600000); }

// DV-033: the slots each protocol had in a window and how many were taken (the rings' matching).
function slotCounts(protocols, logs, fromMs, toMs) { return countWindow(protocols, logs, fromMs, toMs).per; }

function adherenceRings({ protocols = [], logs = [], nowMs = Date.now() }) {
  // Active and ENDED protocols (A-83: an ended one keeps its past days; lib/schedule expects
  // nothing after its end). Deleted ones, and a stopped one with no known end, never count.
  const live = protocols.filter((p) => p && !p.deleted_at && p.sync_status !== 'deleted'
    && ((p.active !== 0 && p.active !== false) || endedAtMs(p) != null));
  const today0 = startOfDay(nowMs);
  const todayEnd = today0 + DAY - 1;
  const ring = (from, to) => { const { taken, due } = countWindow(live, logs, from, to); return { taken, due }; };
  const today = ring(today0, todayEnd);
  const week = ring(startOfDay(today0 - 6 * DAY + 3600000), nowMs);
  const month = ring(monthStart(nowMs), nowMs);
  return { today: today.due ? today : null, week, month };
}

function ringPct(r) {
  if (!r || !r.due) return null;
  return Math.min(100, Math.round((100 * r.taken) / r.due));
}

module.exports = { adherenceRings, ringPct, monthStart, slotCounts };
