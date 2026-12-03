/**
 * DoseTrace — the food log's fix screen (one entry). Opened from an entry card in
 * the chat thread (FL-31) and from the Journey log list. Numbers and the day eaten
 * can be changed; items can be removed; the whole entry can be deleted.
 *
 * Founder 2026-10-02 (Q3 = C, prototype foodEditor): the day is the shared bar
 * Today / Yesterday / Earlier day (Earlier day: a stepper 2…7 days ago, lib/foodEntryDay),
 * and there are no category chips. Each item keeps the category it already has (FL-23:
 * set by the AI, drives the follow-up questions); the editor never sets or clears it.
 *
 * A value the user fixes is theirs: the item stops being an estimate (FL-9), and
 * any open or offline-pending follow-up on it is dropped (FL-28).
 *
 * Journey redesign part 23 (founder 2026-10-02, prototype foodEditor): the sheet slides up
 * from the bottom, a tap outside it cancels (as Cancel does), and each item's NAME is an
 * editable field above its kcal / carbs / protein (lib/nutrition editedItems).
 *
 * Fiber (founder 2026-11-24, docs/design/comida-fibra-corrigir.html option A, FW-12..FW-16): the
 * numbers are a 2x2 grid, kcal | carbs, then protein | fiber. Fiber shows the stored number with
 * one decimal in the app language and a decimal keyboard; empty = no fiber (a faded "—"), never 0.
 *
 * Quantity (founder 2026-11-26, decision 2dfc02ff, docs/design/quantidade-refeicao.html, FR-16): above
 * each item's numbers a "Quantidade" block − [number unit] +. Changing it multiplies kcal, carbs, protein,
 * fat and fiber by new / old on the phone (no AI, works offline); a number typed after it wins. g and ml
 * step by 10, counted units by 1, any number can be typed (0,5 in the app language). No quantity = empty
 * field, the current numbers count as 1 portion. The name field shows the food without the amount.
 */

import { useState, useEffect, useRef } from 'react';
import { getDraft, setDraft, clearDraft } from '../../lib/draftStore';

// BK-14 / A-77: typed changes are kept per entry until Save or Cancel (app lifetime only).
export const editorDraftKey = (row) => (row ? 'foodChat:editor:' + (row.id != null ? row.id : row.local_id) : null);
import { View, Text, TextInput, TouchableOpacity, Pressable, StyleSheet, ScrollView, KeyboardAvoidingView, Platform } from 'react-native';
import Modal from '../../components/PresenceModal';
import Animated, { SlideInDown } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useLanguage } from '../../i18n/LanguageContext';
import { useTheme } from '../../lib/theme';
import { useSheetGap } from '../../components/useSheetInset';
import useKeyboardLift from '../../components/useKeyboardLift';
import { CONTENT_MAX_WIDTH } from '../../lib/responsive';
import { requestSync } from '../../lib/sync';
import { updateFoodLog, deleteFoodLog } from '../../lib/database';
import { editedItems, fiberFieldText } from '../../lib/nutrition';
// FR-16: the quantity block (pure math in lib/nutrition, no AI)
import { editorItems, withQty, withField, stepQty, qtyFieldText, qtyUnitText, qtyBefore, fieldMoved } from '../../lib/nutrition';
import { safeItems } from '../../lib/foodThread';
import { localISO, localDaysAgoISO } from '../../lib/localDate';
import { dayChoice, pickDay, stepEarlier, earlierBounds } from '../../lib/foodEntryDay';
import { CrossMark } from '../../components/CheckMark';
import SegmentedBar from '../../components/SegmentedBar';
import { DTSheet } from './ProtocolParts';

import { formatDate } from '../../lib/localeFormat';
import WholeWordText from '../../components/WholeWordText';

// iPhone keeps the approved slide-up (part 23). On Android a Reanimated entering animation inside
// the Modal froze the sheet at its first layout, which is empty (items and date arrive in the next
// render): only the header and the day bar showed, the rest was clipped below the edge (Fold,
// 2026-10-17, foodEditorAndroidSheet.test.js). Android fades in with the scrim and lays out normally.
const SHEET_ENTERING = Platform.OS === 'ios' ? SlideInDown.duration(280) : undefined;
// Cancel · title · Save stop at 1.4x at the largest text size, the sheet bar ceiling of the app (Save ran
// off the edge and the title was squeezed out, iPhone simulator 2026-12-03).
const BAR_MAX_SCALE = 1.4;

