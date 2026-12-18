// Insulin diary creation path (docs/specs/diario-insulina.md DI-2..DI-7, DI-9; approved picture
// docs/design/diario-insulina.html screens 2, 3 and 3b): the fixed notice once ("Entendi"), the picker
// (Basal / Rápida incl. Regular / Pré-misturas, search, several at once, "Outra insulina" with a typed
// name and kind) and the schedule (each insulin: an optional habitual time and reminder; a rapid can be
// "Sem horário fixo"). The free-plan line sits in the footer. Nothing here asks for a vial, concentration,
// syringe or dose: the units are typed at each application. Theme tokens only; no emoji.
//
// Props: visible, start ({ picked, other, skipPicker } from lib/insulinCreate startFromName, or null),
// addingToDiary (the diary exists: "Adicionar ao diário"), onCreate(rows) → Promise<boolean>, onClose.
// It is drawn INSIDE the new-protocol window (screens/ProtocolsScreen, the same Modal and its keyboard lift):
// never a second full-screen popup beside it (modalStacking guard), and the wheel sheet is presented from it.
import { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, Platform } from 'react-native';
import CheckMark from '../../components/CheckMark';
import FeatureIcon from '../../components/FeatureIcon';
import WholeWordText from '../../components/WholeWordText';
import { useTheme } from '../../lib/theme';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatTime, pickerButtons, pickerIs24Hour } from '../../lib/timeFormat';
import { timeColumns, timeAfter } from '../../lib/wheelPick';
import { INSULIN_PICKER, pickerSections } from '../../lib/insulinCatalog';
import { markedInsulins, pickerState, defaultLine, insulinRows, INSULIN_KINDS_PICKABLE } from '../../lib/insulinCreate';
import { insulinNoticeSeen, dismissInsulinNotice } from '../../lib/insulinNoticeRuntime';
import { DTPickerSheet, DTWheel, SystemPicker } from './ProtocolParts';
import { createSheetDraft } from '../../lib/sheetDraft';
import useRemountDraft from '../../components/useRemountDraft';
import { V as COLD_V, insulinCreateId, insulinCreateMatch, insulinCreateTyped, restoreInsulinCreate, startSig } from '../../lib/coldRestore';
import { openPicker } from '../../lib/pickerGate';

const ORDER = INSULIN_PICKER.map((e) => e.id);
const EMPTY_OTHER = { on: false, name: '', kind: null };
// The screen empties the window at every opening (memory only: what the phone kept for an app the OS killed comes back below, when
// the same entry is opened again) and clears everything when it is closed on purpose.
// start: the entry the window was opened from; only that entry's copy on the phone goes (another entry's draft stays for its own opening).
export const clearInsulinCreateDraft = (start = null) => createSheetDraft('insulinCreate').clear(insulinCreateId(start));
export const resetInsulinCreateDraftForOpening = () => createSheetDraft('insulinCreate').clearMemory();

