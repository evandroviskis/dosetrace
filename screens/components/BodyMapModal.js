/**
 * BodyMapModal — the injection-site picker (Graduated redesign item 27, founder approved
 * 2026-09-30; prototype siteSheet() in docs/design/prototype.html).
 *
 * Bottom sheet on the founder's body images: Subcutaneous shows Front / Back, Intramuscular
 * shows Right side / Left side; the figure follows the profile's "Sex at birth" (male when
 * unknown). Under the image, a named list: one row per area with the shared bar
 * Right | Left | Both (founder 2026-10-02, Q1 = C; tapping the chosen side clears the area),
 * and "Somewhere else" for a site in the user's own words (stored as plain text, the existing
 * free-text format). Several areas can be picked; a dose still stores a list of site ids
 * (Both = the area's two side ids), and the figure's dots and the bars show the same list.
 * "Longest unused in your log" recalls the user's own log (hidden until a site is logged);
 * it is not advice.
 *
 * Points per sex and view, the list, the recall and the opening route are pure:
 * lib/bodySites.js. Stored site ids (lib/injectionSites.js) never change.
 *
 * Props:
 *   visible:        boolean
 *   onClose:        () => void
 *   onSave:         ({ stored, siteIds, type }) => void
 *   onSkip:         () => void   (optional — shows "Skip": keep the dose, no site; S-20 / S-25)
 *   onBack:         () => void   (optional — Android back; defaults to onClose)
 *   initialStored:  string (existing dose_logs.injection_site value)
 *   protocolName:   string (e.g. "BPC-157") — shown in subtitle
 *   protocolId:     id (optional) — opens on the route this protocol last used in the log
 *   recentLogs:     dose_log rows (the user's own log: recall + last route)
 *   sheet:          DoseTrace sheet config (optional) — a question asked while the picker is up
 *                   (the Android back "stay or leave?") is presented FROM the picker, never
 *                   beside it (one popup at a time, M1/M4)
 *   onSheetClose:   () => void — clears `sheet`
 *   insulin:        boolean — DI-36 (docs/design/diario-insulina-local.html): the same picker reduced to the
 *                   areas insulin is usually given in (abdomen, front of the thigh, back of the upper arm,
 *                   upper buttock); subcutaneous only (no route bar); "Somewhere else" as ever; the caption
 *                   "Areas used for insulin". The stored site is the same ids.
 *   draftKey:       string (optional) — lib/draftStore key of this dose's unsaved choice
 *                   (A-77 / BK-14): the picked spots and typed site come back when the picker
 *                   opens again for that dose after a fold, unfold or leaving the screen; the
 *                   screen clears it on every deliberate way out (Save, Skip, Cancel, Back)
 */

import { useState, useMemo, useEffect, useRef } from 'react';
import { DTSheet } from './ProtocolParts';
import {
  View,
  Text,
  TextInput,
  Image,
  Pressable,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
} from 'react-native';
import DecoratedText from '../../components/DecoratedText';
import Modal from '../../components/PresenceModal';
import { useWindowSize } from '../../lib/windowSize';
import Svg, { Ellipse, Circle, Path } from 'react-native-svg';
import { useLanguage } from '../../i18n/LanguageContext';
import { useTheme } from '../../lib/theme';
import { useSheetEdgePad, EDGE_BLEED } from '../../components/useSheetInset';
import useSheetKeyboard from '../../components/useSheetKeyboard';
import { CONTENT_MAX_WIDTH } from '../../lib/responsive';
import { getCachedUser } from '../../lib/supabase';
import { profileMeta } from '../../lib/pendingGateStore';
import { getDraft, setDraft, clearDraft } from '../../lib/draftStore';
import {
  getSiteById,
  parseStored,
  siteToStore,
  hasSavedSite as siteIsSaved,
} from '../../lib/injectionSites';
import {
  IMG_W,
  IMG_H,
  figureSex,
  viewsFor,
  defaultView,
  imageKey,
  siteOn,
  toggleSite,
  singleSite,
  areaSide,
  setAreaSide,
  figurePoints,
  listRows,
  siteLongest,
  openingRoute,
  storedType,
  insulinViews,
  insulinSiteIds,
  insulinFigurePoints,
  insulinListRows,
} from '../../lib/bodySites';
import CheckMark, { CrossMark } from '../../components/CheckMark';
import SegmentedBar from '../../components/SegmentedBar';
import { pluralKey } from '../../lib/plural';
import { labelColon } from '../../lib/localeFormat';
import WholeWordText from '../../components/WholeWordText';

