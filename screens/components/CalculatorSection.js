/**
 * DoseTrace — Energy & protein calculator (the Progress screen, behind Journey's tile)
 *
 * One card on top (docs/specs/progress-one-card.md, founder 2026-10-02 from the pictures):
 * weight + daily burn, the since and formula lines, Your target, Log today's weight, then the
 * Weigh-ins and Your numbers folds — all inside ONE card (lib/progressCard progressLayout).
 * Below it the daily plan and the reality check. First use: the same card with "—", Your
 * numbers open under the hero (no fold), Your target, Weigh-ins "None yet"; then the reality
 * check. The daily burn needs weight, height, age and sex (founder option A); an existing
 * user's weight + body fat number is kept with "Complete your numbers". A weight changed in
 * Your numbers asks first once weigh-ins exist (it works like a weigh-in).
 * Then the disclaimer and Understand the numbers / Sources. Log today's weight,
 * the reality-check start, the target and a past weigh-in are bottom sheets; Start over,
 * Stop and Remove target ask first in DoseTrace sheets. The reality check finishes from
 * the user's own weigh-in (day 21) and food log (7 days in a row) — nothing typed twice.
 *
 * A one-shot general-wellness REALITY CHECK (BODY_TAB_SPEC): estimate BMR →
 * TDEE → a calorie target (as a % of TDEE) → a protein target, from the user's
 * own body-composition inputs. Plus plain-language explainers about why the
 * scale is noisy and why a flat deficit stops working.
 *
 * IMPORTANT — regulatory framing (hard rules from the spec):
 *   • Every output is an ESTIMATE, never a prescription.
 *   • NOTHING here is tied to any dose, drug, or compound — no mg/kg, no
 *     weight feeding a dose field. It is drug-agnostic energy math.
 *   • It reports numbers; it never diagnoses. No medical-cause suggestions.
 *   • Body composition points to gyms (a fitness service), not doctors.
 */

