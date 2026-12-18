import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { QUESTIONS_KEY } from './lib/siteQuestion';
import { resetAllSelections } from './lib/bookSelection';
import { clearAllDrafts } from './lib/draftStore';
import { hydrateSheetDrafts, sheetDraftsReady } from './lib/persistedDraftsStore';
import { draftsGateOpen } from './lib/draftsGate';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createStackNavigator, CardStyleInterpolators } from '@react-navigation/stack';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context';
import { WindowSizeRoot } from './lib/windowSize';
import { View, Text, ActivityIndicator, TouchableOpacity, Linking, Platform, AppState } from 'react-native';
import Svg, { Path, Rect, Circle } from 'react-native-svg';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase, exchangeAuthCodeFromUrl, isProfileComplete, takeAccountGone, probeAccountGone, noteSessionUser, sendPasswordReset, sendSignupConfirmation } from './lib/supabase';
import { guardSignedIn, resolveAccountAsk, discardAndContinue, accountAskSheet, ownerBlocksSync, OWNER_KEY } from './lib/accountGuard';
import { errorSheet } from './lib/errorSheet';
import { clearAIConsent } from './lib/aiConsent';
import { clearAnalyticsQueue } from './lib/analytics';
import { logEvent } from './lib/analytics'; // the onboarding funnel after the sign-in
import { onboardingFunnel } from './lib/onboardingFunnelStore';
import { clearTeamMessages } from './lib/teamMessages';
import { clearExportFile } from './lib/exportFile';
import { clearAccountKeys } from './lib/accountKeys';
import AccountLanguageSync from './components/AccountLanguageSync';
import { UNSENT_TABLES, getUnsentChanges } from './lib/syncCore';
import { setSignInHandler, noteSignedIn } from './lib/signInWork';
import { confirmLinkSignIn } from './lib/confirmLinkSignIn';
import { consumeExplicitSignIn, beginExplicitSignIn, endExplicitSignIn } from './lib/explicitSignIn';
import { deviceFlow, deviceGate, subscribeDevice, readDeviceState, continueAfterVerdict, checkAccountGoneFor } from './lib/deviceRuntime';
import { noticeSheet, verdictSheet, askSheet, signOutSheet } from './lib/deviceCopy';
import { UpdateInviteSheet, UpdateRequiredScreen, UpdateReadyBar } from './components/UpdateNotice';
import { useUpdateNotice } from './components/useUpdateNotice';
import { setRootSheetPending, setRootDeviceHeld } from './lib/sheetPresence';

// Every DTSheet of App.js is a ROOT sheet (device / takeover, link, account, onboarding, dropped edit, required export):
// in the app's one queue of windows (lib/sheetPresence, components/PresenceModal) it goes ahead of the ordinary windows
// that wait, and never covers one on screen (frozen app after a takeover, iPhone Duo 2026-12-16).
function DTSheet({ config, onClose }) {
  return <BaseDTSheet root config={config} onClose={onClose} />;
}
import { isUpdateTap } from './lib/updateRules';
import { requestForcedInvite } from './lib/updateRuntime';
import { markCurveNoticeSince } from './lib/curveNoticeRuntime';
import { runSignOut } from './lib/settingsSignOut';
import { signInDeviceStep, startupDeviceStep } from './lib/signInDevice';
import { releaseAfterReload, rootSheetConfig, rootSheetPendingNow, useHereNoticeHold, takeoverHoldWanted, NOTICE_HOLD_CAP_MS, deviceSheetClose, createConfirmNotice, forcedSignOutCeiling, FORCED_SIGNOUT_CEILING_MS } from './lib/rootSheet';
import { singleRun } from './lib/singleRun';
import { introOfferOpen } from './lib/offerEligibility';
import { createBusyGuard } from './lib/busyGuard';
import { signOutIntended, exportMyData } from './lib/accountActions';
import { createRequiredExport } from './lib/requiredExport';
import { hasSeenOnboarding, markSeenOnboarding, clearSeenOnboarding, applyPendingProfile, clearOnboarding, discardStashNow, endStashFreshness, loadOnboarding, rememberSignInChoice, forgetSignInChoice, loadSignInChoice } from './lib/onboardingStore';
import { hasAnswers, startEntry } from './lib/pendingProfile';
import { clearAuthDraft, setAuthDraft, linkEmail } from './lib/authDraft';
import { linkExpiredSheet, sendNewLink } from './lib/linkExpired';
import { openRecoveryLink, confirmLinkIsolated, loadPendingRecovery, discardPendingRecovery, signOutCurrentForRecovery, savePendingRecovery } from './lib/recoveryLink';
import { completeLocalSignOut } from './lib/signOutCore';
import { mainBarState, mainBarPress } from './lib/mainBar';
import { tapAwayProps } from './components/tapAwayKeyboard';
import GlassTabBar from './components/GlassTabBar';
import { setWindowBackground } from './modules/dt-exact-alarm';
import { setStrictRemoval } from './lib/secureStore';
import { onSignedOutNow, afterSignedOut, checkAccountGone, completePendingWipe, sessionAfterPendingWipe, markerOnSignIn, registerWipe, bumpSignInGeneration, signInGeneration, WIPE_PENDING_KEY } from './lib/signedOut';
import { recoveryDecision, linkKey, isTransientLinkError, unsyncedCount, authLinkKind } from './lib/recoveryFlow';
import { parseAppleReturn } from './lib/appleWebCheck';
import ResetPasswordScreen from './screens/ResetPasswordScreen';
import FoodChatScreen from './screens/FoodChatScreen';
import { initPurchases, logOutPurchases } from './lib/purchases';
import { registerReminderRefresh } from './lib/backgroundTasks';
import { launchedInBackground, watchForeground, holdUrls, sharedUrlsToHandle } from './lib/foregroundGate';
import { clearWidgetDataNow } from './lib/widgetBridge';
import { handleWidgetUrl, startWidgetSync, scheduleWidgetRefresh, drainWidgetQueueNow } from './lib/widgetRuntime';
import { parseWidgetUrl } from './lib/widgetLinks';
import { initNotifications, flushPushForget, askPermissionForArrivedProtocols, syncAllNotifications, watchExactAlarms, cancelAllNotifications, dismissAllNotifications, registerPushToken, RC_START_KEY } from './lib/notifications';
import { getRealityStart, runRealityMigration, clearRealityDeviceFlags } from './lib/realityCheck';
import { notifTapTarget, responseKey } from './lib/notificationPlan';
import { readAppLanguage } from './lib/appLanguage';
import { consumeIntentionalSignOut } from './lib/authIntent';
import { LanguageProvider, useLanguage } from './i18n/LanguageContext';
import { ThemeProvider, useTheme } from './lib/theme';
import { installFontMapping, useAppFonts } from './lib/fonts';

// Route every fontWeight in the app to Plus Jakarta Sans. Installed at module
// load, before any component renders.
installFontMapping();
import { initDatabase, clearLocalDatabase, getLocalDataUserId, getDB } from './lib/database';
// Profile synced (docs/specs/profile-synced.md): the gates read the profile from the synced table.
import { withProfile, ensureProfileCopy, flushProfileEdits, startProfileEditFlush, useDroppedProfileEdit } from './lib/profile';
import { firstSyncGate } from './lib/firstSyncGate';
import { startSyncEngine, stopSyncEngine, fullImportFromCloud, isLocalDBEmpty, requestSync, addSyncListener, waitForSyncIdle, runSyncExclusive } from './lib/sync';
import { isForegroundStale } from './lib/stillGoingGate';
import { bootView, bootTabTarget, lastSignedInUser } from './lib/todaySkeleton';
import { loadTodayLayout, forgetTodayLayout } from './lib/todayLayoutStore';
import { TodayOpening } from './screens/components/TodaySkeleton';

// ErrorBoundary renders outside LanguageProvider, so it carries its own
// dependency-free translations for the crash screen.
const ERROR_BOUNDARY_STRINGS = {
  en: { title: 'Something went wrong', message: 'The app encountered an unexpected error. Please restart DoseTrace.', retry: 'Try Again' },
  es: { title: 'Algo salió mal', message: 'La aplicación encontró un error inesperado. Por favor, reinicia DoseTrace.', retry: 'Reintentar' },
  pt: { title: 'Algo deu errado', message: 'O aplicativo encontrou um erro inesperado. Por favor, reinicie o DoseTrace.', retry: 'Tentar novamente' },
  fr: { title: 'Un problème est survenu', message: "L'application a rencontré une erreur inattendue. Veuillez redémarrer DoseTrace.", retry: 'Réessayer' },
  de: { title: 'Etwas ist schiefgelaufen', message: 'Die App ist auf einen unerwarteten Fehler gestoßen. Bitte starte DoseTrace neu.', retry: 'Erneut versuchen' },
  it: { title: 'Qualcosa è andato storto', message: "L'app ha riscontrato un errore imprevisto. Riavvia DoseTrace.", retry: 'Riprova' },
};

// Final review 2026-10-20: does this sync event change what the reminders are planned from? An
// import always does; a pass only when it pulled dose logs, protocols, vials or food logs, or the open
// reality check changed (openCheckChanged).
function syncTouchesReminders(e, openCheckChanged) {
  const REMINDER_TABLES = ['dose_logs', 'protocols', 'vials', 'food_logs'];
  if (!e) return false;
  if (e.type === 'import_complete') return true;
  if (e.type !== 'sync_complete') return false;
  return !!openCheckChanged || (Array.isArray(e.changed) && e.changed.some((t) => REMINDER_TABLES.includes(t)));
}

