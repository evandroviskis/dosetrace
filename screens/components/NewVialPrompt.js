// The vial windows. Theme tokens only; the app's own type (lib/fonts.js: the phone font for text
// and controls, Geist only for the 22 pt title).
//
// NewVialPrompt (A-132, docs/design/a132-expired-vial-new-vial.html screen 4): the mix date
// (Yesterday / Today, the month, the day) and how many doses the new vial holds. One window for
// Today (after the last dose of a vial = mode 'finished', words unchanged; "+ Add vial" / "+ New
// vial" = mode 'new') and for "New vial" on the protocol page (mode 'new': "New vial", the approved
// body, a line about the vial going to the history, Cancel / Start new). "Today" is picked when it
// opens. AD-80 (docs/design/ad80-edit-vial.html screen 5 = A): a ready-to-use vial asks the new
// box's month and year instead, with the protocol form's pills — blank when it opens, a second
// tap clears, blank allowed.
//
// EditVialPrompt (AD-80 screens 3 and 4): "Edit vial" — a reconstituted vial's mix date, the
// protocol's validity in days and the doses already used; a ready-to-use vial's box month/year
// and the doses already used. Opens with the current values.
import { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, TextInput, Platform, StyleSheet, Keyboard, KeyboardAvoidingView, TouchableWithoutFeedback } from 'react-native';
import Modal from '../../components/PresenceModal';
import { useTheme } from '../../lib/theme';
import { useLanguage } from '../../i18n/LanguageContext';
import useSheetKeyboard from '../../components/useSheetKeyboard';
import { useSheetGap } from '../../components/useSheetInset';
import useChosenInView from '../../components/useChosenInView';
import { pluralKey } from '../../lib/plural';
import useRemountDraft from '../../components/useRemountDraft';
import { V as COLD_V, vialNewId, vialNewMatch, restoreVialNew, vialEditId, vialEditMatch, restoreVialEdit } from '../../lib/coldRestore';
import { dosesPerVial } from '../../lib/doseMath';
import { formatDate } from '../../lib/localeFormat';
import { vialPromptKeys, vialPromptBack, oldVialNote } from '../../lib/newVial';
import { editVialStart, acceptValidDaysText, acceptDosesUsedText, expiryYears } from '../../lib/vialEdit';
import { supplyState } from '../../lib/supplyLow';
import { DEFAULT_VALID_DAYS } from '../../lib/vialExpiry';
import { createOpenLatch } from '../../lib/busyGuard';
import { DTSheet } from './ProtocolParts';
import WholeWordText from '../../components/WholeWordText';

const MONTH_KEYS = [
  'month_jan', 'month_feb', 'month_mar', 'month_apr',
  'month_may', 'month_jun', 'month_jul', 'month_aug',
  'month_sep', 'month_oct', 'month_nov', 'month_dec',
];

// The body (build 54): on Android a ScrollView, so the card, capped above the keyboard by
// useSheetKeyboard, scrolls its day field into view while its actions stay under it. On iPhone
// (council 2026-10-26): the number pad has no Return key, so a tap anywhere on the card closes it.
// Platform is fixed, so the type never switches.
function PromptBody({ style, scrollProps, children }) {
  if (Platform.OS !== 'android') {
    return (
      <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
        <View style={style}>{children}</View>
      </TouchableWithoutFeedback>
    );
  }
  return <ScrollView {...scrollProps} contentContainerStyle={style} keyboardShouldPersistTaps="handled" bounces={false} showsVerticalScrollIndicator={false}>{children}</ScrollView>;
}

// iPhone (council 2026-10-26): the window rises above the keyboard so Cancel / Save stay reachable;
// Android lifts it with useSheetKeyboard instead.
function KeyboardFrame({ children }) {
  if (Platform.OS === 'ios') return <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>{children}</KeyboardAvoidingView>;
  return children;
}

