import { forwardRef, useState, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { coalesceReload } from '../lib/coalesceReload';
import { openPicker } from '../lib/pickerGate';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Pressable,
  StyleSheet,
  TextInput,
  Platform,
  Keyboard,
  Linking,
  ActivityIndicator,
} from 'react-native';
import DecoratedText from '../components/DecoratedText';
import useKeptState from '../components/useKeptState';
import Modal from '../components/PresenceModal';
import { useWindowSize } from '../lib/windowSize';
import { useSheetGap } from '../components/useSheetInset';
import { MONO } from '../lib/fonts';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { getCachedUser, supabase } from '../lib/supabase';
import { hasPremium } from '../lib/entitlement';
import { getOfferings, checkTrialEligibility } from '../lib/purchases';
import { anyTrial } from '../lib/paywallPlans';
import { introOfferOpen } from '../lib/offerEligibility';
// OB-28: the free plan's protocol count (1 for an account made after the rule, 3 for every account before).
import { freeProtocolLimit, fillFreeProtocols } from '../lib/freePlan';
import { freeLimitBlocks, freeLimitCount, switchOffBlocks, hasActiveInsulin, activeInsulinKeys, skipActiveInsulins, needsInsulinQuestion, insulinQuestionName } from '../lib/insulinDiary';
import { isInsulinProtocol } from '../lib/insulinFlag';
import GradSwitch from '../components/GradSwitch';
import { isCatalogInsulinId, catalogInsulinForName } from '../lib/insulinCatalog';
import { startFromName } from '../lib/insulinCreate';
import { nameBlockScrollWanted, nameBlockScrollY, nameBlockScrollOnKeyboard } from '../lib/editorScroll';
import { hubEntries, splitInsulins, groupLines, reminderLines, switchSub } from '../lib/insulinGroup';
import InsulinCreateFlow, { clearInsulinCreateDraft, resetInsulinCreateDraftForOpening } from './components/InsulinCreateFlow';
import { hasAIConsent, grantAIConsent, AI_PRIVACY_URL } from '../lib/aiConsent';
import { hasNativeModule } from '../lib/nativeModule';
import { quotaLimitFrom, fillQuotaMessage } from '../lib/scanQuotaMessage';
import { invokeAI, AI_WAIT_MS } from '../lib/aiWait';
import { useLanguage } from '../i18n/LanguageContext';
import { Analytics } from '../lib/analytics';
// DV-051: every protocol / vial write re-plans through afterProtocolChange (doses, the morning
// summary that lists protocol names, the vial alerts).
import { afterProtocolChange, cancelDoseReminder, dismissDeliveredDoseReminders } from '../lib/notifications';
import { formatTime, pickerButtons, pickerIs24Hour } from '../lib/timeFormat';
import { formatDate, decimalText, inputNumber, MONTHS_SHORT, unitText } from '../lib/localeFormat';
import { protocolDisplayName } from '../lib/protocolName';
import { offersUseInDiary, useInDiaryFields } from '../lib/measurements';
import { readPieces, readScale, READ } from '../lib/readPieces';
import useKeyboardLift from '../components/useKeyboardLift';
import useSheetKeyboard from '../components/useSheetKeyboard';
import { FOOTER_GAP } from '../lib/footerGap';
import { doseMissing, doseMissingFor, editedProtocol, hasDose, joinMeta } from '../lib/protocolDose';
import useChosenInView from '../components/useChosenInView';
import { doseUnitCheck } from '../lib/doseUnitCheck';
import { friendlyError } from '../lib/friendlyError';
import { errorSheet, errorTitle } from '../lib/errorSheet';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  getActiveProtocols, insertProtocol, updateProtocol,
  softDeleteProtocol, getProtocolById, getActiveVials, getVialById,
  insertVial, deactivateVialsByProtocol, updateVial, getAllLogs,
  getDeletedProtocols, restoreProtocol as restoreProtocolDB, getNewestVialForProtocol,
  permanentlyDeleteProtocol, getEndedProtocols, restartEndedProtocol, getVialsForProtocol,
  setProtocolPlannedEnd, withImmediateTransaction, doseEditContext, getProtocolTakenLogs,
} from '../lib/database';
import { copperCycle, copperView } from '../lib/copperCycle';
import { CopperFormSheet, GhkAmountSheet } from './components/CopperSheets';
import { sameMass } from '../lib/doseStamp';
import { vialUsedAmounts, previewUsedAmounts } from '../lib/doseEdit';
import { pastStartAsk, pastStartWrites, editStartAsk, editStartWrites } from '../lib/pastDoses';
import { insertNewProtocol } from '../lib/protocolSave';
import { tsMs, vialToReopen } from '../lib/deleteDose';
import { startAfterEnd, isEnded } from '../lib/protocolEnd';
import { requestSync, notifyDataChanged, addSyncListener } from '../lib/sync';
import { endProtocolFully } from '../lib/endProtocolFlow';
import T from '../lib/trashSelection';
import { TAB_SCREEN_EDGES } from '../lib/tabBarStyle';
import { dueNextOrder } from '../lib/protocolSort';
import { protocolTakeAction } from '../lib/protocolTake';
import { pendingFromYesterday } from '../lib/pendingYesterday';
import { computeDraw, dosesPerVial, massFromUnits, massParts, parseDecimal, trimZeros } from '../lib/doseMath';
import { drawReading, smallDraw, isMlSyringe, sizeLabelNoBreak as syringeSizeLabel, allowedSyringe, exceedsMessage, syringeGroups } from '../lib/syringes';
import { concentrationText, concentrationNote, volumeNote } from '../lib/calcNote';
import { explainerModel } from '../lib/fitExplainer';
import { stepForHandback, spacingOptions } from '../lib/protocolAssistant';
import { isClockTime } from '../lib/assistantTime';
import { renderText } from '../lib/assistantText';
import ProtocolAssistant from './components/ProtocolAssistant';
import PurposeTiles from '../components/PurposeTiles';
import { purposeOrder, purposeProductKey, goalsAfterProductChange, goalKeys } from '../lib/protocolPurpose';
import FitExplainer from './components/FitExplainer';
import { SyringePickerRow, SyringePickerSheet } from './components/SyringePicker';
import { supplyState, bottleState } from '../lib/supplyLow';
import { detailBlocks } from '../lib/supplyNotice';
import { computeServings, servingText, supplyDaysLeft } from '../lib/oralMath';
import { matchesQuery, blendComposition, BLEND_IDS, LYOPHILIZED_KEYS, RTU_KEYS, ORAL_KEYS } from '../lib/compounds';
import { frequencyLabelFor, protocolFrequencyText, courseState, endDateRange, sortedDoseTimes } from '../lib/schedule';
import { startNewVial, showsNewVialButton } from '../lib/newVial';
import { applyVialEdit, showsEditVialButton, editMixDate, mixDateError } from '../lib/vialEdit';
import NewVialPrompt, { EditVialPrompt } from './components/NewVialPrompt';
import DoseFixSheet from './components/DoseFixSheet';
import { deletedAgoText } from '../lib/localDate';
import { getMissedWatermark, scheduleSinceNow } from '../lib/doseActions';
import { historyQuestion, outcomeCounts } from '../lib/declared';
import { DEFAULT_VALID_DAYS, vialDaysLeft, vialDaysTone } from '../lib/vialExpiry';
import { useTheme } from '../lib/theme';
import { CONTENT_MAX_WIDTH } from '../lib/responsive';
import FeatureIcon from '../components/FeatureIcon';
import HelpMark from '../components/HelpMark';
import SegmentedBar from '../components/SegmentedBar';
import FeatureExplainerGate from '../components/FeatureExplainerGate';
import SyringeScale from './components/SyringeScale';
import { DTSheet, DTActionSheet, DTPickerSheet, DTWheel, VialCells, SyringeRuler, StepGlyph, RULER, rulerX, EndDateSheet, SystemPicker } from './components/ProtocolParts';
import { dateColumns, dateAfter, timeColumns, timeAfter, WHEEL_IDLE, wheelMotion } from '../lib/wheelPick';
import { rowButtonA11y } from '../lib/a11yRow';
import RowChevron from '../components/RowChevron';
import FoldChevron from '../components/FoldChevron';
import CollapsibleSection from '../components/CollapsibleSection';
import CheckMark from '../components/CheckMark';
import { lastCompleteLog, lastLogWhen } from '../lib/protocolsHero';
import BookPanes, { useBook, useBookSelection } from '../components/BookPanes';
import SearchCorner, { SEARCH_PAGE, titleCapStyle, WordsMeasure, LineMeasure } from '../components/SearchCorner';
import WholeWordText from '../components/WholeWordText';
import { HEADER_ROW, titleFits, leadingCap, tabLabelCap } from '../lib/searchCorner';
import AppSearchScreen from './AppSearchScreen';

// The tab root's title row starts 14 pt below the top safe area (protocolsGraduated header
// paddingTop); the search corner is lifted to the shared 8 pt (B2).
const PROTOCOLS_HEADER_TOP = 14;
const TRIO_DOT = 7 + 6; // the log card's dot (heroDotSm) and its gap (trioLabelRow)
import { defaultSelection, pageWidth as pageWidthOf } from '../lib/bookLayout';
import { getSelection, clearSelection } from '../lib/bookSelection';
import { useTabReset } from '../lib/useTabReset';
import { useFirstPullSettled } from '../lib/useFirstPullSettled';
import { firstSyncGate } from '../lib/firstSyncGate';
import { showFirstPullPlaceholder } from '../lib/stillGoingGate';
import { SkeletonBlock } from './components/TodaySkeleton';
import { getDraft, setDraft, clearDraft, noteDraftText, noteDraftValue, noteDraftOutdated } from '../lib/draftStore';
import { PALETTE, DEFAULT_PROTOCOL_COLOR, displayColor, sameColor, colorNameKey } from '../lib/protocolColors';
import { pluralKey, servingPluralKey } from '../lib/plural';
import { editStepLinkAction, takeEditFocus } from '../lib/editStepLink';
import { imageMediaType } from '../lib/imageType';
import {
  isoDay, firstDoseChoice, resizeTimes, wheelStartTime, timeDoneDisabled, timeDoneValue, timeRowLabel, newProtocolForm, formFromProtocol, protocolPayload,
  editPatch, rtuVialFields, rtuVialPatch, hasNewProtocolInput, nameOnNext, boxExpiresOn, vialTotalAfterDoseEdit, vialMass, vialRecountNeeded,
} from '../lib/protocolForm';


// Protocols list sort options. 'type' keeps the compound-type sections; the
// rest render a single flat list.
const SORT_OPTIONS = [
  { key: 'due', label: 'protocols_sort_due' },
  { key: 'az', label: 'protocols_sort_az' },
  { key: 'vial', label: 'protocols_sort_vial' },
  { key: 'added', label: 'protocols_sort_added' },
  { key: 'type', label: 'protocols_sort_type' },
];
const SORT_STORAGE_KEY = 'dosetrace_protocols_sort';

// The editor's keyboard wrapper (build 54): fills the page sheet; on Android its bottom padding
// is the keyboard's overlap while the keyboard is up.
const EDITOR_FLEX = { flex: 1 };

const MONTH_KEYS = [
  'month_jan', 'month_feb', 'month_mar', 'month_apr',
  'month_may', 'month_jun', 'month_jul', 'month_aug',
  'month_sep', 'month_oct', 'month_nov', 'month_dec',
];

// Diluent options for reconstitution. Stored as canonical tokens so the label
// renders in any language; 'other' lets the user record their own free text.
const DILUENT_OPTIONS = [
  { val: 'bacteriostatic_water', key: 'protocols_diluent_bac' },
  { val: 'sterile_water', key: 'protocols_diluent_sterile' },
  { val: 'sodium_chloride_09', key: 'protocols_diluent_nacl' },
  { val: 'other', key: 'protocols_diluent_other' },
];

// Resolve a stored diluent value to a display label: known token → translated,
// otherwise the user's own free text as entered.
function diluentLabel(val, t) {
  if (!val) return '—';
  const opt = DILUENT_OPTIONS.find(o => o.val === val && o.val !== 'other');
  return opt ? t(opt.key) : val;
}

// Trim a computed number to a clean display value (20, not 20.00; 2.5 stays 2.5).
function trimNum(n) {
  if (!isFinite(n)) return null;
  return Number.isInteger(n) ? n : Number(n.toFixed(2));
}
// Shown numbers use the app language's decimal ("0,5 mg" in Portuguese, founder 2026-10-02).

// Collapsed-card "size" descriptor: the total compound in the container, so every
// injectable reads the same way ("10 mg vial"). recon and rtu both store that total
// in `amount` (RTU has no dilution — its amount = concentration × bottle volume,
// computed at save). Before an RTU vial exists we recompute from the active vial's
// volume if present, else fall back to concentration ("10 mg/ml"). oral → the
// per-unit strength ("500 mg"). Returns null when nothing is entered yet.
function sizeLabel(p, vial, t, language = 'en') {
  if (p.type === 'recon') {
    if (p.amount == null || p.amount === '') return null;
    return `${decimalText(trimZeros(p.amount), language)}\u00A0${unitText(p.unit || 'mg', language)} ${t('protocols_vial_noun')}`;
  }
  if (p.type === 'rtu') {
    if (p.concentration == null || p.concentration === '') return null;
    const ml = vial && vial.water_ml != null ? parseDecimal(vial.water_ml) : null;
    const total = ml ? trimNum(parseDecimal(p.concentration) * ml)
      : (p.amount != null && p.amount !== '' ? trimNum(parseDecimal(p.amount)) : null);
    if (total) return `${decimalText(total, language)}\u00A0${unitText(p.concentration_unit || 'mg', language)} ${t('protocols_vial_noun')}`;
    return `${decimalText(trimZeros(p.concentration), language)}\u00A0${unitText(p.concentration_unit || 'mg', language)}/ml`;
  }
  if (p.type === 'oral') {
    if (p.serving_strength == null || p.serving_strength === '') return null;
    return `${decimalText(p.serving_strength, language)}\u00A0${unitText(p.serving_strength_unit || 'mg', language)} ${t('protocols_serving_noun')}`; // A-209
  }
  return null;
}

// The compound-type name shown as an outline tag (Graduated: no tinted chips).
function typeLabel(type, t) {
  if (type === 'recon') return t('protocols_type_badge_lyophilized');
  if (type === 'rtu') return t('protocols_type_badge_rtu');
  if (type === 'oral') return t('protocols_type_badge_oral');
  return type;
}

// The oral form is stored in `notes` as an English value (Capsule/Tablet/…);
// map it to its localized label for display.
const ORAL_FORM_KEY = {
  Capsule: 'protocols_capsule', Tablet: 'protocols_tablet', Powder: 'protocols_powder',
  Liquid: 'protocols_liquid', Gummy: 'protocols_gummy', Softgel: 'protocols_softgel',
};
function oralFormLabel(form, t) {
  return ORAL_FORM_KEY[form] ? t(ORAL_FORM_KEY[form]) : form;
}

// Days left on the active vial. Recon: from the mix date + validity window. RTU: the
// box date the user entered (vial.expires_on). null when unknown.
function vialDaysLeftFor(p, vial) {
  return vialDaysLeft(vial, p, new Date()); // DV-018: the one owner (lib/vialExpiry)
}

// A label that arrives all in capitals (an old string) is shown in sentence case.
function sentenceCase(str) {
  if (!str || str !== str.toUpperCase()) return str;
  const lower = str.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1).replace(/-([a-zà-ÿ])/g, (m, ch) => '-' + ch.toUpperCase());
}


// The dose in the other mass unit, so the mcg↔mg equivalence is read beside the draw.
function altMass(dose, unit, language = 'en') {
  if (unit === 'mcg') { const pp = massParts(parseDecimal(dose) / 1000); return pp ? `${decimalText(pp.mg, language)} mg` : null; }
  if (unit === 'mg') { const pp = massParts(parseDecimal(dose)); return pp ? `${decimalText(pp.mcg, language)} mcg` : null; }
  return null;
}

// ── Small Graduated controls (prototype .winp / .segw / .pill / .fld) ──

// Input: raised, 1 px line inset; 2 px ink while focused. The ref reaches the TextInput (A-115 "A":
// "+ Add bottle size" focuses the bottle size field).
const WInput = forwardRef(function WInput({ s, c, style, onFocus, onBlur, ...props }, ref) {
  const [focus, setFocus] = useState(false);
  return (
    <TextInput
      ref={ref}
      placeholderTextColor={c.ink3}
      {...props}
      style={[s.winp, focus && s.winpOn, style]}
      onFocus={(e) => { setFocus(true); if (onFocus) onFocus(e); }}
      onBlur={(e) => { setFocus(false); if (onBlur) onBlur(e); }}
    />
  );
});

// Selection pill: 1 px line outline; chosen = 1.5 px ink outline on raised.
function Pill({ s, label, on, onPress, short, onLayout }) {
  return (
    <TouchableOpacity style={[s.pill, short && s.pillShort, on && s.pillOn]} onPress={onPress} onLayout={onLayout} accessibilityRole="button" accessibilityState={{ selected: !!on }}>
      <WholeWordText style={[s.pillText, on && s.pillTextOn]}>{label}</WholeWordText>
    </TouchableOpacity>
  );
}

function Fld({ s, label, hint, children, labelExtra, onLayout }) {
  return (
    <View style={s.fld} onLayout={onLayout}>
      {label && labelExtra ? (
        <View style={s.fldLabelRow}><WholeWordText style={s.fldLabel}>{label}</WholeWordText>{labelExtra}</View>
      ) : label ? <WholeWordText style={s.fldLabel}>{label}</WholeWordText> : null}
      {children}
      {hint ? <WholeWordText style={s.fldHint}>{hint}</WholeWordText> : null}
    </View>
  );
}

function WarnBox({ s, text, risk }) {
  return (
    <View style={[s.warnbox, risk && s.warnboxRisk]}>
      <WholeWordText style={[s.warnText, risk && s.warnTextRisk]}>{text}</WholeWordText>
    </View>
  );
}

function InfoBox({ s, text }) {
  return (
    <View style={s.infobox}>
      <WholeWordText style={s.infoText}>{text}</WholeWordText>
    </View>
  );
}

// Rows block (prototype .rows/.rw): section title, then label left / value right. A row with
// `mark` (a computed value, A-166) ends in "*" and shows its `note` (the arithmetic) under it.
// A reading under a small label (Volume / Dose / Left …), a third of the card wide. It never
// breaks inside a word (A-136 (4): "58 cápsula / s" on the Fold): it wraps only at an ordinary
// space (lib/readPieces). One size per value (A-135 council (5)): the column is measured and every
// piece takes the same scale (lib/readPieces readScale), never each its own.
// `mark` (A-166): a computed reading ends in "*" (counted in the width, drawn in ink2).
function ReadValue({ s, text, mark }) {
  const [col, setCol] = useState(0);
  const pieces = readPieces(mark ? `${text}*` : text);
  const k = readScale(pieces, col);
  const size = { fontSize: READ.SIZE * k, letterSpacing: -0.3 * k };
  return (
    <View style={s.readValWrap} accessible accessibilityLabel={String(text || '')} onLayout={(e) => setCol(Math.round(e.nativeEvent.layout.width))}>
      {pieces.map((w, i) => (
        <WholeWordText key={i} style={[s.readVal, s.readPiece, size]} numberOfLines={1}>
          {mark && i === pieces.length - 1 ? <>{w.slice(0, -1)}<Text style={s.calcMark}>*</Text></> : w}
        </WholeWordText>
      ))}
    </View>
  );
}

// The protocol note's frame (founder 2026-10-27, collapse rule): a saved note shows open under its title;
// with none saved the field waits closed ("Nenhuma nota"), a tap opens it. The branch follows the SAVED
// note only, so typing never remounts the field (the keyboard stays).
function NoteFrame({ saved, dirty, s, title, empty, children }) {
  if (saved) {
    return (
      <View style={[s.blkD, s.blkNext]}>
        <WholeWordText style={s.secth}>{title}</WholeWordText>
        {children}
      </View>
    );
  }
  return (
    <CollapsibleSection style={s.blkNext} title={title} summary={empty} forceOpen={dirty}>
      <View style={s.noteIn}>{children}</View>
    </CollapsibleSection>
  );
}

function RowsBlock({ s, title, rows, style }) {
  const { colors: c } = useTheme();
  const shown = rows.filter(Boolean);
  if (!shown.length) return null;
  return (
    <View style={style || s.blk}>
      {title ? <WholeWordText style={s.secth}>{title}</WholeWordText> : null}
      <View style={s.rows}>
        {shown.map((r, i) => (r.onPress ? (
          // A-121 "Termina em": a row that opens something — the value, then the row arrow.
          <TouchableOpacity key={`${i}-${r.label}`} style={[s.rw, s.rwTap, i > 0 && s.rwSep]} onPress={r.onPress} accessibilityRole="button" accessibilityLabel={`${r.label}, ${r.value}`}>
            <WholeWordText style={s.rwKey}>{r.label}</WholeWordText>
            <View style={s.rwTapEnd}>
              <WholeWordText style={[s.rwVal, s.rwValInTap, r.muted && s.rwValMuted]}>{r.value}</WholeWordText>
              <RowChevron color={c.tick} />
            </View>
          </TouchableOpacity>
        ) : (
          // A-166: a computed value ends in "*" (mark) and may carry its note line under the row.
          <View key={`${i}-${r.label}`}>
            <View style={[s.rw, i > 0 && s.rwSep, r.note && s.rwWithNote]}>
              <WholeWordText style={s.rwKey}>{r.label}</WholeWordText>
              <WholeWordText style={[s.rwVal, r.mono && s.rwValMono]}>{r.value}{r.mark ? <Text style={s.calcMark}>*</Text> : null}</WholeWordText>
            </View>
            {r.note ? <WholeWordText style={[s.calcNote, s.rwNote]}>{r.note}</WholeWordText> : null}
          </View>
        )))}
      </View>
    </View>
  );
}

// Copper this cycle (docs/specs/ghk-cu-copper.md; picture docs/design/ghk-cu-cobre-ciclo.html, approved 2026-11-24):
// the collapsed section of a GHK-Cu, GLOW or KLOW protocol — the Taken doses of this run, the GHK-Cu in them and
// the elemental copper (a range while the form on the label is "Não sei"). Pure arithmetic (lib/copperCycle); it
// never says whether an amount is much or little. logs: this protocol's Taken rows (getProtocolTakenLogs);
// onSave(id, fields): writes copper_form / ghk_cu_mg on the protocol. Nothing on any other protocol.
function CopperSection({ p, logs, ended, name, onSave, t, s }) {
  const { language } = useLanguage();
  const [sheet, setSheet] = useKeptState(`copper:sheet:${p.id}`, null); // 'form' | 'ghk' | null; kept across a fold / unfold remount (lib/keptState)
  const model = copperCycle(p, logs);
  if (!model) return null;
  const v = copperView(model, p, { t, language, ended, name });
  const open = (which) => (onSave ? () => setSheet(which) : undefined);
  const rows = v.rows.map((r) => (r.tap ? { label: r.label, value: r.value, muted: r.muted, onPress: open(r.tap) } : r));
  const save = (fields) => { setSheet(null); if (onSave) onSave(p.id, fields); };
  return (
    <>
    <CollapsibleSection style={s.blkNext} title={v.title} summary={v.summary}>
      <RowsBlock s={s} rows={rows} style={s.blkD} />
      {v.ask ? (
        <View style={s.copperAsk}>
          <WholeWordText style={s.copperAskText}>{v.ask.line}</WholeWordText>
          {v.ask.button && onSave ? (
            <TouchableOpacity style={s.obtn2} onPress={() => setSheet('ghk')} accessibilityRole="button">
              <WholeWordText style={s.obtn2Text}>{v.ask.button}</WholeWordText>
            </TouchableOpacity>
          ) : null}
          <WholeWordText style={s.copperWhyText}>{v.ask.note}</WholeWordText>
        </View>
      ) : (
        <View style={s.copperWhy}>
          <WholeWordText style={s.copperWhyHead}>{t('copper_how')}</WholeWordText>
          <WholeWordText style={s.copperWhyText}>{v.why}</WholeWordText>
          <WholeWordText style={s.copperWhyText}>{v.closing}</WholeWordText>
        </View>
      )}
    </CollapsibleSection>
    {/* Outside the closed section: a window kept open across a fold / unfold shows even while the section is collapsed. */}
    <CopperFormSheet visible={sheet === 'form'} current={p.copper_form || null} onSave={save} onClose={() => setSheet(null)} t={t} language={language} />
    <GhkAmountSheet visible={sheet === 'ghk'} name={name} protocolId={p.id} totalMg={model.totalMg} current={model.vialGhkMg} onSave={save} onClose={() => setSheet(null)} t={t} language={language} />
    </>
  );
}

// ── Protocol screen: the syringe calculator (hero object) ──
// Draw to + the protocol's own syringe drawn to scale (shared SyringeScale), the
// volume / dose / syringe reads, and the arithmetic disclaimer. A-166: the computed draw and
// Volume carry "*" and one line under the readings states the arithmetic (lib/calcNote); the
// Dose, typed by the user, does not. Tap to enlarge: the
// enlarged syringe is SyringeZoomSheet, held by the screen so it stays open when a
// foldable folds or unfolds (S-26 BK-10).
// onLayout (app search AS-8): the block reports where it sits, so a result lands on it.
function ProtocolDrawHero({ p, t, onDoseDetails, onZoom, onLayout }) {
  const { colors: c } = useTheme();
  const { language } = useLanguage();
  const s = useMemo(() => makeStyles(c), [c]);
  const [drawW, setDrawW] = useState(0);

  const draw = computeDraw({
    type: p.type,
    amount: p.amount, water: p.water,
    dose: p.dose, doseUnit: p.dose_unit, unit: p.unit,
    concentration: p.concentration, concentrationUnit: p.concentration_unit,
    syringeSize: p.syringe_size,
  });
  const syringeMax = p.syringe_size || 100;

  if (!draw.drawML || !draw.valid) {
    return (
      <View style={s.hobj} onLayout={onLayout}>
        <WholeWordText style={s.hobjTitle}>{t('protocols_syringe_title')}</WholeWordText>
        <WholeWordText style={s.hobjSub}>
          {p.type === 'rtu' && !p.concentration
            ? t('protocols_syringe_no_data_conc')
            : t('protocols_syringe_no_data')}
        </WholeWordText>
        {onDoseDetails ? (
          <TouchableOpacity style={s.hobjFoot} onPress={onDoseDetails} accessibilityRole="button">
            <WholeWordText style={s.hobjFootText}>{t('protocols_step_dose')}</WholeWordText>
            <RowChevron color={c.tick} />
          </TouchableOpacity>
        ) : null}
      </View>
    );
  }

  const units = Number(draw.drawUnits);
  const over = units > syringeMax;
  const alt = altMass(p.dose, p.dose_unit, language);
  const reading = drawReading(draw, syringeMax); // ml on a 2 / 3 / 5 ml syringe (AP-21)
  // A-166 council (4): the star comes after the whole value, unit included, and only with a note.
  const note = volumeNote(p, draw, syringeMax, t, language);

  return (
    <View style={s.hobj} onLayout={onLayout}>
      <WholeWordText style={s.hobjTitle}>{t('protocols_syringe_title')}</WholeWordText>
      <TouchableOpacity
        activeOpacity={0.8}
        style={s.drawWell}
        onPress={onZoom}
        onLayout={(e) => setDrawW(e.nativeEvent.layout.width)}
        accessibilityRole="button"
        accessibilityHint={t('protocols_syringe_zoom_hint')}
      >
        <View style={s.drawHead}>
          <WholeWordText style={s.drawLabel}>{t('protocols_syringe_draw_to')}</WholeWordText>
          <View style={s.bigRow}>
            <WholeWordText style={[s.drawBig, over && s.drawBigRisk]}>{decimalText(reading.ml ? trimZeros(reading.value) : reading.value, language)}</WholeWordText>
            <WholeWordText style={s.drawBigUnit}>{reading.ml ? 'ml' : t('protocols_syringe_units')}{note ? <Text style={s.calcMark}>*</Text> : null}</WholeWordText>
          </View>
        </View>
        {drawW > 0 ? <SyringeScale units={units} size={syringeMax} width={drawW - 28} /> : null}
        {over && (
          <WholeWordText style={s.drawWarn}>{exceedsMessage(t, draw, syringeMax, language)}</WholeWordText>
        )}
        {!over && smallDraw(draw.drawUnits, syringeMax) && (
          <WholeWordText style={s.smallDraw}>{t('protocols_small_draw').replace('{u}', decimalText(draw.drawUnits, language))}</WholeWordText>
        )}
        <View style={s.hintRow}>
          <FeatureIcon name="search" size={14} color={c.ink2} />
          <WholeWordText style={s.hintText}>{t('protocols_syringe_zoom_hint')}</WholeWordText>
        </View>
      </TouchableOpacity>
      <View style={s.reads}>
        <View style={s.readCell}>
          <WholeWordText style={s.readLabel}>{t('protocols_syringe_volume')}</WholeWordText>
          <ReadValue s={s} mark={!!note} text={`${decimalText(trimZeros(draw.drawML), language)}\u00A0ml`} />
        </View>
        <View style={s.readCell}>
          <WholeWordText style={s.readLabel}>{t('protocols_syringe_dose')}</WholeWordText>
          <ReadValue s={s} text={`${decimalText(trimZeros(p.dose), language)}\u00A0${unitText(p.dose_unit, language)}`} />
          {alt ? <WholeWordText style={s.readAlt}>= {alt}</WholeWordText> : null}
        </View>
        <View style={s.readCell}>
          <WholeWordText style={s.readLabel}>{t('protocols_syringe_size')}</WholeWordText>
          <ReadValue s={s} text={syringeSizeLabel(syringeMax, language)} />
        </View>
      </View>
      {note ? <WholeWordText style={s.calcNote}>{note}</WholeWordText> : null}
      <WholeWordText style={s.disclaimer}>{t('protocols_calc_disclaimer')}</WholeWordText>
    </View>
  );
}

// The enlarged syringe (tap the drawn syringe). Rendered once by the screen, outside the
// list / protocol views and the book pages, so a fold or unfold never closes it (BK-10).
// `p` stays set while the sheet fades out; `visible` opens and closes it.
function SyringeZoomSheet({ p, visible, onClose, t }) {
  const { colors: c } = useTheme();
  const { language } = useLanguage();
  const s = useMemo(() => makeStyles(c), [c]);
  const { width: windowWidth, height: windowHeight } = useWindowSize();
  const zoomGap = useSheetGap(16); // the zoom sheet clears the system bottom bar
  const draw = p ? computeDraw({
    type: p.type,
    amount: p.amount, water: p.water,
    dose: p.dose, doseUnit: p.dose_unit, unit: p.unit,
    concentration: p.concentration, concentrationUnit: p.concentration_unit,
    syringeSize: p.syringe_size,
  }) : null;
  const ok = !!(draw && draw.drawML && draw.valid);
  const syringeMax = (p && p.syringe_size) || 100;
  const units = ok ? Number(draw.drawUnits) : 0;
  const note = ok ? volumeNote(p, draw, syringeMax, t, language) : null;
  // The sheet is at most 560 wide (520 inside its padding), not the window (A-76). The
  // ruler is the prototype overlay (part 7): 1640 wide, opened with the dose centred.
  const zoomView = Math.min(windowWidth - 72, 520);
  const name = p ? (p.compound_id ? t(p.compound_id) : p.name) : '';

  return (
    <Modal visible={visible && ok} transparent animationType="fade" onRequestClose={onClose}>
      {ok ? (
        <Pressable style={[s.zoomScrim, { paddingBottom: zoomGap }]} onPress={onClose} accessible={false}>
          <Pressable style={[s.zoomSheet, { maxHeight: Math.round(windowHeight * 0.86) }]} onPress={() => {}} accessible={false} accessibilityViewIsModal onAccessibilityEscape={onClose}>
            <ScrollView keyboardShouldPersistTaps="handled" bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={s.zoomBody}>
            <WholeWordText style={s.zoomTitle}>{name}</WholeWordText>
            <WholeWordText style={s.zoomReadout}>
              {t('protocols_syringe_draw_to')} {isMlSyringe(syringeMax)
                ? <Text style={s.zoomReadoutVal}>{decimalText(trimZeros(draw.drawML), language)} ml</Text>
                : <><Text style={s.zoomReadoutVal}>{decimalText(draw.drawUnits, language)}u</Text> · {decimalText(trimZeros(draw.drawML), language)} ml</>}
              {note ? <Text style={s.calcMark}>*</Text> : null}
            </WholeWordText>
            <ScrollView keyboardShouldPersistTaps="handled"
              horizontal
              showsHorizontalScrollIndicator={false}
              contentOffset={{ x: Math.max(0, Math.min(RULER.W - zoomView, rulerX(units, syringeMax) - zoomView / 2)), y: 0 }}
              style={s.ruler}
            >
              <SyringeRuler units={units} size={syringeMax} />
            </ScrollView>
            {note ? <WholeWordText style={s.calcNote}>{note}</WholeWordText> : null}
            <TouchableOpacity style={s.btnPrimary} onPress={onClose} accessibilityRole="button">
              <WholeWordText style={s.btnPrimaryText}>{t('done')}</WholeWordText>
            </TouchableOpacity>
            </ScrollView>
          </Pressable>
        </Pressable>
      ) : null}
    </Modal>
  );
}

