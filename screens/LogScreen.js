import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import {
  View,
  Text,
  SectionList,
  TouchableOpacity,
  StyleSheet,
  Pressable,
  Platform,
  ActivityIndicator,
  ScrollView,
  KeyboardAvoidingView,
  Keyboard,
  AppState,
} from 'react-native';
import DecoratedText from '../components/DecoratedText';
import useKeptState from '../components/useKeptState';
import { useWindowSize } from '../lib/windowSize';
import useKeyboardLift from '../components/useKeyboardLift';
import Modal from '../components/PresenceModal';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { TAB_SCREEN_EDGES } from '../lib/tabBarStyle';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import UnrecordedHost from './components/UnrecordedHost';
import { cardTexts } from '../lib/unrecordedText';
import { getCachedUser } from '../lib/supabase';
import { useLanguage } from '../i18n/LanguageContext';
import { protocolDisplayName } from '../lib/protocolName';
import { getAllLogs, getLogsSince, getTodayLogs, updateDoseLog, deleteDoseLog, updateVial, updateProtocol, getProtocolById, getVialsForProtocol, getDoseLogForRestore, setDoseObservation, readInsulinDiary } from '../lib/database';
import { scanMissedDoses, recordDoseTaken, unsyncedState, unrecordedQueue } from '../lib/doseActions';
import { requestVialPrompt } from '../lib/vialPromptRequests';
import { requestSync, forceSync, addSyncListener } from '../lib/sync';
import { pluralKey } from '../lib/plural';
import { summarizeStored, describeStored } from '../lib/injectionSites';
import { planDeleteDose, rememberDeleted, doseDayKind } from '../lib/deleteDose';
import { syncAllNotifications, cancelTodaysDoseReminders } from '../lib/notifications';
import { handledSlotIndexes } from '../lib/notificationPlan';
import { friendlyError } from '../lib/friendlyError';
import { errorSheet } from '../lib/errorSheet';
import { formatTime } from '../lib/timeFormat';
import { formatDate, decimalText } from '../lib/localeFormat';
import { hasPremium } from '../lib/entitlement';
import { Analytics } from '../lib/analytics';
import BodyMapModal from './components/BodyMapModal';
import { needsSiteQuestion } from '../lib/siteQuestion';
import { planSitePickerAction } from '../lib/sitePickerActions';
import { useTheme } from '../lib/theme';
import FeatureIcon from '../components/FeatureIcon';
import SegmentedBar from '../components/SegmentedBar';
import FeatureExplainerGate from '../components/FeatureExplainerGate';
import RowChevron from '../components/RowChevron';
import DoseEditSheet from './components/DoseEditSheet';
import { restorableDoseSheet, restoreDecision } from '../lib/keptRestore';
import { canEditTime, canEditDose, unitForDoseEdit, vialAfterOneDoseEdit, timeEditFields } from '../lib/doseEdit';
import { formatNumber } from '../lib/localeFormat';
import { DTSheet } from './components/ProtocolParts';
import { SITE_HISTORY_DAYS } from '../lib/bodySites';
import { CONTENT_MAX_WIDTH } from '../lib/responsive';
import { useUnfoldToPage, useBookSelection } from '../components/BookPanes';
import { outcomeCounts } from '../lib/declared';
import { NO_DOSE } from '../lib/noDose';
import { logListState } from '../lib/firstLoad';
import { localISO } from '../lib/localDate';
import { clearDraft, getDraft } from '../lib/draftStore';
import DoseObservation from './components/DoseObservation';
import { canObserveDose, markLabel, noteDraftKey, noteToSave, cleanNote, repeatOnFields, REPEAT_OFF, repeatAllowed } from '../lib/doseObservation';
import WholeWordText from '../components/WholeWordText';
import { tabUnder, TAB_KEYS } from '../lib/navBack';
import { EDGE_BLEED } from '../components/useSheetInset';

// The draft store key of one dose's unsaved site choice in the site editor (A-77 / BK-14).
export function siteDraftKey(logId) {
  return 'logSite:' + logId;
}

const WEEKDAY_KEYS = ['today_sun', 'today_mon', 'today_tue', 'today_wed', 'today_thu', 'today_fri', 'today_sat'];
const INJECTABLE = ['recon', 'rtu'];

// embedded (S-26 BK-3): the Dose log drawn on Today's right page of an unfolded foldable.
// No back row (nothing to go back to) and no top safe-area edge (Today's safe area holds
// it); everything else is the same screen. refreshKey: Today's dose counts, so a dose
// taken or skipped on the left page shows here at once.
// onChanged (embedded, BK-19): this page changed a row (Missed → Taken / Skipped, a site), so
// Today's cards, rings and Pending block refresh without switching tabs.
// popupGate (embedded, BK-20): one popup at a time across both pages — the site editor waits
// while a popup of Today's is open, and tells Today when it opens and closes.
// Free-feature explainers this screen offers (Today redesign part 18): the dose log + streak
// and site rotation, each until used — read from the user's own synced dose log. (The per-dose
// observation, docs/specs/dose-observation.md, is not offered as an explainer: not in its picture.)
function logExplainers(userId) {
  const logs = getAllLogs(userId) || [];
  return [
    { key: 'log', used: logs.some((l) => l.outcome === 'Taken') },
    { key: 'sites', used: logs.some((l) => !!l.injection_site) },
  ];
}