// The founder's images (assets/body, @2x 600 x 750 and @3x 768 x 960).
const BODY_IMAGES = {
  m_front: require('../../assets/body/m_front.png'),
  m_back: require('../../assets/body/m_back.png'),
  m_right: require('../../assets/body/m_right.png'),
  m_left: require('../../assets/body/m_left.png'),
  f_front: require('../../assets/body/f_front.png'),
  f_back: require('../../assets/body/f_back.png'),
  f_right: require('../../assets/body/f_right.png'),
  f_left: require('../../assets/body/f_left.png'),
};

// The marks sit on the body image, a deliberately fixed light surface in both themes
// (prototype --figInk / --figDot / --figSel / --figOnSel). Everything else is themed.
const FIG = { ink: '#111315', dot: '#FFFFFF', sel: '#2350D8', onSel: '#FFFFFF' };

// Areas whose name already exists in 6 languages (group_*).
const AREA_EXISTING = { flank: 'group_flank', deltoid: 'group_deltoid', ventroglute: 'group_ventroglute', dorsoglute: 'group_dorsoglute' };

const FREE_TEXT_MAX = 40;

// The last figure sex read from the profile, so the next open draws the right figure at once.
let lastKnownSex = 'male';

export default function BodyMapModal({
  visible,
  onClose,
  onSave,
  onSkip = null,
  onBack = null,
  initialStored = null,
  protocolName = null,
  whenLabel = null, // the dose's time, shown after the name (Today redesign part 16)
  protocolId = null,
  recentLogs = [],
  sheet = null,
  onSheetClose = null,
  draftKey = null,
  insulin = false,
}) {
  const { t, language } = useLanguage();
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const restPad = useSheetEdgePad(24); // A-136 (2)
  // Android (sheetKeyboard.test.js): edge to edge, the Modal is not resized and the
  // KeyboardAvoidingView pads on iPhone only, so the keyboard covered the free-text site field
  // and Save. While the keyboard is up the sheet sits on it, capped to the room left (the
  // ScrollView scrolls; disclaimer and buttons stay above the keyboard), the focused field
  // scrolled into view, and the navigation-bar pad (under the keyboard) drops. iPhone unchanged.
  const kb = useSheetKeyboard(Platform.OS === 'android' && !!visible, { gap: 0, topRoom: 24 });
  const sheetPad = kb.lift ? 24 : restPad;
  const { width: winW, height: winH } = useWindowSize(); // the measured window: a fold re-sizes the map (A-129)
  // An older typed-in site ("left glute") has no spot: show the saved text itself so the
  // user sees what is stored; it is kept unless they pick a spot (A-55).
  const freeText = parseStored(initialStored).freeText;
  const hasSavedSite = siteIsSaved(initialStored);

  const [type, setType] = useState('subq');
  const [view, setView] = useState('front');
  const [selected, setSelected] = useState([]);
  const [other, setOther] = useState(null); // "Somewhere else": null = off, string = the typed words
  const [sex, setSex] = useState(lastKnownSex);

  // Hydrate from initialStored each time the modal opens; open on the saved route, else the
  // route this protocol last used in the log, else subcutaneous.
  // A choice kept for this dose (draftKey, A-77) opens instead, as it was left.
  const opened = useRef(null); // what the picker opened on from the saved site: { type, selected, other }
  useEffect(() => {
    if (!visible) return;
    const parsed = parseStored(initialStored);
    const route = insulin ? 'subq' : openingRoute({ initialStored, protocolId, logs: recentLogs || [] });
    opened.current = { type: route, selected: parsed.sites || [], other: null };
    const kept = draftKey ? getDraft(draftKey) : null;
    if (kept) {
      setType(kept.type); setView(kept.view); setSelected(kept.selected || []); setOther(kept.other != null ? kept.other : null);
      return;
    }
    setType(route);
    setView(defaultView(route));
    setSelected(parsed.sites || []);
    setOther(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, initialStored]);

  // Every change of the choice while open is kept for this dose; back to what it opened on is
  // no draft. Closing on purpose is the screen's to clear (it knows Save from a fold).
  useEffect(() => {
    if (!visible || !draftKey) return;
    const o = opened.current;
    const same = o && o.type === type && o.other === other && JSON.stringify(o.selected) === JSON.stringify(selected);
    if (!same) setDraft(draftKey, { type, view, selected, other });
    else clearDraft(draftKey);
  }, [visible, draftKey, type, view, selected, other]);

  // The figure follows the profile's "Sex at birth" (user_metadata.gender); male when unknown.
  useEffect(() => {
    if (!visible) return;
    let live = true;
    getCachedUser()
      .then((user) => {
        const next = figureSex(profileMeta(user)); // DV-114 Gate B 2: a sex kept on this phone counts
        lastKnownSex = next;
        if (live) setSex(next);
      })
      .catch(() => {});
    return () => { live = false; };
  }, [visible]);

  // The insulin map has fewer areas but the same sheet: on a phone the figure leaves room for the area list under it.
  const figCap = insulin ? Math.max(190, winH * 0.34 * (IMG_W / IMG_H)) : Infinity;
  const figW = Math.min(figCap, 300, Math.max(insulin ? 0 : 220, Math.min(winW, CONTENT_MAX_WIDTH) - 64));
  const figH = figW * (IMG_H / IMG_W);
  const k = figW / IMG_W;
  const points = useMemo(() => (insulin ? insulinFigurePoints(sex, view, figW) : figurePoints(sex, view, type, figW)), [sex, view, type, figW, insulin]);
  const rows = useMemo(() => (insulin ? insulinListRows(view) : listRows(type, view)), [type, view, insulin]);
  const longest = useMemo(
    () => (visible ? siteLongest({ view, type, logs: recentLogs || [], only: insulin ? insulinSiteIds() : undefined }) : null),
    [visible, view, type, recentLogs, insulin]
  );
  const isSug = (id) => !!longest && siteOn([longest.site.id], id) && !siteOn(selected, id);

  function pickRoute(next) {
    if (next === type) return;
    // The picked sites are kept (switching back shows them again); never cleared by a look.
    setType(next);
    setView(defaultView(next));
  }

  // A side chosen in an area's bar (Right | Left | Both, or null = cleared). Intramuscular:
  // show the picked side, like a tap on the figure does.
  function pickSides(next, side) {
    setSelected(insulin ? singleSite(selected, next) : next);
    setOther(null);
    if (type === 'im' && (side === 'right' || side === 'left')) setView(side);
  }

  function tapSite(id) {
    const adding = !siteOn(selected, id);
    setSelected(insulin ? singleSite(selected, toggleSite(selected, id)) : toggleSite(selected, id));
    setOther(null);
    // Intramuscular: show the side of a newly picked site.
    const site = getSiteById(id);
    if (adding && type === 'im' && site) setView(site.side === 'left' ? 'left' : 'right');
  }

  // "Somewhere else": typing a site in the user's own words replaces the picked spots.
  // Opened empty: an empty field never overwrites a site typed earlier (A-55).
  function tapOther() {
    if (other != null) { setOther(null); return; }
    setSelected([]);
    setOther('');
  }

  function handleSave() {
    const typed = other != null ? other.trim() : '';
    const stored = !selected.length && typed ? typed : siteToStore({ type: storedType(selected, type), selected, initialStored });
    onSave({
      stored,
      siteIds: selected,
      type: storedType(selected, type),
    });
  }

  // "Remove site" (S-20): sites are optional — clear the saved site (picked or typed)
  // without touching the dose. Goes through the same onSave path with no site.
  function handleRemove() {
    onSave({ stored: null, siteIds: [], type });
  }

  // Save is dimmed until a spot is picked or a site is typed (prototype obdim); an older
  // typed-in site kept on the row can be saved as it is.
  const canSave = selected.length > 0 || (other != null && other.trim().length > 0) || !!freeText;

  const views = insulin ? insulinViews() : viewsFor(type);
  const viewLabel = (v) => ({ front: t('bodymap_front'), back: t('bodymap_back'), right: t('bodymap_right_side'), left: t('bodymap_left_side') }[v]);
  const capLeft = { front: t('bodymap_your_right'), back: t('bodymap_your_left'), right: t('bodymap_back'), left: t('bodymap_front') }[view];
  const capRight = { front: t('bodymap_your_left'), back: t('bodymap_your_right'), right: t('bodymap_front'), left: t('bodymap_back') }[view];
  const areaLabel = (area) => (AREA_EXISTING[area] ? t(AREA_EXISTING[area]) : t('bodymap_area_' + area));
  const sideLabel = (site) => (site.side === 'left' ? t('bodymap_side_left') : t('bodymap_side_right'));
  const selectedNames = selected.map((id) => { const x = getSiteById(id); return x ? t(x.labelKey) : null; }).filter(Boolean);

  let longestText = null;
  if (longest) {
    const d = longest.days;
    const when = d == null ? t('bodymap_not_in_log')
      : d === 0 ? t('bodymap_used_today')
      : d === 1 ? t('bodymap_used_1_day')
      : t('bodymap_used_n_days').replace('{days}', String(d));
    longestText = { label: t(longest.site.labelKey), when };
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onBack || onClose}
    >
      <KeyboardAvoidingView style={kb.lift ? [s.overlay, { paddingBottom: kb.lift.bottom }] : s.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined} onLayout={kb.onLayout}>
        <View style={[s.sheet, { paddingBottom: sheetPad }, kb.sheetStyle]}>
          <View style={s.header}>
            <View style={{ flex: 1, gap: 2 }}>
              <WholeWordText style={s.title}>{t('bodymap_title')}</WholeWordText>
              {protocolName ? (
                <WholeWordText style={s.subtitle} numberOfLines={1}>
                  {protocolName}{whenLabel ? ` · ${whenLabel}` : ''}
                </WholeWordText>
              ) : null}
            </View>
            <TouchableOpacity
              style={s.round}
              onPress={onClose}
              hitSlop={{ top: 4, right: 4, bottom: 4, left: 4 }}
              accessibilityRole="button"
              accessibilityLabel={t('cancel')}
            >
              <CrossMark size={18} color={colors.ink2} />
            </TouchableOpacity>
          </View>

          {/* Route */}
          {insulin ? null : (
            <SegmentedBar
              style={s.routeBar}
              items={[{ key: 'subq', label: t('bodymap_subq') }, { key: 'im', label: t('bodymap_im') }]}
              value={type}
              onChange={pickRoute}
            />
          )}

          <ScrollView
            {...kb.scrollProps}
            style={s.scroll}
            contentContainerStyle={s.scrollBody}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <View style={s.figWrap}>
              {/* View: Front / Back, or Right side / Left side (full width, Q4 = B) */}
              <SegmentedBar
                items={views.map((v) => ({ key: v, label: viewLabel(v) }))}
                value={view}
                onChange={setView}
              />

              {insulin ? (
                <View style={s.areaNote}>
                  <View style={[s.areaNoteDot, { backgroundColor: FIG.sel }]} />
                  <WholeWordText style={s.foot}>{t('ins_site_caption')}</WholeWordText>
                </View>
              ) : null}

              {/* The body image with its marks */}
              <View style={{ width: figW, height: figH }}>
                <Image
                  source={BODY_IMAGES[imageKey(sex, view)]}
                  style={{ position: 'absolute', left: 0, top: 0, width: figW, height: figH }}
                  resizeMode="contain"
                  accessible={false}
                />
                <Svg width={figW} height={figH} style={StyleSheet.absoluteFill} pointerEvents="none">
                  {points.map((p) => (siteOn(selected, p.id)
                    ? <Ellipse key={'z' + p.id} cx={p.x} cy={p.y} rx={p.rx} ry={p.ry} fill={FIG.sel} />
                    : isSug(p.id)
                      ? <Ellipse key={'z' + p.id} cx={p.x} cy={p.y} rx={p.rx} ry={p.ry} fill="none" stroke={FIG.ink} strokeWidth={4 * k} strokeDasharray={[11 * k, 8 * k]} />
                      : null))}
                  {points.map((p) => (siteOn(selected, p.id)
                    ? <Path key={'d' + p.id} d={`M${p.x - 11 * k} ${p.y} l${7.5 * k} ${8 * k} ${14.5 * k} ${-16 * k}`} fill="none" stroke={FIG.onSel} strokeWidth={5.5 * k} strokeLinecap="round" strokeLinejoin="round" />
                    : <Circle key={'d' + p.id} cx={p.x} cy={p.y} r={12 * k} fill={FIG.dot} stroke={FIG.ink} strokeWidth={4.5 * k} />))}
                </Svg>
                {points.map((p) => {
                  const hit = Math.max(36, 92 * k);
                  const on = siteOn(selected, p.id);
                  return (
                    <Pressable
                      key={'t' + p.id}
                      onPress={() => tapSite(p.id)}
                      style={{ position: 'absolute', left: p.x - hit / 2, top: p.y - hit / 2, width: hit, height: hit, borderRadius: hit / 2 }}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={t(p.labelKey)}
                    />
                  );
                })}
              </View>
              <View style={[s.capRow, { width: figW }]}>
                <WholeWordText style={s.cap}>{capLeft}</WholeWordText>
                <WholeWordText style={s.cap}>{capRight}</WholeWordText>
              </View>
            </View>

            {/* The named list: one row per area, the bar Right | Left | Both with the sides in
                the image's order (front and intramuscular: your right first; back: your left
                first). The longest-unused side is dashed. */}
            <View style={s.list}>
              {rows.map((row, i) => {
                const ids = row.sites.map((site) => site.id);
                const items = row.sites.map((site) => ({ key: site.side, label: sideLabel(site), hint: isSug(site.id), accessibilityLabel: t(site.labelKey) }));
                if (!insulin) items.push({ key: 'both', label: t('bodymap_side_both'), accessibilityLabel: areaLabel(row.area) + ', ' + t('bodymap_side_both') });
                return (
                  <View key={row.area} style={[s.row, i > 0 && s.rowLine]}>
                    <WholeWordText style={s.rowText}>{areaLabel(row.area)}</WholeWordText>
                    <SegmentedBar
                      onWell
                      compact
                      allowDeselect
                      style={s.sideBar}
                      accessibilityLabel={areaLabel(row.area)}
                      items={items}
                      value={areaSide(selected, ids)}
                      onChange={(side) => pickSides(setAreaSide(selected, ids, side), side)}
                    />
                  </View>
                );
              })}
              <View style={[s.row, s.rowLine]}>
                <WholeWordText style={s.rowText}>{t('bodymap_somewhere_else')}</WholeWordText>
                <TouchableOpacity
                  style={[s.sideBtn, s.sideBtnWide, other != null && s.sideBtnOn]}
                  onPress={tapOther}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: other != null }}
                >
                  {other != null ? <CheckMark size={14} color={colors.onInk} /> : null}
                  <WholeWordText style={[s.sideBtnText, other != null && s.sideBtnTextOn]}>{t('bodymap_type_it_in')}</WholeWordText>
                </TouchableOpacity>
              </View>
            </View>

            {other != null ? (
              <View style={{ gap: 6 }}>
                <WholeWordText style={s.sec}>{t('bodymap_where_label')}</WholeWordText>
                <TextInput
                  style={s.input}
                  value={other}
                  onChangeText={setOther}
                  maxLength={FREE_TEXT_MAX}
                  placeholder={t('bodymap_where_placeholder')}
                  placeholderTextColor={colors.ink3}
                  autoFocus
                  returnKeyType="done"
                />
              </View>
            ) : null}

            {/* A site saved earlier as text (A-55): shown, and kept unless a spot is picked */}
            {freeText && selected.length === 0 && other == null ? (
              <View style={s.freeBox}>
                <WholeWordText style={s.sec}>
                  {t('bodymap_saved_text')} <Text style={{ fontWeight: '600' }}>{'“' + freeText + '”'}</Text>
                </WholeWordText>
                <WholeWordText style={s.foot}>{t('bodymap_saved_text_kept')}</WholeWordText>
              </View>
            ) : null}
          </ScrollView>

          {/* Fixed under the scroll so the viewport edge never cuts them (iPhone 2026-12-13) */}
          <View style={s.fixedInfo}>
            {longestText ? (
              <View style={s.sugLine}>
                <View style={s.sugKey} />
                <WholeWordText style={[s.foot, { flex: 1 }]}>
                  {t('bodymap_longest_in_log')} <Text style={{ color: colors.ink, fontWeight: '600' }}>{longestText.label}</Text> · {longestText.when}
                </WholeWordText>
              </View>
            ) : null}

            <WholeWordText style={s.summary}>
              {selected.length
                ? <><Text style={{ fontWeight: '600' }}>{t(pluralKey('bodymap_n_selected', selected.length, language)).replace('{count}', String(selected.length))}{labelColon(language)}</Text> {selectedNames.join(' · ')}</>
                : <Text style={{ color: colors.ink2 }}>{t('bodymap_no_selection')}</Text>}
            </WholeWordText>
          </View>

          {/* Disclaimer */}
          <WholeWordText style={s.disclaimer}>{t('bodymap_disclaimer')}</WholeWordText>

          {/* Actions: one primary (Save) */}
          <View style={s.actions}>
            <TouchableOpacity style={[s.btn, s.btnSecondary]} onPress={onClose} accessibilityRole="button">
              <WholeWordText style={s.btnSecondaryText}>{t('cancel')}</WholeWordText>
            </TouchableOpacity>
            <TouchableOpacity style={[s.btn, s.btnPrimary, !canSave && s.btnDim]} onPress={handleSave} disabled={!canSave} accessibilityRole="button" accessibilityState={{ disabled: !canSave }}>
              <WholeWordText style={s.btnPrimaryText}>{t('save')}</WholeWordText>
            </TouchableOpacity>
          </View>
          {hasSavedSite && (
            <TouchableOpacity style={s.btnLink} onPress={handleRemove} accessibilityRole="button">
              <DecoratedText style={s.btnRemoveText}>{t('bodymap_remove_site')}</DecoratedText>
            </TouchableOpacity>
          )}
          {onSkip && (
            <TouchableOpacity style={s.btnLink} onPress={onSkip} accessibilityRole="button">
              <DecoratedText style={s.btnSkipText}>{t('today_pick_site_skip')}</DecoratedText>
            </TouchableOpacity>
          )}
        </View>
      </KeyboardAvoidingView>
      <DTSheet config={sheet} onClose={onSheetClose || (() => {})} />
    </Modal>
  );
}