export default function InsulinCreateFlow({ visible, start = null, addingToDiary = false, activeIds = null, userId, onCreate, onClose }) {
  const { colors: c } = useTheme();
  const { t, language, timeFormat } = useLanguage();
  const s = useMemo(() => styles(c), [c]);
  // Fold / unfold remounts this window while it is open: what was typed comes back from the draft (lib/sheetDraft).
  // The window is not mounted while closed, so the screen clears the draft when it opens and closes it (clearInsulinCreateDraft).
  const kept = useRemountDraft('insulinCreate');
  const [k0] = useState(() => (visible ? kept.take() : null));
  const restored = useRef(!!k0);
  const sig = startSig(start);
  const [step, setStep] = useState(k0 ? k0.step : null); // 'notice' | 'pick' | 'schedule'
  const [query, setQuery] = useState(k0 ? k0.query : '');
  const [picked, setPicked] = useState(k0 ? new Set(k0.picked) : new Set());
  const [other, setOther] = useState(k0 ? k0.other : EMPTY_OTHER);
  const [lines, setLines] = useState(k0 ? k0.lines : {});
  const [mode, setMode] = useState(k0 ? k0.mode : {}); // key → 'none' | 'time' (a rapid / typed insulin: "Sem horário fixo" or "Definir horário")
  const [saving, setSaving] = useState(false);
  const [timeFor, setTimeFor] = useState(null); // the line whose time sheet is open
  const [fromStart, setFromStart] = useState(k0 ? k0.fromStart : false);

  // Each opening starts clean: the notice first unless this account saw it (DI-2), then the picker, or the
  // schedule straight away for "É uma insulina?" → Sim (DI-9).
  useEffect(() => {
    if (!visible) return;
    if (restored.current) { restored.current = false; return; } // a remount while open keeps what was typed
    let alive = true;
    setQuery(''); setLines({}); setMode({}); setSaving(false); setTimeFor(null);
    setPicked(new Set(((start && start.picked) || []).filter((id) => !(activeIds && activeIds.has(id)))));
    setOther((start && start.other) || EMPTY_OTHER);
    setFromStart(!!(start && start.skipPicker));
    const after = start && start.skipPicker ? 'schedule' : 'pick';
    setStep(null);
    // the app was killed or started cold with this window typed in (DM-27): only when this same entry is opened again
    const applyCold = (hit) => {
      const r = restoreInsulinCreate(hit, { start, emptyOther: EMPTY_OTHER, activeIds });
      if (!r || !alive) return false;
      setStep(r.step); setQuery(r.query); setPicked(new Set(r.picked)); setOther(r.other); setLines(r.lines); setMode(r.mode); setFromStart(r.fromStart);
      return true;
    };
    const cold = kept.takeCold({ id: insulinCreateId(start), v: COLD_V.insulinCreate, match: insulinCreateMatch(start), apply: applyCold });
    if (cold && applyCold(cold)) return () => { alive = false; };
    insulinNoticeSeen().then((seen) => { if (alive) setStep(seen ? after : 'notice'); }).catch(() => { if (alive) setStep('notice'); });
    return () => { alive = false; };
  }, [visible, start]);
  useEffect(() => {
    if (!kept.sync(visible)) return;
    const st = { step, query, picked: Array.from(picked), other, lines, mode, fromStart, startSig: sig };
    kept.keep(st, step != null, { id: insulinCreateId(start), v: COLD_V.insulinCreate, persist: step != null && insulinCreateTyped(st, start) });
  }, [visible, step, query, picked, other, lines, mode, fromStart]); // eslint-disable-line react-hooks/exhaustive-deps

  const inDiary = (id) => !!(activeIds && activeIds.has(id));
  const sections = useMemo(() => pickerSections(query, t), [query, t]);
  const state = pickerState({ picked, other });
  const insulins = markedInsulins({ picked, other, order: ORDER, labelOf: (id) => t(id) });
  const kindWord = (k) => t(`ins_kind_${k || 'other'}`);
  const timeText = (hhmm) => formatTime(hhmm, language, timeFormat);

  function afterNotice() {
    dismissInsulinNotice().catch(() => {});
    setStep(start && start.skipPicker ? 'schedule' : 'pick');
  }
  function back() {
    if (step === 'schedule' && !fromStart) { setStep('pick'); return; }
    onClose && onClose();
  }
  function toggle(id) {
    setPicked((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }
  const lineOf = (key) => lines[key] || defaultLine();
  function setLine(key, patch) { setLines((prev) => ({ ...prev, [key]: { ...lineOf(key), ...patch } })); }
  const hasFixedField = (x) => x.kind === 'basal' || x.kind === 'premix';
  const showsTime = (x) => hasFixedField(x) || mode[x.key] === 'time';
  const canCreate = insulins.length > 0 && insulins.every((x) => !!x.kind) && !saving;

  async function create() {
    if (!canCreate) return;
    setSaving(true);
    const clean = {};
    for (const x of insulins) {
      const l = lineOf(x.key);
      clean[x.key] = showsTime(x) ? l : { time: '', reminder: false };
    }
    const rows = insulinRows({ insulins, lines: clean, userId, now: new Date(), frequencyLabel: t('protocols_daily') });
    let ok = false;
    try { ok = await onCreate(rows); } catch { ok = false; }
    setSaving(false);
    if (ok !== false && onClose) onClose();
  }

  // ── the time sheet (iPhone wheel / Android dialog), the app's own pickers ──
  const wheel12h = !/13/.test(formatTime('13:00', language, timeFormat));
  const dayParts = [
    formatTime('09:00', language, '12h').replace(/\d{1,2}[:.]\d{2}/, '').trim() || 'AM',
    formatTime('21:00', language, '12h').replace(/\d{1,2}[:.]\d{2}/, '').trim() || 'PM',
  ];
  const openTime = timeFor ? (lineOf(timeFor).time || '12:00') : '12:00';
  function pickTime(hhmm) {
    if (!timeFor) return;
    const had = lineOf(timeFor).time;
    setLine(timeFor, { time: hhmm, reminder: had ? lineOf(timeFor).reminder : true });
  }

  const nav = (title) => (
    <View style={s.nav}>
      <TouchableOpacity onPress={back} style={s.navSide} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} accessibilityRole="button" accessibilityLabel={t('cancel')}>
        <WholeWordText style={s.navBack} numberOfLines={1}>{step === 'schedule' && !fromStart ? t('back') : t('cancel')}</WholeWordText>
      </TouchableOpacity>
      <WholeWordText style={s.navTitle} numberOfLines={1}>{title}</WholeWordText>
      <View style={s.navSide} />
    </View>
  );
  const check = (on) => (
    <View style={[s.cb, on && s.cbOn]}>{on ? <CheckMark size={12} color={c.onAct} /> : null}</View>
  );
  const chip = (label, on, onPress, key) => (
    <TouchableOpacity key={key || label} hitSlop={{ top: 4, bottom: 4 }} style={[s.chip, on && s.chipOn]} onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected: on }}>
      <WholeWordText style={[s.chipText, on && s.chipTextOn]}>{label}</WholeWordText>
    </TouchableOpacity>
  );

  return (
    <View style={s.screen}>
        {step === 'notice' && (
          <View style={s.flex}>
            {nav(t('protocols_new_protocol'))}
            <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
              <View style={s.bigIc}><FeatureIcon name="droplet" size={26} color={c.ink} /></View>
              <WholeWordText style={s.h1} accessibilityRole="header">{t('ins_type_title')}</WholeWordText>
              <WholeWordText style={s.intro}>{t('ins_notice_intro')}</WholeWordText>
              <View style={s.noticeBox}>
                <WholeWordText style={s.noticeHead}>{t('ins_notice_head')}</WholeWordText>
                <WholeWordText style={s.noticeBody}>{t('ins_notice_body')}</WholeWordText>
                <WholeWordText style={s.noticeBody}>{t('meas_notice_account')}</WholeWordText>
              </View>
            </ScrollView>
            <View style={s.foot}>
              <TouchableOpacity style={s.primary} onPress={afterNotice} accessibilityRole="button">
                <WholeWordText style={s.primaryText}>{t('ins_notice_ok')}</WholeWordText>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {step === 'pick' && (
          <View style={s.flex}>
            {nav(t('ins_type_title'))}
            <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
              <WholeWordText style={s.h2} accessibilityRole="header">{t('ins_pick_title')}</WholeWordText>
              <TextInput
                style={s.search} value={query} onChangeText={setQuery} placeholder={t('ins_search')} placeholderTextColor={c.ink3}
                autoCorrect={false} autoCapitalize="none" returnKeyType="search" accessibilityLabel={t('ins_search')}
              />
              {sections.map((g) => (
                <View key={g.kind} style={s.section}>
                  <WholeWordText style={s.label}>{t(g.label)}</WholeWordText>
                  <View style={s.group}>
                    {g.items.map((e, i) => {
                      const used = inDiary(e.id);
                      const on = !used && picked.has(e.id);
                      return (
                        <TouchableOpacity key={e.id} style={[s.row, i > 0 && s.rowSep]} onPress={() => { if (!used) toggle(e.id); }} disabled={used}
                          accessibilityRole="checkbox" accessibilityState={{ checked: used || on, disabled: used }} accessibilityLabel={`${t(e.id)}, ${t(e.generic)}`}>
                          {check(on || used)}
                          <View style={[s.rowText, used && s.rowUsed]}>
                            <WholeWordText style={s.rowName}>{t(e.id)}</WholeWordText>
                            <WholeWordText style={s.rowSub}>{used ? t('ins_pick_in_diary') : t(e.generic)}</WholeWordText>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              ))}
              {!sections.length && <WholeWordText style={s.hint}>{t('ins_pick_none_found')}</WholeWordText>}
              <View style={s.section}>
                <View style={s.group}>
                  <TouchableOpacity style={s.row} onPress={() => setOther((o) => ({ ...o, on: !o.on }))}
                    accessibilityRole="checkbox" accessibilityState={{ checked: other.on }}>
                    {check(other.on)}
                    <View style={s.rowText}><WholeWordText style={s.rowName}>{t('ins_other')}</WholeWordText></View>
                  </TouchableOpacity>
                  {other.on && (
                    <View style={s.otherBox}>
                      <TextInput
                        style={s.input} value={other.name} onChangeText={(v) => setOther((o) => ({ ...o, name: v }))}
                        placeholder={t('ins_other_name_ph')} placeholderTextColor={c.ink3} autoCorrect={false} accessibilityLabel={t('ins_other_name_ph')}
                      />
                      <View style={s.chips}>
                        {INSULIN_KINDS_PICKABLE.map((k) => chip(t(`ins_chip_${k}`), other.kind === k, () => setOther((o) => ({ ...o, kind: k })), k))}
                      </View>
                      {state.otherIncomplete && String(other.name || '').trim() ? <WholeWordText style={s.hint}>{t('ins_other_kind_needed')}</WholeWordText> : null}
                    </View>
                  )}
                </View>
              </View>
            </ScrollView>
            <View style={s.foot}>
              <TouchableOpacity style={[s.primary, !state.canContinue && s.primaryOff]} disabled={!state.canContinue} onPress={() => setStep('schedule')}
                accessibilityRole="button" accessibilityState={{ disabled: !state.canContinue }}>
                <WholeWordText style={s.primaryText}>
                  {state.count === 0 ? t('ins_continue') : state.count === 1 ? t('ins_continue_one') : t('ins_continue_many').replace('{n}', String(state.count))}
                </WholeWordText>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {step === 'schedule' && (
          <View style={s.flex}>
            {nav(t('ins_type_title'))}
            <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
              <WholeWordText style={s.h2} accessibilityRole="header">{t('ins_sched_title')}</WholeWordText>
              <WholeWordText style={s.intro}>{t('ins_sched_sub')}</WholeWordText>
              {insulins.map((x) => {
                const line = lineOf(x.key);
                return (
                  <View key={x.key} style={s.card}>
                    <WholeWordText style={s.cardTitle}>{x.kind ? `${x.name} · ${kindWord(x.kind)}` : x.name}</WholeWordText>
                    {x.key === 'other' && (
                      <View style={s.chips}>
                        {INSULIN_KINDS_PICKABLE.map((k) => chip(t(`ins_chip_${k}`), other.kind === k, () => setOther((o) => ({ ...o, kind: k })), k))}
                      </View>
                    )}
                    {!hasFixedField(x) && x.kind && (
                      <View style={s.chips}>
                        {chip(t('ins_sched_no_time'), mode[x.key] !== 'time', () => setMode((m) => ({ ...m, [x.key]: 'none' })), 'none')}
                        {chip(t('ins_sched_set_time'), mode[x.key] === 'time', () => setMode((m) => ({ ...m, [x.key]: 'time' })), 'time')}
                      </View>
                    )}
                    {showsTime(x) && x.kind && (
                      <>
                        <WholeWordText style={s.fieldLabel}>{t('ins_sched_time_label')}</WholeWordText>
                        <TouchableOpacity style={s.timeField} onPress={() => openPicker(!!timeFor, () => setTimeFor(x.key))} accessibilityRole="button" accessibilityLabel={t('ins_sched_time_label')}>
                          <Text style={[s.timeText, !line.time && s.timePh]}>{line.time ? timeText(line.time) : '—'}</Text>
                        </TouchableOpacity>
                        {line.time ? (
                          <TouchableOpacity style={s.checkRow} onPress={() => setLine(x.key, { reminder: !line.reminder })}
                            accessibilityRole="checkbox" accessibilityState={{ checked: !!line.reminder }}>
                            {check(!!line.reminder)}
                            <WholeWordText style={s.checkText}>{hasFixedField(x) ? t('ins_sched_reminder_at') : t('ins_sched_reminder_opt')}</WholeWordText>
                          </TouchableOpacity>
                        ) : null}
                      </>
                    )}
                  </View>
                );
              })}
              <WholeWordText style={s.hint}>{t('ins_free_line')}</WholeWordText>
            </ScrollView>
            <View style={s.foot}>
              <TouchableOpacity style={[s.primary, !canCreate && s.primaryOff]} disabled={!canCreate} onPress={create}
                accessibilityRole="button" accessibilityState={{ disabled: !canCreate, busy: saving }}>
                <WholeWordText style={s.primaryText}>{addingToDiary ? t('ins_add_to_diary') : t('ins_create')}</WholeWordText>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {Platform.OS === 'ios' ? (
          <DTPickerSheet visible={!!timeFor} title={t('ins_sched_time_label')} doneLabel={t('done')} onDone={() => setTimeFor(null)} onCancel={() => setTimeFor(null)}>
            <DTWheel
              columns={timeColumns(openTime, wheel12h, dayParts)}
              onChange={(col, i) => pickTime(timeAfter(openTime, wheel12h, col, i))}
            />
          </DTPickerSheet>
        ) : (timeFor ? (
          <SystemPicker
            {...pickerButtons(t)}
            value={(() => { const [h, m] = openTime.split(':').map(Number); const d = new Date(); d.setHours(h, m, 0, 0); return d; })()}
            mode="time" is24Hour={pickerIs24Hour(timeFormat, language)} display="default"
            onChange={(event, date) => {
              const key = timeFor;
              setTimeFor(null);
              if (event.type === 'dismissed' || !date || !key) return;
              const hh = String(date.getHours()).padStart(2, '0');
              const mm = String(date.getMinutes()).padStart(2, '0');
              const had = lineOf(key).time;
              setLines((prev) => ({ ...prev, [key]: { ...lineOf(key), time: `${hh}:${mm}`, reminder: had ? lineOf(key).reminder : true } }));
            }}
          />
        ) : null)}
    </View>
  );
}

const styles = (c) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.ground },
  flex: { flex: 1 },
  nav: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: 16 },
  navSide: { flex: 1 },
  navBack: { fontSize: 16, color: c.ink },
  navTitle: { flex: 2, textAlign: 'center', fontSize: 16, fontWeight: '700', color: c.ink },
  body: { paddingHorizontal: 18, paddingBottom: 24, gap: 12 },
  bigIc: { width: 64, height: 64, borderRadius: 32, backgroundColor: c.raised, alignItems: 'center', justifyContent: 'center', marginTop: 18 },
  h1: { fontSize: 30, lineHeight: 36, fontWeight: '700', color: c.ink, letterSpacing: -0.5 },
  h2: { fontSize: 24, lineHeight: 30, fontWeight: '700', color: c.ink, letterSpacing: -0.3, marginTop: 6 },
  intro: { fontSize: 15, lineHeight: 21, color: c.ink2 },
  noticeBox: { backgroundColor: c.raised, borderRadius: 20, padding: 16, gap: 6 },
  noticeHead: { fontSize: 16, fontWeight: '700', color: c.ink },
  noticeBody: { fontSize: 15, lineHeight: 22, color: c.ink2 },
  search: { minHeight: 46, borderRadius: 14, borderWidth: 1, borderColor: c.line, backgroundColor: c.raised, paddingHorizontal: 14, fontSize: 16, color: c.ink },
  section: { gap: 6 },
  label: { fontSize: 12, letterSpacing: 0.7, textTransform: 'uppercase', color: c.ink3, marginLeft: 4 },
  group: { backgroundColor: c.raised, borderRadius: 20, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 8 },
  rowSep: { borderTopWidth: 1, borderTopColor: c.line },
  rowText: { flex: 1, gap: 2 },
  rowUsed: { opacity: 0.55 },
  rowName: { fontSize: 16, fontWeight: '600', color: c.ink },
  rowSub: { fontSize: 13, color: c.ink2 },
  cb: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: c.tick, alignItems: 'center', justifyContent: 'center' },
  cbOn: { backgroundColor: c.act, borderColor: c.act },
  otherBox: { gap: 10, paddingBottom: 14 },
  input: { minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: c.line, backgroundColor: c.well, paddingHorizontal: 12, fontSize: 16, color: c.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 36, borderRadius: 18, borderWidth: 1, borderColor: c.line, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  chipOn: { borderWidth: 1.5, borderColor: c.ink },
  chipText: { fontSize: 14, color: c.ink2 },
  chipTextOn: { color: c.ink, fontWeight: '600' },
  card: { backgroundColor: c.raised, borderRadius: 20, padding: 16, gap: 10 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: c.ink },
  fieldLabel: { fontSize: 13, color: c.ink2 },
  timeField: { minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: c.line, backgroundColor: c.well, paddingHorizontal: 14, justifyContent: 'center' },
  timeText: { fontSize: 18, color: c.ink, fontVariant: ['tabular-nums'] },
  timePh: { color: c.ink3 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40 },
  checkText: { flex: 1, fontSize: 15, color: c.ink },
  hint: { fontSize: 13, lineHeight: 18, color: c.ink2 },
  foot: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 14, backgroundColor: c.ground, borderTopWidth: 1, borderTopColor: c.line },
  primary: { minHeight: 50, borderRadius: 25, backgroundColor: c.act, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  primaryOff: { opacity: 0.45 },
  primaryText: { fontSize: 16, fontWeight: '700', color: c.onAct, textAlign: 'center' },
});