// lead (embedded, Fold Today FT-1, founder 2026-11-17): Today's title, alerts and rings drawn above the
// Dose log in the same list (one scroll); the log title then shrinks to a section title with the
// curve button beside it. scrollRequest { to: 'top' | 'log', n }: scrolls the list to the top (App
// search "Alertas") or to the log's own title under the lead (the streak row on Today).
// openRequest { logId, n } (embedded, DO-17): Today's "Doses concluídas" row on the open Fold — this page opens
// that dose's sheet. On the phone the same comes as the route param openLogId (closing goes back to Today).
export default function LogScreen({ embedded = false, refreshKey, onChanged, popupGate, lead = null, scrollRequest = null, openRequest = null } = {}) {
  const { t, language, timeFormat } = useLanguage();
  // A-134: a dose row names its protocol as Today does (translated compound, else the typed name).
  const logName = (log) => (log && log.protocols ? protocolDisplayName(log.protocols, t) : t('log_protocol_deleted'));
  const { colors } = useTheme();
  const navigation = useNavigation();
  const s = useMemo(() => makeStyles(colors), [colors]);
  // Times and dates in the app language and the user's 12/24 h choice (lib/timeFormat,
  // lib/localeFormat): "7:20 PM" / "19:20", "Sep 3" / "3 de set.".
  const timeOf = (iso) => { const d = new Date(iso); return formatTime(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, language, timeFormat); };
  const [logs, setLogs] = useState([]);
  // A-120: until the first load has finished the list is 'loading' (the app's spinner) — never
  // "No doses yet" or 0 / 0 / 0 before the rows are read.
  const [loaded, setLoaded] = useState(false);
  const listState = logListState({ loaded, rows: logs });
  // UP-34: a link may open the Dose log on one filter ("Perdidas" from a lab test); otherwise "Todos".
  const route = useRoute();
  // App search (AS-7, AS-18): on the Fold the right page reads the filter from Today's right-page
  // selection (its nonce changes on every tap); "Ver histórico" and the My Protocols hero still open
  // it on "Todos".
  const { params: todayPage } = useBookSelection('Today', 'log');
  const initialFilter = embedded && todayPage ? todayPage.filter : null;
  const filterKey = embedded && todayPage ? todayPage.nonce : null;
  const routeFilter = embedded ? initialFilter : route && route.params ? route.params.filter : null;
  const [filter, setFilter] = useState(['Taken', 'Skipped', 'Missed'].includes(routeFilter) ? routeFilter : 'All');
  useEffect(() => {
    if (['Taken', 'Skipped', 'Missed'].includes(routeFilter)) {
      setFilter(routeFilter);
      if (!embedded) { try { navigation.setParams({ filter: undefined }); } catch { /* no params to clear */ } }
      // FT-5 (Fold 2026-11-26): a search landing also brings the filtered list into view, as
      // "Ver histórico" does; without it the page stayed on Today's title and rings.
      if (embedded && filterKey != null) { pendingScroll.current = { to: 'log', n: Date.now() }; applyScroll(); }
    }
  }, [routeFilter, filterKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // UP-24 (option B): the card "Doses sem registro antes de {data}" while any unrecorded period remains;
  // "Responder" opens the same queue as Today. unrecQueue: the asks behind the card.
  const [unrecCard, setUnrecCard] = useState(null);
  const unrecAsksRef = useRef([]);
  const unrecHostRef = useRef(null);

  // Body-map editor state (tap a row to edit its injection site)
  const [bodyMapVisible, setBodyMapVisible] = useState(false);
  const [bodyMapTarget, setBodyMapTarget] = useState(null);

  // The dose sheet (founder 2026-10-02, option A): a tapped Taken / Skipped row. deleteAsk:
  // the "Delete this dose?" confirm (DTSheet config inputs) for that row.
  // Fold / unfold builds this screen again (Today's page <-> its own screen): the open sheet and the editor are kept (lib/keptState).
  const [doseSheet, setDoseSheet] = useKeptState('log:doseSheet', null, (k) => restoreDecision(embedded && popupGate ? popupGate : null) === 'discard' ? null : restorableDoseSheet(k, getDoseLogForRestore(k && k.id)));
  // DO-20: the sheet's protocol, read fresh when it opens (its "Repetir nas próximas doses").
  const [sheetProtocol, setSheetProtocol] = useState(null);
  const sheetRef = useRef(null); // the open sheet's row, for the saves that run outside a render
  sheetRef.current = doseSheet;
  const backOnClose = useRef(false); // opened from Today's row on the phone: closing goes back there
  const [doseEdit, setDoseEdit] = useKeptState('log:doseEdit', null, (k) => restoreDecision(embedded && popupGate ? popupGate : null) === 'discard' ? null : restorableDoseSheet(k, getDoseLogForRestore(k && k.log && k.log.id))); // AD-95 / F2: { mode: 'time' | 'dose', log, name }
  const [deleteAsk, setDeleteAsk] = useState(null);
  // DoseTrace sheets instead of native alerts (M4): `logSheet` on the screen (the Missed
  // choice, errors); `siteSheet` presented from inside the site picker.
  const [logSheet, setLogSheet] = useState(null);
  const [siteSheet, setSiteSheet] = useState(null);
  // A-181 (founder 2026-10-26, option B): "Not synced since {date}" while the A-177 rule holds doses
  // back (lib/doseActions unsyncedState; null = nothing to say). syncing: Sync now is running.
  const [unsync, setUnsync] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const insets = useSafeAreaInsets();
  const { height: winH } = useWindowSize(); // A-129: the measured window
  // The sheet's observation above the Android keyboard (the Modal is not resized there; iPhone: the
  // KeyboardAvoidingView below).
  const sheetLift = useKeyboardLift(null, Platform.OS === 'android' && !!doseSheet);

  // BK-10: a Dose log pushed while folded moves onto Today's right page on unfold.
  useUnfoldToPage('Log', { embedded });

  const listRef = useRef(null);
  const leadH = useRef(null); // the lead's height (its onLayout); the log's title starts there
  const pendingScroll = useRef(null);
  const applyScroll = () => {
    const req = pendingScroll.current;
    if (!req || !listRef.current) return;
    if (req.to === 'log' && leadH.current == null) return; // waits for the lead's layout
    pendingScroll.current = null;
    const y = req.to === 'log' ? leadH.current : 0;
    try { listRef.current.getScrollResponder().scrollTo({ y, animated: true }); } catch { /* list not laid out yet */ }
  };
  useEffect(() => {
    // A request is a moment (n = Date.now()): a log that mounts later (back from a protocol page)
    // never replays an old one.
    if (!scrollRequest || Date.now() - scrollRequest.n > 2000) return;
    pendingScroll.current = scrollRequest;
    applyScroll();
  }, [scrollRequest && scrollRequest.n]); // eslint-disable-line react-hooks/exhaustive-deps

  // DO-17: Today's "Doses concluídas" row asks for one dose's sheet — opened once its row is read.
  const openLogId = !embedded && route && route.params ? route.params.openLogId : null;
  const wantOpen = useRef(null);
  function tryOpenWanted(rows) {
    const w = wantOpen.current;
    if (!w) return;
    const row = (rows || []).find((l) => String(l.id) === String(w.id));
    if (!row) return;
    wantOpen.current = null;
    backOnClose.current = w.back;
    openDoseSheet(row);
  }
  useEffect(() => {
    if (openLogId == null) return;
    wantOpen.current = { id: openLogId, back: true };
    try { navigation.setParams({ openLogId: undefined }); } catch { /* no params to clear */ }
    tryOpenWanted(logs);
  }, [openLogId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!embedded || !openRequest || Date.now() - openRequest.n > 5000) return;
    wantOpen.current = { id: openRequest.logId, back: false };
    tryOpenWanted(logs);
  }, [openRequest && openRequest.n]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { tryOpenWanted(logs); }, [logs]); // eslint-disable-line react-hooks/exhaustive-deps

  // Embedded: refetch when a dose is written on Today's left page (not on the first
  // render; the focus effect below loads the list).
  const firstRefresh = useRef(true);
  useEffect(() => {
    if (firstRefresh.current) { firstRefresh.current = false; return; }
    if (embedded) { fetchLogs(); refreshUnsync(); }
  }, [refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // A-181 code review #7: a sync that finished (a pull may have landed) refreshes the card.
  // A-200: first the Missed scan, so the dose the card promised is written on this screen (as Sync now).
  useEffect(() => addSyncListener((e) => {
    if (!e || e.type !== 'sync_complete') return;
    scanMissedDoses().then((n) => {
      if (n > 0) requestSync();
      fetchLogs();
      refreshUnsync();
    }).catch(() => refreshUnsync());
  }), []); // eslint-disable-line react-hooks/exhaustive-deps

  useFocusEffect(
    useCallback(() => {
      // Load now; the Missed scan (12h+ unlogged doses) waits for the session's first sync
      // (A-123), then the list is read again with its rows and the downloaded doses. Best-effort.
      fetchLogs();
      scanMissedDoses().then((n) => {
        if (n > 0) requestSync();
        fetchLogs();
        refreshUnsync();
      }).catch(() => {});
    }, [])
  );

  // A-181: read after the scan, so the rows it wrote or removed are counted.
  function refreshUnsync() {
    unsyncedState().then((st) => setUnsync(st && st.notice ? st.notice : null)).catch(() => {});
    // UP-24: the same slots as the question (read after the scan, like the A-181 card).
    unrecordedQueue().then(({ asks, card }) => { unrecAsksRef.current = asks || []; setUnrecCard(card || null); }).catch(() => {});
  }
  // UP-24 "Responder": the queue, one protocol at a time. BK-20 (embedded on the Fold): Today's popups first.
  function answerUnrecorded() {
    const asks = unrecAsksRef.current;
    if (!asks.length || !unrecHostRef.current) return;
    if (gate && gate.busy()) { gate.wait(answerUnrecorded); return; }
    if (unrecHostRef.current.open(asks) && gate) gate.opened();
  }
  // Sync now: a full pass, then the scan (it writes the misses the pull now proves), then the notice.
  async function syncNow() {
    if (syncing) return;
    setSyncing(true);
    try {
      await forceSync();
      const n = await scanMissedDoses({ maxWaitMs: 15000 });
      if (n > 0) requestSync();
    } catch { /* the card stays: the next opening tries again */ }
    fetchLogs();
    refreshUnsync();
    setSyncing(false);
  }

  // A dose auto-marked "Missed" can be corrected here — the user took it but
  // didn't log it in time. Changing the outcome updates the same row (no new
  // log), so the streak/adherence recompute on the next focus.
  // DV-243 (AD-97): a third way out, "No dose was due" — the same row becomes a neutral mark (lib/noDose):
  // nothing deleted, never counted as missed, the scan never writes that slot again.
  function openMissedEditor(log) {
    setLogSheet({
      title: t('log_missed_edit_title'),
      body: t('log_missed_edit_msg'),
      body2: t('log_missed_edit_no_dose').replace('{action}', t('log_no_dose')),
      buttons: [
        { label: t('log_mark_taken'), kind: 'primary', onPress: () => setMissedOutcome(log, 'Taken') },
        { label: t('log_mark_skipped'), kind: 'secondary', onPress: () => setMissedOutcome(log, 'Skipped') },
        { label: t('log_no_dose'), kind: 'secondary', onPress: () => setMissedOutcome(log, NO_DOSE) },
        { label: t('cancel'), kind: 'secondary' },
      ],
    });
  }

  // DV-243 way back: a row marked "No dose was due" by mistake becomes Taken, Skipped or Missed again
  // (founder 2026-11-01) through the same paths as a Missed row (Taken: recordDoseTaken flips THIS row,
  // the vial moves once; Skipped / Missed: the outcome write on the same row). Never deleted here.
  function openNoDoseEditor(log) {
    setLogSheet({
      title: t('log_missed_edit_title'),
      body: t('log_no_dose_edit_msg').replace('{action}', t('log_no_dose')),
      buttons: [
        { label: t('log_mark_taken'), kind: 'primary', onPress: () => setMissedOutcome(log, 'Taken') },
        { label: t('log_mark_skipped'), kind: 'secondary', onPress: () => setMissedOutcome(log, 'Skipped') },
        { label: t('log_mark_missed'), kind: 'secondary', onPress: () => setMissedOutcome(log, 'Missed') },
        { label: t('cancel'), kind: 'secondary' },
      ],
    });
  }

  // S-25 (founder 2026-10-01): a Missed injectable changed to Taken is asked where it
  // was injected first (Skip allowed); Cancel leaves it Missed.
  function setMissedOutcome(log, outcome) {
    if (outcome === 'Taken' && needsSiteQuestion(log.protocols?.type, log.protocols)) {
      setTimeout(() => openSiteEditor(log, 'ask'), 350); // after the sheet has closed
      return;
    }
    if (outcome === 'Taken') { markRowTaken(log, null); return; }
    writeOutcome(log.id, { outcome });
  }

  // A Missed or Skipped row becomes complete (A-50): Today's own path (lib/doseActions
  // recordDoseTaken with the row named, A-78), so it is the same row, the vial or bottle moves
  // once and a past day keeps the row's time. DV-204: an ended protocol's row too (pastEnded) — no
  // plain flip any more (it skipped the cap and the bottle). DV-038: a vial this finishes asks Today's
  // "All doses logged" prompt (its one owner, lib/vialPromptRequests).
  function markRowTaken(row, site) {
    const id = row.logId != null ? row.logId : row.id;
    const protocolId = row.protocolId != null ? row.protocolId : row.protocol_id;
    const atMs = Date.parse(row.loggedAt || row.logged_at);
    let res = null;
    try {
      res = recordDoseTaken(protocolId, { dayKey: Number.isFinite(atMs) ? dayKeyOf(atMs) : undefined, slotMs: Number.isFinite(atMs) ? atMs : undefined, flipRowId: id, injectionSite: site || null, pastEnded: true });
    } catch { res = null; }
    if (!res) { fetchLogs(); return; } // the protocol is gone (deleted elsewhere): nothing to write
    // DV-227: a day that already holds all its doses — say so (it was a silent no-op).
    if (res.alreadyLogged) {
      setLogSheet({ title: t('notif_taken_nothing_title'), body: t('log_take_day_full'), buttons: [{ label: t('ok'), kind: 'primary' }] });
      return;
    }
    // Final review 2026-10-20: a take of TODAY cancels its slot and +5/+10 repeats directly (the same
    // cancel Today's take uses), so a repeat due before the queued resync never fires.
    if (Number.isFinite(atMs) && dayKeyOf(atMs) === dayKeyOf(Date.now())) {
      try {
        const p = getProtocolById(protocolId);
        const handled = p ? handledSlotIndexes({ reminderTime: p.reminder_time, logs: getTodayLogs(p.user_id) || [], protocolId, dayKey: dayKeyOf(atMs), protocol: p }) : new Set();
        if (handled.size) cancelTodaysDoseReminders(protocolId, Math.max(...handled) + 1).catch(() => {});
      } catch { /* the resync below still re-plans */ }
    }
    if (res.vialFinished) requestVialPrompt({ protocol: res.protocol, logId: res.logId });
    syncAllNotifications().catch(() => {}); // test build 3 council item 2: the slot is handled now
    requestSync();
    fetchLogs();
    if (embedded && onChanged) onChanged(); // BK-19: Today's left page follows
  }
  function dayKeyOf(ms) {
    const d = new Date(ms);
    return localISO(d);
  }

  function writeOutcome(logId, fields) {
    try {
      updateDoseLog(logId, fields);
      syncAllNotifications().catch(() => {}); // test build 3 council item 2: Skipped / Taken / Missed change the plan
      requestSync();
      fetchLogs();
      if (embedded && onChanged) onChanged(); // BK-19: Today's left page follows
    } catch { /* ignore */ }
  }

  const gate = embedded && popupGate ? popupGate : null;
  const gateRef = useRef(gate);
  gateRef.current = gate;
  const editorOpenRef = useRef(false);
  function releasePopup() {
    if (!editorOpenRef.current) return;
    editorOpenRef.current = false;
    if (gateRef.current) gateRef.current.closed();
  }
  // A mount that finds the sheet or the editor kept open (fold / unfold built this screen again) gives the sheet its
  // protocol back and takes its place in Today's popup queue (the gate flag is a plain boolean: asking twice is safe).
  const restoredRef = useRef(false);
  useEffect(() => {
    if (!doseSheet && !doseEdit) return;
    // (Another popup on screen already dropped the kept window in its validate above: never shown on top of it.)
    restoredRef.current = true;
    if (gateRef.current) { gateRef.current.opened(); editorOpenRef.current = true; }
    if (doseSheet && doseSheet.protocol_id != null) { try { setSheetProtocol(getProtocolById(doseSheet.protocol_id)); } catch { /* the switch shows the old state */ } }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Leaving the right page with the editor open (another item picked, folded) frees Today's queue.
  useEffect(() => () => {
    if (gateRef.current) gateRef.current.wait(null); // a waiting editor of this page is dropped
    releasePopup();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // mode 'edit': a saved dose's site. mode 'ask': a Missed dose about to become Taken.
  async function openSiteEditor(log, mode = 'edit') {
    // Oral supplements have no injection site — nothing to edit here.
    if (!['recon', 'rtu'].includes(log.protocols?.type)) return;
    // BK-20: Today's site question / vial prompt / "still going?" is open or queued — the
    // editor opens when it has closed. Claimed before the first await, so nothing slips in.
    // Opened from the dose sheet, the gate the sheet holds is kept (never asked twice).
    if (gate && !editorOpenRef.current) {
      if (gate.busy()) { gate.wait(() => openSiteEditor(log, mode)); return; }
      gate.opened();
      editorOpenRef.current = true;
    }
    const user = await getCachedUser();
    if (!user && mode !== 'ask') { releasePopup(); return; }
    const since = new Date();
    since.setDate(since.getDate() - SITE_HISTORY_DAYS);
    const recent = user ? (getLogsSince(user.id, since.toISOString()) || []) : [];
    setBodyMapTarget({
      logId: log.id,
      loggedAt: log.logged_at,
      protocolName: log.protocols ? logName(log) : null,
      protocolId: log.protocol_id ?? null,
      initialStored: mode === 'ask' ? null : (log.injection_site || null),
      recentLogs: recent,
      mode,
    });
    setBodyMapVisible(true);
  }

  // Every way out of the picker goes through ONE plan (lib/sitePickerActions.js).
  function siteAction(action, stored) {
    const tgt = bodyMapTarget;
    if (!tgt) return;
    const plan = planSitePickerAction({ mode: tgt.mode, action });
    if (!plan.close) return;
    clearDraft(siteDraftKey(tgt.logId)); // a deliberate way out ends the kept choice (A-77)
    setBodyMapVisible(false);
    setBodyMapTarget(null);
    releasePopup(); // BK-20: a question of Today's that waited may open now
    if (!tgt.logId) return;
    if (plan.commit) markRowTaken(tgt, plan.writeSite ? stored : null);
    else if (plan.writeSite) writeOutcome(tgt.logId, { injection_site: stored });
  }
  function handleSiteSave({ stored }) { siteAction('save', stored); }
  function handleSiteSkip() { siteAction('skip'); }
  function handleSiteClose() { siteAction('cancel'); }
  function handleSiteBack() {
    const tgt = bodyMapTarget;
    if (!tgt || !planSitePickerAction({ mode: tgt.mode, action: 'back' }).confirm) { siteAction('back'); return; }
    // Asked from inside the picker (BodyMapModal sheet): Stay first, Leave in the risk colour.
    setSiteSheet({
      title: t('today_site_back_title'),
      body: t('today_site_back_msg'),
      buttons: [
        { label: t('today_site_back_stay'), kind: 'secondary' },
        { label: t('today_site_back_leave'), kind: 'danger', onPress: () => siteAction('leave') },
      ],
    });
  }

  // ── The dose sheet (founder 2026-10-02, option A) ──────────────────────────────────
  // Tap a Taken / Skipped row: its sheet (Status / When / Site, Change site for an
  // injectable, Delete this dose). BK-20: it is a popup like the site editor — it waits
  // for Today's, holds the gate through Change site / the confirm, and frees it at the end.
  function openDoseSheet(log) {
    if (gate && !editorOpenRef.current) {
      if (gate.busy()) { gate.wait(() => openDoseSheet(log)); return; }
      gate.opened();
      editorOpenRef.current = true;
    }
    let p = null;
    try { p = log.protocol_id != null ? getProtocolById(log.protocol_id) : null; } catch { p = null; }
    setSheetProtocol(p);
    setDoseSheet(log);
  }
  // Done (the small one or the big one, DO-12), a tap outside, or the back gesture. DO-10: the observation
  // being typed is saved first. Opened from Today's row on the phone: back to Today.
  function closeDoseSheet() {
    flushNote();
    afterSheetRef.current = null;
    setDoseSheet(null);
    releasePopup();
    if (backOnClose.current && !embedded) { backOnClose.current = false; try { navigation.goBack(); } catch { /* nothing to go back to */ } }
  }

  // ── The dose's mark and observation (option B, founder 2026-11-24; docs/specs/dose-observation.md) ──
  // Every write goes through setDoseObservation: only on a row that is still a completed dose.
  function afterSheetWrite() {
    requestSync();
    fetchLogs();
    if (embedded && onChanged) onChanged(); // Today's "Doses concluídas" row follows
  }
  // DO-7: a mark is saved on the tap.
  function setSheetContext(log, value) {
    if (!setDoseObservation(log.id, { dose_context: value })) { fetchLogs(); return; }
    setDoseSheet((cur) => (cur && cur.id === log.id ? { ...cur, dose_context: value } : cur));
    afterSheetWrite();
  }
  // DO-9: Salvar. → the row as saved, or null when the row is no longer a completed dose (the text stays
  // in the draft: never thrown away on a maybe).
  function writeSheetNote(log, text) {
    if (!setDoseObservation(log.id, { dose_note: text })) { fetchLogs(); return null; }
    clearDraft(noteDraftKey(log.id));
    const fresh = { ...log, dose_note: cleanNote(text) };
    setDoseSheet((cur) => (cur && cur.id === log.id ? { ...cur, dose_note: fresh.dose_note } : cur));
    afterSheetWrite();
    return fresh;
  }
  function saveSheetNote(text) {
    Keyboard.dismiss();
    const log = sheetRef.current;
    if (log) writeSheetNote(log, text);
  }
  // DO-10: the open sheet's typed observation is saved (closing, leaving for another action, the app going
  // to the background). → the row as it is now (saved or unchanged), or null.
  function flushNote() {
    const log = sheetRef.current;
    if (!log || !canObserveDose(log)) return null;
    const next = noteToSave(getDraft(noteDraftKey(log.id)), log.dose_note);
    if (next === undefined) { clearDraft(noteDraftKey(log.id)); return log; }
    return writeSheetNote(log, next);
  }
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => { if (st !== 'active') flushNote(); });
    return () => { try { sub.remove(); } catch { /* older RN */ } };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // DO-20: "Repetir nas próximas doses" — on copies this dose's mark and observation (the typed text saved
  // first) into the protocol; off clears both. No dose already logged changes.
  function setSheetRepeat(log, on) {
    if (on && !repeatAllowed(sheetProtocol)) return; // DO-30: one dose a day only (the switch is not drawn otherwise)
    const fresh = on ? flushNote() : null;
    if (log.protocol_id == null) return;
    try { updateProtocol(log.protocol_id, on ? repeatOnFields(fresh || log) : REPEAT_OFF); } catch { return; }
    try { setSheetProtocol(getProtocolById(log.protocol_id)); } catch { /* the switch shows the old state */ }
    requestSync();
  }
  // The next popup opens once the sheet has gone (iOS cannot present a Modal while another
  // one is still animating out): Modal onDismiss on iOS, a short timer as the fallback.
  const afterSheetRef = useRef(null);
  const afterTimerRef = useRef(null);
  function runAfterSheet() {
    if (afterTimerRef.current) { clearTimeout(afterTimerRef.current); afterTimerRef.current = null; }
    const fn = afterSheetRef.current;
    afterSheetRef.current = null;
    if (fn) fn();
  }
  function leaveSheetThen(fn) {
    flushNote(); // DO-10: typed text is saved before the sheet leaves for another action
    backOnClose.current = false; // the person goes on working in the Dose log
    afterSheetRef.current = fn;
    setDoseSheet(null);
    afterTimerRef.current = setTimeout(runAfterSheet, Platform.OS === 'ios' ? 700 : 50);
  }
  useEffect(() => () => { if (afterTimerRef.current) clearTimeout(afterTimerRef.current); }, []);

  // AD-95 / F2 (founder 2026-10-26, picture docs/design/f2-dose-time-edit.html): "Alterar horário" and
  // "Alterar dose" — the sheet leaves, the editor opens holding the same popup turn (BK-20), freed on close.
  function openDoseEdit(log, mode) {
    leaveSheetThen(() => setDoseEdit({ mode, log, name: logName(log), when: doseWhen(log) }));
  }
  function closeDoseEdit() {
    setDoseEdit(null);
    releasePopup();
  }
  function saveDoseEdit(mode, value) {
    const log = doseEdit && doseEdit.log;
    if (!log) return;
    closeDoseEdit();
    // Only this row changes: its time (the curve follows it) or its own amount (the curve changes from
    // it on). Reminders are re-planned (a time moved to another day).
    if (mode === 'time') { writeOutcome(log.id, timeEditFields(log, value)); return; }
    const unit = value.unit || unitForDoseEdit(log);
    // DL-15 / AD-95 F3: a dose of the active vial corrected to another amount moves that vial by the
    // difference — read before the row changes (the plan finds the vial from the rows as they are). Review
    // 2026-10-27 #1: nothing waits before the write (the row's own user_id, no session read).
    let fix = null;
    try { fix = vialAfterOneDoseEdit(log, { amount: value.amount, unit }, deleteContext(log, log.user_id)); } catch { fix = null; }
    writeOutcome(log.id, { dose_amount: value.amount, dose_unit: unit });
    if (fix) {
      try { updateVial(fix.id, { total_doses: fix.total_doses }); syncAllNotifications().catch(() => {}); requestSync(); } catch { /* the dose itself is saved */ }
    }
  }

  // Change site: the existing site editor, exactly as the row tap opened it before.
  function changeSiteFromSheet(log) {
    leaveSheetThen(() => openSiteEditor(log));
  }
  // A-50: Skipped → complete from the dose sheet; an injectable asks its site first (S-25).
  function takeFromSheet(log) {
    if (needsSiteQuestion(log.protocols?.type, log.protocols)) leaveSheetThen(() => openSiteEditor(log, 'ask'));
    else leaveSheetThen(() => { releasePopup(); markRowTaken(log, null); });
  }

  // DV-243 F2: a Skipped row marked "No dose was due" — the Missed sheet's own write (the same row's
  // outcome becomes NoDose; nothing deleted), after the dose sheet has left.
  function noDoseFromSheet(log) {
    leaveSheetThen(() => { releasePopup(); setMissedOutcome(log, NO_DOSE); });
  }

  // "Delete this dose" → the Graduated confirm. The body says what really happens to the
  // supply (the same plan the write uses).
  function askDelete(log) {
    leaveSheetThen(async () => {
      let supply = 'none';
      let glucoseKept = null;
      try {
        const user = await getCachedUser();
        if (user) {
          const plan = planDeleteDose(log, deleteContext(log, user.id));
          supply = plan.supply;
          glucoseKept = plan.glucoseKept;
        }
      } catch { /* the plain body */ }
      setDeleteAsk({ log, supply, glucoseKept });
    });
  }
  function closeDeleteAsk() {
    setDeleteAsk(null);
    releasePopup();
  }

  // What the plan reads, fresh: the protocol, its vials, the user's dose rows.
  function deleteContext(log, userId) {
    const protocol = log.protocol_id != null ? getProtocolById(log.protocol_id) : null;
    const vials = protocol ? (getVialsForProtocol(protocol.id) || []) : [];
    // Insulin: the diary's entries, to tell whether a glucose reading stays (planDeleteDose glucoseKept).
    let diaryEntries = [];
    if (log.diary_entry_id) { try { diaryEntries = (readInsulinDiary(userId) || {}).entries || []; } catch { diaryEntries = []; } }
    return { protocol, vials, takenLogs: getAllLogs(userId) || [], diaryEntries };
  }

  // The delete: exactly what Today's Undo does for this row (lib/deleteDose.js
  // planDeleteDose → lib/markTaken.js planUndoTake): the sync tombstone, one dose back to
  // the vial it used (or one serving to the bottle), then sync, the list and Today.
  async function applyDelete(log) {
    try {
      const user = await getCachedUser();
      if (!user) return;
      const plan = planDeleteDose(log, deleteContext(log, user.id));
      if (!plan.deleteIds.length) return;
      for (const id of plan.deleteIds) {
        deleteDoseLog(id);
        rememberDeleted(id); // Today's Undo of this row must never run after it
      }
      // Supply is best-effort: the delete itself is already saved.
      try {
        if (plan.vialRestore) {
          const { id, ...fields } = plan.vialRestore;
          updateVial(id, fields);
        }
        if (plan.oralRestore) updateProtocol(plan.oralRestore.protocolId, { units_taken: plan.oralRestore.units_taken });
        if (plan.vialRestore || plan.oralRestore) syncAllNotifications().catch(() => {});
      } catch { /* supply update is best-effort */ }
      // Test build 3 council item 2: a deleted Taken row of a slot still ahead is owed again.
      syncAllNotifications().catch(() => {});
      requestSync();
      fetchLogs();
      if (embedded && onChanged) onChanged(); // BK-19: Today's left page follows
    } catch (err) {
      setLogSheet(errorSheet(t, 'save', friendlyError(err, t, 'error_save_failed'))); // DV-233
    }
  }

  // "Today, 11:51 AM" / "Yesterday, …" / "Fri, …" / "Sep 3, …" (the row's own time format).
  function doseWhen(log) {
    const d = new Date(log.logged_at);
    const time = timeOf(log.logged_at);
    const kind = doseDayKind(log.logged_at);
    let day;
    if (kind === 'today') day = t('today_today_pill');
    else if (kind === 'yesterday') day = t('today_yesterday');
    else if (kind === 'weekday') day = t(WEEKDAY_KEYS[d.getDay()]);
    else {
      day = formatDate(d, language, 'dayMonthAuto');
    }
    return `${day}, ${time}`;
  }

  async function fetchLogs() {
    try {
      const user = await getCachedUser();
      if (!user) return;
      const data = getAllLogs(user.id);
      // Map local join fields to match expected shape: { protocols: { name, color, type } }
      const mapped = (data || []).map(row => ({
        ...row,
        protocols: row.protocol_name ? { name: row.protocol_name, compound_id: row.protocol_compound_id || null, color: row.protocol_color, type: row.protocol_type } : null,
      }));
      setLogs(mapped);
    } finally { setLoaded(true); }
  }

  const filteredLogs = logs.filter(l => {
    if (filter === 'All') return true;
    return l.outcome === filter;
  });

  // Group by local calendar day (year included in the key so e.g. Jul 3 2025
  // and Jul 3 2026 stay separate); returns SectionList-shaped sections.
  function buildSections(logs) {
    const groups = {};
    const order = [];
    logs.forEach(log => {
      const d = new Date(log.logged_at);
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      if (!groups[key]) {
        groups[key] = {
          key,
          title: formatDate(d, language, 'weekdayLongDayMonthAuto'),
          data: [],
        };
        order.push(key);
      }
      groups[key].data.push(log);
    });
    return order.map(key => groups[key]);
  }

  // DO-16: a completed dose's mark and observation lines (the old per-dose notes and tags lines never had data
  // on the phone and are gone, DV-181).
  const markOf = (log) => (canObserveDose(log) ? markLabel(log.dose_context, t) : null);
  const noteOf = (log) => (canObserveDose(log) ? cleanNote(log.dose_note) : null);

  // Status = a dot + a word (DESIGN.md §5); schedule colors, never good/bad on the body.
  function outcomeColor(outcome) {
    if (outcome === 'Taken') return colors.ok;
    // Skipped is a neutral fact; red is only for a missed dose (DESIGN.md §2.1, founder 2026-10-01).
    if (outcome === 'Skipped') return colors.ink2;
    // DV-243: "No dose was due" is a neutral mark, grey (picture #dv243).
    if (outcome === NO_DOSE) return colors.ink3;
    return colors.risk;
  }

  function outcomeLabel(outcome) {
    if (outcome === 'Taken') return t('log_taken');
    if (outcome === 'Skipped') return t('log_skipped');
    return t('log_missed');
  }

  // One dose's status, in the singular (founder 2026-10-02); the counts keep outcomeLabel.
  function statusWord(outcome) {
    if (outcome === 'Taken') return t('log_status_taken');
    if (outcome === 'Skipped') return t('log_status_skipped');
    if (outcome === NO_DOSE) return t('log_no_dose');
    return t('log_status_missed');
  }

  function typeIcon(type) {
    if (type === 'recon') return 'type_vial';
    if (type === 'rtu') return 'syringe';
    if (type === 'oral') return 'type_capsule';
    return 'syringe';
  }

  const sections = buildSections(filteredLogs);

  // A-30: the counts are doses logged in the app; declared history (dated before its protocol was
  // added) stays in the list but is not counted.
  const counted = outcomeCounts(logs);
  const takenCount = counted.Taken;
  const skippedCount = counted.Skipped;
  const missedCount = counted.Missed;

  const filters = [
    { key: 'All', label: t('log_all') },
    { key: 'Taken', label: t('log_taken') },
    { key: 'Skipped', label: t('log_skipped') },
    { key: 'Missed', label: t('log_missed') },
  ];
  const counts = [
    { key: 'Taken', n: takenCount },
    { key: 'Skipped', n: skippedCount },
    { key: 'Missed', n: missedCount },
  ];

  // The dose sheet keeps its last row on screen while it fades out.
  const lastSheetRef = useRef(null);
  if (doseSheet) lastSheetRef.current = doseSheet;
  const shownSheet = doseSheet || lastSheetRef.current;
  const sheetInjectable = !!shownSheet && INJECTABLE.includes(shownSheet.protocols?.type);
  // AD-95: the dose this Taken dose was given at (an injectable: the curve's compounds).
  const sheetDose = !!shownSheet && canEditDose(shownSheet) && shownSheet.dose_amount != null
    ? `${formatNumber(shownSheet.dose_amount, language, { trim: true, grouping: false })}\u00A0${shownSheet.dose_unit || ''}`.trim() : null;
  const sheetSite = sheetInjectable && shownSheet.injection_site
    ? (describeStored(shownSheet.injection_site, t) || summarizeStored(shownSheet.injection_site, t))
    : null;

  // "Delete this dose?" (DTSheet, the Graduated confirm Today's "Skip dose?" uses). The body
  // says what the delete really does to the supply: a dose back to the vial, a serving
  // back to the bottle, or (a skipped dose, a vial that cannot be told) the row only.
  const DELETE_BODY = { vial: 'log_delete_body', bottle: 'log_delete_body_oral', none: 'log_delete_body_plain' };
  const deleteSheet = deleteAsk ? {
    title: t('log_delete_title'),
    body: t(DELETE_BODY[deleteAsk.supply] || DELETE_BODY.none)
      .replace('{name}', logName(deleteAsk.log))
      .replace('{when}', doseWhen(deleteAsk.log))
      + (deleteAsk.glucoseKept
        ? '\n\n' + t('log_delete_glucose_kept').replace('{value}', decimalText(deleteAsk.glucoseKept.value, language)).replace('{unit}', deleteAsk.glucoseKept.unit)
        : ''),
    buttons: [
      { label: t('cancel'), kind: 'secondary' },
      { label: t('log_delete'), kind: 'danger', onPress: () => applyDelete(deleteAsk.log) },
    ],
  } : null;

  // The curve button: in the nav row, or beside the title when Today's lead sits above (FT-1).
  const curveBtn = (
    <TouchableOpacity
      style={s.curveBtn}
      onPress={async () => { Analytics.viewed('serum_curve'); const pro = await hasPremium(); navigation.navigate(pro ? 'SerumCurve' : 'Paywall', pro ? undefined : { source: 'log_serum' }); }}
      accessibilityRole="button"
      accessibilityLabel={t('curve_btn')}
    >
      <FeatureIcon name="curve" size={15} color={colors.ink} />
      <WholeWordText style={s.curveBtnText}>{t('curve_btn')}</WholeWordText>
    </TouchableOpacity>
  );

  // Everything above the day sections scrolls with them (one list, no fixed bars).
  const leadEl = lead ? <View style={s.leadBleed} onLayout={(e) => { leadH.current = e.nativeEvent.layout.height; applyScroll(); }}>{lead}</View> : null;
  const header = (
    <View style={s.top}>
      {lead ? (
        <View style={s.leadTitleRow}>
          <WholeWordText style={[s.title, s.titleLead]} maxScale={1.4}>{t('log_title')}</WholeWordText>
          {curveBtn}
        </View>
      ) : <WholeWordText style={s.title} maxScale={1.4}>{t('log_title')}</WholeWordText>}
      {/* A-181 option B: the state of the data, never an alert colour (DESIGN.md §2.5) */}
      {unsync ? (
        <View style={s.unsyncCard}>
          <View style={s.unsyncHead}>
            <FeatureIcon name="refresh" size={18} color={colors.ink2} />
            <WholeWordText style={s.unsyncTitle}>
              {unsync.never ? t('log_unsynced_never') : t('log_unsynced_title').replace('{date}', formatDate(new Date(unsync.sinceMs), language, 'dayMonth') || '')}
            </WholeWordText>
          </View>
          <WholeWordText style={s.unsyncBody}>{t(pluralKey('log_unsynced_count', unsync.count, language)).replace('{n}', String(unsync.count))}</WholeWordText>
          {unsync.old ? <WholeWordText style={s.unsyncBody}>{t('log_unsynced_old')}</WholeWordText> : null}
          <TouchableOpacity onPress={syncNow} disabled={syncing} style={s.syncBtn} accessibilityRole="button" accessibilityState={{ busy: syncing, disabled: syncing }} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <DecoratedText style={s.syncBtnText}>{t('sync_now')}</DecoratedText>
            {syncing ? <ActivityIndicator size="small" color={colors.ink2} /> : null}
          </TouchableOpacity>
        </View>
      ) : null}
      {/* UP-24 (option B): doses with no record before the 14 days — the A-181 card style, no alert colour */}
      {unrecCard ? (() => {
        const ct = cardTexts(unrecCard, { t, language, fmtDay: (ms) => formatDate(new Date(ms), language, 'dayMonth') });
        return (
          <View style={s.unsyncCard}>
            <View style={s.unsyncHead}>
              <FeatureIcon name="calendar" size={18} color={colors.ink2} />
              <WholeWordText style={s.unsyncTitle}>{ct.title}</WholeWordText>
            </View>
            <WholeWordText style={s.unsyncBody}>{ct.body}</WholeWordText>
            <TouchableOpacity onPress={answerUnrecorded} style={s.syncBtn} accessibilityRole="button" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <DecoratedText style={s.syncBtnText}>{ct.action}</DecoratedText>
            </TouchableOpacity>
          </View>
        );
      })() : null}
      {/* Why the log matters — moved here from Today (today-build-handoff.md item 15) */}
      <View style={s.expl}>
        <WholeWordText style={s.explText}>{t('today_streak_explainer')}</WholeWordText>
      </View>
      {/* Plain counts with a status dot — no tinted boxes (founder approved) */}
      <View style={s.trio}>
        {counts.map(c => (
          <View key={c.key} style={s.trioCol} accessible accessibilityLabel={`${c.n} ${outcomeLabel(c.key)}`}>
            <WholeWordText style={s.trioNum}>{c.n}</WholeWordText>
            <View style={s.trioCapRow}>
              <View style={[s.statusDot, { backgroundColor: outcomeColor(c.key) }]} />
              <WholeWordText style={s.trioCap}>{outcomeLabel(c.key)}</WholeWordText>
            </View>
            {c.key === 'Missed' && unsync ? <WholeWordText style={s.trioSub}>{t(pluralKey('log_unrecorded_n', unsync.count, language)).replace('{n}', String(unsync.count))}</WholeWordText> : null}
          </View>
        ))}
      </View>
      {/* Filter: the shared bar (founder 2026-10-02, Q2 = B). Never in a horizontal
          ScrollView (A-63: that grew to fill the screen and stretched each chip). */}
      <SegmentedBar items={filters} value={filter} onChange={setFilter} />
    </View>
  );

  return (
    <SafeAreaView style={s.container} edges={embedded ? [] : TAB_SCREEN_EDGES}>
      {!lead && (
      <View style={[s.nav, embedded && s.navEmbedded]}>
        {!embedded && (
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel={t('common_back')}
          >
            <WholeWordText style={s.back}>‹ {backLabelFor(navigation, t)}</WholeWordText>
          </TouchableOpacity>
        )}
        {curveBtn}
      </View>
      )}

      {/* A-135 council (4a): on the book's right page (embedded) the page ground stays plain while it
          loads — no spinner on the opening (founder rule, picture a135). */}
      {/* FT-1: with Today's lead the list is always mounted (the lead never mounts twice); while it
          loads it holds only the lead, no counts and no empty state (A-120). */}
      {listState === 'loading' && !lead ? (
        <View style={s.loadingBox}>
          {!embedded && <ActivityIndicator size="large" color={colors.accent} />}
        </View>
      ) : (
      <SectionList
        ref={listRef}
        sections={listState === 'loading' ? [] : sections}
        keyExtractor={(item) => String(item.id)}
        showsVerticalScrollIndicator={false}
        style={s.scroll}
        contentContainerStyle={s.centered}
        stickySectionHeadersEnabled={false}
        ListHeaderComponent={lead ? <>{leadEl}{listState === 'loading' ? null : header}</> : header}
        ListEmptyComponent={listState === 'loading' ? null : (
          <View style={s.emptyState}>
            <View style={s.emptyIcon}><FeatureIcon name="journal" size={44} color={colors.ink3} /></View>
            <WholeWordText style={s.emptyTitle}>
              {listState === 'empty' && filter === 'All'
                ? t('log_empty_title')
                : t({ Taken: 'log_none_taken', Skipped: 'log_none_skipped', Missed: 'log_none_missed' }[filter] || 'log_empty_title')}
            </WholeWordText>
            {listState === 'empty' && filter === 'All' && <WholeWordText style={s.emptySub}>{t('log_empty_sub')}</WholeWordText>}
          </View>
        )}
        renderSectionHeader={({ section }) => (
          <View style={s.groupHeader}>
            <WholeWordText style={s.groupDate}>{section.title}</WholeWordText>
            <WholeWordText style={s.groupCount}>
              {section.data.length} {section.data.length > 1 ? t('log_doses') : t('log_dose')}
            </WholeWordText>
          </View>
        )}
        renderSectionFooter={() => <View style={{ height: 16 }} />}
        renderItem={({ item: log, index, section }) => {
          const first = index === 0;
          const last = index === section.data.length - 1;
          // Every row opens: a Missed row its Mark taken / Mark skipped editor, a Taken or
          // Skipped row its dose sheet (founder 2026-10-02, option A).
          return (
            <TouchableOpacity
              style={[s.row, first && s.rowFirst, last && s.rowLast]}
              onPress={() => log.outcome === 'Missed' ? openMissedEditor(log) : log.outcome === NO_DOSE ? openNoDoseEditor(log) : openDoseSheet(log)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={`${logName(log)}, ${statusWord(log.outcome)}`}
              accessibilityHint={log.outcome === 'Missed' || log.outcome === NO_DOSE ? t('log_missed_edit_title') : undefined}
            >
              <View style={[s.rowInner, !first && s.rowSep]}>
                <View style={s.logInfo}>
                  <View style={s.logNameRow}>
                    <FeatureIcon name={typeIcon(log.protocols?.type)} size={15} color={colors.ink2} />
                    <WholeWordText style={s.logName}>{logName(log)}</WholeWordText>
                  </View>
                  {log.injection_site ? (
                    <View style={s.detailRow}>
                      <FeatureIcon name="pin" size={13} color={colors.ink3} />
                      <WholeWordText style={s.logDetail}>{summarizeStored(log.injection_site, t) || log.injection_site}</WholeWordText>
                    </View>
                  ) : null}
                  {markOf(log) ? (
                    <View style={s.detailRow}>
                      <FeatureIcon name="tag" size={13} color={colors.ink3} />
                      <WholeWordText style={s.logDetail}>{markOf(log)}</WholeWordText>
                    </View>
                  ) : null}
                  {noteOf(log) ? (
                    <View style={[s.detailRow, s.noteRow]}>
                      <FeatureIcon name="chat" size={13} color={colors.ink3} />
                      <WholeWordText style={s.logDetail} numberOfLines={2} ellipsizeMode="tail">{noteOf(log)}</WholeWordText>
                    </View>
                  ) : null}
                </View>
                <View style={s.logRight}>
                  <WholeWordText style={s.logTime}>
                    {timeOf(log.logged_at)}
                  </WholeWordText>
                  <View style={s.outcomeRow}>
                    <View style={[s.statusDot, { backgroundColor: outcomeColor(log.outcome) }]} />
                    <WholeWordText style={[s.outcomeWord, { color: outcomeColor(log.outcome) }]}>{statusWord(log.outcome)}</WholeWordText>
                  </View>
                </View>
                <RowChevron color={colors.tick} />
              </View>
            </TouchableOpacity>
          );
        }}
        ListFooterComponent={<View style={{ height: 40 }} />}
      />
      )}

      {/* Part 18: on the Dose log screen only — never on Today's right page (the dose-logging path). */}
      {!embedded && <FeatureExplainerGate candidates={logExplainers} />}

      {/* The dose sheet (founder 2026-10-02, option A; Graduated sheet look). */}
      <Modal
        visible={!!doseSheet}
        transparent
        animationType="fade"
        onRequestClose={closeDoseSheet}
        onDismiss={runAfterSheet}
      >
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.flex}>
        <Pressable style={s.sheetScrim} onPress={closeDoseSheet} accessible={false}>
          {shownSheet ? (
            <Pressable style={[s.doseSheet, { paddingBottom: 22 + insets.bottom, maxHeight: winH - insets.top - 24 }]} onPress={() => {}} accessible={false} accessibilityViewIsModal onAccessibilityEscape={closeDoseSheet}>
              <View style={s.sheetHead}>
                <WholeWordText style={s.sheetTitle} accessibilityRole="header" numberOfLines={2}>
                  {logName(shownSheet)}
                </WholeWordText>
                <TouchableOpacity onPress={closeDoseSheet} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} accessibilityRole="button">
                  <WholeWordText style={s.sheetDone}>{t('done')}</WholeWordText>
                </TouchableOpacity>
              </View>
              <ScrollView style={s.sheetScroll} contentContainerStyle={s.sheetBody} bounces={false} showsVerticalScrollIndicator={false} {...sheetLift.scrollProps}>
              <View>
                <View style={s.kvRow}>
                  <WholeWordText style={s.kvKey}>{t('log_sheet_status')}</WholeWordText>
                  <WholeWordText style={s.kvVal}>{statusWord(shownSheet.outcome)}</WholeWordText>
                </View>
                {sheetDose ? (
                  <View style={s.kvRow}>
                    <WholeWordText style={s.kvKey}>{t('log_sheet_dose')}</WholeWordText>
                    <WholeWordText style={s.kvVal}>{sheetDose}</WholeWordText>
                  </View>
                ) : null}
                <View style={[s.kvRow, !sheetSite && s.kvRowEnd]}>
                  <WholeWordText style={s.kvKey}>{t('log_sheet_when')}</WholeWordText>
                  <WholeWordText style={s.kvVal}>{doseWhen(shownSheet)}</WholeWordText>
                </View>
                {sheetSite ? (
                  <View style={[s.kvRow, s.kvRowEnd]}>
                    <WholeWordText style={s.kvKey}>{t('log_sheet_site')}</WholeWordText>
                    <WholeWordText style={s.kvVal}>{sheetSite}</WholeWordText>
                  </View>
                ) : null}
              </View>
              {/* DO-7..DO-11, DO-20: the marks, the observation, the emergency line, the repeat — a completed dose only */}
              {canObserveDose(shownSheet) && (
                <DoseObservation
                  log={shownSheet}
                  protocol={sheetProtocol}
                  name={logName(shownSheet)}
                  onContext={(v) => setSheetContext(shownSheet, v)}
                  onSaveNote={saveSheetNote}
                  onRepeat={(on) => setSheetRepeat(shownSheet, on)}
                  onNoteFocus={sheetLift.liftField}
                />
              )}
              {sheetInjectable && (
                <TouchableOpacity style={s.changeSite} onPress={() => changeSiteFromSheet(shownSheet)} accessibilityRole="button">
                  <WholeWordText style={s.changeSiteText}>{t('log_change_site')}</WholeWordText>
                  <RowChevron color={colors.ink3} />
                </TouchableOpacity>
              )}
              {canEditTime(shownSheet) && (
                <TouchableOpacity style={s.changeSite} onPress={() => openDoseEdit(shownSheet, 'time')} accessibilityRole="button">
                  <WholeWordText style={s.changeSiteText}>{t('log_change_time')}</WholeWordText>
                  <RowChevron color={colors.ink3} />
                </TouchableOpacity>
              )}
              {canEditDose(shownSheet) && (
                <TouchableOpacity style={s.changeSite} onPress={() => openDoseEdit(shownSheet, 'dose')} accessibilityRole="button">
                  <WholeWordText style={s.changeSiteText}>{t('log_change_dose')}</WholeWordText>
                  <RowChevron color={colors.ink3} />
                </TouchableOpacity>
              )}
              {shownSheet.outcome === 'Skipped' && (
                <TouchableOpacity style={s.takeBtn} onPress={() => takeFromSheet(shownSheet)} accessibilityRole="button">
                  <WholeWordText style={s.takeBtnText}>{t('log_mark_taken')}</WholeWordText>
                </TouchableOpacity>
              )}
              {/* DV-243 F2: a Skipped row (a 1.3.0 user's way out of a false Missed) can become "no dose" too. */}
              {shownSheet.outcome === 'Skipped' && (
                <WholeWordText style={s.noDoseNote}>{t('log_skipped_no_dose').replace('{action}', t('log_no_dose'))}</WholeWordText>
              )}
              {shownSheet.outcome === 'Skipped' && (
                <TouchableOpacity style={s.noDoseBtn} onPress={() => noDoseFromSheet(shownSheet)} accessibilityRole="button">
                  <WholeWordText style={s.noDoseBtnText}>{t('log_no_dose')}</WholeWordText>
                </TouchableOpacity>
              )}
              {/* DO-12: the big Concluído (it only closes the sheet, saving the observation being typed). */}
              <TouchableOpacity style={s.doneBtn} onPress={closeDoseSheet} accessibilityRole="button">
                <WholeWordText style={s.doneBtnText}>{t('done')}</WholeWordText>
              </TouchableOpacity>
              {/* DV-243: a "no dose" mark is never deleted (the scan would write the Missed row back). */}
              {shownSheet.outcome !== NO_DOSE && (
                <TouchableOpacity style={s.dangerBtn} onPress={() => askDelete(shownSheet)} accessibilityRole="button">
                  <WholeWordText style={s.dangerBtnText}>{t('log_delete_dose')}</WholeWordText>
                </TouchableOpacity>
              )}
              {sheetLift.spacer}
              </ScrollView>
            </Pressable>
          ) : null}
        </Pressable>
        </KeyboardAvoidingView>
      </Modal>

      <DoseEditSheet edit={doseEdit} onClose={closeDoseEdit} onSave={saveDoseEdit} />
      <UnrecordedHost ref={unrecHostRef}
        onOpenChange={(open) => { if (!open && gate) gate.closed(); }}
        onChanged={() => { fetchLogs(); refreshUnsync(); if (embedded && onChanged) onChanged(); }} />
      <DTSheet config={deleteSheet} onClose={closeDeleteAsk} />
      <DTSheet config={logSheet} onClose={() => setLogSheet(null)} />

      <BodyMapModal
        visible={bodyMapVisible}
        onClose={handleSiteClose}
        onBack={handleSiteBack}
        onSkip={bodyMapTarget?.mode === 'ask' ? handleSiteSkip : null}
        onSave={handleSiteSave}
        initialStored={bodyMapTarget?.initialStored || null}
        protocolName={bodyMapTarget?.protocolName || null}
        protocolId={bodyMapTarget?.protocolId ?? null}
        recentLogs={bodyMapTarget?.recentLogs || []}
        sheet={siteSheet}
        onSheetClose={() => setSiteSheet(null)}
        draftKey={bodyMapTarget && bodyMapTarget.logId ? siteDraftKey(bodyMapTarget.logId) : null}
      />
    </SafeAreaView>
  );
}

// The back row names the screen it returns to (prototype navrow), else "Back". The tab under the stack is
// read by lib/navBack tabUnder (right after the start it said "‹ Voltar" over Today, Fold 2026-12-03).
function backLabelFor(navigation, t) {
  try {
    const tab = tabUnder(navigation.getState());
    if (tab) return t(TAB_KEYS[tab]);
  } catch { /* fall through */ }
  return t('back');
}

// Graduated (docs/design/prototype.html doseLog(); DESIGN.md §3–§5).
const makeStyles = (c) => StyleSheet.create({
  centered: { width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  container: { flex: 1, backgroundColor: c.ground },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, paddingHorizontal: 16 },
  navEmbedded: { justifyContent: 'flex-end' },
  back: { fontSize: 17, color: c.ink },
  // secondary action: an outline pill (the curve is one tap down, not the screen's action)
  curveBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, borderRadius: 18, paddingHorizontal: 14, borderWidth: 1, borderColor: c.line },
  curveBtnText: { fontSize: 13, color: c.ink },
  scroll: { flex: 1, paddingHorizontal: 16 },
  top: { gap: 12, paddingBottom: 16 },
  leadBleed: { marginHorizontal: -16 },
  leadTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 8 },
  titleLead: { fontSize: 22, fontWeight: '700', letterSpacing: 0, paddingTop: 0, flexShrink: 1 },
  title: { fontSize: 34, fontWeight: '600', color: c.ink, letterSpacing: -0.7, paddingHorizontal: 4, paddingTop: 4 },
  expl: { backgroundColor: c.raised, borderRadius: 20, paddingVertical: 14, paddingHorizontal: 16 },
  explText: { fontSize: 15, lineHeight: 20, color: c.ink2 },
  trio: { flexDirection: 'row', gap: 8, paddingHorizontal: 4 },
  trioCol: { flex: 1, minWidth: 0, gap: 4 },
  trioNum: { fontSize: 34, fontWeight: '300', color: c.ink, letterSpacing: -1, fontVariant: ['tabular-nums'] },
  trioCapRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  trioCap: { fontSize: 12, fontWeight: '500', color: c.ink2, flexShrink: 1 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  trioSub: { fontSize: 12, lineHeight: 16, fontWeight: '500', color: c.ink3, fontVariant: ['tabular-nums'] },
  // A-181 option B (picture .ncard / .tbtn): a raised card, a text button.
  unsyncCard: { backgroundColor: c.raised, borderRadius: 20, paddingVertical: 14, paddingHorizontal: 16, gap: 6 },
  unsyncHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  unsyncTitle: { fontSize: 17, fontWeight: '600', color: c.ink, flexShrink: 1 },
  unsyncBody: { fontSize: 15, lineHeight: 20, color: c.ink2 },
  syncBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', minHeight: 24, paddingTop: 4 },
  syncBtnText: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: c.ink, textDecorationLine: 'underline' },
  emptyState: { alignItems: 'center', paddingTop: 48, paddingHorizontal: 20 },
  loadingBox: { flex: 1, paddingTop: 96, alignItems: 'center' }, // A-120: first load
  emptyIcon: { marginBottom: 16 },
  emptyTitle: { fontSize: 22, fontWeight: '600', color: c.ink, marginBottom: 8, textAlign: 'center' },
  emptySub: { fontSize: 15, color: c.ink2, textAlign: 'center', lineHeight: 20 },
  groupHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, paddingHorizontal: 4, marginBottom: 8 },
  groupDate: { fontSize: 17, fontWeight: '600', color: c.ink, flexShrink: 1 },
  groupCount: { fontSize: 13, color: c.ink2, fontVariant: ['tabular-nums'] },
  // one raised list per day: each row carries the list's fill; first/last round it
  row: { backgroundColor: c.raised, paddingHorizontal: 16 },
  rowFirst: { borderTopLeftRadius: 22, borderTopRightRadius: 22 },
  rowLast: { borderBottomLeftRadius: 22, borderBottomRightRadius: 22 },
  rowInner: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 10 },
  rowSep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line },
  logInfo: { flex: 1, minWidth: 0, gap: 3 },
  logNameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logName: { fontSize: 17, color: c.ink, flexShrink: 1 },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  logDetail: { fontSize: 15, color: c.ink2, flexShrink: 1 },
  noteRow: { alignItems: 'flex-start' }, // DO-16: the icon on the first of the observation's two lines
  logRight: { alignItems: 'flex-end', gap: 4 },
  logTime: { fontSize: 15, color: c.ink2, fontVariant: ['tabular-nums'] },
  outcomeRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  outcomeWord: { fontSize: 13, fontWeight: '600' },
  // The dose sheet (prototype sheet + .kv rows + .dangerbtn; approved render 2026-10-02).
  flex: { flex: 1 },
  sheetScrim: { flex: 1, backgroundColor: c.overlay, justifyContent: 'flex-end' },
  // DO-7..DO-12: the sheet grew; its body scrolls when it is taller than the screen (the title stays).
  sheetScroll: { flexGrow: 0, flexShrink: 1 },
  sheetBody: { gap: 12 },
  // DO-12: the big Concluído, the primary action (ink), above Excluir esta dose.
  doneBtn: { minHeight: 52, borderRadius: 26, backgroundColor: c.act, alignItems: 'center', justifyContent: 'center' },
  doneBtnText: { fontSize: 17, fontWeight: '700', color: c.onAct },
  doseSheet: { backgroundColor: c.raised, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingTop: 18, paddingHorizontal: 18, gap: 12, width: '100%', maxWidth: 560, alignSelf: 'center', ...EDGE_BLEED },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 44 },
  sheetTitle: { fontSize: 22, fontWeight: '700', color: c.ink, flex: 1, letterSpacing: -0.3 },
  sheetDone: { fontSize: 17, fontWeight: '600', color: c.ink },
  kvRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 44, borderBottomWidth: 1, borderBottomColor: c.line },
  kvRowEnd: { borderBottomWidth: 0 },
  kvKey: { fontSize: 15, color: c.ink2 },
  kvVal: { fontSize: 15, fontWeight: '500', color: c.ink, flexShrink: 1, textAlign: 'right' },
  changeSite: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, borderRadius: 14, backgroundColor: c.well, paddingHorizontal: 14 },
  changeSiteText: { fontSize: 16, color: c.ink },
  dangerBtn: { minHeight: 50, alignItems: 'center', justifyContent: 'center' },
  // A-50: a skipped dose's "Mark complete" (the primary action, ink).
  takeBtn: { minHeight: 52, borderRadius: 26, backgroundColor: c.act, alignItems: 'center', justifyContent: 'center' },
  takeBtnText: { fontSize: 17, fontWeight: '700', color: c.onAct },
  // DV-243 F2: a Skipped row's "No dose was due" (DTSheet's secondary button) and its one line.
  noDoseNote: { fontSize: 14, lineHeight: 20, color: c.ink2 },
  noDoseBtn: { minHeight: 52, borderRadius: 26, backgroundColor: c.well, alignItems: 'center', justifyContent: 'center' },
  noDoseBtnText: { fontSize: 17, fontWeight: '600', color: c.ink },
  dangerBtnText: { fontSize: 17, fontWeight: '600', color: c.risk },
});
