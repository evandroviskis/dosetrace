import { useState, useMemo, useRef } from 'react';
import { markRanges, markedPieces } from '../lib/appSearchText';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Linking,
  Platform,
  AccessibilityInfo,
  findNodeHandle,
} from 'react-native';
import DecoratedText from '../components/DecoratedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TAB_SCREEN_EDGES } from '../lib/tabBarStyle';
import Svg, { Path } from 'react-native-svg';
import { useLanguage } from '../i18n/LanguageContext';
import { fillStoreText } from '../lib/storeText';
import useFreeProtocolLimit from '../lib/useFreeProtocolLimit'; // OB-28: the account's free protocol count
import { useTheme } from '../lib/theme';
import { CONTENT_MAX_WIDTH } from '../lib/responsive';
import { faqTarget, faqGroupIndex, faqForPlatform } from '../lib/faqLinks';
import FeatureIcon from '../components/FeatureIcon';
import HowtoPlayer from '../components/HowtoPlayer';
import { useBook } from '../components/BookPanes';
import { pickVideo, rowState, formatDuration, rowA11yLabel, eventProps, focusBackAfterPlayer } from '../lib/howtoVideos';
import { useHowtoManifest, useProfileSex, videoOnlineNow } from '../lib/howtoRuntime';
import { Analytics } from '../lib/analytics';
import WholeWordText from '../components/WholeWordText';

// A group's own lines (CE-6, docs/specs/curve-explained.md): under the curve group's name the Bateman
// line, under its questions the estimate footer, the same words as the curve screen.
const GROUP_LINES = { curve: { sub: 'curve_sub', note: 'curve_foot' } };

// Graduated (Settings part 2, prototype faqScreen): back row, large title, each
// category is a plain raised list card with hairlines between questions, the open
// answer in ink2, and the contact card with the address as an underlined ink link.
// Same items, same order, same words as before.