const makeStyles = (c) => StyleSheet.create({
  overlay: { flex: 1, backgroundColor: c.overlay, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: c.raised,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingTop: 20,
    paddingHorizontal: 16,
    paddingBottom: 24,
    maxHeight: '94%',
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    ...EDGE_BLEED,
  },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 12 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700', color: c.ink },
  subtitle: { fontSize: 15, lineHeight: 20, color: c.ink2 },
  round: { width: 36, height: 36, borderRadius: 18, backgroundColor: c.well, alignItems: 'center', justifyContent: 'center' },
  routeBar: { marginBottom: 12 },
  scroll: { flexShrink: 1 },
  fixedInfo: { gap: 8, paddingTop: 8 },
  scrollBody: { gap: 12, paddingBottom: 4 },
  figWrap: { alignItems: 'center', gap: 6 },
  capRow: { flexDirection: 'row', justifyContent: 'space-between' },
  cap: { fontSize: 12, lineHeight: 16, fontWeight: '500', color: c.ink2 },
  list: { backgroundColor: c.well, borderRadius: 16, paddingVertical: 2, paddingHorizontal: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 54 },
  rowLine: { borderTopWidth: 1, borderTopColor: c.line },
  rowText: { flex: 1, fontSize: 17, lineHeight: 22, color: c.ink },
  // The approved Q1 = C mockup: a 196 pt bar at the end of the row (38 pt, 14 pt text).
  sideBar: { width: 196, alignSelf: 'center' },
  sideBtn: {
    minWidth: 72,
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: c.raised,
    borderWidth: 1.5,
    borderColor: c.line,
  },
  sideBtnWide: { minWidth: 152 },
  sideBtnOn: { backgroundColor: c.ink, borderColor: c.ink },
  sideBtnText: { fontSize: 14, fontWeight: '600', color: c.ink },
  sideBtnTextOn: { color: c.onInk },
  sec: { fontSize: 15, lineHeight: 20, color: c.ink2 },
  foot: { fontSize: 13, lineHeight: 18, color: c.ink2 },
  input: {
    fontSize: 17,
    color: c.ink,
    backgroundColor: c.raised,
    borderRadius: 14,
    minHeight: 50,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: c.line,
  },
  freeBox: { gap: 4, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 14, backgroundColor: c.well },
  areaNote: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  areaNoteDot: { width: 10, height: 10, borderRadius: 5 },
  sugLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  sugKey: { width: 12, height: 12, borderRadius: 6, borderWidth: 1.2, borderStyle: 'dashed', borderColor: c.ink2, marginTop: 3 },
  summary: { fontSize: 17, lineHeight: 22, color: c.ink, minHeight: 22 },
  disclaimer: { fontSize: 13, lineHeight: 18, color: c.ink2, marginTop: 10, marginBottom: 12 },
  actions: { flexDirection: 'row', gap: 10 },
  btn: { minHeight: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  btnSecondary: { flex: 1, backgroundColor: c.well },
  btnSecondaryText: { fontSize: 17, fontWeight: '700', color: c.ink },
  btnPrimary: { flex: 1.4, backgroundColor: c.act },
  btnPrimaryText: { fontSize: 17, fontWeight: '700', color: c.onAct },
  btnDim: { opacity: 0.35 },
  btnLink: { alignSelf: 'center', minHeight: 40, justifyContent: 'center', paddingHorizontal: 16, marginTop: 4 },
  btnRemoveText: { fontSize: 17, color: c.risk, textDecorationLine: 'underline' },
  btnSkipText: { fontSize: 17, color: c.ink, textDecorationLine: 'underline' },
});
