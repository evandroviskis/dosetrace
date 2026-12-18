// Graduated building blocks for My Protocols (DESIGN.md §5, prototype.html part 3):
// the DoseTrace sheet that replaces the system alerts, the bottom action sheet (photo
// choice), the bottom picker sheet that holds the iPhone wheel, the vial cells (one cell
// per dose, remaining in data) and the enlarged syringe ruler. Theme tokens only.
import { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, Pressable, StyleSheet, Platform, ScrollView, ActivityIndicator, TextInput, KeyboardAvoidingView } from 'react-native';
import DecoratedText from '../../components/DecoratedText';
import Modal from '../../components/PresenceModal';
import Svg, { Rect, Line, Path, Text as SvgText } from 'react-native-svg';
import { useTheme } from '../../lib/theme';
import { useSheetGap, useSheetGapFooter } from '../../components/useSheetInset';
import { MONO } from '../../lib/fonts';
import { useWindowSize } from '../../lib/windowSize';
import FeatureIcon from '../../components/FeatureIcon';
import { vialCells } from '../../lib/todayFormat';
import { wheelSettle, dateColumns, dateAfter } from '../../lib/wheelPick';
import DateTimePicker from '@react-native-community/datetimepicker';
import { localISO } from '../../lib/localDate';
import { useLanguage } from '../../i18n/LanguageContext';
import { pickerButtons } from '../../lib/timeFormat';
import { useReleaseFieldBehind } from '../../components/tapAwayKeyboard';
import useRemountDraft from '../../components/useRemountDraft';
import { V as COLD_V, dtSheetId, dtSheetMatch, restoreDtSheet } from '../../lib/coldRestore';
import WholeWordText from '../../components/WholeWordText';

// A button's action runs only after the sheet is gone: presenting the camera, the
// photo library or another sheet while this one is still animating out fails on iOS.
// iOS reports the end through Modal.onDismiss; elsewhere (and as a fallback) a short timer.
function useAfterDismiss(open) {
  const pending = useRef(null);
  const timer = useRef(null);
  const run = () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const fn = pending.current;
    pending.current = null;
    if (fn) fn();
  };
  useEffect(() => {
    if (!open && pending.current) {
      timer.current = setTimeout(run, Platform.OS === 'ios' ? 700 : 0);
    }
  }, [open]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return { queue: (fn) => { pending.current = fn || null; }, onDismiss: run };
}

// Keep the last config on screen while the sheet fades out (config goes null first).
function useLast(config) {
  const last = useRef(config);
  if (config) last.current = config;
  return config || last.current;
}