// Oral twin of the syringe calculator: target dose + per-serving strength → how many
// units to take, and (with a container size) units / days of supply left. Pure
// arithmetic on the user's own numbers — no recommendation.
function ProtocolServingHero({ p, t, onRefill, onLayout }) {
  const { colors: c } = useTheme();
  const { language } = useLanguage();
  const s = useMemo(() => makeStyles(c), [c]);
  if (p.type !== 'oral') return null;

  const r = computeServings({
    targetDose: p.dose,
    doseUnit: p.dose_unit,
    servingStrength: p.serving_strength,
    servingStrengthUnit: p.serving_strength_unit,
    servingUnits: p.serving_units,
    form: p.notes, // oral form (Capsule/Tablet/…) is stored in `notes`
    divisible: p.divisible == null ? undefined : p.divisible === 1,
  });

  if (!r.valid) {
    if (r.unitMismatch) {
      return (
        <View style={s.hobj} onLayout={onLayout}>
          <WholeWordText style={s.hobjTitle}>{t('protocols_serving_title')}</WholeWordText>
          <WarnBox s={s} text={t('protocols_serving_unit_mismatch')} />
        </View>
      );
    }
    return null; // not enough info yet — stay quiet
  }

  // A-136 (7): the serving word agrees with its amount (1 cápsula, 2 cápsulas; French 0 and 1);
  // S25 2026-11-07: "½ comprimido", each language's rule for fractions (lib/plural servingPluralKey).
  const unitWord = (n) => t(servingPluralKey(r.unitKey, n, language));
  const leftWord = (n) => t(servingPluralKey(r.unitKey, n, language, { glyph: false })); // printed as a decimal
  // Show the amount when it's achievable (continuous, whole, or a clean half on
  // a scored unit). Otherwise the unit can't hit the target, so explain instead.
  const canShowAmount = !r.discrete || r.isAchievable;
  const containsMsg = t('protocols_serving_contains')
    .replace('{strength}', decimalText(r.perUnitDose, language))
    .replace('{sunit}', unitText(p.dose_unit, language))
    .replace('{ratio}', decimalText(r.ratio, language));
  const containerUnits = parseDecimal(p.container_units);
  const unitsTaken = parseDecimal(p.units_taken) || 0;
  const unitsLeft = containerUnits > 0 ? Math.max(0, Math.round((containerUnits - unitsTaken) * 100) / 100) : null;
  const daysLeft = unitsLeft != null ? supplyDaysLeft(unitsLeft, r.unitsNeeded, p.doses_per_day || 1, p.interval_days || 1) : null;
  const reads = [
    { label: t('protocols_serving_dose'), value: `${decimalText(trimZeros(p.dose), language)}\u00A0${unitText(p.dose_unit, language)}` },
    unitsLeft != null ? { label: t('protocols_serving_left'), value: `${decimalText(unitsLeft, language)}\u00A0${leftWord(unitsLeft)}` } : null,
    daysLeft != null ? { label: t('protocols_serving_days_left'), value: String(daysLeft) } : null,
  ].filter(Boolean);
  while (reads.length < 3) reads.push(null);

  return (
    <View style={s.hobj} onLayout={onLayout}>
      <WholeWordText style={s.hobjTitle}>{t('protocols_serving_title')}</WholeWordText>
      {canShowAmount ? (
        <View style={[s.drawWell, s.drawWellServing]}>
          <WholeWordText style={s.drawLabel}>{t('protocols_syringe_based_on')}</WholeWordText>
          <View style={s.bigRow} accessible accessibilityLabel={`${t('protocols_serving_take')} ${servingText(r.unitsNeeded, language)}\u00A0${unitWord(r.unitsNeeded)}`}>
            <WholeWordText style={s.drawBig}>{servingText(r.unitsNeeded, language)}</WholeWordText>
            <WholeWordText style={s.drawBigUnit}>{unitWord(r.unitsNeeded)}</WholeWordText>
          </View>
        </View>
      ) : (
        <WarnBox s={s} text={r.splittable ? t('protocols_serving_not_half') : containsMsg} />
      )}
      {r.nearest && (
        <WholeWordText style={s.nearest}>
          {r.nearest.lowUnits != null ? <>{servingText(r.nearest.lowUnits, language)}{'\u00A0'}{unitWord(r.nearest.lowUnits)} = {decimalText(r.nearest.lowDose, language)}{'\u00A0'}{unitText(p.dose_unit, language)} · </> : null}{servingText(r.nearest.highUnits, language)}{'\u00A0'}{unitWord(r.nearest.highUnits)} = {decimalText(r.nearest.highDose, language)}{'\u00A0'}{unitText(p.dose_unit, language)}
        </WholeWordText>
      )}
      <View style={s.reads}>
        {reads.map((rd, i) => (
          <View key={i} style={s.readCell}>
            {rd ? <WholeWordText style={s.readLabel}>{rd.label}</WholeWordText> : null}
            {rd ? <ReadValue s={s} text={rd.value} /> : null}
          </View>
        ))}
      </View>
      {unitsLeft != null && onRefill && unitsTaken > 0 && (
        <TouchableOpacity style={s.obtn2} onPress={() => onRefill(p.id)} accessibilityRole="button">
          <FeatureIcon name="repeat" size={18} color={c.ink} />
          <WholeWordText style={s.obtn2Text}>{t('protocols_serving_new_bottle')}</WholeWordText>
        </TouchableOpacity>
      )}
      <WholeWordText style={s.disclaimer}>{t('protocols_calc_disclaimer')}</WholeWordText>
    </View>
  );
}

// Vial block on the protocol screen: one cell per dose (remaining in data), doses left,
// the mix / box date with days left, the supply tags, and New vial (a used RTU vial, or any
// reconstituted vial — A-132).
function ProtocolVialBlock({ p, vial, t, onRefillVial, onEditVial, onLayout }) {
  const { colors: c } = useTheme();
  const { language } = useLanguage();
  const s = useMemo(() => makeStyles(c), [c]);
  const supply = supplyState(vial, p); // the ONE supply-low rule (S-05)
  const capacity = supply.capacity != null
    ? supply.capacity
    : dosesPerVial({ amount: p.amount, unit: p.unit, dose: p.dose, doseUnit: p.dose_unit });
  const remaining = supply.remaining;
  const daysLeft = vialDaysLeftFor(p, vial);
  if (capacity == null && daysLeft == null) return null;
  const dateText = vial && p.type === 'recon' && vial.mixed_on
    ? (() => { const d = new Date(String(vial.mixed_on).slice(0, 10) + 'T00:00:00'); return isNaN(d.getTime()) ? null : `${t('today_vial_mixed')} ${formatDate(d, language, 'dayMonth')}`; })()
    : vial && p.type === 'rtu' && vial.expires_on
      ? (() => { const d = new Date(String(vial.expires_on).slice(0, 10) + 'T00:00:00'); return isNaN(d.getTime()) ? null : `${t('vials_expires')} ${formatDate(d, language, 'monthYear')}`; })()
      : null;
  const past = daysLeft != null && daysLeft <= 0;
  return (
    <View style={s.blkD} onLayout={onLayout}>
    <WholeWordText style={s.secth}>{t('protocols_vial_title')}</WholeWordText>
    <View style={[s.hobj, s.hobjTight]}>
      {remaining != null && capacity != null ? <VialCells total={capacity} left={remaining} /> : null}
      {capacity != null && (
        <WholeWordText style={s.vialHead}>
          {remaining != null
            ? t(pluralKey('protocols_doses_left', remaining, language)).replace('{n}', String(remaining)).replace('{total}', String(capacity))
            : t(pluralKey('protocols_doses_capacity', capacity, language)).replace('{total}', String(capacity))}
        </WholeWordText>
      )}
      {(dateText || (daysLeft != null && !past)) && (
        <WholeWordText style={s.vialSub}>
          {dateText}
          {dateText && daysLeft != null && !past ? ' · ' : ''}
          {daysLeft != null && !past ? (
            <Text style={vialDaysTone(daysLeft, c)}>
              {t(pluralKey('protocols_vial_days_left', daysLeft, language)).replace('{n}', String(daysLeft))}
            </Text>
          ) : null}
        </WholeWordText>
      )}
      {(supply.low || past) && (
        <View style={s.tags}>
          {supply.low && (
            <View style={[s.otag, s.otagAttn]}>
              <WholeWordText style={[s.otagText, s.otagTextAttn]}>{t(pluralKey('protocols_low_supply', remaining, language)).replace('{n}', String(remaining))}</WholeWordText>
            </View>
          )}
          {past && (
            <View style={[s.otag, s.otagRisk]}>
              <WholeWordText style={[s.otagText, s.otagTextRisk]}>{t('protocols_vial_past')}</WholeWordText>
            </View>
          )}
        </View>
      )}
      {/* AD-80 (option A): "Edit vial" (no icon) left of "New vial", the same size; alone it takes
          the full width. A-132 screen 3: "New vial" for reconstituted vials too (any active vial,
          expired or not); a ready-to-use vial once a dose was used, as before. */}
      {(showsEditVialButton(p, vial) || showsNewVialButton(p, vial)) && (
        <View style={s.vbtns}>
          {showsEditVialButton(p, vial) && (
            <TouchableOpacity style={[s.obtn2, s.vbtn]} onPress={() => onEditVial(p.id)} accessibilityRole="button">
              <WholeWordText style={s.obtn2Text}>{t('vial_edit_title')}</WholeWordText>
            </TouchableOpacity>
          )}
          {showsNewVialButton(p, vial) && (
            <TouchableOpacity style={[s.obtn2, s.vbtn]} onPress={() => onRefillVial(p.id)} accessibilityRole="button">
              <FeatureIcon name="repeat" size={18} color={c.ink} />
              <WholeWordText style={s.obtn2Text}>{t('protocols_new_vial')}</WholeWordText>
            </TouchableOpacity>
          )}
        </View>
      )}
    </View>
    </View>
  );
}

// The dose phrase of a card ("Dose de 100 mg" injectable, "100 mg" otherwise); '' when the row has no dose.
function doseTextOf(p, isInjectable, t, language) {
  if (!hasDose(p)) return '';
  const amount = `${decimalText(trimZeros(p.dose), language)}\u00A0${unitText(p.dose_unit, language)}`;
  return isInjectable ? t('protocols_dose_line').replace('{amount}', amount) : amount;
}

// One protocol in the list (prototype pcard): name, size · dose · frequency, the supply
// line with vial cells, and outline tags. The whole card opens the protocol screen.
// Book layout (S-26 BK-8): `book` reserves a 2 pt outline on every card so selecting one
// does not shift it; the card open on the right page draws that outline in ink.
function ProtocolListCard({ p, vial, onOpen, t, book = false, selected = false, onTake = null }) {
  const { colors: c } = useTheme();
  const { language } = useLanguage();
  const s = useMemo(() => makeStyles(c), [c]);
  const isInjectable = p.type === 'recon' || p.type === 'rtu';
  const vialDaysLeft = vialDaysLeftFor(p, vial);
  // Low-supply flag — must match the Today "Supply low" alert. Capacity uses the
  // stored count, else derived from vial size ÷ dose (older vials have no count).
  const supply = supplyState(vial, p); // the ONE supply-low rule (S-05)
  const dosesRemaining = supply.remaining;
  // Doses a full vial yields, shown for every injectable (lyophilized or RTU) even
  // before a vial is opened: the stored/derived vial capacity, else — with no vial —
  // derived from the vial's total compound ÷ dose (both types store that in `amount`).
  const vialDoseCapacity = supply.capacity != null
    ? supply.capacity
    : dosesPerVial({ amount: p.amount, unit: p.unit, dose: p.dose, doseUnit: p.dose_unit });
  // DV-092 (AD-81): a capsule / tablet bottle gets the same badge (doses left in the bottle).
  const bottle = p.type === 'oral' ? bottleState(p) : null;
  const lowSupply = bottle ? bottle.low : supply.low;
  const lowLeft = bottle ? bottle.remaining : dosesRemaining;
  const past = vialDaysLeft != null && vialDaysLeft <= 0;
  const showCap = isInjectable && vialDoseCapacity != null;
  const showDays = vialDaysLeft != null && !past;
  const sz = sizeLabel(p, vial, t, language);

  // With Concluir on the card (A-42) the card is a container for the screen reader: its words are the card's own
  // button (rowButtonA11y) and Concluir is its own button beside it; before, VoiceOver read "…, Pó para diluir,
  // Concluir" as one button and never reached Concluir (2026-12-03). The finger's taps are unchanged.
  const open = () => onOpen(p.id);
  return (
    <TouchableOpacity
      style={book ? [s.pcard, s.pcardBook, selected && s.pcardSel] : s.pcard}
      activeOpacity={0.75}
      onPress={open}
      accessible={!onTake}
      accessibilityRole="button"
      accessibilityState={book ? { selected } : undefined}
    >
      <View style={s.pcardBody} {...(onTake ? rowButtonA11y(open, Platform.OS, { accessibilityState: book ? { selected } : undefined }) : {})}>
      <View style={s.pcardTop}>
        <View style={[s.pdot, { backgroundColor: displayColor(p.color) || c.data }]} />
        <View style={s.pcardInfo}>
          <WholeWordText style={s.pname}>{p.compound_id ? t(p.compound_id) : p.name}</WholeWordText>
          <WholeWordText style={s.pmeta}>
            {joinMeta([sz, doseTextOf(p, isInjectable, t, language), frequencyLabelFor(p.interval_days, t)])}
          </WholeWordText>
        </View>
        <View style={s.pchev}><RowChevron color={c.tick} /></View>
      </View>
      {(showCap || showDays) && (
        <View style={s.supply}>
          {showCap && dosesRemaining != null ? <VialCells total={vialDoseCapacity} left={dosesRemaining} /> : null}
          <WholeWordText style={s.supplyText}>
            {showCap ? (
              <Text style={s.supplyStrong}>
                {dosesRemaining != null
                  ? t(pluralKey('protocols_doses_left', dosesRemaining, language)).replace('{n}', String(dosesRemaining)).replace('{total}', String(vialDoseCapacity))
                  : t(pluralKey('protocols_doses_capacity', vialDoseCapacity, language)).replace('{total}', String(vialDoseCapacity))}
              </Text>
            ) : null}
            {showCap && showDays ? ' · ' : ''}
            {showDays ? (
              <Text style={vialDaysTone(vialDaysLeft, c)}>
                {t(pluralKey('protocols_vial_days_left', vialDaysLeft, language)).replace('{n}', String(vialDaysLeft))}
              </Text>
            ) : null}
          </WholeWordText>
        </View>
      )}
      <View style={s.tags}>
        {lowSupply && (
          <View style={[s.otag, s.otagAttn]}>
            <WholeWordText style={[s.otagText, s.otagTextAttn]}>{t(pluralKey('protocols_low_supply', lowLeft, language)).replace('{n}', String(lowLeft))}</WholeWordText>
          </View>
        )}
        {past && (
          <View style={[s.otag, s.otagRisk]}>
            <WholeWordText style={[s.otagText, s.otagTextRisk]}>{t('protocols_vial_past')}</WholeWordText>
          </View>
        )}
        <View style={s.otag}><WholeWordText style={s.otagText}>{typeLabel(p.type, t)}</WholeWordText></View>
        {p.goal ? goalKeys(p.goal).map(g => (
          <View key={g} style={s.otag}><WholeWordText style={s.otagText}>{t(g) || g}</WholeWordText></View>
        )) : null}
      </View>
      </View>
      {/* A-42: only when Today would show this dose as actionable; Today runs the take. */}
      {onTake ? (
        <TouchableOpacity style={s.ptake} onPress={onTake} accessibilityRole="button" accessibilityLabel={`${t('today_mark_taken')}, ${p.compound_id ? t(p.compound_id) : p.name}`}>
          <WholeWordText style={s.ptakeText} numberOfLines={1}>{t('today_mark_taken')}</WholeWordText>
        </TouchableOpacity>
      ) : null}
    </TouchableOpacity>
  );
}

// The protocol screen (prototype protocol()): title block, the calculator, the vial,
// schedule rows + "+ Reminder", dose details, the note, and Delete at the bottom.
// The draft store key of a protocol's unsaved note (BK-14, A-77).
export function noteDraftKey(id) {
  return 'protocolNote:' + id;
}