class ErrorBoundary extends React.Component {
  state = { hasError: false, lang: 'en' };
  static getDerivedStateFromError() { return { hasError: true }; }
  componentDidMount() {
    // Best-effort language detection — must never throw on the error path.
    try {
      // Gate B F8: the one language rule (lib/appLanguage: the stored choice, else the phone's).
      readAppLanguage()
        .then(lang => {
          if (lang && ERROR_BOUNDARY_STRINGS[lang]) this.setState({ lang });
        })
        .catch(() => {});
    } catch {
      // ignore — fall back to English
    }
  }
  render() {
    if (this.state.hasError) {
      const str = ERROR_BOUNDARY_STRINGS[this.state.lang] || ERROR_BOUNDARY_STRINGS.en;
      return (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#fff', padding: 32 }}>
          <Text style={{ fontSize: 24, fontWeight: '700', marginBottom: 12 }}>{str.title}</Text>
          <Text style={{ fontSize: 14, color: '#666', textAlign: 'center', marginBottom: 24 }}>
            {str.message}
          </Text>
          <TouchableOpacity
            onPress={() => this.setState({ hasError: false })}
            style={{ backgroundColor: '#185FA5', paddingHorizontal: 24, paddingVertical: 12, borderRadius: 8 }}
          >
            <Text style={{ color: '#fff', fontWeight: '600' }}>{str.retry}</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return this.props.children;
  }
}

import TodayScreen from './screens/TodayScreen';
import ProtocolsScreen from './screens/ProtocolsScreen';
import LogScreen from './screens/LogScreen';
import SettingsScreen from './screens/SettingsScreen';
import AuthScreen from './screens/AuthScreen';
import OnboardingFlowScreen from './screens/OnboardingFlowScreen';
import FAQScreen from './screens/FAQScreen';
import TeamMessagesScreen from './screens/TeamMessagesScreen';
import ReferralCodeScreen from './screens/ReferralCodeScreen';
import ReminderCheckScreen from './screens/ReminderCheckScreen';
import WidgetSettingsScreen from './screens/WidgetSettingsScreen';
import BodyScreen from './screens/BodyScreen';
import JourneyScreen from './screens/JourneyScreen';
import PaywallScreen from './screens/PaywallScreen';
import EntryOfferScreen from './screens/EntryOfferScreen';
import { applyOnboardingDraft, keepOnboardingDraft, discardOnboardingDraft, builderShouldShow, markBuilderShown, saveBuilderProtocol } from './lib/onboardingApp';
import { freeProtocolLimit } from './lib/freePlan'; // OB-28: 1 for a new account, 3 for one made before the rule
import { pluralKey } from './lib/plural';
import { syncAccountReferral, checkPlayReferrerOnce } from './lib/referralSync';
import AgeConfirmScreen from './screens/AgeConfirmScreen';
import { needsAdultConfirmation } from './lib/adultGate';
import { usePendingGate, useGateToast, withPendingAnswer, startPendingGateFlush, flushPendingGate } from './lib/pendingGateStore';
import { SheetToast } from './screens/components/BodySheets';
import { DTSheet as BaseDTSheet } from './screens/components/ProtocolParts';
import SerumCurveScreen from './screens/SerumCurveScreen';
import ProgressScreen from './screens/ProgressScreen';
import AppSearchScreen from './screens/AppSearchScreen';

// A-206 (founder 2026-11-01): the iPhone draws the same glass bar as Android (components/GlassTabBar).
const Tab = createBottomTabNavigator();
const Stack = createStackNavigator();

// ── Tab-bar line icons ─────────────────────────────────────────
// Clean monochrome SVG icons that tint with the accent. Active tabs get a
// filled glyph, inactive a stroked outline — consistent weight across all four
// (replaces the old mismatched emoji set).
function TodayGlyph({ color, focused }) {
  // Four rounded squares — filled when active, outlined when not.
  return (
    <Svg width={23} height={23} viewBox="0 0 24 24" fill="none">
      {[[3, 3], [14, 3], [3, 14], [14, 14]].map(([x, y], i) => (
        <Rect key={i} x={x} y={y} width={7} height={7} rx={2.2}
          fill={focused ? color : 'none'} stroke={color} strokeWidth={focused ? 0 : 1.9} />
      ))}
    </Svg>
  );
}
function ProtocolsGlyph({ color, focused }) {
  // Capsule / pill.
  return (
    <Svg width={23} height={23} viewBox="0 0 24 24" fill="none">
      <Path d="M10.5 20.5 20.5 10.5a5.66 5.66 0 0 0-8-8L2.5 12.5a5.66 5.66 0 0 0 8 8Z"
        stroke={color} strokeWidth={focused ? 2.2 : 1.9} strokeLinejoin="round"
        fill={focused ? color : 'none'} fillOpacity={focused ? 0.16 : 0} />
      <Path d="M8.5 8.5 15.5 15.5" stroke={color} strokeWidth={focused ? 2.2 : 1.9} strokeLinecap="round" />
    </Svg>
  );
}
function BodyGlyph({ color, focused }) {
  // Person / torso.
  return (
    <Svg width={23} height={23} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={7.5} r={3.6}
        fill={focused ? color : 'none'} stroke={color} strokeWidth={focused ? 0 : 1.9} />
      <Path d="M5 20v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1"
        stroke={color} strokeWidth={focused ? 2.2 : 1.9} strokeLinecap="round"
        fill={focused ? color : 'none'} fillOpacity={focused ? 0.16 : 0} />
    </Svg>
  );
}
function JourneyGlyph({ color, focused }) {
  // Milestone flag — the "am I on track" journey.
  return (
    <Svg width={23} height={23} viewBox="0 0 24 24" fill="none">
      <Path d="M6 21 V4" stroke={color} strokeWidth={focused ? 2.2 : 1.9} strokeLinecap="round" />
      <Path d="M6 4.5 C9.5 2.8 13 6.2 17.5 4.5 L17.5 10.5 C13 12.2 9.5 8.8 6 10.5 Z"
        stroke={color} strokeWidth={focused ? 2.2 : 1.9} strokeLinejoin="round"
        fill={focused ? color : 'none'} fillOpacity={focused ? 0.16 : 0} />
    </Svg>
  );
}
function SettingsGlyph({ color, focused }) {
  // Gear.
  return (
    <Svg width={23} height={23} viewBox="0 0 24 24" fill="none">
      <Path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2Z"
        stroke={color} strokeWidth={focused ? 2 : 1.7} strokeLinejoin="round"
        fill={focused ? color : 'none'} fillOpacity={focused ? 0.14 : 0} />
      <Circle cx={12} cy={12} r={3} stroke={color} strokeWidth={focused ? 2 : 1.7}
        fill={focused ? color : 'none'} fillOpacity={focused ? 0.5 : 0} />
    </Svg>
  );
}

function TabIcon({ Glyph, focused }) {
  const { colors } = useTheme();
  return <Glyph color={focused ? colors.ink : colors.ink3} focused={focused} />; // Graduated: active = ink, never blue
}

// The five tabs; the real app and its opening (BootTabs, A-135) draw the same bar from these.
const tabDefs = (t) => [
  { name: 'Today', label: t('tab_today'), Glyph: TodayGlyph, component: TodayScreen },
  { name: 'Protocols', label: t('tabbar_protocols'), Glyph: ProtocolsGlyph, component: ProtocolsScreen },
  { name: 'Journey', label: t('tab_journey'), Glyph: JourneyGlyph, component: JourneyScreen },
  { name: 'Body', label: t('tab_body'), Glyph: BodyGlyph, component: BodyScreen },
  { name: 'Settings', label: t('tabbar_settings'), Glyph: SettingsGlyph, component: SettingsScreen },
];
const TAB_NAMES = tabDefs(() => '').map((tab) => tab.name);

const TAB_SCREEN_OPTIONS = { headerShown: false };

// A-206: the opening (BootTabs) draws the floating glass bar in its tab navigator, on both platforms.
const GLASS_TAB_BAR = (props) => <GlassTabBar {...props} />;
// The real app's tab navigator draws no bar: MainStack draws it under every screen (MainBar).
const NO_TAB_BAR = () => null;

// One tab's label and icon (the glass bar draws the glyph components).
function tabOptions(tab) {
  return { tabBarLabel: tab.label, tabBarIcon: ({ focused }) => <TabIcon Glyph={tab.Glyph} focused={focused} /> };
}

function MainTabs() {
  const { t } = useLanguage();
  const tabs = tabDefs(t);
  return (
    <Tab.Navigator screenOptions={TAB_SCREEN_OPTIONS} tabBar={NO_TAB_BAR}>
      {tabs.map(tab => (
        <Tab.Screen
          key={tab.name}
          name={tab.name}
          component={tab.component}
          options={tabOptions(tab)}
        />
      ))}
    </Tab.Navigator>
  );
}

// A-206 (founder 2026-11-01: "não deixa a barra oculta em momento algum, tanto no Android quanto no
// iPhone"): ONE glass bar under every screen of the main stack — the tabs and the screens opened from
// them (Dose accumulation, the dose log, Progress, FAQ, team messages, reminder check, Premium, the
// food chat). It sits outside the stack's cards, so it never slides, shrinks or hides; the screens end
// above it. The chosen tab is the one under the stack; a tap on any tab (the chosen one too) closes the
// screens opened over the tabs and shows that tab.
function MainBar({ stackState, navigation, descriptors: stackDescriptors }) {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const tabs = tabDefs(t);
  const bar = mainBarState(stackState, tabs.map((tab) => tab.name), stackDescriptors);
  const descriptors = {};
  tabs.forEach((tab) => { descriptors[tab.name] = { options: tabOptions(tab) }; });
  const barNav = {
    emit: ({ target }) => { mainBarPress(navigation, bar, target); return { defaultPrevented: true }; },
    navigate: () => {},
  };
  return <GlassTabBar state={bar} descriptors={descriptors} navigation={barNav} insets={insets} />;
}

function MainStackLayout({ state, navigation, descriptors, children }) {
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>{children}</View>
      <MainBar stackState={state} navigation={navigation} descriptors={descriptors} />
    </View>
  );
}

// OB-9: from the entry offer (or the builder) to her first choice; a tab is under the stack already
// (navigate pops back to it), another screen replaces the offer.
function goLanding(navigation, landing) {
  if (landing && landing.screen === 'MainTabs') navigation.navigate('MainTabs', landing.params);
  else if (landing && landing.screen) navigation.replace(landing.screen, landing.params);
  else if (navigation.canGoBack()) navigation.goBack();
  else navigation.navigate('MainTabs');
}

// OB-26: the builder route — the onboarding screen in builder mode. Saving writes the protocol through
// the one save (lib/onboardingApp saveBuilderProtocol) and opens the entry offer; "Agora não" closes.
function ProtocolBuilderRoute({ navigation, route }) {
  const { language } = useLanguage();
  const p = (route && route.params) || {};
  const user = { id: p.userId, user_metadata: { tracking_types: Array.isArray(p.tracking) ? p.tracking : [], primary_goal: p.goals || '' } };
  const busy = useRef(false);
  const done = async (protocol) => {
    if (!protocol) { goLanding(navigation, null); return; }
    if (busy.current) return;
    busy.current = true;
    try {
      const r = await saveBuilderProtocol({ id: p.userId }, protocol, language);
      navigation.replace('EntryOffer', { protocolName: r.protocolName, protocolSummary: r.protocolSummary, landing: r.landing, freeProtocols: r.freeProtocols });
    } catch {
      busy.current = false;
      goLanding(navigation, null); // nothing half-written: the one save runs in one transaction
    }
  };
  return <OnboardingFlowScreen session={{ user }} mode="builder" onBuilderDone={done} />;
}

function MainStack() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }} layout={(props) => <MainStackLayout {...props} />}>
      <Stack.Screen name="MainTabs" component={MainTabs} />
      <Stack.Screen name="Log" component={LogScreen} />
      <Stack.Screen name="SerumCurve" component={SerumCurveScreen} />
      <Stack.Screen name="Progress" component={ProgressScreen} />
      <Stack.Screen name="FAQ" component={FAQScreen} />
      <Stack.Screen name="TeamMessages" component={TeamMessagesScreen} />
      <Stack.Screen name="ReferralCode" component={ReferralCodeScreen} />
      <Stack.Screen name="ReminderCheck" component={ReminderCheckScreen} />
      <Stack.Screen name="WidgetSettings" component={WidgetSettingsScreen} />
      <Stack.Screen name="Paywall" component={PaywallScreen} />
      {/* The entry offer right after the account (docs/design/onboarding-offer.html); its end opens
          her first choice of "Como o DoseTrace pode ajudar você?" (OB-9, route.params.landing). */}
      <Stack.Screen name="EntryOffer" options={{ gestureEnabled: false }}>
        {(props) => <EntryOfferScreen {...props} onFinish={() => goLanding(props.navigation, props.route.params && props.route.params.landing)} />}
      </Stack.Screen>
      {/* OB-26: an account 15+ days old that never created a protocol builds it with the onboarding's
          own protocol screens (mode builder), once, then the entry offer. */}
      <Stack.Screen name="ProtocolBuilder" component={ProtocolBuilderRoute} options={{ gestureEnabled: false }} />
      {/* App search "Buscar no DoseTrace" (docs/specs/app-search.md, B2): opened by the magnifier of
          the five tab roots; a place replaces it, a text opens over it. The stack's own transition, as
          every screen opened from a tab (sim 2026-11-04: the fade stayed see-through when opened from
          My Body). */}
      <Stack.Screen name="AppSearch" component={AppSearchScreen} />
      {/* The ONE food chat (FL-31/32/37): Today's hero, Journey's hero and the 8 PM
          reminder all open it. Journey redesign part 21 (founder 2026-10-02): full screen,
          sliding up from the bottom (no iOS sheet with the screen behind peeking above);
          swipe down or Done to close. */}
      <Stack.Screen name="FoodChat" component={FoodChatScreen} options={{ gestureEnabled: false, cardStyleInterpolator: CardStyleInterpolators.forVerticalIOS }} />
    </Stack.Navigator>
  );
}

