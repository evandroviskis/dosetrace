// Dose accumulation estimate — pure math, no React Native or Expo imports, so it
// runs under plain Node's test runner. CommonJS for the same reason (Metro imports it
// fine). Moved out of SerumCurveScreen unchanged (Journey dashboard, founder approved
// 2026-09-29) so the Curve screen and the Journey tile always show the same
// "Est. level": a math estimate from published half-lives and, since AD-96 B (1.3.2, curvePlan),
// the doses the person LOGGED as Taken for the past and the protocol's planned schedule (its own
// dose times, DL-31) for the future — never a measurement, never advice.

const { getHalfLifeEntry, curveUnit, doseInCurveUnit, amountFraction, riseRate } = require('./halfLives');
const { isInsulinProtocol } = require('./insulinFlag');
const { isCatalogInsulinId } = require('./insulinCatalog');
const { expectedDosesOn, expectedSlotTimesOn, sortedDoseTimes } = require('./schedule');
const { stampMs } = require('./labReports');
const { sampleLevelsAt } = require('./curveSampling');
const { bodyLines, bodyLevel, bodyDoseLists, perDoseDrawKind } = require('./doseInBody');
const { BLEND_IDS, blendComponents } = require('./compounds');
const { translations } = require('../i18n/translations');
const { paletteHex } = require('./protocolColors');
const { tileProtocol } = require('./curveView');
const { formatNumber, formatDate, decimalText, unitText } = require('./localeFormat');
const { formatTime } = require('./timeFormat');
const { isEnded, endedAtMs } = require('./protocolEnd');
const { parseDecimal } = require('./doseMath');
const { doseInEffect, curveWeight } = require('./doseStamp');
const { historyCut } = require('./declared');
const { localISO } = require('./localDate');

// PAST_DAYS: the history the MODEL keeps (dose look-back floor, the tile number). The curve
// SCREEN opens on a shorter window (founder 2026-10-02: the last 3 days, so a new protocol
// fills the chart) and reaches back further only when an earlier date is chosen.
const PAST_DAYS = 14;
const CURVE_DEFAULT_PAST_DAYS = 3;
const CURVE_MAX_PAST_DAYS = 365;
const STEP_HOURS = 6;
const DAY_MS = 86400000;
const HOUR_MS = 3600 * 1000;
// DV-069 / DL-31: doses sit at the protocol's own slot times; DL-77: 08:00 only for a protocol
// without times (what the phone already reminds). The old fixed hours (12:00; 06/18 …, on the
// 6 h sample grid) are gone, and so is the snap onto that grid (DV-068).
const DEFAULT_SLOT = '08:00';
// Blend component lines: from the protocol palette, avoiding the data blue and the
// success green so a blend line never reads as "data" or "good".
const BLEND_COLORS = [paletteHex('lavender'), paletteHex('coral'), paletteHex('teal'), paletteHex('amber')];

// Matching must run on the ENGLISH compound name: compound_id renders localized
// via t(), but the half-life table is keyed in English.
function matchName(protocol) {
  if (protocol.compound_id && translations.en[protocol.compound_id]) {
    return translations.en[protocol.compound_id];
  }
  return protocol.name || '';
}

// DI-12 (docs/specs/diario-insulina.md): THE curve entry of a protocol. An insulin row (is_insulin,
// lib/insulinFlag) never has one, whatever its name — catalog or typed — so it never draws a curve,
// a history question or a "Quantidade estimada no corpo" line. A catalog insulin id never draws either, also when
// the protocol-page switch turned is_insulin off. Every curve reader goes through here.
function curveEntryOf(protocol) {
  if (!protocol || isInsulinProtocol(protocol) || isCatalogInsulinId(protocol.compound_id)) return null;
  return getHalfLifeEntry(matchName(protocol));
}

const identity = (k) => k;

// The protocols the curve can chart, blends expanded into one virtual protocol per
// component (dose split by the common ratio, lib/compounds BLEND_RATIOS), plus the
// names of those it can't, one list per reason (never dropped silently):
//   iu     — an IU dose of a mass-dosed compound (IU→mg is not a unit conversion)
//   noData — no reliable half-life data
//   noDose — no dose set yet
// The Curve screen opens on active[0].
// DV-153 (DL-33): the one name of a curve series — the chart line, its readout and the picker row. A blend
// component carries its blend ("Wolverine · BPC-157 (est.)"); an ended protocol carries "· ended" (Curve screen).
function seriesName(p, t = identity) {
  return p.__label || compoundName(p, t);
}

// The compound itself, without the series label (no "· ended", no blend prefix): what the curve's
// no-study warning names (lib/curveEvidence, decision 2026-11-01).
function compoundName(p, t = identity) {
  return p.compound_id ? t(p.compound_id) : p.name;
}

// The label of each charted protocol in the curve's picker and legend (both read seriesName → __label).
// A-83: an ended one reads "BPC-157 · ended". Simulator 2026-11-01: two rows with the same label could not be
// told apart (two ended BPC-157 runs), so same-labelled rows carry the protocol's own dates in the app's date
// format — "ended Oct 12" / "started Sep 3"; ended the same day → the run's start–end (never a start–end of
// one single day). When the dates do not tell them apart, the data that does: the dose ("250 mcg"), the
// reminder time, the time the run ended; a detail is added to a group only when it separates some of its
// rows. Nothing differs → a number "(1)", "(2)". A unique row keeps its plain label. Pure.
function curveLabels(protocols, { t = identity, language = 'en', now = new Date(), timeFormat = 'auto' } = {}) {
  const list = protocols || [];
  const fmt = (v) => formatDate(v, language, 'dayMonthAuto', now);
  const clock = (hhmm) => formatTime(hhmm, language, timeFormat);
  const name = (p) => seriesName(p, t);
  const pad = (n) => String(n).padStart(2, '0');
  let labels = list.map((p) => (isEnded(p) ? `${name(p)} · ${t('curve_ended_marker')}` : name(p)));
  // Each refiner: (protocol, current label) → a new label, or null when it has nothing to add.
  const refiners = [
    (p) => {
      const endMs = endedAtMs(p);
      if (endMs != null) return `${name(p)} · ${t('curve_ended_on').replace('{date}', fmt(endMs))}`;
      return p.start_date ? `${name(p)} · ${t('curve_started_on').replace('{date}', fmt(p.start_date))}` : null;
    },
    (p) => {
      const endMs = endedAtMs(p);
      if (endMs == null || !p.start_date) return null;
      const a = fmt(p.start_date), b = fmt(endMs);
      return a === b ? null : `${name(p)} · ${a}–${b}`;
    },
    (p, cur) => {
      const n = parseDecimal(p.dose);
      return n > 0 ? `${cur} · ${decimalText(n, language)}${p.dose_unit ? ' ' + unitText(p.dose_unit, language) : ''}` : null;
    },
    (p, cur) => {
      const times = String(p.reminder_time || '').split(',').map((x) => x.trim()).filter(Boolean).sort();
      return times.length ? `${cur} · ${times.map(clock).join(', ')}` : null;
    },
    (p, cur) => {
      const endMs = endedAtMs(p);
      if (endMs == null) return null;
      const d = new Date(endMs);
      return `${cur}, ${clock(`${pad(d.getHours())}:${pad(d.getMinutes())}`)}`;
    },
  ];
  const dupGroups = (ls) => {
    const by = new Map();
    ls.forEach((l, i) => { if (!by.has(l)) by.set(l, []); by.get(l).push(i); });
    return [...by.values()].filter((g) => g.length > 1);
  };
  refiners.forEach((refine, r) => {
    for (const group of dupGroups(labels)) {
      const next = group.map((i) => refine(list[i], labels[i]) || labels[i]);
      // The dates always go on (context); a later detail only when it separates some of the rows.
      if (r === 0 || new Set(next).size > 1) group.forEach((i, j) => { labels[i] = next[j]; });
    }
  });
  for (const group of dupGroups(labels)) group.forEach((i, j) => { labels[i] = `${labels[i]} (${j + 1})`; });
  return list.map((p, i) => (labels[i] === name(p) ? p : { ...p, __label: labels[i] }));
}

