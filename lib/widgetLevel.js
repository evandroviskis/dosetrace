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
const DAY = 24 * 3600 * 1000;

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

// A calculator for the builder: calc(p, T) -> { value: '≈ 62', unit: 'mg', curve: [..], nowX } | null.
// The sparkline is sampled once per protocol over [3 days back, 4 days ahead] around `anchor` and reused for every
// later moment (only the value and the position of "now" change).
function makeLevelCalc({ anchor = Date.now(), logs = [], historyProtocols = [], language = 'en', points = 40 } = {}) {
  const siblings = S.splitCurveProtocols(S.curveHistoryProtocols(historyProtocols, anchor)).active;
  const data = { logs, siblings };
  const start = anchor - 3 * DAY;
  const end = anchor + 4 * DAY;
  const curves = new Map();
  const curveOf = (p, lv) => {
    if (curves.has(p.id)) return curves.get(p.id);
    let out = null;
    try {
      const doseMg = doseInCurveUnit(parseDecimal(p.dose), p.dose_unit, lv.entry) || 0;
      const doses = S.curvePlan(p, lv.entry, start, end, anchor, data).doses;
      const factor = S.displayScale(lv.unit, [doseMg]).factor;
      out = [];
      for (let i = 0; i < points; i++) {
        const v = S.levelAt(doses, doseMg, lv.entry, start + ((end - start) * i) / (points - 1)) * factor;
        out.push(Math.round(v * 1000) / 1000);
      }
    } catch { out = null; }
    curves.set(p.id, out);
    return out;
  };
  return (p, T) => {
    const lv = S.estimatedLevelNow(p, T, data);
    if (!lv) return null;
    const doseU = doseInCurveUnit(parseDecimal(p.dose), p.dose_unit, lv.entry);
    const txt = S.seriesLevelText(lv.value, lv.unit, [doseU], language);
    const curve = curveOf(p, lv);
    if (!curve) return null;
    return { value: `≈ ${txt.num}`, unit: txt.unit, curve, nowX: Math.max(0, Math.min(1, (T - start) / (end - start))) };
  };
}

module.exports = { levelSelection, makeLevelCalc };
