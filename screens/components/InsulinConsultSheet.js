// The sheet for the consultation (docs/specs/diario-insulina.md DI-27, DI-28; diario-medicoes.md DM-20, picture 3b): first the
// question "Quantos dias exportar?" (7, 14, 30, 90 or Tudo; 30 preselected; "Continuar"), then the chosen period as a table, oldest to newest, on a white paper
// that is white in both themes (a printed page: the fixed values below are deliberate), the header "Registro feito pelo
// usuario", the period, the glucose unit and the fixed notice. "Exportar CSV" is free; "PDF" is Premium (the same
// fresh check and the same preview and paywall as My Body's records PDF). The files take the fixed names of
// lib/exportFile (removed by the sign-out, delete and switch wipes) and go through the same share sheet as My Body.
// No analytics event; nothing logged with values.
import { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Modal from '../../components/PresenceModal';
import * as FileSystem from 'expo-file-system/legacy';
import WholeWordText from '../../components/WholeWordText';
import { useTheme } from '../../lib/theme';
import { useLanguage } from '../../i18n/LanguageContext';
import { sheetRows, columns, cells, periodLine, csvText, a4Html } from '../../lib/insulinSheet';
import { EXPORT_DAYS, DEFAULT_EXPORT_DAYS, footerKey } from '../../lib/measurements';
import { hasPremium } from '../../lib/entitlement';
import { describeStored } from '../../lib/injectionSites';
import { withTimeout } from '../../lib/withTimeout';
import { hasNativeModule } from '../../lib/nativeModule';
import { removeExportFiles, sharedFilePath, moveIntoSharedFile, INSULIN_CSV_NAME, INSULIN_PDF_NAME } from '../../lib/exportFile';
import { errorSheet, errorTitle } from '../../lib/errorSheet';
import { DTSheet } from './ProtocolParts';

// Fixed on purpose: the paper is a printed page, white with black text in light and dark (CLAUDE.md, fixed surface).
const PAPER = { page: '#FFFFFF', ink: '#000000', rule: '#CCCCCC' };
// The widths of the columns (they must add up to 1): with and without the insulin / meal columns.
const widthsOf = (n, withInsulin, withMeal) => { const w = [0.1, 0.09, ...(withInsulin ? [0.15] : []), 0.17, 0.1, 0.09, 0.08, 0.12, ...(withMeal ? [0.1] : []), 0.2]; const sum = w.reduce((a, b) => a + b, 0); return w.map((x) => x / sum); };

// diary: { rows, glucoseUnit } from useInsulinDiary. onPremium(): the screen shows the PDF preview, then the paywall.
export default function InsulinConsultSheet({ visible, diary, onClose, onPremium }) {
  const { t, language, timeFormat } = useLanguage();
  const { colors: c } = useTheme();
  const s = useMemo(() => makeStyles(c), [c]);
  const [days, setDays] = useState(DEFAULT_EXPORT_DAYS);
  const [asked, setAsked] = useState(false); // false: the question "Quantos dias exportar?"; true: the sheet of that period
  useEffect(() => { if (visible) { setAsked(false); setDays(DEFAULT_EXPORT_DAYS); } }, [visible]);
  const [busy, setBusy] = useState(null); // 'csv' | 'pdf'
  const [problem, setProblem] = useState(null);
  const nowMs = useMemo(() => Date.now(), [visible, days, diary.rows]);
  const siteText = (stored) => describeStored(stored, t);
  const sheet = useMemo(() => sheetRows({ rows: diary.rows, days, nowMs, language, timeFormat, siteOf: siteText }), [diary.rows, days, nowMs, language, timeFormat, t]);
  const head = columns(sheet, t);
  const widths = widthsOf(head.length, sheet.hasInsulin, sheet.hasMeal);
  const daysLabel = (n) => (n === 'all' ? t('meas_days_all') : t('ins_cs_days').replace('{n}', String(n)));

  function failed() { setProblem(errorSheet(t, 'file', t('ins_cs_share_failed'))); }

  async function share(kind) {
    if (busy) return;
    if (kind === 'pdf') { // fresh check at the action: the file is never made for a free account
      setBusy('pdf');
      // The store can be unreachable and never answer: after 6 s the buttons recover with a neutral error.
      const premium = await withTimeout(hasPremium(), 6000, null);
      if (premium === null) { setBusy(null); failed(); return; }
      if (!premium) {
        setBusy(null);
        onClose();
        setTimeout(() => onPremium && onPremium(), 300);
        return;
      }
    }
    setBusy(kind);
    try {
      const Sharing = require('expo-sharing');
      await removeExportFiles(FileSystem); // older copies go first (cache, Documents, expo-print's folder)
      const fresh = sheetRows({ rows: diary.rows, days, nowMs: Date.now(), language, timeFormat, siteOf: siteText });
      let uri; let mime;
      if (kind === 'csv') {
        uri = sharedFilePath(FileSystem, INSULIN_CSV_NAME);
        await FileSystem.writeAsStringAsync(uri, csvText({ sheet: fresh, t, language }));
        mime = 'text/csv';
      } else {
        // Confirm the native module exists BEFORE requiring expo-print, whose top-level requireNativeModule would throw.
        if (!hasNativeModule('ExpoPrint')) { setBusy(null); setProblem(errorSheet(t, 'version', t('export_needs_build'))); return; }
        const Print = require('expo-print');
        const res = await Print.printToFileAsync({ html: a4Html({ sheet: fresh, t, language, hasInsulin: diary.hasInsulin }), width: 595, height: 842 }); // A4 in points
        uri = await moveIntoSharedFile(FileSystem, res.uri, INSULIN_PDF_NAME);
        mime = 'application/pdf';
      }
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: mime, dialogTitle: t('ins_sheet_btn') });
    } catch {
      failed();
    }
    setBusy(null);
  }

  return (
    <Modal visible={!!visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={s.screen}>
        <View style={s.nav}>
          <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} style={s.side} accessibilityRole="button">
            <WholeWordText style={s.close}>{t('ins_cs_close')}</WholeWordText>
          </TouchableOpacity>
          <WholeWordText style={s.navTitle} accessibilityRole="header">{t('ins_sheet_btn')}</WholeWordText>
          <View style={s.side} />
        </View>
        {!asked ? (
          <>
            <View style={[s.flex, s.body]}>
              <WholeWordText style={s.askTitle} accessibilityRole="header">{t('meas_days_title')}</WholeWordText>
              <View style={s.chips}>
                {EXPORT_DAYS.map((n) => (
                  <TouchableOpacity key={String(n)} style={[s.chip, days === n && s.chipOn]} onPress={() => setDays(n)} accessibilityRole="radio" accessibilityState={{ selected: days === n }}>
                    <WholeWordText style={[s.chipText, days === n && s.chipTextOn]}>{daysLabel(n)}</WholeWordText>
                  </TouchableOpacity>
                ))}
              </View>
              <WholeWordText style={s.intro}>{t('meas_days_hint')}</WholeWordText>
            </View>
            <View style={s.foot}>
              <TouchableOpacity style={[s.btn, s.btnPrimary]} onPress={() => setAsked(true)} accessibilityRole="button">
                <WholeWordText style={s.btnPrimaryText}>{t('ins_continue')}</WholeWordText>
              </TouchableOpacity>
            </View>
          </>
        ) : (
          <>
            <ScrollView style={s.flex} contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
              <WholeWordText style={s.intro}>{days === 'all' ? t('meas_cs_intro_all') : t('ins_cs_intro').replace('{n}', String(days))}</WholeWordText>
              <View style={s.paper}>
                <WholeWordText style={s.pTitle}>{t('ins_hub_title')}</WholeWordText>
                <WholeWordText style={s.pSub}>{t('ins_cs_by_user')}</WholeWordText>
                <WholeWordText style={s.pSub}>{periodLine(sheet, t, language)}</WholeWordText>
                <View style={s.tHead}>
                  {head.map((h, i) => <Text key={i} style={[s.th, { width: `${widths[i] * 100}%` }]}>{h}</Text>)}
                </View>
                {sheet.rows.length === 0 ? <WholeWordText style={s.pEmpty}>{t('ins_cs_empty')}</WholeWordText> : sheet.rows.map((r, i) => (
                  <View key={r.atMs + '-' + i} style={s.tRow}>
                    {cells(sheet, r, t).map((v, j) => (
                      <Text key={j} style={[s.td, { width: `${widths[j] * 100}%` }]}>{v}</Text>
                    ))}
                  </View>
                ))}
                <WholeWordText style={s.pNotice}>{t(footerKey(diary.hasInsulin))}</WholeWordText>
              </View>
            </ScrollView>
            <View style={s.foot}>
              <TouchableOpacity style={[s.btn, s.btnPrimary, busy && s.btnOff]} onPress={() => share('csv')} disabled={!!busy} accessibilityRole="button" accessibilityState={{ disabled: !!busy, busy: busy === 'csv' }}>
                {busy === 'csv' ? <ActivityIndicator size="small" color={c.onAct} /> : <WholeWordText style={s.btnPrimaryText}>{t('ins_cs_csv')}</WholeWordText>}
              </TouchableOpacity>
              <TouchableOpacity style={[s.btn, s.btnSecondary, busy && s.btnOff]} onPress={() => share('pdf')} disabled={!!busy} accessibilityRole="button" accessibilityState={{ disabled: !!busy, busy: busy === 'pdf' }}>
                {busy === 'pdf' ? <ActivityIndicator size="small" color={c.ink} /> : (
                  <>
                    <WholeWordText style={s.btnSecondaryText}>{t('ins_cs_pdf')}</WholeWordText>
                    <View style={s.tag}><WholeWordText style={s.tagText}>{t('paywall_premium')}</WholeWordText></View>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </>
        )}
        <DTSheet config={problem} onClose={() => setProblem(null)} />
      </SafeAreaView>
    </Modal>
  );
}

const makeStyles = (c) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.raised },
  flex: { flex: 1 },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, minHeight: 56 },
  side: { minWidth: 64, minHeight: 44, justifyContent: 'center' },
  close: { fontSize: 17, color: c.ink },
  navTitle: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600', color: c.ink },
  body: { padding: 16, gap: 12, width: '100%', maxWidth: 560, alignSelf: 'center' },
  askTitle: { fontSize: 22, fontWeight: '700', color: c.ink },
  intro: { fontSize: 15, lineHeight: 21, color: c.ink2 },
  chips: { flexDirection: 'row', gap: 8 },
  chip: { minHeight: 36, borderRadius: 18, borderWidth: 1, borderColor: c.line, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  chipOn: { borderWidth: 1.5, borderColor: c.ink },
  chipText: { fontSize: 14, color: c.ink2 },
  chipTextOn: { color: c.ink, fontWeight: '600' },
  // The paper: white with black text in both themes (printed page).
  paper: { backgroundColor: PAPER.page, borderRadius: 6, padding: 14, gap: 4 },
  pTitle: { fontSize: 15, fontWeight: '700', color: PAPER.ink },
  pSub: { fontSize: 11, color: PAPER.ink },
  tHead: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: PAPER.ink, marginTop: 8, paddingBottom: 3 },
  th: { fontSize: 9, fontWeight: '600', color: PAPER.ink, paddingRight: 3 },
  tRow: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: PAPER.rule, paddingVertical: 3 },
  td: { fontSize: 9, color: PAPER.ink, paddingRight: 3 },
  pEmpty: { fontSize: 11, color: PAPER.ink, marginVertical: 12 },
  pNotice: { fontSize: 8, lineHeight: 11, color: PAPER.ink, marginTop: 12, paddingTop: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: PAPER.rule },
  foot: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 24 },
  btn: { flex: 1, minHeight: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  btnPrimary: { backgroundColor: c.act },
  btnPrimaryText: { fontSize: 16, fontWeight: '700', color: c.onAct },
  btnSecondary: { backgroundColor: c.well },
  btnSecondaryText: { fontSize: 16, fontWeight: '700', color: c.ink },
  btnOff: { opacity: 0.6 },
  tag: { borderRadius: 10, backgroundColor: c.raised, paddingHorizontal: 8, paddingVertical: 2 },
  tagText: { fontSize: 11, fontWeight: '600', color: c.ink2 },
});
