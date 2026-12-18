import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  ActivityIndicator,
  Linking,
  Platform,
} from 'react-native';
import DecoratedText from '../components/DecoratedText';
import { useWindowSize } from '../lib/windowSize';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { TAB_SCREEN_EDGES } from '../lib/tabBarStyle';
import { useFocusEffect } from '@react-navigation/native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { supabase, getCachedUser } from '../lib/supabase';
import { hasPremium } from '../lib/entitlement';
import { usePremiumUpdates } from '../lib/usePremium';
import { formatDate as localeDate, MONTHS_SHORT, labelColon } from '../lib/localeFormat';
import { getReportName, saveReportName } from '../lib/profileName';
import { saveProfileFields } from '../lib/profile';
import { reportNameSheet } from '../lib/reportNameSheet';
import { useLanguage } from '../i18n/LanguageContext';
import { Analytics } from '../lib/analytics';
import { getBiomarkers, insertBiomarkers, addBiomarkerToReport, updateBiomarker, deleteBiomarker, deleteBiomarkerReport, moveBiomarkerReport, getAllDataForExport, getVaccines, getLogsSince } from '../lib/database';
import { unrecordedQueue } from '../lib/doseActions';
import UnrecordedHost from './components/UnrecordedHost';
import { labMissedCount } from '../lib/unrecordedPeriod';
import { labLineTexts } from '../lib/unrecordedText';
import { localISO } from '../lib/localDate';
import { buildRecordsCSV, buildRecordsHTML, canonicalMarker, markerSeries as buildMarkerSeries, byReportThenBatch } from '../lib/exportRecords';
import { markerLabel, markerToSave } from '../lib/markerNames';
import { isFavorite, setFavorite, setReportTag, dropReportDate } from '../lib/bodyPrefs';
import { loadLabPrefs, saveLabStar, saveLabTags } from '../lib/labPrefs';
import { hasNativeModule } from '../lib/nativeModule';
import { removeExportFiles, sharedFilePath, moveIntoSharedFile, RECORDS_CSV_NAME, RECORDS_PDF_NAME } from '../lib/exportFile';
import { requestSync } from '../lib/sync';
import { hasAIConsent, grantAIConsent, AI_PRIVACY_URL } from '../lib/aiConsent';
import { useTheme } from '../lib/theme';
import FeatureIcon from '../components/FeatureIcon';
import SegmentedBar from '../components/SegmentedBar';
import FeatureExplainerGate from '../components/FeatureExplainerGate';
import { FeaturePreviewSheet } from '../components/FeaturePreviews';
import { CONTENT_MAX_WIDTH } from '../lib/responsive';
import { MONO } from '../lib/fonts';
import Svg, { Path } from 'react-native-svg';
import MarkerChart from './components/MarkerChart';
import { hasTimeChart } from '../lib/markerChart';
import VaccinesSection from './components/VaccinesSection';
import VaccinePage from './components/VaccinePage';
import InsulinDiarySection from './components/InsulinDiarySection';
import InsulinConsultSheet from './components/InsulinConsultSheet';
import useInsulinDiary from './components/useInsulinDiary';
import { DTSheet, DTActionSheet, DTPickerSheet, DTWheel } from './components/ProtocolParts';
import { BottomSheet, SheetBar, CloseBar } from './components/BodySheets';
import CheckMark, { CrossMark } from '../components/CheckMark';
import BookPanes, { useBook, useBookSelection, usePaneWidths } from '../components/BookPanes';
import SearchCorner, { SEARCH_PAGE, useTitleFit } from '../components/SearchCorner';
import { HEADER_ROW, HEADER_STACKED, TITLE_STACKED } from '../lib/searchCorner';
import AppSearchScreen from './AppSearchScreen';
import { requestVaccine } from '../lib/appSearchStore';

// The book's left page title row starts 12 pt below the top safe area (scrollPad paddingTop 4 +
// bookHero paddingTop 8); the search corner is lifted to the shared 8 pt (B2).
const BODY_BOOK_HEADER_TOP = 12;
import { defaultSelection, pageWidth } from '../lib/bookLayout';
import { setSelection, clearSelection } from '../lib/bookSelection';
import { useTabReset } from '../lib/useTabReset';
import DashTile, { dashTileStyles } from './components/DashTile';
import { reportCards, buildReport, orderCards, labTileSummary, markerCount } from '../lib/labReports';
import SerumCurveScreen from './SerumCurveScreen';
import { pluralKey } from '../lib/plural';
import { latestVaccine, exportVisible, deleteValueCopy, insulinCardLine } from '../lib/bodyHub';
import { formatTime } from '../lib/timeFormat';
import { validateExtraction, scanErrorKind, scanErrorSheet } from '../lib/bodyScan';
import { errorSheet, errorTitle } from '../lib/errorSheet';
import { invokeAI, AI_DOC_WAIT_MS } from '../lib/aiWait';
import { scanResult, parseLabInput, labValueText, labNumberText, labInputText, chartPoints, isWordResult } from '../lib/labValue';
import { todayLocal, wheelColumns, wheelAfter } from '../lib/bodyDates';
import { rowButtonA11y } from '../lib/a11yRow';
import { fetchScanUsage, scanUsageLine, scanUsageShown } from '../lib/scanUsage';
import { movedCardKey, applyLabelMoves } from '../lib/labDateMove';
import CollapsibleSection from '../components/CollapsibleSection';
import { imageMediaType } from '../lib/imageType';
import { breakAfterHyphens } from '../lib/textBreaks';
import WholeWordText from '../components/WholeWordText';

const NAV_MAX_SCALE = 1.4; // the nav row (back link and its actions) stops growing here, like the other bars

// Small monoline controls of the Lab test journal (prototype CHEV / BI.star / BI.pen,
// 24-grid, 1.8 stroke). Colors always come from the theme.
function Chevron({ color, flip }) {
  return (
    <View style={flip ? { transform: [{ scaleX: -1 }] } : null}>
      <Svg width={9} height={15} viewBox="0 0 10 16" fill="none">
        <Path d="M2 2l6 6-6 6" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </View>
  );
}
function StarGlyph({ color, filled, size = 20 }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M12 5l1.7 4.6 5 .2-3.9 3.1 1.3 4.8L12 15l-4.1 2.7 1.3-4.8-3.9-3.1 5-.2z"
        fill={filled ? color : 'none'} stroke={color} strokeWidth={1.8} strokeLinejoin="round" />
    </Svg>
  );
}
function PenGlyph({ color, size = 18 }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M5 19l1-4L15.5 5.5a2 2 0 0 1 3 3L9 18z" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M13.5 7.5l3 3" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}


// Client-side pre-check: reject files over 10MB before reading into memory.
// The edge function enforces its own ~15MB base64 cap server-side.
const MAX_FILE_BYTES = 10 * 1024 * 1024;
// The Test date wheel (MB-17): a lab test is never in the future.
const TEST_DATE_RANGE = { back: 30, ahead: 0 };

// S-26 book layout, My Body (docs/specs/book-layout.md BK-6, BK-10), rebuilt for A-125
// (docs/specs/my-body-tiles.md MB2-4): the left page is the hub (two tiles, Dose accumulation,
// the footnote) and the right page the open journal. Pure and self-contained so the tests can
// run them. Right-page ids: 'labs' (the lab journal, the default) and 'vaccines' (the vaccine
// journal); inside them a lab test = its card key (lib/labReports), a marker = 'marker:' + its
// canonical key, a vaccine's read page = 'vax:' + its id (BK-18); Dose accumulation = 'curve'.
// `group` names the journal a page belongs to: its tile carries the outline (BK-8).

// What the right page shows. A chosen test or marker that no longer exists (deleted, renamed)
// falls back to the lab journal, a deleted vaccine to the vaccine journal; Dose accumulation only
// for Premium. Never blank. `vaxKeys`: the ids of the user's vaccines, as strings (BK-18).
// A lab report's tags (founder 2026-10-27, collapse rule): with tags the card shows them open; with none
// the block arrives closed ("Nenhuma etiqueta"), a tap opens the field.
function TagsFrame({ hasTags, s, title, empty, children }) {
  if (hasTags) {
    return (
      <View style={s.card}>
        <WholeWordText style={s.head}>{title}</WholeWordText>
        {children}
      </View>
    );
  }
  return (
    <CollapsibleSection title={title} summary={empty}>
      <View style={s.foldIn}>{children}</View>
    </CollapsibleSection>
  );
}

function bodyRightPage({ sel, reportKeys, markerKeys, vaxKeys, premium }) {
  const has = (keys, k) => (keys && typeof keys.has === 'function' ? keys.has(k) : Array.isArray(keys) && keys.includes(k));
  const labs = { type: 'labs', id: 'labs', group: 'labs' };
  const vaccines = { type: 'vaccines', id: 'vaccines', group: 'vaccines' };
  if (sel === 'curve') return premium ? { type: 'curve', id: 'curve', group: 'curve' } : labs;
  if (sel === 'vaccines') return vaccines;
  if (sel === 'insulin') return { type: 'insulin', id: 'insulin', group: 'insulin' }; // DI-24: the insulin and glucose diary
  if (typeof sel === 'string' && sel.indexOf('vax:') === 0) {
    const key = sel.slice('vax:'.length);
    return has(vaxKeys, key) ? { type: 'vaccine', key, id: sel, group: 'vaccines' } : vaccines;
  }
  if (typeof sel === 'string' && sel.indexOf('marker:') === 0) {
    const key = sel.slice('marker:'.length);
    if (has(markerKeys, key)) return { type: 'marker', key, id: sel, group: 'labs' };
  } else if (sel && sel !== 'labs' && has(reportKeys, sel)) {
    return { type: 'report', key: sel, id: sel, group: 'labs' };
  }
  return labs;
}

// BK-10, folding: what the one-column My Body shows. An open add/edit vaccine sheet wins
// (its typed values are carried over); then what the user opened on the right page: a journal
// opens as its phone screen, a test or marker as its detail with "‹ back", a vaccine's read page
// as the vaccine journal (the phone has no read page; a tap there opens the sheet, as today),
// Dose accumulation is pushed as today. A default nobody chose changes nothing (the hub stays).
function bodyFoldPlan({ sel, explicit, vaxSheetOpen }) {
  if (vaxSheetOpen) return { section: 'vaccines', detail: null };
  if (!explicit || !sel || sel === 'search') return null; // the app search ('search', SearchCorner SEARCH_PAGE) moves to its own screen
  if (sel === 'curve') return { section: null, detail: null, push: 'SerumCurve' };
  if (sel === 'labs') return { section: 'labs', detail: null };
  if (sel === 'insulin') return { section: 'insulin', detail: null };
  if (sel === 'vaccines' || sel.indexOf('vax:') === 0) return { section: 'vaccines', detail: null };
  if (sel.indexOf('marker:') === 0) return { section: 'labs', detail: { type: 'marker', key: sel.slice('marker:'.length) } };
  return { section: 'labs', detail: { type: 'report', key: sel } };
}

// BK-10, unfolding: the journal, test or marker open in the one-column screen moves onto the
// right page; from the hub the right page keeps its default (the lab journal).
function bodyUnfoldSel({ section, detail }) {
  if (section === 'vaccines') return 'vaccines';
  if (section === 'insulin') return 'insulin';
  if (section !== 'labs') return null;
  if (detail && detail.type === 'report') return detail.key;
  if (detail && detail.type === 'marker') return 'marker:' + detail.key;
  return 'labs';
}

// BK-18: the chosen vaccine is gone from a fresh list (deleted from its sheet, or by sync), so
// the right page goes back to the vaccine journal.
function staleVaccineSel(sel, list) {
  if (typeof sel !== 'string' || sel.indexOf('vax:') !== 0) return false;
  const id = sel.slice('vax:'.length);
  return !(list || []).some(v => String(v.id) === id);
}

// Free-feature explainer of the lab journal (Today redesign part 18), until the user has a
// lab value of their own (synced biomarkers).
function labExplainers(userId) {
  return [{ key: 'labsman', used: (getBiomarkers(userId) || []).length > 0 }];
}