function splitCurveProtocols(rawAll, t = identity) {
  // DI-12: an insulin row is not a curve protocol at all (not even in the no-data list).
  const raw = (rawAll || []).filter(p => ['recon', 'rtu'].includes(p.type) && !isInsulinProtocol(p));
  const expanded = [];
  for (const p of raw) {
    const comps = p.compound_id && BLEND_IDS.includes(p.compound_id) ? blendComponents(p.compound_id, p.dose) : null;
    if (comps && comps.length) {
      comps.forEach((c, idx) => expanded.push({
        ...p, id: `${p.id}__${c.id}`, compound_id: c.id, dose: c.dose, __parentDose: p.dose,
        color: BLEND_COLORS[idx % BLEND_COLORS.length],
        __label: `${t(p.compound_id)} · ${t(c.id)} ${t('blend_est_marker')}`, __blend: p.compound_id,
      }));
    } else {
      expanded.push(p);
    }
  }
  const entryOf = (p) => curveEntryOf(p);
  const noDose = (p) => !(parseDecimal(p.dose) > 0);
  const isIU = (p) => { const e = entryOf(p); return e != null && !noDose(p) && doseInCurveUnit(parseDecimal(p.dose), p.dose_unit, e) == null; };
  const active = expanded.filter(p => entryOf(p) != null && !noDose(p) && !isIU(p));
  // S25 2026-11-07: an ended run (A-83) carries "· ended" here as on the chart (curveLabels), so it is never
  // taken for a live run of the same name (Restart keeps the name) or for one in Recently deleted.
  const ended = (p, n) => (n && isEnded(p) ? `${n} · ${t('curve_ended_marker')}` : n);
  const nameOf = (p) => ended(p, p.__blend ? t(p.__blend) : (p.compound_id ? t(p.compound_id) : p.name));
  const uniqNames = (list) => [...new Set(list.map(nameOf).filter(Boolean))];
  return {
    active,
    iu: uniqNames(expanded.filter(isIU)),
    noData: uniqNames(expanded.filter(p => entryOf(p) == null)),
    noDose: uniqNames(expanded.filter(p => entryOf(p) != null && noDose(p))),
    // DV-155 (AD-20): oral protocols are named too (the curve covers injectables only).
    oral: [...new Set((rawAll || []).filter((p) => p && p.type === 'oral').map((p) => ended(p, p.compound_id ? t(p.compound_id) : p.name)).filter(Boolean))],
  };
}

// Start of the curve's 6h sampling grid: PAST_DAYS back, aligned to 00/06/12/18 local
// time. The grid only sets the drawing's regular samples (and the look-back length); doses
// are NOT snapped onto it (DV-068): the screen also samples every dose instant
// (curveSampleTimes), so a fast compound's spike is drawn at its real time.
function curveGridStart(now, pastDays = PAST_DAYS) {
  const s0 = new Date(now - pastDays * 24 * 3600 * 1000);
  s0.setHours(Math.floor(s0.getHours() / STEP_HOURS) * STEP_HOURS, 0, 0, 0);
  return s0.getTime();
}

// The exact moments of the doses p expects on one local calendar day: the day's own slot times
// (lib/schedule expectedSlotTimesOn — start date, interval, creation day, end day), as many as
// expectedDosesOn counts — the same count as Today's slots. One slot list everywhere (DL-06): a
// user's time is never moved. A count above the times listed (legacy rows with fewer times than
// doses a day; the creation-day floor of 1 after its slot passed) goes where Today's agenda puts
// it (lib/schedule upcomingAgenda): the protocol's first time, 08:00 without times (DL-77). So
// "08:00,08:00" or a legacy "08:00" at 2 a day is two doses at 08:00 — one double spike, as
// planned (re-review 2026-10-20). Nothing is placed after an end.
function slotMs(day, t24) {
  const [h, m] = String(t24 || '').split(':').map(Number);
  const ok = Number.isFinite(h) && Number.isFinite(m);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), ok ? h : 8, ok ? m : 0, 0, 0).getTime();
}
function doseTimesOn(p, day) {
  const cnt = expectedDosesOn(p, day);
  if (!cnt) return [];
  const slots = expectedSlotTimesOn(p, day);
  // The extra dose sits at the slot Today shows for it (position dpd − 1, lib/dosePageState
  // daySlots), else the first time, else 08:00 (DL-77).
  const own = sortedDoseTimes(p);
  const first = own.slice(0, p.doses_per_day || 1)[(p.doses_per_day || 1) - 1] || own[0] || DEFAULT_SLOT;
  const endMs = endedAtMs(p);
  const out = [];
  for (let k = 0; k < cnt; k++) out.push(slotMs(day, slots[k] || first));
  return out.filter((ts) => endMs == null || ts <= endMs).sort((a, b) => a - b);
}

// Curve fix 2 (1.3.1, spec R15: look-back max(16 d, window shown, 6 × t½), capped 600 d): ONE
// look-back per compound, the same for the Curve screen at any window, the Journey tile and the
// date estimate. The history before the EARLIEST instant the curve can draw or estimate is
// max(16 d, 6 × t½), capped at 600 d counted from that instant (coordinator 2026-10-20, decided
// by logic: the curve must be right at every date it shows). That instant is the left edge of
// the longest window the screen can show (CURVE_MAX_PAST_DAYS + 2 days before Now), so the scan
// from Now is that window plus the history — whatever the window shown, so the doses up to any
// moment are the same everywhere and tile == screen == date estimate exactly (Undecanoate:
// 367 + 540 days). A date estimate before that window (the picker reaches 10 years back) gets its
// own history before its date (levelOnDate). It used to be max(16 d, window shown, 6 × t½) from
// Now, capped at 600 from Now: a 90-day window of a 7-day t½ compound started from ~2 days of
// history, the tile (14 days) and the screen (90 days) differed ~1.6 %, and a long-term
// Undecanoate user read ~20 % low at the left edge of a 365-day window.
// What the rule leaves out (pharmacometrics review 2026-10-20, PK-2): with H days of history and a
// dose every τ days, the first left-out dose is between H and H + τ before the instant, so the share
// left out is between 2^(−(H+τ)/t½) and 2^(−(H−τ)/t½) of the level there, depending on where the
// instant falls in the dosing interval (not a flat 2^−6): Undecanoate every 70 days ≤ 2.7 %, every
// 84 days ≤ 3.0 % at the left edge of a 365-day window; a daily dose ≈ 2^−6 = 1.6 %. Every half-life
// in the table has 6 × t½ ≤ the 600-day cap (curveLookback.test.js), so the cap never cuts the rule.
const LOOKBACK_CAP_DAYS = 600;
function curveHistoryDays(entry) {
  const sixHalfLives = Math.ceil((6 * ((entry && entry.hours) || 0)) / 24);
  return Math.min(LOOKBACK_CAP_DAYS, Math.max(PAST_DAYS + 2, sixHalfLives));
}
function curveLookbackDays(entry) {
  return CURVE_MAX_PAST_DAYS + 2 + curveHistoryDays(entry);
}
// The Dose log read for the curve and the Journey tile (AD-96 B, spec PK-15): the longest window plus
// the longest history the look-back can ask for (the 600-day cap) — 967 days, so a logged dose is
// read wherever curveLookbackDays reaches (Undecanoate 367 + 540 days).
const CURVE_LOG_LOOKBACK_DAYS = CURVE_MAX_PAST_DAYS + 2 + LOOKBACK_CAP_DAYS;

