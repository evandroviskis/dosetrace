/**
 * DoseTrace — Weigh-ins trend chart (weight vs waist over the user's weigh-ins).
 *
 * Journey redesign part 13 (founder 2026-10-02, prototype trendChart): one 320 x 150 drawing
 * scaled to the card width — three dashed grid lines, weight in data blue (round marks) and
 * waist in ink2 (square marks), each scaled to its own range (twin axes, labelled left in
 * data / right in ink2), dates under the plot (first, middle, last) and a legend.
 *
 * Reports the user's own weigh-ins. No targets, no "good/bad" zones, no interpretation —
 * the user reads the divergence (waist falling while weight stalls) themselves.
 *
 * WT-4 (docs/specs/weight-trend.md, founder 2026-11-18): when the weight series carries a 7-day
 * average (`avg`, lib/weightTrend), the average is the strong line and each weigh-in a faint point;
 * the legend names both. Without any average point the chart is as before.
 *
 * S25 2026-11-07: each side's gutter fits its widest axis label ("82,4" was cut to "32,4" by the
 * fixed 26-unit gutter): the labels are measured on screen at the SVG's font size
 * (components/useColumnWidth) and the gutter is lib/chartAxisGutter axisGutter.
 */

import { View, Text, StyleSheet } from 'react-native';
import { useMemo } from 'react';
import Svg, { Line, Polyline, Circle, Rect, Text as SvgText } from 'react-native-svg';
import { useTheme } from '../../lib/theme';
import { MONO } from '../../lib/fonts';
import { formatDate, decimalText } from '../../lib/localeFormat';
import { axisGutter } from '../../lib/chartAxisGutter';
import useColumnWidth from '../../components/useColumnWidth';
import WholeWordText from '../../components/WholeWordText';

const W = 320, H = 150, TOP = 14, BOT = 114, AXIS_FONT = 11;
const MIN_LABEL_GAP = 64; // viewBox units between date labels (a short date is ~40 wide at 11)

// Dates and axis numbers in the app language (lib/localeFormat, founder 2026-10-02).
const shortDate = (dateStr, language) => formatDate(dateStr, language, 'dayMonth') || dateStr;
// Axis value: whole numbers when the range allows, else one decimal.
const axis = (v, span, language) => (span >= 2 ? String(Math.round(v)) : decimalText(Math.round(v * 10) / 10, language));

// A series' own range, padded so the marks never sit on the plot edge.
function rangeOf(points) {
  const vals = points.map(p => p.value);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = Math.max(0.4, (hi - lo) * 0.05);
  lo -= pad; hi += pad;
  return { lo, hi };
}