export default function BodyScreen({ navigation, route }) {
  const { t, language, timeFormat } = useLanguage();
  const { colors } = useTheme();
  const { width: windowWidth, fontScale } = useWindowSize();
  // Chart width: the page (the safe area: the closed Duo's status column is not page) minus the scroll
  // gutter (16×2) and the card padding (18×2).
  const insets = useSafeAreaInsets();
  const CHART_WIDTH = Math.min(pageWidth({ width: windowWidth, insets, book: false }), CONTENT_MAX_WIDTH) - 32 - 36;
  // Book layout: the marker chart sized on the right page as it really is (BK-9: gutter on the hinge).
  const panes = usePaneWidths();
  const bookChartWidth = Math.min(panes.right, CONTENT_MAX_WIDTH) - 32 - 36;
  // AS-22: the title goes under the corner when a word cannot fit beside it (components/SearchCorner).
  const titleFit = useTitleFit(t('tab_body'));
  const s = useMemo(() => {
    const b = makeStyles(colors);
    return titleFit.stacked ? { ...b, hubHero: [b.hubHero, HEADER_STACKED], bookHero: [b.bookHero, HEADER_STACKED] } : b;
  }, [colors, titleFit.stacked]);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [previewKey, setPreviewKey] = useState(null); // A-208: the Premium feature whose animated preview shows
  // null until hasPremium answers (AD-99 review: no scan line is drawn while it is unknown).
  const [premium, setPremium] = useState(null);
  usePremiumUpdates(setPremium); // A-164: a Premium change made elsewhere applies while open
  // DoseTrace sheets (MB-12, MB-13, MB-15, MB-25): `sheet` over the screen; `sourceChoice` the
  // bottom action sheet; `valueSheet` over Edit value; `exportSheet` over Choose what to export.
  const [sheet, setSheet] = useState(null);
  const [sourceChoice, setSourceChoice] = useState(null);
  const [valueSheet, setValueSheet] = useState(null);
  const [exportSheet, setExportSheet] = useState(null);
  // Lab test journal drill-down (prototype reportScreen / markerScreen):
  // null (the journal) | { type: 'report', key } | { type: 'marker', key }.
  const [detail, setDetail] = useState(null);
  const [viewMode, setViewMode] = useState('date');     // 'date' | 'marker'
  const [search, setSearch] = useState('');
  const [newestFirst, setNewestFirst] = useState(true);
  const [favorites, setFavorites] = useState([]);       // marker names (lib/labPrefs, DV-006)
  const [favOnly, setFavOnly] = useState(false);
  const [reportTags, setReportTags] = useState({});     // { 'YYYY-MM-DD': [label, ...] } (lib/labPrefs, DV-006)
  const [tagDraft, setTagDraft] = useState('');
  const [section, setSection] = useState(null);         // null (hub) | 'labs' | 'vaccines' | 'insulin' | 'calc'
  // DI-24..DI-28: the insulin and glucose diary (its card, its list, the sheet for the consultation). Health privacy: no analytics.
  const insulin = useInsulinDiary();
  const [consultOpen, setConsultOpen] = useState(false);

  const [exporting, setExporting] = useState(false);
  const [vaccineList, setVaccineList] = useState([]);
  // Export selection
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [selMarkers, setSelMarkers] = useState(() => new Set());
  const [selVaccines, setSelVaccines] = useState(() => new Set());
  // Editing a stored marker (correcting an extracted value).
  const [mEdit, setMEdit] = useState(null);
  // A-202: the window's mode (add or edit), kept until the next open so it never flips to Edit value
  // while it slides away after Save.
  const [mAdding, setMAdding] = useState(false);
  const savingRef = useRef(false); // A-202: one Save at a time (the add may wait for the session)
  const [mName, setMName] = useState('');
  const [mValue, setMValue] = useState('');
  const [mUnit, setMUnit] = useState('');
  const [mDate, setMDate] = useState('');
  const [mDateWheel, setMDateWheel] = useState(false);
  // AD-99: the server's count of this month's AI scans ({ used, renewsOn }), or null (no line).
  const [scanUsage, setScanUsage] = useState(null);
  // AD-100: "Change this test's date" — { card, date } while its window is open.
  const [dateMove, setDateMove] = useState(null);
  // Unrecorded period, option B (UP-22 / UP-23 / UP-34). doseLogs: the dose rows the lab line counts. labAskRef:
  // a lab test with a past date just saved — its question opens once nothing else is on screen.
  // Read again whenever the tests are read (rows) — the 14 days before the oldest test bound the read.
  const doseLogs = useMemo(() => {
    try {
      const dates = (rows || []).map((r) => String(r.report_date || '').slice(0, 10)).filter(Boolean).sort();
      const uid = rows && rows[0] && rows[0].user_id;
      if (!dates.length || !uid) return [];
      const from = new Date(`${dates[0]}T00:00:00`);
      from.setDate(from.getDate() - 15);
      return getLogsSince(uid, from.toISOString()) || [];
    } catch { return []; }
  }, [rows]);
  const labAskRef = useRef(null);
  const unrecHostRef = useRef(null);
  const sheetRef = useRef(null); sheetRef.current = sheet;
  const valueSheetRef = useRef(null); valueSheetRef.current = valueSheet;
  const mEditRef = useRef(null); mEditRef.current = mEdit;
  const dateMoveRef = useRef(null); dateMoveRef.current = dateMove;
  // One popup at a time: the lab question opens once the saved / imported notice and the windows are closed.
  useEffect(() => {
    if (labAskRef.current && !sheet && !valueSheet && !mEdit && !dateMove) { const id = setTimeout(openLabAsk, 450); return () => clearTimeout(id); }
    return undefined;
  }, [sheet, valueSheet, mEdit, dateMove]); // eslint-disable-line react-hooks/exhaustive-deps
  // AD-100 review: label moves whose save failed twice ({ from, to, keepFrom, labels },
  // lib/labDateMove applyLabelMoves) — shown with the moved test and sent with the next label save
  // and the next time My Body opens; never undone onto a date that may have no test.
  const pendingLabelMoves = useRef([]);

  const q = search.trim().toLowerCase();

  // Date view: one card per upload (A-125 MB2-5, lib/labReports), so a duplicate or mistaken
  // second upload on the same date shows as its own card and can be deleted on its own. Each
  // filtered by the marker search, sorted by the chosen order; cards with no matching marker
  // are dropped. `key` is the card's stable id (open, right page, delete).
  const cards = useMemo(() => reportCards(rows), [rows]);
  const reports = useMemo(() => {
    const entries = cards
      .map(c => (q ? { ...c, markers: c.markers.filter(m => String(m.marker || '').toLowerCase().includes(q) || markerLabel(m.marker, language).toLowerCase().includes(q)) } : c))
      .filter(c => c.markers.length > 0);
    return orderCards(entries, newestFirst);
  }, [cards, q, newestFirst]);

  // Marker view: one entry per distinct marker name, with its full value
  // history (oldest → newest for the chart) and the latest reading.
  const allMarkerSeries = useMemo(() => {
    // Group by canonical key so naming variants merge into one series.
    const byKey = {};
    for (const row of rows) {
      (byKey[canonicalMarker(row.marker)] ||= []).push(row);
    }
    return Object.entries(byKey).map(([key, rs]) => {
      const sorted = rs.slice().sort(byReportThenBatch); // DV-074: the same order as the hub and the export
      // A-203: each reading keeps its sign and its words (a word result has value null).
      const points = sorted.map(r => ({ id: r.id, marker: r.marker, date: r.report_date, value: r.value, qualifier: r.qualifier ?? null, value_text: r.value_text ?? null, unit: r.unit }));
      const latest = points[points.length - 1];
      const display = sorted[sorted.length - 1].marker; // most recent original label
      // DV-006: by the canonical key, so a star stored under an older variant shows (and clears).
      return { key, marker: display, points, latest, unit: latest?.unit || '', isFav: isFavorite(favorites, display) };
    });
  }, [rows, favorites]);
  const markerSeries = useMemo(() => {
    let series = allMarkerSeries;
    if (q) series = series.filter(x => x.marker.toLowerCase().includes(q) || markerLabel(x.marker, language).toLowerCase().includes(q));
    if (favOnly) series = series.filter(x => x.isFav);
    // Favorites first, then alphabetical within each group.
    return series.slice().sort((a, b) => (b.isFav - a.isFav) || markerLabel(a.marker, language).localeCompare(markerLabel(b.marker, language)));
  }, [allMarkerSeries, q, favOnly]);

  // The test or marker the user opened. Built from ALL rows (not the search-filtered
  // list), so a test shows every value it holds.
  const reportDetail = useMemo(
    () => (detail?.type === 'report' ? buildReport(rows, detail.key) : null),
    [detail, rows],
  );
  const markerDetail = useMemo(
    () => (detail?.type === 'marker' ? allMarkerSeries.find(x => x.key === detail.key) || null : null),
    [detail, allMarkerSeries],
  );
  // A test that was deleted (or a marker renamed away) closes back to the journal.
  useEffect(() => {
    if (loading || !detail) return;
    if ((detail.type === 'report' && !reportDetail) || (detail.type === 'marker' && !markerDetail)) setDetail(null);
  }, [loading, detail, reportDetail, markerDetail]);
  function openReport(key) { setTagDraft(''); setDetail({ type: 'report', key }); }
  function openMarker(key) { setDetail({ type: 'marker', key }); }

  // S-26 book layout (BK-6), A-125 (MB2-4): on an unfolded foldable the hub is the left page
  // and the tapped tile's journal opens on the right page (the lab journal by default, never
  // blank); a test, marker or vaccine opens in place there with "‹ back" to its journal, Dose
  // accumulation shows the Curve. One column (phone, folded) is exactly the hub → journal →
  // detail flow above (BK-2).
  const book = useBook();
  const { sel, explicit, select } = useBookSelection('Body', defaultSelection('Body'));
  const hubScrollRef = useRef(null);
  // Founder 2026-12-12: the Meu corpo tab tapped again returns to its hub (the journal's back, all the way:
  // the open report or marker closes, then the journal; the Fold's right page goes back to its first item),
  // then scrolls to the top (lib/tabReset). Sheets and windows sit over the bar.
  useTabReset('Body', {
    isAtStart: () => (book ? !explicit : section === null),
    toStart: () => { setDetail(null); setSection(null); fetchReports(); if (book) clearSelection('Body'); },
    scrollTop: () => { if (hubScrollRef.current) hubScrollRef.current.scrollTo({ y: 0, animated: true }); },
  });
  const reportKeys = useMemo(() => new Set(cards.map(c => c.key)), [cards]);
  const markerKeys = useMemo(() => new Set(allMarkerSeries.map(x => x.key)), [allMarkerSeries]);
  const vaxKeys = useMemo(() => new Set(vaccineList.map(v => String(v.id))), [vaccineList]);
  // AS-18: while the app search is the right page, no tile of the left page is outlined.
  const rightPage = book ? (sel === SEARCH_PAGE ? { type: 'search', id: SEARCH_PAGE, group: SEARCH_PAGE } : bodyRightPage({ sel, reportKeys, markerKeys, vaxKeys, premium })) : null;
  const bookReport = rightPage?.type === 'report' ? buildReport(rows, rightPage.key) : null;
  const bookMarker = rightPage?.type === 'marker' ? allMarkerSeries.find(x => x.key === rightPage.key) || null : null;
  const bookVaccine = rightPage?.type === 'vaccine' ? vaccineList.find(v => String(v.id) === rightPage.key) || null : null;
  // AD-99 review: the scan count line is on screen (the phone's lab journal, or the Fold's right
  // page showing it) — the count is asked only then.
  const usageShown = scanUsageShown({ book, section, rightPage: rightPage?.type });
  const usageShownRef = useRef(usageShown);
  function selectReport(key) { if (key !== rightPage?.id) setTagDraft(''); select(key); }
  function selectMarker(key) { select('marker:' + key); }
  // BK-18: a vaccine tapped in the journal on the right page opens its read page there.
  function selectVaccine(v) { select('vax:' + v.id); }

  // Deep link from notifications or Today (e.g. the bloodwork alert → 'labs'). The param is
  // consumed after use so backing out to the hub isn't re-hijacked; on a book the journal opens
  // on the right page. (The calculator/reality-check lives in the Journey tab, not here.)
  useEffect(() => {
    const target = route?.params?.initialSection;
    if (target === 'labs' || target === 'vaccines') {
      setSection(target);
      setDetail(null);
      if (book) select(target);
      navigation.setParams({ initialSection: undefined });
    }
  }, [route?.params?.initialSection]); // eslint-disable-line react-hooks/exhaustive-deps

  // App search landings (AS-8, AS-10, AS-28): the Lab test journal ('labs'; 'export' lands there too,
  // with its Export button — the search never exports), the upload window ('upload', nothing is read
  // or saved before the person goes on), the Vaccine journal, a marker's page or a vaccine's record
  // (on the phone a vaccine opens its sheet, as a tap in the journal does; nothing is saved without
  // Save). Only opens.
  useEffect(() => {
    const sp = route?.params?.search;
    if (!sp || !sp.target) return;
    navigation.setParams({ search: undefined });
    const labs = sp.target === 'labs' || sp.target === 'export' || sp.target === 'upload' || sp.target === 'marker';
    if (labs) {
      setSection('labs');
      setDetail(sp.target === 'marker' && sp.key ? { type: 'marker', key: sp.key } : null);
      if (book) select(sp.target === 'marker' && sp.key ? 'marker:' + sp.key : 'labs');
      if (sp.target === 'upload') handleUploadPress();
    } else if (sp.target === 'vaccines' || sp.target === 'vaccine') {
      setSection('vaccines');
      setDetail(null);
      if (book) select(sp.target === 'vaccine' && sp.key ? 'vax:' + sp.key : 'vaccines');
      else if (sp.target === 'vaccine' && sp.key) requestVaccine(String(sp.key)); // the phone journal opens its sheet
    }
  }, [route?.params?.search]); // eslint-disable-line react-hooks/exhaustive-deps

  // VaccinesSection hands over every fresh list (after an add, edit, delete or sync), so the
  // book's right page shows the saved values (a deleted vaccine falls back to its journal) and
  // the hub tile, the Export button and the export sheet always count the vaccines that exist.
  const selRef = useRef(sel);
  selRef.current = sel;
  const onVaxList = useCallback((list) => {
    setVaccineList(list);
    if (staleVaccineSel(selRef.current, list)) setSelection('Body', 'vaccines', { explicit: true });
  }, []);
  // The read page's Edit opens today's add/edit sheet, in the VaccinesSection kept mounted
  // under it on the right page.
  const vaxControl = useRef(null);
  function editVaccine(v) { if (vaxControl.current) vaxControl.current.openEdit(v); }

  // BK-10: an open add/edit vaccine sheet is carried over a fold/unfold (VaccinesSection
  // keeps its typed values in this ref while it is re-mounted on the other layout).
  const vaxDraft = useRef(null);
  const [vaxSheetOpen, setVaxSheetOpen] = useState(false);

  // BK-10: folding shows the item the user chose as the phone's detail ("‹ back"); unfolding
  // with a detail open selects it on the right page. Nothing typed is lost: every sheet of
  // this screen lives in BodyScreen's own state, outside the layout branch.
  const wasBook = useRef(book);
  useEffect(() => {
    if (wasBook.current === book) return;
    wasBook.current = book;
    if (!book) {
      const plan = bodyFoldPlan({ sel, explicit, vaxSheetOpen });
      if (!plan) return;
      setSection(plan.section);
      setDetail(plan.detail);
      if (plan.push) navigation.navigate(plan.push);
    } else {
      const next = bodyUnfoldSel({ section, detail });
      if (next) select(next);
    }
  }, [book]); // eslint-disable-line react-hooks/exhaustive-deps

  useFocusEffect(
    useCallback(() => {
      Analytics.viewed('body');
      fetchReports();
      if (usageShownRef.current) refreshScanUsage();
    }, [])
  );

  async function fetchReports() {
    const pro = await hasPremium();
    setPremium(pro);
    const user = await getCachedUser();
    if (!user) { setLoading(false); return; }
    const data = getBiomarkers(user.id);
    setRows(data || []);
    setVaccineList(getVaccines(user.id) || []);
    setLoading(false);
    // DV-006: stars and labels from the synced table (lib/labPrefs; user_metadata only as its
    // fallback) — read after the values, so the one-time copy's server read never holds the journal.
    try {
      const prefs = await loadLabPrefs();
      setFavorites(prefs.favorites);
      setReportTags(applyLabelMoves(prefs.tags, pendingLabelMoves.current));
      // AD-100 review: a label move not saved yet is sent again (quiet: the person was told once).
      if (pendingLabelMoves.current.length) saveReportTagOp((tags) => tags, null, true);
    } catch { /* keeps what it shows; read again on the next focus */ }
  }

  // Distinct markers available to include in an export (canonical-merged).
  const exportMarkers = useMemo(() => buildMarkerSeries(rows, { language }), [rows, language]); // A-207: names in the app language

  // AD-99 (picture ad99-ad100-labs.html B / P2): how many AI scans this account used this month,
  // asked of the server (extract-bloodwork usage mode, the ai_scan_usage count it enforces). No
  // answer (offline, an error) → no line. Asked on a focus while the journal is shown, when the
  // journal comes into view and after a scan. AD-99 review: answers can land out of order, so only
  // the latest request's answer is applied (never an older count).
  const usageReq = useRef(0);
  function refreshScanUsage() {
    const n = ++usageReq.current;
    fetchScanUsage((name, opts) => supabase.functions.invoke(name, opts)).then((u) => { if (n === usageReq.current) setScanUsage(u); });
  }

  // The lab journal coming into view (its tile, the Today alert's deep link, the Fold's right page
  // going back to it) asks again. On the first render the focus asks.
  useEffect(() => {
    if (usageShownRef.current === usageShown) return;
    usageShownRef.current = usageShown;
    if (usageShown) refreshScanUsage();
  }, [usageShown]); // eslint-disable-line react-hooks/exhaustive-deps

  // Starred markers. DV-006 (1.3.2): optimistic on screen; saved in the synced table lab_prefs
  // (offline too) — or, while the cloud table is not there yet, as 1.3.1 did (one operation on the
  // fresh user_metadata, only that key) — through lib/labPrefs. A failed save undoes only this change
  // and says so.
  function saveFailed() { notice({ title: errorTitle(t, 'save'), body: t('error_save_failed') }); } // DV-233
  async function toggleFavorite(marker) {
    const on = !isFavorite(favorites, marker);
    setFavorites(prev => setFavorite(prev, marker, on));
    const r = await saveLabStar(marker, on);
    if (r.ok) setFavorites(r.favorites);
    else { setFavorites(prev => setFavorite(prev, marker, !on)); saveFailed(); }
  }

  // Per-test labels ("baseline", "week 8", …). The user's own categorization, keyed by report
  // date. Never interpreted. DV-006: every label change is one pure operation on the labels object
  // (apply), saved through lib/labPrefs saveLabTags — the one label write (table or, before the cloud
  // table exists, the fresh user_metadata). A label move not saved yet (AD-100 review) goes first,
  // so the change applies to the labels as the person sees them.
  async function saveReportTagOp(apply, undo, quiet = false) {
    setReportTags(prev => apply(prev));
    const sent = pendingLabelMoves.current.slice();
    let r;
    try { r = await saveLabTags((tags) => apply(applyLabelMoves(tags, sent))); } catch { r = { ok: false }; }
    if (r.ok) {
      pendingLabelMoves.current = pendingLabelMoves.current.filter(m => !sent.includes(m));
      setReportTags(applyLabelMoves(r.tags, pendingLabelMoves.current));
    } else { if (undo) setReportTags(prev => undo(prev)); if (!quiet) saveFailed(); }
  }
  function addReportTag(date) {
    const tag = tagDraft.trim();
    if (!tag) return;
    const had = (reportTags[date] || []).some(x => x.toLowerCase() === tag.toLowerCase());
    if (!had) saveReportTagOp((tags) => setReportTag(tags, date, tag, true), (tags) => setReportTag(tags, date, tag, false));
    setTagDraft('');
  }
  function removeReportTag(date, tag) {
    saveReportTagOp((tags) => setReportTag(tags, date, tag, false), (tags) => setReportTag(tags, date, tag, true));
  }

  // A DoseTrace sheet with OK (MB-12, MB-13). One that follows the camera / photo library
  // waits for it to close (iOS presents nothing while another view is still animating out).
  // UP-22 / UP-23 (option B): right after a lab test with a past date is saved (read from a photo, a value
  // added, its date moved earlier), the unrecorded-period sheet asks about the doses the curve needs before
  // that day — only the protocols the curve draws, never on an account without the curve (free), even after an
  // "Agora não" on Today. Several values / tests saved in a row → one queue (the latest date asked).
  function askUnrecordedForLab(dateKey) {
    const day = String(dateKey || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day >= localISO(new Date())) return;
    labAskRef.current = !labAskRef.current || day > labAskRef.current ? day : labAskRef.current;
    setTimeout(openLabAsk, 500);
  }
  async function openLabAsk() {
    const day = labAskRef.current;
    if (!day || !unrecHostRef.current || unrecHostRef.current.isOpen()) return;
    if (sheetRef.current || valueSheetRef.current || mEditRef.current || dateMoveRef.current) return; // waits (effect below)
    labAskRef.current = null;
    try {
      if (!(await hasPremium())) return; // UP-23: the free account waits for the Today question
      const { asks } = await unrecordedQueue({ examDay: day });
      if (asks.length) unrecHostRef.current.open(asks, { labDate: formatDate(day) });
    } catch { /* nothing to ask */ }
  }
  function openMissedLog() {
    navigation.navigate('Log', { filter: 'Missed' }); // UP-34: the usual filter, "Perdidas"
  }

  // A sheet shown once a closing picker / bottom sheet has gone (iOS presents one popup at a time).
  function sheetAfterPicker(cfg) { setTimeout(() => setSheet(cfg), 450); }
  function notice(cfg, afterPicker) {
    const withOk = { ...cfg, icon: cfg.icon === undefined ? 'warning' : cfg.icon, buttons: [{ label: t('ok'), kind: 'primary' }] };
    if (afterPicker) setTimeout(() => setSheet(withOk), 450);
    else setSheet(withOk);
  }

  // Founder decision A (2026-10-03): every account — free or Premium — uploads into the ONE
  // monthly scan budget the server keeps (labs, vaccine cards and vials combined: 3 free,
  // 20 Premium; supabase/functions/extract-bloodwork). The app adds no gate of its own; a
  // refused scan shows the server's limit (A-60). (Until then a free user was stopped after
  // one upload per device, with 2 of the 3 monthly scans unused.)
  async function handleUploadPress() {
    chooseSource();
  }

  // Let the user snap a photo, pick an image, or choose a PDF. Any lab, any
  // language — extraction handles all of them. Consent gate first: the file
  // goes to a third-party AI service, and Apple 5.1.1(i)/5.1.2(i) requires
  // explicit permission before anything is sent. Asked in the DoseTrace sheet with the one
  // shared consent key (MB-12); the policy link opens the page and keeps the flow cancelled.
  async function chooseSource() {
    if (!(await hasAIConsent())) {
      setSheet({
        icon: 'ai_spark',
        title: t('ai_consent_title'),
        body: t('ai_consent_body'),
        link: { label: t('ai_consent_privacy'), onPress: () => Linking.openURL(AI_PRIVACY_URL).catch(() => {}) },
        buttons: [
          { label: t('cancel'), kind: 'secondary' },
          { label: t('ai_consent_agree'), kind: 'primary', onPress: async () => { await grantAIConsent(); openSourceChoice(); } },
        ],
      });
      return;
    }
    openSourceChoice();
  }
  function openSourceChoice() {
    setSourceChoice({
      heading: t('blood_upload_choose_title'),
      title: t('blood_upload_choose_sub'),
      options: [
        { label: t('blood_source_camera'), onPress: () => pickImageAndExtract(true) },
        { label: t('blood_source_photo'), onPress: () => pickImageAndExtract(false) },
        { label: t('blood_source_pdf'), onPress: () => pickAndExtract() },
      ],
      cancelLabel: t('cancel'),
    });
  }

  async function pickImageAndExtract(fromCamera) {
    // Confirm the native module exists BEFORE requiring expo-image-picker,
    // whose top-level requireNativeModule('ExponentImagePicker') would otherwise
    // throw in a build that lacks it. PDF/photo upload still works via other paths.
    if (!hasNativeModule('ExponentImagePicker')) { notice(scanErrorSheet('build', t)); return; }
    const ImagePicker = require('expo-image-picker');
    try {
      if (fromCamera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) { notice(scanErrorSheet('camera', t), true); return; }
      }
      const opts = { mediaTypes: ['images'], quality: 0.6, base64: true };
      const result = fromCamera
        ? await ImagePicker.launchCameraAsync(opts)
        : await ImagePicker.launchImageLibraryAsync(opts);
      if (result.canceled) return;

      const asset = result.assets[0];
      const base64 = asset?.base64;
      if (!base64) { notice(scanErrorSheet('read', t), true); return; }
      if (base64.length > MAX_FILE_BYTES * 1.4) { notice(scanErrorSheet('bigPhoto', t), true); return; }
      const mediaType = imageMediaType(asset.base64, asset); // A-205: the bytes decide

      setUploading(true);
      await extractWithClaude(base64, { image: true, mediaType });
    } catch (err) {
      setUploading(false);
      if (__DEV__) console.warn('[bloodwork] pickImageAndExtract failed:', err);
      notice(scanErrorSheet('read', t), true);
    }
  }

  async function pickAndExtract() {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
      });

      if (result.canceled) return;

      const file = result.assets[0];

      // Pre-check file size BEFORE reading the whole file into memory.
      let fileSize = typeof file.size === 'number' ? file.size : null;
      if (fileSize == null) {
        try {
          const info = await FileSystem.getInfoAsync(file.uri, { size: true });
          if (info.exists && typeof info.size === 'number') fileSize = info.size;
        } catch {
          // size unknown — the edge function still enforces its own cap
        }
      }
      if (fileSize != null && fileSize > MAX_FILE_BYTES) {
        notice(scanErrorSheet('big', t), true);
        return;
      }

      setUploading(true);
      const base64 = await FileSystem.readAsStringAsync(file.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });

      await extractWithClaude(base64);
    } catch (err) {
      setUploading(false);
      if (__DEV__) console.warn('[bloodwork] pickAndExtract failed:', err);
      notice(scanErrorSheet('read', t), true);
    }
  }

  async function extractWithClaude(base64, opts) {
    try {
      const user = await getCachedUser();
      if (!user) {
        setUploading(false);
        notice(scanErrorSheet('signin', t));
        return;
      }

      // The Anthropic API key lives only in the extract-bloodwork edge
      // function; the app never talks to api.anthropic.com directly.
      const reqBody = opts?.image
        ? { image_base64: base64, media_type: opts.mediaType, lang: language }
        : { pdf_base64: base64, lang: language };
      // The shared AI wait, the document limit (lib/aiWait, 120 s: a long report takes up to about
      // a minute; S25 2026-11-07 the scans spun for minutes): no answer in time → the existing
      // "Scan service unavailable" sheet (code 'timeout'), and + Upload works again.
      const fnInvoke = (name, o) => supabase.functions.invoke(name, o);
      const { data, error } = await invokeAI(fnInvoke, 'extract-bloodwork', reqBody, { ms: AI_DOC_WAIT_MS });

      if (error) {
        setUploading(false);
        // The edge function tags failures with a `code`: a service-side failure (Anthropic
        // down, key/credit) is never blamed on the user's PDF; the monthly limit names the
        // limit the server sends (A-60).
        const errBody = error.body;
        notice(scanErrorSheet(scanErrorKind({ code: error.code, status: error.status }), t, { what: 'lab', errBody }));
        return;
      }

      const { markers, reportDate: parsedDate, droppedCount, dateFallback } = validateExtraction(data, undefined, language);

      if (markers.length === 0) {
        setUploading(false);
        notice(scanErrorSheet('unread', t));
        return;
      }

      setUploading(false);

      // Auto-save everything the AI read — no marker-by-marker approval. The
      // user curates later via the per-marker editor. Dates come from the
      // document; a fallback (today) is surfaced so it can be corrected.
      const saved = await persistMarkers(markers, parsedDate);
      if (saved === 0) {
        notice(scanErrorSheet('unread', t));
        return;
      }
      const lines = [
        t(pluralKey('blood_imported_body', saved, language)).replace('{count}', String(saved)).replace('{date}', formatDate(parsedDate)),
      ];
      if (dateFallback) lines.push(t('blood_imported_date_fallback'));
      if (droppedCount > 0) lines.push(t(pluralKey('blood_dropped_sub', droppedCount, language)).replace('{count}', String(droppedCount)));
      lines.push(t('blood_imported_hint'));
      notice({ icon: null, title: t('blood_imported_title'), body: lines.join('\n\n') });
    } catch (err) {
      setUploading(false);
      notice(scanErrorSheet('unread', t));
    } finally {
      refreshScanUsage();
    }
  }

  // Insert extracted markers straight into storage (no review gate). Returns the
  // number of rows saved (word results count as markers). A-203: each result is read by
  // lib/labValue scanResult — a number, a sign + number ("> 2.000", "inferior a 0,01", read in the app
  // language) or the report's words (value null); drops rows with no name or no result at all.
  async function persistMarkers(markers, date) {
    const user = await getCachedUser();
    if (!user) { notice(scanErrorSheet('signin', t)); return 0; }
    const rows = markers
      .map(m => {
        const r = scanResult(m, language);
        return {
          user_id: user.id,
          report_date: date,
          marker: String(m.marker || '').trim(),
          value: r ? r.value : null,
          qualifier: r ? r.qualifier : null,
          value_text: r ? r.value_text : null,
          unit: String(m.unit || '').trim(),
        };
      })
      .filter(r => r.marker && (Number.isFinite(r.value) || !!r.value_text));
    if (rows.length === 0) return 0;

    insertBiomarkers(rows);
    Analytics.bloodworkUploaded({ biomarkerCount: rows.length });
    fetchReports();
    requestSync();
    askUnrecordedForLab(date); // UP-22: a test with a past date asks about the doses before it
    return rows.length;
  }

  // Open the marker editor for a stored row (from either view). `obj` carries
  // the biomarker id plus its current marker/value/unit/date.
  function openMarkerEdit(obj) {
    setMAdding(false);
    setMEdit(obj);
    setMName(markerLabel(obj.marker || '', language)); // A-207: the name as shown; Save keeps the stored one if unchanged
    // "5,2" in pt, "> 2000" with its sign, or the words (A-203); saved back through parseLabInput.
    setMValue(labInputText(obj, language));
    setMUnit(obj.unit || '');
    setMDate(obj.date || obj.report_date || '');
    setMDateWheel(false);
    setValueSheet(null);
  }
  // A-202 (founder 2026-10-31): "+ Adicionar valor" on an uploaded test — the value the scan missed.
  // The same window as Edit value, empty, its date held to the test; no test is ever typed by hand.
  function openAddValue(card) {
    setMAdding(true);
    setMEdit({ adding: true, card });
    setMName('');
    setMValue('');
    setMUnit('');
    setMDate(card.date);
    setMDateWheel(false);
    setValueSheet(null);
  }
  function closeMarkerEdit() {
    // AV-6: what was typed into a new value is never lost without a question.
    if (mEdit?.adding && (mName.trim() || mValue.trim() || mUnit.trim())) {
      setValueSheet({
        title: t('blood_add_discard_title'),
        body: t('protocols_discard_body'),
        buttons: [
          { label: t('cancel'), kind: 'secondary' },
          { label: t('protocols_discard'), kind: 'danger', onPress: () => { setMDateWheel(false); setMEdit(null); } },
        ],
      });
      return;
    }
    setMDateWheel(false);
    setMEdit(null);
  }
  async function saveMarkerEdit() {
    if (!mEdit) return;
    // A-203 (NN-4): "<0,5" / ">2000" → sign + number (parseMeasure in the app language: in English a
    // comma stays the decimal, "1,025"); text that is not a number after a leading sign → the words
    // (value null); a plain number clears the sign and the words. Empty → the same notice as before.
    const parsed = parseLabInput(mValue, language);
    if (!mName.trim() || !parsed) {
      setValueSheet(errorSheet(t, 'save', t('blood_edit_invalid'))); // DV-233; the typed name and value stay
      return;
    }
    const { value, qualifier, value_text } = parsed;
    if (mEdit.adding) {
      // The window closes only once the value is stored: offline with an expired session the account
      // is read from the test's own rows (never a dropped value), and a second tap waits for the first.
      if (savingRef.current) return;
      savingRef.current = true;
      try {
        const userId = mEdit.card.markers?.[0]?.user_id || (await getCachedUser())?.id;
        const added = addBiomarkerToReport(userId, mEdit.card, { marker: mName.trim(), value, qualifier, value_text, unit: mUnit.trim() });
        if (!added) {
          setValueSheet(errorSheet(t, 'save', t('blood_add_value_failed')));
          return;
        }
        requestSync();
        setMEdit(null);
        fetchReports();
        askUnrecordedForLab(mEdit.card.date); // UP-22: a value added to a past test
      } catch {
        setValueSheet(errorSheet(t, 'save', t('blood_add_value_failed')));
      } finally { savingRef.current = false; }
      return;
    }
    updateBiomarker(mEdit.id, { marker: markerToSave(mName, mEdit.marker, language), value, qualifier, value_text, unit: mUnit.trim(), report_date: mDate });
    requestSync();
    const before = String(mEdit.report_date || mEdit.date || '').slice(0, 10);
    setMEdit(null);
    fetchReports();
    if (mDate && before && String(mDate).slice(0, 10) < before) askUnrecordedForLab(mDate); // UP-22: moved earlier
  }
  // MB-18 (bug): Delete this value asks first; only the question's Delete writes the synced
  // tombstone (deleteBiomarker → sync_status 'deleted'). The question names the value as it
  // is stored (its marker and test date), not what was typed since.
  function askDeleteValue() {
    if (!mEdit) return;
    const id = mEdit.id;
    const copy = deleteValueCopy(t, markerLabel(mEdit.marker, language), formatDate(mEdit.date || mEdit.report_date));
    setValueSheet({
      title: copy.title,
      body: copy.body,
      buttons: [
        { label: t('cancel'), kind: 'secondary' },
        { label: t('blood_report_delete_confirm'), kind: 'danger', onPress: () => deleteValueNow(id) },
      ],
    });
  }
  function deleteValueNow(id) {
    deleteBiomarker(id);
    requestSync();
    setMEdit(null);
    fetchReports();
  }

  // Delete a whole uploaded blood-test report (a mistaken or duplicate upload) so
  // the user can re-upload. Scoped to the card (one upload, lib/labReports), so a second
  // report on the same date is untouched. The confirm count is the TRUE card size from
  // `rows` (not the search-filtered on-screen markers). A card pulled from the cloud holds
  // one created_at per value (A-125 MB2-5): Delete removes every batch of the card.
  function deleteReport(card) {
    const { date } = card;
    const count = markerCount(card.markers);
    setSheet({
      title: t('blood_report_delete'),
      body: `${formatDate(date)} · ${count} ${t(pluralKey('blood_markers', count, language))}\n\n${t('blood_report_delete_msg')}`,
      buttons: [
        { label: t('cancel'), kind: 'secondary' },
        {
          label: t('blood_report_delete_confirm'),
          kind: 'danger',
          onPress: async () => {
            const user = await getCachedUser();
            if (!user) return;
            for (const c of card.batches) deleteBiomarkerReport(user.id, card.date, c);
            // Clear this date's tags ONLY if no report remains for the date
            // (another same-date upload keeps its labels).
            const remains = (getBiomarkers(user.id) || []).some(r => r.report_date === date);
            if (!remains && reportTags[date]) {
              // Quiet: the report is gone either way; labels left on a date with no card show nowhere.
              saveReportTagOp((tags) => dropReportDate(tags, date), null, true);
            }
            requestSync();
            setDetail(null);
            // Book layout: the right page goes back to the lab journal.
            if (sel === card.key) select('labs');
            fetchReports();
          },
        },
      ],
    });
  }

  // AD-100 (picture ad99-ad100-labs.html section 3, option B): "Mudar a data deste exame" opens the
  // window on the test's own date; Save moves every value of the test (lib/database
  // moveBiomarkerReport, in place, synced as edits) and its labels; the test stays open, now on its
  // new date. Cancel or a tap outside writes nothing.
  function openDateMove(card) {
    setDateMove({ card, date: card.date });
  }
  async function moveReportDate(card, toDate) {
    if (!toDate || toDate === card.date) return;
    const user = await getCachedUser();
    if (!user) return;
    const from = card.date;
    try {
      moveBiomarkerReport(user.id, from, card.batches, toDate); // one transaction: all values or none
    } catch {
      saveFailed();
      return;
    }
    requestSync();
    if (String(toDate).slice(0, 10) < String(from).slice(0, 10)) askUnrecordedForLab(toDate); // UP-22: moved earlier
    const fresh = getBiomarkers(user.id) || [];
    const key = movedCardKey(fresh, toDate, card.batches[0]);
    setRows(fresh);
    if (key && detail?.type === 'report' && detail.key === card.key) setDetail({ type: 'report', key });
    if (key && book && sel === card.key) select(key);
    // The labels go with the test; the old day keeps them only while another test is still on it.
    const labels = reportTags[from] || [];
    if (labels.length > 0) {
      const keepFrom = fresh.some(r => r.report_date === from);
      await moveLabels({ from, to: toDate, keepFrom, labels: labels.slice() });
    }
  }

  // AD-100 review: the labels' save is separate from the values' (lib/labPrefs). It is tried once
  // more; if it still fails the labels are NOT undone onto the old date (it may have no test any
  // more): they stay with the moved test, are sent again later (pendingLabelMoves), and the message
  // says the values moved and the labels are not saved yet. The stored labels are never lost.
  async function moveLabels(move) {
    setReportTags(prev => applyLabelMoves(prev, [move]));
    const sent = [...pendingLabelMoves.current, move];
    const apply = (tags) => applyLabelMoves(tags, sent);
    const save = async () => { try { return await saveLabTags(apply); } catch { return { ok: false }; } };
    let r = await save();
    if (!r.ok) r = await save();
    if (r.ok) {
      pendingLabelMoves.current = pendingLabelMoves.current.filter(m => !sent.includes(m));
      setReportTags(applyLabelMoves(r.tags, pendingLabelMoves.current));
      return;
    }
    pendingLabelMoves.current = [...pendingLabelMoves.current, move];
    notice({ title: t('blood_date_move_labels_title'), body: t('blood_date_move_labels_body') });
  }

  // Open the export picker with everything preselected — the user then chooses
  // which markers and vaccines actually go in the report.
  function handleExport() {
    setSelMarkers(new Set(exportMarkers.map(m => m.key)));
    setSelVaccines(new Set(vaccineList.map(v => v.id)));
    setExportSheet(null);
    setExportModalOpen(true);
  }
  function toggleSel(setFn, value) {
    setFn(prev => { const n = new Set(prev); n.has(value) ? n.delete(value) : n.add(value); return n; });
  }

  async function doExport(kind) {
    // Robust gate: PDF is Premium-only, enforced at the action point with a
    // fresh hasPremium() check — the file is never generated for a free user,
    // even if this is reached by dismissing a dialog. CSV stays free. The question shows
    // over the export sheet: Cancel first, Go Premium second (MB-19).
    if (kind === 'pdf' && !(await hasPremium())) {
      setExportModalOpen(false);
      // A-208: the PDF preview, then the Paywall from it
      setTimeout(() => setPreviewKey('pdf'), 300);
      return;
    }
    setExportModalOpen(false);
    // AR-20 (docs/specs/adherence-report.md, founder 2026-11-24): the PDF goes to a doctor like the adherence
    // report, so it carries the full name in its header — never the nickname. With none, the same sheet first
    // (add it, saved to the profile, or make it without a name line). The CSV does not change.
    if (kind === 'pdf') {
      const me = await getCachedUser();
      const full = getReportName(me);
      if (!full) {
        // After the export sheet has closed (the same wait as notice(cfg, afterPicker)): never two at once.
        // The typed name is a profile edit: kept on this phone without internet (lib/profile, PS-18).
        sheetAfterPicker(reportNameSheet({ t, show: setSheet, onGenerate: (name) => { runExport(kind, name); }, onSave: (name) => saveReportName(name, { saveEdit: (data) => saveProfileFields(me, data) }) }));
        return;
      }
      await runExport(kind, full);
      return;
    }
    await runExport(kind, null);
  }

  async function runExport(kind, reportName) {
    setExporting(true);
    try {
      const user = await getCachedUser();
      if (!user) { setExporting(false); return; }
      const data = getAllDataForExport(user.id);
      const selection = { selectedMarkers: selMarkers, selectedVaccineIds: selVaccines, formatDate };
      const labels = {
        labsHeading: t('export_labs'), vaccinesHeading: t('body_section_vaccines'),
        colDate: t('export_col_date'), colMarker: t('export_col_marker'),
        colValue: t('export_col_value'), colUnit: t('export_col_unit'),
        colVaccine: t('vax_name_label'), colGiven: t('vax_date_given'),
        colNextDue: t('vax_next_due'), colNotes: t('vax_notes'),
        colManufacturer: t('vax_manufacturer'), colDose: t('vax_dose_number'), colLot: t('vax_batch_lot'), colProvider: t('vax_provider'), colLocation: t('vax_location'),
        noLabs: t('export_no_labs'), noVaccines: t('export_no_vaccines'),
      };
      const dateStr = localeDate(new Date(), language, 'long');
      const Sharing = require('expo-sharing');
      let uri, mime;
      // A-172: the cache folder (never backed up), fixed names; older copies (and the PDFs earlier
      // builds left in expo-print's folder) go first; the sign-out / delete / switch wipes remove them.
      await removeExportFiles(FileSystem);

      if (kind === 'csv') {
        const csv = buildRecordsCSV(data, { labels, language, ...selection });
        uri = sharedFilePath(FileSystem, RECORDS_CSV_NAME);
        await FileSystem.writeAsStringAsync(uri, csv);
        mime = 'text/csv';
      } else {
        const html = buildRecordsHTML(data, {
          labels,
          language,
          title: t('export_title'),
          exportedOn: `${t('export_exported_prefix')} ${dateStr}`,
          disclaimer: t('export_disclaimer'),
          nameLine: reportName ? `${t('report_name_label')}${labelColon(language)} ${reportName}` : null, // AR-20
          ...selection,
        });
        // Confirm the native module exists BEFORE requiring expo-print, whose
        // top-level requireNativeModule('ExpoPrint') would otherwise throw.
        // DV-233: an export that needs a newer app says so (the scan's line spoke of photos and PDFs).
        if (!hasNativeModule('ExpoPrint')) { setExporting(false); notice({ title: errorTitle(t, 'version'), body: t('export_needs_build') }); return; }
        const Print = require('expo-print');
        const res = await Print.printToFileAsync({ html });
        uri = await moveIntoSharedFile(FileSystem, res.uri, RECORDS_PDF_NAME);
        mime = 'application/pdf';
      }

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: mime, dialogTitle: t('export_records') });
      }
    } catch (e) {
      notice({ title: errorTitle(t, 'file'), body: t('export_error') }, true); // DV-233
    }
    setExporting(false);
  }

  // "October 19, 2026" / "19 de outubro de 2026": the app language (lib/localeFormat).
  function formatDate(dateStr) {
    return localeDate(String(dateStr).slice(0, 10), language, 'long') || String(dateStr);
  }

  // One per upload: the journal's cards (A-74, A-125 MB2-5).
  const testCount = cards.length;
  // MB2-2: what the Labs tile shows (tests, the latest test's day and its markers).
  const labTile = useMemo(() => labTileSummary(cards), [cards]);
  const canExportLabs = exportVisible('labs', { tests: testCount, vaccines: vaccineList.length });
  const canExportVax = exportVisible('vaccines', { tests: testCount, vaccines: vaccineList.length });

  // A tile opens its journal: on a phone the journal screen, as today; on a book the right
  // page (MB2-4).
  function openSection(key) {
    Analytics.viewed({ labs: 'labs', vaccines: 'vaccines' }[key] || key);
    if (book) { select(key); return; }
    setSection(key);
  }

  // Dose accumulation (educational estimate, Premium-only). Phone: the Curve is pushed, as
  // today. Book: the Curve opens on the right page (BK-6). Free users get the preview sheet
  // (an Example curve), then the full-screen Paywall (BK-11).
  function openDoseAccumulation() {
    Analytics.viewed('serum_curve');
    if (premium) {
      if (book) { select('curve'); return; }
      navigation.navigate('SerumCurve');
      return;
    }
    // Free: show the value first (an Example curve) before the paywall.
    Analytics.previewSheetViewed('serum_curve');
    setPreviewKey('serum');
  }

  // A-125 (docs/specs/my-body-tiles.md, picture a125-mybody-closed.html option A): the hub in
  // Evolução's layout — the two journals as Evolução's tiles side by side (stacked from ~130 %
  // text size, as on Evolução), Dose accumulation full width below, then the footnote. Phone
  // hub and the book's left page.
  function renderHubItems(inBook) {
    return (
      <>
        {/* Mounted again when it flips (key): the tiles (flex: 1) kept the basis Yoga gave them stacked and ran
            past the edge after the largest text size → large without a relaunch (sim 2026-12-03). */}
        <View key={fontScale >= 1.3 ? 'duo-stack' : 'duo-row'} style={[s.duo, fontScale >= 1.3 && s.duoStack]}>
          {renderLabTile()}
          {renderVaxTile()}
        </View>
        {renderInsulinCard(inBook && rightPage?.type === 'insulin')}
        {renderDoseCard(inBook && rightPage?.type === 'curve')}
        <WholeWordText style={s.hubFootnote}>{t('body_hub_footnote')}</WholeWordText>
      </>
    );
  }

  // MB2-2: how many tests, "latest {date}" (the app's short date) and how many markers the
  // latest test holds — no value, no colour, no high/low. MB2-3: empty, "Nothing logged yet"
  // and the journal's own description.
  function renderLabTile() {
    return (
      <DashTile
        icon="lab_frame"
        title={t('body_card_labs_title')}
        onPress={() => openSection('labs')}
        book={book}
        selected={rightPage?.group === 'labs'}
      >
        {labTile.tests > 0 ? (
          <View style={s.num}>
            <WholeWordText style={s.big}>{labTile.tests}<Text style={s.unit}> {labTile.tests === 1 ? t('body_stat_test') : t('body_stat_tests')}</Text></WholeWordText>
            <WholeWordText style={s.foot}>{t('body_tile_lab_latest').replace('{date}', localeDate(labTile.latestDate, language, 'dayMonthAuto'))}</WholeWordText>
            <WholeWordText style={[s.foot, s.tnum]}>{labTile.latestMarkers} {t(pluralKey('blood_markers', labTile.latestMarkers, language))}</WholeWordText>
          </View>
        ) : renderEmptyTile('body_card_labs_desc')}
      </DashTile>
    );
  }

  // MB2-2: how many vaccines, and the latest one's name and the date the user typed — never a
  // schedule or advice.
  function renderVaxTile() {
    const n = vaccineList.length;
    const lastVax = latestVaccine(vaccineList);
    return (
      <DashTile
        icon="syringe_tilt"
        title={t('body_card_vax_title')}
        onPress={() => openSection('vaccines')}
        book={book}
        selected={rightPage?.group === 'vaccines'}
      >
        {n > 0 ? (
          <>
            <View style={s.num}>
              <WholeWordText style={s.big}>{n}<Text style={s.unit}> {n === 1 ? t('body_stat_vaccine') : t('body_stat_vaccines')}</Text></WholeWordText>
            </View>
            {lastVax ? (
              <View style={[s.num, s.numSep]}>
                <WholeWordText style={s.cap}>{t('body_tile_vax_latest')}</WholeWordText>
                <WholeWordText style={s.tileName} numberOfLines={1}>{lastVax.name}</WholeWordText>
                {lastVax.date ? <WholeWordText style={s.foot}>{localeDate(lastVax.date, language, 'dayMonthAuto')}</WholeWordText> : null}
              </View>
            ) : null}
          </>
        ) : renderEmptyTile('body_card_vax_desc')}
      </DashTile>
    );
  }

  function renderEmptyTile(descKey) {
    return (
      <>
        <WholeWordText style={[s.desc, s.descInk]}>{t('body_stat_none')}</WholeWordText>
        <WholeWordText style={s.desc}>{t(descKey)}</WholeWordText>
      </>
    );
  }

  // DM-1 (picture 1a of docs/design/diario-medicoes.html; DI-24 before): always shown, full width, under the two tiles and above
  // Dose accumulation, with that card's look (icon, title, chevron, one summary line). The line is the last entry
  // time and the week's count of entries: never a number the person measured.
  function renderInsulinCard(selected) {
    return (
      <TouchableOpacity
        style={[s.card, selected && s.selCard]}
        activeOpacity={0.7}
        onPress={() => { if (book) { select('insulin'); return; } setSection('insulin'); }}
        accessibilityRole="button"
        accessibilityState={book ? { selected: !!selected } : undefined}
      >
        <View style={s.doseTop}>
          <FeatureIcon name="clipboard" size={22} color={colors.data} />
          <WholeWordText style={[s.title, s.grow]}>{t('ins_hub_title')}</WholeWordText>
          <Chevron color={colors.tick} />
        </View>
        <WholeWordText style={s.sec}>{insulinCardLine({ rows: insulin.rows, nowMs: Date.now(), t, language, timeText: (hhmm) => formatTime(hhmm, language, timeFormat) })}</WholeWordText>
      </TouchableOpacity>
    );
  }

  // MB-4 (amended 2026-10-15, A-125 picture A): the Dose accumulation card is the icon, the
  // title, the description and the chevron (Premium) or the Premium tag + lock (free) — no level
  // line. `selected`: the book's left page outlines the open item in ink (BK-8).
  function renderDoseCard(selected) {
    const stackTag = !premium && fontScale >= 1.3; // large text: the Premium tag takes its own line, the title keeps the room
    return (
      <TouchableOpacity
        style={[s.card, selected && s.selCard]}
        activeOpacity={0.7}
        onPress={openDoseAccumulation}
        accessibilityRole="button"
        accessibilityState={book ? { selected: !!selected } : undefined}
      >
        <View style={s.doseTop}>
          <FeatureIcon name="curve_loose" size={22} color={colors.data} />
          <WholeWordText style={[s.title, s.grow]}>{t('body_card_dosing_title')}</WholeWordText>
          {premium ? (
            <Chevron color={colors.tick} />
          ) : (
            stackTag ? <FeatureIcon name="lock" size={18} color={colors.ink3} /> : (
              <>
                <View style={s.otag}><WholeWordText style={s.otagText}>{t('paywall_premium')}</WholeWordText></View>
                <FeatureIcon name="lock" size={18} color={colors.ink3} />
              </>
            )
          )}
        </View>
        {stackTag ? <View style={[s.otag, s.otagOwn]}><WholeWordText style={s.otagText}>{t('paywall_premium')}</WholeWordText></View> : null}
        <WholeWordText style={s.sec}>{t('body_card_dosing_desc')}</WholeWordText>
      </TouchableOpacity>
    );
  }

  // `inBook`: on the right page the date title is a header, the first thing the screen
  // reader reaches there (BK-21). The phone screen is unchanged.
  function renderReportDetail(reportDetail, inBook) {
    return (
      /* ONE TEST (prototype reportScreen): date as the title, its labels, every value
         (tap to edit), and deleting the whole upload. */
      <ScrollView showsVerticalScrollIndicator={false} style={s.scroll} contentContainerStyle={[s.centered, s.scrollPad]} keyboardShouldPersistTaps="handled">
        <View style={s.titleBlock}>
          <WholeWordText style={s.screenTitle} accessibilityRole={inBook ? 'header' : undefined}>{formatDate(reportDetail.date)}</WholeWordText>
          <WholeWordText style={[s.sec, s.tnum]}>{markerCount(reportDetail.markers)} {t(pluralKey('blood_markers', markerCount(reportDetail.markers), language))}</WholeWordText>
          {(() => {
            // UP-34 (founder answer 1, 2026-11-04): a link only — the red "Perdida" doses of the 14 days before
            // this test; it never reads a value and says nothing about the test (AI line).
            const ll = labLineTexts(labMissedCount(doseLogs, reportDetail.date, { nowMs: Date.now() }), { t, language });
            if (!ll) return null;
            return (
              <TouchableOpacity onPress={openMissedLog} accessibilityRole="link" accessibilityLabel={ll.a11y} hitSlop={{ top: 8, bottom: 8 }}>
                <DecoratedText style={s.sec}>{ll.line} · <Text style={s.labMissedLink}>{ll.link}</Text></DecoratedText>
              </TouchableOpacity>
            );
          })()}
        </View>

        {/* Founder 2026-10-27 (collapse rule): with no tags yet the block arrives closed. */}
        <TagsFrame hasTags={(reportTags[reportDetail.date] || []).length > 0} s={s} title={t('blood_tags_title')} empty={t('blood_tags_none')}>
          {(reportTags[reportDetail.date] || []).length > 0 && (
            <View style={s.chips}>
              {(reportTags[reportDetail.date] || []).map((tg, k) => (
                <TouchableOpacity key={k} style={s.tagPill} onPress={() => removeReportTag(reportDetail.date, tg)} accessibilityRole="button">
                  <WholeWordText style={s.tagPillText}>{tg}</WholeWordText>
                  <CrossMark size={14} color={colors.ink} strokeWidth={1.8} />
                </TouchableOpacity>
              ))}
            </View>
          )}
          <View style={s.tagInputRow}>
            <TextInput
              style={[s.input, s.grow]}
              placeholder={t('blood_tag_ph')}
              placeholderTextColor={colors.ink3}
              value={tagDraft}
              onChangeText={setTagDraft}
              onSubmitEditing={() => addReportTag(reportDetail.date)}
              returnKeyType="done"
              autoCapitalize="none"
            />
            <TouchableOpacity style={[s.btnO, s.btnSm]} onPress={() => addReportTag(reportDetail.date)}>
              <WholeWordText style={[s.btnOText, s.btnSmText]}>{t('blood_tag_add')}</WholeWordText>
            </TouchableOpacity>
          </View>
        </TagsFrame>

        <View style={s.list}>
          {reportDetail.markers.map((m, j) => (
            <TouchableOpacity key={m.id ?? j} style={[s.li, j > 0 && s.liLine]} onPress={() => openMarkerEdit(m)}>
              <WholeWordText style={[s.body, s.grow]}>{markerLabel(m.marker, language)}</WholeWordText>
              <WholeWordText style={isWordResult(m) ? s.valueWords : s.value}>{labValueText(m, language)}</WholeWordText>
              <PenGlyph color={colors.ink3} />
            </TouchableOpacity>
          ))}
        </View>

        <TouchableOpacity style={s.moveBtn} onPress={() => openAddValue(reportDetail)} accessibilityRole="button">
          <WholeWordText style={s.btnOText}>{t('blood_add_value_btn')}</WholeWordText>
        </TouchableOpacity>
        <TouchableOpacity style={s.moveBtn} onPress={() => openDateMove(reportDetail)} accessibilityRole="button">
          <FeatureIcon name="calendar" size={18} color={colors.ink} />
          <WholeWordText style={s.btnOText}>{t('blood_date_move')}</WholeWordText>
        </TouchableOpacity>
        <TouchableOpacity style={s.dangerBtn} onPress={() => deleteReport(reportDetail)}>
          <WholeWordText style={s.dangerText}>{t('blood_report_delete')}</WholeWordText>
        </TouchableOpacity>
        <WholeWordText style={[s.foot, s.padX]}>{t('blood_hub_disclaimer')}</WholeWordText>
      </ScrollView>
    );
  }

  function renderMarkerDetail(markerDetail, chartWidth, withStar) {
    // A-203: the latest reading as written \u2014 "> 2000", "2,35" or the report's words (lib/labValue).
    const latestText = labValueText(markerDetail.latest, language);
    const latestWords = isWordResult(markerDetail.latest);
    const chartCount = chartPoints(markerDetail.points).length;
    // A chart shows change over time: only with readings on 2+ different days in one unit; readings of
    // one day only (two results of one test) show the "add another test" line instead (lib/markerChart).
    const chartable = hasTimeChart(chartPoints(markerDetail.points), markerDetail.unit);
    return (
      /* ONE MARKER (prototype markerScreen): the latest value as the number, the
         user's readings charted (no ranges, no good/bad colors), every reading. */
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} style={s.scroll} contentContainerStyle={[s.centered, s.scrollPad]}>
        <View style={s.titleBlock}>
          {withStar ? (
            /* Book right page: no nav row, so the favorite star sits beside the title. */
            <View style={s.titleRow}>
              <WholeWordText style={[s.screenTitle, s.grow]} accessibilityRole="header">{markerLabel(markerDetail.marker, language)}</WholeWordText>
              <TouchableOpacity
                style={s.starBtnLg}
                onPress={() => toggleFavorite(markerDetail.marker)}
                accessibilityRole="button"
                accessibilityLabel={t('blood_favorites')}
                accessibilityState={{ selected: markerDetail.isFav }}
              >
                <StarGlyph color={markerDetail.isFav ? colors.ink : colors.ink2} filled={markerDetail.isFav} size={24} />
              </TouchableOpacity>
            </View>
          ) : (
            <WholeWordText style={s.screenTitle}>{markerLabel(markerDetail.marker, language)}</WholeWordText>
          )}
        </View>

        <View style={s.card}>
          {/* MB-16: "Latest · {date}" over a light 56 pt number with its unit attached. */}
          <WholeWordText style={[s.foot, s.tnum]}>{t('blood_latest_on').replace('{date}', formatDate(markerDetail.latest.date))}</WholeWordText>
          <View style={s.numRow} accessible accessibilityLabel={latestText}>
            <WholeWordText style={latestWords ? s.displayWords : s.display}>{labNumberText(markerDetail.latest, language)}</WholeWordText>
            {markerDetail.unit ? <WholeWordText style={s.unitAfter}>{markerDetail.unit}</WholeWordText> : null}
          </View>
          <WholeWordText style={[s.foot, s.tnum]}>
            {markerDetail.points.length} {markerDetail.points.length === 1 ? t('blood_reading') : t('blood_readings')}
          </WholeWordText>
          {/* A-203 (NN-2/NN-3): only readings with a number are charted; a marker whose readings are
              all words shows no chart and no "need more" line — only its readings below. */}
          {/* A-211 (DV-108 / AD-24 = B2): the chart is Premium; a free account gets a tile that opens
              the animated labs preview first (A-208). Nothing while the plan is still unknown. */}
          {chartable && premium === true ? (
            <MarkerChart points={markerDetail.points} unit={markerDetail.unit} language={language} width={chartWidth} />
          ) : chartable && premium === false ? (
            <TouchableOpacity style={s.chartLock} onPress={() => setPreviewKey('labs')} accessibilityRole="button">
              <FeatureIcon name="calc_bars" size={28} color={colors.ink2} />
              <View style={s.grow}>
                <WholeWordText style={s.head}>{t('pw_prev_labs_title')}</WholeWordText>
                <WholeWordText style={s.sec}>{t('cal_rc_sb_locked')}</WholeWordText>
              </View>
            </TouchableOpacity>
          ) : !chartable && chartCount >= 1 ? (
            <WholeWordText style={s.sec}>{t('blood_need_more')}</WholeWordText>
          ) : null}
        </View>

        {/* Founder 2026-10-27 (collapse rule): every reading of this marker arrives closed; the latest
            number and the chart above stay. */}
        <CollapsibleSection title={t('blood_readings_title')} summary={`${markerDetail.points.length} ${markerDetail.points.length === 1 ? t('blood_reading') : t('blood_readings')}`}>
        <View style={s.foldList}>
          {markerDetail.points.slice().reverse().map((p, j) => (
            <TouchableOpacity key={p.id ?? j} style={[s.li, j > 0 && s.liLine]} onPress={() => openMarkerEdit(p)}>
              <WholeWordText style={[s.body, s.grow, s.tnum]}>{formatDate(p.date)}</WholeWordText>
              <WholeWordText style={isWordResult(p) ? s.valueWords : s.value}>{labValueText(p, language)}</WholeWordText>
              <PenGlyph color={colors.ink3} />
            </TouchableOpacity>
          ))}
        </View>
        </CollapsibleSection>
        <WholeWordText style={[s.foot, s.padX]}>{t('blood_hub_disclaimer')}</WholeWordText>
      </ScrollView>
    );
  }

  // AD-99: the line right under the "Diário de exames" title (phone journal and the Fold's right
  // page). Free: "2 de 3 leituras usadas este mês (exames, vacinas e frascos) · renovam em 1º de
  // nov.", the count in attention at 3 of 3; Premium: "5 leituras usadas este mês (exames, vacinas
  // e frascos)". Nothing without the server's number.
  function renderScanUsage() {
    const line = scanUsageLine({ used: scanUsage?.used, renewsOn: scanUsage?.renewsOn, premium, language, t });
    if (!line) return null;
    return (
      <WholeWordText style={[s.sec, s.tnum]}>
        <Text style={line.full ? s.quotaFull : null}>{line.count}</Text>{' '}{line.rest}
      </WholeWordText>
    );
  }

  // The Lab test journal under its title: on the phone's journal screen, and on the book's
  // right page (`inBook`: a tapped test or marker opens in place there, with "‹ back").
  function renderJournalBody(inBook) {
    return (
      <>
        {uploading && (
          <View style={[s.card, s.rowCard]}>
            <ActivityIndicator size="small" color={colors.ink} />
            <WholeWordText style={[s.body, s.grow]}>{t('blood_uploading')}</WholeWordText>
          </View>
        )}

        {!premium && (
          <View style={s.card}>
            <WholeWordText style={s.head}>{t('blood_premium_badge')}</WholeWordText>
            <WholeWordText style={s.sec}>
              {/* Decision A: free users scan 3 times a month; the line says so until there are markers to chart. */}
              {markerSeries.length > 0
                ? t(pluralKey('blood_premium_markers', markerSeries.length, language)).replace('{n}', String(markerSeries.length))
                : t('blood_first_free')}
            </WholeWordText>
            <TouchableOpacity style={[s.btnP, s.btnSm, s.selfStart]} onPress={() => setPreviewKey('labs')}>
              <WholeWordText style={[s.btnPText, s.btnSmText]}>{t('blood_upgrade')}</WholeWordText>
            </TouchableOpacity>
          </View>
        )}

        {rows.length === 0 && !loading && (
          <>
            <View style={[s.card, s.emptyCard]}>
              <FeatureIcon name="droplet" size={44} color={colors.ink3} />
              <WholeWordText style={[s.title, s.center]}>{t('blood_empty_title')}</WholeWordText>
              <WholeWordText style={[s.sec, s.center]}>{t(premium === false ? 'blood_empty_sub' : 'blood_empty_sub_premium')}</WholeWordText>
              <TouchableOpacity style={[s.btnP, s.selfStretch]} onPress={handleUploadPress}>
                <WholeWordText style={s.btnPText}>{t('blood_upload_report')}</WholeWordText>
              </TouchableOpacity>
            </View>
            {renderTips()}
          </>
        )}

        {rows.length > 0 && (
          <>
            <WholeWordText style={[s.foot, s.padX]}>{t('blood_hub_disclaimer')}</WholeWordText>

            <SegmentedBar
              items={[{ key: 'date', label: t('blood_view_by_date') }, { key: 'marker', label: t('blood_view_by_marker') }]}
              value={viewMode}
              onChange={setViewMode}
            />

            <View style={s.controlsRow}>
              <View style={s.searchWrap}>
                <View style={s.searchIcon} pointerEvents="none">
                  <FeatureIcon name="search" size={18} color={colors.ink3} />
                </View>
                <TextInput
                  style={[s.input, s.searchInput]}
                  placeholder={t('blood_search_ph')}
                  placeholderTextColor={colors.ink3}
                  value={search}
                  onChangeText={setSearch}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>
              {viewMode === 'date' && (
                <TouchableOpacity style={s.pill} onPress={() => setNewestFirst(v => !v)} accessibilityRole="button">
                  <WholeWordText style={s.pillText}>{newestFirst ? t('blood_sort_newest') : t('blood_sort_oldest')}</WholeWordText>
                </TouchableOpacity>
              )}
              {viewMode === 'marker' && (
                <TouchableOpacity
                  style={[s.pill, favOnly && s.pillOn]}
                  onPress={() => setFavOnly(v => !v)}
                  accessibilityRole="button"
                  accessibilityLabel={t('blood_favorites')}
                  accessibilityState={{ selected: favOnly }}
                >
                  <StarGlyph color={favOnly ? colors.ink : colors.ink2} filled={favOnly} size={15} />
                  <WholeWordText style={[s.pillText, favOnly && s.pillTextOn]}>{t('blood_favorites')}</WholeWordText>
                </TouchableOpacity>
              )}
            </View>

            {viewMode === 'date' && reports.length === 0 && (
              <WholeWordText style={[s.sec, s.padX]}>{t('blood_no_results')}</WholeWordText>
            )}
            {viewMode === 'marker' && markerSeries.length === 0 && (
              <WholeWordText style={[s.sec, s.padX]}>{t('blood_no_results')}</WholeWordText>
            )}

            {viewMode === 'date' && reports.map(({ key, date, markers }) => (
              <TouchableOpacity
                key={key}
                style={s.card}
                activeOpacity={0.7}
                onPress={() => (inBook ? selectReport(key) : openReport(key))}
                accessibilityRole="button"
              >
                <View style={s.cardRow}>
                  <View style={[s.grow, s.col6]}>
                    <WholeWordText style={s.title}>{formatDate(date)}</WholeWordText>
                    <WholeWordText style={[s.sec, s.tnum]}>{markerCount(markers)} {t(pluralKey('blood_markers', markerCount(markers), language))}</WholeWordText>
                    {(reportTags[date] || []).length > 0 && (
                      <View style={s.chips}>
                        {(reportTags[date] || []).map((tg, k) => (
                          <View key={k} style={s.otag}><WholeWordText style={s.otagText}>{tg}</WholeWordText></View>
                        ))}
                      </View>
                    )}
                  </View>
                  <Chevron color={colors.tick} />
                </View>
              </TouchableOpacity>
            ))}

            {viewMode === 'marker' && markerSeries.length > 0 && (
              <View style={s.list}>
                {/* The row is a container for the screen reader (2026-12-03: the star inside it was out of
                    VoiceOver's reach): the star is its own button, the rest of the row is the row's button
                    (rowButtonA11y, same action as the row). The finger's taps are unchanged. */}
                {markerSeries.map((mk, i) => (
                  <TouchableOpacity
                    key={mk.key}
                    style={[s.li, i > 0 && s.liLine]}
                    onPress={() => (inBook ? selectMarker(mk.key) : openMarker(mk.key))}
                    accessible={false}
                  >
                    <TouchableOpacity
                      style={s.starBtn}
                      onPress={() => toggleFavorite(mk.marker)}
                      hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                      accessibilityRole="button"
                      accessibilityLabel={`${t('blood_favorites')}, ${markerLabel(mk.marker, language)}`}
                      accessibilityState={{ selected: mk.isFav }}
                    >
                      <StarGlyph color={mk.isFav ? colors.ink : colors.ink3} filled={mk.isFav} size={20} />
                    </TouchableOpacity>
                    <View style={s.liBody} {...rowButtonA11y(() => (inBook ? selectMarker(mk.key) : openMarker(mk.key)), Platform.OS)}>
                    <View style={[s.grow, s.col2]}>
                      <WholeWordText style={s.head}>{markerLabel(mk.marker, language)}</WholeWordText>
                      <WholeWordText style={[s.foot, s.tnum]}>
                        {mk.points.length} {mk.points.length === 1 ? t('blood_reading') : t('blood_readings')}
                      </WholeWordText>
                    </View>
                    <WholeWordText style={isWordResult(mk.latest) ? s.valueWords : s.value}>{labValueText(mk.latest, language)}</WholeWordText>
                    <Chevron color={colors.tick} />
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </>
        )}
      </>
    );
  }

  // Founder 2026-10-27 (collapse rule): help text — arrives closed, a tap opens it.
  function renderTips() {
    return (
      <CollapsibleSection title={t('blood_what_we_read')}>
        <View style={[s.names, s.foldIn]}>
          {[t('blood_tip_1'), t('blood_tip_2'), t('blood_tip_3'), t('blood_tip_4'), t('blood_tip_5')].map((tip, i) => (
            <View key={i} style={s.tipRow}>
              <View style={s.tipDot} />
              <WholeWordText style={[s.sec, s.grow]}>{tip}</WholeWordText>
            </View>
          ))}
        </View>
      </CollapsibleSection>
    );
  }

  // The Export text button (prototype B9): only when there is something to export (MB-9).
  function renderExportButton() {
    return (
      <TouchableOpacity style={s.txtBtn} onPress={handleExport} disabled={exporting} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} accessibilityRole="button">
        {exporting ? (
          <ActivityIndicator size="small" color={colors.ink} />
        ) : (
          <>
            <FeatureIcon name="arrow_up" size={16} color={colors.ink} />
            <WholeWordText style={s.txtBtnText} maxScale={NAV_MAX_SCALE}>{t('export_records')}</WholeWordText>
          </>
        )}
      </TouchableOpacity>
    );
  }

  // BOOK (S-26 BK-6, A-125 MB2-4): left page = the hub (title, the two tiles, Dose
  // accumulation, the footnote); right page = the open journal — the lab journal unless the
  // user opened another — then, in place, a test, a marker or a vaccine's read page with
  // "‹ back" to its journal, or the Curve. Each page scrolls on its own.
  function renderBookLeft() {
    return (
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} style={s.scroll} contentContainerStyle={[s.centered, s.scrollPad]}>
        {/* App search B2: the corner sits 8 pt below the safe area like on every tab root; this
            header starts 12 pt down (scrollPad 4 + bookHero 8), so the slot is lifted 4 pt. */}
        <View style={s.bookHero}>
          <View style={[s.headerText, titleFit.stacked && TITLE_STACKED]}>
            <Text style={titleFit.cap(s.hubGreeting)}>{t('tab_body')}</Text>
            <WholeWordText style={s.hubHeroSub}>{t('body_hub_subtitle')}</WholeWordText>
          </View>
          <SearchCorner tab="Body" offsetTop={BODY_BOOK_HEADER_TOP} alignEnd={titleFit.stacked} onSlotLayout={titleFit.onSlotLayout} measure={titleFit.measure(s.hubGreeting)} />
        </View>
        {renderHubItems(true)}
      </ScrollView>
    );
  }

  // The right page's "‹ Lab test journal" / "‹ Vaccine journal" row (the phone's back row).
  function renderPageBack(label, onPress) {
    return (
      <View style={s.navRow}>
        <TouchableOpacity
          onPress={onPress}
          hitSlop={{ top: 10, bottom: 10, left: 6, right: 10 }}
          style={s.backBtn}
          accessibilityRole="button"
          accessibilityLabel={t('back')}
        >
          <Chevron color={colors.ink} flip />
          <WholeWordText style={s.backText} maxScale={NAV_MAX_SCALE}>{label}</WholeWordText>
        </TouchableOpacity>
      </View>
    );
  }

  // The lab journal on the right page (picture Afold): title, + Upload and Export, then the
  // journal (By date / By marker, search, sort; the tips while there is no test).
  function renderBookJournal() {
    return (
      <ScrollView showsVerticalScrollIndicator={false} style={s.scroll} contentContainerStyle={[s.centered, s.scrollPad]} keyboardShouldPersistTaps="handled">
        <View style={[s.titleBlock, s.pageTop]}>
          <WholeWordText style={s.screenTitle} accessibilityRole="header">{breakAfterHyphens(t('body_card_labs_title'))}</WholeWordText>
          {renderScanUsage()}
        </View>
        <View style={s.bookActions}>
          <TouchableOpacity style={s.addBtn} onPress={handleUploadPress} accessibilityRole="button">
            <WholeWordText style={s.addBtnText} maxScale={NAV_MAX_SCALE}>{t('blood_upload')}</WholeWordText>
          </TouchableOpacity>
          {canExportLabs && renderExportButton()}
        </View>
        {renderJournalBody(true)}
      </ScrollView>
    );
  }

  function renderBookRight() {
    if (rightPage.type === 'curve') return <SerumCurveScreen embedded />;
    if (rightPage.group === 'insulin') return <InsulinDiarySection diary={insulin} onOpenSheet={() => setConsultOpen(true)} sheetButton />;
    if (rightPage.group === 'vaccines') {
      // The vaccine journal stays mounted under its read page, so the read page's Edit opens
      // the journal's own add/edit sheet (BK-18); hidden from the screen reader while covered.
      return (
        <View style={s.scroll}>
          <View
            style={s.scroll}
            accessibilityElementsHidden={!!bookVaccine}
            importantForAccessibility={bookVaccine ? 'no-hide-descendants' : 'auto'}
          >
            <VaccinesSection
              draftRef={vaxDraft}
              onSheetChange={setVaxSheetOpen}
              onSelect={selectVaccine}
              onListChange={onVaxList}
              controlRef={vaxControl}
            />
          </View>
          {bookVaccine ? (
            <View style={[StyleSheet.absoluteFill, s.pageCover]}>
              {renderPageBack(t('body_card_vax_title'), () => select('vaccines'))}
              <VaccinePage vaccine={bookVaccine} onEdit={() => editVaccine(bookVaccine)} />
            </View>
          ) : null}
        </View>
      );
    }
    if (bookReport) {
      return (
        <View style={s.scroll}>
          {renderPageBack(t('body_card_labs_title'), () => select('labs'))}
          {renderReportDetail(bookReport, true)}
        </View>
      );
    }
    if (bookMarker) {
      return (
        <View style={s.scroll}>
          {renderPageBack(t('body_card_labs_title'), () => select('labs'))}
          {renderMarkerDetail(bookMarker, bookChartWidth, true)}
        </View>
      );
    }
    return renderBookJournal();
  }

  const monthLabels = MONTHS_SHORT[language] || MONTHS_SHORT.en;
  const today = todayLocal();
  const nothingSelected = selMarkers.size + selVaccines.size === 0;

  return (
    <SafeAreaView style={s.container} edges={TAB_SCREEN_EDGES}>
      {book ? (
        // AS-18: the app search is the right page while it is the chosen item (rightPage.id 'search').
        <BookPanes left={renderBookLeft()} right={sel === SEARCH_PAGE ? <AppSearchScreen embedded tab="Body" /> : renderBookRight()} rightKey={rightPage.group === 'vaccines' ? 'vaccines' : rightPage.id} />
      ) : section === null ? (
        <ScrollView ref={hubScrollRef} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={s.centered}>
          {/* App search B2: the magnifier in the one corner of the five tab roots (SearchCorner). */}
          <View style={s.hubHero}>
            <View style={[s.headerText, titleFit.stacked && TITLE_STACKED]}>
              <Text style={titleFit.cap(s.hubGreeting)}>{t('tab_body')}</Text>
              <WholeWordText style={s.hubHeroSub}>{t('body_hub_subtitle')}</WholeWordText>
            </View>
            <SearchCorner tab="Body" alignEnd={titleFit.stacked} onSlotLayout={titleFit.onSlotLayout} measure={titleFit.measure(s.hubGreeting)} />
          </View>
          <View style={s.hubBody}>
            {renderHubItems(false)}
          </View>
        </ScrollView>
      ) : (
      <>
      {/* Graduated nav row (prototype labsScreen / reportScreen / markerScreen): back
          link on the left; Export (text) + the one action, "+ Upload", on the right.
          The screen title is a large title in the scroll below. */}
      <View style={s.navRow}>
        <TouchableOpacity
          onPress={() => { if (detail) { setDetail(null); return; } setSection(null); fetchReports(); }}
          hitSlop={{ top: 10, bottom: 10, left: 6, right: 10 }}
          style={s.backBtn}
          accessibilityRole="button"
          accessibilityLabel={t('back')}
        >
          <Chevron color={colors.ink} flip />
          <WholeWordText style={s.backText} maxScale={NAV_MAX_SCALE} numberOfLines={1}>{detail ? t('body_card_labs_title') : t('tab_body')}</WholeWordText>
        </TouchableOpacity>
        <View style={s.headerActions}>
          {!detail && ((section === 'labs' && canExportLabs) || (section === 'vaccines' && canExportVax)) && renderExportButton()}
          {section === 'insulin' && (
            <TouchableOpacity style={s.txtBtn} onPress={() => setConsultOpen(true)} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} accessibilityRole="button">
              <FeatureIcon name="arrow_up" size={16} color={colors.ink} />
              <WholeWordText style={s.txtBtnText} maxScale={NAV_MAX_SCALE}>{t('ins_sheet_btn')}</WholeWordText>
            </TouchableOpacity>
          )}
          {!detail && section === 'labs' && (
            <TouchableOpacity style={s.addBtn} onPress={handleUploadPress} accessibilityRole="button">
              <WholeWordText style={s.addBtnText} maxScale={NAV_MAX_SCALE}>{t('blood_upload')}</WholeWordText>
            </TouchableOpacity>
          )}
          {detail?.type === 'marker' && markerDetail && (
            <TouchableOpacity
              style={s.starBtnLg}
              onPress={() => toggleFavorite(markerDetail.marker)}
              accessibilityRole="button"
              accessibilityLabel={t('blood_favorites')}
              accessibilityState={{ selected: markerDetail.isFav }}
            >
              <StarGlyph color={markerDetail.isFav ? colors.ink : colors.ink2} filled={markerDetail.isFav} size={24} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {section === 'vaccines' ? (
        <VaccinesSection draftRef={vaxDraft} onSheetChange={setVaxSheetOpen} onListChange={onVaxList} />
      ) : section === 'insulin' ? (
        <InsulinDiarySection diary={insulin} onOpenSheet={() => setConsultOpen(true)} />
      ) : detail?.type === 'report' && reportDetail ? (
        renderReportDetail(reportDetail)
      ) : detail?.type === 'marker' && markerDetail ? (
        renderMarkerDetail(markerDetail, CHART_WIDTH, false)
      ) : (
      /* LAB TEST JOURNAL (prototype labsScreen) */
      <ScrollView showsVerticalScrollIndicator={false} style={s.scroll} contentContainerStyle={[s.centered, s.scrollPad]} keyboardShouldPersistTaps="handled">
        <View style={s.titleBlock}>
          <WholeWordText style={s.screenTitle}>{breakAfterHyphens(t('body_card_labs_title'))}</WholeWordText>
          {renderScanUsage()}
        </View>

        {renderJournalBody(false)}
      </ScrollView>
      )}
      </>
      )}

      {/* Sheets render whatever section is showing (the Dose accumulation preview opens
          from the hub) and outside the book/phone branch, so a fold never drops one. */}

      {/* DI-27, DI-28: the sheet for the consultation; its PDF is Premium (the preview, then the paywall, as My Body's PDF). */}
      <InsulinConsultSheet visible={consultOpen} diary={insulin} onClose={() => setConsultOpen(false)} onPremium={() => setPreviewKey('insulinpdf')} />

      {/* SEE YOUR COMPOUND BUILD UP (prototype spreviewHTML, part 2): the shared preview sheet
          — the Example curve before the paywall. Illustrative data only. */}
      {/* A-208: every Premium feature here opens its animated preview first (serum, labs, pdf). */}
      <FeaturePreviewSheet
        featureKey={previewKey}
        onClose={() => setPreviewKey(null)}
        onUnlock={() => { const k = previewKey; setPreviewKey(null); setTimeout(() => navigation.navigate('Paywall', { source: `${k}_preview_sheet` }), 300); }}
      />

      {/* CHOOSE WHAT TO EXPORT (prototype exportSheet) */}
      <BottomSheet
        visible={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        footer={(
          <>
            <TouchableOpacity
              style={[s.btnO, s.grow, nothingSelected && s.btnBlocked]}
              disabled={nothingSelected}
              onPress={() => doExport('csv')}
            >
              <WholeWordText style={s.btnOText}>CSV</WholeWordText>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.btnP, s.grow, nothingSelected && s.btnBlocked]}
              disabled={nothingSelected}
              onPress={() => doExport('pdf')}
            >
              <WholeWordText style={s.btnPText}>PDF</WholeWordText>
              {!premium && (
                <View style={s.onActTag}><WholeWordText style={s.onActTagText}>{t('export_premium_tag')}</WholeWordText></View>
              )}
            </TouchableOpacity>
          </>
        )}
      >
        <SheetBar title={t('export_pick_title')} cancelLabel={t('cancel')} onCancel={() => setExportModalOpen(false)} />
        <WholeWordText style={s.sec}>{t('export_pick_sub')}</WholeWordText>

        {exportMarkers.length > 0 && (
          <View>
            <View style={s.exportSecHead}>
              <WholeWordText style={s.head}>{t('export_labs')}</WholeWordText>
              <TouchableOpacity onPress={() => setSelMarkers(selMarkers.size === exportMarkers.length ? new Set() : new Set(exportMarkers.map(m => m.key)))} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <DecoratedText style={s.linkText}>{selMarkers.size === exportMarkers.length ? t('export_none') : t('export_all')}</DecoratedText>
              </TouchableOpacity>
            </View>
            {exportMarkers.map((m, i) => (
              <TouchableOpacity
                key={m.key}
                style={[s.checkRow, i > 0 && s.liLine]}
                onPress={() => toggleSel(setSelMarkers, m.key)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: selMarkers.has(m.key) }}
              >
                <View style={[s.checkbox, selMarkers.has(m.key) && s.checkboxOn]}>
                  {selMarkers.has(m.key) ? <CheckMark size={16} color={colors.onInk} /> : null}
                </View>
                <View style={[s.grow, s.col2]}>
                  <WholeWordText style={s.head}>{m.display}</WholeWordText>
                  <WholeWordText style={[s.foot, s.tnum]}>{m.points.length} {m.points.length === 1 ? t('blood_reading') : t('blood_readings')}</WholeWordText>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {vaccineList.length > 0 && (
          <View>
            <View style={s.exportSecHead}>
              <WholeWordText style={s.head}>{t('body_section_vaccines')}</WholeWordText>
              <TouchableOpacity onPress={() => setSelVaccines(selVaccines.size === vaccineList.length ? new Set() : new Set(vaccineList.map(v => v.id)))} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <DecoratedText style={s.linkText}>{selVaccines.size === vaccineList.length ? t('export_none') : t('export_all')}</DecoratedText>
              </TouchableOpacity>
            </View>
            {vaccineList.map((v, i) => (
              <TouchableOpacity
                key={v.id}
                style={[s.checkRow, i > 0 && s.liLine]}
                onPress={() => toggleSel(setSelVaccines, v.id)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: selVaccines.has(v.id) }}
              >
                <View style={[s.checkbox, selVaccines.has(v.id) && s.checkboxOn]}>
                  {selVaccines.has(v.id) ? <CheckMark size={16} color={colors.onInk} /> : null}
                </View>
                <View style={[s.grow, s.col2]}>
                  <WholeWordText style={s.head}>{v.name}</WholeWordText>
                  <WholeWordText style={[s.foot, s.tnum]}>{formatDate(v.date_given)}</WholeWordText>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {exportMarkers.length === 0 && vaccineList.length === 0 && (
          <WholeWordText style={s.sec}>{t('export_nothing')}</WholeWordText>
        )}
        {/* "PDF export is Premium" shows over the sheet (Cancel keeps the choices). */}
        <DTSheet config={exportModalOpen ? exportSheet : null} onClose={() => setExportSheet(null)} />
      </BottomSheet>

      {/* EDIT / DELETE A STORED VALUE (prototype meditSheet) */}
      <BottomSheet visible={!!mEdit} onClose={closeMarkerEdit}>
        <SheetBar title={mAdding ? t('blood_add_value_title') : t('blood_edit_title')} cancelLabel={t('cancel')} onCancel={closeMarkerEdit} actionLabel={t('save')} onAction={saveMarkerEdit} />
        <View style={s.fld}>
          <WholeWordText style={s.fieldLabel}>{t('blood_edit_marker')}</WholeWordText>
          <TextInput style={s.input} value={mName} onChangeText={setMName} autoCorrect={false} spellCheck={false} placeholderTextColor={colors.ink3} />
        </View>
        <View style={s.fieldGrid}>
          <View style={[s.fld, s.grow]}>
            <WholeWordText style={s.fieldLabel}>{t('blood_edit_value')}</WholeWordText>
            {/* A-203 (NN-4): a sign ("<0,5", ">2000") or the report's words ("Não reagente") — not a
                decimal-only keypad; iPhone opens on numbers with punctuation and letters a tap away. */}
            <TextInput style={s.input} value={mValue} onChangeText={setMValue} keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'} autoCorrect={false} placeholderTextColor={colors.ink3} />
          </View>
          <View style={[s.fld, s.grow]}>
            <WholeWordText style={s.fieldLabel}>{t('blood_edit_unit')}</WholeWordText>
            <TextInput style={s.input} value={mUnit} onChangeText={setMUnit} autoCapitalize="none" autoCorrect={false} spellCheck={false} placeholderTextColor={colors.ink3} />
          </View>
        </View>
        <View style={s.fld}>
          <WholeWordText style={s.fieldLabel}>{t('blood_edit_date')}</WholeWordText>
          {mAdding ? (
            /* AV-3: the test's own date; the whole test moves with "Mudar a data deste exame". */
            <View style={s.dateBtn}>
              <WholeWordText style={[s.body, s.tnum]}>{mDate ? formatDate(mDate) : '—'}</WholeWordText>
            </View>
          ) : (
            <TouchableOpacity style={s.dateBtn} onPress={() => setMDateWheel(true)} accessibilityRole="button">
              <WholeWordText style={[s.body, s.tnum]}>{mDate ? formatDate(mDate) : '—'}</WholeWordText>
              <FeatureIcon name="calendar" size={20} color={colors.ink2} />
            </TouchableOpacity>
          )}
        </View>
        {!mAdding && (
          <TouchableOpacity style={s.dangerBtn} onPress={askDeleteValue} accessibilityRole="button">
            <WholeWordText style={s.dangerText}>{t('blood_edit_delete')}</WholeWordText>
          </TouchableOpacity>
        )}
        {/* The Test date wheel (prototype openDate): its own sheet, titled, with Done; never a
            future day. The field and the wheel share one local ISO day. */}
        <DTPickerSheet visible={!!mEdit && mDateWheel} title={t('blood_edit_date')} doneLabel={t('done')} onDone={() => setMDateWheel(false)}>
          <DTWheel
            columns={wheelColumns(mDate || today, new Date(), monthLabels, TEST_DATE_RANGE)}
            onChange={(col, i) => setMDate(wheelAfter(mDate || today, new Date(), col, i, { ...TEST_DATE_RANGE, max: today }))}
          />
        </DTPickerSheet>
        {/* Delete this value? / the invalid-value notice show over the sheet. */}
        <DTSheet config={mEdit ? valueSheet : null} onClose={() => setValueSheet(null)} />
      </BottomSheet>

      {/* The screen's DoseTrace sheets: permission, Add a lab report, results, errors, the
          delete-test question. Never the grey iOS alert (MB-25). */}
      <DTSheet config={sheet} onClose={() => setSheet(null)} />
      {/* UP-22: the unrecorded-period queue after a lab test with a past date */}
      <UnrecordedHost ref={unrecHostRef} onChanged={() => { fetchReports(); }} />
      {/* AD-100: Change this test's date (picture ad99-ad100-labs.html "A janela"): the calendar icon,
          the title, what moves, the app's date wheel (30 years back, never a future day), Cancel | Save. */}
      <DTSheet
        config={dateMove ? {
          icon: 'calendar',
          title: t('blood_date_move'),
          body: t(pluralKey('blood_date_move_body', dateMove.card.markers.length, language)).replace('{n}', String(dateMove.card.markers.length)),
          wheel: {
            columns: wheelColumns(dateMove.date, new Date(), monthLabels, TEST_DATE_RANGE),
            onChange: (col, i) => setDateMove(m => (m ? { ...m, date: wheelAfter(m.date, new Date(), col, i, { ...TEST_DATE_RANGE, max: today }) } : m)),
          },
          buttons: [
            { label: t('cancel'), kind: 'secondary' },
            { label: t('save'), kind: 'primary', onPress: () => moveReportDate(dateMove.card, dateMove.date) },
          ],
        } : null}
        onClose={() => setDateMove(null)}
      />
      <DTActionSheet config={sourceChoice} onClose={() => setSourceChoice(null)} />

      {/* Part 18: the lab-journal explainer when the user first opens Lab results. */}
      {section === 'labs' && <FeatureExplainerGate candidates={labExplainers} onTry={() => setTimeout(handleUploadPress, 350)} />}
    </SafeAreaView>
  );
}

const makeStyles = (c) => StyleSheet.create({
  centered: { width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  // A-125: Evolução's tile content (num, big, unit, desc, …); My Body's own roles below win.
  ...dashTileStyles(c),
  ...bodyGraduated(c),
  ...labsGraduated(c),
});

// Redesign (Graduated, My Body approved 2026-10-03, prototype bodyHub; A-125 2026-10-15): large
// title on the ground; the Lab test and Vaccine journals as Evolução's tiles side by side
// (screens/components/DashTile); Dose accumulation as a card (icon, title, description, chevron).
// No border, shadow or tint.
const bodyGraduated = (c) => ({
  container: { flex: 1, backgroundColor: c.ground },
  hubHero: { ...HEADER_ROW, paddingHorizontal: 20, paddingTop: 8, paddingBottom: 18, backgroundColor: c.ground }, // B2: title column + the search corner
  hubGreeting: { fontSize: 34, fontWeight: '700', color: c.ink, letterSpacing: -0.8 },
  hubHeroSub: { fontSize: 15, color: c.ink2, marginTop: 4 },
  hubBody: { paddingHorizontal: 16, paddingTop: 0, paddingBottom: 30, gap: 14 },
  duo: { flexDirection: 'row', gap: 10, alignItems: 'stretch' },
  duoStack: { flexDirection: 'column' }, // as on Evolução, from ~130% text size
  tileName: { fontSize: 15, lineHeight: 20, color: c.ink },
  descInk: { color: c.ink },
  doseTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  numRow: { flexDirection: 'row', alignItems: 'baseline' },
  unitAfter: { fontFamily: MONO['400'], fontSize: 13, color: c.ink3, marginLeft: 3 },
  cap: { fontSize: 12, lineHeight: 16, fontWeight: '500', color: c.ink2 },
  hubFootnote: { fontSize: 13, color: c.ink2, lineHeight: 18, paddingHorizontal: 4 },
});

// Redesign (Graduated, My Body parts 1-3 approved): Lab test journal (by date / by
// marker, search), one test, one marker with its chart, and every sheet. Prototype
// labsScreen / reportScreen / markerScreen / exportSheet / meditSheet / upgradeHTML.
// Theme tokens only (both palettes); no border, shadow or tint on cards;
// one ink action per element, secondary actions in well; selection = ink outline.
const labsGraduated = (c) => ({
  // nav row + large title
  navRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 52, paddingHorizontal: 18, backgroundColor: c.ground, gap: 12 },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, flexShrink: 0 },
  backText: { fontSize: 17, color: c.ink },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 14, flexShrink: 1 },
  txtBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 44, flexShrink: 1 },
  txtBtnText: { fontSize: 17, fontWeight: '600', color: c.ink, flexShrink: 1 },
  addBtn: { backgroundColor: c.act, paddingHorizontal: 16, minHeight: 40, borderRadius: 20, justifyContent: 'center' },
  addBtnText: { color: c.onAct, fontSize: 15, fontWeight: '700' },
  starBtnLg: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  // book layout (S-26): the left page's hero, the right page's journal actions; the open item outlined
  // in ink, 2 pt (BK-8). Padding drops by the border so nothing shifts.
  bookHero: { ...HEADER_ROW, paddingHorizontal: 4, paddingTop: 8, paddingBottom: 6 }, // B2: title column + the search corner
  headerText: { flex: 1, minWidth: 0 },
  bookActions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 14 },
  selCard: { borderWidth: 2, borderColor: c.ink, padding: 16 },
  // the right page (A-125): the journal's title sits a little lower (picture Afold); a read
  // page covers the vaccine journal kept mounted under it.
  pageTop: { paddingTop: 12 },
  pageCover: { backgroundColor: c.ground },
  scroll: { flex: 1 },
  scrollPad: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 40, gap: 12 },
  titleBlock: { paddingHorizontal: 4, paddingBottom: 2, gap: 4 },
  screenTitle: { fontSize: 30, fontWeight: '700', color: c.ink, letterSpacing: -0.75, lineHeight: 36 },

  // type roles (DESIGN.md §3)
  title: { fontSize: 22, fontWeight: '700', color: c.ink, lineHeight: 28, letterSpacing: -0.2 },
  head: { fontSize: 17, fontWeight: '600', color: c.ink, lineHeight: 22 },
  body: { fontSize: 17, color: c.ink, lineHeight: 22 },
  sec: { fontSize: 15, color: c.ink2, lineHeight: 20 },
  labMissedLink: { color: c.ink, fontWeight: '600', textDecorationLine: 'underline' }, // UP-34
  foot: { fontSize: 13, color: c.ink2, lineHeight: 18 },
  value: { fontFamily: MONO['500'], fontSize: 15, color: c.ink, fontVariant: ['tabular-nums'] },
  // A-203: a result in words ("Não reagente") in the text face, not the number face (picture option C).
  valueWords: { fontSize: 15, fontWeight: '500', color: c.ink, flexShrink: 1, textAlign: 'right' },
  // the marker's latest value (DESIGN.md big number: Geist 300)
  display: { fontSize: 56, fontWeight: '300', color: c.ink, letterSpacing: -1.7, lineHeight: 62, fontVariant: ['tabular-nums'] },
  // A-203: the latest reading in words — the same light face, a size that fits a phrase.
  displayWords: { fontSize: 30, fontWeight: '300', color: c.ink, letterSpacing: -0.5, lineHeight: 36, flexShrink: 1 },
  tnum: { fontVariant: ['tabular-nums'] },
  center: { textAlign: 'center' },
  padX: { paddingHorizontal: 4 },
  grow: { flex: 1, minWidth: 0 },
  col2: { gap: 2 },
  col6: { gap: 6 },
  selfStart: { alignSelf: 'flex-start' },
  selfStretch: { alignSelf: 'stretch' },

  // cards, lists, tags
  card: { backgroundColor: c.raised, borderRadius: 24, padding: 18, gap: 12 },
  foldIn: { padding: 18, gap: 12 }, // a CollapsibleSection's body (the section is the card)
  rowCard: { flexDirection: 'row', alignItems: 'center' },
  chartLock: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 72, borderRadius: 16, borderWidth: 1, borderColor: c.line, padding: 14 },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  emptyCard: { alignItems: 'center', paddingTop: 28 },
  names: { gap: 8 },
  tipRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  tipDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: c.ink3, marginTop: 7 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  otag: { minHeight: 24, paddingHorizontal: 9, borderRadius: 12, borderWidth: 1, borderColor: c.line, justifyContent: 'center' },
  otagOwn: { alignSelf: 'flex-start' },
  otagText: { fontSize: 12, fontWeight: '600', color: c.ink2 },
  list: { backgroundColor: c.raised, borderRadius: 22, paddingHorizontal: 16 },
  foldList: { paddingHorizontal: 16 },
  li: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 10 },
  // The marker row beside its star: the row's own gap and alignment, so nothing moves.
  liBody: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 },
  liLine: { borderTopWidth: 1, borderTopColor: c.line },
  starBtn: { width: 36, minHeight: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -6, marginRight: -4 },

  // controls on the ground: segmented, search, pills
  controlsRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  searchWrap: { flex: 1, justifyContent: 'center' },
  searchIcon: { position: 'absolute', left: 14, zIndex: 1 },
  input: { backgroundColor: c.raised, borderWidth: 1, borderColor: c.line, borderRadius: 14, minHeight: 50, paddingHorizontal: 14, paddingVertical: 10, fontSize: 17, color: c.ink },
  searchInput: { minHeight: 46, paddingLeft: 42 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, borderRadius: 18, paddingHorizontal: 14, borderWidth: 1, borderColor: c.line },
  pillOn: { borderWidth: 1.5, borderColor: c.ink, backgroundColor: c.raised },
  pillText: { fontSize: 13, color: c.ink2 },
  pillTextOn: { color: c.ink, fontWeight: '600' },
  tagPill: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, borderRadius: 18, paddingHorizontal: 14, borderWidth: 1.5, borderColor: c.ink, backgroundColor: c.raised },
  tagPillText: { fontSize: 13, fontWeight: '600', color: c.ink },
  tagInputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },

  // buttons: one ink capsule, secondary well, danger as text
  btnP: { minHeight: 52, borderRadius: 26, backgroundColor: c.act, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, flexDirection: 'row', gap: 8 },
  btnPText: { fontSize: 17, fontWeight: '700', color: c.onAct, textAlign: 'center' },
  btnPSub: { fontSize: 12, fontWeight: '500', color: c.onAct, opacity: 0.8, textAlign: 'center' },
  btnO: { minHeight: 52, borderRadius: 26, backgroundColor: c.well, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, flexDirection: 'row', gap: 8 },
  btnOText: { fontSize: 17, fontWeight: '700', color: c.ink, textAlign: 'center' },
  btnSm: { minHeight: 44, borderRadius: 22 },
  btnSmText: { fontSize: 15 },
  btnTall: { minHeight: 64, flexDirection: 'column', gap: 2, paddingVertical: 10 },
  btnBlocked: { opacity: 0.4 },
  dangerBtn: { minHeight: 50, alignItems: 'center', justifyContent: 'center' },
  // AD-100: "Mudar a data deste exame" (picture obtn2): a well capsule with the calendar icon.
  moveBtn: { minHeight: 50, borderRadius: 25, backgroundColor: c.well, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 16 },
  // AD-99: 3 of 3 scans used — the count in attention, semibold (picture b.attn).
  quotaFull: { fontWeight: '600', color: c.attention },
  dangerText: { fontSize: 17, fontWeight: '600', color: c.risk, textAlign: 'center' },
  linkText: { fontSize: 13, color: c.ink, textDecorationLine: 'underline', textDecorationColor: c.tick },
  onActTag: { minHeight: 24, paddingHorizontal: 9, borderRadius: 12, borderWidth: 1, borderColor: c.onAct, justifyContent: 'center' },
  onActTagText: { fontSize: 12, fontWeight: '600', color: c.onAct },

  // sheet content (the sheets themselves: screens/components/BodySheets.js)
  upgradeHero: { alignItems: 'center', gap: 10, paddingVertical: 6 },
  featRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  fld: { gap: 10 },
  fieldLabel: { fontSize: 13, lineHeight: 18, color: c.ink2, paddingHorizontal: 4 },
  fieldGrid: { flexDirection: 'row', gap: 12 },
  dateBtn: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 14, borderRadius: 14, backgroundColor: c.well },
  exportSecHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4, paddingTop: 6, marginBottom: 2 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 10 },
  checkbox: { width: 24, height: 24, borderRadius: 7, borderWidth: 1.5, borderColor: c.tick, alignItems: 'center', justifyContent: 'center' },
  checkboxOn: { backgroundColor: c.ink, borderColor: c.ink },
});