// Dose timestamps from the protocol's SCHEDULE (start date + interval + doses/day), from
// curveLookbackDays before now (or the start date / history_from when later). AD-96 B: the curve
// draws only three parts of it (curvePlan) — the declared part before the protocol was added, the
// plan after now, and the planned slots its ticks mark; the logged past comes from the Dose log. `start` is the earliest instant asked for: inside the longest window it changes
// nothing; earlier (a date estimate before the window) the scan reaches its history before it.
// Engineering review ENG-1: the list depends only on the protocol, the time zone (its local slot
// times and midnights), its first scanned day and its last day, so it is kept (frozen, read-only)
// for those and reused by every rebuild of that day — a date
// chip, a toggle, a reload or the Journey tile never regenerate the 367 + history days, and the
// carried sums of lib/curveSampling stay with the list.
// The zone's name, plus its January and July offsets in case Intl has no name to give.
function zoneKey(now) {
  let name = '';
  try { name = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { name = ''; }
  const y = new Date(now).getFullYear();
  return name + ':' + new Date(y, 0, 1).getTimezoneOffset() + ':' + new Date(y, 6, 1).getTimezoneOffset();
}
const DOSE_CACHE = new Map();
const DOSE_CACHE_MAX = 200;
function scheduledDoses(p, entry, start, end, now) {
  let scanStart = Math.min(now - curveLookbackDays(entry) * DAY_MS, start - curveHistoryDays(entry) * DAY_MS);
  if (p.start_date) {
    const sd = new Date(p.start_date + 'T00:00:00').getTime();
    if (isFinite(sd) && sd > scanStart) scanStart = sd;
  }
  // A-30: the user said the dose before the protocol was added was different → nothing before.
  if (p.history_from) {
    const hf = new Date(String(p.history_from).slice(0, 10) + 'T00:00:00').getTime();
    if (isFinite(hf) && hf > scanStart) scanStart = hf;
  }
  const scanStartDay = new Date(scanStart); scanStartDay.setHours(0, 0, 0, 0);
  const endDay = new Date(end); endDay.setHours(0, 0, 0, 0);
  // The zone too (final verify): America/Phoenix and America/Denver share January's midnights, but
  // not their summer days.
  const key = JSON.stringify(p) + '|' + zoneKey(now) + '|' + scanStartDay.getTime() + '|' + endDay.getTime();
  const hit = DOSE_CACHE.get(key);
  if (hit) return hit;
  const doses = [];
  // A-101b: step by CALENDAR day (a fixed 24 h step visited the 25 h fall-back day twice and
  // counted its dose twice — the 649 mg spike on the store prints).
  for (let i = 0; ; i++) {
    const day = new Date(scanStartDay.getFullYear(), scanStartDay.getMonth(), scanStartDay.getDate() + i);
    if (day.getTime() > end) break;
    // DV-068 / DV-069: each dose at its exact local slot time — the same instant for the
    // Journey tile, the curve and the date estimate, whatever the window or a clock change.
    for (const ts of doseTimesOn(p, day)) doses.push(ts);
  }
  Object.freeze(doses);
  DOSE_CACHE.set(key, doses);
  if (DOSE_CACHE.size > DOSE_CACHE_MAX) DOSE_CACHE.delete(DOSE_CACHE.keys().next().value);
  return doses;
}

// Estimated amount (mg or IU) of one compound at timestamp T: the summed decay of
// every scheduled dose at or before T.
// AD-95: a dose list may carry its doses' own weights (doses.w, curvePlan: amount ÷ current dose).
function levelAt(doses, doseMg, entry, T) {
  const w = doses && doses.w;
  let lv = 0;
  for (let i = 0; i < doses.length; i++) {
    const d = doses[i];
    if (d <= T) lv += doseMg * (w ? w[i] : 1) * amountFraction(entry, (T - d) / 3600000);
  }
  return lv;
}

// A-160 (founder 2026-10-26, option B): "Doses in level" — the scheduled doses at or before T that
// still add at least minFraction (1%) of their own amount to the level at T. The count beside the
// level now means the doses that make it, whatever the window shown (the window count is on the top
// line). af: the amount curve (lib/halfLives amountFraction); a dose not absorbed 1% yet is not counted.
function dosesInLevel(doses, entry, T, af = amountFraction, minFraction = 0.01) {
  let n = 0;
  for (const d of doses || []) if (d <= T && af(entry, (T - d) / 3600000) >= minFraction) n++;
  return n;
}

// "Estimate on a date" for one line at moment T: the drawn doses inside the longest window (so its
// dot sits on the line and matches the tile at Now); before that window, or after the projection
// (winEnd), the protocol's own doses up to T (AD-96 B: the logged past and the plan, curvePlan), with
// the full history before T. data: as curvePlan.
function levelOnDate(p, entry, doseMg, doses, T, now, winEnd, data) {
  const earliest = now - (CURVE_MAX_PAST_DAYS + 2) * DAY_MS;
  if (T >= earliest && T <= winEnd) return levelAt(doses, doseMg, entry, T);
  return levelAt(curvePlan(p, entry, Math.min(T, earliest), Math.max(T, now), now, data).doses, doseMg, entry, T);
}

// The Curve screen's "Est. level" for one (expanded) protocol at `now`:
// { value, unit, entry } or null when the protocol isn't charted. AD-96 B: from the doses logged
// (data.logs) and the declared part before the protocol was added (curvePlan).
function estimatedLevelNow(p, now = Date.now(), data = null) {
  if (!p || !['recon', 'rtu'].includes(p.type)) return null;
  const entry = curveEntryOf(p);
  if (!entry || !(parseDecimal(p.dose) > 0)) return null;
  const doseMg = doseInCurveUnit(parseDecimal(p.dose), p.dose_unit, entry); // a stored "0,5" (older rows) is 0.5
  if (doseMg == null) return null;
  const start = curveGridStart(now);
  // Doses after `now` don't count, so the projection horizon doesn't change the value.
  const doses = curvePlan(p, entry, start, now, now, data).doses;
  // DB-9 (docs/specs/dose-in-body.md): the amount in the body (lib/doseInBody) — what every place that shows the
  // level reads; value stays the release model's number (the doses in level count on it, DB-8).
  const lines = bodyLines(entry);
  return {
    value: levelAt(doses, doseMg || 0, entry, now), unit: curveUnit(entry), entry,
    body: lines ? bodyLevel(lines, doses, doseMg || 0, entry, now, levelAt) : null, parent: lines ? lines.parent : null,
  };
}

// DB-3 (estimated amount in the body): a depot-only ester draws what is still at the injection site (~100 mg) — never on the
// axis of a body line (~0.1–1 mg), so it gets its own: picking one starts a new selection, as mg and IU do.
function curveAxisKind(entry) {
  const u = curveUnit(entry);
  const L = bodyLines(entry);
  return L && L.kind === 'depotOnly' ? u + ':depot' : u;
}

// DB-9: the body level of one line at moment T, from the same doses as the date estimate (levelOnDate).
function bodyOnDate(p, entry, doseMg, doses, T, now, winEnd, data) {
  const lines = bodyLines(entry);
  if (!lines) return null;
  const earliest = now - (CURVE_MAX_PAST_DAYS + 2) * DAY_MS;
  const list = T >= earliest && T <= winEnd ? doses : curvePlan(p, entry, Math.min(T, earliest), Math.max(T, now), now, data).doses;
  return bodyLevel(lines, list, doseMg, entry, T, levelAt);
}

// DB-9: one line's drawing in the body — the main line (the upper edge; the depot for a depot-only ester) sampled
// as lineSamples does, and the lower edge at the same moments where the line is a band. drawKind: 'band' | 'value'
// | 'ceiling' | 'depotOnly' (a per-dose F: a ceiling as soon as one dose has no label value). mainEntry/mainDoses
// (and loEntry/loDoses) are what a combined total and the date dots read.
function bodyLineSamples(lines, doses, doseMg, ctx, af = amountFraction) {
  const lists = bodyDoseLists(lines, doses, doseMg);
  const depotOnly = lines.kind === 'depotOnly';
  const mainEntry = depotOnly ? lines.depot : lines.hi;
  const mainDoses = depotOnly ? doses : lists.hi;
  const s = lineSamples(mainDoses, doseMg, mainEntry, ctx, af);
  const drawKind = lines.kind === 'perDose' ? perDoseDrawKind(lists) : lines.kind;
  let loPoints = null, loPre = null;
  if (drawKind === 'band') {
    const lo = sampleLevelsAt(lists.lo, doseMg, lines.lo, s.times, af);
    loPoints = lo.points; loPre = lo.pre;
  } else if (drawKind === 'value') {
    loPoints = s.points; loPre = s.pre;
  }
  return { ...s, drawKind, loPoints, loPre, mainEntry, mainDoses, loEntry: drawKind === 'band' ? lines.lo : mainEntry, loDoses: drawKind === 'band' ? lists.lo : mainDoses };
}

// A combined total of body lines (one substance): the upper edges summed point by point, the lower edges too
// while every member has one (a ceiling member leaves the total without a lower edge).
function bodyCombinedLine(members, ctx, af = amountFraction) {
  const hi = combinedLine(members.map((m) => ({ times: m.times, points: m.points, pre: m.pre, doses: m.mainDoses, doseMg: m.doseMg, entry: m.mainEntry })), ctx, af);
  const withLo = members.every((m) => m.loPoints);
  const lo = withLo ? combinedLine(members.map((m) => ({ times: m.times, points: m.loPoints, pre: m.loPre, doses: m.loDoses, doseMg: m.doseMg, entry: m.loEntry })), ctx, af) : null;
  const kinds = new Set(members.map((m) => m.drawKind));
  const drawKind = kinds.has('depotOnly') ? 'depotOnly' : kinds.has('ceiling') ? 'ceiling' : kinds.has('band') ? 'band' : 'value';
  return { ...hi, loPoints: lo ? lo.points : null, loPre: lo ? lo.pre : null, drawKind };
}

// PK-11 (AD-96 B copy, founder 2026-10-26): true once the protocol has at least one dose marked
// complete — a Taken row of its own (a blend component reads its source protocol), not deleted, with
// a readable time up to now (R9). Until then the curve and the Journey tile say "No doses logged yet".
function hasLoggedDose(p, logs, now = Date.now()) {
  const pid = sourceProtocolId(p);
  for (const l of logs || []) {
    if (!l || l.outcome !== 'Taken' || String(l.protocol_id) !== pid || l.sync_status === 'deleted' || l.deleted_at) continue;
    const t = stampMs(l.logged_at);
    if (Number.isFinite(t) && t <= now) return true;
  }
  return false;
}

// E-A (founder 2026-10-26): "from your logged doses" is written at the Now marker in two lines,
// broken at the word that best balances them (one word stays one line).
function nowLabelLines(text) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return words;
  let best = 1; let bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const diff = Math.abs(words.slice(0, i).join(' ').length - words.slice(i).join(' ').length);
    if (diff < bestDiff) { bestDiff = diff; best = i; }
  }
  return [words.slice(0, best).join(' '), words.slice(best).join(' ')];
}

// E-A label side (device check 2026-10-26): left of Now, right-aligned 6 px before the line, as in
// the approved picture; the text may run into the empty mg gutter (x ≥ 4). About 5.2 px a character
// at 10 pt (a safe upper bound for the system font). Right of the line only when even that is short.
function nowLabelPlacement(lines, nowX, plotLeft) {
  const w = Math.max(0, ...(lines || []).map((l) => l.length)) * 5.2;
  if (nowX - 6 - w >= 4) return { x: nowX - 6, anchor: 'end' };
  return { x: nowX + 6, anchor: 'start' };
}