// Monoline chevrons (prototype CHEV / DOWN / UP), drawn in the theme's ink.
function Chevron({ dir, color }) {
  if (dir === 'left') {
    return (
      <Svg width={10} height={16} viewBox="0 0 10 16">
        <Path d="M8 2L2 8l6 6" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    );
  }
  return (
    <Svg width={15} height={9} viewBox="0 0 16 10">
      <Path d={dir === 'up' ? 'M2 8l6-6 6 6' : 'M2 2l6 6 6-6'} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

// App search (AS-27): route.params.openQuestion = { id } (CE-6: by the question's stable id; an old
// { ci, qi } still works, lib/faqLinks) opens that question in view; mark = the typed words, marked in
// its question and answer (lib/appSearchText; the text never changes) until the person scrolls or
// closes it. route.params.openGroup = a group id (the curve's "Saiba mais") scrolls to that group, its
// questions closed.
export default function FAQScreen({ navigation, route }) {
  const { t, language } = useLanguage();
  const freeProtocols = useFreeProtocolLimit();
  // How-to videos (docs/specs/howto-videos.md): the manifest, this phone's family and the profile sex.
  const book = useBook();
  const sex = useProfileSex();
  const { manifest, online, markOffline, version } = useHowtoManifest();
  const [playing, setPlaying] = useState(null); // { id, q, video } while the player is open
  // HV-2: the open question's video row and the question itself (one question is open at a time), so
  // the screen reader goes back to the row once the player closes (lib/howtoVideos focusBackAfterPlayer).
  const vidRef = useRef(null);
  const qRef = useRef(null);
  const closePlayer = () => {
    setPlaying(null);
    // Android: TalkBack does not follow setAccessibilityFocus (a TYPE_VIEW_FOCUSED event under the new
    // architecture); a hover-enter on the row's own view moves it (S25 TalkBack, 2026-12-03). iOS: VoiceOver.
    focusBackAfterPlayer({
      target: vidRef,
      fallback: qRef,
      findNode: Platform.OS === 'android' ? (v) => v : findNodeHandle,
      setFocus: (n) => (Platform.OS === 'android' ? AccessibilityInfo.sendAccessibilityEvent(n, 'viewHoverEnter') : AccessibilityInfo.setAccessibilityFocus(n)),
      later: setTimeout,
    });
  };
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const faqData = faqForPlatform(t('faq_categories') || [], Platform.OS); // Android-only questions only there (lib/faqLinks)
  const hit = route && route.params && route.params.openQuestion ? faqTarget(faqData, route.params.openQuestion) : null;
  const hitKey = hit ? `${hit.ci}-${hit.qi}` : null;
  const groupAt = !hit && route && route.params && route.params.openGroup ? faqGroupIndex(faqData, route.params.openGroup) : -1;
  const landOn = hit || groupAt >= 0;
  const [openItem, setOpenItem] = useState(hitKey);
  const [mark, setMark] = useState(hit && route.params.mark ? route.params.mark : null);
  const scrollRef = useRef(null);
  const pos = useRef({ section: {}, list: {}, item: {} });
  const landed = useRef(false);
  const land = () => {
    if (!landOn || landed.current || !scrollRef.current) return;
    const p = pos.current;
    const y = hit ? [p.section[hit.ci], p.list[hit.ci], p.item[hitKey]] : [p.section[groupAt], 0, 0];
    if (y.some((v) => v == null)) return;
    landed.current = true;
    requestAnimationFrame(() => { if (scrollRef.current) scrollRef.current.scrollTo({ y: Math.max(0, y[0] + y[1] + y[2] - 12), animated: false }); });
  };
  const at = (kind, key) => (e) => { pos.current[kind][key] = e.nativeEvent.layout.y; land(); };
  const marked = (text, key) => {
    if (!mark || key !== hitKey) return text;
    return markedPieces(text, markRanges(text, mark)).map((p, i) => (p.mark ? <Text key={i} style={s.mark}>{p.text}</Text> : p.text));
  };

  function toggle(key) {
    setMark(null);
    setOpenItem(openItem === key ? null : key);
  }

  // HV-5: a tap checks the connection first — offline the row becomes the line, never an empty player.
  async function openVideo(id, q, video) {
    if (!(await videoOnlineNow())) { markOffline(); return; }
    setPlaying({ id, q, video });
    Analytics.howtoVideoOpened(eventProps(id, video));
  }

  return (
    <SafeAreaView style={s.container} edges={TAB_SCREEN_EDGES}>
      <View style={[s.centered, s.navRow]}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={s.backBtn}
          accessibilityRole="button"
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
        >
          <Chevron dir="left" color={colors.ink} />
          <WholeWordText style={s.backText}>{t('back')}</WholeWordText>
        </TouchableOpacity>
      </View>

      <ScrollView ref={scrollRef} showsVerticalScrollIndicator={false} style={s.scroll} contentContainerStyle={s.centered} onScrollBeginDrag={() => { if (mark) setMark(null); }}>
        <WholeWordText style={s.headerTitle} accessibilityRole="header">{t('faq_title')}</WholeWordText>
        <WholeWordText style={s.intro}>{t('faq_intro')}</WholeWordText>

        {faqData.map((section, si) => (
          <View key={section.id || si} style={s.section} onLayout={landOn ? at('section', si) : undefined}>
            <WholeWordText style={s.sectionLabel}>{section.category}</WholeWordText>
            {GROUP_LINES[section.id] ? <WholeWordText style={s.sectionSub}>{t(GROUP_LINES[section.id].sub)}</WholeWordText> : null}
            <View style={s.list} onLayout={hit ? at('list', si) : undefined}>
              {section.questions.map((item, qi) => {
                const key = `${si}-${qi}`;
                const isOpen = openItem === key;
                // HV-1 / HV-7 / HV-8: the video of this question in the app language for this phone, if any.
                const video = isOpen ? pickVideo(manifest, { id: item.id, lang: language, os: Platform.OS, book, sex, appVersion: version }) : null;
                const row = online === null ? null : rowState(video, online);
                return (
                  <View key={item.id || qi} onLayout={hit ? at('item', key) : undefined} style={qi > 0 ? s.itemDivider : null}>
                    <TouchableOpacity
                      ref={isOpen ? qRef : undefined}
                      style={[s.item, row && s.itemWithVid]}
                      onPress={() => toggle(key)}
                      activeOpacity={0.7}
                      accessibilityRole="button"
                      accessibilityState={{ expanded: isOpen }}
                    >
                      <View style={s.itemHeader}>
                        <WholeWordText style={s.itemQ}>{marked(item.q, key)}</WholeWordText>
                        <View style={s.itemChevron}>
                          <Chevron dir={isOpen ? 'up' : 'down'} color={colors.ink2} />
                        </View>
                      </View>
                      {isOpen && !(mark && key === hitKey) && (
                        <WholeWordText style={s.itemA}>{fillStoreText(item.a, t, Platform.OS, { freeProtocols })}</WholeWordText>
                      )}
                      {isOpen && mark && key === hitKey && (
                        <WholeWordText style={s.itemA}>{marked(fillStoreText(item.a, t, Platform.OS, { freeProtocols }), key)}</WholeWordText>
                      )}
                    </TouchableOpacity>
                    {/* HV-2: the video row is a sibling of the answer, outside the question's tap target. */}
                    {row === 'play' ? (
                      <TouchableOpacity
                        ref={vidRef}
                        style={s.vid}
                        onPress={() => openVideo(item.id, item.q, video)}
                        activeOpacity={0.7}
                        accessibilityRole="button"
                        accessibilityLabel={rowA11yLabel(video, item.q, t, language)}
                      >
                        <FeatureIcon name="play" size={16} color={colors.ink} />
                        <WholeWordText style={s.vidText}>{t('howto_watch')}</WholeWordText>
                        <WholeWordText style={s.vidDur}>{formatDuration(video.dur)}</WholeWordText>
                      </TouchableOpacity>
                    ) : null}
                    {row === 'offline' ? <WholeWordText style={s.vidOff}>{t('howto_offline')}</WholeWordText> : null}
                  </View>
                );
              })}
            </View>
            {GROUP_LINES[section.id] ? <WholeWordText style={s.sectionNote}>{t(GROUP_LINES[section.id].note)}</WholeWordText> : null}
          </View>
        ))}

        <View style={s.footer}>
          <WholeWordText style={s.footerTitle}>{t('faq_still_questions')}</WholeWordText>
          <WholeWordText style={s.footerText}>{t('faq_contact_us')}</WholeWordText>
          <TouchableOpacity
            onPress={() => Linking.openURL('mailto:hello@dosetrace.io').catch(() => {})}
            accessibilityRole="link"
            style={s.footerLink}
          >
            <DecoratedText style={s.footerEmail}>hello@dosetrace.io</DecoratedText>
          </TouchableOpacity>
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* HV-3 / HV-4: the player over the FAQ; closing it leaves the question open where it was and the
          screen reader back on the video row (HV-2). */}
      {/* Always mounted (visible follows playing): a Modal that is unmounted while on screen leaves its native window
          leaving with no one to report it (lib/sheetPresence), so the player keeps its window until it has closed. */}
      <HowtoPlayer
        video={playing ? playing.video : null}
        title={playing ? playing.q : ''}
        onClose={closePlayer}
        onFinished={() => { Analytics.howtoVideoFinished(eventProps(playing.id, playing.video)); closePlayer(); }}
        onFailed={() => { markOffline(); closePlayer(); }}
      />
    </SafeAreaView>
  );
}

const makeStyles = (c) => StyleSheet.create({
  centered: { width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  container: { flex: 1, backgroundColor: c.ground },
  navRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: 16 },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingRight: 12 },
  backText: { fontSize: 17, color: c.ink },
  scroll: { flex: 1 },
  headerTitle: { fontSize: 34, fontWeight: '700', color: c.ink, letterSpacing: -0.8, paddingHorizontal: 20, paddingTop: 4 },
  intro: { fontSize: 15, lineHeight: 20, color: c.ink2, marginHorizontal: 20, marginTop: 4, marginBottom: 4 },
  section: { marginTop: 18 },
  sectionLabel: { fontSize: 17, fontWeight: '600', color: c.ink, marginHorizontal: 20, marginBottom: 10 },
  sectionSub: { fontSize: 13, lineHeight: 18, color: c.ink3, marginHorizontal: 20, marginTop: -6, marginBottom: 10 },
  sectionNote: { fontSize: 13, lineHeight: 18, color: c.ink3, marginHorizontal: 20, marginTop: 8 },
  list: { marginHorizontal: 16, backgroundColor: c.raised, borderRadius: 22, paddingHorizontal: 16 },
  item: { paddingVertical: 14, minHeight: 56, justifyContent: 'center' },
  itemDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line },
  itemHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  itemQ: { fontSize: 17, lineHeight: 22, fontWeight: '600', color: c.ink, flex: 1 },
  itemChevron: { paddingTop: 7, flexShrink: 0 },
  itemA: { fontSize: 15, lineHeight: 21, color: c.ink2, marginTop: 8 },
  // How-to video row (picture "1 · a pergunta com vídeo" / "3 · sem internet"): quiet, under the answer.
  itemWithVid: { paddingBottom: 10 },
  vid: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line },
  vidText: { fontSize: 15, color: c.ink },
  vidDur: { marginLeft: 'auto', fontSize: 13, color: c.ink3, fontVariant: ['tabular-nums'] },
  vidOff: { fontSize: 13, lineHeight: 18, color: c.ink3, paddingTop: 10, paddingBottom: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line },
  mark: { backgroundColor: c.mark, color: c.ink }, // app search: the typed words (AS-27)
  footer: { marginHorizontal: 16, marginTop: 24, padding: 18, backgroundColor: c.raised, borderRadius: 24, alignItems: 'center', gap: 4 },
  footerTitle: { fontSize: 17, fontWeight: '600', color: c.ink, textAlign: 'center' },
  footerText: { fontSize: 15, lineHeight: 20, color: c.ink2, textAlign: 'center' },
  footerLink: { minHeight: 44, justifyContent: 'center' },
  footerEmail: { fontSize: 17, color: c.ink, textDecorationLine: 'underline', textDecorationColor: c.tick },
});
