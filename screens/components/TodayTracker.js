// Today v2.1 tracker (founder approved 2026-09-29; docs/design/today-build-handoff.md §1.2–1.3,
// prototype.html "tracker"). One slab: the big Today gauge (% + "{n} of {m}"), two small
// gauges (7 days, 30 days), the week as circles (done / partial / missed / rest), the
// streak with "On fire!", and "View history" + the drawn arrow to the Dose log.
// The slab is the opposite surface (light theme: dark slab; dark theme: light slab) with its
// OWN measured interior palette (prototype .inv; theme.js slabInv, Today redesign part 3).
// Ring math: lib/adherenceRings.js (doses, not days; never above 100%).
import { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useWindowSize } from '../../lib/windowSize';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { useTheme } from '../../lib/theme';
import { ringPct } from '../../lib/adherenceRings';
import { trackerFit, sideTextSize, labelEm } from '../../lib/trackerFit';
import { trackerStreakLine } from '../../lib/trackerStreak';
import FeatureIcon from '../../components/FeatureIcon';
import RowChevron from '../../components/RowChevron';
import WholeWordText from '../../components/WholeWordText';
import { LineMeasure } from '../../components/SearchCorner';
import { tabLabelCap } from '../../lib/searchCorner';

const WEEKDAY_KEYS = ['today_sun', 'today_mon', 'today_tue', 'today_wed', 'today_thu', 'today_fri', 'today_sat'];
// AS-22 (sim 2026-12-03, largest text size: "SaSoMo" touching, "Mo" smaller than the rest): the seven
// day names, measured on one line in the bold of today, stop growing at ONE size where the widest fits
// its column with WD_AIR pt of air (lib/searchCorner tabLabelCap); never under the default size.
const WD_AIR = 6;

// The prototype gauge() (Today redesign part 3, founder 2026-10-02), drawn in its own
// 100 x 100 viewBox: a quiet track with the done share as a data arc; the big gauge adds a
// fine graduation outside (a tick every 5%, longer every 25%). Butt cap at 100%.
function Gauge({ size, pct, inv, big }) {
  const r = big ? 38 : 40, sw = big ? 9 : 10;
  const frac = pct == null ? 0 : Math.max(0, Math.min(1, pct / 100));
  const L = 2 * Math.PI * r;
  const ticks = [];
  if (big) {
    for (let k = 0; k < 20; k++) {
      const a = ((-90 + k * 18) * Math.PI) / 180;
      const maj = k % 5 === 0, r0 = maj ? 45 : 46.5;
      ticks.push(<Line key={k} x1={50 + r0 * Math.cos(a)} y1={50 + r0 * Math.sin(a)} x2={50 + 49.5 * Math.cos(a)} y2={50 + 49.5 * Math.sin(a)} stroke={inv.tick} strokeWidth={maj ? 1.6 : 1} strokeLinecap="round" />);
    }
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      {ticks}
      <Circle cx={50} cy={50} r={r} stroke={inv.line} strokeWidth={sw} fill="none" />
      {frac > 0 && (
        <Circle
          cx={50} cy={50} r={r} stroke={inv.data} strokeWidth={sw} fill="none" strokeLinecap={pct >= 100 ? 'butt' : 'round'}
          strokeDasharray={`${L * frac} ${L}`} transform="rotate(-90 50 50)"
        />
      )}
    </Svg>
  );
}

function DayMark({ status, inv }) {
  if (status === 'complete') {
    return (
      <Svg width={22} height={22} viewBox="0 0 22 22">
        <Circle cx={11} cy={11} r={10} fill={inv.data} />
        <Path d="M6.5 11.3l3 3 6-6.3" fill="none" stroke={inv.onData} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    );
  }
  if (status === 'partial') {
    return (
      <Svg width={22} height={22} viewBox="0 0 22 22">
        <Circle cx={11} cy={11} r={9.25} fill="none" stroke={inv.data} strokeWidth={1.5} />
        <Path d="M11 1.75a9.25 9.25 0 0 1 0 18.5z" fill={inv.data} />
      </Svg>
    );
  }
  if (status === 'missed') {
    return (
      <Svg width={22} height={22} viewBox="0 0 22 22">
        <Circle cx={11} cy={11} r={9.25} fill="none" stroke={inv.tick} strokeWidth={1.5} />
      </Svg>
    );
  }
  return (
    <Svg width={22} height={22} viewBox="0 0 22 22">
      <Circle cx={11} cy={11} r={2.5} fill={inv.tick} />
    </Svg>
  );
}

