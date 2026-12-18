'use strict';
// Estimated amount now for the widget (WG-18..20; coordinator decision 2026-12-15: no picker). The widget follows the
// person's LAST SELECTION on the in-app Dose accumulation curve (lib/curveViewStore, read, never written or reset):
// the same compounds, in the same order, with the same numbers (lib/serumModel estimatedLevelNow, the function the
// Curve screen and the Journey tile use), at most what fits. An insulin has no curve (lib/serumModel curveEntryOf).
// Pure CommonJS; the data is read by the caller (lib/widgetBridge).
const S = require('./serumModel');
const { restoreCurveView } = require('./curveView');
const { doseInCurveUnit } = require('./halfLives');
const { parseDecimal } = require('./doseMath');
const { isInsulinProtocol } = require('./insulinFlag');
const D = require('./doseInBody');
const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
// A bin's own peak replaces the point sample only when the point misses it by more than 5 % (a spike the chord skips) on
// the 7-day window of the slow compounds (t1/2 >= 12 h); there the gap is at most that, and the line stays the plain
// point samples.
const PEAK_GAIN = 1.05;
const BIN_SAMPLE_MS = 3 * 60 * 1000;

// The selection the curve screen would show right now, as protocols with a curve, in that order. It is the curve's OWN
// function (lib/curveView restoreCurveView, the one SerumCurveScreen opens with): the saved selection when a compound
// of it is still charted, otherwise the screen's default (the first charted compound), so a person who opens the curve
// and never touches the chooser sees the same compound in the widget. Empty only when no protocol has a curve at all
// (none, insulin-only, no dose / no data); the widget is then neutral.
// saved: the curve's stored view ({ selectedIds, ... } or null); historyProtocols: the curve's own list (active +
// ended runs, as JourneyScreen reads it).
function levelSelection({ saved, historyProtocols, now = Date.now() }) {
  const { active } = S.splitCurveProtocols(S.curveHistoryProtocols(historyProtocols, now));
  const unitOf = (id) => { const p = active.find((x) => x.id === id); return p ? S.curveAxisKind(S.curveEntryOf(p)) : null; };
  const { selectedIds } = restoreCurveView({ saved, active, unitOf });
  return selectedIds.map((id) => active.find((p) => p.id === id)).filter((p) => p && !isInsulinProtocol(p) && S.curveEntryOf(p));
}

// The sparkline's window, per compound (pharmacometrics review of 1.3.3). The native renderers assume 40 UNIFORM
// points, so the window is scaled to the compound instead: a daily dose of a short half-life is a spike, and a
// straight line over points 4.3 h apart (the old 7-day window) skips it. The fastest change of the line counts, as in
// lib/serumModel curveDecaySamples (the half-life, or a body line's own elimination, entry.fastHours):
//   under 6 h  (the app's own hours window, lib/curveWindow SHORT_HOURS): 12 h back, 48 h ahead (points 1.5 h apart);
//   under 12 h: 24 h back, 48 h ahead (1.8 h apart);
//   otherwise: 3 days back, 4 days ahead (4.3 h apart, enough from t1/2 ~7.5 h: step <= 0.577 t1/2 keeps the chord within 2 %).
// The forward end is the widget's 48 h horizon (lib/widgetData LEVEL_HORIZON_HOURS), so "now" at every entry stays
// inside the line and never sticks to its right edge.
function levelWindow(entry, anchor) {
  const fastest = entry && entry.hours > 0 ? Math.min(entry.hours, entry.fastHours > 0 ? entry.fastHours : Infinity) : Infinity;
  if (fastest < 6) return { start: anchor - 12 * HOUR, end: anchor + 48 * HOUR };
  if (fastest < 12) return { start: anchor - 24 * HOUR, end: anchor + 48 * HOUR };
  return { start: anchor - 3 * DAY, end: anchor + 4 * DAY };
}