// The typed note lives outside this view (`draft` / `onDraft`, kept per protocol in
// lib/draftStore), so it survives this view moving between the phone column and the book's
// right page (S-26 BK-10), opening another protocol and leaving the tab (BK-14, A-77).
// Also Today's right page on the Fold (A-115), with deleteProtocol null (no Delete next to the doses);
// there `notice` (the why-no-supply box) sits under the name and tags, and withoutVial (a lyophilized
// protocol with no mixed vial) leaves out the syringe and the vial block (FR-3, lib/supplyNotice.js).
// A-121 (option A, docs/design/a121-telas/4-*): onEndDate(p) — the "Termina em" row under Schedule & reminders on
// every ACTIVE protocol (the planned end in the app language's format, or "Sem data"); null = no row.
export function ProtocolDetail({ p, vial, openEdit, deleteProtocol, onSaveNote, onRefill, onRefillVial, onEditVial, onZoom, draft, onDraft, t, withoutVial = false, notice = null, onNoteFocus = null, onEndDate = null, onEndProtocol = null, onBlockY = null, onRestart = null, copperLogs = null, onCopperSave = null, onInsulinSwitch = null, onUseInDiary = null }) {
  const { colors: c } = useTheme();
  const { language, timeFormat } = useLanguage();
  const s = useMemo(() => makeStyles(c), [c]);
  const name = p.compound_id ? t(p.compound_id) : p.name;
  // Ended protocol page (founder 2026-11-08, docs/design/ended-protocol-page.html): read-only, with
  // the ended card and Retomar; no vial, no reminder or edit links, no End.
  const ended = isEnded(p);
  const isInjectable = p.type === 'recon' || p.type === 'rtu';
  const sz = sizeLabel(p, vial, t, language);

  // Inline, editable note — saved straight from the protocol screen, no need to open Edit.
  // The draft is { text, base }: base is the saved note it was typed over (lib/draftStore).
  const noteDraft = noteDraftText(draft, p.note);
  const setNoteDraft = (text) => onDraft(p.id, noteDraftValue(draft, text, p.note));
  const [noteFocus, setNoteFocus] = useState(false);
  const noteRef = useRef(null); // A-136 (9): the page lifts the focused note above the keyboard
  // A note saved over the draft (the Edit form, a sync) replaces it. Only a real change of the
  // stored note away from the draft's base does: remounting after a fold or unfold, or this
  // page's older copy catching up with a note saved on the other page (A-77, 2026-11-11),
  // keeps what was typed.
  const lastNote = useRef(p.note);
  useEffect(() => {
    if (lastNote.current !== p.note) { lastNote.current = p.note; if (noteDraftOutdated(draft, p.note)) onDraft(p.id, null); }
  }, [p.note]); // eslint-disable-line react-hooks/exhaustive-deps
  const noteDirty = noteDraft !== (p.note || '');
  const saveNote = () => {
    Keyboard.dismiss();
    onSaveNote(p.id, noteDraft);
  };

  const goals = goalKeys(p.goal);
  const blocks = detailBlocks(p, withoutVial);
  // The vial block draws only when there is something to count (ProtocolVialBlock's rule).
  const vialShown = !ended && blocks.vialBlock && (supplyState(vial, p).capacity != null
    || dosesPerVial({ amount: p.amount, unit: p.unit, dose: p.dose, doseUnit: p.dose_unit }) != null
    || vialDaysLeftFor(p, vial) != null);
  // SG-6 / SG-25: only on an active protocol (never Ended or Recently deleted).
  const plannedEnd = courseState(p).plannedEnd;
  const endRow = onEndDate && p.active === 1 && !p.deleted_at ? {
    label: t('protocols_ends_on'),
    value: plannedEnd ? formatDate(plannedEnd, language, 'dayMonthYear') : t('protocols_no_end_date'),
    muted: !plannedEnd,
    onPress: () => onEndDate(p),
  } : null;
  // A-85 option A (picture column 4): "End protocol" at the end of the page, only on an active protocol.
  const endShown = !!onEndProtocol && p.active === 1 && !p.deleted_at;
  const scheduleRows = [
    { label: t('protocols_frequency'), value: protocolFrequencyText(p, t) },
    { label: t('protocols_reminder'), value: sortedDoseTimes(p).map(t24 => formatTime(t24, language, timeFormat)).join('  ·  ') || '—', mono: true }, // clock order, like every other screen
    p.schedule_total ? { label: t('protocols_total_doses_schedule'), value: String(p.schedule_total), mono: true } : null,
    endRow,
    goals.length ? { label: t('protocols_goal'), value: goals.map(g => t(g) || g).join(', ') } : null,
  ];
  let doseRows = [];
  if (p.type === 'recon') {
    const concNote = concentrationNote(p, t, language);
    doseRows = [
      { label: t('protocols_compound_amount'), value: `${decimalText(trimZeros(p.amount), language)}\u00A0${unitText(p.unit, language)}`, mono: true },
      p.diluent ? { label: t('protocols_diluent'), value: diluentLabel(p.diluent, t) } : null,
      { label: t('protocols_diluent_amount'), value: `${decimalText(trimZeros(p.water), language)} ml`, mono: true },
      // A-166: computed (amount ÷ water) → "*" and the arithmetic under the row.
      {
        label: t('protocols_concentration'),
        value: concentrationText(p, language) || `—\u00A0${unitText(p.unit, language)}/ml`,
        mono: true,
        mark: !!concNote,
        note: concNote,
      },
      { label: t('protocols_desired_dose'), value: `${decimalText(trimZeros(p.dose), language)}\u00A0${unitText(p.dose_unit, language)}`, mono: true },
    ];
  } else if (p.type === 'rtu') {
    doseRows = [
      { label: t('protocols_desired_dose'), value: `${decimalText(trimZeros(p.dose), language)}\u00A0${unitText(p.dose_unit, language)}`, mono: true }, // A-175: "Dose you entered" for every injectable type (founder 2026-10-22)
      p.concentration ? { label: t('protocols_concentration'), value: concentrationText(p, language), mono: true } : null,
      vial && vial.water_ml != null ? { label: t('protocols_vial_size'), value: `${decimalText(trimZeros(vial.water_ml), language)} ml`, mono: true } : null,
    ];
  } else if (p.type === 'oral') {
    doseRows = [
      { label: t('protocols_dose_amount'), value: `${decimalText(trimZeros(p.dose), language)}\u00A0${unitText(p.dose_unit, language)}`, mono: true },
      p.notes ? { label: t('protocols_form'), value: oralFormLabel(p.notes, t) } : null,
      p.serving_strength != null ? { label: t('protocols_serving_strength'), value: `${decimalText(p.serving_strength, language)}\u00A0${unitText(p.serving_strength_unit || 'mg', language)}`, mono: true } : null,
      p.serving_units != null ? { label: t('protocols_serving_units'), value: String(p.serving_units), mono: true } : null,
      p.container_units != null ? { label: t('protocols_container_units'), value: String(p.container_units), mono: true } : null,
    ];
  }

  return (
    <View style={s.detail} onLayout={onBlockY ? onBlockY('root') : undefined}>
      <View style={s.ptitle}>
        <View style={s.ptitleRow}>
          <View style={[s.ptitleDot, { backgroundColor: displayColor(p.color) || c.data }]} />
          <WholeWordText style={s.ptitleMeta}>
            {/* DI-12: an insulin has no fixed dose — its kind, never a dose line. */}
            {isInsulinProtocol(p) ? t('ins_kind_' + (p.insulin_kind || 'other')) : joinMeta([sz, doseTextOf(p, isInjectable, t, language)])}
          </WholeWordText>
        </View>
        <WholeWordText style={s.ptitleName} accessibilityRole="header">{name}</WholeWordText>
        <View style={s.tags}>
          <View style={s.otag}><WholeWordText style={s.otagText}>{typeLabel(p.type, t)}</WholeWordText></View>
          {goals.map(g => (
            <View key={g} style={s.otag}><WholeWordText style={s.otagText}>{t(g) || g}</WholeWordText></View>
          ))}
        </View>
      </View>
      {notice || null}

      {ended ? (
        <View style={s.hobj}>
          <WholeWordText style={s.hobjTitle}>{t('protocols_ended_on').replace('{date}', formatDate(new Date(p.ended_at || p.updated_at), language, 'dayMonth') || '')}</WholeWordText>
          <WholeWordText style={s.hobjSub}>{t(p.type === 'oral' ? 'protocols_ended_page_body_oral' : 'protocols_ended_page_body')}</WholeWordText>
          {onRestart ? (
            <TouchableOpacity style={s.btnPrimary} onPress={() => onRestart(p)} accessibilityRole="button">
              <WholeWordText style={s.btnPrimaryText}>{t('protocols_restart')}</WholeWordText>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}

      {/* App search (AS-8): the calculator and the vial report where they sit, so a result lands there. */}
      {blocks.draw && <ProtocolDrawHero key={`syr-${p.type}`} p={p} t={t} onDoseDetails={ended ? null : () => openEdit(p, 3)} onZoom={() => onZoom(p.id)} onLayout={onBlockY ? onBlockY('calc') : undefined} />}
      {vialShown && <ProtocolVialBlock p={p} vial={vial} t={t} onRefillVial={onRefillVial} onEditVial={onEditVial} onLayout={onBlockY ? onBlockY('vial') : undefined} />}
      <ProtocolServingHero p={p} t={t} onRefill={ended ? null : onRefill} onLayout={onBlockY ? onBlockY('serving') : undefined} />

      {/* DI-11 (picture screen 5): "É uma insulina" — changing it changes only the mode; every record stays. */}
      {onInsulinSwitch && isInjectable && !ended ? (
        <View style={[s.blkD, s.insSwitchRow]}>
          <View style={s.insSwitchText}>
            <WholeWordText style={s.insSwitchLabel}>{t('ins_switch_label')}</WholeWordText>
            <WholeWordText style={s.insSwitchSub}>{t('ins_switch_sub')}</WholeWordText>
          </View>
          <GradSwitch value={isInsulinProtocol(p)} onValueChange={(v) => onInsulinSwitch(p, v)} accessibilityLabel={t('ins_switch_label')} />
        </View>
      ) : null}
      {/* DM-16 (picture 2 of docs/design/diario-medicoes.html): a common protocol named like an insulin offers the diary; the
          button asks first (onUseInDiary), the protocol stays as it is until the person confirms. */}
      {onUseInDiary && !ended && offersUseInDiary(p) ? (
        <View style={[s.blkD, s.useDiary]}>
          <WholeWordText style={s.insSwitchLabel}>{t('meas_use_title')}</WholeWordText>
          <WholeWordText style={s.insSwitchSub}>{t('meas_use_body')}</WholeWordText>
          <TouchableOpacity style={s.btnPrimary} onPress={() => onUseInDiary(p)} accessibilityRole="button">
            <WholeWordText style={s.btnPrimaryText}>{t('meas_use_btn')}</WholeWordText>
          </TouchableOpacity>
        </View>
      ) : null}
      <RowsBlock s={s} title={t('protocols_step_schedule')} rows={scheduleRows} style={vialShown ? [s.blkD, s.blkNext] : s.blkD} />
      {!ended ? (
        <TouchableOpacity style={s.obtn2} onPress={() => openEdit(p, 4)} accessibilityRole="button">
          <WholeWordText style={s.obtn2Text}>{t('protocols_add_reminder')}</WholeWordText>
        </TouchableOpacity>
      ) : null}

      {/* Founder 2026-10-27 (collapse rule): the dose details arrive closed (the header and the syringe
          above already show the dose); the note arrives closed while none is saved. */}
      {!isInsulinProtocol(p) && doseRows.filter(Boolean).length ? (
        <CollapsibleSection style={s.blkNext} title={t('protocols_step_dose')}
          summary={`${decimalText(trimZeros(p.dose), language)} ${unitText(p.dose_unit, language)}`}>
          <RowsBlock s={s} rows={doseRows} />
        </CollapsibleSection>
      ) : null}

      {/* Copper this cycle (docs/specs/ghk-cu-copper.md CU-1): GHK-Cu, GLOW and KLOW only, closed on arrival. */}
      {copperLogs ? <CopperSection p={p} logs={copperLogs} ended={ended} name={name} onSave={onCopperSave} t={t} s={s} /> : null}

      {ended ? (p.note ? (
        <View style={[s.blkD, s.blkNext]}>
          <WholeWordText style={s.secth}>{t('protocols_notes')}</WholeWordText>
          <WholeWordText style={s.noteRead}>{p.note}</WholeWordText>
        </View>
      ) : null) : (
      <NoteFrame saved={!!p.note} dirty={noteDirty} s={s} title={t('protocols_notes')} empty={t('protocols_notes_empty')}>
        <TextInput
          style={[s.noteWell, noteFocus && s.noteWellOn]}
          value={noteDraft}
          onChangeText={setNoteDraft}
          ref={noteRef}
          onFocus={() => { setNoteFocus(true); if (onNoteFocus) onNoteFocus(noteRef); }}
          onBlur={() => setNoteFocus(false)}
          placeholder={p.type === 'oral' ? t('protocols_notes_placeholder_oral') : t('protocols_notes_placeholder')}
          placeholderTextColor={c.ink3}
          multiline
        />
        {noteDirty && (
          <View style={s.acts2}>
            <TouchableOpacity style={[s.btnSm, s.btnSec]} onPress={() => onDraft(p.id, null)} accessibilityRole="button">
              <WholeWordText style={[s.btnSecText, s.btnSmText]}>{t('cancel')}</WholeWordText>
            </TouchableOpacity>
            <TouchableOpacity style={[s.btnSm, s.btnPri]} onPress={saveNote} accessibilityRole="button">
              <WholeWordText style={[s.btnPriText, s.btnSmText]}>{t('save')}</WholeWordText>
            </TouchableOpacity>
          </View>
        )}
      </NoteFrame>
      )}

      {endShown ? (
        <TouchableOpacity style={s.endRowBtn} onPress={() => onEndProtocol(p)} accessibilityRole="button">
          <WholeWordText style={s.endRowText}>{t('end_protocol')}</WholeWordText>
        </TouchableOpacity>
      ) : null}

      {deleteProtocol ? (
        <TouchableOpacity style={s.dangerBtn} onPress={() => deleteProtocol(p.id, p)} accessibilityRole="button">
          <WholeWordText style={s.dangerText}>{t('protocols_delete_title')}</WholeWordText>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

// ── Book layout on foldables (S-26, docs/specs/book-layout.md) ──
// Pure rules for this tab, tested in __tests__/bookProtocols.test.js. One column keeps
// today's views: heroes (showList false), the list (showList, no openId) or one
// protocol's screen (showList + openId). Two pages: the list on the left, the selected
// protocol's screen on the right.

// The cards in the order the list shows them (the 'type' sort shows three sections).
function protocolListOrder(sortBy, sorted) {
  if (sortBy !== 'type') return sorted;
  return ['recon', 'rtu', 'oral'].flatMap(ty => sorted.filter(p => p.type === ty));
}

// BK-4: the protocol on the right page. The chosen one while it still exists, else the
// default (opened from Today / a notification, else the first card), else nothing.
// An Ended protocol (extra) the user opened stays there too; it is never the default.
function bookProtocolId(sel, fallback, ids, extra = []) {
  if (sel != null && (ids.includes(sel) || extra.includes(sel))) return sel;
  if (fallback != null && ids.includes(fallback)) return fallback;
  return ids.length ? ids[0] : null;
}

// BK-10, folding: a protocol the user chose on the right page becomes the protocol
// screen with "‹ Protocols". A default nobody chose keeps the one-column place the user had.
function protocolsFoldView({ sel, explicit, openId, showList }) {
  // The app search on the right page ('search', SearchCorner SEARCH_PAGE) is no protocol: folding
  // moves it to its own screen (SearchCorner).
  if (explicit && sel != null && sel !== 'search') return { openId: sel, showList: true };
  return { openId, showList };
}

// BK-10, unfolding: an open protocol screen moves onto the right page (null = keep the
// right page as it is).
function protocolsUnfoldSelection({ openId, showList }) {
  return showList && openId != null ? openId : null;
}

// Free-feature explainers this screen offers (Today redesign part 18): the reconstitution
// calculator, the vial tracker and reminders, each until the user has used it — read from the
// user's own synced protocols and vials.
function protocolExplainers(userId) {
  const ps = getActiveProtocols(userId) || [];
  const vials = getActiveVials(userId) || [];
  return [
    { key: 'recon', used: ps.some((p) => p.type === 'recon') },
    { key: 'vial', used: vials.length > 0 },
    { key: 'remind', used: ps.some((p) => !!p.reminder_time) },
  ];
}

export default function ProtocolsScreen() {
  const { t, language, timeFormat } = useLanguage();
  const { colors } = useTheme();
  // App search B2 (AS-1b, sim 2026-11-04): the title's longest word is measured in the title's own
  // style; when it cannot fit beside the corner ("+ Hinzufügen" + magnifier), the title goes under
  // the corner at full width — it may wrap at a word, never be cut or shrunk (lib/searchCorner).
  const { width: titleWinW, fontScale } = useWindowSize();
  const titleBook = useBook();
  const titleInsets = useSafeAreaInsets();
  const [titleWordW, setTitleWordW] = useState(null);
  const [titleSlotW, setTitleSlotW] = useState(null);
  const titlePage = pageWidthOf({ width: titleWinW, insets: titleInsets, book: titleBook });
  const titleStacked = !titleFits({ pageWidth: titlePage, wordWidth: titleWordW, slotWidth: titleSlotW });
  const s = useMemo(() => {
    const b = makeStyles(colors);
    return titleStacked ? { ...b, header: [b.header, b.headerStacked], headerEnd: [b.headerEnd, b.headerRowAgain] } : b;
  }, [colors, titleStacked]);
  const titleCap = titleCapStyle({ stacked: titleStacked, pageWidth: titlePage, wordWidth: titleWordW, base: s.headerTitle, fontScale });
  const onTitleWords = (e) => {
    const w = Math.max(0, ...((e.nativeEvent && e.nativeEvent.lines) || []).map((l) => l.width || 0));
    if (w > 0 && w !== titleWordW) setTitleWordW(w);
  };
  const onTitleSlot = (e) => { const w = e.nativeEvent.layout.width; if (w > 0 && w !== titleSlotW) setTitleSlotW(w); };
  // AS-22 (sim 2026-12-03, largest size, German): "+ Hinzufügen" + the magnifier took 418 pt of a 400 pt
  // row. The label is measured uncapped (LineMeasure) and stops growing where the corner fits the row.
  const [addLabel, setAddLabel] = useState(null);
  const onAddLabel = (w, h) => { if (!addLabel || w !== addLabel.w || h !== addLabel.h) setAddLabel({ w, h }); };
  // AS-22 (sim 2026-12-03, largest text size): the log card's Taken / Skipped / Missed stop growing at ONE
  // size where the widest fits its column beside its dot (lib/searchCorner tabLabelCap); never under the
  // default size. TRIO_DOT: the dot (heroDotSm) and its gap (trioLabelRow).
  const [trioW, setTrioW] = useState(0);
  const [trioWords, setTrioWords] = useState({});
  const onTrioLayout = (e) => { const w = e.nativeEvent.layout.width; if (w > 0 && w !== trioW) setTrioW(w); };
  const onTrioWord = (k) => (w) => setTrioWords((m) => (m[k] === w ? m : { ...m, [k]: w }));
  const trioCaps = fontScale > 1 && trioW > 0 ? Object.values(trioWords).map((w) => tabLabelCap({ tabWidth: trioW - TRIO_DOT, labelWidth: w, fontScale })).filter((k) => k != null) : [];
  const trioCap = trioCaps.length ? Math.min(...trioCaps) : undefined;
  const addCap = leadingCap({ pageWidth: titlePage, labelWidth: addLabel && addLabel.w, labelHeight: addLabel && addLabel.h, fontScale }) || undefined;
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const route = useRoute();
  const [protocols, setProtocols] = useState([]);
  // Soft-deleted protocols still restorable (7 days): "Recently deleted" at the bottom of
  // the list (prototype list(); moved here from Settings).
  const [deletedProtocols, setDeletedProtocols] = useState([]);
  const [endedProtocols, setEndedProtocols] = useState([]); // A-83
  // Recently deleted multi-select (founder 2026-10-03): null = not selecting; else the chosen ids.
  const [trashSel, setTrashSel] = useState(null);
  const [loading, setLoading] = useState(true);
  // Review fix: an empty list is the empty state only after the first pull had its say (new phone,
  // fresh sign-in); before that, Today's skeleton (lib/useFirstPullSettled).
  // The gate epoch at the start of the last finished list read: the empty card needs a read begun AFTER the settle.
  const [listedEpoch, setListedEpoch] = useState(-1);
  const firstPullSettled = useFirstPullSettled({ listedEpoch, reload: () => fetchProtocols() });
  // Council fix 2: counts finished protocol fetches, so a deep link knows the list was loaded after it arrived.
  const [fetchGen, setFetchGen] = useState(0);
  const editStepGenRef = useRef(null);
  // A-115 "A": the field the link asked to land on ({ field, id }), the form's scroll view and the
  // bottle size input — the sheet scrolls to that field and focuses it once it lays out.
  const pendingFocusRef = useRef(null);
  const modalScrollRef = useRef(null);
  const containerInputRef = useRef(null);
  const [sortBy, setSortBy] = useState('due');
  const [todayLogs, setTodayLogs] = useState([]); // today's rows: "Due next" skips a dose already complete (m12)
  const [pendingYest, setPendingYest] = useState([]); // A-42: yesterday's open slots (A-40), as Today shows them
  const [vialsByProtocol, setVialsByProtocol] = useState({});
  const [showModal, setShowModal] = useState(false);
  // The editor's footer (Back / Next / Save) and the assistant's composer sit on the keyboard, and
  // the focused wizard field is scrolled into view — iPhone and Android (A-152). Android (edge to
  // edge, the page sheet is never resized) since build 54; iPhone since the founder found the notes
  // field and the footer under the keyboard (2026-10-20): in this page sheet the
  // KeyboardAvoidingViews made no room at all (simulator, iPhone 17 Pro Max), so they are gone.
  const editorKb = useSheetKeyboard(showModal, { gap: 0, topRoom: 0 });
  const editorScrollRef = useCallback((n) => { modalScrollRef.current = n; if (editorKb.scrollProps.ref) editorKb.scrollProps.ref(n); }, [editorKb.scrollProps]);
  // iPhone: the keyboard's height counts the home bar, which the SafeAreaView already keeps free.
  const editorLiftBottom = editorKb.lift ? Math.max(0, editorKb.lift.bottom - (Platform.OS === 'ios' ? insets.bottom : 0)) : 0;
  const [step, setStep] = useState(1);
  // The protocol screen (prototype protocol()): a tapped card opens it over the list.
  const [openId, setOpenId] = useState(null);
  // Redesign (founder approved 2026-09-29, item 7): the tab opens on two heroes —
  // Protocols (count, names, low supply → the list) and Dose log (counts → the log).
  const [showList, setShowList] = useState(false);
  // Insulin diary (picture screen 5): the page "Insulinas", opened from the grouped card on the list.
  const [insPage, setInsPage] = useState(false);
  // DoseTrace sheets replace the system alerts (My Protocols part 3, approved
  // 2026-09-29). screenSheet = delete / limit / log past doses (shown on the screen,
  // only once the add/edit sheet is fully gone); wizSheet + scanChoice live inside it.
  const [screenSheet, setScreenSheet] = useState(null);
  const [wizSheet, setWizSheet] = useState(null);
  // Founder 2026-10-27 (docs/design/dose-fix-or-change.html): the Save question of a dose edit.
  const [doseAsk, setDoseAsk] = useState(null);
  // A-132 / AD-80: the protocol whose "New vial" / "Edit vial" window is open, and an error inside it.
  const [newVialFor, setNewVialFor] = useState(null);
  const [newVialMode, setNewVialMode] = useState('new');
  const [newVialSheet, setNewVialSheet] = useState(null);
  const [editVialFor, setEditVialFor] = useState(null);
  const [editVialSheet, setEditVialSheet] = useState(null);
  // A-121: the end-date wheel — { mode: 'page' (the "Termina em" row) | 'startAfter' (the start-after-end
  // notice inside the edit sheet), id, name, iso, minKey, hasEnd, startKey }. Held by the screen, so a
  // fold / unfold never closes it (SG-30, as the syringe zoom, BK-10).
  const [endSheet, setEndSheet] = useState(null);
  const [scanChoice, setScanChoice] = useState(null);
  const [wizardPresented, setWizardPresented] = useState(false);
  // Set when the add/edit sheet closes: the form resets only once the sheet is fully gone,
  // so it never flashes "New protocol" while sliding away (sim finding 2026-10-02).
  const resetOnHiddenRef = useRef(false);
  const scrollRef = useRef(null);
  const detailLift = useKeyboardLift(scrollRef); // A-136 (9): the protocol page's note above the keyboard
  const [logCounts, setLogCounts] = useState({ Taken: 0, Skipped: 0, Missed: 0 });
  const [lastLog, setLastLog] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);

  const [name, setName] = useState('');
  // Canonical compound key (e.g. 'lyo_bpc_157'); null for a user-added custom
  // compound. The display name comes from t(compoundId) when set.
  const [compoundId, setCompoundId] = useState(null);
  // The blend the typed composition belongs to. Typing in the name field nulls
  // compoundId, so re-picking the SAME blend must not clear the recipe.
  const compositionForRef = useRef(null);
  // The edit form as it was opened (lib/protocolForm formFromProtocol): Save diffs against it.
  const editStartRef = useRef(null);
  const [type, setType] = useState('recon');
  const [color, setColor] = useState(DEFAULT_PROTOCOL_COLOR);
  const [amount, setAmount] = useState('');
  const [unit, setUnit] = useState('mg');
  const [water, setWater] = useState('2');
  const [diluentChoice, setDiluentChoice] = useState('');
  const [diluentOther, setDiluentOther] = useState('');
  const [dose, setDose] = useState('');
  const [iuInput, setIuInput] = useState(''); // IU→mass converter (recon dose step)
  const [iuOpen, setIuOpen] = useState(false); // the converter folds (prototype .fold2)
  const [doseUnit, setDoseUnit] = useState('mg');
  const [syringeSize, setSyringeSize] = useState(100);
  const [concentration, setConcentration] = useState('');
  const [concentrationUnit, setConcentrationUnit] = useState('mg');
  // ── Vial-label scan (AI prefill) ──
  const [vialScanning, setVialScanning] = useState(false);
  const [vialScanned, setVialScanned] = useState(false); // show the review banner after a scan
  // ── Schedule state ──
  const [intervalDays, setIntervalDays] = useState(1);
  // Custom (typed) dosing interval — for schedules longer than the presets,
  // e.g. testosterone cypionate every 10-14 days or undecanoate every ~12 weeks.
  const [customIntervalOpen, setCustomIntervalOpen] = useState(false);
  const [customIntervalText, setCustomIntervalText] = useState('');
  const [dosesPerDay, setDosesPerDay] = useState(1);
  // First-dose / start date as a full ISO date (YYYY-MM-DD). Defaults to today;
  // any past or future date is allowed so a protocol can be scheduled ahead.
  const [startDate, setStartDate] = useState(() => isoDay(new Date(), 0));
  const [showStartPicker, setShowStartPicker] = useState(false);
  // No time is picked for the person: each dose starts empty (founder 2026-11-04, MF-1).
  const [reminderTimes, setReminderTimes] = useState(['']);
  const [goals, setGoals] = useState([]);
  const goalsForRef = useRef(null); // the product the goals were chosen for (item 15)
  const [notes, setNotes] = useState('');
  const [note, setNote] = useState('');
  const [composition, setComposition] = useState(''); // blend "what's in the vial" label
  // Oral serving calculator + supply
  const [servingStrength, setServingStrength] = useState('');
  const [servingStrengthUnit, setServingStrengthUnit] = useState('mg');
  const [servingUnits, setServingUnits] = useState('1');
  const [containerUnits, setContainerUnits] = useState('');
  const [divisible, setDivisible] = useState(null); // null = unanswered, true/false = user's answer
  const [saving, setSaving] = useState(false);
  // ── AI protocol assistant (docs/specs/ai-protocol-assistant.md) ──
  // assistant: { door } while the assistant window shows in the sheet (AP-1). touchedRef: the
  // form fields the user set by hand (a new form arrives pre-filled; those defaults are not the
  // user's answers, AP-10 / journey review A1). visitedStep: how far the user walked the form.
  const [assistant, setAssistant] = useState(null);
  const [pendingSave, setPendingSave] = useState(false);
  const [explainerOpen, setExplainerOpen] = useState(false);
  const [syrPickerOpen, setSyrPickerOpen] = useState(false);
  const touchedRef = useRef(new Set());
  const assistantCloseRef = useRef(null); // the assistant's own close (back / swipe-down)
  const [visitedStep, setVisitedStep] = useState(1);
  const touch = (k) => touchedRef.current.add(k);

  const [activeTimeIndex, setActiveTimeIndex] = useState(0);
  const [showTimePicker, setShowTimePicker] = useState(false);
  // The person's hand on the reminder-time wheel since it opened (lib/wheelPick wheelMotion):
  // touched → "Concluído" lights up even when the wheel came back to 12:00 (MF-15); a column still
  // moving → "Concluído" waits for the row to settle (MF-16).
  const [timeWheel, setTimeWheel] = useState(WHEEL_IDLE);
  function openTimePicker(idx) {
    setActiveTimeIndex(idx);
    setTimeWheel(WHEEL_IDLE);
    setShowTimePicker(true);
  }
  // "Concluído" on the time wheel: turning already saved the time; on a touched, settled empty slot
  // it saves the row the wheel shows (12:00), never the clock (MF-11, MF-15, lib/protocolForm timeDoneValue).
  function timeWheelDone() {
    const hm = timeDoneValue(reminderTimes[activeTimeIndex], timeWheel);
    if (hm) {
      const [h, m] = hm.split(':').map(Number);
      applyPickedTime(new Date(2000, 0, 1, h, m, 0, 0));
    }
    setShowTimePicker(false);
  }

  // Build a Date object from month index (0-11) + day string
  function buildDate(monthIdx, dayStr) {
    return new Date(toSupabaseDateFromMD(monthIdx, dayStr) + 'T00:00:00');
  }

  // The user's local calendar day (lib/protocolForm isoDay), never a UTC date.
  function todayISO() {
    return isoDay(new Date(), 0);
  }
  // First-dose quick pick: is the current start date today (+offset days)?
  function isStartOn(offset) {
    return firstDoseChoice(startDate, new Date()) === offset;
  }
  function setStartOffset(offset) {
    touch('start');
    setStartDate(isoDay(new Date(), offset));
  }
  function formatStartDate(iso) {
    if (!iso) return '—'; // an old protocol saved without a start date: nothing preselected
    return formatDate(iso, language, 'weekdayDayMonthYear') || '—';
  }

  // The time dialog opens on the chosen dose time; an empty slot at 12:00, never the clock (MF-8).
  function timePickerValue() {
    const [h, m] = wheelStartTime(reminderTimes[activeTimeIndex]).split(':').map(Number);
    const d = new Date(); d.setHours(h, m, 0, 0);
    return d;
  }
  // Android's time dialog: OK saves the time on screen; Cancel saves nothing (the library calls
  // onChange with the opening value and type 'dismissed', MF-12).
  function onAndroidTime(event, selectedDate) {
    setShowTimePicker(false);
    if (event.type === 'dismissed' || !selectedDate) return;
    applyPickedTime(selectedDate);
  }
  function applyPickedTime(selectedDate) {
    const h = String(selectedDate.getHours()).padStart(2, '0');
    const m = String(selectedDate.getMinutes()).padStart(2, '0');
    touch('time'); // a time picked by hand is the person's own (the assistant keeps it)
    setReminderTimes(prev => {
      // Clamp the index into range and never let the array grow
      // past doses-per-day. Writing next[activeTimeIndex] with a
      // stale/out-of-range index (e.g. after Twice→Once) used to
      // append a phantom extra dose while "Once" stayed selected.
      const idx = Math.min(Math.max(activeTimeIndex, 0), prev.length - 1);
      const next = [...prev];
      next[idx] = `${h}:${m}`;
      return next.slice(0, Math.max(1, dosesPerDay));
    });
  }

  // Format "HH:MM" (24h) → locale-aware time (AM/PM in en, 24h in de/fr/it, …)
  function formatTimeAMPM(time24) {
    return formatTime(time24, language, timeFormat);
  }

  // Build a human-readable frequency string from interval_days
  function frequencyLabel(interval) {
    if (interval === 1) return t('protocols_daily');
    return t('protocols_every_x_days').replace('{x}', interval);
  }

  // When interval changes, clamp doses_per_day and adjust times
  function handleIntervalChange(newInterval) {
    touch('schedule');
    setIntervalDays(newInterval);
    // Only allow multiple doses per day for daily or every-2-day
    if (newInterval > 2) {
      setDosesPerDay(1);
      // An empty time stays empty (never the clock time, founder 2026-11-04).
      setReminderTimes(prev => resizeTimes(prev, 1));
      setActiveTimeIndex(0);
    }
  }

  // When doses per day changes, adjust reminder times array
  function handleDosesPerDayChange(newCount) {
    touch('schedule');
    setDosesPerDay(newCount);
    setActiveTimeIndex(0); // reset so a stale index can't write past the array
    // An added dose arrives EMPTY for the person to choose, never 14:00 / 21:00 (MF-2).
    // Edit: a dose added back gets its stored time (2 → 1 → 2, MF-18).
    const stored = editStartRef.current ? editStartRef.current.reminderTimes : null;
    setReminderTimes(prev => (prev.length === newCount ? prev : resizeTimes(prev, newCount, stored)));
  }
  const [vialMonth, setVialMonth] = useState(new Date().getMonth()); // 0-11
  const [vialDay, setVialDay] = useState(String(new Date().getDate()));
  const [vialValidDays, setVialValidDays] = useState(String(DEFAULT_VALID_DAYS));
  const [skipVial, setSkipVial] = useState(false);
  // RTU vial tracking: bottle volume (ml) + the box's printed expiry (month/year)
  const [vialMl, setVialMl] = useState('');
  const [vialExpMonth, setVialExpMonth] = useState(null); // 0-11 or null
  // A-190: the sheet's month rows open with the chosen month in view.
  const mixMonthRow = useChosenInView(vialMonth);
  const expMonthRow = useChosenInView(vialExpMonth);
  const [vialExpYear, setVialExpYear] = useState(null);   // full year or null

  // The enlarged syringe ({ id, open }) lives here, outside the views, so a fold or unfold
  // never drops it (S-26 BK-10). The typed protocol note is kept per protocol in
  // lib/draftStore until Save or Cancel (BK-14, A-77): opening another protocol, going back
  // to the list, a fold or unfold and leaving the tab all keep it. setDraftTick re-renders.
  const [zoom, setZoom] = useState({ id: null, open: false });
  const [, setDraftTick] = useState(0);
  function onNoteDraft(id, text) {
    if (text == null) clearDraft(noteDraftKey(id)); else setDraft(noteDraftKey(id), text);
    setDraftTick((n) => n + 1);
  }

  // Book layout (S-26 BK-4): the list on the left page, the selected protocol on the right.
  const book = useBook();
  const listOrderIds = book ? protocolListOrder(sortBy, sortedProtocols()).map(p => p.id) : [];
  const bookSel = useBookSelection('Protocols', defaultSelection('Protocols', {
    protocolIds: listOrderIds,
    openProtocolId: route.params?.openProtocolId,
  }));
  const searchPageOn = book && bookSel.sel === SEARCH_PAGE; // AS-18: the search is the right page (no card outlined)
  const bookOpenId = searchPageOn ? null : bookProtocolId(bookSel.sel, defaultSelection('Protocols', { protocolIds: listOrderIds }), listOrderIds, endedProtocols.map(p => p.id));

  // App search landings (AS-8, AS-10, AS-11): open the list, Novo protocolo (its Cancel saves
  // nothing), a protocol's page at its calculator or vial block, its Novo / Editar frasco window or
  // Editar at the schedule step (their Cancel writes nothing), or the list at Encerrados / Excluídos
  // recentemente. Only opens and scrolls; nothing here writes.
  const leftListRef = useRef(null);
  const landY = useRef({});
  const [landTick, setLandTick] = useState(0);
  const [land, setLand] = useState(null);
  const onDetailY = (key) => (e) => { landY.current[key] = e.nativeEvent.layout.y; setLandTick((n) => n + 1); };
  useEffect(() => {
    const sp = route.params?.search;
    if (!sp || !sp.target) return;
    const p = sp.protocolId != null ? protocols.find((x) => String(x.id) === String(sp.protocolId)) || null : null;
    const needsProtocol = ['protocol', 'calc', 'vial', 'newVial', 'editVial', 'schedule', 'pastDoses'].includes(sp.target);
    if (needsProtocol && !p && fetchGen === 0) return; // the list is not read yet
    navigation.setParams({ search: undefined });
    if (needsProtocol && !p) return; // gone meanwhile (ended or deleted): nothing opens
    landY.current = {};
    switch (sp.target) {
      case 'list': setOpenId(null); setInsPage(false); setShowList(true); break;
      case 'new': openAdd(); break;
      case 'protocol': openProtocolById(p.id); break;
      case 'calc':
      case 'vial': openProtocolById(p.id); setLand({ key: sp.target === 'calc' && p.type === 'oral' ? 'serving' : sp.target, n: sp.n }); break;
      case 'newVial': openProtocolById(p.id); if (p.type !== 'oral') openNewVialWindow(p); break;
      case 'editVial': openProtocolById(p.id); openEditVial(p.id); break;
      case 'pastDoses': openProtocolById(p.id); setTimeout(() => askPastStart(getProtocolById(p.id) || p, currentVialOf(p.id)), 400); break;
      case 'schedule': openProtocolById(p.id); openEdit(p, 4); break;
      case 'ended':
      case 'deleted': if (!book) { setOpenId(null); setShowList(true); } setLand({ key: 'archive', n: sp.n }); break;
      default: break;
    }
  }, [route.params?.search, protocols, fetchGen]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!land) return;
    const y = land.key === 'archive' ? landY.current.archive
      : (landY.current.root != null && landY.current[land.key] != null ? landY.current.root + landY.current[land.key] : null);
    if (y == null) return;
    const target = land.key === 'archive' && book ? leftListRef.current : scrollRef.current;
    if (target) target.scrollTo({ y: Math.max(0, y - 8), animated: true });
    setLand(null);
  }, [land, landTick]); // eslint-disable-line react-hooks/exhaustive-deps

  // Open a protocol: the phone pushes its screen, the book shows it on the right page.
  // Both are kept in step so folding or unfolding lands on the same protocol (BK-10).
  function openProtocolById(id) {
    bookSel.select(id);
    setOpenId(id);
    setShowList(true);
  }
  // Back to the list ("‹ Protocols"): the protocol is closed in both layouts.
  function closeProtocol() {
    setOpenId(null);
    clearSelection('Protocols');
  }
  // Working on the right page's default protocol (typing a note, Edit, enlarge) makes it
  // the user's choice, so a fold keeps it open.
  function claimBookProtocol(id) {
    if (book && (!bookSel.explicit || bookSel.sel !== id)) {
      bookSel.select(id);
      setOpenId(id);
      setShowList(true);
    }
  }

  // BK-10: fold and unfold move the open protocol between the right page and the pushed
  // protocol screen. A layout effect, so the first one-column frame is already right.
  const wasBook = useRef(book);
  useLayoutEffect(() => {
    if (wasBook.current === book) return;
    wasBook.current = book;
    if (book) {
      const id = protocolsUnfoldSelection({ openId, showList });
      if (id != null) bookSel.select(id);
    } else {
      const cur = getSelection('Protocols');
      const v = protocolsFoldView({ sel: cur ? cur.sel : null, explicit: !!(cur && cur.explicit), openId, showList });
      setOpenId(v.openId);
      setShowList(v.showList);
    }
  }, [book]); // eslint-disable-line react-hooks/exhaustive-deps

  // The Insulinas page closes itself when the last insulin is gone (ended or switched off), and when another
  // protocol than an insulin is opened (the book's list, a notification, Today).
  useEffect(() => { if (insPage && !protocols.some(isInsulinProtocol)) setInsPage(false); }, [insPage, protocols]);
  useEffect(() => {
    if (!insPage || openId == null) return;
    const p = protocols.find((x) => x.id === openId);
    if (p && !isInsulinProtocol(p)) setInsPage(false);
  }, [openId]); // eslint-disable-line react-hooks/exhaustive-deps
  useFocusEffect(useCallback(() => { fetchProtocols(); return () => setTrashSel(null); }, []));
  // Review fix: the same events Today reloads on (a takeover or fresh sign-in imports in the background; the
  // list must fill while the person sits here, not only on the next focus). Only the lists reload; an open
  // form or sheet keeps its own state.
  // One sync pass sends several of these events: they coalesce into one reload ~250 ms after the last.
  useEffect(() => {
    const reload = coalesceReload(() => { fetchProtocols(); }, 250);
    const unsub = addSyncListener((e) => {
      if (e.type === 'import_complete' || e.type === 'sync_complete' || e.type === 'data_changed' || (e.type === 'pull_table' && (e.table === 'protocols' || e.table === 'vials' || e.table === 'dose_logs'))) {
        reload.trigger();
      }
    });
    return () => { reload.cancel(); unsub(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Back from Premium opened over the wizard: bought -> the insulin path (the typed name prefilled as "Outra
  // insulina"); not bought -> the form exactly as it was.
  const resumeAfterPremium = useRef(null); // the latest render's handler (a focus callback must not hold a stale one)
  useFocusEffect(useCallback(() => { if (resumeAfterPremium.current) resumeAfterPremium.current(); return undefined; }, []));
  // A protocol that left Recently deleted leaves the selection; an empty section ends it.
  useEffect(() => {
    setTrashSel((cur) => (cur == null ? cur : (deletedProtocols.length ? T.prune(cur, deletedProtocols.map((p) => p.id)) : null)));
  }, [deletedProtocols]);

  // Deep-link from the Today screen: open (expand) a specific protocol, then
  // clear the param so it doesn't re-fire. A plain effect on the param reacts
  // to the change directly, independent of focus timing. In the book it opens on the
  // right page (BK-4).
  useEffect(() => {
    const openId = route.params?.openProtocolId;
    if (openId != null) {
      openProtocolById(openId);
      navigation.setParams({ openProtocolId: undefined });
    }
  }, [route.params?.openProtocolId]);
  // A-115 FR-3: Today's "+ Add bottle" (an oral protocol with no bottle size) opens the protocol's
  // edit sheet at the dose step, once the protocol is loaded; the param is then cleared.
  // Council fix 2 (2026-10-16): a protocol missing from a list loaded after the link arrived (ended
  // or deleted meanwhile) clears the param too — left in place it opened another protocol's sheet.
  useEffect(() => {
    const step = route.params?.editStep;
    if (step == null) { editStepGenRef.current = null; return; }
    if (editStepGenRef.current == null) editStepGenRef.current = fetchGen;
    const id = route.params?.openProtocolId ?? openId;
    const decision = editStepLinkAction({ step, id, protocols, loaded: fetchGen > editStepGenRef.current, focus: route.params?.focusField });
    if (decision.action === 'wait') return;
    editStepGenRef.current = null;
    navigation.setParams({ editStep: undefined, focusField: undefined });
    if (decision.action === 'open') openEdit(decision.protocol, step, decision.focus);
  }, [route.params?.editStep, protocols, fetchGen]); // eslint-disable-line react-hooks/exhaustive-deps
  // A-44: an older "Vial running low" alert names only its vial — open the vial's protocol.
  useEffect(() => {
    const vialId = route.params?.openVialId;
    if (vialId == null) return;
    let pid = null;
    try { const v = getVialById(vialId); pid = v ? v.protocol_id : null; } catch { pid = null; }
    if (pid != null) openProtocolById(pid);
    navigation.setParams({ openVialId: undefined });
  }, [route.params?.openVialId]);

  // A screen sheet must not be presented while the add/edit sheet is still on screen
  // or animating out (iOS drops the second presentation). iOS reports the end through
  // the Modal's onDismiss; Android closes at once; a timer is the fallback.
  useEffect(() => {
    if (showModal) { setWizardPresented(true); return undefined; }
    if (Platform.OS !== 'ios') { setWizardPresented(false); return undefined; }
    const id = setTimeout(() => setWizardPresented(false), 900);
    return () => clearTimeout(id);
  }, [showModal]);

  // The closed sheet is reset to a new protocol only after it has left the screen.
  useEffect(() => {
    // Insulin diary: a window closed in any way (swipe down included) leaves the insulin path.
    if (!showModal && !wizardPresented) setInsulinFlow((f) => { if (f) clearInsulinCreateDraft(f.start); return f ? null : f; });
    if (!showModal && !wizardPresented && resetOnHiddenRef.current) {
      resetOnHiddenRef.current = false;
      resetForm();
    }
  }, [showModal, wizardPresented]);

  // Each view (heroes, list, protocol screen) opens at its top.
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTo({ y: 0, animated: false });
  }, [showList, openId]);

  // A-189: each step of the protocol sheet opens at its top (the next step kept the previous step's
  // scroll and hid "When did you start?").
  useEffect(() => {
    if (modalScrollRef.current) modalScrollRef.current.scrollTo({ y: 0, animated: false });
  }, [step]);

  useEffect(() => {
    AsyncStorage.getItem(SORT_STORAGE_KEY)
      .then(v => { if (v && SORT_OPTIONS.some(o => o.key === v)) setSortBy(v); })
      .catch(() => {});
  }, []);

  function changeSort(key) {
    setSortBy(key);
    AsyncStorage.setItem(SORT_STORAGE_KEY, key).catch(() => {});
  }

  async function fetchProtocols() {
    const readEpoch = firstSyncGate.settleEpoch();
    const user = await getCachedUser();
    if (!user) { setLoading(false); setListedEpoch((e) => Math.max(e, readEpoch)); setFetchGen((g) => g + 1); return; }
    const data = getActiveProtocols(user.id);
    setProtocols(data || []);
    try {
      const logs = getAllLogs(user.id) || [];
      setLogCounts(outcomeCounts(logs)); // A-30: logged doses only (declared history is not counted)
      const day0 = new Date(); day0.setHours(0, 0, 0, 0);
      setTodayLogs(logs.filter((l) => new Date(l.logged_at) >= day0));
      // A-42: the slots pending from yesterday, as Today builds them (A-51 zone history).
      const since = new Date(day0); since.setDate(since.getDate() - 2); since.setHours(since.getHours() - 3);
      let tzSinceMs = null;
      let zoneHistory = null;
      try { ({ tzSinceMs, zoneHistory } = await getMissedWatermark()); } catch { /* best effort */ }
      const scheduleSince = await scheduleSinceNow(user.id); // DV-246: as Today
      setPendingYest(pendingFromYesterday({ protocols: data || [], logs: logs.filter((l) => new Date(l.logged_at) >= since), nowMs: Date.now(), tzSinceMs, zoneHistory, scheduleSince }));
      setLastLog(lastCompleteLog(logs));
    } catch { /* keep the last counts */ }
    // Active vial per protocol (latest first from the query) for the vial-age sort.
    const vials = getActiveVials(user.id) || [];
    const byProtocol = {};
    for (const v of vials) if (!byProtocol[v.protocol_id]) byProtocol[v.protocol_id] = v;
    setVialsByProtocol(byProtocol);
    fetchDeletedProtocols();
    setLoading(false);
    setListedEpoch((e) => Math.max(e, readEpoch));
    setFetchGen((g) => g + 1);
  }

  // Recently deleted (moved from Settings with the founder-approved prototype, 2026-10-01).
  async function fetchDeletedProtocols() {
    const u = await getCachedUser();
    if (!u) return;
    setDeletedProtocols(getDeletedProtocols(u.id) || []);
    setEndedProtocols(getEndedProtocols(u.id) || []);
  }

  // A-83: Restart an ended protocol = a new run with the same settings, started today (the
  // ended row stays as history, so nothing is owed for the weeks it was stopped); its vial goes
  // with it. Counts against the free plan's limit like adding one.
  // Round 4 (2026-10-03): an Ended row is deleted the way any protocol is — the same "Delete
  // protocol" sheet, a soft delete to Recently deleted (Restore puts it back in Ended).
  // DV-216: the Ended row's trash is the same delete as the protocol page's (banners, vials, event).
  function deleteEndedProtocol(p) {
    deleteProtocol(p.id, p);
  }

  // Founder 2026-10-07 (council 3 decision 1): Retomar asks which container — a new vial/bottle (full,
  // mixed today) or the same one (moved to the new run unchanged) — and warns first when the same
  // protocol is already active (a second run would double its reminders).
  async function askRestart(p, { openAfter = false } = {}) {
    // DV-217: the free limit first — never a question whose answer would then be refused.
    if (await isOverFreeLimit(p)) { promptUpgrade(); return; }
    const name = protocolName(p);
    let container = null;
    try { if (getVialsForProtocol(p.id).length > 0) container = 'vial'; } catch { /* none */ } // deleted vials ignored
    if (!container && Number(p.container_units) > 0) container = 'bottle';
    const ask = () => setScreenSheet({
      title: t('protocols_restart_title').replace('{name}', name),
      body: t(container ? 'protocols_restart_body' : 'protocols_restart_body_plain'),
      buttons: container ? [
        { label: t(container === 'vial' ? 'protocols_restart_new_vial_btn' : 'protocols_restart_new_bottle_btn'), kind: 'primary', onPress: () => restartProtocol(p.id, {}, openAfter) },
        { label: t(container === 'vial' ? 'protocols_restart_same_vial' : 'protocols_restart_same_bottle'), kind: 'secondary', onPress: () => restartProtocol(p.id, { sameContainer: true }, openAfter) },
        { label: t('cancel'), kind: 'secondary' },
      ] : [
        { label: t('protocols_restart_confirm'), kind: 'primary', onPress: () => restartProtocol(p.id, {}, openAfter) },
        { label: t('cancel'), kind: 'secondary' },
      ],
    });
    const norm = (x) => String(x || '').trim().toLowerCase();
    const dup = (protocols || []).some((a) => a.id !== p.id && ((p.compound_id && a.compound_id === p.compound_id) || norm(a.name) === norm(p.name)));
    if (!dup) { ask(); return; }
    setScreenSheet({
      title: t('protocols_restart_dup_title').replace('{name}', name),
      body: t('protocols_restart_dup_body').replace('{name}', name),
      buttons: [
        { label: t('protocols_restart_dup_go'), kind: 'primary', onPress: () => setTimeout(ask, 350) },
        { label: t('cancel'), kind: 'secondary' },
      ],
    });
  }

  // One restart at a time (council 3 F1): a double tap used to create two identical active runs.
  const restartingRef = useRef(false);
  // openAfter (Ended page, founder 2026-11-08): the new active run's page opens afterwards.
  async function restartProtocol(id, opts = {}, openAfter = false) {
    if (restartingRef.current) return;
    restartingRef.current = true;
    try {
    if (await isOverFreeLimit(getProtocolById(id))) { promptUpgrade(); return; }
    // All or nothing (lib/protocolEnd restartAsNew): a failed write changes nothing and says so.
    let newId = null;
    try { newId = restartEndedProtocol(id, opts); } catch (err) {
      setScreenSheet(errorSheet(t, 'save', friendlyError(err, t, 'error_save_failed'))); // DV-233
      return;
    }
    const restarted = newId ? getProtocolById(newId) : null;
    if (restarted) afterProtocolChange({ saved: restarted }).catch(() => {});
    notifyDataChanged('protocol');
    requestSync();
    await fetchProtocols();
    if (openAfter && newId != null) openProtocolById(newId);
    } finally { restartingRef.current = false; }
  }

  async function restoreProtocol(id) {
    // A protocol ended before it was deleted goes back to Ended: no vial, no reminders (A-83).
    // A-89: one deleted before today, or restored at the free limit, also goes to Ended (Restart
    // makes it active and asks for Premium) — never more active protocols than the plan allows.
    const allowActive = !(await isOverFreeLimit(getProtocolById(id)));
    const outcome = restoreProtocolDB(id, { allowActive });
    if (outcome == null) { fetchProtocols(); return; } // already restored (a second tap): nothing to do
    if (outcome === 'ended') {
      fetchProtocols();
      requestSync();
      return;
    }
    const newestVial = getNewestVialForProtocol(id);
    // DV-022 (DL-20): an empty vial is never put back in use by a Restore.
    if (newestVial && vialToReopen(newestVial, getProtocolById(id))) updateVial(newestVial.id, { active: 1 });
    const restored = getProtocolById(id);
    if (restored) afterProtocolChange({ saved: restored }).catch(() => {});
    fetchProtocols();
    notifyDataChanged('protocol'); // Today shows it again at once
    requestSync();
  }

  // Permanently remove a soft-deleted protocol before the 7-day auto-purge.
  // Irreversible, so it always goes through a confirm (main's "Delete permanently?").
  function confirmPermanentDelete(p) {
    confirmPurge([p.id]);
  }

  // Delete forever, one or several (founder 2026-10-03): the protocol, its dose history and vials
  // everywhere (synced tombstones, lib/protocolEnd purgeProtocol) and its reminders.
  function confirmPurge(ids) {
    if (!ids || !ids.length) return;
    const k = T.confirmKeys(ids.length);
    setScreenSheet({
      icon: 'warning',
      title: t(k.title).replace('{n}', String(ids.length)),
      body: t(k.body),
      buttons: [
        { label: t('cancel'), kind: 'secondary' },
        {
          label: t('settings_delete_forever'), kind: 'danger',
          onPress: () => {
            T.forEachSelected(ids, (id) => {
              permanentlyDeleteProtocol(id);
              cancelDoseReminder(id).catch(() => {});
              dismissDeliveredDoseReminders(id).catch(() => {});
            });
            afterProtocolChange().catch(() => {});
            setTrashSel(null);
            fetchProtocols();
            notifyDataChanged('protocol');
            requestSync();
          },
        },
      ],
    });
  }

  // Restore several = the existing restore per item (an ended one goes back to Ended).
  async function restoreSelected(ids) {
    setTrashSel(null);
    for (const id of [...new Set(ids)]) await restoreProtocol(id); // one by one: the limit counts each
  }

  // Display name follows the user's language via the canonical compound key.
  function protocolName(p) {
    return p.compound_id ? t(p.compound_id) : (p.name || '');
  }

  function sortedProtocols() {
    const arr = [...protocols];
    if (sortBy === 'az') return arr.sort((a, b) => protocolName(a).localeCompare(protocolName(b)));
    if (sortBy === 'added') return arr.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
    // By the full next-dose moment, date and time, as Today orders its list (m12).
    if (sortBy === 'due') return dueNextOrder(arr, todayLogs, new Date());
    if (sortBy === 'vial') return arr.sort((a, b) => {
      // Oldest mixed vial first (closest to the 30-day mark); no vial → end.
      const va = vialsByProtocol[a.id], vb = vialsByProtocol[b.id];
      const ta = va?.mixed_on ? new Date(va.mixed_on).getTime() : Infinity;
      const tb = vb?.mixed_on ? new Date(vb.mixed_on).getTime() : Infinity;
      return ta - tb;
    });
    return arr;
  }

  // The whole add / edit form as plain data (lib/protocolForm): what the steps hold now.
  function currentForm() {
    return {
      name, compoundId, type, color, amount, unit, water, diluentChoice, diluentOther,
      dose, doseUnit, syringeSize, concentration, concentrationUnit,
      intervalDays, customIntervalOpen, customIntervalText, dosesPerDay, startDate, reminderTimes,
      goals, notes, note, composition,
      servingStrength, servingStrengthUnit, servingUnits, containerUnits, divisible,
      vialValidDays, vialMl, vialExpMonth, vialExpYear,
    };
  }
  function applyForm(f) {
    setName(f.name); setCompoundId(f.compoundId); setType(f.type); setColor(f.color);
    setAmount(f.amount); setUnit(f.unit); setWater(f.water); setDiluentChoice(f.diluentChoice); setDiluentOther(f.diluentOther);
    setDose(f.dose); setDoseUnit(f.doseUnit); setSyringeSize(f.syringeSize);
    setConcentration(f.concentration); setConcentrationUnit(f.concentrationUnit);
    setIntervalDays(f.intervalDays); setCustomIntervalOpen(f.customIntervalOpen); setCustomIntervalText(f.customIntervalText);
    setDosesPerDay(f.dosesPerDay); setStartDate(f.startDate); setReminderTimes(f.reminderTimes);
    setGoals(f.goals);
    goalsForRef.current = purposeProductKey({ type: f.type, compoundId: f.compoundId, name: f.name });
    setNotes(f.notes); setNote(f.note); setComposition(f.composition);
    setServingStrength(f.servingStrength); setServingStrengthUnit(f.servingStrengthUnit); setServingUnits(f.servingUnits);
    setContainerUnits(f.containerUnits); setDivisible(f.divisible);
    setVialValidDays(f.vialValidDays); setVialMl(f.vialMl); setVialExpMonth(f.vialExpMonth); setVialExpYear(f.vialExpYear);
  }

  // A new protocol: the first dose is Today (founder decision 2, 2026-10-02).
  function resetForm() {
    applyForm(newProtocolForm(new Date(), protocols.map((p) => displayColor(p.color))));
    editStartRef.current = null;
    setStep(1); setIuInput(''); setIuOpen(false); setShowStartPicker(false);
    compositionForRef.current = null;
    setVialMonth(new Date().getMonth()); setVialDay(String(new Date().getDate()));
    setSkipVial(false);
    setVialScanning(false); setVialScanned(false);
    setEditingId(null); setSearchQuery(''); setShowSuggestions(false);
    touchedRef.current = new Set(); setVisitedStep(1);
    setAssistant(null); setExplainerOpen(false); setSyrPickerOpen(false);
    setInsulinNo(null); // a new protocol is a new question: an earlier "Não" does not carry over
  }

  function getCompoundKeys() {
    if (type === 'recon') return LYOPHILIZED_KEYS;
    if (type === 'rtu') return RTU_KEYS;
    if (type === 'oral') return ORAL_KEYS;
    return [];
  }

  // Returns [{ key, label }] matching the search (alias-aware). An exact,
  // already-selected match is hidden so the list doesn't echo the selection.
  function getFilteredSuggestions() {
    return getCompoundKeys()
      .map(key => ({ key, label: t(key) }))
      .filter(({ key, label }) => matchesQuery(searchQuery, key, label));
  }

  // Whether the current query already equals a listed compound's name (so we
  // don't offer "add" for something that exists).
  function queryMatchesExisting() {
    const q = (searchQuery || '').trim().toLowerCase();
    if (!q) return true;
    return getCompoundKeys().some(key => t(key).toLowerCase() === q);
  }

  // Pick a canonical compound from the list — stores the key + display name.
  function selectCompound({ key, label }) {
    // An edit never starts the create path (it made a second protocol, 2026-12-19): the pick only renames.
    // DI-10: a new catalog insulin always takes the insulin path (no vial, concentration, syringe or dose step).
    if (!editingId && isCatalogInsulinId(key)) { openInsulinFlow(startFromName({ compoundId: key }, { catalogInsulinForName })); return; }
    setName(label);
    // A different blend has a different recipe: don't carry the old one over.
    if (compositionForRef.current && key !== compositionForRef.current) setComposition('');
    compositionForRef.current = key;
    setCompoundId(key);
    setSearchQuery(label);
    // The list stays open with the chosen one checked (prototype suggestions(), part 14).
    Analytics.compoundSearched(label, type);
  }

  // Escape hatch: record the user's own typed name as a custom (unverified)
  // compound so a missing entry never blocks creating a protocol.
  function addCustomCompound(typed) {
    const custom = (typeof typed === 'string' ? typed : (searchQuery || '')).trim();
    if (!custom) return;
    // DI-10: a typed catalog insulin ("Lantus", "NovoLog") goes to the insulin path, never asking.
    if (!editingId && catalogInsulinForName(custom)) { openInsulinFlow(startFromName({ name: custom }, { catalogInsulinForName })); return; }
    setName(custom);
    setCompoundId(null);
    setShowSuggestions(false);
    Analytics.compoundSearched(custom, type);
  }

  // PQ-5..PQ-8 (docs/specs/purpose-question.md): the goal tiles in tap-saving order — her own past
  // choices for this product (ended protocols too), the product's usual goals, then A-Z; a night
  // dose lifts the sleep goal. The protocol being edited is not its own history.
  function purposeFor({ type: ty, compoundId: cid, name: nm, times }) {
    return purposeOrder({ type: ty, compoundId: cid, name: nm, protocols: [...protocols, ...endedProtocols], excludeId: editingId, times, label: t, language });
  }
  const toggleGoal = (gKey) => {
    goalsForRef.current = purposeProductKey({ type, compoundId, name });
    setGoals(prev => prev.includes(gKey) ? prev.filter(g => g !== gKey) : [...prev, gKey]);
  };
  // Council 2026-11-20 (item 15): the goals belong to the product they were chosen for — another
  // product chosen clears them (Sleep for Melatonina never carries over to Vitamina C).
  useEffect(() => {
    const key = purposeProductKey({ type, compoundId, name });
    const kept = goalsAfterProductChange(goals, goalsForRef.current, key);
    if (kept === null) { setGoals([]); goalsForRef.current = null; }
  }, [type, compoundId, name]); // eslint-disable-line react-hooks/exhaustive-deps

  // Edit: the form starts as the stored row (lib/protocolForm formFromProtocol, the same
  // mapping as before) and Save writes only what the user changes (founder decision 2,
  // 2026-10-02): no preselected first dose, no rewritten field, no vial nobody touched.
  function openEdit(p, goToStep, focusField) {
    // A-115 "A": a link that names a field lands on it (focusContainerField); any other Edit clears it.
    pendingFocusRef.current = focusField ? { field: focusField, id: p.id } : null;
    const f = formFromProtocol(p, vialsByProtocol[p.id], new Date(), language);
    applyForm(f);
    editStartRef.current = f;
    setEditingId(p.id);
    setSearchQuery(p.compound_id ? t(p.compound_id) : (p.name || ''));
    setShowSuggestions(true); // Edit shows the list with the saved compound checked (part 14)
    setIuInput(''); setIuOpen(false);
    compositionForRef.current = p.compound_id || null;
    setSkipVial(true); setStep(goToStep || 1); setShowModal(true);
  }

  // A-115 "A" (founder 2026-10-16): Today's "+ Add bottle size" opened this sheet at the dose step.
  // Once the bottle size field lays out (its y in the form's scroll content), scroll it to the top and
  // focus it; scroll again when the keyboard is up, so the shrunken form never hides the field.
  function focusContainerField(e) {
    if (!takeEditFocus(pendingFocusRef.current, 'container', editingId)) return;
    pendingFocusRef.current = null;
    const y = Math.max(0, e.nativeEvent.layout.y - 12);
    const scrollToField = () => { if (modalScrollRef.current) modalScrollRef.current.scrollTo({ y, animated: true }); };
    setTimeout(() => {
      scrollToField();
      let sub = Keyboard.addListener('keyboardDidShow', () => { if (sub) { sub.remove(); sub = null; } scrollToField(); });
      setTimeout(() => { if (sub) { sub.remove(); sub = null; } }, 2000);
      if (containerInputRef.current) containerInputRef.current.focus();
    }, 350); // after the sheet's slide-in, so the scroll and the keyboard land on a settled form
  }

  // Resolve month+day to a real date. Clamps impossible days (Feb 31),
  // and treats dates more than ~2 months ahead as last year's — tapping
  // "Dec 31" in January means the recent one, not 11 months from now.
  function toSupabaseDateFromMD(monthIdx, dayStr) {
    const year = new Date().getFullYear();
    const lastDay = new Date(year, monthIdx + 1, 0).getDate();
    const day = Math.min(parseInt(dayStr) || 1, lastDay);
    let y = year;
    const candidate = new Date(y, monthIdx, day);
    const horizon = new Date();
    horizon.setDate(horizon.getDate() + 60);
    if (candidate > horizon) y -= 1;
    return `${y}-${String(monthIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  function adjustWater(dir) {
    touch('water');
    const current = parseDecimal(water, language) || 0;
    const next = Math.max(0.5, Math.round((current + dir * 0.5) * 10) / 10);
    setWater(inputNumber(next, language));
  }

  // ── Vial-label scan → prefill the calculator (AI, review-before-save) ──
  // A photo of the vial label is sent to the extract edge function (kind:'vial').
  // The model only transcribes what is printed; the app resolves the compound
  // name deterministically and fills the fields as DRAFTS the user must review —
  // it never auto-saves. A shared 3-scans/month budget is enforced server-side.
  const MAX_SCAN_BYTES = 10 * 1024 * 1024;
  const UNIT_SET = ['mg', 'mcg', 'IU'];

  // Map a printed compound name to a canonical compound id, deterministically
  // (compounds.js), failing closed to null so the LLM never picks the id that
  // keys the dose math. `hint` biases the search toward powder (recon) vs oil (rtu).
  function resolveScannedCompound(printed, hint) {
    const name = String(printed || '').trim();
    if (!name) return null;
    const norm = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
    const q = norm(name);
    const lists = hint === 'solution' ? [RTU_KEYS, LYOPHILIZED_KEYS] : [LYOPHILIZED_KEYS, RTU_KEYS];
    // Pass 1: exact label / id-suffix match, preferred list first.
    for (const list of lists) {
      const exact = list.filter((id) => norm(t(id)) === q || norm(id).endsWith(q));
      if (exact.length === 1) return exact[0];
      if (exact.length > 1) return null; // ambiguous → let the user choose
    }
    // Pass 2: alias / substring match (matchesQuery), preferred list first.
    for (const list of lists) {
      const hits = list.filter((id) => matchesQuery(name, id, t(id)));
      if (hits.length === 1) return hits[0];
      if (hits.length > 1) return null;
    }
    return null;
  }

  function mapAmountUnit(u) {
    const s = String(u || '').trim();
    return UNIT_SET.find((x) => x.toLowerCase() === s.toLowerCase()) || null;
  }
  function mapConcUnit(u) {
    // Server returns e.g. "mg/mL". Only accept a per-MILLILITRE strength — the
    // calculator's concentration is mg (or mcg/IU) per ml. A per-vial form like
    // "mg/5mL", or a missing/odd denominator, is ambiguous → return null so we
    // leave the field for the user rather than seed a wrong concentration.
    const [mass, denom] = String(u || '').split('/');
    if (denom == null || !/^\s*m?l\s*$/i.test(denom)) return null;
    return mapAmountUnit(mass);
  }

  // Apply an extracted vial payload to the wizard fields as review drafts.
  function applyVialScan(v) {
    if (!v) return;
    const form = v.form === 'solution' ? 'solution' : v.form === 'powder' ? 'powder' : null;
    // The label decides the type: a solution/oil is ready-to-use (rtu); a powder
    // is reconstituted. Only flip when the label is unambiguous.
    let nextType = type;
    if (form === 'solution') nextType = 'rtu';
    else if (form === 'powder') nextType = 'recon';
    if (nextType !== type) setType(nextType);

    // Compound identity — deterministic; set only when we resolve exactly one and
    // the user has not already chosen one. Otherwise seed the name for the picker.
    if (!compoundId) {
      const id = resolveScannedCompound(v.compound_name, form);
      if (id) { setCompoundId(id); setName(t(id)); }
      else if (v.compound_name) setName(String(v.compound_name).slice(0, 60));
    }

    if (nextType === 'rtu') {
      // Prefill concentration ONLY when the value is present AND the unit is a
      // clean per-ml strength; otherwise leave it for the user (never seed a
      // wrong-but-plausible concentration that would drive every draw).
      const cu = mapConcUnit(v.concentration_unit);
      if (v.concentration != null && cu) {
        setConcentration(inputNumber(v.concentration, language));
        setConcentrationUnit(cu);
      }
      if (v.volume_ml != null) setVialMl(inputNumber(v.volume_ml, language));
    } else if (v.amount != null) {
      setAmount(inputNumber(v.amount, language));
      const au = mapAmountUnit(v.amount_unit);
      if (au) setUnit(au);
    }
    setVialScanned(true);
  }

  // A notice inside the add/edit sheet (DoseTrace sheet, one button). Shown a beat
  // later when it follows the camera / photo library, which is still closing.
  function wizNotice(title, body, delayed) {
    const cfg = { icon: 'warning', title, body, buttons: [{ label: t('ok'), kind: 'primary' }] };
    if (delayed) setTimeout(() => setWizSheet(cfg), 450);
    else setWizSheet(cfg);
  }
  // Not signed in / Couldn't save (part 21): the DoseTrace sheet with the app's warning
  // triangle (Q15), never the grey iOS alert. DV-233: the title says what happened.
  function wizError(kind, body) {
    setWizSheet(errorSheet(t, kind, body));
  }

  async function handleVialScanPress() {
    // Consent gate: the label photo goes to a third-party AI processor —
    // Apple 5.1.1(i)/5.1.2(i) requires explicit permission before sending. Asked in the
    // DoseTrace sheet (part 21); the same shared consent key as every AI feature. The policy
    // link opens the page and keeps the flow cancelled (as before): the user taps Scan again.
    if (!(await hasAIConsent())) {
      setWizSheet({
        icon: 'ai_spark',
        title: t('ai_consent_title'),
        body: t('ai_consent_body'),
        link: { label: t('ai_consent_privacy'), onPress: () => Linking.openURL(AI_PRIVACY_URL).catch(() => {}) },
        buttons: [
          { label: t('cancel'), kind: 'secondary' },
          { label: t('ai_consent_agree'), kind: 'primary', onPress: async () => { await grantAIConsent(); openScanChoice(); } },
        ],
      });
      return;
    }
    openScanChoice();
  }

  // Photo choice as a bottom sheet (approved 2026-09-29); the camera / library
  // opens only after the sheet is gone.
  function openScanChoice() {
    setScanChoice({
      title: t('vial_scan_choose_sub'),
      options: [
        { label: t('blood_source_camera'), onPress: () => pickVialAndExtract(true) },
        { label: t('blood_source_photo'), onPress: () => pickVialAndExtract(false) },
      ],
      cancelLabel: t('cancel'),
    });
  }

  // The form: a read label is applied as review drafts (as before).
  async function pickVialAndExtract(fromCamera) {
    const r = await extractVialLabel(fromCamera);
    if (!r) return;
    if (r.vial) { applyVialScan(r.vial); return; }
    wizNotice(r.error.title, r.error.body, true);
  }

  // The extraction itself (same consent, same shared monthly quota, same edge function):
  // resolves { vial } | { error: { title, body }, quota } | null (cancelled). Never throws.
  async function extractVialLabel(fromCamera) {
    const fail = (title, body, extra) => ({ error: { title, body }, ...(extra || {}) });
    // DV-233: the titles say what happened (lib/errorSheet). A vial label has no PDF route, so the
    // old-version line offers typing the values instead.
    if (!hasNativeModule('ExponentImagePicker')) return fail(errorTitle(t, 'version'), t('vial_scan_needs_build'));
    const ImagePicker = require('expo-image-picker');
    try {
      if (fromCamera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) return fail(errorTitle(t, 'camera'), t('blood_camera_denied'));
      }
      const opts = { mediaTypes: ['images'], quality: 0.6, base64: true };
      const result = fromCamera
        ? await ImagePicker.launchCameraAsync(opts)
        : await ImagePicker.launchImageLibraryAsync(opts);
      if (result.canceled) return null;
      const asset = result.assets[0];
      // Vial-photo errors reuse "Couldn't read that label" (approved 2026-09-29).
      if (!asset?.base64) return fail(t('vial_scan_error'), t('vial_scan_error_sub'));
      if (asset.base64.length > MAX_SCAN_BYTES * 1.4) return fail(errorTitle(t, 'photoBig'), t('scan_photo_too_large'));
      const mediaType = imageMediaType(asset.base64, asset); // A-205: the bytes decide
      setVialScanning(true);
      const fnInvoke = (name, o) => supabase.functions.invoke(name, o);
      // The shared AI wait (lib/aiWait, 60 s; S25 2026-11-07: "Lendo o rótulo…" spun 3 minutes):
      // no answer in time → the existing "Scan service unavailable" message, and the button again.
      const { data, error } = await invokeAI(fnInvoke, 'extract-bloodwork', { kind: 'vial', lang: language, image_base64: asset.base64, media_type: mediaType }, { ms: AI_WAIT_MS });
      setVialScanning(false);
      if (error) {
        const { status, code } = error;
        const errBody = error.body;
        if (code === 'quota_exceeded' || status === 429) {
          return fail(t('vial_scan_quota_title'), fillQuotaMessage(t('vial_scan_quota_sub'), quotaLimitFrom(errBody)), { quota: true });
        }
        const serviceDown = ['provider_error', 'not_configured', 'internal_error', 'timeout'].includes(code)
          || (code == null && [500, 502, 503].includes(status));
        return fail(
          serviceDown ? t('blood_error_service') : t('vial_scan_error'),
          serviceDown ? t('vial_scan_error_service_sub') : t('vial_scan_error_sub'),
        );
      }
      const v = data?.vial;
      if (!v || (v.compound_name == null && v.amount == null && v.concentration == null)) {
        return fail(t('vial_scan_error'), t('vial_scan_none'));
      }
      return { vial: v };
    } catch (err) {
      setVialScanning(false);
      return fail(t('vial_scan_error'), t('vial_scan_error_sub'));
    }
  }

  // ── The AI protocol assistant: four ways in, one window (AP-1) ──
  // The manual form stays the default and works without it (AP-0). The shared AI consent is
  // asked first in the DoseTrace sheet (AP-15); declining leaves the form as it is.
  async function openAssistant(door) {
    Keyboard.dismiss();
    if (!(await hasAIConsent())) {
      setWizSheet({
        icon: 'ai_spark',
        title: t('ai_consent_title'),
        body: t('ai_consent_body'),
        link: { label: t('ai_consent_privacy'), onPress: () => Linking.openURL(AI_PRIVACY_URL).catch(() => {}) },
        buttons: [
          { label: t('cancel'), kind: 'secondary' },
          { label: t('ai_consent_agree'), kind: 'primary', onPress: async () => { await grantAIConsent(); setAssistant({ door }); } },
        ],
      });
      return;
    }
    setAssistant({ door });
  }

  // Council regulatory review (1.3.1): the consent can be withdrawn (Settings › AI use) while the
  // assistant is open, so it is checked again before EVERY send to the AI, as the food chat does.
  // Withdrawn → the same consent sheet; true only after an explicit Agree (the policy link, Cancel
  // and a tap outside send nothing).
  function assistantConsent() {
    return new Promise((resolve) => {
      hasAIConsent().then((granted) => {
        if (granted) { resolve(true); return; }
        setWizSheet({
          icon: 'ai_spark',
          title: t('ai_consent_title'),
          body: t('ai_consent_body'),
          link: { label: t('ai_consent_privacy'), onPress: () => { Linking.openURL(AI_PRIVACY_URL).catch(() => {}); resolve(false); } },
          buttons: [
            { label: t('cancel'), kind: 'secondary', onPress: () => resolve(false) },
            { label: t('ai_consent_agree'), kind: 'primary', onPress: async () => { await grantAIConsent(); resolve(true); } },
          ],
          onDismiss: () => resolve(false),
        });
      }, () => resolve(false));
    });
  }

  // A split in the explainer (AP-12): the dose becomes the user's weekly number divided by the
  // count they tapped, and the spacing is asked right away with the AP-26 options — a split
  // never leaves the schedule as it was (regulatory review 2026-10-03 B3).
  function chooseSplit(each, n) {
    setDose(inputNumber(each, language));
    setExplainerOpen(false);
    touch('schedule');
    if (7 % n === 0) { const k = 7 / n; handleIntervalChange(k); setCustomIntervalOpen(k !== 1); setCustomIntervalText(k !== 1 ? String(k) : ''); return; }
    const pick = (k) => { handleIntervalChange(k); setCustomIntervalOpen(k !== 1); setCustomIntervalText(k !== 1 ? String(k) : ''); };
    const buttons = spacingOptions({ period: 'week', count: n }).map((o) => ({ label: renderText(t, o.key, o.params), kind: 'secondary', onPress: () => pick(o.interval) }));
    buttons.push({ label: t('ap_opt_other_spacing'), kind: 'secondary', onPress: () => setStep(4) });
    setTimeout(() => setWizSheet({ title: t('ap_q_spacing_week').replace('{n}', String(n)), buttons }), 450);
  }

  // The compound lists the assistant matches a name against (AP-6).
  function assistantCatalog() {
    const list = (keys) => keys.map((key) => ({ key, label: t(key) }));
    return { recon: list(LYOPHILIZED_KEYS), rtu: list(RTU_KEYS), oral: list(ORAL_KEYS) };
  }

  // The vial's mixing date as the form holds it, by the one rule for every typed mix date (Edit
  // vial, lib/vialEdit editMixDate): null while it is in the future or impossible.
  function formMixedOn() {
    return editMixDate(vialMonth, vialDay, new Date()).date || null;
  }

  // The assistant ended. save: the same Save as the form (AP-17, AP-26 Done); fill: the form
  // filled in, on its last step to check and save (AP-9); handback: back to the form with every
  // answer kept, on the step of the first thing still missing (AP-0, AP-16).
  // DI-9 / DI-10: an insulin (a catalog name, or Sim to "É uma insulina?") leaves for the insulin diary: no form
  // fill, no vial, syringe or dose step.
  function finishAssistantInsulin(result) {
    setAssistant(null);
    openInsulinFlow(startFromName({ compoundId: (result && result.compoundId) || null, name: (result && result.name) || '' }, { catalogInsulinForName }));
  }
  function finishAssistant(kind, result) {
    setAssistant(null);
    if (!result) return;
    const f = result.form;
    applyForm(f);
    setSearchQuery(f.name || '');
    setShowSuggestions(false);
    compositionForRef.current = f.compoundId || null;
    // Only what the user answered in the assistant now counts as set by hand (AP-10).
    for (const k of Object.keys(result.set || {})) if (result.set[k]) touch(k);
    if (result.notMixed) setSkipVial(true);
    if (result.mixedOn) {
      const d = new Date(result.mixedOn + 'T12:00:00');
      if (!isNaN(d.getTime())) { setVialMonth(d.getMonth()); setVialDay(String(d.getDate())); setSkipVial(false); touch('mixed'); }
    }
    if (kind === 'save') { setPendingSave(true); return; }
    if (kind === 'fill') { setStep(editingId ? 4 : f.type === 'recon' ? 5 : 4); return; }
    setStep(Math.max(1, Math.min(stepForHandback(f), editingId ? 4 : f.type === 'recon' ? 5 : 4)));
  }

  // Done (AP-26): one tap creates the protocol through the form's own Save, once the filled
  // values are on screen (the same checks, vial, reminders and backfill offer as by hand).
  useEffect(() => {
    if (!pendingSave) return;
    setPendingSave(false);
    saveProtocol();
  }, [pendingSave]); // eslint-disable-line react-hooks/exhaustive-deps

  // Calculate draw volume from the current wizard inputs (pure module).
  // A-136 (6): each type reads the dose against its own strength (oral: the serving strength).
  const unitCheck = doseUnitCheck({
    type, unit, concentrationUnit, doseUnit, dose,
    servingStrength, servingStrengthUnit, servingUnits, form: notes, language,
  });
  const wizardDraw = computeDraw({
    type, amount, water, dose, doseUnit, unit,
    concentration, concentrationUnit, syringeSize,
    language, // typed in the app language ("1,25", "1.250")
  });
  const drawML = wizardDraw.drawML;
  const drawUnits = wizardDraw.drawUnits;
  const drawValid = wizardDraw.valid;
  const unitMismatch = !unitCheck.ok;
  // A recon draw that overflows the chosen syringe is almost always a data-entry
  // slip (wrong water volume, dose, or syringe). Flag it and block saving.
  const drawExceedsSyringe = type === 'recon' && wizardDraw.exceedsSyringe;
  // Ready to use: over the chosen syringe is shown (red syringe, the warning, the explainer and
  // the AI help, AP-12 / AP-21) but, as before, it does not block saving.
  const drawOver = type !== 'oral' && wizardDraw.exceedsSyringe;
  // The dose step can't be left until the entered values produce a drawable dose.
  const doseStepBlocked = unitMismatch || drawExceedsSyringe;
  const drawExceedsMsg = drawUnits ? exceedsMessage(t, wizardDraw, syringeSize, language)
    : t('protocols_draw_exceeds_warning').replace('{units}', '?').replace('{size}', String(syringeSize));
  const drawLive = drawReading(wizardDraw, syringeSize); // ml on a 2 / 3 / 5 ml syringe (AP-21)
  const fitModel = drawOver ? explainerModel(currentForm(), language) : null;

  // Resolve the diluent selection to a stored value: token for a preset choice,
  // the trimmed free text for 'other', or null if the user left it blank.
  const resolvedDiluent = type === 'recon'
    ? (diluentChoice === 'other' ? (diluentOther.trim() || null) : (diluentChoice || null))
    : null;

  const doseMissingNow = doseMissingFor(dose, language, editedProtocol(editingId, protocols, endedProtocols));
  function showMissingDose() {
    setWizSheet({ title: t('protocols_missing_dose'), body: t('protocols_missing_dose_msg'), buttons: [{ label: t('ok'), kind: 'primary' }] });
  }
  function showMissingName() {
    setWizSheet({ title: t('protocols_missing_name'), body: t('protocols_missing_name_msg'), buttons: [{ label: t('ok'), kind: 'primary' }] });
  }

  // The question's content (DoseFixSheet): the doses since the current value began, newest first, and a
  // summary of what each answer changes — doses, dates and the vial left (DL-15) — before saving.
  // A dose's local time in the user's format (council 2026-10-27: two doses a day need their times).
  const timeOfIso = (iso) => { const d = new Date(iso); return formatTime(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, language, timeFormat); };
  function doseQuestion(old, newDose, newUnit, ctx, patch, allLogs = []) {
    const show = (d, u) => `${decimalText(d, language)}\u00A0${unitText(u || 'mg', language)}`;
    const vial = vialsByProtocol[editingId] && vialsByProtocol[editingId].active !== 0 ? vialsByProtocol[editingId] : null;
    const mass = vialMass({ ...old, ...patch }, vial, language);
    const affected = (mode, fromId) => {
      if (mode === 'now') return [];
      const idx = mode === 'from' ? ctx.rows.findIndex((r) => r.id === fromId) : ctx.rows.length - 1;
      return ctx.rows.filter((r, i) => r.atOld && i <= idx);
    };
    return {
      name: protocolDisplayName(old, t), oldDose: show(old.dose, old.dose_unit), newDose: show(newDose, newUnit),
      atOld: ctx.atOld, estimated: ctx.estimated,
      rows: ctx.rows.map((r) => ({ id: r.id, atOld: r.atOld, date: `${formatDate(r.logged_at, language, 'dayMonth')} ${timeOfIso(r.logged_at)}`,
        amount: show(r.dose_amount != null ? r.dose_amount : old.dose, r.dose_amount != null ? r.dose_unit : old.dose_unit) })),
      summary: (mode, fromId) => {
        const hit = affected(mode, fromId);
        const fromVial = vial ? hit.filter((r) => !vial.created_at || tsMs(r.logged_at) >= tsMs(vial.created_at)).length : 0;
        // Review 2026-10-27 #3: the same taken doses the save counts (the corrected ones at the new dose).
        const total = vial ? vialTotalAfterDoseEdit({ total: vial.total_doses, taken: vial.doses_taken || 0, ...mass, oldDose: old.dose, oldUnit: old.dose_unit, newDose, newUnit, fixed: fromVial,
          used: previewUsedAmounts(allLogs, vial, editingId, hit.map((r) => r.id), newDose, newUnit) }) : null;
        return { n: hit.length, from: hit.length ? formatDate(hit[hit.length - 1].logged_at, language, 'dayMonth') : '', to: hit.length ? formatDate(hit[0].logged_at, language, 'dayMonth') : '',
          vialLeft: total != null ? Math.max(0, total - (vial.doses_taken || 0)) : null };
      },
    };
  }

  // arg: { mode, fromId } — the answer to "Desde quando você usa…?" (DoseFixSheet, option A); anything else
  // (a press event) = not asked yet.
  async function saveProtocol(arg) {
    const doseChoice = arg && typeof arg === 'object' && ['now', 'start', 'from'].includes(arg.mode) ? arg : null;
    if (!name) {
      showMissingName();
      return;
    }
    // No dose, no protocol: the curve, the reminders and the draw all need it.
    if (doseMissingNow) {
      setStep(3);
      showMissingDose();
      return;
    }
    // Guard: never persist a protocol whose dose can't be drawn correctly.
    if (doseStepBlocked) {
      setStep(3);
      showCheckValues();
      return;
    }
    // The first vial's mix date (step 5, create only), by the Edit vial rule (lib/vialEdit
    // editMixDate, AD-80 EV-3): a day after today or an impossible day (Feb 31) is refused here,
    // back on the vial step, before anything is written — never moved a year back or clamped.
    const mix = !editingId && type === 'recon' && !skipVial ? editMixDate(vialMonth, vialDay, new Date()) : null;
    if (mix && mix.error) {
      setStep(5);
      setWizSheet({ icon: 'warning', ...mixDateError(mix.error, t), buttons: [{ label: t('ok'), kind: 'primary' }] });
      return;
    }
    // Every dose has the person's own time (founder 2026-11-04): a time the assistant could not
    // get is handed over empty ("—" on the time step) and asked here, never filled with the clock.
    if (reminderTimes.some((rt) => !isClockTime(rt))) { // 00–23 : 00–59 only (N1)
      setStep(4);
      setWizSheet({ icon: 'warning', title: t('protocols_time_missing_title'), body: t('protocols_time_missing_body'), buttons: [{ label: t('ok'), kind: 'primary' }] });
      return;
    }
    setSaving(true);
    // Never persist an invalid start_date (a bad picker value must not reach the
    // cloud as e.g. 1969). Clamp to a valid YYYY-MM-DD, falling back to today.
    const safeStart = /^\d{4}-\d{2}-\d{2}$/.test(startDate) ? startDate : todayISO();
    try {
    const user = await getCachedUser();
    if (!user) { setSaving(false); wizError('session', t('protocols_not_signed_in')); return; }

    if (editingId) {
      // Only what the user changed is written (founder decision 2, 2026-10-02): the form
      // as opened and the form now go through the same builder; equal fields are left alone.
      const patch = editStartRef.current ? editPatch(editStartRef.current, currentForm(), frequencyLabel, language) : {};
      // Did the timing actually move? Only then should we clear already-delivered
      // banners (a rename or color change must NOT drop a still-pending reminder).
      const scheduleChanged = ['reminder_time', 'doses_per_day', 'interval_days', 'start_date'].some(k => k in patch);
      // A-121 SG-14 / DL-111: a start date after the saved end date is never saved silently.
      const stored = patch.start_date ? getProtocolById(editingId) : null;
      const clash = stored ? startAfterEnd(stored, patch.start_date) : null;
      if (clash) { setSaving(false); showStartAfterEnd(stored, patch.start_date, clash.endKey); return; }
      const startBefore = stored; // A-90 / DL-86: the start as it was, for the question after the save
      // Founder 2026-10-27, option A: a new dose (not the same quantity in another unit) on a protocol with
      // doses marked at the old value, or an estimated past, asks "Desde quando você usa {new}?" — never deduced.
      const doseEdited = 'dose' in patch || 'dose_unit' in patch;
      const stored0 = getProtocolById(editingId) || {};
      // DV-015: a dose edit or (reconstituted) a new vial content recounts the active vial.
      const recount = vialRecountNeeded(patch, stored0.type);
      const before = (doseEdited || recount) && stored0.id != null ? stored0 : null;
      const newDoseV = before && 'dose' in patch ? patch.dose : before && before.dose;
      const newUnitV = before && 'dose_unit' in patch ? patch.dose_unit : before && before.dose_unit;
      const realChange = !!before && !sameMass(before.dose, before.dose_unit, newDoseV, newUnitV);
      const ctx = realChange ? doseEditContext(editingId) : null;
      if (realChange && !doseChoice && (ctx.atOld > 0 || ctx.estimated)) {
        setSaving(false);
        setDoseAsk(doseQuestion(before, newDoseV, newUnitV, ctx, patch, getAllLogs(user.id) || []));
        return;
      }
      // DL-15: no question and nothing marked, no estimated past = a typo nothing used (the vial at the new dose).
      const doseTypo = realChange && !doseChoice && ctx.rows.length === 0 && !ctx.estimated;
      const fromAt = doseChoice && doseChoice.mode === 'from' ? ((ctx.rows.find((r) => r.id === doseChoice.fromId) || {}).logged_at || null) : null;
      // Council 2026-10-27: the protocol, its corrected doses and the vial are written in ONE step.
      const written = withImmediateTransaction(() => {
        const w = Object.keys(patch).length ? updateProtocol(editingId, doseChoice ? { ...patch, __doseFix: { mode: doseChoice.mode, from: fromAt } } : patch) : null;

        // RTU vial: only the vial fields the edit changed; a vial is created only when the
        // user's change describes one and there is none yet.
        const vialPatch = editStartRef.current ? rtuVialPatch(editStartRef.current, currentForm(), language) : null;
        if (vialPatch) {
          const existing = vialsByProtocol[editingId];
          if (existing) updateVial(existing.id, vialPatch);
          // A-185: with the protocol's cloud id, or the vial would wait for it forever
          else insertVial({ user_id: user.id, protocol_id: editingId, protocol_remote_id: (getProtocolById(editingId) || {}).remote_id || null, doses_taken: 0, ...rtuVialFields(currentForm(), language) });
        }
        // DL-15 (DV-015 / DV-223): a new dose recomputes the active vial's capacity from the mass left —
        // the doses taken used the old dose, or the new one when it was a correction (AD-95).
        // Council 2026-10-27: the vial as it is NOW (after this save's own vial edit), never the copy read before.
        const vialBefore = recount && before ? vialsByProtocol[editingId] : null;
        const vialNow = vialBefore ? (getVialById(vialBefore.id) || vialBefore) : null;
        if (vialNow && vialNow.active !== 0) {
          const after = getProtocolById(editingId) || {};
          const vMass = vialMass(after, vialNow, language);
          const total = vialTotalAfterDoseEdit({
            // the doses left at the old dose: the total as it stood before this save's own recount
            total: vialBefore.total_doses, taken: vialNow.doses_taken || 0,
            ...vMass,
            oldDose: before.dose, oldUnit: before.dose_unit, newDose: after.dose, newUnit: after.dose_unit,
            // the corrected doses that came from this vial (marked since it was started)
            // the doses this vial really gave, at their own amounts (with its mass known)
            used: vialUsedAmounts(getAllLogs(user.id) || [], vialNow, editingId),
            fixed: doseTypo ? (vialNow.doses_taken || 0) : ((w && w.fixed) || []).filter((r) => !vialNow.created_at || tsMs(r.logged_at) >= tsMs(vialNow.created_at)).length,
          });
          if (total != null && total !== Number(vialNow.total_doses)) updateVial(vialNow.id, { total_doses: total });
        }
        // The reconstituted vial's water follows the protocol's water (it was left at the first value).
        const reconVial = 'water' in patch && stored0.type === 'recon' ? vialsByProtocol[editingId] : null;
        if (reconVial && reconVial.active !== 0 && Number(patch.water) > 0 && Number(patch.water) !== Number(reconVial.water_ml)) updateVial(reconVial.id, { water_ml: Number(patch.water) });
        return w;
      });
      setSaving(false);
      // Reschedule from the freshly-persisted row (real user_id/created_at) so
      // the reschedule uses the new time AND correctly skips slots already logged
      // today.
      const editedProtocol = getProtocolById(editingId);
      if (editedProtocol) afterProtocolChange({ saved: editedProtocol }).catch(() => {});
      // Only when the timing moved: clear any banner delivered under the old
      // schedule so it stops "asking" at the previous hour. A rename/color/dose
      // edit leaves a still-pending reminder untouched.
      if (scheduleChanged) dismissDeliveredDoseReminders(editingId).catch(() => {});
      // A-90 (1) / DL-86 (sweep 2026-10-31): a start moved EARLIER, before the day the protocol was added,
      // asks the past-doses question again for the curve — it never estimates a period nobody confirmed,
      // and an earlier "Não" can be corrected. Não: the curve starts on the day it was added (the logged
      // doses after it stay). Nothing is written to the Dose log.
      const eAsk = startBefore && editedProtocol
        ? editStartAsk({ before: startBefore, after: editedProtocol, nowMs: Date.now(), curveAsk: !!historyQuestion(editedProtocol, Date.now()) })
        : null;
      if (eAsk) {
        const doseText = `${decimalText(editedProtocol.dose, language)}\u00A0${unitText(editedProtocol.dose_unit, language)}`;
        const title = t(pluralKey('protocols_past_title', eAsk.n, language))
          .replace('{date}', formatDate(editedProtocol.start_date, language, 'dayMonthAuto')).replace('{n}', String(eAsk.n)).replace('{dose}', doseText);
        const many = eAsk.n > 1;
        // Added today: "Se não, ela começa hoje" (the create texts); added earlier: it starts on that day.
        const body = eAsk.createdDay === todayISO()
          ? t(many ? 'protocols_past_body_many' : 'protocols_past_body')
          : t(many ? 'protocols_past_body_edit_many' : 'protocols_past_body_edit').replace('{date}', formatDate(eAsk.createdDay, language, 'dayMonthAuto'));
        const answer = (kind) => () => {
          const w = editStartWrites(kind, eAsk, getProtocolById(editingId));
          if (!w) return;
          try { updateProtocol(editingId, w); } catch { /* best-effort */ }
          notifyDataChanged('protocol');
          requestSync();
        };
        const noBtn = { label: t('protocols_past_no'), kind: 'secondary', onPress: answer('no') };
        const yesBtn = { label: t(eAsk.n === 1 ? 'protocols_past_yes_one' : 'protocols_past_yes'), kind: 'primary', onPress: answer('yes') };
        const almostBtn = { label: t('protocols_past_almost'), kind: 'secondary', onPress: answer('almost') };
        setScreenSheet({ title, body, locked: true, buttons: many ? [yesBtn, almostBtn, noBtn] : [noBtn, yesBtn] });
      }
    } else {
      // Safety net: never persist beyond the free limit even if the wizard was
      // somehow opened over it (stale count, reopened modal). Checks the live
      // DB count, so the extra protocol is never created — the block happens
      // before insert, not after.
      // DI-8: every active insulin together counts as one protocol (lib/insulinDiary freeLimitBlocks).
      if (freeLimitBlocks({ protocols: getActiveProtocols(user.id) || [], adding: null, limit: freeProtocolLimit(user) }) && !(await hasPremium())) {
        setSaving(false);
        closeWizard();
        promptUpgrade();
        return;
      }
      // RTU has no dilution: the vial's total compound (concentration × bottle volume) is
      // stored in `amount` (lib/protocolForm protocolPayload) so the card shows "X mg vial".
      // OB-22: the one save of a new protocol (lib/protocolSave), shared with the protocol the
      // onboarding built before the account — the protocol, then its first vial.
      const { newId, newVialId } = insertNewProtocol({
        form: { ...currentForm(), type, amount, unit, water, dose, doseUnit },
        userId: user.id, language, frequencyLabel, startDate: safeStart, skipVial, mixedOn: mix ? mix.date : null,
      }, { insertProtocol, insertVial, protocolPayload, parseDecimal, dosesPerVial, rtuVialFields });
      setSaving(false);
      const protocolData = getProtocolById(newId);
      if (protocolData) afterProtocolChange({ saved: protocolData }).catch(() => {});
      Analytics.protocolCreated({ name, type, dose, dose_unit: doseUnit, frequency: frequencyLabel(intervalDays), goal: goals.join(',') });

      // Founder 2026-10-27 ("Chegamos num acordo"): started before adding it to the app? ONE question for the
      // curve and the vial — "Desde {date}, seriam {n} doses de {dose}. Você aplicou todas?" (lib/pastDoses).
      // Sim: the curve estimates that time (A-30) and the vial starts with the doses scheduled since it was
      // mixed already used. Não: the curve starts today (history_from) and "Editar frasco" opens for the
      // doses already used. Nothing is ever written to the Dose log (declared history is not a logged dose).
      if (protocolData) askPastStart(protocolData, newVialId != null ? getVialById(newVialId) : null);
    }
    requestSync();
    // Refresh every mounted screen right away (Today, etc.) — don't wait for the
    // network sync to complete, which never fires when offline.
    notifyDataChanged('protocol');
    closeWizard();
    fetchProtocols();
    return true; // saved (the Dose log link continues only then)
    } catch (err) {
      setSaving(false);
      wizError('save', friendlyError(err, t, 'error_save_failed'));
    }
  }

  // Advance one wizard step, honoring the step-3 dose-safety guard (same rule the
  // old top-right "Next" used). Save has its own guard inside saveProtocol, so the
  // footer's Save can be tapped from any step.
  function showCheckValues() {
    // Part 21: no icon, the button reads OK (prototype sheetHTML).
    setWizSheet({
      title: t('protocols_check_values_title'),
      body: unitMismatch ? t(unitCheck.messageKey) : drawExceedsMsg,
      buttons: [{ label: t('ok'), kind: 'primary' }],
    });
  }

  function goNext() {
    // Step 1 needs a name (founder decision 3, prototype wnext): the typed text is taken —
    // the listed compound when it matches one, else the user's own label; an empty field
    // shows "Missing name". A protocol is never saved as "Your compound".
    if (step === 1) {
      const r = nameOnNext(searchQuery, compoundId, name, getCompoundKeys().map(key => ({ key, label: t(key) })));
      if (r.action === 'missing') { showMissingName(); return; }
      if (r.action === 'select') selectCompound({ key: r.key, label: r.label });
      if (r.action === 'custom') { setSearchQuery(r.name); addCustomCompound(r.name); }
    }
    if (step === 3 && doseMissingNow) {
      showMissingDose();
      return;
    }
    if (step === 3 && doseStepBlocked) {
      showCheckValues();
      return;
    }
    if (step < totalSteps) setStep(step + 1);
  }

  // The sheet keeps showing what it held (an edited protocol stays "Edit protocol") while
  // it slides away; the form resets once it is hidden (the effect on wizardPresented).
  function closeWizard() {
    resetOnHiddenRef.current = true;
    setShowModal(false);
  }

  // Insulin diary (DI-1, DI-9, DI-10): the insulin path replaces the wizard — the wizard closes first and
  // the insulin screens open once it is gone (two full-screen modals never stack).
  const [insulinFlow, setInsulinFlow] = useState(null); // { start } while open
  const [insulinNo, setInsulinNo] = useState(null); // the typed name answered "Não" (the question goes away)
  // Android walk 4: the suggestion row and the "É uma insulina?" question sit under the name field; when either
  // appears (the keyboard is up) the window scrolls so the name field and what follows it stay above the keyboard.
  const nameBlockY = useRef(0);
  const editorViewH = useRef(0); // the sheet scroll view's visible height
  // The question reads the typed text too (the name field is select-first: `name` stays empty while typing).
  const insQName = (!editingId && (type === 'rtu' || type === 'recon'))
    ? insulinQuestionName({ compoundId, name, typed: searchQuery, suggestionCount: name ? 0 : getFilteredSuggestions().length }) : '';
  const insQShown = !!insQName && insulinNo !== insQName
    && needsInsulinQuestion({ compoundId, name: insQName }, { isKnownName: isKnownCompoundName });
  const suggShown = showSuggestions && searchQuery.trim().length >= 2;
  // The question is measured after it first draws, so its own layout scrolls again with the real bottom.
  // Both are measured against the scroll view's own content (measureLayout), never from a sibling's y: the page
  // is nested, so a layout.y alone is not a scroll offset (Duo 2026-12-13).
  const nameBlockRef = useRef(null);
  const insQRef = useRef(null);
  const scrollNameBlock = () => {
    const sv = modalScrollRef.current;
    if (!sv || !sv.scrollTo) return;
    const scrollTo = (y) => sv.scrollTo({ y, animated: true });
    const plain = () => scrollTo(nameBlockScrollY({ nameTop: nameBlockY.current, questionBottom: 0, viewHeight: 0 }));
    try {
      const inner = sv.getInnerViewRef ? sv.getInnerViewRef() : (sv.getInnerViewNode ? sv.getInnerViewNode() : null);
      const nb = nameBlockRef.current;
      if (!inner || !nb || !nb.measureLayout) { plain(); return; }
      nb.measureLayout(inner, (nx, ny) => {
        const go = (qb) => scrollTo(nameBlockScrollY({ nameTop: ny, questionBottom: qb, viewHeight: editorViewH.current }));
        const q = insQRef.current;
        if (insQShown && q && q.measureLayout) q.measureLayout(inner, (qx, qy, qw, qh) => go(qy + qh), () => go(0)); else go(0);
      }, plain);
    } catch (e) { plain(); }
  };
  useEffect(() => {
    if (!nameBlockScrollWanted({ showModal, insQShown, suggShown, editingId })) return;
    const id = setTimeout(scrollNameBlock, 60);
    return () => clearTimeout(id);
  }, [insQShown, suggShown, showModal, editingId]);
  // The keyboard opens with the question already shown: scroll again, once the sheet has laid out under it.
  const kbOpen = !!editorKb.lift;
  useEffect(() => {
    if (!nameBlockScrollOnKeyboard({ showModal, insQShown, suggShown, editingId, step, kbOpen })) return;
    const id = setTimeout(scrollNameBlock, 260);
    return () => clearTimeout(id);
  }, [kbOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  // DI-11 (picture screen 5): the protocol page's "É uma insulina" switch. On: the kind is asked (a sheet with
  // the three kinds); off: the flag and kind are cleared (NULL, so the cloud and another phone get it).
  // Nothing else changes: every dose, reminder and note stays; nothing is deleted.
  function writeInsulinMode(p, fields) {
    try { updateProtocol(p.id, fields); } catch (err) { setScreenSheet(errorSheet(t, 'save', friendlyError(err, t, 'error_save_failed'))); return; }
    const saved = getProtocolById(p.id);
    if (saved) afterProtocolChange({ saved }).catch(() => {});
    notifyDataChanged('protocol');
    requestSync();
    fetchProtocols();
  }
  // DM-17, DM-18: "Usar no diário" on a common protocol named like an insulin. The confirmation says what changes; only the
  // mode is written (is_insulin + kind): the doses already logged, the reminders and the notes stay as they are.
  function useInDiary(p) {
    setScreenSheet({
      title: t('meas_use_confirm_title'),
      body: t('meas_use_confirm_body').replace('{name}', protocolDisplayName(p, t)),
      buttons: [
        { label: t('meas_use_btn'), kind: 'primary', onPress: () => writeInsulinMode(p, useInDiaryFields(p)) },
        { label: t('cancel'), kind: 'secondary' },
      ],
    });
  }
  async function switchInsulin(p, on) {
    if (!on) {
      // Off frees the row as a normal protocol: the free-plan gate of a new protocol applies. Declined, the
      // switch stays on and nothing is written.
      const user = await getCachedUser().catch(() => null);
      const list = user ? (getActiveProtocols(user.id) || []) : protocols;
      if (switchOffBlocks({ protocols: list, protocol: p, limit: freeProtocolLimit(user) }) && !(await hasPremium())) { promptUpgrade(); return; }
      writeInsulinMode(p, { is_insulin: null, insulin_kind: null, insulin_no_reminder: null }); return; }
    setScreenSheet({
      title: t('ins_switch_kind_title'),
      buttons: [
        ...['basal', 'rapid', 'premix'].map((k) => ({ label: t('ins_chip_' + k), kind: 'secondary', onPress: () => writeInsulinMode(p, { is_insulin: 1, insulin_kind: k }) })),
        { label: t('cancel'), kind: 'secondary' },
      ],
    });
  }

  // Drawn inside the new-protocol window (never a second popup beside it); from the Insulinas page it opens
  // that window on the insulin path directly.
  // A free account at its limit (and without the diary yet) sees Premium here, before the form is filled;
  // the save check in createInsulins stays as the safety net.
  async function openInsulinFlow(start = null) {
    if (await isOverFreeLimit({ is_insulin: 1 })) {
      // The wizard stays under Premium with everything typed; the person comes back to it (or continues the insulin path if she bought).
      if (showModal) { promptUpgrade({ inWizard: true, resume: start }); return; }
      promptUpgrade();
      return;
    }
    resetInsulinCreateDraftForOpening(); // a new opening starts empty; only a remount while open takes the draft back (and the phone's copy, for an app the OS killed, when this same entry is opened)
    setInsulinFlow({ start });
    if (!showModal) { resetForm(); setShowModal(true); }
  }
  function closeInsulinFlow() {
    clearInsulinCreateDraft(insulinFlow ? insulinFlow.start : null);
    setInsulinFlow(null);
    closeWizard();
  }
  function isKnownCompoundName(n) {
    const q = String(n || '').trim().toLowerCase();
    return !!q && getCompoundKeys().some((key) => String(t(key)).toLowerCase() === q);
  }
  // "Criar protocolo" of the insulin path: one protocols row per insulin (lib/insulinCreate insulinRows). The
  // free plan counts every active insulin together as one protocol (DI-8); the first insulin at the limit asks
  // for Premium like any other protocol. No analytics event for an insulin (health data).
  async function createInsulins(rows) {
    const user = await getCachedUser().catch(() => null);
    if (!user?.id || !rows || !rows.length) return false;
    const list = getActiveProtocols(user.id) || [];
    // An insulin already active in the diary is never created twice (the picker marks them; this is the net).
    rows = skipActiveInsulins(rows, list);
    if (!rows.length) return true;
    if (freeLimitBlocks({ protocols: list, adding: { is_insulin: 1 }, limit: freeProtocolLimit(user) }) && !(await hasPremium())) {
      closeInsulinFlow();
      promptUpgrade();
      return false;
    }
    try {
      // All insulins or none: a failed save leaves nothing behind, so the retry never duplicates one.
      const ids = withImmediateTransaction(() => rows.map((row) => insertProtocol({ ...row, user_id: user.id })));
      for (const id of ids) {
        const saved = id != null ? getProtocolById(id) : null;
        if (saved) afterProtocolChange({ saved }).catch(() => {});
      }
    } catch (err) {
      setScreenSheet(errorSheet(t, 'save', friendlyError(err, t, 'error_save_failed')));
      return false;
    }
    notifyDataChanged('protocol');
    requestSync();
    await fetchProtocols();
    return true;
  }

  // Cancel (part 20, approved P6): a new protocol with something typed asks before what
  // was entered is lost (Cancel keeps editing, Discard in risk closes); otherwise it closes.
  function cancelWizard() {
    if (!editingId && hasNewProtocolInput(currentForm(), searchQuery)) {
      setWizSheet({
        title: t('protocols_discard_title'),
        body: t('protocols_discard_body'),
        buttons: [
          { label: t('cancel'), kind: 'secondary' },
          { label: t('protocols_discard'), kind: 'danger', onPress: closeWizard },
        ],
      });
      return;
    }
    closeWizard();
  }

  // A-85 option A (docs/design/a85-end-protocol.html, column 4 → 3): "End protocol" asks first, with
  // the course-end words without Continue (Cancel / End). End = the one End (lib/endProtocolFlow,
  // SG-16), then back to the list (and off the book's right page); Today drops it at once.
  function askEndProtocol(p) {
    setScreenSheet({
      title: t('end_protocol_confirm_title').replace('{name}', protocolDisplayName(p, t)),
      body: t('end_protocol_confirm_body'),
      buttons: [
        { label: t('cancel'), kind: 'secondary' },
        { label: t('today_course_end_end'), kind: 'primary', onPress: () => endProtocolHere(p.id) },
      ],
    });
  }
  function endProtocolHere(id) {
    endProtocolFully(id);
    closeProtocol();
    fetchProtocols();
    notifyDataChanged('protocol');
    requestSync();
  }
  // The Insulinas page: End of one insulin. The history stays (an insulin is never deleted); it leaves the list.
  function askEndInsulin(p) {
    const nm = protocolDisplayName(p, t);
    setScreenSheet({
      title: t('end_protocol_confirm_title').replace('{name}', nm),
      body: t('ins_end_one_body').replace('{name}', nm),
      buttons: [
        { label: t('cancel'), kind: 'secondary' },
        { label: t('today_course_end_end'), kind: 'primary', onPress: () => { endProtocolFully(p.id); fetchProtocols(); notifyDataChanged('protocol'); requestSync(); } },
      ],
    });
  }
  // The same last-dose window as Today's (after Edit vial counts every dose as used): its End too.
  function endFromNewVialWindow() {
    const p = newVialFor;
    setNewVialFor(null);
    if (p) endProtocolHere(p.id);
  }

  async function deleteProtocol(id, known = null) {
    setScreenSheet({
      title: t('protocols_delete_title'),
      body: t('protocols_delete_confirm_settings'),
      buttons: [
        { label: t('cancel'), kind: 'secondary' },
        {
          label: t('protocols_delete'), kind: 'danger',
          onPress: () => {
            const target = known || protocols.find(p => p.id === id);
            softDeleteProtocol(id);
            deactivateVialsByProtocol(id);
            cancelDoseReminder(id).catch(() => {});
            dismissDeliveredDoseReminders(id).catch(() => {}); // clear any lingering banner
            afterProtocolChange().catch(() => {});
            if (target) Analytics.protocolDeactivated(target);
            closeProtocol(); // back to the list (and off the book's right page)
            fetchProtocols();
            notifyDataChanged('protocol'); // refresh Today immediately
            requestSync();
          },
        },
      ],
    });
  }


  // Free tier: up to the account's free limit of active protocols (lib/freePlan, OB-28: 1 for a new
  // account, 3 for one made before the rule); premium unlocks unlimited. The gate
  // uses a FRESH DB count (not the possibly-stale `protocols` state) so a rapid
  // second Add right after a save can't slip an extra protocol through.
  // Founder 2026-10-27: the ONE past-doses question for a protocol that started before it was in the
  // app (lib/pastDoses). The manual form asks it after a save; the onboarding's protocol lands here
  // when its answered start has become past by the time the account exists (council 2026-11-20).
  // The protocol's current vial (the latest active one), for the question opened from a search target.
  const currentVialOf = (pid) => {
    const vs = (() => { try { return getVialsForProtocol(pid) || []; } catch { return []; } })();
    return vs.filter((v) => v.active).slice(-1)[0] || vs.slice(-1)[0] || null;
  };
  function askPastStart(protocolData, newVial) {
    if (!protocolData) return;
    const newId = protocolData.id;
    const todayStr = todayISO(); // the local day (a UTC date was already tomorrow in the evening)
    const hq = historyQuestion(protocolData, Date.now());
    const ask = protocolData ? pastStartAsk({ protocol: protocolData, vial: newVial, nowMs: Date.now(), curveAsk: !!hq }) : null;
    // A-112 SP-5: no setup opening here any more — Today opens "Make sure your reminders arrive"
    // once per phone (lib/reminderSetup), and onboarding offers it first.
    if (ask) {
      const doseText = `${decimalText(protocolData.dose, language)}\u00A0${unitText(protocolData.dose_unit, language)}`;
      // Council 2026-10-27: the date carries its year when it is another year; one dose reads "Sim".
      const title = t(pluralKey('protocols_past_title', ask.n, language))
        .replace('{date}', formatDate(protocolData.start_date, language, 'dayMonthAuto')).replace('{n}', String(ask.n)).replace('{dose}', doseText);
      // Founder 2026-10-27 ("3 b"): with more than one dose a third answer, "Quase todas" — the texts name it.
      const many = ask.n > 1;
      const bk = (k) => t(`${k}${many ? '_many' : ''}`);
      let body = bk('protocols_past_body');
      if (ask.vialUnknown) body = bk('protocols_past_body_vial_unknown');
      else if (ask.vialUsed > 0) body = bk('protocols_past_body_vial').replace('{v}', String(ask.vialUsed)).replace('{total}', String(ask.total));
      else if (ask.unitsUsed > 0) {
        const sv = computeServings({
          targetDose: protocolData.dose, doseUnit: protocolData.dose_unit, servingStrength: protocolData.serving_strength,
          servingStrengthUnit: protocolData.serving_strength_unit, servingUnits: protocolData.serving_units, form: protocolData.notes,
        });
        const word = sv && sv.unitKey ? `\u00A0${t(servingPluralKey(sv.unitKey, ask.unitsUsed, language, { glyph: false }))}` : '';
        body = bk('protocols_past_body_bottle').replace('{u}', `${decimalText(ask.unitsUsed, language)}${word}`);
      }
      const supplyChanged = () => {
        notifyDataChanged('protocol');
        requestSync();
        afterProtocolChange({ saved: getProtocolById(newId) }).catch(() => {}); // the vial alerts follow the new count
        fetchProtocols();
      };
      // Shown once the add sheet is gone (screenSheet waits for it). Council 2026-10-27: it must be answered —
      // a backdrop tap or Android back would leave the curve as "Sim" and the vial as "Não".
      // The three answers (lib/pastDoses pastStartWrites): history_from, the vial, the bottle, then one window.
      const answer = (kind) => () => {
        const w = pastStartWrites(kind, ask, { hasVial: !!newVial, recon: protocolData.type === 'recon', today: todayStr });
        if (w.historyFrom) {
          try { updateProtocol(newId, { history_from: w.historyFrom }); } catch { /* best-effort */ }
          notifyDataChanged('protocol');
          requestSync();
        }
        if (w.vialUpdate) { try { updateVial(newVial.id, w.vialUpdate); } catch { /* best-effort */ } }
        if (w.unitsTaken != null) { try { updateProtocol(newId, { units_taken: w.unitsTaken }); } catch { /* best-effort */ } }
        if (w.vialUpdate || w.unitsTaken != null) supplyChanged();
        if (w.openNewVialWindow) setTimeout(() => openNewVialWindow(getProtocolById(newId) || protocolData, 'finished'), 400);
        else if (w.openEditVial) setTimeout(() => openEditVialRef.current(newId), 400);
      };
      const noBtn = { label: t('protocols_past_no'), kind: 'secondary', onPress: answer('no') };
      const yesBtn = { label: t(ask.n === 1 ? 'protocols_past_yes_one' : 'protocols_past_yes'), kind: 'primary', onPress: answer('yes') };
      // "Quase todas" (founder "3 b"): only with more than one dose.
      const almostBtn = { label: t('protocols_past_almost'), kind: 'secondary', onPress: answer('almost') };
      setScreenSheet({
        title,
        body,
        locked: true,
        buttons: many ? [yesBtn, almostBtn, noBtn] : [noBtn, yesBtn],
      });
    }
  }

  // DV-126 (AD-49, DL-82): the trial is claimed only when the store offers it to this person (the paywall's rule);
  // the answer is waited for at most 2.5 s, then the sheet opens without the trial.
  const upgradeResumeRef = useRef(null);
  resumeAfterPremium.current = async () => {
    const r = upgradeResumeRef.current;
    if (!r) return;
    upgradeResumeRef.current = null;
    if (!(await isOverFreeLimit({ is_insulin: 1 }))) openInsulinFlow(r.start); else setShowModal(true);
  };
  async function promptUpgrade({ inWizard = false, resume = undefined } = {}) {
    const offerAsk = introOfferOpen(); // asked alongside the trial answer, not after it
    let trial = false;
    try {
      const ask = (async () => {
        const pkgs = await getOfferings();
        const ids = (pkgs || []).filter((pk) => pk && (pk.packageType === 'MONTHLY' || pk.packageType === 'ANNUAL') && pk.product).map((pk) => pk.product.identifier);
        const elig = ids.length ? await checkTrialEligibility(ids).catch(() => null) : null;
        return anyTrial(pkgs, elig, Platform.OS);
      })();
      trial = !!(await Promise.race([ask, new Promise((r) => setTimeout(() => r(false), 2500))]));
    } catch { trial = false; }
    // Founder 2026-11-20: a free person the store still gives the intro price to goes to the entry
    // offer (her moment of highest intent); otherwise the paywall, as before.
    const offer = await offerAsk;
    if (offer) trial = false; // the offer has no trial (the trial left the stores with it)
    const limit = freeProtocolLimit(await getCachedUser().catch(() => null));
    (inWizard ? setWizSheet : setScreenSheet)({
      title: t('protocols_limit_title'),
      body: fillFreeProtocols(t(trial ? 'protocols_limit_msg' : 'protocols_limit_msg_notrial'), t, limit, language),
      buttons: [
        { label: t('cancel'), kind: 'secondary' },
        { label: t(trial ? 'protocols_limit_upgrade' : 'protocols_limit_upgrade_notrial'), kind: 'primary', onPress: () => { if (inWizard) { upgradeResumeRef.current = { start: resume }; setShowModal(false); } return (offer ? navigation.navigate('EntryOffer', { freeProtocols: limit }) : navigation.navigate('Paywall', { source: 'protocol_limit' })); } },
      ],
    });
  }

  // DI-8 (docs/specs/diario-insulina.md): adding = the protocol being added, restarted or restored (or
  // { is_insulin: 1 } for a new insulin); null = not known yet. Every active insulin counts as one protocol,
  // so a second insulin is never refused while the diary exists.
  async function isOverFreeLimit(adding = null) {
    const user = await getCachedUser();
    const list = user ? (getActiveProtocols(user.id) || []) : protocols;
    if (!freeLimitBlocks({ protocols: list, adding, limit: freeProtocolLimit(user) })) return false;
    return !(await hasPremium());
  }

  // At the free limit with the diary open, "+" still opens: only the Insulina card goes on (adding an
  // insulin never counts); another card asks for Premium (insulinOnlyFree).
  const [insulinOnlyFree, setInsulinOnlyFree] = useState(false);
  async function openAdd() {
    if (await isOverFreeLimit()) {
      const user = await getCachedUser().catch(() => null);
      const list = user ? (getActiveProtocols(user.id) || []) : protocols;
      if (!hasActiveInsulin(list)) { promptUpgrade(); return; }
      resetForm();
      setInsulinOnlyFree(true);
      setShowModal(true);
      return;
    }
    resetForm();
    setInsulinOnlyFree(false);
    setShowModal(true);
  }

  const totalSteps = editingId ? 4 : type === 'recon' ? 5 : 4;
  const reconProtocols = protocols.filter(p => p.type === 'recon' && !isInsulinProtocol(p));
  const rtuProtocols = protocols.filter(p => p.type === 'rtu' && !isInsulinProtocol(p));
  const oralProtocols = protocols.filter(p => p.type === 'oral' && !isInsulinProtocol(p));

  // A-121 (option A, SG-6): "Termina em" → the end-date wheel, opening on the saved date or a month on.
  function openEndDate(p) {
    const r = endDateRange(p, new Date());
    setEndSheet({ mode: 'page', id: p.id, name: p.compound_id ? t(p.compound_id) : p.name, iso: r.openKey, minKey: r.minKey, hasEnd: !!courseState(p).plannedEnd });
  }
  function endDateWritten() {
    fetchProtocols();
    notifyDataChanged('protocol'); // Today (and the Fold's right page) read it at once
    requestSync();
  }
  // "Salvar data de fim". From the start-after-end notice the end date is written first, then the edit
  // is saved with its new start (both together, a121-start-after-end.html step 2).
  function saveEndDate() {
    const e = endSheet;
    if (!e || !e.iso) return;
    if (!setProtocolPlannedEnd(e.id, e.iso, { startKey: e.startKey || null })) return; // the wheel cannot show an earlier day
    setEndSheet(null);
    endDateWritten();
    if (e.mode === 'startAfter') saveProtocol();
  }
  // "Sem data de fim": the date goes and the "Still going?" span restarts from now (DL-113).
  function clearEndDate() {
    const e = endSheet;
    if (!e) return;
    setProtocolPlannedEnd(e.id, null);
    setEndSheet(null);
    endDateWritten();
    if (e.mode === 'startAfter') saveProtocol();
  }
  // "Voltar": nothing saved; from the notice's wheel, back to the notice (step 1).
  function backFromEndDate() {
    const e = endSheet;
    setEndSheet(null);
    if (e && e.mode === 'startAfter') {
      const p = getProtocolById(e.id);
      if (p) setTimeout(() => showStartAfterEnd(p, e.startKey, e.endKey), Platform.OS === 'ios' ? 450 : 0);
    }
  }
  // SG-14 / DL-111 (a121-start-after-end.html step 1): Save stopped, nothing written.
  function showStartAfterEnd(p, startKey, endKey) {
    const name = p.compound_id ? t(p.compound_id) : p.name;
    setWizSheet({
      icon: 'warning',
      title: t('start_after_end_title'),
      body: t('start_after_end_body').replace('{name}', name)
        .replace('{start}', formatDate(startKey, language, 'dayMonthYear')).replace('{end}', formatDate(endKey, language, 'dayMonthYear')),
      // DTSheet stacks two long buttons with the primary on top: "Mudar a data de fim", then "Voltar".
      buttons: [
        { label: t('back'), kind: 'secondary' },
        {
          label: t('start_after_end_change'), kind: 'primary',
          onPress: () => {
            const r = endDateRange(p, new Date(), { startKey });
            setEndSheet({ mode: 'startAfter', id: p.id, name, iso: r.openKey, minKey: r.minKey, hasEnd: true, startKey, endKey });
          },
        },
      ],
    });
  }
  // The wheel's props for both places it opens (the screen, the edit sheet).
  const endSheetProps = endSheet ? {
    title: t('end_until_title'),
    name: endSheet.mode === 'page' ? endSheet.name : null,
    body: endSheet.mode === 'startAfter' ? t('end_until_from_start').replace('{date}', formatDate(endSheet.startKey, language, 'dayMonthYear')) : t('end_until_body'),
    iso: endSheet.iso, minKey: endSheet.minKey,
    monthLabels: MONTHS_SHORT[language] || MONTHS_SHORT.en,
    onChange: (iso) => setEndSheet((prev) => (prev ? { ...prev, iso } : prev)),
    saveLabel: t('end_save'), onSave: saveEndDate,
    backLabel: t('back'), onBack: backFromEndDate,
    clearLabel: t('end_clear'), onClear: endSheet.hasEnd ? clearEndDate : null,
  } : {};

  // Save an edited note straight from the card (inline), then refresh + sync.
  function saveProtocolNote(id, note) {
    const trimmed = (note || '').trim();
    updateProtocol(id, { note: trimmed ? trimmed : null });
    onNoteDraft(id, null);
    fetchProtocols();
    requestSync();
  }

  // Copper this cycle (CU-6, CU-8): the form on the label / the blend's GHK-Cu, saved on the protocol (synced).
  function saveCopper(id, fields) {
    updateProtocol(id, fields);
    fetchProtocols();
    requestSync();
  }

  // "New vial" (A-132 screen 3, AD-80 screen 5): the "New vial" window over the protocol page — a
  // reconstituted vial asks its mix date, a ready-to-use vial the new box's month/year (blank
  // allowed). Cancel changes nothing; Start new = the one new-vial write (lib/newVial
  // startNewVial): the vial in use goes to the history with its doses and date as they were, the
  // new one starts full. Doses already logged stay in the history. Errors show inside the window.
  // New bottle asks first (part 10, approved P5).
  function askRefillVial(id) {
    const p = protocols.find(x => x.id === id);
    if (p && (p.type === 'recon' || p.type === 'rtu')) { openNewVialWindow(p); return; }
  }
  function askRefillBottle(id) {
    setScreenSheet({
      title: t('protocols_serving_new_bottle'),
      body: t('protocols_new_bottle_body'),
      buttons: [
        { label: t('cancel'), kind: 'secondary' },
        { label: t('protocols_start_new'), kind: 'primary', onPress: () => refillOralBottle(id) },
      ],
    });
  }

  // Reset an oral protocol's supply counter — "opened a new bottle".
  function refillOralBottle(id) {
    updateProtocol(id, { units_taken: 0 });
    afterProtocolChange().catch(() => {}); // DV-051: the supply alerts follow the new bottle
    fetchProtocols();
    requestSync();
  }

  // mode 'finished' = the last-dose window (after Edit vial counts every dose as used).
  function openNewVialWindow(p, mode = 'new') {
    setNewVialSheet(null);
    setNewVialMode(mode);
    setNewVialFor(p);
  }
  async function saveNewVial({ month, day, expMonth, expYear }) {
    const p = newVialFor;
    if (!p) return;
    try {
      const user = await getCachedUser();
      if (!user) return;
      if (p.type === 'rtu') {
        startNewVial(p, null, user.id, { deactivateVialsByProtocol, insertVial, updateProtocol, withImmediateTransaction }, { oldVial: vialsByProtocol[p.id], expiresOn: boxExpiresOn(expMonth, expYear) });
      } else {
        // The "Edit vial" rule (lib/vialEdit editMixDate, AD-80 EV-3): the nearer of this year's and
        // last year's day; a day after today is refused in the window, never moved a year back.
        const r = editMixDate(month, day, new Date());
        if (r.error) { setNewVialSheet({ icon: 'warning', ...mixDateError(r.error, t), buttons: [{ label: t('ok'), kind: 'primary' }] }); return; }
        const mixDate = r.date;
        startNewVial(p, mixDate, user.id, { deactivateVialsByProtocol, insertVial, updateProtocol, withImmediateTransaction });
      }
      afterProtocolChange().catch(() => {}); // DV-051: doses, the vial alerts, the summary
      setNewVialFor(null);
      fetchProtocols();
      requestSync();
    } catch (err) {
      setNewVialSheet(errorSheet(t, 'save', friendlyError(err, t, 'error_save_failed'))); // DV-233
    }
  }

  // "Edit vial" (AD-80 screens 3 and 4): corrects the vial in use — only its row (mix date or box
  // month/year, doses already used) and the protocol's validity in days; never a dose. A mix date
  // after today is refused ("Date in the future"; OK returns to the window, nothing written).
  const openEditVialRef = useRef(null);
  openEditVialRef.current = (id) => openEditVial(id);
  function openEditVial(id) {
    const p = protocols.find(x => x.id === id);
    if (!p || !vialsByProtocol[p.id]) return;
    setEditVialSheet(null);
    setEditVialFor(p);
  }
  async function saveVialEdit(input) {
    const p = editVialFor;
    if (!p || !vialsByProtocol[p.id]) return;
    try {
      const res = applyVialEdit(p, vialsByProtocol[p.id], input, new Date(), { updateVial, updateProtocol });
      if (res.error) { setEditVialSheet({ icon: 'warning', ...mixDateError(res.error, t), buttons: [{ label: t('ok'), kind: 'primary' }] }); return; }
      if (res.vialUpdate || res.protocolUpdate) afterProtocolChange().catch(() => {}); // the vial alert and the 7-day / day-of notices
      setEditVialFor(null);
      fetchProtocols();
      requestSync();
      // Every dose used: finished as the last dose leaves it; a reconstituted vial then gets the
      // last-dose window (the one Today shows), once this one has faded out (one modal at a time).
      if (res.finished && p.type === 'recon') setTimeout(() => openNewVialWindow(p, 'finished'), 450);
    } catch (err) {
      setEditVialSheet(errorSheet(t, 'save', friendlyError(err, t, 'error_save_failed'))); // DV-233
    }
  }

  const renderCard = (p) => {
    // A-42: Mark complete only for a dose Today would offer (today's open slot or yesterday's
    // pending one); the tap opens Today on it and runs Today's own take (A-44 focus).
    const take = protocolTakeAction({ protocol: p, todayLogs, pending: pendingYest, nowMs: Date.now() });
    return (
      <ProtocolListCard
        key={p.id} p={p} vial={vialsByProtocol[p.id]} onOpen={openProtocolById} t={t}
        book={book} selected={book && p.id === bookOpenId}
        onTake={take ? () => navigation.navigate('Today', { focusDose: { ...take.focus, take: true, nonce: Date.now() } }) : null}
      />
    );
  };

  // Insulin diary (picture screen 5): every active insulin as ONE grouped card "Insulinas", above the other
  // protocols. One protocols row per insulin stays underneath: each line opens that insulin's own page, where the
  // "É uma insulina" switch and End live (End keeps the history; an insulin has no Delete).
  const renderInsulinGroup = (list) => {
    const lines = groupLines(list);
    if (!lines.length) return null;
    return (
      <View key="insulin-group" style={s.blk}>
        <View style={s.insGroup}>
          <TouchableOpacity style={s.insGroupHead} onPress={() => setInsPage(true)} accessibilityRole="button" accessibilityLabel={t('ins_group_title')}>
            <FeatureIcon name="droplet" size={18} color={colors.ink} />
            <WholeWordText style={[s.insGroupTitle, s.insGroupTitleFlex]}>{t('ins_group_title')}</WholeWordText>
            <View style={s.pchev}><RowChevron color={colors.tick} /></View>
          </TouchableOpacity>
          {lines.map((ln, i) => {
            const p = ln.protocol;
            const nm = p.compound_id ? t(p.compound_id) : p.name;
            const when = ln.time ? t('ins_today_habitual').replace('{time}', formatTime(ln.time, language, timeFormat)) : t('ins_sched_no_time');
            const rem = ln.reminder ? t('ins_reminders_label') + ' ' + formatTime(ln.time, language, timeFormat) : t('ins_no_reminder');
            return (
              <TouchableOpacity
                key={p.id}
                style={[s.insGroupRow, i > 0 && s.insGroupSep]}
                onPress={() => openProtocolById(p.id)}
                accessibilityRole="button"
                accessibilityLabel={nm + ', ' + t('ins_kind_' + (ln.kind || 'other')) + ', ' + when + ', ' + rem}
              >
                <View style={s.insGroupText}>
                  <WholeWordText style={s.pname}>{nm}{' · '}{t('ins_kind_' + (ln.kind || 'other'))}</WholeWordText>
                  <WholeWordText style={s.pmeta}>{when}{' · '}{rem}</WholeWordText>
                </View>
                <View style={s.pchev}><RowChevron color={colors.tick} /></View>
              </TouchableOpacity>
            );
          })}
          <TouchableOpacity style={[s.insGroupRow, s.insGroupSep]} onPress={() => openInsulinFlow(null)} accessibilityRole="button">
            <WholeWordText style={s.insGroupAdd}>{t('ins_add_insulin')}</WholeWordText>
          </TouchableOpacity>
        </View>
      </View>
    );
  };
  const insulinsInList = splitInsulins(protocols).insulins;

  // The page "Insulinas" (picture screen 5): Compostos (each insulin, its own page), "É uma insulina" per insulin,
  // Lembretes, End per insulin (history kept, never Delete) and Adicionar insulina (the same group).
  // One column: the insulin's page opens over this one (back returns here). Book: it shows on the right page.
  const openInsulinFromPage = (id) => { if (book) setInsPage(false); openProtocolById(id); };
  const renderInsulinPage = () => {
    const lines = groupLines(insulinsInList);
    const rem = reminderLines(insulinsInList);
    const nameOf = (p) => protocolDisplayName(p, t);
    const kindOf = (ln) => t('ins_kind_' + (ln.kind || 'other'));
    return (
      <View key="insulin-page" style={s.insPg}>
        <WholeWordText style={s.insPgTitle} accessibilityRole="header">{t('ins_group_title')}</WholeWordText>
        <WholeWordText style={s.insPgLabel}>{t('ins_compounds_label')}</WholeWordText>
        <View style={s.insGroup}>
          {lines.map((ln, i) => (
            <TouchableOpacity key={ln.protocol.id} style={[s.insGroupRow, i > 0 && s.insGroupSep]} onPress={() => openInsulinFromPage(ln.protocol.id)} accessibilityRole="button">
              <View style={s.insGroupText}>
                <WholeWordText style={s.pname}>{nameOf(ln.protocol)}{' · '}{kindOf(ln)}</WholeWordText>
                <WholeWordText style={s.pmeta}>{ln.time ? t('ins_today_habitual').replace('{time}', formatTime(ln.time, language, timeFormat)) : t('ins_sched_no_time')}</WholeWordText>
              </View>
              <View style={s.pchev}><RowChevron color={colors.tick} /></View>
            </TouchableOpacity>
          ))}
        </View>
        <View style={s.insGroup}>
          {lines.map((ln, i) => (
            <View key={ln.protocol.id} style={[s.insGroupRow, i > 0 && s.insGroupSep]}>
              <View style={s.insGroupText}>
                <WholeWordText style={s.insSwitchLabel}>{t('ins_switch_label')}</WholeWordText>
                <WholeWordText style={s.insSwitchSub}>{switchSub(t('ins_switch_sub'), nameOf(ln.protocol), lines.length)}</WholeWordText>
              </View>
              <GradSwitch value onValueChange={(v) => switchInsulin(ln.protocol, v)} accessibilityLabel={t('ins_switch_label') + ', ' + nameOf(ln.protocol)} />
            </View>
          ))}
        </View>
        <WholeWordText style={s.insPgLabel}>{t('ins_reminders_label')}</WholeWordText>
        <View style={s.insGroup}>
          {rem.map((r, i) => (
            <TouchableOpacity key={r.protocol.id} style={[s.insGroupRow, i > 0 && s.insGroupSep]} onPress={() => { openInsulinFromPage(r.protocol.id); openEdit(r.protocol, 4); }} accessibilityRole="button">
              <View style={s.insGroupText}>
                <WholeWordText style={s.pname}>{nameOf(r.protocol)}</WholeWordText>
                <WholeWordText style={s.pmeta}>{r.time ? formatTime(r.time, language, timeFormat) : t('ins_no_reminder')}</WholeWordText>
              </View>
              <View style={s.pchev}><RowChevron color={colors.tick} /></View>
            </TouchableOpacity>
          ))}
        </View>
        <View style={s.insGroup}>
          {lines.map((ln, i) => (
            <TouchableOpacity key={ln.protocol.id} style={[s.insGroupRow, i > 0 && s.insGroupSep]} onPress={() => askEndInsulin(ln.protocol)} accessibilityRole="button">
              <WholeWordText style={s.insPgEnd}>{t('ins_end_one').replace('{name}', nameOf(ln.protocol))}</WholeWordText>
            </TouchableOpacity>
          ))}
          <TouchableOpacity style={[s.insGroupRow, s.insGroupSep]} onPress={() => openInsulinFlow(null)} accessibilityRole="button">
            <WholeWordText style={s.insGroupAdd}>{t('ins_add_insulin')}</WholeWordText>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  // Which view the tab shows: the two heroes, the list, or one protocol's screen.
  // An Ended protocol opens its read-only page too (founder 2026-11-08); a deleted one never does.
  const shownProtocol = (id) => protocols.find(p => p.id === id) || endedProtocols.find(p => p.id === id) || null;
  const openProtocol = showList && openId != null ? shownProtocol(openId) : null;
  const view = openProtocol ? 'detail' : showList && insPage ? 'insulins' : showList ? 'list' : 'heroes';
  // Founder 2026-12-12 ("Protocolos > abro um protocolo > aperto em Protocolos e volto a todos os protocolos"):
  // the Protocolos tab tapped again returns to its two heroes (the open protocol, the Insulinas page and the
  // list close with the same calls as their back rows; the Fold's right page goes back to its default), then
  // scrolls to the top (lib/tabReset). The form, the sheets and the windows sit over the bar.
  useTabReset('Protocols', {
    isAtStart: () => view === 'heroes' && !(book && bookSel.explicit),
    toStart: () => { closeProtocol(); setInsPage(false); setShowList(false); },
    scrollTop: () => {
      if (scrollRef.current) scrollRef.current.scrollTo({ y: 0, animated: true });
      if (leftListRef.current) leftListRef.current.scrollTo({ y: 0, animated: true });
    },
  });
  // Book: the protocol on the right page (BK-4).
  const bookProtocol = book && bookOpenId != null ? shownProtocol(bookOpenId) : null;
  const zoomProtocol = zoom.id != null ? (protocols.find(p => p.id === zoom.id) || null) : null;

  // The protocol screen, shared by the phone column and the book's right page.
  const renderDetail = (p, inBook) => (
    <ProtocolDetail
      key={p.id}
      onBlockY={onDetailY}
      p={p} vial={vialsByProtocol[p.id]}
      openEdit={inBook ? (q, st) => { claimBookProtocol(q.id); openEdit(q, st); } : openEdit}
      onEndDate={inBook ? (q) => { claimBookProtocol(q.id); openEndDate(q); } : openEndDate}
      onEndProtocol={askEndProtocol}
      onRestart={(q) => askRestart(q, { openAfter: true })}
      deleteProtocol={isInsulinProtocol(p) ? null : deleteProtocol /* DI-26: an insulin leaves by End (history kept), never Delete */}
      onSaveNote={saveProtocolNote} onRefill={askRefillBottle} onRefillVial={askRefillVial} onEditVial={openEditVial}
      onZoom={(id) => { if (inBook) claimBookProtocol(id); setZoom({ id, open: true }); }}
      draft={getDraft(noteDraftKey(p.id))}
      onDraft={(id, text) => { if (inBook && text != null) claimBookProtocol(id); onNoteDraft(id, text); }}
      onNoteFocus={detailLift.liftField}
      copperLogs={getProtocolTakenLogs(p.id)} onCopperSave={saveCopper}
      onInsulinSwitch={switchInsulin}
      onUseInDiary={useInDiary}
      t={t}
    />
  );

  // The list's sort pills and cards, shared by the phone list and the book's left page.
  const sortPills = (
    <ScrollView keyboardShouldPersistTaps="handled" horizontal showsHorizontalScrollIndicator={false} style={s.sortScroll} contentContainerStyle={s.sortRow}>
      <WholeWordText style={s.sortLabel}>{t('protocols_sort_by')}</WholeWordText>
      {SORT_OPTIONS.map(o => (
        <Pill key={o.key} s={s} label={t(o.label)} on={sortBy === o.key} onPress={() => changeSort(o.key)} short />
      ))}
    </ScrollView>
  );
  const listCards = sortBy === 'type' ? (
    <>
      {renderInsulinGroup(insulinsInList)}
      {[
        ['protocols_section_lyophilized', reconProtocols],
        ['protocols_section_rtu', rtuProtocols],
        ['protocols_section_oral', oralProtocols],
      ].filter(([, list]) => list.length > 0).map(([key, list]) => (
        <View key={key} style={s.blk}>
          <WholeWordText style={s.secth}>{t(key)}</WholeWordText>
          {list.map(renderCard)}
        </View>
      ))}
    </>
  ) : (
    <>
      {renderInsulinGroup(insulinsInList)}
      <View style={s.blk}>{splitInsulins(sortedProtocols()).rest.map(renderCard)}</View>
    </>
  );
  const firstPull = showFirstPullPlaceholder({ count: protocols.length, loading, settledOnce: firstPullSettled, settleEpoch: firstSyncGate.settleEpoch(), listedEpoch });
  const emptyState = firstPull ? <SkeletonBlock spec={{ key: 'empty', h: 260 }} first /> : (
    <View style={s.emptyCard}>
      <FeatureIcon name="type_vial" size={40} color={colors.ink2} />
      <WholeWordText style={s.emptyTitle}>{t('protocols_empty_title')}</WholeWordText>
      <WholeWordText style={s.emptySub}>{t('protocols_empty_sub')}</WholeWordText>
      <TouchableOpacity style={[s.btnPrimary, s.emptyBtn]} onPress={openAdd} accessibilityRole="button">
        <WholeWordText style={s.btnPrimaryText}>{t('protocols_empty_btn')}</WholeWordText>
      </TouchableOpacity>
    </View>
  );
  // Founder 2026-10-27 (app-wide collapse rule): arrives closed (title + "N protocolos"), a tap opens it.
  // A-83: "Ended" ("Yes, it's finished" on Today) — above Recently deleted, only when something
  // was ended; the same row as Recently deleted: color dot, name, "Ended {date}", a Restart pill and the trash (Delete protocol → Recently deleted).
  // Its doses stay in the Dose log and the reports; nothing here deletes.
  const endedSection = endedProtocols.length > 0 ? (
    <CollapsibleSection
      muted
      title={t('protocols_ended_title')}
      summary={t(pluralKey('protocols_count_n', endedProtocols.length, language)).replace('{n}', String(endedProtocols.length))}
    >
      <View style={s.delListIn}>
        {endedProtocols.map((p, idx) => (
          <View key={p.id} style={[s.delRow, idx > 0 && s.delRowLine]}>
            {/* Founder 2026-11-08: the row opens the protocol's read-only page (ended-protocol-page.html col. 2). */}
            <TouchableOpacity style={s.endedOpen} onPress={() => openProtocolById(p.id)} accessibilityRole="button" accessibilityLabel={protocolName(p)}>
              <View style={[s.delRing, { borderColor: displayColor(p.color) || colors.ink3 }]} />
              <View style={s.delText}>
                <WholeWordText style={s.delName} numberOfLines={2}>{protocolName(p)}</WholeWordText>
                <WholeWordText style={s.delAgo}>{t('protocols_ended_on').replace('{date}', formatDate(new Date(p.ended_at || p.updated_at), language, 'dayMonth') || '')}</WholeWordText>
              </View>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => askRestart(p)} style={s.restoreBtn} accessibilityRole="button" accessibilityLabel={`${t('protocols_restart')} ${protocolName(p)}`}>
              <WholeWordText style={s.restoreBtnText}>{t('protocols_restart')}</WholeWordText>
            </TouchableOpacity>
            {/* The Recently deleted row's trash (round 4): Delete protocol → Recently deleted */}
            <TouchableOpacity
              onPress={() => deleteEndedProtocol(p)}
              accessibilityRole="button"
              accessibilityLabel={t('protocols_delete')}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              style={s.deleteForeverBtn}
            >
              <FeatureIcon name="trash" size={22} color={colors.risk} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => openProtocolById(p.id)} accessible={false} importantForAccessibility="no" hitSlop={{ top: 8, bottom: 8, left: 4, right: 8 }} style={s.endedChev}>
              <RowChevron color={colors.tick} />
            </TouchableOpacity>
          </View>
        ))}
      </View>
    </CollapsibleSection>
  ) : null;

  // Prototype list(): "Recently deleted" at the bottom of the list, only when something was
  // deleted. Each row: the protocol color as a 9 pt dot, the name, "Deleted Nd ago", a
  // Restore pill and the risk-colored delete-forever trash (with its confirm).
  const deletedIds = deletedProtocols.map((p) => p.id);
  // A-141 (3): local calendar days; "Deleted today" on the day itself (a ceil of 24-hour blocks said "1d" seconds after).
  const deletedAgo = (p) => deletedAgoText(p.deleted_at, t);
  // Recently deleted multi-select (picture page approved 2026-10-03): "Select" beside the title
  // (only with items); while selecting each row is a checkbox (the prototype's round check), the
  // header offers Select all / Deselect all and Cancel, and the bottom bar replaces the tab bar.
  const deletedSection = deletedProtocols.length > 0 ? (
    <CollapsibleSection
      muted
      style={endedProtocols.length > 0 ? s.archiveSplit : null}
      title={t('protocols_recently_deleted')}
      summary={t(pluralKey('protocols_count_n', deletedProtocols.length, language)).replace('{n}', String(deletedProtocols.length))}
      onToggle={(open) => { if (!open) setTrashSel(null); }}
      forceOpen={!!trashSel}
      headerExtra={(
        <>
          {!trashSel ? (
            <TouchableOpacity onPress={() => setTrashSel(T.start())} style={s.delHeadBtn} accessibilityRole="button">
              <DecoratedText style={s.delHeadLink}>{t('protocols_select')}</DecoratedText>
            </TouchableOpacity>
          ) : (
            <>
              <TouchableOpacity onPress={() => setTrashSel(T.toggleAll(trashSel, deletedIds))} style={s.delHeadBtn} accessibilityRole="button">
                <DecoratedText style={s.delHeadLink}>{t(T.allLabelKey(trashSel, deletedIds))}</DecoratedText>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setTrashSel(null)} style={s.delHeadBtn} accessibilityRole="button">
                <DecoratedText style={s.delHeadLink}>{t('cancel')}</DecoratedText>
              </TouchableOpacity>
            </>
          )}
        </>
      )}
    >
      <View style={s.delListIn}>
        {deletedProtocols.map((p, idx) => {
          if (trashSel) {
            const on = trashSel.includes(p.id);
            return (
              <TouchableOpacity
                key={p.id}
                style={[s.delRow, idx > 0 && s.delRowLine]}
                activeOpacity={0.7}
                onPress={() => setTrashSel(T.toggle(trashSel, p.id))}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={protocolName(p)}
              >
                <View style={[s.delCheck, on && s.delCheckOn]}>{on ? <CheckMark size={16} color={colors.onInk} /> : null}</View>
                <View style={[s.delRing, { borderColor: displayColor(p.color) || colors.ink3 }]} />
                <View style={s.delText}>
                  <WholeWordText style={s.delName} numberOfLines={2}>{protocolName(p)}</WholeWordText>
                  <WholeWordText style={s.delAgo}>{deletedAgo(p)}</WholeWordText>
                </View>
              </TouchableOpacity>
            );
          }
          return (
            <View key={p.id} style={[s.delRow, idx > 0 && s.delRowLine]}>
              <View style={[s.delRing, { borderColor: displayColor(p.color) || colors.ink3 }]} />
              <View style={s.delText}>
                <WholeWordText style={s.delName} numberOfLines={2}>{protocolName(p)}</WholeWordText>
                <WholeWordText style={s.delAgo}>{deletedAgo(p)}</WholeWordText>
              </View>
              <TouchableOpacity onPress={() => restoreProtocol(p.id)} style={s.restoreBtn} accessibilityRole="button">
                <WholeWordText style={s.restoreBtnText}>{t('protocols_restore')}</WholeWordText>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => confirmPermanentDelete(p)}
                accessibilityRole="button"
                accessibilityLabel={t('settings_delete_forever')}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={s.deleteForeverBtn}
              >
                <FeatureIcon name="trash" size={22} color={colors.risk} />
              </TouchableOpacity>
            </View>
          );
        })}
      </View>
    </CollapsibleSection>
  ) : null;
  // Founder 2026-10-27 ("B aprovado", docs/design/protocols-archive-and-almost-all.html): Ended and Recently
  // deleted read as an archive, not one more protocol — 40 pt below the list, an ARQUIVO label on a hairline,
  // both in one sunk block (well + line border, no raised white). With no active protocol it sits at the foot.
  const archiveZone = endedSection || deletedSection ? (
    <View style={s.archive} onLayout={(e) => { landY.current.archive = e.nativeEvent.layout.y; setLandTick((n) => n + 1); }}>
      <View style={s.archiveHead}>
        <WholeWordText style={s.archiveLabel} accessibilityRole="header">{t('protocols_archive')}</WholeWordText>
        <View style={s.archiveRule} />
      </View>
      <View style={s.archiveBlock}>
        {endedSection}
        {deletedSection}
      </View>
    </View>
  ) : null;
  // The selection's bottom bar (in place of the tab bar): Restore (N) and risk Delete forever (N),
  // both off with nothing chosen.
  const bar = T.bar(trashSel);
  const trashBar = trashSel ? (
    <View style={[s.trashBar, { paddingBottom: 12 }]}>
      <TouchableOpacity style={[s.trashBtn, s.trashBtnRestore, !bar.enabled && s.trashBtnOff]} disabled={!bar.enabled} onPress={() => restoreSelected(trashSel)} accessibilityRole="button" accessibilityState={{ disabled: !bar.enabled }}>
        <Text style={s.trashBtnRestoreText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{t('protocols_restore_n').replace('{n}', String(bar.n))}</Text>
      </TouchableOpacity>
      <TouchableOpacity style={[s.trashBtn, s.trashBtnDelete, !bar.enabled && s.trashBtnOff]} disabled={!bar.enabled} onPress={() => confirmPurge(trashSel)} accessibilityRole="button" accessibilityState={{ disabled: !bar.enabled }}>
        <Text style={s.trashBtnDeleteText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{t('protocols_delete_forever_n').replace('{n}', String(bar.n))}</Text>
      </TouchableOpacity>
    </View>
  ) : null;

  // Add step 3: the live result sits under the fields it depends on and appears only
  // once it can be computed (founder 2026-09-29).
  const [liveW, setLiveW] = useState(0);
  // AP-13: "Dose per injection" with its hint; the "?" opens the explainer (AP-12) when the
  // dose does not fit, the moment there is something to explain with the user's numbers.
  const doseLabel = t('protocols_dose_per_injection');
  const doseQ = drawOver ? (
    <HelpMark onPress={() => setExplainerOpen(true)} label={t('fx_title')} style={s.qMark} />
  ) : null;
  const showLiveDraw = type !== 'oral' && !unitMismatch && !!drawML && (drawValid || drawOver);
  // How far the user walked the form (fields of a step not yet seen are not "filled", AP-10).
  useEffect(() => { setVisitedStep((v) => Math.max(v, step)); }, [step]);
  // An AI door card (AP-1): the spark, the title and one line, opening the assistant.
  const aiDoor = (door, sub, extra) => (
    <TouchableOpacity style={s.aiDoor} onPress={() => openAssistant(door)} accessibilityRole="button">
      <View style={s.aiDoorIcon}><FeatureIcon name="ai_spark" size={22} color={colors.ink2} /></View>
      <View style={s.aiDoorText}>
        <WholeWordText style={s.aiDoorTitle}>{t(`ap_title_${door}`)}</WholeWordText>
        <WholeWordText style={s.aiDoorSub}>{t(sub)}</WholeWordText>
      </View>
      {extra}
    </TouchableOpacity>
  );
  // The new-protocol form only: Build on an empty first step, Finish once something is in it.
  const firstDoor = hasNewProtocolInput(currentForm(), searchQuery) || name ? 'finish' : 'build';
  const wizServing = type === 'oral'
    ? computeServings({
        targetDose: dose, doseUnit, servingStrength, servingStrengthUnit, servingUnits,
        form: notes, divisible: divisible == null ? undefined : divisible, language,
      })
    : null;

  const addButton = (
    <TouchableOpacity style={s.addBtn} onPress={openAdd} accessibilityRole="button">
      <Text style={s.addBtnText} maxFontSizeMultiplier={addCap}>{t('protocols_add')}</Text>
    </TouchableOpacity>
  );
  // AS-1b: the title's words measured in the title's own style, one per line, out of the flow and
  // never shown or read (lib/searchCorner titleFits); drawn inside the corner slot.
  const titleMeasure = <WordsMeasure title={t('protocols_title')} style={s.headerTitle} onWords={onTitleWords} />;
  // AS-22: the add label, uncapped, on one line (leadingCap); out of the flow beside the title.
  const addMeasure = <LineMeasure text={t('protocols_add')} style={s.addBtnText} onWidth={onAddLabel} />;
  // A unit choice sits beside its number field: the shared bar fills the other half of the row.
  const unitSeg = (units, value, setter, suffix = '') => (
    <SegmentedBar style={s.unitBar} items={units.map(u => ({ key: u, label: `${unitText(u, language)}${suffix}` }))} value={value} onChange={setter} />
  );
  const iosPicker = Platform.OS === 'ios';
  // The time wheel follows the user's clock (Settings 12h / 24h, else the language), and its
  // AM / PM words are the locale's own (lib/timeFormat).
  const wheel12h = !/13/.test(formatTime('13:00', language, timeFormat));
  const dayParts = [
    formatTime('09:00', language, '12h').replace(/\d{1,2}[:.]\d{2}/, '').trim() || 'AM',
    formatTime('21:00', language, '12h').replace(/\d{1,2}[:.]\d{2}/, '').trim() || 'PM',
  ];

  return (
    <SafeAreaView style={s.container} edges={TAB_SCREEN_EDGES}>
      {/* S-26 book layout: two pages when the window is wide (BK-4). The sheets below sit
          outside this switch, so a fold or unfold never closes them (BK-10, BK-11). */}
      {book ? (
        <BookPanes
          rightKey={bookProtocol ? String(bookProtocol.id) : 'none'}
          left={
            <>
              <View style={s.header}>
                <Text style={titleCap} accessibilityRole="header">{t('protocols_title')}</Text>
                {addMeasure}
                <SearchCorner tab="Protocols" leading={addButton} offsetTop={PROTOCOLS_HEADER_TOP} alignEnd={titleStacked} onSlotLayout={onTitleSlot} measure={titleMeasure} />
              </View>
              <ScrollView ref={leftListRef} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} style={s.scroll} contentContainerStyle={s.centered}>
                {protocols.length === 0 && !loading && emptyState}
                {protocols.length > 0 && sortPills}
                {protocols.length > 0 && listCards}
                {protocols.length === 0 && !loading && <View style={s.archivePush} />}
                {archiveZone}
                <View style={s.bottomPad} />
              </ScrollView>
            </>
          }
          right={searchPageOn ? <AppSearchScreen embedded tab="Protocols" /> : insPage ? (
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} style={s.scroll} contentContainerStyle={s.centered}>
              {renderInsulinPage()}
              <View style={s.bottomPad} />
            </ScrollView>
          ) : bookProtocol ? (
            <>
              <View style={[s.header, s.headerEnd]}>
                {!isEnded(bookProtocol) ? (
                  <TouchableOpacity style={s.addBtn} onPress={() => { claimBookProtocol(bookProtocol.id); openEdit(bookProtocol); }} accessibilityRole="button">
                    <WholeWordText style={s.addBtnText}>{t('protocols_edit')}</WholeWordText>
                  </TouchableOpacity>
                ) : null}
              </View>
              <ScrollView {...detailLift.scrollProps} showsVerticalScrollIndicator={false} style={s.scroll} contentContainerStyle={s.centered}>
                {renderDetail(bookProtocol, true)}
                <View style={s.bottomPad} />
                {detailLift.spacer}
              </ScrollView>
            </>
          ) : null}
        />
      ) : (
      <>
      <View style={view === 'heroes' ? s.header : s.navrow}>
        {view === 'detail' ? (
          <>
            <TouchableOpacity style={s.backBtn} onPress={closeProtocol} accessibilityRole="button" hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <View style={s.backChev}><RowChevron color={colors.ink} /></View>
              <WholeWordText style={s.backText}>{t('today_protocols')}</WholeWordText>
            </TouchableOpacity>
            {!isEnded(openProtocol) ? (
              <TouchableOpacity style={s.addBtn} onPress={() => openEdit(openProtocol)} accessibilityRole="button">
                <WholeWordText style={s.addBtnText}>{t('protocols_edit')}</WholeWordText>
              </TouchableOpacity>
            ) : null}
          </>
        ) : view === 'insulins' ? (
          <TouchableOpacity style={s.backBtn} onPress={() => setInsPage(false)} accessibilityRole="button" hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <View style={s.backChev}><RowChevron color={colors.ink} /></View>
            <WholeWordText style={s.backText}>{t('today_protocols')}</WholeWordText>
          </TouchableOpacity>
        ) : view === 'list' ? (
          <TouchableOpacity style={s.backBtn} onPress={() => setShowList(false)} accessibilityRole="button" hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <View style={s.backChev}><RowChevron color={colors.ink} /></View>
            <WholeWordText style={s.backText}>{t('protocols_title')}</WholeWordText>
          </TouchableOpacity>
        ) : (
          <>
            <Text style={titleCap}>{t('protocols_title')}</Text>
            {addMeasure}
            {/* App search B2: the magnifier keeps the corner, "+ Adicionar" sits just left of it. */}
            <SearchCorner tab="Protocols" leading={addButton} offsetTop={PROTOCOLS_HEADER_TOP} alignEnd={titleStacked} onSlotLayout={onTitleSlot} measure={titleMeasure} />
          </>
        )}
      </View>

      <ScrollView {...detailLift.scrollProps} showsVerticalScrollIndicator={false} style={s.scroll} contentContainerStyle={s.centered}>
        {view === 'heroes' && protocols.length > 0 && (() => {
          const low = protocols.filter(p => (p.type === 'oral' ? bottleState(p).low : (vialsByProtocol[p.id] && supplyState(vialsByProtocol[p.id], p).low))).map(p => (p.compound_id ? t(p.compound_id) : p.name));
          // Part 1: the last completed dose under the counts (prototype "Last: TB-500 · Mon 7:42 PM").
          const lastP = lastLog ? protocols.find(p => p.id === lastLog.protocol_id) : null;
          const lastName = lastP ? protocolName(lastP) : (lastLog && protocolDisplayName({ compound_id: lastLog.protocol_compound_id, name: lastLog.protocol_name }, t)) || '';
          const lastLine = lastLog && lastName
            ? t('protocols_log_last').replace('{name}', lastName).replace('{when}', lastLogWhen(lastLog.logged_at, new Date(), language, (hm) => formatTime(hm, language, timeFormat)))
            : null;
          // One source for the number and the names (the free-plan count rule, DI-8): N ativos lists N names.
          const hubList = hubEntries(protocols, protocolName, t('ins_group_title'));
          return (
            <View style={s.heroes}>
              <TouchableOpacity style={s.hero} activeOpacity={0.75} onPress={() => setShowList(true)} accessibilityRole="button">
                <View style={s.heroHead}>
                  <FeatureIcon name="type_vial" size={22} color={colors.ink2} />
                  <WholeWordText style={s.heroTitle}>{t('today_protocols')}</WholeWordText>
                  <RowChevron color={colors.tick} />
                </View>
                <View style={s.heroBig}>
                  <WholeWordText style={s.heroNum}>{hubList.length}</WholeWordText>
                  <WholeWordText style={s.heroUnit}>{t('protocols_active')}</WholeWordText>
                </View>
                <View style={s.heroNames}>
                  {hubList.map(p => (
                    <View key={p.key} style={s.heroNameRow}>
                      <View style={[s.heroDot, { backgroundColor: displayColor(p.color) || colors.data }]} />
                      <WholeWordText style={s.heroName}>{p.name}</WholeWordText>
                    </View>
                  ))}
                </View>
                {low.length > 0 && (
                  <View style={s.heroLowRow}>
                    <View style={[s.heroDot, { backgroundColor: colors.attention }]} />
                    <WholeWordText style={s.heroLow}>{t('today_alert_supply_list').replace('{names}', low.join(', '))}</WholeWordText>
                  </View>
                )}
              </TouchableOpacity>
              <TouchableOpacity style={s.hero} activeOpacity={0.75} onPress={() => navigation.navigate('Log')} accessibilityRole="button">
                <View style={s.heroHead}>
                  <FeatureIcon name="journal" size={22} color={colors.ink2} />
                  <WholeWordText style={s.heroTitle}>{t('log_title')}</WholeWordText>
                  <RowChevron color={colors.tick} />
                </View>
                <View style={s.trio}>
                  {[['Taken', 'log_taken', colors.ok], ['Skipped', 'log_skipped', colors.ink2], ['Missed', 'log_missed', colors.risk]].map(([k, key, col]) => (
                    <View key={k} style={s.trioCell} onLayout={k === 'Taken' ? onTrioLayout : undefined}>
                      <WholeWordText style={s.trioNum}>{logCounts[k]}</WholeWordText>
                      <View style={s.trioLabelRow}>
                        <View style={[s.heroDotSm, { backgroundColor: col }]} />
                        <Text style={s.trioLabel} maxFontSizeMultiplier={trioCap}>{t(key)}</Text>
                        {fontScale > 1 ? <LineMeasure text={t(key)} style={s.trioLabel} onWidth={onTrioWord(k)} /> : null}
                      </View>
                    </View>
                  ))}
                </View>
                {lastLine ? <WholeWordText style={s.heroLast}>{lastLine}</WholeWordText> : null}
              </TouchableOpacity>
            </View>
          );
        })()}

        {view === 'list' && (
          <View style={s.hrow}>
            <WholeWordText style={s.listTitle} accessibilityRole="header">{t('today_protocols')}</WholeWordText>
            {addButton}
          </View>
        )}

        {view !== 'detail' && protocols.length === 0 && !loading && emptyState}

        {view === 'list' && protocols.length > 0 && sortPills}

        {view === 'list' && protocols.length > 0 && listCards}

        {/* At the bottom of the list; with no protocol left it sits at the foot of the screen, under
            the empty state, so the last deleted protocol can still be restored. */}
        {(view === 'list' || view === 'heroes') && protocols.length === 0 && !loading && <View style={s.archivePush} />}
        {(view === 'list' || (view === 'heroes' && protocols.length === 0)) && archiveZone}

        {view === 'detail' && renderDetail(openProtocol, false)}

        {view === 'insulins' && renderInsulinPage()}

        <View style={s.bottomPad} />
        {detailLift.spacer}
      </ScrollView>
      </>
      )}

      {trashBar}

      {/* Delete / limit / log past doses: held back until the add sheet is gone. */}
      <DTSheet config={wizardPresented ? null : screenSheet} onClose={() => setScreenSheet(null)} />

      {/* A-132 / AD-80: the "New vial" window (the same one as Today's; a ready-to-use vial asks the
          new box's month/year) and the "Edit vial" window. */}
      <NewVialPrompt
        visible={!!newVialFor}
        mode={newVialMode}
        protocol={newVialFor}
        protocolName={newVialFor ? protocolDisplayName(newVialFor, t) : null}
        oldVial={newVialFor ? vialsByProtocol[newVialFor.id] : null}
        onSecondary={() => setNewVialFor(null)}
        onPrimary={saveNewVial}
        onEnd={endFromNewVialWindow}
        sheet={newVialSheet}
        onSheetClose={() => setNewVialSheet(null)}
      />
      <EditVialPrompt
        visible={!!editVialFor}
        protocol={editVialFor}
        protocolName={editVialFor ? protocolDisplayName(editVialFor, t) : null}
        vial={editVialFor ? vialsByProtocol[editVialFor.id] : null}
        onCancel={() => setEditVialFor(null)}
        onSave={saveVialEdit}
        sheet={editVialSheet}
        onSheetClose={() => setEditVialSheet(null)}
      />

      {/* Part 18: a free-feature explainer on the first visit (never over the add / edit sheet). */}
      {!showModal && !wizardPresented && !newVialFor && !editVialFor && <FeatureExplainerGate candidates={protocolExplainers} />}

      {/* The enlarged syringe, held here so a fold or unfold never closes it (BK-10). */}
      <SyringeZoomSheet p={zoomProtocol} visible={zoom.open} onClose={() => setZoom(z => ({ ...z, open: false }))} t={t} />
      {/* A-121: the "Termina em" wheel, held here so a fold or unfold never closes it (SG-30). */}
      <EndDateSheet visible={!showModal && !!endSheet && endSheet.mode === 'page'} onClose={() => setEndSheet(null)} {...endSheetProps} />

      <Modal
        visible={showModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onDismiss={() => setWizardPresented(false)}
        onRequestClose={() => {
          // The assistant open: back / swipe-down returns to the form with every answer kept
          // (AP-16; senior review 2026-10-03, MED 6).
          if (assistant) { if (assistantCloseRef.current) assistantCloseRef.current(); return; }
          if (insulinFlow) { closeInsulinFlow(); return; } // the insulin path: back closes it
          // Android system back (edge-swipe / nav-bar button): step back, or close
          // from the first step — mirrors the footer Back, so it's reachable
          // without hitting the top of the screen.
          if (step > 1) setStep(step - 1);
          else cancelWizard();
        }}
      >
        <SafeAreaView style={s.modal}>
          <View style={editorKb.lift ? [EDITOR_FLEX, { paddingBottom: editorLiftBottom }] : EDITOR_FLEX} onLayout={editorKb.onLayout}>
          {insulinFlow ? (
            // Insulin diary creation path (DI-1..DI-9), in this window.
            <InsulinCreateFlow
              visible={!!insulinFlow}
              start={insulinFlow.start}
              addingToDiary={hasActiveInsulin(protocols)}
              activeIds={activeInsulinKeys(protocols).ids}
              userId={null}
              onCreate={createInsulins}
              onClose={closeInsulinFlow}
            />
          ) : assistant ? (
            <ProtocolAssistant
              key={assistant.door}
              door={assistant.door}
              form={currentForm()}
              ctx={{ touched: Array.from(touchedRef.current), visitedStep, mixedOn: skipVial ? null : formMixedOn(), skipVial, timeFormat, editing: !!editingId }}
              registerClose={(fn) => { assistantCloseRef.current = fn; }}
              catalog={assistantCatalog()}
              t={t}
              language={language}
              scanLabel={extractVialLabel}
              askConsent={assistantConsent}
              purposeFor={purposeFor}
              insulinNoName={insulinNo}
              onFinish={(kind, result) => (kind === 'insulin' ? finishAssistantInsulin(result) : finishAssistant(kind, result))}
            />
          ) : (
          <View style={EDITOR_FLEX}>
          {/* Cancel top-left, the title, Save top-right while editing (approved 2026-09-29). */}
          <View style={s.wnav}>
            <TouchableOpacity style={s.wnavSide} onPress={cancelWizard} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} accessibilityRole="button">
              <Text style={s.wnavCancel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{t('cancel')}</Text>
            </TouchableOpacity>
            <Text style={s.wnavTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{editingId ? t('protocols_edit_protocol') : t('protocols_new_protocol')}</Text>
            {editingId ? (
              <TouchableOpacity style={[s.wnavSide, s.wnavRight]} onPress={saveProtocol} disabled={saving} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} accessibilityRole="button" accessibilityState={{ disabled: saving, busy: saving }}>
                {/* A-134: Save keeps its own word while saving and dims (the long "Wird gespeichert..." could not fit). */}
                <Text style={[s.wnavSave, saving && s.wnavSaveOff]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{t('save')}</Text>
              </TouchableOpacity>
            ) : <View style={s.wnavSide} />}
          </View>

          <View style={s.prog}>
            {Array.from({ length: totalSteps }).map((_, i) => (
              <View key={i} style={[s.progSeg, i < step && s.progSegOn]} />
            ))}
          </View>

          <ScrollView {...editorKb.scrollProps} ref={editorScrollRef} style={s.modalBody} onLayout={(e) => { editorViewH.current = e.nativeEvent.layout.height; if (editorKb.scrollProps.onLayout) editorKb.scrollProps.onLayout(e); }} contentContainerStyle={s.wiz} showsVerticalScrollIndicator={false}>

            {step === 1 && (
              <>
                {!editingId && (
                  <>
                    {aiDoor(firstDoor, firstDoor === 'build' ? 'ap_door_build_sub' : 'ap_door_finish_sub')}
                    {firstDoor === 'build' && <WholeWordText style={[s.footC3, s.flush, s.aiDoorOr]}>{t('ap_door_or_form')}</WholeWordText>}
                  </>
                )}
                <View style={s.wt}>
                  <WholeWordText style={s.wtTitle}>{editingId ? t('protocols_edit_compound') : t('protocols_step_name')}</WholeWordText>
                  <WholeWordText style={s.wtSub}>{t('protocols_step_name_sub')}</WholeWordText>
                </View>

                <Fld s={s} label={t('protocols_type')}>
                  <View style={s.tiles}>
                    {[
                      { val: 'recon', icon: 'type_vial', label: t('protocols_lyophilized'), sub: t('protocols_mix_with_water') },
                      { val: 'rtu', icon: 'syringe', label: t('protocols_rtu'), sub: t('protocols_pre_mixed') },
                      { val: 'oral', icon: 'type_capsule', label: t('protocols_oral'), sub: t('protocols_supplement') },
                      // DI-1: the insulin card (wizard-only; saved as type 'rtu' with is_insulin, lib/insulinCreate).
                      ...(!editingId ? [{ val: 'insulin', icon: 'droplet', label: t('ins_type_title'), sub: t('ins_type_sub') }] : []),
                    ].map((typeOpt) => {
                      const on = type === typeOpt.val;
                      return (
                        <TouchableOpacity
                          key={typeOpt.val}
                          style={[s.tile, !editingId && s.tileWide, on && s.tileOn]}
                          onPress={() => {
                            if (typeOpt.val === 'insulin') { openInsulinFlow(null); return; }
                            // DI-8: at the free limit with the diary open, only the Insulina card goes on.
                            if (insulinOnlyFree && !editingId) { closeWizard(); promptUpgrade(); return; }
                            setType(typeOpt.val);
                            touch('type');
                            setSyringeSize((sz) => allowedSyringe(typeOpt.val, sz));
                            setName('');
                            setCompoundId(null);
                            setSearchQuery('');
                            setShowSuggestions(false);
                          }}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: on }}
                        >
                          <FeatureIcon name={typeOpt.icon} size={26} color={on ? colors.ink : colors.ink2} />
                          <WholeWordText style={[s.tileLabel, on && s.tileLabelOn]}>{typeOpt.label}</WholeWordText>
                          <WholeWordText style={s.tileSub}>{typeOpt.sub}</WholeWordText>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </Fld>

                <View ref={nameBlockRef} onLayout={(e) => { nameBlockY.current = e.nativeEvent.layout.y; }}>
                <Fld s={s} label={t('protocols_compound_name')}>
                  {compoundId && BLEND_IDS.includes(compoundId) && (
                    <WholeWordText style={s.footC2}>{t('blend_curve_note')}</WholeWordText>
                  )}
                  {compoundId && compoundId.startsWith('rtu_insulin_') && (
                    <WholeWordText style={s.footC2}>{t('insulin_no_curve_note')}</WholeWordText>
                  )}
                  <WInput
                    s={s} c={colors}
                    placeholder={t('protocols_name_placeholder')}
                    value={searchQuery}
                    onChangeText={(text) => {
                      setSearchQuery(text);
                      // Select-first: nothing is committed until the user taps a
                      // suggestion or the "add" row.
                      setName('');
                      setCompoundId(null);
                      setShowSuggestions(true);
                    }}
                    onFocus={() => setShowSuggestions(true)}
                    autoCorrect={false}
                  />

                  {showSuggestions && (() => {
                    // Blank until the user types — the app never surfaces a compound
                    // unprompted. Matching here is spelling help, not a suggestion.
                    if (searchQuery.trim().length < 2) return null;
                    const sugg = getFilteredSuggestions();
                    const showAdd = !!(searchQuery && searchQuery.trim()) && !queryMatchesExisting();
                    if (sugg.length === 0 && !showAdd) return null;
                    return (
                      <View style={s.sugg}>
                        {sugg.slice(0, 8).map((item, i) => {
                          const comp = blendComposition(item.key, t);
                          return (
                            <TouchableOpacity
                              key={item.key}
                              style={[s.suggRow, i > 0 && s.suggSep]}
                              onPressIn={() => selectCompound(item)}
                            >
                              <View style={s.suggMain}>
                                <WholeWordText style={s.suggText}>{item.label}</WholeWordText>
                                {comp && (
                                  <WholeWordText style={s.suggSub}>{comp} · {t('blend_varies_hint')}</WholeWordText>
                                )}
                              </View>
                              {compoundId === item.key ? <CheckMark size={18} color={colors.ink} /> : null}
                            </TouchableOpacity>
                          );
                        })}
                        {sugg.length > 8 && (
                          <View style={[s.suggRow, s.suggSep]}>
                            <WholeWordText style={s.suggSub}>+{sugg.length - 8} {t('protocols_more_results')}</WholeWordText>
                          </View>
                        )}
                        {showAdd && (
                          <TouchableOpacity
                            style={[s.suggRow, sugg.length > 0 && s.suggSep]}
                            onPressIn={addCustomCompound}
                          >
                            <WholeWordText style={s.suggAdd}>
                              {t('protocols_add_custom').replace('{name}', searchQuery.trim())}
                            </WholeWordText>
                          </TouchableOpacity>
                        )}
                      </View>
                    );
                  })()}
                </Fld>
                </View>

                {name && !compoundId ? (
                  <WholeWordText style={[s.footAttn, s.flush]}>{t('protocols_custom_hint')}</WholeWordText>
                ) : null}
                {/* DI-9 (picture screen 4): an unknown typed name asks "É uma insulina?" on its own line
                    under the field, never beside it. Sim → the insulin path; Não → as today. */}
                {insQShown ? (
                  <View style={s.insQ} ref={insQRef} onLayout={() => { setTimeout(scrollNameBlock, 200); }}>
                    <WholeWordText style={s.insQTitle}>{t('ins_q_title')}</WholeWordText>
                    <View style={s.insQRow}>
                      <TouchableOpacity style={s.insQBtn} onPress={() => openInsulinFlow(startFromName({ name: insQName }, { catalogInsulinForName }))} accessibilityRole="button">
                        <WholeWordText style={s.insQBtnText}>{t('ins_q_yes')}</WholeWordText>
                      </TouchableOpacity>
                      <TouchableOpacity style={s.insQBtn} onPress={() => setInsulinNo(insQName)} accessibilityRole="button">
                        <WholeWordText style={s.insQBtnText}>{t('ins_q_no')}</WholeWordText>
                      </TouchableOpacity>
                    </View>
                    <WholeWordText style={s.insQHint}>{t('ins_q_hint')}</WholeWordText>
                  </View>
                ) : null}
                <WholeWordText style={[s.footC3, s.flush]}>{t('protocols_spelling_note')}</WholeWordText>

                {/* PQ-1: "Para que você usa {produto}?" right after the product, once one is chosen. */}
                {name ? (
                  <PurposeTiles key={type + ':' + (compoundId || name)} name={name} compoundId={compoundId} ordered={purposeFor({ type, compoundId, name, times: reminderTimes })} value={goals} onToggle={toggleGoal} t={t} />
                ) : null}
              </>
            )}

            {step === 2 && (() => {
              // Colors already taken by *other* active protocols (exclude the one
              // being edited so its own color isn't flagged against itself).
              const usedColors = new Set(
                protocols.filter(p => p.id !== editingId && p.color).map(p => displayColor(p.color))
              );
              return (
                <>
                  {!editingId && aiDoor('finish', 'ap_door_finish_sub')}
                  <View style={s.wt}>
                    <WholeWordText style={s.wtTitle}>{t('protocols_step_color')}</WholeWordText>
                    <WholeWordText style={s.wtSub}>{t('protocols_step_color_sub')}</WholeWordText>
                  </View>
                  <View style={s.prev}>
                    <View style={[s.prevDot, { backgroundColor: color }]} />
                    <WholeWordText style={s.prevName}>{name || t('protocols_your_compound')}</WholeWordText>
                    {colorNameKey(color) ? <WholeWordText style={s.prevSub}>{t(colorNameKey(color))}</WholeWordText> : null}
                  </View>
                  <View style={s.swatches}>
                    {PALETTE.map(({ hex: col }) => {
                      const on = sameColor(color, col);
                      return (
                        <View key={col} style={s.swCell}>
                          <TouchableOpacity
                            style={s.swHit}
                            onPress={() => setColor(col)}
                            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                            accessibilityRole="radio"
                            accessibilityState={{ selected: on }}
                            accessibilityLabel={t(colorNameKey(col))}
                          >
                            {on && <View style={s.swRingOn} />}
                            <View style={[s.sw, { backgroundColor: col }]} />
                            {usedColors.has(col) && <View style={s.usedMk} />}
                          </TouchableOpacity>
                        </View>
                      );
                    })}
                  </View>
                  {usedColors.size > 0 && (
                    <View style={s.legendRow}>
                      <View style={[s.usedMk, s.usedMkInline]} />
                      <WholeWordText style={[s.footC2, s.flush, { flex: 1 }]}>{t('protocols_color_in_use_legend').replace(/^●\s*/, '')}</WholeWordText>
                    </View>
                  )}
                  {usedColors.has(color) && <WarnBox s={s} text={t('protocols_color_dup_warning')} />}
                  <WholeWordText style={[s.footC2, s.flush]}>{t('protocols_color_tip')}</WholeWordText>
                </>
              );
            })()}

            {step === 3 && (
              <>
                {!editingId && aiDoor('dose', 'ap_door_dose_sub')}
                <View style={s.wt}>
                  <WholeWordText style={s.wtTitle}>{t('protocols_step_dose')}</WholeWordText>
                  <WholeWordText style={s.wtSub}>{t('protocols_step_dose_sub')}</WholeWordText>
                </View>

                {type !== 'oral' && vialScanned && <WarnBox s={s} text={t('vial_scan_review')} />}
                {type !== 'oral' && (
                  <TouchableOpacity
                    style={s.obtn2}
                    onPress={handleVialScanPress}
                    disabled={vialScanning}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                  >
                    {vialScanning ? (
                      <ActivityIndicator size="small" color={colors.ink} />
                    ) : (
                      <FeatureIcon name="scan" size={20} color={colors.ink} />
                    )}
                    <WholeWordText style={s.obtn2Text}>
                      {vialScanning ? t('vial_scan_scanning') : t('vial_scan_cta')}
                    </WholeWordText>
                  </TouchableOpacity>
                )}

                {type === 'oral' && (
                  <>
                    <Fld s={s} label={t('protocols_dose_amount')}>
                      <View style={s.inrow}>
                        <WInput s={s} c={colors} style={s.inrowInput} placeholder={`${t('protocols_eg')} 500`} keyboardType="numeric" value={dose} onChangeText={setDose} />
                        {unitSeg(['mg', 'mcg', 'IU', 'g'], doseUnit, setDoseUnit)}
                      </View>
                    </Fld>
                    <Fld s={s} label={t('protocols_form')}>
                      <View style={s.pills}>
                        {[
                          { val: 'Capsule', key: 'protocols_capsule' },
                          { val: 'Tablet', key: 'protocols_tablet' },
                          { val: 'Powder', key: 'protocols_powder' },
                          { val: 'Liquid', key: 'protocols_liquid' },
                          { val: 'Gummy', key: 'protocols_gummy' },
                          { val: 'Softgel', key: 'protocols_softgel' },
                        ].map((formType) => (
                          <Pill key={formType.val} s={s} label={t(formType.key)} on={notes === formType.val} onPress={() => setNotes(notes === formType.val ? '' : formType.val)} />
                        ))}
                      </View>
                    </Fld>
                    {['Capsule', 'Tablet', 'Softgel', 'Gummy'].includes(notes) && (
                      <Fld s={s} label={t('protocols_divisible_q')}>
                        {/* Optional: tapping the chosen answer clears it (as before). */}
                        <SegmentedBar
                          allowDeselect
                          items={[
                            { key: 'yes', label: t('protocols_divisible_yes') },
                            { key: 'no', label: t('protocols_divisible_no') },
                          ]}
                          value={divisible === true ? 'yes' : divisible === false ? 'no' : null}
                          onChange={(k) => setDivisible(k === 'yes' ? true : k === 'no' ? false : null)}
                        />
                      </Fld>
                    )}
                    <Fld s={s} label={t('protocols_serving_strength')} hint={t('protocols_serving_strength_hint')}>
                      <View style={s.inrow}>
                        <WInput s={s} c={colors} style={s.inrowInput} placeholder={`${t('protocols_eg')} 1600`} keyboardType="numeric" value={servingStrength} onChangeText={setServingStrength} />
                        {unitSeg(['mg', 'mcg', 'IU', 'g'], servingStrengthUnit, setServingStrengthUnit)}
                      </View>
                    </Fld>
                    <Fld s={s} label={t('protocols_serving_units')} hint={t('protocols_serving_units_hint')}>
                      <WInput s={s} c={colors} placeholder="1" keyboardType="numeric" value={servingUnits} onChangeText={setServingUnits} />
                    </Fld>
                    <Fld s={s} label={t('protocols_container_units')} hint={t('protocols_container_units_hint')} onLayout={focusContainerField}>
                      <WInput ref={containerInputRef} s={s} c={colors} placeholder={`${t('protocols_eg')} 60`} keyboardType="numeric" value={containerUnits} onChangeText={setContainerUnits} />
                    </Fld>
                  </>
                )}

                {type === 'recon' && (
                  <>
                    <Fld s={s} label={t('protocols_compound_amount')}>
                      <View style={s.inrow}>
                        <WInput s={s} c={colors} style={s.inrowInput} placeholder={`${t('protocols_eg')} 5`} keyboardType="numeric" value={amount} onChangeText={setAmount} />
                        {unitSeg(['mg', 'mcg', 'IU'], unit, setUnit)}
                      </View>
                    </Fld>
                    <Fld s={s} label={t('protocols_diluent')}>
                      <View style={s.pills}>
                        {DILUENT_OPTIONS.map((opt) => (
                          <Pill key={opt.val} s={s} label={t(opt.key)} on={diluentChoice === opt.val} onPress={() => setDiluentChoice(diluentChoice === opt.val ? '' : opt.val)} />
                        ))}
                      </View>
                      {diluentChoice === 'other' && (
                        <WInput s={s} c={colors} placeholder={t('protocols_diluent_other_placeholder')} value={diluentOther} onChangeText={setDiluentOther} />
                      )}
                    </Fld>
                    <Fld s={s} label={t('protocols_diluent_amount')} hint={t('protocols_steps_05')}>
                      <View style={s.stepper}>
                        <TouchableOpacity style={s.stepperBtn} onPress={() => adjustWater(-1)} accessibilityRole="button" accessibilityLabel="−0.5 ml">
                          <StepGlyph color={colors.ink} />
                        </TouchableOpacity>
                        <View style={s.stepperVal}>
                          <TextInput
                            style={s.stepperValInput}
                            value={String(water || '')}
                            onChangeText={(v) => { touch('water'); setWater(v.replace(/[^0-9.,]/g, '')); }}
                            onBlur={() => { const n = parseDecimal(water, language); setWater(inputNumber(!(n > 0) ? 0.5 : Math.max(0.5, n), language)); }}
                            keyboardType="decimal-pad"
                            selectTextOnFocus
                            placeholder={decimalText('0.5', language)}
                            placeholderTextColor={colors.ink3}
                            textAlign="center"
                          />
                          <WholeWordText style={s.stepperValUnit}>ml</WholeWordText>
                        </View>
                        <TouchableOpacity style={s.stepperBtn} onPress={() => adjustWater(1)} accessibilityRole="button" accessibilityLabel="+0.5 ml">
                          <StepGlyph plus color={colors.ink} />
                        </TouchableOpacity>
                      </View>
                    </Fld>
                    <Fld s={s} label={doseLabel} labelExtra={doseQ} hint={t('protocols_dose_hint')}>
                      <View style={s.inrow}>
                        <WInput s={s} c={colors} style={s.inrowInput} placeholder={`${t('protocols_eg')} ${decimalText('0.5', language)}`} keyboardType="numeric" value={dose} onChangeText={setDose} />
                        {unitSeg(['mg', 'mcg', 'IU'], doseUnit, setDoseUnit)}
                      </View>
                    </Fld>
                    {/* IU → mass converter. A trainer's protocol often reads
                        "10 IU" (syringe units) while the peptide is measured in mg.
                        Given the concentration (amount ÷ diluent) this shows the
                        real mass and can fill the dose — pure conversion, stored as
                        mass so all downstream math is unchanged. Folds (prototype .fold2). */}
                    {['mg', 'mcg'].includes(unit) && parseDecimal(amount, language) > 0 && parseDecimal(water, language) > 0 && (() => {
                      // Normalize the peptide amount to mg so the concentration is
                      // correct even when the vial is labeled in mcg.
                      const amountMg = unit === 'mcg' ? parseDecimal(amount, language) / 1000 : parseDecimal(amount, language);
                      const iuMassMg = massFromUnits(iuInput, amountMg, water, language);
                      const parts = iuMassMg != null ? massParts(iuMassMg) : null;
                      return (
                        <View style={s.fold2}>
                          <TouchableOpacity style={s.foldHead} onPress={() => setIuOpen(v => !v)} accessibilityRole="button" accessibilityState={{ expanded: iuOpen }}>
                            <WholeWordText style={s.foldTitle}>{t('protocols_iu_label')}</WholeWordText>
                            <FoldChevron open={iuOpen} color={colors.ink3} />
                          </TouchableOpacity>
                          {iuOpen && (
                            <>
                              <WholeWordText style={[s.footC2, s.flush]}>{t('protocols_iu_hint')}</WholeWordText>
                              <View style={s.inrow}>
                                <WInput s={s} c={colors} style={s.inrowInput} placeholder={`${t('protocols_eg')} 10`} keyboardType="numeric" value={iuInput} onChangeText={setIuInput} />
                                <Text style={s.bodyC2}>u</Text>
                              </View>
                              {parts && (
                                <View style={s.inrow}>
                                  <WholeWordText style={s.iuEquiv}>{`${iuInput} u = ${decimalText(parts.mcg, language)} mcg (${decimalText(parts.mg, language)} mg)`}</WholeWordText>
                                  <Pill
                                    s={s}
                                    label={t('protocols_iu_use')}
                                    onPress={() => {
                                      if (iuMassMg < 1) { setDose(inputNumber(parts.mcg, language)); setDoseUnit('mcg'); }
                                      else { setDose(inputNumber(parts.mg, language)); setDoseUnit('mg'); }
                                    }}
                                  />
                                </View>
                              )}
                            </>
                          )}
                        </View>
                      );
                    })()}
                    <Fld s={s} label={t('protocols_syringe_size_label')}>
                      <SegmentedBar
                        items={syringeGroups(type)[0].sizes.slice().reverse().map((sz) => ({ key: sz, label: `${decimalText(String(sz / 100), language)} ml · ${sz}u` }))}
                        value={syringeSize}
                        onChange={(v) => { touch('syringe'); setSyringeSize(v); }}
                      />
                    </Fld>
                  </>
                )}

                {type === 'rtu' && (
                  <>
                    <Fld s={s} label={doseLabel} labelExtra={doseQ} hint={t('protocols_dose_hint')}>
                      <View style={s.inrow}>
                        <WInput s={s} c={colors} style={s.inrowInput} placeholder={`${t('protocols_eg')} 100`} keyboardType="numeric" value={dose} onChangeText={setDose} />
                        {unitSeg(['mg', 'mcg', 'IU'], doseUnit, setDoseUnit)}
                      </View>
                    </Fld>
                    <Fld s={s} label={t('protocols_conc_optional')}>
                      <View style={s.inrow}>
                        <WInput s={s} c={colors} style={s.inrowInput} placeholder={`${t('protocols_eg')} 200`} keyboardType="numeric" value={concentration} onChangeText={setConcentration} />
                        {unitSeg(['mg', 'mcg', 'IU'], concentrationUnit, setConcentrationUnit, '/ml')}
                      </View>
                    </Fld>
                    <Fld s={s} label={t('protocols_syringe_size_label')} hint={isMlSyringe(syringeSize) ? t('ap_syr_ml_note') : null}>
                      <SyringePickerRow size={syringeSize} language={language} t={t} onPress={() => setSyrPickerOpen(true)} />
                    </Fld>
                    <Fld s={s} label={t('protocols_vial_size')} hint={t('protocols_vial_size_hint')}>
                      <WInput s={s} c={colors} placeholder={`${t('protocols_eg')} 10`} keyboardType="numeric" value={vialMl} onChangeText={setVialMl} />
                    </Fld>
                    <Fld s={s} label={t('protocols_vial_expiry')} hint={t('protocols_vial_expiry_hint')}>
                      <ScrollView keyboardShouldPersistTaps="handled" horizontal showsHorizontalScrollIndicator={false} style={s.hscrollWrap} contentContainerStyle={s.hscroll} {...expMonthRow.rowProps}>
                        {MONTH_KEYS.map((mk, idx) => (
                          <Pill key={mk} s={s} label={t(mk)} on={vialExpMonth === idx} onLayout={expMonthRow.itemLayout(idx)} onPress={() => setVialExpMonth(vialExpMonth === idx ? null : idx)} />
                        ))}
                      </ScrollView>
                      <ScrollView keyboardShouldPersistTaps="handled" horizontal showsHorizontalScrollIndicator={false} style={s.hscrollWrap} contentContainerStyle={s.hscroll}>
                        {[0, 1, 2, 3, 4, 5].map((o) => {
                          const y = new Date().getFullYear() + o;
                          return <Pill key={y} s={s} label={String(y)} on={vialExpYear === y} onPress={() => setVialExpYear(vialExpYear === y ? null : y)} />;
                        })}
                      </ScrollView>
                    </Fld>
                  </>
                )}

                {/* The live result (prototype liveHero). */}
                {type !== 'oral' && unitMismatch && <View style={s.live}><WarnBox s={s} text={t('protocols_unit_mismatch')} /></View>}
                {showLiveDraw && (
                  <View style={s.live} onLayout={(e) => setLiveW(e.nativeEvent.layout.width)}>
                    <View style={s.drawHead}>
                      <WholeWordText style={s.drawLabel}>{t('protocols_syringe_draw_to')}</WholeWordText>
                      <View style={s.bigRow}>
                        <WholeWordText style={[s.drawBig, drawOver && s.drawBigRisk]}>{decimalText(drawLive.ml ? trimZeros(drawLive.value) : drawLive.value, language)}</WholeWordText>
                        <WholeWordText style={s.drawBigUnit}>{drawLive.ml ? 'ml' : t('protocols_units')}</WholeWordText>
                      </View>
                    </View>
                    {liveW > 0 && (
                      <Pressable disabled={!drawOver} onPress={() => setExplainerOpen(true)} accessibilityRole={drawOver ? 'button' : undefined} accessibilityLabel={drawOver ? t('fx_title') : undefined}>
                        <SyringeScale units={Number(drawUnits)} size={syringeSize} width={liveW - 36} />
                      </Pressable>
                    )}
                    {!drawLive.ml && <WholeWordText style={s.liveMl}>{decimalText(trimZeros(drawML), language)} ml</WholeWordText>}
                    {!drawOver && smallDraw(drawUnits, syringeSize) && (
                      <WholeWordText style={s.smallDraw}>{t('protocols_small_draw').replace('{u}', decimalText(drawUnits, language))}</WholeWordText>
                    )}
                    {drawOver && (
                      <Pressable style={[s.warnbox, s.warnboxRisk]} onPress={() => setExplainerOpen(true)} accessible={false}>
                        <WholeWordText style={[s.warnText, s.warnTextRisk]}>{drawExceedsMsg}</WholeWordText>
                        <View style={s.warnLinks}>
                          {/* The box is a container for VoiceOver (it held the assistant link out of reach); "Why?" is its own button. */}
                          <TouchableOpacity style={s.warnLinkRow} onPress={() => setExplainerOpen(true)} accessibilityRole="button" hitSlop={{ top: 8, bottom: 8 }}>
                            <DecoratedText style={s.warnLink}>{t('ap_why')}</DecoratedText><RowChevron color={colors.risk} />
                          </TouchableOpacity>
                          <TouchableOpacity style={s.warnLinkRow} onPress={() => openAssistant('fit')} accessibilityRole="button" hitSlop={{ top: 8, bottom: 8 }}>
                            <DecoratedText style={s.warnLink}>{t('ap_door_fit')}</DecoratedText><RowChevron color={colors.risk} />
                          </TouchableOpacity>
                        </View>
                      </Pressable>
                    )}
                  </View>
                )}
                {wizServing && wizServing.unitMismatch && <View style={s.live}><WarnBox s={s} text={t('protocols_serving_unit_mismatch')} /></View>}
                {wizServing && wizServing.valid && (() => {
                  const r = wizServing;
                  const unitWord = (n) => t(servingPluralKey(r.unitKey, n, language));
                  const canShowAmount = !r.discrete || r.isAchievable;
                  return (
                    <View style={s.live}>
                      {canShowAmount ? (
                        <>
                          <WholeWordText style={s.drawLabel}>{t('protocols_syringe_based_on')}</WholeWordText>
                          <View style={s.bigRow}>
                            <WholeWordText style={s.drawBig}>{servingText(r.unitsNeeded, language)}</WholeWordText>
                            <WholeWordText style={s.drawBigUnit}>{unitWord(r.unitsNeeded)}</WholeWordText>
                          </View>
                        </>
                      ) : (
                        <WarnBox
                          s={s}
                          text={r.splittable
                            ? t('protocols_serving_not_half')
                            : t('protocols_serving_contains').replace('{strength}', decimalText(r.perUnitDose, language)).replace('{sunit}', doseUnit).replace('{ratio}', decimalText(r.ratio, language))}
                        />
                      )}
                      {r.nearest && (
                        <WholeWordText style={s.nearest}>
                          {r.nearest.lowUnits != null ? <>{servingText(r.nearest.lowUnits, language)}{'\u00A0'}{unitWord(r.nearest.lowUnits)} = {decimalText(r.nearest.lowDose, language)}{'\u00A0'}{unitText(doseUnit, language)} · </> : null}{servingText(r.nearest.highUnits, language)}{'\u00A0'}{unitWord(r.nearest.highUnits)} = {decimalText(r.nearest.highDose, language)}{'\u00A0'}{unitText(doseUnit, language)}
                        </WholeWordText>
                      )}
                    </View>
                  );
                })()}
                <WholeWordText style={[s.footC3, s.flush]}>{t('protocols_calc_disclaimer')}</WholeWordText>
              </>
            )}

            {step === 4 && (
              <>
                {!editingId && aiDoor('finish', 'ap_door_finish_sub')}
                <View style={s.wt}>
                  <WholeWordText style={s.wtTitle}>{t('protocols_step_schedule')}</WholeWordText>
                  <WholeWordText style={s.wtSub}>{t('protocols_step_schedule_sub')}</WholeWordText>
                </View>

                {/* 1 — First dose: quick pick, then custom date below */}
                <Fld s={s} label={t('protocols_first_dose')}>
                  <SegmentedBar
                    items={[
                      { key: 0, label: t('protocols_start_today') },
                      { key: 1, label: t('protocols_start_tomorrow') },
                    ]}
                    value={isStartOn(0) ? 0 : isStartOn(1) ? 1 : null}
                    onChange={setStartOffset}
                  />
                </Fld>
                {isStartOn(0) && dosesPerDay > 1 && <InfoBox s={s} text={t('protocols_first_dose_hint')} />}

                <Fld s={s} label={t('protocols_start_date')}>
                  <TouchableOpacity style={s.pickbtn} onPress={() => openPicker(showStartPicker, () => setShowStartPicker(true))} accessibilityRole="button">
                    <FeatureIcon name="calendar" size={18} color={colors.ink} />
                    <WholeWordText style={s.pickText}>{formatStartDate(startDate)}</WholeWordText>
                  </TouchableOpacity>
                  {!iosPicker && showStartPicker && (
                    <SystemPicker
                      {...pickerButtons(t)}
                      value={(() => { const d = new Date(startDate + 'T12:00:00'); return isNaN(d.getTime()) ? new Date() : d; })()}
                      mode="date"
                      display="default"
                      onChange={(event, d) => {
                        setShowStartPicker(false);
                        if (event.type === 'dismissed') return;
                        if (d) { touch('start'); setStartDate(isoDay(d, 0)); }
                      }}
                    />
                  )}
                </Fld>

                {/* 2 — Interval: every day, or Custom → type N days (any interval). */}
                <Fld s={s} label={t('protocols_how_often')}>
                  <SegmentedBar
                    items={[
                      { key: 'day', label: t('protocols_every_day') },
                      { key: 'custom', label: t('protocols_custom') },
                    ]}
                    value={customIntervalOpen || intervalDays !== 1 ? 'custom' : 'day'}
                    onChange={(k) => {
                      if (k === 'day') { setCustomIntervalOpen(false); handleIntervalChange(1); }
                      else { setCustomIntervalText(intervalDays !== 1 ? String(intervalDays) : ''); setCustomIntervalOpen(true); }
                    }}
                  />
                  {(customIntervalOpen || intervalDays !== 1) && (
                    <View style={[s.inrow, s.inrowLead]}>
                      <WholeWordText style={s.bodyInk}>{t('protocols_every_word')}</WholeWordText>
                      <WInput
                        s={s} c={colors}
                        style={s.intervalInput}
                        keyboardType="number-pad"
                        maxLength={3}
                        value={customIntervalText}
                        placeholder="14"
                        onChangeText={(v) => {
                          const digits = v.replace(/[^0-9]/g, '');
                          setCustomIntervalText(digits);
                          const n = parseInt(digits, 10);
                          if (Number.isFinite(n) && n > 0) handleIntervalChange(n);
                        }}
                      />
                      <WholeWordText style={s.bodyInk}>{t('protocols_days_word')}</WholeWordText>
                    </View>
                  )}
                </Fld>

                {/* 3 — Doses per day (only for interval <= 2) */}
                {intervalDays <= 2 && (
                  <Fld s={s} label={t('protocols_doses_per_day')}>
                    <SegmentedBar
                      items={[1, 2, 3].map(n => ({
                        key: n,
                        label: n === 1 ? t('protocols_once') : n === 2 ? t('protocols_twice') : t('protocols_three_times'),
                      }))}
                      value={dosesPerDay}
                      onChange={handleDosesPerDayChange}
                    />
                  </Fld>
                )}

                {/* 4 — Time pickers */}
                <Fld s={s} label={t('protocols_what_time')}>
                  <View style={s.pickCol}>
                    {reminderTimes.map((rt, idx) => (
                      <TouchableOpacity key={idx} style={s.pickbtn} onPress={() => openPicker(showTimePicker, () => openTimePicker(idx))} accessibilityRole="button" accessibilityLabel={timeRowLabel(rt, idx, reminderTimes.length, t, formatTimeAMPM)}>
                        <FeatureIcon name="clock" size={18} color={colors.ink} />
                        {reminderTimes.length > 1 && (
                          <WholeWordText style={s.pickTextC2}>{t('protocols_dose_label')} {idx + 1}</WholeWordText>
                        )}
                        {/* An empty slot (MF-6): "—" and "Escolha o horário" in the placeholder grey. */}
                        {isClockTime(rt) ? (
                          <WholeWordText style={s.pickTime}>{formatTimeAMPM(rt)}</WholeWordText>
                        ) : (
                          <>
                            <Text style={s.pickTime}>—</Text>
                            <WholeWordText style={s.pickPh} numberOfLines={1}>{t('protocols_time_missing_title')}</WholeWordText>
                          </>
                        )}
                      </TouchableOpacity>
                    ))}
                  </View>
                  {!iosPicker && showTimePicker && (
                    <SystemPicker
                      {...pickerButtons(t)}
                      value={timePickerValue()}
                      mode="time"
                      is24Hour={pickerIs24Hour(timeFormat, language)}
                      minuteInterval={1}
                      display="default"
                      onChange={onAndroidTime}
                    />
                  )}
                </Fld>

                {/* Blend composition — "what's in the vial". Blends only. A journal
                    label; it does NOT change the serum curve (which stays half-life only). */}
                {compoundId && BLEND_IDS.includes(compoundId) && (
                  <Fld s={s} label={t('protocols_composition_label')} hint={t('protocols_composition_hint')}>
                    <WInput s={s} c={colors} placeholder={t('protocols_composition_placeholder')} value={composition} onChangeText={setComposition} />
                  </Fld>
                )}

                {/* Free-text note — available on every protocol type */}
                <Fld s={s} label={t('protocols_notes_optional')}>
                  <WInput
                    s={s} c={colors}
                    style={s.winpMulti}
                    placeholder={type === 'oral' ? t('protocols_notes_placeholder_oral') : t('protocols_notes_placeholder')}
                    multiline
                    value={note}
                    onChangeText={setNote}
                  />
                </Fld>
              </>
            )}

            {step === 5 && type === 'recon' && !editingId && (
              <>
                {aiDoor('finish', 'ap_door_finish_sub')}
                <View style={s.wt}>
                  <WholeWordText style={s.wtTitle}>{t('protocols_step_vial')}</WholeWordText>
                  <WholeWordText style={s.wtSub}>{t('protocols_step_vial_sub')}</WholeWordText>
                </View>
                {!skipVial ? (
                  <>
                    <Fld s={s} label={t('protocols_date_mixed')}>
                      <ScrollView keyboardShouldPersistTaps="handled" horizontal showsHorizontalScrollIndicator={false} style={s.hscrollWrap} contentContainerStyle={s.hscroll} {...mixMonthRow.rowProps}>
                        {MONTH_KEYS.map((mk, idx) => (
                          <Pill key={mk} s={s} label={t(mk)} on={vialMonth === idx} onLayout={mixMonthRow.itemLayout(idx)} onPress={() => { touch('mixed'); setVialMonth(idx); }} />
                        ))}
                      </ScrollView>
                      <View style={s.inrow}>
                      <WholeWordText style={s.bodyC2}>{t('protocols_mix_day')}</WholeWordText>
                      <WInput
                        s={s} c={colors}
                        style={s.dayInput}
                        placeholder={t('protocols_day_dd')}
                        keyboardType="numeric"
                        maxLength={2}
                        value={vialDay}
                        onChangeText={(val) => {
                          const num = parseInt(val);
                          if (val === '' || (num >= 1 && num <= 31)) { touch('mixed'); setVialDay(val); }
                        }}
                      />
                      </View>
                    </Fld>
                    <Fld s={s} label={t('protocols_vial_valid')} hint={t('protocols_vial_valid_hint')}>
                      <WInput
                        s={s} c={colors}
                        placeholder={String(DEFAULT_VALID_DAYS)}
                        keyboardType="numeric"
                        maxLength={3}
                        value={vialValidDays}
                        onChangeText={(val) => { if (val === '' || /^\d+$/.test(val)) setVialValidDays(val); }}
                      />
                    </Fld>
                    {diluentChoice === 'bacteriostatic_water' ? <InfoBox s={s} text={t('protocols_bac_info')} /> : null}
                    <TouchableOpacity style={s.linkBtn} onPress={() => setSkipVial(true)} accessibilityRole="button">
                      <DecoratedText style={s.linkText}>{t('protocols_skip_vial')}</DecoratedText>
                    </TouchableOpacity>
                  </>
                ) : (
                  <>
                    <InfoBox s={s} text={t('protocols_skipped_msg')} />
                    <TouchableOpacity style={s.linkBtn} onPress={() => setSkipVial(false)} accessibilityRole="button">
                      <DecoratedText style={s.linkText}>{t('protocols_add_date').replace(/^←\s*/, '')}</DecoratedText>
                    </TouchableOpacity>
                  </>
                )}
                <RowsBlock
                  s={s}
                  style={s.blkD}
                  title={sentenceCase(t('protocols_summary'))}
                  rows={[
                    { label: t('protocols_compound_label'), value: name || '—' },
                    { label: t('protocols_amount_label'), value: amount ? `${decimalText(parseDecimal(amount, language), language)}\u00A0${unitText(unit, language)}` : '—' }, // as read and saved
                    { label: t('protocols_water_label'), value: water ? `${decimalText(trimZeros(water), language)} ml` : '—' },
                    { label: t('protocols_dose_label'), value: dose ? `${decimalText(parseDecimal(dose, language), language)}\u00A0${unitText(doseUnit, language)}` : '—' },
                    drawML && drawValid ? { label: t('protocols_draw_label'), value: `${decimalText(trimZeros(drawML), language)} ml (${decimalText(drawUnits, language)} ${t('protocols_units')})` } : null,
                    { label: t('protocols_frequency_label'), value: frequencyLabel(intervalDays) },
                  ]}
                />
              </>
            )}
          </ScrollView>

          {/* One-hand layout (founder 2026-12-12, ergonomia-polegar block 3): while editing, Save is also a
              full-width button at the bottom (same action and disabled state as the one top-right, which
              stays). On the last step the footer's own Save is already there. */}
          {editingId && step < totalSteps ? (
            <View style={s.wfootSave} testID="protocol-edit-save-footer">
              <TouchableOpacity style={[s.btn, s.btnPri, saving && s.wfootSaveOff]} onPress={saveProtocol} disabled={saving} accessibilityRole="button" accessibilityState={{ disabled: saving, busy: saving }}>
                <WholeWordText style={s.btnPriText}>{t('save')}</WholeWordText>
              </TouchableOpacity>
            </View>
          ) : null}
          {/* Footer (prototype .wfoot): Back as the secondary, Next / Save in ink. */}
          <View style={[s.wfoot, editingId && step < totalSteps && s.wfootUnder]}>
            {step > 1 ? (
              <TouchableOpacity style={[s.btn, s.btnSec, s.wfootSide]} onPress={() => setStep(step - 1)} accessibilityRole="button">
                <WholeWordText style={s.btnSecText}>{t('back')}</WholeWordText>
              </TouchableOpacity>
            ) : <View style={s.wfootSide} />}
            {step < totalSteps ? (
              <TouchableOpacity
                style={[s.btn, s.wfootMain, step === 3 && doseStepBlocked ? s.btnBlocked : s.btnPri]}
                onPress={goNext}
                accessibilityRole="button"
              >
                <WholeWordText style={step === 3 && doseStepBlocked ? s.btnBlockedText : s.btnPriText}>{t('next')}</WholeWordText>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity style={[s.btn, s.wfootMain, s.btnPri]} onPress={saveProtocol} disabled={saving} accessibilityRole="button">
                <WholeWordText style={s.btnPriText}>{saving ? t('protocols_saving') : t('save')}</WholeWordText>
              </TouchableOpacity>
            )}
          </View>
          </View>
          )}
          </View>

          {/* "Why it does not fit" (AP-12) and the Ready-to-use syringe list (AP-21, option B). */}
          <FitExplainer
            visible={explainerOpen && !!fitModel}
            model={fitModel}
            t={t}
            language={language}
            onClose={() => setExplainerOpen(false)}
            onSplit={chooseSplit}
            onAskAI={() => { setExplainerOpen(false); setTimeout(() => openAssistant('fit'), 450); }}
          />
          <SyringePickerSheet
            visible={syrPickerOpen}
            type={type}
            size={syringeSize}
            language={language}
            t={t}
            onPick={(sz) => { touch('syringe'); setSyringeSize(sz); }}
            onDone={() => setSyrPickerOpen(false)}
          />

          {/* Popups inside the add/edit sheet: notices, the photo choice, and the
              iPhone wheels in a DoseTrace bottom sheet. */}
          <DTSheet config={wizSheet} onClose={() => setWizSheet(null)} />
          <DoseFixSheet ask={doseAsk} onClose={() => setDoseAsk(null)} onChoose={(c) => { setDoseAsk(null); saveProtocol(c); }}
            onLink={async () => { setDoseAsk(null); const ok = await saveProtocol({ mode: 'now' }); if (ok) setTimeout(() => navigation.navigate('Log'), 350); }} />
          {/* A-121 SG-14: the start-after-end notice's "Mudar a data de fim" (inside the edit sheet). */}
          <EndDateSheet visible={showModal && !!endSheet && endSheet.mode === 'startAfter'} onClose={backFromEndDate} {...endSheetProps} />
          <DTActionSheet config={scanChoice} onClose={() => setScanChoice(null)} />
          {iosPicker && (
            <DTPickerSheet visible={showModal && showStartPicker} title={t('protocols_start_date')} doneLabel={t('done')} onDone={() => setShowStartPicker(false)}>
              {/* Part 18: the prototype wheel (short months, the chosen row bold on a band). */}
              <DTWheel
                columns={dateColumns(startDate, new Date(), MONTHS_SHORT[language] || MONTHS_SHORT.en)}
                onChange={(col, i) => { touch('start'); setStartDate(dateAfter(startDate, new Date(), col, i)); }}
              />
            </DTPickerSheet>
          )}
          {/* MF-9..MF-11: an empty slot opens at 12:00 with Done dimmed until the wheel is turned
              (turning saves, as before); Done only closes; a tap outside closes and writes nothing. */}
          {iosPicker && (
            <DTPickerSheet visible={showModal && showTimePicker} title={t('protocols_what_time')} doneLabel={t('done')}
              doneDisabled={timeDoneDisabled(reminderTimes[activeTimeIndex], timeWheel)}
              onDone={timeWheelDone}
              onCancel={() => setShowTimePicker(false)}
            >
              <DTWheel
                columns={timeColumns(wheelStartTime(reminderTimes[activeTimeIndex]), wheel12h, dayParts)}
                onInteract={(ev, col) => setTimeWheel((s) => wheelMotion(s, ev, col))}
                onChange={(col, i) => {
                  const hm = timeAfter(wheelStartTime(reminderTimes[activeTimeIndex]), wheel12h, col, i);
                  const [h, m] = hm.split(':').map(Number);
                  const d = new Date(); d.setHours(h, m, 0, 0);
                  applyPickedTime(d);
                }}
              />
            </DTPickerSheet>
          )}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const makeStyles = (c) => StyleSheet.create(protocolsGraduated(c));

// Graduated (DESIGN.md §2–§5, prototype.html My Protocols parts 1–3, approved
// 2026-09-29): ground screen, raised cards (radius 20–26, no border / shadow / tint),
// ink text in three steps, data blue only for the draw, outline tags, one ink action.
const protocolsGraduated = (c) => ({
  centered: { width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center', flexGrow: 1 }, // flexGrow: the archive's foot spacer
  container: { flex: 1, backgroundColor: c.ground },
  // My Protocols title row (prototype .scr top 6 + .hrow top 8; 14 to the first card)
  // App search B2 (2026-11-04): the row aligns to its top (HEADER_ROW) — the title keeps its place
  // (top 14) and wraps, the search corner (with "+ Adicionar" left of it) sits at the shared 8 pt.
  header: { flexDirection: 'row', alignItems: HEADER_ROW.alignItems, justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 14, paddingBottom: 14, backgroundColor: c.ground, gap: 12 },
  // back row on the list and the protocol screen (prototype .navrow: 44 high, centred; 14 below)
  navrow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, paddingHorizontal: 18, paddingTop: 6, marginBottom: 14, backgroundColor: c.ground, gap: 12 },
  headerEnd: { justifyContent: 'flex-end' }, // book right page: Edit only, no back (BK-4)
  // AS-1b: the title under the corner when its longest word cannot fit beside it (titleFits); the
  // right page's Edit row stays a row.
  headerStacked: { flexDirection: 'column-reverse', alignItems: 'stretch' },
  headerRowAgain: { flexDirection: 'row', alignItems: 'flex-start' },
  // The title's words, one per line, measured in the title's own style (never shown).
  headerTitle: { fontSize: 34, fontWeight: '700', color: c.ink, letterSpacing: -0.8, flexShrink: 1, minWidth: 0 },
  backBtn: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
  backChev: { transform: [{ scaleX: -1 }] }, // the row arrow mirrored (prototype .back svg)
  backText: { fontSize: 17, color: c.ink },
  addBtn: { minHeight: 40, borderRadius: 20, backgroundColor: c.act, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  addBtnText: { fontSize: 15, fontWeight: '700', color: c.onAct },
  scroll: { flex: 1, paddingHorizontal: 16 },
  bottomPad: { height: 24 }, // prototype .scr bottom 24

  // Heroes (approved, unchanged)
  heroes: { gap: 14 },
  hero: { backgroundColor: c.raised, borderRadius: 26, padding: 20, gap: 14 },
  heroHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  heroTitle: { flex: 1, fontSize: 22, fontWeight: '700', color: c.ink, letterSpacing: -0.22 },
  heroBig: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  heroNum: { fontSize: 56, fontWeight: '500', color: c.ink, letterSpacing: -1.5, fontVariant: ['tabular-nums'] },
  heroUnit: { fontSize: 17, color: c.ink2 },
  heroNames: { gap: 8 },
  heroNameRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  heroDot: { width: 9, height: 9, borderRadius: 5 },
  heroDotSm: { width: 7, height: 7, borderRadius: 4 },
  heroName: { fontSize: 17, color: c.ink },
  heroLowRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  heroLow: { fontSize: 15, color: c.ink, flex: 1 },
  heroLast: { fontSize: 15, lineHeight: 20, color: c.ink2, fontVariant: ['tabular-nums'] },
  trio: { flexDirection: 'row', gap: 8 },
  trioCell: { flex: 1, gap: 4 },
  trioNum: { fontSize: 34, fontWeight: '500', color: c.ink, letterSpacing: -1, fontVariant: ['tabular-nums'] },
  trioLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  trioLabel: { fontSize: 12, fontWeight: '500', color: c.ink2 },

  // Empty state
  emptyCard: { backgroundColor: c.raised, borderRadius: 24, padding: 24, alignItems: 'center', gap: 8, marginTop: 8 },
  emptyTitle: { fontSize: 22, fontWeight: '700', color: c.ink, textAlign: 'center', marginTop: 4 },
  emptySub: { fontSize: 15, color: c.ink2, textAlign: 'center' },
  emptyBtn: { alignSelf: 'stretch', marginTop: 12 },

  // List (prototype list() / pcard())
  hrow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, paddingHorizontal: 4, marginBottom: 14 },
  listTitle: { fontSize: 34, fontWeight: '700', color: c.ink, letterSpacing: -0.8, flexShrink: 1 },
  sortScroll: { marginHorizontal: -16, marginBottom: 14, flexGrow: 0 },
  sortRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18 },
  sortLabel: { fontSize: 13, color: c.ink2 },
  blk: { gap: 10, marginBottom: 26 },
  // a block on the protocol screen / wizard: the screen gap is 14, a block after a block 26
  blkD: { gap: 10 },
  blkNext: { marginTop: 12 },
  secth: { paddingHorizontal: 4, fontSize: 15, fontWeight: '600', color: c.ink2 },
  // Recently deleted (prototype .list / .li): one raised list, rows split by a hairline, the
  // protocol color only as a 9 pt dot, Restore an outline pill, delete forever the risk trash.
  delList: { backgroundColor: c.raised, borderRadius: 22, paddingHorizontal: 16 },
  delListIn: { paddingHorizontal: 16 },
  delRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 10 },
  delRowLine: { borderTopWidth: 1, borderTopColor: c.line },
  endedOpen: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }, // the Ended row opens its page (founder 2026-11-08)
  endedChev: { width: 20, height: 40, alignItems: 'center', justifyContent: 'center' },
  delRing: { width: 10, height: 10, borderRadius: 5, borderWidth: 2, backgroundColor: 'transparent' }, // archive: a hollow color ring
  archive: { marginTop: 40, marginBottom: 26, gap: 10 },
  archiveHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4 },
  archiveLabel: { fontSize: 12, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase', color: c.ink3 },
  archiveRule: { flex: 1, height: 1, backgroundColor: c.line },
  archiveBlock: { backgroundColor: c.well, borderWidth: 1, borderColor: c.line, borderRadius: 22, overflow: 'hidden' },
  archiveSplit: { borderTopWidth: 1, borderTopColor: c.line },
  archivePush: { flexGrow: 1, minHeight: 24 },
  delText: { flex: 1, gap: 2 },
  delName: { fontSize: 17, color: c.ink2 },
  delAgo: { fontSize: 13, color: c.ink2 },
  restoreBtn: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: c.line },
  restoreBtnText: { fontSize: 13, fontWeight: '500', color: c.ink2 },
  deleteForeverBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  // Recently deleted multi-select (prototype: btnlink header, exbox check at radius 12, wfoot bar)
  delHead: { flexDirection: 'row', alignItems: 'center', gap: 18, minHeight: 32, paddingRight: 4 },
  grow: { flex: 1 },
  delHeadBtn: { minHeight: 32, justifyContent: 'center' },
  delHeadLink: { fontSize: 15, color: c.ink, textDecorationLine: 'underline', textDecorationColor: c.tick },
  delCheck: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: c.tick, alignItems: 'center', justifyContent: 'center' },
  delCheckOn: { backgroundColor: c.ink, borderColor: c.ink },
  trashBar: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line, backgroundColor: c.ground },
  trashBtn: { minHeight: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  trashBtnRestore: { flex: 2, backgroundColor: c.well },
  trashBtnDelete: { flex: 3, backgroundColor: c.risk },
  trashBtnOff: { opacity: 0.35 },
  trashBtnRestoreText: { fontSize: 17, fontWeight: '600', color: c.ink },
  trashBtnDeleteText: { fontSize: 17, fontWeight: '600', color: c.onInk },
  pcard: { backgroundColor: c.raised, borderRadius: 22, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 14, gap: 10 },
  // Book layout (S-26 BK-8): every card keeps room for the outline; the open one is ink.
  pcardBook: { borderWidth: 2, borderColor: 'transparent' },
  pcardSel: { borderColor: c.ink },
  pcardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  // The card's words (name, supply, tags) as one block: the card's gap between them, so nothing moves.
  pcardBody: { gap: 10 },
  pdot: { width: 10, height: 10, borderRadius: 5, marginTop: 7 },
  pcardInfo: { flex: 1, minWidth: 0, gap: 3 },
  pname: { fontSize: 18, fontWeight: '700', color: c.ink, lineHeight: 23 },
  pmeta: { fontSize: 15, color: c.ink2, fontVariant: ['tabular-nums'] },
  pchev: { marginTop: 5 },
  supply: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  supplyText: { fontSize: 13, color: c.ink2, fontVariant: ['tabular-nums'], flexShrink: 1 },
  supplyStrong: { fontWeight: '600', color: c.ink },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  // A-42: the card's Mark complete (Today's take button look, ink).
  ptake: { marginTop: 12, minHeight: 48, borderRadius: 24, backgroundColor: c.act, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  ptakeText: { fontSize: 17, fontWeight: '700', color: c.onAct },
  otag: { minHeight: 24, paddingHorizontal: 9, borderRadius: 12, borderWidth: 1, borderColor: c.line, justifyContent: 'center' },
  otagText: { fontSize: 12, fontWeight: '600', color: c.ink2 },
  otagAttn: { borderColor: c.attention },
  otagTextAttn: { color: c.attention },
  otagRisk: { borderColor: c.risk },
  otagTextRisk: { color: c.risk },
  pill: { minHeight: 36, borderRadius: 18, paddingHorizontal: 14, borderWidth: 1, borderColor: c.line, justifyContent: 'center' },
  pillShort: { minHeight: 34 }, // the sort row (prototype .sortrow .pill)
  pillOn: { borderWidth: 1.5, borderColor: c.ink, backgroundColor: c.raised, paddingHorizontal: 13.5 },
  pillText: { fontSize: 13, color: c.ink2 },
  pillTextOn: { color: c.ink, fontWeight: '600' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },

  // Protocol screen (prototype protocol())
  detail: { gap: 14 },
  ptitle: { gap: 6, paddingHorizontal: 4, paddingTop: 4 },
  ptitleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  ptitleDot: { width: 12, height: 12, borderRadius: 6 },
  ptitleMeta: { flex: 1, fontSize: 15, color: c.ink2, fontVariant: ['tabular-nums'] },
  ptitleName: { fontSize: 30, fontWeight: '700', color: c.ink, letterSpacing: -0.6 },
  hobj: { backgroundColor: c.raised, borderRadius: 26, padding: 18, gap: 14 },
  hobjTight: { gap: 10 },
  hobjTitle: { fontSize: 17, fontWeight: '600', color: c.ink },
  hobjSub: { fontSize: 15, color: c.ink2, lineHeight: 20 },
  hobjFoot: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderTopWidth: 1, borderTopColor: c.line, gap: 12 },
  hobjFootText: { flex: 1, fontSize: 17, fontWeight: '600', color: c.ink },
  drawWell: { backgroundColor: c.well, borderRadius: 16, paddingHorizontal: 14, paddingTop: 14, paddingBottom: 8, gap: 6 },
  drawHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  drawLabel: { fontSize: 15, color: c.ink2 },
  drawBig: { fontSize: 56, fontWeight: '500', color: c.data, letterSpacing: -1.5, fontVariant: ['tabular-nums'] },
  drawBigRisk: { color: c.risk },
  bigRow: { flexDirection: 'row', alignItems: 'baseline' },
  drawBigUnit: { fontSize: 13, fontFamily: MONO['400'], color: c.ink3, letterSpacing: 0, marginLeft: 3 }, // prototype .unit
  drawWellServing: { paddingBottom: 14 },
  drawWarn: { fontSize: 15, fontWeight: '600', color: c.risk, lineHeight: 20 },
  hintRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  hintText: { fontSize: 13, color: c.ink2 },
  reads: { flexDirection: 'row', gap: 8, paddingTop: 12, borderTopWidth: 1, borderTopColor: c.line },
  readCell: { flex: 1, minWidth: 0, gap: 3 },
  readLabel: { fontSize: 12, fontWeight: '500', color: c.ink2 },
  readVal: { fontSize: 17, fontFamily: MONO['500'], color: c.ink, letterSpacing: -0.3 },
  // A-136 (4): a reading wraps only at a space; a piece shrinks rather than breaking a word.
  readValWrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 10 },
  readPiece: { maxWidth: '100%' },
  readAlt: { fontSize: 12, fontWeight: '500', color: c.ink3, fontVariant: ['tabular-nums'] },
  disclaimer: { fontSize: 13, lineHeight: 18, color: c.ink3 },
  // A-166: the arithmetic line under a computed value, and its "*".
  calcNote: { fontSize: 13, lineHeight: 18, color: c.ink3, fontVariant: ['tabular-nums'] },
  calcMark: { color: c.ink2, fontWeight: '500' },
  nearest: { fontSize: 13, color: c.ink2, fontVariant: ['tabular-nums'] },
  vialHead: { fontSize: 17, fontWeight: '600', color: c.ink, fontVariant: ['tabular-nums'] },
  vialSub: { fontSize: 15, color: c.ink2, fontVariant: ['tabular-nums'] },
  obtn2: { minHeight: 50, borderRadius: 25, backgroundColor: c.well, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  vbtns: { flexDirection: 'row', gap: 10 }, // AD-80: Edit vial | New vial
  vbtn: { flex: 1, minWidth: 0 },
  obtn2Text: { fontSize: 17, fontWeight: '700', color: c.ink },
  rows: { backgroundColor: c.raised, borderRadius: 22, paddingHorizontal: 16 },
  rw: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 16, minHeight: 50, paddingVertical: 13 },
  rwSep: { borderTopWidth: 1, borderTopColor: c.line },
  rwWithNote: { minHeight: 0, paddingBottom: 4 },
  rwNote: { paddingBottom: 12 },
  // Copper this cycle (picture .cs-b .rows / .why / .ask): rows flush inside the section, then the explanation.
  copperWhy: { borderTopWidth: 1, borderTopColor: c.line, paddingTop: 12, paddingHorizontal: 16, paddingBottom: 16, gap: 6 },
  copperWhyHead: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: c.ink2 },
  copperWhyText: { fontSize: 13, lineHeight: 18, color: c.ink3 },
  copperAsk: { borderTopWidth: 1, borderTopColor: c.line, paddingTop: 14, paddingHorizontal: 16, paddingBottom: 16, gap: 10 },
  copperAskText: { fontSize: 15, lineHeight: 20, color: c.ink2 },
  rwKey: { fontSize: 17, color: c.ink2, flexShrink: 1 },
  // A-141 (1): the value keeps its own width (a short number never breaks) and is capped
  // at 60% of the row, where a long value wraps at its spaces; the label takes the rest.
  rwVal: { fontSize: 17, fontWeight: '600', color: c.ink, textAlign: 'right', flexShrink: 0, maxWidth: '60%' },
  rwValMono: { fontFamily: MONO['500'], fontWeight: undefined, fontSize: 17 },
  // A-121: the tappable "Termina em" row (prototype row with the arrow): value + chevron at the end.
  rwTap: { alignItems: 'center' },
  rwTapEnd: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0, maxWidth: '60%' },
  // A-210: inside the end box the value is not capped again (60% of 60% wrapped "Sem data").
  rwValInTap: { maxWidth: '100%', flexShrink: 1 },
  rwValMuted: { fontWeight: '400', color: c.ink2 },
  noteIn: { padding: 12, gap: 10 },
  noteRead: { paddingHorizontal: 4, fontSize: 17, lineHeight: 24, color: c.ink }, // an Ended page: the saved note, read-only
  noteWell: { minHeight: 72, borderRadius: 16, backgroundColor: c.well, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 12, fontSize: 17, color: c.ink, textAlignVertical: 'top', borderWidth: 1.5, borderColor: c.well },
  noteWellOn: { borderColor: c.ink },
  acts2: { flexDirection: 'row', gap: 10 },
  // A-85 picture .rowbtn: a raised row, the risk colour, centred
  endRowBtn: { backgroundColor: c.raised, borderRadius: 22, minHeight: 56, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  endRowText: { fontSize: 17, fontWeight: '700', color: c.risk, textAlign: 'center' },
  dangerBtn: { minHeight: 50, alignItems: 'center', justifyContent: 'center' },
  dangerText: { fontSize: 17, fontWeight: '600', color: c.risk },

  // Buttons
  btn: { minHeight: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  btnSm: { flex: 1, minHeight: 44, borderRadius: 26, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  btnSmText: { fontSize: 15 }, // prototype .btn.sm
  btnPri: { backgroundColor: c.act },
  btnPriText: { fontSize: 17, fontWeight: '700', color: c.onAct },
  btnSec: { backgroundColor: c.well },
  btnSecText: { fontSize: 17, fontWeight: '700', color: c.ink },
  btnBlocked: { backgroundColor: c.well },
  btnBlockedText: { fontSize: 17, fontWeight: '700', color: c.risk },
  btnPrimary: { minHeight: 52, borderRadius: 26, backgroundColor: c.act, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  btnPrimaryText: { fontSize: 17, fontWeight: '700', color: c.onAct },

  // Tap to enlarge
  zoomScrim: { flex: 1, backgroundColor: c.scrim, justifyContent: 'center', padding: 16 },
  zoomBody: { gap: 14 },
  zoomSheet: { backgroundColor: c.raised, borderRadius: 26, padding: 20, gap: 14, width: '100%', maxWidth: 560, alignSelf: 'center' },
  zoomTitle: { fontSize: 22, fontWeight: '700', color: c.ink, letterSpacing: -0.22 },
  zoomReadout: { fontSize: 17, color: c.ink, fontVariant: ['tabular-nums'] },
  zoomReadoutVal: { fontWeight: '700', color: c.data },
  ruler: { flexGrow: 0, borderRadius: 14, backgroundColor: c.well, paddingTop: 14, paddingBottom: 8 },

  // Add / edit steps (prototype wizard() / wizStep())
  modal: { flex: 1, backgroundColor: c.ground },
  // A-134: the two sides share the room the title leaves (the title stays centred); a fixed
  // 70 pt side cut "Speichern" / "Enregistrer" and wrapped "Abbrechen".
  wnav: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: 16, gap: 8 },
  wnavSide: { flex: 1, minWidth: 64, minHeight: 44, justifyContent: 'center' },
  wnavRight: { alignItems: 'flex-end' },
  wnavCancel: { fontSize: 17, color: c.ink },
  wnavSave: { fontSize: 17, fontWeight: '600', color: c.ink },
  wnavSaveOff: { color: c.ink3 },
  wnavTitle: { flexShrink: 1, fontSize: 17, fontWeight: '600', color: c.ink, textAlign: 'center' },
  prog: { flexDirection: 'row', gap: 6, paddingHorizontal: 16, paddingTop: 4, paddingBottom: 10 },
  progSeg: { flex: 1, height: 4, borderRadius: 2, backgroundColor: c.line },
  progSegOn: { backgroundColor: c.ink },
  modalBody: { flex: 1, width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  wiz: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 32, gap: 20 },
  wt: { gap: 4, paddingHorizontal: 4, paddingTop: 6 },
  wtTitle: { fontSize: 22, fontWeight: '700', color: c.ink, lineHeight: 28 },
  wtSub: { fontSize: 15, color: c.ink2, lineHeight: 20 },
  fld: { gap: 10 },
  fldLabel: { paddingHorizontal: 4, fontSize: 17, fontWeight: '600', color: c.ink },
  fldLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  // The "?" beside the dose label (AP-12): the shared help mark (CE-4; its 22 pt circle in ink2, a
  // 44 pt touch area that does not push the label row taller).
  qMark: { marginVertical: -11, marginHorizontal: -11 },
  // AP-23: the small-draw fact under the draw (a neutral note, ink2).
  smallDraw: { fontSize: 13, lineHeight: 18, color: c.ink2 },
  warnLinks: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 8 },
  warnLinkRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32 },
  warnLink: { fontSize: 15, fontWeight: '700', color: c.risk, textDecorationLine: 'underline' },
  // An AI door (AP-1, approved picture .aibtn): raised card, spark in a well, title + one line.
  aiDoor: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.raised, borderRadius: 18, padding: 14 },
  aiDoorIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: c.well, alignItems: 'center', justifyContent: 'center' },
  aiDoorText: { flex: 1, gap: 2 },
  aiDoorTitle: { fontSize: 16, fontWeight: '600', color: c.ink },
  aiDoorSub: { fontSize: 13, lineHeight: 18, color: c.ink2 },
  aiDoorOr: { textAlign: 'center', marginTop: -4 },
  fldHint: { paddingHorizontal: 4, fontSize: 13, lineHeight: 18, color: c.ink2 },
  footC2: { paddingHorizontal: 4, fontSize: 13, lineHeight: 18, color: c.ink2 },
  flush: { paddingHorizontal: 0 }, // a foot line straight in the step, not in a field (prototype)
  footC3: { paddingHorizontal: 4, fontSize: 13, lineHeight: 18, color: c.ink3 },
  footAttn: { paddingHorizontal: 4, fontSize: 13, lineHeight: 18, color: c.attention },
  // DI-9 "É uma insulina?" (picture screen 4): its own block under the name field.
  insGroup: { backgroundColor: c.raised, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 8 },
  insGroupHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  insGroupTitle: { fontSize: 15, fontWeight: '600', color: c.ink2 },
  insGroupRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, minHeight: 52 },
  insGroupSep: { borderTopWidth: 1, borderTopColor: c.line },
  insGroupText: { flex: 1, gap: 2 },
  insGroupTitleFlex: { flex: 1 },
  insPg: { gap: 12 },
  insPgTitle: { fontSize: 22, lineHeight: 28, fontWeight: '700', color: c.ink, paddingHorizontal: 4 },
  insPgLabel: { fontSize: 13, fontWeight: '600', color: c.ink2, paddingHorizontal: 4 },
  insPgEnd: { flex: 1, fontSize: 16, fontWeight: '600', color: c.risk },
  insGroupAdd: { fontSize: 15, fontWeight: '600', color: c.ink },
  insQ: { gap: 8, marginTop: 6, paddingHorizontal: 4 },
  useDiary: { gap: 8 },
  insSwitchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  insSwitchText: { flex: 1, gap: 2 },
  insSwitchLabel: { fontSize: 16, fontWeight: '600', color: c.ink },
  insSwitchSub: { fontSize: 13, lineHeight: 18, color: c.ink2 },
  insQTitle: { fontSize: 15, fontWeight: '700', color: c.ink },
  insQRow: { flexDirection: 'row', gap: 8 },
  insQBtn: { minHeight: 40, minWidth: 84, borderRadius: 20, borderWidth: 1, borderColor: c.line, backgroundColor: c.raised, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  insQBtnText: { fontSize: 15, fontWeight: '600', color: c.ink },
  insQHint: { fontSize: 13, lineHeight: 18, color: c.ink2 },
  bodyC2: { fontSize: 17, color: c.ink2 },
  bodyInk: { fontSize: 17, color: c.ink },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  // Four cards (new protocol: the insulin card is the 4th) go 2 x 2 so no word ever breaks, in any language.
  tileWide: { flexBasis: '47%' },
  tile: { flex: 1, backgroundColor: c.raised, borderRadius: 18, paddingHorizontal: 10, paddingVertical: 14, alignItems: 'center', gap: 4, borderWidth: 1, borderColor: c.line },
  tileOn: { borderWidth: 2, borderColor: c.ink, paddingHorizontal: 9, paddingVertical: 13 },
  tileLabel: { fontSize: 15, fontWeight: '600', color: c.ink2, textAlign: 'center' },
  tileLabelOn: { color: c.ink },
  tileSub: { fontSize: 13, color: c.ink2, textAlign: 'center' },
  winp: { fontSize: 17, color: c.ink, backgroundColor: c.raised, borderRadius: 14, minHeight: 50, paddingHorizontal: 14, paddingVertical: 12, borderWidth: 1, borderColor: c.line, fontVariant: ['tabular-nums'] },
  winpOn: { borderWidth: 2, borderColor: c.ink, paddingHorizontal: 13, paddingVertical: 11 },
  winpMulti: { minHeight: 88, textAlignVertical: 'top' },
  inrow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  // A row that starts with words ("Every [14] days") is inset like the labels (m3).
  inrowLead: { paddingLeft: 4 },
  inrowInput: { flex: 1, minWidth: 0 },
  intervalInput: { width: 96 }, // left-aligned like every field (part 17)
  dayInput: { flex: 1, minWidth: 0 }, // fills the row after "Day" (part 19)
  unitBar: { flex: 1, minWidth: 0, alignSelf: 'center' },
  stepper: { flexDirection: 'row', alignItems: 'center', backgroundColor: c.raised, borderRadius: 16, borderWidth: 1, borderColor: c.line, minHeight: 56 },
  stepperBtn: { width: 56, minHeight: 56, alignItems: 'center', justifyContent: 'center' },
  stepperVal: { flex: 1, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 4 },
  stepperValInput: { fontSize: 24, fontFamily: MONO['500'], color: c.ink, minWidth: 60, padding: 0, textAlign: 'center' },
  stepperValUnit: { fontSize: 17, color: c.ink },
  fold2: { backgroundColor: c.raised, borderRadius: 18, paddingHorizontal: 16, paddingBottom: 12, gap: 10 },
  foldHead: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54 },
  foldTitle: { flex: 1, fontSize: 17, fontWeight: '600', color: c.ink },
  iuEquiv: { flex: 1, fontSize: 17, color: c.ink, fontVariant: ['tabular-nums'] },
  live: { backgroundColor: c.raised, borderRadius: 26, padding: 18, gap: 10 },
  liveMl: { fontSize: 13, color: c.ink2, fontVariant: ['tabular-nums'] },
  warnbox: { borderWidth: 1, borderColor: c.attention, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12 },
  warnboxRisk: { borderColor: c.risk },
  warnText: { fontSize: 15, lineHeight: 20, color: c.ink },
  warnTextRisk: { color: c.risk, fontWeight: '600' },
  infobox: { backgroundColor: c.well, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12 },
  infoText: { fontSize: 15, lineHeight: 20, color: c.ink2 },
  pickCol: { gap: 8 },
  pickbtn: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, paddingHorizontal: 14, backgroundColor: c.raised, borderRadius: 14, borderWidth: 1, borderColor: c.line },
  pickText: { flex: 1, fontSize: 17, color: c.ink },
  pickTextC2: { fontSize: 17, color: c.ink2 },
  pickTime: { fontSize: 17, fontWeight: '600', color: c.ink, fontVariant: ['tabular-nums'] }, // with the clock, on the left (part 17)
  pickPh: { fontSize: 17, color: c.ink3 }, // an empty time's "Escolha o horário": the placeholder grey (MF-6)
  prev: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.raised, borderRadius: 22, paddingVertical: 10, paddingHorizontal: 16, alignSelf: 'flex-start', maxWidth: '100%' },
  prevDot: { width: 12, height: 12, borderRadius: 5 },
  prevName: { fontSize: 17, fontWeight: '600', color: c.ink, flexShrink: 1 },
  prevSub: { fontSize: 13, color: c.ink2 },
  // prototype .swatches: 5 columns, 14 between rows, the ring drawn outside the 44 swatch
  // (3 ground + 2.5 ink), so it takes no room; the used mark 13 (10 + a 1.5 ink ring).
  swatches: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14, paddingHorizontal: 8, paddingVertical: 4 },
  swCell: { width: '20%', alignItems: 'center' },
  swHit: { width: 44, height: 44 },
  swRingOn: { position: 'absolute', top: -5.5, left: -5.5, width: 55, height: 55, borderRadius: 27.5, borderWidth: 2.5, borderColor: c.ink },
  sw: { width: 44, height: 44, borderRadius: 22 },
  usedMk: { position: 'absolute', top: -2.5, right: -2.5, width: 13, height: 13, borderRadius: 6.5, backgroundColor: c.raised, borderWidth: 1.5, borderColor: c.ink },
  usedMkInline: { position: 'relative', top: 0, right: 0 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  hscrollWrap: { marginHorizontal: -16, flexGrow: 0 },
  hscroll: { flexDirection: 'row', gap: 8, paddingHorizontal: 18 },
  linkBtn: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { fontSize: 17, color: c.ink, textDecorationLine: 'underline', textDecorationColor: c.tick },
  sugg: { backgroundColor: c.raised, borderRadius: 22, paddingHorizontal: 16, marginTop: -2 },
  suggRow: { minHeight: 50, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12 },
  suggMain: { flex: 1, minWidth: 0, gap: 1 },
  suggSep: { borderTopWidth: 1, borderTopColor: c.line },
  suggText: { fontSize: 17, color: c.ink },
  suggSub: { fontSize: 13, color: c.ink2 },
  suggAdd: { fontSize: 17, fontWeight: '600', color: c.ink },
  wfoot: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 10, paddingBottom: FOOTER_GAP, borderTopWidth: 1, borderTopColor: c.line, backgroundColor: c.ground },
  wfootSave: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: FOOTER_GAP, borderTopWidth: 1, borderTopColor: c.line, backgroundColor: c.ground },
  wfootSaveOff: { opacity: 0.5 },
  wfootUnder: { borderTopWidth: 0 },
  wfootSide: { flex: 1 },
  wfootMain: { flex: 2 },
});