// Curve chart vertical layout (device check 2026-12-18: the annotation touched the low lines). The Now annotation lives
// in a band of its own ABOVE the plot, never inside it: the plot keeps its height (baseH minus the top and bottom pads)
// and starts below the band, so no plotted line can reach the text. lines: how many text lines the annotation has.
const NOW_LABEL_LINE_H = 12;
const NOW_LABEL_PAD = 4;
function curveChartLayout(baseH, lines) {
  const n = Math.max(0, Math.floor(lines || 0));
  const band = n ? NOW_LABEL_PAD + n * NOW_LABEL_LINE_H : 0;
  const plotTop = 8 + band;
  const plotBottom = baseH + band - 10;
  return { chartHeight: baseH + band, band, plotTop, plotBottom, labelY0: NOW_LABEL_PAD + 9, lineH: NOW_LABEL_LINE_H };
}

// What the Curve screen opens on — the first compound the user left selected there (savedView,
// lib/curveView; founder 2026-10-02), else the first charted compound (a blend → its first
// component) — and its Est. level now: the Journey tile's number. data: { logs, history } — the Dose
// log rows and the protocols the Curve offers (active + ended, for a Restart's declared part, R12),
// read as the Curve screen reads them, so tile == screen.
function defaultCurveLevel(rawProtocols, now = Date.now(), t = identity, savedView = null, data = null) {
  const { active } = splitCurveProtocols(rawProtocols, t);
  const unitOf = (id) => { const p = active.find(x => x.id === id); return p ? curveAxisKind(curveEntryOf(p)) : null; };
  const first = tileProtocol({ saved: savedView, active, unitOf });
  if (!first) return null;
  const siblings = data && data.history ? splitCurveProtocols(curveHistoryProtocols(data.history, now), t).active : active;
  const lv = estimatedLevelNow(first, now, { logs: (data && data.logs) || [], siblings });
  if (!lv) return null;
  const doseU = doseInCurveUnit(parseDecimal(first.dose), first.dose_unit, lv.entry);
  return { protocol: first, ...lv, doseInUnit: doseU, display: displayScale(lv.unit, [doseU]), noLogs: !hasLoggedDose(first, (data && data.logs) || [], now) };
}

// The screen's number format: one decimal below 10, whole numbers above, in the app
// language ("3,5" in Portuguese, founder 2026-10-02).
// Council 2026-10-27: a compound dosed under 1 mg is shown in mcg (×1000) — the math stays in mg. All the
// selected doses (in the curve's unit) must be under 1 mg; IU and an empty list keep their unit.
function displayScale(unit, dosesInUnit) {
  const list = (dosesInUnit || []).filter((d) => d > 0);
  if (unit === 'mg' && list.length && list.every((d) => d < 1)) return { unit: 'mcg', factor: 1000 };
  return { unit: unit || 'mg', factor: 1 };
}

// Pharmacometrician 2026-11-01: one compound's number in its own unit when several are selected (the axis keeps
// the shared unit). doses = the doses of the compound, or of every member of a combined line.
// Council 2026-11-01: the unit followed the dose only, so a 2 mg dose decayed to 40 mcg read "< 0,1 mg": a
// number that would print "< 0,1" in mg prints in mcg instead ("40 mcg"; "< 0,1 mcg" only under 0.05 mcg).
function seriesLevelText(v, unit, doses, language = 'en') {
  const d = displayScale(unit, doses);
  const shown = v * d.factor;
  if (d.unit === 'mg' && shown > 0 && shown < 0.05) return { num: levelLabel(v * 1000, language), unit: 'mcg' };
  return { num: levelLabel(shown, language), unit: d.unit };
}

function levelLabel(v, language = 'en') {
  if (!isFinite(v) || v <= 0) return '0';
  // "< 0,1" (founder 2026-10-26): above zero but would print "0,0".
  if (v < 0.05) return '< ' + formatNumber(0.1, language, { digits: 1 });
  if (v < 10) return formatNumber(v, language, { digits: 1 });
  return String(Math.round(v)); // never grouped (as before)
}

// The curve's past window in days: 3 by default; a chosen date further back widens it to
// reach that date (capped), a date inside the 3 days or in the future leaves it at 3.
function curveWindowDays(readoutISO, todayISO) {
  if (!readoutISO || !todayISO || readoutISO >= todayISO) return CURVE_DEFAULT_PAST_DAYS;
  const back = Math.round((new Date(todayISO + 'T12:00:00') - new Date(readoutISO + 'T12:00:00')) / DAY_MS);
  if (!(back > CURVE_DEFAULT_PAST_DAYS)) return CURVE_DEFAULT_PAST_DAYS;
  return Math.min(CURVE_MAX_PAST_DAYS, back + 1);
}

// DV-158 (DL-35): the oldest date the curve's date wheel and bloodwork chips offer — the oldest one the
// window always reaches. The window starts CURVE_MAX_PAST_DAYS before Now at Now's time of day, so a
// date that far back is cut off after noon; one day later is inside at any hour (its estimate at noon).
function curveOldestReadoutISO(todayISO) {
  const d = new Date(todayISO + "T12:00:00");
  d.setDate(d.getDate() - (CURVE_MAX_PAST_DAYS - 1));
  return localISO(d);
}

// Journey redesign part 17 (prototype curveScreen): three grid lines — 0, half the peak,
// the peak — on an axis whose top is the peak × 1.12 (headroom, nothing clips).
// The half line is drawn at the value its label shows (half the peak, cut to the label's
// precision: 0.25 → 0.2 as the prototype shows), so a line never sits off its own number.
function curveTicks(max) {
  if (!(max > 0)) return { top: 1, ticks: [] };
  const half = max / 2;
  const step = half < 10 ? 0.1 : 1;
  const cut = Math.floor(half / step + 1e-9) * step;
  const mid = cut > 0 ? Math.round(cut * 10) / 10 : half;
  return { top: max * 1.12, ticks: [0, mid, max] };
}
// Axis numbers: one decimal below 10 ("0.0", "0.3"), whole numbers above; above zero but under 0.05
// reads "< 0.1" like levelLabel (council 2026-10-27: a grid line above zero never reads "0.0").
// A-193: when the axis's middle line (mid) is under 0.05, every line prints at its real value with
// the decimals the middle line needs (0.03 / 0.06), so two lines never share "< 0.1".
function axisLabel(v, language = 'en', mid = null) {
  if (!isFinite(v) || v <= 0) return formatNumber(0, language, { digits: 1 });
  if (isFinite(mid) && mid > 0 && mid < 0.05) {
    const digits = Math.min(6, Math.max(2, Math.ceil(-Math.log10(mid))));
    return formatNumber(v, language, { digits });
  }
  if (v < 0.05) return '< ' + formatNumber(0.1, language, { digits: 1 });
  return v < 10 ? formatNumber(v, language, { digits: 1 }) : String(Math.round(v));
}

// Simulator 2026-11-01: the tail of an old BPC-157 dose (t½ 15 min) left ~1e-59 mg in an hours window and the
// axis printed "0,000000" twice. A window whose peak is under a thousandth of the display unit holds nothing
// to draw (the axis could not write it; the readout says "< 0,1"): its max is 0, the empty-chart state, as
// with no dose. At the floor the axis still prints real, distinct numbers (A-193: 0,0005 / 0,0010).
// Pharmacometrician council 2026-11-01: the floor is judged per LINE, in the line's own display unit (lines:
// [{ max, factor }], factor = seriesLevelText's — displayScale of that line's own doses), never in the shared unit
// alone: in a mixed mg selection a BPC-157 line peaking at 0.5 mcg was blanked although it draws alone. The shared
// axis only needs a top its six decimals write as distinct numbers above zero (CURVE_AXIS_FLOOR: 0,000005 /
// 0,000010), so it never prints "0,000000". Without lines, the one-line rule (max in the shared unit).
const CURVE_DRAW_FLOOR = 0.001;
const CURVE_AXIS_FLOOR = 1e-5;
function curveDrawMax(max, factor = 1, lines = null) {
  if (!(Number.isFinite(max) && max * factor >= CURVE_AXIS_FLOOR)) return 0;
  const drawable = lines
    ? lines.some((l) => l && Number.isFinite(l.max) && l.max * (l.factor || 1) >= CURVE_DRAW_FLOOR)
    : max * factor >= CURVE_DRAW_FLOOR;
  return drawable ? max : 0;
}

// Part 19: the next n distinct days with a planned dose after `now` (local YYYY-MM-DD),
// across the given (charted) protocols — the "Estimate on a date" chips. AD-96 B: the plan (R7: a
// dose of today already logged leaves no dose planned today). data: as curvePlan.
function upcomingDoseDays(protocols, now = Date.now(), n = 3, horizonDays = 180, data = null) {
  const iso = (ts) => { const d = new Date(ts); return localISO(d); };
  const start = curveGridStart(now);
  const end = now + horizonDays * DAY_MS;
  const days = new Set();
  for (const p of protocols || []) {
    const entry = curveEntryOf(p);
    if (!entry) continue;
    for (const ts of curvePlan(p, entry, start, end, now, data).plan) if (ts > now) days.add(iso(ts));
  }
  return [...days].sort().slice(0, n);
}

