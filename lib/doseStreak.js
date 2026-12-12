'use strict';
// The streak on a protocol's card (founder 2026-10-05): DOSES taken in a row, never days — a weekly
// protocol taken twice is 2 doses. dayCounts: { dateString: Taken doses logged that day }. Walks back
// over due days (rest days skipped) until one is not fully taken or the protocol did not exist yet;
// today counts only once fully taken (an untaken today never breaks it). Looks back up to a year.
// DV-243: noDose { dateString: slots answered "no dose" } — those slots are not owed; a day whose slots
// were all answered "no dose" is skipped like a rest day (it neither breaks nor adds).
const { expectedDosesOn, existedOn, dailyDoseCap } = require('./schedule');
// DV-247 (AD-95): a past day is judged by the schedule in force that day.
const { scheduleOn } = require('./scheduleHistory');
const { noDoseByDay } = require('./noDose');
const { isInsulinProtocol } = require('./insulinFlag');


const LOOKBACK_DAYS = 365;

// AR-10 (docs/specs/adherence-report.md): the same walk also gives the day the run starts — the earliest
// day that added doses (the report prints "desde 13/11"); null when nothing is in a row.
function doseRun(p, dayCounts, now = new Date(), noDose = {}) {
  if (isInsulinProtocol(p)) return { doses: 0, since: null }; // DI-22: no streak from an insulin
  const taken = (d) => dayCounts[d.toDateString()] || 0;
  const answered = (d) => noDose[d.toDateString()] || 0;
  // A fully taken day adds the doses really taken (up to the day's slots): on the creation day only
  // the slots after setup are owed, but a dose taken before it still counts.
  const add = (d, due) => Math.max(due, Math.min(taken(d), dailyDoseCap(scheduleOn(p, d)) - answered(d)));
  let doses = 0;
  let since = null;
  const today = expectedDosesOn(scheduleOn(p, now), now) - answered(now);
  if (today > 0 && taken(now) >= today) { doses += add(now, today); since = new Date(now); }
  for (let i = 1; i <= LOOKBACK_DAYS; i++) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    if (!existedOn(p, d)) break;
    const due = expectedDosesOn(scheduleOn(p, d), d) - answered(d);
    if (due <= 0) continue; // rest day (or every slot answered "no dose")
    if (taken(d) >= due) { doses += add(d, due); since = d; }
    else break;
  }
  return { doses, since: doses > 0 ? since : null };
}

function doseStreak(p, dayCounts, now = new Date(), noDose = {}) {
  return doseRun(p, dayCounts, now, noDose).doses;
}

// DV-032 (DL-02): every protocol's streak from its Taken rows (logged in the app — the caller filters
// declared history, A-30): grouped by local day, then doseStreak. Today's cards and the adherence report
// call this one function, so the report a provider receives shows the card's number. DV-243: rows
// answered "no dose" in the same list (lib/database getTakenLogsSince reads both) are not owed.
function reportStreakRuns(protocols, takenLogs, now = new Date()) {
  const noDose = noDoseByDay(takenLogs);
  const byProtocol = {};
  for (const l of takenLogs || []) {
    if (!l || l.outcome !== 'Taken') continue;
    const day = new Date(l.logged_at).toDateString();
    const m = byProtocol[l.protocol_id] || (byProtocol[l.protocol_id] = {});
    m[day] = (m[day] || 0) + 1;
  }
  const out = {};
  for (const p of protocols || []) {
    const r = doseRun(p, byProtocol[p.id] || {}, now, noDose[p.id] || {});
    out[p.id] = { count: r.doses, sinceMs: r.since ? r.since.getTime() : null };
  }
  return out;
}

// The count alone (Today's cards). AR-10: the report reads reportStreakRuns, the same walk with its start day.
function reportStreaks(protocols, takenLogs, now = new Date()) {
  const runs = reportStreakRuns(protocols, takenLogs, now);
  const out = {};
  for (const id of Object.keys(runs)) out[id] = runs[id].count;
  return out;
}

module.exports = { doseStreak, doseRun, reportStreaks, reportStreakRuns, LOOKBACK_DAYS };
