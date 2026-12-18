// "Nova medição" (docs/specs/diario-medicoes.md DM-3..DM-10, DM-19, DM-27; approved picture docs/design/diario-medicoes.html
// screens 1c, 2a, 2b, 3a): one sheet with a segmented selector of three types — Glicemia, Pressão arterial, Outra medida —
// that changes the fields; "Quando" with the "Dia" row (7 days back at most); "Remédio (opcional)" tying the measurement to
// one of the person's own protocols or to none; a note. The app only keeps what is typed: a neutral "confira" line for a
// slip, never a block, never a colour, never a meaning (AI / SaMD hard line). The same sheet edits a measurement row
// (the kind then stays). Windows go through PresenceModal; a fold / unfold keeps what was typed (useRemountDraft).
// Theme tokens only; no emoji.
import { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Pressable, ScrollView, StyleSheet } from 'react-native';
import Modal from '../../components/PresenceModal';
import FeatureIcon from '../../components/FeatureIcon';
import WholeWordText from '../../components/WholeWordText';
import useRemountDraft from '../../components/useRemountDraft';
import { V as COLD_V, measurementId, measurementMatch, restoreMeasurement } from '../../lib/coldRestore';
import { useLanguage } from '../../i18n/LanguageContext';
import { protocolDisplayName } from '../../lib/protocolName';
import { decimalText } from '../../lib/localeFormat';
import { glucoseUnitOf } from '../../lib/insulinDiary';
import { planMeasurement, hasTypedMeasurement, remedyChoicesFor, protocolIdToSend, protocolRefFor } from '../../lib/measurements';
import { useGlucoseUnitAsk } from './GlucoseUnitSheets';
import { DTSheet } from './ProtocolParts';
import useSheetKeyboard from '../../components/useSheetKeyboard';
import { useSheetEdgePad } from '../../components/useSheetInset';
import { useTheme } from '../../lib/theme';
import { Keypad, NoteField, typeKey, WhenRow, TimePicker, sheetStyles, discardConfig } from './InsulinSheets';

const KINDS = [['glucose', 'meas_glucose'], ['pressure', 'meas_pressure'], ['other', 'meas_other']];
const textOf = (n, language) => (n == null ? '' : decimalText(n, language));

// The fields of a stored row, typed back (an edit).
function draftOfRow(row, language, glucoseUnit) {
  const kind = row.kind === 'pressure' ? 'pressure' : row.kind === 'other' ? 'other' : 'glucose';
  return {
    kind,
    glucose: kind === 'glucose' ? textOf(row.glucose, language) : '',
    unit: kind === 'glucose' ? (row.unit || glucoseUnit || null) : glucoseUnit || null,
    sys: textOf(row.systolic, language), dia: textOf(row.diastolic, language), pulse: textOf(row.pulse, language),
    name: row.otherName || '', value: row.otherValue == null ? '' : String(row.otherValue), otherUnit: row.otherUnit || '',
    note: row.note || '',
  };
}