// A-83: the protocols the Curve screen offers — the active ones first (so the default pick and a
// remembered view are unchanged), then the ENDED ones whose end lies inside the longest past
// window the screen can show (CURVE_MAX_PAST_DAYS), most recently ended first. An ended protocol
// draws its past from its schedule up to the end (lib/schedule stops there), so nothing is
// projected after it. Deleted protocols are never offered.
// A-30 (a): where the curve stops being drawn from logged-era schedule and starts being estimated
// from the start date — the latest moment a selected protocol was added, when its start date is
// earlier, it was not answered "different dose" (history_from) and it lies inside the window.
function estimatedBeforeMs(selected, windowStartMs) {
  let best = null;
  for (const p of selected || []) {
    if (!p || historyCut(p) || !p.start_date || !p.created_at) continue;
    const created = Date.parse(p.created_at);
    const start = new Date(p.start_date + 'T00:00:00').getTime();
    if (!Number.isFinite(created) || !Number.isFinite(start)) continue;
    const createdDay = new Date(created); createdDay.setHours(0, 0, 0, 0);
    if (start >= createdDay.getTime() || created <= windowStartMs) continue;
    if (best == null || created > best) best = created;
  }
  return best;
}

function curveHistoryProtocols(raw, now = Date.now()) {
  const list = (raw || []).filter((p) => p && !p.deleted_at && p.sync_status !== 'deleted');
  const live = list.filter((p) => !isEnded(p));
  const ended = list
    .filter((p) => isEnded(p) && endedAtMs(p) != null && endedAtMs(p) >= now - CURVE_MAX_PAST_DAYS * DAY_MS)
    .sort((a, b) => endedAtMs(b) - endedAtMs(a));
  return [...live, ...ended];
}

// DV-068: "Estimate on a date" reads today at this moment and any other date at its own local
// noon — never moved onto the 6 h grid (which sits 1 h off local noon after a clock change).
function readoutMoment(readoutISO, todayISOStr, now) {
  if (!readoutISO || readoutISO === todayISOStr) return now;
  const t = new Date(readoutISO + 'T12:00:00').getTime();
  return Number.isFinite(t) ? t : now;
}

// DV-068 (spec R4: drawing samples the exact instants): the dose instants ONE line is sampled at,
// besides the grid and Now. Each line uses only its own (review 2026-10-20: a shared list made
// every line pay for every other line's doses). None for a compound with a LONG modeled rise
// (entry.tmaxHours ≥ 36 h, the depot esters and weekly GLP-1s): its dose adds 0 at the instant and
// rises over days, so there is no jump to draw; a short rise still samples its doses. In a window
// over 30 days the instants are merged to the chart's pixel resolution: in each plot pixel the
// dose with the HIGHEST level is kept (one pixel shows one spike — its top). The numbers shown
// never come from the samples (levelAt), so they stay exact. Curve fix 3 (1.3.1) adds the bottom of
// each pixel (curveTroughInstants) and the fast falls (curveDecaySamples) — lineSamples.
const MERGE_AFTER_DAYS = 30;
const LONG_RISE_HOURS = 36;
// Founder 2026-11-01: BPC-157 / Pentadeca Arginate rise to a peak 3 min after the injection (He 2022). A rise this
// quick sits inside one plot pixel of any window over 30 days (a pixel is ≥ 2.25 h there), so in those windows its
// kept instant in each pixel is the PEAK with the highest level (dose + Tmax) instead of the dose instant, and the
// bottom of the rise is the pixel's dip (curveTroughInstants): the same samples per pixel as an instant peak, no
// extra one per dose (sampling every peak broke the budget: 4,618 samples a line on 365 + 90 days, budget 2,813).
const QUICK_RISE_HOURS = 0.1;
const isQuickRise = (entry) => !!entry && entry.tmaxHours > 0 && entry.tmaxHours < QUICK_RISE_HOURS;
// The level (per mg dosed) right after each of `at` (sorted dose instants), counting every dose —
// and, with { pre: true }, also the level just before each (the doses at that instant left out).
// One sampler for both shapes (lib/curveSampling; the model's own amountFraction carries the sums).
function levelsAtDoses(doses, entry, at, af, opts) {
  const s = sampleLevelsAt(doses, 1, entry, at, af);
  return opts && opts.pre ? { post: s.points, pre: s.pre } : s.points;
}
// The pixel column of moment d (the window end belongs to the last one).
function pixelOf(d, start, px, plotWidthPx) {
  return Math.min(Math.ceil(plotWidthPx) - 1, Math.floor((d - start) / px));
}
// Curve fix 3 (1.3.1): the bottom of each pixel column. Where one sample per pixel keeps only the
// highest dose (a window over 30 days), the LOWEST point of the column — the level just before
// one of its doses — could be left out, and the straight line then never reaches it (a TB-500
// 4-a-day dip drawn ~10 % of the top too high). So in those windows each pixel also samples the
// dose with the lowest level just before it, when that is not the kept one. A LONG rise has no
// dose instants (no jump: its dose adds 0 at the instant), but its line still turns at each dose
// — the dip sits AT the dose instant — so it samples the dose with the lowest level in each pixel,
// in every window (a weekly Semaglutide dip was drawn ~3.6 % of the top too high between the 6 h
// samples). At most one per pixel.
function curveTroughInstants(doses, entry, start, end, plotWidthPx, instants, af = amountFraction) {
  if (!entry || !(plotWidthPx > 0) || !(end > start)) return [];
  const longRise = entry.tmaxHours >= LONG_RISE_HOURS;
  if (!longRise && (end - start) / DAY_MS <= MERGE_AFTER_DAYS) return []; // every dose is a sample already
  const inWin = (doses || []).filter((d) => d >= start && d <= end).sort((a, b) => a - b);
  if (!inWin.length) return [];
  const px = (end - start) / plotWidthPx;
  const { pre } = levelsAtDoses(doses || [], entry, inWin, af, { pre: true });
  const kept = new Set(instants || []);
  const out = [];
  let bucket = null, best = -1;
  const flush = () => { if (best >= 0 && !kept.has(inWin[best])) out.push(inWin[best]); };
  inWin.forEach((d, i) => {
    // the level just BEFORE a dose that sits exactly on a column edge belongs to the column on its left
    const b = Math.max(0, pixelOf(d - 1, start, px, plotWidthPx));
    if (b !== bucket) { flush(); bucket = b; best = i; return; }
    if (pre[i] < pre[best]) best = i;
  });
  flush();
  return out;
}
function curveDoseInstants(doses, entry, start, end, plotWidthPx, af = amountFraction) {
  if (entry && entry.tmaxHours >= LONG_RISE_HOURS) return [];
  if ((end - start) / DAY_MS <= MERGE_AFTER_DAYS || !(plotWidthPx > 0)) return (doses || []).filter((d) => d >= start && d <= end).sort((a, b) => a - b);
  // A quick rise (QUICK_RISE_HOURS): its peaks, not its dose instants, compete for each pixel.
  const lead = isQuickRise(entry) ? entry.tmaxHours * HOUR_MS : 0;
  const inWin = (doses || []).map((d) => d + lead).filter((d) => d >= start && d <= end).sort((a, b) => a - b);
  const px = (end - start) / plotWidthPx;
  const lv = levelsAtDoses(doses || [], entry, inWin, af);
  const out = [];
  const outLv = [];
  let lastBucket = null;
  inWin.forEach((d, i) => {
    const b = pixelOf(d, start, px, plotWidthPx); // the end belongs to the last pixel
    if (b !== lastBucket) { out.push(d); outLv.push(lv[i]); lastBucket = b; return; }
    if (lv[i] > outLv[outLv.length - 1]) { out[out.length - 1] = d; outLv[outLv.length - 1] = lv[i]; }
  });
  return out;
}