// Rendered inside ThemeProvider so it can theme the status bar + navigation
// chrome (fixes white flashes during transitions in dark mode).
function ThemedRoot({ session, navigationRef, onNavReady, recovery, onRecoveryDone, switchAsk, onSwitchContinue, onSwitchCancel, onSwitchClose, justConfirmed, onConfirmedShown, linkFailed, onLinkFailedShown, seenOnboarding, onFinishOnboarding, onBackToOnboarding, authEntry, device, deviceHeld, noticeHold, onDeviceSheetClose, onVerdictContinue, onVerdictRetry, onUseHere, onAskSignOut, onNoticeSeen, switchSignOut, onSwitchSignOutClose, accountHeld, accountAsk, onAccountSave, onAccountDiscard, onAccountRetry, onAccountAskClose, obAsk, onObKeep, onObDiscard, onObPremium, onObClose }) {
  const { colors, isDark, mode: themeMode } = useTheme();
  // A-194: the Fold's taskbar area under the tab bar shows the window background (Android).
  useEffect(() => { setWindowBackground(colors.ground); }, [colors.ground]);
  const { t, language, timeFormat } = useLanguage();
  // Widget: the snapshot follows data changes, the app coming to the front and Premium (lib/widgetRuntime), and the
  // app's own language, time format and Claro/Escuro/Sistema choice (written into it, R13). Android also writes the
  // widget's own taps kept while the app was closed.
  useEffect(() => { const off = startWidgetSync(); drainWidgetQueueNow().catch(() => {}); return off; }, []);
  useEffect(() => { scheduleWidgetRefresh(800); }, [themeMode, language, timeFormat]);
  // DV-114 (DL-92): an 18+ or profile answer given offline is kept on this phone (lib/pendingGate) —
  // the gates read the account with that answer laid over it (same account only), so the person goes
  // on into the app; the toast says it goes to the account when the internet is back.
  const gateAnswer = usePendingGate(session && session.user ? session.user.id : null);
  const gateToast = useGateToast(t);
  // Profile synced (PS-4): the account_profile table laid over user_metadata (lib/profile).
  // Read once per render (Gate B nit).
  const profiledUser = session ? withProfile(session.user) : null;
  const gateUser = session ? withPendingAnswer(profiledUser, gateAnswer.pending) : null;
  const gated = (u) => !isProfileComplete(u) || needsAdultConfirmation(u && u.user_metadata);

  // DV-242 (AD-102 = B): another account signed in over a previous account's changes never backed
  // up. Locked: the person picks one of the two (lib/accountGuard).
  // OB-23 / OP-2: an existing account signed in with a protocol built in the onboarding — keep or
  // discard (never a silent duplicate); at the free limit, Premium or discard (never above it).
  const obSheet = obAsk ? (obAsk.kind === 'limit'
    ? { title: t('ob_limit_title'), body: t(pluralKey('ob_limit_body', obAsk.n, language)).replace('{n}', String(obAsk.n)).replace('{name}', obAsk.name), locked: true,
      buttons: [{ label: t('ob_limit_premium'), kind: 'primary', onPress: onObPremium }, { label: t('ob_keep_discard'), kind: 'secondary', onPress: onObDiscard }] }
    : { title: t('ob_keep_title'), body: t('ob_keep_body').replace('{name}', obAsk.name), locked: true,
      buttons: [{ label: t('ob_keep_yes'), kind: 'primary', onPress: onObKeep }, { label: t('ob_keep_discard'), kind: 'secondary', onPress: onObDiscard }] }) : null;
  const accountSheet = accountAsk
    ? accountAskSheet(t, { previous: accountAsk.previous, error: !!accountAsk.error, unreadable: !!accountAsk.unreadable, onSave: onAccountSave, onDiscard: onAccountDiscard, onRetry: onAccountRetry, onSignOut: onAccountSave })
    : null;

  // Signup confirmation came back through the deep link — the user has no other way to
  // know it worked, so say so; an emailed link that could not be used (expired, used, or
  // opened on another phone) says so too instead of doing nothing (journey review
  // 2026-10-03). Both are DoseTrace sheets (PA-66).
  // A reset link for ANOTHER account than the one signed in asks first, naming both (PA-75).
  // A confirm link that cannot be exchanged says the address may already be confirmed (the
  // server confirms it before redirecting — Gate B).
  // Panel 219 (founder 2026-12-03): a reset or confirm link that failed — "Link expirado" with "Enviar novo
  // link" to the address of that attempt (lib/linkExpired); the answer of the send is the next sheet.
  const [linkResult, setLinkResult] = useState(null);
  const [signInAsk, setSignInAsk] = useState(0);
  const onLinkSend = (kind, email) => {
    sendNewLink({ t, kind, email, deps: { sendPasswordReset, sendSignupConfirmation } }).then(setLinkResult).catch(() => {});
  };
  const onLinkSignIn = (email) => {
    if (email) setAuthDraft(email);
    onFinishOnboarding && onFinishOnboarding('signin');
    setSignInAsk((n) => n + 1);
  };
  // One config per failed link (memo): a re-render of the root never resets what the person typed in the field.
  const expiredSheet = useMemo(() => (linkFailed === 'reset' || linkFailed === 'confirm'
    ? linkExpiredSheet({ t, kind: linkFailed, email: linkEmail(linkFailed), onSend: onLinkSend, onSignIn: onLinkSignIn })
    : null), [linkFailed, t]); // eslint-disable-line react-hooks/exhaustive-deps
  const linkSheet = switchAsk
    ? {
      icon: 'alert',
      title: t('reset_switch_title'),
      body: t('reset_switch_msg').replace('{link}', switchAsk.pending.email || '').split('{current}').join(switchAsk.current || ''),
      buttons: [{ label: t('cancel'), kind: 'secondary', onPress: onSwitchCancel }, { label: t('reset_switch_continue'), kind: 'primary', onPress: onSwitchContinue }],
    }
    : justConfirmed
      ? { icon: 'check', title: t('confirm_email_done_title'), body: t('confirm_email_done_msg'), buttons: [{ label: t('ok'), kind: 'primary' }] }
      : linkResult
        ? linkResult
        : linkFailed
          ? (linkFailed === 'signout_failed'
            // The reset-link account switch could not sign the other account out: "Couldn't sign out".
            // DV-233: error sheets — the warning triangle (lib/errorSheet); the switch question above keeps its glyph.
            ? errorSheet(t, 'signout', t('settings_signout_failed_body'))
            : expiredSheet)
          : null;
  // Closing a sheet only hides it; the buttons carry the actions (DTSheet runs them after).
  const closeLinkSheet = () => {
    if (switchAsk) onSwitchClose && onSwitchClose();
    else if (justConfirmed) onConfirmedShown && onConfirmedShown();
    else if (linkResult) setLinkResult(null);
    else onLinkFailedShown && onLinkFailedShown();
  };

  // A-119 (approved pictures docs/design/a119-*.html): the account's device sheets, before any other.
  //   screen 2 / 2b / account deleted — the server confirmed this phone lost the account: locked, on
  //     any route, signed in or not (the verdict was stored before anything was wiped);
  //   screen 4 — another device holds the account and this phone never signed in while it did:
  //     locked, while signed in;
  //   the sign-out sheet of the reset-link account switch (screens 3 / 3b / 5a / 5b);
  //   screen 1 / 1b — the takeover notice: once, on Main only (after the 18+ and profile steps).
  const onMain = !!session && !recovery && !accountHeld && !gated(gateUser);
  const dev = device || {};
  // The one sign-out sheet (the reset-link switch, screen 4's "Sign out of this phone") comes before
  // screen 4 itself, which shows again when the person stays.
  // Gate B F1: while another account's local data holds this one (DV-242), the cross-account sheet
  // wins — no device sheet's wipe ever runs over the other account's unsent rows.
  const deviceSheet = deviceHeld || accountHeld ? null
    : dev.verdict ? verdictSheet({ t, language, timeFormat, verdict: dev.verdict, onContinue: onVerdictContinue, onRetry: onVerdictRetry })
      : switchSignOut ? signOutSheet({ t, language, timeFormat, offline: switchSignOut.r.offline, summary: switchSignOut.r.summary, lastBackup: switchSignOut.r.lastBackup, onAnyway: switchSignOut.onAnyway, onStay: switchSignOut.onStay })
        : dev.ask && session && dev.ask.userId === session.user.id ? askSheet({ t, language, timeFormat, ask: dev.ask, onUseHere, onSignOut: onAskSignOut })
          : dev.notice && onMain && dev.notice.userId === session.user.id ? noticeSheet({ t, language, timeFormat, notice: dev.notice, onOk: onNoticeSeen })
            : null;
  // D-1 (lib/rootSheet): every device sheet's button holds the slot until its action has ended — the sign-out
  // sheet's too (screen 4 under it took the slot back and swallowed "Sign out anyway"); its actions release it.
  const closeDeviceSheet = () => {
    const close = deviceSheetClose({ switchSignOut, verdict: dev.verdict });
    if (close.hold) onDeviceSheetClose && onDeviceSheetClose();
    if (close.dropSwitch) onSwitchSignOutClose && onSwitchSignOutClose();
  };
  // D-1: no link sheet ("E-mail confirmado") takes the root slot while a device sheet's action is pending or
  // running — it did, and "Sair deste celular" never ran (__tests__/d1DeviceSheetSignOut).
  const rootSheet = rootSheetConfig({ deviceSheet, linkSheet, deviceHeld, linkFirst: linkFailed === 'signout_failed' && !!dev.verdict });

  // Takeover notice / any root sheet pending: a feature-discovery sheet waits (never two Modals at once, iOS).
  const rootPendingNow = rootSheetPendingNow({ rootSheet, accountSheet, deviceHeld, noticeHold: noticeHold, noticePending: !!(dev.notice && session && dev.notice.userId === session.user.id) });
  useEffect(() => { setRootSheetPending(rootPendingNow); return () => setRootSheetPending(false); }, [rootPendingNow]);
  useEffect(() => { setRootDeviceHeld(!!deviceHeld); return () => setRootDeviceHeld(false); }, [!!deviceHeld]);

  // A-127 (picture docs/design/a127-update-notice.html): below the minimum version — the founder's
  // per-platform minimum or A-119's server floor (DT003) — one full screen that cannot be closed,
  // over everything, signed in or not; nothing is deleted. Below the latest — the invitation, at app
  // open, on the tabs only, never over another sheet (components/useUpdateNotice).
  const upd = useUpdateNotice({ session, onMain, language, navigationRef, blocked: !!(deviceSheet || linkSheet || accountSheet) });

  // Gate B 2026-11-24 (docs/specs/profile-synced.md PS-26): an Edit profile edit kept on this phone that the
  // account refused for good (not A-119, not "try later") was cleared — once, on Main, never over another
  // sheet, the app's error sheet says so and "Edit profile" reopens it filled with what was typed.
  const droppedEdit = useDroppedProfileEdit(session && session.user ? session.user.id : null);
  const openEditProfileWith = (values) => {
    const nav = navigationRef && navigationRef.current;
    if (!nav || !values) return;
    nav.navigate('Main', { screen: 'MainTabs', params: { screen: 'Settings', params: { search: { target: 'profile', values, n: Date.now() } } } });
  };
  const droppedSheet = droppedEdit.values && onMain && !deviceSheet && !linkSheet && !accountSheet && !obSheet && !upd.invite
    ? errorSheet(t, 'profileEdit', t('profile_edit_refused_body'), {
      buttons: [
        { label: t('profile_edit_refused_later'), kind: 'secondary' },
        { label: t('profile_edit_title'), kind: 'primary', onPress: () => openEditProfileWith(droppedEdit.values) },
      ],
    })
    : null;
  // UN-8 (founder 2026-10-20): the required screen offers the Settings row "Baixar meus dados" while signed in — the
  // ONE export of Settings (lib/accountActions exportMyData), one at a time; its answer (no share
  // sheet on the phone, or an error) in a DoseTrace sheet over the screen. Nothing is deleted.
  const requiredExportRef = useRef(null);
  if (!requiredExportRef.current) requiredExportRef.current = createRequiredExport();
  const [requiredExporting, setRequiredExporting] = useState(false);
  const [requiredExportSheet, setRequiredExportSheet] = useState(null);
  const onRequiredExport = () => {
    if (requiredExportRef.current.busy()) return;
    setRequiredExporting(true);
    requiredExportRef.current.run({ user: session && session.user, t, exportMyData })
      .then((sheet) => { if (sheet) setRequiredExportSheet(sheet); })
      .catch(() => {})
      .finally(() => setRequiredExporting(false));
  };
  const updateRequired = upd.required;
  if (updateRequired) {
    return (
      <>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <UpdateRequiredScreen reason={updateRequired.reason} onUpdate={upd.onRequiredUpdate} onExport={session && session.user ? onRequiredExport : null} exporting={requiredExporting} />
        <DTSheet config={requiredExportSheet} onClose={() => setRequiredExportSheet(null)} />
      </>
    );
  }

  const navTheme = navThemeFor(colors, isDark);
  return (
    // A-204: one view for the whole app (every screen; each Modal has its own, PresenceModal): a tap
    // away from the field being typed closes the keyboard (components/tapAwayKeyboard).
    <View style={{ flex: 1 }} {...tapAwayProps}>
    <NavigationContainer ref={navigationRef} theme={navTheme} onReady={onNavReady} onStateChange={() => { if (onNavReady) onNavReady(); upd.poke(); }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {recovery ? (
          // Opened from a password-reset email: force the set-new-password step
          // even though the code exchange already created a session, so the user
          // can't be silently dropped into the app with the old password.
          <Stack.Screen name="ResetPassword">
            {() => <ResetPasswordScreen recovery={recovery} onDone={onRecoveryDone} />}
          </Stack.Screen>
        ) : !session ? (
          seenOnboarding ? (
            // Returning / signed-out: the auth screen only (sign in or create).
            // The old multi-step OnboardingScreen was deleted — the value-first
            // intro below is the single onboarding, and AuthScreen the single
            // auth surface.
            <Stack.Screen name="Auth">
              {() => <AuthScreen onBack={onBackToOnboarding} initialMode={authEntry.mode} signInAsk={signInAsk} />}
            </Stack.Screen>
          ) : (
            // First launch: the value-first intro flow collects the profile
            // (name / birthday / gender / goal / activity) BEFORE an account
            // exists and stashes it locally. onDone marks it seen and drops the
            // user onto AuthScreen; applyPendingProfile writes the stash to the
            // account right after SIGNED_IN.
            <Stack.Screen name="OnboardingFlow">
              {() => <OnboardingFlowScreen onDone={onFinishOnboarding} />}
            </Stack.Screen>
          )
        ) : accountHeld ? (
          // DV-242: the local data still belongs to another account — an empty screen (the boot
          // ground) under the sheet, so this account never sees it; nothing syncs meanwhile.
          <Stack.Screen name="AccountHold" component={BootEmpty} />
        ) : !gateAnswer.ready && gated(profiledUser) ? (
          // DV-114: the phone's pending answer is not read yet (a moment at start) — the empty ground,
          // so a gate it already answered never flashes.
          <Stack.Screen name="GateWait" component={BootEmpty} />
        ) : !isProfileComplete(gateUser) ? (
          // A session with an incomplete profile — every Apple/Google sign-in, or a
          // returning account missing a now-required field — completes it through the
          // SAME onboarding flow (signed-in mode: prefilled, only the missing steps,
          // writes straight to the account). On save, the USER_UPDATED auth event
          // refreshes `session` and this gate clears. (Replaces CompleteProfileScreen.)
          <Stack.Screen name="CompleteProfile">
            {() => <OnboardingFlowScreen session={session} />}
          </Stack.Screen>
        ) : needsAdultConfirmation(gateUser.user_metadata) ? (
          // An old account whose stored birth year makes it under 18 confirms once that the
          // user is 18 or older (founder 2026-10-03). Until then the app stays behind this
          // sheet — export, delete and sign out are offered; nothing is deleted automatically.
          <Stack.Screen name="AgeConfirm">
            {() => <AgeConfirmScreen session={session} />}
          </Stack.Screen>
        ) : (
          <Stack.Screen name="Main" component={MainStack} />
        )}
      </Stack.Navigator>
      <DTSheet config={rootSheet} onClose={rootSheet === deviceSheet ? closeDeviceSheet : closeLinkSheet} />
      {/* DV-242: the cross-account sheet; A-119's device sheets come before it (one locked sheet at a time).
          One sheet at a time (2026-12-03): the cross-account and the onboarding keep / limit sheets also wait
          for a link sheet ("E-mail confirmado") to close — never two stacked (__tests__/obSheetQueue). */}
      <DTSheet config={deviceSheet || linkSheet ? null : accountSheet} onClose={() => onAccountAskClose && onAccountAskClose()} />
      <DTSheet config={deviceSheet || linkSheet || accountSheet ? null : obSheet} onClose={() => onObClose && onObClose()} />
      <DTSheet config={droppedSheet} onClose={droppedEdit.forget} />
      <UpdateInviteSheet config={deviceSheet || linkSheet ? null : upd.invite} onUpdate={upd.onUpdate} onLater={upd.onLater} />
      <UpdateReadyBar visible={upd.ready} onRestart={upd.onRestart} />
    </NavigationContainer>
    <SheetToast text={gateToast} />
    </View>
  );
}

function navThemeFor(colors, isDark) {
  const base = isDark ? DarkTheme : DefaultTheme;
  return {
    ...base,
    colors: {
      ...base.colors,
      background: colors.bg,
      card: colors.card,
      text: colors.text,
      border: colors.border,
      primary: colors.accent,
    },
  };
}

// A-135 (founder 2026-10-17, picture a135-today-skeleton): while the app starts after a signed-in
// session, it already shows Today — the real tab bar (same options) over Today's opening skeleton
// (TodayOpening); the other tabs are empty and taps wait until the app is up. When the start ends,
// the real Today draws the same header and blocks in the same place.
function BootEmpty() {
  const { colors } = useTheme();
  return <View style={{ flex: 1, backgroundColor: colors.ground }} />;
}

// A-135 council (2): a tab tapped here does not navigate (the app is not up yet) but is remembered
// (onTabTap); the real app opens on the last one when the start ends (App onRootNavReady).
function BootTabs({ onTabTap }) {
  const { t } = useLanguage();
  const { colors, isDark } = useTheme();
  return (
    <NavigationContainer theme={navThemeFor(colors, isDark)}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Tab.Navigator screenOptions={TAB_SCREEN_OPTIONS} tabBar={GLASS_TAB_BAR} screenListeners={({ route }) => ({ tabPress: (e) => { e.preventDefault(); if (onTabTap) onTabTap(route.name); } })}>
        {tabDefs(t).map((tab) => (
          <Tab.Screen
            key={tab.name}
            name={tab.name}
            component={tab.name === 'Today' ? TodayOpening : BootEmpty}
            options={{ ...tabOptions(tab), preventsDefault: true }}
          />
        ))}
      </Tab.Navigator>
    </NavigationContainer>
  );
}

// The loading gate's screen (lib/todaySkeleton bootView): Today's opening after a signed-in
// session; the full-screen spinner when the last session was not signed in (welcome / sign in
// keep what they had); a plain ground for the few ms before the mould, fonts, language and theme
// are read (never English or the wrong theme first).
function BootScreen({ lastUser, fontsLoaded, onTabTap }) {
  const { ready: langReady } = useLanguage();
  const { ready: themeReady, colors } = useTheme();
  const view = bootView({ lastUser, fontsLoaded, langReady, themeReady });
  if (view === 'spinner') return <ThemedLoading />;
  if (view === 'today') return <BootTabs onTabTap={onTabTap} />;
  return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
}

function ThemedLoading() {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bg }}>
      <ActivityIndicator size="large" color={colors.accent} />
    </View>
  );
}