// rings: { today: {taken, due} | null, week, month } · weekDots: [{ dayIndex, isToday, status }]
export default function TodayTracker({ rings, weekDots = [], streak = 0, streakDoseDays = false, onHistory, t, ringRef }) {
  const { colors } = useTheme();
  const inv = colors.slabInv; // the slab's own measured palette (prototype .inv)
  const slab = colors.slab;
  const s = makeStyles(inv, slab);
  const ofText = (r) => t('vials_count_of').replace('{x}', String(r.taken)).replace('{y}', String(r.due));
  const todayPct = ringPct(rings && rings.today);
  // A-136 (3): on a narrow slab (the Fold page) the small rings' text keeps one line (lib/trackerFit).
  const [inner, setInner] = useState(0);
  const fit = trackerFit(inner, [ringPct(rings && rings.week), ringPct(rings && rings.month)]);
  // A-135 council (5): the two rows share one label size and one count size — the narrower
  // measured text column and the longer text decide for both (lib/trackerFit sideTextSize).
  const [cols, setCols] = useState([0, 0]);
  const { fontScale } = useWindowSize(); // draws again when the system text size changes (sim 2026-12-03)
  const [wdW, setWdW] = useState(0);
  const [wdWords, setWdWords] = useState({});
  const onWd = (i) => (w) => setWdWords((m) => (m[i] === w ? m : { ...m, [i]: w }));
  const onWdLayout = (e) => { const w = e.nativeEvent.layout.width; if (w > 0 && w !== wdW) setWdW(w); };
  const wdCaps = fontScale > 1 && wdW > 0 ? Object.values(wdWords).map((w) => tabLabelCap({ tabWidth: wdW - WD_AIR, labelWidth: w, fontScale })).filter((k) => k != null) : [];
  const wdCap = wdCaps.length ? Math.min(...wdCaps) : undefined;
  const measureCol = (i, w) => {
    const v = Math.round(w);
    setCols((prev) => (prev[i] === v ? prev : prev.map((x, j) => (j === i ? v : x))));
  };
  const col = cols[0] && cols[1] ? Math.min(cols[0], cols[1]) : 0;
  const label7 = t('today_ring_7d');
  const label30 = t('today_ring_30d');
  const subOf = (r) => (r && r.due ? ofText(r) : '—');
  const sub7 = subOf(rings && rings.week);
  const sub30 = subOf(rings && rings.month);
  const labelSize = sideTextSize(col, [label7, label30], 15, labelEm);
  const subSize = sideTextSize(col, [sub7, sub30], 13, 0.5);
  const side = (i, label, r, sub) => {
    const p = ringPct(r);
    return (
      <View style={s.sideRow}>
        <Gauge size={44} pct={p} inv={inv} />
        <View style={s.sideText} onLayout={(e) => measureCol(i, e.nativeEvent.layout.width)}>
          <Text style={[s.sideLabel, { fontSize: labelSize }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{label}</Text>
          <Text style={[s.sideSub, { fontSize: subSize }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{sub}</Text>
        </View>
        <Text style={[s.sidePct, fit.pctMax != null && { maxWidth: fit.pctMax }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72}>{p == null ? '—' : p}<Text style={s.sidePctSign}>{p == null ? '' : '%'}</Text></Text>
      </View>
    );
  };
  return (
    <View style={s.slab} onLayout={(e) => setInner(Math.round(e.nativeEvent.layout.width) - 40)}>
      <View style={[s.gauges, { gap: fit.gap }]}>
        <View style={[s.big, { width: fit.big, height: fit.big }]} ref={ringRef} collapsable={false}>
          <Gauge size={fit.big} pct={todayPct} inv={inv} big />
          <View style={[s.bigIn, { paddingHorizontal: Math.round(22 * fit.big / 132) }]} pointerEvents="none">
            {todayPct == null ? (
              <>
                <WholeWordText style={s.bigNothing}>{t('today_nothing_due')}</WholeWordText>
                <WholeWordText style={s.bigCap}>{t('today_section_today').toLowerCase()}</WholeWordText>
              </>
            ) : (
              <>
                <Text style={s.bigNum} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{todayPct}<Text style={s.bigNumSign}>%</Text></Text>
                <Text style={s.bigCap} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{ofText(rings.today)}</Text>
                <Text style={s.bigCapDay} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{t('today_section_today').toLowerCase()}</Text>
              </>
            )}
          </View>
        </View>
        <View style={s.side}>
          {side(0, label7, rings && rings.week, sub7)}
          {side(1, label30, rings && rings.month, sub30)}
        </View>
      </View>
      {weekDots.length > 0 && (
        <View style={s.week}>
          {weekDots.map((d, i) => (
            <View key={i} style={s.wd} onLayout={i === 0 ? onWdLayout : undefined}>
              <DayMark status={d.status} inv={inv} />
              <Text style={[s.wdLabel, d.isToday && s.wdLabelToday]} maxFontSizeMultiplier={wdCap}>{t(WEEKDAY_KEYS[d.dayIndex])}</Text>
              {fontScale > 1 ? <LineMeasure text={t(WEEKDAY_KEYS[d.dayIndex])} style={[s.wdLabel, s.wdLabelToday]} onWidth={onWd(i)} /> : null}
            </View>
          ))}
        </View>
      )}
      <TouchableOpacity style={s.streak} onPress={onHistory} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('today_view_log')}>
        <FeatureIcon name="flame" size={20} color={inv.attention} />
        <WholeWordText style={s.streakText} numberOfLines={2}>
          {/* DV-034 (AD-85, option C): no daily protocol → "{n} dose days without a miss". */}
          {trackerStreakLine({ streak, doseDays: streakDoseDays }, t)}
        </WholeWordText>
        {streak >= 7 && <WholeWordText style={s.fire} numberOfLines={1}>{t('today_streak_fire')}</WholeWordText>}
        <View style={s.history}>
          <WholeWordText style={s.historyText}>{t('today_view_log')}</WholeWordText>
          <RowChevron color={inv.tick} />
        </View>
      </TouchableOpacity>
    </View>
  );
}

const makeStyles = (c, slab) => StyleSheet.create({
  slab: { backgroundColor: slab, borderRadius: 28, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 16, gap: 18, marginHorizontal: 16, marginBottom: 26 },
  gauges: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  big: { width: 132, height: 132 },
  bigIn: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 1, paddingHorizontal: 22 },
  bigNum: { fontSize: 32, fontWeight: '500', color: c.ink, letterSpacing: -1.28, fontVariant: ['tabular-nums'] },
  bigNumSign: { fontSize: 16, color: c.ink2 },
  bigNothing: { fontSize: 15, fontWeight: '600', color: c.ink, textAlign: 'center' },
  bigCap: { fontSize: 12, fontWeight: '600', color: c.ink2, lineHeight: 14.4, fontVariant: ['tabular-nums'], maxWidth: 58 },
  // A-79: the count and 'today' on two lines inside the 88 pt ring opening (prototype .gcap 12/600).
  // The lower line sits ~33 pt below the centre, where the opening is only ~58 pt wide: the captions
  // are capped there and shrink to fit ("aujourd'hui" ran into the arc, store prints 2026-10-06).
  bigCapDay: { fontSize: 12, fontWeight: '600', color: c.ink2, lineHeight: 14.4, maxWidth: 58 },
  side: { flex: 1, gap: 14, minWidth: 0 },
  sideRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sideText: { flex: 1, minWidth: 0, gap: 2 },
  sideLabel: { fontSize: 15, fontWeight: '600', color: c.ink },
  sideSub: { fontSize: 13, color: c.ink2, fontVariant: ['tabular-nums'] },
  sidePct: { fontSize: 26, fontWeight: '500', color: c.ink, letterSpacing: -0.8, fontVariant: ['tabular-nums'] },
  sidePctSign: { fontSize: 14, color: c.ink2 },
  week: { flexDirection: 'row', justifyContent: 'space-between', gap: 4 },
  wd: { alignItems: 'center', gap: 6, flex: 1 },
  wdLabel: { fontSize: 12, fontWeight: '500', color: c.ink3 },
  wdLabelToday: { color: c.ink, fontWeight: '700' },
  streak: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, paddingTop: 14, borderTopWidth: 1, borderTopColor: c.line },
  // Grows to fill the row but never below 110 pt: a long history link wraps to its own line.
  streakText: { flexGrow: 1, flexShrink: 1, minWidth: 110, fontSize: 17, fontWeight: '600', color: c.ink },
  fire: { borderWidth: 1, borderColor: c.attention, color: c.attention, borderRadius: 12, paddingHorizontal: 9, paddingVertical: 2, fontSize: 12, fontWeight: '600', overflow: 'hidden' },
  history: { flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 'auto', maxWidth: '100%' },
  historyText: { flexShrink: 1, fontSize: 15, color: c.ink2 },
});
