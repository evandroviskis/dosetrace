// Ajustes › Código de indicação (founder decisions 209 and 210, 2026-12-02,
// docs/design/codigo-indicacao-paywall-ajustes.html): the back row ("Voltar"), the large title and the
// same referral card as the entry offer (components/ReferralCodeCard), without the card's own heading:
// the title "Código de indicação" appears once, as the screen title, like the other Ajustes screens
// (decision 210). After the first purchase the card is read-only (AP3, with or without a code).
// Theme tokens only, both themes.
import { useMemo, useRef } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { TAB_SCREEN_EDGES } from '../lib/tabBarStyle';
import { useLanguage } from '../i18n/LanguageContext';
import { useTheme } from '../lib/theme';
import { CONTENT_MAX_WIDTH } from '../lib/responsive';
import ReferralCodeCard from '../components/ReferralCodeCard';
import useKeyboardLift from '../components/useKeyboardLift';
import WholeWordText from '../components/WholeWordText';

export default function ReferralCodeScreen({ navigation }) {
  const { t } = useLanguage();
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const scrollRef = useRef(null);
  const kb = useKeyboardLift(scrollRef);

  return (
    <SafeAreaView style={s.container} edges={TAB_SCREEN_EDGES}>
      <View style={[s.centered, s.backRow]}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={s.backBtn}
          accessibilityRole="button"
          accessibilityLabel={t('back')}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Svg width={11} height={18} viewBox="0 0 10 16" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Path d="M8 2 L2 8 L8 14" fill="none" stroke={colors.ink} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
          <WholeWordText style={s.backText} numberOfLines={1}>{t('back')}</WholeWordText>
        </TouchableOpacity>
      </View>
      <ScrollView {...kb.scrollProps} showsVerticalScrollIndicator={false} contentContainerStyle={s.centered}>
        <WholeWordText style={s.title} maxScale={1.4} accessibilityRole="header">{t('settings_referral_code')}</WholeWordText>
        <View style={s.body}>
          <ReferralCodeCard kb={kb} showTitle={false} />
        </View>
        <View style={{ height: 40 }} />
        {kb.spacer}
      </ScrollView>
    </SafeAreaView>
  );
}

// picture: .backRow (44, chevron + Voltar 17) / .bigT 34/41 / .screenBody (16 sides, 16 top)
const makeStyles = (c) => StyleSheet.create({
  container: { flex: 1, backgroundColor: c.ground },
  centered: { width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  backRow: { minHeight: 44, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center' },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  backText: { fontSize: 17, color: c.ink },
  title: { fontSize: 34, lineHeight: 41, fontWeight: '700', color: c.ink, letterSpacing: -0.8, paddingHorizontal: 20, paddingTop: 4 },
  body: { paddingHorizontal: 16, paddingTop: 16, gap: 12 },
});