// visible, row (null = new), initialKind, remedies (the person's protocols), nameOf, glucoseUnit, onUnitChosen,
// onSave({ plan, protocolId, atMs }) → Promise<boolean>, onClose.
export default function MeasurementSheet({ visible, row = null, initialKind = 'glucose', remedies = [], glucoseUnit, onUnitChosen, onSave, onClose }) {
  const { t, language, timeFormat } = useLanguage();
  const { colors: c } = useTheme();
  const s = useMemo(() => sheetStyles(c), [c]);
  const edgePad = useSheetEdgePad(18); // the sheet's own surface runs under the system bar (no scrim strip)
  const kb = useSheetKeyboard(!!visible, { gap: 8 });
  const ms = useMemo(() => styles(c), [c]);
  const editing = !!row;
  const kept = useRemountDraft('measurements:sheet');
  const [k0] = useState(() => { const k = visible ? kept.take() : null; return k && (k.rowKey || null) === (row ? row.key : null) ? k : null; });
  const restored = useRef(!!k0);
  const blank = { kind: initialKind, glucose: '', unit: glucoseUnit || null, sys: '', dia: '', pulse: '', name: '', value: '', otherUnit: '', note: '' };
  const [hintH, setHintH] = useState(0); // the pressure hint's height: the "Confira" line that takes its place keeps it (no jump, no gap)
  const [f, setF] = useState(k0 ? k0.f : blank);
  const [protocolId, setProtocolId] = useState(k0 ? k0.protocolId : null);
  const [whenMs, setWhenMs] = useState(k0 ? k0.whenMs : null);
  const [active, setActive] = useState(k0 ? k0.active : null); // what the keypad types into: 'g' | 'sys' | 'dia' | 'pulse'
  const [timeOpen, setTimeOpen] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [discard, setDiscard] = useState(null);
  const set = (patch) => setF((v) => ({ ...v, ...patch }));
  const choices = remedyChoicesFor(remedies, (p) => protocolDisplayName(p, t), row ? row.protocolRef : null);
  const [remedyTouched, setRemedyTouched] = useState(false);

  const gu = useGlucoseUnitAsk(glucoseUnit, (u) => { set({ unit: u }); if (onUnitChosen) onUnitChosen(u); });
  const unit = editing && row.glucose != null ? (row.unit || null) : gu.unit;
  const coldUnit = editing && row.glucose != null ? (row.unit || null) : (glucoseUnit || null);

  useEffect(() => {
    if (!visible) return;
    if (restored.current) { restored.current = false; return; } // a remount while open keeps what was typed
    // the app was killed or started cold with this sheet typed in (DM-27): the same row only, at the time it was kept, in the same glucose unit
    const applyCold = (hit) => {
      const r = restoreMeasurement(hit, { row, blank, unit: coldUnit });
      if (!r) return false;
      setRemedyTouched(false); setDiscard(null); setFailed(false); setSaving(false); setTimeOpen(false); setNowMs(Date.now());
      setF(r.f); setProtocolId(r.protocolId); setWhenMs(r.whenMs); setActive(r.active);
      return true;
    };
    const cold = kept.takeCold({ id: measurementId(row), v: COLD_V.measurement, match: measurementMatch(row), apply: applyCold });
    if (cold && applyCold(cold)) return;
    setRemedyTouched(false); setDiscard(null); setFailed(false); setSaving(false); setTimeOpen(false); setNowMs(Date.now());
    if (row) {
      setF(draftOfRow(row, language, glucoseUnit));
      const ref = row.protocolRef;
      const p = ref ? remedies.find((x) => protocolRefFor(x) === ref) : null;
      setProtocolId(p ? p.id : null);
      setWhenMs(row.atMs); setActive(row.kind ? (row.kind === 'pressure' ? 'sys' : null) : 'g');
    } else {
      setF({ ...blank, kind: initialKind });
      setProtocolId(null); setWhenMs(null); setActive(initialKind === 'pressure' ? 'sys' : initialKind === 'glucose' ? 'g' : null);
      if (initialKind === 'glucose' && gu.needsUnit) gu.ask();
    }
  }, [visible, row]); // eslint-disable-line react-hooks/exhaustive-deps
  const typed = hasTypedMeasurement({ kind: f.kind, glucoseText: f.glucose, sysText: f.sys, diaText: f.dia, pulseText: f.pulse, name: f.name, valueText: f.value, unitText: f.otherUnit, note: f.note });
  useEffect(() => {
    if (!kept.sync(visible)) return;
    kept.keep({ rowKey: row ? row.key : null, f, protocolId, whenMs, active }, typed, { id: measurementId(row), v: COLD_V.measurement });
  }, [visible, f, protocolId, whenMs, active]); // eslint-disable-line react-hooks/exhaustive-deps

  const protocolRef = (() => { const p = choices.length && protocolId != null ? remedies.find((x) => x.id === protocolId) : null; return p ? protocolRefFor(p) : null; })();
  const plan = planMeasurement({
    kind: f.kind, glucoseText: f.glucose, glucoseUnit: unit, sysText: f.sys, diaText: f.dia, pulseText: f.pulse,
    name: f.name, valueText: f.value, unitText: f.otherUnit, protocolRef, note: f.note, whenMs: whenMs != null ? whenMs : undefined, nowMs: Date.now(), language,
  });
  const tryClose = () => (typed && !editing ? setDiscard(discardConfig(t, onClose, 'meas_discard_body')) : onClose && onClose());
  const type = (k) => {
    if (active === 'g' && unit) set({ glucose: typeKey(f.glucose, k, language) });
    else if (active === 'sys') set({ sys: typeKey(f.sys, k, language) });
    else if (active === 'dia') set({ dia: typeKey(f.dia, k, language) });
    else if (active === 'pulse') set({ pulse: typeKey(f.pulse, k, language) });
  };
  async function save() {
    if (!plan.ok || saving) return;
    setSaving(true);
    let ok = false;
    try { ok = await onSave({ plan, protocolId: protocolIdToSend({ editing, touched: remedyTouched, protocolId, choices }), atMs: whenMs != null && (!row || whenMs !== row.atMs) ? whenMs : null }); } catch { ok = false; }
    setSaving(false);
    setFailed(!ok); // nothing typed is lost: the sheet stays open and says so
    if (ok) onClose && onClose();
  }
  const focusOf = () => { setActive(null); if (kb.onFieldFocus) kb.onFieldFocus(); };
  const field = (key, label, extra) => (
    <View style={ms.col} key={key}>
      <WholeWordText style={s.label}>{label}</WholeWordText>
      <TouchableOpacity style={[s.inp, active === key && s.act]} onPress={() => setActive(key)} accessibilityRole="button" accessibilityLabel={label}>
        <Text style={s.num}>{f[key]}</Text>{extra ? <Text style={s.u} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}>{extra}</Text> : null}
      </TouchableOpacity>
    </View>
  );

  return (
    <Modal visible={!!visible} transparent animationType="slide" onRequestClose={tryClose}>
      <Pressable style={[s.scrim, kb.lift ? { paddingBottom: kb.lift.bottom } : null]} onPress={tryClose} accessible={false} onLayout={kb.onLayout}>
        <Pressable style={[s.sheet, { paddingBottom: kb.lift ? 18 : edgePad }, kb.sheetStyle]} onPress={() => {}} accessible={false} accessibilityViewIsModal onAccessibilityEscape={tryClose}>
          <View style={s.head}>
            <WholeWordText style={s.title} accessibilityRole="header">{t(editing ? 'meas_edit_title' : 'meas_new_title')}</WholeWordText>
            <TouchableOpacity style={s.x} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} onPress={tryClose} accessibilityRole="button" accessibilityLabel={t('cancel')}><FeatureIcon name="close" size={14} color={c.ink} /></TouchableOpacity>
          </View>
          <ScrollView {...kb.scrollProps} keyboardShouldPersistTaps="handled" contentContainerStyle={[s.body, ms.bodyEnd]}>
            {!editing ? (
              <View style={ms.seg} accessibilityRole="tablist">
                {KINDS.map(([k, key]) => (
                  <TouchableOpacity key={k} hitSlop={{ top: 3, bottom: 3 }} style={[ms.segItem, f.kind === k && ms.segOn]} accessibilityRole="tab" accessibilityState={{ selected: f.kind === k }}
                    onPress={() => { set({ kind: k }); setActive(k === 'glucose' ? 'g' : k === 'pressure' ? 'sys' : null); if (k === 'glucose' && gu.needsUnit) gu.ask(); }}>
                    <WholeWordText style={[ms.segText, f.kind === k && ms.segTextOn]}>{t(key)}</WholeWordText>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}

            {f.kind === 'glucose' ? (
              <>
                <WholeWordText style={s.label}>{t('ins_value')}</WholeWordText>
                <TouchableOpacity style={[s.inp, s.big, active === 'g' && s.act]} onPress={() => (!unit ? gu.ask() : setActive('g'))} accessibilityRole="button" accessibilityLabel={t('ins_value')}>
                  <Text style={[s.num, s.numBig]}>{f.glucose}</Text>{unit ? <Text style={s.u}>{glucoseUnitOf(unit)}</Text> : null}
                </TouchableOpacity>
                {active === 'g' && unit ? <Keypad onKey={type} language={language} s={s} c={c} /> : null}
                <WholeWordText style={s.hint}>{t('ins_gu_field_hint')}</WholeWordText>
              </>
            ) : null}

            {f.kind === 'pressure' ? (
              <>
                <View style={ms.row}>
                  {field('sys', t('meas_systolic'), 'mmHg')}
                  {field('dia', t('meas_diastolic'), 'mmHg')}
                  {field('pulse', t('meas_pulse_opt'), 'bpm')}
                </View>
                {active === 'sys' || active === 'dia' || active === 'pulse' ? <Keypad onKey={type} language={language} s={s} c={c} /> : null}
                <View style={{ minHeight: hintH }} onLayout={(e) => { if (!(plan.ok && plan.check)) setHintH(e.nativeEvent.layout.height); }}>
                  <WholeWordText style={s.hint}>{plan.ok && plan.check ? t('meas_check_line') : t('meas_pressure_hint')}</WholeWordText>
                </View>
              </>
            ) : null}

            {f.kind === 'other' ? (
              <>
                <WholeWordText style={s.label}>{t('meas_name_label')}</WholeWordText>
                <View style={s.note}><TextInput style={s.noteIn} value={f.name} onChangeText={(v) => set({ name: v })} onFocus={focusOf} accessibilityLabel={t('meas_name_label')} placeholderTextColor={c.ink3} /></View>
                <View style={ms.row}>
                  <View style={[ms.col, ms.colWide]}>
                    <WholeWordText style={s.label}>{t('ins_value')}</WholeWordText>
                    <View style={s.note}><TextInput style={s.noteIn} value={f.value} onChangeText={(v) => set({ value: v })} onFocus={focusOf} accessibilityLabel={t('ins_value')} placeholderTextColor={c.ink3} /></View>
                  </View>
                  <View style={ms.col}>
                    <WholeWordText style={s.label}>{t('meas_unit_label')}</WholeWordText>
                    <View style={s.note}><TextInput style={s.noteIn} value={f.otherUnit} onChangeText={(v) => set({ otherUnit: v })} onFocus={focusOf} accessibilityLabel={t('meas_unit_label')} placeholderTextColor={c.ink3} /></View>
                  </View>
                </View>
                <WholeWordText style={s.hint}>{t('meas_other_hint')}</WholeWordText>
              </>
            ) : null}

            <WholeWordText style={s.label}>{t('ins_when')}</WholeWordText>
            <WhenRow whenMs={whenMs} setWhenMs={setWhenMs} nowMs={nowMs} s={s} t={t} language={language} timeFormat={timeFormat} open={timeOpen} setOpen={setTimeOpen} c={c} editing={editing} />

            {choices.length ? (
              <>
                <WholeWordText style={s.label}>{t('meas_remedy_label')}</WholeWordText>
                <View style={s.chips}>
                  <TouchableOpacity hitSlop={{ top: 4, bottom: 4 }} style={[s.chip, protocolId == null && s.chipOn]} onPress={() => { setRemedyTouched(true); setProtocolId(null); }} accessibilityRole="radio" accessibilityState={{ selected: protocolId == null }}>
                    <WholeWordText style={[s.chipText, protocolId == null && s.chipTextOn]}>{t('meas_none')}</WholeWordText>
                  </TouchableOpacity>
                  {choices.map((x) => (
                    <TouchableOpacity key={x.id} hitSlop={{ top: 4, bottom: 4 }} style={[s.chip, protocolId === x.id && s.chipOn]} onPress={() => { setRemedyTouched(true); setProtocolId(x.id); }} accessibilityRole="radio" accessibilityState={{ selected: protocolId === x.id }}>
                      <WholeWordText style={[s.chipText, protocolId === x.id && s.chipTextOn]}>{x.name}</WholeWordText>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            ) : null}

            <WholeWordText style={s.label}>{t('ins_note_opt')}</WholeWordText>
            <NoteField s={s} c={c} t={t} value={f.note} onChangeText={(v) => set({ note: v })} onFocus={focusOf} />
            {failed ? <WholeWordText style={s.hint}>{t('ins_save_failed')}</WholeWordText> : null}
          </ScrollView>
          <TouchableOpacity style={[s.save, (!plan.ok || saving) && s.saveOff]} disabled={!plan.ok || saving} onPress={save} accessibilityRole="button" accessibilityState={{ disabled: !plan.ok || saving, busy: saving }}>
            <WholeWordText style={s.saveText}>{t('save')}</WholeWordText>
          </TouchableOpacity>
          <DTSheet config={discard} onClose={() => setDiscard(null)} />
          {gu.question}
          <TimePicker open={timeOpen} setOpen={setTimeOpen} whenMs={whenMs} setWhenMs={setWhenMs} nowMs={nowMs} t={t} language={language} timeFormat={timeFormat} editing={editing} />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = (c) => StyleSheet.create({
  seg: { flexDirection: 'row', backgroundColor: c.well, borderRadius: 14, padding: 3, gap: 2 },
  segItem: { flex: 1, minHeight: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  segOn: { backgroundColor: c.raised, borderWidth: 1, borderColor: c.line },
  segText: { fontSize: 13, color: c.ink2, textAlign: 'center' },
  segTextOn: { color: c.ink, fontWeight: '600' },
  row: { flexDirection: 'row', gap: 10 },
  col: { flex: 1, gap: 6, justifyContent: 'flex-end' }, // a label that wraps (long languages) keeps the three boxes on one line
  colWide: { flex: 1.4 },
  bodyEnd: { paddingBottom: 28 }, // the last row (the remedy chips) clears the pinned Salvar when scrolled to the end
});