// Curve fix 3 (1.3.1, founder-approved): the fast fall after each drawn dose. Between two samples
// the screen draws a straight line, and a first-order fall is a curve: from a BPC-157 spike (then
// modeled with a half-life of 30 min; 15 min since 2026-11-01) to the next 6 h grid sample the straight line
// showed ~80 % of the spike an hour later, where the level was ~25 % — the peak looked wide and flat. So after each dose instant the line is
// also sampled on the plot's own pixel columns while the level is still falling steeply: every m-th
// column edge, m = the most columns that fit in half a half-life (at least 1). Why that holds the
// drawn line within the tolerance (DRAW_TOLERANCE, 2 % of the chart's top, per pixel column):
//   - half a half-life or less between samples: a straight line over a first-order fall is at most
//     L·x²/8 off it (x = ln2/2 ≈ 0.35) ≈ 1.5 % of the level at the sample, never above the top;
//   - more than half a half-life per column (a fast compound on a wide window): a sample on every
//     column edge, so each column's drawn top and bottom ARE the exact ones (the fall is monotone);
//   - it stops 6.64 half-lives after the dose (the level is then ≤ 1 % of that dose's top: the
//     rest of the straight line is off by less than that), at the next drawn dose, or the window end.
// None when the 6 h grid alone is within the tolerance: its straight line over a change with
// half-time T is at most (ln2 · 6 h / T)² / 8 off, ≤ 2 % while 6 h ≤ 0.577 T. The time T that
// counts is the FASTEST change of the line: the half-life, or for a modeled rise the half-time
// of its rise, ln2/kr, when shorter (pharmacometrics review PK-1: Sustanon, t½ 7 d but a rise
// half-time of ~7.7 h, drew the top of its first hours as one 6 h chord, the peak ~3 % low with a
// dose on the 6 h grid). A long rise has no dose instants, so its own doses seed those samples.
// Bounded by the plot width: at most one sample per column edge per line.
const DRAW_TOLERANCE = 0.02;
const DECAY_SPAN_HALF_LIVES = Math.log2(100);
const GRID_ENOUGH = Math.sqrt(8 * DRAW_TOLERANCE) / Math.LN2; // ≈ 0.577: 6 h grid steps per half-time T
function curveDecaySamples(doses, instants, entry, start, end, plotPx, stepMs) {
  if (!entry || !(entry.hours > 0) || !(plotPx > 0) || !(end > start)) return [];
  const kr = entry.tmaxHours ? riseRate(entry.hours, entry.tmaxHours) : null; // 1/h, null = no rise
  // DB-8 (estimated amount in the body): a body line's own elimination, ln2/ke (entry.fastHours, lib/doseInBody), counts too —
  // HGH's body rises and falls with t½ 0.4 h, which the hours window would otherwise draw as chords.
  const halfMs = Math.min(entry.hours, kr ? Math.LN2 / kr : Infinity, entry.fastHours > 0 ? entry.fastHours : Infinity) * HOUR_MS;
  if (stepMs <= GRID_ENOUGH * halfMs) return [];
  // A long rise draws no jumps (no dose instants): its doses inside the window seed the samples.
  if (entry.tmaxHours >= LONG_RISE_HOURS) instants = (doses || []).filter((d) => d >= start && d <= end).sort((a, b) => a - b);
  const pxMs = (end - start) / plotPx;
  const m = Math.max(1, Math.floor(halfMs / 2 / pxMs));
  // How long to keep sampling: the density follows the fastest change (halfMs), the length the slowest — a
  // short rise's fall still runs at its half-life after the peak (council 2026-10-27).
  const shortRise = entry.tmaxHours > 0 && entry.tmaxHours < LONG_RISE_HOURS ? entry.tmaxHours * HOUR_MS : 0;
  const span = Math.max(halfMs, entry.hours * HOUR_MS) * DECAY_SPAN_HALF_LIVES + shortRise + pxMs;
  // The fall of the last dose before the window still runs into it.
  let before = null;
  for (const d of doses || []) if (d < start && (before == null || d > before)) before = d;
  const seeds = before != null && start - before < span ? [before, ...(instants || [])] : [...(instants || [])];
  const out = [];
  // Council 2026-10-27: a short modeled rise (label Tmax of hours) peaks between two samples — the peak
  // moment itself (dose + Tmax) is sampled, so each column's top is the exact one.
  // A quick rise past 30 days: the instants already are the kept peaks (curveDoseInstants).
  const peaksAreInstants = isQuickRise(entry) && (end - start) / DAY_MS > MERGE_AFTER_DAYS;
  if (entry.tmaxHours > 0 && entry.tmaxHours < LONG_RISE_HOURS && !peaksAreInstants) {
    // every dose's peak (not only the drawn instants: on a wide window several doses share a column)
    for (const d of doses || []) { const p = d + entry.tmaxHours * HOUR_MS; if (p >= start && p <= end) out.push(p); }
    // Council 2026-11-09 (Tmax from the labels): with doses close together the summed peak is not at
    // dose + Tmax, and a rise of hours is curved — every plot column from each dose to twice its Tmax is
    // sampled (liraglutide daily and HCG drew 2.2 % off between samples). At most one per column.
    for (const d of doses || []) {
      const to = Math.min(end, d + 2 * entry.tmaxHours * HOUR_MS);
      for (let c = Math.max(0, Math.floor((d - start) / pxMs) + 1); ; c++) { const b = start + c * pxMs; if (b > to) break; if (b >= start) out.push(b); }
    }
  }
  let lastCol = -1;
  for (let i = 0; i < seeds.length; i++) {
    const d = seeds[i];
    const stop = Math.min(end, d + span, i + 1 < seeds.length ? seeds[i + 1] : Infinity);
    let c = Math.max(lastCol + 1, Math.floor((d - start) / pxMs) + 1, 0);
    for (; c <= plotPx; c += m) {
      const b = start + c * pxMs;
      if (b >= stop) break;
      out.push(b);
      lastCol = c;
    }
  }
  return out;
}

// The sample moments: the 6 h grid, the given dose instants inside the window (each dose draws
// as a vertical jump at its own time), Now (the solid line ends on the Now dot at the number
// shown) and any extra moment (the date estimate, so its dot sits on the drawn line). Sorted,
// unique.
function curveSampleTimes(start, stepMs, nSteps, doseLists, now, extraTimes) {
  const end = start + nSteps * stepMs;
  const set = new Set();
  for (let i = 0; i <= nSteps; i++) set.add(start + i * stepMs);
  for (const list of doseLists || []) for (const d of list || []) if (d >= start && d <= end) set.add(d);
  for (const tm of [now, ...(extraTimes || [])]) if (Number.isFinite(tm) && tm >= start && tm <= end) set.add(tm);
  return [...set].sort((a, b) => a - b);
}

// One line's drawing: its own dose instants, its sample moments (x = position in 6 h steps) and
// the level at each (`pre` = just before a dose on the sample). ctx: { start, stepMs, nSteps,
// now, plotPx, extraTimes }.
function lineSamples(doses, doseMg, entry, ctx, af = amountFraction) {
  const { start, stepMs, nSteps, now, plotPx, extraTimes } = ctx;
  const end = start + nSteps * stepMs;
  const instants = curveDoseInstants(doses, entry, start, end, plotPx, af);
  const troughs = curveTroughInstants(doses, entry, start, end, plotPx, instants, af);
  const decay = curveDecaySamples(doses, instants, entry, start, end, plotPx, stepMs);
  const times = curveSampleTimes(start, stepMs, nSteps, [instants, troughs, decay], now, extraTimes);
  const xs = times.map((ts) => (ts - start) / stepMs);
  const { points, pre } = sampleLevelsAt(doses, doseMg, entry, times, af);
  return { instants, troughs, decay, times, xs, points, pre };
}

// A combined total (members of one substance), point by point (curve fix 3, 1.3.1): sampled at every
// moment any member is sampled at (each member's dose jumps, dips and fast falls); each member is
// computed only at the moments it lacks and its own samples are reused as they are — members
// sampled at the same moments are just added, no second pass.
function combinedLine(members, ctx, af = amountFraction) {
  const { start, stepMs } = ctx;
  const set = new Set();
  for (const m of members) for (const ts of m.times) set.add(ts);
  const times = [...set].sort((a, b) => a - b);
  const xs = times.map((ts) => (ts - start) / stepMs);
  const n = times.length;
  const points = new Array(n).fill(0), pre = new Array(n).fill(0);
  for (const m of members) {
    const own = new Map();
    m.times.forEach((ts, j) => own.set(ts, j));
    const missing = times.filter((ts) => !own.has(ts));
    const lv = missing.length ? sampleLevelsAt(m.doses, m.doseMg, m.entry, missing, af) : null;
    let k = 0;
    for (let i = 0; i < n; i++) {
      const j = own.get(times[i]);
      if (j != null) { points[i] += m.points[j]; pre[i] += m.pre[j]; } else { points[i] += lv.points[k]; pre[i] += lv.pre[k]; k++; }
    }
  }
  return { times, xs, points, pre };
}