export default function ProgressChart({ series, language = 'en', width }) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const active = series.filter(sr => sr.points.length > 0);
  const weight = active.find(sr => sr.key === 'weight');
  const waist = active.find(sr => sr.key === 'waist');
  const wRange = weight ? rangeOf(weight.points) : null;
  const cRange = waist ? rangeOf(waist.points) : null;
  const labelsOf = (r) => (r ? [axis(r.hi, r.hi - r.lo, language), axis(r.lo, r.hi - r.lo, language)] : []);
  const leftLabels = labelsOf(wRange);
  const rightLabels = labelsOf(cRange);
  // Measured on screen, per language and label set (a new set measures again).
  const [leftMeasured, onLeftLayout] = useColumnWidth(0, `${language}|${leftLabels.join('|')}`);
  const [rightMeasured, onRightLayout] = useColumnWidth(0, `${language}|${rightLabels.join('|')}`);
  if (!active.length) return null;
  const L = axisGutter(leftLabels, { fontSize: AXIS_FONT, measured: leftMeasured });
  const R = W - axisGutter(rightLabels, { fontSize: AXIS_FONT, measured: rightMeasured });
  const allDates = active.flatMap(sr => sr.points.map(p => p.date)).sort();
  const t0 = new Date(allDates[0] + 'T12:00:00').getTime();
  const t1 = new Date(allDates[allDates.length - 1] + 'T12:00:00').getTime();
  const span = (t1 - t0) || 1;
  const X = d => L + ((new Date(d + 'T12:00:00').getTime() - t0) / span) * (R - L);
  const mid = allDates[Math.floor((allDates.length - 1) / 2)];
  // Simulator 2026-11-18: a middle date too close to an end date printed glued to it ("Nov 10Nov 18").
  const midOk = X(mid) - X(allDates[0]) >= MIN_LABEL_GAP && X(allDates[allDates.length - 1]) - X(mid) >= MIN_LABEL_GAP;
  const labels = [...new Set([allDates[0], ...(midOk ? [mid] : []), allDates[allDates.length - 1]])];
  const draw = (sr, { lo, hi }) => {
    const Y = v => TOP + ((hi - v) / (hi - lo)) * (BOT - TOP);
    return { lo, hi, pts: sr.points.map(p => ({ x: X(p.date), y: Y(p.value) })) };
  };
  const w = weight ? draw(weight, wRange) : null;
  const avgPts = weight && weight.avg && weight.avg.length ? weight.avg.map(p => ({ x: X(p.date), y: TOP + ((wRange.hi - p.value) / (wRange.hi - wRange.lo)) * (BOT - TOP) })) : null;
  const avgOn = !!avgPts;
  const c = waist ? draw(waist, cRange) : null;
  const h = Math.round(((width || W) * H) / W);
  return (
    <View style={s.wrap}>
      {/* The axis labels laid out once, unseen, at the SVG's font size: their widths size the gutters. */}
      <View style={s.measure} pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {leftLabels.map((l, i) => <Text key={`l${i}-${l}`} style={s.measureText} allowFontScaling={false} numberOfLines={1} onLayout={onLeftLayout}>{l}</Text>)}
        {rightLabels.map((l, i) => <Text key={`r${i}-${l}`} style={s.measureText} allowFontScaling={false} numberOfLines={1} onLayout={onRightLayout}>{l}</Text>)}
      </View>
      <Svg width="100%" height={h} viewBox={`0 0 ${W} ${H}`} accessibilityLabel={active.map(sr => sr.label).join(', ')}>
        {[14, 64, 114].map(y => <Line key={y} x1={L} x2={R} y1={y} y2={y} stroke={colors.line} strokeDasharray="2 3" />)}
        {c ? (
          <>
            <Polyline fill="none" stroke={colors.ink2} strokeWidth={1.3} points={c.pts.map(p => `${p.x},${p.y.toFixed(1)}`).join(' ')} />
            {c.pts.map((p, i) => <Rect key={`c${i}`} x={p.x - 3} y={p.y - 3} width={6} height={6} fill={colors.raised} stroke={colors.ink2} strokeWidth={1.3} />)}
            <SvgText x={R + 4} y={18} fontFamily={MONO['400']} fontSize={AXIS_FONT} fill={colors.ink2}>{rightLabels[0]}</SvgText>
            <SvgText x={R + 4} y={118} fontFamily={MONO['400']} fontSize={AXIS_FONT} fill={colors.ink2}>{rightLabels[1]}</SvgText>
          </>
        ) : null}
        {w ? (
          <>
            {avgOn ? null : <Polyline fill="none" stroke={colors.data} strokeWidth={2} points={w.pts.map(p => `${p.x},${p.y.toFixed(1)}`).join(' ')} />}
            {w.pts.map((p, i) => <Circle key={`w${i}`} cx={p.x} cy={p.y} r={avgOn ? 3 : 4} fill={colors.data} opacity={avgOn ? 0.35 : 1} />)}
            {avgOn ? (avgPts.length > 1
              ? <Polyline fill="none" stroke={colors.data} strokeWidth={2.5} strokeLinejoin="round" points={avgPts.map(p => `${p.x},${p.y.toFixed(1)}`).join(' ')} />
              : <Circle cx={avgPts[0].x} cy={avgPts[0].y} r={4} fill={colors.data} />) : null}
            <SvgText x={L - 4} y={18} textAnchor="end" fontFamily={MONO['400']} fontSize={AXIS_FONT} fill={colors.data}>{leftLabels[0]}</SvgText>
            <SvgText x={L - 4} y={118} textAnchor="end" fontFamily={MONO['400']} fontSize={AXIS_FONT} fill={colors.data}>{leftLabels[1]}</SvgText>
          </>
        ) : null}
        {labels.map((d, i) => (
          <SvgText key={d} x={X(d)} y={H - 6} textAnchor={labels.length === 1 ? 'middle' : i === 0 ? 'start' : i === labels.length - 1 ? 'end' : 'middle'} fontSize={11} fill={colors.ink3}>{shortDate(d, language)}</SvgText>
        ))}
      </Svg>
      <View style={s.legend}>
        {weight && avgOn ? (
          <>
            <View style={s.legendItem}>
              <View style={[s.legendLine, { backgroundColor: colors.data }]} />
              <WholeWordText style={s.legendText}>{weight.avgLabel} ({weight.unit})</WholeWordText>
            </View>
            <View style={s.legendItem}>
              <View style={[s.legendDot, { backgroundColor: colors.data, opacity: 0.35 }]} />
              <WholeWordText style={s.legendText}>{weight.pointLabel}</WholeWordText>
            </View>
          </>
        ) : weight ? (
          <View style={s.legendItem}>
            <View style={[s.legendDot, { backgroundColor: colors.data }]} />
            <WholeWordText style={s.legendText}>{weight.label} ({weight.unit})</WholeWordText>
          </View>
        ) : null}
        {waist ? (
          <View style={s.legendItem}>
            <View style={s.legendSquare} />
            <WholeWordText style={s.legendText}>{waist.label} ({waist.unit})</WholeWordText>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const makeStyles = (c) => StyleSheet.create({
  wrap: { gap: 12 },
  measure: { position: 'absolute', left: 0, top: 0, opacity: 0, alignItems: 'flex-start' },
  measureText: { alignSelf: 'flex-start', fontFamily: MONO['400'], fontSize: AXIS_FONT, color: c.ink3 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 9, height: 9, borderRadius: 5 },
  legendLine: { width: 16, height: 3, borderRadius: 2 },
  legendSquare: { width: 8, height: 8, borderWidth: 1.3, borderColor: c.ink2 },
  legendText: { fontSize: 12, lineHeight: 16, fontWeight: '500', color: c.ink2 },
});