// The mix date: Yesterday / Today, the month, the day (Today's vial window).
function MixDateField({ s, t, colors, month, day, setMonth, setDay }) {
  const monthRow = useChosenInView(month); // A-190: the chosen month opens in view
  // NV-3: Hoje (or Ontem) looks picked while the chosen date is that day, in the month pills' own style.
  const td0 = new Date();
  const yd0 = new Date(); yd0.setDate(yd0.getDate() - 1);
  const isToday = month === td0.getMonth() && String(day) === String(td0.getDate());
  const isYesterday = month === yd0.getMonth() && String(day) === String(yd0.getDate());
  return (
    <>
      <WholeWordText style={s.promptLabel}>{t('today_vial_mix_date')}</WholeWordText>
      <View style={s.yesterdayRow}>
        <TouchableOpacity
          style={[s.yesterdayPill, isYesterday && s.promptMonthPillOn]}
          accessibilityRole="button"
          accessibilityState={{ selected: isYesterday }}
          onPress={() => {
            const y = new Date();
            y.setDate(y.getDate() - 1);
            setMonth(y.getMonth());
            setDay(String(y.getDate()));
          }}
        >
          <WholeWordText style={[s.yesterdayPillText, isYesterday && s.promptMonthTextOn]}>{t('today_yesterday')}</WholeWordText>
        </TouchableOpacity>
        <TouchableOpacity
          style={[s.yesterdayPill, isToday && s.promptMonthPillOn]}
          accessibilityRole="button"
          accessibilityState={{ selected: isToday }}
          onPress={() => {
            const td = new Date();
            setMonth(td.getMonth());
            setDay(String(td.getDate()));
          }}
        >
          <WholeWordText style={[s.yesterdayPillText, isToday && s.promptMonthTextOn]}>{t('today_today_pill')}</WholeWordText>
        </TouchableOpacity>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" horizontal showsHorizontalScrollIndicator={false} {...monthRow.rowProps}>
        <View style={s.promptMonthRow}>
          {MONTH_KEYS.map((mk, idx) => (
            <TouchableOpacity
              key={mk}
              onLayout={monthRow.itemLayout(idx)}
              style={[s.promptMonthPill, month === idx && s.promptMonthPillOn]}
              onPress={() => setMonth(idx)}
            >
              <WholeWordText style={[s.promptMonthText, month === idx && s.promptMonthTextOn]}>
                {t(mk)}
              </WholeWordText>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
      <TextInput
        style={s.promptDayInput}
        placeholder={t('protocols_day_dd')}
        placeholderTextColor={colors.ink3}
        keyboardType="numeric"
        maxLength={2}
        value={day}
        onChangeText={(val) => {
          const num = parseInt(val);
          if (val === '' || (num >= 1 && num <= 31)) setDay(val);
        }}
      />
    </>
  );
}

// The box's month and year (the protocol form's pills: a second tap clears; blank allowed).
function BoxExpiryField({ s, t, expMonth, expYear, setExpMonth, setExpYear }) {
  const monthRow = useChosenInView(expMonth); // A-190
  return (
    <>
      <WholeWordText style={s.promptLabel}>{t('protocols_vial_expiry')}</WholeWordText>
      <WholeWordText style={s.promptHint}>{t('protocols_vial_expiry_hint')}</WholeWordText>
      <ScrollView keyboardShouldPersistTaps="handled" horizontal showsHorizontalScrollIndicator={false} {...monthRow.rowProps}>
        <View style={s.promptMonthRow}>
          {MONTH_KEYS.map((mk, idx) => (
            <TouchableOpacity
              key={mk}
              onLayout={monthRow.itemLayout(idx)}
              style={[s.promptMonthPill, expMonth === idx && s.promptMonthPillOn]}
              onPress={() => setExpMonth(expMonth === idx ? null : idx)}
              accessibilityRole="button" accessibilityState={{ selected: expMonth === idx }}
            >
              <WholeWordText style={[s.promptMonthText, expMonth === idx && s.promptMonthTextOn]}>{t(mk)}</WholeWordText>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
      <ScrollView keyboardShouldPersistTaps="handled" horizontal showsHorizontalScrollIndicator={false}>
        <View style={s.promptMonthRow}>
          {expiryYears(new Date()).map((y) => (
            <TouchableOpacity
              key={y}
              style={[s.promptMonthPill, expYear === y && s.promptMonthPillOn]}
              onPress={() => setExpYear(expYear === y ? null : y)}
              accessibilityRole="button" accessibilityState={{ selected: expYear === y }}
            >
              <WholeWordText style={[s.promptMonthText, expYear === y && s.promptMonthTextOn]}>{String(y)}</WholeWordText>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </>
  );
}

function Actions({ s, secondary, onSecondary, primary, onPrimary }) {
  return (
    <View style={s.promptActions}>
      <TouchableOpacity style={s.promptBtnSecondary} onPress={onSecondary} accessibilityRole="button">
        <WholeWordText style={s.promptBtnSecondaryText}>{secondary}</WholeWordText>
      </TouchableOpacity>
      <TouchableOpacity style={s.promptBtnPrimary} onPress={onPrimary} accessibilityRole="button">
        <WholeWordText style={s.promptBtnPrimaryText}>{primary}</WholeWordText>
      </TouchableOpacity>
    </View>
  );
}

// onSecondary closes; onPrimary({ month, day, expMonth, expYear }) saves. `sheet` = an error
// presented from inside the window (M1/M4: iOS shows one modal at a time).
// onEnd (A-85 option A, docs/design/a85-end-protocol.html): after the last dose ('finished') "End
// protocol" sits under Later / Log new vial; it turns the same card into "End {name}?" (Cancel goes back
// to the window, End calls onEnd = the screen's one End). Android back = Later (on the question: Cancel).
// The screen clears its protocol as the window starts to fade out: keep the last one shown until the window is
// gone, so the closing frame never switches to the other vial kind's fields (simulator 2026-10-27).
// Only while closing: an open window always shows its live values (a protocol with no old vial never borrows
// the previous one's).
function useShownWhileClosing(value, visible) {
  const last = useRef(value);
  if (visible) last.current = value;
  return visible ? value : last.current;
}

export default function NewVialPrompt({ visible, mode = 'new', protocol: protocolProp, protocolName: protocolNameProp, oldVial: oldVialProp = null, onSecondary, onPrimary, onEnd = null, sheet = null, onSheetClose }) {
  const protocol = useShownWhileClosing(protocolProp, !!visible);
  const protocolName = useShownWhileClosing(protocolNameProp, !!visible);
  const oldVial = useShownWhileClosing(oldVialProp, !!visible);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const sheetGap = useSheetGap(16); // keyboard closed: clear the system bottom bar (Android)
  const vialKb = useSheetKeyboard(Platform.OS === 'android' && !!visible, { gap: 16 });
  // Fold / unfold remounts this window while it is open: what was typed comes back from the draft (lib/sheetDraft).
  const kept = useRemountDraft('vial:new');
  const [k0] = useState(() => { const k = visible ? kept.take() : null; return k && vialNewMatch(protocol ? protocol.id : null, mode)(k) ? k : null; });
  const restored = useRef(!!k0);
  const [newVialMonth, setNewVialMonth] = useState(k0 ? k0.month : new Date().getMonth());
  const [newVialDay, setNewVialDay] = useState(k0 ? k0.day : String(new Date().getDate()));
  const [expMonth, setExpMonth] = useState(k0 ? k0.expMonth : null);
  const [expYear, setExpYear] = useState(k0 ? k0.expYear : null);
  const [confirmEnd, setConfirmEnd] = useState(false); // A-85: "End {name}?" in the same card
  // "Today" is picked each time the window opens; a new box's month and year start blank; each opening
  // starts on the window, never on the question.
  useEffect(() => {
    if (!visible) return;
    if (restored.current) { restored.current = false; return; } // a remount while open keeps what was typed
    // the app was killed or started cold with this window typed in (DM-27): the same protocol and kind of window only
    const pid = protocol ? protocol.id : null;
    const applyCold = (hit) => {
      const tdc = new Date();
      const r = restoreVialNew(hit, { protocolId: pid, mode, base: { month: tdc.getMonth(), day: String(tdc.getDate()), expMonth: null, expYear: null } });
      if (!r) return false;
      setNewVialMonth(r.month); setNewVialDay(r.day); setExpMonth(r.expMonth); setExpYear(r.expYear);
      setConfirmEnd(false);
      return true;
    };
    const cold = pid != null ? kept.takeCold({ id: vialNewId(pid, mode), v: COLD_V.vialNew, match: vialNewMatch(pid, mode), apply: applyCold }) : null;
    if (cold && applyCold(cold)) return;
    const td = new Date();
    setNewVialMonth(td.getMonth());
    setNewVialDay(String(td.getDate()));
    setExpMonth(null); setExpYear(null);
    setConfirmEnd(false);
  }, [visible]);
  useEffect(() => {
    if (!kept.sync(visible)) return;
    const td = new Date();
    const typed = newVialMonth !== td.getMonth() || newVialDay !== String(td.getDate()) || expMonth != null || expYear != null;
    kept.keep({ protocolId: protocol ? protocol.id : null, mode, month: newVialMonth, day: newVialDay, expMonth, expYear }, typed, { id: vialNewId(protocol ? protocol.id : null, mode), v: COLD_V.vialNew });
  }, [visible, newVialMonth, newVialDay, expMonth, expYear]); // eslint-disable-line react-hooks/exhaustive-deps
  // One save per opening: a double tap on Start new never writes twice (data review 2026-10-26).
  const latch = useRef(createOpenLatch()).current;
  useEffect(() => { if (visible) latch.release(); }, [visible]);
  useEffect(() => { if (sheet) latch.release(); }, [sheet]);

  const rtu = protocol && protocol.type === 'rtu';
  const keys = vialPromptKeys(mode);
  const note = mode === 'new' ? oldVialNote(protocol, oldVial) : null;
  const noteDate = note && note.mixedOn ? formatDate(note.mixedOn, language, 'dayMonth') : null;
  const noteText = !note ? null
    : noteDate
      ? (note.left != null
          ? t(pluralKey('today_new_vial_old', note.left, language)).replace('{date}', noteDate).replace('{n}', String(note.left))
          : t('today_new_vial_old_date').replace('{date}', noteDate))
      : note.left != null
        ? t(pluralKey('today_new_vial_prev', note.left, language)).replace('{n}', String(note.left))
        : null;
  const cap = !protocol ? null
    : rtu ? supplyState(oldVial, protocol).capacity
    : dosesPerVial({ amount: protocol.amount, unit: protocol.unit, dose: protocol.dose, doseUnit: protocol.dose_unit });
  // A-85: "End protocol" only asks; the question's End is the only way it ends.
  const askEnd = () => {
    Keyboard.dismiss();
    setConfirmEnd(true);
  };
  const onBack = () => {
    if (vialPromptBack(confirmEnd) === 'window') setConfirmEnd(false);
    else if (onSecondary) onSecondary();
  };

  return (
    <Modal visible={!!visible} transparent animationType="fade" onRequestClose={onBack}>
      <KeyboardFrame>
  <View style={vialKb.lift ? [s.promptOverlay, { paddingBottom: vialKb.lift.bottom }] : [s.promptOverlay, { paddingBottom: sheetGap }]} onLayout={vialKb.onLayout}>
          {confirmEnd ? (
          <View style={s.promptCard}>
            <WholeWordText style={s.promptTitle} accessibilityRole="header">{t('end_protocol_confirm_title').replace('{name}', protocolName || '')}</WholeWordText>
            <WholeWordText style={s.promptSub}>{t('end_protocol_confirm_body')}</WholeWordText>
            <Actions
              s={s}
              secondary={t('cancel')} onSecondary={() => setConfirmEnd(false)}
              primary={t('today_course_end_end')} onPrimary={() => { if (!latch.take()) return; onEnd(); }}
            />
          </View>
          ) : (
          <View style={[s.promptCard, vialKb.sheetStyle]}>
            <PromptBody style={s.promptBody} scrollProps={vialKb.scrollProps}>
              <WholeWordText style={s.promptTitle} accessibilityRole="header">{t(keys.title)}</WholeWordText>
              {protocolName ? <WholeWordText style={s.promptProtocolName}>{protocolName}</WholeWordText> : null}
              <WholeWordText style={s.promptSub}>{t(keys.sub)}{noteText ? `\n${noteText}` : ''}</WholeWordText>

              {rtu ? (
                <BoxExpiryField s={s} t={t} expMonth={expMonth} expYear={expYear} setExpMonth={setExpMonth} setExpYear={setExpYear} />
              ) : (
                <MixDateField s={s} t={t} colors={colors} month={newVialMonth} day={newVialDay} setMonth={setNewVialMonth} setDay={setNewVialDay} />
              )}

              {cap ? (
                <WholeWordText style={s.promptLabel}>
                  {t(pluralKey('today_vial_new_capacity', cap, language)).replace('{n}', String(cap))}
                </WholeWordText>
              ) : null}
            </PromptBody>

            <Actions
              s={s}
              secondary={t(keys.secondary)} onSecondary={onSecondary}
              primary={t(keys.primary)} onPrimary={() => { if (!latch.take()) return; onPrimary({ month: newVialMonth, day: newVialDay, expMonth, expYear }); }}
            />
            {keys.end && onEnd ? (
              <TouchableOpacity style={s.promptEndBtn} onPress={askEnd} accessibilityRole="button">
                <WholeWordText style={s.promptEndText}>{t(keys.end)}</WholeWordText>
              </TouchableOpacity>
            ) : null}
          </View>
          )}
        </View>
      </KeyboardFrame>
      {/* Errors from the window are presented from inside it (M1/M4). */}
      <DTSheet config={sheet} onClose={onSheetClose} />
    </Modal>
  );
}

// "Edit vial". onCancel closes; onSave({ month, day, validDays, dosesUsed, expMonth, expYear })
// saves; a refused date comes back as `sheet` ("Date in the future", OK returns here).
export function EditVialPrompt({ visible, protocol: protocolProp, protocolName: protocolNameProp, vial, onCancel, onSave, sheet = null, onSheetClose }) {
  const protocol = useShownWhileClosing(protocolProp, !!visible);
  const protocolName = useShownWhileClosing(protocolNameProp, !!visible);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const sheetGap = useSheetGap(16); // keyboard closed: clear the system bottom bar (Android)
  const kb = useSheetKeyboard(Platform.OS === 'android' && !!visible, { gap: 16 });
  // Fold / unfold remounts this window while it is open: what was typed comes back from the draft (lib/sheetDraft).
  const kept = useRemountDraft('vial:edit');
  const vialKey = vial ? (vial.id != null ? vial.id : (vial.local_id != null ? vial.local_id : null)) : null;
  const [k0] = useState(() => { const k = visible ? kept.take() : null; return k && vialEditMatch(protocol ? protocol.id : null, vialKey)(k) ? k : null; });
  const restored = useRef(!!k0);
  const [month, setMonth] = useState(k0 ? k0.month : null);
  const [day, setDay] = useState(k0 ? k0.day : '');
  const [validDays, setValidDays] = useState(k0 ? k0.validDays : '');
  const [dosesUsed, setDosesUsed] = useState(k0 ? k0.dosesUsed : '');
  const [expMonth, setExpMonth] = useState(k0 ? k0.expMonth : null);
  const [expYear, setExpYear] = useState(k0 ? k0.expYear : null);
  const [capacity, setCapacity] = useState(k0 ? k0.capacity : null);
  // Opens with the vial's current values.
  useEffect(() => {
    if (!visible || !protocol) return;
    if (restored.current) { restored.current = false; return; } // a remount while open keeps what was typed
    // the app was killed or started cold with this window typed in (DM-27): the same protocol and vial only
    const applyCold = (hit) => {
      const r = restoreVialEdit(hit, { protocolId: protocol.id, vialId: vialKey, base: editVialStart(protocol, vial) });
      if (!r) return false;
      setMonth(r.month); setDay(r.day); setValidDays(r.validDays); setDosesUsed(r.dosesUsed);
      setExpMonth(r.expMonth); setExpYear(r.expYear); setCapacity(r.capacity);
      return true;
    };
    const cold = kept.takeCold({ id: vialEditId(protocol.id, vialKey), v: COLD_V.vialEdit, match: vialEditMatch(protocol.id, vialKey), apply: applyCold });
    if (cold && applyCold(cold)) return;
    const v = editVialStart(protocol, vial);
    setMonth(v.month); setDay(v.day); setValidDays(v.validDays); setDosesUsed(v.dosesUsed);
    setExpMonth(v.expMonth); setExpYear(v.expYear); setCapacity(v.capacity);
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!kept.sync(visible)) return;
    if (!protocol) return;
    const v = editVialStart(protocol, vial);
    const typed = month !== v.month || day !== v.day || validDays !== v.validDays || dosesUsed !== v.dosesUsed || expMonth !== v.expMonth || expYear !== v.expYear;
    kept.keep({ protocolId: protocol.id, vialId: vialKey, month, day, validDays, dosesUsed, expMonth, expYear, capacity }, typed, { id: vialEditId(protocol.id, vialKey), v: COLD_V.vialEdit });
  }, [visible, month, day, validDays, dosesUsed, expMonth, expYear, capacity]); // eslint-disable-line react-hooks/exhaustive-deps
  // One save per opening (data review 2026-10-26); "Date in the future" frees it.
  const latch = useRef(createOpenLatch()).current;
  useEffect(() => { if (visible) latch.release(); }, [visible]);
  useEffect(() => { if (sheet) latch.release(); }, [sheet]);

  const recon = protocol && protocol.type === 'recon';
  return (
    <Modal visible={!!visible} transparent animationType="fade">
      <KeyboardFrame>
  <View style={kb.lift ? [s.promptOverlay, { paddingBottom: kb.lift.bottom }] : [s.promptOverlay, { paddingBottom: sheetGap }]} onLayout={kb.onLayout}>
          <View style={[s.promptCard, kb.sheetStyle]}>
            <PromptBody style={s.promptBody} scrollProps={kb.scrollProps}>
              <WholeWordText style={s.promptTitle} accessibilityRole="header">{t('vial_edit_title')}</WholeWordText>
              {protocolName ? <WholeWordText style={s.promptProtocolName}>{protocolName}</WholeWordText> : null}
              <WholeWordText style={s.promptSub}>{t('vial_edit_body')}</WholeWordText>

              {recon ? (
                <>
                  <MixDateField s={s} t={t} colors={colors} month={month} day={day} setMonth={setMonth} setDay={setDay} />
                  <WholeWordText style={s.promptLabel}>{t('protocols_vial_valid')}</WholeWordText>
                  <TextInput
                    style={s.promptDayInput}
                    placeholder={String(DEFAULT_VALID_DAYS)}
                    placeholderTextColor={colors.ink3}
                    keyboardType="numeric"
                    maxLength={3}
                    value={validDays}
                    onChangeText={(val) => { if (acceptValidDaysText(val)) setValidDays(val); }}
                  />
                  <WholeWordText style={s.promptHint}>{t('protocols_vial_valid_hint')} {t('vial_edit_valid_next')}</WholeWordText>
                </>
              ) : (
                <BoxExpiryField s={s} t={t} expMonth={expMonth} expYear={expYear} setExpMonth={setExpMonth} setExpYear={setExpYear} />
              )}

              {capacity != null && (
                <>
                  <WholeWordText style={s.promptLabel}>{t('vial_edit_used')}</WholeWordText>
                  <View style={s.inRow}>
                    <TextInput
                      style={s.promptDayInput}
                      keyboardType="numeric"
                      maxLength={String(capacity).length}
                      value={dosesUsed}
                      onChangeText={(val) => { if (acceptDosesUsedText(val, capacity)) setDosesUsed(val); }}
                    />
                    <WholeWordText style={s.ofTotal}>{t('vial_edit_of').replace('{total}', String(capacity))}</WholeWordText>
                  </View>
                </>
              )}
            </PromptBody>

            <Actions
              s={s}
              secondary={t('cancel')} onSecondary={onCancel}
              primary={t('save')} onPrimary={() => { if (!latch.take()) return; onSave({ month, day, validDays, dosesUsed, expMonth, expYear }); }}
            />
          </View>
        </View>
      </KeyboardFrame>
      <DTSheet config={sheet} onClose={onSheetClose} />
    </Modal>
  );
}

const makeStyles = (c) => StyleSheet.create({
  promptOverlay: { flex: 1, backgroundColor: c.overlay, justifyContent: 'center', alignItems: 'center', padding: 16 },
  promptCard: { backgroundColor: c.raised, borderRadius: 26, padding: 20, gap: 14, width: '100%', maxWidth: 520 },
  promptBody: { gap: 14 }, // the card's gap, inside its (Android: scrolling) body
  promptTitle: { fontSize: 22, fontWeight: '700', lineHeight: 28, color: c.ink },
  promptProtocolName: { fontSize: 17, fontWeight: '600', color: c.ink },
  promptSub: { fontSize: 17, lineHeight: 22, color: c.ink2 },
  promptLabel: { fontSize: 17, fontWeight: '600', color: c.ink },
  promptHint: { fontSize: 13, lineHeight: 18, color: c.ink2 },
  yesterdayRow: { flexDirection: 'row', gap: 8 },
  yesterdayPill: { minHeight: 36, borderRadius: 18, paddingHorizontal: 14, justifyContent: 'center', borderWidth: 1, borderColor: c.line },
  yesterdayPillText: { fontSize: 15, color: c.ink2 },
  promptMonthRow: { flexDirection: 'row', gap: 8 },
  promptMonthPill: { minHeight: 36, borderRadius: 18, paddingHorizontal: 14, justifyContent: 'center', borderWidth: 1, borderColor: c.line },
  promptMonthPillOn: { backgroundColor: c.raised, borderWidth: 1.5, borderColor: c.ink },
  promptMonthText: { fontSize: 15, color: c.ink2 },
  promptMonthTextOn: { color: c.ink, fontWeight: '600' },
  promptDayInput: { backgroundColor: c.raised, borderWidth: 1, borderColor: c.line, borderRadius: 14, minHeight: 50, paddingVertical: 12, paddingHorizontal: 14, fontSize: 17, color: c.ink, width: 90, textAlign: 'center' },
  inRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  ofTotal: { fontSize: 17, color: c.ink2, fontVariant: ['tabular-nums'] },
  promptActions: { flexDirection: 'row', gap: 10 },
  promptBtnSecondary: { flex: 1, minHeight: 44, borderRadius: 22, backgroundColor: c.well, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  promptBtnSecondaryText: { fontSize: 15, fontWeight: '700', color: c.ink, textAlign: 'center' },
  promptBtnPrimary: { flex: 1, minHeight: 44, borderRadius: 22, backgroundColor: c.act, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  promptBtnPrimaryText: { fontSize: 15, fontWeight: '700', color: c.onAct, textAlign: 'center' },
  // A-85 picture .textbtn.risk: a text button under the two, 10 below them (the card gap is 14)
  promptEndBtn: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: -4 },
  promptEndText: { fontSize: 15, fontWeight: '700', color: c.risk, textAlign: 'center' },
});