// DV-072 C (AD-96 C; spec R1, R3, R9, R16): one tick per planned dose; hollow when the dose is in
// the logged era (from the protocol's creation − 1 h, the lib/declared grace), at or before now,
// and no Taken row covers it — Skipped, Missed, never answered, or due and still open. Rows are
// matched per local day as the reminders do (lib/notificationPlan handledSlotIndexes): a row
// within a minute of a slot first, then the rest in time order to the remaining slots in order.
// Deleted rows, other protocols' rows, rows dated after now and unparseable times count as
// nothing. A blend component reads its blend protocol's rows. The ticks only mark the slots; the
// level of the logged past is curvePlan's (AD-96 B, below): a hollow dose is not in it.
const DECLARED_GRACE_MS = HOUR_MS;
function sourceProtocolId(p) {
  return p && p.__blend ? String(p.id).split('__')[0] : String(p && p.id);
}
function localDayKey(ms) {
  const d = new Date(ms);
  return localISO(d);
}
function doseTicks(p, doses, logs, now) {
  const createdMs = p && p.created_at ? stampMs(p.created_at) : NaN;
  const cutoff = Number.isFinite(createdMs) ? createdMs - DECLARED_GRACE_MS : -Infinity;
  const pid = sourceProtocolId(p);
  const rowsByDay = new Map();
  for (const l of logs || []) {
    if (!l || String(l.protocol_id) !== pid || l.sync_status === 'deleted' || l.deleted_at) continue;
    const t = stampMs(l.logged_at);
    if (!Number.isFinite(t) || t > now) continue;
    const k = localDayKey(t);
    if (!rowsByDay.has(k)) rowsByDay.set(k, []);
    rowsByDay.get(k).push({ t, taken: l.outcome === 'Taken', id: l.id || 0 });
  }
  // Planned doses are tracked by their position in `doses` (never by timestamp: two at one instant
  // are two slots).
  const list = doses || [];
  const slotsByDay = new Map();
  list.forEach((ts, idx) => {
    if (ts > now || ts < cutoff) return;
    const k = localDayKey(ts);
    if (!slotsByDay.has(k)) slotsByDay.set(k, []);
    slotsByDay.get(k).push(idx);
  });
  const takenIdx = new Set();
  for (const [k, idxs] of slotsByDay) {
    const rows = (rowsByDay.get(k) || []).sort((a, b) => a.t - b.t || a.id - b.id);
    const sorted = [...idxs].sort((a, b) => list[a] - list[b] || a - b);
    const byPos = new Map();
    const used = new Set();
    sorted.forEach((di, i) => {
      const hit = rows.find((r) => !used.has(r) && Math.abs(r.t - list[di]) < 60 * 1000);
      if (hit) { used.add(hit); byPos.set(i, hit); }
    });
    const rest = rows.filter((r) => !used.has(r));
    sorted.forEach((di, i) => {
      if (byPos.has(i)) return;
      const r = rest.shift();
      if (r) byPos.set(i, r);
    });
    for (const [i, r] of byPos) if (r.taken) takenIdx.add(sorted[i]);
  }
  return list.map((ts, idx) => ({ ts, hollow: ts <= now && ts >= cutoff && !takenIdx.has(idx) }));
}

