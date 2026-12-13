/**
 * DoseTrace — Journey tab (redesign, A-52 dashboard approved by the founder 2026-09-29:
 * "I like this proposal. Keep this.").
 *
 * A dashboard: the AI food log card on top (the daily habit), then two tiles side by
 * side — Progress (your numbers + reality check → the Progress screen, which holds the
 * full calculator: numbers → target → daily plan → reality check → progress) and Dose
 * accumulation (→ the curve; Premium). Rebuild = replace: the long scroll moved behind
 * the Progress tile unchanged, nothing removed.
 *
 * S-26 book layout (docs/specs/book-layout.md BK-5): on an unfolded foldable the dashboard
 * is the left page and the right page shows Your progress by default; the food log card
 * opens the AI food log chat there, the Dose accumulation tile the Curve (Premium; free
 * users get the Paywall full screen as today, BK-11). The chosen card has an ink outline
 * (BK-8). On a phone, or folded, nothing changes (BK-2).
 */

import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { useWindowSize } from '../lib/windowSize';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TAB_SCREEN_EDGES } from '../lib/tabBarStyle';
import { useNavigation, useFocusEffect, useRoute, NavigationContext } from '@react-navigation/native';
import BookPanes, { useBook, useBookSelection, useFoldPush } from '../components/BookPanes';
import SearchCorner, { SEARCH_PAGE, useTitleFit } from '../components/SearchCorner';
import { HEADER_ROW, HEADER_STACKED, TITLE_STACKED } from '../lib/searchCorner';
import AppSearchScreen from './AppSearchScreen';
import { setSelection, clearSelection } from '../lib/bookSelection';
import { useTabReset } from '../lib/useTabReset';
import ProgressScreen from './ProgressScreen';
import SerumCurveScreen from './SerumCurveScreen';
import { FeaturePreviewSheet } from '../components/FeaturePreviews';
import FoodChatScreen from './FoodChatScreen';
import { useLanguage } from '../i18n/LanguageContext';
import { useTheme } from '../lib/theme';
import { hasPremium } from '../lib/entitlement';
import { Analytics } from '../lib/analytics';
import { usePremiumUpdates } from '../lib/usePremium';
import { addSyncListener } from '../lib/sync';
import { curveReloadOnSync, sameCurveLevel } from '../lib/curveReload';
import { getCachedUser } from '../lib/supabase';
import { getActiveProtocols, getHistoryProtocols, getLogsSince } from '../lib/database';
import { readProgressTile } from '../lib/progressTileLoad';
import { formatDate, formatNumber, formatInt } from '../lib/localeFormat';
import LearnBlock from './components/LearnBlock';
import { defaultCurveLevel, CURVE_LOG_LOOKBACK_DAYS, curveHistoryProtocols } from '../lib/serumModel';
import { bodyLevelParts, depotText, heroFontSize } from '../lib/doseInBody';
import { loadCurveView } from '../lib/curveViewStore';
import { MONO } from '../lib/fonts';
import { displayColor } from '../lib/protocolColors';
import FoodLogHero from './components/FoodLogHero';
import DashTile, { dashTileStyles } from './components/DashTile';
import { CONTENT_MAX_WIDTH } from '../lib/responsive';
import WholeWordText from '../components/WholeWordText';

// S-26 BK-19: the events that change what the Progress tile shows. A calculator change saved
// on the Progress page (the right page beside the tiles, which never lose focus) or a sync
// that may have pulled one from another device.

function tilesNeedRefresh(e) {
  if (!e) return false;
  if (e.type === 'sync_complete' || e.type === 'import_complete') return true;
  return e.type === 'data_changed' && e.what === 'calc';
}

// AD-96 B: what the Est. level tile is computed from, read as the Curve screen reads it — the Dose log
// over the whole look-back (spec PK-15) and the protocols the Curve offers, ended runs included (a
// Restart's declared part never overlaps them, R12) — so the tile and the screen show one number.
function curveLevelData(userId) {
  let logs = [];
  try {
    logs = getLogsSince(userId, new Date(Date.now() - CURVE_LOG_LOOKBACK_DAYS * 24 * 3600 * 1000).toISOString()) || [];
  } catch { logs = []; }
  return { logs, history: getHistoryProtocols(userId) };
}

