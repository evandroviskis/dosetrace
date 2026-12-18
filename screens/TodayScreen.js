import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  AppState,
  Platform,
} from 'react-native';
import DecoratedText from '../components/DecoratedText';
import Modal from '../components/PresenceModal';
import { readCheckNow } from '../lib/realityCheckNow';
import { loadAlertInputs } from '../lib/todayAlertsLoad';
import { whenAllSettled, deferred } from '../lib/firstLoad';
import { createPendingSheets } from '../lib/pendingSheet';
import { sectionsReady, skeletonPlan, layoutFromMeasure } from '../lib/todaySkeleton';
import { cachedTodayLayout, saveTodayLayout, loadTodayLayout } from '../lib/todayLayoutStore';
import { SkeletonBlock, TODAY_HEADER } from './components/TodaySkeleton';
import { firstSyncGate } from '../lib/firstSyncGate';
import { useFirstPullSettled } from '../lib/useFirstPullSettled';
import { showFirstPullPlaceholder } from '../lib/stillGoingGate';
import { checkAlert, todayShowsCheckAlert } from '../lib/realityCheckRules';
import { useWindowSize } from '../lib/windowSize';
import { useSheetGap } from '../components/useSheetInset';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TAB_SCREEN_EDGES } from '../lib/tabBarStyle';
import { useFocusEffect, useNavigation, useRoute, useIsFocused } from '@react-navigation/native';
import useClock from '../components/useClock';
import useKeptState from '../components/useKeptState';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { orphanedPendingCount, discardOrphaned } from '../lib/accountActions';
import { rootSheetBlocking, onRootSheetsGone } from '../lib/sheetPresence';
import { shouldPromptOrphans, orphanPromptKey, orphanedSheet } from '../lib/orphanedPending';
import { getCachedUser } from '../lib/supabase';
import { profileUser } from '../lib/pendingGateStore';
import { getNickname } from '../lib/profileName';
import { useLanguage } from '../i18n/LanguageContext';
import { Analytics } from '../lib/analytics';
import { handledSlotIndexes, ymd } from '../lib/notificationPlan';
import { syncAllNotifications, afterProtocolChange, cancelTodaysDoseReminders, dismissDeliveredSlotReminders, cancelDoseReminder, REALITY_CHECK_DAYS, readReminderHealth, addNotificationsSyncedListener, openReminderFix } from '../lib/notifications';
import { blockedSheetStep, blockedSheet, NOTIF_BLOCKED_KEY } from '../lib/notifBlocked';
import { combinedFixCount } from '../lib/reminderConversation';
import { reminderChecks, scheduleState, shouldWarnToday, shouldWarnLate, shouldWarnStop, staleRefreshDays, shouldWarnSilent, reminderWarnings, shouldWarnBattery, shouldWarnWindow, windowAlertTitle, isSamsung } from '../lib/reminderHealth';
import { maybeOpenSetupForExisting } from '../lib/reminderSetup';
import {
  getActiveProtocols, getActiveVials, getVialById, getTodayLogs, getTakenLogsSince, getLogsSince,
  deleteDoseLog, updateDoseLog, updateVial, insertVial, updateProtocol,
  getProtocolById, hardDeleteOldProtocols, endProtocolAtLastDose, getHistoryProtocols, deactivateVialsByProtocol,
  markProtocolStillGoing, setProtocolPlannedEnd, continueProtocolCourse,
  getBiomarkers,
  getDB, getLocalDataUserId, withImmediateTransaction, getProtocolTakenLogs,
} from '../lib/database';
import { requestSync, addSyncListener, isOnlineNow, notifyDataChanged } from '../lib/sync';
import { endProtocolFully } from '../lib/endProtocolFlow';
import { offlinePendingAlert } from '../lib/offlineAlert';
import { calendarDaysSince } from '../lib/localDate';
import { SITE_HISTORY_DAYS } from '../lib/bodySites';
import { unsyncedCount } from '../lib/recoveryFlow';
import { UNSENT_TABLES, getUnsentChanges } from '../lib/syncCore';
import { scanMissedDoses, recordDoseTaken, recordSkipPending, recordSkipToday, getMissedWatermark, isDoseAlreadyLogged, scheduleSinceNow, unrecordedQueue } from '../lib/doseActions';
import UnrecordedHost from './components/UnrecordedHost';
import { todayMayAsk, afterShown, afterLater, afterAnswered } from '../lib/unrecordedPeriod';
import { pendingFromYesterday, pendingPromptFor } from '../lib/pendingYesterday';
import { takeRefusal } from '../lib/markTaken';
import { undoDoseTake } from '../lib/undoTake';
import { loggedOnly } from '../lib/declared';
import { wasDeleted } from '../lib/deleteDose';
import { planSitePickerAction } from '../lib/sitePickerActions';
import { isInsulinProtocol } from '../lib/insulinFlag';
import { needsSiteQuestion, newQuestion, commitOpts, loadQuestions, saveQuestion, dropQuestion, onQuestionsChanged, reminderCancelCount } from '../lib/siteQuestion';
import BodyMapModal from './components/BodyMapModal';
import { describeStored, hasSavedSite } from '../lib/injectionSites';
import { dosesTakenLabel, doseCountLabel, vialRemainingLabel, SNOOZE_KINDS, snoozeUntil } from '../lib/todayFormat';
import { dosesPerVial, computeDraw, trimZeros } from '../lib/doseMath';
import { drawLine, exceedsMessage } from '../lib/syringes'; // ml on 2 / 3 / 5 ml syringes (AP-21)
import { volumeNote } from '../lib/calcNote';
import { adherenceRings } from '../lib/adherenceRings';
import { dayKeyAt, msUntilNextLocalMidnight } from '../lib/dayChange';
import TodayTracker from './components/TodayTracker';
import SyringeScale from './components/SyringeScale';
import { startNewVial, vialPastWindow, vialAlertTarget } from '../lib/newVial';
import NewVialPrompt from './components/NewVialPrompt';
import { supplyState, vialCapacity, bottleState } from '../lib/supplyLow';
import { vialDaysLeft, vialDaysTone } from '../lib/vialExpiry';
import { formatTime } from '../lib/timeFormat';
import { formatDate, fillDate, decimalText, unitText, MONTHS_SHORT } from '../lib/localeFormat';
import useColumnWidth from '../components/useColumnWidth';
import { friendlyError } from '../lib/friendlyError';
import { errorSheet } from '../lib/errorSheet';
import { useTheme } from '../lib/theme';
import FeatureIcon from '../components/FeatureIcon';
import TeamMessageGate from '../components/TeamMessageGate';
import { reportStreaks, LOOKBACK_DAYS as STREAK_LOOKBACK_DAYS } from '../lib/doseStreak';
import { onVialPromptRequest } from '../lib/vialPromptRequests';
import { trackerStreak, TRACKER_LOOKBACK_DAYS } from '../lib/trackerStreak';
import RowChevron from '../components/RowChevron';
import { observationLine, takenToastText } from '../lib/doseObservation';
import FoldChevron from '../components/FoldChevron';
import { MONO } from '../lib/fonts';
import FoodLogHero from './components/FoodLogHero';
import BookPanes, { useBook, useBookSelection, useFoldPush, usePaneWidths } from '../components/BookPanes';
import { useTabReset } from '../lib/useTabReset';
import SearchCorner, { SEARCH_PAGE, useTitleFit } from '../components/SearchCorner';
import { HEADER_ROW, HEADER_STACKED, TITLE_STACKED } from '../lib/searchCorner';
import { setTodayFlags } from '../lib/appSearchStore';
import AppSearchScreen from './AppSearchScreen';
import { ProtocolDetail, noteDraftKey } from './ProtocolsScreen';
import useKeyboardLift from '../components/useKeyboardLift';
import { getDraft, setDraft, clearDraft } from '../lib/draftStore';
import { DTSheet, VialCells, EndDateStep } from './components/ProtocolParts';
import { cardSlot, cardPlan, caughtUpPlan, reminderFocus, dosePageKey } from '../lib/dosePageState';
import { isEarlyTake, splitTodayDoses, hoursLeft, laterInLabel } from '../lib/earlyDose';
import { supplyNotice } from '../lib/supplyNotice';
import { displayColor } from '../lib/protocolColors';
import { undoBarRuns, enqueueVialPrompt, nextVialPrompt } from '../lib/undoBar';
import LogScreen from './LogScreen';
import Svg, { Circle, Path } from 'react-native-svg';
import Animated, {
  useSharedValue, useAnimatedProps, useAnimatedStyle, useReducedMotion,
  withTiming, withDelay, withSequence, Easing,
} from 'react-native-reanimated';
import { AnimatedNumber, lightHaptic, eInOutSine } from '../components/motion';

const ACircle = Animated.createAnimatedComponent(Circle);
const APath = Animated.createAnimatedComponent(Path);
const DROP_D = 'M 0 -7 C 3 -2 4.5 0.5 4.5 2.5 A 4.5 4.5 0 0 1 -4.5 2.5 C -4.5 0.5 -3 -2 0 -7 Z';
const RING_R = 24;
const RING_CIRC = 2 * Math.PI * RING_R;
const measureWin = (ref) => new Promise((res) => {
  if (!ref?.current?.measureInWindow) { res(null); return; }
  ref.current.measureInWindow((x, y, w, h) => res({ x, y, w, h }));
});

// "Mark taken" — presses, turns into a check, and hands its on-screen position
// to the parent so a drop can travel from here into the progress ring. Keyed by
// the taken count, so a multi-dose protocol gets a fresh button per dose.
// confirmFirst (docs/specs/early-dose-guard.md): a dose more than 2 h before its time is asked
// first ("Esta dose é para as 20:00"), so the button stays as it is until "Sim".
function TakeButton({ label, takenLabel, onTake, s, colors, askFirst, confirmFirst }) {
  const ref = useRef(null);
  const [ok, setOk] = useState(false);
  const press = useSharedValue(1);
  const chk = useSharedValue(0);
  const btnStyle = useAnimatedStyle(() => ({ transform: [{ scale: press.value }] }));
  const chkProps = useAnimatedProps(() => ({ strokeDashoffset: 16 * (1 - chk.value) }));
  const onPress = () => {
    if (ok) return;
    lightHaptic();
    // S-25: an injectable is asked where it was injected first — the button stays
    // "Mark taken" until the answer writes the dose (Cancel leaves it as it was).
    if (askFirst || confirmFirst) { onTake(null); return; }
    press.value = withSequence(withTiming(0.96, { duration: 90 }), withTiming(1, { duration: 150 }));
    chk.value = withDelay(90, withTiming(1, { duration: 260, easing: Easing.out(Easing.cubic) }));
    setOk(true);
    // The dose write must not hang on a layout callback: if the measurement
    // doesn't come back promptly, take without the flight animation.
    let fired = false;
    const fire = (rect) => { if (fired) return; fired = true; onTake(rect); };
    if (ref.current?.measureInWindow) ref.current.measureInWindow((x, y, w, h) => fire({ x, y, w, h }));
    setTimeout(() => fire(null), 150);
  };
  return (
    <Animated.View style={[s.doseBtnPrimaryWrap, btnStyle]}>
      <TouchableOpacity ref={ref} style={[s.doseBtn, ok ? s.doseBtnOk : s.doseBtnPrimary, s.doseBtnFill]} onPress={onPress} activeOpacity={0.85} disabled={ok}>
        <View style={s.doseBtnRow}>
          {ok && (
            <Svg width={15} height={15} viewBox="0 0 16 16">
              <APath d="M3.5 8.5 L6.8 11.5 L12.5 5" fill="none" stroke={colors.successSoftText} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={16} animatedProps={chkProps} />
            </Svg>
          )}
          <WholeWordText style={[s.doseBtnPrimaryText, s.doseBtnLabel, ok && { color: colors.successSoftText }]} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}>{ok ? takenLabel : label}</WholeWordText>
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
}
import {
  sortedDoseTimes, expectedDosesOn, nextDueDate, nextDoseAt, frequencyLabelFor, upcomingAgenda,
  courseState, endDateRange,
} from '../lib/schedule';
import { editMixDate, mixDateError } from '../lib/vialEdit';
import { nextTodayQuestion } from '../lib/protocolEnd';
import CheckMark from '../components/CheckMark';
import { pluralKey } from '../lib/plural';
import { protocolDisplayName } from '../lib/protocolName';
import { localISO } from '../lib/localDate';
import WholeWordText from '../components/WholeWordText';
// Insulin diary (docs/specs/diario-insulina.md DI-13..DI-20): its own rows, sheets and writes.
import { InsulinDoseSheet } from './components/InsulinSheets';
import MeasurementSheet from './components/MeasurementSheet';
import useInsulinDiary from './components/useInsulinDiary';
import { todayMeasurements } from '../lib/measurements';
import { insulinLineOf, glucoseOf } from '../lib/insulinDiaryView';
import { insulinRows as insulinTodayRows, skipSlotMs } from '../lib/insulinToday';
import { recordInsulinDose, recordMeasurement, insertDoseLog as insertDoseRow } from '../lib/database';
import { dosesLoggedOn } from '../lib/insulinDiary';
import { readGlucoseUnit } from '../lib/glucoseUnitRuntime';

const localDayKey = (ms) => { const d = new Date(ms); return localISO(d); };
// The tables whose arrival during a sync pass reloads Today at once (pull_table, lib/sync): a renamed
// protocol, a new vial or a dose from another device shows without waiting for the end of the pass.
const TODAY_PULL_TABLES = new Set(['protocols', 'vials', 'dose_logs']);

const WEEKDAY_KEYS = ['today_sun','today_mon','today_tue','today_wed','today_thu','today_fri','today_sat'];

// ── Today alerts config ────────────────────────────────────────
const BLOODWORK_INTERVAL_DAYS = 182; // ~6 months
const VIAL_EXPIRY_SOON_DAYS = 7;     // flag a vial expiring within this many days
const ALERT_SNOOZE_KEY = 'dosetrace_alert_snooze';
// The Undo / notice toast stays 4 s (prototype toast(), Today redesign part 15).
const TOAST_MS = 4000;
// A-122: "Still going?" decides only after the session's first sync result (or when offline), so a
// dose logged on another phone has arrived: the session's one gate, lib/firstSyncGate (A-123: the
// Missed scan waits on the same one).

// A-135: which first-load part ends each placeholder block ("add a protocol" waits for the doses).
const SKEL_SECTION = { alerts: 'alerts', pending: 'pending', tracker: 'tracker', food: 'food', empty: 'doses', doses: 'doses' };

// ── Schedule math ──────────────────────────────────────────────
// Extracted to lib/schedule.js (pure + unit-tested). Imported above.

