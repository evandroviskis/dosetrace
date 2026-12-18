// The sheet for the consultation (docs/specs/diario-insulina.md DI-27, DI-28; diario-medicoes.md DM-20, picture 3b): first the
// question "Quantos dias exportar?" (7, 14, 30, 90 or Tudo; 30 preselected; "Continuar"), then the chosen period as a table, oldest to newest, on a white paper
// that is white in both themes (a printed page: the fixed values below are deliberate), the header "Registro feito pelo
// usuario", the period, the glucose unit and the fixed notice. "Exportar CSV" is free; "PDF" is Premium (the same
// fresh check and the same preview and paywall as My Body's records PDF). The files take the fixed names of
// lib/exportFile (removed by the sign-out, delete and switch wipes) and go through the same share sheet as My Body.
// No analytics event; nothing logged with values.
import { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, Animated, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Modal from '../../components/PresenceModal';
import * as FileSystem from 'expo-file-system/legacy';
import WholeWordText from '../../components/WholeWordText';
import { useTheme } from '../../lib/theme';
import { useLanguage } from '../../i18n/LanguageContext';
import { sheetRows, columns, previewCells, columnWidths, tableColumnsPx, periodLine, csvText, a4Html } from '../../lib/insulinSheet';
import { EXPORT_DAYS, DEFAULT_EXPORT_DAYS, footerKey } from '../../lib/measurements';
import { hasPremium } from '../../lib/entitlement';
import { describeStored } from '../../lib/injectionSites';
import { withTimeout } from '../../lib/withTimeout';
import { hasNativeModule } from '../../lib/nativeModule';
import { removeExportFiles, sharedFilePath, moveIntoSharedFile, INSULIN_CSV_NAME, INSULIN_PDF_NAME } from '../../lib/exportFile';
import { errorSheet, errorTitle } from '../../lib/errorSheet';
import { DTSheet } from './ProtocolParts';
import FeatureIcon from '../../components/FeatureIcon';
import { sheetStyles } from './InsulinSheets';
import { footerBottomPad } from '../../lib/footerGap';

// Fixed on purpose: the paper is a printed page, white with black text in light and dark (CLAUDE.md, fixed surface).
const BAR_MAX_SCALE = 1.4; // the top bar and the foot buttons stop growing here, like the other bars
const PAPER = { page: '#FFFFFF', ink: '#000000', rule: '#CCCCCC' };

// diary: { rows, glucoseUnit } from useInsulinDiary. onPremium(): the screen shows the PDF preview, then the paywall.
export default function InsulinConsultSheet({ visible, diary, onClose, onPremium }) {
  const { t, language, timeFormat } = useLanguage();
  const { colors: c } = useTheme();
  const s = useMemo(() => makeStyles(c), [c]);
  const ask = useMemo(() => sheetStyles(c), [c]); // the question's bottom sheet: the same frame as the other sheets
  // The Modal covers the whole window, the Fold's taskbar included, and the SafeAreaView inside it does not report the taskbar:
  // the bottom gap comes from the app's own inset (the way the other sheets clear the system's bottom bar), never from that view.
  const insets = useSafeAreaInsets();
  const footPad = footerBottomPad(insets.bottom);
  const askPad = 18 + Math.ceil(insets.bottom || 0);
  const [days, setDays] = useState(DEFAULT_EXPORT_DAYS);
  const [asked, setAsked] = useState(false); // false: the question "Quantos dias exportar?"; true: the sheet of that period
  useEffect(() => { if (visible) { setAsked(false); setDays(DEFAULT_EXPORT_DAYS); } }, [visible]);
  const [busy, setBusy] = useState(null); // 'csv' | 'pdf'
  const [problem, setProblem] = useState(null);
  const nowMs = useMemo(() => Date.now(), [visible, days, diary.rows]);
  const siteText = (stored) => describeStored(stored, t);
  const sheet = useMemo(() => sheetRows({ rows: diary.rows, days, nowMs, language, timeFormat, siteOf: siteText }), [diary.rows, days, nowMs, language, timeFormat, t]);
  const head = columns(sheet, t);
  const widths = columnWidths(sheet);
  const [tableW, setTableW] = useState(0); // the room inside the paper; the table scrolls sideways when its words need more
  const bodyRows = sheet.rows.map((r) => previewCells(sheet, r, t));
  const px = tableColumnsPx({ head, rows: bodyRows, widths, available: tableW, fontSize: 9 });
  const empty = sheet.rows.length === 0;
  const scrollX = useRef(new Animated.Value(0)).current; // the sideways offset: the date column follows it and stays in view
  const onTableScroll = useMemo(() => Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], { useNativeDriver: true }), [scrollX]);
  useEffect(() => { scrollX.setValue(0); }, [visible, days]);
  const daysLabel = (n) => (n === 'all' ? t('meas_days_all') : t('ins_cs_days').replace('{n}', String(n)));

  function failed() { setProblem(errorSheet(t, 'file', t('ins_cs_share_failed'))); }

  async function share(kind) {
    if (busy || empty) return;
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
      <SafeAreaView style={s.screen} edges={['top', 'left', 'right']}>
        <View style={s.nav}>
          <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} style={s.side} accessibilityRole="button">
            <WholeWordText style={s.close} maxScale={BAR_MAX_SCALE}>{t('ins_cs_close')}</WholeWordText>
          </TouchableOpacity>
          <WholeWordText style={s.navTitle} maxScale={BAR_MAX_SCALE} accessibilityRole="header">{t('ins_sheet_btn')}</WholeWordText>
          <View style={s.side} />
        </View>
          <ScrollView style={s.flex} contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
            <WholeWordText style={s.intro}>{days === 'all' ? t('meas_cs_intro_all') : t('ins_cs_intro').replace('{n}', String(days))}</WholeWordText>
            <View style={s.paper}>
              <WholeWordText style={s.pTitle}>{t('ins_hub_title')}</WholeWordText>
              <WholeWordText style={s.pSub}>{t('ins_cs_by_user')}</WholeWordText>
              <WholeWordText style={s.pSub}>{periodLine(sheet, t, language)}</WholeWordText>
              {empty ? (
                <View style={s.emptyBox}><WholeWordText style={s.pEmpty}>{t('ins_cs_empty')}</WholeWordText></View>
              ) : (
                <View onLayout={(e) => setTableW(Math.floor(e.nativeEvent.layout.width))}>
                  {px.total > tableW + 1 ? (
                    <WholeWordText style={s.pSwipe}>{t('ins_cs_swipe')}</WholeWordText>
                  ) : null}
                  <Animated.ScrollView horizontal showsHorizontalScrollIndicator={px.total > tableW + 1} persistentScrollbar nestedScrollEnabled onScroll={onTableScroll} scrollEventThrottle={16}>
                    <View style={{ width: px.total }}>
                      <View style={s.tHead}>
                        {head.map((h, i) => (i === 0
                          ? <Animated.View key={i} style={[s.frozen, { width: px.cols[0], transform: [{ translateX: scrollX }] }]}><Text style={s.th}>{h}</Text></Animated.View>
                          : <Text key={i} style={[s.th, { width: px.cols[i] }]}>{h}</Text>))}
                      </View>
                      {sheet.rows.map((r, i) => (
                        <View key={r.atMs + '-' + i} style={[s.tRow, i === sheet.rows.length - 1 && s.tRowLast]}>
                          {bodyRows[i].map((v, j) => (j === 0
                            ? <Animated.View key={j} style={[s.frozen, { width: px.cols[0], transform: [{ translateX: scrollX }] }]}><Text style={s.td}>{v}</Text></Animated.View>
                            : <Text key={j} style={[s.td, { width: px.cols[j] }]}>{v}</Text>))}
                        </View>
                      ))}
                    </View>
                  </Animated.ScrollView>
                </View>
              )}
              <WholeWordText style={s.pNotice}>{t(footerKey(diary.hasInsulin))}</WholeWordText>
            </View>
          </ScrollView>
          <View style={[s.foot, { paddingBottom: footPad }]}>
            <TouchableOpacity style={[s.btn, s.btnPrimary, (busy || empty) && s.btnOff]} onPress={() => share('csv')} disabled={!!busy || empty} accessibilityRole="button" accessibilityState={{ disabled: !!busy || empty, busy: busy === 'csv' }}>
              {busy === 'csv' ? <ActivityIndicator size="small" color={c.onAct} /> : <WholeWordText style={s.btnPrimaryText} maxScale={BAR_MAX_SCALE}>{t('ins_cs_csv')}</WholeWordText>}
            </TouchableOpacity>
            <TouchableOpacity style={[s.btn, s.btnSecondary, (busy || empty) && s.btnOff]} onPress={() => share('pdf')} disabled={!!busy || empty} accessibilityRole="button" accessibilityState={{ disabled: !!busy || empty, busy: busy === 'pdf' }}>
              {busy === 'pdf' ? <ActivityIndicator size="small" color={c.ink} /> : (
                <>
                  <WholeWordText style={s.btnSecondaryText} maxScale={BAR_MAX_SCALE}>{t('ins_cs_pdf')}</WholeWordText>
                  <View style={s.tag}><WholeWordText style={s.tagText} maxScale={BAR_MAX_SCALE}>{t('paywall_premium')}</WholeWordText></View>
                </>
              )}
            </TouchableOpacity>
          </View>
        {!asked ? (
          <View style={[StyleSheet.absoluteFill, ask.scrim]}>
            <View style={[ask.sheet, { paddingBottom: askPad, maxHeight: '92%' }]}>
              <View style={ask.head}>
                <WholeWordText style={ask.title} accessibilityRole="header">{t('meas_days_title')}</WholeWordText>
                <TouchableOpacity style={ask.x} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('cancel')}><FeatureIcon name="close" size={14} color={c.ink} /></TouchableOpacity>
              </View>
              <ScrollView style={s.askScroll} bounces={false} showsVerticalScrollIndicator>
              <View style={s.radioList}>
                {EXPORT_DAYS.map((n, i) => (
                  <TouchableOpacity key={String(n)} style={[s.radioRow, i > 0 && s.radioRule]} onPress={() => setDays(n)} accessibilityRole="radio" accessibilityState={{ selected: days === n }}>
                    <View style={[s.radioDot, days === n && s.radioDotOn]}>{days === n ? <View style={s.radioDotIn} /> : null}</View>
                    <WholeWordText style={s.radioText}>{daysLabel(n)}</WholeWordText>
                  </TouchableOpacity>
                ))}
              </View>
              <WholeWordText style={s.intro}>{t('meas_days_hint')}</WholeWordText>
              </ScrollView>
              <TouchableOpacity style={[s.btn, s.btnPrimary, s.askBtn]} onPress={() => setAsked(true)} accessibilityRole="button">
                <WholeWordText style={s.btnPrimaryText} maxScale={BAR_MAX_SCALE}>{t('ins_continue')}</WholeWordText>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
        <DTSheet config={problem} onClose={() => setProblem(null)} />
      </SafeAreaView>
    </Modal>
  );
}

