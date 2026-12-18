// Insulin diary sheets on Today (docs/specs/diario-insulina.md DI-14..DI-20; approved picture
// docs/design/diario-insulina.html screens 7, 7b and 8):
//   InsulinDoseSheet — "Concluir dose": mark one or several insulins; the units of each are typed on the
//     keypad (comma decimals per language), never suggested, pre-filled, calculated or limited; above 50 U one
//     neutral line "Confira se digitou certo: N U" in the normal ink (never red, never a block); "Quando" is
//     Agora or an earlier time; glucose (with its unit), meal and note are optional.
//     DI-36: one optional "Local · <insulin>" row per marked insulin (after the meal, before the note) opens the
//     body map in its insulin mode; the site is stored on that insulin's dose row; Salvar never depends on it.
//   (The "+ Medição" sheet — glucose, blood pressure, other measure — lives in MeasurementSheet.js and shares the parts exported here.)
//   InsulinEditSheet — "Editar registro" (DI-26): the units of each dose, glucose, meal and note of one diary row.
// Every number has the same colour and weight (DI-21). The writes go through onSave(plan) (lib/insulinDiary
// planInsulinSave; measurements: lib/measurements planMeasurement). Theme tokens only; no emoji.
import { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Pressable, ScrollView, StyleSheet, Platform } from 'react-native';
import Modal from '../../components/PresenceModal';
import CheckMark from '../../components/CheckMark';
import FeatureIcon from '../../components/FeatureIcon';
import WholeWordText from '../../components/WholeWordText';
import useSheetKeyboard from '../../components/useSheetKeyboard';
import { useSheetEdgePad, EDGE_BLEED } from '../../components/useSheetInset';
import { useTheme } from '../../lib/theme';
import { MONO } from '../../lib/fonts';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatTime, pickerButtons, pickerIs24Hour } from '../../lib/timeFormat';
import { timeColumns, timeAfter } from '../../lib/wheelPick';
import { parseUnits, checkLineUnits, planInsulinSave, glucoseUnitOf, hasTypedInput } from '../../lib/insulinDiary';
import { dayChoices, whenFromDayTime, whenKeepingDay, offsetOf, daysBack } from '../../lib/measurements';
import { editDraft, planEdit } from '../../lib/insulinDiaryView';
import useRemountDraft from '../../components/useRemountDraft';
import { V as COLD_V, insulinDoseMatch, restoreInsulinDose, insulinEditId, insulinEditMatch, restoreInsulinEdit } from '../../lib/coldRestore';
import { openPicker } from '../../lib/pickerGate';
import { whenChipLabel } from '../../lib/insulinSheet';
import { insulinKindOf } from '../../lib/insulinFlag';
import { decimalText, formatDate } from '../../lib/localeFormat';
import { MAX_BACK_DAYS } from '../../lib/backDate';
import { DTPickerSheet, DTWheel, SystemPicker, DTSheet } from './ProtocolParts';
import BodyMapModal from './BodyMapModal';
import { describeStored } from '../../lib/injectionSites';
import { useGlucoseUnitAsk } from './GlucoseUnitSheets';

const COMMA = new Set(['pt', 'es', 'fr', 'de', 'it']);
const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'];
export const hhmmOf = (ms) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
// The keypad (picture screens 7 and 8): digits, the language's decimal mark, delete.
export function Keypad({ onKey, language, s, c }) {
  const dec = COMMA.has(language) ? ',' : '.';
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', dec, '0', 'del'];
  return (
    <View style={s.kp}>
      {keys.map((k) => (
        <TouchableOpacity key={k} style={s.key} onPress={() => onKey(k)} accessibilityRole="button" accessibilityLabel={k === 'del' ? 'delete' : k}>
          {k === 'del' ? <FeatureIcon name="close" size={16} color={c.ink} /> : <Text style={s.keyText}>{k}</Text>}
        </TouchableOpacity>
      ))}
    </View>
  );
}
// The note: the border sits on a View around a borderless TextInput (a bordered multiline TextInput clips its right edge on Android).
export function NoteField({ s, c, value, onChangeText, onFocus, t }) {
  return (
    <View style={s.note}>
      <TextInput style={s.noteIn} value={value} onChangeText={onChangeText} onFocus={onFocus} placeholder={t('ins_note_opt')} placeholderTextColor={c.ink3} multiline accessibilityLabel={t('ins_note_opt')} />
    </View>
  );
}
export const typeKey = (text, k, language) => {
  const dec = COMMA.has(language) ? ',' : '.';
  const v = String(text || '');
  if (k === 'del') return v.slice(0, -1);
  if (k === dec) return v.includes(dec) ? v : (v ? v + dec : '0' + dec);
  if (v.length >= 6) return v;
  return v === '0' ? k : v + k;
};

