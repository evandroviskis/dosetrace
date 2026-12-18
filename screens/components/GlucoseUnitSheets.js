// DI-37 (docs/specs/diario-insulina.md; approved picture docs/design/diario-insulina-unidade-glicemia.html):
//   GlucoseUnitQuestion — screens 1 and 2: "Em qual unidade você quer a glicemia no diário?", asked once when
//     the diary is first opened (and at the first glucose entry when it was skipped). NOTHING is preselected
//     (never guessed from the country or the phone), Continuar waits for a pick, and the link "Ainda não vou
//     registrar glicemia" (only where onSkip is given) closes it without choosing. The two example numbers are
//     only the format of each meter: nothing is ever shown as the other's equivalent.
//   GlucoseUnitChangeSheet — screen 5: the change later in Ajustes, with the message that the past stays as saved.
//   useGlucoseUnitAsk — what a glucose field uses: the chosen unit, and the question when there is none.
// Theme tokens only; no emoji; no colour on any number.
import { useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, Pressable, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Modal from '../../components/PresenceModal';
import FeatureIcon from '../../components/FeatureIcon';
import WholeWordText from '../../components/WholeWordText';
import DecoratedText from '../../components/DecoratedText';
import { useSheetEdgePad, EDGE_BLEED } from '../../components/useSheetInset';
import { useTheme } from '../../lib/theme';
import { MONO } from '../../lib/fonts';
import { useLanguage } from '../../i18n/LanguageContext';
import { decimalText } from '../../lib/localeFormat';
import { chooseGlucoseUnit, skipGlucoseQuestion } from '../../lib/glucoseUnitRuntime';
import { GLUCOSE_UNITS } from '../../lib/insulinDiary';

// The format of each meter, as a number in the language's decimal mark: 100 and 5,6.
const exampleOf = (unit, language) => (unit === 'mmol/L' ? decimalText(5.6, language) : '100');
// "112 mg/dL" / "5,6 mmol/L": the sample of an older entry in the unit being left.
const savedExampleOf = (unit, language) => `${unit === 'mmol/L' ? decimalText(5.6, language) : '112'} ${unit}`;

function Options({ pick, onPick, s, t, language }) {
  const names = { 'mg/dL': t('ins_gu_mgdl_name'), 'mmol/L': t('ins_gu_mmol_name') };
  return (
    <View style={s.stack}>
      {GLUCOSE_UNITS.map((u) => {
        const on = pick === u;
        return (
          <TouchableOpacity key={u} style={[s.opt, on && s.optOn]} onPress={() => onPick(u)} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={`${u}, ${names[u]}`}>
            <View style={[s.rad, on && s.radOn]}>{on ? <View style={s.radDot} /> : null}</View>
            <View style={s.optText}>
              <Text style={s.optName}>{u}</Text>
              <WholeWordText style={s.optSub}>{names[u]}</WholeWordText>
            </View>
            <View style={s.ex}>
              <Text style={s.exNum}>{exampleOf(u, language)}</Text>
              <WholeWordText style={s.exSmall}>{t('ins_gu_meter')}</WholeWordText>
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// onChosen(unit): after the choice is stored. onSkip: given only where "Ainda não vou registrar glicemia" exists.
export function GlucoseUnitQuestion({ visible, onChosen, onSkip, onClose }) {
  const { t, language } = useLanguage();
  const { colors: c } = useTheme();
  const s = useMemo(() => styles(c), [c]);
  const insets = useSafeAreaInsets();
  const footPad = 16 + Math.ceil(insets.bottom || 0); // the footer's own surface runs under the system bar
  const [pick, setPick] = useState(null);
  const [busy, setBusy] = useState(false);
  async function next() {
    if (!pick || busy) return;
    setBusy(true);
    const ok = await chooseGlucoseUnit(pick);
    setBusy(false);
    if (!ok) return;
    const u = pick;
    setPick(null);
    if (onChosen) onChosen(u);
  }
  async function skip() {
    if (busy) return;
    setBusy(true);
    await skipGlucoseQuestion();
    setBusy(false);
    setPick(null);
    if (onSkip) onSkip();
  }
  const close = () => { setPick(null); if (onClose) onClose(); };
  return (
    <Modal visible={!!visible} animationType="slide" surface="ground" onRequestClose={close}>
      <SafeAreaView style={s.screen} edges={['top', 'left', 'right']}>
        <View style={s.nav}>
          <TouchableOpacity style={s.navBtn} onPress={close} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} accessibilityRole="button" accessibilityLabel={t('back')}>
            <Text style={s.navChev}>{'‹'}</Text>
            <WholeWordText style={s.navText} numberOfLines={1}>{t('ins_gu_nav')}</WholeWordText>
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
          <WholeWordText style={s.h1} accessibilityRole="header">{t('ins_gu_title')}</WholeWordText>
          <WholeWordText style={s.intro}>{t('ins_gu_intro')}</WholeWordText>
          <Options pick={pick} onPick={setPick} s={s} t={t} language={language} />
          <View style={s.box}>
            <WholeWordText style={s.boxHead}>{t('ins_gu_same_head')}</WholeWordText>
            <WholeWordText style={s.boxBody}>{t('ins_gu_same_body')}</WholeWordText>
          </View>
          <WholeWordText style={s.hint}>{t('ins_gu_later')}</WholeWordText>
        </ScrollView>
        <View style={[s.foot, { paddingBottom: footPad }]}>
          <TouchableOpacity style={[s.primary, (!pick || busy) && s.primaryOff]} disabled={!pick || busy} onPress={next} accessibilityRole="button" accessibilityState={{ disabled: !pick || busy, busy }}>
            <WholeWordText style={s.primaryText}>{t('ins_gu_continue')}</WholeWordText>
          </TouchableOpacity>
          {onSkip ? (
            <TouchableOpacity style={s.linkBtn} onPress={skip} accessibilityRole="button">
              <DecoratedText style={s.link}>{t('ins_gu_skip')}</DecoratedText>
            </TouchableOpacity>
          ) : null}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

// The change in Ajustes: current = the unit in use. The message shows whenever the pick differs (screen 5).
export function GlucoseUnitChangeSheet({ visible, current, onUse, onClose }) {
  const { t, language } = useLanguage();
  const { colors: c } = useTheme();
  const s = useMemo(() => styles(c), [c]);
  const edgePad = useSheetEdgePad(18); // the sheet's own surface runs under the system bar (no scrim strip)
  const [picked, setPicked] = useState(null);
  const pick = picked || current;
  const differs = !!pick && pick !== current;
  const close = () => { setPicked(null); if (onClose) onClose(); };
  function use() {
    if (!differs) return;
    const u = pick;
    setPicked(null);
    if (onUse) onUse(u);
  }
  const body = differs
    ? t('ins_gu_change_body').replace('{unit}', pick).replace('{example}', savedExampleOf(current, language))
    : '';
  return (
    <Modal visible={!!visible} transparent animationType="slide" onRequestClose={close}>
      <Pressable style={s.scrim} onPress={close} accessible={false}>
        <Pressable style={[s.sheet, { paddingBottom: edgePad }]} onPress={() => {}} accessible={false} accessibilityViewIsModal onAccessibilityEscape={close}>
          <View style={s.head}>
            <WholeWordText style={s.title} accessibilityRole="header">{t('ins_set_glucose_unit')}</WholeWordText>
            <TouchableOpacity style={s.x} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} onPress={close} accessibilityRole="button" accessibilityLabel={t('cancel')}><FeatureIcon name="close" size={14} color={c.ink} /></TouchableOpacity>
          </View>
          <Options pick={pick} onPick={setPicked} s={s} t={t} language={language} />
          {differs ? (
            <View style={s.box}>
              <WholeWordText style={s.boxHead}>{t('ins_gu_change_head')}</WholeWordText>
              <WholeWordText style={s.boxBody}>{body}</WholeWordText>
            </View>
          ) : null}
          <TouchableOpacity style={[s.primary, !differs && s.primaryOff]} disabled={!differs} onPress={use} accessibilityRole="button" accessibilityState={{ disabled: !differs }}>
            <WholeWordText style={s.primaryText}>{differs ? t('ins_gu_use').replace('{unit}', pick) : t('ins_gu_continue')}</WholeWordText>
          </TouchableOpacity>
          <TouchableOpacity style={s.secondary} onPress={close} accessibilityRole="button">
            <WholeWordText style={s.secondaryText}>{t('cancel')}</WholeWordText>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// What a glucose field uses (the dose sheet, + Glicemia, the edit sheet): glucoseUnit is the parent's chosen unit
// (null while nothing is chosen). → { unit, needsUnit, ask(), question }: ask() opens the question and the
// field waits for it; question is the element to render inside the sheet. onUnitChosen(unit) tells the parent.
export function useGlucoseUnitAsk(glucoseUnit, onUnitChosen) {
  const [chosen, setChosen] = useState(null);
  const [open, setOpen] = useState(false);
  const unit = GLUCOSE_UNITS.includes(glucoseUnit) ? glucoseUnit : chosen;
  const question = (
    <GlucoseUnitQuestion
      visible={open}
      onChosen={(u) => { setChosen(u); setOpen(false); if (onUnitChosen) onUnitChosen(u); }}
      onClose={() => setOpen(false)}
    />
  );
  return { unit: unit || null, needsUnit: !unit, ask: () => setOpen(true), question };
}

const styles = (c) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.ground },
  nav: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: 16 },
  navBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  navChev: { fontSize: 28, lineHeight: 30, color: c.ink },
  navText: { fontSize: 16, color: c.ink },
  body: { paddingHorizontal: 18, paddingBottom: 24, gap: 12 },
  h1: { fontSize: 26, lineHeight: 32, fontWeight: '700', color: c.ink, letterSpacing: -0.4, marginTop: 6 },
  intro: { fontSize: 15, lineHeight: 21, color: c.ink2 },
  stack: { gap: 8 },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.raised, borderRadius: 20, padding: 14, borderWidth: 1.5, borderColor: 'transparent' },
  optOn: { borderColor: c.ink },
  rad: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: c.tick, alignItems: 'center', justifyContent: 'center' },
  radOn: { borderColor: c.ink },
  radDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: c.ink },
  optText: { flex: 1, gap: 2 },
  optName: { fontSize: 16, fontWeight: '600', color: c.ink },
  optSub: { fontSize: 13, lineHeight: 18, color: c.ink2 },
  ex: { alignItems: 'flex-end', maxWidth: '38%' },
  exNum: { fontFamily: MONO['500'], fontSize: 22, color: c.ink },
  exSmall: { fontSize: 11, color: c.ink3, textAlign: 'right' },
  box: { backgroundColor: c.raised, borderRadius: 20, padding: 16, gap: 6 },
  boxHead: { fontSize: 15, fontWeight: '700', color: c.ink },
  boxBody: { fontSize: 14, lineHeight: 21, color: c.ink2 },
  hint: { fontSize: 13, lineHeight: 18, color: c.ink2, marginHorizontal: 4 },
  foot: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 16, gap: 6, borderTopWidth: 1, borderTopColor: c.line, backgroundColor: c.ground },
  primary: { minHeight: 50, borderRadius: 25, backgroundColor: c.act, alignItems: 'center', justifyContent: 'center' },
  primaryOff: { opacity: 0.4 },
  primaryText: { fontSize: 16, fontWeight: '700', color: c.onAct },
  secondary: { minHeight: 48, borderRadius: 24, backgroundColor: c.well, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { fontSize: 16, fontWeight: '600', color: c.ink },
  linkBtn: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  link: { fontSize: 14, color: c.ink2, textDecorationLine: 'underline', textAlign: 'center' },
  scrim: { flex: 1, backgroundColor: c.scrim, justifyContent: 'flex-end' },
  sheet: { backgroundColor: c.raised, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 18, gap: 10, maxHeight: '92%', width: '100%', maxWidth: 560, alignSelf: 'center', ...EDGE_BLEED },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700', color: c.ink },
  x: { width: 32, height: 32, borderRadius: 16, backgroundColor: c.well, alignItems: 'center', justifyContent: 'center' },
});