import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import useKeptState from '../../components/useKeptState';
import { numbersWeight, afterWeighInDelete } from '../../lib/numbersWeight';
import { openPicker } from '../../lib/pickerGate';
import { weightTrend } from '../../lib/weightTrend';
import { bodyComposition, measuredBurn, resultMathPatch, resultMath } from '../../lib/bodyFatBurn';
import { View, Text, ScrollView, TextInput, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import DecoratedText from '../../components/DecoratedText';
import Modal from '../../components/PresenceModal';
import { useWindowSize } from '../../lib/windowSize';
import Svg, { Path, Rect, Line, Text as SvgText } from 'react-native-svg';
import { useFocusEffect, useNavigation, useIsFocused } from '@react-navigation/native';
import { getCachedUser, supabase } from '../../lib/supabase';
import { profileMeta } from '../../lib/pendingGateStore';
import { hasPremium } from '../../lib/entitlement';
import { usePremiumUpdates } from '../../lib/usePremium';
import { realityCheckAccess, mergeWeighIn } from '../../lib/weighInAccess';
import { profileBodyInputs } from '../../lib/bodyProfile';
import { activitySource, activityKeyForMultiplier, legacyActivity } from '../../lib/activityLevels';
import { useLanguage } from '../../i18n/LanguageContext';
import { pluralKey } from '../../lib/plural';
import { useTheme } from '../../lib/theme';
import { useSheetGap } from '../../components/useSheetInset';
import useSheetKeyboard from '../../components/useSheetKeyboard';
import { CONTENT_MAX_WIDTH } from '../../lib/responsive';
import { MONO } from '../../lib/fonts';
import {
  energyPlan, ACTIVITY_LEVELS, weeklyRateKg,
  targetProjection, seriesRatePerWeek, goalsForTdee, planWarnings, TARGET_MIN_WINDOW_DAYS, weeklyPace,
  lbToKg, kgToLb, inToCm, cmToIn,
} from '../../lib/energyCalc';
import { syncAllNotifications, REALITY_CHECK_DAYS } from '../../lib/notifications';
import { getRealityStart, setRealityStart, clearRealityStart, getCalcInputs, saveCalcInputs } from '../../lib/realityCheck';
import { createScreenSave } from '../../lib/calcInputsSync';
import { switchUnitField, fieldMetric, fieldSave, fieldLoad, fieldFromMetric } from '../../lib/unitFields';
import { validStartDate, stepStartDate, weighInOn, earliestStart, prefillStartWeight, checkOutcome, parseTypedKcal, typedIntakeFor, typedIntakePatch, resultSourcePatch, resultSource, checkAlert, rcStatusKey, closedCheckPatch, closedCheckShown, CLEAR_CLOSED_CHECK } from '../../lib/realityCheckRules';
import { mergeCalcInputs } from '../../lib/realityCheckStore';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { requestSync, notifyDataChanged } from '../../lib/sync';
import { getDraft, clearDraft, keepDraft } from '../../lib/draftStore';
import { keepProgress, readProgress, draftUnit as storedDraftUnit, dropUnitMismatch, moveStaleToday, restampWaiting, savedUnitOf } from '../../lib/progressDraft';

// The kept drafts of this screen that hold a weight / waist in the unit shown (lib/progressDraft stamps them with it).
const UNIT_DRAFTS = ['progress:numbersWeight', 'progress:rcWeigh', 'progress:target', 'progress:pastWeighIn', 'progress:todayWeigh', 'progress:weighInEdit', 'progress:staleWeighIn'];
import { localISO } from '../../lib/localDate';
import { createDebouncedSave } from '../../lib/debouncedSave';
import {
  getFoodLogsSince,
  getRealityChecks, upsertRealityCheck,
  getCalcSnapshots, upsertCalcSnapshot, correctCalcSnapshot, deleteCalcSnapshot,
  getCalcTarget, upsertCalcTarget, clearCalcTarget,
} from '../../lib/database';

// Durable per-device flag: the one-time legacy metadata->tables migration ran here.
const MIGRATED_KEY = 'dosetrace_calc_history_migrated_v55';

// Map synced DB rows (snake_case columns) <-> the shape the UI/chart use.
const rcRowToUI = (r) => ({ date: r.entry_date, tdee: r.tdee, ratePerWeekKg: r.rate_per_week_kg });
const snapRowToUI = (r) => ({ date: r.entry_date, weightKg: r.weight_kg, waistCm: r.waist_cm, bodyFatPct: r.body_fat_pct, lbm: r.lbm, bmr: r.bmr, tdee: r.tdee });
import ProgressChart from './ProgressChart';
import FeatureIcon from '../../components/FeatureIcon';
import { SexWhy } from '../../components/SexAtBirthWhy';
import { sexTapAction } from '../../lib/sexAtBirth';
import { FoodReminderRow } from './NutritionLogger';
import { intakeRun, MIN_RUN_DAYS, checkSoFar } from '../../lib/nutrition';
import { exampleValues, activityParts, targetTicks } from '../../lib/progressFormat';
import { weighInValuesOk, weighInFormValues, readWeighInForm, weighInActions, checkStartPatch, startWeighInChoice } from '../../lib/weighInEdit';
import { formatDate, formatNumber, formatInt, decimalText, inputNumber, MONTHS_SHORT } from '../../lib/localeFormat';
import useColumnWidth from '../../components/useColumnWidth';
import { parseMeasure, savedFieldText, canonicalDecimal } from '../../lib/doseMath';
import { progressLayout, dailyBurnGate, legacyBurnFromSaved, numbersLine, weighInsLine, weightEditAsk, weightEditWrite } from '../../lib/progressCard';
import { dateColumns, dateAfter } from '../../lib/wheelPick';
import { DTSheet, DTPickerSheet, DTWheel, AndroidDateDialog } from './ProtocolParts';
import MealTimesSheet, { shouldAskMeals } from './MealTimesSheet';
import { FeaturePreviewSheet } from '../../components/FeaturePreviews';
import FoldChevron from '../../components/FoldChevron';
import RowChevron from '../../components/RowChevron';
import PlanBars from './PlanBars';
import PlanActualCard from './PlanActualCard';
import { planTargets, todayBars } from '../../lib/planActual';
import { dayFoodTotal } from '../../lib/foodThread';
import { loadFoodAccess, ensureFreeStart } from '../../lib/foodLogActions';
import CheckMark from '../../components/CheckMark';
import SegmentedBar from '../../components/SegmentedBar';
import LearnBlock from './LearnBlock';
import { requestLearn } from '../../lib/appSearchStore';
import useKeyboardLift from '../../components/useKeyboardLift';
import useClock from '../../components/useClock';
import WholeWordText from '../../components/WholeWordText';

// LOCAL date (journey-review F1): a UTC date shifted check starts/snapshots by a day.
const todayISO = () => localISO();
// Whole days between two YYYY-MM-DD dates (noon-anchored to dodge DST).
const daysBetween = (fromISO, toISO) => {
  const a = new Date(fromISO + 'T12:00:00').getTime();
  const b = new Date(toISO + 'T12:00:00').getTime();
  return Math.max(0, Math.round((b - a) / 86400000));
};
// History is no longer capped: the synced tables hold full history (capping would
// delete a user's older entries — a data-loss the "never lose data" rule forbids).
// Chart width tracks the measured window (fold/unfold, rotation) — see useWindowSize in the component.


const BF_SOURCES = ['dexa', 'gym', 'calipers', 'scale', 'unknown'];
const round10 = n => Math.round(n / 10) * 10;
const round5 = n => Math.round(n / 5) * 5;

// flushRef (optional): the screen gets a function that writes any pending input now, for its
// beforeLeave on a fold or unfold (S-26 BK-10). paneWidth (optional): the width of the book
// page it sits on, so the chart fits the page instead of the whole unfolded window.
// App search landings (AS-8, AS-27); 'reality' and 'weighin' are the older links (Today, A-44).
const SEARCH_FOCUS = ['weighins', 'numbers', 'target', 'learn'];
// AS-27 / AS-18 (Fold emulator 2026-12-03): the landing scrolls once the page has stopped laying out for this
// long. Measured on the Fold, the first landing went to the block's place from BEFORE the saved numbers were drawn.
const LAND_SETTLE_MS = 200;

// bookFocus / bookFocusKey: the same landings on the Fold's right page (Journey's selection, AS-18).
export default function CalculatorSection({ header = null, flushRef = null, paneWidth = null, focus = null, focusKey = null, bookFocus = null, bookFocusKey = null, learnItem = null, mark = null }) {
  // The landing the app search asked for: the pushed screen's focus, or the Fold page's (bookFocus).
  const landFocus = focus || bookFocus;
  const landKey = focus ? focusKey : bookFocusKey;
  const { t, language } = useLanguage();
  // Every number typed here is read the way the app language writes it ("86,5"; review 2026-10-02).
  const num = v => { const n = parseMeasure(v, language); return Number.isFinite(n) ? n : null; }; // body numbers: in English a comma stays the decimal
  const { colors } = useTheme();
  const navigation = useNavigation();
  const { width: windowWidth, fontScale } = useWindowSize(); // the measured window (A-129)
  const CHART_WIDTH = Math.min(paneWidth || windowWidth, CONTENT_MAX_WIDTH) - 68; // screen gutter 16 + card padding 18, both sides
  const s = useMemo(() => makeStyles(colors), [colors]);
  // Your reality check so far: the date column fits its widest date in this language (founder
  // 2026-10-02, "30 de / set." wrapped in a fixed 64 pt column).
  const [dateColW, onDateColLayout] = useColumnWidth(64, language);

  const [unit, setUnit] = useState('metric');       // 'metric' | 'imperial'
  // The unit the kept drafts' values are shown in: the one a restored draft was typed in until the saved unit is read (load),
  // then the unit shown. A draft typed in another unit, or the weigh-in draft of another day, is dropped (lib/progressDraft).
  // A weigh-in typed for today before midnight and kept past it comes back as the past weigh-in of its day (once, before any read,
  // and before the draft unit is read: the moved draft carries its stamp).
  const staleMoved = useRef(false);
  if (!staleMoved.current) { staleMoved.current = true; moveStaleToday({ today: todayISO(), earliest: earliestStart(todayISO()) }); }
  const draftUnit = useRef(null);
  if (draftUnit.current === null) draftUnit.current = storedDraftUnit(UNIT_DRAFTS) || 'metric';
  const keptDraft = (key) => readProgress(key, { unit: draftUnit.current, today: todayISO() });
  const keepKept = (key, value, opts) => keepProgress(key, value, { unit: draftUnit.current, ...opts });
  // S25 2026-11-07: per unit-switchable field, the exact text typed and its unit while the field shows
  // a conversion (lib/unitFields) — a Metric / Imperial switch never changes the value.
  const unitMemo = useRef({});
  const [weight, setWeight] = useState('');         // the weight the math uses (saved)
  // A-101e: when the weight was last typed / weighed (saved with the inputs); a newer weigh-in wins.
  const [weightAt, setWeightAt] = useState(null);
  const setWeightNow = (v, at) => { setWeight(v); setWeightAt(at || todayISO()); };
  // The Your numbers weight field. Before any weigh-in it IS the weight (saved as typed);
  // once weigh-ins exist a change is decided when the field is left (ask first, PO-14), and
  // until then it is kept in lib/draftStore like the other forms' typed text.
  const [wDraft] = useState(() => keptDraft('progress:numbersWeight'));
  const [weightField, setWeightField] = useState(() => (wDraft && wDraft.text) || '');
  // Founder option A (PO-12/13): an existing user's weight + body fat daily burn is kept.
  const [legacyBurn, setLegacyBurn] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [filledSticky, setFilledSticky] = useState(false); // the card stays "filled" this visit once it was
  const [bfSource, setBfSource] = useState('gym');
  const [bodyFat, setBodyFat] = useState('');
  const [sex, setSex] = useState('male');
  // Sex assigned at birth as set in the PROFILE (male|female) or null if unset.
  // The Mifflin BMR path is sex-specific, so we won't compute it off the 'male'
  // default — we gate on this and prompt the user to complete their profile.
  const [profileSex, setProfileSex] = useState(null);
  const [age, setAge] = useState('');
  const [ageFromProfile, setAgeFromProfile] = useState(false); // S-04: age follows the profile birth year
  const [height, setHeight] = useState('');
  const [activity, setActivity] = useState(1.375);
  // When the user last chose the activity HERE (m14: the latest choice, here or in Edit
  // profile, wins; lib/activityLevels activitySource). Kept in the calculator payload.
  const [activitySetAt, setActivitySetAt] = useState(null);
  const metaRef = useRef(null);
  const [goal, setGoal] = useState('lose');
  const [waist, setWaist] = useState('');
  const [numbersOpen, setNumbersOpen] = useState(null); // "Your numbers" collapse: null = auto (open until there is a plan)
  const [introOpen, setIntroOpen] = useState(false);    // "What this is" inside the daily plan
  const [premium, setPremium] = useState(false);
  const [rcFree, setRcFree] = useState(false); // free 7 days of food log + reality check (FL-41)
  const [snapshots, setSnapshots] = useState([]);
  // Text typed in the forms below and not saved yet comes back from lib/draftStore when this
  // screen remounts (a fold or unfold, another Journey item, leaving and coming back), and is
  // kept until it is saved or the app closes (S-26 BK-14, A-77). Read once, on mount.
  const [rcDraft] = useState(() => keptDraft('progress:rcWeigh'));
  const [tgtDraft] = useState(() => keptDraft('progress:target'));
  const [bfDraft] = useState(() => keptDraft('progress:pastWeighIn'));
  // null = today; else a past weigh-in day (≤ 7 days back; a kept day that is now too old is dropped)
  const [rcStartDate, setRcStartDate] = useState(() => (rcDraft && rcDraft.startDate && validStartDate(rcDraft.startDate, todayISO()) ? rcDraft.startDate : null));
  const rcThenAuto = useRef(rcDraft && rcDraft.thenAuto != null ? rcDraft.thenAuto : null); // the start weight the date picker last filled in (never overwrite a typed one)
  // Reality check: the start weight typed in the start sheet (display units).
  const [rcThen, setRcThen] = useState(() => (rcDraft && rcDraft.then) || '');
  const [rcStart, setRcStart] = useState(null);     // { date, weightKg } — open check-in
  const [rcStartOpen, setRcStartOpen] = useState(false); // the start sheet (part 9)
  const [mealsOpen, setMealsOpen] = useKeptState('meals:calc:open', false); // MR-3: "Your meals", right after a check starts
  const [rcExplain, setRcExplain] = useState(false);     // free plan: "See how it works" (part 11)
  const [soFarOpen, setSoFarOpen] = useState(false);
  const [rcLogOpen, setRcLogOpen] = useState(false); // founder 2026-10-27: the history arrives closed     // "Your reality check so far" (part 8)
  const [realityLog, setRealityLog] = useState([]); // saved reality checks over time
  const [foodRows, setFoodRows] = useState([]); // food_logs rows, for the check's run and day list
  // Calories typed by hand (founder 2026-10-02) and the sources of finished results, from
  // the synced calc_inputs payload ({ rcTypedKcal, rcResultSources }); re-read each focus.
  const [rcInputs, setRcInputs] = useState(null);
  const [kcalDraft] = useState(() => getDraft('progress:rcKcal'));
  const [kcalOpen, setKcalOpen] = useState(() => !!(kcalDraft && kcalDraft.open));
  const [kcalText, setKcalText] = useState(() => (kcalDraft && kcalDraft.text) || '');
  const [confirm, setConfirm] = useState(null); // DoseTrace confirm sheet (Start over? / Stop / Remove target / sex)
  // Log today's weight (parts 5-6); its typed values survive a remount like the other forms.
  const [wiDraft] = useState(() => keptDraft('progress:todayWeigh'));
  const [wiOpen, setWiOpen] = useState(() => !!(wiDraft && wiDraft.open));
  const [wiWeight, setWiWeight] = useState(() => (wiDraft && wiDraft.weight) || '');
  const [wiBf, setWiBf] = useState(() => (wiDraft && wiDraft.bf) || '');
  const [wiWaist, setWiWaist] = useState(() => (wiDraft && wiDraft.waist) || '');
  // Weigh-ins card (part 13): folded by default; the newest five unless Show all.
  const [weighOpen, setWeighOpen] = useState(false);
  const [showAllW, setShowAllW] = useState(false);

  // ── Personal target (build 56) ──────────────────────────────────
  const [target, setTarget] = useState(null);        // the saved calc_targets row
  const [targetEditing, setTargetEditing] = useState(() => !!tgtDraft); // a kept target draft reopens its sheet
  const [tgtWeight, setTgtWeight] = useState(() => (tgtDraft && tgtDraft.weight) || '');     // display units
  const [tgtBF, setTgtBF] = useState(() => (tgtDraft && tgtDraft.bf) || '');             // %
  const [tgtDate, setTgtDate] = useState(() => (tgtDraft && tgtDraft.date) || null);       // ISO 'YYYY-MM-DD' | null
  const [showTgtDatePicker, setShowTgtDatePicker] = useState(false); // the date picked is kept by its own draft; the open dialog is not
  // Backfill a past weigh-in (seeds the measured rate sooner).
  const [bfOpen, setBfOpen] = useState(() => !!(bfDraft && bfDraft.open));
  const [bfDate, setBfDate] = useState(() => (bfDraft && bfDraft.date) || todayISO());
  const [bfWeight, setBfWeight] = useState(() => (bfDraft && bfDraft.weight) || '');
  const [bfBodyFat, setBfBodyFat] = useState(() => (bfDraft && bfDraft.bf) || '');
  const [showBfDatePicker, setShowBfDatePicker] = useState(false); // the date picked is kept by its own draft; the open dialog is not
  const [bfMsg, setBfMsg] = useState(false);

  const loadedRef = useRef(false);
  // DV-010: the inputs as this screen loaded / last SAVED them (lib/calcInputsSync createScreenSave).
  const screenSave = useRef(null);
  if (!screenSave.current) screenSave.current = createScreenSave(saveCalcInputs);
  const userIdRef = useRef(null);
  const migratedRef = useRef(false); // legacy metadata->table migration ran this session
  // A-164: a Premium change made elsewhere applies while open (the free week follows it too).
  usePremiumUpdates((pro) => {
    setPremium(pro);
    // Not before load() knows the user: loadFoodAccess(null) would lock the free week (Gate B review).
    if (!userIdRef.current) return;
    // DV-101 (AD-14): the reality check's free access is the free days only — never a lapsed payer's grace week.
    loadFoodAccess(userIdRef.current).then((r) => setRcFree(!!(r.access.canLog && r.access.mode === 'free_days'))).catch(() => {});
  });

  useFocusEffect(useCallback(() => { load(); }, []));

  async function load() {
    setPremium(await hasPremium());
    const user = await getCachedUser();
    const uid = user?.id || null;
    // Free users get the reality check (and food log) for 7 days too (FL-41).
    try { const a = (await loadFoodAccess(uid)).access; setRcFree(!!(a.canLog && a.mode === 'free_days')); } catch { setRcFree(false); } // DV-101
    // Set EVERY load (not only the first) so a save can never no-op because the
    // session wasn't ready on the first focus.
    if (uid) userIdRef.current = uid;

    // Food log rows (feed the reality-check intake over the check window).
    // Re-read each focus so newly-logged meals — catch-ups included — move it.
    try {
      if (uid) {
        const since = new Date(); since.setDate(since.getDate() - 366);
        setFoodRows(getFoodLogsSince(uid, localISO(since)) || []);
      }
    } catch { /* ignore */ }

    // One-time-per-ACCOUNT migration of legacy user_metadata history into the
    // synced tables. Gated on a DURABLE per-account flag (calc_history_migrated_v55),
    // NOT table-emptiness — so a user who CLEARS their log is never re-imported, and
    // a second device never double-migrates (which would inject duplicate cloud
    // rows). Metadata arrays are LEFT as a backup for a later cleanup build. Runs at
    // most once per session (migratedRef).
    if (uid && !migratedRef.current) {
      migratedRef.current = true;
      // FAIL OPEN: a throw here (e.g. a malformed legacy entry) must never block
      // render or crash the 53->55 upgrade launch. Two gates: a DURABLE LOCAL flag
      // (AsyncStorage — persists even offline, so a clear-then-relaunch on this
      // device is never re-migrated → no resurrection) AND the cloud flag (so no
      // second device repeats the migration). Migration runs only if NEITHER is set;
      // both are then reconciled so it never re-runs.
      try {
        const localDone = !!(await AsyncStorage.getItem(MIGRATED_KEY).catch(() => null));
        const cloudDone = !!user?.user_metadata?.calc_history_migrated_v55;
        if (!localDone && !cloudDone) {
          const metaChecks = user?.user_metadata?.calc_reality_checks;
          const metaSnaps = user?.user_metadata?.calc_snapshots;
          if (Array.isArray(metaChecks)) for (const c of metaChecks) if (c && c.date) upsertRealityCheck(uid, { entry_date: c.date, tdee: c.tdee ?? null, rate_per_week_kg: c.ratePerWeekKg ?? null });
          if (Array.isArray(metaSnaps)) for (const sn of metaSnaps) if (sn && sn.date) upsertCalcSnapshot(uid, { entry_date: sn.date, weight_kg: sn.weightKg ?? null, waist_cm: sn.waistCm ?? null, body_fat_pct: sn.bodyFatPct ?? null, lbm: sn.lbm ?? null, bmr: sn.bmr ?? null, tdee: sn.tdee ?? null });
          requestSync?.();
          await AsyncStorage.setItem(MIGRATED_KEY, '1').catch(() => {}); // durable, offline-safe — closes the resurrection hole
          supabase.auth.updateUser({ data: { calc_history_migrated_v55: true } }).catch(() => {}); // cross-device (eventual)
        } else {
          // Already migrated somewhere — make both gates agree so it never re-runs.
          if (!localDone) await AsyncStorage.setItem(MIGRATED_KEY, '1').catch(() => {});
          if (!cloudDone) supabase.auth.updateUser({ data: { calc_history_migrated_v55: true } }).catch(() => {});
        }
      } catch { /* fail open — retry next launch */ }
    }

    // Read history from the synced tables EVERY focus, so rows pulled by sync (or
    // just saved) show up without needing a remount.
    if (uid) {
      setRealityLog(getRealityChecks(uid).map(rcRowToUI));
      setSnapshots(getCalcSnapshots(uid).map(snapRowToUI));
      setTarget(getCalcTarget(uid));
    }

    // S-04 / FX-10: the PROFILE is the only source for sex and age — applied on every
    // focus so a change in Settings reaches the BMR; saved calculator values are used
    // only while the profile has none.
    let body = null;
    {
      const savedForBody = await getCalcInputs().catch(() => null);
      setRcInputs(savedForBody ? { rcTypedKcal: savedForBody.rcTypedKcal ?? null, rcResultSources: savedForBody.rcResultSources ?? null, rcClosed: savedForBody.rcClosed ?? null } : null);
      // DV-114 Gate B 2: the profile with an 18+ / profile answer still kept on this phone laid over it.
      body = profileBodyInputs({ meta: profileMeta(user), saved: savedForBody, now: new Date() });
      setSex(body.sex);
      setProfileSex(body.profileSex);
      setAgeFromProfile(body.ageFromProfile);
      if (body.ageFromProfile || !loadedRef.current) setAge(body.age);
      // m14: ONE activity answer — the profile's level unless the user chose later here. Read
      // on every focus, so a change in Edit profile reaches the daily burn. A different old
      // calculator answer that the profile replaces is kept in the payload (activityBefore).
      metaRef.current = profileMeta(user);
      const act = activitySource({ meta: profileMeta(user), saved: savedForBody });
      if (act.multiplier != null) setActivity(act.multiplier);
      if (savedForBody && savedForBody.activitySetAt && !loadedRef.current) setActivitySetAt(savedForBody.activitySetAt);
      if (act.from === 'profile' && savedForBody && savedForBody.activity != null && savedForBody.activityBefore == null
        && activityKeyForMultiplier(savedForBody.activity) !== act.key) {
        saveCalcInputs({ activityBefore: savedForBody.activity }).catch(() => {});
      }
    }
    if (loadedRef.current) return;
    // ── one-time seeding (open weigh-in + profile defaults + saved calc inputs) ──
    // Cloud-backed (survives a wipe / re-auth); restores from user_metadata if the
    // local cache was cleared. See lib/realityCheck.js.
    const rcs = await getRealityStart();
    if (rcs) setRcStart(rcs);
    // Synced calc_inputs table (S-03); the old metadata only before migration.
    let savedReadFailed = false;
    const saved = await getCalcInputs().catch(() => { savedReadFailed = true; return null; });
    // A weight typed in Your numbers and not decided yet (PO-14) comes back from the draft.
    const savedObj = saved && typeof saved === 'object' ? saved : null;
    const savedUnit = savedUnitOf(savedObj, savedReadFailed); // null when the read failed: the drafts are not judged by a unit that was not read
    // A kept draft typed in another unit than the saved one is dropped (a 180 typed in lb never reads as 180 kg).
    restampWaiting(savedUnit, (t, from, to) => switchUnitField(t, 'weight', from, to, null, language).text, { alsoKeys: ['progress:pastWeighIn', 'progress:todayWeigh'] }); // a parked or moved weigh-in follows the unit, never dropped
    { // the moved / typed weigh-in drafts were read at render in the unit they carry: the fields take the converted text
      const pw = readProgress('progress:pastWeighIn', {}); if (pw && pw.weight != null && pw.weight !== (bfDraft && bfDraft.weight)) setBfWeight(pw.weight);
      const tw = readProgress('progress:todayWeigh', {}); if (tw && tw.weight != null && tw.weight !== (wiDraft && wiDraft.weight)) setWiWeight(tw.weight);
    }
    const dropped = dropUnitMismatch(UNIT_DRAFTS, savedUnit);
    if (savedUnit) draftUnit.current = savedUnit;
    if (dropped.includes('progress:rcWeigh')) { setRcThen(''); setRcStartDate(null); rcThenAuto.current = null; }
    if (dropped.includes('progress:target')) { setTargetEditing(false); setTgtWeight(''); setTgtBF(''); setTgtDate(null); }
    if (dropped.includes('progress:pastWeighIn')) { setBfOpen(false); setBfDate(todayISO()); setBfWeight(''); setBfBodyFat(''); }
    if (dropped.includes('progress:todayWeigh')) { setWiOpen(false); setWiWeight(''); setWiBf(''); setWiWaist(''); }
    if (dropped.includes('progress:weighInEdit')) setWeEdit(null);
    const numbersDraft = dropped.includes('progress:numbersWeight') ? null : wDraft;
    const typedAs = savedObj && savedObj.typedAs && typeof savedObj.typedAs === 'object' ? savedObj.typedAs : {};
    // Read as saved (comma = decimal); a field saved as a conversion comes back with its typed source.
    const load = (key, kind) => (savedObj && savedObj[key] != null ? fieldLoad(savedObj[key], typedAs[key], kind, savedUnit, language) : null);
    const wLoad = load('weight', 'weight'), hLoad = load('height', 'length'), waLoad = load('waist', 'length');
    const savedW = wLoad ? wLoad.text : '';
    unitMemo.current = { weight: wLoad && wLoad.memo, weightField: wLoad && wLoad.memo, height: hLoad && hLoad.memo, waist: waLoad && waLoad.memo };
    setWeightField(numbersDraft && numbersDraft.text != null ? numbersDraft.text : savedW);
    // PO-13: decided once from what was saved before this version, then kept in the payload.
    setLegacyBurn(legacyBurnFromSaved({ saved, sexKnown: !!(body && body.profileSex), age: body ? body.age : null }));
    if (saved && typeof saved === 'object') {
      if (saved.unit) setUnit(saved.unit);
      if (wLoad) setWeight(wLoad.text);
      if (saved.weightAt) setWeightAt(saved.weightAt);
      if (saved.bfSource) setBfSource(saved.bfSource);
      if (saved.bodyFat != null) setBodyFat(savedFieldText(saved.bodyFat, language));
      if (hLoad) setHeight(hLoad.text);
      if (saved.goal) setGoal(saved.goal);
      if (waLoad) setWaist(waLoad.text);
    }
    // DV-010 (Gate B 1.3.1 item 5): what this screen shows; its saves send only the keys edited here.
    screenSave.current.loaded(saved);
    loadedRef.current = true;
    setLoaded(true);
  }

  // Convert display inputs → metric for the math.
  // The typed value at full precision, never a rounded conversion (lib/unitFields).
  const metric = useMemo(() => ({
    weightKg: fieldMetric(weight, 'weight', unit, unitMemo.current.weight, language),
    heightCm: fieldMetric(height, 'length', unit, unitMemo.current.height, language),
  }), [weight, height, unit, language]);

  // PO-12 / PO-13 (founder option A): the daily burn needs weight, height, age and sex (the
  // profile's — never the 'male' default); body fat only sharpens it (the engine then uses
  // Katch-McArdle, unchanged). An existing user's weight + body fat number is kept.
  const burnGate = useMemo(() => dailyBurnGate({
    weightKg: metric.weightKg,
    heightCm: metric.heightCm,
    age: num(age),
    sexKnown: !!profileSex,
    bodyFatPct: bfSource === 'unknown' ? null : num(bodyFat),
    legacyBurn,
  }), [metric, age, profileSex, bfSource, bodyFat, legacyBurn]);
  const result = useMemo(() => {
    const isUnknown = bfSource === 'unknown';
    const plan = energyPlan({
      weightKg: metric.weightKg,
      heightCm: metric.heightCm,
      age: num(age),
      sex,
      bodyFatPct: isUnknown ? null : num(bodyFat),
      activity,
      goal,
    });
    if (!plan.ok) return plan.warnings.length ? { invalid: true, warnings: plan.warnings } : null;
    return burnGate.show ? plan : null;
  }, [metric, age, sex, bodyFat, bfSource, activity, goal, burnGate]);
  const plan = result && !result.invalid ? result : null;
  // The card is "filled" (Your numbers folds away at its end) once there is a daily burn; it
  // stays so for this visit, so a field being retyped never moves the form under the finger.
  // When the burn first appears while the user is typing, Your numbers stays open.
  const firstFillEval = useRef(true);
  useEffect(() => {
    if (!loaded) return;
    if (plan && !filledSticky) {
      setFilledSticky(true);
      if (!firstFillEval.current) setNumbersOpen(o => (o == null ? true : o));
    }
    firstFillEval.current = false;
  }, [loaded, !!plan]);
  const filled = !!plan || filledSticky;

  // Persist inputs (debounced, fire-and-forget) once initial load is done. A value typed
  // less than 0.9 s before the screen goes away (back, or a fold / unfold moving it) is
  // flushed on unmount and in the screen's beforeLeave, never dropped (S-26 BK-10).
  const inputsSave = useRef(null);
  // DV-010: each save is compared with what the screen loaded / last saved (another phone's values
  // pulled while this screen is open are never sent back as this phone's edit).
  if (!inputsSave.current) inputsSave.current = createDebouncedSave((payload) => screenSave.current.save(payload).then(calcChanged), 900); // synced table + user_metadata mirror
  useEffect(() => {
    if (!loadedRef.current) return;
    // oneCard marks a payload saved by this version (PO-13: a weight + body fat payload
    // without it was saved before option A); legacyBurn keeps that decision.
    // Stored canonical ("86.5", never "86,5"): the payload never depends on the typing language.
    // A field shown as a conversion is saved as the exact conversion plus its typed source (typedAs),
    // so a Metric / Imperial switch never changes the stored value (lib/unitFields).
    const m = unitMemo.current;
    const fw = fieldSave(weight, 'weight', unit, m.weight, language);
    const fh = fieldSave(height, 'length', unit, m.height, language);
    const fwa = fieldSave(waist, 'length', unit, m.waist, language);
    const typedAs = {};
    if (fw.typedAs) typedAs.weight = fw.typedAs;
    if (fh.typedAs) typedAs.height = fh.typedAs;
    if (fwa.typedAs) typedAs.waist = fwa.typedAs;
    inputsSave.current.schedule({ unit, weight: fw.value, bfSource, bodyFat: canonicalDecimal(bodyFat, language, parseMeasure), sex, age, height: fh.value, activity, activitySetAt, goal, waist: fwa.value, typedAs: Object.keys(typedAs).length ? typedAs : null, oneCard: 1, legacyBurn, weightAt, });
  }, [unit, weight, weightAt, bfSource, bodyFat, sex, age, height, activity, activitySetAt, goal, waist, legacyBurn]);

  // A-101e: a newer weigh-in (edited, backfilled or from another phone) becomes the Your numbers weight.
  useEffect(() => {
    if (!loaded) return;
    const weightKgNow = fieldMetric(weight, 'weight', unit, unitMemo.current.weight, language);
    const adopt = numbersWeight({ weightAt, typedKg: weightKgNow, snapshots });
    if (!adopt) return;
    const v = weightFromKg(adopt.weightKg);
    setWeight(v);
    setWeightField(v);
    setWeightAt(adopt.date);
  }, [loaded, snapshots, weightAt]); // eslint-disable-line react-hooks/exhaustive-deps

  // A choice made here is the user's latest answer: the calculator keeps it (stamped) and the
  // profile gets the same level, merge-only (m14), so Edit profile and Journey show it too.
  // Offline, the profile write fails quietly and the stamp still makes this the answer.
  function chooseActivity(value) {
    setActivity(value);
    const at = new Date().toISOString();
    setActivitySetAt(at);
    const key = activityKeyForMultiplier(value);
    if (!key) return;
    const old = metaRef.current ? metaRef.current.activity_level : null;
    metaRef.current = { ...(metaRef.current || {}), activity_level: key, activity_set_at: at };
    supabase.auth.updateUser({ data: { activity_level: key, activity_scale: 5, activity_set_at: at, ...legacyActivity(old, key) } }).catch(() => {});
  }
  useEffect(() => () => inputsSave.current.flush(), []);
  if (flushRef) flushRef.current = () => inputsSave.current.flush();

  // S-26 BK-19: every saved calculator change is announced, so a screen showing these numbers
  // next to this one (the Journey tiles beside the Progress page, Today's alerts) refreshes
  // right away instead of on its next focus.
  function calcChanged() { notifyDataChanged('calc'); }

  // BK-14 / A-77: the unsaved form text follows every keystroke into lib/draftStore (memory
  // only). A save or a discard empties the fields or ends the sheet, which clears the draft.
  useEffect(() => {
    keepKept('progress:rcWeigh', { then: rcThen, startDate: rcStartDate, thenAuto: rcThenAuto.current });
  }, [rcThen, rcStartDate, unit]);
  useEffect(() => {
    keepDraft('progress:rcKcal', kcalText ? { text: kcalText, open: kcalOpen } : null);
  }, [kcalText, kcalOpen]);
  useEffect(() => {
    if (!loaded) return;
    keepKept('progress:numbersWeight', weightField !== weight ? { text: weightField } : null);
  }, [loaded, weightField, weight, unit]);
  useEffect(() => {
    const typed = wiWeight || wiBf || wiWaist;
    keepKept('progress:todayWeigh', typed ? { weight: wiWeight, bf: wiBf, waist: wiWaist, open: wiOpen } : null, { day: todayISO() }); // the day it was typed: another day never saves it onto its own weigh-in
  }, [wiOpen, wiWeight, wiBf, wiWaist, unit]);
  useEffect(() => {
    // The target sheet discards on Cancel today (it reseeds from the saved target), so its
    // draft lives only while the sheet is open.
    if (targetEditing) keepKept('progress:target', { weight: tgtWeight, bf: tgtBF, date: tgtDate }, { always: true });
    else clearDraft('progress:target');
  }, [targetEditing, tgtWeight, tgtBF, tgtDate, unit]);
  useEffect(() => {
    // The past weigh-in sheet keeps its fields when closed (as today); a day other than today
    // counts as typed, today does not.
    const typed = bfWeight || bfBodyFat || bfDate !== todayISO();
    keepKept('progress:pastWeighIn', typed ? { date: bfDate, weight: bfWeight, bf: bfBodyFat, open: bfOpen } : null);
  }, [bfOpen, bfDate, bfWeight, bfBodyFat, unit]);

  const wUnit = unit === 'imperial' ? t('cal_unit_lb') : t('cal_unit_kg');
  const hUnit = unit === 'imperial' ? t('cal_unit_in') : t('cal_unit_cm');
  const isUnknown = bfSource === 'unknown';

  // Write sex assigned at birth to the profile (the source of truth for the sex-specific
  // BMR path, S-04). Your numbers asks it with a Male / Female bar that starts with neither
  // chosen, so the daily burn never runs off a default (PO-11/12). updateUser merges the
  // one key into user_metadata; the other profile keys are kept.
  async function saveProfileSex(val) {
    if (val !== 'male' && val !== 'female') return;
    setSex(val);
    setProfileSex(val);
    try { await supabase.auth.updateUser({ data: { gender: val } }); } catch (e) { /* non-fatal */ }
  }
  // A-139 D′: a tap here saves at once, so changing a saved value asks first (DoseTrace sheet,
  // Cancel / Change); only Change saves. A first choice saves at once; the chosen value does nothing.
  function askProfileSex(val) {
    const act = sexTapAction(profileSex, val);
    if (act === 'none') return;
    if (act === 'save') { saveProfileSex(val); return; }
    setConfirm({
      title: t('sex_change_confirm_title').replace('{value}', t(`profile_gender_${val}`)),
      body: t('sex_change_body'),
      buttons: [
        { label: t('cancel'), kind: 'secondary' },
        { label: t('sex_change_confirm_btn'), kind: 'primary', onPress: () => saveProfileSex(val) },
      ],
    });
  }

  // ── Weight in Your numbers (PO-14 / PO-15 / PO-17, founder 2026-10-02) ──
  // Before any weigh-in the field is the weight (saved as typed), and a weight the user
  // changed becomes the first weigh-in when the field is left (founder "A"; never on open,
  // load or migration). Once weigh-ins exist a changed weight works like a weigh-in: when
  // the field is left the user is asked (DoseTrace sheet) to update the latest weigh-in or
  // save it as today's; Cancel (or a tap outside) puts the saved weight back. One weigh-in
  // write per save, merged by day.
  const hasWeighIns = snapshots.some(x => x.weightKg != null);
  const weightFocusRef = useRef(null); // the field's text when it was entered
  // DV-065: a value outside the weigh-in ranges shows the one-line message under its field.
  const [weightBad, setWeightBad] = useState(false);
  const [wiBad, setWiBad] = useState(false);
  const [bfBad, setBfBad] = useState(false);
  const [rcBad, setRcBad] = useState(false);
  function onWeightChange(v) {
    setWeightBad(false);
    setWeightField(v);
    if (!hasWeighIns) setWeightNow(v);
  }
  function revertWeightField() { setWeightField(weight); }
  // The DoseTrace sheet closes first and runs the chosen button after it fades; a question
  // with onDismiss (Update your weight) undoes itself on any close — Cancel or a tap outside —
  // and a chosen answer then writes its own value.
  function closeConfirm() {
    const c = confirm;
    setConfirm(null);
    if (c && c.onDismiss) c.onDismiss();
  }
  function commitWeightField() {
    const entered = weightFocusRef.current;
    weightFocusRef.current = null;
    const uid = userIdRef.current;
    if (!uid) return;
    const oldKg = fieldMetric(weight, 'weight', unit, unitMemo.current.weight, language);
    const kg = fieldMetric(weightField, 'weight', unit, unitMemo.current.weightField, language);
    const text = weightField;
    if (kg != null && !weighInValuesOk({ weightKg: kg })) { const back = hasWeighIns ? weight : (entered || ''); if (!hasWeighIns) setWeightNow(back); setWeightField(back); setWeightBad(true); return; }
    const d = weightEditAsk({ rows: getCalcSnapshots(uid), oldWeightKg: oldKg, newWeightKg: kg, todayISO: todayISO() });
    if (d.kind === 'first') {
      // PO-17: no weigh-in yet — a weight the user changed here becomes the first one.
      if (kg == null || (entered != null && entered === text)) return;
      setWeightNow(text);
      applyWeightEdit('first', kg, text, {
        bodyFatPct: isUnknown ? null : num(bodyFat),
        waistCm: fieldMetric(waist, 'length', unit, unitMemo.current.waist, language),
      });
      return;
    }
    if (weightField === weight) return;
    if (kg == null) { revertWeightField(); return; }
    if (d.kind !== 'ask') { setWeightNow(text); return; }
    setConfirm({
      title: t('cal_wedit_title'),
      body: t('cal_wedit_body'),
      onDismiss: revertWeightField,
      buttons: [
        { label: t('cal_wedit_update').replace('{date}', fmtShort(d.latestDate)), kind: 'primary', onPress: () => applyWeightEdit('update', kg, text) },
        ...(d.options.includes('today') ? [{ label: t('cal_wedit_today'), kind: 'secondary', onPress: () => applyWeightEdit('today', kg, text) }] : []),
        { label: t('cancel'), kind: 'secondary' },
      ],
    });
  }
  function applyWeightEdit(choice, kg, text, extra = {}) {
    const uid = userIdRef.current;
    if (!uid) return;
    const row = weightEditWrite({ choice, rows: getCalcSnapshots(uid), newWeightKg: kg, todayISO: todayISO(), ...extra });
    if (!row) return;
    upsertCalcSnapshot(uid, row);
    requestSync?.();
    setSnapshots(getCalcSnapshots(uid).map(snapRowToUI));
    setWeightNow(text);
    setWeightField(text);
    clearDraft('progress:numbersWeight');
    calcChanged();
    syncAllNotifications().catch(() => {}); // DV-057: the day-21 reminder follows the weigh-ins
  }

  // Switching units must CONVERT the values already typed, not just relabel
  // them — otherwise "80" silently jumps from 80 kg to 80 lb and every result
  // changes. Body fat % and calories are unit-agnostic and stay put.
  // A weigh-in's kg as the Your numbers weight: one decimal in lb, the exact kg kept (lib/unitFields).
  function weightFromKg(kg) {
    const r = switchUnitField(inputNumber(kg, language), 'weight', 'metric', unit, null, language);
    unitMemo.current.weight = unitMemo.current.weightField = r.memo;
    return r.text;
  }
  // S25 2026-11-07: only what the fields SHOW changes; each keeps the exact text typed and its unit,
  // so Metric → Imperial → Metric gives back exactly what was typed (lib/unitFields).
  function changeUnit(next) {
    if (next === unit) return;
    const m = unitMemo.current;
    const sw = (key, text, kind) => { const r = switchUnitField(text, kind, unit, next, m[key], language); m[key] = r.memo; return r.text; };
    setWeight(sw('weight', weight, 'weight'));
    setWeightField(sw('weightField', weightField, 'weight'));
    setHeight(sw('height', height, 'length'));
    setWaist(sw('waist', waist, 'length'));
    const rcNext = sw('rcThen', rcThen, 'weight');
    if (rcThenAuto.current != null && rcThenAuto.current === rcThen) rcThenAuto.current = rcNext; // still our own prefill
    setRcThen(rcNext);
    setBfWeight(sw('bfWeight', bfWeight, 'weight'));
    setWiWeight(sw('wiWeight', wiWeight, 'weight'));
    setWiWaist(sw('wiWaist', wiWaist, 'length'));
    restampWaiting(next, (t, from, to) => switchUnitField(t, 'weight', from, to, null, language).text); // the parked stale weigh-in converts too
    draftUnit.current = next;
    setUnit(next);
  }

  const waistCm = useMemo(() => fieldMetric(waist, 'length', unit, unitMemo.current.waist, language), [waist, unit, language]);

  // ── Log today's weight (redesign parts 5-6, Q10 = A) ─────────────
  // Every weigh-in is the user's own data: saved as TODAY's row in calc_snapshots, merged
  // against a fresh read so nothing logged earlier that day is lost (FX-15: never
  // paywalled). The weight / body fat / waist typed here also become the current numbers
  // in Your numbers, so the plan, the target and the reality check use them.
  function openWeighIn() { setWiOpen(true); }
  function closeWeighIn() { setWiOpen(false); } // Android back / an accident: what was typed stays (DM-27)
  // Cancelar is an explicit close: the sheet's draft goes with it (DM-27). The parked progress:staleWeighIn list is not this sheet's.
  function cancelWeighIn() { setWiOpen(false); setWiWeight(''); setWiBf(''); setWiWaist(''); setWiBad(false); clearDraft('progress:todayWeigh'); }
  function saveTodayWeighIn() {
    const uid = userIdRef.current;
    if (!uid) return;
    const w = num(wiWeight);
    if (w == null) return;
    const date = todayISO();
    const m = unitMemo.current;
    const weightKg = fieldMetric(wiWeight, 'weight', unit, m.wiWeight, language);
    const bfv = num(wiBf);
    const wc = num(wiWaist);
    const waistCmNew = fieldMetric(wiWaist, 'length', unit, m.wiWaist, language);
    // The weight and waist carry their typed source into Your numbers while they still show it.
    const carry = (memo, v) => (memo && v != null && memo.shown === inputNumber(v, language) ? memo : null);
    // Only an accepted weigh-in replaces Your numbers' typed sources (review 2026-11-07).
    if (!weighInValuesOk({ weightKg, bodyFatPct: bfv, waistCm: waistCmNew })) { setWiBad(true); return; }
    m.weight = m.weightField = carry(m.wiWeight, w);
    if (wc != null) m.waist = carry(m.wiWaist, wc);
    const existing = getCalcSnapshots(uid).find(sn => sn.entry_date === date) || null;
    upsertCalcSnapshot(uid, mergeWeighIn(existing, { date, weightKg, bodyFatPct: bfv, waistCm: waistCmNew }));
    requestSync?.();
    setSnapshots(getCalcSnapshots(uid).map(snapRowToUI));
    setWeightNow(inputNumber(w, language), date);
    setWeightField(inputNumber(w, language));
    clearDraft('progress:numbersWeight');
    if (bfv != null && !isUnknown) setBodyFat(inputNumber(bfv, language));
    if (wc != null) setWaist(inputNumber(wc, language));
    setWiWeight(''); setWiBf(''); setWiWaist('');
    clearDraft('progress:todayWeigh');
    calcChanged();
    syncAllNotifications().catch(() => {}); // DV-057: the day-21 reminder follows the weigh-ins
    setWiOpen(false);
  }

  // ── Target handlers (build 56) ───────────────────────────────────
  // Seed the edit form from the saved target (in display units) or blank.
  function beginEditTarget() {
    if (target) {
      setTgtWeight(target.target_weight_kg != null ? inputNumber(Math.round(toDisplayW(target.target_weight_kg) * 10) / 10, language) : '');
      setTgtBF(target.target_body_fat_pct != null ? inputNumber(target.target_body_fat_pct, language) : '');
      setTgtDate(target.target_date || null);
    } else {
      setTgtWeight(''); setTgtBF(''); setTgtDate(null);
    }
    setTargetEditing(true);
  }

  // Persist the target in CANONICAL units (kg, %). start_* is captured once (the
  // value when first set) and kept on later edits — it anchors progress and the
  // goal direction, so an overshoot reads as "reached", not "moving away".
  function saveTarget() {
    const uid = userIdRef.current;
    if (!uid) return;
    const tw = num(tgtWeight);
    const tb = num(tgtBF);
    const targetWeightKg = tw == null ? null : (unit === 'imperial' ? lbToKg(tw) : tw);
    if (targetWeightKg == null && tb == null) { setTargetEditing(false); return; }
    const startW = target?.start_weight_kg != null ? target.start_weight_kg : currentWeightKg;
    const startB = target?.start_body_fat_pct != null ? target.start_body_fat_pct : currentBF;
    upsertCalcTarget(uid, {
      entry_date: target?.entry_date || todayISO(),
      target_weight_kg: targetWeightKg,
      target_body_fat_pct: tb,
      target_date: tgtDate || null,
      start_date: target?.start_date || todayISO(),
      start_weight_kg: startW ?? null,
      start_body_fat_pct: startB ?? null,
    });
    requestSync?.();
    setTarget(getCalcTarget(uid));
    calcChanged();
    setTargetEditing(false);
  }

  // Remove target (the editor's red link): asks first in a DoseTrace sheet (prototype confirm).
  function clearTargetConfirm() {
    setConfirm({
      title: t('cal_tgt_clear_title'),
      body: t('cal_tgt_clear_body'),
      buttons: [
        { label: t('cancel'), kind: 'secondary' },
        { label: t('cal_tgt_clear_confirm'), kind: 'danger', onPress: () => {
          const uid = userIdRef.current; if (!uid) return;
          clearCalcTarget(uid); requestSync?.(); calcChanged();
          setTarget(null); setTargetEditing(false);
        } },
      ],
    });
  }

  // Backfill a past weigh-in → a dated snapshot (weight + optional BF). Merges
  // with any existing snapshot for that date so waist/derived fields are never
  // wiped (the "never lose user data" rule). This seeds the measured rate sooner.
  function saveBackfillWeighIn() {
    const uid = userIdRef.current;
    if (!uid) return;
    const w = num(bfWeight);
    if (w == null || !bfDate) return;
    const weightKg = unit === 'imperial' ? lbToKg(w) : w;
    const bfv = num(bfBodyFat);
    if (!weighInValuesOk({ weightKg, bodyFatPct: bfv })) { setBfBad(true); return; }
    // Merge against a FRESH DB read, not React state — a stale/empty in-memory
    // snapshots array would null out an existing same-date snapshot's other fields.
    const existing = getCalcSnapshots(uid).find(sn => sn.entry_date === bfDate) || null;
    upsertCalcSnapshot(uid, mergeWeighIn(existing, { date: bfDate, weightKg, bodyFatPct: bfv }));
    requestSync?.();
    setSnapshots(getCalcSnapshots(uid).map(snapRowToUI));
    calcChanged();
    syncAllNotifications().catch(() => {}); // DV-057: the day-21 reminder follows the weigh-ins
    setBfWeight(''); setBfBodyFat(''); setBfDate(todayISO());
    setBfMsg(true); setTimeout(() => setBfMsg(false), 2500);
  }
  // A past weigh-in is never in the future.
  const clampPast = (iso) => (iso > todayISO() ? todayISO() : iso);

  // ── Fix or delete a weigh-in (PO-19..PO-25, founder 2026-10-02) ───────
  // A row of the table opens "Weigh-in": the date is fixed; Save corrects that day in place
  // (lib/weighInEdit, synced calc_snapshots); Delete asks first and leaves a synced tombstone.
  // The weigh-in that started the open reality check can be fixed but not deleted; fixing it
  // moves the check's start weight with it.
  // A-77 / BK-14 (2026-11-11): the open sheet and its typed values are kept in lib/draftStore
  // until Save, Delete or Cancel, so a fold, unfold or leaving Progress brings it back.
  const [weEdit, setWeEdit] = useState(() => keptDraft('progress:weighInEdit') || null); // { date, weight, bodyFat, waist, original }
  const [weBad, setWeBad] = useState(false);
  useEffect(() => {
    if (weEdit) keepKept('progress:weighInEdit', weEdit, { always: true });
    else clearDraft('progress:weighInEdit');
  }, [weEdit]);
  function openWeighInEdit(date) {
    const uid = userIdRef.current;
    if (!uid) return;
    const row = getCalcSnapshots(uid).find(sn => sn.entry_date === date);
    if (!row) return;
    setWeBad(false);
    setWeEdit({ date, original: row, ...weighInFormValues(row, unit, language) });
  }
  function closeWeighInEdit() { setWeEdit(null); setWeBad(false); }
  function saveWeighInEdit() {
    const uid = userIdRef.current;
    if (!uid || !weEdit) return;
    const read = readWeighInForm({ weight: weEdit.weight, bodyFat: weEdit.bodyFat, waist: weEdit.waist, unit, original: weEdit.original, language });
    if (!read.ok) { setWeBad(true); return; }
    correctCalcSnapshot(uid, weEdit.date, read);
    const startFix = checkStartPatch(rcStart, weEdit.date, read.weightKg);
    if (startFix) { setRcStart(startFix); setRealityStart(startFix).catch(() => {}); }
    requestSync?.();
    setSnapshots(getCalcSnapshots(uid).map(snapRowToUI));
    calcChanged();
    syncAllNotifications().catch(() => {}); // DV-057: the day-21 reminder follows the weigh-ins
    closeWeighInEdit();
  }
  function deleteWeighInNow() {
    const uid = userIdRef.current;
    if (!uid || !weEdit) return;
    deleteCalcSnapshot(uid, weEdit.date, rcStart);
    requestSync?.();
    const rows = getCalcSnapshots(uid).map(snapRowToUI);
    setSnapshots(rows);
    // DV-062: the weigh-in Your numbers came from is gone — the newest one left becomes the weight.
    const next = afterWeighInDelete({ weightAt, deletedDate: weEdit.date, snapshots: rows });
    if (next) {
      const v = weightFromKg(next.weightKg);
      setWeight(v);
      setWeightField(v);
      setWeightAt(next.date);
    }
    calcChanged();
    syncAllNotifications().catch(() => {}); // DV-057: the day-21 reminder follows the weigh-ins
    closeWeighInEdit();
  }
  function confirmDeleteWeighIn() {
    if (!weEdit) return;
    const w = weEdit.original && weEdit.original.weight_kg != null ? `${fmtW(weEdit.original.weight_kg)}\u00A0${wUnit}` : '—';
    setConfirm({
      title: t('cal_wi_del_title'),
      body: t('cal_wi_del_body').replace('{date}', fmtShort(weEdit.date)).replace('{weight}', w),
      buttons: [
        { label: t('cancel'), kind: 'secondary' },
        { label: t('nutri_delete'), kind: 'danger', onPress: deleteWeighInNow },
      ],
    });
  }
  const weAct = weEdit ? weighInActions(weEdit.date, rcStart) : { canDelete: false, isCheckStart: false };

  // ETA weeks → { weeks, when } where `when` is the projected finish day.
  function fmtEta(weeks) {
    if (weeks == null || !Number.isFinite(weeks)) return null;
    const w = Math.max(1, Math.round(weeks));
    const done = new Date(); done.setDate(done.getDate() + w * 7);
    const when = formatDate(done, language, 'dayMonthAuto');
    return { weeks: w, when };
  }

  const chartSeries = useMemo(() => {
    const toW = kg => unit === 'imperial' ? kgToLb(kg) : kg;
    const toL = cm => unit === 'imperial' ? cmToIn(cm) : cm;
    const weightPts = snapshots.filter(x => x.weightKg != null).map(x => ({ date: x.date, value: toW(x.weightKg) }));
    // WT-4: each weigh-in's own trailing 7-day average (the strong line); null below 4 weigh-ins.
    const avg = weightTrend({ snapshots, today: todayISO() }).series.filter(p => p.avg != null).map(p => ({ date: p.date, value: toW(p.avg) }));
    const waistPts = snapshots.filter(x => x.waistCm != null).map(x => ({ date: x.date, value: toL(x.waistCm) }));
    return [
      { key: 'weight', label: t('cal_snap_weight'), color: colors.data, unit: wUnit, points: weightPts, avg, avgLabel: t('cal_chart_avg7'), pointLabel: t('cal_chart_weighin') },
      { key: 'waist', label: t('cal_snap_waist'), color: colors.ink2, unit: hUnit, points: waistPts },
    ].filter(sr => sr.points.length > 0);
  }, [snapshots, unit, colors, language]);

  const snapPointCount = chartSeries.reduce((n, sr) => Math.max(n, sr.points.length), 0);

  // ── Target projection (build 56) ─────────────────────────────────
  // Latest measured value per metric (most recent weigh-in; falls back to the
  // current calculator input so a brand-new user still sees current-vs-target).
  const latestSnap = useMemo(() => {
    if (!snapshots.length) return null;
    return [...snapshots].sort((a, b) => (a.date < b.date ? -1 : 1))[snapshots.length - 1];
  }, [snapshots]);
  const currentWeightKg = latestSnap?.weightKg != null ? latestSnap.weightKg : metric.weightKg;
  // WT-1/WT-2 (docs/specs/weight-trend.md): the 7-day average is the big number (display only; the
  // math above keeps the latest weigh-in).
  const trend = useMemo(() => weightTrend({ snapshots, today: todayISO() }), [snapshots]);
  // BF-2 (docs/specs/body-fat-burn.md): fat and lean mass from the weigh-ins with a body fat % (display only).
  const comp = useMemo(() => bodyComposition({ snapshots }), [snapshots]);
  const currentBF = latestSnap?.bodyFatPct != null ? latestSnap.bodyFatPct : (isUnknown ? null : num(bodyFat));

  // Measured weekly rate for each metric, from the dated weigh-in series (so a
  // backfilled past weigh-in counts). Weight is canonical kg; BF is %.
  const weightRate = useMemo(
    () => seriesRatePerWeek(snapshots.filter(x => x.weightKg != null).map(x => ({ date: x.date, value: x.weightKg }))),
    [snapshots]
  );
  const bfRate = useMemo(
    () => seriesRatePerWeek(snapshots.filter(x => x.bodyFatPct != null).map(x => ({ date: x.date, value: x.bodyFatPct }))),
    [snapshots]
  );

  // Only feed a rate to the projection when the weigh-in series spans a real
  // window (>= 14 days) — a 2-day series is noise and would render a confident,
  // wrong ETA (pharmacometrics finding). Below that the projection returns
  // 'no_rate' and the UI shows progress only.
  const usableWeightRate = (weightRate && weightRate.days >= TARGET_MIN_WINDOW_DAYS) ? weightRate : null;
  const usableBfRate = (bfRate && bfRate.days >= TARGET_MIN_WINDOW_DAYS) ? bfRate : null;
  const weightProj = useMemo(() => {
    if (!target || target.target_weight_kg == null) return null;
    return targetProjection({
      current: currentWeightKg, target: target.target_weight_kg, start: target.start_weight_kg,
      ratePerWeek: usableWeightRate?.ratePerWeek ?? null, kind: 'weight',
    });
  }, [target, currentWeightKg, usableWeightRate]);
  const bfProj = useMemo(() => {
    if (!target || target.target_body_fat_pct == null) return null;
    return targetProjection({
      current: currentBF, target: target.target_body_fat_pct, start: target.start_body_fat_pct,
      ratePerWeek: usableBfRate?.ratePerWeek ?? null, kind: 'bodyfat',
    });
  }, [target, currentBF, usableBfRate]);

  // A one-line "since your first weigh-in" delta for the hero.
  const progressSummary = useMemo(() => {
    if (snapshots.length < 2) return null;
    const sorted = [...snapshots].sort((a, b) => (a.date < b.date ? -1 : 1));
    const first = sorted[0], last = sorted[sorted.length - 1];
    const toW = kg => unit === 'imperial' ? kgToLb(kg) : kg;
    const toL = cm => unit === 'imperial' ? cmToIn(cm) : cm;
    const wDelta = (first.weightKg != null && last.weightKg != null) ? toW(last.weightKg) - toW(first.weightKg) : null;
    const waistDelta = (first.waistCm != null && last.waistCm != null) ? toL(last.waistCm) - toL(first.waistCm) : null;
    return { firstDate: first.date, wDelta, waistDelta };
  }, [snapshots, unit]);

  const signed = d => (d > 0 ? '+' : d < 0 ? '−' : '') + formatNumber(Math.abs(d), language, { digits: 1 });
  // Dates and numbers in the app language (lib/localeFormat, founder 2026-10-02).
  const fmtDate = iso => formatDate(String(iso).slice(0, 10), language, 'dayMonthYear') || iso;
  // "Aug 31" (the year only when it is not this year).
  const fmtShort = iso => formatDate(String(iso).slice(0, 10), language, 'dayMonthAuto') || iso;
  const fmtInt = n => formatInt(n, language);
  // "Tue, Sep 22, 2026" (the sheets' date buttons, prototype wdl()).
  const fmtLong = iso => formatDate(String(iso).slice(0, 10), language, 'weekdayDayMonthYear') || iso;
  // A target date is never in the past.
  const clampFuture = iso => (iso < todayISO() ? todayISO() : iso);

  // ── Reality check (Premium, or a free user's 7 free days — FL-41) ──
  const rcAllowed = premium || rcFree;
  // DV-148: the page left open across midnight moves to the new day (day number, food run, outcome).
  const { dayKey } = useClock();
  const rcAccess = realityCheckAccess({ premium, rcFree, hasOpenCheck: !!rcStart });
  // The check's food-log run (FL-3: 7+ consecutive complete days) and the day list of
  // "Your reality check so far" — the user's own logged food, never a typed guess.
  const foodRun = useMemo(
    () => (rcStart ? intakeRun(foodRows, String(rcStart.date).slice(0, 10), todayISO()) : null),
    [foodRows, rcStart, dayKey],
  );
  const soFar = useMemo(
    () => (rcStart ? checkSoFar(foodRows, String(rcStart.date).slice(0, 10), todayISO()) : null),
    [foodRows, rcStart, dayKey],
  );
  // The date the day-21 weigh-in is due (display only).
  const rcRemindOn = useMemo(() => {
    if (!rcStart) return null;
    const d = new Date(rcStart.date + 'T12:00:00');
    d.setDate(d.getDate() + REALITY_CHECK_DAYS);
    return localISO(d);
  }, [rcStart]);
  const rcDayN = rcStart ? Math.min(daysBetween(rcStart.date, todayISO()) + 1, REALITY_CHECK_DAYS) : null;

  // The average per day the user typed for THIS check (founder 2026-10-02), or null.
  const typedKcal = rcStart ? typedIntakeFor(rcInputs, String(rcStart.date).slice(0, 10)) : null;
  // Where the open check stands (parts 8 / 10): it finishes from the first weigh-in on or
  // after day 21 and the intake — the food log's 7-day run, else the typed average; both
  // present: the food run, and the typed value is kept (lib/realityCheckRules checkOutcome).
  const outcome = useMemo(
    () => checkOutcome({ start: rcStart, snapshots, run: foodRun, typedKcal, todayISO: todayISO(), days: REALITY_CHECK_DAYS }),
    [rcStart, snapshots, foodRun, typedKcal, dayKey],
  );
  const outcomeResult = useMemo(() => {
    if (outcome.state !== 'ready') return null;
    // BF-4 / BF-5 / BF-6 (docs/specs/body-fat-burn.md): with body fat when there are 2 fat readings in the first
    // 7 days and 2 in the last 7 (precision principle: that burn is THE measured burn saved below), else the
    // weight-only math as before.
    const res = measuredBurn({ startISO: String(rcStart.date).slice(0, 10), endISO: outcome.weighIn.date, snapshots, avgDailyCalories: outcome.avgDailyCalories, weightChangeKg: outcome.weightChangeKg, days: outcome.days });
    return { ...res, ratePerWeekKg: weeklyRateKg({ weightChangeKg: outcome.weightChangeKg, days: outcome.days }), weighIn: outcome.weighIn, source: outcome.source, days: outcome.days, avgDailyCalories: outcome.avgDailyCalories };
  }, [outcome, rcStart, snapshots]);
  // A finished check is saved once and closed — only for someone who may see the result
  // (FL-41: a free user after the free days keeps the check open until Premium or Stop).
  // A check that already has a saved result (saved with the old typed form before this
  // update) is never finished a second time: its saved number is the user's, never rewritten.
  const rcStartISO = rcStart ? String(rcStart.date).slice(0, 10) : null;
  // DV-060: a result belongs to this check only when dated AFTER its start (a new check started on the
  // previous result's weigh-in day was counted as saved and never finished).
  const checkSaved = !!rcStart && realityLog.some(c => c.date > rcStartISO);
  const completing = useRef(false);
  useEffect(() => {
    if (!outcomeResult || outcomeResult.status !== 'ok' || !rcAccess.canSeeResult || checkSaved || completing.current) return;
    completing.current = true;
    completeRealityCheck(outcomeResult).catch(() => {}).finally(() => { completing.current = false; });
  }, [outcomeResult, rcAccess.canSeeResult, checkSaved]);

  // Phase 1 — log the starting weight (today, or a weigh-in up to 7 days back) and
  // arm the +21-day reminder. The sheet opens on today with today's weigh-in, if any.
  function openRcStart() {
    setRcStartDate(null);
    const w = weighInOn(snapshots, todayISO());
    const pre = w == null ? null : fieldFromMetric(w, 'weight', unit, language);
    const snap = pre ? pre.text : null;
    const v = prefillStartWeight(rcThen, rcThenAuto.current, snap);
    if (v != null) { setRcThen(v); rcThenAuto.current = v || null; unitMemo.current.rcThen = pre && v === snap ? pre.memo : null; }
    setRcStartOpen(true);
  }
  function shiftRcStartDate(delta) {
    const next = stepStartDate(rcStartDate || todayISO(), delta, todayISO());
    setRcStartDate(next === todayISO() ? null : next);
    // A weigh-in saved on that day fills the start weight — only an empty field or
    // our own earlier prefill; a weight the user typed is never overwritten.
    const w = weighInOn(snapshots, next);
    const pre = w == null ? null : fieldFromMetric(w, 'weight', unit, language);
    const snap = pre ? pre.text : null;
    const v = prefillStartWeight(rcThen, rcThenAuto.current, snap);
    if (v != null) { setRcThen(v); rcThenAuto.current = v || null; unitMemo.current.rcThen = pre && v === snap ? pre.memo : null; }
  }
  // The start can be a past weigh-in, at most 7 days back (FL-44, founder
  // 2026-09-27) — validated again here, never further back, never in the future.
  // The start weight is also kept as that day's weigh-in when the day has none yet
  // (never over a weight already saved that day).
  // A-212 (Q12 = C): the start weight IS that day's weigh-in. A different number than the weigh-in
  // already logged that day asks first (DoseTrace sheet over the start sheet); Cancel keeps the
  // sheet with the typed number. The same number, or no weigh-in that day, starts straight away.
  async function startRealityCheck() {
    const kg = fieldMetric(rcThen, 'weight', unit, unitMemo.current.rcThen, language);
    if (kg == null) return;
    if (!weighInValuesOk({ weightKg: kg })) { setRcBad(true); return; }
    const date = rcStartDate && validStartDate(rcStartDate, todayISO()) ? rcStartDate : todayISO();
    const uid = userIdRef.current;
    const existing = uid ? (getCalcSnapshots(uid).find(sn => sn.entry_date === date) || null) : null;
    const choice = startWeighInChoice(existing, kg, unit);
    if (choice !== 'ask') { await beginRealityCheck(kg, date, choice); return; }
    setConfirm({
      title: t('cal_rc_start_update_title').replace('{date}', fmtShort(date)),
      body: t('cal_rc_start_update_body').replace('{old}', `${fmtW(existing.weight_kg)}\u00A0${wUnit}`).split('{new}').join(`${fmtW(kg)}\u00A0${wUnit}`),
      // Two stacked buttons are drawn in reverse (DTSheet): Update on top, Cancel under it, as approved.
      buttons: [
        { label: t('cancel'), kind: 'secondary' },
        { label: t('cal_wedit_update').replace('{date}', fmtShort(date)), kind: 'primary', onPress: () => beginRealityCheck(kg, date, 'update') },
      ],
    });
  }

  async function beginRealityCheck(kg, date, mode) {
    // Free days count from the day of this TAP, never the backdated start (FL-41 × FL-44).
    ensureFreeStart(userIdRef.current);
    const uid = userIdRef.current;
    if (uid) {
      const existing = getCalcSnapshots(uid).find(sn => sn.entry_date === date) || null;
      if (mode === 'update' && existing) {
        correctCalcSnapshot(uid, date, { weightKg: kg, bodyFatPct: existing.body_fat_pct ?? null, waistCm: existing.waist_cm ?? null });
      } else if (!existing || existing.weight_kg == null) {
        upsertCalcSnapshot(uid, mergeWeighIn(existing, { date, weightKg: kg }));
      }
      requestSync?.();
      setSnapshots(getCalcSnapshots(uid).map(snapRowToUI));
    }
    const start = { date, weightKg: kg };
    setRcStart(start);
    setRcThen('');
    setRcStartDate(null);
    rcThenAuto.current = null;
    setRcStartOpen(false);
    clearDraft('progress:rcWeigh');
    await setRealityStart(start);
    // DV-058: a check closed without a number belongs to that check; the new one replaces its card.
    setRcInputs(prev => (prev && prev.rcClosed ? mergeCalcInputs(prev, CLEAR_CLOSED_CHECK) : prev));
    saveCalcInputs(CLEAR_CLOSED_CHECK).catch(() => {});
    calcChanged();
    syncAllNotifications().catch(() => {});
    askMealsAfterStart();
  }

  // MR-3 (docs/specs/meal-reminders.md): once the check is open, "Your meals" asks which meals the
  // person eats — only when nothing was chosen and food reminders are on. It opens after the start
  // sheet has gone (two sheets never animate at once); "Not now" keeps the 20:00 question.
  function askMealsAfterStart() {
    getCachedUser().then((user) => {
      if (user && shouldAskMeals(user.user_metadata)) setTimeout(() => setMealsOpen(true), 450);
    }).catch(() => {});
  }

  // Start over (after "Start over?"): clear the open check and its reminders (back to
  // "Not run yet"). Weigh-ins and logged meals are kept.
  async function resetRealityCheck() {
    setRcStart(null);
    await clearRealityStart();
    calcChanged();
    syncAllNotifications().catch(() => {});
  }
  function confirmResetRealityCheck() {
    setConfirm({
      title: t('cal_rc_reset_title'),
      body: t('cal_rc_reset_body'),
      buttons: [
        { label: t('cancel'), kind: 'secondary' },
        { label: t('cal_rc_reset'), kind: 'danger', onPress: resetRealityCheck },
      ],
    });
  }

  // Stop the reality check (founder-requested, one easy-to-reach button): confirm in a
  // DoseTrace sheet, then end the OPEN check only and cancel both the weigh-in reminder and
  // the daily food-log reminder. AD-91 / DV-004: earlier results, logged meals and weigh-ins
  // are KEPT (Stop never touches reality_checks). Nothing changes before the confirm.
  function stopRealityCheck() {
    setConfirm({
      title: t('cal_rc_stop_title'),
      body: t('cal_rc_stop_body'),
      buttons: [
        { label: t('cancel'), kind: 'secondary' },
        { label: t('cal_rc_stop_confirm'), kind: 'danger', onPress: async () => {
          const stoppedStart = rcStart ? String(rcStart.date).slice(0, 10) : null;
          setRcStart(null);
          await clearRealityStart();
          // The stopped check's typed calorie average goes with it (it is keyed by the start date, so a
          // new check started on that date would reuse it as its intake). Only that entry: result
          // sources and the rest of the payload stay (merge, never clobber).
          if (stoppedStart) {
            const sameStart = (v) => !!(v && v.rcTypedKcal && String(v.rcTypedKcal.start).slice(0, 10) === stoppedStart);
            const clearTyped = typedIntakePatch(stoppedStart, null);
            setRcInputs(prev => (sameStart(prev) ? mergeCalcInputs(prev, clearTyped) : prev));
            const saved = await getCalcInputs().catch(() => null);
            if (sameStart(saved)) await saveCalcInputs(clearTyped).catch(() => {});
          }
          calcChanged();
          syncAllNotifications().catch(() => {});
        } },
      ],
    });
  }

  // Part 10: a finished check (ready + plausible) is saved as a result row on its weigh-in
  // day, then the open check closes (its reminders stop). The start weight is kept as the
  // start day's weigh-in when that day has none, so nothing the user entered is lost.
  async function completeRealityCheck(res) {
    const uid = userIdRef.current;
    if (!uid || !rcStart) return;
    const startDay = String(rcStart.date).slice(0, 10);
    if (getRealityChecks(uid).some(r => r.entry_date > startDay)) return; // DV-060: after the start
    const onStart = getCalcSnapshots(uid).find(sn => sn.entry_date === startDay) || null;
    if (!onStart || onStart.weight_kg == null) upsertCalcSnapshot(uid, mergeWeighIn(onStart, { date: startDay, weightKg: rcStart.weightKg }));
    upsertRealityCheck(uid, { entry_date: res.weighIn.date, tdee: Math.round(res.tdee), rate_per_week_kg: res.ratePerWeekKg ?? null });
    requestSync?.();
    setRealityLog(getRealityChecks(uid).map(rcRowToUI));
    setSnapshots(getCalcSnapshots(uid).map(snapRowToUI));
    // Which intake this result used (food log or the typed average), kept next to it in the
    // synced calc_inputs payload; a typed value is never removed by finishing.
    const srcPatch = resultSourcePatch(res.weighIn.date, res.source);
    // BF-7: and the math it used (with body fat or weight only, and why), for the result view.
    const mathPatch = resultMathPatch(res.weighIn.date, res, { days: res.days, avgKcal: res.avgDailyCalories });
    const resPatch = mergeCalcInputs(srcPatch, mathPatch);
    setRcInputs(prev => mergeCalcInputs(prev, resPatch));
    await saveCalcInputs(resPatch).catch(() => {});
    setRcStart(null);
    await clearRealityStart();
    calcChanged();
    syncAllNotifications().catch(() => {});
  }

  // DV-058 / DV-104 (AD-92): a check that ended without a number (implausible / too_short) closes once its
  // card is seen here (no extra tap). The closed card (start weigh-in + reason) is kept first in the synced
  // calc_inputs payload, then the open check is stopped the way Stop does it — food logs and weigh-ins are
  // kept (the start weight stays as the start day's weigh-in, as when a check finishes) — and the reminders
  // re-plan: the weigh-in reminder, the 8 PM food question and Today's alert stop.
  async function closeCheckWithoutResult(res) {
    if (!rcStart || !res || res.status === 'ok') return;
    const patch = closedCheckPatch(rcStart, res);
    if (!patch) return;
    const uid = userIdRef.current;
    if (uid) {
      const startDay = String(rcStart.date).slice(0, 10);
      const onStart = getCalcSnapshots(uid).find(sn => sn.entry_date === startDay) || null;
      if (!onStart || onStart.weight_kg == null) {
        upsertCalcSnapshot(uid, mergeWeighIn(onStart, { date: startDay, weightKg: rcStart.weightKg }));
        requestSync?.();
        setSnapshots(getCalcSnapshots(uid).map(snapRowToUI));
      }
    }
    setRcInputs(prev => mergeCalcInputs(prev, patch));
    await saveCalcInputs(patch).catch(() => {});
    setRcStart(null);
    await clearRealityStart();
    calcChanged();
    syncAllNotifications().catch(() => {});
  }

  // Calories typed by hand (founder 2026-10-02): one average per day for the open check,
  // changeable or clearable until the check finishes (a saved result is never rewritten).
  function openTypedKcal() {
    if (!rcStart || checkSaved || !premium) return; // DV-102 (AD-15): Premium only
    if (!kcalText && typedKcal != null) setKcalText(String(typedKcal));
    setKcalOpen(true);
  }
  function closeTypedKcal() { setKcalOpen(false); }
  function cancelTypedKcal() { setKcalOpen(false); setKcalText(''); }
  const kcalParsed = parseTypedKcal(kcalText);
  async function saveTypedKcal(kcal) {
    if (!rcStart || checkSaved) { setKcalOpen(false); return; } // the check closed meanwhile: nothing to attach it to
    const patch = typedIntakePatch(String(rcStart.date).slice(0, 10), kcal);
    setRcInputs(prev => mergeCalcInputs(prev, patch));
    setKcalText('');
    setKcalOpen(false);
    clearDraft('progress:rcKcal');
    await saveCalcInputs(patch).catch(() => {});
    calcChanged();
  }

  // Weekly rate → display units, absolute value (sign drives the label).
  const rateDisplay = kg => {
    if (kg == null) return null;
    const v = unit === 'imperial' ? kgToLb(kg) : kg;
    return Math.abs(Math.round(v * 100) / 100);
  };

  // ── Scoreboard ───────────────────────────────────────────────────
  // The measured daily burn: the most recent saved check.
  const scoreCheck = useMemo(() => {
    if (realityLog.length) {
      const l = realityLog[realityLog.length - 1];
      return { tdee: l.tdee, ratePerWeekKg: l.ratePerWeekKg };
    }
    return null;
  }, [realityLog]);

  // Goal targets: when a reality-check MEASURED maintenance exists, recompute the
  // lose/maintain/gain calories off it through the SAME floored engine (not a raw
  // ratio scale) so the calorie/BMR safety floor still applies on the measured
  // path — else scaling lose by measured/formula can silently dip below 1200.
  const effectiveGoals = useMemo(() => {
    if (!plan) return null;
    if (scoreCheck && plan.tdeeVal) return goalsForTdee(scoreCheck.tdee, { bmr: plan.bmr, sex });
    return plan.allGoals;
  }, [plan, scoreCheck, sex]);
  // PA-1 (docs/specs/food-plan-actual.md): the card's whole plan for the chosen goal — the tile's calories
  // (measured once a reality check exists), the card's protein and the carbs that goal leaves — through the
  // one lib the food chat and the food card use too (lib/planActual), so the chip, the bars and the charts
  // show one number. Found while building: the chip used to read the formula goal under a measured burn.
  const planNow = useMemo(() => (plan ? planTargets({ goalKcal: ((effectiveGoals || plan.allGoals)[goal] || plan.target).mid, proteinG: plan.protein ? plan.protein.rec : null, weightKg: metric.weightKg }) : null), [plan, effectiveGoals, goal, metric]);
  // PA-4: today's food read so far against that plan (it follows the goal tile tapped).
  const todayRows = useMemo(() => todayBars(dayFoodTotal(foodRows, todayISO()), planNow), [foodRows, planNow, dayKey]);

  const scrollRef = useRef(null);
  // A-152: the page's own fields (Your numbers) stay above the keyboard, iPhone and Android.
  const pageLift = useKeyboardLift(scrollRef);
  // focus = 'reality' (Today's reality-check alert, m6): once the card is laid out, scroll to
  // the reality check, one time per open.
  const [rcY, setRcY] = useState(null);
  const focusedRef = useRef(false);
  // A new tap (Today alert, a notification: A-44) focuses again, even on an open screen.
  const lastFocusKey = useRef(focusKey);
  if (lastFocusKey.current !== focusKey) { lastFocusKey.current = focusKey; focusedRef.current = false; }
  const onRcLayout = (e) => setRcY(e.nativeEvent.layout.y);
  useEffect(() => {
    if (focus !== 'reality' || !loaded || rcY == null || focusedRef.current) return;
    focusedRef.current = true;
    if (scrollRef.current) scrollRef.current.scrollTo({ y: Math.max(0, rcY - 8), animated: true });
  }, [focus, focusKey, loaded, rcY]);
  // DV-058 / DV-104: seen = the reality-check card drawn (laid out) on the focused Progress screen. A check
  // without a number then closes, once (never from a page left open in the background across midnight).
  const isFocused = useIsFocused();
  const closingRef = useRef(false);
  useEffect(() => {
    if (!isFocused || !loaded || rcY == null || !rcStart || !outcomeResult || outcomeResult.status === 'ok' || closingRef.current) return;
    closingRef.current = true;
    closeCheckWithoutResult(outcomeResult).catch(() => {}).finally(() => { closingRef.current = false; });
  }, [isFocused, loaded, rcY, rcStart, outcomeResult]);

  // Warning codes from the engine → localized copy.
  const warnText = w => {
    if (w.code === 'calorie_floor' || w.code === 'bmr_floor') {
      return t(`cal_warn_${w.code}`).replace('{kcal}', fmtInt(round10(w.values?.kcal ?? 0))); // as the card prints it ("2.130")
    }
    if (w.code === 'protein_cap') return t('cal_warn_protein_cap').replace('{g}', String(w.values?.g ?? ''));
    if (w.code === 'protein_adjusted') return t('cal_warn_protein_adjusted');
    return null;
  };

  // The one card's order (PO-1 / PO-9 / PO-10, lib/progressCard). Your numbers (PO-7): in the
  // filled card a fold whose one line repeats the numbers the math uses — "84.6 kg · 181 cm ·
  // 38 yr · Male · 21% BF · Moderate" (only the parts that exist); first use: open, no fold.
  const weighInCount = snapshots.length;
  const layout = progressLayout({ filled, hasPlan: !!plan, weighInCount });
  // A-44: the weekly weigh-in reminder opens "Log today's weight" (weigh-ins are never
  // paywalled). Before the card offers it (first use) the screen opens on Your numbers.
  useEffect(() => {
    if (focus !== 'weighin' || !loaded || focusedRef.current) return;
    focusedRef.current = true;
    if (layout.card.includes('logWeight')) openWeighIn();
  }, [focus, focusKey, loaded, layout.card.includes('logWeight')]);
  // App search (AS-8, AS-27): 'weighins' opens Pesagens, 'numbers' opens Seus números, 'target' the
  // target window (nothing is saved without Save), 'learn' the "Entenda os números" item; each lands
  // in view, once per open. Nothing here writes anything.
  const partY = useRef({});
  const [partTick, setPartTick] = useState(0);
  const onPartLayout = (key) => (e) => { partY.current[key] = e.nativeEvent.layout.y; setPartTick((n) => n + 1); };
  const searchFocusRef = useRef(null);
  const landedRef = useRef(null); // { k, y, at } the landing just made
  const landTimer = useRef(null); // the landing waiting for the page to stop laying out
  useEffect(() => () => clearTimeout(landTimer.current), []);
  useEffect(() => {
    // 'reality' / 'weighin' from a pushed screen keep their own effects above; on the Fold they come here.
    const bookOnly = !focus && (landFocus === 'reality' || landFocus === 'weighin');
    if ((!SEARCH_FOCUS.includes(landFocus) && !bookOnly) || !loaded) return;
    const k = `${landFocus}:${landKey}`;
    // The page keeps laying out for a moment after it opens (the card fills in): a landing already
    // made follows its block for 2 s if it moves (sim 2026-11-04: Entenda stopped short). The follow-up is a
    // smooth scroll too: on Android a plain scrollTo leaves a running smooth scroll going, and that one wins
    // (Fold emulator 2026-12-03: the page stopped at "Seus números").
    const done = landedRef.current;
    if (done && done.k === k) {
      const yNow = landFocus === 'reality' ? rcY
        : landFocus === 'learn' ? partY.current.learn
          : (partY.current.card != null && partY.current[landFocus] != null ? partY.current.card + partY.current[landFocus] : null);
      if (yNow != null && yNow !== done.y && Date.now() - done.at < 2000 && scrollRef.current) {
        done.y = yNow;
        scrollRef.current.scrollTo({ y: Math.max(0, yNow - 8), animated: true });
      }
      return;
    }
    if (searchFocusRef.current === k) return;
    if (landFocus === 'target') { searchFocusRef.current = k; beginEditTarget(); return; }
    if (landFocus === 'weighin') { if (layout.card.includes('logWeight')) { searchFocusRef.current = k; openWeighIn(); } return; }
    if (landFocus === 'learn' && searchFocusRef.current !== `asked:${k}`) {
      // "Entenda os números" opens that item with the words marked (LearnBlock reads the request).
      requestLearn({ key: learnItem, mark, n: landKey });
      searchFocusRef.current = `asked:${k}`;
    }
    if (landFocus === 'weighins' && !weighOpen) setWeighOpen(true);
    if (landFocus === 'numbers' && numbersOpen !== true) setNumbersOpen(true);
    const inCard = landFocus === 'weighins' || landFocus === 'numbers';
    const y = landFocus === 'reality' ? rcY
      : inCard ? (partY.current.card != null && partY.current[landFocus] != null ? partY.current.card + partY.current[landFocus] : null)
        : partY.current.learn;
    if (y == null) return;
    // Each layout change (partTick, rcY) restarts the wait, so the scroll reads where the block really is once
    // the page has stopped moving (the parts drawn with the saved numbers report their places after this run).
    clearTimeout(landTimer.current);
    landTimer.current = setTimeout(() => {
      searchFocusRef.current = k;
      landedRef.current = { k, y, at: Date.now() };
      if (scrollRef.current) scrollRef.current.scrollTo({ y: Math.max(0, y - 8), animated: true });
    }, LAND_SETTLE_MS);
  }, [landFocus, landKey, loaded, partTick, rcY]); // eslint-disable-line react-hooks/exhaustive-deps
  const numbersFoldable = layout.numbersFoldable;
  const numbersOpenEff = !numbersFoldable ? true : (numbersOpen == null ? false : numbersOpen);
  const youNowSummary = useMemo(() => {
    const act = ACTIVITY_LEVELS.find(a => a.value === activity);
    return numbersLine({
      weight, wUnit, height, hUnit, age, yr: t('cal_yr'),
      sexLabel: profileSex ? t(`profile_gender_${profileSex}`) : null,
      bodyFat: isUnknown ? null : bodyFat, bfShort: t('cal_bf_short'),
      activityLabel: act ? activityParts(t(act.key))[0] : null,
      language,
    });
  }, [weight, bodyFat, isUnknown, profileSex, age, height, activity, unit, language]);
  const ex = exampleValues(unit, language);
  const eg = v => t('cal_eg').replace('{v}', v);

  const toDisplayW = kg => (unit === 'imperial' ? kgToLb(kg) : kg);

  // Display helpers (Graduated): weights to one decimal in the display unit.
  const fmtW = kg => (kg == null ? null : formatNumber(Math.round(toDisplayW(kg) * 10) / 10, language, { digits: 1 }));
  const sortedSnaps = [...snapshots].sort((a, b) => (a.date < b.date ? -1 : 1));
  const lastSnap = sortedSnaps.length ? sortedSnaps[sortedSnaps.length - 1] : null;
  const histAll = [...sortedSnaps].reverse();
  const histRows = showAllW ? histAll : histAll.slice(0, 5); // newest five unless Show all; the chart holds them all
  const tgtValid = num(tgtWeight) != null || num(tgtBF) != null;
  const tgtLow = (() => {
    const tw = num(tgtWeight);
    if (tw == null || !plan?.healthyRange) return false;
    return (unit === 'imperial' ? lbToKg(tw) : tw) < plan.healthyRange.min;
  })();
  const closeTarget = () => { setTargetEditing(false); setShowTgtDatePicker(false); };
  const closeBackfill = () => { setBfOpen(false); setShowBfDatePicker(false); };
  function cancelBackfill() { setBfOpen(false); setShowBfDatePicker(false); setBfWeight(''); setBfBodyFat(''); setBfDate(todayISO()); clearDraft('progress:pastWeighIn'); }
  function cancelRcStart() { setRcStartOpen(false); setRcThen(''); setRcStartDate(null); rcThenAuto.current = null; clearDraft('progress:rcWeigh'); }
  const atEarliest = (rcStartDate || todayISO()) <= earliestStart(todayISO());
  const healthyText = key => t(key)
    .replace('{min}', String(Math.round(toDisplayW(plan.healthyRange.min))))
    .replace('{max}', String(Math.round(toDisplayW(plan.healthyRange.max))))
    .replace('{unit}', wUnit);
  const monthLabels = MONTHS_SHORT[language] || MONTHS_SHORT.en; // the wheels use the same short months as the dates
  const wiCanSave = num(wiWeight) != null;

  // One metric row of the target: current → target, the graduated scale, and a
  // direction-aware status (ETA / reached / moving away / no rate yet). All
  // display math; never advisory. `showEta` (premium) gates the MEASURED timeline;
  // free users still see the goal, the scale, and the "reached"/below-range facts,
  // plus a locked teaser pointing at the paid measured pace.
  const renderTargetMetric = (kind, proj, curCanon, targetCanon, rateInfo, showEta) => {
    const isW = kind === 'weight';
    const unitLabel = isW ? wUnit : '%';
    const disp = v => v == null ? null : (isW ? Math.round(toDisplayW(v) * 10) / 10 : Math.round(v * 10) / 10);
    const cur = disp(curCanon);
    const tgt = disp(targetCanon);
    const startCanon = isW ? target.start_weight_kg : target.start_body_fat_pct;
    let frac = null;
    if (startCanon != null && curCanon != null && targetCanon != null && startCanon !== targetCanon) {
      frac = Math.max(0, Math.min(1, (startCanon - curCanon) / (startCanon - targetCanon)));
    }
    // Below-healthy-range guard (weight only): a factual note, and NO celebratory
    // ETA toward a below-range weight (App Store 1.4 / eating-disorder exposure).
    const belowRange = isW && plan?.healthyRange && targetCanon != null && targetCanon < plan.healthyRange.min;
    const eta = proj.state === 'eta' ? fmtEta(proj.etaWeeks) : null;
    // FW-11 (founder 2026-11-08): the measured pace above the forecast, in kg and in % of the weight per
    // week — Premium like the forecast, never toward a below-range target, only with a usable weigh-in window.
    const pace = isW && showEta && !belowRange && rateInfo && (proj.state === 'eta' || proj.state === 'away') ? weeklyPace({ ratePerWeek: rateInfo.ratePerWeek, currentKg: curCanon }) : null;
    const one = v => (v == null ? '—' : isW ? formatNumber(Number(v), language, { digits: 1 }) : decimalText(v, language));
    return (
      <View style={s.tgtMetric} key={kind}>
        <View style={s.rowCenter}>
          <WholeWordText style={[s.sec2, s.grow]}>{isW ? t('cal_snap_weight') : t('cal_snap_bodyfat')}</WholeWordText>
          <WholeWordText style={s.val15}>{one(cur)} → {one(tgt)}{'\u00A0'}{unitLabel}</WholeWordText>
        </View>
        {frac != null ? (
          <TargetScale start={disp(startCanon)} goal={tgt} frac={frac} colors={colors} width={CHART_WIDTH} label={one} />
        ) : null}
        {pace ? (
          <WholeWordText style={[s.body, s.tnum]}>{t('cal_tgt_pace').replace('{change}', signed(toDisplayW(pace.kgPerWeek))).replace('{unit}', wUnit).replace('{pct}', signed(pace.pctPerWeek))}</WholeWordText>
        ) : null}
        {/* reached is a pure current-vs-target fact — free. */}
        {proj.state === 'reached' ? (
          <WholeWordText style={s.body}>{t('cal_tgt_reached')}</WholeWordText>
        ) : belowRange ? null /* status line suppressed; the range note below carries it */
        : showEta ? (
          proj.state === 'eta' && eta ? (
            <WholeWordText style={[s.body, s.tnum]}>{t(pluralKey('cal_tgt_eta', eta.weeks, language)).replace('{weeks}', String(eta.weeks)).replace('{when}', eta.when)}</WholeWordText>
          ) : proj.state === 'away' ? (
            <WholeWordText style={s.body}>{t('cal_tgt_away')}</WholeWordText>
          ) : (
            <WholeWordText style={s.body}>{t('cal_tgt_no_rate')}</WholeWordText>
          )
        ) : (
          // Free: no measured pace — teaser to Premium.
          <TouchableOpacity onPress={() => setRcExplain(true)} activeOpacity={0.7} accessibilityRole="button">
            <DecoratedText style={s.linkU}>{t('cal_tgt_locked_eta')}</DecoratedText>
          </TouchableOpacity>
        )}
        {showEta && !belowRange && proj.state === 'eta' && rateInfo ? (
          <WholeWordText style={[s.foot2, s.tnum]}>{t('cal_tgt_basis').replace('{from}', fmtDate(rateInfo.firstDate)).replace('{to}', fmtDate(rateInfo.lastDate))}</WholeWordText>
        ) : null}
        {belowRange ? (
          <WholeWordText style={s.tnote}>{healthyText('cal_tgt_below_range')}</WholeWordText>
        ) : isW && plan?.healthyRange ? (
          <WholeWordText style={[s.foot2, s.tnum]}>{healthyText('cal_tgt_healthy')}</WholeWordText>
        ) : null}
      </View>
    );
  };

  // Weigh-ins (PO-6): "5 · last Sep 28 · 84.6 kg · 21% BF", or "None yet".
  const weighSummary = weighInsLine({
    rows: snapshots, template: t('cal_weighins_summary'), none: t('cal_weighins_none'),
    fmtDate: fmtShort, fmtWeight: kg => `${fmtW(kg)}\u00A0${wUnit}`, bfShort: t('cal_bf_short'), language,
  });

  // ── The one card (PO-1..PO-11, founder 2026-10-02; docs/specs/progress-one-card.md) ──
  // Hero (PO-2 / PO-3): weight + daily burn (Estimated / Measured), the since line and the
  // formula line. Once a reality check exists the MEASURED maintenance is the daily burn and
  // the estimate drops to the formula line. Without a daily burn it reads "—" in ink3 with
  // the fill-in line; an existing user's kept burn (PO-13) adds "Complete your numbers".
  const heroWeight = fmtW(trend.avg7 != null ? trend.avg7 : currentWeightKg);
  const openWeightFaq = () => navigation.navigate('FAQ', { openGroup: 'weight' });
  const heroPart = (
    <View key="hero" style={s.gap12}>
      <View style={s.heroPair}>
        <View style={[s.heroCol, fontScale >= 1.3 && s.heroColStack]}>
          <WholeWordText style={s.foot2}>{trend.avg7 != null ? t('cal_weight_avg7') : t('cal_weight')}</WholeWordText>
          {heroWeight != null ? (
            <Text style={s.display} numberOfLines={1} adjustsFontSizeToFit>
              {heroWeight}<Text style={s.unit}> {wUnit}</Text>
            </Text>
          ) : <Text style={[s.display, s.displayEmpty]}>—</Text>}
          {trend.avg7 != null && trend.latest ? (
            <WholeWordText style={[s.foot2, s.tnum]}>
              {t(trend.latest.date === todayISO() ? 'cal_scale_today' : 'cal_scale_last').replace('{date}', fmtShort(trend.latest.date)).replace('{w}', `${fmtW(trend.latest.kg)}\u00A0${wUnit}`)}
            </WholeWordText>
          ) : null}
          {trend.avg7 != null && trend.weekChange != null ? (
            <WholeWordText style={[s.foot2, s.tnum]}>
              {t('cal_week_change').replace('{d}', `${signed(Math.round((unit === 'imperial' ? kgToLb(trend.weekChange) : trend.weekChange) * 10) / 10)}\u00A0${wUnit}`)}
            </WholeWordText>
          ) : null}
        </View>
        <View style={[s.heroCol, fontScale >= 1.3 && s.heroColStack]}>
          <WholeWordText style={s.foot2}>{t('cal_tdee')}</WholeWordText>
          {/* DV-149 (AD-93): the measured burn shows whenever it exists; the estimate keeps the inputs gate. */}
          {plan || scoreCheck ? (
            <>
              <Text style={s.display} numberOfLines={1} adjustsFontSizeToFit>
                {fmtInt(round10(scoreCheck ? scoreCheck.tdee : plan.tdeeVal))}<Text style={s.unit}> {t('cal_kcal')}</Text>
              </Text>
              <View style={[s.chip, scoreCheck && s.chipMeas]}>
                <WholeWordText style={[s.chipText, scoreCheck && s.chipMeasText]}>{scoreCheck ? t('hy_rc_measured_chip') : t('hy_estimated')}</WholeWordText>
              </View>
            </>
          ) : <Text style={[s.display, s.displayEmpty]}>—</Text>}
        </View>
      </View>
      {/* BF-3 (docs/specs/body-fat-burn.md): with a body fat reading, how much of the weight is fat and lean
          mass, and the change between two averages when both exist. No colour on the changes (no judgement). */}
      {comp ? (
        <View style={s.gap6}>
          <View style={s.bcRow}>
            <View style={s.grow} />
            <WholeWordText style={[s.foot2, s.tnum, s.bcCell]}>{t(comp.now.date === todayISO() ? 'cal_bc_today' : 'cal_bc_on').replace('{date}', fmtShort(comp.now.date))}</WholeWordText>
            {comp.change ? <WholeWordText style={[s.foot2, s.tnum, s.bcChg]}>{t('cal_bc_since').replace('{date}', fmtShort(comp.change.since))}</WholeWordText> : null}
          </View>
          {[
            ['weight', t('cal_snap_weight'), `${fmtW(comp.now.weightKg)}\u00A0${wUnit}`, comp.change ? comp.change.weightKg : null],
            ['fat', t('cal_bc_fat'), `${fmtW(comp.now.fatKg)}\u00A0${wUnit} · ${decimalText(Math.round(comp.now.bodyFatPct * 10) / 10, language)}%`, comp.change ? comp.change.fatKg : null],
            ['lean', t('cal_bc_lean'), `${fmtW(comp.now.leanKg)}\u00A0${wUnit}`, comp.change ? comp.change.leanKg : null],
          ].map(([k, label, now, d]) => (
            <View key={k} style={s.bcRow}>
              <WholeWordText style={[s.sec2, s.grow]}>{label}</WholeWordText>
              <WholeWordText style={[s.val15, s.bcCell]}>{now}</WholeWordText>
              {comp.change ? <WholeWordText style={[s.val15, s.ink2Text, s.bcChg]}>{`${signed(Math.round((unit === 'imperial' ? kgToLb(d) : d) * 10) / 10)}\u00A0${wUnit}`}</WholeWordText> : null}
            </View>
          ))}
          <WholeWordText style={s.foot2}>{t('cal_bc_note')}</WholeWordText>
        </View>
      ) : null}
      <View style={s.gap6}>
        {progressSummary ? (
          <WholeWordText style={[s.sec2, s.tnum]}>
            {t('cal_since_date').replace('{date}', fmtShort(progressSummary.firstDate))} {t('cal_snap_weight')} <Text style={s.mono}>{progressSummary.wDelta != null ? `${signed(progressSummary.wDelta)}\u00A0${wUnit}` : '—'}</Text>
            {progressSummary.waistDelta != null ? <>{' · '}{t('cal_snap_waist')} <Text style={s.mono}>{signed(progressSummary.waistDelta)} {hUnit}</Text></> : null}
          </WholeWordText>
        ) : null}
        {plan ? (
          <WholeWordText style={[s.foot2, s.tnum]}>
            {scoreCheck
              ? `${t('cal_measured_from_check')} · ${t('cal_est')} ${fmtInt(round10(plan.tdeeVal))}`
              : `${t(`cal_eq_${plan.method}`)} · ${t('cal_bmr')} ${fmtInt(round10(plan.bmr))}`}
          </WholeWordText>
        ) : scoreCheck ? (
          <WholeWordText style={[s.foot2, s.tnum]}>{t('cal_measured_from_check')}</WholeWordText>
        ) : (
          <WholeWordText style={s.sec2}>{t('cal_fill_numbers')}</WholeWordText>
        )}
        {plan && !scoreCheck ? (
          <WholeWordText style={s.foot2}>{t('cal_burn_measured_when')}</WholeWordText>
        ) : null}
        {(plan || scoreCheck) && !burnGate.complete ? (
          <TouchableOpacity onPress={() => setNumbersOpen(true)} style={s.linkHit} activeOpacity={0.7} accessibilityRole="button">
            <DecoratedText style={s.linkU}>{t('cal_complete_numbers')}</DecoratedText>
          </TouchableOpacity>
        ) : null}
        {heroWeight != null ? (
          <TouchableOpacity onPress={openWeightFaq} style={s.linkHit} activeOpacity={0.7} accessibilityRole="link">
            <DecoratedText style={s.linkU}>{t('cal_weight_faq_link')}</DecoratedText>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );

  // Your target (PO-4): inside the card after a line — the content of the former Your target
  // card (weight → target, the scale, the ETA, the base and healthy-range lines, the date)
  // with Edit / Set a target opening its sheet. Setting a goal + the scale are FREE; the
  // MEASURED timeline is the Premium unlock. Never advisory.
  const targetPart = (
    <View key="target" style={s.tgtBlock}>
      <View style={s.sep} />
      <View style={s.rowCenter}>
        <WholeWordText style={[s.head, s.grow]}>{t('cal_tgt_title')}</WholeWordText>
        <TouchableOpacity onPress={beginEditTarget} activeOpacity={0.7} style={s.linkHit} accessibilityRole="button">
          <DecoratedText style={s.linkU}>{target ? t('cal_tgt_edit') : t('hy_set_target')}</DecoratedText>
        </TouchableOpacity>
      </View>
      {target && weightProj ? renderTargetMetric('weight', weightProj, currentWeightKg, target.target_weight_kg, usableWeightRate, premium) : null}
      {target && bfProj ? renderTargetMetric('bodyfat', bfProj, currentBF, target.target_body_fat_pct, usableBfRate, premium) : null}
      {target && target.target_date ? (
        <WholeWordText style={[s.foot2, s.tnum]}>{t('cal_tgt_date_line').replace('{date}', fmtDate(target.target_date))}</WholeWordText>
      ) : null}
    </View>
  );

  // A fold row inside the card (PO-6 / PO-7): a line above, title, one summary line, chevron.
  const foldRow = (key, title, sub, open, onPress) => (
    <TouchableOpacity key={`${key}Head`} style={s.foldRowCard} activeOpacity={0.7} onPress={onPress} accessibilityRole="button" accessibilityState={{ expanded: open }}>
      <View style={[s.grow, s.gap2]}>
        <WholeWordText style={s.head}>{title}</WholeWordText>
        {sub ? <WholeWordText style={[s.foot2, s.tnum]} numberOfLines={2}>{sub}</WholeWordText> : null}
      </View>
      <FoldChevron open={open} color={colors.ink3} />
    </TouchableOpacity>
  );

  // Your daily plan (part 15): all three goals side by side (tap to choose), protein,
  // context. When a reality-check exists the goals are recomputed off the MEASURED
  // maintenance through the floored engine (effectiveGoals), so the calorie floor holds.
  const planEl = plan ? (
    <View key="plan" style={s.card}>
      <WholeWordText style={s.title}>{t('hy_daily_plan')}</WholeWordText>
      <View style={s.goals}>
        {['lose', 'maintain', 'gain'].map(g => {
          const on = goal === g;
          const gc = (effectiveGoals || plan.allGoals)[g];
          return (
            <TouchableOpacity key={g} style={[s.goal, on && s.goalOn]} onPress={() => setGoal(g)} activeOpacity={0.7} accessibilityRole="button" accessibilityState={{ selected: on }}>
              <WholeWordText style={s.cap2}>{t(`cal_goal_${g}`)}</WholeWordText>
              <WholeWordText style={s.val}>{fmtInt(round10(gc.mid))}</WholeWordText>
              <WholeWordText style={[s.cap2, s.tnum]}>{g === 'lose' ? '−15–20%' : g === 'gain' ? '+10–15%' : t('cal_tdee')}</WholeWordText>
            </TouchableOpacity>
          );
        })}
      </View>
      <View style={s.cell}>
        <WholeWordText style={s.cap2}>{t('cal_protein')}</WholeWordText>
        <WholeWordText style={s.val}>{round5(plan.protein.rec)} {t('cal_g_day')}</WholeWordText>
        <WholeWordText style={[s.foot2, s.tnum]}>{round5(plan.protein.low)}–{round5(plan.protein.high)} · {t(`cal_protein_basis_${plan.protein.basis}${unit === 'imperial' ? '_imp' : ''}`)}</WholeWordText>
      </View>
      {/* Context chips — BMI + macros */}
      <View style={s.chips}>
        {plan.bmi != null && plan.healthyRange && (
          <View style={s.chipBox}><WholeWordText style={[s.cap2, s.tnum]}>{t('cal_bmi')} {formatNumber(Math.round(plan.bmi * 10) / 10, language, { digits: 1 })} · {t('cal_healthy_range')} {Math.round(toDisplayW(plan.healthyRange.min))}–{Math.round(toDisplayW(plan.healthyRange.max))}{'\u00A0'}{wUnit}</WholeWordText></View>
        )}
        {planNow && planNow.fat_g != null && (
          <View style={s.chipBox}><WholeWordText style={[s.cap2, s.tnum]}>{t('cal_fat_g')} ≈ {fmtInt(planNow.fat_g)} g · {t('cal_carbs_g')} ≈ {fmtInt(planNow.carb_g || 0)} g</WholeWordText></View>
        )}
      </View>
      {/* Safety notes from the engine; the floor warning from the goals the cards show (formula or
          measured maintenance), once, with the card's number (S25 2026-11-07, lib/energyCalc). */}
      {planWarnings(plan.warnings, effectiveGoals || plan.allGoals).map(w => {
        const txt = warnText(w);
        return txt ? <View key={w.code} style={s.warnbox}><WholeWordText style={s.warnText}>{txt}</WholeWordText></View> : null;
      })}
      {/* PA-4 (picture food-goals-progress part 1): what was logged today beside the plan, and the way to the
          food chat. Numbers only — never "eat more / less". */}
      <View style={s.todayBlock}>
        <WholeWordText style={s.todayCap}>{t('pa_today_logged')}</WholeWordText>
        <PlanBars rows={todayRows} />
        <TouchableOpacity style={s.todayLink} onPress={() => navigation.navigate('FoodChat')} accessibilityRole="button" activeOpacity={0.7}>
          <WholeWordText style={s.todayLinkText}>{t('nutri_hero_cta')}</WholeWordText>
          <RowChevron color={colors.data} />
        </TouchableOpacity>
      </View>
      <TouchableOpacity
        onPress={() => setIntroOpen(v => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: introOpen }}
        style={s.foldRowSm}
        activeOpacity={0.7}
      >
        <WholeWordText style={[s.sec, s.grow]}>{t('cal_intro_title')}</WholeWordText>
        <FoldChevron open={introOpen} color={colors.ink3} />
      </TouchableOpacity>
      {introOpen && <WholeWordText style={s.sec2}>{t('cal_intro_body')}</WholeWordText>}
      <WholeWordText style={s.foot2}>{t('cal_estimate_note')}</WholeWordText>
    </View>
  ) : null;

  // Your numbers form (PO-11): asks everything, always — units, weight, height, age, sex, body
  // fat and waist (optional), the body-fat source, activity. It feeds the weight and the daily
  // burn. The prompt shows until there is a daily burn.
  const numbersForm = (
    <View key="form" style={s.formBlock}>
      <SegmentedBar
        items={[{ key: 'metric', label: t('cal_metric') }, { key: 'imperial', label: t('cal_imperial') }]}
        value={unit}
        onChange={changeUnit}
        style={s.unitBar}
      />
      {!plan ? <WholeWordText style={s.sec2}>{t('cal_numbers_prompt')}</WholeWordText> : null}
      {result && result.invalid ? (
        <View style={s.warnbox}><WholeWordText style={s.warnText}>{t('cal_check_inputs')}</WholeWordText></View>
      ) : null}
      <View style={s.fieldRow}>
        <View style={s.fldHalf}>
          <WholeWordText style={s.fieldLab}>{t('cal_weight')} ({wUnit})</WholeWordText>
          <TextInput style={s.input} value={weightField} onChangeText={onWeightChange} {...pageLift.fieldProps('weight', { next: 'height', onFocus: () => { weightFocusRef.current = weightField; } })} onEndEditing={commitWeightField} keyboardType="decimal-pad" placeholder={eg(ex.weight)} placeholderTextColor={colors.ink3} />
          {weightBad ? <WholeWordText style={s.tnote}>{t('cal_wi_invalid')}</WholeWordText> : null}
        </View>
        <View style={s.fldHalf}>
          <WholeWordText style={s.fieldLab}>{t('cal_height')} ({hUnit})</WholeWordText>
          <TextInput {...pageLift.fieldProps('height', { next: ageFromProfile ? 'bodyFat' : 'age' })} style={s.input} value={height} onChangeText={setHeight} keyboardType="decimal-pad" placeholder={eg(ex.height)} placeholderTextColor={colors.ink3} />
        </View>
      </View>
      <View style={s.fieldRow}>
        <View style={s.fldHalf}>
          <WholeWordText style={s.fieldLab}>{t('cal_age')}</WholeWordText>
          <TextInput {...pageLift.fieldProps('age', { next: 'bodyFat' })} style={[s.input, ageFromProfile && s.inputLocked]} value={age} onChangeText={setAge} editable={!ageFromProfile} keyboardType="number-pad" placeholder={eg('38')} placeholderTextColor={colors.ink3} />
        </View>
        <View style={s.fldHalf}>
          {/* A-139 E: the profile's own terms (Sex at birth, Male / Female as in Edit profile). */}
          <WholeWordText style={s.fieldLab}>{t('profile_sex')}</WholeWordText>
          <SegmentedBar
            accessibilityLabel={t('profile_sex')}
            items={['male', 'female'].map(sx => ({ key: sx, label: t(`profile_gender_${sx}`) }))}
            value={profileSex}
            onChange={askProfileSex}
          />
        </View>
      </View>
      {/* A-139 E: the "Why do we ask?" link, full width under the Age / Sex row. */}
      <SexWhy style={s.sexWhy} />
      <View style={s.fieldRow}>
        <View style={s.fldHalf}>
          <WholeWordText style={s.fieldLab}>{t('cal_bodyfat')} (%) · {t('cal_optional')}</WholeWordText>
          <TextInput {...pageLift.fieldProps('bodyFat', { next: 'waist' })} style={s.input} value={bodyFat} onChangeText={setBodyFat} keyboardType="decimal-pad" placeholder={eg(ex.bodyFat)} placeholderTextColor={colors.ink3} />
        </View>
        <View style={s.fldHalf}>
          <WholeWordText style={s.fieldLab}>{t('cal_waist')} ({hUnit}) · {t('cal_optional')}</WholeWordText>
          <TextInput {...pageLift.fieldProps('waist')} style={s.input} value={waist} onChangeText={setWaist} keyboardType="decimal-pad" placeholder={eg(ex.waist)} placeholderTextColor={colors.ink3} />
        </View>
      </View>
      <WholeWordText style={s.fieldHint}>{t('cal_waist_hint')}</WholeWordText>
      <View style={s.fld}>
        <WholeWordText style={s.fieldLab}>{t('cal_bf_source')}</WholeWordText>
        <View style={s.pills}>
          {BF_SOURCES.map(src => (
            <TouchableOpacity key={src} style={[s.pill, bfSource === src && s.pillOn]} onPress={() => setBfSource(src)} accessibilityRole="button" accessibilityState={{ selected: bfSource === src }}>
              <WholeWordText style={[s.pillText, bfSource === src && s.pillTextOn]}>{t(`cal_bf_${src}`)}</WholeWordText>
            </TouchableOpacity>
          ))}
        </View>
        <WholeWordText style={s.fieldHint}>{t(`cal_bf_${bfSource}_hint`)}</WholeWordText>
      </View>
      {/* Activity is an input too — it folds with "Your numbers". */}
      <View style={s.fld}>
        <View style={s.actHead}>
          <FeatureIcon name="calc_bolt" size={18} color={colors.ink2} />
          <WholeWordText style={s.head}>{t('cal_activity')}</WholeWordText>
        </View>
        <View style={s.actlist}>
          {ACTIVITY_LEVELS.map((a, i) => {
            const on = activity === a.value;
            const prevOn = i > 0 && ACTIVITY_LEVELS[i - 1].value === activity;
            const parts = activityParts(t(a.key));
            return (
              <View key={a.value}>
                {i > 0 ? <View style={[s.actSep, (on || prevOn) && s.actSepHidden]} /> : null}
                <TouchableOpacity style={[s.actRow, on && s.actRowOn]} onPress={() => chooseActivity(a.value)} activeOpacity={0.7} accessibilityRole="button" accessibilityState={{ selected: on }}>
                  <View style={[s.grow, s.gap2]}>
                    <WholeWordText style={s.head}>{parts[0]}</WholeWordText>
                    {parts.length > 1 ? <WholeWordText style={s.sec2}>{parts[1]}</WholeWordText> : null}
                  </View>
                  {on ? <CheckMark size={22} color={colors.ink} /> : null}
                </TouchableOpacity>
              </View>
            );
          })}
        </View>
      </View>
    </View>
  );
  const numbersPart = (
    <View key="numbers" style={s.foldBlock} onLayout={onPartLayout('numbers')}>
      {numbersFoldable
        ? foldRow('numbers', t('cal_your_numbers'), youNowSummary, numbersOpenEff, () => setNumbersOpen(!numbersOpenEff))
        : <View key="numbersHead" style={s.foldRowCard}><WholeWordText style={[s.head, s.grow]}>{t('cal_your_numbers')}</WholeWordText></View>}
      {numbersOpenEff ? numbersForm : null}
    </View>
  );

  // Reality check (parts 8-12; Premium, or a free user's 7 free days — FL-41): how the
  // daily burn becomes Measured, from the user's own weigh-ins and food log.
  const rcHead = (
    <View style={s.rowC}>
      <FeatureIcon name="calc_trend" size={22} color={colors.ink2} />
      <WholeWordText style={[s.title, s.grow]}>{t('cal_rc_title')}</WholeWordText>
      {!rcAllowed ? <WholeWordText style={s.otag}>{t('paywall_premium')}</WholeWordText> : null}
    </View>
  );
  const howRow = (
    <TouchableOpacity style={s.foldRow} activeOpacity={0.7} onPress={() => setRcExplain(true)} accessibilityRole="button">
      <WholeWordText style={[s.head, s.grow]}>{t('nutri_how')}</WholeWordText>
      <RowChevron color={colors.tick} />
    </TouchableOpacity>
  );
  const stopLink = (
    <TouchableOpacity onPress={stopRealityCheck} style={s.linkHit} activeOpacity={0.7} accessibilityRole="button">
      <DecoratedText style={s.linkRisk}>{t('cal_rc_stop')}</DecoratedText>
    </TouchableOpacity>
  );
  // In progress: the status line, the start weigh-in, the 7-day rule (or the outcome note).
  // DV-056: the line follows the check's real state (lib/realityCheckRules checkAlert), as Today's alert.
  // DV-058 (DL-26): a ready check says what is below — the result is Premium (locked) or there is no number.
  const st = checkAlert(outcome, foodRun, { result: outcomeResult, canSeeResult: rcAccess.canSeeResult });
  const rcStatusLines = rcStart ? (
    <>
      <WholeWordText style={[s.body, s.tnum]}>
        {outcome.state === 'due' ? t('cal_rc_due')
          : st && st.body === 'needs_food' ? t(pluralKey('today_alert_rc_needs_food', st.left, language)).replace('{n}', String(st.left))
          : st && st.body === 'no_result' ? t('cal_rc_sb_closed')
          : st && st.body === 'locked' ? t('cal_rc_sb_ready_locked')
          : st && st.body === 'ready' ? t('cal_rc_sb_ready')
          : t('cal_rc_sb_progress').replace('{date}', fmtDate(rcRemindOn))}
      </WholeWordText>
      <WholeWordText style={[s.sec2, s.tnum]}>
        ①  <Text style={s.mono}>{fmtW(rcStart.weightKg)}{'\u00A0'}{wUnit}</Text> · {fmtShort(rcStart.date)}
      </WholeWordText>
      {outcomeResult && outcomeResult.status !== 'ok' ? (
        <WholeWordText style={s.sec2}>{t(rcStatusKey(outcomeResult))}</WholeWordText>
      ) : foodRun && foodRun.ok ? (
        <>
          <WholeWordText style={[s.sec2, s.tnum]}>{t('nutri_run_summary').replace('{avg}', fmtInt(foodRun.avgKcal)).replace('{d}', String(foodRun.days))}</WholeWordText>
          {typedKcal != null ? <WholeWordText style={[s.foot2, s.tnum]}>{t('cal_rc_kcal_both').replace('{kcal}', fmtInt(typedKcal))}</WholeWordText> : null}
        </>
      ) : typedKcal != null ? (
        <WholeWordText style={[s.sec2, s.tnum]}>{t('cal_rc_kcal_typed').replace('{kcal}', fmtInt(typedKcal))}</WholeWordText>
      ) : (
        <WholeWordText style={[s.sec2, s.tnum]}>{t('nutri_run_progress').replace('{n}', String(Math.min(foodRun ? foodRun.current : 0, MIN_RUN_DAYS)))}</WholeWordText>
      )}
    </>
  ) : null;
  const soFarEmpty = !!soFar && soFar.rows.every(r => r.state !== 'food');
  // The intake the newest result used; none for a result saved before sources were kept.
  const latestSource = realityLog.length ? resultSource(rcInputs, realityLog[realityLog.length - 1].date) : null;
  // BF-8: the math the newest result used; none for a result saved before this version (shown as before).
  const latestMath = realityLog.length ? resultMath(rcInputs, realityLog[realityLog.length - 1].date) : null;
  // DV-058 / DV-104: the check closed without a number, until a new check or a newer result.
  const closedCheck = closedCheckShown(rcInputs && rcInputs.rcClosed, { rcStart, realityLog });
  const closedView = closedCheck ? (
    // "Encerrada · sem resultado", the start weigh-in, the reason, then Começar de novo (the start sheet);
    // a free user past the free days gets the explainer row (with its Unlock) instead.
    <>
      <WholeWordText style={s.body}>{t('cal_rc_sb_closed')}</WholeWordText>
      {closedCheck.weightKg != null ? (
        <WholeWordText style={[s.sec2, s.tnum]}>
          ①  <Text style={s.mono}>{fmtW(closedCheck.weightKg)}{' '}{wUnit}</Text> · {fmtShort(closedCheck.start)}
        </WholeWordText>
      ) : null}
      <WholeWordText style={s.sec2}>{t(rcStatusKey(closedCheck))}</WholeWordText>
      <WholeWordText style={s.sec2}>{t('cal_rc_closed_note')}</WholeWordText>
      {rcAccess.canStart ? (
        <TouchableOpacity style={s.btnP} onPress={openRcStart} activeOpacity={0.85} accessibilityRole="button">
          <WholeWordText style={s.btnPText}>{t('cal_rc_reset')}</WholeWordText>
        </TouchableOpacity>
      ) : howRow}
    </>
  ) : null;
  const rcEl = (
    <View key="rc" style={s.card} onLayout={onRcLayout}>
      {rcHead}
      {closedView ? closedView : !rcAllowed ? (
        // Free plan (part 11): explainer first, then Unlock with Premium. A check that is
        // already running keeps its weigh-in (FX-15) and Stop (never behind the paywall).
        // DV-058: once its result is ready (locked), Ver Premium opens the paywall in place of the weigh-in.
        <>
          {rcStatusLines || <WholeWordText style={s.sec2}>{t('cal_rc_sub')}</WholeWordText>}
          {st && st.body === 'locked' ? (
            <TouchableOpacity style={s.btnP} onPress={() => navigation.navigate('Paywall', { source: 'reality_check' })} activeOpacity={0.85} accessibilityRole="button">
              <WholeWordText style={s.btnPText}>{t('nutri_grace_cta')}</WholeWordText>
            </TouchableOpacity>
          ) : rcStart && rcAccess.canLogWeighIn ? (
            <TouchableOpacity style={s.btnO} onPress={openWeighIn} activeOpacity={0.75} accessibilityRole="button">
              <WholeWordText style={s.btnOText}>{t('cal_log_today_weight')}</WholeWordText>
            </TouchableOpacity>
          ) : null}
          {howRow}
          {rcStart ? stopLink : null}
        </>
      ) : rcStart && !checkSaved ? (
        // Part 8: in progress — no fold to open; Start over / Stop always in view.
        <>
          {rcStatusLines}
          {premium ? (
            <TouchableOpacity onPress={openTypedKcal} style={s.linkHit} activeOpacity={0.7} accessibilityRole="button">
              <DecoratedText style={s.linkU}>{typedKcal != null ? t('cal_rc_kcal_change') : t('cal_rc_kcal_link')}</DecoratedText>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity style={s.foldRow} activeOpacity={0.7} onPress={() => setSoFarOpen(o => !o)} accessibilityRole="button" accessibilityState={{ expanded: soFarOpen }}>
            <WholeWordText style={[s.body, s.grow]}>{t('nutri_check_label')}</WholeWordText>
            <FoldChevron open={soFarOpen} color={colors.ink3} />
          </TouchableOpacity>
          {soFarOpen && soFar ? (
            soFarEmpty && soFar.rows.length === 1 ? (
              <WholeWordText style={s.sec2}>{t('cal_rc_sofar_day1').replace('{n}', String(rcDayN)).replace('{total}', String(REALITY_CHECK_DAYS))}</WholeWordText>
            ) : (
              <View>
                {soFar.rows.map((r, i) => (
                  <View key={r.date} style={[s.dayRow, i > 0 && s.dayRowSep]}>
                    <View style={[s.dayDate, { minWidth: dateColW }]}><WholeWordText style={[s.sec, s.tnum, s.measureSelf]} numberOfLines={1} onLayout={onDateColLayout}>{formatDate(r.date, language, 'dayMonth')}</WholeWordText></View>
                    <WholeWordText style={[s.sec2, s.tnum, s.grow]}>
                      {r.state === 'food'
                        ? t(r.items === 1 ? 'cal_rc_sofar_row_one' : 'cal_rc_sofar_row').replace('{kcal}', fmtInt(r.kcal)).replace('{n}', String(r.items))
                        : r.state === 'not_recorded' ? t('nutri_marked_not_recorded') : t('nutri_nothing_logged')}
                    </WholeWordText>
                  </View>
                ))}
                {soFar.run.days > 0 ? (
                  <WholeWordText style={[s.foot2, s.tnum, s.runLine]}>{t(pluralKey('cal_rc_sofar_run', soFar.run.days, language)).replace('{d}', String(soFar.run.days)).replace('{kcal}', fmtInt(soFar.run.avgKcal))}</WholeWordText>
                ) : null}
              </View>
            )
          ) : null}
          <FoodReminderRow />
          <View style={s.linkRow}>
            <TouchableOpacity onPress={confirmResetRealityCheck} style={s.linkHit} accessibilityRole="button">
              <DecoratedText style={s.linkU}>{t('cal_rc_reset')}</DecoratedText>
            </TouchableOpacity>
            {stopLink}
          </View>
        </>
      ) : scoreCheck ? (
        // Part 10: the result as a sentence, the checks over time, and the next check.
        <>
          <WholeWordText style={[s.body, s.tnum]}>{t('cal_rc_result_prefix')} <Text style={s.mono}>{fmtInt(round10(scoreCheck.tdee))} {t('cal_kcal')}/{t('cal_day')}</Text>.</WholeWordText>
          {latestSource ? (
            <WholeWordText style={s.foot2}>{t(latestSource === 'typed' ? 'cal_rc_src_typed' : 'cal_rc_src_food')}</WholeWordText>
          ) : null}
          {/* BF-8 (docs/specs/body-fat-burn.md): which math gave the number above. */}
          {latestMath && latestMath.method === 'fat' ? (
            <View style={s.gap6}>
              <View style={s.bcRow}>
                <WholeWordText style={[s.foot2, s.grow]}>{t('cal_bfm_weight_only')}</WholeWordText>
                <WholeWordText style={[s.foot2, s.tnum]}>{latestMath.weightOnly != null ? `${fmtInt(round10(latestMath.weightOnly))}\u00A0${t('cal_kcal')}` : '—'}</WholeWordText>
              </View>
              <View style={s.bcRow}>
                <WholeWordText style={[s.sec, s.grow]}>{t('cal_bfm_with_fat')}</WholeWordText>
                <WholeWordText style={s.val15}>{fmtInt(round10(latestMath.withFat))}{'\u00A0'}{t('cal_kcal')}</WholeWordText>
              </View>
              <WholeWordText style={[s.foot2, s.tnum]}>{t('cal_bfm_fat_line').replace('{a}', String(latestMath.startN)).replace('{b}', String(latestMath.endN)).replace('{n}', String(latestMath.days)).replace('{kcal}', fmtInt(latestMath.avgKcal))}</WholeWordText>
              <WholeWordText style={s.foot2}>{t('cal_bfm_why')}</WholeWordText>
            </View>
          ) : latestMath && latestMath.method === 'weight' ? (
            <WholeWordText style={s.foot2}>{t(latestMath.reason === 'range' ? 'cal_bfm_weight_line_range' : 'cal_bfm_weight_line_readings')}</WholeWordText>
          ) : null}
          {/* Founder 2026-10-27 (collapse rule): the history arrives closed; the result above stays. */}
          {foldRow('rcLog', t('cal_rc_log_title'), t(pluralKey('cal_rc_log_n', realityLog.length, language)).replace('{n}', String(realityLog.length)), rcLogOpen, () => setRcLogOpen((o) => !o))}
          {rcLogOpen ? (
          <View style={s.gap6}>
            {[...realityLog].reverse().map((c) => (
              <View key={c.date} style={s.logRow}>
                <WholeWordText style={[s.sec, s.tnum, s.grow]}>{fmtShort(c.date)}</WholeWordText>
                <WholeWordText style={[s.val15, s.ink2Text]}>
                  {c.ratePerWeekKg != null
                    ? `${c.ratePerWeekKg >= 0 ? '−' : '+'}${decimalText(rateDisplay(c.ratePerWeekKg), language)}\u00A0${wUnit}/${t('cal_week')}`
                    : '—'}
                </WholeWordText>
                <WholeWordText style={s.val15}>{fmtInt(round10(c.tdee))} {t('cal_kcal')}</WholeWordText>
              </View>
            ))}
          </View>
          ) : null}
          <TouchableOpacity style={s.btnO} onPress={openRcStart} activeOpacity={0.75} accessibilityRole="button">
            <WholeWordText style={s.btnOText}>{t('cal_rc_next').replace('{n}', String(REALITY_CHECK_DAYS))}</WholeWordText>
          </TouchableOpacity>
          {/* AD-91: Stop only while a check is open. A check open yet counted as saved (checkSaved)
              shows this view, so it keeps its Stop; a finished result with nothing running has none. */}
          {rcStart ? stopLink : null}
        </>
      ) : (
        // Part 9: not run yet — the row opens the start sheet.
        <>
          <WholeWordText style={s.sec2}>{t('cal_rc_sub')}</WholeWordText>
          <TouchableOpacity style={s.foldRow} activeOpacity={0.7} onPress={openRcStart} accessibilityRole="button">
            <WholeWordText style={[s.body, s.grow]}>{t('cal_rc_sb_run')}</WholeWordText>
            <RowChevron color={colors.tick} />
          </TouchableOpacity>
        </>
      )}
    </View>
  );

  // Weigh-ins (PO-6, part 13): a fold in the card with its one-line summary; open: the trend
  // chart, the newest weigh-ins (Show all / Show less) and + Add a past weigh-in. Never
  // paywalled (FX-15).
  const weighPart = (
    <View key="weighIns" style={s.foldBlock} onLayout={onPartLayout('weighins')}>
      {foldRow('weighIns', t('cal_weighins_title'), weighSummary, weighOpen, () => setWeighOpen(o => !o))}
      {weighOpen ? (
        <View style={s.foldBlock}>
          {snapPointCount >= 2 ? (
            <ProgressChart series={chartSeries} language={language} width={CHART_WIDTH} />
          ) : (
            <WholeWordText style={s.sec2}>{t('cal_weighins_need_more')}</WholeWordText>
          )}
          {/* The weigh-ins as rows (date · weight · body fat · waist); all of them are on the chart. */}
          {histRows.length > 0 ? (
            <View>
              <View style={s.histHead}>
                <WholeWordText style={[s.cap2, s.histDate]}>{t('cal_tgt_backfill_date')}</WholeWordText>
                <WholeWordText style={[s.cap2, s.histW]}>{t('cal_snap_weight')}</WholeWordText>
                <WholeWordText style={[s.cap2, s.histB]}>{t('cal_snap_bodyfat')}</WholeWordText>
                <WholeWordText style={[s.cap2, s.histC]}>{t('cal_snap_waist')}</WholeWordText>
                <View style={s.histCv} />
              </View>
              {/* PO-19: every row opens "Weigh-in" (fix or delete), a chevron at its end. */}
              {histRows.map(r => (
                <TouchableOpacity key={r.date} style={s.histRow} onPress={() => openWeighInEdit(r.date)} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={`${fmtShort(r.date)} · ${r.weightKg != null ? `${fmtW(r.weightKg)}\u00A0${wUnit}` : '—'}`}>
                  <WholeWordText style={[s.sec, s.tnum, s.histDate]}>{fmtShort(r.date)}</WholeWordText>
                  <WholeWordText style={[s.val15, s.histW]}>{r.weightKg != null ? `${fmtW(r.weightKg)}\u00A0${wUnit}` : '—'}</WholeWordText>
                  <WholeWordText style={[s.val15, s.histB]}>{r.bodyFatPct != null ? `${decimalText(Math.round(r.bodyFatPct * 10) / 10, language)}%` : '—'}</WholeWordText>
                  <WholeWordText style={[s.val15, s.histC]}>{r.waistCm != null ? `${decimalText(Math.round((unit === 'imperial' ? cmToIn(r.waistCm) : r.waistCm) * 10) / 10, language)} ${hUnit}` : '—'}</WholeWordText>
                  <View style={s.histCv}><RowChevron color={colors.ink3} /></View>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
          {histRows.length > 0 ? <WholeWordText style={s.foot2}>{t('cal_wedit_hint')}</WholeWordText> : null}
          {/* Backfill a past weigh-in — for someone who started before installing. */}
          <View style={s.rowCenter}>
            <TouchableOpacity onPress={() => setBfOpen(true)} activeOpacity={0.7} style={[s.linkHit, s.grow]} accessibilityRole="button">
              <DecoratedText style={s.linkU}>{t('cal_tgt_backfill_add')}</DecoratedText>
            </TouchableOpacity>
            {histAll.length > 5 ? (
              <TouchableOpacity onPress={() => setShowAllW(v => !v)} activeOpacity={0.7} style={s.linkHit} accessibilityRole="button">
                <DecoratedText style={s.linkU}>{t(showAllW ? 'cal_show_less' : 'cal_show_all')}</DecoratedText>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );

  const cardParts = {
    hero: heroPart,
    target: targetPart,
    logWeight: (
      <TouchableOpacity key="logWeight" style={s.btnP} onPress={openWeighIn} activeOpacity={0.85} accessibilityRole="button">
        <WholeWordText style={s.btnPText}>{t('cal_log_today_weight')}</WholeWordText>
      </TouchableOpacity>
    ),
    weighIns: weighPart,
    numbers: numbersPart,
  };
  const cardEl = (
    <View key="card" style={s.card} onLayout={onPartLayout('card')}>
      {layout.card.map(k => cardParts[k])}
    </View>
  );
  // PA-6: Plan and actual (7 / 14 days) right under the daily plan.
  const planActualEl = planNow ? <PlanActualCard key="planActual" rows={foodRows} plan={planNow} todayISO={todayISO()} /> : null;
  const screenParts = { card: cardEl, plan: planEl, planActual: planActualEl, rc: rcEl };

  return (
    <ScrollView {...pageLift.scrollProps} showsVerticalScrollIndicator={false} style={s.scroll} contentContainerStyle={s.centered} keyboardShouldPersistTaps="handled">
      {header}
      {/* The one card, then the daily plan (with a daily burn) and the reality check (PO-1 / PO-9).
          Keyed, so a part that moves when the daily burn appears keeps its state (no remount).
          Drawn once the saved numbers are read, so a filled card never flashes as first use. */}
      {loaded ? layout.screen.map(k => screenParts[k]) : null}

      {/* The disclaimer qualifies every number on this screen. */}
      <WholeWordText style={s.disclaimer}>{t('cal_disclaimer')}</WholeWordText>
      {pageLift.spacer}

      {/* Understand the numbers + Sources & references (shared with the Journey dashboard). */}
      <View onLayout={onPartLayout('learn')}>
        <LearnBlock />
      </View>

      {/* Log today's weight (part 6, prototype weighin sheet). */}
      <SheetModal visible={wiOpen} onClose={closeWeighIn} s={s}>
        <View style={s.sheetHeadL}>
          <WholeWordText style={[s.title, s.grow]}>{t('cal_log_today_weight')}</WholeWordText>
          <TouchableOpacity onPress={cancelWeighIn} style={s.sheetSideEnd} accessibilityRole="button">
            <WholeWordText style={s.txtBtn}>{t('cancel')}</WholeWordText>
          </TouchableOpacity>
        </View>
        <View style={s.fieldRow}>
          <View style={s.fldHalf}>
            <WholeWordText style={s.fieldLab}>{t('cal_snap_weight')} ({wUnit})</WholeWordText>
            <TextInput style={s.input} value={wiWeight} onChangeText={(v) => { setWiWeight(v); setWiBad(false); }} keyboardType="decimal-pad" placeholder={fmtW(currentWeightKg) || '—'} placeholderTextColor={colors.ink3} />
          </View>
          <View style={s.fldHalf}>
            <WholeWordText style={s.fieldLab}>{t('cal_snap_bodyfat')} (%) · {t('cal_tgt_optional')}</WholeWordText>
            <TextInput style={s.input} value={wiBf} onChangeText={(v) => { setWiBf(v); setWiBad(false); }} keyboardType="decimal-pad" placeholder={currentBF != null ? decimalText(Math.round(currentBF * 10) / 10, language) : '—'} placeholderTextColor={colors.ink3} />
          </View>
        </View>
        {/* BF-9 (docs/specs/body-fat-burn.md): how to compare one reading with another. */}
        <WholeWordText style={s.foot2}>{t('cal_bf_hint')}</WholeWordText>
        <View style={s.fld}>
          <WholeWordText style={s.fieldLab}>{t('cal_waist')} ({hUnit}) · {t('cal_optional')}</WholeWordText>
          <TextInput style={s.input} value={wiWaist} onChangeText={(v) => { setWiWaist(v); setWiBad(false); }} keyboardType="decimal-pad" placeholder={waist || '—'} placeholderTextColor={colors.ink3} />
        </View>
        {wiBad ? <WholeWordText style={s.tnote}>{t('cal_wi_invalid')}</WholeWordText> : null}
        <WholeWordText style={s.foot2}>{t('cal_log_today_note')}</WholeWordText>
        <TouchableOpacity style={[s.btnP, !wiCanSave && s.btnDim]} onPress={saveTodayWeighIn} disabled={!wiCanSave} accessibilityRole="button" accessibilityState={{ disabled: !wiCanSave }}>
          <WholeWordText style={s.btnPText}>{t('save')}</WholeWordText>
        </TouchableOpacity>
      </SheetModal>

      {/* Reality check start (part 9, prototype rcStartSheet). */}
      <SheetModal visible={rcStartOpen} onClose={() => setRcStartOpen(false)} s={s}>
        <View style={s.sheetHead}>
          <TouchableOpacity onPress={cancelRcStart} style={s.sheetSide} accessibilityRole="button">
            <WholeWordText style={s.txtBtn}>{t('cancel')}</WholeWordText>
          </TouchableOpacity>
          <WholeWordText style={s.sheetTitle} numberOfLines={2}>{t('cal_rc_title')}</WholeWordText>
          <View style={s.sheetSide} />
        </View>
        <WholeWordText style={s.sec2}>{t('cal_rc_sub')}</WholeWordText>
        <View style={s.fld}>
          <WholeWordText style={s.fieldLab}>{t('cal_rc_start_on')}</WholeWordText>
          <View style={s.stepper}>
            <TouchableOpacity style={[s.stepBtn, atEarliest && s.stepOff]} onPress={() => shiftRcStartDate(-1)} disabled={atEarliest} accessibilityRole="button" accessibilityLabel={t('nutri_date_earlier')}>
              <StepChev dir="left" color={colors.ink} />
            </TouchableOpacity>
            <WholeWordText style={s.stepVal}>{rcStartDate ? fmtDate(rcStartDate) : t('nutri_day_today')}</WholeWordText>
            <TouchableOpacity style={[s.stepBtn, !rcStartDate && s.stepOff]} onPress={() => shiftRcStartDate(1)} disabled={!rcStartDate} accessibilityRole="button" accessibilityLabel={t('nutri_date_later')}>
              <StepChev dir="right" color={colors.ink} />
            </TouchableOpacity>
          </View>
          <WholeWordText style={s.fieldLab}>{t('cal_rc_start_on_hint')}</WholeWordText>
        </View>
        <View style={s.fld}>
          <WholeWordText style={s.fieldLab}>{t('cal_snap_weight')} ({wUnit})</WholeWordText>
          <TextInput style={s.input} value={rcThen} onChangeText={(v) => { setRcThen(v); setRcBad(false); }} keyboardType="decimal-pad" placeholder="—" placeholderTextColor={colors.ink3} />
        </View>
        {rcBad ? <WholeWordText style={s.tnote}>{t('cal_wi_invalid')}</WholeWordText> : null}
        <TouchableOpacity style={[s.btnP, num(rcThen) == null && s.btnDim]} onPress={startRealityCheck} disabled={num(rcThen) == null} accessibilityRole="button">
          <WholeWordText style={s.btnPText}>{t('cal_rc_start_btn')}</WholeWordText>
        </TouchableOpacity>
        <WholeWordText style={s.foot2}>{t('cal_rc_start_hint').replace('{n}', String(REALITY_CHECK_DAYS))}</WholeWordText>
        {/* A-212: "Atualizar a pesagem de {date}?" asks inside the sheet so it shows over it. */}
        <DTSheet config={rcStartOpen ? confirm : null} onClose={closeConfirm} />
      </SheetModal>

      {/* MR-3: "Your meals" right after a Reality check starts (picture food-goals-progress part 4 a). */}
      <MealTimesSheet visible={mealsOpen} onClose={() => setMealsOpen(false)} />

      {/* Reality check typed calories (founder 2026-10-02: keep typing the calories by hand). */}
      <SheetModal visible={kcalOpen} onClose={closeTypedKcal} s={s}>
        <View style={s.sheetHead}>
          <TouchableOpacity onPress={cancelTypedKcal} style={s.sheetSide} accessibilityRole="button">
            <WholeWordText style={s.txtBtn}>{t('cancel')}</WholeWordText>
          </TouchableOpacity>
          <WholeWordText style={s.sheetTitle} numberOfLines={2}>{t('cal_rc_kcal_title')}</WholeWordText>
          <View style={s.sheetSide} />
        </View>
        <View style={s.fld}>
          <WholeWordText style={s.fieldLab}>{t('cal_rc_kcal_field')} ({t('cal_kcal')})</WholeWordText>
          <TextInput style={s.input} value={kcalText} onChangeText={setKcalText} keyboardType="number-pad" placeholder="—" placeholderTextColor={colors.ink3} />
        </View>
        <WholeWordText style={s.foot2}>{t('cal_rc_kcal_hint')}</WholeWordText>
        <TouchableOpacity style={[s.btnP, kcalParsed == null && s.btnDim]} onPress={() => saveTypedKcal(kcalParsed)} disabled={kcalParsed == null} accessibilityRole="button" accessibilityState={{ disabled: kcalParsed == null }}>
          <WholeWordText style={s.btnPText}>{t('save')}</WholeWordText>
        </TouchableOpacity>
        {typedKcal != null ? (
          <TouchableOpacity onPress={() => saveTypedKcal(null)} style={s.linkHit} activeOpacity={0.7} accessibilityRole="button">
            <DecoratedText style={s.linkU}>{t('cal_rc_kcal_clear')}</DecoratedText>
          </TouchableOpacity>
        ) : null}
      </SheetModal>

      {/* Fix or delete a weigh-in (PO-20..PO-24, founder 2026-10-02, prototype wedit sheet). */}
      <SheetModal visible={!!weEdit} onClose={closeWeighInEdit} s={s}>
        {weEdit ? (
          <>
            <View style={s.sheetHead}>
              <TouchableOpacity onPress={closeWeighInEdit} style={s.sheetSide} accessibilityRole="button">
                <WholeWordText style={s.txtBtn}>{t('cancel')}</WholeWordText>
              </TouchableOpacity>
              <WholeWordText style={s.sheetTitle} numberOfLines={2}>{t('cal_wi_title')}</WholeWordText>
              <View style={s.sheetSide} />
            </View>
            <View style={s.fld}>
              <WholeWordText style={s.fieldLab}>{t('cal_tgt_backfill_date')}</WholeWordText>
              <WholeWordText style={[s.body, s.fixedDate]}>{fmtDate(weEdit.date)}</WholeWordText>
            </View>
            <View style={s.fieldRow}>
              <View style={s.fldHalf}>
                <WholeWordText style={s.fieldLab}>{t('cal_snap_weight')} ({wUnit})</WholeWordText>
                <TextInput style={s.input} value={weEdit.weight} onChangeText={v => { setWeBad(false); setWeEdit(e => ({ ...e, weight: v })); }} keyboardType="decimal-pad" placeholder="—" placeholderTextColor={colors.ink3} />
              </View>
              <View style={s.fldHalf}>
                <WholeWordText style={s.fieldLab}>{t('cal_snap_bodyfat')} (%) · {t('cal_tgt_optional')}</WholeWordText>
                <TextInput style={s.input} value={weEdit.bodyFat} onChangeText={v => { setWeBad(false); setWeEdit(e => ({ ...e, bodyFat: v })); }} keyboardType="decimal-pad" placeholder="—" placeholderTextColor={colors.ink3} />
              </View>
            </View>
            <View style={s.fld}>
              <WholeWordText style={s.fieldLab}>{t('cal_waist')} ({hUnit}) · {t('cal_optional')}</WholeWordText>
              <TextInput style={s.input} value={weEdit.waist} onChangeText={v => { setWeBad(false); setWeEdit(e => ({ ...e, waist: v })); }} keyboardType="decimal-pad" placeholder="—" placeholderTextColor={colors.ink3} />
            </View>
            {weBad ? <WholeWordText style={s.tnote}>{t('cal_wi_invalid')}</WholeWordText> : null}
            <WholeWordText style={s.foot2}>{t('cal_wi_note')}</WholeWordText>
            <TouchableOpacity style={s.btnP} onPress={saveWeighInEdit} accessibilityRole="button">
              <WholeWordText style={s.btnPText}>{t('save')}</WholeWordText>
            </TouchableOpacity>
            {weAct.canDelete ? (
              <TouchableOpacity style={s.dangerBtn} onPress={confirmDeleteWeighIn} activeOpacity={0.7} accessibilityRole="button">
                <WholeWordText style={s.dangerText}>{t('cal_wi_delete')}</WholeWordText>
              </TouchableOpacity>
            ) : (
              <WholeWordText style={[s.foot2, s.centerNote]}>{t('cal_wi_rc_start')}</WholeWordText>
            )}
          </>
        ) : null}
        {/* Delete this weigh-in? asks inside the sheet so it shows over it. */}
        <DTSheet config={weEdit ? confirm : null} onClose={closeConfirm} />
      </SheetModal>

      {/* Add a past weigh-in (part 13, prototype pastSheet). */}
      <SheetModal visible={bfOpen} onClose={closeBackfill} s={s}>
        <View style={s.sheetHead}>
          <TouchableOpacity onPress={bfMsg ? closeBackfill : cancelBackfill} style={s.sheetSide} accessibilityRole="button">
            <WholeWordText style={s.txtBtn}>{bfMsg ? t('done') : t('cancel')}</WholeWordText>
          </TouchableOpacity>
          <WholeWordText style={s.sheetTitle} numberOfLines={2}>{String(t('cal_tgt_backfill_add')).replace(/^\+\s*/, '')}</WholeWordText>
          <View style={s.sheetSide} />
        </View>
        <WholeWordText style={s.sec2}>{t('cal_tgt_backfill_hint')}</WholeWordText>
        <View style={s.fld}>
          <WholeWordText style={s.fieldLab}>{t('cal_tgt_backfill_date')}</WholeWordText>
          <TouchableOpacity style={s.datebtn} onPress={() => openPicker(showBfDatePicker, () => setShowBfDatePicker(true))} activeOpacity={0.7} accessibilityRole="button">
            <WholeWordText style={s.body}>{fmtLong(bfDate)}</WholeWordText>
            <FeatureIcon name="calendar" size={20} color={colors.ink2} />
          </TouchableOpacity>
        </View>
        <View style={s.fieldRow}>
          <View style={s.fldHalf}>
            <WholeWordText style={s.fieldLab}>{t('cal_snap_weight')} ({wUnit})</WholeWordText>
            <TextInput style={s.input} value={bfWeight} onChangeText={(v) => { setBfWeight(v); setBfBad(false); }} keyboardType="decimal-pad" placeholder="—" placeholderTextColor={colors.ink3} />
          </View>
          <View style={s.fldHalf}>
            <WholeWordText style={s.fieldLab}>{t('cal_snap_bodyfat')} (%) · {t('cal_tgt_optional')}</WholeWordText>
            <TextInput style={s.input} value={bfBodyFat} onChangeText={(v) => { setBfBodyFat(v); setBfBad(false); }} keyboardType="decimal-pad" placeholder="—" placeholderTextColor={colors.ink3} />
          </View>
        </View>
        {bfBad ? <WholeWordText style={s.tnote}>{t('cal_wi_invalid')}</WholeWordText> : null}
        <TouchableOpacity style={s.btnP} onPress={saveBackfillWeighIn} accessibilityRole="button">
          {bfMsg ? (
            <View style={s.savedRow}>
              <CheckMark style={s.btnPText} />
              <WholeWordText style={s.btnPText}>{t('cal_snap_saved')}</WholeWordText>
            </View>
          ) : <WholeWordText style={s.btnPText}>{t('cal_tgt_backfill_save')}</WholeWordText>}
        </TouchableOpacity>
        {Platform.OS === 'android' ? (
          <AndroidDateDialog visible={showBfDatePicker} iso={bfDate} maxISO={todayISO()} onPick={(iso) => setBfDate(clampPast(iso))} onClose={() => setShowBfDatePicker(false)} />
        ) : (
          <DTPickerSheet visible={showBfDatePicker} title={t('cal_tgt_backfill_date')} doneLabel={t('done')} onDone={() => setShowBfDatePicker(false)}>
            <DTWheel
              columns={dateColumns(bfDate, new Date(), monthLabels)}
              onChange={(col, i) => setBfDate(clampPast(dateAfter(bfDate, new Date(), col, i)))}
            />
          </DTPickerSheet>
        )}
      </SheetModal>

      {/* Your target — edit sheet (prototype tgtSheet). */}
      <SheetModal visible={targetEditing} onClose={closeTarget} s={s}>
        <View style={s.sheetHead}>
          <TouchableOpacity onPress={closeTarget} style={s.sheetSide} accessibilityRole="button">
            <WholeWordText style={s.txtBtn}>{t('cancel')}</WholeWordText>
          </TouchableOpacity>
          <WholeWordText style={s.sheetTitle} numberOfLines={2}>{t('cal_tgt_title')}</WholeWordText>
          {/* Save stays off until at least one target field is valid (no silent no-op loop). */}
          <TouchableOpacity onPress={saveTarget} disabled={!tgtValid} style={[s.sheetSide, s.sheetSideEnd]} accessibilityRole="button" accessibilityState={{ disabled: !tgtValid }}>
            <WholeWordText style={[s.txtBtnStrong, !tgtValid && s.txtOff]}>{t('save')}</WholeWordText>
          </TouchableOpacity>
        </View>
        <WholeWordText style={s.sec2}>{t('cal_tgt_sub')}</WholeWordText>
        <View style={s.fieldRow}>
          <View style={s.fldHalf}>
            <WholeWordText style={s.fieldLab}>{t('cal_tgt_weight')} ({wUnit}) · {t('cal_tgt_optional')}</WholeWordText>
            <TextInput style={s.input} value={tgtWeight} onChangeText={setTgtWeight} keyboardType="decimal-pad" placeholder="—" placeholderTextColor={colors.ink3} />
          </View>
          <View style={s.fldHalf}>
            <WholeWordText style={s.fieldLab}>{t('cal_tgt_bodyfat')} (%) · {t('cal_tgt_optional')}</WholeWordText>
            <TextInput style={s.input} value={tgtBF} onChangeText={setTgtBF} keyboardType="decimal-pad" placeholder="—" placeholderTextColor={colors.ink3} />
          </View>
        </View>
        {tgtLow ? <WholeWordText style={s.tnote}>{healthyText('cal_tgt_below_range')}</WholeWordText> : null}
        <View style={s.fld}>
          <WholeWordText style={s.fieldLab}>{t('cal_tgt_date')}</WholeWordText>
          <TouchableOpacity style={s.datebtn} onPress={() => openPicker(showTgtDatePicker, () => setShowTgtDatePicker(true))} activeOpacity={0.7} accessibilityRole="button">
            <WholeWordText style={s.body}>{tgtDate ? fmtLong(tgtDate) : t('cal_tgt_no_date')}</WholeWordText>
            <FeatureIcon name="calendar" size={20} color={colors.ink2} />
          </TouchableOpacity>
          {tgtDate ? (
            <TouchableOpacity onPress={() => setTgtDate(null)} activeOpacity={0.7} style={s.linkHitSm} accessibilityRole="button">
              <DecoratedText style={[s.linkU, s.linkSm]}>{t('cal_tgt_remove_date')}</DecoratedText>
            </TouchableOpacity>
          ) : null}
        </View>
        {target ? (
          <TouchableOpacity style={s.dangerBtn} onPress={clearTargetConfirm} activeOpacity={0.7} accessibilityRole="button">
            <WholeWordText style={s.dangerText}>{t('cal_tgt_remove')}</WholeWordText>
          </TouchableOpacity>
        ) : null}
        {Platform.OS === 'android' ? (
          <AndroidDateDialog visible={showTgtDatePicker} iso={tgtDate || todayISO()} minISO={todayISO()} onPick={(iso) => setTgtDate(clampFuture(iso))} onClose={() => setShowTgtDatePicker(false)} />
        ) : (
          <DTPickerSheet visible={showTgtDatePicker} title={t('cal_tgt_date')} doneLabel={t('done')} onDone={() => { if (!tgtDate) setTgtDate(clampFuture(todayISO())); setShowTgtDatePicker(false); }}>
            <DTWheel
              columns={dateColumns(tgtDate || todayISO(), new Date(), monthLabels)}
              onChange={(col, i) => setTgtDate(clampFuture(dateAfter(tgtDate || todayISO(), new Date(), col, i)))}
            />
          </DTPickerSheet>
        )}
        {/* Remove target asks first: inside the editor so it shows over this sheet. */}
        <DTSheet config={targetEditing ? confirm : null} onClose={() => setConfirm(null)} />
      </SheetModal>

      {/* Start over? / Stop reality check? / Update your weight (DoseTrace sheets, part 12, PO-14). */}
      <DTSheet config={targetEditing || weEdit || rcStartOpen ? null : confirm} onClose={closeConfirm} />

      {/* Free plan: "See how it works" — the explainer first, then Unlock with Premium (part 11). */}
      <FeaturePreviewSheet featureKey={rcExplain ? 'reality' : null} onClose={() => setRcExplain(false)} onUnlock={() => { setRcExplain(false); navigation.navigate('Paywall', { source: 'reality_check' }); }} />
    </ScrollView>
  );
}

// The stepper arrows of the start sheet (prototype: 20 pt, the 24 grid, stroke 1.8).
function StepChev({ dir, color }) {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d={dir === 'left' ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'} fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

// The target as a graduated scale (prototype targetScale, DESIGN.md §5: no rounded progress
// bars): one tick every 0.5 from the start (left) to the goal (right), majors on whole units;
// the covered distance in data blue with onData ticks inside; the "now" marker in ink; the
// start and goal values under the ends. Drawn in a 320 x 44 box scaled to the card width.
function TargetScale({ start, goal, frac, colors, width, label }) {
  const W = 320, H = 44, x0 = 12, x1 = W - 12;
  const X = v => x0 + ((start - v) / (start - goal)) * (x1 - x0);
  const xf = x0 + Math.max(0, Math.min(1, frac)) * (x1 - x0);
  const ticks = targetTicks(start, goal);
  return (
    <Svg width="100%" height={Math.round(((width || W) * H) / W)} viewBox={`0 0 ${W} ${H}`} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Rect x={x0} y={10} width={Math.max(0, xf - x0)} height={12} rx={2} fill={colors.data} />
      {ticks.map((tk, i) => {
        const x = X(tk.v);
        return <Line key={i} x1={x} x2={x} y1={tk.major ? 6 : 12} y2={26} stroke={x <= xf ? colors.onData : colors.tick} strokeWidth={tk.major ? 1.4 : 0.9} />;
      })}
      <SvgText x={x0} y={40} fontFamily={MONO['400']} fontSize={11} fill={colors.ink3}>{label(start)}</SvgText>
      <SvgText x={x1} y={40} textAnchor="end" fontFamily={MONO['400']} fontSize={11} fill={colors.ink}>{label(goal)}</SvgText>
      <Rect x={Math.min(x1 - 4, Math.max(x0, xf - 2))} y={3} width={4} height={26} rx={1.5} fill={colors.ink} />
    </Svg>
  );
}

// A bottom sheet (prototype .scrim.bot + .sheet). Forms close only through their
// own Cancel / Save (never a stray tap on the scrim) so typed values are not lost.
function SheetModal({ visible, onClose, s, children }) {
  const restGap = useSheetGap(30); // A-136 (2)
  // Android (Fold folded, build 53, sheetKeyboard.test.js): edge to edge, the Modal is not
  // resized and the KeyboardAvoidingView pads on iPhone only, so the keyboard covered the whole
  // weigh-in sheet. While the keyboard is up the sheet sits above it, capped to the room left
  // (its ScrollView scrolls), and the focused field is scrolled into view. iPhone unchanged.
  const kb = useSheetKeyboard(Platform.OS === 'android' && !!visible);
  const gap = kb.lift ? kb.lift.bottom : restGap;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {/* KeyboardAvoidingView owns its bottom padding (the keyboard height, 0 when closed), so
          the sheet's 30 pt inset sits on the View inside it (sheetInset.test.js). */}
      <KeyboardAvoidingView style={s.kav} behavior={Platform.OS === 'ios' ? 'padding' : undefined} onLayout={kb.onLayout}>
        <View style={[s.scrim, { paddingBottom: gap }]}>
          <View style={[s.sheet, kb.sheetStyle]}>
            <ScrollView bounces={false} keyboardShouldPersistTaps="handled" {...kb.scrollProps} contentContainerStyle={s.sheetBody}>
              {children}
            </ScrollView>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// Graduated (DESIGN.md §2–§5, prototype .card.pc / .goal / .cell / .pill /
// .actlist / .winp / .btn / .list): plain raised cards, no border, shadow or tint;
// one ink action per card; selection = ink outline; data blue only for data.
const makeStyles = (c) => StyleSheet.create({
  scroll: { flex: 1 },
  centered: { width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 6, paddingBottom: 40, gap: 14 },
  grow: { flex: 1, minWidth: 0 },
  gap2: { gap: 2 },
  gap6: { gap: 6 },
  gap12: { gap: 12 },
  tnum: { fontVariant: ['tabular-nums'] },
  card: { backgroundColor: c.raised, borderRadius: 24, padding: 18, gap: 12 },
  rowC: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowCenter: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sep: { height: 1, backgroundColor: c.line },
  // type roles (DESIGN.md §3; Geist is applied automatically from 22 pt)
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700', color: c.ink, letterSpacing: -0.2 },
  head: { fontSize: 17, lineHeight: 22, fontWeight: '600', color: c.ink },
  body: { fontSize: 17, lineHeight: 22, color: c.ink },
  sec: { fontSize: 15, lineHeight: 20, color: c.ink },
  sec2: { fontSize: 15, lineHeight: 20, color: c.ink2 },
  foot2: { fontSize: 13, lineHeight: 18, color: c.ink2 },
  cap2: { fontSize: 12, lineHeight: 16, fontWeight: '500', color: c.ink2 },
  ink2Text: { color: c.ink2 },
  val: { fontFamily: MONO['500'], fontSize: 17, lineHeight: 22, color: c.ink, fontVariant: ['tabular-nums'] },
  val15: { fontFamily: MONO['500'], fontSize: 15, lineHeight: 19, color: c.ink, fontVariant: ['tabular-nums'] },
  mono: { fontFamily: MONO['500'], color: c.ink, fontVariant: ['tabular-nums'] },
  tnote: { fontSize: 13, lineHeight: 18, color: c.attention },
  // hero (prototype heroCard): two 56 pt numbers, units in mono
  heroPair: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 18 },
  heroCol: { flexGrow: 1, flexBasis: 140, minWidth: 0, gap: 6 },
  heroColStack: { flexBasis: '100%' }, // side-by-side numbers stack from ~130% text size
  display: { fontSize: 56, lineHeight: 62, fontWeight: '500', color: c.ink, letterSpacing: -1.6, fontVariant: ['tabular-nums'] },
  displayEmpty: { color: c.ink3 },
  unit: { fontFamily: MONO['400'], fontSize: 13, fontWeight: '400', color: c.ink3, letterSpacing: 0 },
  chip: { alignSelf: 'flex-start', minHeight: 26, borderRadius: 13, borderWidth: 1, borderColor: c.line, paddingHorizontal: 10, paddingVertical: 2, justifyContent: 'center' },
  chipText: { fontSize: 12, fontWeight: '500', color: c.ink2 },
  chipMeas: { borderColor: c.data },
  chipMeasText: { color: c.data },
  // target
  tgtBlock: { gap: 12 },
  tgtMetric: { gap: 12 },
  // daily plan
  goals: { flexDirection: 'row', gap: 8 },
  goal: { flex: 1, minWidth: 0, borderWidth: 1, borderColor: c.line, borderRadius: 14, padding: 10, gap: 2 },
  goalOn: { borderWidth: 1.5, borderColor: c.ink, padding: 9.5 },
  cell: { backgroundColor: c.well, borderRadius: 14, padding: 12, gap: 3 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chipBox: { borderWidth: 1, borderColor: c.line, borderRadius: 12, paddingHorizontal: 9, paddingVertical: 4 },
  warnbox: { borderWidth: 1, borderColor: c.attention, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12 },
  warnText: { fontSize: 15, lineHeight: 20, color: c.ink },
  // prototype .fh rows: 60 high, gap 12, a line above inside a card
  foldRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, borderTopWidth: 1, borderTopColor: c.line },
  foldRowSm: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 40, borderTopWidth: 1, borderTopColor: c.line },
  // PA-4: Today · logged so far (a hairline, the caption, the bars, Log food ›).
  todayBlock: { borderTopWidth: 1, borderTopColor: c.line, paddingTop: 12, gap: 8 },
  todayCap: { fontSize: 12, lineHeight: 16, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase', color: c.ink2 },
  todayLink: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, minHeight: 40 },
  todayLinkText: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: c.data },
  // the one card's folds (prototype .fh in the card: a line above, min 56)
  foldBlock: { gap: 12 },
  foldRowCard: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingTop: 12, borderTopWidth: 1, borderTopColor: c.line },
  formBlock: { gap: 12 },
  sexWhy: { marginTop: -4 }, // A-139 E (picture .nlink): the link sits close under the Age / Sex row
  // inputs
  unitBar: { alignSelf: 'flex-start' },
  fieldRow: { flexDirection: 'row', gap: 12 },
  fld: { gap: 10 },
  fldHalf: { flex: 1, minWidth: 0, gap: 10, justifyContent: 'space-between' },
  fieldLab: { fontSize: 13, lineHeight: 18, color: c.ink2, paddingHorizontal: 4 },
  fieldHint: { fontSize: 13, lineHeight: 18, color: c.ink2, paddingHorizontal: 4 },
  input: { backgroundColor: c.raised, borderWidth: 1, borderColor: c.line, borderRadius: 14, minHeight: 50, paddingHorizontal: 14, paddingVertical: 12, fontSize: 17, color: c.ink, fontVariant: ['tabular-nums'] },
  inputLocked: { backgroundColor: c.well, color: c.ink2 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: { alignSelf: 'flex-start', minHeight: 36, borderRadius: 18, paddingHorizontal: 14, borderWidth: 1, borderColor: c.line, justifyContent: 'center' },
  pillOn: { borderWidth: 1.5, borderColor: c.ink, backgroundColor: c.raised, paddingHorizontal: 13.5 },
  pillText: { fontSize: 13, lineHeight: 18, color: c.ink2 },
  pillTextOn: { color: c.ink, fontWeight: '600' },
  actHead: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4 },
  actlist: { borderWidth: 1, borderColor: c.line, borderRadius: 16, overflow: 'hidden' },
  actRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 8, paddingHorizontal: 12, borderWidth: 2, borderColor: c.raised, borderRadius: 16 },
  actRowOn: { borderColor: c.ink },
  actSep: { height: 1, backgroundColor: c.line },
  actSepHidden: { backgroundColor: c.raised },
  // actions
  btnP: { minHeight: 52, borderRadius: 26, backgroundColor: c.act, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  btnPText: { color: c.onAct, fontSize: 17, fontWeight: '700', textAlign: 'center' },
  btnO: { minHeight: 50, borderRadius: 25, backgroundColor: c.well, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  btnOText: { color: c.ink, fontSize: 17, fontWeight: '700', textAlign: 'center' },
  // disabled = the same button dimmed (prototype .btn.obdim, opacity .35)
  btnDim: { opacity: 0.35 },
  savedRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  linkU: { fontSize: 17, lineHeight: 22, color: c.ink, textDecorationLine: 'underline', textDecorationColor: c.tick },
  linkSm: { fontSize: 13, lineHeight: 18 },
  linkRisk: { fontSize: 17, lineHeight: 22, color: c.risk, textDecorationLine: 'underline', textDecorationColor: c.risk },
  linkHit: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  linkHitSm: { minHeight: 36, justifyContent: 'center', alignSelf: 'flex-start' },
  linkRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 24 },
  otag: { borderWidth: 1, borderColor: c.line, color: c.ink2, borderRadius: 12, minHeight: 24, lineHeight: 20, paddingHorizontal: 9, fontSize: 12, fontWeight: '600', overflow: 'hidden' },
  // reality check
  stepper: { flexDirection: 'row', alignItems: 'center', minHeight: 56, borderRadius: 16, borderWidth: 1, borderColor: c.line, backgroundColor: c.raised },
  stepBtn: { width: 56, minHeight: 56, alignItems: 'center', justifyContent: 'center' },
  stepOff: { opacity: 0.35 },
  stepVal: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600', color: c.ink, fontVariant: ['tabular-nums'] },
  dayRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, paddingVertical: 10 },
  dayRowSep: { borderTopWidth: 1, borderTopColor: c.line },
  dayDate: { flexShrink: 0 },
  measureSelf: { alignSelf: 'flex-start' }, // a measured cell reports its own text width (useColumnWidth)
  runLine: { paddingTop: 4 },
  logRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, borderTopColor: c.line, paddingTop: 8 },
  // BF-3: the weight / fat / lean table (label, now, change), columns fixed so the rows line up.
  bcRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  bcChg: { width: '24%', textAlign: 'right' },
  bcCell: { width: '42%', textAlign: 'right' },
  // weigh-ins history (prototype .hist: 1 / 1 / 0.9 / 0.8)
  histHead: { flexDirection: 'row', paddingBottom: 9 },
  histRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 9, borderTopWidth: 1, borderTopColor: c.line },
  histDate: { flex: 1, minWidth: 0 },
  histW: { flex: 1, minWidth: 0, textAlign: 'right' },
  histB: { flex: 0.9, minWidth: 0, textAlign: 'right' },
  histC: { flex: 0.8, minWidth: 0, textAlign: 'right' },
  histCv: { width: 22, alignItems: 'flex-end', justifyContent: 'center' },
  datebtn: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 14, borderRadius: 14, backgroundColor: c.well },
  dangerBtn: { minHeight: 50, alignItems: 'center', justifyContent: 'center' },
  dangerText: { fontSize: 17, fontWeight: '600', color: c.risk },
  fixedDate: { paddingHorizontal: 4 },
  centerNote: { textAlign: 'center' },
  // footer
  disclaimer: { fontSize: 13, lineHeight: 18, color: c.ink2, paddingHorizontal: 4 },
  // sheets (prototype .scrim.bot / .sheet.bsheet)
  kav: { flex: 1, backgroundColor: c.scrim },
  scrim: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: 8, paddingTop: 48, paddingBottom: 30 },
  sheet: { backgroundColor: c.raised, borderRadius: 26, width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center', maxHeight: '100%', overflow: 'hidden' },
  sheetBody: { padding: 20, gap: 14 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  sheetHeadL: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  sheetSide: { minWidth: 52, minHeight: 44, justifyContent: 'center' },
  sheetSideEnd: { minHeight: 44, justifyContent: 'center', alignItems: 'flex-end' },
  sheetTitle: { flex: 1, textAlign: 'center', fontSize: 17, lineHeight: 22, fontWeight: '600', color: c.ink },
  txtBtn: { fontSize: 17, color: c.ink },
  txtBtnStrong: { fontSize: 17, fontWeight: '600', color: c.ink },
  txtOff: { color: c.ink3 },
});