// Centered DoseTrace sheet: optional icon in a well circle, title 22/700, body 17 ink2,
// buttons per the Graduated rules. config = { icon, title, body, link: { label, onPress },
// note, buttons:
// [{ label, kind: 'primary' | 'secondary' | 'danger', onPress }], onDismiss }.
// onDismiss (optional) runs when the sheet is closed WITHOUT a button (a tap outside, Android
// back) — the native alert's cancelable onDismiss — after the sheet has gone.
// Delete account UI (founder 2026-10-17, docs/design/delete-account-wait.html):
//   body2          a second paragraph under body (prototype .sb + .sb);
//   link.keepOpen  the link leaves the sheet up (the user comes back to the same place);
//   spinner        a theme token name (e.g. 'risk'): a spinner in the icon circle instead of an icon;
//   locked         a tap outside and Android back do nothing; the screen replaces the sheet itself.
// A-163 team message sheet (approved picture a163-messages.html, option A):
//   meta           a small ink3 line right under the title (the message's date, "1 de 2");
//   hint           a small ink2 line above the buttons ("Fica guardada em Ajustes › Suporte › …");
//   bodyInk        the body in ink 17/23 (the message itself, picture .mtext) instead of ink2.
// maxHeight (a prop, opt-in; council 2026-10-22): the sheet never grows past it — the icon, title,
//   text, hint and link scroll and the buttons (and note) stay pinned below, always on screen. Only
//   the team message sheet passes it (a long message in a locked sheet must never hide its button).
// AD-100 (picture ad99-ad100-labs.html, "Mudar a data deste exame"):
//   wheel          { columns, onChange }: the app's date wheel (DTWheel) under the text.
// Adherence report AR-19 (docs/specs/adherence-report.md, picture relatorio-adesao.html "Seu nome completo"):
//   input          { placeholder, defaultValue, autoCapitalize, textContentType, autoComplete }: one text field
//                  under the text; each button's onPress then receives what was typed, and a button with
//                  needsInput stays off (dimmed) while the field is empty. The sheet rises above the keyboard.
// No buttons: no empty button row.
// root (App.js DTSheet only): a root sheet goes ahead of the ordinary windows in the queue (lib/sheetPresence).
export function DTSheet({ config, onClose, maxHeight, root }) {
  const { colors: c } = useTheme();
  const s = useMemo(() => sheetStyles(c), [c]);
  const centerGap = useSheetGap(16); // A-136 (2): clear the system bottom bar (Android)
  const win = useWindowSize();
  const open = !!config;
  const shown = useLast(config);
  const after = useAfterDismiss(open);
  // The field's text, reset to its default each time a config with a field is shown. A remount while the sheet is
  // open (fold / unfold) takes back what was typed (lib/sheetDraft), for the same sheet (its title).
  const kept = useRemountDraft('dtSheet:input');
  const [k0] = useState(() => { const k = config && config.input ? kept.take() : null; return k && dtSheetMatch(config.title)(k) ? k : null; });
  const restored = useRef(!!k0);
  const [inputValue, setInputValue] = useState(k0 ? k0.text : '');
  useEffect(() => {
    if (config && config.input && restored.current) { restored.current = false; return; }
    if (config && config.input) {
      // the app was killed or started cold with this window typed in (DM-27): the same window only
      const applyCold = (hit) => { const r = restoreDtSheet(hit, { title: config.title }); if (!r) return false; setInputValue(r.text); return true; };
      const cold = kept.takeCold({ id: dtSheetId(config.title), v: COLD_V.dtSheet, match: dtSheetMatch(config.title), apply: applyCold });
      if (cold && applyCold(cold)) return;
      setInputValue(config.input.defaultValue || '');
    }
  }, [config]);
  useEffect(() => {
    if (!kept.sync(!!(config && config.input))) return;
    kept.keep({ title: config.title, text: inputValue }, inputValue !== (config.input.defaultValue || ''), { id: dtSheetId(config.title), v: COLD_V.dtSheet });
  }, [config, inputValue]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!shown) return null;
  const btns = shown.buttons || [];
  const stack = btns.length !== 2 || btns.some(b => String(b.label).length > 14);
  const ordered = stack && btns.length === 2 ? [btns[1], btns[0]] : btns;
  // Only a sheet with a field hands its text to the button (every other sheet calls onPress as before).
  const press = (b) => { after.queue(shown.input && b.onPress ? () => b.onPress(inputValue) : b.onPress); onClose(); };
  const btnOff = (b) => !!(shown.input && b.needsInput && !String(inputValue).trim());
  // Largest text size on a small phone: a sheet taller than the window pushed its title and buttons off screen. Without a
  // caller's maxHeight (and without a field, which has the keyboard avoidance) the sheet stops at the window: the text scrolls, the buttons stay.
  const cap = maxHeight || (shown.input ? null : Math.max(240, Math.floor(win.height - 32 - (centerGap || 0) - 48)));
  const dismiss = () => { if (shown.locked) return; after.queue(shown.onDismiss); onClose(); };
  const content = (
    <>
      {shown.spinner ? (
        <View style={s.icon}><ActivityIndicator size="small" color={c[shown.spinner] || c.ink} style={s.spinner} /></View>
      ) : shown.icon ? (
        <View style={s.icon}><FeatureIcon name={shown.icon} size={26} color={c.ink} /></View>
      ) : null}
      {shown.meta ? (
        <View style={s.titleWrap}>
          <WholeWordText style={s.title} accessibilityRole="header">{shown.title}</WholeWordText>
          <WholeWordText style={s.meta}>{shown.meta}</WholeWordText>
        </View>
      ) : <WholeWordText style={s.title} accessibilityRole="header">{shown.title}</WholeWordText>}
      {shown.body ? <WholeWordText style={[s.body, shown.bodyInk && s.bodyInk]}>{shown.body}</WholeWordText> : null}
      {shown.body2 ? <WholeWordText style={[s.body, s.bodyMore]}>{shown.body2}</WholeWordText> : null}
      {shown.wheel ? <DTWheel columns={shown.wheel.columns} onChange={shown.wheel.onChange} /> : null}
      {shown.input ? (
        <TextInput
          style={s.input}
          value={inputValue}
          onChangeText={setInputValue}
          placeholder={shown.input.placeholder}
          placeholderTextColor={c.ink3}
          autoCapitalize={shown.input.autoCapitalize || 'sentences'}
          autoCorrect={false}
          autoComplete={shown.input.autoComplete}
          textContentType={shown.input.textContentType}
          keyboardType={shown.input.keyboardType}
          autoFocus={shown.input.autoFocus !== false}
          returnKeyType="done"
          accessibilityLabel={shown.input.accessibilityLabel || shown.title}
        />
      ) : null}
      {shown.hint ? <WholeWordText style={s.hint}>{shown.hint}</WholeWordText> : null}
      {shown.link ? (
        <TouchableOpacity style={s.link} onPress={() => { const fn = shown.link.onPress; if (!shown.link.keepOpen) onClose(); if (fn) fn(); }} accessibilityRole="link">
          <DecoratedText style={s.linkText}>{shown.link.label}</DecoratedText>
        </TouchableOpacity>
      ) : null}
    </>
  );
  const actions = (
    <>
      {btns.length ? (
        <View style={stack ? s.btnStack : s.btnRow}>
          {ordered.map((b, i) => (
            <TouchableOpacity
              key={i}
              style={[s.btn, !stack && s.btnFlex, s[`btn_${b.kind || 'secondary'}`], btnOff(b) && s.btnOff]}
              onPress={() => press(b)}
              disabled={btnOff(b)}
              accessibilityRole="button"
              accessibilityState={{ disabled: btnOff(b) }}
            >
              <WholeWordText style={[s.btnText, s[`btnText_${b.kind || 'secondary'}`]]}>{b.label}</WholeWordText>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}
      {shown.note ? <WholeWordText style={s.note}>{shown.note}</WholeWordText> : null}
    </>
  );
  const scrim = (
    // Containers only for VoiceOver (accessible={false}): as Pressables they were ONE button holding the whole
    // sheet, the field and the buttons out of reach (iOS tree of Link expirado, 2026-12-03). The escape gesture
    // closes the sheet the way a tap outside does.
    <Pressable style={[s.scrim, { paddingBottom: centerGap }]} onPress={dismiss} accessible={false}>
      <Pressable style={[s.sheet, maxHeight ? { maxHeight } : null, !maxHeight && cap ? { maxHeight: cap } : null]} onPress={() => {}} accessible={false} accessibilityViewIsModal onAccessibilityEscape={dismiss}>
        {cap ? (
          <ScrollView style={s.sheetScroll} contentContainerStyle={s.sheetScrollBody} bounces={false} showsVerticalScrollIndicator keyboardShouldPersistTaps="handled">
            {content}
          </ScrollView>
        ) : content}
        {actions}
      </Pressable>
    </Pressable>
  );
  return (
    <Modal root={root} visible={open} transparent animationType="fade" onRequestClose={dismiss} onDismiss={after.onDismiss}>
      {/* A sheet with a field sits above the keyboard, on both platforms (Android is edge to edge: its
          window is never resized, so the padding comes from the keyboard events, as on iPhone). */}
      {shown.input ? (
        <KeyboardAvoidingView style={s.kbFill} behavior="padding">{scrim}</KeyboardAvoidingView>
      ) : scrim}
    </Modal>
  );
}

// Bottom action sheet (photo choice): a raised group of options, Cancel apart below.
// config = { heading?, title, options: [{ label, onPress }], cancelLabel }. heading: an optional bold
// first line over the title (My Body's "Add a lab report" / "Scan a vaccine record", prototype srcSheet).
export function DTActionSheet({ config, onClose }) {
  const { colors: c } = useTheme();
  const s = useMemo(() => sheetStyles(c), [c]);
  const gap = useSheetGapFooter(30); // shared footer gap above the system bar
  const open = !!config;
  const shown = useLast(config);
  const after = useAfterDismiss(open);
  if (!shown) return null;
  const press = (fn) => { after.queue(fn); onClose(); };
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose} onDismiss={after.onDismiss}>
      <Pressable style={[s.scrim, s.scrimBottom, { paddingBottom: gap }]} onPress={onClose} accessible={false}>
        <Pressable style={s.actWrap} onPress={() => {}} accessible={false} accessibilityViewIsModal onAccessibilityEscape={onClose}>
          <View style={s.actGroup}>
            {shown.heading ? (
              <View style={s.actHeadWrap}>
                <WholeWordText style={s.actHeading}>{shown.heading}</WholeWordText>
                {shown.title ? <WholeWordText style={[s.actTitle, s.actTitleUnder]}>{shown.title}</WholeWordText> : null}
              </View>
            ) : shown.title ? <WholeWordText style={s.actTitle}>{shown.title}</WholeWordText> : null}
            {shown.options.map((o, i) => (
              <TouchableOpacity key={i} style={[s.actOpt, (i > 0 || shown.title || shown.heading) && s.actSep]} onPress={() => press(o.onPress)} accessibilityRole="button">
                <WholeWordText style={s.actOptText}>{o.label}</WholeWordText>
              </TouchableOpacity>
            ))}
          </View>
          <TouchableOpacity style={[s.actGroup, s.actOpt]} onPress={onClose} accessibilityRole="button">
            <WholeWordText style={[s.actOptText, s.actCancelText]}>{shown.cancelLabel}</WholeWordText>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// DV-234 (decisions 2026-10-02): on Android a date (curve date, past weigh-in, target) opens the system
// date dialog — the DTWheel sheet is the iPhone's. Same bounds as the wheel (minISO / maxISO); a cancel
// keeps the date.
// SystemPicker: the Android system date / time dialog is its own window, like a Modal. Mounted only
// while it is shown, it ends the typing behind it as it opens (A-155). Every Android dialog in the
// app is drawn through it (a155KeyboardAfterSheet.test.js); the iPhone's inline spinners are not.
export function SystemPicker(props) {
  useReleaseFieldBehind(true);
  return <DateTimePicker {...props} />;
}

export function AndroidDateDialog({ visible, iso, minISO, maxISO, onPick, onClose }) {
  const { t } = useLanguage();
  if (!visible) return null;
  const at = (x) => { const d = new Date(x + 'T12:00:00'); return isNaN(d.getTime()) ? null : d; };
  return (
    <SystemPicker
      {...pickerButtons(t)}
      value={at(iso) || new Date()}
      mode="date"
      display="default"
      minimumDate={minISO ? at(minISO) || undefined : undefined}
      maximumDate={maxISO ? at(maxISO) || undefined : undefined}
      onChange={(event, d) => {
        onClose();
        if (event.type === 'dismissed' || !d) return;
        onPick(localISO(d));
      }}
    />
  );
}

// Bottom sheet that holds the iPhone wheel: the question on the left, Done on the right.
// onCancel (optional): what a tap outside the sheet does; without it, the same as Done.
// doneDisabled (optional): Done dimmed (opacity .35, the trash bar's "off") and not tappable,
// e.g. the reminder time wheel on an empty slot until it is turned (manual-form-no-default-time MF-9).
export function DTPickerSheet({ visible, title, doneLabel, onDone, onCancel, doneDisabled, children }) {
  const { colors: c } = useTheme();
  const s = useMemo(() => sheetStyles(c), [c]);
  const gap = useSheetGap(30); // A-136 (2)
  const close = onCancel || onDone;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <Pressable style={[s.scrim, s.scrimBottom, { paddingBottom: gap }]} onPress={close} accessible={false}>
        <Pressable style={s.pickSheet} onPress={() => {}} accessible={false} accessibilityViewIsModal onAccessibilityEscape={close}>
          <View style={s.pickHead}>
            <WholeWordText style={s.pickTitle} maxScale={1.4}>{title}</WholeWordText>
            <TouchableOpacity onPress={onDone} disabled={!!doneDisabled} style={doneDisabled ? s.pickDoneOff : null} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} accessibilityRole="button" accessibilityState={{ disabled: !!doneDisabled }}>
              <WholeWordText style={s.pickDone} maxScale={1.4}>{doneLabel}</WholeWordText>
            </TouchableOpacity>
          </View>
          {children}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// The prototype wheel (My Protocols part 18, .wheel / .wcol / .wv): up to three columns, five
// 40-pt rows each, the chosen row in the middle on a well band (radius 10), 19 pt ink3 rows
// and the chosen one 21 / 600 ink. Each column scrolls and snaps row by row, a tap on a row
// picks it, and VoiceOver adjusts it (swipe up / down). columns: [{ values: [label], index }];
// onChange(columnIndex, rowIndex). Values come from lib/wheelPick.js.
const ROW = 40;
const SHOWN = 5;
// onInteract (optional): the person's hand on the column, as events for lib/wheelPick wheelMotion:
// 'dragStart', 'momentumStart', 'settled' (every rest), 'tap' (a row tap or a VoiceOver adjust).
// A touch that ends on the same row still counts (the reminder-time wheel enables Done on it, so
// 12:00 itself can be chosen, MF-15), and Done waits while the column moves (MF-16).
// label: what the column holds (Mês, Dia, Ano, Hora, Minuto, AM/PM): without it VoiceOver read every value of
// the column as its label ("jan., fev., …, dez."). The chosen row is the value; swipe up / down turns it.
function WheelColumn({ values, index, onPick, onInteract, label, s }) {
  const ref = useRef(null);
  const [live, setLive] = useState(index);
  const lastSent = useRef(index);
  // A tap scrolls the column itself; the end of THAT scroll is never a new choice (lib/wheelPick wheelSettle).
  const tapped = useRef(false);
  // A value changed from outside (the day clamped to a shorter month): follow it.
  useEffect(() => {
    lastSent.current = index;
    setLive(index);
    if (ref.current) ref.current.scrollTo({ y: index * ROW, animated: false });
  }, [index, values.length]);
  const settle = (y, fromTap = false) => {
    const { pick, snapTo } = wheelSettle({ y, row: ROW, count: values.length, lastSent: lastSent.current, fromTap });
    if (snapTo != null) { setLive(snapTo); if (ref.current) ref.current.scrollTo({ y: snapTo * ROW, animated: false }); }
    else if (pick != null) { setLive(pick); lastSent.current = pick; onPick(pick); } else setLive(lastSent.current);
    if (onInteract) onInteract('settled'); // the row is final: Done may act on it (MF-16)
  };
  return (
    <View
      style={s.wheelCol}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: values[live] }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        if (onInteract) onInteract('tap');
        const i = live + (e.nativeEvent.actionName === 'increment' ? 1 : -1);
        if (i >= 0 && i < values.length) { setLive(i); lastSent.current = i; onPick(i); }
      }}
    >
      <ScrollView
        ref={ref}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        snapToInterval={ROW}
        decelerationRate="fast"
        contentOffset={{ x: 0, y: index * ROW }}
        contentContainerStyle={s.wheelPad}
        scrollEventThrottle={16}
        onScroll={(e) => { const i = Math.round(e.nativeEvent.contentOffset.y / ROW); if (i !== live && i >= 0 && i < values.length) setLive(i); }}
        onScrollBeginDrag={() => { tapped.current = false; if (onInteract) onInteract('dragStart'); }}
        onMomentumScrollBegin={() => { if (onInteract) onInteract('momentumStart'); }}
        onMomentumScrollEnd={(e) => { const fromTap = tapped.current; tapped.current = false; settle(e.nativeEvent.contentOffset.y, fromTap); }}
        onScrollEndDrag={(e) => { if (!e.nativeEvent.velocity || Math.abs(e.nativeEvent.velocity.y) < 0.05) settle(e.nativeEvent.contentOffset.y); }}
      >
        {values.map((v, i) => (
          <Pressable key={i} style={s.wheelRow} onPress={() => { if (onInteract) onInteract('tap'); tapped.current = true; if (ref.current) ref.current.scrollTo({ y: i * ROW, animated: true }); setLive(i); if (i !== lastSent.current) { lastSent.current = i; onPick(i); } }}>
            <WholeWordText style={[s.wheelText, i === live && s.wheelTextOn]} numberOfLines={1} maxScale={1.2}>{v}</WholeWordText>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}
export function DTWheel({ columns, onChange, onInteract }) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const s = useMemo(() => sheetStyles(c), [c]);
  return (
    <View style={s.wheel}>
      <View style={s.wheelBand} pointerEvents="none" />
      {columns.map((col, ci) => (
        <WheelColumn key={ci} values={col.values} index={col.index} label={col.kind ? t(`wheel_${col.kind}`) : undefined} onPick={(i) => onChange(ci, i)} onInteract={onInteract ? (ev) => onInteract(ev, ci) : undefined} s={s} />
      ))}
    </View>
  );
}

// A-121 (docs/design/a121-still-going-end-date.html step 2, a121-start-after-end.html step 2): the
// end-date step — "Até quando?", the protocol, one line, the app's date wheel from its first valid day
// to 5 years ahead (SG-8 / SG-13: it cannot settle on an earlier day), the optional "Sem data de fim"
// link, then "Salvar data de fim" and "Voltar". Drawn inside Today's question box (the same box) and
// in EndDateSheet (the protocol page, the start-after-end notice). Theme tokens only.
export const END_YEARS_AHEAD = 5;
export function EndDateStep({ title, name, body, iso, minKey, monthLabels, onChange, saveLabel, onSave, backLabel, onBack, clearLabel, onClear }) {
  const { colors: c } = useTheme();
  const s = useMemo(() => sheetStyles(c), [c]);
  const opts = { minISO: minKey, yearsAhead: END_YEARS_AHEAD };
  const now = new Date();
  return (
    <>
      <WholeWordText style={s.title} accessibilityRole="header">{title}</WholeWordText>
      {name ? <WholeWordText style={s.name}>{name}</WholeWordText> : null}
      {body ? <WholeWordText style={s.body}>{body}</WholeWordText> : null}
      <DTWheel columns={dateColumns(iso, now, monthLabels, opts)} onChange={(col, i) => onChange(dateAfter(iso, now, col, i, opts))} />
      {onClear ? (
        <TouchableOpacity style={s.link} onPress={onClear} accessibilityRole="button">
          <DecoratedText style={s.linkText}>{clearLabel}</DecoratedText>
        </TouchableOpacity>
      ) : null}
      <View style={s.btnStack}>
        <TouchableOpacity style={[s.btn, s.btn_primary]} onPress={onSave} accessibilityRole="button">
          <WholeWordText style={[s.btnText, s.btnText_primary]}>{saveLabel}</WholeWordText>
        </TouchableOpacity>
        <TouchableOpacity style={[s.btn, s.btn_secondary]} onPress={onBack} accessibilityRole="button">
          <WholeWordText style={[s.btnText, s.btnText_secondary]}>{backLabel}</WholeWordText>
        </TouchableOpacity>
      </View>
    </>
  );
}

// The end-date step as its own centred sheet (the protocol page's "Termina em", the
// start-after-end notice's "Mudar a data de fim"). A tap outside / Android back = onClose (nothing saved).
export function EndDateSheet({ visible, onClose, ...step }) {
  const { colors: c } = useTheme();
  const s = useMemo(() => sheetStyles(c), [c]);
  const centerGap = useSheetGap(16); // A-136 (2): clear the system bottom bar (Android)
  const last = useRef(step); // keep the content on screen while the sheet fades out
  if (visible) last.current = step;
  return (
    <Modal visible={!!visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={[s.scrim, { paddingBottom: centerGap }]} onPress={onClose} accessible={false}>
        <Pressable style={s.sheet} onPress={() => {}} accessible={false} accessibilityViewIsModal onAccessibilityEscape={onClose}>
          {last.current && last.current.iso ? <EndDateStep {...last.current} /> : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// The diluent stepper's − / + (My Protocols part 16): the prototype's drawn icons, 20 pt,
// stroke 1.8 on the 24 grid, round caps — never a text glyph. Colour is a theme token.
export function StepGlyph({ plus, color }) {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d={plus ? 'M12 6v12M6 12h12' : 'M6 12h12'} fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

// Doses left as cells: one cell per dose, the remaining ones filled in data (prototype
// cells(); geometry in lib/todayFormat.js vialCells, shared by Protocols and Today).
export function VialCells({ total, left }) {
  const { colors: c } = useTheme();
  const v = vialCells(total, left);
  if (!v) return null; // too many doses to draw one cell each: the text carries it
  return (
    <Svg width={v.width} height={10} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {v.cells.map((cell, k) => (
        <Rect
          key={k} x={cell.x} y={0.5} width={cell.w} height={9} rx={2}
          fill={cell.filled ? c.data : 'none'} stroke={cell.filled ? c.data : c.tick} strokeWidth={1}
        />
      ))}
    </Svg>
  );
}

// The enlarged syringe (Tap to enlarge): the same drawing at reading size, a number
// every 10 units, scrolled horizontally inside a well. Geometry of the prototype overlay
// (My Protocols part 7): 1640 wide, the barrel from x 40 to W - 40, the fill up to the dose.
export const RULER = { W: 1640, x0: 40 };
export function rulerX(units, size) {
  const max = size || 100;
  const u = Math.max(0, Math.min(max, Number(units) || 0));
  return RULER.x0 + u * ((RULER.W - 2 * RULER.x0) / max);
}
export function SyringeRuler({ units, size = 100 }) {
  const { colors: c } = useTheme();
  const max = size || 100;
  const u = Math.max(0, Math.min(max, Number(units) || 0));
  const W = RULER.W, x0 = RULER.x0, per = (W - 2 * x0) / max;
  const X = (v) => x0 + v * per;
  // Insulin syringes in units (a tick every 2, numbered every 10); the larger 2 / 3 / 5 ml
  // syringes in ml (AP-21: a tick every 0.1 ml, numbered at each whole ml).
  const ml = max > 100;
  const minor = ml ? 10 : 2, major = ml ? 100 : 10;
  const ticks = [];
  for (let k = minor; k < max; k += minor) {
    const lg = k % major === 0;
    ticks.push(<Line key={'t' + k} x1={X(k)} y1={21} x2={X(k)} y2={lg ? 42 : 32} stroke={k < u ? c.onData : c.tick} strokeWidth={lg ? 2 : 1.2} />);
  }
  const labels = [];
  for (let L = 0; L <= max; L += major) {
    labels.push(<SvgText key={'n' + L} x={X(L)} y={84} textAnchor="middle" fill={c.ink2} fontFamily={MONO['400']} fontSize={15}>{String(ml ? L / 100 : L)}</SvgText>);
  }
  return (
    <Svg width={W} height={96}>
      <Rect x={x0} y={20} width={W - 2 * x0} height={40} rx={8} fill={c.raised} stroke={c.tick} strokeWidth={1} />
      {u > 0 && <Rect x={x0 + 1} y={21} width={Math.max(0, X(u) - x0)} height={38} rx={7} fill={c.data} />}
      {ticks}
      {labels}
      <Rect x={X(u) - 3} y={14} width={8} height={52} rx={3} fill={c.ink} />
    </Svg>
  );
}

const sheetStyles = (c) => StyleSheet.create({
  scrim: { flex: 1, backgroundColor: c.scrim, justifyContent: 'center', padding: 16 },
  scrimBottom: { justifyContent: 'flex-end', paddingHorizontal: 8, paddingTop: 8, paddingBottom: 30 },
  sheet: { backgroundColor: c.raised, borderRadius: 26, padding: 20, gap: 14, width: '100%', maxWidth: 520, alignSelf: 'center' },
  sheetScroll: { flexGrow: 0, flexShrink: 1 }, // maxHeight: the text gives way, the buttons stay
  sheetScrollBody: { gap: 14 },
  icon: { width: 48, height: 48, borderRadius: 24, backgroundColor: c.well, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 22, fontWeight: '700', color: c.ink, lineHeight: 28 },
  titleWrap: { gap: 2 }, // A-163: the title with its date line under it
  meta: { fontSize: 13, lineHeight: 18, color: c.ink3 },
  bodyInk: { color: c.ink, lineHeight: 23 }, // A-163 picture .mtext
  hint: { fontSize: 13, lineHeight: 18, color: c.ink2 }, // A-163 picture .mkept
  body: { fontSize: 17, lineHeight: 22, color: c.ink2 },
  name: { fontSize: 17, fontWeight: '600', color: c.ink }, // the protocol under the title (A-121, Today's promptProtocolName)
  bodyMore: { marginTop: -4 }, // prototype .sb + .sb: 10 between two paragraphs (gap 14)
  spinner: { transform: [{ scale: 1.4 }] }, // prototype .spin.big: 28 pt (small draws 20)
  note: { fontSize: 13, lineHeight: 18, color: c.ink3 },
  // prototype .btnlink r-body (min-height 36 in the sheet): 17 ink, underlined in tick
  link: { minHeight: 36, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { fontSize: 17, color: c.ink, textDecorationLine: 'underline', textDecorationColor: c.tick },
  btnRow: { flexDirection: 'row', gap: 10 },
  btnStack: { gap: 8 },
  btn: { minHeight: 44, borderRadius: 26, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  btnFlex: { flex: 1 },
  btn_primary: { backgroundColor: c.act },
  btn_secondary: { backgroundColor: c.well },
  btn_danger: { backgroundColor: c.risk },
  btnOff: { opacity: 0.35 }, // a needsInput button while its field is empty (the trash bar's "off")
  // AR-19: the sheet's one field (the Edit profile field's look: well, line, ink)
  input: { minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: c.line, backgroundColor: c.well, color: c.ink, fontSize: 17, paddingHorizontal: 14, paddingVertical: 10 },
  kbFill: { flex: 1 },
  btnText: { fontSize: 15, fontWeight: '700', textAlign: 'center' },
  btnText_primary: { color: c.onAct },
  btnText_secondary: { color: c.ink },
  btnText_danger: { color: c.onInk },
  actWrap: { width: '100%', maxWidth: 520, alignSelf: 'center', gap: 8 },
  actGroup: { backgroundColor: c.raised, borderRadius: 18, overflow: 'hidden' },
  actTitle: { fontSize: 13, lineHeight: 18, color: c.ink2, textAlign: 'center', paddingHorizontal: 18, paddingVertical: 14 },
  actHeadWrap: { paddingHorizontal: 18, paddingVertical: 14, gap: 2 },
  actHeading: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: c.ink, textAlign: 'center' },
  actTitleUnder: { paddingHorizontal: 0, paddingVertical: 0 },
  actOpt: { minHeight: 56, alignItems: 'center', justifyContent: 'center' },
  actSep: { borderTopWidth: 1, borderTopColor: c.line },
  actOptText: { fontSize: 19, color: c.ink },
  actCancelText: { fontWeight: '700' },
  pickSheet: { backgroundColor: c.raised, borderRadius: 26, padding: 20, gap: 14, width: '100%', maxWidth: 520, alignSelf: 'center' },
  pickHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 44 },
  pickTitle: { flex: 1, fontSize: 17, fontWeight: '600', color: c.ink },
  pickDone: { fontSize: 17, fontWeight: '600', color: c.ink },
  pickDoneOff: { opacity: 0.35 }, // ProtocolsScreen trashBtnOff
  // the wheel (prototype .wheel: 3 columns, gap 4, padding 4 0; the band 40 high, radius 10)
  wheel: { flexDirection: 'row', gap: 4, paddingVertical: 4, height: 40 * 5 + 8 },
  wheelBand: { position: 'absolute', left: 0, right: 0, top: 4 + 80, height: 40, borderRadius: 10, backgroundColor: c.well },
  wheelCol: { flex: 1, minWidth: 0 },
  wheelPad: { paddingVertical: 80 },
  wheelRow: { height: 40, alignItems: 'center', justifyContent: 'center' },
  wheelText: { fontSize: 19, color: c.ink3, fontVariant: ['tabular-nums'] },
  wheelTextOn: { fontSize: 21, fontWeight: '600', color: c.ink },
});
