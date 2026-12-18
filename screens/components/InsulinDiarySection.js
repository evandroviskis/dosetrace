// The Diário de medições list (docs/specs/diario-insulina.md DI-25, DI-26; docs/specs/diario-medicoes.md DM-2, DM-11, DM-13;
// pictures 1e and 1f of docs/design/diario-medicoes.html): days newest first; each row is the time (mono), the insulins and
// units or the kind of the measurement (Glicemia, Pressão arterial, the typed name), remedy / pulse / meal / note under it,
// and the number with its unit on the right. Every number has the same ink
// and weight: no colour, no mark, no summary. The fixed notice is always at the foot. A tap on a row opens
// "Editar / Apagar"; Apagar first asks in a DoseTrace sheet that lists what goes. Theme tokens only; no emoji, and
// no analytics event anywhere in this diary (health privacy).
import { useMemo, useState, useRef, useEffect } from 'react';
import useKeptState from '../../components/useKeptState';
import { restorableDiaryRow } from '../../lib/keptRestore';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import FeatureIcon from '../../components/FeatureIcon';
import WholeWordText from '../../components/WholeWordText';
import { useTheme } from '../../lib/theme';
import { MONO } from '../../lib/fonts';
import { useWindowSize } from '../../lib/windowSize';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatTime, timeColumnWidth } from '../../lib/timeFormat';
import { listDays, insulinLineOf, subLineOf, glucoseOf, deleteLines } from '../../lib/insulinDiaryView';
import { rowDeletePlan } from '../../lib/insulinDiary';
import { deleteInsulinDiaryRow, editInsulinDiaryRow, recordMeasurement, editMeasurement } from '../../lib/database';
import { getCachedUser } from '../../lib/supabase';
import { errorSheet } from '../../lib/errorSheet';
import { requestSync, notifyDataChanged } from '../../lib/sync';
import { DTSheet, DTActionSheet } from './ProtocolParts';
import { InsulinEditSheet } from './InsulinSheets';
import MeasurementSheet from './MeasurementSheet';
import { footerKey, rowKind } from '../../lib/measurements';
import { describeStored } from '../../lib/injectionSites';
import { askAtDiary } from '../../lib/glucoseUnit';
import { GlucoseUnitQuestion } from './GlucoseUnitSheets';

const TIME_MAX_SCALE = 1.4; // the row time stops growing here: it never wraps per character
import { insulinNoticeSeen, dismissInsulinNotice } from '../../lib/insulinNoticeRuntime';
import { noticeBodyKeys } from '../../lib/measurements';

const hhmmOf = (ms) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