// A calculator for the builder: calc(p, T) -> { value: '≈ 62', unit: 'mg', curve: [..], nowX } | null.
// The sparkline is sampled once per protocol over levelWindow around `anchor` and reused for every later moment (only
// the value and the position of "now" change). It is built from the SAME doses as the number (estimatedLevelNow: the
// logged past and the declared part, curvePlan up to the anchor, no planned and no unlogged dose), so after the anchor
// the line is pure decay and the "now" dot, interpolated off the line (both renderers: Android WidgetPaint.kt and iOS Views.swift Sparkline, at the
// exact fractional position, never snapped to a sample), sits on the printed value at every moment.
function makeLevelCalc({ anchor = Date.now(), logs = [], historyProtocols = [], language = 'en', points = 40, t = (k) => k } = {}) {
  const siblings = S.splitCurveProtocols(S.curveHistoryProtocols(historyProtocols, anchor)).active;
  const data = { logs, siblings };
  const curves = new Map();
  // One line over a window for one or more protocols of the same unit: the level at each moment is the SUM of the
  // members' levels (a combined total, as the Curve screen adds them point by point); one member is the plain line.
  const curveOf = (members, lvs, win) => {
    const key = members.map((p) => p.id).join('+');
    if (curves.has(key)) return curves.get(key);
    let out = null;
    try {
      const { start, end } = win;
      const parts = members.map((p, i) => {
        const doseMg = doseInCurveUnit(parseDecimal(p.dose), p.dose_unit, lvs[i].entry) || 0;
        return { doseMg, entry: lvs[i].entry, lines: D.bodyLines(lvs[i].entry), doses: S.curvePlan(p, lvs[i].entry, start, anchor, anchor, data).doses };
      });
      // The line is the one the curve screen draws: the amount in the body, its upper edge (DB-9), summed over the members.
      const at = (u) => parts.reduce((sum, x) => sum + (x.lines ? (D.bodyLevel(x.lines, x.doses, x.doseMg, x.entry, u, S.levelAt).hi || 0) : S.levelAt(x.doses, x.doseMg, x.entry, u)), 0);
      const allDoses = parts.flatMap((x) => x.doses);
      const curve = [];
      // Past part (every point before the anchor; its bin is cut at the anchor): the MAXIMUM level inside the bin when it has a peak of its own, so a short half-life's
      // spike is not chorded (Ipamorelin t1/2 2 h: the tallest of 40 points reached 127 of a true peak of 200).
      // From the anchor on: plain point samples, so the "now" dot keeps sitting on the printed value.
      const step = (end - start) / (points - 1);
      const gain = end - start <= 3 * DAY ? 1 : PEAK_GAIN; // short windows (t1/2 < 12 h): every peak counts
      for (let i = 0; i < points; i++) {
        const t = start + step * i;
        let v = at(t);
        if (t < anchor) {
          const lo = Math.max(start, t - step / 2); const hi = Math.min(t + step / 2, anchor);
          const xs = [];
          for (let u = lo; u <= hi; u += BIN_SAMPLE_MS) xs.push(u);
          xs.push(hi);
          let dosed = false;
          for (const d of allDoses) if (d >= lo && d <= hi) { xs.push(d); dosed = true; }
          xs.sort((x, y) => x - y);
          const lv = xs.map(at);
          const top = Math.max(...lv);
          // Only a bin with a dose in it, or a peak INSIDE it (absorption), counts; on a monotone stretch the bin's edge value would shift the line (a
          // decay would sit above its own point sample), so the plain point sample stays.
          if ((dosed || (top > lv[0] && top > lv[lv.length - 1])) && top > v * gain) v = top;
        }
        curve.push(v);
      }
      const factor = D.displayOf(lvs[0].unit, parts.map((x) => x.doseMg), Math.max(...curve)).factor;
      out = { curve: curve.map((v) => Math.round(v * factor * 1000) / 1000), start, end };
    } catch { out = null; }
    curves.set(key, out);
    return out;
  };
  // members: protocols of ONE substance (the Curve screen's combined total). null when a member has no level or the
  // units differ (the caller then shows the members one by one).
  const total = (members, T) => {
    const lvs = members.map((p) => S.estimatedLevelNow(p, T, data));
    if (lvs.some((x) => !x) || lvs.some((x) => x.unit !== lvs[0].unit)) return null;
    const doseUs = members.map((p, i) => doseInCurveUnit(parseDecimal(p.dose), p.dose_unit, lvs[i].entry));
    // DB-9: what the app shows for the level is the amount in the body (a band, a ceiling or one number); an ester with no
    // studied body part (depot only) has no number, so no row. Without body lines the release number is the only one.
    let shown;
    if (lvs.every((x) => x.body)) {
      const lvl = D.addBodyLevels(lvs.map((x) => x.body));
      if (!lvl || lvl.kind === 'depotOnly') return null;
      const bp = D.bodyLevelParts(lvl, { t, language, unit: lvs[0].unit, parent: lvs[0].parent, doses: doseUs });
      if (!bp || bp.note) return null;
      const du = D.displayOf(lvs[0].unit, doseUs, lvl.hi).unit;
      // The substance the amount is of, the words the curve puts after the unit ("mg de testosterona", D.bodyUnit): the widget
      // shows them under the value when the name is on (the approved picture), and only the bare unit when discreet.
      const of = lvs[0].parent ? t(`body_parent_${lvs[0].parent}`) : null;
      shown = { num: bp.pre || lvl.kind === 'band' ? [bp.pre, bp.num].filter(Boolean).join(' ') : `≈ ${bp.num}`, unit: du, of: D.bodyUnit(du, lvs[0].parent, t, language) !== du ? of : null };
    } else {
      const txt = S.seriesLevelText(lvs.reduce((sum, x) => sum + x.value, 0), lvs[0].unit, doseUs, language);
      shown = { num: `≈ ${txt.num}`, unit: txt.unit };
    }
    const wins = lvs.map((x) => levelWindow(x.entry, anchor));
    const win = wins.reduce((m, w) => (w.end - w.start < m.end - m.start ? w : m));
    const c = curveOf(members, lvs, win);
    if (!c) return null;
    return { value: shown.num, unit: shown.unit, of: shown.of || null, curve: c.curve, nowX: Math.max(0, Math.min(1, (T - c.start) / (c.end - c.start))) };
  };
  const calc = (p, T) => total([p], T);
  calc.total = total;
  return calc;
}

// The curve's Combined toggle as saved (on when nothing is saved, as the Curve screen opens).
function levelCombined(saved) { return !(saved && saved.showCombined === false); }

module.exports = { levelCombined, levelSelection, makeLevelCalc, levelWindow };
