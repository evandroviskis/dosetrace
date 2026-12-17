'use strict';
// Nivel estimado for the widget (WG-18..20; coordinator decision 2026-12-15: no picker). The widget follows the
// person's LAST SELECTION on the in-app Dose accumulation curve (lib/curveViewStore, read, never written or reset):
// the same compounds, in the same order, with the same numbers (lib/serumModel estimatedLevelNow, the function the
// Curve screen and the Journey tile use), at most what fits. An insulin has no curve (lib/serumModel curveEntryOf).
// Pure CommonJS; the data is read by the caller (lib/widgetBridge).
const S = require('./serumModel');
const { rememberedIds } = require('./curveView');
const { doseInCurveUnit } = require('./halfLives');
const { parseDecimal } = require('./doseMath');
const { isInsulinProtocol } = require('./insulinFlag');
const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

// The saved selection as protocols with a curve, in the saved order. Empty when nothing is saved, or none of the
// saved compounds is charted any more (the widget is then neutral, never a default compound picked for the person).
// saved: the curve's stored view ({ selectedIds, ... } or null); historyProtocols: the curve's own list (active +
// ended runs, as JourneyScreen reads it).
function levelSelection({ saved, historyProtocols, now = Date.now() }) {
  if (!saved || !Array.isArray(saved.selectedIds) || !saved.selectedIds.length) return [];
  const { active } = S.splitCurveProtocols(S.curveHistoryProtocols(historyProtocols, now));
  const unitOf = (id) => { const p = active.find((x) => x.id === id); return p ? S.curveAxisKind(S.curveEntryOf(p)) : null; };
  const ids = rememberedIds(saved, active, unitOf);
  return ids.map((id) => active.find((p) => p.id === id)).filter((p) => p && !isInsulinProtocol(p) && S.curveEntryOf(p));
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
// the line is pure decay and the "now" dot, interpolated off the line, sits on the printed value at every moment.
function makeLevelCalc({ anchor = Date.now(), logs = [], historyProtocols = [], language = 'en', points = 40 } = {}) {
  const siblings = S.splitCurveProtocols(S.curveHistoryProtocols(historyProtocols, anchor)).active;
  const data = { logs, siblings };
  const curves = new Map();
  const curveOf = (p, lv) => {
    if (curves.has(p.id)) return curves.get(p.id);
    let out = null;
    try {
      const { start, end } = levelWindow(lv.entry, anchor);
      const doseMg = doseInCurveUnit(parseDecimal(p.dose), p.dose_unit, lv.entry) || 0;
      const doses = S.curvePlan(p, lv.entry, start, anchor, anchor, data).doses;
      const factor = S.displayScale(lv.unit, [doseMg]).factor;
      const curve = [];
      for (let i = 0; i < points; i++) {
        const v = S.levelAt(doses, doseMg, lv.entry, start + ((end - start) * i) / (points - 1)) * factor;
        curve.push(Math.round(v * 1000) / 1000);
      }
      out = { curve, start, end };
    } catch { out = null; }
    curves.set(p.id, out);
    return out;
  };
  return (p, T) => {
    const lv = S.estimatedLevelNow(p, T, data);
    if (!lv) return null;
    const doseU = doseInCurveUnit(parseDecimal(p.dose), p.dose_unit, lv.entry);
    const txt = S.seriesLevelText(lv.value, lv.unit, [doseU], language);
    const c = curveOf(p, lv);
    if (!c) return null;
    return { value: `≈ ${txt.num}`, unit: txt.unit, curve: c.curve, nowX: Math.max(0, Math.min(1, (T - c.start) / (c.end - c.start))) };
  };
}

module.exports = { levelSelection, makeLevelCalc, levelWindow };