export default function JourneyScreen() {
  const { t, language } = useLanguage();
  const { fontScale } = useWindowSize(); // A-129: every window read goes through the measured root
  // Tile text helpers in the app language (lib/localeFormat): "Aug 31" / "31 de ago." (the
  // year only when it is not this year), "−3.4" / "−3,4", "2,810" / "2.810".
  const shortDate = (iso) => formatDate(String(iso).slice(0, 10), language, 'dayMonthAuto') || iso;
  const signedDelta = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + formatNumber(Math.abs(v), language, { digits: 1 });
  const fmtInt = (n) => formatInt(n, language);
  const { colors } = useTheme();
  const navigation = useNavigation();
  const s = makeStyles(colors);
  // null = not known yet (reads as free on the dashboard, exactly as before).
  const [premium, setPremium] = useState(null);
  const [previewKey, setPreviewKey] = useState(null); // A-208
  const book = useBook();
  const { sel, params: selParams, explicit } = useBookSelection('Journey', 'progress');
  const dashRef = useRef(null);
  // Founder 2026-12-12: the Evolução tab tapped again returns to its start (the Fold's right page goes back
  // to Progress), then scrolls to the top (lib/tabReset).
  useTabReset('Journey', {
    isAtStart: () => !book || !explicit,
    toStart: () => clearSelection('Journey'),
    scrollTop: () => { if (dashRef.current) dashRef.current.scrollTo({ y: 0, animated: true }); },
  });
  useFoldPush('Journey');
  // The Curve is Premium: if Premium ended while it was the open page, fall back to the default.
  useEffect(() => { if (premium === false && sel === 'curve') clearSelection('Journey'); }, [premium, sel]);
  const open = (value, params = null) => setSelection('Journey', value, { explicit: true, params });
  // App search landing 'curve' (D27, AS-10): what a tap on the Dose accumulation tile does, once
  // Premium is known — free users get the animated explainer first (its Unlock opens the plans).
  const route = useRoute();
  const titleFit = useTitleFit(t('tab_journey')); // AS-22: the title goes under the corner when a word cannot fit
  useEffect(() => {
    const sp = route.params?.search;
    if (!sp || sp.target !== 'curve' || premium === null) return;
    navigation.setParams({ search: undefined });
    if (premium === false) setPreviewKey('serum');
    else if (book) open('curve');
    else navigation.navigate('SerumCurve');
  }, [route.params?.search, premium]); // eslint-disable-line react-hooks/exhaustive-deps
  // The food log card (FoodLogHero) opens the chat with navigation.navigate('FoodChat'). On a
  // book page the chat opens on the right page instead; every other route (the Paywall when
  // the log is locked) goes through unchanged. Stable per navigation, so the card's focus
  // effect does not re-run on every render.
  const heroNav = useMemo(() => {
    if (!book) return null;
    const nav = Object.create(navigation);
    nav.navigate = (...args) => {
      if (args[0] === 'FoodChat') { setSelection('Journey', 'food', { explicit: true, params: args[1] || null }); return undefined; }
      return navigation.navigate(...args);
    };
    return nav;
  }, [book, navigation]);
  const [heroH, setHeroH] = useState(0);
  // Progress tile (redesign part 2): the Progress hero's numbers (lib/progressTile), or null
  // until the user's numbers give an estimate (the tile then shows the prompt sentence).
  const [tile, setTile] = useState(null);
  // PA-10 (docs/specs/food-plan-actual.md): the one read of the Progress numbers (lib/progressTileLoad),
  // the same the food card and the food chat use for the plan.
  const loadTile = useCallback(async () => {
    setTile(await readProgressTile());
  }, []);
  // Dose accumulation tile: the compound the Curve opens on — the first one the user left
  // selected there (lib/curveView), else the first charted — and its Est. level now, the same
  // lib function the Curve screen uses (lib/serumModel), Premium only.
  const [level, setLevel] = useState(null);
  const loadLevel = useCallback(async (isAlive = () => true) => {
    const user = await getCachedUser();
    if (!isAlive() || !user) return;
    const savedView = await loadCurveView(user.id);
    if (!isAlive()) return;
    try {
      // DV-067 (AD-18): the curve's own list (active + ended runs), so a remembered ended run is the tile's too.
      const next = defaultCurveLevel(curveHistoryProtocols(getHistoryProtocols(user.id)), Date.now(), undefined, savedView, curveLevelData(user.id));
      // The same compound, value and unit → no state change (a reload is not a re-render).
      setLevel((prev) => (sameCurveLevel(prev, next) ? prev : next));
    } catch { setLevel(null); }
  }, []);
  // A-164: a Premium change made elsewhere (panel, store expiry, refund) applies while open.
  usePremiumUpdates((pro) => {
    setPremium(pro);
    if (!pro) setLevel(null); else loadLevel().catch(() => {});
  });
  useFocusEffect(useCallback(() => {
    let alive = true;
    hasPremium().then(async (pro) => {
      if (!alive) return;
      setPremium(pro);
      if (!pro) { setLevel(null); return; }
      await loadLevel(() => alive);
    }).catch(() => {});
    loadTile().catch(() => {});
    return () => { alive = false; };
  }, [loadTile, loadLevel]));
  // BK-19: refresh the tiles the moment the Progress page saves, without switching tabs.
  useEffect(() => addSyncListener((e) => {
    if (tilesNeedRefresh(e)) loadTile().catch(() => {});
  }), []);
  // The Est. level follows a selection changed on the Curve page beside it (book layout).
  useEffect(() => addSyncListener((e) => {
    if (e && e.type === 'data_changed' && e.what === 'curve' && premium === true) loadLevel().catch(() => {});
  }), [premium, loadLevel]);
  // PK-16 (1.3.1 review): and the protocols a sync, an import or a dose / protocol change brings,
  // debounced (lib/curveReload, the same events as the Curve screen).
  useEffect(() => curveReloadOnSync(addSyncListener, () => { if (premium === true) loadLevel().catch(() => {}); }), [premium, loadLevel]);
  // Named as the Curve screen names its line (a blend component: "Blend · Component (est.)").
  const lp = level ? level.protocol : null;
  const levelName = !lp ? null
    : lp.__blend ? `${t(lp.__blend)} · ${t(lp.compound_id)} ${t('blend_est_marker')}`
      : (lp.compound_id ? t(lp.compound_id) : lp.name);


  // The right page actually shown (BK-5): the Curve only for Premium; while Premium is not
  // known yet the page waits instead of flashing Progress.
  const page = sel === 'curve' && premium !== true ? (premium === null ? 'wait' : 'progress') : sel;
  const outline = <View pointerEvents="none" style={[StyleSheet.absoluteFill, s.selected]} />;

  const dashboard = (
      <ScrollView ref={dashRef} showsVerticalScrollIndicator={false} contentContainerStyle={s.centered}>
        {/* App search B2: the magnifier in the one corner of the five tab roots (SearchCorner). */}
        <View style={[s.header, s.headerRow, titleFit.stacked && HEADER_STACKED]}>
          <View style={[s.headerText, titleFit.stacked && TITLE_STACKED]}>
            <Text style={titleFit.cap(s.title)}>{t('tab_journey')}</Text>
            <WholeWordText style={s.sub}>{t('journey_subtitle')}</WholeWordText>
          </View>
          <SearchCorner tab="Journey" alignEnd={titleFit.stacked} onSlotLayout={titleFit.onSlotLayout} measure={titleFit.measure(s.title)} />
        </View>

        <View style={s.block}>
          {book ? (
            <View onLayout={(e) => setHeroH(e.nativeEvent.layout.height)}>
              <NavigationContext.Provider value={heroNav}>
                <FoodLogHero variant="journey" planKcal={tile ? tile.planKcal : null} />
              </NavigationContext.Provider>
              {page === 'food' && heroH > 0 ? outline : null}
            </View>
          ) : (
            <FoodLogHero variant="journey" planKcal={tile ? tile.planKcal : null} />
          )}
        </View>

        {/* Mounted again when it flips (key): the tiles (flex: 1) kept the basis Yoga gave them stacked and ran
            past the edge after the largest text size → large without a relaunch (sim 2026-12-03). */}
        <View key={fontScale >= 1.3 ? 'duo-stack' : 'duo-row'} style={[s.duo, fontScale >= 1.3 && s.duoStack]}>
          {/* Redesign part 2: "Progress"; the Progress hero's numbers, or the prompt sentence.
              The tile itself is shared with My Body (A-125, screens/components/DashTile). */}
          <DashTile
            icon="calc_trend"
            iconColor={colors.ink2}
            title={t('cal_snap_title')}
            onPress={() => (book ? open('progress') : navigation.navigate('Progress'))}
            book={book}
            selected={page === 'progress'}
          >
            {tile ? (
              <>
                <View style={s.num}>
                  <WholeWordText style={s.cap}>{t(tile.avg7 ? 'cal_weight_avg7' : 'cal_weight')}</WholeWordText>
                  <WholeWordText style={s.big}>{formatNumber(tile.weight, language)}<Text style={s.unit}> {t(tile.unit === 'lb' ? 'cal_unit_lb' : 'cal_unit_kg')}</Text></WholeWordText>
                  {tile.since ? (
                    <WholeWordText style={s.foot}>
                      {t('cal_since_date').replace('{date}', shortDate(tile.since.date))} <Text style={s.vin}>{signedDelta(tile.since.delta)}{'\u00A0'}{t(tile.unit === 'lb' ? 'cal_unit_lb' : 'cal_unit_kg')}</Text>
                    </WholeWordText>
                  ) : null}
                </View>
                <View style={[s.num, s.numSep, s.numEnd]}>
                  <WholeWordText style={s.cap}>{t('cal_tdee')}</WholeWordText>
                  <WholeWordText style={s.big}>{fmtInt(tile.tdee)}<Text style={s.unit}> {t('cal_kcal')}</Text></WholeWordText>
                  <View style={[s.chip, tile.measured && s.chipMeas]}>
                    <WholeWordText style={[s.chipText, tile.measured && s.chipMeasText]}>{tile.measured ? t('hy_rc_measured_chip') : t('hy_estimated')}</WholeWordText>
                  </View>
                </View>
              </>
            ) : (
              <WholeWordText style={s.desc}>{t('cal_need_inputs')}</WholeWordText>
            )}
          </DashTile>

          <DashTile
            icon="curve_loose"
            iconColor={colors.data}
            title={t('body_card_dosing_title')}
            tag={premium === false ? t('paywall_premium') : null}
            onPress={() => {
              // A-208: free users see the animated preview first; its Unlock opens the Paywall.
              if (premium === null) return; // DV-154: unknown waits (no tag, no preview for a paying user)
              Analytics.viewed('serum_curve'); // DV-105: the same events as My Body's tile
              if (premium === false) Analytics.previewSheetViewed('serum_curve');
              if (premium === false) { setPreviewKey('serum'); return; }
              if (book) open('curve'); else navigation.navigate('SerumCurve');
            }}
            book={book}
            selected={page === 'curve'}
          >
            {premium && level ? (
              <>
                <View style={s.nameRow}>
                  <View style={[s.dot, { backgroundColor: displayColor(level.protocol.color) || colors.data }]} />
                  <WholeWordText style={s.name}>{levelName}</WholeWordText>
                </View>
                <View style={[s.num, s.numEnd]}>
                  <WholeWordText style={s.cap}>{t('curve_current_level')}</WholeWordText>
                  {/* DB-9 (docs/specs/dose-in-body.md): the amount in the body, as on the curve — the band, the
                      ceiling or "Parte já no corpo: sem estudo"; an oil ester adds what is still at the injection site */}
                  {(() => {
                    const bp = level.body ? bodyLevelParts(level.body, { t, language, unit: level.unit, parent: level.parent, doses: [level.doseInUnit] }) : null;
                    if (!bp) return null;
                    if (bp.note) return <WholeWordText style={[s.foot, s.bodyNote]}>{bp.note}</WholeWordText>;
                    return (
                      <>
                        {bp.pre ? <WholeWordText style={s.cap}>{bp.pre}</WholeWordText> : null}
                        <Text style={[s.big, { color: colors.data, fontSize: heroFontSize(bp.num, 34) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}>{bp.num}</Text>
                        <WholeWordText style={s.cap}>{bp.unit}</WholeWordText>
                      </>
                    );
                  })()}
                  {level.body && level.body.depot != null ? <WholeWordText style={[s.foot, { color: colors.depot }]}>{depotText(level.body, { t, language, unit: level.unit, parent: level.parent })}</WholeWordText> : null}
                  {/* PK-11 (founder 2026-10-26): the same line as the curve while nothing is marked complete */}
                  {level.noLogs ? <WholeWordText style={s.foot}>{t('curve_no_logs')}</WholeWordText> : null}
                  <View style={s.chip}><WholeWordText style={s.chipText}>{t('hy_estimated')}</WholeWordText></View>
                </View>
              </>
            ) : (
              <WholeWordText style={s.desc}>{t('body_card_dosing_desc')}</WholeWordText>
            )}
          </DashTile>
        </View>

        {/* Redesign part 3: Understand the numbers + Sources & references under the tiles. */}
        <LearnBlock style={s.learn} />

        <View style={{ height: 24 }} />
      </ScrollView>
  );

  // A-208: the Premium preview sheet, mounted on the phone path and on the book alike.
  const previewSheet = (
    <FeaturePreviewSheet featureKey={previewKey} onClose={() => setPreviewKey(null)} onUnlock={() => { const k = previewKey; setPreviewKey(null); setTimeout(() => navigation.navigate('Paywall', { source: `journey_${k}_preview` }), 300); }} />
  );

  if (!book) {
    return (
      <SafeAreaView style={s.container} edges={TAB_SCREEN_EDGES}>
        {dashboard}
        {previewSheet}
      </SafeAreaView>
    );
  }

  const right = page === SEARCH_PAGE ? <AppSearchScreen embedded tab="Journey" />
    : page === 'food' ? <FoodChatScreen embedded params={selParams} />
      : page === 'curve' ? <SerumCurveScreen embedded />
        : page === 'wait' ? <View style={s.container} />
          : <ProgressScreen embedded />;

  return (
    <SafeAreaView style={s.container} edges={TAB_SCREEN_EDGES}>
      <BookPanes left={dashboard} right={right} rightKey={page} />
      {previewSheet}
    </SafeAreaView>
  );
}

// Graduated (DESIGN.md §3–§5): tiles as tall as their content, 34 pt numbers.
const makeStyles = (c) => StyleSheet.create({
  container: { flex: 1, backgroundColor: c.ground },
  centered: { width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  header: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 18, gap: 4 },
  headerRow: HEADER_ROW, // B2: title column + the search corner (lib/searchCorner)
  headerText: { flex: 1, minWidth: 0, gap: 4 },
  title: { fontSize: 34, fontWeight: '700', color: c.ink, letterSpacing: -0.8 },
  sub: { fontSize: 15, color: c.ink2 },
  block: { paddingHorizontal: 16, marginBottom: 12 },
  duo: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, alignItems: 'stretch' },
  duoStack: { flexDirection: 'column' }, // prototype .duo.stack from ~130% text size
  // The tile and its content (num, big, unit, cap, foot, desc, the BK-8 outline): shared with My Body.
  ...dashTileStyles(c),
  nameRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  dot: { width: 9, height: 9, borderRadius: 5, marginTop: 6 },
  name: { flex: 1, fontSize: 15, color: c.ink },
  chip: { alignSelf: 'flex-start', minHeight: 26, borderRadius: 13, borderWidth: 1, borderColor: c.line, paddingHorizontal: 10, justifyContent: 'center', marginTop: 2 },
  chipText: { fontSize: 12, fontWeight: '500', color: c.ink2 },
  chipMeas: { borderColor: c.data },
  chipMeasText: { color: c.data },
  vin: { fontFamily: MONO['500'], color: c.ink, fontVariant: ['tabular-nums'] },
  learn: { marginHorizontal: 16, marginTop: 20 },
  bodyNote: { color: c.ink },
});