// "Quando" (DM-19, picture 3a): Agora, or Outro horário which opens the "Dia" row (today and each of the 7 days back, never
// older) and the "Hora" row. Hoje with a time later than now reads as now; the day is always the person's explicit choice.
// editing: a stored row keeps its own time (Dia and Hora rows, e.g. "Hoje, 08:12"); the Agora chip is only for a new one.
export function WhenRow({ whenMs, setWhenMs, nowMs, s, t, language, timeFormat, open, setOpen, c, editing = false }) {
  const isNow = whenMs == null;
  const days = dayChoices(nowMs, language);
  const offset = isNow ? 0 : offsetOf(whenMs, nowMs);
  const hhmm = hhmmOf(isNow ? nowMs : whenMs);
  const keepsDay = editing && !isNow && daysBack(whenMs, nowMs) > MAX_BACK_DAYS; // older than the 7 days: the day stays as stored
  const dayLabel = (d) => (d.kind === 'today' ? t('meas_day_today') : d.kind === 'yesterday' ? t('today_yesterday') : `${d.weekday} ${d.date}`);
  const horaText = !isNow ? (offset === 0 ? `${t('meas_day_today')}, ${formatTime(hhmm, language, timeFormat)}` : whenChipLabel(whenMs, nowMs, language, timeFormat, t('today_yesterday'))) : '';
  return (
    <View style={s.whenWrap}>
      {!editing ? (
        <View style={s.chips}>
          <TouchableOpacity hitSlop={{ top: 4, bottom: 4 }} style={[s.chip, isNow && s.chipOn]} onPress={() => setWhenMs(null)} accessibilityRole="radio" accessibilityState={{ selected: isNow }}>
            <WholeWordText style={[s.chipText, isNow && s.chipTextOn]}>{t('ins_now_at').replace('{time}', formatTime(hhmmOf(nowMs), language, timeFormat))}</WholeWordText>
          </TouchableOpacity>
          <TouchableOpacity hitSlop={{ top: 4, bottom: 4 }} style={[s.chip, !isNow && s.chipOn]} onPress={() => { if (isNow) setWhenMs(nowMs); }} accessibilityRole="radio" accessibilityState={{ selected: !isNow }}>
            <WholeWordText style={[s.chipText, !isNow && s.chipTextOn]}>{t('ins_other_time')}</WholeWordText>
          </TouchableOpacity>
        </View>
      ) : null}
      {!isNow ? (
        <>
          <WholeWordText style={s.label}>{t('meas_day_label')}</WholeWordText>
          {keepsDay ? <Text style={s.timeText}>{formatDate(whenMs, language, 'numeric')}</Text> : (
          <View style={s.chips}>
            {days.map((d) => (
              <TouchableOpacity key={d.key} hitSlop={{ top: 4, bottom: 4 }} style={[s.chip, offset === d.offset && s.chipOn]} onPress={() => setWhenMs(whenFromDayTime(d.offset, hhmm, nowMs))}
                accessibilityRole="radio" accessibilityState={{ selected: offset === d.offset }}>
                <WholeWordText style={[s.chipText, offset === d.offset && s.chipTextOn]}>{dayLabel(d)}</WholeWordText>
              </TouchableOpacity>
            ))}
          </View>)}
          {keepsDay ? null : <WholeWordText style={s.hint}>{t('meas_back_hint')}</WholeWordText>}
          <WholeWordText style={s.label}>{t('meas_time_label')}</WholeWordText>
          <TouchableOpacity style={s.timeRow} onPress={() => openPicker(!!open, () => setOpen(true))} accessibilityRole="button" accessibilityLabel={`${t('meas_time_label')}, ${horaText}`}>
            <FeatureIcon name="clock" size={16} color={c.ink2} />
            <Text style={s.timeText}>{horaText}</Text>
          </TouchableOpacity>
        </>
      ) : null}
    </View>
  );
}

export function TimePicker({ open, setOpen, whenMs, setWhenMs, nowMs, t, language, timeFormat, editing = false }) {
  // A stored row keeps its own day when only the time changes (the 7 days back are for new records).
  const dayOffset = whenMs != null ? offsetOf(whenMs, nowMs) : 0;
  const move = (hhmm) => (editing && whenMs != null ? whenKeepingDay(whenMs, hhmm, Date.now()) : whenFromDayTime(dayOffset, hhmm, Date.now()));
  const start = hhmmOf(whenMs != null ? whenMs : nowMs);
  const wheel12h = !/13/.test(formatTime('13:00', language, timeFormat));
  const dayParts = [
    formatTime('09:00', language, '12h').replace(/\d{1,2}[:.]\d{2}/, '').trim() || 'AM',
    formatTime('21:00', language, '12h').replace(/\d{1,2}[:.]\d{2}/, '').trim() || 'PM',
  ];
  if (Platform.OS === 'ios') {
    return (
      <DTPickerSheet visible={!!open} title={t('ins_when')} doneLabel={t('done')} onDone={() => setOpen(false)} onCancel={() => setOpen(false)}>
        <DTWheel columns={timeColumns(start, wheel12h, dayParts)} onChange={(col, i) => setWhenMs(move(timeAfter(start, wheel12h, col, i)))} />
      </DTPickerSheet>
    );
  }
  if (!open) return null;
  const [h, m] = start.split(':').map(Number);
  const v = new Date(); v.setHours(h, m, 0, 0);
  return (
    <SystemPicker {...pickerButtons(t)} value={v} mode="time" is24Hour={pickerIs24Hour(timeFormat, language)} display="default"
      onChange={(event, date) => {
        setOpen(false);
        if (event.type === 'dismissed' || !date) return;
        setWhenMs(move(hhmmOf(date.getTime())));
      }} />
  );
}

