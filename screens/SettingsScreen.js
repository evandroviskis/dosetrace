import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import GoalTiles from '../components/GoalTiles';
import LegalModal from '../components/LegalModal';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Linking,
  Share,
  TextInput,
  FlatList,
  Platform,
  ActivityIndicator,
} from 'react-native';
import DecoratedText from '../components/DecoratedText';
import Modal from '../components/PresenceModal';
import Svg, { Path } from 'react-native-svg';
import Animated from 'react-native-reanimated';
import GradSwitch from '../components/GradSwitch';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { TAB_SCREEN_EDGES } from '../lib/tabBarStyle';
import { useFocusEffect, useRoute } from '@react-navigation/native';
import { supabase, getCachedUser, peekCachedUser } from '../lib/supabase';
import { profileMeta, profileUser, forgetKeptKeys, flushPendingGate } from '../lib/pendingGateStore';
import { getPremiumSnapshot } from '../lib/premiumState';
import { firstProfile, profileCardView } from '../lib/profileCardFirst';
import { whenAllSettled, deferred } from '../lib/firstLoad';
import { Bar, Dot, usePulse } from './components/TodaySkeleton';
import { clearAnalyticsQueue, noteAnalyticsChoice } from '../lib/analytics';
import { useLanguage } from '../i18n/LanguageContext';
import { fillStoreText, storeKey } from '../lib/storeText';
import { formatDate, decimalText, unitText } from '../lib/localeFormat';
import { useTheme } from '../lib/theme';
import FeatureIcon from '../components/FeatureIcon';
import HelpMark from '../components/HelpMark';
import RowChevron from '../components/RowChevron';
import SegmentedBar from '../components/SegmentedBar';
import GlucoseUnitRow from './components/GlucoseUnitRow';
import { hasActiveInsulin } from '../lib/insulinDiary';
import useKeyboardLift from '../components/useKeyboardLift';
import { FOOTER_GAP } from '../lib/footerGap';
import { CONTENT_MAX_WIDTH } from '../lib/responsive';
import {
  getHistoryProtocols, getActiveProtocols,
  getLogsSince, getTakenLogsSince, getActiveVials as getLocalVials,
} from '../lib/database';
import { hasPremium, getBillingStore, getSubscriptionStatus } from '../lib/entitlement';
import { usePremiumUpdates } from '../lib/usePremium';
import { restorePurchases } from '../lib/purchases';
import { restoreOutcome, outcomeSheet } from '../lib/paywallPlans';
import { subscriptionCard } from '../lib/subscriptionStatus';
import { loadReferralCode } from '../lib/referralSync';
import { referralRowSubtitle } from '../lib/referralCard';
import CompoundPills from '../components/CompoundPills';
import { toggleKey } from '../lib/trackingTypes';
import { isEnded } from '../lib/protocolEnd';
import { loggedOnly } from '../lib/declared';
import { COUNTRIES, countryLabel } from '../lib/countries';
import { syncAllNotifications, readReminderHealth, registerPushToken, askNotificationPermission, notificationsGranted } from '../lib/notifications';
import { updateFlow } from '../lib/updateRuntime';
import { reminderChecks, scheduleState, blockingCount, setupRowState } from '../lib/reminderHealth';
import { formatTime } from '../lib/timeFormat';
import { friendlyError } from '../lib/friendlyError';
import { errorSheet as errorSheetConfig, ERROR_ICON, errorTitle } from '../lib/errorSheet';
import CheckMark from '../components/CheckMark';
import { MONO } from '../lib/fonts';
import BookPanes, { useBook, useBookSelection } from '../components/BookPanes';
import { clearSelection } from '../lib/bookSelection';
import { useTabReset } from '../lib/useTabReset';
import SearchCorner, { SEARCH_PAGE, useTitleFit } from '../components/SearchCorner';
import { HEADER_ROW, HEADER_STACKED, TITLE_STACKED } from '../lib/searchCorner';
import AppSearchScreen from './AppSearchScreen';
import { pluralKey } from '../lib/plural';
import { PROFILE_ACTIVITY, normalizeActivityLevel, legacyActivity, activitySourceKey } from '../lib/activityLevels';
import { getCalcInputs } from '../lib/realityCheck';
import { activityParts } from '../lib/progressFormat';
import { adherenceStats, reportableProtocols } from '../lib/adherenceReport';
import { monthStart, slotCounts } from '../lib/adherenceRings';
import { protocolFrequencyText } from '../lib/schedule';
import { reportStreakRuns, LOOKBACK_DAYS as STREAK_LOOKBACK_DAYS } from '../lib/doseStreak';
import { createBusyGuard } from '../lib/busyGuard';
import { runSignOut } from '../lib/settingsSignOut';
import { scanMissedDoses, unsyncedState, unrecordedGapsWithMisses } from '../lib/doseActions';
import { readUnrecordedGaps } from '../lib/pullStamp';
import { heldByProtocol, reportGaps, fillDate } from '../lib/unsyncedDoses';
import { forceSync, isOnlineNow } from '../lib/sync';
import { DTSheet } from './components/ProtocolParts';
import { SheetToast } from './components/BodySheets';
import { saveProfileEdit, saveProfileFields } from '../lib/profile';
import { MealTimesRow } from './components/MealTimesSheet';
import { exportMyData, requestAccountDeletion, finishAccountDeletion as teardownDeletedAccount, signOutIntended } from '../lib/accountActions';
import { signOutSheet } from '../lib/deviceCopy';
import { protocolDisplayName } from '../lib/protocolName';
import { hasAIConsent, grantAIConsent, revokeAIConsent, AI_PRIVACY_URL } from '../lib/aiConsent';
import { createAIUseSwitch } from '../lib/aiUseSwitch';
import { teamMessages, settingsRow, settingsRowLine } from '../lib/teamMessages';
import { useTeamMessages } from '../lib/useTeamMessages';
import { SexWhy, SexChangeNote } from '../components/SexAtBirthWhy';
import { supplyState } from '../lib/supplyLow';
import { birthMonthIndex, REPORT_NAME_KEY, getNickname, getReportName, nicknameFields, reportNameFields, saveReportName, nicknameFollows, nicknameAfterFullName, firstNameOf } from '../lib/profileName';
import { buildAdherenceReport } from '../lib/adherenceReportDoc';
import { observationSummary, reportObservationSections } from '../lib/doseObservation';
import { reportNameSheet } from '../lib/reportNameSheet';
import { hasNativeModule } from '../lib/nativeModule';
import { removeExportFiles, moveIntoSharedFile, ADHERENCE_PDF_NAME } from '../lib/exportFile';
import * as FileSystem from 'expo-file-system/legacy';
import { sexChangeNoteShown } from '../lib/sexAtBirth';
import WholeWordText from '../components/WholeWordText';

// A-123: the report's Missed scan waits for the session's first sync result at most this long, then
// the report is made from the rows already on the phone (no scan from a half-synced phone). The
// button shows its spinner meanwhile; a first sync normally ends within a couple of seconds, and
// without a cap a stalled network (no answer, no error) would hang the export.
// Found on the iPhone simulator 2026-12-03 at the largest text size: the language window (opened from a
// search hit) drew "Idioma" one letter per line beside a huge "Concluído". Sheet bars stop growing at
// 1.4x, as the search's top row (AppSearchScreen TOP_ROW_MAX_SCALE) and the system bars do.
const NAV_MAX_SCALE = 1.4;
const REPORT_SCAN_WAIT_MS = 5000;
const APPLE_APP_ID = '6761788157'; // App Store Connect app ID (io.outcom.dosetrace)
const ANDROID_PACKAGE_ID = 'io.outcom.dosetrace';

// Delete account UI (founder 2026-10-17 "1 B, 2, 3 C", docs/design/delete-account-wait.html).
// 3 C: the store's own subscriptions page, the running platform's only (guideline 2.3.10).
function manageSubscriptionsUrl(os) {
  return os === 'android'
    ? `https://play.google.com/store/account/subscriptions?package=${ANDROID_PACKAGE_ID}`
    : 'https://apps.apple.com/account/subscriptions';
}

// 3 C: the first delete sheet. A store subscription that will renew (store: lib/entitlement
// getBillingStore — APP_STORE | PLAY_STORE, Gate B of 5cb065f) adds that deleting does not cancel
// it, where to cancel in THAT store, and "Manage subscription", which opens its page and leaves
// the sheet up. No store subscription (free, promotional, Lifetime, cancelled, unknown): as before.
// Guideline 2.3.10: the iOS app never names Google Play, so on iOS a Play subscription shows nothing.
export function deleteAccountSheet({ t, store, platform, onConfirm, openUrl }) {
  const os = store === 'APP_STORE' ? 'ios' : store === 'PLAY_STORE' && platform !== 'ios' ? 'android' : null;
  const sheet = {
    title: t('settings_delete'),
    body: t('settings_delete_permanent_msg'),
    buttons: [
      { label: t('cancel'), kind: 'secondary' },
      { label: t('settings_delete_confirm'), kind: 'danger', onPress: onConfirm },
    ],
  };
  if (!os) return sheet;
  return {
    ...sheet,
    body2: t(storeKey('settings_delete_premium', os)),
    link: {
      label: t('settings_manage_subscription'),
      keepOpen: true,
      onPress: () => {
        try { Promise.resolve(openUrl(manageSubscriptionsUrl(os))).catch(() => {}); } catch { /* no store page: the sheet stays */ }
      },
    },
  };
}

// Gate B of 5cb065f, 2: Delete tapped before the store answer arrived → wait for it, ms at most
// (then no paragraph). A known answer (null included) is used at once. Never throws.
async function resolveBillingStore(known, load, ms = 2000) {
  if (known !== undefined) return known;
  let timer = null;
  try {
    return await Promise.race([
      Promise.resolve().then(load).then((v) => v ?? null, () => null),
      new Promise((resolve) => { timer = setTimeout(() => resolve(null), ms); }),
    ]);
  } finally { clearTimeout(timer); }
}

// Gate B of 5cb065f, 1: a locked sheet (the progress) is cleared; any other sheet is kept.
function unlockSheet(cur) {
  return cur && cur.locked ? null : cur;
}

// 1 B: while the server deletes (up to a minute) a fixed sheet: spinner, no buttons, not closed by
// a tap outside or Android back. The result replaces it.
function deletingAccountSheet(t) {
  return { spinner: 'risk', locked: true, title: t('settings_delete_progress_title'), body: t('settings_delete_progress_body'), buttons: [] };
}

// 2: a sync pass was still running (requestAccountDeletion → { syncBusy }): nothing was deleted.
function deleteSyncBusySheet(t) {
  return { icon: 'refresh', title: t('settings_delete_syncbusy_title'), body: t('settings_delete_syncbusy_body'), buttons: [{ label: t('ok'), kind: 'primary' }] };
}

const MONTH_KEYS = [
  'month_jan', 'month_feb', 'month_mar', 'month_apr',
  'month_may', 'month_jun', 'month_jul', 'month_aug',
  'month_sep', 'month_oct', 'month_nov', 'month_dec',
];

// The Settings groups in screen order (founder-approved Graduated prototype, settingsScreen():
// Preferences, Notifications, Data & privacy, Support): the phone's group cards and, on a wide
// window (S-26 BK-7), the left page's list. Each card shows its name and a one-line summary of
// what is inside. Sign out / Delete account are not a group: they sit in their own card below.
// Recently deleted protocols live at the bottom of the Protocols list, not here.
const SETTINGS_GROUPS = [
  { key: 'account', labelKey: 'settings_preferences', sumKey: 'settings_sum_prefs' },
  { key: 'notifications', labelKey: 'settings_notifications', sumKey: 'settings_sum_notif' },
  { key: 'privacy', labelKey: 'settings_data_privacy', sumKey: 'settings_sum_privacy' },
  { key: 'support', labelKey: 'settings_support', sumKey: 'settings_sum_support' },
];

// Insulin diary (picture docs/design/diario-insulina-unidade-glicemia.html screen 3): this fifth group exists only
// for an account with insulin in the diary (hasActiveInsulin, the diary's own rule), after Notifications.
const INSULIN_GROUP = { key: 'insulin', labelKey: 'ins_set_group', sumKey: 'ins_set_group_sum' };
function settingsGroupsWithInsulin() {
  return [SETTINGS_GROUPS[0], SETTINGS_GROUPS[1], INSULIN_GROUP, SETTINGS_GROUPS[2], SETTINGS_GROUPS[3]];
}

// The group on the right page: the chosen one, or Preferences (the first group, the default,
// BK-7) when the choice is unknown.
function bookGroup(sel, groups = SETTINGS_GROUPS) {
  return groups.some((g) => g.key === sel) ? sel : 'account';
}

// BK-10, folding: the group the user opened on the right page opens in the one-column
// list. Only that key changes; every other remembered open/closed state is kept. A
// default nobody chose changes nothing.
function foldCollapsed(collapsed, { sel, explicit }) {
  if (!explicit || !(sel === INSULIN_GROUP.key || SETTINGS_GROUPS.some((g) => g.key === sel))) return collapsed;
  if (collapsed[sel] === false) return collapsed;
  return { ...collapsed, [sel]: false };
}

