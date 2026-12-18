import React, { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import useKeptState from '../components/useKeptState';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Pressable,
  Platform,
} from 'react-native';
import DecoratedText from '../components/DecoratedText';
import Modal from '../components/PresenceModal';
import { axisPlacement } from '../lib/curveAxis';
import { openPicker } from '../lib/pickerGate';
import { useWindowSize } from '../lib/windowSize';
import GradSwitch from '../components/GradSwitch';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TAB_SCREEN_EDGES } from '../lib/tabBarStyle';
import { useFocusEffect, useNavigation, useRoute, useIsFocused } from '@react-navigation/native';
import useClock from '../components/useClock';
import Svg, { Path, Line, Rect, Circle, Text as SvgText } from 'react-native-svg';
import Animated, {
  useSharedValue, useAnimatedProps, useAnimatedStyle, useDerivedValue, useReducedMotion,
  withTiming, withDelay, withSequence, cancelAnimation, Easing,
} from 'react-native-reanimated';
import { numberWidth } from '../lib/numberWidth';
import { AnimatedNumber, clamp01, eOutQuad, eInOutSine, eOutCubic, invInOutSine, bumpScale, dropPath } from '../components/motion';

import { getCachedUser } from '../lib/supabase';
import { useLanguage } from '../i18n/LanguageContext';
import { getHistoryProtocols, getBiomarkers, getLogsSince } from '../lib/database';
import { getHalfLifeEntry, curveUnit, doseInCurveUnit, amountFraction } from '../lib/halfLives';
import { parseDecimal } from '../lib/doseMath';
import {
  STEP_HOURS, matchName, curveEntryOf, seriesName, compoundName, curveLabels, splitCurveProtocols, curveHistoryProtocols, estimatedBeforeMs, curveGridStart, curvePlan, levelAt,
  curveWindowDays, curveTicks, axisLabel, displayScale, curveDrawMax, upcomingDoseDays, doseTicks, readoutMoment, CURVE_LOG_LOOKBACK_DAYS, curveOldestReadoutISO, dosesInLevel,
  hasLoggedDose, nowLabelLines, nowLabelPlacement, curveChartLayout, curveAxisKind, bodyOnDate, bodyLineSamples, bodyCombinedLine,
} from '../lib/serumModel';
import { bodyLines, bodyLevel, addBodyLevels, bodyLevelParts, bodyLevelText, depotText, bodyNoteKeys, sig2, heroFontSize } from '../lib/doseInBody';
import { curveNoticeShown, dismissCurveNotice } from '../lib/curveNoticeRuntime';
import { isOne } from '../lib/plural';
import { formatDate, formatNumber, decimalText, MONTHS_SHORT, numberSymbols, unitText } from '../lib/localeFormat';
import { localISO } from '../lib/localDate';
import { dateColumns, dateAfter } from '../lib/wheelPick';
import { DTPickerSheet, DTWheel, AndroidDateDialog } from './components/ProtocolParts';
import RowChevron from '../components/RowChevron';
import FoldChevron from '../components/FoldChevron';
import CollapsibleSection from '../components/CollapsibleSection';

import { useTheme } from '../lib/theme';
import { useSheetEdgePad, EDGE_BLEED } from '../components/useSheetInset';
import { MONO, fontFamilyFor } from '../lib/fonts';
import FeatureIcon from '../components/FeatureIcon';
import { noStudyWarning } from '../lib/curveEvidence';
import { CONTENT_MAX_WIDTH } from '../lib/responsive';
import { hasPremium } from '../lib/entitlement';
import { displayColor } from '../lib/protocolColors';
import CheckMark from '../components/CheckMark';
import SegmentedBar from '../components/SegmentedBar';
import { useUnfoldToPage, usePaneWidths } from '../components/BookPanes';
import { pageWidth } from '../lib/bookLayout';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { restoreCurveView, FUTURE_PRESETS } from '../lib/curveView';
import { useHoursWindow, curveTimeWindow, hoursSplit, HOUR_PRESETS, DEFAULT_HOURS } from '../lib/curveWindow';
import { loadCurveView, saveCurveView } from '../lib/curveViewStore';
import { notifyDataChanged, addSyncListener } from '../lib/sync';
import { curveReloadOnSync, curveReloadPatch, keepSelection } from '../lib/curveReload';
import AsyncStorage from '@react-native-async-storage/async-storage';
import HelpMark from '../components/HelpMark';
import { CurveCardsSheet } from '../components/CurveCards';
import { takeFirstOpen, learnMoreRoute } from '../lib/curveCards';
import WholeWordText from '../components/WholeWordText';
import { tabUnder, TAB_KEYS } from '../lib/navBack';

const APath = Animated.createAnimatedComponent(Path);
const ALine = Animated.createAnimatedComponent(Line);
const ARect = Animated.createAnimatedComponent(Rect);
const ACircle = Animated.createAnimatedComponent(Circle);

// ── Opening moment timeline (ms) ──
// The lines draw IN TIME across the last 14 days (each scheduled dose drops in),
// the Now marker rises, then the projection zone opens and the lines continue
// into it. One moment per screen open; nothing loops after.
const C_DRAW = 2400, C_RISE = 280, C_PROJ = 800, C_BREATH = 1300, C_DROP = 170;
const C_TOTAL = C_DRAW + C_RISE + C_PROJ + C_BREATH;

// Steps of the series revealed at clock t (fractional).
function revealAt(t, nowIdx, nSteps) {
  'worklet';
  if (t < C_DRAW) return nowIdx * eInOutSine(t / C_DRAW);
  const p0 = C_DRAW + C_RISE;
  if (t < p0) return nowIdx;
  if (t < p0 + C_PROJ) return nowIdx + (nSteps - nowIdx) * eOutCubic((t - p0) / C_PROJ);
  return nSteps;
}

// Path for a level series, drawn up to `rev` steps on an x-domain of `domN` steps.
// DV-068: the samples are the 6 h grid plus every dose instant and Now (lib/serumModel
// curveSampleTimes); `xs[i]` is sample i's exact position in steps.
// `pre[i]` is the level just BEFORE sample i (excluding a dose landing exactly on
// it), so a dose draws as a vertical jump at its own time instead of a ramp.
// `from` is the first step drawn: 0 for the estimate up to Now, Now's step (a sample) for
// the dashed projection after it (DESIGN.md §7: projections are dashed).
function seriesD(pts, pre, xs, rev, domN, yMax, g, from) {
  'worklet';
  const n = pts.length;
  const empty = 'M ' + g.L + ' ' + g.B;
  if (!n) return empty;
  const last = Math.min(rev, xs[n - 1], domN);
  if (last <= from || yMax <= 0 || domN <= 0) return empty;
  const w = g.R - g.L, h = g.B - g.T;
  let j0 = 0;
  while (j0 < n - 1 && xs[j0] < from) j0++;
  let d = '';
  let k = -1;
  for (let i = j0; i < n && xs[i] <= last; i++) {
    const x = (g.L + (xs[i] / domN) * w).toFixed(1);
    if (i > j0 && pre[i] !== pts[i]) d += ' L ' + x + ' ' + (g.B - (pre[i] / yMax) * h).toFixed(1);
    d += (i === j0 ? 'M ' : ' L ') + x + ' ' + (g.B - (pts[i] / yMax) * h).toFixed(1);
    k = i;
  }
  if (k < 0) return empty;
  if (k + 1 < n && last > xs[k]) {
    const f = (last - xs[k]) / (xs[k + 1] - xs[k]);
    const v = pts[k] + (pre[k + 1] - pts[k]) * f;
    d += ' L ' + (g.L + (last / domN) * w).toFixed(1) + ' ' + (g.B - (v / yMax) * h).toFixed(1);
  }
  return d;
}

// The drawn level at step position s (between two samples: the straight segment the path draws).
function levelAtStep(pts, pre, xs, s) {
  'worklet';
  const n = pts.length;
  if (!n) return 0;
  if (s <= xs[0]) return pts[0] || 0;
  if (s >= xs[n - 1]) return pts[n - 1] || 0;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (xs[mid] <= s) lo = mid; else hi = mid; }
  if (xs[lo] === s) return pts[lo];
  const f = (s - xs[lo]) / (xs[hi] - xs[lo]);
  return pts[lo] + (pre[hi] - pts[lo]) * f;
}

// One curve (a compound or a combined total), driven entirely on the UI thread:
// solid up to Now (the estimate), dashed after it (the projection).
// dashPast: the dash of the estimate up to Now ("0" = solid; tesamorelin's ceiling is dashed, DB-6).
function CurveLine({ points, pre, xs, clock, domainN, yMaxS, ready, geo, nowIdx, nSteps, stroke, strokeWidth, dashPast = '0' }) {
  const past = useAnimatedProps(() => ({
    d: seriesD(points, pre, xs, Math.min(revealAt(clock.value, nowIdx, nSteps), nowIdx), domainN.value, yMaxS.value, geo, 0),
    opacity: ready.value,
  }), [points, pre, xs, nowIdx, nSteps, geo]);
  const ahead = useAnimatedProps(() => ({
    d: seriesD(points, pre, xs, revealAt(clock.value, nowIdx, nSteps), domainN.value, yMaxS.value, geo, nowIdx),
    opacity: ready.value,
  }), [points, pre, xs, nowIdx, nSteps, geo]);
  // Explicit dash on both: react-native-svg keeps a prior dash when the prop returns to undefined.
  return (
    <>
      <APath animatedProps={past} fill="none" stroke={stroke} strokeWidth={strokeWidth} strokeDasharray={dashPast} strokeLinejoin="round" strokeLinecap="round" />
      <APath animatedProps={ahead} fill="none" stroke={stroke} strokeWidth={strokeWidth * 0.8} strokeDasharray="5,4" strokeLinejoin="round" strokeLinecap="round" />
    </>
  );
}

// DB-1 (docs/design/curve-dose-in-body.html): the band between the studies' edges — the upper edge forward, the
// lower edge back, drawn up to the reveal like the lines (each dose a vertical jump on both edges).
function bandD(pts, pre, lo, loPre, xs, rev, domN, yMax, g) {
  'worklet';
  const n = pts.length;
  const empty = 'M ' + g.L + ' ' + g.B;
  if (!n || !lo || yMax <= 0 || domN <= 0) return empty;
  const last = Math.min(rev, xs[n - 1], domN);
  const w = g.R - g.L, h = g.B - g.T;
  let d = '';
  let k = -1;
  for (let i = 0; i < n && xs[i] <= last; i++) {
    const x = (g.L + (xs[i] / domN) * w).toFixed(1);
    if (i > 0 && pre[i] !== pts[i]) d += ' L ' + x + ' ' + (g.B - (pre[i] / yMax) * h).toFixed(1);
    d += (i === 0 ? 'M ' : ' L ') + x + ' ' + (g.B - (pts[i] / yMax) * h).toFixed(1);
    k = i;
  }
  if (k < 1) return empty;
  for (let i = k; i >= 0; i--) {
    const x = (g.L + (xs[i] / domN) * w).toFixed(1);
    d += ' L ' + x + ' ' + (g.B - (lo[i] / yMax) * h).toFixed(1);
    if (i > 0 && loPre[i] !== lo[i]) d += ' L ' + x + ' ' + (g.B - (loPre[i] / yMax) * h).toFixed(1);
  }
  return d + ' Z';
}
function BandFill({ points, pre, lo, loPre, xs, clock, domainN, yMaxS, ready, geo, nowIdx, nSteps, fill, fillOpacity }) {
  const band = useAnimatedProps(() => ({
    d: bandD(points, pre, lo, loPre, xs, revealAt(clock.value, nowIdx, nSteps), domainN.value, yMaxS.value, geo),
    opacity: ready.value,
  }), [points, pre, lo, loPre, xs, nowIdx, nSteps, geo]);
  return <APath animatedProps={band} fill={fill} fillOpacity={fillOpacity} stroke="none" />;
}

// The pen dot that leads each line while it draws, then a soft "breath" at Now.
function PenDot({ points, pre, xs, clock, domainN, yMaxS, geo, nowIdx, nSteps, color }) {
  const dot = useAnimatedProps(() => {
    const t = clock.value;
    const rev = Math.min(revealAt(t, nowIdx, nSteps), nowIdx);
    const w = geo.R - geo.L, h = geo.B - geo.T;
    return {
      cx: geo.L + (rev / domainN.value) * w,
      cy: geo.B - (levelAtStep(points, pre, xs, rev) / yMaxS.value) * h,
      opacity: t > 60 && t < C_DRAW ? 1 : 0,
    };
  }, [points, pre, xs, nowIdx, nSteps, geo]);
  const halo = useAnimatedProps(() => {
    const t = clock.value;
    const w = geo.R - geo.L, h = geo.B - geo.T;
    const drawing = t > 60 && t < C_DRAW;
    const rev = drawing ? Math.min(revealAt(t, nowIdx, nSteps), nowIdx) : nowIdx;
    const pos = { cx: geo.L + (rev / domainN.value) * w, cy: geo.B - (levelAtStep(points, pre, xs, rev) / yMaxS.value) * h };
    if (drawing) return { ...pos, r: 8, opacity: 0.2 };
    const b = (t - (C_DRAW + C_RISE + C_PROJ)) / C_BREATH;
    if (b < 0 || b >= 1) return { ...pos, r: 4, opacity: 0 };
    const ph = (b * 2) % 1;
    return { ...pos, r: 4 + 8 * eOutQuad(ph), opacity: 0.28 * (1 - ph) };
  }, [points, pre, xs, nowIdx, nSteps, geo]);
  return (
    <>
      <ACircle animatedProps={halo} fill={color} />
      <ACircle animatedProps={dot} r={3.5} fill={color} stroke={color} strokeWidth={0} />
    </>
  );
}