const makeStyles = (c) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.raised },
  askBtn: { flex: 0, flexShrink: 0 }, // in the column the button keeps its own height (flex 1 let it be squeezed under the scroll)
  askScroll: { flexGrow: 0, flexShrink: 1 }, // the days question never outgrows the window: the choices scroll, Continuar stays
  flex: { flex: 1 },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, minHeight: 56 },
  side: { minWidth: 64, minHeight: 44, justifyContent: 'center' },
  close: { fontSize: 17, color: c.ink },
  navTitle: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600', color: c.ink },
  body: { padding: 16, gap: 12, width: '100%', maxWidth: 560, alignSelf: 'center' },
  askTitle: { fontSize: 22, fontWeight: '700', color: c.ink },
  intro: { fontSize: 15, lineHeight: 21, color: c.ink2 },
  radioList: { borderRadius: 14, borderWidth: 1, borderColor: c.line, backgroundColor: c.raised },
  radioRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50, paddingHorizontal: 14 },
  radioRule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line },
  radioDot: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: c.tick, alignItems: 'center', justifyContent: 'center' },
  radioDotOn: { borderColor: c.ink },
  radioDotIn: { width: 12, height: 12, borderRadius: 6, backgroundColor: c.ink },
  radioText: { fontSize: 17, color: c.ink },
  // The paper: white with black text in both themes (printed page).
  paper: { backgroundColor: PAPER.page, borderRadius: 6, padding: 14, gap: 4 },
  pTitle: { fontSize: 15, fontWeight: '700', color: PAPER.ink },
  pSub: { fontSize: 11, color: PAPER.ink },
  tHead: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: PAPER.ink, marginTop: 8, paddingBottom: 3 },
  th: { fontSize: 9, fontWeight: '600', color: PAPER.ink, paddingRight: 3 },
  tRow: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: PAPER.rule, paddingVertical: 3 },
  tRowLast: { borderBottomWidth: 0 },
  frozen: { zIndex: 1, backgroundColor: PAPER.page },
  td: { fontSize: 9, color: PAPER.ink, paddingRight: 3 },
  emptyBox: { paddingVertical: 28, alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: PAPER.rule, marginTop: 8 },
  pEmpty: { fontSize: 12, lineHeight: 17, color: PAPER.ink, textAlign: 'center' },
  pSwipe: { fontSize: 9, lineHeight: 12, color: PAPER.ink, marginBottom: 6 },
  pNotice: { fontSize: 8, lineHeight: 11, color: PAPER.ink, marginTop: 12, paddingTop: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: PAPER.rule },
  foot: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 24 },
  btn: { flex: 1, minHeight: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  btnPrimary: { backgroundColor: c.act },
  btnPrimaryText: { fontSize: 16, fontWeight: '700', color: c.onAct },
  btnSecondary: { backgroundColor: c.well },
  btnSecondaryText: { fontSize: 16, fontWeight: '700', color: c.ink },
  btnOff: { opacity: 0.6 },
  tag: { minHeight: 24, paddingHorizontal: 9, borderRadius: 12, borderWidth: 1, borderColor: c.line, justifyContent: 'center' }, // the app's Premium chip (BodyScreen otag)
  tagText: { fontSize: 12, fontWeight: '600', color: c.ink2 },
});
