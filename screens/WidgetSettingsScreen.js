// Ajustes > Widget (docs/specs/widget.md WG-2..5, WG-30; picture docs/design/widget-dosetrace.html section 5): the
// live preview, the privacy switch (the compound name on the widget, off by default) and the list that picks what the
// one DoseTrace widget shows. Both choices are profile keys (widgetKind, widgetShowName), saved to the account like
// the other Settings switches (a failed save reverts the control and says so). Estimated amount now carries the Premium
// mark and, once chosen, the notice that says it follows the person's saved selection in Estimated amount in the body
// (copy: the approved names, decision cbb3157a). Theme tokens only.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TAB_SCREEN_EDGES } from '../lib/tabBarStyle';
import Svg, { Path } from 'react-native-svg';
import { useLanguage } from '../i18n/LanguageContext';
import { useTheme } from '../lib/theme';
import { CONTENT_MAX_WIDTH } from '../lib/responsive';
import { supabase, getCachedUser } from '../lib/supabase';
import { friendlyError } from '../lib/friendlyError';
import { usePremiumUpdates } from '../lib/usePremium';
import { availableWidgetKinds, previewWidget, scheduleWidgetRefresh } from '../lib/widgetRuntime';
import { previewCaptionKey, saveWidgetSetting, shownKinds, selectedKind, hiddenNote } from '../lib/widgetSettings';
import FeatureIcon from '../components/FeatureIcon';
import GradSwitch from '../components/GradSwitch';
import WholeWordText from '../components/WholeWordText';
import WidgetPreview from '../components/WidgetPreview';

const KINDS = [
  { id: 'next', icon: 'syringe', title: 'widget_title_next', desc: 'widget_kind_next_desc' },
  { id: 'today', icon: 'list', title: 'widget_title_today', desc: 'widget_kind_today_desc' },
  { id: 'vial', icon: 'type_vial', title: 'widget_title_vial_named', desc: 'widget_kind_vial_desc' },
  { id: 'level', icon: 'curve', title: 'widget_title_level_pick', desc: 'widget_kind_level_desc', premium: true },
  { id: 'shortcuts', icon: 'food', title: 'widget_title_shortcuts', desc: 'widget_kind_shortcuts_desc' },
];

// iOS 16.x holds one tap target in the small widget, so Atalhos is only offered in the medium size there.
const ios16 = Platform.OS === 'ios' && parseInt(String(Platform.Version), 10) < 17;