// A scheduled dose landing during the opening moment: a drop falls, a ring pulses.
function DoseDrop({ clock, hit, x, y, color, showDrop }) {
  const drop = useAnimatedProps(() => {
    const k = (clock.value - (hit - C_DROP)) / C_DROP;
    if (!showDrop || k < 0 || k >= 1) return { opacity: 0, d: 'M 0 0' };
    return { opacity: 1, d: dropPath(x, -8 + (y - 5 + 8) * k * k, 0.72) };
  }, [hit, x, y, showDrop]);
  const pulse = useAnimatedProps(() => {
    const k = (clock.value - hit) / 460;
    if (k < 0 || k >= 1) return { opacity: 0, r: 3 };
    return { opacity: 0.55 * (1 - k), r: 3 + 9 * eOutQuad(k) };
  }, [hit]);
  return (
    <>
      <APath animatedProps={drop} fill={color} />
      <ACircle cx={x} cy={y} animatedProps={pulse} fill="none" stroke={color} strokeWidth={1.5} />
    </>
  );
}

// The schedule → dose → level math lives in lib/serumModel.js (shared with the
// Journey tile, so both always show the same Est. level).

// The scheduled-dose ticks under the axis (px). The legend draws the same marks scaled by one
// factor, so the hollow tick in the legend reads as the same mark as under the axis.
const TICK = { w: 1.4, h: 5, hollowW: 3, hollowStroke: 1 };
const TICK_LEGEND_SCALE = 1.6;
// A compound name in a curve table that is wider than its room is drawn up to 20% smaller, never split or cut.
const NAME_MIN_SCALE = 0.8;
// The estimated-amount value of a legend row ("entre 0,15 et 1,5 mg de testostérone", one mono word per line) may go to 70%
// on the narrowest phones (iPhone SE: 89 pt for the word) instead of splitting it.
const LEVEL_MIN_SCALE = 0.7;

// Estimated amount in the body (mg or IU) from the summed dose model —
// not a serum concentration — the disclaimer says so.

// The user's local calendar day (lib/localDate) — never a UTC date: noon local turned into
// UTC was the day before east of UTC+12.
function todayISO() {
  return localISO();
}


// Peak time and its published range, in hours below 3 days, else days; minutes under an hour and one
// decimal under 10 h (council 2026-10-27: the short compounds' label Tmax). range null = the label gives none.
function tmaxLabels(entry, du = 'd', language = 'en') {
  const [lo, hi] = entry.tmaxRange || [entry.tmaxHours, entry.tmaxHours];
  const inDays = hi >= 72;
  const hrs = (h) => {
    if (h < 1) return `${Math.round(h * 60)}min`;
    return `${h < 10 ? formatNumber(h, language, { digits: 1, trim: true }) : String(Math.round(h))}h`;
  };
  const f = (h) => (inDays ? String(Math.round(h / 24)) + du : hrs(h));
  return { peak: f(entry.tmaxHours), range: entry.tmaxRange ? `${f(lo)}–${f(hi)}` : null };
}

// du: the app language's short day unit (unit_day_short: d / j / T / g).
function halfLifeLabel(hours, language = 'en', du = 'd') {
  if (hours == null) return '—';
  if (hours >= 48) {
    const days = hours / 24;
    return `${Number.isInteger(days) ? days : formatNumber(days, language, { digits: 1 })}${du}`;
  }
  return `${decimalText(hours, language)}h`;
}

// The same label split into a number and its unit, for the 34 pt stat.
function halfLifeParts(hours, language = 'en', du = 'd') {
  if (hours == null) return { num: '—', unit: '' };
  if (hours >= 48) {
    const days = hours / 24;
    return { num: String(Number.isInteger(days) ? days : formatNumber(days, language, { digits: 1 })), unit: du };
  }
  return { num: decimalText(hours, language), unit: 'h' };
}

// The back row names the screen it returns to (prototype navrow), else "Back". The tab under the stack is
// read by lib/navBack tabUnder (right after the start it said "‹ Voltar" over Today, Fold 2026-12-03).
function backLabelFor(navigation, t) {
  try {
    const st = navigation.getState();
    const prev = st && st.routes[st.index - 1];
    if (prev && prev.name === 'Log') return t('log_title');
    const tab = tabUnder(st);
    if (tab) return t(TAB_KEYS[tab]);
  } catch { /* fall through */ }
  return t('back');
}