export default function TodayScreen() {
  const { t, language, timeFormat } = useLanguage();
  const { colors, isDark } = useTheme();
  const navigation = useNavigation();
  const route = useRoute();
  // A-44 (founder 2026-09-28): a dose reminder tap lands on that exact dose — shown highlighted
  // at the top, its Skip / Mark complete one tap away. Cleared when the user leaves Today.
  const [notifFocus, setNotifFocus] = useState(null);
  // Insulin diary (DI-23a): an insulin reminder opens its dose sheet here.
  const [insulinSheet, setInsulinSheet] = useState(null); // { preselect } while open
  // DI-36: the person's own log for the map's "longest unused" line, read when the dose sheet opens.
  const [insulinSiteLogs, setInsulinSiteLogs] = useState([]);
  useEffect(() => {
    if (!insulinSheet) return undefined;
    let live = true;
    (async () => {
      try {
        const user = await getCachedUser();
        if (!user?.id) return;
        const since = new Date(Date.now() - SITE_HISTORY_DAYS * 86400000); // the same one-year window as the site reads
        const logs = getLogsSince(user.id, since.toISOString()) || [];
        if (live) setInsulinSiteLogs(logs);
      } catch { /* the line is a convenience: without it the map still works */ }
    })();
    return () => { live = false; };
  }, [insulinSheet]);
  const [glucoseOpen, setGlucoseOpen] = useKeptState('today:measurementNew', false); // the "+ Medição" sheet (the widget glucose shortcut opens it on Glicemia)
  const diary = useInsulinDiary(); // the measurements of the Medições group
  // A glucose request (widget shortcut or the button) made while another Today question is open waits for it (WG-21).
  const pendingSheetsRef = useRef(null);
  if (!pendingSheetsRef.current) pendingSheetsRef.current = createPendingSheets();
  function requestGlucose() {
    if (glucoseOpen) { pendingSheetsRef.current.requestGlucose(false); return; }
    if (pendingSheetsRef.current.requestGlucose(todayPopupBusy()) === 'held') return;
    setGlucoseOpen(true);
  }
  // The insulin sheets are Today popups: no other Today question opens over one (a second Modal over a presenting
  // or closing one is never shown by iOS yet stays "open", and Today stops answering); they resume when it closes.
  const insulinPopupRef = useRef(false);
  useEffect(() => {
    const was = insulinPopupRef.current;
    insulinPopupRef.current = !!insulinSheet || glucoseOpen;
    const open = insulinPopupRef.current;
    if (was && !open) setTimeout(() => openNextQuestion(), 450);
  }, [insulinSheet, glucoseOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  // The Insulin sheet from the widget / a notification: like the glucose one, kept while another popup or a root sheet is
  // up (it opens from openNextQuestion when they are gone); one already open just takes the new preselection.
  function requestInsulinSheet(preselect) {
    if (pendingSheetsRef.current.requestInsulin(!insulinSheet && todayPopupBusy(), { preselect }) === 'held') return;
    setInsulinSheet({ preselect });
  }
  useEffect(() => {
    const f = route.params?.insulinSheet;
    if (!f) return;
    requestInsulinSheet(f.protocolId != null ? f.protocolId : null);
    navigation.setParams({ insulinSheet: undefined });
  }, [route.params?.insulinSheet]); // eslint-disable-line react-hooks/exhaustive-deps
  // Declared before the effect below: its dependency list reads it at every render.
  const [glucoseUnitReady, setGlucoseUnitReady] = useState(false);
  // Widget (WG-21): the glucose shortcut opens the same glucose sheet as the diary button.
  useEffect(() => {
    // Cold start: wait for the diary unit to be read, or a person who already chose it would be asked again.
    if (!route.params?.glucoseSheet || !glucoseUnitReady) return;
    requestGlucose();
    navigation.setParams({ glucoseSheet: undefined });
  }, [route.params?.glucoseSheet, glucoseUnitReady]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const f = route.params?.focusDose;
    if (!f) return;
    setNotifFocus(f);
    navigation.setParams({ focusDose: undefined });
  }, [route.params?.focusDose]); // eslint-disable-line react-hooks/exhaustive-deps
  useFocusEffect(useCallback(() => () => setNotifFocus(null), []));
  // A-163 TM-13: a team message notification tap opens that message (lib/notificationPlan).
  const [teamTap, setTeamTap] = useState(null);
  useEffect(() => {
    const m = route.params?.teamMessage;
    if (!m) return;
    setTeamTap(m);
    navigation.setParams({ teamMessage: undefined });
  }, [route.params?.teamMessage]); // eslint-disable-line react-hooks/exhaustive-deps
  // RC-6: Today warns when something the app can read blocks dose reminders (lib/reminderHealth).
  const [remindersBlocked, setRemindersBlocked] = useState(false);
  const [remindersLate, setRemindersLate] = useState(false); // A-106: Alarms & reminders off (Android)
  const [remindersStop, setRemindersStop] = useState(false); // A-110: Pause app activity if unused is on
  const [refreshStale, setRefreshStale] = useState(0); // A-110: days the background refresh is late
  const [remindersSilent, setRemindersSilent] = useState(false); // council 3 decision 2
  const [remindersBattery, setRemindersBattery] = useState(false); // A-112 SP-6: battery optimized (Android)
  const [remindersHealth, setRemindersHealth] = useState(null); // the read itself: the combined card's count
  const [remindersWindow, setRemindersWindow] = useState(null); // AD-87 A: the iPhone window is short ({ days, atMs })
  // A-120: resolves once Today's first screen is shown (the content appeared after the first load).
  const firstShownRef = useRef(null);
  if (!firstShownRef.current) firstShownRef.current = deferred();
  const readReminders = useCallback(() => {
    readReminderHealth()
      .then((h) => { setRemindersHealth(h); const checks = reminderChecks(h); setRemindersBlocked(shouldWarnToday({ ...h, checks, schedule: scheduleState(h) })); setRemindersLate(shouldWarnLate(h)); setRemindersStop(shouldWarnStop(h)); setRefreshStale(staleRefreshDays(h)); setRemindersSilent(shouldWarnSilent(h)); setRemindersBattery(shouldWarnBattery(h)); setRemindersWindow(shouldWarnWindow(h));
        // Decision 5: Android users who already have a reminder time see the setup step once.
        // A-120: never while Today is still loading its first screen.
        // NB-4: the Android setup screen goes first (it lists Notifications too); the blocked sheet
        // is checked only when it did not open (docs/specs/notifications-blocked.md).
        setTimeout(() => {
          firstShownRef.current.p.then(() => {
            if (!navigation.isFocused()) return; // never pull the user off another screen (ship-check)
            maybeOpenSetupForExisting(navigation, h.activeWithTime).then((opened) => { if (!opened) checkNotifBlocked(h); }).catch(() => {});
          });
        }, 600);
      })
      .catch(() => {});
  }, []);
  useFocusEffect(readReminders);
  // …and again when a reminder resync finishes (the first open of a build reads before it).
  useEffect(() => addNotificationsSyncedListener(readReminders), [readReminders]);
  // Next 5 days: the day + time column is as wide as its widest date in this language.
  const [upColW, onUpColLayout] = useColumnWidth(88, language);
  const s = useMemo(() => makeStyles(colors), [colors]);
  const titleFit = useTitleFit(t('tab_today')); // AS-22: the title goes under the corner when a word cannot fit
  // S-26 book layout (docs/specs/book-layout.md): on an unfolded foldable Today is the left
  // page and the Dose log, or the dose the user tapped, the right page (BK-3). One column
  // (book false) renders exactly as before (BK-2).
  const book = useBook();
  const { sel: bookSel, params: bookParams, select: bookSelect } = useBookSelection('Today', 'log');
  useFoldPush('Today'); // BK-10: an opened Dose log becomes the pushed Log screen on fold
  const { width: winW, height: winH } = useWindowSize();
  const promptGap = useSheetGap(16); // the prompt clears the system bottom bar
  const panes = usePaneWidths(); // BK-9: the pages around the hinge
  const [protocols, setProtocols] = useState([]);
  // Insulin diary: the active insulin rows, kept OUT of protocols (rings, cards, streaks, early dose, alerts).
  const [insulins, setInsulins] = useState([]);
  const [glucoseUnit, setGlucoseUnit] = useState(null); // DI-37: null until the person chooses it
  // True once the unit was read from storage: a null before that is "not loaded yet", not "never chosen" (WG-21 cold start).
  const [vials, setVials] = useState({}); // keyed by protocol_id
  const [takenCounts, setTakenCounts] = useState({}); // { protocol_id: count } — outcome 'Taken' only
  const [skippedCounts, setSkippedCounts] = useState({}); // { protocol_id: count } — outcome 'Skipped' only
  // A-78: today's rows (any outcome) — the dose card names its slots from them (cardPlan).
  const [todayRows, setTodayRows] = useState([]);
  const [loading, setLoading] = useState(true);
  // Review fix: no empty state before the first pull had its say (new phone, fresh sign-in).
  const [listedEpoch, setListedEpoch] = useState(-1); // gate epoch at the start of the last finished list read
  const firstPullSettled = useFirstPullSettled({ listedEpoch, reload: () => fetchProtocols() });
  const [userName, setUserName] = useState('');
  const [streak, setStreak] = useState(0);
  const [weekDots, setWeekDots] = useState([]);
  const [streakDoseDays, setStreakDoseDays] = useState(false); // DV-034: no daily protocol → "dose days"
  const streakProps = { streak, streakDoseDays }; // the tracker line (DV-034: lib/trackerStreak trackerStreakLine)
  // A-120: the alert inputs are read together (lib/todayAlertsLoad) and set in ONE update, so the
  // alerts box is drawn once with all of them. rcNow: where the open reality check stands
  // (lib/realityCheckNow); latestLabDate: the most recent bloodwork report_date; snooze:
  // { alertId: untilTimestamp } — dismissed derived alerts.
  const [alertInputs, setAlertInputs] = useState({ rcNow: null, latestLabDate: null, snooze: {} });
  const rcNow = alertInputs.rcNow;
  const rcStart = rcNow && rcNow.start ? rcNow.start : null; // open reality-check weigh-in → an alert
  const latestLabDate = alertInputs.latestLabDate;
  const alertSnooze = alertInputs.snooze;
  // A-120 (founder 2026-10-15, Fold7 cold start): never a false empty state, never a list that
  // jumps; later updates (sync, data_changed, a dose written) update in place.
  // A-135 (founder 2026-10-17, picture a135-today-skeleton, "aprovo, pulso ligado"): Today opens at
  // once with its skeleton — each block is a placeholder as tall as the room it took last time (the
  // mould, lib/todayLayoutStore), and fills in place when ITS first reads are done (reads, below;
  // lib/todaySkeleton sectionsReady). firstLoaded (every read done, or the 4 s cap) ends them all.
  const [firstLoaded, setFirstLoaded] = useState(false);
  const firstLoadedRef = useRef(false);
  const [reads, setReads] = useState({});
  const markRead = (task, key) => Promise.resolve(task).finally(() => {
    if (!firstLoadedRef.current) setReads((r) => (r[key] ? r : { ...r, [key]: true }));
  });
  const ready = sectionsReady(reads, firstLoaded);
  // The mould: the opening's (read at the app start) until this user is known; another user's or
  // none → the default shape set. Only heights and counts, never data (lib/todaySkeleton).
  const [mould, setMould] = useState(() => cachedTodayLayout(null, book ? 'book' : 'single'));
  const plan = useMemo(() => skeletonPlan(mould), [mould]);
  const uidRef = useRef(null);
  const measureRef = useRef({ heights: {}, cards: {} });
  const presentRef = useRef({});
  const doseIdsRef = useRef([]);
  const saveTRef = useRef(null);
  const heroReadyRef = useRef(null);
  if (!heroReadyRef.current) heroReadyRef.current = deferred();
  useEffect(() => { if (firstLoaded) firstShownRef.current.resolve(); }, [firstLoaded]);
  // A-135: the mould belongs to this user (another user's, or none, gives the default shapes); read
  // here too when Today opens without the app's opening (a sign-in).
  useEffect(() => {
    let alive = true;
    Promise.all([getCachedUser().catch(() => null), loadTodayLayout()]).then(([user]) => {
      if (!alive) return;
      uidRef.current = user?.id || null;
      if (firstLoadedRef.current || !uidRef.current) return;
      const mine = cachedTodayLayout(uidRef.current, bookRef.current ? 'book' : 'single');
      setMould((cur) => (JSON.stringify(cur) === JSON.stringify(mine) ? cur : mine));
    });
    return () => { alive = false; if (saveTRef.current) clearTimeout(saveTRef.current); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (firstLoaded) scheduleMould(); }, [firstLoaded]); // eslint-disable-line react-hooks/exhaustive-deps
  // What Today drew, measured: each block's room (onBlock) and each dose card (renderDoseCard). Saved
  // a moment after the layout settles, and only once the first screen is complete.
  // own: the block's own style when onLayout sits on it (its bottom margin is part of its room).
  const onBlock = (key, own) => (e) => { measureRef.current.heights[key] = e.nativeEvent.layout.height + ((own && StyleSheet.flatten(own).marginBottom) || 0); scheduleMould(); };
  const cardHeights = () => doseIdsRef.current.map((id) => measureRef.current.cards[id]).filter((h) => Number.isFinite(h));
  function scheduleMould() {
    if (saveTRef.current) clearTimeout(saveTRef.current);
    saveTRef.current = setTimeout(saveMould, 700);
  }
  function saveMould() {
    const uid = uidRef.current;
    if (!firstLoadedRef.current || !uid) return;
    const book = bookRef.current;
    const lay = layoutFromMeasure({ present: presentRef.current, heights: measureRef.current.heights, cards: cardHeights() });
    saveTodayLayout(uid, book ? 'book' : 'single', lay);
  }
  const actionInProgressRef = useRef(false); // ref, not state — must block synchronously on double-tap
  const pendingFxRef = useRef(new Set()); // deferred follow-ups of recent takes (see markTaken)
  // Site questions wait their turn (S-25): one picker at a time, and never together with
  // another modal (vial prompt, "still going?") — iOS shows one modal at a time.
  const siteQueueRef = useRef([]);
  const bodyMapOpenRef = useRef(false);
  // A-163: the team message sheet is up (Today's own popups wait for it, and it waits for them).
  const teamSheetOpenRef = useRef(false);
  const doseFocusOpenRef = useRef(false); // a reminder tap's dose is still open on Today (A-44)
  const openQuestionRef = useRef(null); // key of the site question on screen (S-25)
  const vialPromptOpenRef = useRef(false); // one modal at a time: questions wait for the vial prompt
  const vialPromptPendingRef = useRef(false); // set synchronously by markTaken when the vial prompt will show
  const vialTimerRef = useRef(null); // the delayed open of the vial prompt (cancelled when it closes)
  const inactivePromptOpenRef = useRef(false); // the "still going?" prompt is up
  // UP-20 (option B, 2026-11-03/04): the unrecorded-period queue — last of Today's popups, once a day.
  const unrecHostRef = useRef(null);
  const unrecOpenRef = useRef(false);
  const unrecBusyRef = useRef(false);
  const stillGoingWaitRef = useRef(false); // A-122: a check is waiting for the first sync
  const courseAskRef = useRef(false); // A-121 SG-17: a dose was logged — ask once its Undo bar has gone
  const focusedRef = useRef(false); // questions open only on Today, never over another tab
  // DV-148: while Today is in front it re-renders every minute, so a card's Due tag and an alert's
  // snooze end follow the clock (they read the time at render).
  const isFocused = useIsFocused();
  useClock({ everyMinute: true, enabled: isFocused });
  const undoneIdsRef = useRef(new Set()); // log ids already undone (never undo twice, never write a site on them)
  const takeNoticeT = useRef(null);
  const focusNoticeT = useRef(null); // DV-036: the "already logged" toast's timer
  const [takeReset, setTakeReset] = useState({}); // per protocol: bumps to re-mount a TakeButton whose dose did not save
  const resetTake = (protocolId) => setTakeReset(prev => ({ ...prev, [protocolId]: (prev[protocolId] || 0) + 1 }));
  const [undoData, setUndoData] = useState(null);
  // A-40: yesterday's un-logged slots, shown until slot + 12 h (lib/pendingYesterday).
  const [pendingYest, setPendingYest] = useState([]);
  const [snoozeOpen, setSnoozeOpen] = useState(null); // alert id whose "remind me" strip is open // { logId, protocolId, vialId, prevDosesTaken, timer }
  const [protocolStreaks, setProtocolStreaks] = useState({}); // { protocol_id: number }
  // Today v2.1: the tracker's rings (lib/adherenceRings), today's taken doses (the Taken
  // line) and the folded Tomorrow / Next 5 days rows.
  const [rings, setRings] = useState({ today: null, week: { taken: 0, due: 0 }, month: { taken: 0, due: 0 } });
  const [todayTaken, setTodayTaken] = useState([]);
  const [takenOpen, setTakenOpen] = useState(false);
  const [fold, setFold] = useState({ tom: false, n5: false });
  // App search landings (AS-8): 'alerts' = the top, 'pending' and 'doses' scroll to their block,
  // 'upcoming' unfolds Amanhã / Próximos 5 dias and scrolls there. Only scrolls and unfolds.
  const leftScrollRef = useRef(null);
  const blockY = useRef({});
  const [searchLand, setSearchLand] = useState(null);
  const onBlockY = (key) => (e) => { blockY.current[key] = e.nativeEvent.layout.y; if (searchLand && searchLand.target === key) setSearchLand({ ...searchLand }); };
  useEffect(() => {
    const sp = route.params?.search;
    if (!sp || !['alerts', 'pending', 'doses', 'upcoming'].includes(sp.target)) return;
    navigation.setParams({ search: undefined });
    if (sp.target === 'upcoming') setFold({ tom: true, n5: true });
    setSearchLand({ target: sp.target, n: sp.n });
  }, [route.params?.search]); // eslint-disable-line react-hooks/exhaustive-deps
  // FT-5 (Fold open): Pendente de ontem, Doses and Próximos live on the right page; Alertas opens the
  // left page (the Dose log with Today's title, alerts and rings) from the top.
  const rightScrollRef = useRef(null);
  // The embedded Dose log scrolls on request: 'top' (Alertas) or 'log' (the streak row: the log's title).
  const [logScroll, setLogScroll] = useState(null);
  // Founder 2026-12-12: the Today tab tapped again returns to its start (the Fold's right page goes back to
  // the Dose log), then scrolls to the top (lib/tabReset).
  useTabReset('Today', {
    isAtStart: () => !book || bookSel === 'log',
    toStart: () => bookSelect('log'),
    scrollTop: () => {
      if (leftScrollRef.current) leftScrollRef.current.scrollTo({ y: 0, animated: true });
      if (rightScrollRef.current) rightScrollRef.current.scrollTo({ y: 0, animated: true });
      if (book) setLogScroll({ to: 'top', n: Date.now() });
    },
  });
  // DO-17: a "Doses concluídas" row tapped on the open Fold — the left page's Dose log opens its sheet.
  const [logOpen, setLogOpen] = useState(null);
  useEffect(() => {
    if (!searchLand) return;
    if (book && searchLand.target === 'alerts') { bookSelect('log'); setLogScroll({ to: 'top', n: Date.now() }); setSearchLand(null); return; }
    const ref = book ? rightScrollRef : leftScrollRef;
    if (!ref.current) return;
    const y = searchLand.target === 'alerts' ? 0 : blockY.current[searchLand.target];
    if (y == null) return;
    // On the Fold the right page was hidden under the search a moment ago: scroll once it shows.
    const go = () => { if (ref.current) ref.current.scrollTo({ y: Math.max(0, y - 8), animated: true }); };
    if (book) setTimeout(go, 60); else go();
    setSearchLand(null);
  }, [searchLand]); // eslint-disable-line react-hooks/exhaustive-deps

  // Vial continuation state
  const [showVialPrompt, setShowVialPrompt] = useState(false);
  // A-132: 'finished' = after the last dose of a vial (words unchanged); 'new' = "+ Add vial" /
  // "+ New vial" / the book page's "New vial" ("New vial", Cancel / Start new). The window:
  // screens/components/NewVialPrompt.js.
  const [vialPromptMode, setVialPromptMode] = useState('new');
  const [continuationProtocol, setContinuationProtocol] = useState(null);
  // Inactivity nudge: a protocol with no doses logged for a while → "still going?"
  const [inactiveProtocol, setInactiveProtocol] = useState(null);
  const [showInactivePrompt, setShowInactivePrompt] = useState(false);
  // A-121: which question the box asks ('still_going' | 'course_end'), its step ('ask' | 'date':
  // "Até quando?" in the same box) and the day the end-date wheel shows ('YYYY-MM-DD').
  const [inactiveKind, setInactiveKind] = useState('still_going');
  const [inactiveStep, setInactiveStep] = useState('ask');
  const [endPick, setEndPick] = useState(null);

  // Body map (injection site picker) state
  const [bodyMapVisible, setBodyMapVisible] = useState(false);
  const [bodyMapTarget, setBodyMapTarget] = useState(null); // { q, protocolId, recentLogs, initialStored, mode: 'ask' }
  const [skipAsk, setSkipAsk] = useState(null); // the "Skip dose?" sheet: { name, onSkip } (part 14)
  const skipSheetOpenRef = useRef(false);
  // DoseTrace sheets instead of native alerts (M4). `todaySheet`: errors and the "yesterday or
  // today?" question, on the screen; it counts as one of Today's popups (one at a time).
  // `vialSheet` is presented from inside the vial prompt, `siteSheet` from inside the site
  // picker (a popup opened from a popup is rendered inside it, M1).
  const [todaySheet, setTodaySheet] = useState(null);
  const todaySheetOpenRef = useRef(false);
  const [vialSheet, setVialSheet] = useState(null);
  const [siteSheet, setSiteSheet] = useState(null);
  const okButton = () => [{ label: t('ok'), kind: 'primary' }];
  function showTodaySheet(config, delayMs = 0) {
    todaySheetOpenRef.current = true;
    if (delayMs) setTimeout(() => setTodaySheet(config), delayMs); else setTodaySheet(config);
  }
  function closeTodaySheet() {
    setTodaySheet(null);
    todaySheetOpenRef.current = false;
    setTimeout(openNextQuestion, 450); // a site question that waited opens
  }
  // DV-233: every Today error is a failed save — the triangle and "Couldn't save" (lib/errorSheet).
  const todayError = (body, delayMs) => showTodaySheet(errorSheet(t, 'save', body, { buttons: okButton() }), delayMs);
  const [takeNotice, setTakeNotice] = useState(false); // "Not marked as taken" after Cancel / a confirmed back (S-25)
  const [focusNotice, setFocusNotice] = useState(null); // DV-036: "This dose of {name} was already logged at {time}."

  // S-26 book layout (BK-16, BK-19, BK-20): the rows the dose page reads (yesterday + today),
  // a revision the embedded Dose log refreshes on, the undo record of every dose Today wrote
  // this session (Undo on the dose page reuses applyUndo with it), and the embedded Log's
  // site editor in Today's one-popup-at-a-time queue. All idle in one column (BK-2).
  const bookRef = useRef(book); bookRef.current = book;
  const [pageLogs, setPageLogs] = useState([]);
  const [dataRev, setDataRev] = useState(0);
  const [, setPageTick] = useState(0);
  const [, setNoteTick] = useState(0); // A-115: a note draft typed on the right page re-renders it
  const pageLift = useKeyboardLift(); // A-136 (9): the right page's note above the keyboard
  const logPopupOpenRef = useRef(false); // the embedded Dose log's site editor is open
  const logPopupWaiterRef = useRef(null); // the embedded Log's editor, waiting for Today's popup
  const vialDeferredRef = useRef(false); // the vial prompt waits for the embedded Log's editor
  // A-141 (5): [{ protocol, logId }] — the vial prompts wait for the take's Undo bar; a queue, so two
  // vials finishing inside one Undo window each get their prompt (test build 3 council item 5).
  const pendingVialsRef = useRef([]);
  const vialPromptShownRef = useRef(false); // a vial prompt is on screen (the next one waits for it)
  const undoDataRef = useRef(null); // the Undo bar's record, for callbacks that outlive a render

  // Last-site recall chip per protocol — pure recall, NOT a recommendation.
  // Shape: { [protocolId]: { stored: '{"type":"subq","sites":["abdomen_lr"]}', daysAgo: 3 } } (named when drawn)
  const [lastSiteByProtocol, setLastSiteByProtocol] = useState({});

  // The Undo bar's time runs only while nothing covers it: a pop-up in front (vial finished,
  // site picker, still-going, Skip dose?) pauses it, and closing the pop-up gives the bar its
  // full time again. A new take replaces the bar and restarts the time.
  const popupOpen = showVialPrompt || bodyMapVisible || showInactivePrompt || !!skipAsk;
  useEffect(() => {
    if (!undoBarRuns({ hasUndo: !!undoData, popupOpen })) return undefined;
    const t = setTimeout(() => setUndoData(null), TOAST_MS);
    return () => clearTimeout(t);
  }, [undoData, popupOpen]);
  // A-141 (5): a vial prompt waiting behind the Undo bar opens once the bar has closed.
  useEffect(() => { undoDataRef.current = undoData; }, [undoData]);
  useEffect(() => { if (!undoData) releasePendingVial(); }, [undoData]);
  // DV-038: a vial finished in another screen (the Dose log's Missed → Complete) joins this queue, so the
  // "All doses logged" prompt has one owner (lib/vialPromptRequests).
  const vialRequestRef = useRef(null);
  vialRequestRef.current = ({ protocol, logId }) => {
    queueVialPrompt(protocol, logId);
    if (!undoDataRef.current) releasePendingVial();
  };
  useEffect(() => onVialPromptRequest((item) => vialRequestRef.current(item)), []);
  // A-121 SG-17: the course-end question right after the cycle's last dose (oral too), once the take's
  // Undo bar has closed (an undone dose is then no longer there to count).
  useEffect(() => { if (!undoData) askCourseEndAfterLog(); }, [undoData]);

  useFocusEffect(
    useCallback(() => {
      // Fetch display name
      getCachedUser().then(user => {
        const name = getNickname(profileUser(user)); // DV-114 Gate B 2: a name kept on this phone counts (lib/profileName, AR-18)
        if (name) {
          setUserName(name.split(/\s+/)[0]); // first name only
        }
      }).catch(() => {});
      cleanupOldDeletedProtocols();
      checkOrphans();
      // Record any dose that went 12h+ unlogged as Missed (prior days only), then
      // refresh streaks/adherence so they reflect it. Best-effort, never blocks.
      scanMissedDoses().then((n) => {
        if (n > 0) { requestSync(); fetchStreakData(); fetchProtocolStreaks(); }
      }).catch(() => {});
      // A-120: every read that fills the first screen; the first focus shows the content when all
      // of them have finished (the food card says so through onReady).
      // A-135: each read also marks its own part done, so its block fills in as soon as it can.
      const firstReads = [
        markRead(fetchProtocols(), 'protocols'),
        markRead(fetchTodayLogs(), 'todayLogs'),
        markRead(fetchPendingYesterday(), 'pending'),
        markRead(fetchStreakData(), 'streak'),
        markRead(fetchProtocolStreaks(), 'pStreaks'),
        markRead(fetchLastSites(), 'sites'),
        markRead(fetchAlerts(), 'alerts'),
        markRead(heroReadyRef.current.p, 'food'),
      ];
      if (!firstLoadedRef.current) whenAllSettled(firstReads).then(() => { firstLoadedRef.current = true; setFirstLoaded(true); });
      focusedRef.current = true;
      if (!undoDataRef.current) releasePendingVial(); // A-141 (5): a vial prompt that waited while Today was away
      checkStillGoingWhenSynced();
      askKeptQuestions();
      playRingIntro(); // the ring fills from zero each time Today opens
      return () => {
        // Leaving Today mid-animation: land the count now. Queued site questions stay
        // kept on the device and are asked again when Today opens (never over another tab).
        focusedRef.current = false;
        for (const fx of pendingFxRef.current) {
          if (fx.undone) continue;
          if (!fx.applied) { clearTimeout(fx.applyT); fx.flush(); }
        }
        pendingFxRef.current.clear();
        siteQueueRef.current = [];
        logPopupWaiterRef.current = null; // the embedded Log is gone with Today
        pendingSheetsRef.current.clear(); // a glucose / insulin request that waited must not open later, on its own
      };
    }, [])
  );
  // Frozen app after a takeover (__tests__/sheetQueue): the app's one queue of windows (lib/sheetPresence) already never
  // shows two at once; Today's questions also do not even START while a root sheet (the takeover notice, a device sheet)
  // is requested, on screen or leaving, or a device answer is in flight (todayPopupBusy), and ask again, once, when the
  // queue reports the root sheet gone (its native dismissal has ended: no timer).
  const openNextRef = useRef(null);
  useEffect(() => onRootSheetsGone(() => openNextRef.current && openNextRef.current()), []);

  // F6 (Today v2.1): a new local day re-dates Today — on return to the foreground (any layout)
  // and at midnight while it is open: the date, doses, Pending from yesterday, the Missed scan
  // and the tracker are read again for the new day.
  const shownDayRef = useRef(dayKeyAt(Date.now()));
  const [, setDayTick] = useState(0);
  // A-121 SG-27: back from the background (also days later) or past midnight on Today: re-date, then
  // the protocol question (it waits for the foreground sync through the first-sync gate).
  function onTodayForeground() {
    refreshIfNewDay();
    checkStillGoingWhenSynced();
    // RC-6 / NB-2: notifications turned on or off in the phone's Settings → the alert card and the
    // blocked sheet follow at once (the App.js resync is throttled to once a minute; sim pass 2026-10-31).
    readReminders();
  }
  function refreshIfNewDay() {
    if (dayKeyAt(Date.now()) === shownDayRef.current) return;
    shownDayRef.current = dayKeyAt(Date.now());
    setDayTick((n) => n + 1);
    scanMissedDoses().then((n) => { if (n > 0) { requestSync(); fetchStreakData(); fetchProtocolStreaks(); } }).catch(() => {});
    fetchProtocols();
    fetchTodayLogs();
    fetchPendingYesterday();
    fetchStreakData();
    fetchProtocolStreaks();
    fetchAlerts();
  }
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active' && focusedRef.current) onTodayForeground();
    });
    let timer = null;
    const tick = () => { if (focusedRef.current) onTodayForeground(); timer = setTimeout(tick, msUntilNextLocalMidnight(Date.now()) + 1000); };
    timer = setTimeout(tick, msUntilNextLocalMidnight(Date.now()) + 1000);
    return () => { sub.remove(); if (timer) clearTimeout(timer); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // A-46 extension: offline with changes waiting to be pushed → an entry in the alerts box.
  // Re-checked on connectivity changes, sync results and every save; the reconnect sync
  // (lib/sync) clears it once nothing is pending.
  const [offlinePending, setOfflinePending] = useState(false);
  function refreshOffline() {
    let pending = 0;
    try { pending = unsyncedCount(getDB(), getLocalDataUserId(), UNSENT_TABLES, getUnsentChanges); } catch { pending = 0; }
    setOfflinePending(offlinePendingAlert({ online: isOnlineNow(), pendingCount: pending }));
  }
  useEffect(() => {
    refreshOffline();
    return addSyncListener((e) => {
      if (e.type === 'connectivity' || e.type === 'sync_complete' || e.type === 'sync_error' || e.type === 'data_changed') refreshOffline();
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // A question saved by the notification Taken button while the app is open (S-25).
  useEffect(() => onQuestionsChanged(() => { if (focusedRef.current) askKeptQuestions(); }), []);

  // Refresh when a cloud import/sync finishes — after logging in on a new device
  // the import runs in the background, so the first focus-fetch can hit an empty
  // local DB. Re-fetch on completion instead of requiring a manual tab switch.
  // 'data_changed' fires the instant a protocol is saved (even offline), so a
  // reminder-time edit reflects here immediately without a tab switch.
  useEffect(() => {
    const unsub = addSyncListener((e) => {
      if (e.type === 'import_complete' || e.type === 'sync_complete' || e.type === 'data_changed' || (e.type === 'pull_table' && TODAY_PULL_TABLES.has(e.table))) {
        fetchProtocols();
        fetchTodayLogs();
        fetchPendingYesterday();
        fetchStreakData();
        fetchProtocolStreaks();
        fetchLastSites();
        fetchAlerts();
      }
    });
    return unsub;
  }, []);

  // BK-16 / BK-19 (book layout only): the dose page reads yesterday's and today's rows. Load
  // them when the window becomes two pages, and again when the app returns to the
  // foreground (a notification action or another device may have logged a dose meanwhile).
  useEffect(() => { if (book) fetchPageLogs(); }, [book]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active' || !bookRef.current || !focusedRef.current) return;
      fetchProtocols();
      fetchTodayLogs();
      fetchPendingYesterday();
    });
    return () => sub.remove();
  }, []);
  // An open dose page follows the clock: 20:00 turns from upcoming to due while it is shown.
  const dosePageOpen = book && typeof bookSel === 'string' && bookSel.startsWith('dose:');
  useEffect(() => {
    if (!dosePageOpen) return undefined;
    const id = setInterval(() => setPageTick((n) => n + 1), 60000);
    return () => clearInterval(id);
  }, [dosePageOpen]);

  // Yesterday's and today's rows of every protocol, for the dose page (book layout only).
  async function fetchPageLogs() {
    if (!bookRef.current) return;
    try {
      const user = await getCachedUser();
      if (!user) return;
      const since = new Date();
      since.setHours(0, 0, 0, 0);
      since.setDate(since.getDate() - 1);
      setPageLogs(getLogsSince(user.id, since.toISOString()) || []);
      setDataRev((n) => n + 1);
    } catch { /* keep the last rows */ }
  }

  // A dose Today just wrote gets its own Undo on the dose page (BK-16). A-78: a skipped row logged,
  // undone and logged again is the same row id — its new write is no longer marked undone.
  function keepUndo(record) {
    if (record && record.logId != null) {
      undoneIdsRef.current.delete(record.logId);
    }
  }

  // Load the open reality-check weigh-in (if any) — surfaced as a Today alert.
  // Founder 2026-10-09: the reality-check alert follows the check's real state (weighed in, food
  // missing, ready). A-120: the check, the latest bloodwork date and the snooze map are read at the
  // same time and committed together.
  async function fetchAlerts() {
    const { now, latestLabDate, snooze } = await loadAlertInputs({
      readCheckNow: () => readCheckNow(),
      getUser: getCachedUser,
      getBiomarkers,
      readSnooze: () => AsyncStorage.getItem(ALERT_SNOOZE_KEY),
    });
    setAlertInputs({ rcNow: now, latestLabDate, snooze });
  }

  // Snooze an alert (Today redesign part 2, prototype strip): "Tomorrow" or "In 3 days",
  // both until 09:00 that day (lib/todayFormat.js snoozeUntil).
  async function snoozeAlert(id, kind) {
    const until = snoozeUntil(kind, Date.now());
    setSnoozeOpen(null);
    const next = { ...alertSnooze, [id]: until };
    setAlertInputs((prev) => ({ ...prev, snooze: { ...prev.snooze, [id]: until } }));
    try { await AsyncStorage.setItem(ALERT_SNOOZE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  }

  // Inactivity nudge: if an active protocol hasn't had a dose logged for a while
  // (max of 7 days or 3× its interval), gently ask whether it's finished — so
  // reminders don't nag forever for an abandoned/completed protocol. Never
  // blocks; snoozed per-protocol so it doesn't re-ask on every app open.
  // A-122: the check waits for the session's first sync result (lib/stillGoingGate) and for Today's
  // first screen (A-120), then reads the logs at that moment. One wait at a time; on Today only.
  function checkStillGoingWhenSynced() {
    if (stillGoingWaitRef.current) return;
    stillGoingWaitRef.current = true;
    Promise.all([firstSyncGate.whenOpen(), firstShownRef.current.p]).then(() => {
      stillGoingWaitRef.current = false;
      if (focusedRef.current) checkTreatmentStillActive();
    });
  }

  // A-121 / A-148: the protocol questions of Today, one at a time (SG-22 / SG-29): "Ciclo concluído —
  // encerrar {name}?" on and after a planned end (or a legacy total's last day), once that day's
  // doses are answered (SG-17), else "Still going?" (lib/protocolEnd nextTodayQuestion; the planned
  // end is read only by lib/schedule courseState). Never over another of Today's popups; each answer
  // asks again (openNextQuestion → checkStillGoingWhenSynced), so a second protocol comes next.
  async function checkTreatmentStillActive() {
    if (inactivePromptOpenRef.current) return; // one modal at a time: already asking
    try {
      const user = await getCachedUser();
      if (!user) return;
      let protocols = getActiveProtocols(user.id) || [];
      // Review #3 (UP-8): an account with only ended protocols still gets the unrecorded-period question.
      if (protocols.length === 0) { askUnrecordedToday(); return; }
      // A-148: an answer an older version kept on this phone only (wiped on sign-out, keyed by the
      // local id) moves once to the protocol's synced still_going_at.
      let moved = false;
      for (const p of protocols) {
        const key = `dosetrace_tx_check_${p.id}`;
        let kept = null;
        try { kept = await AsyncStorage.getItem(key); } catch { kept = null; }
        if (!kept) continue;
        if (Number.isFinite(Date.parse(kept)) && markProtocolStillGoing(p.id, kept)) moved = true;
        AsyncStorage.removeItem(key).catch(() => {});
      }
      if (moved) { protocols = getActiveProtocols(user.id) || []; requestSync(); }
      const since = new Date();
      since.setDate(since.getDate() - 90);
      const logs = getLogsSince(user.id, since.toISOString()) || [];
      const q = nextTodayQuestion(protocols, logs, new Date());
      // UP-8 / UP-20: "Ainda está usando?" comes first; with no protocol question left, the unrecorded period.
      if (!q) { askUnrecordedToday(); return; }
      // One modal at a time: a site question goes first; this prompt comes after it (openNextQuestion).
      // BK-20: nor over the embedded Dose log's site editor; DV-202: nor over any other Today popup.
      if (bodyMapOpenRef.current || siteQueueRef.current.length || logPopupOpenRef.current
        || vialPromptOpenRef.current || skipSheetOpenRef.current || todaySheetOpenRef.current || unrecOpenRef.current || insulinPopupRef.current) return;
      if (rootSheetBlocking()) return; // a root sheet (takeover notice, device sheet) is pending: the retry comes when it is gone
      if (teamSheetOpenRef.current) return; // A-163: nor over the team message sheet (asked on a later open)
      if (inactivePromptOpenRef.current) return;
      inactivePromptOpenRef.current = true;
      setInactiveProtocol(q.p);
      setInactiveKind(q.kind);
      setInactiveStep('ask');
      setShowInactivePrompt(true);
    } catch { /* ignore */ }
  }

  // UP-20 / UP-21 (founder option B, 2026-11-03; answers 2026-11-04): "De … a … há N doses sem registro. Você
  // tomou?" — at most once a local day, only with Today in front, after the successful pull (the queue is empty
  // before it, UP-6) and after every other Today popup (site question, vial prompt, "Ainda está usando?", team
  // message, notifications sheet, update notice); never while a dose from a reminder is open or its Undo bar
  // shows. Three "Agora não" in a row → Today stops asking (the Dose log card and the lab trigger still ask);
  // a later absence starts again. The once-a-day state is a per-phone convenience (AsyncStorage).
  const unrecKey = (uid) => `dosetrace_unrec_today:${uid}`;
  const unrecBlocked = () => !focusedRef.current || todayPopupBusy() || siteQueueRef.current.length > 0 || logPopupOpenRef.current
    || vialPromptPendingRef.current || pendingVialsRef.current.length > 0 || doseFocusOpenRef.current || !!undoDataRef.current || unrecOpenRef.current;
  async function askUnrecordedToday() {
    if (unrecBusyRef.current || unrecBlocked()) return;
    unrecBusyRef.current = true;
    try {
      const user = await getCachedUser();
      if (!user) return;
      let st = null;
      try { st = JSON.parse((await AsyncStorage.getItem(unrecKey(user.id))) || 'null'); } catch { st = null; }
      const dayKey = localISO(new Date());
      // Review #2: asked today, or already read today without asking (after three "Agora não" only a later
      // absence asks again — checked at most once a day): nothing to read, no 365-day computation.
      if (st && (st.day === dayKey || st.checked === dayKey)) return;
      const { asks } = await unrecordedQueue();
      if (!asks.length || unrecBlocked()) return;
      const newestMs = Math.max(...asks.map((a) => a.entries[a.entries.length - 1].slotMs));
      if (!todayMayAsk(st, { dayKey, newestMs })) {
        try { await AsyncStorage.setItem(unrecKey(user.id), JSON.stringify({ ...(st || {}), checked: dayKey })); } catch { /* per-phone convenience */ }
        return;
      }
      // marked as seen when the sheet APPEARS (its onShow), not now: in the window queue a request can wait and never show
      if (!unrecHostRef.current || !unrecHostRef.current.open(asks, null, () => noteUnrecorded((cur) => afterShown(cur, { dayKey, newestMs })))) return;
    } catch { /* never blocks Today */ } finally {
      unrecBusyRef.current = false;
    }
  }
  async function noteUnrecorded(step) {
    try {
      const user = await getCachedUser();
      if (!user) return;
      const st = JSON.parse((await AsyncStorage.getItem(unrecKey(user.id))) || 'null');
      await AsyncStorage.setItem(unrecKey(user.id), JSON.stringify(step(st)));
    } catch { /* per-phone convenience */ }
  }
  function onUnrecordedOpen(open) {
    unrecOpenRef.current = open;
    if (!open) setTimeout(openNextQuestion, 450); // a popup that waited (the vial prompt of an answer)
  }

  // A-121 SG-17: once per logged dose, after its Undo bar has gone.
  function askCourseEndAfterLog() {
    if (!courseAskRef.current) return;
    courseAskRef.current = false;
    setTimeout(checkStillGoingWhenSynced, 450);
  }

  // The box closes after an answer; the data changed (fetch + sync) and the next question — a site
  // question that waited, else the next protocol (SG-29) — opens once this one has faded out.
  function closeProtocolQuestion() {
    setShowInactivePrompt(false);
    setInactiveProtocol(null);
    setInactiveStep('ask');
    inactivePromptOpenRef.current = false;
    fetchProtocols();
    requestSync();
    setTimeout(openNextQuestion, 450);
  }

  // "Sim, terminou".
  async function endInactiveProtocol() {
    const p = inactiveProtocol;
    if (!p) return;
    // A-83: ENDED, never deleted — its doses stay in the Dose log, the report, adherence and the
    // curve's past; it is never purged (lib/protocolEnd). Restart lives on the Protocols list.
    // A-86: dated at the last Taken dose (the prompt comes 7+ days after it), never the tap.
    endProtocolAtLastDose(p.id);
    deactivateVialsByProtocol(p.id);
    cancelDoseReminder(p.id).catch(() => {});
    syncAllNotifications().catch(() => {}); // re-plan the set, like every other End (review 2026-10-31)
    AsyncStorage.removeItem(`dosetrace_tx_check_${p.id}`).catch(() => {});
    closeProtocolQuestion();
  }

  // "Continua": A-148 — kept on the protocol and synced (still_going_at), so a sign-in or another
  // phone never asks again before max(7, 3 × interval) days.
  async function snoozeInactiveProtocol() {
    const p = inactiveProtocol;
    if (p) markProtocolStillGoing(p.id, new Date().toISOString());
    requestSync();
    closeProtocolQuestion();
  }

  // "Continua até uma data…" → "Até quando?" in the same box (SG-2), the wheel on its opening day.
  function openUntilDate() {
    const p = inactiveProtocol;
    if (!p) return;
    setEndPick(endDateRange(p, new Date()).openKey);
    setInactiveStep('date');
  }
  // "Salvar data de fim": saved only from the first valid day on (the wheel cannot show an earlier one).
  function saveUntilDate() {
    const p = inactiveProtocol;
    if (!p || !endPick) return;
    if (!setProtocolPlannedEnd(p.id, endPick)) return;
    closeProtocolQuestion();
  }

  // "Encerrar" (SG-16): the one End (lib/endProtocolFlow) — Ended, dated by the course rules
  // (DL-99 / DL-110), vials off; every reminder of it cancelled and the delivered banners cleared.
  function endCourse() {
    const p = inactiveProtocol;
    if (!p) return;
    endProtocolFully(p.id);
    closeProtocolQuestion();
  }
  // "Continuar": the end date (and a legacy total) go, the span restarts (DL-113); a cleared total
  // brings its reminders back.
  function continueCourse() {
    const p = inactiveProtocol;
    if (!p) return;
    continueProtocolCourse(p.id);
    const fresh = getProtocolById(p.id);
    // Gate B F4: through the one full re-plan (dose budget with the vials, the lock, the 64 guard).
    if (fresh) afterProtocolChange({ saved: fresh }).catch(() => {});
    closeProtocolQuestion();
  }
  // The course-end text: the approved one on the end date; the date itself when asked later or for a
  // legacy total (DL-116: the app language's date format).
  function courseEndBody(p) {
    const cs = courseState(p, new Date());
    const date = cs.endKey ? formatDate(cs.endKey, language, 'dayMonthYear') : '';
    if (cs.kind === 'total') return fillDate(t('today_course_end_body_total'), date);
    if (cs.after) return fillDate(t('today_course_end_body_late'), date);
    return t('today_course_end_body');
  }


  // Build last-site recall map: most recent log with an injection_site, per protocol.
  // Used by DoseCard to show "Last: Abdomen · 3d ago". This is a recall of the
  // user's own log, not a recommendation tied to any drug or protocol.
  async function fetchLastSites() {
    try {
      const user = await getCachedUser();
      if (!user) return;
      const since = new Date();
      since.setDate(since.getDate() - SITE_HISTORY_DAYS);
      const logs = getLogsSince(user.id, since.toISOString()) || [];
      const newest = {};
      for (const l of logs) {
        if (!l.injection_site) continue;
        const prev = newest[l.protocol_id];
        if (!prev || l.logged_at > prev.logged_at) newest[l.protocol_id] = l;
      }
      const out = {};
      Object.keys(newest).forEach(pid => {
        const l = newest[pid];
        // The stored value is kept and named when the card is drawn, in the language shown then
        // (lastSiteLanguage.test.js): naming it here froze the name in the language of this read.
        if (!hasSavedSite(l.injection_site)) return;
        // DV-135: calendar days (a dose at 23:00 yesterday is "1 day" this morning, never "today").
        const daysAgo = calendarDaysSince(l.logged_at);
        out[pid] = { stored: l.injection_site, daysAgo };
      });
      setLastSiteByProtocol(out);
    } catch { /* ignore */ }
  }

  // Auto-cleanup: hard-delete protocols where deleted_at > 7 days ago
  function cleanupOldDeletedProtocols() {
    getCachedUser().then(user => {
      if (!user) return;
      hardDeleteOldProtocols(user.id);
      requestSync();
    }).catch(() => { /* silently ignore */ });
  }

  // Per-protocol streaks: consecutive days each individual protocol was taken
  async function fetchProtocolStreaks() {
    try {
      const user = await getCachedUser();
      if (!user) return;
      // A year back: a weekly protocol's dose streak keeps counting past 30 days (founder 2026-10-05).
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - STREAK_LOOKBACK_DAYS);
      const activeProtocols = getActiveProtocols(user.id) || [];
      // A-30: only doses logged in the app.
      const logs = loggedOnly(getTakenLogsSince(user.id, thirtyDaysAgo.toISOString()) || [], activeProtocols);
      // Doses taken in a row, never days (founder 2026-10-05: a weekly protocol said "2 days"); the same
      // function as the adherence report (DV-032).
      setProtocolStreaks(reportStreaks(activeProtocols, logs, new Date()));
    } catch { /* ignore */ }
  }

  async function fetchProtocols() {
    const readEpoch = firstSyncGate.settleEpoch();
    const user = await getCachedUser();
    if (!user) { setLoading(false); setListedEpoch((e) => Math.max(e, readEpoch)); return; }

    const data = getActiveProtocols(user.id);
    // DI-22: an insulin never enters Today's dose machinery; it has its own block (insulinEl).
    setProtocols((data || []).filter((p) => !isInsulinProtocol(p)));
    setInsulins((data || []).filter(isInsulinProtocol));
    readGlucoseUnit().then((g) => { setGlucoseUnit(g.unit); setGlucoseUnitReady(true); }).catch(() => { setGlucoseUnitReady(true); });

    // Fetch active vials and key them by protocol_id (newest first so latest vial wins)
    const vialData = getActiveVials(user.id);
    if (vialData) {
      const vialMap = {};
      vialData.forEach(v => { if (!vialMap[v.protocol_id]) vialMap[v.protocol_id] = v; });
      setVials(vialMap);
    }
    setLoading(false);
    setListedEpoch((e) => Math.max(e, readEpoch));
  }

  // A-40 "Pending from yesterday": yesterday's slots with no row of any outcome,
  // matched like the Missed scan, until slot + 12 h. Display only.
  async function fetchPendingYesterday() {
    try {
      const user = await getCachedUser();
      if (!user) { setPendingYest([]); return; }
      const since = new Date();
      since.setHours(0, 0, 0, 0);
      since.setDate(since.getDate() - 2); // A-51: yesterday may lie in another zone
      since.setHours(since.getHours() - 3);
      const logs = getLogsSince(user.id, since.toISOString()) || [];
      // A-51: slots rebuilt in the zone of their own day (the device's zone history); without a
      // zone name, A-49's guard (never a slot from before the last time-zone change).
      let tzSinceMs = null;
      let zoneHistory = null;
      try { ({ tzSinceMs, zoneHistory } = await getMissedWatermark()); } catch { /* best-effort */ }
      // DV-246: never a slot from before this phone knew the current schedule (the Missed scan's floor).
      const scheduleSince = await scheduleSinceNow(user.id);
      setPendingYest(pendingFromYesterday({ protocols: getActiveProtocols(user.id) || [], logs, nowMs: Date.now(), tzSinceMs, zoneHistory, scheduleSince }));
    } catch { setPendingYest([]); }
    fetchPageLogs(); // BK-19: the dose page follows every write and undo (book layout only)
  }

  // slot ({ protocolId, dayKey, ti, slotMs }): the pending slot just answered — its delivered reminder
  // leaves the notification shade (founder's phone 2026-12-01: the banners of done doses stayed).
  function afterPendingWrite(slot) {
    if (slot && slot.protocolId != null) dismissDeliveredSlotReminders(slot.protocolId, slot).catch(() => {});
    fetchPendingYesterday();
    fetchProtocols();
    fetchStreakData();
    fetchProtocolStreaks();
    syncAllNotifications().catch(() => {});
    requestSync();
  }

  // Taken for a pending slot: logged AT yesterday's slot time through the shared
  // mark-taken path. Never touches today's count or today's reminders. An injectable
  // is asked where it was injected first (S-25); the answer writes it.
  function takePending(item) {
    const p = protocols.find(x => x.id === item.protocolId) || getProtocolById(item.protocolId);
    if (p && needsSiteQuestion(p.type, p)) {
      askSite(newQuestion({ protocolId: item.protocolId, tapMs: Date.now(), dayKey: item.dayKey, slotMs: item.slotMs, source: 'pending' }));
      return;
    }
    writePending(item.protocolId, { dayKey: item.dayKey, slotMs: item.slotMs });
  }

  // extraDeleteIds: yesterday's Skipped row written with this dose ("today, skip yesterday"
  // answered after midnight) — Undo removes both.
  function writePending(protocolId, writeOpts, extraDeleteIds = []) {
    const { toastText, ...write } = writeOpts; // the toast line is not part of the write
    // DO-21: Pendentes de ontem is an entry point of "Repetir nas próximas doses".
    const res = recordDoseTaken(protocolId, { ...write, applyRepeat: true });
    if (res && res.logId) {
      courseAskRef.current = true; // A-121 SG-17
      const timer = null; // armed by the Undo bar effect (lib/undoBar.js)
      const record = {
        logId: res.logId, flipped: res.flipped, flippedFrom: res.flippedFrom, prevLoggedAt: res.prevLoggedAt, prevInjectionSite: res.prevInjectionSite, prevOutcomeByPerson: res.prevOutcomeByPerson, protocolId, pending: true, extraDeleteIds,
        vialId: res.vialId, prevDosesTaken: res.prevVialDosesTaken, vialFinished: !!res.vialFinished,
        oralPrevUnitsTaken: res.oralPrevUnitsTaken, timer, fx: null, text: takenText(toastText, res),
      };
      setUndoData(record);
      keepUndo(record);
      const p = getProtocolById(protocolId);
      if (res.vialFinished && p && p.type === 'recon') queueVialPrompt(p, res.logId);
    }
    afterPendingWrite({ protocolId, dayKey: write.dayKey, ti: write.ti, slotMs: write.slotMs });
  }

  // "Didn't take": one Skipped row at yesterday's slot time (never the tap time).
  function skipPending(item) {
    const res = recordSkipPending(item.protocolId, { dayKey: item.dayKey, slotMs: item.slotMs });
    if (res && res.logId) {
      const timer = null; // armed by the Undo bar effect (lib/undoBar.js)
      // DV-228: the bar says what happened (it fell back to 'Dose registrada' after a skip).
      const record = { logId: res.logId, flipped: false, protocolId: item.protocolId, pending: true, vialId: null, prevDosesTaken: null, oralPrevUnitsTaken: null, timer, fx: null, text: t('log_status_skipped') };
      setUndoData(record);
      keepUndo(record);
    } else {
      // Nothing written: that slot already has its row (a dose or a skip). Say so — never a silent tap.
      const p = protocols.find((x) => x.id === item.protocolId) || getProtocolById(item.protocolId);
      showTakeRefused(p || { id: item.protocolId }, { alreadyLogged: true });
    }
    afterPendingWrite(item);
  }

  async function fetchTodayLogs() {
    const user = await getCachedUser();
    if (!user) return;
    const data = getTodayLogs(user.id);
    if (data) {
      const taken = {};
      const skipped = {};
      data.forEach(d => {
        if (d.outcome === 'Taken') taken[d.protocol_id] = (taken[d.protocol_id] || 0) + 1;
        else if (d.outcome === 'Skipped') skipped[d.protocol_id] = (skipped[d.protocol_id] || 0) + 1;
      });
      setTakenCounts(taken);
      setSkippedCounts(skipped);
      setTodayRows(data);
      setTodayTaken(data.filter(d => d.outcome === 'Taken').sort((a, b) => (a.logged_at < b.logged_at ? -1 : 1)));
    }
    fetchRings(user.id);
    fetchPageLogs(); // BK-19 (book layout only)
  }

  // Today v2.1 rings: doses taken ÷ doses scheduled (today / 7 days / 30 days).
  function fetchRings(uid) {
    try {
      const since = new Date();
      since.setDate(since.getDate() - 40);
      const ps = getHistoryProtocols(uid) || []; // active + ended (A-83: an ended one keeps its past days)
      const ls = getLogsSince(uid, since.toISOString()) || [];
      setRings(adherenceRings({ protocols: ps, logs: ls, nowMs: Date.now() }));
    } catch { /* keep the last rings */ }
  }

  // DV-034 (DL-03, AD-85, option C): the tracker streak looks back a year (it stopped at 30 days, so
  // 40 days without a miss read "30") and, with no daily protocol, counts dose days. The rule lives in
  // lib/trackerStreak (rest days skipped, each day by the schedule in force that day — DV-247).
  async function fetchStreakData() {
    const user = await getCachedUser();
    if (!user) return;
    const now = new Date();
    const since = new Date(now);
    since.setDate(since.getDate() - TRACKER_LOOKBACK_DAYS);
    since.setHours(0, 0, 0, 0);

    // Active + ended (A-83): an ended protocol's past days still count, nothing after its end.
    const activeProtocols = getHistoryProtocols(user.id) || [];
    // A-30: only doses logged in the app (declared history before a protocol was added never counts).
    const logs = loggedOnly(getLogsSince(user.id, since.toISOString()) || [], activeProtocols);
    if (activeProtocols.length === 0) {
      setStreak(0); setWeekDots([]); setStreakDoseDays(false); return;
    }
    const r = trackerStreak({ protocols: activeProtocols, takenLogs: logs, now });
    setStreak(r.streak);
    setStreakDoseDays(r.doseDays);
    setWeekDots(r.weekDots);
  }

  // opts.deferUi (ms): let the "taken" confirmation play before the card re-sorts; the
  // dose is WRITTEN immediately regardless. opts.write: recordDoseTaken options (tap
  // time, site). opts.cancelUpTo: reminders to cancel for a banner's answer (ti + 1).
  // A-38 (b): a refused tap is never silent — why nothing was written, in Today's sheet.
  // Returns true when the sheet is shown.
  // DO-22: the Undo bar says what the repeat wrote ("Dose registrada · Em jejum · Antes da yoga"); without it,
  // the line the take already had (null = "Dose registrada").
  function takenText(base, res) {
    if (!res || !res.observation) return base || null;
    return takenToastText({ base: base || t('today_dose_logged'), applied: res.observation, t });
  }

  // DO-17: a "Doses concluídas" row opens that dose's sheet — on the open Fold in the left page's Dose log,
  // on the phone over the Dose log (closing it comes back here).
  function openDoseFromToday(l) {
    if (book) { bookSelect('log'); setLogOpen({ logId: l.id, n: Date.now() }); return; }
    navigation.navigate('Log', { openLogId: l.id });
  }

  function showTakeRefused(protocol, res) {
    let fresh = null;
    try { fresh = getProtocolById(protocol.id); } catch { fresh = null; }
    const r = takeRefusal({ protocol: fresh, alreadyLogged: !!(res && res.alreadyLogged) });
    if (!r) return false;
    const src = fresh || protocol;
    const name = src && (src.compound_id ? t(src.compound_id) : src.name);
    showTodaySheet({ title: t(r.title), body: t(r.body).replace('{name}', name || ''), buttons: okButton() });
    return true;
  }

  async function markTaken(protocol, opts = {}) {
    if (actionInProgressRef.current) return;
    actionInProgressRef.current = true;
    let saved = false;
    try {
      // The ONE mark-taken path shared with the notification action (S-02):
      // never a second row for a dose already logged (e.g. from the banner), an
      // auto-Missed row is flipped, and vial/oral counts move once.
      // DO-21: every Today take (cards, later rows, "Sim, concluí agora", the site question) is an entry point
      // of "Repetir nas próximas doses".
      const res = recordDoseTaken(protocol.id, { ...(opts.write || {}), applyRepeat: true });
      if (!res || !res.logId) {
        // Ended/deleted, or already logged elsewhere: show the real state and say why (A-38 b).
        actionInProgressRef.current = false;
        resetTake(protocol.id);
        fetchTodayLogs();
        fetchProtocols();
        showTakeRefused(protocol, res);
        return;
      }
      const logId = res.logId;
      saved = true;
      courseAskRef.current = true; // A-121 SG-17: maybe the cycle's last dose

      // The day's real Taken count from the write, not the screen's count (which
      // is stale if the banner already logged a dose).
      const newTakenToday = res.takenAfter;
      // Deferred follow-ups are tracked so an Undo inside the delay cancels them:
      // otherwise the count bump lands after the undo, or the site picker opens
      // for (and re-syncs) the deleted log.
      const fx = { undone: false, applied: false, applyT: null };
      const applyTaken = () => {
        if (fx.undone) return;
        fx.applied = true;
        setTakenCounts(prev => ({ ...prev, [protocol.id]: newTakenToday }));
        fetchTodayLogs(); // A-78: the card's slots (a logged skip leaves its line) follow the write
      };
      fx.flush = applyTaken;
      pendingFxRef.current.add(fx);
      setTimeout(() => pendingFxRef.current.delete(fx), 5000);
      if (opts.deferUi) fx.applyT = setTimeout(applyTaken, opts.deferUi); else applyTaken();
      fetchStreakData();
      fetchProtocolStreaks();
      if (!isInsulinProtocol(protocol)) Analytics.doseLogged({ name: protocol.name, type: protocol.type, outcome: 'Taken' });
      // Cancel today's reminder(s) for the slots now taken, so no "dose pending" fires later.
      cancelTodaysDoseReminders(protocol.id, Math.max(newTakenToday, opts.cancelUpTo || 0)).catch(() => {});
      // Review of ed5d8bf item 2: the cancel runs outside the reminder lock; a run that read the rows
      // before this take could re-arm the slot after it. The lock's next run reads the take.
      syncAllNotifications().catch(() => {});

      // Vial and oral supply already moved (once) inside recordDoseTaken.
      // The vial prompt FOLLOWS the write (S-25), after the site picker has closed — and after
      // this take's Undo bar has closed (A-141 (5)), so the Undo is never covered.
      if (res.vialFinished && protocol.type === 'recon') queueVialPrompt(protocol, logId);
      const oralPrevUnitsTaken = res.oralPrevUnitsTaken;
      if (res.vialId || oralPrevUnitsTaken != null) fetchProtocols();
      // (The vial alerts are part of the one full re-plan above — R1, 2026-10-20.)
      requestSync();

      // The Undo bar time is armed by the effect that pauses behind pop-ups (lib/undoBar.js).
      const timer = null;
      // The full undo record of THIS take (the Undo bar).
      const record = {
        logId,
        flipped: res.flipped,
        flippedFrom: res.flippedFrom,
        prevLoggedAt: res.prevLoggedAt, // A-78: Undo puts a logged skip back at its own time
        prevInjectionSite: res.prevInjectionSite,
        prevOutcomeByPerson: res.prevOutcomeByPerson, // UP-36: who had written the flipped row
        extraDeleteIds: opts.extraDeleteIds || [],
        protocolId: protocol.id,
        vialId: res.vialId,
        prevDosesTaken: res.prevVialDosesTaken,
        vialFinished: !!res.vialFinished,
        oralPrevUnitsTaken,
        oralUnitsAdded: res.oralUnitsAdded,
        timer,
        fx,
        text: takenText(opts.toastText, res), // Q22 = A: "Site saved · {site}" after a saved site; DO-22: + what the repeat wrote
      };
      setUndoData(record);
      keepUndo(record); // BK-16: the dose page's Undo of this slot
      fetchPageLogs(); // BK-16 / BK-19: the dose page shows the written slot (book layout only)

      actionInProgressRef.current = false;
    } catch (err) {
      actionInProgressRef.current = false;
      if (saved) {
        // The dose IS logged; only follow-up bookkeeping (vial/supply) failed.
        // Keep "Taken" — resetting the button would invite a duplicate dose.
        console.warn('markTaken follow-up failed', err);
      } else {
        resetTake(protocol.id); // the button already shows "Taken" — put it back
        // After a site answer the picker is still fading out: the sheet waits for it.
        todayError(friendlyError(err, t, 'error_save_failed'), opts.vialPromptDelay ? 700 : 0);
      }
    }
  }

  // S-25 (founder 2026-10-01): an injectable is written only AFTER the app asks where
  // it was injected. Each question is kept on the device first (lib/siteQuestion.js),
  // so an app closed with it open asks it again instead of losing the dose; its tap
  // time is the dose's time. One modal at a time: questions wait for the vial prompt.
  async function askSite(q) {
    await saveQuestion(AsyncStorage, q);
    enqueueQuestion(q);
  }

  async function askKeptQuestions() {
    const list = await loadQuestions(AsyncStorage);
    for (const q of list) enqueueQuestion(q);
  }

  function enqueueQuestion(q) {
    if (openQuestionRef.current === q.key) return;
    if (siteQueueRef.current.some(x => x.protocolId === q.protocolId && x.dayKey === q.dayKey)) return;
    siteQueueRef.current.push(q);
    setTimeout(openNextQuestion, 300); // after a press / an Alert has finished
  }

  // Entries of a protocol deleted forever on another device (lib/orphanedPending): they block
  // sign-out, so the user is asked once per new count — Keep for now (remembered) or Discard
  // (removes only those entries). Never over another of Today's popups (asked on a later focus).
  function checkOrphans() {
    (async () => {
      let owner = null;
      try { owner = getLocalDataUserId(); } catch { return; } // unreadable: asked on a later focus
      if (!owner) return;
      const n = await orphanedPendingCount();
      const key = orphanPromptKey(owner);
      let last = null;
      try { last = await AsyncStorage.getItem(key); } catch { /* ask */ }
      if (!shouldPromptOrphans(n, last) || !focusedRef.current || todayPopupBusy()) return;
      const remember = (v) => { AsyncStorage.setItem(key, String(v)).catch(() => {}); };
      showTodaySheet(orphanedSheet({
        t, count: n,
        onKeep: () => remember(n),
        onDiscard: () => { discardOrphaned().then(() => { remember(0); refreshOffline(); }).catch(() => {}); },
      }));
    })().catch(() => {});
  }

  // Notifications blocked on the phone (docs/specs/notifications-blocked.md, founder 2026-10-20): one
  // short DoseTrace sheet, once per state change (lib/notifBlocked, remembered on this phone), with
  // the Reminder check's own fix for the notifications row. Never over one of Today's popups, a site
  // question or off Today — then it waits for a later read (focus, a finished resync). readReminders
  // keeps its first closure, so the words are read through a ref (a language change applies).
  const notifBlockedBusyRef = useRef(false);
  const notifBlockedTRef = useRef(t);
  notifBlockedTRef.current = t;
  function checkNotifBlocked(h) {
    if (notifBlockedBusyRef.current) return;
    notifBlockedBusyRef.current = true;
    (async () => {
      let last = null;
      try { last = await AsyncStorage.getItem(NOTIF_BLOCKED_KEY); } catch { return; } // unreadable: a later read
      const step = blockedSheetStep(h, last);
      if (!step.show) {
        if (step.save) await AsyncStorage.setItem(NOTIF_BLOCKED_KEY, step.save).catch(() => {});
        return;
      }
      if (!focusedRef.current || todayPopupBusy() || siteQueueRef.current.length) return;
      await AsyncStorage.setItem(NOTIF_BLOCKED_KEY, step.save);
      if (!focusedRef.current || todayPopupBusy()) {
        // A popup opened meanwhile: not shown, so not remembered either (a later read shows it).
        await (last == null ? AsyncStorage.removeItem(NOTIF_BLOCKED_KEY) : AsyncStorage.setItem(NOTIF_BLOCKED_KEY, last)).catch(() => {});
        return;
      }
      showTodaySheet(blockedSheet({ t: notifBlockedTRef.current, onOpen: () => { openReminderFix('notifications').catch(() => {}); } }));
    })().catch(() => {}).finally(() => { notifBlockedBusyRef.current = false; });
  }

  // A popup of Today's own is open (or the vial prompt is about to open).
  function todayPopupBusy() {
    return rootSheetBlocking() || teamSheetOpenRef.current || bodyMapOpenRef.current || vialPromptOpenRef.current || inactivePromptOpenRef.current || skipSheetOpenRef.current || todaySheetOpenRef.current || unrecOpenRef.current || insulinPopupRef.current;
  }

  // A-163 TM-13/TM-15: what the team message sheet waits for — any of Today's popups, a site
  // question (queued, or kept from a Mark taken tap), the embedded Log's editor, a vial prompt on
  // its way, and a dose being logged from a reminder tap (its card still open, or its Undo bar).
  async function teamGateState() {
    let kept = 0;
    try { kept = (await loadQuestions(AsyncStorage)).length; } catch { kept = 0; }
    return {
      todayPopup: todayPopupBusy(),
      siteQuestions: siteQueueRef.current.length,
      keptQuestions: kept,
      logPopup: logPopupOpenRef.current,
      vialPending: vialPromptPendingRef.current || pendingVialsRef.current.length > 0,
      doseFocusOpen: doseFocusOpenRef.current || !!undoDataRef.current,
      otherScreen: false, // A-127's required update notice (1.3.2) registers here when it ships
    };
  }
  function onTeamSheetChange(open) {
    teamSheetOpenRef.current = open;
    if (!open) setTimeout(openNextQuestion, 450); // a question / the Log editor that waited for it
  }

  openNextRef.current = openNextQuestion;
  async function openNextQuestion() {
    // BK-20: one popup at a time across both pages — also not over the embedded Dose log's
    // site editor; the question waits and opens when that editor closes.
    if (rootSheetBlocking()) return; // a root sheet (takeover notice, device sheet) is pending: the retry comes when it is gone
    if (teamSheetOpenRef.current) return; // A-163: nor over the team message sheet (it closes, then the question opens)
    if (vialDeferredRef.current && !logPopupOpenRef.current) { vialDeferredRef.current = false; presentVialPrompt(); return; } // the vial prompt that waited for a root sheet
    if (!focusedRef.current || bodyMapOpenRef.current || vialPromptOpenRef.current || inactivePromptOpenRef.current || logPopupOpenRef.current || skipSheetOpenRef.current || todaySheetOpenRef.current || unrecOpenRef.current || insulinPopupRef.current) return;
    const kept = pendingSheetsRef.current.take();
    if (kept && kept.kind === 'glucose') { setGlucoseOpen(true); return; }
    if (kept && kept.kind === 'insulin') { setInsulinSheet(kept.value); return; }
    const q = siteQueueRef.current.shift();
    // No site question waits: the embedded Log's editor, else the next protocol question (A-121
    // SG-22 / SG-29: one at a time, after any other popup has closed; the check guards itself).
    if (!q) { runLogPopupWaiter(); checkStillGoingWhenSynced(); return; }
    // Paused / deleted, or already logged (another device, a banner): nothing to ask.
    if (isDoseAlreadyLogged(q.protocolId, commitOpts(q))) {
      dropQuestion(AsyncStorage, q.key);
      resetTake(q.protocolId);
      // The user tapped Mark taken for it: say why nothing is written (A-38 b); closing the
      // sheet opens the next question.
      const qp = protocols.find((x) => x.id === q.protocolId) || getProtocolById(q.protocolId);
      if (showTakeRefused(qp || { id: q.protocolId }, { alreadyLogged: true })) return;
      openNextQuestion();
      return;
    }
    bodyMapOpenRef.current = true;
    openQuestionRef.current = q.key;
    try {
      const user = await getCachedUser();
      const since = new Date();
      since.setDate(since.getDate() - SITE_HISTORY_DAYS);
      const recent = user ? (getLogsSince(user.id, since.toISOString()) || []) : [];
      setBodyMapTarget({ q, protocolId: q.protocolId, recentLogs: recent, initialStored: null, mode: 'ask' });
      setBodyMapVisible(true);
    } catch { bodyMapOpenRef.current = false; openQuestionRef.current = null; }
  }

  // The answer writes the dose: at the tap time, with the site (Save) or without
  // (Skip). "Today's dose — skip yesterday" writes yesterday's Skipped row here, in
  // the same step. Returns true when the vial prompt will follow.
  function commitQuestion(q, site) {
    const protocol = protocols.find(p => p.id === q.protocolId) || getProtocolById(q.protocolId);
    const o = commitOpts(q);
    // Gone, or this dose already logged meanwhile (another device, a banner): nothing to
    // write — and no Skipped row for yesterday either.
    if (!protocol || isDoseAlreadyLogged(q.protocolId, o)) {
      dropQuestion(AsyncStorage, q.key);
      fetchTodayLogs();
      return false;
    }
    const write = { tapMs: o.tapMs, dayKey: o.dayKey, slotMs: o.slotMs, flipRowId: o.flipRowId, atNow: o.atNow, injectionSite: site || null, vialPromptDelay: 450 };
    // Q22 = A (founder 2026-10-02): a dose written with its site says so in the toast.
    const siteName = site ? describeStored(site, t) : null;
    const toastText = siteName ? t('today_site_saved').replace('{site}', siteName) : null;
    let extraDeleteIds = [];
    if (o.skipYesterday) {
      const skipped = recordSkipPending(protocol.id, { dayKey: o.skipYesterday.dayKey, slotMs: o.skipYesterday.slotMs });
      if (skipped && skipped.logId) extraDeleteIds = [skipped.logId];
      fetchPendingYesterday();
    }
    vialPromptPendingRef.current = false;
    if (q.source === 'pending' || o.dayKey !== localDayKey(Date.now())) writePending(protocol.id, { ...write, toastText }, extraDeleteIds);
    else markTaken(protocol, { write, extraDeleteIds, vialPromptDelay: 450, cancelUpTo: reminderCancelCount(q, 0), toastText });
    // Forgotten only after the write (markTaken is synchronous: no await before its write).
    dropQuestion(AsyncStorage, q.key);
    return vialPromptPendingRef.current;
  }

  // Every way out of the site picker goes through ONE plan (lib/sitePickerActions.js,
  // __tests__/siteBeforeTaken.test.js): Save / Skip write the dose; Cancel / X and a
  // CONFIRMED Android back write nothing and say so.
  function pickerAction(action, stored) {
    const tgt = bodyMapTarget;
    if (!tgt) return;
    const plan = planSitePickerAction({ mode: tgt.mode, action });
    if (!plan.close) return; // a bare Android back is handled by handleBodyMapBack
    setBodyMapVisible(false);
    setBodyMapTarget(null);
    bodyMapOpenRef.current = false;
    openQuestionRef.current = null;
    let vialNext = false;
    if (tgt.q) {
      if (plan.commit) vialNext = commitQuestion(tgt.q, plan.writeSite ? stored : null);
      else {
        dropQuestion(AsyncStorage, tgt.q.key);
        resetTake(tgt.q.protocolId);
      }
    }
    if (plan.notice) {
      clearTimeout(takeNoticeT.current);
      setTakeNotice(true);
      takeNoticeT.current = setTimeout(() => setTakeNotice(false), 6000);
    }
    if (!vialNext) setTimeout(openNextQuestion, 450); // the next question, once this picker has faded out
  }

  function handleBodyMapClose() { pickerAction('cancel'); }
  // Android back (button or gesture) never decides by itself (founder 2026-09-30):
  // ask — stay in the picker, or leave (= Cancel = nothing written).
  function handleBodyMapBack() {
    const tgt = bodyMapTarget;
    if (!tgt) return;
    if (!planSitePickerAction({ mode: tgt.mode, action: 'back' }).confirm) { pickerAction('back'); return; }
    // Asked from inside the picker (BodyMapModal sheet): Stay first, Leave in the risk colour.
    setSiteSheet({
      title: t('today_site_back_title'),
      body: t('today_site_back_msg'),
      buttons: [
        { label: t('today_site_back_stay'), kind: 'secondary' },
        { label: t('today_site_back_leave'), kind: 'danger', onPress: () => pickerAction('leave') },
      ],
    });
  }
  function handleBodyMapSkip() { pickerAction('skip'); }
  function handleBodyMapSave({ stored }) { pickerAction('save', stored); }

  function undoTake() { applyUndo(undoData); }

  // Undo ONE take, from its own record. Never twice for the same log.
  function applyUndo(record) {
    // A row deleted from the Dose log is gone: its Undo would give the dose back a second
    // time, or write the deleted row back (founder 2026-10-02, delete a dose).
    if (!record || record.logId == null || undoneIdsRef.current.has(record.logId) || wasDeleted(record.logId)) return;
    dropPendingVial(record.logId); // A-141 (5): the undone take's vial prompt never opens
    try {
      if (record.timer) clearTimeout(record.timer);
      const fx = record.fx;
      if (fx) {
        fx.undone = true;
        clearTimeout(fx.applyT);
      }
      // The ONE undo (lib/undoTake.js, shared with the widget's Desfazer; plan lib/markTaken.js planUndoTake,
      // __tests__/pendingFlow.test.js): a flipped Missed row goes back to Missed; "today's dose - skip yesterday"
      // wrote two rows and undo removes both (A-40). Supply goes back by one dose from what it is NOW, read fresh.
      const { undone, plan } = undoDoseTake(record, {
        getProtocolById, getVialById, getActiveVials, updateDoseLog, deleteDoseLog, updateVial, updateProtocol, wasDeleted,
        isUndone: (id) => undoneIdsRef.current.has(id), markUndone: (id) => undoneIdsRef.current.add(id),
      });
      if (!undone) return;
      // Only take back a count bump that actually landed (a pending-from-yesterday
      // row never changed today's count).
      if (plan.todayCount === 'none') {
        // nothing to take back on today's cards
      } else if (plan.todayCount === 'decrement') {
        setTakenCounts(prev => {
          const updated = { ...prev };
          updated[record.protocolId] = Math.max((updated[record.protocolId] || 1) - 1, 0);
          return updated;
        });
      } else {
        resetTake(record.protocolId); // the pressed button is still showing "Taken"
      }
      if (plan.vialRestore || plan.oralRestore) fetchProtocols();
      // A-141 (6) (DL-09): the reminders follow the outcome the Undo restored — back to Skipped
      // stays silent, back to nothing is reminded again (the take had cancelled it).
      syncAllNotifications().catch(() => {});
      // The "start a new vial?" prompt of the undone dose must not stay up.
      if (plan.closeVialPrompt) {
        if (continuationProtocol && continuationProtocol.id === record.protocolId) closeVialPrompt();
      }
      setUndoData(prev => (prev && prev.logId === record.logId ? null : prev));
      fetchTodayLogs(); // A-78: the card's slots / skipped lines read back after the undo
      fetchPendingYesterday();
      fetchStreakData();
      fetchProtocolStreaks();
      // (The vial alerts are part of the one full re-plan above — R1, 2026-10-20.)
      requestSync();
    } catch { /* ignore */ }
  }

  // A-78 (founder 2026-10-01): Skip writes the Skipped row of ONE slot — the card's earliest
  // open slot (or the dose page's slot) — stamped at that slot's scheduled time, never the tap
  // time, so a later Mark taken names it (lib/markTaken.js planSkipToday). Never moves supply.
  // Part 14 (founder 2026-10-02): "Skip dose?" is the DoseTrace sheet (DTSheet), never the
  // iOS alert; Skip in ink. The write runs once the sheet has closed.
  function skipDose(protocol, slot) {
    const write = () => {
      try {
        const res = recordSkipToday(protocol.id, { slotMs: slot ? slot.slotMs : null });
        if (!res || !res.logId) { fetchTodayLogs(); return; } // that slot already has a row
        const logId = res.logId;
        // BK-16: the dose page's Undo of this Skip goes through applyUndo too. A skip
        // never changes today's Taken count or the supply (todayCount 'none', as the
        // Pending block's skip). DV-130 (AD-86): the Undo bar shows after a Skip too, saying what
        // happened; Undo deletes the Skipped row and the reminders are re-planned.
        const record = { logId, flipped: false, protocolId: protocol.id, pending: true, extraDeleteIds: [], vialId: null, prevDosesTaken: null, oralPrevUnitsTaken: null, timer: null, fx: null, text: t('log_status_skipped') };
        keepUndo(record);
        setUndoData(record);
        fetchPageLogs();
        setSkippedCounts(prev => ({ ...prev, [protocol.id]: (prev[protocol.id] || 0) + 1 }));
        fetchTodayLogs(); // A-78: the card moves to the next open slot and shows this skip's line
        // Final review 2026-10-20: the skipped slot and its +5/+10 repeats are cancelled directly (the
        // same cancel the take uses), so a repeat due before the queued resync never fires.
        try {
          const handled = handledSlotIndexes({ reminderTime: protocol.reminder_time, logs: getTodayLogs(protocol.user_id) || [], protocolId: protocol.id, dayKey: ymd(new Date()), protocol });
          if (handled.size) cancelTodaysDoseReminders(protocol.id, Math.max(...handled) + 1).catch(() => {});
        } catch { /* the resync below still re-plans */ }
        syncAllNotifications().catch(() => {}); // A-141 (6) (DL-08): a skipped slot is never reminded
        if (!isInsulinProtocol(protocol)) Analytics.doseLogged({ name: protocol.name, type: protocol.type, outcome: 'Skipped' });
        setTimeout(checkStillGoingWhenSynced, 450); // A-121 SG-17: a Skip also answers the last slot
        requestSync();
      } catch (err) {
        todayError(friendlyError(err, t, 'error_save_failed'));
      }
    };
    skipSheetOpenRef.current = true;
    setSkipAsk({ name: protocolDisplayName(protocol, t), onSkip: write });
  }

  // The Skip sheet closed (Cancel, Skip or a tap outside): a site question that waited opens.
  function closeSkipAsk() {
    setSkipAsk(null);
    skipSheetOpenRef.current = false;
    setTimeout(openNextQuestion, 450);
  }

  // BK-20: the embedded Dose log (Today's right page) asks before opening its site editor.
  // While a popup of Today's is open the editor waits and opens once Today's queue is empty;
  // while the editor is open Today's questions and prompts wait for it to close.
  function runLogPopupWaiter() {
    const open = logPopupWaiterRef.current;
    if (!open || todayPopupBusy() || logPopupOpenRef.current) return;
    logPopupWaiterRef.current = null;
    open();
  }
  const logPopupGate = {
    busy: () => todayPopupBusy() || siteQueueRef.current.length > 0,
    showing: () => todayPopupBusy(), // a popup really on screen (the queue itself is not one): the restored Dose log window's check
    wait: (open) => { logPopupWaiterRef.current = open; },
    opened: () => { logPopupOpenRef.current = true; },
    closed: () => {
      logPopupOpenRef.current = false;
      if (vialDeferredRef.current) {
        vialDeferredRef.current = false;
        vialTimerRef.current = setTimeout(presentVialPrompt, 450);
        return;
      }
      setTimeout(openNextQuestion, 450); // a question that waited for the editor
    },
  };

  // The ONE way the vial prompt closes ("Later" — close only, also Android back —, "Log new vial",
  // "End" on "End {name}?", or the undo of that dose). A site question waiting behind it opens after
  // the prompt has faded out.
  function closeVialPrompt() {
    clearTimeout(vialTimerRef.current);
    vialDeferredRef.current = false;
    setShowVialPrompt(false);
    setContinuationProtocol(null);
    vialPromptShownRef.current = false;
    // Another vial finished in the same Undo window: its prompt next, after this one has faded out.
    if (pendingVialsRef.current.length) { setTimeout(releasePendingVial, 450); return; }
    vialPromptOpenRef.current = false;
    setTimeout(openNextQuestion, 450); // a site question waiting behind the prompt
  }

  // A-85 option A (docs/design/a85-end-protocol.html): "End protocol" → "End {name}?" → End = the one
  // End (lib/endProtocolFlow, SG-16), then the prompt closes and Today reloads. "Later" only closes.
  function endFromVialPrompt() {
    const p = continuationProtocol;
    if (!p) return;
    endProtocolFully(p.id);
    closeVialPrompt();
    fetchProtocols();
    requestSync();
  }

  // A-141 (5) (Fold 2026-10-17): the vial-finished prompt covered the take's Undo bar, and its only
  // ways out are real actions. It now waits (lib/undoBar vialPromptRelease) until that take's Undo
  // window has closed and Today is in front. While it waits it counts as open for the questions
  // queue (they still come after it), never for the Undo bar's time.
  function queueVialPrompt(protocol, logId) {
    vialPromptOpenRef.current = true;
    vialPromptPendingRef.current = true;
    pendingVialsRef.current = enqueueVialPrompt(pendingVialsRef.current, { protocol, logId });
    // No release here: the take sets its Undo bar right after, and the bar closing releases it.
  }
  function releasePendingVial() {
    const next = nextVialPrompt({
      queue: pendingVialsRef.current, undoShowing: !!undoDataRef.current, focused: focusedRef.current,
      promptShowing: vialPromptShownRef.current,
      undone: (id) => undoneIdsRef.current.has(id), deleted: (id) => wasDeleted(id),
    });
    pendingVialsRef.current = next.queue;
    if (next.action === 'drop') { freeVialQueue(); return; }
    if (next.action !== 'show') return;
    showVialPromptFor(next.item.protocol, 0, 'finished');
  }
  // Nothing waits any more and no prompt is open: the questions that waited behind go on.
  function freeVialQueue() {
    if (pendingVialsRef.current.length || vialPromptShownRef.current) return;
    vialPromptOpenRef.current = false;
    vialPromptPendingRef.current = false;
    setTimeout(openNextQuestion, 450);
  }
  // Undo of the take (or a delete) before its prompt opened: the prompt never opens, and the
  // questions that waited behind it go on.
  function dropPendingVial(logId) {
    if (!pendingVialsRef.current.some((p) => p.logId === logId)) return;
    pendingVialsRef.current = pendingVialsRef.current.filter((p) => p.logId !== logId);
    if (pendingVialsRef.current.length || vialPromptShownRef.current) return; // another vial still waits / is open
    vialPromptOpenRef.current = false;
    vialPromptPendingRef.current = false;
    setTimeout(openNextQuestion, 450);
  }

  // delayMs: after a site picker, wait for it to fade out (iOS shows one modal at a time).
  // mode (A-132): 'finished' only from the last-dose queue; every tap that asks for a vial = 'new'.
  // The window picks "Today" each time it opens.
  function showVialPromptFor(protocol, delayMs = 0, mode = 'new') {
    vialPromptShownRef.current = true;
    vialPromptOpenRef.current = true;
    vialPromptPendingRef.current = true;
    setContinuationProtocol(protocol);
    setVialPromptMode(mode);
    clearTimeout(vialTimerRef.current);
    vialDeferredRef.current = false;
    // BK-20: the embedded Dose log's site editor is open — the prompt opens after it closes.
    if (logPopupOpenRef.current) { vialDeferredRef.current = true; return; }
    if (delayMs) vialTimerRef.current = setTimeout(presentVialPrompt, delayMs); else presentVialPrompt();
  }
  // A root sheet (takeover notice, device sheet) wanted or on screen: the prompt waits for it (openNextQuestion presents it
  // when the sheet is gone) — two iOS Modals at once leave one invisible and touch-blocking.
  function presentVialPrompt() {
    if (rootSheetBlocking()) { vialDeferredRef.current = true; return; }
    setShowVialPrompt(true);
  }

  async function createNewVial({ month, day }) {
    if (!continuationProtocol) return;
    try {
      const user = await getCachedUser();
      if (!user) return;
      // The "Edit vial" rule (lib/vialEdit editMixDate, AD-80 EV-3): the nearer of this year's and
      // last year's day; a day after today is refused in the window, never moved a year back.
      const r = editMixDate(month, day, new Date());
      if (r.error) { setVialSheet({ icon: 'warning', ...mixDateError(r.error, t), buttons: okButton() }); return; }
      const mixDate = r.date;
      // The one new-vial write (lib/newVial startNewVial, tested — A-132): a vial still in use (an
      // expired one with doses left) leaves use with its count and doses as they were; capacity
      // derived from the protocol; the protocol itself is never changed, so its history is kept (S-01).
      startNewVial(continuationProtocol, mixDate, user.id, { deactivateVialsByProtocol, insertVial, updateProtocol, withImmediateTransaction });

      // Gate B F4: the new vial re-plans everything once (doses, its expiry alert, the summary, the
      // iPhone 64 guard) through the one full resync.
      afterProtocolChange().catch(() => {});

      closeVialPrompt();
      fetchProtocols();
      requestSync();
    } catch (err) {
      setVialSheet(errorSheet(t, 'save', friendlyError(err, t, 'error_save_failed'), { buttons: okButton() })); // DV-233
    }
  }

  function formatVialDate(dateStr) {
    if (!dateStr) return '—';
    return formatDate(String(dateStr).slice(0, 10), language, 'dayMonth') || '—';
  }

  // Computed in render (not cached in state) so both follow the app language.
  const _hour = new Date().getHours();
  const greeting = t(_hour < 12 ? 'today_greeting_morning' : _hour < 18 ? 'today_greeting_afternoon' : 'today_greeting_evening');
  // Localized date in the app language (lib/localeFormat: fixed tables, never throws).
  const today = formatDate(new Date(), language, 'weekdayLong');

  const todayDate = new Date();
  const dueProtocols = protocols.filter(p => expectedDosesOn(p, todayDate) > 0);
  const doneCount = dueProtocols.filter(p => (takenCounts[p.id] || 0) >= expectedDosesOn(p, todayDate)).length;
  const totalCount = dueProtocols.length;
  // Dose-based totals: every scheduled dose counts (a 2×/day vitamin = 2), taken
  // capped at expected so extra taps can't overshoot.
  const totalDoses = dueProtocols.reduce((sum, p) => sum + expectedDosesOn(p, todayDate), 0);
  const doneDoses = dueProtocols.reduce((sum, p) => sum + Math.min(takenCounts[p.id] || 0, expectedDosesOn(p, todayDate)), 0);
  // ── Progress ring motion ───────────────────────────────────────
  // The ring and its numbers run on the UI thread. On every open they fill from
  // zero to today's progress; after Mark taken a drop flies from the card into
  // the ring and the ring sweeps to its new value as it lands. Reduce Motion →
  // values are set instantly.
  const reduceMotion = useReducedMotion();
  const reduceRef = useRef(reduceMotion); reduceRef.current = reduceMotion;
  const ringTarget = totalDoses > 0 ? doneDoses / totalDoses : 0;
  const targetRef = useRef({ frac: 0, done: 0 });
  targetRef.current = { frac: ringTarget, done: doneDoses };
  const ringFrac = useSharedValue(0);
  const doneShown = useSharedValue(0);
  const ringPulse = useSharedValue(1);
  const pulseGrow = useSharedValue(10);
  const flyK = useSharedValue(0);
  const fly = useSharedValue({ sx: 0, sy: 0, ex: 0, ey: 0 });
  const landingAtRef = useRef(0);
  const rootRef = useRef(null);
  const ringRef = useRef(null);
  const ringMountedRef = useRef(false);

  const ringTokenRef = useRef(0);
  const ringSafetyRef = useRef(null);
  useEffect(() => () => clearTimeout(ringSafetyRef.current), []);
  // A-120: the content appears after the first load — the ring fills from zero there, in view.
  useEffect(() => { if (firstLoaded) playRingIntro(); }, [firstLoaded]); // eslint-disable-line react-hooks/exhaustive-deps
  function playRingIntro() {
    const { frac, done } = targetRef.current;
    if (reduceRef.current) { ringFrac.value = frac; doneShown.value = done; return; }
    const ease = { duration: 950, easing: Easing.out(Easing.cubic) };
    ringFrac.value = 0; doneShown.value = 0;
    ringFrac.value = withDelay(150, withTiming(frac, ease));
    doneShown.value = withDelay(150, withTiming(done, ease));
    // Founder rule: the ring loads from zero every visit UNLESS the animation might
    // not play. If it was interrupted (app backgrounded mid-sweep, a stalled frame
    // loop), never leave a wrong number on screen: land on the real values.
    const token = ++ringTokenRef.current;
    clearTimeout(ringSafetyRef.current);
    ringSafetyRef.current = setTimeout(() => {
      if (token !== ringTokenRef.current) return; // a newer sweep owns the ring
      const tgt = targetRef.current;
      if (Math.abs(doneShown.value - tgt.done) > 0.01 || Math.abs(ringFrac.value - tgt.frac) > 0.001) {
        ringFrac.value = tgt.frac; doneShown.value = tgt.done;
      }
    }, 150 + 950 + 400);
  }

  // Progress changed (data loaded, dose taken, undo): sweep to the new value —
  // after the drop lands if one is in flight.
  useEffect(() => {
    if (!ringMountedRef.current) { ringMountedRef.current = true; return; } // the focus intro owns the first fill
    if (reduceRef.current) { ringFrac.value = ringTarget; doneShown.value = doneDoses; return; }
    const delay = Math.max(0, landingAtRef.current - Date.now());
    ringTokenRef.current++; // this sweep supersedes the intro safety net
    ringFrac.value = withDelay(delay, withTiming(ringTarget, { duration: 560, easing: Easing.out(Easing.cubic) }));
    doneShown.value = withDelay(delay, withTiming(doneDoses, { duration: 320 }));
    if (landingAtRef.current) {
      const dayDone = totalDoses > 0 && doneDoses >= totalDoses;
      pulseGrow.value = dayDone ? 16 : 10;
      ringPulse.value = 0;
      ringPulse.value = withDelay(delay, withTiming(1, { duration: dayDone ? 750 : 520 }));
      landingAtRef.current = 0;
    }
  }, [ringTarget, doneDoses]);

  // Early dose: the question before an early Concluir (picture early-dose-guard.html). It writes
  // nothing; Voltar, a tap outside or Android back leave the dose as it was.
  function askEarlyTake(p, slot, onYes, onBack) {
    const name = p.compound_id ? t(p.compound_id) : p.name;
    const dose = `${decimalText(p.dose, language)} ${unitText(p.dose_unit, language)}`;
    const time = formatTimeAMPM(new Date(slot.slotMs).toTimeString().slice(0, 5));
    showTodaySheet({
      title: t('today_early_title').replace('{time}', time),
      body: t('today_early_body').replace('{name}', name).replace('{dose}', dose).replace('{n}', String(hoursLeft(slot.slotMs, Date.now()))),
      buttons: [{ label: t('back'), kind: 'secondary', onPress: onBack }, { label: t('today_early_yes'), kind: 'primary', onPress: onYes }],
      onDismiss: onBack,
    });
  }

  // opts.slot (A-78): the slot this tap logs — { slotMs, ti } of the card's next open slot or
  // the dose page's slot, plus flipRowId for a skipped slot's "Mark taken" (that row turns
  // Taken). Without it the shared plan falls back to its own rules (older callers).
  function handleTake(p, btnRect, attempt = 0, opts = {}) {
    const tapMs = opts.tapMs || Date.now(); // S-25: the dose's time is the tap
    const slot = opts.slot || { slotMs: null, flipRowId: null, ti: null };
    // Another card's write is mid-flight: retry shortly rather than let the
    // button show "Taken" for a dose that was never logged.
    if (actionInProgressRef.current) {
      if (attempt < 12) setTimeout(() => handleTake(p, btnRect, attempt + 1, { ...opts, tapMs }), 250);
      else {
        resetTake(p.id);
        todayError(t('error_save_failed'));
      }
      return;
    }
    // A-40: yesterday's dose for this protocol is still pending — ask which day this
    // dose is for before writing anything (earliest pending slot).
    // A skipped slot of TODAY named by its line is today's dose by definition: no day prompt.
    const pend = slot.flipRowId != null ? null : pendingPromptFor(pendingYest, p.id, { pendingResolved: !!opts.pendingResolved });
    if (pend) {
      const vars = (str) => str.replace('{name}', p.compound_id ? t(p.compound_id) : p.name).replace('{time}', formatTimeAMPM(new Date(pend.slotMs).toTimeString().slice(0, 5)));
      // Cancel last (three choices stack); a tap outside or Android back = Cancel.
      showTodaySheet({
        title: t('today_pending_prompt_title'),
        body: vars(t('today_pending_prompt_msg')),
        buttons: [
          { label: t('today_pending_prompt_yesterday'), kind: 'primary', onPress: () => { resetTake(p.id); takePending(pend); } },
          // Nothing is written here: yesterday's Skipped row goes in with this dose (S-25).
          { label: t('today_pending_prompt_today'), kind: 'secondary', onPress: () => {
            handleTake(p, btnRect, 0, { ...opts, pendingResolved: true, tapMs, skipYesterday: { dayKey: pend.dayKey, slotMs: pend.slotMs } });
          } },
          { label: t('cancel'), kind: 'secondary', onPress: () => resetTake(p.id) },
        ],
        onDismiss: () => resetTake(p.id),
      });
      return;
    }
    // Early dose (docs/specs/early-dose-guard.md, founder 2026-11-19 option B): more than 2 h before
    // its time, ask before writing anything; "Sim" runs this same take for the same slot, at the
    // time of that tap. After yesterday's which-day question, before the site question.
    if (!opts.earlyConfirmed && isEarlyTake(slot.slotMs, tapMs)) {
      askEarlyTake(p, slot,
        () => handleTake(p, null, 0, { ...opts, earlyConfirmed: true, tapMs: Date.now() }),
        () => resetTake(p.id));
      return;
    }
    // An injectable: ask where it was injected; the answer writes it (S-25).
    if (needsSiteQuestion(p.type, p)) {
      askSite(newQuestion({ protocolId: p.id, tapMs, skipYesterday: opts.skipYesterday || null, source: 'today', slotMs: slot.slotMs, flipRowId: slot.flipRowId, ti: slot.ti }));
      return;
    }
    // An oral dose is written now ("today, skip yesterday" writes both rows together).
    const extraDeleteIds = opts.skipYesterday ? skipYesterdayRow(p.id, opts.skipYesterday) : [];
    const write = { tapMs, slotMs: slot.slotMs, flipRowId: slot.flipRowId };
    // That slot's reminders and earlier; DV-036: a reminder's card adds the reminder's own range (ti + 1).
    const cancelUpTo = Math.max(Number.isFinite(slot.ti) ? slot.ti + 1 : 0, opts.cancelUpTo || 0);
    if (reduceRef.current || !btnRect) { markTaken(p, { extraDeleteIds, write, cancelUpTo }); return; }
    // A-80 (founder: the take animation felt slow): the drop lands in 360 ms and the
    // card / tracker update exactly when it lands, never before.
    const LIFT = 60, FLIGHT = 300;
    landingAtRef.current = Date.now() + LIFT + FLIGHT;
    // Write now; let the card re-sort after the drop lands.
    markTaken(p, { deferUi: LIFT + FLIGHT, extraDeleteIds, write, cancelUpTo });
    setTimeout(() => { if (landingAtRef.current && Date.now() > landingAtRef.current + 400) landingAtRef.current = 0; }, 1500);
    Promise.all([measureWin(rootRef), measureWin(ringRef)]).then(([root, ring]) => {
      if (!root || !ring) return;
      // Ring scrolled out of view: no flight to an invisible target (the button's
      // check and the count still confirm the dose).
      if (ring.y + ring.h < root.y || ring.y > root.y + root.h) { landingAtRef.current = 0; return; }
      fly.value = {
        sx: btnRect.x - root.x + btnRect.w / 2 - 5, sy: btnRect.y - root.y + btnRect.h / 2 - 6,
        ex: ring.x - root.x + ring.w / 2 - 5, ey: ring.y - root.y + ring.h / 2 - 6,
      };
      flyK.value = 0;
      flyK.value = withDelay(LIFT, withTiming(1, { duration: FLIGHT }));
    });
  }

  function skipYesterdayRow(protocolId, skip) {
    const skipped = recordSkipPending(protocolId, { dayKey: skip.dayKey, slotMs: skip.slotMs });
    fetchPendingYesterday();
    return skipped && skipped.logId ? [skipped.logId] : [];
  }

  const ringArcProps = useAnimatedProps(() => ({ strokeDashoffset: RING_CIRC * (1 - ringFrac.value) }));
  const ringPulseProps = useAnimatedProps(() => {
    const k = ringPulse.value;
    return { r: RING_R + pulseGrow.value * (1 - (1 - k) * (1 - k)), opacity: k > 0 && k < 1 ? 0.5 * (1 - k) : 0 };
  });
  const flyStyle = useAnimatedStyle(() => {
    const k = flyK.value;
    if (k <= 0 || k >= 1) return { opacity: 0 };
    const f = fly.value, e = eInOutSine(k), u = 1 - e;
    const cx = (f.sx + f.ex) / 2, cy = Math.min(f.sy, f.ey) - 70;
    return {
      opacity: 1,
      transform: [
        { translateX: u * u * f.sx + 2 * u * e * cx + e * e * f.ex },
        { translateY: u * u * f.sy + 2 * u * e * cy + e * e * f.ey },
        { scale: 1 - 0.3 * e },
      ],
    };
  });
  const pctFmt = (v) => { 'worklet'; return totalDoses > 0 ? Math.round(v * 100) + '%' : '—'; };
  const intFmt = (v) => { 'worklet'; return String(Math.round(v)); };
  const dosesWord = t('today_doses');
  const subFmt = (v) => { 'worklet'; return Math.round(v) + ' / ' + totalDoses + ' ' + dosesWord; };
  const takenLabel = t('today_taken');

  // Order the daily list purely by "what's next to take" across all compounds:
  // overdue/now → later today → tomorrow → in 2 days … (see nextDoseAt). A dose
  // already taken today sorts by its NEXT dose, not to the bottom.
  const dailyOrder = [...protocols].sort((a, b) =>
    nextDoseAt(a, takenCounts[a.id] || 0, new Date()) - nextDoseAt(b, takenCounts[b.id] || 0, new Date())
  );
  // Today's cards, bucketed by the NEXT dose moment. nextDoseAt already accounts for doses
  // taken today, so once you take today's dose the protocol advances to its next dose
  // instead of lingering as "taken".
  const startOfToday = new Date(todayDate); startOfToday.setHours(0, 0, 0, 0);
  const bucketDay = (p) => {
    const at = nextDoseAt(p, takenCounts[p.id] || 0, todayDate);
    if (!isFinite(at)) return Infinity;
    const d = new Date(at); d.setHours(0, 0, 0, 0);
    return Math.round((d - startOfToday) / 86400000);
  };
  // DV-129 (DL-12, AD-79 item 12, option A): a skip counts as resolved — a card whose every slot of
  // today is Taken or Skipped leaves the list, and its skipped lines go inside the caught-up card
  // (lib/dosePageState caughtUpPlan). nextDoseAt counts Taken only, so it cannot decide this alone.
  const caught = caughtUpPlan({ cards: dailyOrder.filter(p => bucketDay(p) <= 0), logs: todayRows, nowMs: Date.now() });
  const todayCards = caught.open;
  const caughtSkipped = caught.skipped;
  // A-134: Tomorrow / Next 5 days are dose slots (lib/schedule upcomingAgenda): Tomorrow lists
  // every dose due tomorrow, also a daily dose still open today (prototype foldRow 'tom'), and
  // the counts are doses (DL-11, DV-037). Past day 6 only "N more later" (the Protocols tab).
  const agenda = upcomingAgenda(protocols, todayDate);
  const tomorrowCards = agenda.tomorrow;
  const next5Cards = agenda.next5;
  const laterCount = agenda.laterCount;
  // Doses were due today and all handled (taken or skipped) → show a positive "all done" note
  // instead of an empty Today section; a skipped dose's line sits inside it (DV-129).
  const allDoneToday = todayCards.length === 0 && totalCount > 0;

  // ── Today alerts ─────────────────────────────────────────────
  // Pending, actionable reminders shown under the streak — NOT the daily doses
  // (those live in the Today list). Each is tappable and deletable.
  const alerts = useMemo(() => {
    const list = [];
    const nowMs = Date.now();
    // 1) Reality-check weigh-in (open check-in awaiting the second weight).
    if (rcStart && !(alertSnooze.reality_check && nowMs < alertSnooze.reality_check)) {
      const remind = new Date(rcStart.date + 'T12:00:00');
      remind.setDate(remind.getDate() + REALITY_CHECK_DAYS);
      const dateDue = nowMs >= remind.getTime();
      // The real state when known (lib/realityCheckRules checkAlert); the date alone otherwise.
      // DV-058 (DL-26): a ready check says what Progress will show — the result is Premium (locked), or
      // the check ended without a number (no_result; it closes once seen on Progress).
      const a = rcNow ? checkAlert(rcNow.outcome, rcNow.run, rcNow) : null;
      const kind = a ? a.body : (dateDue ? 'due' : 'when');
      const body = kind === 'due' ? t('today_alert_rc_due')
        : kind === 'locked' ? t('today_alert_rc_locked')
        : kind === 'no_result' ? t('today_alert_rc_no_result')
        : kind === 'ready' ? t('today_alert_rc_ready')
        : t('today_alert_rc_when').replace('{date}', formatDate(remind, language, 'dayMonth'));
      if (todayShowsCheckAlert(kind)) list.push({
        id: 'reality_check', iconName: 'calc_trend', due: kind !== 'when',
        title: t('today_alert_rc_title'),
        body,
        // Lands on the reality check itself: Progress, scrolled to its card (pre-build pass m6).
        onPress: () => navigation.navigate('Progress', { focus: 'reality' }),
        snoozeId: 'reality_check',
      });
    }
    // 0) Offline with changes not backed up yet (A-46 extension). Tapping it tries a sync.
    // DV-134: its snooze round now works like every other alert's.
    if (offlinePending && !(alertSnooze.offline_pending && nowMs < alertSnooze.offline_pending)) {
      list.push({
        id: 'offline_pending', iconName: 'repeat', due: false,
        title: t('today_alert_offline_title'),
        body: t('today_alert_offline_body'),
        onPress: () => requestSync(),
        snoozeId: 'offline_pending',
      });
    }
    // 2) Bloodwork due (~6 months since the last logged test).
    if (latestLabDate && !(alertSnooze.bloodwork_due && nowMs < alertSnooze.bloodwork_due)) {
      const days = Math.floor((nowMs - new Date(latestLabDate + 'T12:00:00').getTime()) / 86400000);
      if (days >= BLOODWORK_INTERVAL_DAYS) {
        list.push({
          id: 'bloodwork_due', iconName: 'droplet', due: true,
          title: t('today_alert_blood_title'),
          body: t('today_alert_blood_body').replace('{months}', String(Math.max(6, Math.round(days / 30)))),
          onPress: () => navigation.navigate('Body', { initialSection: 'labs' }),
          snoozeId: 'bloodwork_due',
        });
      }
    }
    // 3) Supply low (an active vial, or DV-092 a capsule / tablet bottle, with only a few doses left).
    if (!(alertSnooze.supply_low && nowMs < alertSnooze.supply_low)) {
      const low = [];
      for (const p of protocols) {
        const v = vials[p.id];
        const { remaining: rem, low: isLow } = p.type === 'oral' ? bottleState(p) : (v ? supplyState(v, p) : {}); // the ONE rule (S-05; DV-092 bottles)
        if (isLow) low.push({ name: p.compound_id ? t(p.compound_id) : p.name, rem, protocolId: p.id });
      }
      if (low.length) {
        low.sort((a, b) => a.rem - b.rem);
        // DV-089: one protocol named → its page (as the push and the expiry alert); several → the list.
        const lowTarget = vialAlertTarget(low);
        list.push({
          id: 'supply_low', iconName: 'syringe', due: true,
          title: t('today_alert_supply_title'),
          body: low.length === 1
            ? t(pluralKey('today_alert_supply_one', low[0].rem, language)).replace('{name}', low[0].name).replace('{n}', String(low[0].rem))
            : low.length <= 3
              ? t('today_alert_supply_list').replace('{names}', low.map(x => x.name).join(', '))
              : t('today_alert_supply_many').replace('{count}', String(low.length)),
          onPress: () => navigation.navigate(lowTarget.screen, lowTarget.params),
          snoozeId: 'supply_low',
        });
      }
    }
    // 4) Vial expiring soon (recon: mix date + validity; rtu: box expiry date).
    if (!(alertSnooze.vial_expiry && nowMs < alertSnooze.vial_expiry)) {
      const exp = [];
      for (const p of protocols) {
        const v = vials[p.id];
        if (!v) continue;
        // DV-018: the one owner (lib/vialExpiry vialDaysLeft; a box date is good through that day).
        const daysLeft = vialDaysLeft(v, p, new Date(nowMs));
        if (daysLeft != null && daysLeft <= VIAL_EXPIRY_SOON_DAYS) {
          exp.push({ name: p.compound_id ? t(p.compound_id) : p.name, daysLeft, protocolId: p.id });
        }
      }
      if (exp.length) {
        exp.sort((a, b) => a.daysLeft - b.daysLeft);
        const soonest = exp[0];
        const body = exp.length === 1
          ? (soonest.daysLeft <= 0
              ? t('today_alert_vial_expired_one').replace('{name}', soonest.name)
              : t(pluralKey('today_alert_vial_expiry_days', soonest.daysLeft, language)).replace('{name}', soonest.name).replace('{n}', String(soonest.daysLeft)))
          : t('today_alert_vial_expiry_many').replace('{count}', String(exp.length));
        // A-132: one vial opens that protocol's page (its "New vial"); several open the list.
        const target = vialAlertTarget(exp);
        list.push({
          id: 'vial_expiry', iconName: 'clock', due: true,
          title: t('today_alert_vial_title'), body,
          onPress: () => navigation.navigate(target.screen, target.params),
          snoozeId: 'vial_expiry',
        });
      }
    }
    // Founder 2026-10-07 (council 3 decision 2): Silent mode is on — nothing else will arrive.
    if (remindersSilent && !(alertSnooze.reminders_silent && nowMs < alertSnooze.reminders_silent)) {
      list.push({
        id: 'reminders_silent', iconName: 'mute', due: true,
        title: t('today_alert_silent_title'),
        body: t('today_alert_silent_body'),
        onPress: () => navigation.navigate('ReminderCheck'),
        snoozeId: 'reminders_silent',
      });
    }
    // Decision 3: two or more reminder warnings at once are ONE card. A-112 SP-6: every card opens
    // "Make sure your reminders arrive" (at its item); Battery optimized joins them.
    const warnings = reminderWarnings({ blocked: remindersBlocked, late: remindersLate, stop: remindersStop, stale: refreshStale, battery: remindersBattery, window: !!remindersWindow });
    if (warnings.length >= 2 && !(alertSnooze.reminders_combined && nowMs < alertSnooze.reminders_combined)) {
      list.push({
        id: 'reminders_combined', iconName: 'warning', due: true,
        title: t('today_alert_combined_title').replace('{n}', String(combinedFixCount(warnings, remindersHealth))),
        body: t('today_alert_combined_body'),
        onPress: () => navigation.navigate('ReminderCheck'),
        snoozeId: 'reminders_combined',
      });
    }
    if (warnings.length < 2) {
    // 5) Reminders blocked (RC-6, founder 2026-10-05 "1 B"): a readable phone setting stops them.
    if (remindersBlocked && !(alertSnooze.reminders_blocked && nowMs < alertSnooze.reminders_blocked)) {
      list.push({
        id: 'reminders_blocked', iconName: 'warning', due: true,
        title: t('today_alert_reminders_title'),
        body: t('today_alert_reminders_body'),
        onPress: () => navigation.navigate('ReminderCheck'),
        snoozeId: 'reminders_blocked',
      });
    }
    // 6) Reminders may be late (A-106, founder 2026-10-07): Android "Alarms & reminders" is off, so
    // every reminder can arrive up to 1 h late. Opens the screen at that item (A-112 SP-6).
    if (remindersLate && !(alertSnooze.reminders_late && nowMs < alertSnooze.reminders_late)) {
      list.push({
        id: 'reminders_late', iconName: 'clock', due: true,
        title: t('today_alert_late_title'),
        body: t('today_alert_late_body'),
        onPress: () => navigation.navigate('ReminderCheck', { focus: 'alarms' }),
        snoozeId: 'reminders_late',
      });
    }
    // A-112 SP-6 (founder: "até todos os campos OK"): DoseTrace's battery is optimized, so Android can
    // delay reminders. Opens the screen at the Battery item.
    if (remindersBattery && !(alertSnooze.reminders_battery && nowMs < alertSnooze.reminders_battery)) {
      list.push({
        id: 'reminders_battery', iconName: 'calc_bolt', due: true,
        title: t('today_alert_battery_title'),
        body: t(isSamsung(remindersHealth && remindersHealth.manufacturer) ? 'today_alert_battery_body_samsung' : 'today_alert_battery_body'),
        onPress: () => navigation.navigate('ReminderCheck', { focus: 'battery' }),
        snoozeId: 'reminders_battery',
      });
    }
    // 7) Reminders may stop (A-110 RG-5): "Pause app activity if unused" is on, so after months without
    // opening the app Android can freeze it and drop its reminders. Opens the screen at that item.
    if (remindersStop && !(alertSnooze.reminders_stop && nowMs < alertSnooze.reminders_stop)) {
      list.push({
        id: 'reminders_stop', iconName: 'pause', due: true,
        title: t('today_alert_stop_title'),
        body: t('today_alert_stop_body'),
        onPress: () => navigation.navigate('ReminderCheck', { focus: 'hibernation' }),
        snoozeId: 'reminders_stop',
      });
    }
    // 8) The background refresh is more than 2 days late (A-110 RG-5): Android is holding DoseTrace.
    if (refreshStale > 0 && !(alertSnooze.reminders_stale && nowMs < alertSnooze.reminders_stale)) {
      list.push({
        id: 'reminders_stale', iconName: 'refresh', due: true,
        title: t('today_alert_stale_title').replace('{n}', String(refreshStale)),
        body: t('today_alert_stale_body'),
        onPress: () => navigation.navigate('ReminderCheck', { focus: 'refresh' }), // the full check has the refresh row (council 3)
        snoozeId: 'reminders_stale',
      });
    }
    // 9) AD-87 A (picture ad87a-reminder-window-end, founder 2026-10-20): iPhone keeps 64 reminders, so
    // even the window this open renewed ends within 2 days ("Reminders set until Thursday"). Bell,
    // alert dot, Remind me later; opens the Reminder check like the other reminder alerts.
    if (remindersWindow && !(alertSnooze.reminders_window && nowMs < alertSnooze.reminders_window)) {
      list.push({
        id: 'reminders_window', iconName: 'bell', due: true,
        title: windowAlertTitle(remindersWindow, t, language),
        body: t('today_alert_window_body'),
        onPress: () => navigation.navigate('ReminderCheck'),
        snoozeId: 'reminders_window',
      });
    }
    }
    return list;
  }, [rcStart, rcNow, latestLabDate, protocols, vials, alertSnooze, language, offlinePending, remindersBlocked, remindersLate, remindersStop, refreshStale, remindersSilent, remindersBattery, remindersWindow, remindersHealth]);

  function formatTimeAMPM(time24) {
    return formatTime(time24, language, timeFormat);
  }

  // A-78: a multi-dose slot's time on the card ("Take 20:00 dose"); null for a once-a-day
  // protocol or a slot without a reminder time. The slot itself comes from cardPlan (the
  // next OPEN slot — a skipped slot counts as filled), as do the card's Due tag and buttons.
  function slotTakeLabel(p, slot) {
    if (!slot || (p.doses_per_day || 1) <= 1 || !Number.isFinite(slot.slotMs)) return null;
    return formatTimeAMPM(new Date(slot.slotMs).toTimeString().slice(0, 5));
  }

  // Calculate progress "Day X of Y"
  function getProgress(p) {
    if (!p.start_date || !p.schedule_total) return null;
    const start = new Date(p.start_date + 'T00:00:00');
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const interval = p.interval_days || 1;
    const daysSinceStart = Math.floor((now - start) / (1000 * 60 * 60 * 24));
    const currentDose = Math.floor(daysSinceStart / interval) + 1;
    const capped = Math.min(Math.max(currentDose, 1), p.schedule_total);
    return { current: capped, total: p.schedule_total };
  }

  // ── Book layout: a tapped dose on the right page (S-26 BK-16, A-115) ─────────────
  // A tapped dose is ONE slot: its protocol, its day and its scheduled time (dosePageKey), so
  // a twice-daily protocol's 08:00 and 20:00, and yesterday's pending 20:00, are different
  // items. The protocol's own page opens on the left (renderDosePage, FT-3); Skip / Mark taken
  // / Undo stay on the dose card (right page).
  const pickedDose = book && typeof bookSel === 'string' && bookSel.startsWith('dose:') && bookParams && bookParams.protocolId != null
    ? bookParams : null;
  const todayKey = localDayKey(Date.now());
  // DV-036 (DL-10, AD-79 item 9): a reminder's body tap (a focus without My Protocols' take) —
  // its own slot open (the focus card takes it as the reminder's button would) or already logged
  // (a toast says when). lib/dosePageState reminderFocus.
  const reminderPlan = (() => {
    if (!notifFocus || notifFocus.take) return null;
    const p = protocols.find((x) => x.id === notifFocus.protocolId);
    if (!p) return null;
    const r = reminderFocus({ protocol: p, logs: todayRows, focus: notifFocus, nowMs: Date.now() });
    return r ? { ...r, protocol: p } : null;
  })();
  // A-44: today's dose its reminder named, while it is still open (a dose already logged, or
  // one for another day, is not pulled up). Yesterday's pending slot is highlighted in place.
  const focusCard = (() => {
    if (!notifFocus || (notifFocus.dayKey && notifFocus.dayKey !== todayKey)) return null;
    const p = todayCards.find((x) => x.id === notifFocus.protocolId);
    if (!p) return null;
    if (!notifFocus.take) return reminderPlan && reminderPlan.kind === 'open' ? p : null;
    return cardPlan({ protocol: p, logs: todayRows, nowMs: Date.now() }).next ? p : null;
  })();
  // Early dose (docs/specs/early-dose-guard.md, option B): today's doses split into "Agora" (due
  // within 2 h, late or untimed: the full cards) and "Mais tarde hoje" (one row each, Concluir asks).
  // Computed in render from the clock, so the minute tick (useClock) moves 20:00 up at 18:00. The
  // reminder's dose stays on top, outside both.
  const doseSplit = splitTodayDoses({ cards: todayCards.filter(p => !focusCard || p.id !== focusCard.id), logs: todayRows, nowMs: Date.now() });
  const nowCards = doseSplit.now;
  const laterDoses = doseSplit.later;
  // DV-036 (AD-79 item 9, option A): the reminder's dose was already logged (e.g. from the
  // notification's own button) → the ink toast says so, with the time, for a few seconds. Once per
  // tap, and only for a row written BEFORE the tap (nonce = the tap's time): a take or skip from the
  // focus card afterwards never says "already"; a row that arrives a moment late (a sync, the
  // headless button) still does.
  const focusNoticeRef = useRef(null);
  useEffect(() => {
    if (!ready.doses || !notifFocus || notifFocus.take || focusNoticeRef.current === notifFocus.nonce) return;
    if (!reminderPlan || reminderPlan.kind !== 'logged') return;
    if (Number.isFinite(notifFocus.nonce) && Date.parse(reminderPlan.loggedAt) > notifFocus.nonce) return;
    focusNoticeRef.current = notifFocus.nonce;
    const pr = reminderPlan.protocol;
    const name = pr.compound_id ? t(pr.compound_id) : pr.name;
    const d = new Date(reminderPlan.loggedAt);
    const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const text = t(reminderPlan.outcome === 'Skipped' ? 'today_focus_already_skipped' : 'today_focus_already_taken')
      .replace('{name}', name).replace('{time}', formatTimeAMPM(hhmm));
    clearTimeout(focusNoticeT.current);
    setFocusNotice(text);
    focusNoticeT.current = setTimeout(() => setFocusNotice(null), 6000);
  }, [ready.doses, notifFocus, reminderPlan && reminderPlan.kind]); // eslint-disable-line react-hooks/exhaustive-deps
  const isFocusPend = (item) => !!(notifFocus && notifFocus.dayKey && notifFocus.dayKey !== todayKey
    && item.protocolId === notifFocus.protocolId && (notifFocus.slotMs == null || item.slotMs === notifFocus.slotMs));
  doseFocusOpenRef.current = !!focusCard || (Array.isArray(pendingYest) && pendingYest.some(isFocusPend)); // A-163
  // A-42: My Protocols' Mark complete opens Today on the dose with take: Today runs its own
  // take once (yesterday-or-today question, the site question, the vial, Undo) — no new rules.
  const takenFocusRef = useRef(null);
  useEffect(() => {
    if (!notifFocus || !notifFocus.take || takenFocusRef.current === notifFocus.nonce) return;
    if (notifFocus.dayKey && notifFocus.dayKey !== todayKey) {
      const item = pendingYest.find(isFocusPend);
      if (item) { takenFocusRef.current = notifFocus.nonce; takePending(item); }
      return;
    }
    if (!focusCard) return;
    const cp = cardPlan({ protocol: focusCard, logs: todayRows, nowMs: Date.now() });
    if (!cp.next) return;
    takenFocusRef.current = notifFocus.nonce;
    // WG-11: a widget take is the dose's time at the TAP (the link names it), not the seconds later Today opened.
    handleTake(focusCard, null, 0, { slot: cp.next, ...(Number.isFinite(notifFocus.tapMs) ? { tapMs: notifFocus.tapMs } : {}) });
  }, [notifFocus, focusCard, pendingYest]); // eslint-disable-line react-hooks/exhaustive-deps
  const isPickedDose = (protocolId, dayKey, slotMs) => !!pickedDose
    && String(pickedDose.protocolId) === String(protocolId) && pickedDose.dayKey === dayKey
    && (slotMs === undefined || pickedDose.slotMs === slotMs);

  function openDoseSlot(protocolId, dayKey, slotMs, ti = null) {
    bookSelect(dosePageKey(protocolId, dayKey, slotMs, ti), { protocolId, dayKey, slotMs, ti });
  }

  // The card opens the slot it offers: today's earliest open slot, else the last one (shown
  // with its logged state).
  function openDoseOnPage(p) {
    const slot = cardSlot({ protocol: p, logs: pageLogs, nowMs: Date.now() });
    if (!slot) { bookSelect('log'); return; }
    openDoseSlot(p.id, slot.dayKey, slot.slotMs, slot.ti);
  }

  // A Tomorrow / Next 5 days row opens that upcoming dose (info only).
  function openUpcomingOnPage(p, atMs) {
    const timed = sortedDoseTimes(p).length > 0;
    openDoseSlot(p.id, localDayKey(atMs), timed ? atMs : null, timed ? null : 0);
  }

  // BK-19: the embedded Dose log changed a row (Missed → Taken / Skipped, a site): Today's
  // cards, rings, Pending block and the dose page follow without switching tabs.
  // A-115: a note typed on the right page saves exactly like My Protocols does.
  function saveProtocolNote(id, note) {
    const trimmed = (note || '').trim();
    updateProtocol(id, { note: trimmed ? trimmed : null });
    clearDraft(noteDraftKey(id));
    setNoteTick((n) => n + 1);
    notifyDataChanged('protocol');
    requestSync();
    fetchProtocols();
  }

  // Copper this cycle (docs/specs/ghk-cu-copper.md CU-6, CU-8): the right page saves exactly like My Protocols.
  function saveCopper(id, fields) {
    updateProtocol(id, fields);
    notifyDataChanged('protocol');
    requestSync();
    fetchProtocols();
  }

  function afterLogChange() {
    setUndoData(prev => (prev && wasDeleted(prev.logId) ? null : prev)); // a dose deleted there: no Undo bar for it
    fetchProtocols(); // a delete gave a dose back to the vial / bottle
    fetchTodayLogs();
    fetchPendingYesterday();
    fetchStreakData();
    fetchProtocolStreaks();
    fetchLastSites();
    syncAllNotifications().catch(() => {}); // test build 3 council item 2: a Dose log change re-plans
  }


  // A-115 (founder 2026-10-07, picture a115): the right page ADDS to the left, never repeats. A tapped
  // dose opens its protocol's page — everything My Protocols shows, with the app's own syringe; with no
  // mixed vial it says why under the name, draws no syringe and no vial block, and offers + Add vial;
  // tablets / capsules with no bottle size get the bottle wording and + Add bottle (the dose step in
  // My Protocols). Skip / Mark taken stay on the dose card; Delete is not offered here; Edit and the
  // refill sheets open in My Protocols. Fold Today layout (founder 2026-11-17, docs/specs/
  // fold-today-layout.md FT-3): the doses moved to the right page, so this page opens on the LEFT,
  // with "‹ Registro de doses" back. Nothing tapped: null (the left page is the Dose log).
  function renderDosePage() {
    const p = pickedDose ? protocols.find(x => String(x.id) === String(pickedDose.protocolId)) : null;
    if (!p) return null;
    const vial = vials[p.id];
    const toProtocol = () => navigation.navigate('Protocols', { openProtocolId: p.id });
    const sn = supplyNotice(p, vial);
    // FR-3: why the supply is missing, under the name and tags, with the fix (lib/supplyNotice.js).
    const nt = sn === 'vial'
      ? { title: t('today_novial_title'), body: t('today_novial_body'), add: t('today_add_vial'), onAdd: () => showVialPromptFor(p) }
      : sn === 'bottle'
        // The bottle size lives on the dose step of the protocol's edit sheet in My Protocols; the sheet
        // scrolls to that field and focuses it (A-115 "A", founder 2026-10-16).
        ? { title: t('today_nobottle_title'), body: t('today_nobottle_body'), add: t('today_add_bottle'), onAdd: () => navigation.navigate('Protocols', { openProtocolId: p.id, editStep: 3, focusField: 'container' }) }
        : null;
    const noticeEl = nt ? (
      <View style={s.noVial}>
        <WholeWordText style={s.noVialTitle}>{nt.title}</WholeWordText>
        <WholeWordText style={s.noVialBody}>{nt.body}</WholeWordText>
        <TouchableOpacity style={s.noVialBtn} onPress={nt.onAdd} accessibilityRole="button">
          <WholeWordText style={s.noVialBtnText}>{nt.add}</WholeWordText>
        </TouchableOpacity>
      </View>
    ) : null;
    return (
      <>
        <View style={s.pageHead}>
          <TouchableOpacity style={s.pageBack} onPress={() => bookSelect('log')} accessibilityRole="button" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <WholeWordText style={s.pageBackText} numberOfLines={1}>‹ {t('log_title')}</WholeWordText>
          </TouchableOpacity>
          <TouchableOpacity style={s.pageEdit} onPress={toProtocol} accessibilityRole="button">
            <WholeWordText style={s.pageEditText}>{t('protocols_edit')}</WholeWordText>
          </TouchableOpacity>
        </View>
        <ScrollView {...pageLift.scrollProps} showsVerticalScrollIndicator={false} contentContainerStyle={s.pageScroll}>
          <ProtocolDetail
            key={p.id}
            p={p} vial={vial}
            withoutVial={sn === 'vial'}
            notice={noticeEl}
            openEdit={toProtocol}
            onEndDate={toProtocol}
            deleteProtocol={null}
            onSaveNote={saveProtocolNote} onRefill={toProtocol} onRefillVial={p.type === 'recon' ? () => showVialPromptFor(p) : toProtocol} onEditVial={toProtocol} onZoom={toProtocol}
            draft={getDraft(noteDraftKey(p.id))}
            onDraft={(id, text) => { if (text == null) clearDraft(noteDraftKey(id)); else setDraft(noteDraftKey(id), text); setNoteTick((n) => n + 1); }}
            onNoteFocus={pageLift.liftField}
            copperLogs={getProtocolTakenLogs(p.id)} onCopperSave={saveCopper}
            t={t}
          />
          {pageLift.spacer}
        </ScrollView>
      </>
    );
  }

  // Draw to {n} units for a reconstituted dose with a mixed vial — the ONE computation the
  // Today card and the book layout's dose page (BK-3) both draw from.
  function doseDraw(p) {
    const vial = vials[p.id];
    const draw = p.type === 'recon' && vial ? computeDraw({
      type: p.type, amount: p.amount, water: p.water, dose: p.dose, doseUnit: p.dose_unit, unit: p.unit,
      concentration: p.concentration, concentrationUnit: p.concentration_unit, syringe_size: p.syringe_size,
    }) : null;
    return { draw, syr: p.syringe_size || 100 };
  }

  // Today v2.1 dose card (founder 2026-09-29): the whole card opens the protocol; Skip and
  // Mark taken on the card; an outline "Due" tag; Draw to {n} units + the syringe to scale
  // for a reconstituted dose with a mixed vial (the same computeDraw as Protocols, with its
  // over-capacity warning); every item main showed stays (dose, frequency, time, skipped /
  // partial lines, Day X of Y, last site, protocol streak, vial line or + Add vial).
  // In the book layout (S-26) a tap on the card opens the dose on the right page instead.
  // Rendered as a plain function so React doesn't remount the subtree on every render.
  function renderDoseCard(p, opts = {}) {
    const dosesTakenToday = takenCounts[p.id] || 0;
    const dosesNeeded = expectedDosesOn(p, new Date());
    const vial = vials[p.id];
    // A-78 (founder 2026-10-01): the card's slots from today's rows. A skipped slot counts as
    // filled: the time label, Due and the main Mark taken / Skip are for the next OPEN slot
    // (none when every slot is Taken or Skipped); each skipped slot has its own line.
    const cp = cardPlan({ protocol: p, logs: todayRows, nowMs: Date.now() });
    const nextTime = slotTakeLabel(p, cp.next);
    const progress = getProgress(p);
    const pStreak = protocolStreaks[p.id] || 0;
    const due = cp.due;
    const lastSite = lastSiteByProtocol[p.id];
    const lastSiteName = lastSite ? describeStored(lastSite.stored, t) : null;
    const name = p.compound_id ? t(p.compound_id) : p.name;
    const { draw, syr } = doseDraw(p);
    // A-166: the arithmetic under the computed draw; the star only when there is a note.
    const drawNote = draw && draw.drawUnits && !draw.unitMismatch ? volumeNote(p, draw, syr, t, language) : null;
    // BK-8: the dose open on the right page has an ink outline (book layout only). The card is
    // today's dose of this protocol; yesterday's pending slot is selected on its own row.
    const picked = book && isPickedDose(p.id, todayKey);
    return (
      <View key={p.id} style={[s.dose, (picked || opts.highlight) && s.dosePicked]} onLayout={opts.highlight ? undefined : (e) => { measureRef.current.cards[p.id] = e.nativeEvent.layout.height; scheduleMould(); }}>
        {/* Today redesign part 5 (prototype card()): dot, name, the amount in Geist Mono with
            " · Daily" in ink2; the time with the drawn arrow; "Due" once due, a grey
            "reminder" tag before it (when a reminder time is set). */}
        <TouchableOpacity
          style={s.dtop}
          activeOpacity={0.7}
          onPress={() => (book ? openDoseOnPage(p) : navigation.navigate('Protocols', { openProtocolId: p.id }))}
          accessibilityRole="button"
          accessibilityState={book ? { selected: picked } : undefined}
        >
          <View style={[s.ddot, { backgroundColor: displayColor(p.color) || colors.data }]} />
          <View style={s.dinfo}>
            <WholeWordText style={s.dname}>{name}</WholeWordText>
            <WholeWordText style={s.dfreq}><Text style={s.damt}>{decimalText(p.dose, language)}{'\u00A0'}{unitText(p.dose_unit, language)}</Text> · {frequencyLabelFor(p.interval_days, t)}</WholeWordText>
          </View>
          <View style={s.dright}>
            <View style={s.dtimeRow}>
              {p.reminder_time ? (
                <WholeWordText style={s.dtime}>{p.reminder_time.split(',').filter(Boolean).map(t24 => formatTimeAMPM(t24)).join(' · ')}</WholeWordText>
              ) : null}
              <RowChevron color={colors.tick} />
            </View>
            {due ? (
              <View style={s.dueTag}>
                <View style={s.dueDot} />
                <WholeWordText style={s.dueText}>{t('today_due')}</WholeWordText>
              </View>
            ) : cp.next && p.reminder_time ? (
              <View style={s.tagLater}>
                <WholeWordText style={s.tagLaterText}>{t('today_reminder_tag')}</WholeWordText>
              </View>
            ) : null}
          </View>
        </TouchableOpacity>
        {cp.skipped.map((sk) => {
          // A-78: "Skipped — you can still log it" per skipped slot (prototype: right under the
          // card's top, ink2); its Mark taken logs THAT dose (the Skipped row turns Taken at the
          // tap time; the site question first for an injectable). A twice-daily card names the
          // slot by its time.
          const skTime = (p.doses_per_day || 1) > 1 && Number.isFinite(sk.slotMs)
            ? formatTimeAMPM(new Date(sk.slotMs).toTimeString().slice(0, 5)) : null;
          return (
            <View key={`sk-${sk.flipRowId}`} style={s.skipLine}>
              <WholeWordText style={s.skipLineText}>{skTime ? `${skTime} · ` : ''}{t('today_skipped_today')}</WholeWordText>
              {sk.canTake && (
                <TouchableOpacity
                  style={s.skipLineBtn}
                  onPress={() => { lightHaptic(); handleTake(p, null, 0, { slot: sk }); }}
                  accessibilityRole="button"
                  accessibilityLabel={skTime ? `${t('today_mark_taken')}, ${skTime}` : t('today_mark_taken')}
                >
                  <WholeWordText style={s.skipLineBtnText}>{t('today_mark_taken')}</WholeWordText>
                </TouchableOpacity>
              )}
            </View>
          );
        })}
        {dosesTakenToday > 0 && dosesNeeded > 1 && <WholeWordText style={s.dsub}>{dosesTakenToday}/{dosesNeeded} {t('today_taken_partial')}</WholeWordText>}
        {draw && draw.drawUnits && !draw.unitMismatch && (
          <View style={s.draw}>
            <View style={s.drawHead}>
              <WholeWordText style={s.drawLabel}>{t('protocols_syringe_draw_to')}</WholeWordText>
              <WholeWordText style={s.drawVal}>{drawLine(draw, syr, language).big}<Text style={s.drawUnit}>{drawLine(draw, syr, language).small}</Text>{drawNote ? <Text style={s.calcMark}>*</Text> : null}</WholeWordText>
            </View>
            <SyringeScale units={Number(draw.drawUnits)} size={syr} width={290} />
            {draw.exceedsSyringe && (
              <WholeWordText style={s.drawWarn}>{exceedsMessage(t, draw, syr, language)}</WholeWordText>
            )}
            {/* A-166: the computed draw is starred; its arithmetic in the user's numbers. */}
            {drawNote ? <WholeWordText style={s.calcNote}>{drawNote}</WholeWordText> : null}
            {drawNote ? <WholeWordText style={s.calcNote}>{t('today_calc_line')}</WholeWordText> : null}
          </View>
        )}
        {/* Part 7: Day X of Y, the last site (full name) and the streak on one line that
            wraps when there is no room (prototype .meta r-foot). */}
        {(progress || lastSiteName || pStreak > 0) && (
          <View style={s.dmeta}>
            {progress && (
              <WholeWordText style={s.dmetaText}>{t('today_day_of').replace('{current}', progress.current).replace('{total}', progress.total)}</WholeWordText>
            )}
            {lastSiteName && (
              <WholeWordText style={s.dmetaText}>
                {(lastSite.daysAgo === 0 ? t('today_last_site_today') : t('today_last_site')).replace('{site}', lastSiteName).replace('{days}', String(lastSite.daysAgo))}
              </WholeWordText>
            )}
            {pStreak > 0 && (
              <View style={s.dmetaRow}>
                <FeatureIcon name="flame" size={14} color={colors.attention} />
                <WholeWordText style={s.dmetaText}>{pStreak} {t(pluralKey('today_streak_doses', pStreak, language))}</WholeWordText>
              </View>
            )}
          </View>
        )}
        {p.type === 'recon' && vial && (() => {
          const capacity = vialCapacity(vial, p); // DV-121: the one owner (lib/supplyLow)
          const remaining = capacity ? Math.max(0, capacity - (vial.doses_taken || 0)) : null;
          const daysLeft = vialDaysLeft(vial, p, new Date()); // DV-018: the one owner
          // A-132 screen 2 = A: past its window → "+ New vial", same type as "+ Add vial".
          const pastWindow = vialPastWindow(p, vial, new Date());
          return (
            <View style={s.vialRow}>
              {/* Part 8: one cell per dose (prototype cells()), the remaining ones in data. */}
              {remaining != null && <VialCells total={capacity} left={remaining} />}
              <WholeWordText style={s.vialText}>
                {t('today_vial_mixed')} {formatVialDate(vial.mixed_on)}
                {remaining != null ? ` · ${vialRemainingLabel(remaining, t)}` : ''}
                {daysLeft != null ? ' · ' : ''}
                {daysLeft != null && (
                  // Q9 = B (founder, re-confirmed 2026-10-02 "dias coloridos"): coloured by deadline.
                  // DV-018: the one tone, shared with My Protocols (lib/vialExpiry vialDaysTone).
                  <Text style={vialDaysTone(daysLeft, colors)}>
                    {daysLeft <= 0 ? t('protocols_vial_past') : t(pluralKey('protocols_vial_days_left', daysLeft, language)).replace('{n}', String(daysLeft))}
                  </Text>
                )}
              </WholeWordText>
              {pastWindow && (
                <TouchableOpacity style={s.newVialBtn} onPress={() => showVialPromptFor(p)} accessibilityRole="button">
                  <DecoratedText style={s.addVialText}>{t('today_new_vial')}</DecoratedText>
                </TouchableOpacity>
              )}
            </View>
          );
        })()}
        {p.type === 'recon' && !vial && (
          <TouchableOpacity style={s.vialRow} onPress={() => showVialPromptFor(p)} accessibilityRole="button">
            <DecoratedText style={s.addVialText}>{t('today_add_vial')}</DecoratedText>
          </TouchableOpacity>
        )}
        {cp.next && (
          <View style={s.acts}>
            <TouchableOpacity style={s.btnSkip} onPress={() => skipDose(p, cp.next)} accessibilityRole="button">
              <Text style={s.btnSkipText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{t('today_skip')}</Text>
            </TouchableOpacity>
            <TakeButton
              key={`take-${p.id}-${dosesTakenToday}-${takeReset[p.id] || 0}-${cp.next.slotMs != null ? cp.next.slotMs : `i${cp.next.ti}`}`}
              label={nextTime ? t('today_take_time').replace('{time}', nextTime) : t('today_mark_taken')}
              takenLabel={takenLabel}
              onTake={(rect) => handleTake(p, rect, 0, { slot: opts.takeSlot || cp.next, cancelUpTo: opts.cancelUpTo })}
              askFirst={needsSiteQuestion(p.type, p)}
              confirmFirst={isEarlyTake((opts.takeSlot || cp.next).slotMs, Date.now())}
              s={s}
              colors={colors}
            />
          </View>
        )}
      </View>
    );
  }

  // "Mais tarde hoje" (docs/specs/early-dose-guard.md, picture laterList()): the protocol's dot,
  // "name · time", "dose · em 11 h 50 min" and a small Concluir, which goes through the one take
  // (handleTake asks first: the dose is more than 2 h away). No Pular: the dose moves up to "Agora"
  // with its Pular 2 h before its time. The row opens the protocol, as the card does.
  function renderLaterRow({ protocol: p, slot }, i) {
    const name = p.compound_id ? t(p.compound_id) : p.name;
    const time = formatTimeAMPM(new Date(slot.slotMs).toTimeString().slice(0, 5));
    const amount = `${decimalText(p.dose, language)} ${unitText(p.dose_unit, language)}`;
    const inLabel = laterInLabel(slot.slotMs, Date.now(), t);
    const picked = book && isPickedDose(p.id, todayKey);
    return (
      <View key={`later-${p.id}`} style={[s.earlyRow, i > 0 && s.earlyRowSep, picked && s.earlyRowPicked]}>
        <TouchableOpacity
          style={s.laterMain}
          activeOpacity={0.7}
          onPress={() => (book ? openDoseOnPage(p) : navigation.navigate('Protocols', { openProtocolId: p.id }))}
          accessibilityRole="button"
          accessibilityState={book ? { selected: picked } : undefined}
          accessibilityLabel={`${name}, ${time}, ${amount}, ${inLabel}`}
        >
          <View style={[s.updot, { backgroundColor: displayColor(p.color) || colors.data }]} />
          <View style={s.upMain}>
            <WholeWordText style={s.upName} numberOfLines={2}>{name} · {time}</WholeWordText>
            <WholeWordText style={s.upAmt}><Text style={s.upAmtVal}>{amount}</Text> · {inLabel}</WholeWordText>
          </View>
        </TouchableOpacity>
        <TouchableOpacity
          style={s.skipLineBtn}
          onPress={() => { lightHaptic(); handleTake(p, null, 0, { slot }); }}
          accessibilityRole="button"
          accessibilityLabel={`${t('today_mark_taken')}, ${name}, ${time}`}
        >
          <WholeWordText style={s.skipLineBtnText}>{t('today_mark_taken')}</WholeWordText>
        </TouchableOpacity>
      </View>
    );
  }

  // Tomorrow / Next 5 days: one list, each part folded with its count; open → rows (Today
  // redesign part 12, prototype foldRow() / uprow()): the drawn fold arrow, "1 dose", the day
  // and time stacked on the left, the amount in Geist Mono, the row arrow; "N more scheduled
  // later" is the last row of the list.
  function foldRow(key, title, items, extraRow = null) {
    if (!items.length) return null;
    const open = fold[key];
    return (
      <View key={key} style={key === 'n5' && tomorrowCards.length > 0 ? s.foldSep : null}>
        <TouchableOpacity style={s.foldHead} onPress={() => setFold(prev => ({ ...prev, [key]: !prev[key] }))} accessibilityRole="button" accessibilityState={{ expanded: open }}>
          <WholeWordText style={s.foldTitle}>{title}</WholeWordText>
          <WholeWordText style={s.foldCount}>{doseCountLabel(items.length, t)}</WholeWordText>
          <FoldChevron open={open} color={colors.ink3} />
        </TouchableOpacity>
        {open && items.map(({ p, at }) => {
          const d = new Date(at);
          const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
          // BK-16: in the book layout an upcoming dose opens on the right page, info only.
          const pickedUp = book && isPickedDose(p.id, localDayKey(at));
          return (
            <TouchableOpacity
              key={`${p.id}-${at}`}
              style={[s.upRow, pickedUp && s.upRowPicked]}
              onPress={() => (book ? openUpcomingOnPage(p, at) : navigation.navigate('Protocols', { openProtocolId: p.id }))}
              accessibilityRole="button"
              accessibilityState={book ? { selected: pickedUp } : undefined}
            >
              <View style={[s.upTimeCol, { minWidth: upColW }]}>
                {key === 'n5' && <WholeWordText style={[s.upDay, s.measureSelf]} numberOfLines={1} onLayout={onUpColLayout}>{formatDate(d, language, 'weekdayDayMonth')}</WholeWordText>}
                <WholeWordText style={s.upTime}>{formatTimeAMPM(hhmm)}</WholeWordText>
              </View>
              <View style={[s.updot, { backgroundColor: displayColor(p.color) || colors.data }]} />
              <View style={s.upMain}>
                <WholeWordText style={s.upName}>{p.compound_id ? t(p.compound_id) : p.name}</WholeWordText>
                <WholeWordText style={s.upAmt}><Text style={s.upAmtVal}>{decimalText(p.dose, language)}{'\u00A0'}{unitText(p.dose_unit, language)}</Text> · {frequencyLabelFor(p.interval_days, t)}</WholeWordText>
              </View>
              <RowChevron color={colors.tick} />
            </TouchableOpacity>
          );
        })}
        {open && extraRow}
      </View>
    );
  }

  // Part 16: the site sheet names the dose's time under its name — the time the dose is
  // written at (a pending dose: its slot; otherwise the tap, S-25).
  const siteQ = bodyMapTarget && bodyMapTarget.q;
  const siteMs = siteQ ? (siteQ.source === 'pending' && Number.isFinite(siteQ.slotMs) ? siteQ.slotMs : siteQ.tapMs) : null;
  const siteWhen = Number.isFinite(siteMs) ? formatTimeAMPM(new Date(siteMs).toTimeString().slice(0, 5)) : null;

  const skipSheet = skipAsk ? {
    title: t('today_skip_title'),
    body: t('today_skip_confirm').replace('{name}', skipAsk.name),
    buttons: [{ label: t('cancel'), kind: 'secondary' }, { label: t('today_skip'), kind: 'primary', onPress: skipAsk.onSkip }],
  } : null;

  const takenNames = todayTaken.map(l => {
    const pr = protocols.find(x => x.id === l.protocol_id);
    return pr ? (pr.compound_id ? t(pr.compound_id) : pr.name) : null;
  }).filter(Boolean);

  // FT-4 (replaces BK-9's left page): in the book layout the toasts sit on the right page, where the
  // dose buttons are, never across the fold. One column: exactly the old styles (toast === s).
  const toastOnRightPage = book ? { left: panes.left + panes.gutter + 12 } : null;
  const toast = book
    ? { undoBar: [s.undoBar, toastOnRightPage], takeNoticeBar: [s.takeNoticeBar, toastOnRightPage] }
    : s;

  // A-135: what this render draws, for the mould (counts and presence only).
  presentRef.current = { alerts: alerts.length, pending: pendingYest.filter((it) => protocols.some((x) => x.id === it.protocolId)).length, tracker: protocols.length > 0, empty: protocols.length === 0 && !loading, doses: protocols.length > 0 };
  doseIdsRef.current = nowCards.map((p) => p.id);
  const firstSkel = (plan.find((b) => !ready[SKEL_SECTION[b.key]]) || {}).key;
  const skel = (key) => (ready[SKEL_SECTION[key]] ? null : <SkeletonBlock spec={plan.find((b) => b.key === key)} first={key === firstSkel} />);

  // App search (logic 5): Pendente de ontem and Alertas are listed only while they exist.
  setTodayFlags({ pending: presentRef.current.pending > 0, alerts: presentRef.current.alerts > 0 });

  const headerEl = (
    <>
        {/* App search B2: the magnifier in the one corner of the five tab roots (SearchCorner). */}
        <View style={[s.header, s.headerRow, titleFit.stacked && HEADER_STACKED]}>
          <View style={[s.headerText, titleFit.stacked && TITLE_STACKED]}>
            <WholeWordText style={s.date}>{today}</WholeWordText>
            <Text style={titleFit.cap(s.title)}>{t('tab_today')}</Text>
          </View>
          <SearchCorner tab="Today" alignEnd={titleFit.stacked} onSlotLayout={titleFit.onSlotLayout} measure={titleFit.measure(s.title)} />
        </View>
    </>
  );
  const focusEl = (
    <>
        {/* A-135: no spinner. Each block below is its placeholder (SkeletonBlock, as tall as last
            time) until its own first reads are done, then its real content in the same place. */}
        {ready.doses && focusCard && (
          // A-44: the dose its reminder was about, at the top, highlighted (ink outline).
          <View style={s.block}>
            <View style={s.lab}><WholeWordText style={s.labText}>{t('today_notif_focus_title')}</WholeWordText></View>
            {/* DV-036 (DL-10): a reminder's card takes what the reminder's button would. */}
            {renderDoseCard(focusCard, { highlight: true, takeSlot: reminderPlan && reminderPlan.kind === 'open' ? reminderPlan.slot : null, cancelUpTo: reminderPlan && reminderPlan.kind === 'open' ? reminderPlan.cancelUpTo : null })}
          </View>
        )}
    </>
  );
  const alertsEl = (
    <>
        {skel('alerts')}
        {ready.alerts && alerts.length > 0 && (
          <View style={s.block} onLayout={onBlock('alerts', s.block)}>
            <View style={s.lab}>
              <WholeWordText style={s.labText}>{t('today_alerts_title')}</WholeWordText>
              <WholeWordText style={s.labCount}>{alerts.length}</WholeWordText>
            </View>
            <View style={s.alist}>
              {alerts.map((a, i) => (
                <View key={a.id} style={[s.aitem, i > 0 && s.aitemSep]}>
                  <View style={s.arow}>
                    <TouchableOpacity style={s.amain} activeOpacity={0.7} onPress={a.onPress}>
                      <FeatureIcon name={a.iconName} size={22} color={colors.ink2} />
                      <View style={s.atext}>
                        <View style={s.atitleRow}>
                          <WholeWordText style={s.atitle}>{a.title}</WholeWordText>
                          {a.due && <View style={s.adot} />}
                        </View>
                        <WholeWordText style={s.abody}>{a.body}</WholeWordText>
                      </View>
                    </TouchableOpacity>
                    {/* Prototype: every alert has the snooze round; it opens "Tomorrow / In 3
                        days" under the alert (Q15: the current snooze drawing). */}
                    <TouchableOpacity
                      style={[s.round, snoozeOpen === a.id && s.roundOn]}
                      onPress={() => setSnoozeOpen(snoozeOpen === a.id ? null : a.id)}
                      accessibilityRole="button"
                      accessibilityLabel={t('alert_snooze')}
                      accessibilityState={{ expanded: snoozeOpen === a.id }}
                    >
                      <FeatureIcon name="snooze" size={20} color={snoozeOpen === a.id ? colors.onInk : colors.ink2} />
                    </TouchableOpacity>
                  </View>
                  {snoozeOpen === a.id && (
                    <View style={s.snz}>
                      {SNOOZE_KINDS.map((kind) => (
                        <TouchableOpacity key={kind} style={s.pill} onPress={() => snoozeAlert(a.snoozeId, kind)} accessibilityRole="button">
                          <WholeWordText style={s.pillText}>{kind === 'in3' ? t('alert_snooze_days').replace('{n}', '3') : t('alert_snooze_tomorrow')}</WholeWordText>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}
                </View>
              ))}
            </View>
          </View>
        )}
    </>
  );
  const pendingEl = (
    <>
        {skel('pending')}
        {ready.pending && pendingYest.length > 0 && (
          <View style={s.block} onLayout={(e) => { onBlock('pending', s.block)(e); onBlockY('pending')(e); }}>
            <View style={s.lab}><WholeWordText style={s.labText}>{t('today_pending_title')}</WholeWordText></View>
            {pendingYest.map((item) => {
              const pr = protocols.find((x) => x.id === item.protocolId);
              if (!pr) return null;
              const name = pr.compound_id ? t(pr.compound_id) : pr.name;
              const when = t('today_pending_row')
                .replace('{name}', name)
                .replace('{time}', formatTimeAMPM(new Date(item.slotMs).toTimeString().slice(0, 5)));
              // BK-16: in the book layout the row opens yesterday's dose on the right page.
              const pickedPend = (book && isPickedDose(item.protocolId, item.dayKey, item.slotMs)) || isFocusPend(item);
              return (
                <View key={`${item.protocolId}-${item.slotMs}`} style={[s.pend, pickedPend && s.pendPicked]}>
                  {book ? (
                    <TouchableOpacity
                      style={s.pendRow}
                      activeOpacity={0.7}
                      onPress={() => openDoseSlot(item.protocolId, item.dayKey, item.slotMs)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: pickedPend }}
                    >
                      <View style={s.adot} />
                      <WholeWordText style={s.pendText}>{when}</WholeWordText>
                    </TouchableOpacity>
                  ) : (
                    <View style={s.pendRow}>
                      <View style={s.adot} />
                      <WholeWordText style={s.pendText}>{when}</WholeWordText>
                    </View>
                  )}
                  <View style={s.acts2}>
                    <TouchableOpacity style={s.btnSkip} onPress={() => skipPending(item)} accessibilityRole="button">
                      <WholeWordText style={s.btnSkipText} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}>{t('today_pending_skip')}</WholeWordText>
                    </TouchableOpacity>
                    <TouchableOpacity style={s.btnAct} onPress={() => takePending(item)} accessibilityRole="button">
                      <WholeWordText style={s.btnActText} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}>{t('today_pending_take')}</WholeWordText>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
          </View>
        )}
    </>
  );
  const trackerEl = (
    <>
        {skel('tracker')}
        {ready.tracker && protocols.length > 0 && (
          <View onLayout={onBlock('tracker')}><TodayTracker rings={rings} weekDots={weekDots} {...streakProps} onHistory={() => (book ? (bookSelect('log'), setLogScroll({ to: 'log', n: Date.now() })) : navigation.navigate('Log'))} t={t} ringRef={ringRef} /></View>
        )}
    </>
  );
  const foodEl = (
    <>
        {skel('food')}
        <View style={ready.food ? null : s.hiddenUntilLoaded} onLayout={onBlock('food')}>
        {/* AI food log while a reality check runs (FL-33) — lib/foodThread todayFoodHeroPolicy. */}
        <FoodLogHero variant="today" onReady={heroReadyRef.current.resolve} />
        </View>
    </>
  );
  const emptyEl = (
    <>
        {skel('empty')}
        {ready.doses && showFirstPullPlaceholder({ count: protocols.length + insulins.length, loading, settledOnce: firstPullSettled, settleEpoch: firstSyncGate.settleEpoch(), listedEpoch }) && (
          <SkeletonBlock spec={plan.find((b) => b.key === 'empty') || { key: 'empty', h: 260 }} first />
        )}
        {ready.doses && protocols.length === 0 && insulins.length === 0 && !loading && firstPullSettled && listedEpoch >= firstSyncGate.settleEpoch() && (
          <View style={s.empty} onLayout={onBlock('empty', s.empty)}>
            <FeatureIcon name="syringe" size={44} color={colors.ink2} />
            <WholeWordText style={s.emptyTitle}>{t('today_empty_title')}</WholeWordText>
            <WholeWordText style={s.emptySub}>{t('today_empty_sub')}</WholeWordText>
            <TouchableOpacity style={s.btnActWide} onPress={() => navigation.navigate('Protocols')} accessibilityRole="button">
              <WholeWordText style={s.btnActText}>{t('today_add_protocol')}</WholeWordText>
            </TouchableOpacity>
          </View>
        )}
    </>
  );
  // ── Insulin diary on Today (DI-13, picture screen 6) ──
  const insRows = insulinTodayRows(insulins, todayRows, Date.now());
  const insName = (p) => protocolDisplayName(p, t);
  async function saveInsulinDose(plan) {
    const user = await getCachedUser();
    if (!user?.id || !plan || !plan.ok) return false;
    try { recordInsulinDose(user.id, plan); } catch { return false; } // the sheet stays open and says so
    // Today's reminder of a timed insulin is answered (no "time for" banner later); no analytics event.
    // Only a dose of today answers today's reminder; whatever the day, the plan is rebuilt from the real logs
    // (a 22:00 basal logged at 00:30 for last night leaves tonight's reminder alone).
    for (const d of dosesLoggedOn(plan.doses, Date.now())) cancelTodaysDoseReminders(d.protocol_id, 1).catch(() => {});
    syncAllNotifications().catch(() => {});
    notifyDataChanged('dose_logs');
    requestSync();
    fetchTodayLogs();
    return true;
  }
  // "+ Medição" (DM-3): a glucose, a pressure or another measure, tied to a protocol or to none (lib/measurements).
  async function saveMeasurement({ plan, protocolId }) {
    const user = await getCachedUser();
    if (!user?.id || !plan || !plan.ok) return false;
    try { recordMeasurement(user.id, plan, protocolId); } catch { return false; } // the sheet stays open and says so
    notifyDataChanged('dose_logs');
    requestSync();
    diary.reload();
    return true;
  }
  async function skipInsulin(row) {
    const user = await getCachedUser();
    const slot = skipSlotMs(row, Date.now());
    if (!user?.id || slot == null) return;
    try {
      insertDoseRow({ user_id: user.id, protocol_id: row.protocol.id, protocol_remote_id: row.protocol.remote_id || null, outcome: 'Skipped', logged_at: new Date(slot).toISOString(), slot_at: new Date(slot).toISOString() });
    } catch { return; }
    cancelTodaysDoseReminders(row.protocol.id, 1).catch(() => {});
    notifyDataChanged('dose_logs');
    requestSync();
    fetchTodayLogs();
  }
  const insulinEl = insRows.length > 0 ? (
    <View style={s.block}>
      <View style={s.lab}>
        <WholeWordText style={s.sectionTitle}>{t('ins_group_title')}</WholeWordText>
        <TouchableOpacity style={s.insGlucoseBtn} onPress={requestGlucose} accessibilityRole="button" accessibilityLabel={t('meas_btn').replace(/^\+\s*/, '')}>
          <FeatureIcon name="plus" size={14} color={colors.ink} />
          <WholeWordText style={s.insGlucoseText}>{t('meas_btn').replace(/^\+\s*/, '')}</WholeWordText>
        </TouchableOpacity>
      </View>
      <View style={s.insGroup}>
        {insRows.map((r, i) => {
          const last = r.taken.length ? r.taken[r.taken.length - 1] : null;
          const sub = r.asNeeded ? t('ins_today_each')
            : (last ? t('ins_today_done_at').replace('{time}', formatTimeAMPM(new Date(last.atMs).toTimeString().slice(0, 5))).replace('{n}', last.units == null ? '—' : decimalText(last.units, language))
              : t('ins_today_habitual').replace('{time}', formatTimeAMPM(r.time)));
          return (
            <View key={r.protocol.id} style={[s.insRow, i > 0 && s.insRowSep]}>
              <View style={s.insIco}><FeatureIcon name="droplet" size={16} color={colors.ink} /></View>
              <View style={s.insText}>
                <WholeWordText style={s.insName}>{`${insName(r.protocol)} · ${t('ins_kind_' + (r.kind || 'other'))}`}</WholeWordText>
                <WholeWordText style={s.insSub}>{sub}</WholeWordText>
              </View>
              <View style={s.insActs}>
                {r.canTake ? (
                  <TouchableOpacity style={s.insTake} onPress={() => setInsulinSheet({ preselect: r.protocol.id })} accessibilityRole="button">
                    <WholeWordText style={s.insTakeText} maxScale={1.4}>{t('today_mark_taken')}</WholeWordText>
                  </TouchableOpacity>
                ) : null}
                {r.canSkip ? (
                  <TouchableOpacity onPress={() => skipInsulin(r)} accessibilityRole="button">
                    <DecoratedText style={s.insSkip}>{t('today_skip')}</DecoratedText>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          );
        })}
      </View>
      <WholeWordText style={s.insHint}>{t('ins_today_hint')}</WholeWordText>
      <InsulinDoseSheet
        onUnitChosen={setGlucoseUnit}
        visible={!!insulinSheet}
        insulins={insRows.map((r) => r.protocol)}
        preselect={insulinSheet ? insulinSheet.preselect : null}
        nameOf={insName}
        glucoseUnit={glucoseUnit}
        siteLogs={insulinSiteLogs}
        onSave={saveInsulinDose}
        onClose={() => setInsulinSheet(null)}
      />
    </View>
  ) : null;
  // DM-4: a person with no insulin gets the "Medições" group once a first measurement exists (before that the way in is Meu
  // corpo); it lists today's measurements, one ink for every number, with the same button.
  const todayMeas = todayMeasurements(diary.rows, Date.now());
  const measEl = insRows.length === 0 && diary.rows.some((r) => !(r.doses && r.doses.length) && (r.kind || r.glucose != null)) ? (
    <View style={s.block}>
      <View style={s.lab}>
        <WholeWordText style={s.sectionTitle}>{t('meas_today_group')}</WholeWordText>
        <TouchableOpacity style={s.insGlucoseBtn} onPress={requestGlucose} accessibilityRole="button" accessibilityLabel={t('meas_btn').replace(/^\+\s*/, '')}>
          <FeatureIcon name="plus" size={14} color={colors.ink} />
          <WholeWordText style={s.insGlucoseText}>{t('meas_btn').replace(/^\+\s*/, '')}</WholeWordText>
        </TouchableOpacity>
      </View>
      {todayMeas.length ? (
        <View style={s.insGroup}>
          {todayMeas.map((r, i) => {
            const g = glucoseOf(r, language);
            return (
              <View key={r.key} style={[s.insRow, i > 0 && s.insRowSep]}>
                <View style={s.insIco}><FeatureIcon name={r.kind === 'pressure' ? 'gauge' : r.kind === 'other' ? 'ruler' : 'droplet'} size={r.kind === 'pressure' || r.kind === 'other' ? 22 : 16} color={colors.ink} /></View>
                <View style={s.insText}>
                  <WholeWordText style={s.insName}>{insulinLineOf(r, t, language)}</WholeWordText>
                  <WholeWordText style={s.insSub}><Text style={s.insMono}>{formatTimeAMPM(new Date(r.atMs).toTimeString().slice(0, 5))}</Text>{g ? <>{' · '}<Text style={s.insMono}>{`${g.value}\u00A0${g.unit}`}</Text></> : null}</WholeWordText>
                </View>
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  ) : null;
  const measSheetEl = (
    <MeasurementSheet visible={glucoseOpen} remedies={diary.remedies} glucoseUnit={glucoseUnit} onUnitChosen={setGlucoseUnit} onSave={saveMeasurement} onClose={() => setGlucoseOpen(false)} />
  );
  const dosesEl = (
    <>
        {skel('doses')}
        {ready.doses && protocols.length > 0 && (
          <View style={s.block} onLayout={(e) => { onBlock('doses', s.block)(e); onBlockY('doses')(e); }}>
            <View style={s.lab}>
              <WholeWordText style={s.sectionTitle}>{t('today_doses').charAt(0).toUpperCase() + t('today_doses').slice(1)}</WholeWordText>
              {totalDoses > 0 && <WholeWordText style={s.labCount}>{dosesTakenLabel(doneDoses, totalDoses, t, language)}</WholeWordText>}
            </View>
            {/* Early dose (option B): "Agora" is labelled only beside "Mais tarde hoje"; each block
                with its own count. */}
            {nowCards.length > 0 && laterDoses.length > 0 && (
              <View style={s.lab}>
                <WholeWordText style={s.subLabText} accessibilityRole="header">{t('today_now_title')}</WholeWordText>
                <WholeWordText style={s.labCount}>{nowCards.length}</WholeWordText>
              </View>
            )}
            {nowCards.map(p => renderDoseCard(p))}
            {laterDoses.length > 0 && (
              <>
                <View style={[s.lab, nowCards.length > 0 && s.laterLab]}>
                  <WholeWordText style={s.subLabText} accessibilityRole="header">{t('today_later_title')}</WholeWordText>
                  <WholeWordText style={s.labCount}>{laterDoses.length}</WholeWordText>
                </View>
                <View style={s.laterList}>{laterDoses.map((it, i) => renderLaterRow(it, i))}</View>
              </>
            )}
            {todayCards.length === 0 && allDoneToday && (
              // Part 13 (prototype caught()): the ok check beside the line. DV-129 (option A): each
              // dose skipped today sits under it — name · "Skipped — you can still log it" and its
              // Mark taken, which logs exactly that skipped row (as the card's own skipped line did).
              <View style={s.doneCard}>
                <View style={s.doneRow}>
                  <CheckMark size={22} color={colors.ok} />
                  <WholeWordText style={s.doneText}>{t('today_all_done')}</WholeWordText>
                </View>
                {caughtSkipped.map((sp) => {
                  const pr = sp.protocol;
                  const skTime = (pr.doses_per_day || 1) > 1 && Number.isFinite(sp.slot.slotMs)
                    ? formatTimeAMPM(new Date(sp.slot.slotMs).toTimeString().slice(0, 5)) : null;
                  const prName = pr.compound_id ? t(pr.compound_id) : pr.name;
                  return (
                    <View key={`csk-${pr.id}-${sp.slot.flipRowId}`} style={s.doneSkip}>
                      <WholeWordText style={s.doneSkipText}><Text style={s.doneSkipName}>{prName}</Text>{' · '}{skTime ? `${skTime} · ` : ''}{t('today_skipped_today')}</WholeWordText>
                      {sp.slot.canTake && (
                        <TouchableOpacity
                          style={s.skipLineBtn}
                          onPress={() => { lightHaptic(); handleTake(sp.protocol, null, 0, { slot: sp.slot }); }}
                          accessibilityRole="button"
                          accessibilityLabel={`${t('today_mark_taken')}, ${prName}${skTime ? `, ${skTime}` : ''}`}
                        >
                          <WholeWordText style={s.skipLineBtnText}>{t('today_mark_taken')}</WholeWordText>
                        </TouchableOpacity>
                      )}
                    </View>
                  );
                })}
              </View>
            )}
            {takenNames.length > 0 && (takenOpen ? (
              // Part 10, opened (prototype takenBlock(open)): a raised list — the check and
              // "Taken" with the up arrow, then one row per dose: dot, name, "time · site".
              <View style={s.takenList}>
                <TouchableOpacity style={s.takenHead} onPress={() => setTakenOpen(false)} accessibilityRole="button" accessibilityState={{ expanded: true }}>
                  <CheckMark size={20} color={colors.ok} />
                  <WholeWordText style={[s.takenTitle, s.takenGrow]}>{t('today_taken_list')}</WholeWordText>
                  <FoldChevron open={takenOpen} color={colors.ink3} />
                </TouchableOpacity>
                {todayTaken.map(l => {
                  const pr = protocols.find(x => x.id === l.protocol_id);
                  if (!pr) return null;
                  const d = new Date(l.logged_at);
                  const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
                  const site = l.injection_site ? describeStored(l.injection_site, t) : null;
                  // DO-17: the mark and the observation in one line; the row opens the dose sheet.
                  const obs = observationLine(l, t);
                  const prName = pr.compound_id ? t(pr.compound_id) : pr.name;
                  return (
                    <TouchableOpacity key={l.id} style={s.takenRow} onPress={() => openDoseFromToday(l)} accessibilityRole="button" accessibilityLabel={[prName, formatTimeAMPM(hhmm), obs].filter(Boolean).join(', ')}>
                      <View style={[s.takenDot, { backgroundColor: displayColor(pr.color) || colors.data }]} />
                      <View style={s.takenMainCol}>
                        <WholeWordText style={s.takenName} numberOfLines={1}>{prName}</WholeWordText>
                        {obs ? (
                          <View style={s.takenObs}>
                            <FeatureIcon name="tag" size={12} color={colors.ink3} />
                            <WholeWordText style={s.takenObsText} numberOfLines={1}>{obs}</WholeWordText>
                          </View>
                        ) : null}
                      </View>
                      <WholeWordText style={s.takenWhen} numberOfLines={2}>{site ? `${formatTimeAMPM(hhmm)} · ${site}` : formatTimeAMPM(hhmm)}</WholeWordText>
                      <RowChevron color={colors.tick} />
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : (
              // Part 10, closed: the ok check (it had no colour, so it never showed), "Taken" in
              // ink, the names, the down arrow.
              <TouchableOpacity style={s.takenLine} onPress={() => setTakenOpen(true)} accessibilityRole="button" accessibilityState={{ expanded: false }}>
                <View style={s.takenMark}><CheckMark size={20} color={colors.ok} /></View>
                <View style={s.takenMain}>
                  <WholeWordText style={s.takenTitle}>{t('today_taken_list')}</WholeWordText>
                  <WholeWordText style={s.takenItem} numberOfLines={2}>{takenNames.join(', ')}</WholeWordText>
                </View>
                <View style={s.takenFold}><FoldChevron open={takenOpen} color={colors.ink3} /></View>
              </TouchableOpacity>
            ))}
          </View>
        )}
    </>
  );
  const upcomingEl = (
    <>
        {ready.doses && (tomorrowCards.length > 0 || next5Cards.length > 0) && (
          <View style={s.block} onLayout={onBlockY('upcoming')}>
            <View style={s.foldList}>
              {foldRow('tom', t('today_section_tomorrow'), tomorrowCards)}
              {foldRow('n5', t('today_section_next5'), next5Cards, laterCount > 0 ? (
                <View style={s.laterRow}>
                  <WholeWordText style={s.laterHint}>{t(pluralKey('today_more_later', laterCount, language)).replace('{count}', laterCount)}</WholeWordText>
                </View>
              ) : null)}
              {/* Nothing in the next 5 days: the "later" line stays visible under Tomorrow. */}
              {next5Cards.length === 0 && laterCount > 0 && (
                <View style={s.laterRow}>
                  <WholeWordText style={s.laterHint}>{t(pluralKey('today_more_later', laterCount, language)).replace('{count}', laterCount)}</WholeWordText>
                </View>
              )}
            </View>
          </View>
        )}
    </>
  );
  const disclaimerEl = (
    <>
        {ready.doses && protocols.length > 0 && <WholeWordText style={s.disclaimer}>{t('today_disclaimer')}</WholeWordText>}
    </>
  );
  const leftPage = (
      <ScrollView ref={leftScrollRef} showsVerticalScrollIndicator={false} contentContainerStyle={s.centered}>
        {/* Today v2.1 order (founder 2026-09-29): header → Alerts (gone when none) → Pending
            from yesterday → tracker → AI food log → Doses → Taken → Tomorrow / Next 5 days. */}
        {headerEl}{focusEl}{alertsEl}{pendingEl}{trackerEl}{foodEl}{emptyEl}{insulinEl}{measEl}{measSheetEl}{dosesEl}{upcomingEl}{disclaimerEl}
        <View style={{ height: 24 }} />
      </ScrollView>
  );

  // Fold open (founder 2026-11-17, docs/specs/fold-today-layout.md, picture today-fold-layout.html,
  // option A): left = the Today title, alerts and rings above the Dose log (what was done), or the
  // tapped dose's protocol page; right = what to do now — the reminder dose, the food card, Pending
  // from yesterday, today's doses, taken, upcoming. A dose written, skipped or undone on the right
  // refreshes the embedded log (BK-19); a Dose log search result opens it filtered (AS-7, AS-18).
  const dosePage = book ? renderDosePage() : null;
  const logRev = JSON.stringify([takenCounts, skippedCounts, undoData ? undoData.logId : null, pendingYest.length, dataRev]);
  const bookLeft = dosePage || (
    <LogScreen embedded lead={<>{headerEl}{alertsEl}{trackerEl}</>} refreshKey={logRev} onChanged={afterLogChange} popupGate={logPopupGate} scrollRequest={logScroll} openRequest={logOpen} />
  );
  // App search on the Fold (AS-18): the search is Today's right page while it is the chosen item. The
  // doses page stays mounted under it (hidden), so closing the search keeps its place, its food card
  // read and the block offsets a search landing scrolls to.
  const searchOpen = bookSel === SEARCH_PAGE;
  const bookRight = (
    <>
      <ScrollView ref={rightScrollRef} style={searchOpen ? s.pageHidden : null} showsVerticalScrollIndicator={false} contentContainerStyle={[s.centered, s.rightPageTop]}>
        {focusEl}{foodEl}{pendingEl}{emptyEl}{insulinEl}{measEl}{measSheetEl}{dosesEl}{upcomingEl}{disclaimerEl}
        <View style={{ height: 24 }} />
      </ScrollView>
      {searchOpen && <AppSearchScreen embedded tab="Today" />}
    </>
  );
  // The left page's key: the tapped dose, or the log (with a search filter's nonce, so a filtered log
  // from the search takes the screen reader too, BK-21).
  const leftKey = dosePage ? bookSel : `log:${(bookParams && bookParams.nonce) || ''}`;

  return (
    <SafeAreaView style={s.container} edges={TAB_SCREEN_EDGES} ref={rootRef} collapsable={false}>
      {book ? <BookPanes left={bookLeft} right={bookRight} leftKey={leftKey} rightKey="today" /> : leftPage}

      {/* Undo toast — pinned above the tab bar, outside the ScrollView, so it is
        visible wherever the list is scrolled (S-02). */}
      {undoData && (
        <View style={toast.undoBar}>
          <WholeWordText style={s.undoBarText} numberOfLines={2}>{undoData.text || t('today_dose_logged')}</WholeWordText>
          <View style={s.undoBarActions}>
            <TouchableOpacity onPress={undoTake}>
              <DecoratedText style={s.undoBarAction}>{t('today_undo')}</DecoratedText>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* UP-20: the unrecorded-period queue (option B), the last of Today's popups. */}
      <UnrecordedHost ref={unrecHostRef} onOpenChange={onUnrecordedOpen}
        onLater={() => noteUnrecorded(afterLater)} onAnswered={() => noteUnrecorded(afterAnswered)}
        onChanged={() => { setDataRev((n) => n + 1); afterLogChange(); }} />

      {/* S-20: the dose was undone from the site picker (Cancel / back) — say so. */}
      {takeNotice && !undoData && (
        <View style={toast.takeNoticeBar} accessibilityLiveRegion="polite">
          <WholeWordText style={s.takeNoticeText}>{t('today_take_undone')}</WholeWordText>
        </View>
      )}

      {/* DV-036 (AD-79 item 9, option A): a reminder tap on a dose already logged — the same ink toast. */}
      {focusNotice && !undoData && !takeNotice && (
        <View style={toast.takeNoticeBar} accessibilityLiveRegion="polite">
          <WholeWordText style={s.takeNoticeText}>{focusNotice}</WholeWordText>
        </View>
      )}

      {/* Body map modal — auto-opens after taking an injectable dose,
          and re-openable from the undo toast "Add site" button */}
      <BodyMapModal
        visible={bodyMapVisible}
        onClose={handleBodyMapClose}
        onBack={handleBodyMapBack}
        onSkip={bodyMapTarget?.mode === 'ask' ? handleBodyMapSkip : null}
        onSave={handleBodyMapSave}
        initialStored={bodyMapTarget?.initialStored || null}
        protocolName={protocolDisplayName(protocols.find(p => p.id === bodyMapTarget?.protocolId), t) || null}
        whenLabel={siteWhen}
        protocolId={bodyMapTarget?.protocolId ?? null}
        recentLogs={bodyMapTarget?.recentLogs || []}
        sheet={siteSheet}
        onSheetClose={() => setSiteSheet(null)}
      />

      {/* The new-vial window (A-132: screens/components/NewVialPrompt.js, shared with the protocol page). */}
      <NewVialPrompt
        visible={showVialPrompt}
        mode={vialPromptMode}
        protocol={continuationProtocol}
        protocolName={continuationProtocol ? protocolDisplayName(continuationProtocol, t) : null}
        oldVial={continuationProtocol ? vials[continuationProtocol.id] : null}
        onSecondary={closeVialPrompt}
        onPrimary={createNewVial}
        onEnd={endFromVialPrompt}
        sheet={vialSheet}
        onSheetClose={() => setVialSheet(null)}
      />

      {/* "Ainda em andamento?" (A-121: + "Continua até uma data…", and "Até quando?" in the same box)
          and "Ciclo concluído — encerrar {name}?" — one protocol at a time
          (docs/design/a121-still-going-end-date.html, steps 1–3). */}
      <Modal
        visible={showInactivePrompt}
        transparent
        animationType="fade"
        onRequestClose={() => { if (inactiveStep === 'date') setInactiveStep('ask'); }}
      >
        <View style={[s.promptOverlay, { paddingBottom: promptGap }]}>
          <ScrollView
            style={{ flexGrow: 0, width: '100%', maxHeight: Math.round(winH * 0.86) }}
            contentContainerStyle={{ alignItems: 'center' }}
            showsVerticalScrollIndicator={false}
          >
          {inactiveProtocol && inactiveKind === 'course_end' ? (
            <View style={s.promptCard}>
              <WholeWordText style={s.promptTitle} accessibilityRole="header">
                {t('today_course_end_title').replace('{name}', inactiveProtocol.compound_id ? t(inactiveProtocol.compound_id) : inactiveProtocol.name)}
              </WholeWordText>
              <WholeWordText style={s.promptSub}>{courseEndBody(inactiveProtocol)}</WholeWordText>
              <View style={s.promptActions}>
                <TouchableOpacity style={s.promptBtnSecondary} onPress={continueCourse} accessibilityRole="button">
                  <WholeWordText style={s.promptBtnSecondaryText}>{t('today_course_end_continue')}</WholeWordText>
                </TouchableOpacity>
                <TouchableOpacity style={s.promptBtnPrimary} onPress={endCourse} accessibilityRole="button">
                  <WholeWordText style={s.promptBtnPrimaryText}>{t('today_course_end_end')}</WholeWordText>
                </TouchableOpacity>
              </View>
            </View>
          ) : inactiveProtocol && inactiveStep === 'date' && endPick ? (
            <View style={s.promptCard}>
              <EndDateStep
                title={t('end_until_title')}
                name={inactiveProtocol.compound_id ? t(inactiveProtocol.compound_id) : inactiveProtocol.name}
                body={t('end_until_body')}
                iso={endPick}
                minKey={endDateRange(inactiveProtocol, new Date()).minKey}
                monthLabels={MONTHS_SHORT[language] || MONTHS_SHORT.en}
                onChange={setEndPick}
                saveLabel={t('end_save')}
                onSave={saveUntilDate}
                backLabel={t('back')}
                onBack={() => setInactiveStep('ask')}
              />
            </View>
          ) : (
            <View style={s.promptCard}>
              <WholeWordText style={s.promptTitle} accessibilityRole="header">{t('today_tx_over_title')}</WholeWordText>
              {inactiveProtocol && (
                <WholeWordText style={s.promptProtocolName}>
                  {inactiveProtocol.compound_id ? t(inactiveProtocol.compound_id) : inactiveProtocol.name}
                </WholeWordText>
              )}
              <WholeWordText style={s.promptSub}>{t('today_tx_over_body')}</WholeWordText>
              <WholeWordText style={s.promptSub}>{t('today_tx_over_body2')}</WholeWordText>
              {/* Three choices stacked (two side by side no longer fit), top to bottom (SG-1). */}
              <View style={s.promptStack}>
                <TouchableOpacity style={[s.promptBtnPrimary, s.promptStackBtn]} onPress={endInactiveProtocol} accessibilityRole="button">
                  <WholeWordText style={s.promptBtnPrimaryText}>{t('today_tx_over_end')}</WholeWordText>
                </TouchableOpacity>
                <TouchableOpacity style={[s.promptBtnSecondary, s.promptStackBtn]} onPress={openUntilDate} accessibilityRole="button">
                  <WholeWordText style={s.promptBtnSecondaryText}>{t('today_tx_over_until')}</WholeWordText>
                </TouchableOpacity>
                <TouchableOpacity style={[s.promptBtnSecondary, s.promptStackBtn]} onPress={snoozeInactiveProtocol} accessibilityRole="button">
                  <WholeWordText style={s.promptBtnSecondaryText}>{t('today_tx_over_keep')}</WholeWordText>
                </TouchableOpacity>
              </View>
            </View>
          )}
          </ScrollView>
        </View>
      </Modal>

      {/* Part 14: "Skip dose?" — the DoseTrace sheet. */}
      <DTSheet config={skipSheet} onClose={closeSkipAsk} />
      {/* Errors and the "yesterday or today?" question (M4). */}
      <DTSheet config={todaySheet} onClose={closeTodaySheet} />
      {/* A-163 option A: an unread message from the DoseTrace team, once, after any dose being logged */}
      <TeamMessageGate
        tapped={teamTap}
        gateState={teamGateState}
        onOpenChange={onTeamSheetChange}
      />

      {/* The dose drop that travels from a "Mark taken" button into the ring. */}
      <Animated.View pointerEvents="none" style={[s.flyDrop, flyStyle]}>
        <Svg width={10} height={13} viewBox="-5 -7.5 10 13">
          <Path d={DROP_D} fill={colors.accent} />
        </Svg>
      </Animated.View>
    </SafeAreaView>
  );
}

const makeStyles = (c) => StyleSheet.create({
  ...legacyStyles(c),
  ...todayV21Styles(c),
});

const legacyStyles = (c) => ({
  centered: TODAY_HEADER.centered, // A-135: one column for Today and its opening
  rightPageTop: { paddingTop: 12 },
  pageHidden: { display: 'none' }, // FT-5: the doses page under an open search // FT-2: the Fold's right page starts a little below the top
  hiddenUntilLoaded: { display: 'none' }, // A-135: the food card, mounted (it reads its data), not shown until it has
  container: { flex: 1, backgroundColor: c.bg },
  header: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 16, backgroundColor: c.bg },
  date: { fontSize: 13, fontWeight: '600', color: c.textMuted, letterSpacing: 0.2, marginBottom: 2 },
  greeting: { fontSize: 27, fontWeight: '700', color: c.text, letterSpacing: -0.6, marginBottom: 4 },
  sub: { fontSize: 14, color: c.textMuted },
  streakCard: { marginHorizontal: 18, marginBottom: 22, backgroundColor: c.card, borderRadius: 20, padding: 18, ...c.shadowCard },
  streakTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  streakLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  streakFireTile: { width: 42, height: 42, borderRadius: 13, backgroundColor: c.warningSoft, alignItems: 'center', justifyContent: 'center' },
  streakFire: { fontSize: 22 },
  streakCount: { fontSize: 17, fontWeight: '700', color: c.text },
  streakSub: { fontSize: 12.5, color: c.textMuted, marginTop: 1 },
  streakBadge: { backgroundColor: c.warningSoft, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  streakBadgeText: { fontSize: 11, fontWeight: '600', color: c.warningSoftText },
  streakDots: { flexDirection: 'row', justifyContent: 'space-between' },
  streakDotCol: { alignItems: 'center', gap: 6 },
  streakDot: { width: 30, height: 30, borderRadius: 10, backgroundColor: c.card2, alignItems: 'center', justifyContent: 'center' },
  streakDotComplete: { backgroundColor: c.successSoft },
  streakDotCheck: { fontSize: 15, fontWeight: '700', color: c.success },
  streakDotPartial: { backgroundColor: c.warningSoft },
  streakDotMissed: { backgroundColor: c.card2 },
  streakDotRest: { backgroundColor: c.accentSoft },
  streakDotToday: { backgroundColor: c.accent },
  streakDotLabel: { fontSize: 11, color: c.textFaint, fontWeight: '500' },
  streakDotLabelToday: { color: c.accent, fontWeight: '700' },
  streakExplainer: { fontSize: 11, color: c.textMuted, lineHeight: 16, marginTop: 12, paddingTop: 12, borderTopWidth: 0.5, borderTopColor: c.border },
  streakLogRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2, marginTop: 10 },
  streakLogText: { fontSize: 12, color: c.accent, fontWeight: '600' },
  streakLogChevron: { fontSize: 15, color: c.accent, fontWeight: '600', marginTop: -1 },
  // Alerts panel (pending reminders under the streak)
  alertsSection: { marginHorizontal: 18, marginBottom: 22 },
  // A-40 Pending from yesterday
  pendingSection: { marginHorizontal: 18, marginBottom: 18 },
  pendingCard: { backgroundColor: c.card, borderRadius: 18, padding: 16, marginBottom: 10, borderWidth: 1, borderColor: c.warning, ...c.shadowSoft },
  pendingActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 12 },
  pendingSkip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 12, backgroundColor: c.card2 },
  pendingSkipText: { fontSize: 14, fontWeight: '600', color: c.textMuted },
  pendingTake: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 12, backgroundColor: c.accent },
  pendingTakeText: { fontSize: 14, fontWeight: '700', color: c.accentText },
  alertsHeader: { fontSize: 13, fontWeight: '700', color: c.text, letterSpacing: 0.6, marginBottom: 12 },
  alertCard: { backgroundColor: c.card, borderRadius: 18, marginBottom: 10, ...c.shadowSoft },
  alertRow: { flexDirection: 'row', alignItems: 'stretch' },
  snoozeStrip: { flexDirection: 'row', borderTopWidth: 0.5, borderTopColor: c.border },
  snoozeOpt: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  snoozeOptSep: { borderLeftWidth: 0.5, borderLeftColor: c.border },
  snoozeOptText: { fontSize: 13, fontWeight: '600', color: c.accent, textAlign: 'center' },
  alertMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingLeft: 14 },
  alertIconTile: { width: 42, height: 42, borderRadius: 13, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' },
  alertIconTileDue: { backgroundColor: c.warningSoft },
  alertIcon: { fontSize: 20 },
  alertTextWrap: { flex: 1 },
  alertTitle: { fontSize: 15, fontWeight: '700', color: c.text },
  alertBody: { fontSize: 13, color: c.textMuted, marginTop: 1 },
  alertBodyDue: { color: c.warningSoftText, fontWeight: '600' },
  alertDelete: { paddingHorizontal: 16, justifyContent: 'center', alignItems: 'center' },
  progressRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 18, marginBottom: 16 },
  ringCard: { flex: 1.1, backgroundColor: c.card, borderRadius: 20, padding: 18, flexDirection: 'row', alignItems: 'center', gap: 14, ...c.shadowCard },
  ringText: { flexDirection: 'column' },
  ringPct: { fontSize: 22, fontWeight: '700', color: c.text, lineHeight: 24 },
  ringLbl: { fontSize: 12, color: c.textMuted, marginTop: 3 },
  progressStatsCol: { flex: 0.9, gap: 12 },
  miniStatCard: { flex: 1, backgroundColor: c.card, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12, justifyContent: 'center', ...c.shadowSoft },
  miniStatVal: { fontSize: 19, fontWeight: '700', color: c.text, lineHeight: 20 },
  miniStatLbl: { fontSize: 11.5, color: c.textMuted, marginTop: 2 },
  section: { paddingHorizontal: 18 },
  categorySection: { marginBottom: 8 },
  categoryLabel: { fontSize: 13, fontWeight: '700', color: c.text, letterSpacing: 0.6, marginBottom: 12, marginTop: 8 },
  allDoneCard: { backgroundColor: c.successSoft, borderRadius: 16, padding: 18, alignItems: 'center' },
  allDoneText: { fontSize: 14, fontWeight: '700', color: c.successSoftText },
  doseCard: { backgroundColor: c.card, borderRadius: 18, marginBottom: 12, overflow: 'hidden', ...c.shadowSoft },
  takenBanner: { backgroundColor: c.successSoft, paddingVertical: 7, paddingHorizontal: 16 },
  takenBannerText: { fontSize: 12, color: c.successSoftText, fontWeight: '600' },
  partialBanner: { backgroundColor: c.warningSoft, paddingVertical: 7, paddingHorizontal: 16 },
  partialBannerText: { fontSize: 12, color: c.warningSoftText, fontWeight: '600' },
  restBanner: { backgroundColor: c.accentSoft, paddingVertical: 7, paddingHorizontal: 16 },
  restBannerText: { fontSize: 12, color: c.accent, fontWeight: '500' },
  skippedBanner: { backgroundColor: c.warningSoft, paddingVertical: 7, paddingHorizontal: 16 },
  skippedBannerText: { fontSize: 12, color: c.warningSoftText, fontWeight: '500' },
  doseCardTop: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  doseDot: { width: 10, height: 10, borderRadius: 5 },
  doseInfo: { flex: 1 },
  doseName: { fontSize: 16, fontWeight: '700', color: c.text },
  doseMeta: { fontSize: 13, color: c.textMuted, marginTop: 2 },
  doseRight: { alignItems: 'flex-end', gap: 4 },
  doseOpenChevron: { fontSize: 20, color: c.textFaint, fontWeight: '600', marginLeft: 2 },
  doseTime: { alignItems: 'flex-end' },
  doseTimeVal: { fontSize: 12, fontWeight: '500', color: c.textMuted },
  doseTimeLbl: { fontSize: 10, color: c.textFaint },
  progressText: { fontSize: 10, color: c.accent, marginTop: 2, fontWeight: '500' },
  progressBarOuter: { height: 3, backgroundColor: c.card2, marginHorizontal: 14, marginBottom: 8, borderRadius: 2 },
  progressBarInner: { height: 3, backgroundColor: c.accent, borderRadius: 2 },
  miniStreak: { backgroundColor: c.warningSoft, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8, flexDirection: 'row', alignItems: 'center', gap: 3 },
  miniStreakText: { fontSize: 10, color: c.warningSoftText, fontWeight: '600' },
  vialStatus: { paddingHorizontal: 14, paddingBottom: 10 },
  vialStatusText: { fontSize: 11, color: c.textMuted },
  lastSiteChip: { marginHorizontal: 14, marginBottom: 8, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: c.accentSoft, borderRadius: 8, alignSelf: 'flex-start' },
  lastSiteText: { fontSize: 11, color: c.accentSoftText, fontWeight: '500' },
  doseActions: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingBottom: 16, paddingTop: 2 },
  doseBtn: { flex: 1, height: 40, borderRadius: 12, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center' },
  doseBtnText: { fontSize: 14, color: c.textMuted, fontWeight: '600' },
  doseBtnPrimary: { flex: 2, backgroundColor: c.accent, borderWidth: 0 },
  doseBtnPrimaryWrap: { flex: 2 },
  doseBtnFill: { flex: 0, alignSelf: 'stretch' },
  doseBtnOk: { backgroundColor: c.successSoft, borderWidth: 0 },
  doseBtnRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ringBox: { width: 58, height: 58 },
  ringSvg: { position: 'absolute', left: -16, top: -16 },
  subFill: { alignSelf: 'stretch' },
  flyDrop: { position: 'absolute', left: 0, top: 0, width: 10, height: 13, zIndex: 50, elevation: 50 },
  doseBtnPrimaryText: { fontSize: 14, color: c.accentText, fontWeight: '700' },
  emptyState: { padding: 20, alignItems: 'center' },
  emptyIcon: { fontSize: 48, marginBottom: 16 },
  emptyTitle: { fontSize: 22, fontWeight: '700', color: c.text, marginBottom: 8 },
  emptySub: { fontSize: 13, color: c.textMuted, textAlign: 'center', lineHeight: 20, marginBottom: 24 },
  tipBox: { backgroundColor: c.card2, borderRadius: 12, padding: 14, width: '100%', borderWidth: 0.5, borderColor: c.border },
  tipTitle: { fontSize: 11, fontWeight: '600', color: c.textFaint, letterSpacing: 0.5, marginBottom: 10 },
  tipRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 10 },
  tipNum: { width: 20, height: 20, borderRadius: 10, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' },
  tipNumText: { fontSize: 10, color: c.accentText, fontWeight: '600' },
  tipText: { fontSize: 12, color: c.textMuted, flex: 1, lineHeight: 18 },
  // Vial continuation + "still going?" pop-ups (Today redesign part 17): the prototype .scrim /
  // .sheet on Graduated tokens — raised sheet, 22/700 title, 17 ink2 body, 36 pt outline pills,
  // a raised 50 pt day field, capsule buttons (well secondary, act primary). Same words.
  promptOverlay: { flex: 1, backgroundColor: c.overlay, justifyContent: 'center', alignItems: 'center', padding: 16 },
  promptCard: { backgroundColor: c.raised, borderRadius: 26, padding: 20, gap: 14, width: '100%', maxWidth: 520 },
  promptTitle: { fontSize: 22, fontWeight: '700', lineHeight: 28, color: c.ink },
  promptProtocolName: { fontSize: 17, fontWeight: '600', color: c.ink },
  promptSub: { fontSize: 17, lineHeight: 22, color: c.ink2 },
  promptActions: { flexDirection: 'row', gap: 10 },
  promptBtnSecondary: { flex: 1, minHeight: 44, borderRadius: 22, backgroundColor: c.well, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  promptBtnSecondaryText: { fontSize: 15, fontWeight: '700', color: c.ink, textAlign: 'center' },
  promptBtnPrimary: { flex: 1, minHeight: 44, borderRadius: 22, backgroundColor: c.act, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  promptBtnPrimaryText: { fontSize: 15, fontWeight: '700', color: c.onAct, textAlign: 'center' },
  // A-121: the three stacked choices of "Ainda em andamento?" (full width, 8 apart).
  promptStack: { gap: 8 },
  promptStackBtn: { flex: 0, alignSelf: 'stretch' },
  // Yesterday / Today shortcut pills
});

// Today v2.1 (DESIGN.md §2–§5 + the approved prototype): titles 700, big numbers 500;
// cards = raised, radius 20–24, no border / shadow / tint; the one action in ink.
const todayV21Styles = (c) => ({
  container: { flex: 1, backgroundColor: c.ground },
  // A-135: the opening draws the same header (screens/components/TodaySkeleton TODAY_HEADER).
  header: TODAY_HEADER.header,
  headerRow: HEADER_ROW, // B2: title column + the search corner (lib/searchCorner)
  headerText: { flex: 1, minWidth: 0, gap: TODAY_HEADER.header.gap },
  date: { ...TODAY_HEADER.date, color: c.ink2 },
  title: { ...TODAY_HEADER.title, color: c.ink },
  block: { paddingHorizontal: 16, marginBottom: 26, gap: 10 },
  lab: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: 4, gap: 8 },
  labText: { fontSize: 17, fontWeight: '600', color: c.ink },
  labCount: { fontSize: 15, fontWeight: '500', color: c.ink3, fontVariant: ['tabular-nums'] },
  // Early dose (option B): the "Agora" / "Mais tarde hoje" labels inside the doses block and the
  // later list (the raised list of the Taken block, rows like Tomorrow's).
  subLabText: { fontSize: 15, fontWeight: '600', color: c.ink2 },
  laterLab: { marginTop: 6 },
  laterList: { backgroundColor: c.raised, borderRadius: 22, paddingHorizontal: 16 },
  earlyRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 10 },
  earlyRowSep: { borderTopWidth: 1, borderTopColor: c.line },
  earlyRowPicked: { borderWidth: 2, borderColor: c.ink, borderRadius: 14, paddingHorizontal: 10, marginHorizontal: -12 },
  laterMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 },
  sectionTitle: { fontSize: 22, fontWeight: '700', color: c.ink },
  // Insulin diary on Today (picture screen 6): theme tokens only.
  insGlucoseBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 34, borderRadius: 17, backgroundColor: c.raised, paddingHorizontal: 12, marginLeft: 'auto' },
  insGlucoseText: { fontSize: 14, fontWeight: '600', color: c.ink },
  insGroup: { backgroundColor: c.raised, borderRadius: 22, paddingHorizontal: 14 },
  insRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, paddingVertical: 12 },
  insRowSep: { borderTopWidth: 1, borderTopColor: c.line },
  insIco: { width: 36, height: 36, borderRadius: 18, backgroundColor: c.well, alignItems: 'center', justifyContent: 'center' },
  insText: { flex: 1, minWidth: 150, gap: 2 },
  insName: { fontSize: 16, fontWeight: '600', color: c.ink },
  insSub: { fontSize: 13, color: c.ink2 },
  insMono: { fontFamily: MONO['500'], fontSize: 13, color: c.ink2, fontVariant: ['tabular-nums'] },
  insActs: { alignItems: 'center', gap: 4 },
  insTake: { minHeight: 34, borderRadius: 17, backgroundColor: c.act, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  insTakeText: { fontSize: 14, fontWeight: '700', color: c.onAct },
  insSkip: { fontSize: 13, color: c.ink2, textDecorationLine: 'underline' },
  insHint: { fontSize: 13, lineHeight: 18, color: c.ink2, marginTop: 8, marginHorizontal: 4 },
  alist: { backgroundColor: c.raised, borderRadius: 22, paddingLeft: 16, paddingRight: 8 },
  aitem: {},
  aitemSep: { borderTopWidth: 1, borderTopColor: c.line },
  arow: { flexDirection: 'row', alignItems: 'center', minHeight: 64, gap: 12 },
  amain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  atext: { flex: 1, minWidth: 0, gap: 2 },
  atitleRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  atitle: { fontSize: 17, fontWeight: '600', color: c.ink },
  adot: { width: 7, height: 7, borderRadius: 4, backgroundColor: c.attention },
  abody: { fontSize: 15, color: c.ink2, fontVariant: ['tabular-nums'] },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.well, alignItems: 'center', justifyContent: 'center' },
  roundOn: { backgroundColor: c.ink },
  snz: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingLeft: 34, paddingBottom: 14 },
  pill: { minHeight: 36, borderRadius: 18, paddingHorizontal: 14, borderWidth: 1, borderColor: c.line, justifyContent: 'center' },
  pillText: { fontSize: 15, color: c.ink2 },
  pend: { backgroundColor: c.raised, borderRadius: 22, padding: 16, gap: 12 },
  pendRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pendText: { flex: 1, fontSize: 17, color: c.ink, fontVariant: ['tabular-nums'] },
  acts2: { flexDirection: 'row', gap: 10 },
  dose: { backgroundColor: c.raised, borderRadius: 24, paddingHorizontal: 18, paddingTop: 18, paddingBottom: 16, gap: 14 },
  // BK-8: the selected dose in the book layout — a 2 pt ink outline; the padding gives the
  // border's 2 pt back so the card does not move.
  dosePicked: { borderWidth: 2, borderColor: c.ink, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 14 },
  // BK-8 / BK-16: the same 2 pt ink outline on yesterday's pending row and an upcoming row.
  pendPicked: { borderWidth: 2, borderColor: c.ink, padding: 14 },
  upRowPicked: { borderWidth: 2, borderColor: c.ink, borderRadius: 14, paddingHorizontal: 10 },
  dtop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  ddot: { width: 10, height: 10, borderRadius: 5, marginTop: 8 },
  dinfo: { flex: 1, minWidth: 0, gap: 4 },
  dname: { fontSize: 20, fontWeight: '700', color: c.ink, letterSpacing: -0.2 },
  damt: { fontFamily: MONO['500'], fontSize: 16, color: c.ink, letterSpacing: -0.32, fontVariant: ['tabular-nums'] },
  dfreq: { fontSize: 15, color: c.ink2 },
  dsub: { fontSize: 15, color: c.ink2, fontVariant: ['tabular-nums'] },
  dright: { alignItems: 'flex-end', gap: 6, flexShrink: 1, maxWidth: '55%' }, // largest text: never squeezes the name out (re-walk 2026-12-05)
  dtimeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  dtime: { fontSize: 17, fontWeight: '600', color: c.ink, fontVariant: ['tabular-nums'], flexShrink: 1, textAlign: 'right' },
  dueTag: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 24, paddingHorizontal: 9, borderRadius: 12, borderWidth: 1, borderColor: c.attention, flexShrink: 1 },
  dueDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: c.attention },
  dueText: { fontSize: 12, fontWeight: '700', color: c.attention },
  tagLater: { flexDirection: 'row', alignItems: 'center', minHeight: 24, paddingHorizontal: 9, borderRadius: 12, borderWidth: 1, borderColor: c.line, flexShrink: 1 },
  tagLaterText: { fontSize: 12, color: c.ink3, fontWeight: '500' },
  draw: { backgroundColor: c.well, borderRadius: 16, paddingHorizontal: 14, paddingTop: 14, paddingBottom: 10, gap: 6 },
  drawHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  drawLabel: { fontSize: 15, color: c.ink2 },
  drawVal: { fontSize: 22, fontWeight: '500', color: c.ink, fontVariant: ['tabular-nums'] },
  drawUnit: { fontSize: 13, fontWeight: '400', color: c.ink3 },
  drawWarn: { fontSize: 15, fontWeight: '600', color: c.risk },
  calcNote: { fontSize: 13, lineHeight: 18, color: c.ink3, fontVariant: ['tabular-nums'], marginTop: 2 },
  calcMark: { color: c.ink2, fontWeight: '500' },
  dmeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', rowGap: 4, columnGap: 14 },
  dmetaRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dmetaText: { fontSize: 13, lineHeight: 18, color: c.ink2, fontVariant: ['tabular-nums'] },
  vialRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, paddingTop: 14, borderTopWidth: 1, borderTopColor: c.line },
  vialText: { fontSize: 13, lineHeight: 18, color: c.ink2, fontVariant: ['tabular-nums'] },
  // prototype btnlink r-body: 17 ink, underline in tick, 32 pt row
  // A-115 right page: Edit on top, the no-vial explanation, the protocol page below.
  pageHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 8, minHeight: 44 },
  pageBack: { flexShrink: 1, minHeight: 36, justifyContent: 'center' },
  pageBackText: { fontSize: 15, fontWeight: '600', color: c.ink },
  pageEdit: { minHeight: 36, paddingHorizontal: 16, borderRadius: 18, borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center' },
  pageEditText: { fontSize: 15, fontWeight: '600', color: c.ink },
  pageScroll: { paddingHorizontal: 16, paddingBottom: 32 },
  // A-115 FR-3: the why-no-supply box sits inside the protocol page (its gap spaces it), as wide as its blocks.
  // A-115 "1 sim" (founder 2026-10-16, picture a115-notice-contrast): the app's type scale and a 1 pt line border
  // so the notice holds its edge in dark (well alone nearly vanished on ground); same style in light.
  noVial: { padding: 14, borderRadius: 18, borderWidth: 1, borderColor: c.line, backgroundColor: c.well, gap: 6 },
  noVialTitle: { fontSize: 17, lineHeight: 22, fontWeight: '600', color: c.ink },
  noVialBody: { fontSize: 15, lineHeight: 20, color: c.ink2 },
  noVialBtn: { alignSelf: 'flex-start', marginTop: 6, minHeight: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: c.act, alignItems: 'center', justifyContent: 'center' },
  noVialBtnText: { fontSize: 15, fontWeight: '600', color: c.onAct },
  newVialBtn: { flexBasis: '100%', minHeight: 32, justifyContent: 'center' }, // A-132: "+ New vial" on its own line in the vial row
  addVialText: { fontSize: 17, color: c.ink, textDecorationLine: 'underline', textDecorationColor: c.tick, minHeight: 32, textAlignVertical: 'center' },
  acts: { flexDirection: 'row', gap: 10 },
  // A-78: a skipped slot's "you can still log it" line and its Mark taken.
  skipLine: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  skipLineText: { flex: 1, fontSize: 15, color: c.ink2 },
  skipLineBtn: { minHeight: 44, borderRadius: 22, backgroundColor: c.well, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  skipLineBtnText: { fontSize: 15, fontWeight: '700', color: c.ink },
  btnSkip: { flex: 1, minHeight: 52, borderRadius: 26, backgroundColor: c.well, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  btnSkipText: { fontSize: 17, fontWeight: '700', color: c.ink },
  btnAct: { flex: 1, minHeight: 52, borderRadius: 26, backgroundColor: c.act, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  btnActWide: { alignSelf: 'stretch', minHeight: 52, borderRadius: 26, backgroundColor: c.act, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, marginTop: 8 },
  btnActText: { fontSize: 17, fontWeight: '700', color: c.onAct },
  doseBtnPrimaryWrap: { flex: 2 },
  doseBtn: { minHeight: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  doseBtnPrimary: { backgroundColor: c.act },
  doseBtnOk: { backgroundColor: c.well },
  doseBtnFill: { alignSelf: 'stretch' },
  doseBtnRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch', paddingHorizontal: 12, gap: 6 },
  doseBtnLabel: { flexShrink: 1, textAlign: 'center' }, // council 2026-10-28: the row never limited the text, so it could not shrink or wrap
  doseBtnPrimaryText: { fontSize: 17, fontWeight: '700', color: c.onAct },
  doneCard: { gap: 12, backgroundColor: c.raised, borderRadius: 24, paddingHorizontal: 18, paddingVertical: 16 },
  doneRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  // DV-129: a skipped dose inside the caught-up card (picture .line: hairline on top, text in ink2).
  doneSkip: { flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: c.line, paddingTop: 12 },
  doneSkipText: { flex: 1, fontSize: 15, color: c.ink2 },
  doneSkipName: { fontWeight: '700', color: c.ink },
  doneText: { flex: 1, fontSize: 17, fontWeight: '600', color: c.ink },
  takenLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 6, paddingVertical: 4 },
  takenMark: { marginTop: 1 },
  takenFold: { marginTop: 4 },
  takenMain: { flex: 1, gap: 2 },
  takenTitle: { fontSize: 17, fontWeight: '600', color: c.ink },
  takenItem: { fontSize: 15, color: c.ink2, fontVariant: ['tabular-nums'] },
  // Part 10 opened (prototype .list + .li): raised list, 48 pt head, 44 pt rows with 1 pt lines
  takenList: { backgroundColor: c.raised, borderRadius: 22, paddingHorizontal: 16 },
  takenHead: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingVertical: 10 },
  takenGrow: { flex: 1 },
  takenRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.line },
  takenDot: { width: 9, height: 9, borderRadius: 5, marginLeft: 6 },
  takenName: { fontSize: 17, color: c.ink },
  // DO-17: the name and, under it, the mark and observation line (one line).
  // The name keeps its width (up to half the row): flex 1 (basis 0) let "13:03 · Abdômen, superior direito" cut "BPC-157" to "BP…" (Fold 2026-11-26).
  takenMainCol: { flexShrink: 0, maxWidth: '50%', gap: 2 },
  takenObs: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  takenObsText: { flex: 1, fontSize: 14, color: c.ink2 },
  takenWhen: { flex: 1, minWidth: 0, textAlign: 'right', fontSize: 15, color: c.ink2, fontVariant: ['tabular-nums'] },
  foldList: { backgroundColor: c.raised, borderRadius: 22, paddingHorizontal: 16 },
  foldSep: { borderTopWidth: 1, borderTopColor: c.line },
  foldHead: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60 },
  foldTitle: { flex: 1, fontSize: 17, fontWeight: '600', color: c.ink },
  foldCount: { fontSize: 15, color: c.ink2, fontVariant: ['tabular-nums'] },
  upRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.line },
  upTimeCol: { gap: 1 }, // width: useColumnWidth (88 pt at least, the widest date of the language)
  upDay: { fontSize: 15, color: c.ink, fontVariant: ['tabular-nums'] },
  measureSelf: { alignSelf: 'flex-start' }, // a measured cell reports its own text width (useColumnWidth)
  updot: { width: 9, height: 9, borderRadius: 5 },
  upTime: { fontSize: 15, color: c.ink2, fontVariant: ['tabular-nums'] },
  upMain: { flex: 1, minWidth: 0, gap: 1 },
  upName: { fontSize: 17, color: c.ink },
  upAmt: { fontSize: 15, color: c.ink2, fontVariant: ['tabular-nums'] },
  upAmtVal: { fontFamily: MONO['500'], color: c.ink },
  laterHint: { fontSize: 15, color: c.ink3, fontVariant: ['tabular-nums'] },
  laterRow: { minHeight: 44, justifyContent: 'center', paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.line },
  empty: { marginHorizontal: 16, marginBottom: 26, backgroundColor: c.raised, borderRadius: 24, padding: 24, alignItems: 'center', gap: 8 },
  emptyTitle: { fontSize: 22, fontWeight: '700', color: c.ink, textAlign: 'center' },
  emptySub: { fontSize: 15, color: c.ink2, textAlign: 'center' },
  disclaimer: { fontSize: 13, lineHeight: 18, color: c.ink3, textAlign: 'left', marginHorizontal: 20, marginTop: -4 },
  undoBar: { position: 'absolute', left: 12, right: 12, bottom: 18, flexDirection: 'row', alignItems: 'center', gap: 18, backgroundColor: c.toast, borderRadius: 18, paddingHorizontal: 18, paddingVertical: 14 },
  takeNoticeBar: { position: 'absolute', left: 12, right: 12, bottom: 18, backgroundColor: c.toast, borderRadius: 18, paddingHorizontal: 18, paddingVertical: 14 },
  undoBarText: { flex: 1, fontSize: 17, color: c.toastText, fontWeight: '400' },
  undoBarActions: { flexDirection: 'row', gap: 18, alignItems: 'center' },
  undoBarAction: { fontSize: 17, color: c.toastText, fontWeight: '700', textDecorationLine: 'underline' },
  takeNoticeText: { fontSize: 17, color: c.toastText, fontWeight: '400' },
});