function AppMain() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  // DM-27: the sheet drafts the phone kept for this user (an app the OS killed gets them back); a plain read after the render, never in the auth callback.
  // The first start waits for that read (a few ms, at most 1.5 s) before the app shows, so every screen finds its drafts from the first frame.
  const draftUserId = session && session.user ? session.user.id : null;
  const [draftsOpenFor, setDraftsOpenFor] = useState(null); // the user whose read finished (or whose 1.5 s ran out)
  const draftsGate = draftsGateOpen({ loading, userId: draftUserId, openFor: draftsOpenFor, ready: draftUserId ? sheetDraftsReady(draftUserId) : false }); // derived in the render: no frame of the signed-in tree before the boot screen
  useEffect(() => {
    if (loading || !draftUserId) return undefined;
    let alive = true;
    const open = () => { if (alive) setDraftsOpenFor(draftUserId); };
    const timer = setTimeout(open, 1500); // never stuck: the timer always opens
    hydrateSheetDrafts(draftUserId).then(() => { clearTimeout(timer); open(); });
    return () => { alive = false; clearTimeout(timer); };
  }, [loading, draftUserId]);
  // A password-reset link opened in an isolated client (lib/recoveryLink): the pending
  // recovery while the user sets the new password; it survives an app kill for an hour.
  const [recovery, setRecovery] = useState(null);
  const [switchAsk, setSwitchAsk] = useState(null); // { pending, current } — a link for another account
  const [justConfirmed, setJustConfirmed] = useState(false);
  // D-1 (lib/rootSheet): "E-mail confirmado" waits for the sign-in's device check — never over screen 4 / 2, never
  // after a sign-out.
  const confirmNotice = useRef(null);
  if (!confirmNotice.current) confirmNotice.current = createConfirmNotice();
  const [linkFailed, setLinkFailed] = useState(false); // false | 'reset' | 'confirm' | 'signout_failed'
  // A-119 one active device: the device state (lib/deviceRuntime) — the verdict, the screen-4
  // question, the takeover notice — read at once at start (a stored verdict needs no network) and
  // again whenever it changes. deviceHeld hides the sheet while its button's action runs.
  const [device, setDevice] = useState(null);
  const [deviceHeld, setDeviceHeld] = useState(false);
  // Late takeover notice: from "Usar aqui" until the notice is known / the answer brings none / the cap.
  // Review fix 2: also from the saved takeover marker (a sign-in's takeover queues the same rebuild; device.takeover,
  // read off the UI thread by reloadDevice), released when the notice is known, never re-armed once seen, and
  // after NOTICE_HOLD_CAP_MS as a backstop.
  const [explicitNoticeHold, setNoticeHold] = useState(false);
  const [noticeHoldExpired, setNoticeHoldExpired] = useState(false);
  const [noticeSeenFor, setNoticeSeenFor] = useState(null);
  const noticeUid = session && session.user ? session.user.id : null;
  const noticeKnown = !!(device && device.notice && noticeUid && device.notice.userId === noticeUid);
  useEffect(() => {
    if (noticeKnown) setNoticeSeenFor(noticeUid);
    else if (!noticeUid) setNoticeSeenFor(null);
  }, [noticeKnown, noticeUid]);
  useEffect(() => { if (noticeKnown) setNoticeHold(false); }, [noticeKnown]);
  useEffect(() => { setNoticeHold(false); }, [noticeUid]);
  const holdWanted = takeoverHoldWanted({ explicitHold: explicitNoticeHold, takeover: device && device.takeover, userId: noticeUid, noticeKnown, noticeSeen: noticeSeenFor != null && noticeSeenFor === noticeUid });
  useEffect(() => {
    if (!holdWanted) { setNoticeHoldExpired(false); return undefined; }
    const timer = setTimeout(() => setNoticeHoldExpired(true), NOTICE_HOLD_CAP_MS);
    return () => clearTimeout(timer);
  }, [holdWanted]);
  const noticeHold = holdWanted && !noticeHoldExpired;
  const [switchSignOut, setSwitchSignOut] = useState(null); // the reset-link switch's sign-out sheet
  const switchGuard = useRef(null);
  if (!switchGuard.current) switchGuard.current = createBusyGuard();
  const reloadDevice = useCallback(() => { readDeviceState().then(setDevice).catch(() => {}); }, []);
  // D-1: a device sheet's action ended — the root sheet slot is free again (lib/rootSheet).
  const releaseDeviceSlot = () => { releaseAfterReload({ read: readDeviceState, setDevice, setHeld: setDeviceHeld }); };
  // Gate B (0897a895): "Sign out anyway" holds that slot while it runs; one that never ends frees it after
  // FORCED_SIGNOUT_CEILING_MS and says "Couldn't sign out"; a late success takes that back (lib/rootSheet).
  const forcedSignOut = (run) => {
    const c = forcedSignOutCeiling({
      release: releaseDeviceSlot,
      onTimeout: () => setLinkFailed('signout_failed'),
      onLate: (f) => { if (f && f.blocked === false && !f.failed) setLinkFailed((v) => (v === 'signout_failed' ? false : v)); },
    });
    const timer = setTimeout(() => c.timeout(), FORCED_SIGNOUT_CEILING_MS);
    Promise.resolve().then(run).then((f) => c.done(f), () => c.done(null)).finally(() => clearTimeout(timer)).catch(() => {});
  };
  useEffect(() => {
    const unsub = subscribeDevice(reloadDevice);
    reloadDevice();
    // OD-6: a verdict shown again counts what this phone holds now (a notification "Taken" since).
    deviceFlow().refreshVerdict().then(reloadDevice).catch(() => {});
    return unsub;
  }, [reloadDevice]);
  // AD-96 B copy: the moment this phone first ran 1.3.2 — the curve's one-time notice is only for
  // accounts that had a protocol before it (lib/curveNotice). Fire and forget.
  useEffect(() => { markCurveNoticeSince(); }, []);
  // Creators AP7: on Android the Play Install Referrer is read once per install; a creator code in it
  // is applied before the account exists and goes to the server at sign-in (lib/referralLink).
  useEffect(() => { checkPlayReferrerOnce().catch(() => {}); }, []);
  // DV-242: { previous, pending, userId } while the cross-account sheet is up; guardTick re-reads
  // the local data owner after a discard.
  const [accountAsk, setAccountAsk] = useState(null);
  const [guardTick, setGuardTick] = useState(0);
  const seenLinks = useRef(new Set()); // emailed links already being handled in this run
  // How the auth screen opens: Create account (from the last onboarding step, with the
  // consent box ticked by the four confirmations just made) or Sign in (from the welcome
  // screen). undefined = a returning signed-out user (AuthScreen decides from the stash).
  const [authEntry, setAuthEntry] = useState({ mode: undefined });
  // Whether the first-launch intro flow has been completed. null = not resolved
  // yet; the loading gate below waits for it, so we never flash the welcome
  // screen before the intro (or vice-versa) on first frame.
  const [seenOnboarding, setSeenOnboarding] = useState(null);
  const navigationRef = useRef(null);
  const fontsLoaded = useAppFonts();
  // A-135: the owner of Today's mould = the last signed-in user (undefined until read, null none).
  const [bootUser, setBootUser] = useState(undefined);
  useEffect(() => {
    loadTodayLayout().then((st) => setBootUser(lastSignedInUser(st))).catch(() => setBootUser(null));
  }, []);

  // Notification taps (A-44: each lands on its reason; the food question opens the one food
  // chat, FL-18/37) wait here until the signed-in app (the 'Main' route) exists — a tap that
  // LAUNCHED the app arrives before navigation does.
  // Everything the intended sign-out wipe touches (lib/signedOut), shared by the SIGNED_OUT path
  // and a cold start that finds a wipe left pending (Gate B round 3 N2).
  const wipeDeps = () => ({
    stopSyncEngine,
    waitForSyncIdle,
    runExclusive: runSyncExclusive,
    getSignInGeneration: signInGeneration,
    // 'wipe:<owner id>' (or '1' when the data has no owner); false removes it (G2).
    setWipePending: (v) => (v ? AsyncStorage.setItem(WIPE_PENDING_KEY, v === true ? '1' : String(v)) : AsyncStorage.removeItem(WIPE_PENDING_KEY)),
    getLocalOwner: () => getLocalDataUserId(),
    isWipePending: () => AsyncStorage.getItem(WIPE_PENDING_KEY), // '1' or 'deleted:<id>' (account deletion)
    // A cold start still holding a deleted account's session signs it out locally.
    signOutLocally: async () => { setStrictRemoval(true); try { const r = await completeLocalSignOut(supabase.auth); consumeIntentionalSignOut(); return r; } finally { setStrictRemoval(false); } },
    clearLocalDatabase,
    clearWidgetData: clearWidgetDataNow, // the widget goes neutral first (WG-26)
    cancelAllNotifications,
    dismissAllNotifications,
    logOutPurchases,
    clearOnboarding,
    removeRcStart: () => AsyncStorage.removeItem(RC_START_KEY),
    clearRealityDeviceFlags, // S-03 per-device flags
    clearSeenOnboarding,
    removeQuestions: () => AsyncStorage.removeItem(QUESTIONS_KEY), // S-25 open site questions
    resetAllSelections, // S-26: the next account starts with no open right-page items
    clearAllDrafts, // S-26 BK-14: typed-but-unsaved drafts stay with their account
    forgetTodayLayout, // A-135 council: Today's layout memory (keyed by the user id) goes with the account
    forgetDeviceState: () => deviceFlow().clearOnSignOut(), // A-119: screen-4 question, pending takeover, notice, secret
    clearAIConsent, // DV-007 (DL-55): the AI consent goes with the account
    forgetLocalOwner: () => AsyncStorage.removeItem(OWNER_KEY), // DV-242: whose data this phone holds
    clearAnalyticsQueue, // council regulatory review (1.3.1): queued analytics rows go with the account
    clearTeamMessages, // A-163: the kept copy of the team's messages goes with the account
    clearExportFile, // A-167 council: the Download my data file goes with the account
    clearAccountKeys: () => clearAccountKeys(AsyncStorage), // DV-081: the account's device keys
  });

  // DV-242 (AD-102 = B): the cross-account guard's effects (lib/accountGuard).
  const guardDeps = () => ({
    getLocalOwner: () => getLocalDataUserId(),
    countPending: (id) => unsyncedCount(getDB(), id, UNSENT_TABLES, getUnsentChanges),
    readOwnerLabel: () => AsyncStorage.getItem(OWNER_KEY),
    rememberOwner: (u) => AsyncStorage.setItem(OWNER_KEY, JSON.stringify({ id: u.id, email: u.email || null })),
    forgetLocalOwner: () => AsyncStorage.removeItem(OWNER_KEY),
    clearLocalDatabase,
    removeRcStart: () => AsyncStorage.removeItem(RC_START_KEY),
    clearRealityDeviceFlags, // S-03 per-device flags
    clearWidgetData: clearWidgetDataNow, // WG-26: the previous account's widget is wiped first
    cancelAllNotifications, // the prior user's dose reminders never fire for the new one
    dismissAllNotifications, // Gate B 5: nor do the ones already delivered stay on the lock screen
    clearAllDrafts, // S-26 BK-14: typed-but-unsaved text stays with its account
    resetAllSelections, // S-26: no open right-page item from the other account
    removeQuestions: () => AsyncStorage.removeItem(QUESTIONS_KEY), // S-25 open site questions
    clearAIConsent, // DV-007
    clearAnalyticsQueue, // the previous account's queued analytics rows (council regulatory review)
    clearTeamMessages, // A-163: the previous account's kept team messages
    clearExportFile, // A-167 council: the previous account's export file
    clearAccountKeys: () => clearAccountKeys(AsyncStorage), // DV-081: the previous account's device keys
    getSession: async () => { const { data } = await supabase.auth.getSession(); return (data && data.session) || null; },
    ask: (a) => { lastAskRef.current = a; setAccountAsk(a); },
    // "Sign in as {previous} first": this account signs out on this phone only — not an intended
    // sign-out, so nothing is wiped; the previous account's rows wait for it.
    signOutLocally: () => wipeDeps().signOutLocally(),
  });
  // The local data owner is another account → the UI holds (no screen of this account shows it).
  const sessionUid = (session && session.user && session.user.id) || null;
  const lastAskRef = useRef(null); // the last cross-account sheet, to bring back on a failed choice
  const ownerHeld = useMemo(() => {
    if (!sessionUid) return false;
    try { return ownerBlocksSync(getLocalDataUserId(), sessionUid); } catch { return false; }
  }, [sessionUid, guardTick]);
  // Gate B 3: an open sheet holds too (the guard failed closed: the owner could not be read).
  const accountHeld = !!sessionUid && (ownerHeld || !!accountAsk);
  // An unexpected guard error never means "continue": the unreadable-owner sheet (Try again / Sign out, never Discard).
  const failClosed = (user) => {
    try { guardDeps().ask({ unreadable: true, previous: null, pending: null, userId: user && user.id }); } catch { /* ignore */ }
    return 'held';
  };
  const accountHeldRef = useRef(false);
  accountHeldRef.current = accountHeld;

  // The sign-in work after the cross-account sheet ("Try again" / "Discard and continue"; the cold
  // start and SIGNED_IN run the same steps inline below). A-119 (lib/signInDevice): the device check
  // first — a sign-in the person just made claims the account through its noted intent (DL-102) —
  // then the sync engine, the import or a sync; screen 2 / 4: nothing imported, nothing scheduled.
  // D-1: the sign-in's device check answered — a confirm link opened for this sign-in says "E-mail confirmado"
  // now, unless the check held the account (screen 4 / 2).
  const confirmChecked = ({ held } = {}) => { if (confirmNotice.current.checked({ held })) setJustConfirmed(true); };
  const continueSignedIn = async (s) => {
    const step = await signInDeviceStep({
      explicit: false, userId: s.user.id, flow: deviceFlow(), gate: deviceGate, startSync: startSyncEngine,
      isLocalEmpty: isLocalDBEmpty, fullImport: fullImportFromCloud, requestSync, reload: reloadDevice,
      onChecked: (c) => confirmChecked(c), // D-1
    });
    // Gate B doubt 3: the stashed intro answers go to this account after its device step (as on
    // SIGNED_IN); refused (screen 2 / 4) they stay on the phone, never dropped.
    applyPendingProfile(supabase).catch(() => {});
    if (step.held) return;
    // One-time move of the open reality check + calculator inputs into the
    // synced tables (S-03), AFTER the import and BEFORE scheduling reminders.
    // A-119 round 3: not while a takeover's rebuild is queued (step.migrate).
    if (step.migrate) await runRealityMigration().catch(() => {});
    // Council 2026-11-20: not while a takeover's rebuild is queued (the draft would land in the old
    // copy); it stays on the phone for the next start.
    if (step.migrate) await afterSignInOnboarding(s.user).catch(() => {}); // OB-22 / OB-26: after the import
    // Schedule reminders AFTER the import so they reflect the user's data. AD-88 (DV-054): never a
    // permission request here (the sync listener asks once when this account's protocols arrive).
    syncAllNotifications()
      .then(() => registerPushToken())
      .catch(() => {});
  };

  // DV-242: the two choices of the cross-account sheet.
  const onAccountSave = () => {
    resolveAccountAsk('save', guardDeps(), { lastAsk: lastAskRef.current })
      .then(() => setAuthEntry({ mode: 'signin' }))
      .catch(() => {});
  };
  // Re-verification 2: "Try again" on the owner-unreadable sheet runs the guard once more (it asks
  // again itself when it still cannot read; the session unreadable → the same sheet back).
  const onAccountRetry = async () => {
    let s = null;
    try { s = await guardDeps().getSession(); } catch { s = null; }
    if (!s || !s.user) { failClosed(null); return; }
    let guard = 'held';
    try { guard = await guardSignedIn(guardDeps(), { sessionUser: s.user }); } catch { guard = failClosed(s.user); }
    setGuardTick((n) => n + 1);
    if (guard !== 'continue') return;
    lastAskRef.current = null;
    await continueSignedIn(s).catch(() => {}); // the device step starts the sync engine (A-119)
  };
  // Gate B 4: a session that cannot be read brings the sheet back with an error (retry), never a
  // holding screen without buttons.
  const onAccountDiscard = async () => {
    const r = await discardAndContinue(guardDeps(), { lastAsk: lastAskRef.current });
    if (r.status !== 'continue') return;
    lastAskRef.current = null;
    setGuardTick((n) => n + 1);
    await continueSignedIn(r.session).catch(() => {}); // the device step starts the sync engine (A-119)
  };

  registerWipe(wipeDeps); // account deletion wipes at once with the same steps (lib/accountActions)
  const pendingNavRef = useRef(null);
  const flushPendingNav = useCallback(() => {
    const nav = navigationRef.current;
    const target = pendingNavRef.current;
    if (!target || !nav || (nav.isReady && !nav.isReady())) return;
    const names = (nav.getRootState && nav.getRootState()?.routeNames) || [];
    if (!names.includes('Main')) return;
    pendingNavRef.current = null;
    nav.navigate('Main', { screen: target.screen, params: target.params, pop: true });
  }, []);
  // docs/specs/onboarding-protocol.md OB-9 / OB-22 / OB-23 / OB-26 — after the sign-in's import (never
  // inside onAuthStateChange): the protocol built in the onboarding goes into the account through the
  // manual form's one save (a new account at once, then the entry offer; an existing account is asked,
  // OP-2), the app opens on her first choice; otherwise an account 15+ days old that never created a
  // protocol gets the builder once (the mark on the account). The referral code reaches the server too.
  const [obAsk, setObAsk] = useState(null); // { kind: 'ask' | 'limit', name, n, draft, user }
  const goPending = (target) => { if (!target) return; pendingNavRef.current = target; flushPendingNav(); };
  // One run at a time (lib/singleRun): the cold start and SIGNED_IN (or a confirmation link) can
  // overlap; the second call joins the first, so the draft is never inserted twice. The body is read
  // through a ref so the run always uses this render's state setters and navigation.
  const obRunImpl = useRef(null);
  obRunImpl.current = async (user) => {
    // The referrer's code (Android, once per install) is in before the record goes to the server;
    // not awaited: a slow network never holds the rest of the sign-in. With nothing pending, the
    // account's code comes from the server (lib/referralSync syncAccountReferral).
    checkPlayReferrerOnce().catch(() => {}).then(() => syncAccountReferral()).catch(() => {});
    onboardingFunnel.flush(logEvent).catch(() => {}); // the onboarding steps seen before the account (one event)
    let r = null;
    try { r = await applyOnboardingDraft(user); } catch { r = null; }
    if (r && (r.action === 'ask' || r.action === 'limit')) {
      setObAsk({ kind: r.action, name: r.draft.protocol.name, n: freeProtocolLimit(user), draft: r.draft, user });
      return;
    }
    if (r && r.target) { goPending(r.target); return; }
    if (r && r.action === 'inserted') return;
    try {
      if (await builderShouldShow(user)) {
        await markBuilderShown();
        goPending({ screen: 'ProtocolBuilder', params: { userId: user.id, tracking: (user.user_metadata || {}).tracking_types || [], goals: (user.user_metadata || {}).primary_goal || '' } });
      }
    } catch { /* never blocks the app */ }
  };
  const afterSignInOnboarding = useMemo(() => singleRun((user) => obRunImpl.current(user)), []);
  const onObKeep = async () => {
    const a = obAsk; setObAsk(null);
    if (!a) return;
    try { const r = await keepOnboardingDraft(a.user, a.draft); goPending(r.target); } catch { /* kept on the phone: asked again next time */ }
  };
  const onObDiscard = async () => { setObAsk(null); await discardOnboardingDraft().catch(() => {}); };
  // The draft stays on the phone; after Premium the next sign-in / open asks again (keep is then allowed).
  // Founder 2026-11-20: the entry offer when the store still gives her the intro price, else the paywall.
  const onObPremium = async () => {
    const a = obAsk; setObAsk(null);
    const offer = await introOfferOpen().catch(() => false);
    goPending(offer
      ? { screen: 'EntryOffer', params: { freeProtocols: a && a.user ? freeProtocolLimit(a.user) : undefined } }
      : { screen: 'Paywall', params: { source: 'onboarding_limit' } });
  };
  // A-135 council (2): the last tab tapped on the opening; applied once, when the real navigator is
  // ready (a notification tap waiting to be routed wins; signed out / a profile to complete drops it).
  const bootTabRef = useRef(null);
  const rememberBootTab = useCallback((name) => { bootTabRef.current = name; }, []);
  const onRootNavReady = useCallback(() => {
    const nav = navigationRef.current;
    const tab = bootTabRef.current;
    if (tab && nav && (!nav.isReady || nav.isReady())) {
      bootTabRef.current = null;
      const names = (nav.getRootState && nav.getRootState()?.routeNames) || [];
      const target = bootTabTarget({ tapped: tab, routeNames: names, tabNames: TAB_NAMES, pendingNav: !!pendingNavRef.current });
      if (target) nav.navigate('Main', target);
    }
    flushPendingNav();
  }, [flushPendingNav]);
  // Each tap is routed once, whether it comes from the running listener or the
  // launch path (persisted, so a relaunch never replays an old tap). A-171: no age limit on
  // either path — a tap that launched the app lands on its reason like a background tap,
  // however long ago the notification arrived; the stored keys alone stop replays, so the
  // list keeps the last 200 taps (__tests__/notificationLaunchTap.test.js).
  const routedRef = useRef(new Set());
  const routeTap = useCallback(async (response) => {
    const target = notifTapTarget(response, Date.now());
    if (!target) return false;
    const key = responseKey(response);
    if (routedRef.current.has(key)) return true;
    routedRef.current.add(key);
    try {
      const raw = await AsyncStorage.getItem('dosetrace_nav_handled');
      const list = raw ? JSON.parse(raw) : [];
      if (Array.isArray(list) && list.includes(key)) return true;
      await AsyncStorage.setItem('dosetrace_nav_handled', JSON.stringify([...(Array.isArray(list) ? list : []), key].slice(-200)));
    } catch { /* best effort — the in-memory set still dedupes this run */ }
    if (isUpdateTap(response)) requestForcedInvite(); // A-127 UN-6: the version push opens the invitation
    pendingNavRef.current = target;
    flushPendingNav();
    return true;
  }, [flushPendingNav]);

  // Auth deep links from emailed links. They carry a PKCE `code`, a token hash or tokens
  // (lib/recoveryFlow parseAuthLink):
  //   dosetrace://reset-password, https://dosetrace.io/auth/reset   → show the set-new-password screen
  //   dosetrace://confirm-email,  https://dosetrace.io/auth/confirm → signup confirmed, tell the user so
  // Without these the links fall back to the Site URL (dosetrace.io) and the
  // user dead-ends on the marketing site.
  useEffect(() => {
    let cancelled = false;
    // readSession keeps the read error (a failed read is not "no session": lib/confirmLinkSignIn).
    const readSession = () => supabase.auth.getSession().then(({ data, error }) => ({ session: (data && data.session) || null, error: error || null })).catch((e) => ({ session: null, error: e || true }));
    const currentSession = () => readSession().then((r) => r.session);
    // The link's account vs the one signed in: same / nobody → the reset screen; another
    // account → ask first (PA-75).
    const routeRecovery = async (pending) => {
      const cur = await currentSession();
      if (cancelled) return;
      const decision = recoveryDecision({ currentUserId: cur?.user?.id || null, linkUserId: pending.userId });
      if (decision === 'ask') setSwitchAsk({ pending, current: cur?.user?.email || '' });
      else setRecovery(pending);
    };
    const handleUrl = async (url) => {
      if (!url) return;
      const u = String(url);
      // dosetrace://… and, since panel nº 216, https://dosetrace.io/auth/reset|confirm (universal /
      // verified app links) — lib/recoveryFlow authLinkKind.
      const kind = authLinkKind(u);
      const isReset = kind === 'reset';
      const isConfirm = kind === 'confirm';
      const isAppleReturn = kind === 'apple';
      if (!isReset && !isConfirm && !isAppleReturn) return;
      // Each emailed link is handled once. In memory at once (the launch URL and the url event
      // can deliver the same link together); on disk only after it worked or the server
      // refused it, so Android's re-delivered launch intent stays silent while a link that
      // failed offline can simply be tapped again (Gate B + re-review).
      const key = linkKey(u);
      if (seenLinks.current.has(key)) return;
      seenLinks.current.add(key);
      let handled = [];
      try { const raw = await AsyncStorage.getItem('dosetrace_links_handled'); handled = raw ? JSON.parse(raw) : []; } catch { handled = []; }
      if (!Array.isArray(handled)) handled = [];
      if (handled.includes(key)) return;
      const rememberLink = (k) => { AsyncStorage.setItem('dosetrace_links_handled', JSON.stringify([...handled, k].slice(-20))).catch(() => {}); };
      const forgetInMemory = () => { seenLinks.current.delete(key); };
      const sessionResult = await readSession();
      const hasSession = !!sessionResult.session?.user;
      if (cancelled) return;
      if (isReset) {
        const r = await openRecoveryLink(u);
        if (cancelled) return;
        if (r.error) {
          if (!isTransientLinkError(r.error)) rememberLink(key); else forgetInMemory();
          // The reset screen may already be up from an earlier open of this link.
          if (!(await loadPendingRecovery())) setLinkFailed('reset');
          return;
        }
        rememberLink(key);
        routeRecovery(r.pending);
        return;
      }
      if (isAppleReturn) {
        // Android killed the app while the Apple tab was open: the relaunch brings the code.
        // With a session the in-app browser already finished it; otherwise sign in once.
        if (hasSession) { rememberLink(key); return; }
        const p = parseAppleReturn(u);
        if (!p.code) { rememberLink(key); return; }
        // A-119 DL-102: the person's own Apple sign-in (the app was killed on Apple's page).
        beginExplicitSignIn();
        const { error } = await supabase.auth.exchangeCodeForSession(p.code).finally(endExplicitSignIn);
        if (cancelled) return;
        if (error && isTransientLinkError(error)) forgetInMemory(); else rememberLink(key);
        return;
      }
      if (isConfirm) {
        // Signed in already: the app never switches accounts on a confirm link. A PKCE link was
        // confirmed by the server before redirecting; a token-hash link is confirmed only when it is
        // verified, so it is verified in an isolated client (council 1.3.2, lib/recoveryLink.js).
        if (hasSession) {
          const r = await confirmLinkIsolated(u);
          if (cancelled) return;
          // Silent either way (Gate B GB-3): no failure sheet over the account in use.
          if (r.error && isTransientLinkError(r.error)) forgetInMemory(); else rememberLink(key);
          return;
        }
        // D-1: "E-mail confirmado" is said by the sign-in's device check (onSignedIn), only when it let the
        // account in on this phone — never over screen 4 or after its "Sair deste celular".
        confirmNotice.current.opened();
        // A-119 DL-102 / AD-77: a link sign-in on a phone with no session is the person's own sign-in: it takes the
        // account back, also on a phone the server marked as replaced. Armed (and always ended) by
        // lib/confirmLinkSignIn, and only when the session read finished without error.
        const { ok, error } = await confirmLinkSignIn({ url: u, sessionResult, exchange: exchangeAuthCodeFromUrl });
        if (cancelled) return;
        if (!ok) {
          confirmNotice.current.failed();
          if (!isTransientLinkError(error)) rememberLink(key); else forgetInMemory();
          setLinkFailed('confirm');
          return;
        }
        // A good link ends the failure an earlier old link left (its sheet must not come back over Today).
        setLinkFailed((v) => (v === 'confirm' || v === 'reset' ? false : v));
        rememberLink(key);
      }
    };
    // A reset left half-way (the app was killed on Reset password) comes back first.
    loadPendingRecovery().then((p) => { if (p && !cancelled) routeRecovery(p); }).catch(() => {});
    // The launch URL plus any link tapped while the gate was closed (lib/foregroundGate holds those).
    // A link both kept and delivered live is handled once (handleUrl dedupes by link key).
    sharedUrlsToHandle(() => Linking.getInitialURL()).then((urls) => { urls.forEach((u) => handleUrl(u)); }).catch(() => {});
    const sub = Linking.addEventListener('url', ({ url }) => handleUrl(url));
    return () => { cancelled = true; sub.remove(); };
  }, []);

  // Widget taps (dosetrace://widget/...): not auth links. lib/widgetActions checks the secret, the owner and the guards
  // (and, on iOS, writes a plain dose); then the app opens where the link says.
  useEffect(() => {
    const onWidgetUrl = (url) => {
      if (!url || !parseWidgetUrl(String(url))) return;
      handleWidgetUrl(String(url)).then((r) => { if (r && r.target) goPending(r.target); }).catch(() => {});
    };
    sharedUrlsToHandle(() => Linking.getInitialURL()).then((urls) => { urls.forEach(onWidgetUrl); }).catch(() => {});
    const sub = Linking.addEventListener('url', ({ url }) => onWidgetUrl(url));
    return () => { sub.remove(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // Initialize local SQLite database. A lock held by a background task (its own connection) must never
    // crash the start: one retry after the lock is gone (Fold 2026-11-01, "database is locked").
    try { initDatabase(); } catch (e) { setTimeout(() => { try { initDatabase(); } catch (e2) { /* the next open tries again */ } }, 1500); }

    // Initialize notification handler AFTER app mount (lazy-loaded, safe)
    initNotifications();
    // SR-16: a push token a failed sign-out left on the server is forgotten now, signed in or not.
    flushPushForget();

    // Start background sync engine (connectivity listener)
    startSyncEngine();

    // Set up notification response listener (tap-to-open)
    let notifResponseSub = null;
    try {
      const N = require('expo-notifications');
      notifResponseSub = N.addNotificationResponseReceivedListener(response => {
        const data = response?.notification?.request?.content?.data;
        if (!data) return;

        // Action buttons (Mark complete / snooze / "Nothing else today") are handled once, at
        // module scope, by lib/notificationActions (works with the app killed). Here only the
        // navigation: A-44 — every tap lands on its reason (lib/notificationPlan notifTapTarget):
        // a dose on that dose at the top of Today, a vial on its protocol, the weigh-in on
        // "Log today's weight", day 21 on the reality check, the food question on the chat.
        routeTap(response);
      });
      // Cold start: a tap that LAUNCHED the app may never
      // reach the listener above — route the launch response too, exactly like the
      // listener (deduped with it by responseKey; A-171: whatever its age).
      if (N.getLastNotificationResponseAsync) {
        N.getLastNotificationResponseAsync().then((last) => { if (last) routeTap(last); }).catch(() => {});
      }
    } catch {
      // expo-notifications not available — skip listener
    }

    // Top up rolling one-shot notifications whenever the app comes to the
    // foreground. syncAllNotifications otherwise runs only on cold start / SIGNED_IN,
    // so a warm-resumed process would never re-arm the tail of a rolling window
    // (e.g. the 7-day food-log nudge set under a 21-day reality-check — journey F2).
    // Throttled so rapid foreground/background toggles don't thrash.
    // Token auto-refresh only while the app is in the foreground (lib/supabase.js: off at creation
    // so a headless start never refreshes). A cold start in the foreground starts it at once.
    if (AppState.currentState === 'active') supabase.auth.startAutoRefresh();
    let lastFgSync = 0;
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') supabase.auth.startAutoRefresh(); else supabase.auth.stopAutoRefresh();
      if (state !== 'active') return;
      // A-119 OD-4: the active-device check is the first server call of every foreground (a background
      // verdict, or one that came while the app slept, shows screen 2 now).
      // Not throttled; the sync pass below asks again first, and a stored verdict schedules nothing.
      // OD-6: a verdict shown again counts what the phone holds now (a notification "Taken" since).
      deviceFlow().refreshVerdict().then(reloadDevice).catch(reloadDevice);
      supabase.auth.getSession().then(({ data: { session } }) => (session?.user?.id ? deviceGate('foreground') : null)).catch(() => null);
      // A-127 / A-156: every foreground re-writes this phone's push row (app version after a store
      // auto-update, the language) — one upsert, never a permission prompt.
      supabase.auth.getSession().then(({ data: { session } }) => (session?.user?.id ? registerPushToken({ ifChanged: true }) : null)).catch(() => null);
      const nowTs = Date.now();
      // At most once a minute, with the first-sync gate's own rule: a clock moved back is stale too
      // (a negative difference never asked for a sync again — council fix 1, 2026-10-16).
      if (!isForegroundStale(nowTs, lastFgSync)) return;
      lastFgSync = nowTs;
      supabase.auth.getSession().then(({ data: { session } }) => {
        // A-47: also pull, so a change made on another device (e.g. a reality-check Stop)
        // arrives on resume, not only on a cold start or this device's own write. Same throttle.
        // DV-242: not while another account's data waits for the cross-account choice.
        if (session?.user?.id && !accountHeldRef.current) {
          requestSync(); syncAllNotifications().catch(() => {});
          // DV-009: deleted or revoked elsewhere since the last look (same once-a-minute throttle).
          checkAccountGone(wipeDeps(), probeAccountGone).catch(() => {});
        }
      }).catch(() => {});
    });

    // A-106: "Alarms & reminders" turned on in Android settings → reschedule as exact alarms.
    const stopExactWatch = watchExactAlarms();
    // A-107: the Android background refresh keeps reminders coming without the app being opened.
    registerReminderRefresh().catch(() => {});

    // A sync can bring in food logs from another device — re-plan the 20:00
    // food nudge so a day logged on the iPad doesn't still ping the phone, and so
    // the backoff doesn't count it as ignored (journey-review F7). Throttled.
    let lastPermissionAsk = 0;
    // The open reality check as last seen here (its start day, '' = none, null = not read yet): the
    // table is pulled in full every pass, so a Stop or a new check from another device shows as a
    // change of this key, not in the pull's changed tables.
    let lastOpenCheck = null;
    // Baseline before the first pull of this session, so a change that first pull brings counts.
    getRealityStart({ strict: true }).then((s) => { if (lastOpenCheck === null) lastOpenCheck = s && s.date ? String(s.date) : ''; }).catch(() => {});
    const unsubSyncForFood = addSyncListener(async (e) => {
      if (e?.type !== 'sync_complete' && e?.type !== 'import_complete') return;
      let openChanged = false;
      try {
        const s = await getRealityStart({ strict: true });
        const key = s && s.date ? String(s.date) : '';
        openChanged = lastOpenCheck !== null && key !== lastOpenCheck;
        lastOpenCheck = key;
      } catch { /* unknown: judged by the changed tables alone */ }
      // DV-052 (TRD H-9) / final review 2026-10-20: the full resync (serialized, the iPhone 64 guard)
      // runs only when the pull changed something reminders read — another device's dose logs,
      // protocols, vials or food logs, or the open check (the 8 PM question, the day-21 weigh-in,
      // FX-9) — never on every sync.
      if (syncTouchesReminders(e, openChanged)) syncAllNotifications().catch(() => {});
      const nowTs = Date.now();
      // AD-88 (DV-054): this account's protocols with a reminder time arrived on the phone → the
      // permission is asked while the phone's answer is undecided (Gate B F3: never after a pass
      // the server refused — a replaced phone — and at most once a minute).
      if (!e.refused && nowTs - lastPermissionAsk > 60000) { lastPermissionAsk = nowTs; askPermissionForArrivedProtocols().catch(() => {}); }
    });

    // Resolve the first-launch intro flag; the loading gate holds until it's
    // non-null, so a brand-new install shows the intro (not the welcome screen)
    // on first frame. Fail-safe to "seen" so a read error can't wedge the gate.
    // A finished onboarding whose consent was not given in THIS run (the app was killed on
    // Create account) reopens on "Before we begin", never straight on Create account, so the
    // person at the screen confirms and keeps their answers (Gate B re-review). Only matters
    // with no session.
    // DV-163 / DL-59: "Sign in" chosen before is remembered — a restart opens Sign in, not the onboarding.
    Promise.all([hasSeenOnboarding(), loadOnboarding(), loadSignInChoice()])
      .then(([seen, stash, choice]) => {
        const e = startEntry({ seen, stash, choice });
        if (e.mode) setAuthEntry({ mode: e.mode });
        setSeenOnboarding(e.seen);
      })
      .catch(() => setSeenOnboarding(true));

    supabase.auth.getSession().then(async ({ data: { session: firstSession } }) => {
      // A wipe left pending by an intended sign-out or a deletion (the app closed before it
      // finished) completes first (N2/G2); then the session is READ AGAIN, because that wipe may
      // have signed a deleted account out (G3).
      const session = await sessionAfterPendingWipe(firstSession, {
        completePending: (session) => completePendingWipe(wipeDeps(), { hasSession: !!session, sessionUserId: session?.user?.id || null, localOwnerId: getLocalDataUserId() }),
        getSession: () => supabase.auth.getSession(),
      });
      setSession(session);
      noteSessionUser((session && session.user) || null); // A-169: Settings' first frame (a plain write)
      if (session?.user?.id) {
        initPurchases(session.user.id, session?.user?.email).catch(() => {});

        // Cross-account guard on cold start too (symmetry with SIGNED_IN): local data of a
        // different user is discarded before importing — after a warning when some of it was never
        // backed up (DV-242, AD-102 = B; lib/accountGuard). Held → the sheet decides; nothing more.
        let guard = 'continue';
        try { guard = await guardSignedIn(guardDeps(), { sessionUser: session.user }); } catch { guard = failClosed(session.user); }
        setGuardTick((n) => n + 1);
        if (guard === 'continue') {
          // A-119: the active-device check before the import (OD-4: a phone the server says was replaced
          // never pulls; DL-103: an updated phone becomes active silently, or asks when another device
          // holds the account; OD-14: a restored session never takes over). lib/signInDevice: if the
          // local DB is empty, import all data from cloud (first launch / new device); otherwise a
          // background sync pushes / pulls changes.
          const step = await startupDeviceStep({ gate: deviceGate, userId: session.user.id, isLocalEmpty: isLocalDBEmpty, fullImport: fullImportFromCloud, requestSync });
          if (!step.held) {
            // Profile synced (PS-5): the profile row created from user_metadata when missing (merge-only).
            ensureProfileCopy(session.user);
            flushProfileEdits(); // founder 2026-11-24 (B): an Edit profile save kept on this phone goes to the account
            // One-time move of the open reality check + calculator inputs into the
            // synced tables (S-03), AFTER the import and BEFORE scheduling reminders.
            // A-119 round 3: never while a takeover's rebuild is queued (step.migrate).
            if (step.migrate) await runRealityMigration().catch(() => {});
            // OB-22 / OB-26: a draft left by an app kill before its sign-in finished, the builder once.
            if (step.migrate) await afterSignInOnboarding(session.user).catch(() => {});

            // Schedule reminders AFTER the initial import — otherwise fresh
            // installs sync notifications against an empty local DB.
            // AD-88 (DV-054): no permission request at app open — it is asked once, when a protocol
            // with a reminder time is first saved here or arrives by sync (lib/notifications).
            syncAllNotifications()
              .then(() => registerPushToken())
              .catch(() => {});
          }
        }
        // DV-009: an account deleted or a session revoked elsewhere (the server says so; a network
        // failure changes nothing). Deferred, never awaited by the start.
        setTimeout(() => { checkAccountGone(wipeDeps(), probeAccountGone).catch(() => {}); }, 0);
      } else {
        // OD-10 / DL-85: no session but an account's data on the phone (a session that ended on its
        // own): if the server says that account no longer exists, the deletion notice and the wipe.
        let owner = null;
        try { owner = getLocalDataUserId(); } catch { owner = null; }
        if (owner) checkAccountGoneFor(owner).catch(() => {});
      }
      setLoading(false);
    }).catch(() => {
      setLoading(false);
    });

    // The sign-in work, one function for both paths (A-144, lib/signInWork): auth-js's SIGNED_IN below,
    // and a session the password reset took that auth-js reported as TOKEN_REFRESHED (a phone ahead).
    const onSignedIn = (session) => {
      noteSignedIn(); // counted first: the reset helper then never runs it a second time
      const explicit = consumeExplicitSignIn(); // A-119 DL-102 (pure)
      if (explicit) deviceFlow().noteExplicitSignIn(session.user.id); // in memory: a pass first claims
      // A sign-in ends any pending wipe of the previous account (R1): plain counter write.
      bumpSignInGeneration();
      // Deferred: fullImportFromCloud() calls supabase, which would deadlock if
      // run inline in this callback.
      setTimeout(async () => {
        // Older wipe marker dropped (G2); deleted:<this account> finishes the deletion, once (H1).
        try { if ((await markerOnSignIn(wipeDeps(), { sessionUserId: session.user.id })) === 'deleted') return; } catch { /* next start */ }
        // A new sign-in starts clean: no leftover auth entry or typed address (Gate B).
        setAuthEntry({ mode: undefined });
        forgetSignInChoice().catch(() => {}); // DV-163: signed in — the remembered choice has done its job
        clearAuthDraft();
        // Discard any stale intentional-sign-out flag so it can NEVER survive a
        // login boundary (a set-but-never-consumed flag would wrongly wipe on the
        // next spurious sign-out — the exact bug this guard exists to prevent).
        consumeIntentionalSignOut();
        initPurchases(session.user.id, session?.user?.email).catch(() => {});
        // (A-119: the sync engine starts after the device step below — lib/signInDevice.)

        // Cross-account guard: if local data belongs to a DIFFERENT user (e.g. a
        // spurious sign-out KEPT it, then a different account signed in on this
        // device), it is discarded before importing — one account's data must never bleed
        // into another. No-op for the normal same-user re-auth. DV-242 (AD-102 = B): rows never
        // backed up → a warning first ("Sign in as {previous} first, to save" / "Discard and
        // continue"); until the choice nothing syncs or imports (lib/accountGuard).
        let guard = 'continue';
        try { guard = await guardSignedIn(guardDeps(), { sessionUser: session.user }); } catch { guard = failClosed(session.user); }
        setGuardTick((n) => n + 1);
        if (guard !== 'continue') {
          // Gate B doubt 3: the stashed intro answers wait (kept on the phone) for the device step of
          // the choice that continues this sign-in (continueSignedIn) — before any claim the profile
          // write is refused, and nothing would try again.
          return;
        }

        // A-119 one active device (lib/signInDevice): a sign-in the person made takes the account over
        // (DL-102; committed before the first import, OD-3; a rebuild it owes runs in the next pass);
        // any other SIGNED_IN only checks (OD-14). The sync engine starts after it (auditor race).
        // Never blocks the sign-in (OD-1). Screen 2 / screen 4: nothing imported, nothing scheduled.
        const step = await signInDeviceStep({
          explicit, userId: session.user.id, flow: deviceFlow(), gate: deviceGate, startSync: startSyncEngine,
          isLocalEmpty: isLocalDBEmpty, fullImport: fullImportFromCloud, requestSync, reload: reloadDevice,
          onChecked: confirmChecked, // D-1: "E-mail confirmado" only when the check let the account in
        });

        // Write any stashed intro-flow answers (name/goal/activity/…) to the
        // freshly-created account, then clear the stash. No-op for returning
        // users with no stash. Deferred (never inline in onAuthStateChange).
        applyPendingProfile(supabase).catch(() => {});
        flushPendingGate(); // DV-114: an 18+ / profile answer kept on this phone goes to the account
        if (step.held) return;
        // Profile synced (PS-5): the profile row created from user_metadata when missing (merge-only).
        ensureProfileCopy(session.user);
        flushProfileEdits(); // founder 2026-11-24 (B): an Edit profile save kept on this phone goes to the account

        // One-time move of the open reality check + calculator inputs into the
        // synced tables (S-03), after the import and BEFORE scheduling reminders.
        // A-119 round 3: not while the takeover's rebuild is queued — its pull and its writes would
        // land in the old copy before the rebuild judges it (lib/signInDevice migrate).
        if (step.migrate) await runRealityMigration().catch(() => {});
        // OB-22 / OB-23 / OB-26: the onboarding's protocol into the account (deferred, after the import).
        if (step.migrate) await afterSignInOnboarding(session.user).catch(() => {});

        // Schedule reminders AFTER the import so they reflect the user's data
        // AD-88 (DV-054): never a permission request at sign-in (the sync listener asks once when
        // this account's protocols arrive on the phone).
        syncAllNotifications()
          .then(() => registerPushToken())
          .catch(() => {});
      }, 0);
    };
    setSignInHandler(onSignedIn);

    const checkGoneAfterSpurious = () => {
      let owner = null;
      try { owner = getLocalDataUserId(); } catch { owner = null; }
      if (owner) checkAccountGoneFor(owner).catch(() => {});
    };

    // IMPORTANT: keep this callback SYNCHRONOUS and update state FIRST, then defer
    // all side-effects. Supabase holds an internal lock while this runs, and doing
    // async work / calling supabase methods inline deadlocks the client — which is
    // why signing out cleared the data but never routed back to the welcome screen.
    // DV-114: a gate answer kept on this phone is written on app open, connection back and return to
    // the app (and on sign-in, above) — never from inside onAuthStateChange.
    const stopGateFlush = startPendingGateFlush();
    // Founder 2026-11-24 (B): an Edit profile save kept on this phone without internet goes to the account
    // when the connection is back or the app returns to the front (lib/profile) — never from the callback below.
    const stopProfileFlush = startProfileEditFlush();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session); // drives the navigator (null → Onboarding) immediately
      noteSessionUser((session && session.user) || null); // A-169: every event, SIGNED_OUT → null (a variable write only)

      if (_event === 'SIGNED_OUT') {
        // lib/signedOut: the inline part is ref writes / pure reads only (safe in this callback);
        // it clears a queued notification tap and, only on an INTENTIONAL sign-out, the answers.
        const intentional = onSignedOutNow({
          pendingNavRef, endStashFreshness, consumeIntentionalSignOut, discardStashNow, clearAuthDraft, setSeenOnboarding,
        });
        // D-1: a session that signed out is never told "E-mail confirmado" (a state write and a plain flag).
        confirmNotice.current.signedOut();
        setJustConfirmed(false);
        // DV-009: did the auth server just say the account / session is gone? (in-memory read)
        const gone = takeAccountGone();
        // Deferred: stop sync; intentional → wait for a running sync, then the full wipe (the
        // anti-cross-account-leak guard). Spurious → keep local data (cloud-backed, same user). When the
        // server said the session is gone, the reminders are cancelled too — the data is still kept:
        // a sign-out signal never wipes; only the deferred account probe's user_not_found does, for
        // that user id (DL-85, lib/signedOut afterAccountGone).
        // A-119 OD-10 / DL-85: a session that ended on its own (not intended) while the phone holds the
        // account's data — if the server says the account no longer exists, the deletion notice and wipe.
        setTimeout(() => { try { firstSyncGate.reset(); } catch { /* the gate never breaks sign-out */ } }, 0); // a new session starts as a fresh first pull
        setTimeout(() => { afterSignedOut(intentional, wipeDeps(), gone).catch(() => {}); if (!intentional) checkGoneAfterSpurious(); }, 0);
      }

      if (_event === 'SIGNED_IN' && session?.user?.id) onSignedIn(session);
    });

    // Sign in with Apple: if the user revokes our app's access from iOS Settings →
    // Apple ID → Sign in with Apple, Apple fires this. Force the app back to an
    // unauthenticated state (Apple 5.1.1(v) / TN3194). We do NOT wipe local data —
    // this is not an account deletion; a plain local sign-out routes to Auth and,
    // because it isn't flagged intentional, keeps the (cloud-backed) data for a
    // possible re-sign-in. iOS only; the module doesn't exist on Android.
    let appleRevokeSub;
    if (Platform.OS === 'ios') {
      try {
        const AA = require('expo-apple-authentication');
        appleRevokeSub = AA.addRevokeListener(() => {
          // Deferred off the listener; signOut hits supabase, keep it out of any lock.
          setTimeout(() => {
            supabase.auth.signOut({ scope: 'local' }).catch(() => {
              supabase.auth.signOut().catch(() => {});
            });
          }, 0);
        });
      } catch { /* module unavailable — no-op */ }
    }

    return () => {
      subscription.unsubscribe();
      setSignInHandler(null);
      stopSyncEngine();
      if (notifResponseSub) notifResponseSub.remove();
      if (appleRevokeSub) appleRevokeSub.remove();
      if (appStateSub) appStateSub.remove();
      stopExactWatch();
      stopGateFlush();
      stopProfileFlush();
      if (unsubSyncForFood) unsubSyncForFood();
    };
  }, []);

  // Onboarding → auth: 'create' from the last step (the four confirmations were just made,
  // so the consent box starts ticked), 'signin' from the welcome screen.
  const finishOnboarding = (mode) => {
    markSeenOnboarding().catch(() => {});
    if (mode === 'signin') rememberSignInChoice().catch(() => {});
    setAuthEntry({ mode: mode === 'signin' ? 'signin' : 'create' });
    setSeenOnboarding(true);
  };
  // Back from the auth screen: the onboarding reopens from the stash at the step the user
  // left, with every value kept (PA-62; it used to restart at the welcome screen, empty).
  const backToOnboarding = () => {
    forgetSignInChoice().catch(() => {}); // DV-163: back to the onboarding — the choice is withdrawn
    setAuthEntry({ mode: undefined });
    setSeenOnboarding(false);
  };

  // Gate the UI on fonts too, so the app never flashes the system font and
  // then reflows into Plus Jakarta Sans.
  // A-135: one app root for the gate and the app, so the language, theme, safe area and measured
  // window are not created again when the gate opens (Today's opening and Today match exactly).
  const booting = loading || !fontsLoaded || seenOnboarding === null || !draftsGate;
  // No session once started (signed out, or never signed in): the next cold start is a signed-out
  // one — forget the mould (outside onAuthStateChange, which stays synchronous).
  useEffect(() => { if (!booting && !session) forgetTodayLayout(); }, [booting, session]);

  return (
    <WindowSizeRoot>
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <ErrorBoundary>
        <LanguageProvider>
          {/* A-163: user_metadata.language follows the app language (push titles); never in onAuthStateChange */}
          <AccountLanguageSync userId={!booting && session && session.user && !accountHeld ? session.user.id : null} />
          <ThemeProvider>
            {booting ? (
              <BootScreen lastUser={bootUser} fontsLoaded={fontsLoaded} onTabTap={rememberBootTab} />
            ) : (
            <ThemedRoot
              session={session}
              navigationRef={navigationRef}
              onNavReady={onRootNavReady}
              recovery={recovery}
              onRecoveryDone={() => setRecovery(null)}
              switchAsk={switchAsk}
              onSwitchClose={() => { setSwitchAsk(null); discardPendingRecovery(); }}
              onSwitchCancel={() => { discardPendingRecovery(); }}
              onSwitchContinue={() => {
                const p = switchAsk && switchAsk.pending;
                if (!p) return;
                // Sign out of the current account the deliberate way (push, then wipe), then
                // set the new password for the link's account. Never blocked (A-119 OD-9): with
                // changes not backed up, the one sign-out sheet — "Sign out anyway" or stay (which
                // drops the link). Never open the reset while the other account is still signed
                // in (Gate B F1): only a sign-out that really happened opens it.
                // The sheet's close dropped the pending link; Continue keeps it (kill-safe).
                const proceed = (r) => { if (r && r.blocked === false && !r.failed) setRecovery(p); };
                savePendingRecovery(p)
                  .then(() => runSignOut({
                    signOut: (opts) => signOutCurrentForRecovery(opts),
                    guard: switchGuard.current,
                    onFailed: () => setLinkFailed('signout_failed'),
                    // D-1: closing this sheet holds the device slot (lib/rootSheet deviceSheetClose); its actions release it.
                    onBlocked: (r, anyway) => setSwitchSignOut({ r, onAnyway: () => { forcedSignOut(() => anyway().then((f) => { proceed(f); return f; })); }, onStay: () => { discardPendingRecovery(); releaseDeviceSlot(); } }),
                  }))
                  .then((o) => { if (o === 'done') setRecovery(p); })
                  .catch(() => setLinkFailed('signout_failed'));
              }}
              switchSignOut={switchSignOut}
              onSwitchSignOutClose={() => setSwitchSignOut(null)}
              device={device}
              deviceHeld={deviceHeld}
              noticeHold={noticeHold}
              onDeviceSheetClose={() => setDeviceHeld(true)}
              onVerdictContinue={() => {
                // Screen 2 / account deleted: wipe and sign out like an intentional sign-out; on a
                // failure the screen comes back (the verdict stays until it worked).
                continueAfterVerdict().then((r) => { if (r && r.failed) setLinkFailed('signout_failed'); }).catch(() => setLinkFailed('signout_failed')).finally(() => releaseDeviceSlot());
              }}
              onVerdictRetry={() => {
                // The count could not be read: try again (no wipe until it is read; Gate B round 2).
                deviceFlow().refreshVerdict().catch(() => {}).finally(() => releaseDeviceSlot());
              }}
              onUseHere={() => {
                const uid = session && session.user && session.user.id;
                if (!uid) { setDeviceHeld(false); return; }
                setNoticeHold(true);
                // Screen 4 "Use here": the takeover (then screen 1 / 1b); offline the question stays.
                deviceFlow().useHere(uid)
                  .then((r) => {
                    if (!useHereNoticeHold(r)) setNoticeHold(false); // the notice is written already, or never comes
                    // Gate B (wave 1): the takeover went through (go, or its rebuild queued for the
                    // next pass) → the intro answers refused on screen 4 go to this account now, as
                    // after continueSignedIn's device step; refused again they stay on the phone.
                    if (r && (r.go || r.reason === 'rebuild_queued')) applyPendingProfile(supabase).catch(() => {});
                    if (r && r.go) {
                      requestSync();
                      syncAllNotifications().then(() => registerPushToken()).catch(() => {}); // AD-88: no request here
                    }
                  })
                  .catch(() => { setNoticeHold(false); })
                  .finally(() => releaseDeviceSlot());
              }}
              onAskSignOut={() => {
                // Screen 4 "Sign out of this phone" (Gate B H1): the deliberate sign-out with its count —
                // anything unsent opens the one sign-out sheet ("Sign out anyway" or stay; staying shows
                // screen 4 again). Nothing changes on the other device (this phone is not active: no release).
                runSignOut({
                  signOut: (opts) => signOutIntended(opts),
                  guard: switchGuard.current,
                  onFailed: () => setLinkFailed('signout_failed'),
                  onBlocked: (r, anyway) => setSwitchSignOut({ r, onAnyway: () => { forcedSignOut(anyway); }, onStay: releaseDeviceSlot }),
                })
                  .catch(() => setLinkFailed('signout_failed'))
                  .finally(() => releaseDeviceSlot());
              }}
              onNoticeSeen={() => { deviceFlow().dismissNotice().catch(() => {}).finally(() => releaseDeviceSlot()); }}
              justConfirmed={justConfirmed}
              onConfirmedShown={() => setJustConfirmed(false)}
              seenOnboarding={seenOnboarding}
              linkFailed={linkFailed}
              onLinkFailedShown={() => setLinkFailed(false)}
              onFinishOnboarding={finishOnboarding}
              onBackToOnboarding={backToOnboarding}
              authEntry={authEntry}
              accountHeld={accountHeld}
              accountAsk={accountAsk}
              onAccountSave={onAccountSave}
              onAccountDiscard={onAccountDiscard}
              onAccountRetry={onAccountRetry}
              onAccountAskClose={() => setAccountAsk(null)}
              obAsk={obAsk}
              onObKeep={onObKeep}
              onObDiscard={onObDiscard}
              onObPremium={onObPremium}
              onObClose={() => setObAsk(null)}
            />
            )}
          </ThemeProvider>
        </LanguageProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
    </WindowSizeRoot>
  );
}

// F1 (lib/foregroundGate): on iOS an app the system launched in the BACKGROUND (the silent device_replaced push)
// renders nothing and runs none of AppMain's cold start until it first becomes active. Everything the system
// needs in the background (notification actions, tasks) is registered at module scope from index.js.
function useForegroundOpen() {
  const [open, setOpen] = useState(() => !launchedInBackground(Platform.OS, AppState.currentState));
  useEffect(() => {
    if (open) return undefined;
    // While closed nobody else listens to Linking: keep the links tapped meanwhile for AppMain.
    const stopUrls = holdUrls(Linking);
    const stopForeground = watchForeground({ getState: () => AppState.currentState, subscribe: (cb) => AppState.addEventListener('change', cb), onActive: () => setOpen(true) });
    return () => { stopForeground(); stopUrls(); };
  }, [open]);
  return open;
}

export default function App() {
  const open = useForegroundOpen();
  if (!open) return null;
  return <AppMain />;
}