// The group card's arrow (prototype DOWN / UP), drawn in the theme's ink.
function GroupChevron({ dir, color }) {
  return (
    <Svg width={16} height={10} viewBox="0 0 16 10">
      <Path d={dir === 'up' ? 'M2 8l6-6 6 6' : 'M2 2l6 6 6-6'} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

// A-127: "Novidades do DoseTrace" shows ON only when the account said yes AND this phone can receive
// notifications (permission granted). Display only: the account is never rewritten here.
async function versionNewsShown(meta) {
  if (!meta || meta.version_news !== true) return false;
  try { return (await notificationsGranted()) === true; } catch { return false; }
}

// A-169: the profile card before its user and plan are known — the A-135 placeholder (the real card
// in its real colour, quiet c.well bars where the avatar, name, email and plan will be, the same slow
// pulse; no text). Screen readers hear "loading" once. Its own component (review 2026-10-26): the
// pulse runs only while the skeleton is shown and stops when it unmounts — Settings is a tab that
// stays mounted all session.
function ProfileCardSkeleton({ s, colors, label }) {
  const pulse = usePulse();
  return (
    <View style={s.profileCard} accessible accessibilityRole="progressbar" accessibilityState={{ busy: true }} accessibilityLabel={label}>
      <Animated.View style={[s.profileSkel, pulse]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Dot size={56} color={colors.well} />
        <View style={s.profileInfo}>
          <Bar w="62%" h={16} lh={27} color={colors.well} style={s.profileSkelName} />
          <Bar w="78%" h={10} lh={18} color={colors.well} style={s.profileSkelEmail} />
          <View style={[s.profileSkelBadge, { backgroundColor: colors.well }]} />
        </View>
      </Animated.View>
    </View>
  );
}

export default function SettingsScreen({ navigation }) {
  const { language, setLanguage, timeFormat, setTimeFormat, t, LANGUAGES } = useLanguage();
  const { colors, mode, setMode } = useTheme();
  const titleFit = useTitleFit(t('settings_title')); // AS-22: the title goes under the corner when a word cannot fit
  const base = useMemo(() => makeStyles(colors), [colors]);
  // AS-22: stacked, the title keeps its own height (its flex: 1 would collapse it to 0 in a column).
  const s = useMemo(() => (titleFit.stacked ? { ...base, headerTitle: titleFit.cap([base.headerTitle, TITLE_STACKED]) } : base), [base, titleFit.stacked, titleFit.scale]); // eslint-disable-line react-hooks/exhaustive-deps
  // A-169: the profile card's first frame comes from the session the auth client already holds and
  // the shared Premium state (lib/profileCardFirst) — never "??" / "—" while getCachedUser() answers;
  // with either unknown, the A-135 skeleton until Settings' own reads settle.
  const [first] = useState(() => firstProfile(peekCachedUser(), getPremiumSnapshot()));
  const [user, setUser] = useState(first.user);
  const [cardReady, setCardReady] = useState(() => profileCardView({ loaded: false, user: first.user, premiumKnown: first.premiumKnown }) === 'card');
  const [showLanguagePicker, setShowLanguagePicker] = useState(false);
  const [doseReminders, setDoseReminders] = useState(true);
  const [checkinReminders, setCheckinReminders] = useState(true);
  const [foodReminders, setFoodReminders] = useState(true);
  const [foodMeals, setFoodMeals] = useState(null); // MR-4: the meal times choice (lib/mealReminders), shown under the switch
  const [notifNames, setNotifNames] = useState(true); // lock-screen privacy: compound names in notifications
  const [vialAlerts, setVialAlerts] = useState(true);
  const [silentMode, setSilentMode] = useState(false);
  const [versionNews, setVersionNews] = useState(false); // A-127 UN-5: off unless the person said yes
  const [persistentReminders, setPersistentReminders] = useState(false);
  const [showDisclaimer, setShowDisclaimer] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [showTerms, setShowTerms] = useState(false);
  const [premium, setPremium] = useState(first.premium);
  // A-164: a grant/revoke made elsewhere updates the badge and the upgrade card while open.
  usePremiumUpdates(setPremium);
  // DV-112 (AD-101): the subscription's plan and state from the store (null = not known: no line).
  const [subStatus, setSubStatus] = useState(null);
  // Decision 209: the referral row's subtitle (the applied code or "Nenhum"), read on every visit
  // (the code may have changed on its screen, the entry offer or the paywall).
  const [refRec, setRefRec] = useState(null);
  useFocusEffect(useCallback(() => {
    let live = true;
    loadReferralCode().then((rec) => { if (live) setRefRec(rec || null); }).catch(() => {});
    return () => { live = false; };
  }, []));
  const [restoring, setRestoring] = useState(false);
  const restoringRef = useRef(false);
  useEffect(() => {
    if (!premium) { setSubStatus(null); return undefined; }
    let live = true;
    getSubscriptionStatus().then((st) => { if (live) setSubStatus(st); }).catch(() => {});
    return () => { live = false; };
  }, [premium]);
  // Which store bills the Premium (undefined = not answered yet), for the delete sheet (3 C).
  const [billingStore, setBillingStore] = useState(undefined);
  const billingLoad = useRef(null);
  const deleteOpening = useRef(false);
  const [analyticsEnabled, setAnalyticsEnabled] = useState(true);
  const analyticsSaved = useRef(true); // DV-008: the value the account holds (a failed tap reverts to it)
  // DV-007 = A: the "AI use" switch shows this account's AI consent (on this phone, per account).
  const [aiUseOn, setAiUseOn] = useState(false);
  const [aiUse] = useState(createAIUseSwitch);
  const savingProfile = useRef(false); // DV-008: Edit profile Save in flight (a double tap sends one save)
  // Founder 2026-11-24 (B): the line after an Edit profile save kept on this phone (the app's toast, as DV-114's).
  const [savedOfflineToast, setSavedOfflineToast] = useState(null);
  const savedOfflineTimer = useRef(null);
  useEffect(() => () => { if (savedOfflineTimer.current) clearTimeout(savedOfflineTimer.current); }, []);
  const [exporting, setExporting] = useState(false);
  const [showEditProfile, setShowEditProfile] = useState(false);
  // A-169 review: Edit profile open, for fetchUser (a ref: read in the same tick it is set), and the
  // first profile read finished (Edit profile opens after it, openEditProfile).
  const editProfileOpen = useRef(false);
  const [profileLoaded] = useState(deferred);
  // Profile fields
  const [displayName, setDisplayName] = useState(first.displayName);
  // AR-17/AR-18: the optional full name (reports only) and the value it was loaded with — Save sends it only
  // when the person changed it (lib/profileName reportNameFields), so it is never cleared by mistake.
  const [reportName, setReportName] = useState('');
  const loadedReportName = useRef('');
  // AR-17b: an empty nickname follows the full name typed (first name) until she edits it herself.
  const nicknameFollowsRef = useRef(false);
  // While the nickname holds what the auto-fill wrote, "Preenchido com o seu primeiro nome…" replaces its hint.
  const [nicknameAuto, setNicknameAuto] = useState(false);
  function onFullNameChange(v) {
    setReportName(v);
    setDisplayName((nick) => nicknameAfterFullName({ following: nicknameFollowsRef.current, nickname: nick, fullName: v }));
    setNicknameAuto(nicknameFollowsRef.current && !!firstNameOf(v));
  }
  function onNicknameChange(v) {
    nicknameFollowsRef.current = false; // she wrote or erased it: never follow again in this edit
    setNicknameAuto(false);
    setDisplayName(v);
  }
  const [gender, setGender] = useState('');
  const [birthMonth, setBirthMonth] = useState(null);
  const [birthYear, setBirthYear] = useState(null);
  const [birthYearText, setBirthYearText] = useState('');
  const [country, setCountry] = useState('');
  const [primaryGoals, setPrimaryGoals] = useState(first.primaryGoals);
  const [trackingTypes, setTrackingTypes] = useState([]); // DV-113: "What you use" (tracking_types)
  const [activityLevel, setActivityLevel] = useState('');
  const [hasProvider, setHasProvider] = useState('');
  const [showCountryPicker, setShowCountryPicker] = useState(false);
  // Android (edge to edge, the page sheet is never resized; build 54): Edit profile scrolls the
  // focused field just above the keyboard, and the country list's end can scroll above it.
  const profileLift = useKeyboardLift(null, Platform.OS === 'android' && showEditProfile);
  // iPhone: the field lift stays off (the sheet is a page sheet), but the full-width Save at the bottom still
  // needs the keyboard's height to sit above it (ergonomia-polegar block 5).
  const profileKbIos = useKeyboardLift(null, Platform.OS !== 'android' && showEditProfile);
  const profileKbHeight = Platform.OS === 'android' ? profileLift.kbHeight : profileKbIos.kbHeight;
  const profileFooterLift = Platform.OS === 'android' ? profileLift.footerLift : profileKbIos.footerLift;
  const insets = useSafeAreaInsets();
  const countryLift = useKeyboardLift(null, Platform.OS === 'android' && showCountryPicker);
  const profileNameRef = useRef(null);
  const profileYearRef = useRef(null);
  const profileFullNameRef = useRef(null); // AR-17
  const [countrySearch, setCountrySearch] = useState('');
  // DoseTrace sheets instead of native alerts (decisions: "DoseTrace sheets replace native iOS
  // alerts everywhere"). `sheet` sits on the screen; `editSheet` is presented from inside the
  // Edit profile sheet (a popup opened from a popup is rendered inside it, M1).
  const [sheet, setSheet] = useState(null);
  const [editSheet, setEditSheet] = useState(null);
  // The adherence report preview (Settings part 3): the exact text before the share sheet.
  const [reportPreview, setReportPreview] = useState(null);
  // A-181 option B: above the paper (never in the report), "This phone hasn't synced since {date}" +
  // Sync now, while the A-177 rule holds doses back. { sinceMs } or null; reportSyncing: Sync now runs.
  const [reportUnsync, setReportUnsync] = useState(null);
  const [reportSyncing, setReportSyncing] = useState(false);
  // Code review #6: Sync now rebuilds the report only while its page is still open.
  const reportOpenRef = useRef(false);
  reportOpenRef.current = !!reportPreview;
  const lastReport = useRef('');
  if (reportPreview) lastReport.current = reportPreview;
  const reportShown = reportPreview || lastReport.current;
  const pendingShare = useRef(null);
  // AR-15/AR-19: the open report's A4 page and the name it was made with (Sync now rebuilds with it).
  const reportHtmlRef = useRef('');
  const reportNameRef = useRef(null);
  const [makingPdf, setMakingPdf] = useState(false);
  const tornDown = useRef(false);
  const notice = (title, body, icon) => setSheet({ icon, title, body, buttons: [{ label: t('ok'), kind: 'primary' }] });
  // DV-233: the warning triangle and a title that says what happened (lib/errorSheet kinds).
  const errorSheet = (body, kind) => notice(errorTitle(t, kind), body, ERROR_ICON);
  // After the server deleted the account, the phone is cleared and signed out exactly once,
  // however the Apple note is closed (Done, the scrim or Android back), as on the 18+ sheet.
  const runTeardown = () => {
    // Already running (the Apple note closed twice): that run settles it; never leave a locked sheet.
    if (tornDown.current) { setSheet(unlockSheet); return; }
    tornDown.current = true;
    // The phone could not sign out (no SIGNED_OUT ran): say so with the sign-out failure sheet, and
    // re-arm so Delete again tears down again (Gate B of 5cb065f, 1: the locked sheet had no exit).
    // The progress sheet (1 B) stays up during the teardown; a locked sheet never stays behind.
    const failed = () => { tornDown.current = false; showSignOutFailed(); };
    finishAccountDeletion().then((r) => { if (r && r.failed) failed(); else setSheet(unlockSheet); }).catch(failed);
  };
  const closeSheet = () => {
    const closing = sheet;
    setSheet(null);
    if (closing && closing.teardown) runTeardown();
  };
  // Collapsible Settings sections (remembered). All start collapsed — the user
  // opens only what they need, so the screen stays clean.
  const ALL_COLLAPSED = { account: true, notifications: true, insulin: true, privacy: true, support: true };
  const [collapsed, setCollapsed] = useState(ALL_COLLAPSED);

  useEffect(() => {
    AsyncStorage.getItem('dosetrace_settings_collapsed')
      .then(v => { if (v) { try { setCollapsed({ ...ALL_COLLAPSED, ...JSON.parse(v) }); } catch {} } })
      .catch(() => {});
  }, []);

  function toggleSection(key) {
    setCollapsed(prev => {
      const next = { ...prev, [key]: !prev[key] };
      AsyncStorage.setItem('dosetrace_settings_collapsed', JSON.stringify(next)).catch(() => {});
      return next;
    });
  }

  // S-26 book layout: two pages on a wide window (BK-1), today's one column otherwise (BK-2).
  // The open group is kept per tab while the app is open (BK-8); Preferences (the first
  // group) by default.
  const book = useBook();
  const { sel, explicit, select } = useBookSelection('Settings', 'account');
  const wasBook = useRef(book);
  const phoneScrollRef = useRef(null);
  const headerY = useRef({});
  const foldTarget = useRef(null);

  // BK-10, folding: the group the user had open on the right page opens in the list (the
  // other remembered sections keep their state) and the list scrolls to it.
  useEffect(() => {
    if (wasBook.current && !book) {
      const target = sel;
      setCollapsed(prev => {
        const next = foldCollapsed(prev, { sel: target, explicit });
        if (next !== prev) AsyncStorage.setItem('dosetrace_settings_collapsed', JSON.stringify(next)).catch(() => {});
        return next;
      });
      if (explicit) {
        foldTarget.current = target;
        requestAnimationFrame(() => { if (foldTarget.current === target) scrollToSection(target); });
      }
    } else if (!wasBook.current && book) {
      headerY.current = {}; // the one-column list is gone; its positions are stale
      foldTarget.current = null;
    }
    wasBook.current = book;
  }, [book]); // eslint-disable-line react-hooks/exhaustive-deps

  function scrollToSection(key) {
    // Found 2026-11-04 (app search): the header's own y is relative to its card (0), so the fold
    // scrolled to the top; the card's place in the list is the cards' block + the card.
    const abs = landY.current.cards != null && landY.current[key] != null ? landY.current.cards + landY.current[key] : null;
    const y = abs != null ? abs : headerY.current[key];
    if (y == null || !phoneScrollRef.current) return;
    phoneScrollRef.current.scrollTo({ y: Math.max(0, y - 8), animated: false });
    foldTarget.current = null;
  }

  // App search landings (AS-8, AS-10): a group opens with the row in view (the book selects it on the
  // right page), the language window, Editar perfil, the plans, a legal text, or Sair / Excluir conta
  // scrolled into view and highlighted for a moment. Only opens and scrolls: nothing is changed, sent
  // or signed out, and no confirmation opens.
  const route = useRoute();
  const landY = useRef({});
  const bookLeftRef = useRef(null);
  // Founder 2026-12-12: the Ajustes tab tapped again returns to its start (the Fold's right page goes back
  // to its first group), then scrolls to the top (lib/tabReset). Its sheets are windows over the bar.
  useTabReset('Settings', {
    isAtStart: () => !book || !explicit,
    toStart: () => clearSelection('Settings'),
    scrollTop: () => { if (phoneScrollRef.current) phoneScrollRef.current.scrollTo({ y: 0, animated: true }); if (bookLeftRef.current) bookLeftRef.current.scrollTo({ y: 0, animated: true }); if (bookRightRef.current) bookRightRef.current.scrollTo({ y: 0, animated: true }); },
  });
  const [glow, setGlow] = useState(null);
  useEffect(() => {
    if (!glow) return undefined;
    const id = setTimeout(() => setGlow(null), 2500);
    return () => clearTimeout(id);
  }, [glow]);
  const scrollToY = (y, ref) => { if (y != null && ref.current) ref.current.scrollTo({ y: Math.max(0, y - 8), animated: true }); };
  // Where each group card sits in the phone list (the cards' block + the card), for the search's
  // landings and the fold's scroll: a header's own onLayout is relative to its card (always 0).
  const onCardLayout = (key) => (e) => { landY.current[key] = e.nativeEvent.layout.y; };
  // The Language row and the app search's "Idioma" open the same window.
  function openLanguagePicker() { setShowLanguagePicker(true); }
  // Where a row sits inside its group (its card on the phone, the group block on the Fold's right
  // page), so a result lands on the row itself (AS-8), not only on the group.
  const rowY = useRef({});
  const onRowLayout = (key) => (e) => { rowY.current[key] = e.nativeEvent.layout.y; if (rowLand.current && rowLand.current.row === key) landOnRow(); };
  const rowLand = useRef(null); // { group, row } waiting for its layout
  const bookRightRef = useRef(null);
  // The right page's group block is the first thing in its scroll, so its rows sit at their own y.
  const bookGroupY = useRef(0);
  function landOnRow() {
    const want = rowLand.current;
    if (!want) return;
    const ry = want.row ? rowY.current[want.row] : 0;
    if (want.row && ry == null) return;
    if (book) {
      if (bookGroupY.current == null) return;
      rowLand.current = null;
      scrollToY(bookGroupY.current + ry, bookRightRef);
      return;
    }
    if (landY.current.cards == null || landY.current[want.group] == null) return;
    rowLand.current = null;
    scrollToY(landY.current.cards + landY.current[want.group] + ry, phoneScrollRef);
  }
  function openGroupFor(key, row = null) {
    rowY.current = {};
    rowLand.current = { group: key, row };
    if (book) select(key);
    else setCollapsed((prev) => (prev[key] === false ? prev : { ...prev, [key]: false }));
    requestAnimationFrame(landOnRow);
  }
  useEffect(() => {
    const sp = route && route.params ? route.params.search : null;
    if (!sp || !sp.target) return;
    navigation.setParams({ search: undefined });
    switch (sp.target) {
      case 'row': if (sp.group) openGroupFor(sp.group, sp.row || null); break;
      case 'language': openGroupFor('account'); openLanguagePicker(); break;
      case 'legal':
        openGroupFor('privacy');
        if (sp.doc === 'privacy') setShowPrivacy(true);
        else if (sp.doc === 'terms') setShowTerms(true);
        else if (sp.doc === 'disclaimer') setShowDisclaimer(true);
        break;
      case 'profile': openEditProfileWith(sp.values || null); break;
      case 'premium': navigation.navigate('Paywall', { source: 'settings' }); break;
      case 'signout':
      case 'delete':
        setGlow(sp.target);
        requestAnimationFrame(() => scrollToY(landY.current.actions, book ? bookLeftRef : phoneScrollRef));
        break;
      default: break;
    }
  }, [route && route.params ? route.params.search : null]); // eslint-disable-line react-hooks/exhaustive-deps

  function onSectionHeaderLayout(key, e) {
    headerY.current[key] = e.nativeEvent.layout.y;
    if (foldTarget.current === key) scrollToSection(key);
  }

  // RC-1: how many readable phone settings block reminders (lib/reminderHealth).
  const [reminderBlocks, setReminderBlocks] = useState(0);
  // A-112 SP-1: Android's "Make sure your reminders arrive" row state (block / N of M ready / all set).
  const [setupRow, setSetupRow] = useState(null);
  // A-163 TM-17: "Team messages" under Support only after the account received a message.
  const teamList = useTeamMessages(user && user.id);
  // The diary's own rule: an account with an active insulin (re-read each time Ajustes comes into view).
  const [hasInsulin, setHasInsulin] = useState(false);
  useFocusEffect(useCallback(() => {
    let alive = true;
    getCachedUser().then((u) => {
      if (!alive || !u) return;
      try { setHasInsulin(hasActiveInsulin(getActiveProtocols(u.id) || [])); } catch { setHasInsulin(false); }
    }).catch(() => {});
    return () => { alive = false; };
  }, []));
  const groups = hasInsulin ? settingsGroupsWithInsulin() : SETTINGS_GROUPS;
  const teamRow = settingsRow({ list: teamList, pending: {} });
  const groupSum = (g) => t(g.key === 'support' && teamRow ? 'settings_sum_support_msgs' : g.sumKey);
  useFocusEffect(
    useCallback(() => {
      fetchUser();
      teamMessages().refresh().catch(() => {}); // A-163: the row follows the server list
      readReminderHealth().then((h) => {
        setReminderBlocks(blockingCount(reminderChecks(h), scheduleState(h)));
        setSetupRow({ ...setupRowState(h), nextAtMs: h.next ? h.next.atMs : null });
      }).catch(() => {});
    }, [])
  );
  function setupRowSub() {
    if (!setupRow) return '';
    if (setupRow.kind === 'block') return t('settings_rc_sub_block');
    if (setupRow.kind === 'warn' && setupRow.ready === setupRow.total && setupRow.staleDays) return t('today_alert_stale_title').replace('{n}', String(setupRow.staleDays));
    if (setupRow.kind === 'warn') return t(pluralKey('rc_setup_progress', setupRow.ready, language)).replace('{n}', String(setupRow.ready)).replace('{total}', String(setupRow.total));
    if (!setupRow.nextAtMs) return t('settings_setup_all');
    const d = new Date(setupRow.nextAtMs);
    return t('settings_setup_all_next').replace('{when}', `${formatDate(d, language, 'weekdayDayMonth')}, ${formatTime(d.toTimeString().slice(0, 5), language, timeFormat)}`);
  }

  async function fetchUser() {
    // Asked first, so a fast tap on Delete account rarely waits (resolveBillingStore).
    const bl = getBillingStore();
    billingLoad.current = bl;
    bl.then(setBillingStore, () => setBillingStore(null));
    // DV-112: the plan's state again on every visit (a cancel made in the store shows on return).
    getSubscriptionStatus().then(setSubStatus).catch(() => {});
    const userRead = getCachedUser();
    // Real subscription status once the user is read (non-throwing; defaults to false on failure)
    const premiumRead = userRead.then(() => hasPremium().then(setPremium).catch(() => setPremium(false)));
    // A-169: the card is the real card once the user and its plan are read. The A-120 cap counts
    // from the start of the read, and a read that throws settles it at once (review 2026-10-26): a
    // hung or failed getCachedUser() never keeps the untappable skeleton. The profile fields below
    // are set in the same tick as the user.
    whenAllSettled([premiumRead]).then(() => setCardReady(true));
    try {
      await loadUser(await userRead);
    } finally {
      profileLoaded.resolve(); // Edit profile may open (openEditProfile)
    }
  }

  // fetchUser's second half: the read user into the screen.
  async function loadUser(user) {
    setUser(user);
    aiUse.load(aiUseDeps()); // per account: signed out or another account → OFF
    if (user) {
      noteAnalyticsChoice(user.id, user.user_metadata?.analytics_opt_in !== false); // the background check (lib/analytics)
      setAnalyticsEnabled(user.user_metadata?.analytics_opt_in !== false);
      analyticsSaved.current = user.user_metadata?.analytics_opt_in !== false;
      setDoseReminders(user.user_metadata?.dose_reminders !== false);
      setCheckinReminders(user.user_metadata?.checkin_reminders !== false);
      setFoodReminders(user.user_metadata?.food_reminders !== false);
      setNotifNames(user.user_metadata?.notif_show_names !== false);
      setVialAlerts(user.user_metadata?.vial_alerts !== false);
      setSilentMode(user.user_metadata?.silent_mode === true);
      versionNewsShown(user.user_metadata).then(setVersionNews).catch(() => setVersionNews(false)); // A-127: display only
      setPersistentReminders(user.user_metadata?.persistent_reminders === true);
      // Load profile. The ONE activity answer (m14): the profile's level, or a later choice made in
      // the calculator — the same level Journey shows. Old 4-level values map to 5 (never lost).
      // Read first (the one await), then every field in one step — and never while Edit profile is
      // open: what the user typed there stays until Save or Cancel (A-169 review 2026-10-26).
      // DV-114 Gate B 2: the profile with an 18+ / profile answer still kept on this phone laid over it.
      const pm = profileMeta(user) || {};
      const activity = activitySourceKey(pm, await getCalcInputs().catch(() => null));
      if (editProfileOpen.current) return;
      // The two names through lib/profileName only (feat/profile-synced moves their storage underneath).
      const named = profileUser(user);
      setDisplayName(getNickname(named));
      nicknameFollowsRef.current = nicknameFollows(getNickname(named)); // an existing nickname is never rewritten
      setNicknameAuto(false);
      loadedReportName.current = getReportName(named);
      setReportName(loadedReportName.current);
      setGender(pm.gender || '');
      setBirthMonth(birthMonthIndex(pm.birth_month)); // stored 1-based → 0-11; an old 0 = January
      // Founder 2026-10-31: an old 0-based January is rewritten as 1 (merge write, outside the auth callback).
      if (String(user.user_metadata?.birth_month) === '0') supabase.auth.updateUser({ data: { birth_month: 1 } }).catch(() => {});
      setBirthYear(pm.birth_year ?? null);
      setBirthYearText(pm.birth_year != null ? String(pm.birth_year) : '');
      setCountry(pm.country || '');
      const pg = pm.primary_goal || '';
      setPrimaryGoals(pg ? pg.split(',').filter(Boolean) : []);
      setTrackingTypes(Array.isArray(pm.tracking_types) ? pm.tracking_types : []);
      setActivityLevel(activity);
      setHasProvider(pm.has_provider || '');
    }
  }

  // A-169 review (2026-10-26): the card is tappable on its first frame, so Edit profile opens once
  // Settings has read the profile (a few ms; at most the A-120 cap) — the read never lands over
  // what the user types. Every open and close goes through setEditProfileOpen, which keeps the
  // ref fetchUser reads in step at once (Cancel / Save close it, then fetchUser reloads).
  function setEditProfileOpen(v) {
    editProfileOpen.current = !!v;
    setShowEditProfile(!!v);
  }
  function openEditProfile() {
    whenAllSettled([profileLoaded.p]).then(() => setEditProfileOpen(true));
  }
  // Gate B 2026-11-24 (docs/specs/profile-synced.md PS-26): the app's notice after the account refused an
  // edit kept on this phone reopens Edit profile filled with what was typed (values: the kept keys), set
  // before it opens so the profile read never lands over them. No values → opens as usual (the search).
  function openEditProfileWith(values) {
    return whenAllSettled([profileLoaded.p]).then(() => {
      if (values && typeof values === 'object') fillProfileForm(values);
      setEditProfileOpen(true);
    });
  }
  // Only the keys given (the rest stays as Settings read it); the same conversions as the profile read.
  function fillProfileForm(v) {
    // AR-18: the names only through lib/profileName (the full name too, when it was among the kept keys).
    if ('display_name' in v) setDisplayName(getNickname(v));
    if (REPORT_NAME_KEY in v) setReportName(getReportName(v));
    if ('gender' in v) setGender(v.gender || '');
    if ('birth_month' in v) setBirthMonth(birthMonthIndex(v.birth_month));
    if ('birth_year' in v) {
      setBirthYear(v.birth_year ?? null);
      setBirthYearText(v.birth_year != null ? String(v.birth_year) : '');
    }
    if ('country' in v) setCountry(v.country || '');
    if ('primary_goal' in v) { const pg = v.primary_goal || ''; setPrimaryGoals(pg ? pg.split(',').filter(Boolean) : []); }
    if ('tracking_types' in v) setTrackingTypes(Array.isArray(v.tracking_types) ? v.tracking_types : []);
    if ('activity_level' in v) setActivityLevel(normalizeActivityLevel(v.activity_level));
    if ('has_provider' in v) setHasProvider(v.has_provider || '');
  }

  // DV-007 = A (lib/aiUseSwitch): OFF withdraws at once; ON asks with the AI features' own sheet.
  function aiUseDeps() {
    return {
      t,
      has: hasAIConsent,
      grant: grantAIConsent,
      revoke: revokeAIConsent,
      setOn: setAiUseOn,
      showSheet: setSheet,
      openPrivacy: () => Linking.openURL(AI_PRIVACY_URL).catch(() => {}),
    };
  }

  function toggleAIUse(val) {
    aiUse.toggle(val, aiUseDeps());
  }

  async function toggleNotificationPref(key, val, setter) {
    setter(val);
    // The preference lives in the account, so a failed save (e.g. offline) must
    // not LOOK saved: revert the switch and say so, instead of silently
    // re-scheduling from the old value (journey-review F3).
    let error = null;
    try { ({ error } = await supabase.auth.updateUser({ data: { [key]: val } })); } catch (e) { error = e; }
    if (error) {
      setter(!val);
      errorSheet(friendlyError(error, t, 'error_save_failed'), 'save');
      return;
    }
    // Re-sync all notifications to respect the new preference
    syncAllNotifications().catch(() => {});
  }

  // A-127 UN-5 / UN-6: "Novidades do DoseTrace" — the one place the yes / no lives after the
  // invitation. Saved like the other switches (a failed save reverts and says so); a yes registers
  // this phone for the push; the answer ends the invitation's question on this phone.
  async function toggleVersionNews(val) {
    // ON needs the notification permission: the system dialog only while it is undetermined (AD-88);
    // denied or not granted → the switch stays off and nothing is saved or registered.
    if (val) {
      try { await askNotificationPermission(); } catch { /* read below */ }
      let granted = false;
      try { granted = await notificationsGranted(); } catch { granted = false; }
      if (!granted) { setVersionNews(false); return; }
    }
    setVersionNews(val);
    let error = null;
    try { ({ error } = await supabase.auth.updateUser({ data: { version_news: val } })); } catch (e) { error = e; }
    if (error) {
      setVersionNews(!val);
      errorSheet(friendlyError(error, t, 'error_save_failed'), 'save');
      return;
    }
    updateFlow().noteSettingsAnswer(user && user.id, val).catch(() => {});
    if (val) registerPushToken().catch(() => {});
  }

  async function toggleAnalytics(val) {
    setAnalyticsEnabled(val);
    // Council regulatory review (1.3.1): switching off clears the background queue and remembers
    // the opt-out on this phone at once, started before the save and finished before this returns
    // (a refused save keeps the intent: nothing waiting is sent; the next foreground event reads
    // the account's own choice again).
    const stopQueue = !val ? Promise.all([clearAnalyticsQueue(), noteAnalyticsChoice(user && user.id, false)]).catch(() => {}) : null;
    // DV-008 / DL-56: a refused save (offline) must not LOOK saved: revert to what the account
    // holds (not !val: two quick failing taps would end on a value never stored) and say so.
    // Only its own key is written (merge).
    let error = null;
    try { ({ error } = await supabase.auth.updateUser({ data: { analytics_opt_in: val } })); } catch (e) { error = e; }
    if (error) {
      setAnalyticsEnabled(analyticsSaved.current);
      errorSheet(friendlyError(error, t, 'error_save_failed'), 'save');
    } else {
      analyticsSaved.current = val;
      if (val) await noteAnalyticsChoice(user && user.id, true);
    }
    if (stopQueue) await stopQueue;
  }

  // "Saved on this phone. It will be sent to your account when you're back online." for 4 s (DV-114's toast time).
  function showSavedOffline() {
    if (savedOfflineTimer.current) clearTimeout(savedOfflineTimer.current);
    setSavedOfflineToast(t('profile_saved_offline'));
    savedOfflineTimer.current = setTimeout(() => setSavedOfflineToast(null), 4000);
  }

  async function saveProfile() {
    // The profile gate is hard-ON for everyone (lib/supabase.js PROFILE_GATE_SINCE),
    // so saving an incomplete profile would re-gate the user out of the app on the
    // next launch. Block the save and name the gaps instead of writing nulls.
    const missing = [];
    if (!displayName.trim()) missing.push(t('profile_nickname'));
    if (birthMonth == null) missing.push(t('profile_birth_month'));
    if (birthYear == null) missing.push(t('profile_birth_year'));
    if (!gender) missing.push(t('profile_sex'));
    if (!country.trim()) missing.push(t('profile_country'));
    if (trackingTypes.length === 0) missing.push(t('profile_sec_tracking'));
    if (primaryGoals.length === 0) missing.push(t('profile_goal'));
    if (!activityLevel) missing.push(t('profile_activity'));
    if (!hasProvider) missing.push(t('profile_provider'));
    if (missing.length > 0) {
      setEditSheet({ icon: 'warning', title: t('profile_required_legend').replace(/^\*\s*/, ''), body: missing.join('\n'), buttons: [{ label: t('ok'), kind: 'primary' }] });
      return;
    }
    if (savingProfile.current) return; // a double tap on Save sends one save
    savingProfile.current = true;
    try {
      // Founder 2026-11-24 (B): without internet the save is kept on this phone (lib/profile saveProfileEdit,
      // the synced profile table), shown at once and sent when the internet is back; Edit profile closes
      // and the line says so. A refusal that is not a connection problem (A-119 DT001, any 4xx) is still a
      // failure (DV-008 / DL-56): Edit profile stays open with the typed values and the error sheet shows.
      const profileData = {
          // The nickname, and the full name only when changed (merge write; lib/profileName).
          ...nicknameFields(displayName),
          ...reportNameFields(reportName, loadedReportName.current),
          gender: gender || null,
          birth_month: birthMonth != null ? birthMonth + 1 : null, // store 1-based (matches onboarding)
          birth_year: birthYear,
          country: country.trim() || null,
          // DV-113: what you use, as onboarding stores it (merged into user_metadata with the rest).
          tracking_types: trackingTypes.slice(),
          primary_goal: primaryGoals.length > 0 ? primaryGoals.join(',') : null,
          activity_level: activityLevel || null,
          activity_scale: 5, // the 5-level scale (Gate B)
          // A changed answer is the user's latest choice (m14): stamped, so the calculator shows it.
          ...(activityLevel !== normalizeActivityLevel(user?.user_metadata?.activity_level) ? { activity_set_at: new Date().toISOString() } : {}),
          // An old 4-level value rewritten as its new level is kept (never lose user data).
          ...legacyActivity(user?.user_metadata?.activity_level, activityLevel),
          has_provider: hasProvider || null,
      };
      // Gate B re-review: a kept 18+ / profile answer goes first, so this newer save always lands last.
      await flushPendingGate(); // never throws (offline → kept for later)
      // One merge write of the edit kept on this phone (if any) + this save, through the one wrapper.
      const res = await saveProfileEdit(user, profileData, { updateUser: (data) => supabase.auth.updateUser({ data }), knownOffline: isOnlineNow() === false });
      if (!res || res.status === 'failed') throw (res && res.error) || new Error('not saved');
      await forgetKeptKeys(user && user.id, Object.keys(profileData)).catch(() => {}); // DV-114 Gate B 2: newer than a kept answer, before the reload
      setShowCountryPicker(false);
      setEditProfileOpen(false);
      fetchUser();
      if (res.status === 'kept') showSavedOffline();
    } catch (e) {
      setEditSheet(errorSheetConfig(t, 'save', friendlyError(e, t, 'error_save_failed'))); // DV-233
    } finally {
      savingProfile.current = false;
    }
  }

  async function handleExportData() {
    if (!user) return;
    setExporting(true);
    try {
      // The one export (lib/accountActions), shared with the 18+ confirmation sheet.
      const r = await exportMyData(user, t('settings_export_title'));
      if (r.saved) notice(t('settings_export_title'), t('settings_export_done'), 'check');
    } catch (e) {
      errorSheet(t('settings_export_error'), 'file');
    }
    setExporting(false);
  }

  // docs/specs/adherence-report.md (picture relatorio-adesao.html, founder 2026-11-24): the report goes to a
  // third person, so it never carries the nickname or the e-mail — only the full name (lib/profileName). With
  // no full name, the sheet first (AR-19): add it (saved to the profile, then the report) or make it without.
  async function handleAdherenceReport() {
    if (!user) return;
    if ((getHistoryProtocols(user.id) || []).length === 0) { notice(t('settings_report_title'), t('settings_report_empty')); return; }
    const fullName = getReportName(user);
    if (fullName) { await makeAdherenceReport(fullName); return; }
    setSheet(reportNameSheet({
      t,
      show: setSheet,
      onGenerate: (name) => { makeAdherenceReport(name); },
      onSave: async (name) => { const r = await saveReportName(name, { saveEdit: (data) => saveProfileFields(user, data) }); if (r.ok) fetchUser(); return r; },
    }));
  }

  // The report itself (reportName: the full name, or null for no name line). Sync now rebuilds it with the
  // same name (reportNameRef), never asking again.
  async function makeAdherenceReport(reportName) {
    if (!user) return;
    reportNameRef.current = reportName || null;
    setExporting(true);
    try {
      const now = new Date();
      // DV-033 (DL-02): the report's 30 days are the month ring's window (local midnight 29 days back → now).
      const thirtyDaysAgo = new Date(monthStart(now.getTime()));

      // Missed rows first (the same scan Today and the Dose log run), so the report counts
      // every scheduled dose of the period. Best-effort: the rows already written still count.
      // A-123: after the first sync only, waiting at most REPORT_SCAN_WAIT_MS.
      try { await scanMissedDoses({ maxWaitMs: REPORT_SCAN_WAIT_MS }); } catch (e) { /* best effort */ }
      const logs = getLogsSince(user.id, thirtyDaysAgo.toISOString()) || [];
      // Active protocols and the ended ones with records in the window (A-83: ending never
      // removes doses from the report; lib/protocolEnd reportProtocols).
      // DV-033: and every ended one with a scheduled dose in the window (the ring counts it too).
      const history = getHistoryProtocols(user.id) || [];
      const protocols = reportableProtocols(history, logs, thirtyDaysAgo.getTime(), now.getTime(), slotCounts(history, logs, thirtyDaysAgo.getTime(), now.getTime()));
      const vials = getLocalVials(user.id) || [];
      // A-181 (founder 2026-10-26, option B): doses the A-177 rule still holds back are not counted as
      // missed yet — the report says so (asterisks, a line, the count per protocol), and every
      // gap of more than 14 days without a sync stays written while it falls in these 30 days.
      // Code review 2026-10-26: unsyncNotice, never "notice" (that name is this screen's sheet helper);
      // a gap only when the scan would have written a miss in it; no sync ever → the wording with no date.
      const unsync = await unsyncedState();
      const unsyncNotice = unsync.notice;
      const heldIn = unsyncNotice ? heldByProtocol(unsync.held, thirtyDaysAgo.getTime(), now.getTime()) : {};
      // One definition for every protocol and the overall figure (lib/adherenceReport, DV-033): Today's
      // 30-day ring — scheduled doses taken ÷ scheduled doses; a held-back dose leaves the due count (A-181).
      const stats = adherenceStats({ protocols, logs, sinceMs: thirtyDaysAgo.getTime(), nowMs: now.getTime(), held: heldIn });
      const gaps = await unrecordedGapsWithMisses(reportGaps(await readUnrecordedGaps(AsyncStorage, user.id, now.getTime()), thirtyDaysAgo.getTime(), now.getTime()));
      const unsyncSinceMs = unsyncNotice ? unsyncNotice.sinceMs : null;

      if (protocols.length === 0) {
        notice(t('settings_report_title'), t('settings_report_empty'));
        setExporting(false);
        return;
      }

      // DV-032 (DL-02): each protocol's streak is its card's — doses in a row over a year (lib/doseStreak);
      // A-30: doses logged in the app only. AR-10: with the day the run starts.
      const yearAgo = new Date(now.getTime() - STREAK_LOOKBACK_DAYS * 86400000);
      const streaks = reportStreakRuns(protocols, loggedOnly(getTakenLogsSince(user.id, yearAgo.toISOString()) || [], protocols), now);

      // The model the report is written from (lib/adherenceReportDoc): the same numbers as before.
      const model = {
        reportName: reportName || null,
        sinceMs: thirtyDaysAgo.getTime(),
        nowMs: now.getTime(),
        overall: stats.overall,
        protocols: protocols.map((p) => {
          const row = stats.perProtocol.find((r) => r.id === p.id);
          const run = streaks[p.id] || { count: 0, sinceMs: null };
          const vial = vials.find((v) => v.protocol_id === p.id);
          return {
            id: p.id,
            name: protocolDisplayName(p, t), // A-134: as on Today
            endedAtMs: isEnded(p) ? new Date(p.ended_at || p.updated_at).getTime() : null, // "· Encerrado em 20 de set."
            dose: `${p.dose ? decimalText(p.dose, language) : '—'} ${unitText(p.dose_unit || '', language)}`,
            frequency: protocolFrequencyText(p, t),
            due: row.due, counted: row.counted, taken: row.taken, skipped: row.skipped, missed: row.missed, adherence: row.adherence,
            unrecorded: heldIn[p.id] || 0,
            streak: run.count, streakSinceMs: run.sinceMs,
            vialRemaining: vial ? supplyState(vial, p).remaining : null, // DV-017: the one supply owner
          };
        }),
        unsync: unsyncNotice ? { never: !!unsyncNotice.never, sinceMs: unsyncSinceMs } : null,
        gaps,
      };
      // Per protocol, what she marked (Em jejum / Com refeição) and wrote on the logged taken doses of the same
      // 30 days (lib/doseObservation, DO-25), under the protocol's lines (AR-22; integration 2026-11-24).
      const observations = new Map(observationSummary({ logs, protocols, fromMs: thirtyDaysAgo.getTime(), toMs: now.getTime() + 1 }).map((s) => [s.protocolId, s]));
      const extraSections = (p) => reportObservationSections(observations.get(p.id), { t, language, timeFormat });
      // In the app language and clock, never the device locale (founder 2026-10-02).
      const { text: report, html } = buildAdherenceReport(model, { t, language, timeFormat, extraSections });
      reportHtmlRef.current = html;

      // Shown first, exactly as it will be sent (Settings part 3); Share opens the system sheet.
      setReportUnsync(unsyncNotice ? { sinceMs: unsyncSinceMs, never: unsyncNotice.never } : null);
      setReportPreview(report);
    } catch (e) {
      errorSheet(friendlyError(e, t), 'report');
    }
    setExporting(false);
  }

  // A-181: Sync now above the paper — a full pass, then the report is built again (its scan writes the
  // misses the pull now proves), with the same name.
  async function reportSyncNow() {
    if (reportSyncing) return;
    setReportSyncing(true);
    try { await forceSync(); } catch { /* the notice stays */ }
    if (reportOpenRef.current) await makeAdherenceReport(reportNameRef.current);
    setReportSyncing(false);
  }

  // AR-15: Share PDF (the main button) — the same report as an A4 page (HTML → expo-print, the path of
  // My Body's export), a fixed name in the cache folder (lib/exportFile: the next export and the wipes remove
  // it). The file is made while the page is open; the share sheet opens after it closed (as for the text).
  async function shareReportPdf() {
    if (reportSyncing || makingPdf) return;
    const html = reportHtmlRef.current;
    if (!html) return;
    // Confirm the native module exists BEFORE requiring expo-print (a build without it says so).
    if (!hasNativeModule('ExpoPrint')) { errorSheet(t('export_needs_build'), 'version'); return; }
    setMakingPdf(true);
    try {
      await removeExportFiles(FileSystem);
      const Print = require('expo-print');
      const res = await Print.printToFileAsync({ html: html, width: 595, height: 842 }); // A4 in points
      const uri = await moveIntoSharedFile(FileSystem, res.uri, ADHERENCE_PDF_NAME);
      pendingShare.current = { pdf: uri };
      setReportPreview(null);
      if (Platform.OS !== 'ios') setTimeout(runPendingShare, 0);
      else setTimeout(runPendingShare, 900); // fallback if onDismiss never comes
    } catch (e) {
      errorSheet(t('export_error'), 'file');
    }
    setMakingPdf(false);
  }

  // AR-16: Share as text (the second button). The system share sheet opens only after the preview page has
  // closed (iOS cannot present it over a page sheet). iOS reports the end through onDismiss; elsewhere a short timer.
  function shareReport() {
    pendingShare.current = reportPreview;
    setReportPreview(null);
    if (Platform.OS !== 'ios') setTimeout(runPendingShare, 0);
    else setTimeout(runPendingShare, 900); // fallback if onDismiss never comes
  }
  function runPendingShare() {
    const pending = pendingShare.current;
    pendingShare.current = null;
    if (!pending) return;
    if (typeof pending === 'object' && pending.pdf) {
      const Sharing = require('expo-sharing');
      Sharing.isAvailableAsync()
        .then((ok) => (ok ? Sharing.shareAsync(pending.pdf, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: t('settings_report_title') }) : null))
        .catch(() => {});
      return;
    }
    Share.share({ message: pending, title: t('settings_report_title') }).catch(() => {});
  }

  // Gate B F4: one sign-out at a time; the row shows a spinner while it runs.
  const [signingOut, setSigningOut] = useState(false);
  const signOutGuardRef = useRef(null);
  if (!signOutGuardRef.current) signOutGuardRef.current = createBusyGuard(setSigningOut);
  const signOutGuard = signOutGuardRef.current;

  // Gate B F1: the phone is still signed in (it could not complete the sign-out): say so.
  function showSignOutFailed() {
    setSheet({ icon: 'warning', title: t('settings_signout_failed_title'), body: t('settings_signout_failed_body'), buttons: [{ label: t('ok'), kind: 'primary' }] });
  }

  // The one deliberate sign-out (lib/settingsSignOut → accountActions): push first; if anything
  // is STILL not backed up, the one sheet (A-119 OD-9, lib/deviceCopy signOutSheet) says what really
  // happened, what and how many (records the server will never accept included), the last full
  // backup, and that signing in on the new phone is enough — "Sign out anyway" or stay. Never blocked.
  function startSignOut() {
    return runSignOut({
      signOut: (opts) => signOutIntended(opts),
      guard: signOutGuard,
      onFailed: showSignOutFailed,
      onBlocked: (r, anyway) => setSheet(signOutSheet({ t, language, timeFormat, offline: r.offline, summary: r.summary, lastBackup: r.lastBackup, onAnyway: anyway, onStay: () => {} })),
    });
  }

  async function handleSignOut() {
    if (signOutGuard.isBusy()) return;
    setSheet({
      title: t('settings_signout'),
      body: t('settings_signout_confirm_local'),
      buttons: [
        { label: t('cancel'), kind: 'secondary' },
        { label: t('settings_signout'), kind: 'danger', onPress: () => startSignOut() },
      ],
    });
  }

  async function handleDeleteAccount() {
    if (deleteOpening.current) return;
    deleteOpening.current = true;
    let store = null;
    try { store = await resolveBillingStore(billingStore, () => billingLoad.current || getBillingStore()); } finally { deleteOpening.current = false; }
    setSheet(deleteAccountSheet({ t, store, platform: Platform.OS,
      openUrl: (u) => Linking.openURL(u),
      // Second confirmation — this is irreversible. The sheet runs a button's action
      // after it has closed, so the second sheet opens on its own.
      onConfirm: () => setSheet({
        title: t('settings_delete_final_title'),
        body: t('settings_delete_final_msg'),
        buttons: [
          { label: t('cancel'), kind: 'secondary' },
          { label: t('settings_delete_final_confirm'), kind: 'danger', onPress: () => executeAccountDeletion() },
        ],
      }),
    }));
  }

  async function executeAccountDeletion() {
    setSheet(deletingAccountSheet(t)); // 1 B: right away, until the result replaces it
    try {
      // The one delete (lib/accountActions → delete-user: ALL of the user's data rows first,
      // then the auth account), shared with the 18+ confirmation sheet.
      const result = await requestAccountDeletion();
      if (result.noSession) { errorSheet(t('error_no_session'), 'session'); return; }
      if (result.syncBusy) { setSheet(deleteSyncBusySheet(t)); return; } // 2: not "offline"
      if (result.offline) { errorSheet(t('settings_delete_offline'), 'deleteAccount'); return; }
      // A-119 OD-10: this phone is no longer the account's; nothing was deleted and screen 2 takes over.
      if (result.replaced) { setSheet(null); return; }
      // Gate B M4: this phone's own takeover is not confirmed yet — nothing was deleted; say so.
      if (result.deviceWait) { notice(t('settings_delete_device_wait_title'), t('settings_delete_device_wait'), 'warning'); return; }

      // The account + data are deleted. If the user signed in with Apple but we
      // had no stored token to auto-revoke (a pre-feature account, or a transient
      // revoke failure), tell them how to remove Apple access themselves — Apple
      // 5.1.1(v) fallback guidance. The deletion itself already succeeded.
      if (result.appleManualRevokeNeeded) {
        setSheet({
          icon: 'check',
          title: t('settings_delete_apple_revoke_title'),
          body: t(Platform.OS === 'android' ? 'settings_delete_apple_revoke_note_android' : 'settings_delete_apple_revoke_note'),
          teardown: true,
          buttons: [{ label: t('done'), kind: 'primary', onPress: runTeardown }],
        });
        return;
      }
      runTeardown();
    } catch (e) {
      errorSheet(friendlyError(e, t, 'error_deletion_failed'), 'deleteAccount');
    }
  }

  // Local teardown after a confirmed server-side deletion. Clears local data and
  // signs out (local scope — the auth account is already gone server-side). The
  // native Google session is fully detached (signOut + revoke) so the deleted
  // account can't be silently re-authenticated; the next Google sign-in shows the
  // chooser + consent, making a new account a conscious choice. (Apple sign-in is
  // revoked server-side in delete-user, or via the guidance note above.)
  async function finishAccountDeletion() {
    return teardownDeletedAccount(); // lib/accountActions: marker, immediate wipe, sign-out (N1 guard), Google revoke
  }

  function handleContactSupport() {
    Linking.openURL('mailto:hello@dosetrace.io?subject=DoseTrace Support');
  }

  function handleRateApp() {
    if (Platform.OS === 'android') {
      Linking.openURL(`market://details?id=${ANDROID_PACKAGE_ID}`).catch(() => {
        Linking.openURL(`https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE_ID}`);
      });
    } else {
      Linking.openURL(`itms-apps://apps.apple.com/app/id${APPLE_APP_ID}`).catch(() => {
        Linking.openURL(`https://apps.apple.com/app/id${APPLE_APP_ID}`);
      });
    }
  }

  const initials = displayName
    ? displayName.trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()
    : user?.email ? user.email.slice(0, 2).toUpperCase() : '??';
  const currentLanguage = LANGUAGES.find(l => l.code === language);

  // One render per Settings piece, used by BOTH layouts (the phone list and the book's
  // pages), so a group shows the same rows and actions wherever it is drawn (S-26 BK-7).
  // A-169: the profile card before its user and plan are known (ProfileCardSkeleton, above).
  function renderProfileSkeleton() {
    return <ProfileCardSkeleton s={s} colors={colors} label={t('loading')} />;
  }

  function renderProfileCard() {
    if (!cardReady) return renderProfileSkeleton();
    return (
      <TouchableOpacity style={s.profileCard} onPress={openEditProfile} activeOpacity={0.7}>
        <View style={s.avatar}>
          <WholeWordText style={s.avatarText}>{initials}</WholeWordText>
        </View>
        <View style={s.profileInfo}>
          {displayName ? (
            <WholeWordText style={s.profileName}>{displayName}</WholeWordText>
          ) : null}
          <WholeWordText style={s.profileEmail}>{user?.email || '—'}</WholeWordText>
          <View style={s.profileBadgeRow}>
            <View style={s.planBadge}>
              <WholeWordText style={s.planBadgeText}>{premium ? t('paywall_premium') : t('settings_free_plan')}</WholeWordText>
            </View>
            {primaryGoals.length > 0 ? (
              <View style={s.goalBadge}>
                <WholeWordText style={s.goalBadgeText}>{primaryGoals.slice(0, 3).map(g => {
                  const keyMap = { body_composition: 'body', hormonal_balance: 'hormonal', skin_collagen: 'skin', sexual_health: 'sexual', joint_bone: 'joint', cardiovascular: 'cardio' };
                  return t('profile_goal_' + (keyMap[g] || g)) || g;
                }).join(', ')}</WholeWordText>
              </View>
            ) : null}
          </View>
        </View>
        <RowChevron color={colors.tick} />
      </TouchableOpacity>
    );
  }

  // DV-112 (AD-101): "Restaurar compras" in Settings — the paywall's own restore, outcomes and sheets
  // (lib/paywallPlans restoreOutcome / outcomeSheet); then the badge, the cards and the state follow.
  async function handleRestore() {
    if (restoringRef.current) return;
    restoringRef.current = true;
    setRestoring(true);
    let result = null;
    let premiumNow = false;
    try {
      result = await restorePurchases();
      if (result && result.success) premiumNow = await hasPremium();
    } catch { result = null; } finally {
      restoringRef.current = false;
    }
    setRestoring(false);
    const outcome = restoreOutcome(result, premiumNow);
    if (outcome === 'restored') setPremium(true);
    getSubscriptionStatus().then(setSubStatus).catch(() => {});
    const cfg = outcomeSheet(outcome === 'failed' ? 'restore_failed' : outcome, t, Platform.OS);
    if (cfg) notice(cfg.title, cfg.body, cfg.icon);
  }

  // DV-112 (picture #dv112, subscriber): right under the profile — the plan and its state from the
  // store, "Gerenciar assinatura" (the store's own subscriptions page; not for lifetime or a team
  // grant) and "Restaurar compras". Rows like the group cards' (theme tokens, both themes).
  function renderSubscriptionCard() {
    const card = subscriptionCard(subStatus, t, (iso) => formatDate(new Date(iso), language, 'dayMonthYear'), Platform.OS);
    return (
      <View style={s.subCard}>
        <View style={s.row} accessible>
          <View style={{ flex: 1 }}>
            <WholeWordText style={[s.rowLabel, s.subPlan]}>{card.name}</WholeWordText>
            {card.line ? <WholeWordText style={s.rowSub}>{card.line}</WholeWordText> : null}
          </View>
        </View>
        {card.manage && (
          <TouchableOpacity style={s.row} onPress={() => Linking.openURL(manageSubscriptionsUrl(Platform.OS)).catch(() => {})} accessibilityRole="button">
            <WholeWordText style={s.rowLabel}>{t('settings_manage_subscription')}</WholeWordText>
            <RowChevron color={colors.tick} />
          </TouchableOpacity>
        )}
        {/* DV-112 F4: bought in the other store → where to manage it, instead of a button to the wrong store. */}
        {card.elsewhere ? (
          <View style={s.row} accessible>
            <WholeWordText style={[s.rowSub, { flex: 1 }]}>{card.elsewhere}</WholeWordText>
          </View>
        ) : null}
        <TouchableOpacity style={[s.row, { borderBottomWidth: 0 }]} onPress={handleRestore} disabled={restoring} accessibilityRole="button" accessibilityState={{ busy: restoring }}>
          <WholeWordText style={s.rowLabel}>{t('paywall_restore')}</WholeWordText>
          {restoring ? <ActivityIndicator color={colors.ink} /> : <RowChevron color={colors.tick} />}
        </TouchableOpacity>
      </View>
    );
  }

  // The upsell for free users; a Premium subscriber sees the subscription card instead (DV-112).
  function renderPremiumCard() {
    if (premium) return renderSubscriptionCard();
    return (
      <View style={s.premiumCard}>
        <WholeWordText style={s.premiumTitle}>{t('settings_premium_title')}</WholeWordText>
        <WholeWordText style={s.premiumSub}>{t('settings_premium_sub')}</WholeWordText>
        {[
          t('settings_premium_feat_1'),
          t('settings_premium_feat_2'),
          t('settings_premium_feat_3'),
          t('settings_premium_feat_4'),
          t('settings_premium_feat_5'),
        ].map((f, i) => (
          <View key={i} style={s.premiumFeat}>
            <CheckMark style={s.premiumCheck} />
            <WholeWordText style={s.premiumFeatText}>{f}</WholeWordText>
          </View>
        ))}
        <TouchableOpacity
          style={s.premiumBtn}
          onPress={() => navigation.navigate('Paywall', { source: 'settings' })}
        >
          <WholeWordText style={s.premiumBtnText}>{t('settings_premium_btn')}</WholeWordText>
        </TouchableOpacity>
        {/* DV-112 (free): bought before, on another phone — restore it here. */}
        <TouchableOpacity style={s.premiumBtn2} onPress={handleRestore} disabled={restoring} accessibilityRole="button" accessibilityState={{ busy: restoring }}>
          {restoring ? <ActivityIndicator color={colors.ink} /> : <WholeWordText style={s.premiumBtn2Text}>{t('paywall_restore')}</WholeWordText>}
        </TouchableOpacity>
      </View>
    );
  }

  // Decision 209 (docs/design/codigo-indicacao-paywall-ajustes.html): "Código de indicação" right under
  // the Premium card (free) or the subscription card (subscriber); the subtitle is the applied code or
  // "Nenhum"; it opens the screen with the same card (screens/ReferralCodeScreen).
  function renderReferralRow() {
    const sub = referralRowSubtitle(refRec, t);
    return (
      <View style={s.subCard}>
        <TouchableOpacity style={[s.row, { borderBottomWidth: 0 }]} onPress={() => navigation.navigate('ReferralCode')} accessibilityRole="button">
          <View style={s.rowLeft}>
            <FeatureIcon name="star" size={28} color={colors.ink} />
            <View style={{ flex: 1, paddingRight: 8 }}>
              <WholeWordText style={s.rowLabel}>{t('settings_referral_code')}</WholeWordText>
              <WholeWordText style={[s.rowSub, sub.isCode && s.refCodeSub]}>{sub.text}</WholeWordText>
            </View>
          </View>
          <RowChevron color={colors.tick} />
        </TouchableOpacity>
      </View>
    );
  }

  // Widget (docs/specs/widget.md WG-2): Ajustes > Widget, the home-screen and lock-screen widget's settings.
  function renderWidgetRow() {
    return (
      <View style={s.subCard}>
        <TouchableOpacity style={[s.row, { borderBottomWidth: 0 }]} onPress={() => navigation.navigate('WidgetSettings')} accessibilityRole="button">
          <View style={s.rowLeft}>
            <FeatureIcon name="list" size={28} color={colors.ink} />
            <View style={{ flex: 1, paddingRight: 8 }}>
              <WholeWordText style={s.rowLabel}>{t('settings_widget')}</WholeWordText>
              <WholeWordText style={s.rowSub}>{t('settings_widget_sub')}</WholeWordText>
            </View>
          </View>
          <RowChevron color={colors.tick} />
        </TouchableOpacity>
      </View>
    );
  }

  function renderVersionFooter() {
    return (
      <WholeWordText style={s.version}>
        {`DoseTrace v${Constants.expoConfig?.version || '1.0.0'}`}{'\n'}
        {t('settings_not_medical')}
      </WholeWordText>
    );
  }

  function renderNotificationsBody() {
    const setupColor = setupRow && setupRow.kind === 'block' ? colors.risk : setupRow && setupRow.kind === 'warn' ? colors.attention : null;
    return (
      <>
        {/* A-112 SP-1 (founder 2026-10-07, picture B): Android — the first row of Notifications opens
            "Make sure your reminders arrive", with its state. */}
        {Platform.OS === 'android' ? (
          <TouchableOpacity style={s.row} onPress={() => navigation.navigate('ReminderCheck')} accessibilityRole="button">
            <View style={s.rowLeft}>
              <FeatureIcon name={setupRow && setupRow.kind === 'block' ? 'warning' : 'shield'} size={28} color={setupRow && setupRow.kind === 'block' ? colors.risk : colors.ink} />
              <View style={{ flex: 1, paddingRight: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <WholeWordText style={[s.rowLabel, { flexShrink: 1 }]}>{t('settings_setup_title')}</WholeWordText>
                  {setupRow && setupRow.kind !== 'ok' ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: setupColor }} /> : null}
                </View>
                <WholeWordText style={[s.rowSub, setupColor && { color: setupColor }]}>{setupRowSub()}</WholeWordText>
              </View>
            </View>
            <RowChevron color={colors.tick} />
          </TouchableOpacity>
        ) : null}
        <View style={s.row} onLayout={onRowLayout('doseReminders')}>
          <View style={s.rowLeft}>
            <FeatureIcon name="bell" size={28} color={colors.text} />
            <View style={{ flex: 1, paddingRight: 8 }}>
              <WholeWordText style={s.rowLabel}>{t('settings_dose_reminders')}</WholeWordText>
              <WholeWordText style={s.rowSub}>{t('settings_dose_reminders_sub')}</WholeWordText>
            </View>
          </View>
          <GradSwitch
            value={doseReminders}
            onValueChange={(v) => toggleNotificationPref('dose_reminders', v, setDoseReminders)}
          />
        </View>
        <View style={s.row}>
          <View style={s.rowLeft}>
            <FeatureIcon name="chat" size={28} color={colors.text} />
            <View style={{ flex: 1, paddingRight: 8 }}>
              <WholeWordText style={s.rowLabel}>{t('settings_checkin')}</WholeWordText>
              <WholeWordText style={s.rowSub}>{t('settings_checkin_sub')}</WholeWordText>
            </View>
          </View>
          <GradSwitch
            value={checkinReminders}
            onValueChange={(v) => toggleNotificationPref('checkin_reminders', v, setCheckinReminders)}
          />
        </View>
        <View style={s.row} onLayout={onRowLayout('foodReminder')}>
          <View style={s.rowLeft}>
            <FeatureIcon name="food" size={28} color={colors.text} />
            <View style={{ flex: 1, paddingRight: 8 }}>
              <WholeWordText style={s.rowLabel}>{t('settings_food_reminders')}</WholeWordText>
              <WholeWordText style={s.rowSub}>{t(foodMeals ? 'settings_food_reminders_sub_meals' : 'settings_food_reminders_sub')}</WholeWordText>
            </View>
          </View>
          <GradSwitch
            value={foodReminders}
            onValueChange={(v) => toggleNotificationPref('food_reminders', v, setFoodReminders)}
          />
        </View>
        {/* MR-4 (docs/specs/meal-reminders.md): the meal times, under the food reminder switch. */}
        {foodReminders ? <MealTimesRow variant="settings" onChange={setFoodMeals} /> : null}
        <View style={s.row}>
          <View style={s.rowLeft}>
            <FeatureIcon name="lock" size={28} color={colors.text} />
            <View style={{ flex: 1, paddingRight: 8 }}>
              <WholeWordText style={s.rowLabel}>{t('settings_notif_names')}</WholeWordText>
              <WholeWordText style={s.rowSub}>{t('settings_notif_names_sub')}</WholeWordText>
            </View>
          </View>
          <GradSwitch
            value={notifNames}
            onValueChange={(v) => toggleNotificationPref('notif_show_names', v, setNotifNames)}
          />
        </View>
        <View style={s.row}>
          <View style={s.rowLeft}>
            <FeatureIcon name="type_vial" size={28} color={colors.text} />
            <View style={{ flex: 1, paddingRight: 8 }}>
              <WholeWordText style={s.rowLabel}>{t('settings_vial_alerts')}</WholeWordText>
              <WholeWordText style={s.rowSub}>{t('settings_vial_alerts_sub')}</WholeWordText>
            </View>
          </View>
          <GradSwitch
            value={vialAlerts}
            onValueChange={(v) => toggleNotificationPref('vial_alerts', v, setVialAlerts)}
          />
        </View>
        {/* A-127 (picture a127-update-notice screen 5): after the vial alerts, before Silent mode. */}
        <View style={s.row}>
          <View style={s.rowLeft}>
            <FeatureIcon name="download" size={28} color={colors.text} />
            <View style={{ flex: 1, paddingRight: 8 }}>
              <WholeWordText style={s.rowLabel}>{t('settings_version_news')}</WholeWordText>
              <WholeWordText style={s.rowSub}>{t('settings_version_news_sub')}</WholeWordText>
            </View>
          </View>
          <GradSwitch
            value={versionNews}
            onValueChange={toggleVersionNews}
          />
        </View>
        <View style={s.row} onLayout={onRowLayout('silent')}>
          <View style={s.rowLeft}>
            <FeatureIcon name="mute" size={28} color={colors.text} />
            <View style={{ flex: 1, paddingRight: 8 }}>
              <WholeWordText style={s.rowLabel}>{t('settings_silent')}</WholeWordText>
              <WholeWordText style={s.rowSub}>{t('settings_silent_sub')}</WholeWordText>
            </View>
          </View>
          <GradSwitch
            value={silentMode}
            onValueChange={(v) => toggleNotificationPref('silent_mode', v, setSilentMode)}
          />
        </View>
        <View style={[s.row, { borderBottomWidth: 0 }]}>
          <View style={s.rowLeft}>
            <FeatureIcon name="repeat" size={28} color={colors.text} />
            <View style={{ flex: 1, paddingRight: 8 }}>
              <WholeWordText style={s.rowLabel}>{t('settings_persistent')}</WholeWordText>
              <WholeWordText style={s.rowSub}>{t('settings_persistent_sub')}</WholeWordText>
            </View>
          </View>
          <GradSwitch
            value={persistentReminders}
            onValueChange={(v) => toggleNotificationPref('persistent_reminders', v, setPersistentReminders)}
          />
        </View>
        {/* RC-1 (founder 2026-10-05 "1 B"): the Reminder check — iPhone. On Android the first row of
            this section replaces it (A-112 SP-1). */}
        {Platform.OS !== 'android' ? (
        <TouchableOpacity
          style={[s.row, { borderBottomWidth: 0, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}
          onPress={() => navigation.navigate('ReminderCheck')}
          accessibilityRole="button"
        >
          <View style={s.rowLeft}>
            <FeatureIcon name={reminderBlocks > 0 ? 'warning' : 'check'} size={28} color={reminderBlocks > 0 ? colors.risk : colors.ink} />
            <View style={{ flex: 1, paddingRight: 8 }}>
              <WholeWordText style={s.rowLabel}>{t('settings_rc_title')}</WholeWordText>
              <WholeWordText style={[s.rowSub, reminderBlocks > 0 && { color: colors.risk }]}>{t(reminderBlocks > 0 ? 'settings_rc_sub_block' : 'settings_rc_sub_ok')}</WholeWordText>
            </View>
          </View>
          <RowChevron color={colors.tick} />
        </TouchableOpacity>
        ) : null}
      </>
    );
  }

  function renderPrivacyBody() {
    return (
      <>
        <TouchableOpacity style={s.row} onPress={() => setShowPrivacy(true)}>
          <View style={s.rowLeft}>
            <FeatureIcon name="lock" size={28} color={colors.text} />
            <WholeWordText style={s.rowLabel}>{t('settings_privacy_policy')}</WholeWordText>
          </View>
          <RowChevron color={colors.tick} />
        </TouchableOpacity>
        <TouchableOpacity style={s.row} onPress={() => setShowTerms(true)}>
          <View style={s.rowLeft}>
            <FeatureIcon name="clipboard" size={28} color={colors.text} />
            <WholeWordText style={s.rowLabel}>{t('settings_terms')}</WholeWordText>
          </View>
          <RowChevron color={colors.tick} />
        </TouchableOpacity>
        <TouchableOpacity style={s.row} onPress={() => setShowDisclaimer(true)}>
          <View style={s.rowLeft}>
            <FeatureIcon name="shield" size={28} color={colors.text} />
            <WholeWordText style={s.rowLabel}>{t('settings_disclaimer')}</WholeWordText>
          </View>
          <RowChevron color={colors.tick} />
        </TouchableOpacity>
        <View style={s.row} onLayout={onRowLayout('analytics')}>
          <View style={s.rowLeft}>
            <FeatureIcon name="calc_bars" size={28} color={colors.text} />
            <View style={{ flex: 1, paddingRight: 8 }}>
              <WholeWordText style={s.rowLabel}>{t('settings_analytics')}</WholeWordText>
              <WholeWordText style={s.rowSub}>{t('settings_analytics_sub')}</WholeWordText>
            </View>
          </View>
          <GradSwitch
            value={analyticsEnabled}
            onValueChange={toggleAnalytics}
          />
        </View>
        <View style={s.row} onLayout={onRowLayout('ai')}>
          <View style={s.rowLeft}>
            <FeatureIcon name="ai_spark" size={28} color={colors.text} />
            <View style={{ flex: 1, paddingRight: 8 }}>
              <WholeWordText style={s.rowLabel}>{t('settings_ai_use')}</WholeWordText>
              <WholeWordText style={s.rowSub}>{t('settings_ai_use_sub')}</WholeWordText>
            </View>
          </View>
          <GradSwitch
            value={aiUseOn}
            onValueChange={toggleAIUse}
            accessibilityLabel={t('settings_ai_use')}
          />
        </View>
        <TouchableOpacity
          style={s.row}
          onLayout={onRowLayout('report')}
          onPress={handleAdherenceReport}
          disabled={exporting}
        >
          <View style={s.rowLeft}>
            <FeatureIcon name="calc_trend" size={28} color={colors.text} />
            <View style={{ flex: 1, paddingRight: 8 }}>
              <WholeWordText style={s.rowLabel}>{t('settings_report_title')}</WholeWordText>
              <WholeWordText style={s.rowSub}>{t('settings_report_sub')}</WholeWordText>
            </View>
          </View>
          {exporting ? <Text style={s.rowArrow}>...</Text> : <RowChevron color={colors.tick} />}
        </TouchableOpacity>
        <TouchableOpacity
          style={[s.row, { borderBottomWidth: 0 }]}
          onLayout={onRowLayout('export')}
          onPress={handleExportData}
          disabled={exporting}
        >
          <View style={s.rowLeft}>
            <FeatureIcon name="download" size={28} color={colors.text} />
            <View style={{ flex: 1, paddingRight: 8 }}>
              <WholeWordText style={s.rowLabel}>{t('settings_export_title')}</WholeWordText>
              <WholeWordText style={s.rowSub}>{t('settings_export_sub')}</WholeWordText>
            </View>
          </View>
          {exporting ? <Text style={s.rowArrow}>...</Text> : <RowChevron color={colors.tick} />}
        </TouchableOpacity>
      </>
    );
  }

  function renderSupportBody() {
    return (
      <>
        {teamRow ? (
          <TouchableOpacity style={s.row} onPress={() => navigation.navigate('TeamMessages')} accessibilityRole="button">
            <View style={s.rowLeft}>
              <FeatureIcon name="mail" size={28} color={colors.text} />
              <View style={{ flex: 1, paddingRight: 8 }}>
                <WholeWordText style={s.rowLabel}>{t('settings_team_messages')}</WholeWordText>
                <WholeWordText style={s.rowSub}>{settingsRowLine(teamRow, Date.now(), t, language)}</WholeWordText>
              </View>
            </View>
            <RowChevron color={colors.tick} />
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity style={s.row} onPress={() => navigation.navigate('FAQ')}>
          <View style={s.rowLeft}>
            <HelpMark size={28} color={colors.text} />
            <WholeWordText style={s.rowLabel}>{t('settings_faq')}</WholeWordText>
          </View>
          <RowChevron color={colors.tick} />
        </TouchableOpacity>
        <TouchableOpacity style={s.row} onPress={handleContactSupport} onLayout={onRowLayout('contact')}>
          <View style={s.rowLeft}>
            {/* A-163 picture: the envelope is Team messages; Contact us is the speech bubble */}
            <FeatureIcon name="chat" size={28} color={colors.text} />
            <WholeWordText style={s.rowLabel}>{t('settings_contact')}</WholeWordText>
          </View>
          <RowChevron color={colors.tick} />
        </TouchableOpacity>
        <TouchableOpacity
          style={[s.row, { borderBottomWidth: 0 }]}
          onLayout={onRowLayout('rate')}
          onPress={handleRateApp}
        >
          <View style={s.rowLeft}>
            <FeatureIcon name="star" size={28} color={colors.text} />
            <WholeWordText style={s.rowLabel}>{t('settings_rate')}</WholeWordText>
          </View>
          <RowChevron color={colors.tick} />
        </TouchableOpacity>
      </>
    );
  }

  // Preferences (prototype: Appearance, Time format, Language). Sign out and Delete account
  // are not here any more: they have their own card under the groups.
  function renderAccountBody() {
    return (
      <>
        <View style={s.setStack} onLayout={onRowLayout('appearance')}>
          <View style={s.setStackHead}>
            <FeatureIcon name="palette" size={28} color={colors.text} />
            <WholeWordText style={s.rowLabel}>{t('settings_appearance')}</WholeWordText>
          </View>
          <SegmentedBar
            accessibilityLabel={t('settings_appearance')}
            items={[
              { key: 'light', label: t('settings_theme_light') },
              { key: 'dark', label: t('settings_theme_dark') },
              { key: 'system', label: t('settings_theme_system') },
            ]}
            value={mode}
            onChange={setMode}
          />
        </View>
        <View style={s.setStack} onLayout={onRowLayout('timeFormat')}>
          <View style={s.setStackHead}>
            <FeatureIcon name="clock" size={28} color={colors.text} />
            <WholeWordText style={s.rowLabel}>{t('settings_time_format')}</WholeWordText>
          </View>
          <SegmentedBar
            accessibilityLabel={t('settings_time_format')}
            items={[
              { key: 'auto', label: t('settings_time_auto') },
              { key: '12h', label: t('settings_time_12h') },
              { key: '24h', label: t('settings_time_24h') },
            ]}
            value={timeFormat}
            onChange={setTimeFormat}
          />
        </View>
        <TouchableOpacity style={[s.row, { borderBottomWidth: 0 }]} onPress={openLanguagePicker}>
          <View style={s.rowLeft}>
            <FeatureIcon name="globe" size={28} color={colors.text} />
            <View style={{ flex: 1, paddingRight: 8 }}>
              <WholeWordText style={s.rowLabel}>{t('settings_language')}</WholeWordText>
              <WholeWordText style={s.rowSub}>{currentLanguage?.native || 'English'}</WholeWordText>
            </View>
          </View>
          <RowChevron color={colors.tick} />
        </TouchableOpacity>
      </>
    );
  }

  // Insulin diary group (DI-17, DI-37): the glucose unit, and Lembretes — the existing dose-reminders switch
  // (Notifications), shown with its state and opened there; never a second setting.
  function renderInsulinBody() {
    return (
      <>
        <GlucoseUnitRow s={s} colors={colors} t={t} onError={(e) => errorSheet(friendlyError(e, t, 'error_save_failed'), 'save')} />
        <TouchableOpacity style={[s.row, { borderBottomWidth: 0 }]} onPress={() => openGroupFor('notifications', 'doseReminders')} accessibilityRole="button" accessibilityLabel={`${t('ins_reminders_label')}, ${doseReminders ? t('ins_set_rem_on') : t('ins_set_rem_off')}`}>
          <View style={s.rowLeft}>
            <FeatureIcon name="bell" size={28} color={colors.text} />
            <WholeWordText style={[s.rowLabel, { flex: 1 }]}>{t('ins_reminders_label')}</WholeWordText>
          </View>
          <WholeWordText style={[s.rowLabel, { color: colors.ink2 }]} maxScale={1.4}>{doseReminders ? t('ins_set_rem_on') : t('ins_set_rem_off')}</WholeWordText>
          <RowChevron color={colors.tick} />
        </TouchableOpacity>
      </>
    );
  }

  const GROUP_BODIES = {
    account: renderAccountBody,
    notifications: renderNotificationsBody,
    insulin: renderInsulinBody,
    privacy: renderPrivacyBody,
    support: renderSupportBody,
  };
  function renderGroupBody(key) {
    const fn = GROUP_BODIES[key];
    return fn ? fn() : null;
  }

  // Prototype setSection(): one card per group. The header carries the group name, a one-line
  // summary of what is inside and a round arrow; the rows open inside the same card. Open /
  // closed is remembered (all closed at first).
  function renderGroupCard(g) {
    const open = !collapsed[g.key];
    return (
      <View key={g.key} style={s.setCard} onLayout={onCardLayout(g.key)}>
        <TouchableOpacity
          style={[s.setHead, open && s.setHeadOpen]}
          activeOpacity={0.6}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          onPress={() => toggleSection(g.key)}
          onLayout={(e) => onSectionHeaderLayout(g.key, e)}
        >
          <View style={s.setHeadText}>
            <WholeWordText style={s.setTitle}>{t(g.labelKey)}</WholeWordText>
            <WholeWordText style={s.setSum}>{groupSum(g)}</WholeWordText>
          </View>
          <View style={s.setChev}>
            <GroupChevron dir={open ? 'up' : 'down'} color={colors.ink} />
          </View>
        </TouchableOpacity>
        {open && renderGroupBody(g.key)}
      </View>
    );
  }

  // Prototype: Sign out, then Delete account (risk color), alone in their own card under the
  // groups, on both layouts.
  function renderAccountActions() {
    return (
      <View onLayout={(e) => { landY.current.actions = e.nativeEvent.layout.y; }}>
        {/* App search (AS-10): "Sair" / "Excluir conta" results only scroll here and highlight the row
            (glow); the confirmation opens only from the person's own tap. One-hand layout (founder
            2026-12-12, ergonomia-polegar block 6): Sair in its own card, a clear gap, then Excluir conta
            alone in a card of the risk colour, so a thumb aimed at Sair does not land on it. */}
        <View style={s.actionsCard} testID="settings-signout-card">
          <TouchableOpacity style={[s.row, { borderBottomWidth: 0 }, glow === 'signout' && s.rowGlow]} onPress={handleSignOut} accessibilityRole="button">
            <View style={s.rowLeft}>
              <FeatureIcon name="door" size={28} color={colors.ink} />
              <WholeWordText style={s.rowLabel}>{t('settings_signout')}</WholeWordText>
            </View>
            {signingOut ? <ActivityIndicator color={colors.ink} /> : <RowChevron color={colors.tick} />}
          </TouchableOpacity>
        </View>
        <View style={[s.actionsCard, s.deleteCard]} testID="settings-delete-card">
          <TouchableOpacity style={[s.row, { borderBottomWidth: 0 }, glow === 'delete' && s.rowGlow]} onPress={handleDeleteAccount} accessibilityRole="button">
            <View style={s.rowLeft}>
              <FeatureIcon name="trash" size={28} color={colors.risk} />
              <WholeWordText style={[s.rowLabel, { color: colors.risk }]}>{t('settings_delete')}</WholeWordText>
            </View>
            <RowChevron color={colors.risk} />
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // BK-2: one column = the approved Settings (prototype settingsScreen()): title, profile,
  // Premium (free users), the four group cards, the Sign out / Delete account card, version.
  function renderPhone() {
    return (
      <>
        {/* App search B2: the magnifier in the one corner of the five tab roots (SearchCorner). */}
        <View style={[s.header, s.headerRow, titleFit.stacked && HEADER_STACKED]}>
          <Text style={s.headerTitle}>{t('settings_title')}</Text>
          <SearchCorner tab="Settings" alignEnd={titleFit.stacked} onSlotLayout={titleFit.onSlotLayout} measure={titleFit.measure(base.headerTitle)} />
        </View>

        <ScrollView ref={phoneScrollRef} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={s.centered}>
          {renderProfileCard()}
          {renderPremiumCard()}
          {renderReferralRow()}
          {renderWidgetRow()}

          <View style={s.setCards} onLayout={(e) => { landY.current.cards = e.nativeEvent.layout.y; }}>
            {groups.map(g => renderGroupCard(g))}
          </View>

          {renderAccountActions()}

          {renderVersionFooter()}

          <View style={{ height: 40 }} />
        </ScrollView>
      </>
    );
  }

  // BK-7: left page = title, profile, Premium (free users), the group list in the same order
  // with the open group outlined in ink (BK-8), the Sign out / Delete account card and the
  // version; right page = that group, always open.
  function renderBook() {
    const searchOn = sel === SEARCH_PAGE; // AS-18: the app search is the right page (no group outlined)
    const open = bookGroup(sel, groups);
    const openGroup = groups.find(g => g.key === open);
    const left = (
      <>
        <View style={[s.header, s.headerRow, titleFit.stacked && HEADER_STACKED]}>
          <Text style={s.headerTitle}>{t('settings_title')}</Text>
          <SearchCorner tab="Settings" alignEnd={titleFit.stacked} onSlotLayout={titleFit.onSlotLayout} measure={titleFit.measure(base.headerTitle)} />
        </View>
        <ScrollView ref={bookLeftRef} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={s.centered}>
          {renderProfileCard()}
          {renderPremiumCard()}
          {renderReferralRow()}
          {renderWidgetRow()}
          <View style={s.bookNav}>
            {groups.map(g => {
              const on = !searchOn && g.key === open;
              return (
                <TouchableOpacity
                  key={g.key}
                  style={[s.bookNavRow, on && s.bookNavRowOn]}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  onPress={() => select(g.key)}
                >
                  <View style={s.setHeadText}>
                    <WholeWordText style={[s.bookNavLabel, on && s.bookNavLabelOn]} numberOfLines={2}>{t(g.labelKey)}</WholeWordText>
                    <WholeWordText style={s.setSum} numberOfLines={2}>{groupSum(g)}</WholeWordText>
                  </View>
                  <RowChevron color={colors.tick} />
                </TouchableOpacity>
              );
            })}
          </View>
          {renderAccountActions()}
          {renderVersionFooter()}
          <View style={{ height: 40 }} />
        </ScrollView>
      </>
    );
    const right = (
      searchOn ? <AppSearchScreen embedded tab="Settings" /> : (
      <>
        <View style={s.header}>
          <WholeWordText style={s.bookPageTitle} numberOfLines={2}>{t(openGroup.labelKey)}</WholeWordText>
        </View>
        <ScrollView ref={bookRightRef} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={[s.centered, s.bookRightBody]}>
          <View style={s.group}>{renderGroupBody(open)}</View>
          <View style={{ height: 40 }} />
        </ScrollView>
      </>
      )
    );
    return <BookPanes left={left} right={right} rightKey={open} />;
  }

  return (
    <SafeAreaView style={s.container} edges={TAB_SCREEN_EDGES}>
      {/* The sheets below sit outside both layouts, so a fold or unfold never closes
          one or drops what was typed in it (BK-10). */}
      {book ? renderBook() : renderPhone()}

      {/* The screen's DoseTrace sheet. While Edit profile is up its own sheet (below, inside it)
          is the one shown, so two popups are never stacked side by side (M1). */}
      <DTSheet config={showEditProfile ? null : sheet} onClose={closeSheet} />
      {/* Founder 2026-11-24 (B): an Edit profile save kept on this phone without internet says so. */}
      <SheetToast text={savedOfflineToast} />

      {/* ADHERENCE REPORT PREVIEW (Settings part 3) */}
      <Modal
        visible={!!reportPreview}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setReportPreview(null)}
        onDismiss={runPendingShare}
      >
        <SafeAreaView style={s.modal}>
          <View style={s.modalNav}>
            <TouchableOpacity onPress={() => setReportPreview(null)} style={{ minWidth: 60 }} accessibilityRole="button">
              <Text style={s.modalCancel} maxFontSizeMultiplier={NAV_MAX_SCALE}>{t('cancel')}</Text>
            </TouchableOpacity>
            <Text style={s.modalTitle} maxFontSizeMultiplier={NAV_MAX_SCALE} numberOfLines={1}>{t('settings_report_title')}</Text>
            <View style={{ minWidth: 60 }} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" style={s.modalBody} showsVerticalScrollIndicator={false}>
            <WholeWordText style={s.sheetIntro}>{t('settings_report_preview_note')}</WholeWordText>
            {reportUnsync ? (
              <View style={s.reportUnsync}>
                <FeatureIcon name="refresh" size={18} color={colors.ink2} />
                <View style={s.reportUnsyncCol}>
                  <WholeWordText style={s.reportUnsyncText}>{reportUnsync.never ? t('settings_report_unsynced_never') : fillDate(t('settings_report_unsynced'), formatDate(new Date(reportUnsync.sinceMs), language, 'dayMonth'))}</WholeWordText>
                  <TouchableOpacity onPress={reportSyncNow} disabled={reportSyncing} style={s.reportSyncBtn} accessibilityRole="button" accessibilityState={{ busy: reportSyncing, disabled: reportSyncing }} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                    <DecoratedText style={s.reportSyncBtnText}>{t('sync_now')}</DecoratedText>
                    {reportSyncing ? <ActivityIndicator size="small" color={colors.ink2} /> : null}
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}
            <View style={s.reportPaper}>
              <WholeWordText style={s.reportText} selectable>{reportShown}</WholeWordText>
            </View>
            <View style={{ height: 24 }} />
          </ScrollView>
          <View style={s.reportFoot}>
            {/* AR-15/AR-16: the A4 PDF first, the text as the second option (both free). */}
            <TouchableOpacity style={[s.premiumBtn, s.reportPdfBtn, (reportSyncing || makingPdf) && { opacity: 0.5 }]} onPress={shareReportPdf} disabled={reportSyncing || makingPdf} accessibilityRole="button" accessibilityState={{ disabled: reportSyncing || makingPdf, busy: makingPdf }}>
              <WholeWordText style={s.premiumBtnText}>{t('report_share_pdf')}</WholeWordText>
              {makingPdf ? <ActivityIndicator size="small" color={colors.onAct} /> : null}
            </TouchableOpacity>
            <TouchableOpacity style={[s.reportTextBtn, (reportSyncing || makingPdf) && { opacity: 0.5 }]} onPress={shareReport} disabled={reportSyncing || makingPdf} accessibilityRole="button" accessibilityState={{ disabled: reportSyncing || makingPdf }}>
              <WholeWordText style={s.reportTextBtnText}>{t('report_share_text')}</WholeWordText>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </Modal>

      {/* LANGUAGE PICKER MODAL */}
      <Modal
        visible={showLanguagePicker}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowLanguagePicker(false)}
      >
        <SafeAreaView style={s.modal}>
          <View style={s.modalNav}>
            <View style={{ minWidth: 60 }} />
            <Text style={s.modalTitle} maxFontSizeMultiplier={NAV_MAX_SCALE}>{t('settings_language')}</Text>
            <TouchableOpacity
              onPress={() => setShowLanguagePicker(false)}
              style={{ minWidth: 60, alignItems: 'flex-end' }}
            >
              <Text style={s.modalClose} maxFontSizeMultiplier={NAV_MAX_SCALE} numberOfLines={1}>{t('done')}</Text>
            </TouchableOpacity>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" style={s.modalBody} showsVerticalScrollIndicator={false}>
            <WholeWordText style={s.sheetIntro}>
              {t('settings_language_sub')}
            </WholeWordText>
            {/* A language CODE tile (EN, ES…) instead of the flag emoji: no emoji in
                the UI (founder-approved, prototype .lcode). The selected language
                carries the ink check. */}
            {LANGUAGES.map((lang, idx) => (
              <TouchableOpacity
                key={lang.code}
                style={[s.langRow, idx > 0 && s.sheetDivider]}
                accessibilityRole="button"
                accessibilityState={{ selected: language === lang.code }}
                onPress={() => {
                  setLanguage(lang.code);
                  setShowLanguagePicker(false);
                }}
              >
                <View style={s.langCode}>
                  <WholeWordText style={s.langCodeText}>{lang.code.toUpperCase()}</WholeWordText>
                </View>
                <View style={s.langInfo}>
                  <WholeWordText style={s.langNative}>{lang.native}</WholeWordText>
                  {/* The language's name in the app's language (m9); no repeat of the main label. */}
                  {t(`lang_name_${lang.code}`) !== lang.native ? (
                    <WholeWordText style={s.langName}>{t(`lang_name_${lang.code}`)}</WholeWordText>
                  ) : null}
                </View>
                {language === lang.code && (
                  <CheckMark style={s.langCheck} />
                )}
              </TouchableOpacity>
            ))}
            <View style={{ height: 40 }} />
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* LEGAL MODALS */}
      <LegalModal
        visible={showDisclaimer}
        onClose={() => setShowDisclaimer(false)}
        title={t('settings_disclaimer')}
        content={t('settings_disclaimer_body')}
        doneLabel={t('done')}
      />
      <LegalModal
        visible={showPrivacy}
        onClose={() => setShowPrivacy(false)}
        title={t('settings_privacy_policy')}
        content={t('settings_privacy_body')}
        doneLabel={t('done')}
      />
      <LegalModal
        visible={showTerms}
        onClose={() => setShowTerms(false)}
        title={t('settings_terms')}
        content={fillStoreText(t('settings_terms_body'), t, Platform.OS)}
        doneLabel={t('done')}
      />

      {/* EDIT PROFILE MODAL */}
      <Modal
        visible={showEditProfile}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => { setShowCountryPicker(false); setEditProfileOpen(false); fetchUser(); }}
      >
        <SafeAreaView style={s.modal}>
          <View style={s.modalNav}>
            <TouchableOpacity onPress={() => { setShowCountryPicker(false); setEditProfileOpen(false); fetchUser(); }} style={{ minWidth: 60 }}>
              <Text style={s.modalCancel} maxFontSizeMultiplier={NAV_MAX_SCALE}>{t('cancel')}</Text>
            </TouchableOpacity>
            <Text style={s.modalTitle} maxFontSizeMultiplier={NAV_MAX_SCALE}>{t('profile_edit_title')}</Text>
            <View style={{ minWidth: 60 }} />
          </View>
          <ScrollView {...profileLift.scrollProps} style={s.modalBody} showsVerticalScrollIndicator={false}>
            {/* ── About you ─────────────────────────────────────────── */}
            <WholeWordText style={[s.editSection, s.editSectionFirst]}>{t('profile_sec_about')}</WholeWordText>

            {/* AR-17 / AR-17b (founder 2026-11-24): the optional full name first (reports only), then the
                nickname (shown in the app, required), which follows the full name with the first name until
                she edits it herself (lib/profileName). */}
            <View style={s.editField}>
              <WholeWordText style={s.editLabel}>{t('profile_report_name')}</WholeWordText>
              <TextInput
                ref={profileFullNameRef}
                onFocus={() => profileLift.liftField(profileFullNameRef)}
                {...profileLift.nextProps(profileNameRef)}
                style={s.editInput}
                placeholder={t('profile_report_name_placeholder')}
                placeholderTextColor={colors.ink3}
                value={reportName}
                onChangeText={onFullNameChange}
                autoCapitalize="words"
                autoCorrect={false}
                textContentType="name"
                autoComplete="name"
                accessibilityLabel={t('profile_report_name')}
              />
              <WholeWordText style={[s.editHint, s.editHintUnder]}>{t('profile_report_name_hint')}</WholeWordText>
            </View>

            <View style={s.editField}>
              <WholeWordText style={s.editLabel}>{t('profile_nickname')}</WholeWordText>
              <TextInput
                ref={profileNameRef}
                onFocus={() => profileLift.liftField(profileNameRef)}
                {...profileLift.nextProps(profileYearRef)}
                style={s.editInput}
                placeholderTextColor={colors.ink3}
                value={displayName}
                onChangeText={onNicknameChange}
                autoCapitalize="words"
                autoCorrect={false}
                accessibilityLabel={t('profile_nickname')}
              />
              <WholeWordText style={[s.editHint, s.editHintUnder, nicknameAuto && s.editHintAuto]}>{nicknameAuto ? t('profile_nickname_autofill') : t('profile_nickname_hint')}</WholeWordText>
            </View>

            <View style={s.editField}>
              <WholeWordText style={s.editLabel}>{t('profile_birth_month')}</WholeWordText>
              {/* 4-across uniform month grid — same shape as onboarding. */}
              <View style={s.editMGrid}>
                {MONTH_KEYS.map((mk, idx) => (
                  <TouchableOpacity
                    key={mk}
                    style={[s.editMChip, birthMonth === idx && s.editPillOn]}
                    onPress={() => setBirthMonth(idx)}
                  >
                    <WholeWordText style={[s.editPillText, birthMonth === idx && s.editPillTextOn]}>{t(mk)}</WholeWordText>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <View style={s.editField}>
              <WholeWordText style={s.editLabel}>{t('profile_birth_year')}</WholeWordText>
              <TextInput
                ref={profileYearRef}
                onFocus={() => profileLift.liftField(profileYearRef)}
                style={s.editInput}
                placeholder={t('profile_birth_year_ph')}
                placeholderTextColor={colors.ink3}
                value={birthYearText}
                onChangeText={(txt) => {
                  const digits = txt.replace(/[^0-9]/g, '').slice(0, 4);
                  setBirthYearText(digits);
                  const n = parseInt(digits, 10);
                  const max = new Date().getFullYear() - 18;
                  setBirthYear(digits.length === 4 && n >= 1900 && n <= max ? n : null);
                }}
                keyboardType="number-pad"
                maxLength={4}
              />
            </View>

            <View style={s.editField}>
              <WholeWordText style={s.editLabel}>{t('profile_sex')}</WholeWordText>
              {/* Two options → a segmented well (prototype profSheet), same values. */}
              <SegmentedBar
                accessibilityLabel={t('profile_sex')}
                items={[
                  { key: 'male', label: t('profile_gender_male') },
                  { key: 'female', label: t('profile_gender_female') },
                ]}
                value={gender}
                onChange={setGender}
              />
              {/* A-139 C: only while the saved value is changed; Save writes, Cancel undoes. */}
              {sexChangeNoteShown(user?.user_metadata?.gender, gender) ? <SexChangeNote /> : null}
              <WholeWordText style={s.sexHelp}>{t('profile_sex_help')}</WholeWordText>
              {/* A-139 B: the help line stays; the link opens why the app asks. */}
              <SexWhy />
            </View>

            <View style={s.editField}>
              <WholeWordText style={s.editLabel}>{t('profile_country')}</WholeWordText>
              <TouchableOpacity
                style={s.editPick}
                accessibilityRole="button"
                onPress={() => { setCountrySearch(''); setShowCountryPicker(true); }}
              >
                <WholeWordText style={[s.editPickText, !country && s.editPickPlaceholder]} numberOfLines={1}>
                  {country ? countryLabel(country, language) : t('profile_country_placeholder')}
                </WholeWordText>
                <RowChevron color={colors.tick} />
              </TouchableOpacity>
            </View>

            {/* ── What you use (DV-113 / DL-58: onboarding's four options, its component) ── */}
            <WholeWordText style={s.editSection}>{t('profile_sec_tracking')}</WholeWordText>
            <View style={s.editField}>
              <WholeWordText style={[s.editHint, s.editHintTop]}>{t('profile_tracking_hint')}</WholeWordText>
              <CompoundPills value={trackingTypes} onToggle={(key) => setTrackingTypes((p) => toggleKey(p, key))} t={t} />
            </View>

            {/* ── Your goals ────────────────────────────────────────── */}
            <WholeWordText style={s.editSection}>{t('profile_sec_goals')}</WholeWordText>

            <View style={s.editField}>
              <WholeWordText style={s.editLabel}>{t('profile_goal')}</WholeWordText>
              <WholeWordText style={s.editHint}>{t('profile_goal_multi_hint')}</WholeWordText>
              {/* OB-11 (DV-113): the onboarding's goals component — categories, equal tiles, "Ver todos".
                  A legacy key outside the 18 (an old "athletic") still shows selected inside it. */}
              <GoalTiles value={primaryGoals} onToggle={(key) => setPrimaryGoals((prev) => toggleKey(prev, key))} t={t} />
            </View>

            <View style={s.editField}>
              <WholeWordText style={s.editLabel}>{t('profile_activity')}</WholeWordText>
              {/* One activity scale everywhere (Q3 = A, A-54): the calculator's 5 levels, a bold
                  title and its sub-line, as onboarding "Your routine". An old 4-level value is
                  shown on its new level (lib/activityLevels) and saved as the new key. */}
              <View style={s.actList}>
                {PROFILE_ACTIVITY.map((a, i) => {
                  const on = activityLevel === a.key;
                  const prevOn = i > 0 && activityLevel === PROFILE_ACTIVITY[i - 1].key;
                  const parts = activityParts(t(a.labelKey));
                  return (
                    <View key={a.key}>
                      {i > 0 && <View style={[s.actDiv, (on || prevOn) && s.actDivHidden]} />}
                      <TouchableOpacity style={[s.actRow, on && s.actRowOn]} onPress={() => setActivityLevel(a.key)} accessibilityRole="radio" accessibilityState={{ selected: on }}>
                        <View style={s.actTexts}>
                          <WholeWordText style={s.actText}>{parts[0]}</WholeWordText>
                          {parts[1] ? <WholeWordText style={s.actSub}>{parts[1]}</WholeWordText> : null}
                        </View>
                        {on && <CheckMark size={22} color={colors.ink} />}
                      </TouchableOpacity>
                    </View>
                  );
                })}
              </View>
            </View>

            <View style={s.editField}>
              <WholeWordText style={s.editLabel}>{t('profile_provider')}</WholeWordText>
              <SegmentedBar
                accessibilityLabel={t('profile_provider')}
                items={[
                  { key: 'yes', label: t('profile_provider_yes') },
                  { key: 'no', label: t('profile_provider_no') },
                ]}
                value={hasProvider}
                onChange={setHasProvider}
              />
            </View>

            <WholeWordText style={s.editDisclaimer}>{t('profile_data_note')}</WholeWordText>
            <View style={{ height: 40 }} />
            {profileLift.spacer}
          </ScrollView>

          {/* One-hand layout (founder 2026-12-12, ergonomia-polegar block 5): Save is a full-width button at
              the bottom of the sheet (Cancel stays on top); it lifts above the keyboard. */}
          <View style={[s.modalFoot, { marginBottom: profileKbHeight > 0 ? profileFooterLift(insets.bottom) : 0 }]} testID="profile-save-footer">
            <TouchableOpacity style={s.modalSaveBtn} onPress={saveProfile} accessibilityRole="button">
              <WholeWordText style={s.modalSaveText}>{t('save')}</WholeWordText>
            </TouchableOpacity>
          </View>

          <DTSheet config={editSheet} onClose={() => setEditSheet(null)} />

          {/* COUNTRY PICKER: presented FROM the Edit profile sheet (nested), never as a
              sibling of it. iOS refuses a second sibling pageSheet ("already presenting") and
              the stuck state then blocked every later Settings sheet (pre-build pass M1). */}
          <Modal visible={showCountryPicker} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setShowCountryPicker(false)}>
            <SafeAreaView style={s.modal}>
              <View style={s.modalNav}>
                <View style={{ minWidth: 60 }} />
                <Text style={s.modalTitle} maxFontSizeMultiplier={NAV_MAX_SCALE}>{t('profile_country')}</Text>
                <TouchableOpacity
                  onPress={() => setShowCountryPicker(false)}
                  style={{ minWidth: 60, alignItems: 'flex-end' }}
                >
                  <Text style={s.modalClose} maxFontSizeMultiplier={NAV_MAX_SCALE}>{t('done')}</Text>
                </TouchableOpacity>
              </View>
              <View style={[s.centered, s.searchWrapOuter]}>
                <View style={s.searchWrap}>
                  <FeatureIcon name="search" size={18} color={colors.ink3} />
                  <TextInput
                    style={s.searchInput}
                    placeholder={t('profile_country_search')}
                    placeholderTextColor={colors.ink3}
                    value={countrySearch}
                    onChangeText={setCountrySearch}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoFocus
                  />
                </View>
              </View>
              <FlatList
                data={COUNTRIES.filter(c => {
                  const q = countrySearch.toLowerCase();
                  return c.toLowerCase().includes(q) || countryLabel(c, language).toLowerCase().includes(q);
                })}
                keyExtractor={item => item}
                style={{ flex: 1 }}
                contentContainerStyle={[s.centered, { paddingHorizontal: 20 }]}
                keyboardShouldPersistTaps="handled"
                ListFooterComponent={countryLift.spacer}
                ItemSeparatorComponent={() => <View style={s.sheetDivider} />}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={s.countryRow}
                    accessibilityRole="button"
                    accessibilityState={{ selected: country === item }}
                    onPress={() => {
                      setCountry(item);
                      setShowCountryPicker(false);
                    }}
                  >
                    <WholeWordText style={s.countryName}>{countryLabel(item, language)}</WholeWordText>
                    {country === item && <CheckMark style={s.langCheck} />}
                  </TouchableOpacity>
                )}
              />
            </SafeAreaView>
          </Modal>
        </SafeAreaView>
      </Modal>

    </SafeAreaView>
  );
}

const makeStyles = (c) => StyleSheet.create({
  ...settingsGraduated(c),
});

// Redesign (Graduated, Settings approved 2026-09-29): large title on the ground; the
// profile and every group are plain raised cards (no shadow); group titles in sentence
// case (no uppercase letter-spaced labels); the Premium card is a plain card with the
// one action in ink (no blue block, no hardcoded white).
const settingsGraduated = (c) => ({
  // kept from the retired legacy block (2026-11-01 council: its raw colours were dead, every other key overridden)
  centered: { width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  profileInfo: { flex: 1 },
  premiumFeat: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 6 },
  rowLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  rowIcon: { fontSize: 18, width: 28, textAlign: 'center' },
  profileBadgeRow: { flexDirection: 'row', gap: 6, marginTop: 4, flexWrap: 'wrap' },
  container: { flex: 1, backgroundColor: c.ground },
  header: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 6, backgroundColor: c.ground },
  headerRow: HEADER_ROW, // B2: the title + the search corner (lib/searchCorner)
  headerTitle: { fontSize: 34, fontWeight: '700', color: c.ink, letterSpacing: -0.8, flex: 1, minWidth: 0 }, // B2: takes the room the corner leaves, wraps
  rowGlow: { backgroundColor: c.well, borderRadius: 12 }, // app search: the row a "Sair" / "Excluir conta" result lands on (AS-10)
  profileCard: { flexDirection: 'row', alignItems: 'center', gap: 14, marginHorizontal: 16, marginTop: 12, marginBottom: 8, padding: 16, backgroundColor: c.raised, borderRadius: 22 },
  avatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: c.ink, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: c.onInk, fontSize: 19, fontWeight: '700' },
  // A-169: the card's placeholder, in the real card's geometry (avatar 56, name, email, plan badge).
  profileSkel: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14 },
  profileSkelName: { marginBottom: 2 },
  profileSkelEmail: { marginBottom: 6 },
  profileSkelBadge: { width: 84, height: 22, borderRadius: 11 },
  profileEmail: { fontSize: 15, fontWeight: '400', color: c.ink2, marginBottom: 6 },
  planBadge: { borderWidth: 1, borderColor: c.line, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 13, alignSelf: 'flex-start' },
  planBadgeText: { fontSize: 12, color: c.ink2, fontWeight: '500' },
  premiumCard: { marginHorizontal: 16, marginBottom: 8, padding: 18, backgroundColor: c.raised, borderRadius: 22 },
  premiumTitle: { fontSize: 20, fontWeight: '700', color: c.ink, marginBottom: 6 },
  premiumSub: { fontSize: 15, color: c.ink2, marginBottom: 14, lineHeight: 20 },
  premiumCheck: { color: c.data, fontWeight: '600', fontSize: 15 },
  premiumFeatText: { fontSize: 15, color: c.ink, flex: 1 },
  premiumBtn: { backgroundColor: c.act, minHeight: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  premiumBtnText: { color: c.onAct, fontSize: 17, fontWeight: '700' },
  // DV-112: "Restaurar compras" under "Ver planos" — the secondary (well) button of the sheets.
  premiumBtn2: { backgroundColor: c.well, minHeight: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  premiumBtn2Text: { color: c.ink, fontSize: 17, fontWeight: '600' },
  // DV-112: the subscriber's card (raised, like the group cards), plan name in semibold.
  subCard: { marginHorizontal: 16, marginBottom: 8, backgroundColor: c.raised, borderRadius: 22, overflow: 'hidden' },
  subPlan: { fontWeight: '600' },
  // Decision 209: the applied code under "Código de indicação" (picture .ssub.code).
  refCodeSub: { color: c.ink, fontWeight: '600' },
  group: { marginHorizontal: 16, backgroundColor: c.raised, borderRadius: 22, overflow: 'hidden' },
  // Prototype .list (padding 0 16) + .li: rows and their 1 pt dividers sit inside the card margin.
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginHorizontal: 16, paddingHorizontal: 0, minHeight: 60, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: c.line },
  rowLabel: { fontSize: 17, color: c.ink },
  rowSub: { fontSize: 13, color: c.ink2, marginTop: 2 },
  rowArrow: { fontSize: 20, color: c.tick },
  version: { textAlign: 'center', fontSize: 13, color: c.ink3, marginTop: 24, lineHeight: 18, paddingHorizontal: 20 },
  profileName: { fontSize: 22, fontWeight: '600', color: c.ink, marginBottom: 2 },
  goalBadge: { borderWidth: 1, borderColor: c.line, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 13, flexShrink: 1 },
  goalBadgeText: { fontSize: 12, color: c.ink2, fontWeight: '500' },

  // Group cards (prototype .setcard / .setsec / .setchev): one raised card per group; the
  // header holds the name (headline), a one-line summary (footnote, ink2) and the arrow in a
  // 36 pt round well; when open a hairline separates the header from the rows inside.
  setCards: { marginHorizontal: 16, marginTop: 14, gap: 10 },
  setCard: { backgroundColor: c.raised, borderRadius: 22, overflow: 'hidden' },
  setHead: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 72, marginHorizontal: 16, paddingHorizontal: 0, paddingVertical: 6 },
  // Prototype .setstack: the label row (52 pt, no divider) and under it the full-width bar.
  setStack: { marginHorizontal: 16, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: c.line },
  setStackHead: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 },
  setHeadOpen: { borderBottomWidth: 1, borderBottomColor: c.line },
  setHeadText: { flex: 1, gap: 3 },
  setTitle: { fontSize: 17, fontWeight: '600', color: c.ink },
  setSum: { fontSize: 13, lineHeight: 18, color: c.ink2 },
  setChev: { width: 36, height: 36, borderRadius: 18, backgroundColor: c.well, alignItems: 'center', justifyContent: 'center' },
  // Sign out / Delete account: their own card under the groups (prototype S-out).
  deleteCard: { marginTop: 44 }, // the gap between Sair and Excluir conta (ergonomia-polegar block 6)
  actionsCard: { marginHorizontal: 16, marginTop: 18, backgroundColor: c.raised, borderRadius: 22, overflow: 'hidden' },

  // Book layout (S-26 BK-7/BK-8): the left page lists the groups as raised rows; the open
  // one carries the 1.5 pt ink outline (selection, DESIGN.md) and a semibold label. The
  // unselected rows keep a clear 1.5 pt border so the outline never shifts the text.
  // The right page's heading is the open group's title.
  bookNav: { marginHorizontal: 16, marginTop: 14, gap: 8 },
  bookNavRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 60, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 18, backgroundColor: c.raised, borderWidth: 1.5, borderColor: 'transparent' },
  bookNavRowOn: { borderColor: c.ink },
  bookNavLabel: { fontSize: 17, fontWeight: '400', color: c.ink },
  bookNavLabelOn: { fontWeight: '600' },
  bookPageTitle: { fontSize: 28, lineHeight: 41, fontWeight: '700', color: c.ink, letterSpacing: -0.4 },
  bookRightBody: { paddingTop: 12 },

  // ── Sheets (Settings part 2: language, edit profile, country) ──────────────
  // A sheet is one raised surface: plain text buttons in ink (Cancel regular, Save /
  // Done semibold), a 17 pt headline title, no hairline under the bar, no blue.
  modal: { flex: 1, backgroundColor: c.raised },
  modalNav: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingHorizontal: 20, minHeight: 56, paddingVertical: 6 },
  modalTitle: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600', color: c.ink },
  modalClose: { fontSize: 17, fontWeight: '600', color: c.ink },
  modalFoot: { width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 10, paddingBottom: FOOTER_GAP, borderTopWidth: 1, borderTopColor: c.line, backgroundColor: c.raised },
  modalSaveBtn: { minHeight: 52, borderRadius: 26, backgroundColor: c.act, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  modalSaveText: { fontSize: 17, fontWeight: '700', color: c.onAct },
  modalCancel: { fontSize: 17, fontWeight: '400', color: c.ink },
  modalBody: { flex: 1, width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 8 },
  sheetIntro: { fontSize: 15, lineHeight: 20, color: c.ink2, marginBottom: 8 },
  // The adherence report as it will be sent: plain text on a well "paper", mono for the columns.
  reportPaper: { backgroundColor: c.well, borderRadius: 14, padding: 16, marginTop: 4 },
  reportText: { fontFamily: MONO['500'], fontSize: 12, lineHeight: 18, color: c.ink },
  // A-181 option B (picture .flat.inSheet): plain on the sheet, a text button.
  reportUnsync: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingHorizontal: 4, paddingBottom: 10 },
  reportUnsyncCol: { flex: 1, minWidth: 0, gap: 4 },
  reportUnsyncText: { fontSize: 15, lineHeight: 20, color: c.ink2 },
  reportSyncBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', minHeight: 24 },
  reportSyncBtnText: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: c.ink, textDecorationLine: 'underline' },
  reportPdfBtn: { flexDirection: 'row', gap: 10 }, // AR-15: room for the spinner while the PDF is made
  reportTextBtn: { minHeight: 48, borderRadius: 26, alignItems: 'center', justifyContent: 'center', marginTop: 8, backgroundColor: c.well }, // AR-16: the second option (a secondary sheet button)
  reportTextBtnText: { color: c.ink, fontSize: 17, fontWeight: '600' },
  reportFoot: { width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center', paddingHorizontal: 20, paddingBottom: 12 },
  sheetDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line },

  // Language picker (prototype langSheet): plain rows with a hairline between, the
  // language CODE in a well tile (.lcode), native name as the headline, English name
  // under it, ink check on the current one.
  langRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, paddingVertical: 10 },
  langCode: { minWidth: 40, minHeight: 40, paddingHorizontal: 6, borderRadius: 12, backgroundColor: c.well, alignItems: 'center', justifyContent: 'center' },
  langCodeText: { fontFamily: MONO['500'], fontSize: 13, color: c.ink },
  langInfo: { flex: 1, gap: 2 },
  langNative: { fontSize: 17, fontWeight: '600', color: c.ink },
  langName: { fontSize: 13, color: c.ink2 },
  langCheck: { fontSize: 22, color: c.ink },

  // Country picker (prototype countrySheet): a search field with the search glyph,
  // plain rows, ink check.
  searchWrapOuter: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 8 },
  searchWrap: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46, paddingHorizontal: 14, borderRadius: 14, backgroundColor: c.raised, borderWidth: 1, borderColor: c.line },
  searchInput: { flex: 1, fontSize: 17, color: c.ink, paddingVertical: 10 },
  countryRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 10 },
  countryName: { flex: 1, fontSize: 17, color: c.ink },

  // Edit profile (prototype profSheet): Geist section titles, footnote field labels in
  // ink2 (sentence case), outlined inputs, outline pills (selected = 1.5 pt ink on
  // raised), the two-option questions as a segmented well, country as a well picker.
  editSection: { fontSize: 22, fontWeight: '600', color: c.ink, letterSpacing: -0.2, marginTop: 28 },
  editSectionFirst: { marginTop: 4 },
  editField: { marginTop: 18 },
  editLabel: { fontSize: 13, lineHeight: 18, fontWeight: '400', color: c.ink2, marginBottom: 10, paddingHorizontal: 4 },
  editHint: { fontSize: 13, lineHeight: 18, color: c.ink2, marginTop: -6, marginBottom: 10, paddingHorizontal: 4 },
  editHintAuto: { color: c.ink }, // picture 19a9d92f .hp.auto: the auto-fill line in ink
  editHintUnder: { marginTop: 8, marginBottom: 0 }, // AR-17: the hint under its field ("Aparece no app.")
  editHintTop: { marginTop: -8 }, // DV-113: the hint right under its section title (no field label above it)
  sexHelp: { fontSize: 13, lineHeight: 18, color: c.ink2, marginTop: 10, paddingHorizontal: 4 },
  editInput: { minHeight: 50, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 17, color: c.ink, backgroundColor: c.raised, borderWidth: 1, borderColor: c.line },
  editPick: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 48, borderRadius: 14, paddingHorizontal: 14, backgroundColor: c.well },
  editPickText: { flex: 1, fontSize: 17, color: c.ink },
  editPickPlaceholder: { color: c.ink3 },
  editRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  editMGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  editMChip: { width: '22%', flexGrow: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20, borderWidth: 1, borderColor: c.line },
  actList: { backgroundColor: c.raised, borderRadius: 16, borderWidth: 1, borderColor: c.line, overflow: 'hidden' },
  actRow: { minHeight: 60, paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, borderWidth: 2, borderColor: c.raised },
  actRowOn: { borderColor: c.ink },
  actDiv: { height: 1, backgroundColor: c.line },
  actDivHidden: { backgroundColor: c.raised },
  actTexts: { flex: 1, gap: 2 },
  actText: { fontSize: 17, lineHeight: 22, fontWeight: '600', color: c.ink },
  actSub: { fontSize: 15, lineHeight: 20, color: c.ink2 },
  editPill: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: c.line },
  editPillOn: { backgroundColor: c.raised, borderColor: c.ink, borderWidth: 1.5 },
  editPillText: { fontSize: 15, color: c.ink2, fontWeight: '400' },
  editPillTextOn: { color: c.ink, fontWeight: '600' },
  editDisclaimer: { fontSize: 13, lineHeight: 18, color: c.ink3, marginTop: 24, paddingHorizontal: 4 },
});