export default function FoodEntryEditor({ row, onClose, onSaved }) {
  const { t, language } = useLanguage();
  const { colors } = useTheme();
  const s = makeStyles(colors);
  const gap = useSheetGap(30); // A-136 (2)
  // Android (Fold 2026-10-17, foodEditorKeyboard.test.js): the app draws edge to edge, so the
  // keyboard covers the sheet's lower fields and nothing moves it (the KeyboardAvoidingView pads
  // on iPhone only). While the keyboard is up the scroll content gets a keyboard-tall spacer and
  // the focused field is scrolled just above the keyboard (lib/keyboardLift). iPhone unchanged.
  const lift = useKeyboardLift(null, Platform.OS === 'android');
  const nameRefs = useRef([]);
  const [items, setItems] = useState([]);
  const [date, setDate] = useState(null);
  const [askSheet, setAskSheet] = useState(null); // DV-003: the delete asks first (AD-01)
  const key = editorDraftKey(row);
  const loadedKey = useRef(null);

  useEffect(() => {
    const kept = key ? getDraft(key) : null;
    // Each copy remembers its place in the stored items, so a renamed item still compares
    // against its own original on Save; each also keeps the base its quantity scales from (FR-16).
    setItems(kept ? kept.items : (row ? editorItems(safeItems(row.parsed_items)) : []));
    setDate(kept ? kept.date : (row ? row.entry_date : null));
    loadedKey.current = key;
  }, [row]); // eslint-disable-line react-hooks/exhaustive-deps

  // Every change is kept, so a fold/unfold or a stray close never loses it.
  useEffect(() => {
    if (!key || loadedKey.current !== key) return;
    setDraft(key, { items, date });
  }, [items, date]); // eslint-disable-line react-hooks/exhaustive-deps
  const cancel = () => { if (key) clearDraft(key); onClose && onClose(); };

  const today = localISO();
  function dayLabel(dateISO) {
    if (dateISO === today) return t('nutri_day_today');
    if (dateISO === localDaysAgoISO(1)) return t('nutri_day_yesterday');
    return formatDate(dateISO, language, 'weekdayDayMonth') || dateISO;
  }
  // Move an entry to the day it was really eaten: Today, Yesterday, or Earlier day (2…7 days
  // ago, one step at a time). Never into the future; a date is only moved by the user.
  const pickDayChoice = (k) => setDate((d) => pickDay(k, d, localISO()));
  const stepDay = (delta) => setDate((d) => stepEarlier(d, delta, localISO()));
  const bounds = date ? earlierBounds(date, today) : { canOlder: false, canNewer: false };
  // A typed number wins and becomes the base a later quantity change scales from (FR-16).
  const setField = (i, field, val) => setItems((p) => p.map((it, idx) => (idx === i ? withField(it, field, val, language) : it)));
  const setQty = (i, val) => setItems((p) => p.map((it, idx) => (idx === i ? withQty(it, val, language) : it)));
  const stepQtyAt = (i, dir) => setItems((p) => p.map((it, idx) => {
    if (idx !== i) return it;
    const n = stepQty(it, dir, language);
    return n == null ? it : withQty(it, n, language);
  }));
  const stored = row ? safeItems(row.parsed_items) : [];
  const origOf = (it) => (Number.isInteger(it.__orig) && stored[it.__orig]) || {};
  function qtyHint(it) {
    const before = qtyBefore(origOf(it), language);
    return t('nutri_qty_hint') + ' ' + (before ? t('nutri_qty_before').replace('{amount}', before) : t('nutri_qty_portion'));
  }
  const removeItem = (i) => setItems((p) => p.filter((_, idx) => idx !== i));
  const done = () => { if (key) clearDraft(key); requestSync?.(); onSaved && onSaved(); onClose && onClose(); };

  function save() {
    if (!row) return;
    const orig = safeItems(row.parsed_items);
    // A fixed item (name or numbers) is the user's and needs no follow-up (lib/nutrition).
    const cleaned = editedItems(orig, items, language);
    if (!cleaned.length) { confirmRemoveEntry(); return; } // no items left = the entry goes: ask first
    const sum = (k) => Math.round(cleaned.reduce((a, it) => a + (Number(it[k]) || 0), 0));
    updateFoodLog(row.id, { parsed_items: JSON.stringify(cleaned), kcal: sum('kcal'), carb_g: sum('carb_g'), protein_g: sum('protein_g'), fat_g: sum('fat_g'), entry_date: date || row.entry_date });
    done();
  }
  function remove() { if (row) confirmRemoveEntry(); }
  // DV-003 / AD-01: every delete asks first (DoseTrace sheet: Cancel · red Remove entry). Cancel
  // keeps the editor open with the typed changes; only the sheet's Remove entry deletes the meal.
  function confirmRemoveEntry() {
    setAskSheet({
      title: t('nutri_delete_confirm'),
      buttons: [
        { label: t('cancel'), kind: 'secondary' },
        { label: t('nutri_delete_entry'), kind: 'danger', onPress: () => { deleteFoodLog(row.id); done(); } },
      ],
    });
  }

  return (
    <Modal visible={!!row} transparent animationType="fade" onRequestClose={cancel}>
      {/* A bottom sheet (prototype foodEditor / FC-edit) that slides up: Cancel · title · Save,
          the day bar, then each item (its name, then its numbers), and Remove entry. A tap
          outside the sheet cancels, as Cancel does. */}
      {/* KeyboardAvoidingView owns its bottom padding (the keyboard height), so the sheet's
          30 pt inset sits on the View inside it (sheetInset.test.js). */}
      <KeyboardAvoidingView style={s.kav} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[s.scrim, { paddingBottom: gap }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={cancel} accessibilityRole="button" accessibilityLabel={t('cancel')} />
        <Animated.View entering={SHEET_ENTERING} style={s.sheet}>
          <ScrollView bounces={false} keyboardShouldPersistTaps="handled" {...lift.scrollProps} contentContainerStyle={s.body}>
            <View style={s.head}>
              <TouchableOpacity onPress={cancel} style={s.side} accessibilityRole="button">
                <WholeWordText style={s.txtBtn} maxScale={BAR_MAX_SCALE}>{t('cancel')}</WholeWordText>
              </TouchableOpacity>
              <WholeWordText style={s.title} maxScale={BAR_MAX_SCALE} numberOfLines={2}>{t('nutri_edit_title')}</WholeWordText>
              <TouchableOpacity onPress={save} style={[s.side, s.sideEnd]} accessibilityRole="button">
                <WholeWordText style={s.txtBtnStrong} maxScale={BAR_MAX_SCALE}>{t('nutri_save')}</WholeWordText>
              </TouchableOpacity>
            </View>
            {date && (
              <SegmentedBar
                items={[
                  { key: 'today', label: t('nutri_day_today') },
                  { key: 'yesterday', label: t('nutri_day_yesterday') },
                  { key: 'earlier', label: t('nutri_day_earlier') },
                ]}
                value={dayChoice(date, today)}
                onChange={pickDayChoice}
              />
            )}
            {date && dayChoice(date, today) === 'earlier' && (
              <View style={s.stepper}>
                <TouchableOpacity style={[s.stepBtn, !bounds.canOlder && s.stepOff]} onPress={() => stepDay(-1)} disabled={!bounds.canOlder} accessibilityRole="button" accessibilityLabel={t('nutri_date_earlier')}>
                  <Chev dir="left" color={colors.ink} />
                </TouchableOpacity>
                <WholeWordText style={s.stepVal}>{dayLabel(date)}</WholeWordText>
                <TouchableOpacity style={[s.stepBtn, !bounds.canNewer && s.stepOff]} onPress={() => stepDay(1)} disabled={!bounds.canNewer} accessibilityRole="button" accessibilityLabel={t('nutri_date_later')}>
                  <Chev dir="right" color={colors.ink} />
                </TouchableOpacity>
              </View>
            )}
            {items.map((it, i) => (
              <View key={i} style={s.item}>
                <View style={s.itemHead}>
                  <TextInput
                    ref={(n) => { nameRefs.current[i] = n; }}
                    onFocus={() => lift.liftField({ current: nameRefs.current[i] })}
                    style={[s.input, s.nameInput]}
                    value={it.food == null ? '' : String(it.food)}
                    onChangeText={(v) => setField(i, 'food', v)}
                    placeholderTextColor={colors.ink3}
                    accessibilityLabel={t('nutri_edit_title')}
                    returnKeyType="done"
                  />
                  <TouchableOpacity style={s.del} onPress={() => removeItem(i)} accessibilityRole="button" accessibilityLabel={t('nutri_delete')}>
                    <CrossMark size={16} color={colors.ink2} />
                  </TouchableOpacity>
                </View>
                <QtyField
                  s={s}
                  colors={colors}
                  label={t('nutri_qty_label')}
                  value={qtyFieldText(it.qty, language)}
                  unit={qtyUnitText(it, language)}
                  hint={qtyHint(it)}
                  canLess={stepQty(it, -1, language) != null}
                  lessLabel={t('nutri_qty_less')}
                  moreLabel={t('nutri_qty_more')}
                  onLess={() => stepQtyAt(i, -1)}
                  onMore={() => stepQtyAt(i, 1)}
                  onChange={(v) => setQty(i, v)}
                  onFocus={lift.liftField}
                />
                <View style={s.fields}>
                  <View style={s.fieldRow}>
                    <EditNum s={s} colors={colors} changed={fieldMoved(origOf(it), it, 'kcal', language)} label={t('cal_kcal')} value={it.kcal} onChange={(v) => setField(i, 'kcal', v)} onFocus={lift.liftField} />
                    <EditNum s={s} colors={colors} changed={fieldMoved(origOf(it), it, 'carb_g', language)} label={t('nutri_carbs')} value={it.carb_g} onChange={(v) => setField(i, 'carb_g', v)} onFocus={lift.liftField} />
                  </View>
                  <View style={s.fieldRow}>
                    <EditNum s={s} colors={colors} changed={fieldMoved(origOf(it), it, 'protein_g', language)} label={t('nutri_protein')} value={it.protein_g} onChange={(v) => setField(i, 'protein_g', v)} onFocus={lift.liftField} />
                    <EditNum s={s} colors={colors} changed={fieldMoved(origOf(it), it, 'fiber_g', language)} label={t('nutri_fiber')} value={fiberFieldText(it.fiber_g, language)} onChange={(v) => setField(i, 'fiber_g', v)} decimal placeholder="—" onFocus={lift.liftField} />
                  </View>
                </View>
              </View>
            ))}
            <TouchableOpacity style={s.danger} onPress={remove} accessibilityRole="button">
              <WholeWordText style={s.dangerText}>{t('nutri_delete_entry')}</WholeWordText>
            </TouchableOpacity>
            {lift.spacer}
          </ScrollView>
        </Animated.View>
        </View>
      </KeyboardAvoidingView>
      <DTSheet config={askSheet} onClose={() => setAskSheet(null)} />
    </Modal>
  );
}

// kcal / carbs / protein: whole numbers on the number pad. decimal (fiber): the text as given, on the
// decimal pad (read back with parseDecimal in the app language, lib/nutrition editedItems).
// changed (FR-16): the number differs from the stored one, shown in the data colour (the picture).
function EditNum({ s, colors, label, value, onChange, onFocus, decimal = false, placeholder, changed = false }) {
  const ref = useRef(null);
  return (
    <View style={s.num}>
      <WholeWordText style={s.numLabel}>{label}</WholeWordText>
      <TextInput
        ref={ref}
        onFocus={() => { if (onFocus) onFocus(ref); }}
        style={[s.input, changed && s.inputMoved]}
        value={decimal ? value : value == null ? '' : String(Math.round(Number(value) || 0))}
        onChangeText={onChange}
        keyboardType={decimal ? 'decimal-pad' : 'number-pad'}
        placeholder={placeholder}
        placeholderTextColor={colors.ink3}
        accessibilityLabel={label}
      />
    </View>
  );
}

// FR-16 (docs/design/quantidade-refeicao.html): "Quantidade", then − [number unit] +, then the hint. The
// number is typed on the decimal pad (0,5 in the app language) or stepped; − is off when it would reach 0.
function QtyField({ s, colors, label, value, unit, hint, canLess, lessLabel, moreLabel, onLess, onMore, onChange, onFocus }) {
  const ref = useRef(null);
  return (
    <View style={s.qty}>
      <WholeWordText style={s.qtyLabel}>{label}</WholeWordText>
      <View style={s.qtyRow}>
        <TouchableOpacity style={[s.qtyBtn, !canLess && s.stepOff]} onPress={onLess} disabled={!canLess} accessibilityRole="button" accessibilityLabel={lessLabel}>
          <PlusMinus plus={false} color={colors.ink} />
        </TouchableOpacity>
        <View style={s.qtyMid}>
          <TextInput
            ref={ref}
            onFocus={() => { if (onFocus) onFocus(ref); }}
            style={[s.qtyInput, !unit && s.qtyInputAlone]}
            value={value}
            onChangeText={onChange}
            keyboardType="decimal-pad"
            placeholder="—"
            placeholderTextColor={colors.ink3}
            accessibilityLabel={unit ? label + ' (' + unit + ')' : label}
            selectTextOnFocus
          />
          {unit ? <WholeWordText style={s.qtyUnit}>{unit}</WholeWordText> : null}
        </View>
        <TouchableOpacity style={s.qtyBtn} onPress={onMore} accessibilityRole="button" accessibilityLabel={moreLabel}>
          <PlusMinus plus color={colors.ink} />
        </TouchableOpacity>
      </View>
      <WholeWordText style={s.qtyHint}>{hint}</WholeWordText>
    </View>
  );
}

function PlusMinus({ plus, color }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 16 16">
      <Path d={plus ? 'M3 8h10M8 3v10' : 'M3 8h10'} fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

const CHEV_PATHS = { left: 'M10 3l-5 5 5 5', right: 'M6 3l5 5-5 5' };
function Chev({ dir, color }) {
  return (
    <Svg width={20} height={20} viewBox="0 0 16 16">
      <Path d={CHEV_PATHS[dir]} fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

// Graduated (prototype .sheet.bsheet / .segw / .stepper / .feitem / .fe3 / .winp / .dangerbtn).
const makeStyles = (c) => StyleSheet.create({
  kav: { flex: 1, backgroundColor: c.overlay },
  scrim: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: 8, paddingTop: 48, paddingBottom: 30 },
  sheet: { backgroundColor: c.raised, borderRadius: 26, width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center', maxHeight: '100%', overflow: 'hidden' },
  body: { padding: 20, gap: 14 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  side: { minWidth: 52, minHeight: 44, justifyContent: 'center' },
  sideEnd: { alignItems: 'flex-end' },
  title: { flex: 1, textAlign: 'center', fontSize: 17, lineHeight: 22, fontWeight: '600', color: c.ink },
  txtBtn: { fontSize: 17, color: c.ink },
  txtBtnStrong: { fontSize: 17, fontWeight: '600', color: c.ink },
  stepper: { flexDirection: 'row', alignItems: 'center', minHeight: 56, borderRadius: 16, borderWidth: 1, borderColor: c.line, backgroundColor: c.raised },
  stepBtn: { width: 56, minHeight: 56, alignItems: 'center', justifyContent: 'center' },
  stepOff: { opacity: 0.35 },
  stepVal: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600', color: c.ink },
  item: { gap: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: c.line },
  itemHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  del: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  fields: { gap: 10 },
  fieldRow: { flexDirection: 'row', gap: 8 },
  num: { flex: 1, minWidth: 0, gap: 10 },
  numLabel: { fontSize: 13, lineHeight: 18, color: c.ink2, paddingHorizontal: 4 },
  // prototype .winp: system 17/400, tabular figures
  input: { backgroundColor: c.raised, borderWidth: 1, borderColor: c.line, borderRadius: 14, minHeight: 50, paddingHorizontal: 14, paddingVertical: 12, fontSize: 17, color: c.ink, fontVariant: ['tabular-nums'] },
  nameInput: { flex: 1, minWidth: 0 },
  inputMoved: { color: c.data },
  // FR-16 quantity block (picture .qty: the highlight surface with a data-colour edge, both palettes)
  qty: { backgroundColor: c.hit, borderWidth: 1.5, borderColor: c.data, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, gap: 6 },
  qtyLabel: { fontSize: 13, lineHeight: 18, color: c.ink2 },
  qtyRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  qtyBtn: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: c.line, backgroundColor: c.raised, alignItems: 'center', justifyContent: 'center' },
  qtyMid: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  qtyInput: { minWidth: 56, maxWidth: '70%', textAlign: 'right', fontSize: 20, color: c.ink, fontVariant: ['tabular-nums'], paddingVertical: 6, paddingHorizontal: 4 },
  qtyInputAlone: { textAlign: 'center' },
  qtyUnit: { fontSize: 15, color: c.ink2, flexShrink: 1 },
  qtyHint: { fontSize: 13, lineHeight: 18, color: c.ink2 },
  danger: { minHeight: 50, alignItems: 'center', justifyContent: 'center' },
  dangerText: { fontSize: 17, fontWeight: '600', color: c.risk },
});