// ── AD-96 B (1.3.2, docs/specs/curve-logged-doses.md R1–R16): the PAST from the doses the person
// logged, the FUTURE from the plan ─────────────────────────────────────────────────────────────────
// One protocol's dose instants for the level and the drawing, from (protocols, logs, now) only (R8):
//   declared — before C = created_at − 1 h (the lib/declared grace), the protocol's own schedule: the
//              A-30 part estimated from the start date. Only when the start date is before the creation
//              day and the history was not answered "different dose" (history_from: nothing before C).
//              Never over an earlier logged-era Taken row of another protocol of the same compound that
//              had ended at or before C (an earlier run, R12); a sibling running at the same time is a
//              second dose stream and cuts nothing (PK review 3). On the creation day, declared slots plus the rows that
//              closed that day after C never exceed the day's expected count (R2).
//   taken    — from C to now: every Taken row of THIS protocol (a blend component: its blend's rows), at
//              its exact logged_at (R4, no snap). Taken rows before C add nothing (the schedule covers
//              that time, R2); Skipped / Missed / deleted rows add nothing (R3); rows after now and
//              unparseable times are left out, never thrown on (R9); SQLite "YYYY-MM-DD HH:MM:SS" is UTC.
//   plan     — after now: the protocol's own slot times (R5, scheduledDoses); for TODAY only the slots
//              no row has closed yet — max(0, expected − today's Taken / Skipped / Missed rows), matched
//              to the slots as the reminders and the ticks match them (R7), so an early dose or a zone
//              change never plans a second one. A slot already due with no row yet (open) is not in the
//              level now; it is projected as a dose placed at now (R6: OPEN_AT_NOW_MS after it, so the
//              level AT now never includes it), and drops out once a row closes it — at most one a day, however
//              many are due (R6 amendment 2026-10-26, PK review). No plan after an end
//              (the schedule stops there, R12).
//   planned  — the schedule's slots the ticks are drawn for (declared, logged era, future); a slot
//              before C that is not declared was never planned in the app (a creation-day floor slot
//              with a start today) — no tick, no dose; on the creation day itself it is an open slot
//              (R6, PK review 5).
// The amount of each dose (AD-95 B, R10): a Taken row weighs the dose it was taken at (dose_amount,
// curveWeight); a declared or planned dose weighs the dose in force at its time (dose_history,
// doseInEffect), each relative to the current dose. data: { logs: Dose log rows (any protocol), siblings: the charted protocols
// (blends expanded), for R12 }.
const OPEN_AT_NOW_MS = 1;
// DV-243: a slot answered "no dose" (lib/noDose) closes like the Missed row it was — no dose drawn.
const CLOSING = { Taken: true, Skipped: true, Missed: true, NoDose: true };
const PLAN_CACHE = new WeakMap(); // frozen schedule list → the last frozen result for it
// PK review 6: the cached result is reused only when every list is equal, element by element (a 32-bit
// hash of the lists let two different inputs share one result).
function sameTimes(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
function rowsOf(pid, logs, now) {
  const out = [];
  for (const l of logs || []) {
    if (!l || String(l.protocol_id) !== pid || l.sync_status === 'deleted' || l.deleted_at) continue;
    const t = stampMs(l.logged_at);
    if (!Number.isFinite(t) || t > now) continue;
    // s: the slot the row was marked for (slot_at, kept by "Alterar horário"); it decides the era (logged or
    // estimated), t decides where the dose is drawn (founder 2026-10-27).
    const s = l.slot_at ? stampMs(l.slot_at) : t;
    out.push({ t, s: Number.isFinite(s) ? s : t, outcome: l.outcome, id: l.id || 0, amount: l.dose_amount, unit: l.dose_unit });
  }
  return out.sort((a, b) => a.t - b.t || a.id - b.id);
}
function localMidnight(ms) { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); }
// Rows closing slots by number, the doseTicks matching (a row within a minute of a slot first, then the
// rest in time order to the remaining slots in order): for each slot (sorted instants) the row that
// closes it, or null.
function matchSlots(slots, rows) {
  const used = new Set();
  const by = slots.map(() => null);
  slots.forEach((s, i) => {
    const hit = rows.find((r) => !used.has(r) && Math.abs(r.t - s) < 60 * 1000);
    if (hit) { used.add(hit); by[i] = hit; }
  });
  const rest = rows.filter((r) => !used.has(r));
  slots.forEach((s, i) => { if (!by[i] && rest.length) by[i] = rest.shift(); });
  return by;
}
// The slots no row closes.
function openSlots(slots, rows) {
  const by = matchSlots(slots, rows);
  return slots.filter((s, i) => !by[i]);
}
function curvePlan(p, entry, start, end, now, data) {
  const logs = (data && data.logs) || [];
  const sched = scheduledDoses(p, entry, start, end, now);
  const createdMs = p && p.created_at ? stampMs(p.created_at) : NaN;
  // A created_at after now (a phone clock that was behind) never moves the boundary into the future.
  const C = Number.isFinite(createdMs) ? Math.min(createdMs - DECLARED_GRACE_MS, now) : -Infinity;
  const pid = sourceProtocolId(p);
  const rows = rowsOf(pid, logs, now);
  const startMs = p && p.start_date ? new Date(p.start_date + 'T00:00:00').getTime() : NaN;
  const hasDeclared = !historyCut(p) && Number.isFinite(createdMs) && Number.isFinite(startMs) && startMs < localMidnight(createdMs);
  let historyFloor = -Infinity;
  if (p.history_from) {
    const hf = new Date(String(p.history_from).slice(0, 10) + 'T00:00:00').getTime();
    if (Number.isFinite(hf)) historyFloor = hf;
  }
  // R12: the latest logged-era Taken row of another protocol of the same compound, before C.
  let overlapUntil = -Infinity;
  if (hasDeclared) {
    const name = matchName(p);
    for (const q of (data && data.siblings) || []) {
      if (!q || sourceProtocolId(q) === pid || matchName(q) !== name) continue;
      // PK review 3: only an EARLIER run — one that had ended at or before C. A sibling running at the
      // same time (split weekly doses, "Mon" + a new "Thu" with a past start) is a second dose stream, not
      // the same doses: cutting there left the combined total ~50 % low. (A Restart sets its start date
      // to today, lib/protocolEnd restartAsNew, so it has no estimated past to cut.)
      const qEnd = endedAtMs(q);
      if (qEnd == null || qEnd > C) continue;
      const qc = q.created_at ? stampMs(q.created_at) : NaN;
      const qC = Number.isFinite(qc) ? qc - DECLARED_GRACE_MS : -Infinity;
      for (const r of rowsOf(sourceProtocolId(q), logs, now)) {
        if (r.outcome === 'Taken' && r.t >= qC && r.t < C && r.t > overlapUntil) overlapUntil = r.t;
      }
    }
  }
  let declared = [];
  const logged = [];
  const todayKey = localDayKey(now);
  const today = [];
  const createdKey = Number.isFinite(createdMs) ? localDayKey(createdMs) : null;
  for (const ts of sched) {
    if (ts < C) {
      // PK review 5 (R6): the creation day's catch-up slot (the expectedDosesOn floor: a protocol added at
      // 14:00 with its 08:00 slot passed and no estimated part) is due on Today — today it is an open slot
      // like any other, projected at now until a row closes it. It is not a planned tick (the protocol
      // did not exist at 08:00).
      if (!hasDeclared) {
        if (createdKey === todayKey && localDayKey(ts) === todayKey && ts >= historyFloor) today.push(ts);
        continue;
      }
      if (ts <= overlapUntil) continue;
      declared.push(ts);
      continue;
    }
    logged.push(ts);
    if (localDayKey(ts) === todayKey) today.push(ts);
  }
  // PK review 4 (R3): a Skipped / Missed row dated before C answers its estimated day's slot the way a
  // logged-era row answers a slot (the same per-day matching) — that slot adds no dose and gets no tick.
  // A Taken row there keeps the slot (counted once, as the schedule's dose, R2).
  // Council 2026-10-27: a logged dose whose time was moved into the estimated past (slot after C, time before)
  // answers that day's slot too — it counts as itself (era), so the estimate of that day goes (never twice).
  const before = rows.filter((r) => (r.s < C || r.t < C) && CLOSING[r.outcome]);
  if (declared.length && before.length) {
    const rowsByDay = new Map();
    for (const r of before) {
      const k = localDayKey(r.t);
      if (!rowsByDay.has(k)) rowsByDay.set(k, []);
      rowsByDay.get(k).push(r);
    }
    const slotsByDay = new Map();
    for (const ts of declared) {
      const k = localDayKey(ts);
      if (!slotsByDay.has(k)) slotsByDay.set(k, []);
      slotsByDay.get(k).push(ts);
    }
    const kept = [];
    for (const [k, slots] of slotsByDay) {
      const by = matchSlots(slots, rowsByDay.get(k) || []);
      slots.forEach((ts, i) => { if (!by[i] || (by[i].outcome === 'Taken' && by[i].s < C)) kept.push(ts); });
    }
    declared = kept.sort((a, b) => a - b);
  }
  const planned = [...declared, ...logged];
  // Logged-era rows (from C; with history_from, nothing before it either). AD-95 review 2: with no
  // estimated part, a Taken row the person dated before C (Alterar horário: "added tonight, injected
  // this morning") still counts — nothing else covers that time. Never before history_from (PK-9).
  // A dose whose time was corrected to before C keeps its era by its slot (slot_at, founder 2026-10-27).
  const era = rows.filter((r) => (r.s >= C && r.t >= historyFloor) || (!hasDeclared && r.outcome === 'Taken' && r.t >= historyFloor));
  const taken = era.filter((r) => r.outcome === 'Taken').map((r) => r.t);
  let closingToday = era.filter((r) => CLOSING[r.outcome] && localDayKey(r.t) === todayKey);
  // R2: on the creation day, the declared slots plus the rows that closed it after C ≤ its expected count.
  if (declared.length && Number.isFinite(createdMs)) {
    const cKey = localDayKey(createdMs);
    const onDay = declared.filter((ts) => localDayKey(ts) === cKey);
    if (onDay.length) {
      const closing = era.filter((r) => CLOSING[r.outcome] && localDayKey(r.t) === cKey);
      const expected = expectedDosesOn(p, new Date(createdMs));
      const drop = onDay.length - Math.max(0, Math.min(onDay.length, expected - closing.length));
      // The rows answer the earliest slots: the latest ones stay declared (counted per slot — two at one
      // instant are two).
      let toDrop = drop;
      for (let i = 0; i < declared.length && toDrop > 0;) {
        if (localDayKey(declared[i]) === cKey) { declared.splice(i, 1); toDrop--; } else i++;
      }
      // The rows that answered those declared slots (one each, earliest first) close nothing else today.
      if (cKey === todayKey) closingToday = closingToday.slice(drop);
    }
  }
  const left = openSlots(today, closingToday);
  // R6 amendment 2026-10-26 (PK review, needs the founder's signature): at most ONE open slot a day is
  // projected (the latest due one) — several at one instant drew a spike at Now that read like "take the
  // missed doses together now". The earlier open slots add nothing until a row closes them.
  // R12 (PK review 2): an ended protocol projects nothing after its end — an open slot of the end day is
  // never placed at a now after ended_at.
  const endMs = endedAtMs(p);
  const ended = endMs != null && now > endMs;
  const open = !ended && left.some((ts) => ts <= now) ? [now + OPEN_AT_NOW_MS] : [];
  // After now: every later day as scheduled; today only the slots left open (two doses at one instant
  // are two slots, so they are counted, never matched by timestamp).
  const want = new Map();
  for (const ts of left) if (ts > now) want.set(ts, (want.get(ts) || 0) + 1);
  const planList = [];
  for (const ts of sched) {
    if (ts <= now) continue;
    if (localDayKey(ts) !== todayKey) { planList.push(ts); continue; }
    const n = want.get(ts) || 0;
    if (n > 0) { planList.push(ts); want.set(ts, n - 1); }
  }
  const lookFrom = Math.min(now - curveLookbackDays(entry) * DAY_MS, start - curveHistoryDays(entry) * DAY_MS);
  const takenRows = era.filter((r) => r.outcome === 'Taken' && r.t >= lookFrom && r.t <= end);
  const takenIn = takenRows.map((r) => r.t);
  // AD-95 B (founder 2026-10-26): each dose counts at its own amount — a Taken row at the dose it was
  // taken at (dose_amount; a row without one, the dose in force at its time), the estimated part before
  // the protocol was added at the dose in force then, the plan at the current dose. Weight = amount ÷
  // the current dose (the line is drawn at the current dose).
  const wAt = (ts) => { const d = doseInEffect(p, ts); return d ? curveWeight(p, entry, d.dose, d.unit) : 1; };
  const pairs = [
    ...declared.map((ts) => [ts, wAt(ts)]),
    ...takenRows.map((r) => [r.t, r.amount != null && r.amount !== '' ? curveWeight(p, entry, r.amount, r.unit) : wAt(r.t)]),
    ...open.filter((t) => t <= end).map((ts) => [ts, 1]),
    ...planList.filter((t) => t <= end).map((ts) => [ts, 1]),
  ].filter((x) => x[1] !== 0).sort((a, b) => a[0] - b[0]); // weight 0: an unconvertible unit, dropped (lib/doseStamp curveWeight)
  const doses = pairs.map((x) => x[0]);
  const weights = pairs.some((x) => x[1] !== 1) ? pairs.map((x) => x[1]) : null;
  // ENG-1: the same doses come back as the same frozen list, so lib/curveSampling keeps its carried sums.
  const hit = PLAN_CACHE.get(sched);
  if (hit && hit.open === open.length && sameTimes(hit.doses, doses) && sameTimes(hit.planned, planned)
    && sameTimes(hit.doses.w || [], weights || [])
    && sameTimes(hit.declared, declared) && sameTimes(hit.taken, takenIn) && sameTimes(hit.plan, planList)) return hit;
  if (weights) Object.defineProperty(doses, 'w', { value: Object.freeze(weights), enumerable: false });
  const value = Object.freeze({
    doses: Object.freeze(doses), planned: Object.freeze(planned), declared: Object.freeze(declared),
    taken: Object.freeze(takenIn), open: open.length, plan: Object.freeze(planList),
  });
  PLAN_CACHE.set(sched, value);
  return value;
}

module.exports = {
  seriesName, compoundName, curveLabels,
  displayScale, seriesLevelText, curveDrawMax, CURVE_DRAW_FLOOR, CURVE_AXIS_FLOOR,
  readoutMoment, curveDoseInstants, curveSampleTimes, lineSamples, combinedLine, LONG_RISE_HOURS, QUICK_RISE_HOURS, doseTicks,
  curveDecaySamples, curveTroughInstants, DRAW_TOLERANCE, curveLookbackDays, curveHistoryDays, levelOnDate, LOOKBACK_CAP_DAYS, CURVE_LOG_LOOKBACK_DAYS,
  curveHistoryProtocols, estimatedBeforeMs, curvePlan, OPEN_AT_NOW_MS,
  CURVE_DEFAULT_PAST_DAYS, CURVE_MAX_PAST_DAYS, curveWindowDays, curveOldestReadoutISO, curveTicks, axisLabel, upcomingDoseDays,
  PAST_DAYS, STEP_HOURS, DEFAULT_SLOT, BLEND_COLORS,
  matchName, curveEntryOf, splitCurveProtocols, curveGridStart, scheduledDoses, levelAt, dosesInLevel,
  estimatedLevelNow, defaultCurveLevel, curveAxisKind, bodyOnDate, bodyLineSamples, bodyCombinedLine, levelLabel, hasLoggedDose, nowLabelLines, nowLabelPlacement, curveChartLayout,
};