// The app's confirm sheet (DTSheet): Cancel keeps the sheet and what was typed; Discard closes it.
export function discardConfig(t, onClose, bodyKey = 'ins_discard_body') {
  return {
    title: t('ins_discard_title'),
    body: t(bodyKey),
    buttons: [
      { label: t('cancel'), kind: 'secondary' },
      { label: t('protocols_discard'), kind: 'danger', onPress: () => onClose && onClose() },
    ],
  };
}

export function useSheet(visible) {
  const { colors: c } = useTheme();
  const s = useMemo(() => sheetStyles(c), [c]);
  const edgePad = useSheetEdgePad(18); // the sheet's own surface runs under the system bar (no scrim strip)
  const kb = useSheetKeyboard(!!visible, { gap: 8 });
  return { c, s, edgePad, kb };
}

// insulins: the active insulin protocols (Today's order); preselect: the protocol id the tapped row is;
// nameOf(p): the shown name; glucoseUnit: Ajustes' unit (stamped on the entry); onSave(plan) → Promise<boolean>.
export function InsulinDoseSheet({ visible, insulins = [], preselect = null, nameOf, glucoseUnit, onUnitChosen, siteLogs = [], onSave, onClose }) {
  const { t, language, timeFormat } = useLanguage();
  const { c, s, edgePad, kb } = useSheet(visible);
  // Fold / unfold remounts this sheet while it is open: what was typed comes back from the draft (lib/sheetDraft).
  const doseDraft = useRemountDraft('insulinDiary:dose');
  const [d0] = useState(() => (visible ? doseDraft.take() : null));
  const restored = useRef(!!d0);
  const [on, setOn] = useState(d0 ? d0.on : {});
  const [units, setUnits] = useState(d0 ? d0.units : {});
  const [glucose, setGlucose] = useState(d0 ? d0.glucose : '');
  const [meal, setMeal] = useState(d0 ? d0.meal : null);
  const [note, setNote] = useState(d0 ? d0.note : '');
  const [active, setActive] = useState(d0 ? d0.active : null); // 'g' or a protocol id: what the keypad types into
  const [whenMs, setWhenMs] = useState(d0 ? d0.whenMs : null);
  const [timeOpen, setTimeOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());
  const [discardDose, setDiscardDose] = useState(null);
  const [sites, setSites] = useState(d0 ? d0.sites : {}); // DI-36: protocol id -> the stored site text of the body map (optional)
  const [siteFor, setSiteFor] = useState(null); // the insulin whose map is open
  // Anything typed is asked about before it is thrown away (scrim, X, back); nothing typed closes at once.
  const tryCloseDose = () => (hasTypedInput({ units, glucose, note, meal, sites: Object.fromEntries(insulins.filter((p) => on[p.id]).map((p) => [p.id, sites[p.id]])) }) ? setDiscardDose(discardConfig(t, onClose)) : onClose && onClose());

  useEffect(() => {
    if (!visible) return;
    if (restored.current) { restored.current = false; return; } // a remount while open keeps what was typed
    setDiscardDose(null);
    setFailed(false);
    // the app was killed or started cold with this sheet typed in (DM-27): at the time it was kept, glucose only in the same unit
    const applyCold = (hit) => {
      const r = restoreInsulinDose(hit, { glucoseUnit, preselect });
      if (!r) return false;
      setOn(r.on); setUnits(r.units); setGlucose(r.glucose); setMeal(r.meal); setNote(r.note);
      setActive(r.active); setWhenMs(r.whenMs); setSites(r.sites);
      setSaving(false); setSiteFor(null); setNowMs(Date.now());
      return true;
    };
    const cold = doseDraft.takeCold({ v: COLD_V.insulinDose, match: insulinDoseMatch(preselect), apply: applyCold });
    if (cold && applyCold(cold)) return;
    const first = preselect != null ? preselect : (insulins[0] && insulins[0].id);
    setOn(first != null ? { [first]: true } : {});
    setUnits({}); setGlucose(''); setMeal(null); setNote(''); setWhenMs(null); setSaving(false); setSites({}); setSiteFor(null);
    setActive(first != null ? first : null);
    setNowMs(Date.now());
  }, [visible, preselect]);
  useEffect(() => {
    if (!doseDraft.sync(visible)) return;
    doseDraft.keep({ on, units, glucose, meal, note, active, whenMs, sites, glucoseUnit: glucoseUnit || null, preselect: preselect == null ? null : preselect }, hasTypedInput({ units, glucose, note, meal, sites }), { v: COLD_V.insulinDose });
  }, [visible, on, units, glucose, meal, note, active, whenMs, sites, glucoseUnit, preselect]); // eslint-disable-line react-hooks/exhaustive-deps

  // DI-37: the unit is the person's own choice; with none, the glucose field asks first (the question inside this sheet).
  const gu = useGlucoseUnitAsk(glucoseUnit, onUnitChosen);
  const unit = gu.unit;
  const picks = insulins.map((p) => ({ protocol: p, unitsText: units[p.id] || '', on: !!on[p.id], site: sites[p.id] }));
  const plan = planInsulinSave({ picks, glucoseText: glucose, glucoseUnit: unit, meal: meal ? t(`meal_kind_${meal}`) : '', note, whenMs: whenMs != null ? whenMs : undefined, nowMs: Date.now(), language });
  const pickLabel = insulins.length === 1 ? t('ins_sheet_pick_one') : insulins.length === 2 ? t('ins_sheet_pick_two') : t('ins_sheet_pick_many');
  const missing = picks.find((x) => x.on && parseUnits(x.unitsText, language) == null);

  function key(k) {
    if (active === 'g' && unit) setGlucose((v) => typeKey(v, k, language));
    else if (active != null) setUnits((u) => ({ ...u, [active]: typeKey(u[active], k, language) }));
  }
  async function save() {
    if (!plan.ok || saving) return;
    setSaving(true);
    let ok = false;
    try { ok = await onSave(plan); } catch { ok = false; }
    setSaving(false);
    setFailed(!ok); // nothing typed is lost: the sheet stays open and says so
    if (ok) onClose && onClose();
  }

  return (
    <Modal visible={!!visible} transparent animationType="slide" onRequestClose={tryCloseDose}>
      <Pressable style={[s.scrim, kb.lift ? { paddingBottom: kb.lift.bottom } : null]} onPress={tryCloseDose} accessible={false} onLayout={kb.onLayout}>
        <Pressable style={[s.sheet, { paddingBottom: kb.lift ? 18 : edgePad }, kb.sheetStyle]} onPress={() => {}} accessible={false} accessibilityViewIsModal onAccessibilityEscape={tryCloseDose}>
          <View style={s.head}>
            <WholeWordText style={s.title} accessibilityRole="header">{t('ins_sheet_title')}</WholeWordText>
            <TouchableOpacity style={s.x} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} onPress={tryCloseDose} accessibilityRole="button" accessibilityLabel={t('cancel')}><FeatureIcon name="close" size={14} color={c.ink} /></TouchableOpacity>
          </View>
          <ScrollView {...kb.scrollProps} keyboardShouldPersistTaps="handled" contentContainerStyle={s.body}>
            <WholeWordText style={s.label}>{pickLabel}</WholeWordText>
            {insulins.map((p) => {
              const picked = !!on[p.id];
              const u = parseUnits(units[p.id], language);
              const check = checkLineUnits(u);
              return (
                <View key={p.id}>
                  <View style={s.ins}>
                    <TouchableOpacity hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} style={[s.cb, picked && s.cbOn]} onPress={() => { setOn((o) => ({ ...o, [p.id]: !picked })); if (!picked) setActive(p.id); }}
                      accessibilityRole="checkbox" accessibilityState={{ checked: picked }} accessibilityLabel={nameOf(p)}>
                      {picked ? <CheckMark size={12} color={c.onAct} /> : null}
                    </TouchableOpacity>
                    <View style={s.nm}>
                      <WholeWordText style={s.nmName}>{nameOf(p)}</WholeWordText>
                      <WholeWordText style={s.nmSub}>{t(`ins_kind_${insulinKindOf(p) || 'other'}`)}</WholeWordText>
                    </View>
                    <TouchableOpacity hitSlop={{ top: 2, bottom: 2 }} style={[s.un, active === p.id && s.act]} onPress={() => { setActive(p.id); if (!picked) setOn((o) => ({ ...o, [p.id]: true })); }}
                      accessibilityRole="button" accessibilityLabel={`${nameOf(p)} ${t('ins_unit_u')}`}>
                      <Text style={s.num}>{units[p.id] || ''}</Text><Text style={s.u}>{t('ins_unit_u')}</Text>
                    </TouchableOpacity>
                  </View>
                  {picked && check != null ? (
                    <WholeWordText style={s.check}>{t('ins_check_line').replace('{n}', decimalText(check, language))}</WholeWordText>
                  ) : null}
                </View>
              );
            })}
            {missing ? <WholeWordText style={s.hint}>{t('ins_units_needed').replace('{name}', nameOf(missing.protocol))}</WholeWordText> : null}
            {active != null && active !== 'g' && <Keypad onKey={key} language={language} s={s} c={c} />}
            <WholeWordText style={s.label}>{t('ins_when')}</WholeWordText>
            <WhenRow whenMs={whenMs} setWhenMs={setWhenMs} nowMs={nowMs} s={s} t={t} language={language} timeFormat={timeFormat} open={timeOpen} setOpen={setTimeOpen} c={c} />
            <WholeWordText style={s.label}>{t('ins_glucose_opt')}</WholeWordText>
            <TouchableOpacity style={[s.inp, active === 'g' && s.act]} onPress={() => (gu.needsUnit ? gu.ask() : setActive('g'))} accessibilityRole="button" accessibilityLabel={t('ins_glucose_opt')}>
              <Text style={s.num}>{glucose}</Text>{unit ? <Text style={s.u}>{unit}</Text> : null}
            </TouchableOpacity>
            {active === 'g' && unit && <Keypad onKey={key} language={language} s={s} c={c} />}
            <WholeWordText style={s.hint}>{t('ins_gu_field_hint')}</WholeWordText>
            <WholeWordText style={s.label}>{t('ins_meal_opt')}</WholeWordText>
            <View style={s.chips}>
              {MEALS.map((m) => (
                <TouchableOpacity key={m} hitSlop={{ top: 4, bottom: 4 }} style={[s.chip, meal === m && s.chipOn]} onPress={() => setMeal(meal === m ? null : m)} accessibilityRole="radio" accessibilityState={{ selected: meal === m }}>
                  <WholeWordText style={[s.chipText, meal === m && s.chipTextOn]}>{t(`meal_kind_${m}`)}</WholeWordText>
                </TouchableOpacity>
              ))}
            </View>
            {picks.filter((x) => x.on).map((x) => {
              const p = x.protocol;
              const named = sites[p.id] ? describeStored(sites[p.id], t) : null;
              return (
                <View key={'site' + p.id} style={s.siteBlock}>
                  <WholeWordText style={s.label}>{t('ins_site_row').replace('{name}', nameOf(p))}</WholeWordText>
                  <View style={s.siteRow}>
                    <TouchableOpacity style={s.siteMain} onPress={() => { setActive(null); setSiteFor(p.id); }} accessibilityRole="button"
                      accessibilityLabel={t('ins_site_row').replace('{name}', nameOf(p)) + ', ' + (named || t('ins_site_choose'))}>
                      <FeatureIcon name="pin" size={18} color={c.ink2} />
                      <WholeWordText style={[s.siteText, named && s.siteTextOn]}>{named || t('ins_site_choose')}</WholeWordText>
                    </TouchableOpacity>
                    {named ? (
                      <TouchableOpacity style={s.siteClear} onPress={() => setSites((o) => ({ ...o, [p.id]: null }))} accessibilityRole="button" accessibilityLabel={t('ins_site_clear')}
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
                        <FeatureIcon name="close" size={14} color={c.ink} />
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>
              );
            })}
            <WholeWordText style={s.label}>{t('ins_note_opt')}</WholeWordText>
            <NoteField s={s} c={c} t={t} value={note} onChangeText={setNote} onFocus={() => setActive(null)} />
            {failed ? <WholeWordText style={s.hint}>{t('ins_save_failed')}</WholeWordText> : null}
          </ScrollView>
          <TouchableOpacity style={[s.save, (!plan.ok || saving) && s.saveOff]} disabled={!plan.ok || saving} onPress={save} accessibilityRole="button" accessibilityState={{ disabled: !plan.ok || saving, busy: saving }}>
            <WholeWordText style={s.saveText}>{t('save')}</WholeWordText>
          </TouchableOpacity>
          <DTSheet config={discardDose} onClose={() => setDiscardDose(null)} />
          {gu.question}
          <BodyMapModal
            insulin
            visible={siteFor != null}
            onClose={() => setSiteFor(null)}
            onSave={({ stored }) => { const id = siteFor; setSiteFor(null); if (id != null) setSites((o) => ({ ...o, [id]: stored || null })); }}
            initialStored={siteFor != null ? (sites[siteFor] || null) : null}
            protocolName={siteFor != null ? nameOf(insulins.find((p) => p.id === siteFor) || {}) : null}
            whenLabel={formatTime(hhmmOf(whenMs != null ? whenMs : nowMs), language, timeFormat)}
            protocolId={siteFor}
            recentLogs={siteLogs}
          />
          <TimePicker open={timeOpen} setOpen={setTimeOpen} whenMs={whenMs} setWhenMs={setWhenMs} nowMs={nowMs} t={t} language={language} timeFormat={timeFormat} />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// One diary row, edited (DI-26): what was stored, typed back. Units of each dose (never suggested or limited),
// glucose, meal and note. onSave(edits) → Promise<boolean>; a failed save keeps the sheet open and says so.
export function InsulinEditSheet({ visible, lateRestore = false, row, glucoseUnit, onUnitChosen, siteLogs = [], onSave, onClose }) {
  const { t, language, timeFormat } = useLanguage();
  const { c, s, edgePad, kb } = useSheet(visible);
  // Fold / unfold remounts this sheet while it is open: what was typed comes back from the draft (lib/sheetDraft), only for the same row.
  const editKept = useRemountDraft('insulinDiary:edit');
  const [e0] = useState(() => { const k = visible && row ? editKept.take() : null; return k && k.rowKey === row.key ? k : null; });
  const restored = useRef(!!e0);
  const [draft, setDraft] = useState(e0 ? e0.draft : null);
  const [active, setActive] = useState(e0 ? e0.active : null); // 'g' or a dose id: what the keypad types into
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [initial, setInitial] = useState(e0 ? e0.initial : null); // the draft as opened: "anything changed" compares to it
  const [discardEdit, setDiscardEdit] = useState(null);
  const [siteDose, setSiteDose] = useState(null); // the dose whose map is open
  // DI-37: a row that already has a glucose keeps its own unit; a new glucose needs the chosen unit (asked when none).
  const gu = useGlucoseUnitAsk(glucoseUnit, (u) => { const withUnit = (d) => (d && d.glucose === '' ? { ...d, unit: u } : d); setDraft(withUnit); setInitial(withUnit); if (onUnitChosen) onUnitChosen(u); });
  useEffect(() => {
    if (!visible || !row) return;
    if (restored.current) { restored.current = false; return; } // a remount while open keeps what was typed
    const late = lateRestore ? editKept.takeIfNotTaken() : null; // the screen was rebuilt while this sheet waited closed for the rows
    if (late && late.rowKey === row.key) { setDraft(late.draft); setActive(late.active); setInitial(late.initial); return; }
    // what the phone kept when the app was killed (DM-27): this row only
    const applyCold = (hit) => {
      const r = restoreInsulinEdit(hit, { row, base: editDraft(row, language, glucoseUnit) });
      if (!r) return false;
      setSiteDose(null); setDraft(r.draft); setActive(r.active); setInitial(r.initial); setSaving(false); setFailed(false);
      return true;
    };
    const cold = editKept.takeCold({ id: insulinEditId(row), v: COLD_V.insulinEdit, match: insulinEditMatch(row), apply: applyCold });
    if (cold && applyCold(cold)) return;
    setSiteDose(null);
    const d = editDraft(row, language, glucoseUnit);
    setDraft(d);
    setInitial(d);
    setActive(row.doses && row.doses[0] ? row.doses[0].id : (row.glucose != null ? 'g' : null));
    setSaving(false); setFailed(false);
  }, [visible, row]);
  useEffect(() => {
    if (!editKept.sync(!!(visible && row))) return;
    if (draft && initial) editKept.keep({ rowKey: row.key, draft, active, initial }, JSON.stringify(draft) !== JSON.stringify(initial), { id: insulinEditId(row), v: COLD_V.insulinEdit });
  }, [visible, row, draft, active, initial]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!row || !draft) return null;
  const plan = planEdit(row, draft, language);
  const tryCloseEdit = () => (JSON.stringify(draft) !== JSON.stringify(initial) ? setDiscardEdit(discardConfig(t, onClose)) : onClose && onClose());
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  function key(k) {
    if (active === 'g' && draft.unit) set({ glucose: typeKey(draft.glucose, k, language) });
    else if (active != null) set({ units: { ...draft.units, [active]: typeKey(draft.units[active], k, language) } });
  }
  async function save() {
    if (!plan.ok || saving) return;
    setSaving(true);
    let ok = false;
    try { ok = await onSave(plan.edits); } catch { ok = false; }
    setSaving(false);
    setFailed(!ok);
    if (ok) onClose && onClose();
  }
  const mealNames = MEALS.map((m) => t(`meal_kind_${m}`));
  const mealChips = draft.meal && !mealNames.includes(draft.meal) ? [draft.meal, ...mealNames] : mealNames; // a meal typed elsewhere stays a chip
  return (
    <Modal visible={!!visible} transparent animationType="slide" onRequestClose={tryCloseEdit}>
      <Pressable style={[s.scrim, kb.lift ? { paddingBottom: kb.lift.bottom } : null]} onPress={tryCloseEdit} accessible={false} onLayout={kb.onLayout}>
        <Pressable style={[s.sheet, { paddingBottom: kb.lift ? 18 : edgePad }, kb.sheetStyle]} onPress={() => {}} accessible={false} accessibilityViewIsModal onAccessibilityEscape={tryCloseEdit}>
          <View style={s.head}>
            <WholeWordText style={s.title} accessibilityRole="header">{t('ins_edit_title')}</WholeWordText>
            <TouchableOpacity style={s.x} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} onPress={tryCloseEdit} accessibilityRole="button" accessibilityLabel={t('cancel')}><FeatureIcon name="close" size={14} color={c.ink} /></TouchableOpacity>
          </View>
          <ScrollView {...kb.scrollProps} keyboardShouldPersistTaps="handled" contentContainerStyle={s.body}>
            {(row.doses || []).map((d) => {
              const check = checkLineUnits(parseUnits(draft.units[d.id], language));
              return (
                <View key={d.id}>
                  <View style={s.ins}>
                    <View style={s.nm}><WholeWordText style={s.nmName}>{d.name}</WholeWordText></View>
                    <TouchableOpacity hitSlop={{ top: 2, bottom: 2 }} style={[s.un, active === d.id && s.act]} onPress={() => setActive(d.id)} accessibilityRole="button" accessibilityLabel={`${d.name}\u00A0${d.unit && d.unit !== 'U' ? d.unit : t('ins_unit_u')}`}>
                      <Text style={s.num}>{draft.units[d.id] || ''}</Text><Text style={s.u}>{d.unit && d.unit !== 'U' ? d.unit : t('ins_unit_u')}</Text>
                    </TouchableOpacity>
                  </View>
                  {check != null ? <WholeWordText style={s.check}>{t('ins_check_line').replace('{n}', decimalText(check, language))}</WholeWordText> : null}
                </View>
              );
            })}
            {active != null && active !== 'g' && <Keypad onKey={key} language={language} s={s} c={c} />}
            <WholeWordText style={s.label}>{t('ins_glucose_opt')}</WholeWordText>
            <TouchableOpacity style={[s.inp, active === 'g' && s.act]} onPress={() => (!draft.unit ? gu.ask() : setActive('g'))} accessibilityRole="button" accessibilityLabel={t('ins_glucose_opt')}>
              <Text style={s.num}>{draft.glucose}</Text>{draft.unit ? <Text style={s.u}>{glucoseUnitOf(draft.unit)}</Text> : null}
            </TouchableOpacity>
            {active === 'g' && draft.unit && <Keypad onKey={key} language={language} s={s} c={c} />}
            <WholeWordText style={s.hint}>{t('ins_gu_field_hint')}</WholeWordText>
            <WholeWordText style={s.label}>{t('ins_meal_opt')}</WholeWordText>
            <View style={s.chips}>
              {mealChips.map((m) => (
                <TouchableOpacity key={m} hitSlop={{ top: 4, bottom: 4 }} style={[s.chip, draft.meal === m && s.chipOn]} onPress={() => set({ meal: draft.meal === m ? '' : m })} accessibilityRole="radio" accessibilityState={{ selected: draft.meal === m }}>
                  <WholeWordText style={[s.chipText, draft.meal === m && s.chipTextOn]}>{m}</WholeWordText>
                </TouchableOpacity>
              ))}
            </View>
            {(row.doses || []).map((d) => {
              const stored = draft.sites ? draft.sites[d.id] : null;
              const named = stored ? describeStored(stored, t) : null;
              return (
                <View key={'site' + d.id} style={s.siteBlock}>
                  <WholeWordText style={s.label}>{t('ins_site_row').replace('{name}', d.name)}</WholeWordText>
                  <View style={s.siteRow}>
                    <TouchableOpacity style={s.siteMain} onPress={() => { setActive(null); setSiteDose(d.id); }} accessibilityRole="button"
                      accessibilityLabel={t('ins_site_row').replace('{name}', d.name) + ', ' + (named || t('ins_site_choose'))}>
                      <FeatureIcon name="pin" size={18} color={c.ink2} />
                      <WholeWordText style={[s.siteText, named && s.siteTextOn]}>{named || t('ins_site_choose')}</WholeWordText>
                    </TouchableOpacity>
                    {named ? (
                      <TouchableOpacity style={s.siteClear} onPress={() => set({ sites: { ...draft.sites, [d.id]: null } })} accessibilityRole="button" accessibilityLabel={t('ins_site_clear')}
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
                        <FeatureIcon name="close" size={14} color={c.ink} />
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>
              );
            })}
            <WholeWordText style={s.label}>{t('ins_note_opt')}</WholeWordText>
            <NoteField s={s} c={c} t={t} value={draft.note} onChangeText={(v) => set({ note: v })} onFocus={() => setActive(null)} />
            {failed ? <WholeWordText style={s.hint}>{t('ins_save_failed')}</WholeWordText> : null}
          </ScrollView>
          <TouchableOpacity style={[s.save, (!plan.ok || saving) && s.saveOff]} disabled={!plan.ok || saving} onPress={save} accessibilityRole="button" accessibilityState={{ disabled: !plan.ok || saving, busy: saving }}>
            <WholeWordText style={s.saveText}>{t('save')}</WholeWordText>
          </TouchableOpacity>
          <DTSheet config={discardEdit} onClose={() => setDiscardEdit(null)} />
          {gu.question}
          <BodyMapModal
            insulin
            visible={siteDose != null}
            onClose={() => setSiteDose(null)}
            onSave={({ stored }) => { const id = siteDose; setSiteDose(null); if (id != null) set({ sites: { ...draft.sites, [id]: stored || null } }); }}
            initialStored={siteDose != null && draft.sites ? (draft.sites[siteDose] || null) : null}
            protocolName={siteDose != null ? ((row.doses || []).find((d) => d.id === siteDose) || {}).name : null}
            whenLabel={formatTime(hhmmOf(row.atMs), language, timeFormat)}
            protocolId={siteDose != null ? ((row.doses || []).find((d) => d.id === siteDose) || {}).protocolId : null}
            recentLogs={siteLogs}
          />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export const sheetStyles = (c) => StyleSheet.create({
  scrim: { flex: 1, backgroundColor: c.scrim, justifyContent: 'flex-end' },
  sheet: { backgroundColor: c.raised, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 18, gap: 8, maxHeight: '92%', width: '100%', maxWidth: 560, alignSelf: 'center', ...EDGE_BLEED },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { flex: 1, minWidth: 0, fontSize: 22, lineHeight: 28, fontWeight: '700', color: c.ink },
  x: { width: 32, height: 32, borderRadius: 16, flexShrink: 0, marginLeft: 8, backgroundColor: c.well, alignItems: 'center', justifyContent: 'center' },
  body: { gap: 8, paddingBottom: 8 },
  label: { fontSize: 13, color: c.ink2, marginTop: 4 },
  ins: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.well, borderRadius: 14, paddingHorizontal: 12, minHeight: 56 },
  cb: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: c.tick, alignItems: 'center', justifyContent: 'center' },
  cbOn: { backgroundColor: c.act, borderColor: c.act },
  nm: { flex: 1, gap: 1 },
  nmName: { fontSize: 15, fontWeight: '600', color: c.ink },
  nmSub: { fontSize: 12, color: c.ink2 },
  un: { flexDirection: 'row', alignItems: 'baseline', gap: 4, minWidth: 78, minHeight: 40, justifyContent: 'flex-end', borderWidth: 1, borderColor: c.line, backgroundColor: c.raised, borderRadius: 10, paddingHorizontal: 10, paddingTop: 8 },
  act: { borderWidth: 1.5, borderColor: c.ink },
  num: { fontFamily: MONO['500'], fontSize: 18, color: c.ink, fontVariant: ['tabular-nums'] },
  numBig: { fontSize: 30 },
  u: { fontSize: 13, color: c.ink2 },
  check: { fontSize: 13, color: c.ink, marginTop: 6, marginLeft: 12 },
  siteBlock: { gap: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  whenWrap: { gap: 8 },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: c.line, backgroundColor: c.raised, paddingHorizontal: 12 },
  timeText: { fontFamily: MONO['500'], fontSize: 16, color: c.ink },
  chip: { minHeight: 36, borderRadius: 18, borderWidth: 1, borderColor: c.line, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  chipOn: { borderWidth: 1.5, borderColor: c.ink },
  chipText: { fontSize: 14, color: c.ink2 },
  chipTextOn: { color: c.ink, fontWeight: '600' },
  inp: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: c.line, backgroundColor: c.raised, paddingHorizontal: 12, paddingTop: 10 },
  big: { minHeight: 64 },
  note: { minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: c.line, backgroundColor: c.raised, paddingHorizontal: 12, paddingVertical: 1, justifyContent: 'center' },
  noteIn: { minHeight: 44, padding: 0, paddingVertical: 7, fontSize: 15, color: c.ink, textAlignVertical: 'top' },
  kp: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  key: { width: '31.8%', minHeight: 44, borderRadius: 10, backgroundColor: c.well, alignItems: 'center', justifyContent: 'center' },
  keyText: { fontFamily: MONO['500'], fontSize: 20, color: c.ink },
  hint: { fontSize: 13, lineHeight: 18, color: c.ink2 },
  siteRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  siteMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: c.line, backgroundColor: c.raised, paddingHorizontal: 12 },
  siteText: { flex: 1, fontSize: 15, color: c.ink2 },
  siteTextOn: { color: c.ink },
  siteClear: { width: 32, height: 32, borderRadius: 16, backgroundColor: c.well, alignItems: 'center', justifyContent: 'center' },
  save: { minHeight: 50, borderRadius: 25, backgroundColor: c.act, alignItems: 'center', justifyContent: 'center' },
  saveOff: { opacity: 0.45 },
  saveText: { fontSize: 16, fontWeight: '700', color: c.onAct },
});