// S-26 book layout: `embedded` = shown on a tab's right page (Journey BK-5, My Body BK-6):
// no back row, no top safe-area edge (the tab screen has it), the chart sized to the page.
// As a pushed screen it moves onto the Journey right page when the window unfolds (BK-10).
export default function SerumCurveScreen({ embedded = false }) {
  const { t, language, timeFormat } = useLanguage();
  const du = t('unit_day_short');
  const hu = t('unit_hour_short');
  // Levels and dates in the app language ("3,5 mg", "19 de out."; lib/localeFormat). Council 2026-10-27: under
  // 1 mg the curve reads in mcg (lib/serumModel displayScale, dispF below); DB-9: every level is a body level
  // (lib/doseInBody, bodyText below).
  const decSep = numberSymbols(language).decimal; // for the UI-thread number below
  const { colors } = useTheme();
  const navigation = useNavigation();
  const route = useRoute();
  const { width: rawWindowWidth, fontScale } = useWindowSize();
  const [axisW, setAxisW] = useState(0);
  const [axisNowW, setAxisNowW] = useState(0);
  const [axisLeftW, setAxisLeftW] = useState(0);
  const [axisRightW, setAxisRightW] = useState(0);
  const [axisRowH, setAxisRowH] = useState(16);
  // The chart's page: the right page in the book (gutter on the hinge), the safe area on one column.
  const panes = usePaneWidths();
  const insets = useSafeAreaInsets();
  const windowWidth = embedded ? panes.right : pageWidth({ width: rawWindowWidth, insets, book: false });
  useUnfoldToPage('SerumCurve', { embedded, params: embedded ? null : (route && route.params) || null });
  const s = useMemo(() => makeStyles(colors), [colors]);
  // From 1.3x the Estimado tag drops under the level: beside it the number was cut (Duo, largest text, 2026-12-18).
  const stackHeroTag = fontScale >= 1.3;
  const stackStats = fontScale >= 1.3; // the three stats under the chart, one row each (Duo, largest text, 2026-12-18)

  const [protocols, setProtocols] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerPad = useSheetEdgePad(32); // A-136 (2): the last row above the Fold's taskbar
  const [notCharted, setNotCharted] = useState({ iu: [], noData: [], noDose: [], oral: [] });
  const [sourceOpen, setSourceOpen] = useState({}); // per compound id: its half-life source shown
  const [showCombined, setShowCombined] = useState(true);
  const [futureDays, setFutureDays] = useState(7);   // projection horizon
  // Readout: estimate levels on a chosen date, e.g. a blood-draw date.
  const [readoutDate, setReadoutDate] = useKeptState('curve:readoutDate', null); // ISO 'YYYY-MM-DD'; null = today; kept across a fold / unfold remount (lib/keptState)
  const [showReadoutPicker, setShowReadoutPicker] = useState(false); // the chosen DATE is kept across a remount (above); the open dialog is not
  const [labDates, setLabDates] = useState([]);         // distinct blood-exam dates
  const [doseLogs, setDoseLogs] = useState([]);         // DV-072 C: Dose log rows, for the hollow ticks only
  // AD-96 B copy, option B (founder 2026-10-26): the one-time notice card, until "Got it".
  const [noticeOn, setNoticeOn] = useState(false);
  // CE-5 (docs/specs/curve-explained.md): the three cards — on the first opening (once per person and
  // device, lib/curveCards) and whenever the help mark is tapped.
  const [cardsOpen, setCardsOpen] = useState(false);
  // Founder 2026-10-02: the curve opens on the last 3 days (a new protocol fills the chart);
  // choosing an earlier date in "Estimate on a date" reaches the chart back to it.
  const pastDays = curveWindowDays(readoutDate, todayISO());
  // Founder 2026-10-26 (docs/design/curve-short-half-life.html A, curve-hours-choice.html): only short
  // half-life compounds on the curve → ONLY hours (the bar "Horas"); any slower one → ONLY days.
  const [hoursChoice, setHoursChoice] = useState(DEFAULT_HOURS);
  // The focused screen's read, for the sync listener below (null while blurred or not Premium).
  const readRef = useRef(null);
  // True once this focus's first read has applied the saved view; a reload before that (a sync at
  // a cold open) does nothing, so the saved selection always wins.
  const viewReadyRef = useRef(false);

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;
      (async () => {
        // Dose accumulation / serum curve is a Premium feature. Guard here so no
        // entry path (deep link, back-stack) can reach it without an entitlement.
        // Embedded on a tab page there is no stack screen to replace: the Paywall opens as
        // a full screen over the tab (BK-11); the tabs only embed it for Premium anyway.
        if (!(await hasPremium())) {
          if (isMounted) {
            if (embedded) navigation.navigate('Paywall', { source: 'serum_direct' });
            else navigation.replace('Paywall', { source: 'serum_direct' });
          }
          return;
        }
        if (isMounted) { readRef.current = reloadData; fetchData(); }
        // CE-5: the first opening of the curve (Premium only, so after the check above) shows the cards.
        const user = isMounted ? await getCachedUser().catch(() => null) : null;
        if (isMounted && await takeFirstOpen(AsyncStorage, user && user.id) && isMounted) setCardsOpen(true);
      })();
      return () => { isMounted = false; readRef.current = null; viewReadyRef.current = false; };
    }, [navigation, embedded])
  );
  // DV-072 C review: a sync / import / dose or protocol change re-reads the protocols and the Dose
  // log while the curve is focused (debounced), so the ticks never go stale.
  useEffect(() => curveReloadOnSync(addSyncListener, () => { if (readRef.current) readRef.current().catch(() => {}); }), []);

  const userIdRef = useRef(null);
  // The data the chart is built from, read from the database (no view, no selection).
  function readCurveData(userId) {
    // Blends (Wolverine/Glow/KLOW) are expanded into one virtual protocol per
    // component, its dose split from the logged blend dose by the common ratio
    // (lib/compounds BLEND_RATIOS); each component charts its own line. IU-dosed
    // mass compounds, compounds without reliable half-life data and protocols with
    // no dose are NAMED on screen, never dropped silently (lib/serumModel).
    // A-83: active protocols first, then the ones ended inside the longest past window — their
    // past only (lib/schedule stops at the end), named "· ended".
    const split = splitCurveProtocols(curveHistoryProtocols(getHistoryProtocols(userId)), t);
    const { iu, noData, noDose, oral } = split;
    // Same-named rows (two runs of one compound) carry their own dates (lib/serumModel curveLabels).
    const protocols = curveLabels(split.active, { t, language, timeFormat });
    // Distinct blood-exam dates (most recent first) to cross-reference against.
    const marks = getBiomarkers(userId) || [];
    const labDates = [...new Set(marks.map(m => m.report_date).filter(Boolean))].sort().reverse();
    // AD-96 B: the Dose log over the whole look-back (967 days, spec PK-15) — the past of every line
    // is drawn from its Taken rows (lib/serumModel curvePlan); the rows also mark the hollow ticks.
    let doseLogs = [];
    try {
      doseLogs = getLogsSince(userId, new Date(Date.now() - CURVE_LOG_LOOKBACK_DAYS * 24 * 3600 * 1000).toISOString()) || [];
    } catch { doseLogs = []; }
    return { protocols, notCharted: { iu, noData, noDose, oral }, doseLogs, labDates };
  }

  // On focus: the data AND the view exactly as the user left it.
  async function fetchData() {
    const user = await getCachedUser();
    if (!user) return;
    userIdRef.current = user.id;
    const savedView = await loadCurveView(user.id);
    const d = readCurveData(user.id);
    const entryOf = (p) => curveEntryOf(p);
    setNotCharted(d.notCharted);
    setProtocols(d.protocols);
    // Opens exactly as the user left it (lib/curveView, founder 2026-10-02): the remembered
    // compounds still on the chart (one unit per chart), Combined and the horizon; nothing
    // remembered or valid → the first compound. Reading the view writes nothing.
    // DB-3: a depot-only ester has its own axis (lib/serumModel curveAxisKind), like mg and IU.
    const u = (id) => { const p = d.protocols.find(x => x.id === id); return p ? curveAxisKind(entryOf(p)) : null; };
    const view = restoreCurveView({ saved: savedView, active: d.protocols, unitOf: u });
    setSelectedIds(view.selectedIds);
    setShowCombined(view.showCombined);
    setFutureDays(view.futureDays);
    setHoursChoice(view.hours);
    setLabDates(d.labDates);
    setDoseLogs(d.doseLogs);
    curveNoticeShown(getHistoryProtocols(user.id) || []).then(setNoticeOn).catch(() => setNoticeOn(false));
    // From here a reload may run: its selection updater queues after this view.
    viewReadyRef.current = true;
  }

  // What the chart shows now, for a reload (a ref: the listener outlives renders).
  const curRef = useRef(null);
  curRef.current = { protocols, notCharted, doseLogs, labDates, selectedIds };
  // On a sync / dose / protocol event: the data only. The selection stays exactly as it is (minus
  // protocols that are gone — founder rule, the curve keeps the last selection); the saved view is
  // never restored here; unchanged data sets no state (lib/curveReload curveReloadPatch).
  async function reloadData() {
    if (!viewReadyRef.current) return;
    const user = await getCachedUser();
    if (!user || !curRef.current || !viewReadyRef.current) return;
    const fresh = readCurveData(user.id);
    const patch = curveReloadPatch(curRef.current, fresh);
    if ('notCharted' in patch) setNotCharted(patch.notCharted);
    if ('protocols' in patch) setProtocols(patch.protocols);
    // A functional updater (never the curRef snapshot): a tap that landed meanwhile is kept, and the
    // same array comes back when nothing changed (no state change).
    setSelectedIds((prev) => keepSelection(prev, fresh.protocols));
    if ('labDates' in patch) setLabDates(patch.labDates);
    if ('doseLogs' in patch) setDoseLogs(patch.doseLogs);
  }

  // One muted line per reason a compound isn't on the curve.
  function notChartedLines() {
    const out = [];
    if (notCharted.noData.length) out.push(t('curve_not_charted').replace('{names}', notCharted.noData.join(', ')));
    if (notCharted.iu.length) out.push(t('curve_not_charted_iu').replace('{names}', notCharted.iu.join(', ')));
    if (notCharted.noDose.length) out.push(t('curve_not_charted_nodose').replace('{names}', notCharted.noDose.join(', ')));
    if (notCharted.oral && notCharted.oral.length) out.push(t('curve_not_charted_oral').replace('{names}', notCharted.oral.join(', ')));
    return out;
  }

  // The axis a protocol charts on ('mg', 'IU', or 'mg:depot' for a depot-only ester, DB-3).
  function unitOf(id) {
    const p = protocols.find(x => x.id === id);
    return p ? curveAxisKind(curveEntryOf(p)) : 'mg';
  }

  // Only a change the user makes is remembered (per user), never the opening itself.
  function rememberView(patch) {
    saveCurveView(userIdRef.current, patch).then(() => notifyDataChanged('curve')).catch(() => {});
  }
  function nextSelection(prev, id) {
    if (prev.includes(id)) {
      // Never allow zero selected — keep the last one.
      return prev.length === 1 ? prev : prev.filter(x => x !== id);
    }
    // mg and IU can't share one axis: picking a compound in the other unit
    // starts a new selection with it.
    if (prev.length && unitOf(prev[0]) !== unitOf(id)) return [id];
    return [...prev, id];
  }
  function toggle(id) {
    const next = nextSelection(selectedIds, id);
    setSelectedIds(next);
    rememberView({ selectedIds: next });
  }
  function changeCombined(v) {
    setShowCombined(v);
    rememberView({ showCombined: !!v });
  }
  function changeHours(h) {
    setHoursChoice(h);
    rememberView({ hours: h });
  }
  function changeHorizon(d) {
    setFutureDays(d);
    rememberView({ futureDays: d });
  }

  const chartWidth = Math.min(windowWidth, CONTENT_MAX_WIDTH) - 32 - 32; // screen gutter + card padding
  const AXIS_W = 38;            // left gutter for mg labels
  // The Now annotation sits in its own band above the plot (lib/serumModel curveChartLayout), never over the lines.
  const nowLines = nowLabelLines(t('curve_lg_estimate'));
  const layout = curveChartLayout(220, nowLines.length);
  const chartHeight = layout.chartHeight;
  const PLOT_TOP = layout.plotTop;       // headroom above the peak, below the annotation band
  const PLOT_BOTTOM = layout.plotBottom; // room for the scheduled-dose ticks under the axis
  const plotLeft = AXIS_W;
  const plotRight = chartWidth;
  const selectedEntries = useMemo(() => protocols.filter(p => selectedIds.includes(p.id)).map(p => curveEntryOf(p)), [protocols, selectedIds]);
  const hourMode = useHoursWindow({ entries: selectedEntries });
  const hourWin = hourMode ? hoursSplit(hoursChoice) : null;
  // Founder 2026-10-27: "Estimar em uma data" is days only — a date picked before never steers the hours curve.
  useEffect(() => { if (hourMode && readoutDate) setReadoutDate(null); }, [hourMode, readoutDate]);
  const stepMs = hourMode ? 3600 * 1000 : STEP_HOURS * 3600 * 1000;

  // Shared plot mappers. Scale to a "nice" ceiling (plotMax) that sits ABOVE the
  // peak, so the highest spike never clips the top edge; set just after `model`.
  let plotMax = 1;
  const yForLevel = (lv) => PLOT_BOTTOM - (lv / plotMax) * (PLOT_BOTTOM - PLOT_TOP);
  const xForIndex = (i) => {
    const n = model ? model.nSteps : 1;
    return plotLeft + (i / (n || 1)) * (plotRight - plotLeft);
  };

  // DV-148: while the curve is in front, Now moves every minute (the model below recomputes).
  const isFocused = useIsFocused();
  const { minuteKey } = useClock({ everyMinute: true, enabled: isFocused });

  // One decay series per selected compound, all on a SHARED time axis and a
  // SHARED vertical scale (max across every selected series) so overlaid curves
  // are directly comparable.
  const model = useMemo(() => {
    const selected = protocols.filter(p => selectedIds.includes(p.id));
    // DV-148: minuteKey (below) moves Now along while the screen stays open.
    if (!selected.length) return null;
    const now = Date.now();
    // The 6h sampling grid is aligned to 00/06/12/18 local time; DV-068: doses are not
    // snapped onto it — every dose instant and Now are samples too (curveSampleTimes), so a
    // fast compound (t½ ≲ 2h) draws its spike at its real time and the line ends on Now.
    const { start, end } = curveTimeWindow({ hours: hourMode ? hoursChoice : 0, now, pastDays, futureDays });
    const nSteps = Math.round((end - start) / stepMs);

    // AD-96 B (docs/specs/curve-logged-doses.md): the past from the doses logged as Taken (at their
    // exact time), the part before the protocol was added from its start date, the future from the
    // plan at its own dose times (lib/serumModel curvePlan). The charted protocols are the siblings a
    // Restart's declared part must not overlap (R12).
    const curveData = { logs: doseLogs, siblings: protocols };
    const base = selected.map(p => {
      const entry = curveEntryOf(p);
      const plan = curvePlan(p, entry, start, end, now, curveData);
      return { p, entry, doses: plan.doses, planned: plan.planned };
    });
    // Each line is sampled at the grid, Now, the date estimate (its dot sits on the line) and ONLY
    // its own dose instants (none for a long rise; merged to the plot's pixels past 30 days) —
    // lib/serumModel lineSamples / curveDoseInstants.
    const readoutAt = readoutMoment(readoutDate || todayISO(), todayISO(), now);
    const ctx = { start, stepMs, nSteps, now, plotPx: plotRight - plotLeft, extraTimes: [readoutAt] };

    const series = base.map(({ p, entry, doses, planned }) => {
      const doseMg = doseInCurveUnit(parseDecimal(p.dose), p.dose_unit, entry) || 0;
      const halfLifeMs = entry.hours * 3600 * 1000;
      // DB-1…DB-9 (docs/specs/dose-in-body.md): the line is the amount in the body (lib/doseInBody) — the upper
      // edge, with the lower edge where the studies disagree (a band); a depot-only ester draws what is still at
      // the injection site. A-93: sorted doses in a moving window (lib/curveSampling).
      const lines = bodyLines(entry);
      const bs = bodyLineSamples(lines, doses, doseMg, ctx, amountFraction);
      const { points, pre, xs, times, instants } = bs;
      // The body level at this moment, for the numbers; nowLevel is the drawn line's own value (the Now dot).
      const body = bodyLevel(lines, doses, doseMg, entry, now, levelAt);
      const nowLevel = levelAt(bs.mainDoses, doseMg, bs.mainEntry, now);
      const dosesInWindow = doses.filter(ts => ts >= start && ts <= now).length;
      // A-160 (founder 2026-10-26, option B): the doses that still add at least 1% of their amount to
      // the level now (lib/serumModel dosesInLevel) — the number beside the level; with AD-96 B the
      // logged doses (and the declared part), never a planned one.
      const levelDoses = doses.filter((ts) => dosesInLevel([ts], entry, now) === 1);
      return {
        id: p.id,
        p,
        name: seriesName(p, t),
        compound: compoundName(p, t),
        color: displayColor(p.color) || colors.data,
        fromBlend: !!p.__blend,
        entry,
        points,
        pre,
        xs,
        times,
        instants,
        nowLevel,
        lines,
        body,
        parent: lines.parent,
        drawKind: bs.drawKind,
        loPoints: bs.loPoints,
        loPre: bs.loPre,
        mainEntry: bs.mainEntry,
        mainDoses: bs.mainDoses,
        loEntry: bs.loEntry,
        loDoses: bs.loDoses,
        peakHi: Math.max(0, ...points),
        peakLo: bs.loPoints ? Math.max(0, ...bs.loPoints) : null,
        dosesInWindow,
        levelDoses,
        dosesInLevel: levelDoses.length,
        doses,       // the drawn dose timestamps (logged past + plan), for date-readout math
        // DV-072 C / R16: a tick per planned dose; hollow when the Dose log does not show it as Taken.
        ticks: doseTicks(p, planned, doseLogs, now),
        curveData,
        doseMg,
        unit: curveUnit(entry),
        halfLifeMs,
      };
    });

    // Auto-group by shared active substance (e.g. two testosterone esters).
    // A "combined" line sums the point-by-point levels of a group's members —
    // meaningful only within one active substance, which is why ungrouped
    // compounds (no `substance` tag) never contribute to a total.
    const bySubstance = {};
    for (const ser of series) {
      const sub = ser.entry.substance;
      if (!sub) continue;
      (bySubstance[sub] ||= []).push(ser);
    }
    // Computed only while Combined is shown (re-review: it was re-sampled even when hidden).
    const combined = !showCombined ? [] : Object.entries(bySubstance)
      .filter(([, members]) => members.length >= 2)
      .map(([sub, members]) => {
        // Point by point; no second pass when no member has dose instants (lib/serumModel).
        // DB-9: the body edges add edge to edge (one parent, one elimination; lib/serumModel bodyCombinedLine).
        const { points, pre, xs, loPoints, loPre, drawKind } = bodyCombinedLine(members, ctx, amountFraction);
        const nowLevel = members.reduce((sum, m) => sum + m.nowLevel, 0);
        const body = addBodyLevels(members.map((m) => m.body));
        return { id: `combined:${sub}`, substance: sub, members: members.map(m => m.id), memberDoses: members.map(m => m.doseMg), points, pre, xs, loPoints, loPre, drawKind, nowLevel, body, parent: members[0].parent };
      });

    // Shared vertical scale spans the individual series and, when shown, the
    // (taller) combined totals — so every line is directly comparable.
    let max = series.reduce((m, ser) => Math.max(m, ...ser.points), 0);
    if (showCombined) max = combined.reduce((m, c) => Math.max(m, ...c.points), max);
    // Every line under a thousandth of ITS OWN display unit in the whole window (an old dose's tail): nothing to
    // draw — the empty-chart state, never an axis of "0,000000" (lib/serumModel curveDrawMax; council 2026-11-01:
    // judged per line, so a 0.5 mcg BPC-157 line still draws beside an mg compound).
    const lineFactor = (doses) => displayScale(series[0] ? series[0].unit : 'mg', doses).factor;
    const drawLines = [
      ...series.map((ser) => ({ max: Math.max(0, ...ser.points), factor: lineFactor([ser.doseMg]) })),
      ...combined.map((c) => ({ max: Math.max(0, ...c.points), factor: lineFactor(c.memberDoses) })),
    ];
    max = curveDrawMax(max, lineFactor(series.map((ser) => ser.doseMg)), drawLines);
    // Exact position of this moment (fractional step) — the Now marker and dots
    // sit here, at the same exact level the numbers show.
    const nowF = Math.min(nSteps, (now - start) / stepMs);
    // DV-068: Now is a sample, so the solid estimate ends exactly there (a dose later today is
    // never drawn solid) and the dashed projection starts there.
    const nowIdx = nowF;
    // A-30 (a): before this moment the lines are estimated from the start date (declared history).
    const estBefore = estimatedBeforeMs(selected, start);
    // The Combined toggle shows whenever a same-substance group exists (also while it is off).
    const hasGroups = Object.values(bySubstance).some(members => members.length >= 2);
    return { series, combined, hasGroups, max, nowIdx, nowF, nSteps, start, now, estBefore, unit: series[0] ? series[0].unit : 'mg' };
  }, [protocols, selectedIds, t, colors.data, showCombined, futureDays, pastDays, doseLogs, plotLeft, plotRight, readoutDate, hourMode, hoursChoice, stepMs, minuteKey]);

  // Part 17 (prototype curveScreen): three grid lines — 0, half the peak, the peak — on an
  // axis whose top is the peak × 1.12, so the highest spike never clips the top edge.
  const disp = displayScale(model ? model.unit : 'mg', model ? model.series.map((ser) => ser.doseMg) : []);
  const dispF = disp.factor;
  // Pharmacometrician 2026-11-01: each compound's own number in its own unit (250 mcg next to 2 mg reads
  // "16 mcg", not "< 0,1 mg"); the axis and the peak keep the shared unit.
  // DB-9 (docs/specs/dose-in-body.md): the body level in the same words everywhere — "entre X e Y mg de
  // testosterona", "no máximo X", "Parte já no corpo: sem estudo" — and the depot layer's own line.
  const bodyOpts = (ser) => ({ t, language, unit: model ? model.unit : 'mg', parent: ser.parent, doses: ser.memberDoses || [ser.doseMg] });
  const bodyText = (ser, lv) => bodyLevelText(lv, bodyOpts(ser));
  const bodyDepot = (ser, lv) => depotText(lv, bodyOpts(ser));
  const ticksRaw = curveTicks(model ? model.max * dispF : 0);
  const ticksY = { top: ticksRaw.top / dispF, ticks: ticksRaw.ticks.map((v) => v / dispF) };
  if (model && model.max > 0) plotMax = ticksY.top;

  const nowX = model ? xForIndex(model.nowF) : plotLeft;
  // The x-axis labels: each under its own tick, Now centred on its line, none dropped, a label that would touch another
  // moves one row down (measured widths; lib/curveAxis).
  // E-A label geometry: two lines of 10 pt, left of the Now line as in the approved picture (lib/serumModel).
  const nowLabel = (() => {
    const lines = nowLines;
    return { lines, ...nowLabelPlacement(lines, nowX, plotLeft), y0: layout.labelY0 };
  })();
  const axisPos = axisPlacement({ plotW: axisW, nowCenter: nowX - AXIS_W, nowW: axisNowW, leftW: axisLeftW, rightW: axisRightW });
  const single = model && model.series.length === 1 ? model.series[0] : null;
  // One compound draws in data blue (prototype curveScreen); several keep their protocol colors. DB-3: a depot-only
  // ester alone draws in the depot colour (what is still at the injection site, never the body).
  const lineColor = (ser) => (single ? (ser.drawKind === 'depotOnly' ? colors.depot : colors.data) : ser.color);
  const heroParts = single ? bodyLevelParts(single.body, bodyOpts(single)) : null;
  // The peak on the range line, in the body's words: a band's edges, a ceiling's "no máximo"; none where the line
  // is the depot (it is not the body).
  const peakText = (() => {
    if (!model || !(model.max > 0) || model.series.some((x) => x.drawKind === 'depotOnly')) return null;
    if (single) {
      if (single.drawKind === 'band') return bodyText(single, { kind: 'band', lo: single.peakLo, hi: single.peakHi });
      if (single.drawKind === 'ceiling') return bodyText(single, { kind: 'ceiling', hi: single.peakHi });
      return '≈ ' + bodyText(single, { kind: 'value', hi: single.peakHi });
    }
    const top = sig2(model.max * dispF, language);
    const u = unitText(disp.unit, language);
    if (model.series.some((x) => x.drawKind !== 'value')) return t('body_at_most').replace('{v}', top).replace('{unit}', u);
    return `≈ ${top}\u00A0${u}`;
  })();

  // ── Date readout (cross-reference a blood-draw date) ──
  const now = Date.now();
  // Same aligned origin as the model's sample grid, so the readout marker sits
  // exactly where the curve's samples are.
  const winStart = model ? model.start : curveTimeWindow({ hours: hourMode ? hoursChoice : 0, now, pastDays, futureDays }).start;
  const winEnd = curveTimeWindow({ hours: hourMode ? hoursChoice : 0, now, pastDays, futureDays }).end;
  const readoutISO = readoutDate || todayISO();
  // DV-158 (DL-35): the wheel and the bloodwork chips stop at the oldest date the window reaches.
  const oldestReadout = curveOldestReadoutISO(todayISO());
  const labChips = labDates.filter((d) => d >= oldestReadout);
  // DV-068: today reads at THIS moment (same as the Est. level stat); any other date at its own
  // local noon, exact (doses are no longer on the 6 h grid, so neither is the readout).
  const readoutT = readoutMoment(readoutISO, todayISO(), model ? model.now : now);
  // Estimated mg of one series at an arbitrary timestamp (direct decay sum).
  // DB-9: the drawn line's own value (the body's upper edge, or the depot) — where the date dot sits.
  const levelAtDate = (ser, T) => levelAt(ser.mainDoses, ser.doseMg, ser.mainEntry, T);
  // The date estimate (lib/serumModel levelOnDate): the drawn doses inside the longest window; a
  // date past the projection or before that window uses its own doses up to that date (the logged
  // past and the plan, AD-96 B), with the full history before it (curve fix 2).
  // DB-9: the body level on that date, from the same doses (lib/serumModel bodyOnDate).
  const readoutBody = (ser, T) => (model ? bodyOnDate(ser.p, ser.entry, ser.doseMg, ser.doses, T, model.now, winEnd, ser.curveData) : null);
  // Part 19: the next three days with a planned dose, as chips (a dose of today already logged
  // leaves today out, R7).
  const upcoming = useMemo(
    () => upcomingDoseDays(protocols.filter(p => selectedIds.includes(p.id)), Date.now(), 3, 180, { logs: doseLogs, siblings: protocols }),
    [protocols, selectedIds, doseLogs],
  );
  const chipDay = (iso) => formatDate(iso, language, 'weekdayDayMonth');
  const customDate = !!readoutDate && !upcoming.includes(readoutDate) && !labDates.includes(readoutDate);
  const pickDate = (iso) => setReadoutDate(prev => (prev === iso ? null : iso));
  const seriesById = {};
  if (model) for (const ser of model.series) seriesById[ser.id] = ser;
  // Marker x only when the readout date sits inside the plotted window.
  const readoutInWindow = readoutT >= winStart && readoutT <= winEnd;
  const readoutX = model ? xForIndex((readoutT - winStart) / stepMs) : plotLeft;
  const isToday = readoutISO === todayISO();
  const readoutShort = formatDate(readoutISO, language, 'dayMonth');

  // ── Motion ─────────────────────────────────────────────────────
  const reduceMotion = useReducedMotion();
  const geo = useMemo(() => ({ L: plotLeft, R: plotRight, T: PLOT_TOP, B: PLOT_BOTTOM }), [plotLeft, plotRight, PLOT_TOP, PLOT_BOTTOM]);
  const clock = useSharedValue(reduceMotion ? C_TOTAL : 0);
  const domainN = useSharedValue(1);
  const yMaxS = useSharedValue(1);
  const staticK = useSharedValue(1);   // grid/labels/markers — dip during a rescale
  const ready = useSharedValue(0);     // hides the animated layer until its scale is set
  const introPlayedRef = useRef(false);
  const introDoneRef = useRef(!!reduceMotion);
  const prevHorizonRef = useRef(futureDays);
  const lastModelRef = useRef(null);
  const [introFx, setIntroFx] = useState(null); // { drops:[], hitsSingle:[], showDrop }
  const introTimerRef = useRef(null);
  // Jump the opening moment to its end (a tap, or the model changing under it).
  const finishIntro = () => {
    if (introDoneRef.current) return;
    clearTimeout(introTimerRef.current);
    cancelAnimation(clock); clock.value = C_TOTAL; introDoneRef.current = true; setIntroFx(null);
  };
  useEffect(() => () => clearTimeout(introTimerRef.current), []);

  // Opening moment: plays once per screen open, the first time there's a model.
  useEffect(() => {
    if (!model || introPlayedRef.current) return;
    introPlayedRef.current = true;
    domainN.value = model.nSteps; yMaxS.value = plotMax; ready.value = 1;
    if (reduceMotion || model.max <= 0) { clock.value = C_TOTAL; introDoneRef.current = true; return; }
    const w = plotRight - plotLeft, h = PLOT_BOTTOM - PLOT_TOP;
    const drops = [];
    const hitsSingle = [];
    for (const ser of model.series) {
      for (let i = 0; i < ser.doses.length; i++) {
        const ts = ser.doses[i];
        const idx = (ts - model.start) / stepMs;
        if (idx < 0 || idx > model.nowIdx || model.nowIdx <= 0) continue;
        const hit = C_DRAW * invInOutSine(idx / model.nowIdx);
        drops.push({ key: `${ser.id}-${i}`, hit, color: lineColor(ser), x: plotLeft + (idx / model.nSteps) * w, y: PLOT_BOTTOM - (levelAtDate(ser, ts) / plotMax) * h });
        if (single && ser.id === single.id) hitsSingle.push(hit);
      }
    }
    // Keep it legible: every dose drops in for a normal schedule; a dense one
    // (many daily compounds) gets pulses only, and a very dense one nothing.
    const showDrop = drops.length <= 24;
    setIntroFx({ drops: drops.length <= 60 ? drops : [], hitsSingle, showDrop });
    clock.value = 0;
    clock.value = withTiming(C_TOTAL, { duration: C_TOTAL, easing: Easing.linear });
    // A-136 (5): the end lands the clock on C_TOTAL too, so a reveal animation dropped or cut
    // before its last frame can never leave the projection half drawn.
    introTimerRef.current = setTimeout(() => { cancelAnimation(clock); clock.value = C_TOTAL; introDoneRef.current = true; setIntroFx(null); }, C_TOTAL + 50);
  }, [model]);

  // Later changes (skips the first run, which the intro owns): a new horizon rescales smoothly; anything else (selection,
  // combined toggle, refetch) just re-draws at its scale.
  useEffect(() => {
    if (!model || !introPlayedRef.current) return;
    const horizonChanged = prevHorizonRef.current !== futureDays;
    prevHorizonRef.current = futureDays;
    // Any change mid-intro (selection, toggle, horizon, refetch) ends it: the
    // queued drops belong to the old model.
    const modelChanged = lastModelRef.current !== null && lastModelRef.current !== model;
    lastModelRef.current = model;
    if (modelChanged || horizonChanged) finishIntro();
    if (!horizonChanged || reduceMotion) { domainN.value = model.nSteps; yMaxS.value = plotMax; return; }
    const ease = { duration: 480, easing: Easing.inOut(Easing.cubic) };
    domainN.value = withTiming(model.nSteps, ease);
    yMaxS.value = withTiming(plotMax, ease);
    staticK.value = withSequence(withTiming(0, { duration: 90 }), withDelay(390, withTiming(1, { duration: 200 })));
  }, [model, plotMax, futureDays]);

  const mNow = model ? model.nowIdx : 0;
  const mNowF = model ? model.nowF : 0;
  const mN = model ? model.nSteps : 1;
  // Android crash S25 2026-11-06 (+7d → +30d): react-native-svg draws a group whose opacity is not 1 through a
  // layer bitmap that can be null (GroupView.drawGroup, 15.12.1). So no Svg group carries an opacity: each
  // faded layer is its own Svg inside an Animated.View, and these fades are view styles (a plain view alpha).
  const gridFade = useAnimatedStyle(() => ({ opacity: staticK.value }));
  const markerFade = useAnimatedStyle(() => {
    const m = clamp01((clock.value - (C_DRAW + C_RISE + C_PROJ)) / 220);
    return { opacity: Math.min(staticK.value, m) };
  });
  const readoutFade = useAnimatedStyle(() => {
    const m = clamp01((clock.value - (C_DRAW + C_RISE + C_PROJ)) / 220);
    return { opacity: Math.min(staticK.value, m) };
  });
  const axisStyle = useAnimatedStyle(() => ({
    opacity: Math.min(staticK.value, clamp01((clock.value - C_DRAW) / C_RISE)),
  }));
  const zoneProps = useAnimatedProps(() => {
    const x = plotLeft + (mNowF / domainN.value) * (plotRight - plotLeft);
    const p0 = C_DRAW + C_RISE;
    const k = eOutCubic(clamp01((clock.value - p0) / C_PROJ));
    return { x, width: Math.max(0, (plotRight - x) * k), opacity: ready.value };
  }, [mNowF, plotLeft, plotRight]);
  const nowLineProps = useAnimatedProps(() => {
    const x = plotLeft + (mNowF / domainN.value) * (plotRight - plotLeft);
    const k = eOutCubic(clamp01((clock.value - C_DRAW) / C_RISE));
    return { x1: x, x2: x, y1: PLOT_BOTTOM - (PLOT_BOTTOM - PLOT_TOP) * k, y2: PLOT_BOTTOM, opacity: k > 0 ? ready.value : 0 };
  }, [mNowF, plotLeft, plotRight]);

  // Single-compound stats count along with the pen.
  const singlePts = single ? single.points : null;
  const singlePre = single ? single.pre : null;
  const singleNow = single ? single.nowLevel : 0;
  const modelXs = single ? single.xs : null;
  // A-160: the count runs with the pen over the in-level doses drawn in the window, from the ones
  // before it (those are already in the level when the line starts).
  const singleDoseIdx = useMemo(() => {
    if (!single || !model) return [];
    return single.levelDoses
      .map((ts) => (ts - model.start) / stepMs)
      .filter((i) => i >= 0 && i <= model.nowIdx);
  }, [single, model]);
  const singleLevelPre = single && model ? single.levelDoses.filter((ts) => ts < model.start).length : 0;
  const statLevel = useDerivedValue(() => {
    if (!singlePts || !modelXs) return 0;
    const rev = Math.min(revealAt(clock.value, mNow, mN), mNow);
    // Counts along with the pen, then settles on the exact level at this moment.
    return rev >= mNow ? singleNow : levelAtStep(singlePts, singlePre, modelXs, rev);
  }, [singlePts, singlePre, modelXs, singleNow, mNow, mN]);
  const statDoses = useDerivedValue(() => {
    const rev = Math.min(revealAt(clock.value, mNow, mN), mNow);
    let c = singleLevelPre;
    for (let i = 0; i < singleDoseIdx.length; i++) if (singleDoseIdx[i] <= rev + 1e-6) c++;
    return c;
  }, [singleDoseIdx, singleLevelPre, mNow, mN]);
  const hitsSingle = introFx ? introFx.hitsSingle : [];
  const statBump = useAnimatedStyle(() => ({ transform: [{ scale: bumpScale(clock.value, hitsSingle, 500, 0.12) }] }), [hitsSingle]);
  const unitLbl = unitText(disp.unit, language); // A-134: UI / IE in the app language; mcg under 1 mg
  // DB-9: 2 significant figures below 10, as lib/doseInBody sig2 (0,081 never reads 0,1).
  const numFmt = (v) => { 'worklet'; const x = v * dispF; if (!isFinite(x) || x <= 0) return '0'; if (x < 0.001) return '< 0' + decSep + '001'; const r = Number(x.toPrecision(2)); if (r >= 10) return String(Math.round(x)); const dg = Math.max(0, 1 - Math.floor(Math.log10(r) + 1e-12)); return r.toFixed(dg).replace('.', decSep); };
  const cntFmt = (v) => { 'worklet'; return String(Math.round(v)); };

  // Dropdown button label: the single compound's name, or "N compounds".
  const selCount = selectedIds.length;
  const buttonLabel = single
    ? single.name
    : `${selCount} ${t('curve_compounds_label')}`;

  // Evidence tier as an outline tag (DESIGN.md §5: no tinted chips); "no human data"
  // in attention so it stands out as the weakest basis.
  const tierCfg = {
    clinical: { fg: colors.ink2, border: colors.line, label: t('curve_tier_clinical') },
    studied: { fg: colors.ink2, border: colors.line, label: t('curve_tier_studied') },
    estimated: { fg: colors.attention, border: colors.attention, label: t('curve_tier_estimated') },
  };
  const backLabel = embedded ? null : backLabelFor(navigation, t);
  // AnimatedNumber is a fixed-width field: size it to the settled value so it never clips.
  // fontScale: from useWindowSize above, so the numbers re-fit when the system text size changes.
  const numW = (str) => numberWidth(str, 34, fontScale);
  // Part 18: the Est. level field is as wide as the number actually drawn (measured from a
  // hidden copy), so its unit sits right next to the digits as in the prototype ("0.4 mg").
  const [levelW, setLevelW] = useState(null);
  const hl = single ? halfLifeParts(single.entry.hours, language, du) : null;
  // One plain-language note per compound on how this model draws it.
  const noteFor = (ser) => {
    if (ser.entry.tmaxHours) {
      // Oil-depot / SC-depot compounds: modeled rise to a published median peak.
      const lb = tmaxLabels(ser.entry, du, language);
      return lb.range ? t('curve_absorption_note').replace('{name}', ser.name).replace('{peak}', lb.peak).replace('{range}', lb.range)
        : t('curve_absorption_note_norange').replace('{name}', ser.name).replace('{peak}', lb.peak);
    }
    // Depot esters WITHOUT a published peak time are drawn as instant: say so, so
    // they aren't read against the modeled rise of e.g. Cypionate.
    if (ser.entry.substance && ser.entry.hours >= 24) return t('curve_instant_note').replace('{name}', ser.name);
    // Compounds that clear between 6h samples draw a spike per dose, not a build-up.
    if (ser.entry.hours < STEP_HOURS) return t('curve_fast_note').replace('{names}', ser.name);
    return null;
  };
  const dateLong = (iso) => formatDate(iso, language, 'weekdayDayMonthYear');
  // The short-compound note (curve_fast_note) shows outside the collapsed model notes (council 2026-10-27).
  // A short compound with a label rise keeps the approved note visible; its rise note stays in the model notes.
  const isFastNote = (ser) => !(ser.entry.substance && ser.entry.hours >= 24) && ser.entry.hours < STEP_HOURS;
  // Founder 2026-11-01 (option A): a compound with no human study is named under the chart, with where its
  // estimate comes from; in a chart in days, why its line falls to zero within hours (lib/curveEvidence).
  const noStudy = model ? noStudyWarning(model.series, { hourMode, t }) : null; // also on an empty chart (no dose in the window)
  // DB-2 / DB-3 / DB-6: where each body number comes from, under the chart (lib/doseInBody bodyNoteKeys) — the
  // band's studies, F = 1 for IM oil, the depot drawn alone, a ceiling; named per compound when several.
  const bodyNotes = (() => {
    if (!model) return [];
    const seen = new Set();
    const out = [];
    for (const ser of model.series) {
      for (const n of bodyNoteKeys(ser.lines, ser.body, ser.doseMg, language)) {
        const text = t(n.key).replace('{pct}', n.pct || '');
        const line = model.series.length > 1 && n.key !== 'body_depot_note' ? `${ser.compound}: ${text}` : text;
        if (seen.has(line)) continue;
        seen.add(line);
        out.push({ id: `${ser.id}-${n.key}`, text: line });
      }
    }
    return out;
  })();
  const fastNotes = model && model.max > 0 ? model.series.filter(isFastNote)
    .filter((ser, i, all) => all.findIndex((o) => o.compound === ser.compound) === i) // a compound once, by its own name
    .map((ser) => ({ id: ser.id, text: t('curve_fast_note').replace('{names}', ser.compound) })) : [];

  // CE-1 / CE-2 / CE-4 (docs/design/curve-explained.html section 1): the name with the help mark at the
  // end of its row, the Bateman line under it, then the fixed sentence.
  const titleBlock = (
    <View>
      <View style={s.titleRow}>
        <WholeWordText style={[s.title, s.titleText]} accessibilityRole="header">{t('body_card_dosing_title')}</WholeWordText>
        <HelpMark onPress={() => setCardsOpen(true)} />
      </View>
      <WholeWordText style={s.titleSub}>{t('curve_sub')}</WholeWordText>
      <WholeWordText style={s.titleFixed}>{t('curve_fixed')}</WholeWordText>
    </View>
  );
  // CE-5: "Saiba mais" opens the FAQ at the curve's questions, once the sheet has gone.
  const openLearnMore = () => { setCardsOpen(false); const r = learnMoreRoute(); setTimeout(() => navigation.navigate(r.route, r.params), 300); };

  return (
    <SafeAreaView style={s.container} edges={embedded ? [] : TAB_SCREEN_EDGES}>
      {embedded ? <View style={s.navEmbedded} /> : (
        <View style={s.nav}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel={t('common_back')}
          >
            <View style={s.backRow}>
              <View style={s.backChev}><RowChevron color={colors.ink} /></View>
              <WholeWordText style={s.back}>{backLabel}</WholeWordText>
            </View>
          </TouchableOpacity>
        </View>
      )}

      {protocols.length === 0 ? (
        <View style={{ flex: 1 }}>
          <View style={{ paddingHorizontal: 16 }}>{titleBlock}</View>
          <View style={s.emptyWrap}>
            <View style={s.emptyIcon}><FeatureIcon name="curve" size={44} color={colors.ink3} /></View>
            <WholeWordText style={s.emptyTitle}>{t('curve_empty_title')}</WholeWordText>
            {notChartedLines().length ? (
              notChartedLines().map((line, i) => <WholeWordText key={line} style={[s.emptySub, i > 0 && { marginTop: 8 }]}>{line}</WholeWordText>)
            ) : (
              <WholeWordText style={s.emptySub}>{t('curve_empty_sub')}</WholeWordText>
            )}
          </View>
        </View>
      ) : (
        <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
          {titleBlock}

          {/* Compound picker row (.pickrow) — opens the multi-select sheet */}
          <TouchableOpacity
            style={s.pickrow}
            activeOpacity={0.7}
            onPress={() => setPickerOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={t('curve_choose_title')}
          >
            {model && model.series.map(ser => <View key={ser.id} style={[s.dot, { backgroundColor: ser.color }]} />)}
            <WholeWordText style={s.pickText} numberOfLines={2}>{buttonLabel}</WholeWordText>
            <Svg width={18} height={18} viewBox="0 0 24 24">
              <Path d="M6.5 9.5 12 15l5.5-5.5" fill="none" stroke={colors.ink3} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          </TouchableOpacity>
          {notChartedLines().map(line => <WholeWordText key={line} style={s.notCharted}>{line}</WholeWordText>)}

          {/* AD-96 B copy, option B (founder 2026-10-26): for accounts that had the old curve, a card
              above the chart until "Got it" — facts only, never a judgement of the level (lib/curveNotice) */}
          {noticeOn ? (
            <View style={s.noticeCard}>
              <View style={s.noticeHead}>
                <FeatureIcon name="info" size={18} color={colors.ink2} />
                <WholeWordText style={s.noticeTitle}>{t('curve_logged_notice_title')}</WholeWordText>
              </View>
              <WholeWordText style={s.noticeBody}>{t('curve_logged_notice_body')}</WholeWordText>
              <TouchableOpacity
                onPress={() => { setNoticeOn(false); dismissCurveNotice(); }}
                style={s.noticeBtn}
                accessibilityRole="button"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <DecoratedText style={s.noticeBtnText}>{t('curve_logged_notice_ok')}</DecoratedText>
              </TouchableOpacity>
            </View>
          ) : null}

          {/* Chart card */}
          <View style={s.card}>
            {/* Part 17: the number the Journey tile shows leads the card. */}
            {single ? (
              <>
              <View key={stackHeroTag ? 'hero-stack' : 'hero-row'} style={[s.heroRow, stackHeroTag && s.heroRowStack]}>
                <View style={s.heroCol}>
                  <WholeWordText style={s.foot}>{t('curve_level_now')}</WholeWordText>
                  {/* DB-9: the body level — the band's words small, its numbers large (lib/doseInBody bodyLevelParts) */}
                  {heroParts.note ? <WholeWordText style={s.heroNote}>{heroParts.note}</WholeWordText> : (
                    <>
                      {heroParts.pre ? <WholeWordText style={s.heroPre}>{heroParts.pre}</WholeWordText> : null}
                      <WholeWordText style={[s.heroNum, { color: colors.data, fontSize: heroFontSize(heroParts.num, 56), lineHeight: heroFontSize(heroParts.num, 56) + 4 }]} numberOfLines={1}>
                        {heroParts.num}
                      </WholeWordText>
                      <WholeWordText style={s.heroUnit}>{heroParts.unit}</WholeWordText>
                    </>
                  )}
                </View>
                <View style={s.chip}><WholeWordText style={s.chipText}>{t('hy_estimated')}</WholeWordText></View>
              </View>
              {/* DB-2 / DB-3: the oil still at the injection site — its own colour, its own line, never added to the body */}
              {single.body && single.body.depot != null ? <WholeWordText style={s.depotLine}>{bodyDepot(single, single.body)}</WholeWordText> : null}
              {/* PK-11 (founder 2026-10-26): the same line as the Journey tile while nothing is marked complete */}
              {!hasLoggedDose(single.p, doseLogs, model.now) ? <WholeWordText style={s.heroFoot}>{t('curve_no_logs')}</WholeWordText> : null}
              </>
            ) : (
              <>
                {model && model.series.map(ser => (
                  <View key={`h-${ser.id}`} style={s.heroMultiRow}>
                    <View style={[s.dot, { backgroundColor: ser.color }]} />
                    <WholeWordText style={s.readoutName} minScale={NAME_MIN_SCALE}>{ser.name}</WholeWordText>
                    <View style={s.valCol}>
                      <WholeWordText style={s.readoutVal}>{bodyText(ser, ser.body)}</WholeWordText>
                      {ser.body && ser.body.depot != null ? <WholeWordText style={s.depotSmall}>{bodyDepot(ser, ser.body)}</WholeWordText> : null}
                    </View>
                  </View>
                ))}
                {model && model.series.filter(ser => !hasLoggedDose(ser.p, doseLogs, model.now)).map(ser => (
                  <WholeWordText key={`nl-${ser.id}`} style={s.heroFoot}>{t('curve_no_logs_named').replace('{name}', ser.name)}</WholeWordText>
                ))}
                <View style={s.chip}><WholeWordText style={s.chipText}>{t('hy_estimated')}</WholeWordText></View>
              </>
            )}
            <WholeWordText style={s.rangeLabel}>
              {hourMode ? `${t('curve_last_hours')} ${hourWin.past}\u00A0${hu}` : `${t('curve_last_days')} ${pastDays}${du}`}{single ? ` · ${single.dosesInWindow} ${t(isOne(single.dosesInWindow, language) ? 'log_dose' : 'log_doses')}` : ''} · {hourMode ? `+${hourWin.future}\u00A0${hu}` : `+${futureDays}${du}`} {t('curve_projection')}
              {model && model.max > 0 && peakText ? ` · ${t('curve_peak')} ${peakText}` : ''}
            </WholeWordText>
            {/* A-30 (a): a fixed label — the part before the protocol was added is estimated from
                the start date (the dashed line on the chart marks where it ends) */}
            {model && model.max > 0 && model.estBefore ? (
              <WholeWordText style={s.rangeLabel}>{t('curve_estimated_before').replace('{date}', formatDate(new Date(model.estBefore), language, 'dayMonth') || '')}</WholeWordText>
            ) : null}

            {/* a touch on the chart skips the opening moment to its end */}
            {/* Layers, back to front, each the full chart: zone · gridlines (fade) · Now line · readout marker
                (fade) · curves and the opening moment · Now dots (fade). A faded layer is an Animated.View
                around its own Svg — never an Svg group with an opacity (the Android crash, see gridFade). */}
            <View onTouchStart={finishIntro} style={{ width: chartWidth, height: chartHeight }}>
            <Svg width={chartWidth} height={chartHeight} style={s.chartLayer} pointerEvents="none">
              {/* future projection zone — opens at Now during the opening moment */}
              <ARect y={PLOT_TOP} height={PLOT_BOTTOM - PLOT_TOP} fill={colors.well} animatedProps={zoneProps} />
            </Svg>
            {/* y-axis: gridlines + labels (dip and return during a rescale) */}
            <Animated.View pointerEvents="none" style={[s.chartLayer, gridFade]}>
            <Svg width={chartWidth} height={chartHeight}>
              {ticksY.ticks.map((v, i) => (
                <React.Fragment key={i}>
                  <Line x1={plotLeft} y1={yForLevel(v)} x2={plotRight} y2={yForLevel(v)} stroke={colors.line} strokeWidth={1} strokeDasharray="2,3" />
                  <SvgText x={plotLeft - 4} y={yForLevel(v) + 3} fontSize={9} fontFamily={MONO['400']} fill={colors.ink3} textAnchor="end">
                    {axisLabel(v * dispF, language, ticksY.ticks[1] * dispF)}
                  </SvgText>
                </React.Fragment>
              ))}
              {/* a short tick under the axis for every scheduled dose in the window, at its exact
                  time; DV-072 C / R16: hollow when the Dose log does not show it as Taken (Skipped,
                  Missed, not answered yet) — AD-96 B: such a dose is not in the level either */}
              {model && model.max > 0 && model.series.map(ser => ser.ticks
                .filter(k => k.ts >= model.start && k.ts <= model.start + model.nSteps * stepMs)
                .map(({ ts, hollow }, i) => {
                  const x = xForIndex((ts - model.start) / stepMs);
                  if (hollow) return <Rect key={`tk-${ser.id}-${i}`} x={x - TICK.hollowW / 2} y={PLOT_BOTTOM + 2} width={TICK.hollowW} height={TICK.h} fill="none" stroke={lineColor(ser)} strokeWidth={TICK.hollowStroke} />;
                  return <Line key={`tk-${ser.id}-${i}`} x1={x} y1={PLOT_BOTTOM + 2} x2={x} y2={PLOT_BOTTOM + 7} stroke={lineColor(ser)} strokeWidth={TICK.w} />;
                }))}
              <SvgText x={2} y={PLOT_TOP + 2} fontSize={9} fontFamily={MONO['400']} fill={colors.ink3} textAnchor="start">{unitLbl}</SvgText>
              {/* A-30 (a): where the estimate from the start date ends (the protocol was added) */}
              {model && model.max > 0 && model.estBefore && model.estBefore > model.start ? (
                <Line x1={xForIndex((model.estBefore - model.start) / stepMs)} x2={xForIndex((model.estBefore - model.start) / stepMs)} y1={PLOT_TOP} y2={PLOT_BOTTOM} stroke={colors.ink3} strokeWidth={1} strokeDasharray="3,3" />
              ) : null}
            </Svg>
            </Animated.View>
            <Svg width={chartWidth} height={chartHeight} style={s.chartLayer} pointerEvents="none">
              {/* NOW line — rises from the baseline when the pen reaches today */}
              <ALine stroke={colors.ink} strokeWidth={1.4} animatedProps={nowLineProps} />
            </Svg>
            {/* readout date marker (a chosen blood-draw date) — labeled so a
                screenshot shows which date and level it represents */}
            <Animated.View pointerEvents="none" style={[s.chartLayer, readoutFade]}>
            <Svg width={chartWidth} height={chartHeight}>
              {model && model.max > 0 && readoutInWindow && !isToday && (
                <>
                  <Line x1={readoutX} y1={PLOT_TOP + 12} x2={readoutX} y2={PLOT_BOTTOM} stroke={colors.ink2} strokeWidth={1.2} strokeDasharray="2,3" />
                  <SvgText
                    x={Math.min(Math.max(readoutX, plotLeft + 20), plotRight - 20)}
                    y={PLOT_TOP + 8}
                    fontSize={10}
                    fontWeight="700"
                    fill={colors.ink2}
                    textAnchor="middle"
                  >
                    {readoutShort}
                  </SvgText>
                  {/* dots where the chosen date crosses each line */}
                  {model.series.map(ser => (
                    <Circle key={`ro-dot-${ser.id}`} cx={readoutX} cy={yForLevel(levelAtDate(ser, readoutT))} r={3.5} fill={lineColor(ser)} stroke={colors.raised} strokeWidth={1} />
                  ))}
                  {showCombined && model.combined.map(c => (
                    <Circle key={`ro-dot-${c.id}`} cx={readoutX} cy={yForLevel(c.members.reduce((sum, mid) => sum + (seriesById[mid] ? levelAtDate(seriesById[mid], readoutT) : 0), 0))} r={3.5} fill={colors.ink} stroke={colors.raised} strokeWidth={1} />
                  ))}
                </>
              )}
            </Svg>
            </Animated.View>
            <Svg width={chartWidth} height={chartHeight} style={s.chartLayer} pointerEvents="none">
              {/* one overlaid curve per selected compound — drawn in time on open;
                  solid = estimate, dashed = projection */}
              {/* DB-1: where the studies disagree, the band between the two edges and its lower edge */}
              {model && model.max > 0 && model.series.filter((ser) => ser.drawKind === 'band' && ser.loPoints).map(ser => (
                <BandFill
                  key={`band-${ser.id}`}
                  points={ser.points} pre={ser.pre} lo={ser.loPoints} loPre={ser.loPre} xs={ser.xs}
                  clock={clock} domainN={domainN} yMaxS={yMaxS} ready={ready} geo={geo}
                  nowIdx={model.nowIdx} nSteps={model.nSteps}
                  fill={single ? colors.dataBand : lineColor(ser)} fillOpacity={single ? 1 : 0.16}
                />
              ))}
              {model && model.max > 0 && model.series.filter((ser) => ser.drawKind === 'band' && ser.loPoints).map(ser => (
                <CurveLine
                  key={`lo-${ser.id}`}
                  points={ser.loPoints} pre={ser.loPre} xs={ser.xs}
                  clock={clock} domainN={domainN} yMaxS={yMaxS} ready={ready} geo={geo}
                  nowIdx={model.nowIdx} nSteps={model.nSteps}
                  stroke={lineColor(ser)}
                  strokeWidth={1.2}
                />
              ))}
              {model && model.max > 0 && model.series.map(ser => (
                <CurveLine
                  key={ser.id}
                  points={ser.points} pre={ser.pre} xs={ser.xs}
                  clock={clock} domainN={domainN} yMaxS={yMaxS} ready={ready} geo={geo}
                  nowIdx={model.nowIdx} nSteps={model.nSteps}
                  stroke={lineColor(ser)}
                  strokeWidth={2.2}
                  dashPast={ser.lines.dashed ? '2,3' : '0'}
                />
              ))}
              {/* combined total per substance group — bold, on top */}
              {model && model.max > 0 && showCombined && model.combined.filter((c) => c.drawKind === 'band' && c.loPoints).map(c => (
                <CurveLine
                  key={`lo-${c.id}`}
                  points={c.loPoints} pre={c.loPre} xs={c.xs}
                  clock={clock} domainN={domainN} yMaxS={yMaxS} ready={ready} geo={geo}
                  nowIdx={model.nowIdx} nSteps={model.nSteps}
                  stroke={colors.ink} strokeWidth={1.4}
                />
              ))}
              {model && model.max > 0 && showCombined && model.combined.map(c => (
                <CurveLine
                  key={c.id}
                  points={c.points} pre={c.pre} xs={c.xs}
                  clock={clock} domainN={domainN} yMaxS={yMaxS} ready={ready} geo={geo}
                  nowIdx={model.nowIdx} nSteps={model.nSteps}
                  stroke={colors.ink} strokeWidth={3.2}
                />
              ))}
              {/* opening moment: each scheduled dose drops in; a pen leads each line */}
              {introFx && introFx.drops.map(dp => (
                <DoseDrop key={dp.key} clock={clock} hit={dp.hit} x={dp.x} y={dp.y} color={dp.color} showDrop={introFx.showDrop} />
              ))}
              {introFx && model && model.max > 0 && model.series.map(ser => (
                <PenDot key={`pen-${ser.id}`} points={ser.points} pre={ser.pre} xs={ser.xs} clock={clock} domainN={domainN} yMaxS={yMaxS} geo={geo} nowIdx={model.nowIdx} nSteps={model.nSteps} color={lineColor(ser)} />
              ))}
            </Svg>
            {/* dots marking each line's level right now */}
            <Animated.View pointerEvents="none" style={[s.chartLayer, markerFade]}>
            <Svg width={chartWidth} height={chartHeight}>
              {model && model.max > 0 && model.series.map(ser => (
                <Circle key={`d-${ser.id}`} cx={nowX} cy={yForLevel(ser.nowLevel)} r={3.5} fill={lineColor(ser)} />
              ))}
              {model && model.max > 0 && showCombined && model.combined.map(c => (
                <Circle key={`d-${c.id}`} cx={nowX} cy={yForLevel(c.nowLevel)} r={4} fill={colors.ink} />
              ))}
              {/* E-A (founder 2026-10-26): "from your logged doses" at the Now marker, beside the line
                  (left of it when there is room, else right), over a halo of the card colour */}
              {model && model.max > 0 && nowLabel.lines.map((ln, i) => (
                <React.Fragment key={`nl-${i}`}>
                  <SvgText x={nowLabel.x} y={nowLabel.y0 + i * layout.lineH} fontSize={10} fontWeight="500" textAnchor={nowLabel.anchor} fill={colors.raised} stroke={colors.raised} strokeWidth={3} strokeLinejoin="round">{ln}</SvgText>
                  <SvgText x={nowLabel.x} y={nowLabel.y0 + i * layout.lineH} fontSize={10} fontWeight="500" textAnchor={nowLabel.anchor} fill={colors.ink2}>{ln}</SvgText>
                </React.Fragment>
              ))}
            </Svg>
            </Animated.View>
            </View>

            <Animated.View style={[{ height: axisRowH * axisPos.rows, marginLeft: AXIS_W, marginTop: 6 }, axisStyle]} onLayout={(e) => setAxisW(e.nativeEvent.layout.width)}>
              {/* Every label under its own tick; one that would touch another moves a row down (lib/curveAxis). */}
              <WholeWordText style={[s.axisLabel, { position: 'absolute', left: axisPos.left.x, top: axisPos.left.row * axisRowH }]} onLayout={(e) => { setAxisLeftW(e.nativeEvent.layout.width); setAxisRowH(Math.max(16, Math.ceil(e.nativeEvent.layout.height))); }}>{hourMode ? `−${hourWin.past}\u00A0${hu}` : `−${pastDays}${du}`}</WholeWordText>
              <WholeWordText style={[s.axisLabel, { position: 'absolute', left: axisPos.right.x, top: axisPos.right.row * axisRowH }]} onLayout={(e) => setAxisRightW(e.nativeEvent.layout.width)}>{hourMode ? `+${hourWin.future}\u00A0${hu}` : `+${futureDays}${du}`}</WholeWordText>
              {model && (
                <WholeWordText style={[s.axisNow, { position: 'absolute', left: axisPos.now.x, top: axisPos.now.row * axisRowH }]} onLayout={(e) => setAxisNowW(e.nativeEvent.layout.width)}>
                  {t('curve_now')}
                </WholeWordText>
              )}
            </Animated.View>

            {noStudy ? (
              <View style={s.noStudy}>
                <FeatureIcon name="warning" size={16} color={colors.attention} />
                <WholeWordText style={s.noStudyText}>{noStudy}</WholeWordText>
              </View>
            ) : null}
            {bodyNotes.length ? (
              <View style={s.bodyNotes}>
                {bodyNotes.map((n) => <WholeWordText key={n.id} style={s.foot}>{n.text}</WholeWordText>)}
              </View>
            ) : null}

            {/* Legend (part 17): estimate · projection · scheduled doses */}
            <View style={s.legendKeys}>
              <View style={s.legendKey}><View style={s.lgSolid} /><WholeWordText style={s.legendKeyText}>{t('curve_lg_estimate')}</WholeWordText></View>
              {/* DB-1 / DB-3 / DB-6: the band, the ceiling and the depot each name themselves */}
              {model && model.series.some((x) => x.drawKind === 'band') ? (
                <View style={s.legendKey}><View style={s.lgBand} /><WholeWordText style={s.legendKeyText}>{t('body_lg_band')}</WholeWordText></View>
              ) : null}
              {model && model.series.some((x) => x.drawKind === 'ceiling') ? (
                <View style={s.legendKey}><View style={s.lgSolid} /><WholeWordText style={s.legendKeyText}>{t('body_lg_ceiling')}</WholeWordText></View>
              ) : null}
              {model && model.series.some((x) => x.drawKind === 'depotOnly') ? (
                <View style={s.legendKey}><View style={s.lgDepot} /><WholeWordText style={s.legendKeyText}>{t('body_lg_depot')}</WholeWordText></View>
              ) : null}
              {/* AD-96 B copy: the start-date line's own key, only while that line is inside the window */}
              {model && model.max > 0 && model.estBefore && model.estBefore > model.start ? (
                <View style={s.legendKey}><View style={s.lgEst}>{[0, 1].map(k => <View key={k} style={s.lgEstBit} />)}</View><WholeWordText style={s.legendKeyText}>{t('curve_lg_declared')}</WholeWordText></View>
              ) : null}
              <View style={s.legendKey}><View style={s.lgDash}>{[0, 1, 2].map(k => <View key={k} style={s.lgDashBit} />)}</View><WholeWordText style={s.legendKeyText}>{t('curve_lg_projection')}</WholeWordText></View>
              <View style={s.legendKey}><View style={s.lgTick} /><WholeWordText style={s.legendKeyText}>{t('curve_lg_doses')}</WholeWordText></View>
              {/* DV-072 C: the hollow tick — a planned dose the Dose log does not show as Taken */}
              <View style={s.legendKey}><View style={s.lgTickHollow} /><WholeWordText style={s.legendKeyText}>{t('curve_lg_not_taken')}</WholeWordText></View>
            </View>
            {/* AD-96 B (R4): a dose counts at the time it was marked, not at its scheduled tick */}
            <WholeWordText style={s.markedNote}>{t('curve_marked_time_note')}</WholeWordText>

            {/* Projection horizon: the shared bar */}
            <View style={s.fld}>
              <WholeWordText style={s.fldLabel}>{t(hourMode ? 'curve_hours_label' : 'curve_project_ahead')}</WholeWordText>
              <SegmentedBar
                accessibilityLabel={t(hourMode ? 'curve_hours_label' : 'curve_project_ahead')}
                items={hourMode ? HOUR_PRESETS.map(h => ({ key: h, label: `${h}\u00A0${hu}` })) : FUTURE_PRESETS.map(d => ({ key: d, label: `+${d}${du}` }))}
                value={hourMode ? hoursChoice : futureDays}
                onChange={hourMode ? changeHours : changeHorizon}
              />
            </View>
            {/* CE-3: the chart card ends with the estimate footer */}
            <WholeWordText style={s.chartFoot}>{t('curve_foot')}</WholeWordText>
          </View>

          {single ? (
            // One compound → the three stats (.curvestats), 34 pt numbers.
            <>
            <View key={stackStats ? 'stats-stack' : 'stats-row'} style={[s.curvestats, stackStats && s.curvestatsStack]}>
              <View style={[s.statCol, stackStats && s.statColStack]}>
                <WholeWordText style={s.statCap}>{t('curve_current_level')}</WholeWordText>
                {single.drawKind === 'value' && single.body.kind === 'value' && heroParts.unit === unitLbl ? (
                <View style={s.statNumRow}>
                  <WholeWordText style={[s.statNum, s.measure]} onLayout={(e) => setLevelW(Math.ceil(e.nativeEvent.layout.width) + 2)} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{heroParts.num}</WholeWordText>
                  <Animated.View style={statBump}>
                    <AnimatedNumber key={language} value={statLevel} format={numFmt} style={[s.statNum, { color: colors.data }]} width={levelW != null ? levelW : numW(heroParts.num)} />
                  </Animated.View>
                  <WholeWordText style={s.statUnit}>{heroParts.unit}</WholeWordText>
                </View>
                ) : (
                  // DB-9: a band, a ceiling or "sem estudo" is words and two numbers — set as text, never one number
                  <WholeWordText style={s.statText} numberOfLines={4}>{heroParts.note || [heroParts.pre, heroParts.num].filter(Boolean).join(' ')}{heroParts.note ? '' : `\u00A0${heroParts.unit}`}</WholeWordText>
                )}
              </View>
              <View style={[s.statCol, stackStats && s.statColStack]}>
                <WholeWordText style={s.statCap}>{t('curve_half_life')}</WholeWordText>
                <View style={s.statNumRow}>
                  <WholeWordText style={s.statNum}>{hl.num}</WholeWordText>
                  <WholeWordText style={s.statUnit}>{hl.unit}</WholeWordText>
                </View>
              </View>
              <View style={[s.statCol, stackStats && s.statColStack]}>
                <WholeWordText style={s.statCap}>{t('curve_doses_in_level')}</WholeWordText>
                <AnimatedNumber value={statDoses} format={cntFmt} style={s.statNum} width={numW(single.dosesInLevel)} />
              </View>
            </View>
            {/* A-160 option B: what the count means, in one line under the numbers (picture .cfoot) */}
            <WholeWordText style={s.statNote}>{t('curve_doses_in_level_note')}</WholeWordText>
            </>
          ) : (
            // Multiple compounds → a legend, one row each, sharing the y-scale.
            <View style={s.list}>
              <WholeWordText style={[s.statCap, { paddingTop: 14 }]}>{t('curve_current_level')}</WholeWordText>
              {model && model.series.map(ser => (
                <View key={ser.id} style={s.legendRow}>
                  <View style={[s.dot, { backgroundColor: ser.color }]} />
                  <View style={s.legendNameCol}>
                    <WholeWordText style={s.legendName} minScale={NAME_MIN_SCALE}>{ser.name}</WholeWordText>
                    <WholeWordText style={[s.legendTier, { color: tierCfg[ser.entry.tier].fg }]} minScale={NAME_MIN_SCALE}>
                      {tierCfg[ser.entry.tier].label}
                    </WholeWordText>
                  </View>
                  <WholeWordText style={s.legendLevel} minScale={LEVEL_MIN_SCALE}>{bodyText(ser, ser.body)}</WholeWordText>
                  <WholeWordText style={s.legendHalf}>t½ {halfLifeLabel(ser.entry.hours, language, du)}</WholeWordText>
                </View>
              ))}
              {showCombined && model && model.combined.map(c => (
                <View key={c.id} style={s.legendRow}>
                  <View style={[s.combinedSwatch, { backgroundColor: colors.ink }]} />
                  <View style={s.legendNameCol}>
                    <WholeWordText style={[s.legendName, { fontWeight: '700' }]} minScale={NAME_MIN_SCALE}>
                      {t('curve_combined')} · {t(`substance_${c.substance}`)}
                    </WholeWordText>
                  </View>
                  <WholeWordText style={[s.legendLevel, { fontWeight: '700' }]} minScale={LEVEL_MIN_SCALE}>{bodyText(c, c.body)}</WholeWordText>
                  <Text style={s.legendHalf}> </Text>
                </View>
              ))}
            </View>
          )}

          {/* Combined-total toggle — only when a same-substance group exists */}
          {model && model.hasGroups && (
            <View style={s.toggleRow}>
              <View style={{ flex: 1 }}>
                <WholeWordText style={s.toggleLabel}>{t('curve_combined_toggle')}</WholeWordText>
                <WholeWordText style={s.toggleHint}>{t('curve_combined_hint')}</WholeWordText>
              </View>
              <GradSwitch
                value={showCombined}
                onValueChange={changeCombined}
              />
            </View>
          )}

          {/* ── Estimate on a date (cross-reference a blood draw) ──  Founder 2026-10-27: days only — never on the hours curve. */}
          {/* Council 2026-10-27: the date estimate is the paid curve's answer — it stays open (not collapsed). */}
          {!hourMode && (
            <View style={s.card}>
              <WholeWordText style={s.cardHead}>{t('curve_readout_title')}</WholeWordText>
              {/* Part 19: the next three dose days, "Other date" (the wheel), then bloodwork dates. */}
              <View style={s.chips}>
                {upcoming.slice(0, 3).map(d => {
                  const on = readoutDate === d;
                  return (
                    <TouchableOpacity key={d} style={[s.pill, on && s.pillOn]} onPress={() => pickDate(d)} accessibilityRole="button" accessibilityState={{ selected: on }}>
                      <WholeWordText style={[s.pillText, on && s.pillTextOn]}>{chipDay(d)}</WholeWordText>
                    </TouchableOpacity>
                  );
                })}
                <TouchableOpacity style={[s.pill, customDate && s.pillOn]} onPress={() => openPicker(showReadoutPicker, () => setShowReadoutPicker(true))} accessibilityRole="button" accessibilityState={{ selected: customDate }}>
                  <WholeWordText style={[s.pillText, customDate && s.pillTextOn]}>{customDate ? dateLong(readoutDate) : t('curve_other_date')}</WholeWordText>
                </TouchableOpacity>
              </View>
  
              {labChips.length > 0 && (
                <>
                  <WholeWordText style={s.foot}>{t('curve_readout_lab_hint')}</WholeWordText>
                  <View style={s.chips}>
                    {labChips.map(d => {
                      const on = readoutDate === d;
                      return (
                        <TouchableOpacity
                          key={d}
                          style={[s.pill, on && s.pillOn]}
                          onPress={() => pickDate(d)}
                          accessibilityRole="button"
                          accessibilityState={{ selected: on }}
                        >
                          <WholeWordText style={[s.pillText, on && s.pillTextOn]}>
                            {t('curve_bloodwork_chip').replace('{date}', formatDate(d, language, 'dayMonth'))}
                          </WholeWordText>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </>
              )}
  
              {/* the estimate on the chosen date, per line */}
              {readoutDate ? (
                <>
                  <View style={s.sep} />
                  {model && model.series.map(ser => (
                    <View key={`ro-${ser.id}`} style={s.readoutRow}>
                      <View style={[s.dot, { backgroundColor: ser.color }]} />
                      <WholeWordText style={s.readoutName} minScale={NAME_MIN_SCALE}>{ser.name} · {readoutShort}</WholeWordText>
                      <View style={s.valCol}>
                        <WholeWordText style={s.readoutVal}>{readoutT < model.start ? '—' : bodyText(ser, readoutBody(ser, readoutT))}</WholeWordText>
                        {readoutT >= model.start && ser.lines.depotLayer ? <WholeWordText style={s.depotSmall}>{bodyDepot(ser, readoutBody(ser, readoutT))}</WholeWordText> : null}
                      </View>
                    </View>
                  ))}
                  {showCombined && model && model.combined.map(c => (
                    <View key={`ro-${c.id}`} style={s.readoutRow}>
                      <View style={[s.combinedSwatch, { backgroundColor: colors.ink }]} />
                      <WholeWordText style={[s.readoutName, { fontWeight: '700' }]} minScale={NAME_MIN_SCALE}>
                        {t('curve_combined')} · {t(`substance_${c.substance}`)} · {readoutShort}
                      </WholeWordText>
                      <WholeWordText style={s.readoutVal}>
                        {readoutT < model.start ? '—' : bodyText(c, addBodyLevels(c.members.map((mid) => (seriesById[mid] ? readoutBody(seriesById[mid], readoutT) : null))))}
                      </WholeWordText>
                    </View>
                  ))}
                  {/* DB-9: a body number shown with a blood-draw date is never the blood test */}
                  {labDates.includes(readoutDate) ? <WholeWordText style={s.foot}>{t('body_not_blood_test')}</WholeWordText> : null}
                </>
              ) : null}
            </View>
          )}

          {/* Honesty: evidence tier, how the model draws it, and the source — one tap away. Founder
              2026-10-27 (collapse rule): arrives closed; the tier stays on the level card above. */}
          {/* Council 2026-10-27: the approved short-compound note ("… não mede efeitos") is never folded away. */}
          {fastNotes.length ? (
            <View style={s.card}>
              {fastNotes.map((n) => <WholeWordText key={n.id} style={s.foot}>{n.text}</WholeWordText>)}
            </View>
          ) : null}
          {model && (
            <CollapsibleSection title={t('curve_model_title')} summary={model.series.map((ser) => ser.name).join(' · ')}>
            <View style={s.cardIn}>
              {model.series.map((ser, i) => {
                const tier = tierCfg[ser.entry.tier];
                const note = model.max > 0 && (ser.entry.tmaxHours || !isFastNote(ser)) ? noteFor(ser) : null;
                const open = !!sourceOpen[ser.id];
                return (
                  <View key={`n-${ser.id}`} style={[s.noteBlock, i > 0 && s.noteSep]}>
                    <View style={s.noteHead}>
                      <View style={[s.dot, { backgroundColor: ser.color }]} />
                      <WholeWordText style={s.noteName}>{ser.name}</WholeWordText>
                      <View style={[s.otag, { borderColor: tier.border }]}>
                        <WholeWordText style={[s.otagText, { color: tier.fg }]}>{tier.label}</WholeWordText>
                      </View>
                    </View>
                    {note ? <WholeWordText style={s.foot}>{note}</WholeWordText> : null}
                    {open ? <WholeWordText style={s.sourceText}>{ser.entry.source}</WholeWordText> : null}
                    <TouchableOpacity
                      onPress={() => setSourceOpen(o => ({ ...o, [ser.id]: !o[ser.id] }))}
                      accessibilityRole="button"
                      accessibilityState={{ expanded: open }}
                      hitSlop={{ top: 8, bottom: 8 }}
                      style={s.linkBtn}
                    >
                      <View style={s.linkRow}><DecoratedText style={s.link}>{t('curve_source_label')}</DecoratedText><FoldChevron open={open} color={colors.ink2} /></View>
                    </TouchableOpacity>
                  </View>
                );
              })}
              {model.series.some(ser => ser.fromBlend) && (
                <WholeWordText style={[s.foot, s.noteSep]}>{t('blend_curve_caveat')}</WholeWordText>
              )}
            </View>
            </CollapsibleSection>
          )}

          <WholeWordText style={s.disclaimer}>{t('curve_disclaimer')}</WholeWordText>
        </ScrollView>
      )}

      {/* "Other date": the prototype wheel in a DoseTrace bottom sheet (part 19). */}
      {Platform.OS === 'android' ? (
        <AndroidDateDialog visible={showReadoutPicker} iso={readoutISO} minISO={oldestReadout} onPick={setReadoutDate} onClose={() => setShowReadoutPicker(false)} />
      ) : (
        <DTPickerSheet visible={showReadoutPicker} title={t('curve_readout_title')} doneLabel={t('curve_done')} onDone={() => { if (!readoutDate) setReadoutDate(todayISO()); setShowReadoutPicker(false); }}>
          <DTWheel
            columns={dateColumns(readoutISO, new Date(), MONTHS_SHORT[language] || MONTHS_SHORT.en, { minISO: oldestReadout })}
            onChange={(col, i) => setReadoutDate(dateAfter(readoutISO, new Date(), col, i, { minISO: oldestReadout }))}
          />
        </DTPickerSheet>
      )}

      {/* Multi-select picker sheet */}
      <Modal visible={pickerOpen} transparent animationType="fade" onRequestClose={() => setPickerOpen(false)}>
        <Pressable style={s.modalScrim} onPress={() => setPickerOpen(false)} accessible={false}>
          <Pressable style={[s.sheet, { paddingBottom: pickerPad }]} onPress={() => {}} accessible={false} accessibilityViewIsModal onAccessibilityEscape={() => setPickerOpen(false)}>
            <View style={s.sheetHeadRow}>
              <WholeWordText style={s.sheetTitle}>{t('curve_choose_title')}</WholeWordText>
              <TouchableOpacity onPress={() => setPickerOpen(false)} accessibilityRole="button" hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <WholeWordText style={s.sheetDoneText}>{t('curve_done')}</WholeWordText>
              </TouchableOpacity>
            </View>
            <WholeWordText style={s.sheetHint}>{t('curve_choose_hint')}</WholeWordText>
            <ScrollView style={s.sheetList} contentContainerStyle={s.actlist}>
              {protocols.map((p, i) => {
                const on = selectedIds.includes(p.id);
                const entry = curveEntryOf(p);
                return (
                  <TouchableOpacity
                    key={p.id}
                    style={[s.actrow, i > 0 && s.actrowSep, on && s.actrowOn]}
                    activeOpacity={0.7}
                    onPress={() => toggle(p.id)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                  >
                    <View style={[s.dot, { backgroundColor: displayColor(p.color) || colors.data }]} />
                    <View style={s.optionMain}>
                      <WholeWordText style={s.optionName} numberOfLines={2}>{seriesName(p, t)}</WholeWordText>
                      <WholeWordText style={s.optionSub}>t½ {halfLifeLabel(entry.hours, language, du)} · {tierCfg[entry.tier].label}{curveUnit(entry) === 'IU' ? ` · ${unitText('IU', language)}` : ''}</WholeWordText>
                    </View>
                    {on ? <CheckMark size={22} color={colors.ink} /> : <View style={{ width: 22 }} />}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            {notChartedLines().map(line => <WholeWordText key={`sheet-${line}`} style={s.sheetFoot}>{line}</WholeWordText>)}
          </Pressable>
        </Pressable>
      </Modal>
      <CurveCardsSheet visible={cardsOpen} onClose={() => setCardsOpen(false)} onLearnMore={openLearnMore} />
    </SafeAreaView>
  );
}

// Graduated (docs/design/prototype.html curveScreen() / curvePicker(); DESIGN.md §3–§5, §7).
function makeStyles(c) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: c.ground },
    nav: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16 },
    navEmbedded: { height: 8 }, // on a book page: the title lines up with the left page's title
    back: { fontSize: 17, color: c.ink },
    backRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    backChev: { transform: [{ scaleX: -1 }] },
    title: { fontSize: 34, fontWeight: '600', color: c.ink, letterSpacing: -0.7, paddingHorizontal: 4, paddingTop: 4, paddingBottom: 12 },
    // CE-1 / CE-2: the name and the help mark on one row, then the Bateman line and the fixed sentence
    titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
    titleText: { flex: 1, paddingBottom: 0 },
    titleSub: { fontSize: 13, lineHeight: 18, color: c.ink3, paddingHorizontal: 4, marginTop: 2 },
    titleFixed: { fontSize: 15, lineHeight: 21, color: c.ink2, paddingHorizontal: 4, marginTop: 10, marginBottom: 2 },
    chartFoot: { fontSize: 13, lineHeight: 18, color: c.ink3 }, // CE-3
    scroll: { paddingHorizontal: 16, paddingBottom: 24, gap: 14, width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },

    // the title already carries the screen gutter inside the scroll
    pickrow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.raised, borderRadius: 18, minHeight: 56, paddingHorizontal: 16 },
    pickText: { flex: 1, fontSize: 17, fontWeight: '600', color: c.ink },
    dot: { width: 9, height: 9, borderRadius: 5 },
    notCharted: { fontSize: 13, color: c.ink2, lineHeight: 18, paddingHorizontal: 4 },
    // One layer of the chart (each a full-size Svg, stacked; see gridFade).
    chartLayer: { position: 'absolute', left: 0, top: 0 },

    card: { backgroundColor: c.raised, borderRadius: 24, padding: 18, gap: 12 },
    cardIn: { padding: 18, gap: 12 }, // a CollapsibleSection's body (the section is the card)
    linkRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    // part 17 hero: "Est. level · now" + the 56 pt number in data blue, the chip on the right
    heroRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 },
    heroRowStack: { flexDirection: 'column', alignItems: 'stretch', gap: 8 },
    heroCol: { flex: 1, minWidth: 0, gap: 4 },
    heroNum: { fontSize: 56, lineHeight: 60, fontWeight: '500', letterSpacing: -1.6, fontVariant: ['tabular-nums'] },
    heroMultiRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    // DB-9: the body level's words above its numbers; "sem estudo" in ink; the depot in its own colour
    heroPre: { fontSize: 15, lineHeight: 20, color: c.ink2 },
    heroNote: { fontSize: 22, lineHeight: 28, fontWeight: '600', color: c.ink },
    depotLine: { fontSize: 13, lineHeight: 18, color: c.depot, marginTop: -6 },
    depotSmall: { fontSize: 12, lineHeight: 16, color: c.depot, textAlign: 'right' },
    valCol: { flexShrink: 1, maxWidth: '50%', alignItems: 'flex-end', gap: 2 },
    statText: { fontSize: 15, lineHeight: 20, fontWeight: '500', color: c.data },
    bodyNotes: { gap: 6 },
    lgBand: { width: 18, height: 10, backgroundColor: c.dataBand, borderTopWidth: 2, borderTopColor: c.data, borderBottomWidth: 1, borderBottomColor: c.data },
    lgDepot: { width: 18, height: 2, backgroundColor: c.depot },
    legendKeys: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 14, rowGap: 6 },
    legendKey: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%' },
    legendKeyText: { flexShrink: 1, fontSize: 12, lineHeight: 16, fontWeight: '500', color: c.ink2 },
    lgSolid: { width: 18, height: 2, backgroundColor: c.data },
    lgDash: { width: 18, height: 2, flexDirection: 'row', justifyContent: 'space-between' },
    lgDashBit: { width: 4, height: 2, backgroundColor: c.data },
    lgEst: { width: 2, height: 12, justifyContent: 'space-between' },
    lgEstBit: { width: 2, height: 4, backgroundColor: c.ink3 },
    markedNote: { fontSize: 13, lineHeight: 18, color: c.ink3 },
    heroFoot: { fontSize: 13, lineHeight: 18, color: c.ink2, marginTop: -6 },
    noticeCard: { backgroundColor: c.raised, borderRadius: 20, paddingVertical: 14, paddingHorizontal: 16, gap: 8 },
    noticeHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    noticeTitle: { flex: 1, fontSize: 17, lineHeight: 22, fontWeight: '600', color: c.ink },
    noticeBody: { fontSize: 15, lineHeight: 20, color: c.ink2 },
    noticeBtn: { alignSelf: 'flex-start', minHeight: 24, paddingTop: 4 },
    noticeBtnText: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: c.ink, textDecorationLine: 'underline' },
    // The chart's tick marks × TICK_LEGEND_SCALE (one factor, so both read as the same marks).
    lgTick: { width: TICK.w * TICK_LEGEND_SCALE, height: TICK.h * TICK_LEGEND_SCALE, backgroundColor: c.data },
    lgTickHollow: { width: TICK.hollowW * TICK_LEGEND_SCALE, height: TICK.h * TICK_LEGEND_SCALE, borderWidth: TICK.hollowStroke * TICK_LEGEND_SCALE, borderColor: c.data },
    rangeLabel: { flex: 1, fontSize: 13, lineHeight: 18, color: c.ink2, fontVariant: ['tabular-nums'] },
    chip: { alignSelf: 'flex-start', minHeight: 26, borderRadius: 13, borderWidth: 1, borderColor: c.line, paddingHorizontal: 10, paddingVertical: 2, justifyContent: 'center' },
    chipText: { fontSize: 12, fontWeight: '500', color: c.ink2 },
    axisLabel: { fontSize: 11, color: c.ink3, fontFamily: MONO['400'] },
    axisNow: { fontSize: 11, color: c.ink, fontWeight: '700' },

    fld: { gap: 10 },
    fldLabel: { fontSize: 13, color: c.ink2 },

    curvestats: { flexDirection: 'row', gap: 8, backgroundColor: c.raised, borderRadius: 20, paddingVertical: 14, paddingHorizontal: 16 },
    curvestatsStack: { flexDirection: 'column', gap: 14 },
    statColStack: { flex: 0, flexGrow: 0, flexShrink: 0, alignSelf: 'stretch' },
    statCol: { flex: 1, minWidth: 0, gap: 4 },
    statCap: { fontSize: 12, fontWeight: '500', color: c.ink2 },
    statNote: { marginTop: -6, paddingHorizontal: 4, fontSize: 13, lineHeight: 18, color: c.ink3 },
    statNumRow: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap' },
    statNum: { fontSize: 34, fontWeight: '300', color: c.ink, letterSpacing: -1, fontVariant: ['tabular-nums'] },
    statUnit: { fontSize: 13, color: c.ink3, fontFamily: MONO['400'], marginLeft: 3 },
    // the hidden copy that measures the Est. level number (same font as AnimatedNumber)
    measure: { position: 'absolute', left: 0, top: 0, opacity: 0, fontFamily: fontFamilyFor('300'), fontWeight: undefined },
    unitInline: { fontSize: 13, color: c.ink3, fontFamily: MONO['400'] },
    heroUnit: { fontSize: 15, color: c.ink2, marginTop: 2 },

    list: { backgroundColor: c.raised, borderRadius: 22, paddingHorizontal: 16 },
    legendRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line },
    legendNameCol: { flex: 1, minWidth: '42%' },
    legendName: { fontSize: 17, color: c.ink },
    legendTier: { fontSize: 12, fontWeight: '500', marginTop: 2 },
    legendLevel: { flexShrink: 1, maxWidth: '42%', fontSize: 15, fontWeight: '500', color: c.ink, fontFamily: MONO['500'], textAlign: 'right', fontVariant: ['tabular-nums'] },
    legendHalf: { fontSize: 13, color: c.ink3, width: 52, textAlign: 'right' },
    combinedSwatch: { width: 16, height: 4, borderRadius: 2 },

    toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.raised, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 14 },
    toggleLabel: { fontSize: 17, fontWeight: '600', color: c.ink },
    toggleHint: { fontSize: 13, color: c.ink2, marginTop: 2, lineHeight: 18 },

    cardHead: { fontSize: 17, fontWeight: '600', color: c.ink },
    dateBtn: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, borderRadius: 14, backgroundColor: c.well, paddingHorizontal: 14 },
    dateBtnText: { fontSize: 17, color: c.ink },
    foot: { fontSize: 13, lineHeight: 18, color: c.ink2 },
    noStudy: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 12 },
    noStudyText: { flex: 1, minWidth: 0, fontSize: 13, lineHeight: 18, color: c.attention },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    pill: { flexDirection: 'row', alignItems: 'center', minHeight: 36, borderRadius: 18, paddingHorizontal: 14, borderWidth: 1, borderColor: c.line },
    pillOn: { borderWidth: 1.5, borderColor: c.ink, backgroundColor: c.raised, paddingHorizontal: 13.5 },
    pillText: { fontSize: 13, color: c.ink2 },
    pillTextOn: { color: c.ink, fontWeight: '600' },
    sep: { height: 1, backgroundColor: c.line },
    readoutRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    readoutName: { flex: 1, minWidth: '38%', fontSize: 17, lineHeight: 22, color: c.ink },
    readoutVal: { flexShrink: 1, fontSize: 17, lineHeight: 22, color: c.ink, fontFamily: MONO['500'], fontVariant: ['tabular-nums'], textAlign: 'right' },

    noteBlock: { gap: 6 },
    noteSep: { borderTopWidth: 1, borderTopColor: c.line, paddingTop: 12 },
    noteHead: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
    noteName: { fontSize: 17, fontWeight: '600', color: c.ink, flexShrink: 1 },
    otag: { minHeight: 24, borderRadius: 12, borderWidth: 1, paddingHorizontal: 9, justifyContent: 'center' },
    otagText: { fontSize: 12, fontWeight: '600' },
    sourceText: { fontSize: 13, lineHeight: 18, color: c.ink3 },
    linkBtn: { minHeight: 28, justifyContent: 'center', alignSelf: 'flex-start' },
    link: { fontSize: 13, color: c.ink, textDecorationLine: 'underline', textDecorationColor: c.tick },
    disclaimer: { fontSize: 13, lineHeight: 18, color: c.ink2, paddingHorizontal: 4 },

    emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
    emptyIcon: { marginBottom: 12 },
    emptyTitle: { fontSize: 22, fontWeight: '600', color: c.ink, marginBottom: 8, textAlign: 'center' },
    emptySub: { fontSize: 15, lineHeight: 20, color: c.ink2, textAlign: 'center' },

    modalScrim: { flex: 1, backgroundColor: c.overlay, justifyContent: 'flex-end' },
    sheet: { backgroundColor: c.raised, borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 20, paddingBottom: 32, gap: 12, maxHeight: '80%', width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center', ...EDGE_BLEED },
    sheetHeadRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
    sheetTitle: { fontSize: 22, fontWeight: '600', color: c.ink, flexShrink: 1 },
    sheetDoneText: { fontSize: 17, fontWeight: '600', color: c.ink },
    sheetHint: { fontSize: 15, color: c.ink2 },
    sheetList: { flexGrow: 0 },
    actlist: { borderRadius: 16, borderWidth: 1, borderColor: c.line, overflow: 'hidden' },
    actrow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 10, paddingHorizontal: 14 },
    actrowSep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line },
    actrowOn: { borderWidth: 2, borderColor: c.ink, borderRadius: 16 },
    optionMain: { flex: 1, minWidth: 0 },
    optionName: { fontSize: 17, fontWeight: '600', color: c.ink },
    optionSub: { fontSize: 15, color: c.ink2, marginTop: 2 },
    sheetFoot: { fontSize: 13, lineHeight: 18, color: c.ink2 },
  });
}