// diary: { rows, glucoseUnit, reload } from useInsulinDiary. onOpenSheet: opens the sheet for the consultation (the
// top button, drawn by the screen on the phone and here on the book's right page: sheetButton). title: drawn here.
export default function InsulinDiarySection({ diary, onOpenSheet, sheetButton = false, title = true }) {
  const { t, language, timeFormat } = useLanguage();
  const { colors: c } = useTheme();
  const s = useMemo(() => makeStyles(c), [c]);
  const [pick, setPick] = useState(null);     // the row whose Editar / Apagar choice is open
  const [confirm, setConfirm] = useState(null); // DTSheet config of the delete question
  const [editing, setEditing] = useKeptState('insulinDiary:editing', null, diary.ready ? (k) => restorableDiaryRow(k, diary.rows) : null); // the row in the edit sheet; kept across a fold / unfold remount (lib/keptState)
  // A row kept open across a fold is checked once the rows are loaded: gone or changed meanwhile, it is dropped (lib/keptRestore).
  const restoredEdit = useRef(editing != null);
  useEffect(() => {
    if (!restoredEdit.current || !diary.ready) return;
    restoredEdit.current = false;
    if (!restorableDiaryRow(editing, diary.rows)) setEditing(null); // only ever to drop it: a valid row is left as kept
  }, [diary.ready]); // eslint-disable-line react-hooks/exhaustive-deps
  // A measurement with no insulin dose (glucose alone, pressure, other) is edited in the measurement sheet; the same sheet adds a new one.
  const [measEditing, setMeasEditing] = useKeptState('measurements:editing', null, diary.ready ? (k) => restorableDiaryRow(k, diary.rows) : null);
  const [measNew, setMeasNew] = useKeptState('measurements:new', false); // kept across a fold / unfold remount (DM-27)
  // DM-15: a person with no insulin never passes the insulin path's notice; the same "Entendi" (once per account, durable) opens
  // with the diary the first time, without the sentence about hypoglycemia.
  const [notice, setNotice] = useState(null);
  useEffect(() => {
    if (!diary.ready || diary.hasInsulin) return undefined;
    let live = true;
    insulinNoticeSeen().then((seen) => {
      if (!live || seen) return;
      const [a, b] = noticeBodyKeys(false);
      setNotice({ title: t('ins_notice_head'), body: t(a), body2: t(b), buttons: [{ label: t('ins_notice_ok'), kind: 'primary', onPress: () => { dismissInsulinNotice(); } }] });
    });
    return () => { live = false; };
  }, [diary.ready, diary.hasInsulin]); // eslint-disable-line react-hooks/exhaustive-deps
  const [toast, setToast] = useState(null);
  // DI-37: the first time the diary opens, ask the glucose unit (nothing preselected); "Ainda não vou registrar
  // glicemia" stores that and the question then waits for the first glucose entry. Leaving it with the back
  // arrow asks again next time.
  const [unitClosed, setUnitClosed] = useState(false);
  const askUnit = !!diary.unitReady && !unitClosed && askAtDiary({ unit: diary.unit, skipped: diary.skipped });
  const nowMs = Date.now();
  // The saved site's name, as the app names it everywhere (the body map's wording).
  const siteText = (stored) => describeStored(stored, t);
  // The person's own log for the map's "longest unused" line.
  const siteLogs = useMemo(() => diary.rows.flatMap((r) => (r.doses || []).filter((d) => d.site).map((d) => ({ injection_site: d.site, logged_at: new Date(r.atMs).toISOString() }))), [diary.rows]);
  const timeScale = Math.min(useWindowSize().fontScale || 1, TIME_MAX_SCALE); // the time grows with the system text size up to 1.4x; its column with it
  const timeW = Math.ceil(timeColumnWidth(language, timeFormat) * timeScale); // one width for every row: the titles start at the same x in every language and 12 / 24 h
  const days = useMemo(() => listDays(diary.rows, Date.now(), t, language), [diary.rows, t, language]);

  function afterWrite() {
    notifyDataChanged('dose_logs');
    requestSync();
    diary.reload();
  }
  function askDelete(row) {
    const lines = deleteLines(row, t, language, siteText);
    setConfirm({
      title: t('ins_del_title'),
      body: t('ins_del_body'),
      body2: lines.join('\n'),
      buttons: [
        { label: t('cancel'), kind: 'secondary' }, // cancel deletes nothing
        { label: t('ins_del_confirm'), kind: 'danger', onPress: () => doDelete(row) },
      ],
    });
  }
  function doDelete(row) {
    try { deleteInsulinDiaryRow(rowDeletePlan(row)); } catch (err) {
      // Nothing was deleted (one transaction): say so, keep the row, reload to stay consistent with the database.
      setConfirm(errorSheet(t, 'save', t('ins_save_failed')));
      diary.reload();
      return;
    }
    afterWrite();
    setToast(t('ins_deleted'));
    setTimeout(() => setToast(null), 2500);
  }
  async function saveEdit(edits) {
    const row = editing;
    const user = await getCachedUser();
    if (!user || !user.id || !row) return false;
    try { editInsulinDiaryRow(user.id, row, edits); } catch { return false; }
    afterWrite();
    return true;
  }
  async function saveMeasurement({ plan, protocolId, atMs }) {
    const user = await getCachedUser();
    if (!user || !user.id || !plan || !plan.ok) return false;
    try {
      if (measEditing) editMeasurement(measEditing, plan, { atMs, protocolId });
      else recordMeasurement(user.id, plan, protocolId);
    } catch { return false; }
    afterWrite();
    return true;
  }
  const isPlainMeasurement = (row) => !(row.doses && row.doses.length) && !row.meal && rowKind(row) != null;
  function openRow(row) {
    setPick({
      title: [formatTime(hhmmOf(row.atMs), language, timeFormat), insulinLineOf(row, t, language)].join(' · '),
      options: [
        { label: t('ins_row_edit'), onPress: () => (isPlainMeasurement(row) ? setMeasEditing(row) : setEditing(row)) },
        { label: t('ins_row_delete'), onPress: () => askDelete(row) },
      ],
      cancelLabel: t('cancel'),
    });
  }

  return (
    <ScrollView showsVerticalScrollIndicator={false} style={s.scroll} contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
      {title ? (
        <View style={s.titleRow}>
          <WholeWordText style={s.title} accessibilityRole="header">{t('ins_hub_title')}</WholeWordText>
          <View style={s.btnRow}>
            <TouchableOpacity style={s.addBtn} hitSlop={{ top: 4, bottom: 4 }} onPress={() => setMeasNew(true)} accessibilityRole="button" accessibilityLabel={t('meas_btn').replace(/^\+\s*/, '')}>
              <FeatureIcon name="plus" size={14} color={c.ink} />
              <WholeWordText style={s.sheetBtnText}>{t('meas_btn').replace(/^\+\s*/, '')}</WholeWordText>
            </TouchableOpacity>
            {sheetButton ? (
              <TouchableOpacity style={s.sheetBtn} hitSlop={{ top: 4, bottom: 4 }} onPress={onOpenSheet} accessibilityRole="button">
                <FeatureIcon name="arrow_up" size={16} color={c.ink} />
                <WholeWordText style={s.sheetBtnText}>{t('ins_sheet_btn')}</WholeWordText>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      ) : null}
      {diary.rows.length === 0 ? (
        <View style={s.group}><WholeWordText style={s.empty}>{t('meas_diary_empty')}</WholeWordText></View>
      ) : days.map((day) => (
        <View key={day.dayKey}>
          <WholeWordText style={s.dayHead} accessibilityRole="header">{day.header}</WholeWordText>
          <View style={s.group}>
            {day.rows.map((r, i) => {
              const g = glucoseOf(r, language);
              const sub = subLineOf(r, siteText, t, language);
              const line = insulinLineOf(r, t, language);
              return (
                <TouchableOpacity key={r.key} style={[s.row, i > 0 && s.rowSep]} onPress={() => openRow(r)} accessibilityRole="button"
                  accessibilityLabel={[formatTime(hhmmOf(r.atMs), language, timeFormat), line, sub, g ? `${g.value}\u00A0${g.unit}` : ''].filter(Boolean).join(', ')}>
                  <Text style={[s.time, { width: timeW }]} maxFontSizeMultiplier={TIME_MAX_SCALE} numberOfLines={1}>{formatTime(hhmmOf(r.atMs), language, timeFormat)}</Text>
                  <View style={s.main}>
                    <WholeWordText style={s.line}>{line}</WholeWordText>
                    {sub ? <WholeWordText style={s.sub}>{sub}</WholeWordText> : null}
                  </View>
                  {g ? (
                    <View style={s.glu}>
                      <Text style={s.gluNum} maxFontSizeMultiplier={TIME_MAX_SCALE}>{g.value}</Text>
                      <Text style={s.gluUnit} maxFontSizeMultiplier={TIME_MAX_SCALE}>{g.unit}</Text>
                    </View>
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      ))}
      <WholeWordText style={s.notice}>{t(footerKey(diary.hasInsulin))}</WholeWordText>
      {toast ? <WholeWordText style={s.toast} accessibilityLiveRegion="polite">{toast}</WholeWordText> : null}
      <DTActionSheet config={pick} onClose={() => setPick(null)} />
      <DTSheet config={confirm} onClose={() => setConfirm(null)} />
      <DTSheet config={notice} onClose={() => setNotice(null)} />
      <GlucoseUnitQuestion visible={askUnit} onChosen={() => { setUnitClosed(true); diary.reload(); }} onSkip={() => { setUnitClosed(true); diary.reload(); }} onClose={() => setUnitClosed(true)} />
      <MeasurementSheet visible={measNew || !!measEditing} row={measEditing} remedies={diary.remedies} glucoseUnit={diary.unit} onUnitChosen={() => diary.reload()} onSave={saveMeasurement} onClose={() => { setMeasNew(false); setMeasEditing(null); }} />
      <InsulinEditSheet lateRestore={restoredEdit.current} visible={!!editing && (!restoredEdit.current || (diary.ready && restorableDiaryRow(editing, diary.rows) != null))} row={editing} glucoseUnit={diary.unit} onUnitChosen={() => diary.reload()} siteLogs={siteLogs} onSave={saveEdit} onClose={() => setEditing(null)} />
    </ScrollView>
  );
}

const makeStyles = (c) => StyleSheet.create({
  scroll: { flex: 1 },
  body: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 40, gap: 6, width: '100%', maxWidth: 560, alignSelf: 'center' },
  titleRow: { gap: 10, marginBottom: 6 },
  title: { fontSize: 28, fontWeight: '700', color: c.ink, lineHeight: 34, letterSpacing: -0.3, marginLeft: 4 },
  btnRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 14 },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36 },
  sheetBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 36 },
  sheetBtnText: { fontSize: 15, color: c.ink, fontWeight: '600' },
  dayHead: { fontSize: 13, fontWeight: '600', color: c.ink2, marginTop: 14, marginBottom: 6, marginLeft: 4 },
  group: { backgroundColor: c.raised, borderRadius: 20, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 16, paddingVertical: 13, minHeight: 44 },
  rowSep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line },
  time: { fontFamily: MONO['500'], fontSize: 14, color: c.ink2, fontVariant: ['tabular-nums'], flexShrink: 0, paddingTop: 2 },
  main: { flex: 1, minWidth: 0, gap: 2 },
  line: { fontSize: 16, fontWeight: '600', color: c.ink },
  sub: { fontSize: 13, color: c.ink2, lineHeight: 18 },
  glu: { alignItems: 'flex-end', minWidth: 52 },
  gluNum: { fontFamily: MONO['500'], fontSize: 16, fontWeight: '600', color: c.ink, fontVariant: ['tabular-nums'] },
  gluUnit: { fontSize: 11, color: c.ink2 },
  empty: { fontSize: 15, color: c.ink2, lineHeight: 21, padding: 18 },
  notice: { fontSize: 13, color: c.ink2, lineHeight: 19, marginTop: 18, paddingHorizontal: 4 },
  toast: { fontSize: 14, color: c.ink, textAlign: 'center', marginTop: 10 },
});