export default function WidgetSettingsScreen({ navigation }) {
  const { t } = useLanguage();
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const [kind, setKind] = useState('next');
  const [showName, setShowName] = useState(false);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState(null);
  const [available, setAvailable] = useState(null); // lib/widgetData availableKinds; null until read (every option shown, as before)
  const [premiumTick, setPremiumTick] = useState(0);
  usePremiumUpdates(() => setPremiumTick((n) => n + 1));

  useEffect(() => {
    getCachedUser().then((u) => {
      const m = (u && u.user_metadata) || {};
      if (KINDS.some((k) => k.id === m.widgetKind)) setKind(m.widgetKind);
      setShowName(m.widgetShowName === true);
    }).catch(() => {});
  }, []);
  useEffect(() => {
    let off = false;
    availableWidgetKinds().then((a) => { if (!off) setAvailable(a); }).catch(() => {});
    return () => { off = true; };
  }, [premiumTick]);
  useEffect(() => {
    let off = false;
    previewWidget({ widgetKind: kind, showName }).then((p) => { if (!off) setPreview(p); }).catch(() => {});
    return () => { off = true; };
  }, [kind, showName, premiumTick]);

  // Saved to the account; a failed save (offline) must not LOOK saved: the control goes back and says so.
  const save = useCallback(async (key, val, revert) => {
    setError(null);
    await saveWidgetSetting({
      updateUser: (u) => supabase.auth.updateUser(u), key, val, revert,
      onError: (err) => setError(friendlyError(err, t, 'error_save_failed')),
      refresh: () => scheduleWidgetRefresh(300),
    });
  }, [t]);
  // An option with nothing to show is not offered. A saved choice that is hidden stays saved untouched; the radio only
  // LOOKS on the next dose, which is what the widget then shows.
  const shown = useMemo(() => shownKinds(available), [available]);
  const shownKind = selectedKind(kind, shown);
  const hidden = hiddenNote(shown, t);
  const pickKind = (id) => { if (id === shownKind && id === kind) return; const prev = kind; setKind(id); save('widgetKind', id, () => setKind(prev)); };
  const toggleName = (v) => { const prev = showName; setShowName(v); save('widgetShowName', v, () => setShowName(prev)); };

  return (
    <SafeAreaView style={s.container} edges={TAB_SCREEN_EDGES}>
      <View style={[s.centered, s.navRow]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn} accessibilityRole="button" accessibilityLabel={t('back')} hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}>
          <Svg width={10} height={16} viewBox="0 0 10 16">
            <Path d="M8 2L2 8l6 6" fill="none" stroke={colors.ink} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
        </TouchableOpacity>
      </View>
      <ScrollView showsVerticalScrollIndicator={false} style={s.scroll} contentContainerStyle={s.centered}>
        <WholeWordText style={s.title} maxScale={1.4} accessibilityRole="header">{t('widget_settings_title')}</WholeWordText>

        <View style={s.prev}>
          <WidgetPreview snapshot={preview} />
          <View style={s.prevText}>
            <WholeWordText style={s.prevTitle}>{t('widget_preview_label')}</WholeWordText>
            {previewCaptionKey(showName, shownKind) ? <WholeWordText style={s.prevBody}>{t(previewCaptionKey(showName, shownKind))}</WholeWordText> : null}
          </View>
        </View>

        <WholeWordText style={s.secth}>{t('widget_privacy_title')}</WholeWordText>
        <View style={s.rows}>
          <View style={s.row}>
            <WholeWordText style={[s.k, { flex: 1 }]}>{t('widget_show_name')}</WholeWordText>
            <GradSwitch value={showName} onValueChange={toggleName} accessibilityLabel={t('widget_show_name')} />
          </View>
        </View>
        <WholeWordText style={s.foot}>{t('widget_privacy_note')}</WholeWordText>

        <WholeWordText style={s.secth}>{t('widget_what_shows')}</WholeWordText>
        <View style={s.rows}>
          {KINDS.filter((k) => shown.includes(k.id)).map((k, i) => (
            <TouchableOpacity key={k.id} style={[s.row, i > 0 && s.rowLine]} onPress={() => pickKind(k.id)} accessibilityRole="radio" accessibilityState={{ selected: shownKind === k.id }}>
              <View style={s.lt}>
                <FeatureIcon name={k.icon} size={22} color={colors.ink2} />
                <View style={{ flex: 1 }}>
                  <View style={s.kRow}>
                    <WholeWordText style={s.k}>{t(k.title)}</WholeWordText>
                    {k.premium ? (
                      <View style={s.prem}><FeatureIcon name="star" size={10} color={colors.attention} /><Text style={s.premText}>{t('widget_premium_mark')}</Text></View>
                    ) : null}
                  </View>
                  <WholeWordText style={s.ds}>{t(k.desc)}</WholeWordText>
                  {k.id === 'shortcuts' && ios16 ? <WholeWordText style={s.ds}>{t('widget_shortcuts_medium_note')}</WholeWordText> : null}
                </View>
              </View>
              <View style={[s.rad, shownKind === k.id && s.radOn]}>{shownKind === k.id ? <FeatureIcon name="check" size={13} color={colors.onInk} /> : null}</View>
            </TouchableOpacity>
          ))}
        </View>
        {/* Estimated amount now: follows the saved selection in Estimated amount in the body. */}
        {shownKind === 'level' && shown.includes('level') ? <WholeWordText style={s.notice}>{t('widget_level_notice')}</WholeWordText> : null}
        {hidden ? <WholeWordText style={s.notice}>{hidden}</WholeWordText> : null}
        <WholeWordText style={s.foot}>{t('widget_lock_note')}</WholeWordText>
        {error ? <WholeWordText style={s.error} accessibilityLiveRegion="polite">{error}</WholeWordText> : null}
        <View style={{ height: 40 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (c) => StyleSheet.create({
  centered: { width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  container: { flex: 1, backgroundColor: c.ground },
  navRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: 16, paddingTop: 4 },
  backBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: c.raised, alignItems: 'center', justifyContent: 'center' },
  scroll: { flex: 1 },
  title: { fontSize: 34, lineHeight: 41, fontWeight: '700', color: c.ink, letterSpacing: -0.8, paddingHorizontal: 20, paddingTop: 8, paddingBottom: 6 },
  prev: { marginHorizontal: 16, marginTop: 10, backgroundColor: c.well, borderRadius: 22, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 14 },
  prevText: { flex: 1 },
  prevTitle: { fontSize: 13, lineHeight: 18, fontWeight: '700', color: c.ink, marginBottom: 3 },
  prevBody: { fontSize: 12.5, lineHeight: 17, color: c.ink3 },
  secth: { marginHorizontal: 20, marginTop: 18, marginBottom: 8, fontSize: 14, fontWeight: '600', color: c.ink2 },
  rows: { marginHorizontal: 16, backgroundColor: c.raised, borderRadius: 22, paddingHorizontal: 16 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 54, paddingVertical: 12 },
  rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line },
  lt: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  kRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  k: { fontSize: 15.5, lineHeight: 20, fontWeight: '600', color: c.ink },
  ds: { fontSize: 12.5, lineHeight: 16, color: c.ink3, marginTop: 2 },
  prem: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 8, borderWidth: 1, borderColor: c.attention, paddingHorizontal: 6, paddingVertical: 3 },
  premText: { fontSize: 10.5, fontWeight: '600', letterSpacing: 0.3, color: c.attention, textTransform: 'uppercase' },
  rad: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.8, borderColor: c.line, alignItems: 'center', justifyContent: 'center' },
  radOn: { backgroundColor: c.ink, borderColor: c.ink },
  foot: { marginHorizontal: 22, marginTop: 8, fontSize: 12.5, lineHeight: 17, color: c.ink3 },
  notice: { marginHorizontal: 16, marginTop: 10, backgroundColor: c.well, borderRadius: 16, padding: 14, fontSize: 13, lineHeight: 18, color: c.ink2 },
  error: { marginHorizontal: 22, marginTop: 10, fontSize: 13, lineHeight: 18, color: c.risk },
});
