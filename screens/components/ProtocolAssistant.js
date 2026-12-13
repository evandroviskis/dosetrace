// The AI protocol assistant window (docs/specs/ai-protocol-assistant.md, signed 2026-10-02;
// approved picture https://claude.ai/artifact/9xEU7h9H1FnUx4TgKUZnhE). ONE window for the four
// ways in (AP-1): Build it with AI, Finish with AI, the dose step, Ask AI for help on the
// doesn't-fit warning. It renders inside the add / edit protocol sheet, in place of the form,
// and always goes back to the form with every answer kept (AP-0, AP-16).
//
// The conversation itself is plain data (lib/protocolAssistant): every sentence here is an
// app-written string (AP-14), every number is the user's and every calculation the app's (AP-2).
// The AI (edge function protocol-assistant) only turns a typed answer into structured values,
// which lib/assistantSchema validates again before anything is used. Graduated tokens only.
import { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, ActivityIndicator, StyleSheet } from 'react-native';
import * as Crypto from 'expo-crypto';
import { useTheme } from '../../lib/theme';
import { MONO } from '../../lib/fonts';
import { CONTENT_MAX_WIDTH } from '../../lib/responsive';
import FeatureIcon from '../../components/FeatureIcon';
import PurposeTiles from '../../components/PurposeTiles';
import { DTPickerSheet, DTWheel, DTActionSheet } from './ProtocolParts';
import { dateColumns, dateAfter } from '../../lib/wheelPick';
import { MONTHS_SHORT, formatDate, unitText } from '../../lib/localeFormat';
import * as A from '../../lib/protocolAssistant';
import { renderText, renderParam } from '../../lib/assistantText';
import { assistantErrorNotice } from '../../lib/assistantErrors';
import { startAssistant, understandAnswer } from '../../lib/assistantClient';
import { createSession } from '../../lib/assistantSession';
import WholeWordText from '../../components/WholeWordText';
import { insulinPathFor } from '../../lib/insulinDiary';

// door: build | finish | dose | fit. form: the wizard form now. ctx: { touched, visitedStep,
// mixedOn, editing }. catalog: { recon, rtu, oral: [{ key, label }] }.
// onFinish(kind, result): kind = save | fill | handback; result = { form, mixedOn, notMixed }.
// scanLabel(fromCamera) → Promise<{ vial } | { error: { title, body } } | null> (the vial-scan path).
// askConsent() → Promise<boolean>: the AI consent, checked before EVERY send to the AI (council
// regulatory review 1.3.1: it can be withdrawn while the window is open); false → nothing is sent.
// purposeFor({ type, compoundId, name, times }) → the goal keys in tile order (the form's own, PQ-13).
export default function ProtocolAssistant({ door, form, ctx, catalog, t, language, onFinish, scanLabel, registerClose, askConsent, purposeFor, insulinNoName = null }) {
  const { colors: c } = useTheme();
  const s = useMemo(() => makeStyles(c), [c]);
  // A-134: the app's lines write IU as the language does (UI / IE); display only, never the draft.
  const tr = (key, params) => unitText(renderText(t, key, params), language);
  const baseForm = useRef(form).current;
  const convId = useRef(null);
  const [conv, setConv] = useState(null);       // the conversation (lib/protocolAssistant)
  const [phase, setPhase] = useState('starting'); // starting | ready | blocked
  const [blocked, setBlocked] = useState(null);   // the notice when the AI can't be used
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [picker, setPicker] = useState(null);     // { iso } while the date wheel is open
  const [photoChoice, setPhotoChoice] = useState(null);
  const scrollRef = useRef(null);
  const [insNo, setInsNo] = useState(insulinNoName); // the name answered "Não" to "É uma insulina?" (here or in the form)
  const finished = useRef(false);
  const asking = useRef(false); // the consent sheet is up: a second tap sends nothing
  // PQ-13: the goals picked here (starting from the form's) go back with the protocol.
  const [goals, setGoals] = useState(() => (Array.isArray(form && form.goals) ? form.goals : []));
  const goalsRef = useRef(goals);
  goalsRef.current = goals;
  const withGoals = (r) => (r && r.form ? { ...r, form: { ...r.form, goals: goalsRef.current } } : r);

  // Before every send to the AI: the consent as it is NOW (fails closed without a check).
  async function consentNow() {
    if (asking.current || !askConsent) return false;
    asking.current = true;
    try { return (await askConsent()) === true; } catch { return false; } finally { asking.current = false; }
  }

  const now = () => new Date();
  const formatDay = (iso) => formatDate(iso, language, 'weekdayDayMonth', now());

  // Start: one use of the weekly limit, counted on the server (AP-18). A failure says why
  // and leaves only "Continue in the form" (AP-16).
  // Opening the window spends nothing (AP-18, decided 2026-10-03 by logic): the conversation
  // starts here on the phone; the weekly use is counted by the server at the first answer
  // that goes to the AI, or when the label-photo path starts (lib/assistantSession).
  const session = useRef(null);
  useEffect(() => {
    convId.current = Crypto.randomUUID();
    session.current = createSession({ conversationId: convId.current, door, start: startAssistant, understand: understandAnswer });
    setConv(A.startConversation(door, form, { ...ctx, language, now: now(), catalog }));
    setPhase('ready');
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // A refused or failed start: the weekly limit stops the conversation (only the way back to
  // the form stays); any other failure is a notice and the next answer tries again.
  function startFailed(err) {
    const n = assistantErrorNotice(err, formatDay);
    if (n.key === 'ap_err_quota' || n.key === 'ap_err_quota_nodate') { setBlocked(n); setPhase('blocked'); return; }
    setConv((cur) => A.notice(cur, n.key, n.params));
  }

  // The conversation ended (Done / Fill the form / Continue in the form).
  useEffect(() => {
    if (!conv || !conv.ended || finished.current) return;
    finished.current = true;
    onFinish(conv.outcome.kind, withGoals(A.formFromConversation(conv, baseForm)));
  }, [conv]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const id = setTimeout(() => scrollRef.current && scrollRef.current.scrollToEnd({ animated: true }), 60);
    return () => clearTimeout(id);
  }, [conv, busy, phase]);

  // The sheet's back / swipe-down reaches the same close (with the answers kept).
  useEffect(() => { if (registerClose) registerClose(close); return () => { if (registerClose) registerClose(null); }; });

  function close() {
    if (finished.current) return;
    finished.current = true;
    // Closing keeps every answer: the form gets what was said (AP-0, AP-16).
    onFinish('handback', conv ? withGoals(A.formFromConversation(conv, baseForm)) : null);
  }

  function tap(o) {
    if (!conv || busy) return;
    if (o.id === 'pickdate' || o.id === 'startdate') {
      const today = A.isoDay(now(), 0);
      setPicker({ iso: (conv.step === 'start' && conv.draft.startDate) || today });
      return;
    }
    setConv(A.answerOption(conv, o.id));
  }

  async function send() {
    const typed = text.trim();
    if (!typed || !conv || busy) return;
    const step = A.textStep(conv);
    // Plain numbers ("7 ml", "20 mg", "3") are read on the phone; anything else goes to the AI.
    const local = A.localUnderstand(step, typed, language);
    if (local) { setText(''); setConv(A.answerText(conv, typed, local)); return; }
    // Withdrawn meanwhile → the consent sheet; declined → nothing sent, the text stays in the box.
    if (!(await consentNow())) return;
    setBusy(true);
    const started = await session.current.ensureStarted();
    if (started.error) { setBusy(false); startFailed(started.error); return; }
    const r = await session.current.understand(step, typed.slice(0, 300), language, now());
    setBusy(false);
    if (r.error) {
      // Nothing is lost: the typed text stays in the box, the answers stay in the form.
      const n = assistantErrorNotice(r.error, formatDay);
      setConv((cur) => A.notice(cur, n.key, n.params));
      return;
    }
    setText('');
    setConv((cur) => A.answerText(cur, typed, r.data && r.data.result));
  }

  async function photo(fromCamera) {
    if (!scanLabel || !conv) return;
    if (!(await consentNow())) return; // the label photo goes to the AI too
    setBusy(true);
    const started = await session.current.ensureStarted(); // the label path is a use too
    if (started.error) { setBusy(false); startFailed(started.error); return; }
    const r = await scanLabel(fromCamera);
    setBusy(false);
    if (!r) return;
    if (r.vial) { setConv((cur) => A.labelRead(cur, r.vial)); return; }
    setConv((cur) => A.notice(cur, r.quota ? 'ap_label_quota' : 'ap_label_none'));
  }

  // DI-9 / DI-10: a catalog insulin goes to the insulin diary at once (no vial, syringe or dose step); an unknown
  // name asks "É uma insulina?" under the conversation. The catalog's own names are known names.
  const knownNames = useMemo(() => new Set([...(catalog.recon || []), ...(catalog.rtu || []), ...(catalog.oral || [])].map((e) => String(e.label || '').trim().toLowerCase())), [catalog]);
  const insPath = conv && !conv.ended && phase === 'ready' && conv.draft && conv.draft.name && conv.step !== 'pick_compound'
    ? insulinPathFor({ compoundId: conv.draft.compoundId || null, name: conv.draft.name }, { isKnownName: (n) => knownNames.has(String(n).trim().toLowerCase()) })
    : null;
  function goInsulin() {
    if (finished.current || !conv) return;
    finished.current = true;
    onFinish('insulin', { name: conv.draft.name, compoundId: conv.draft.compoundId || null });
  }
  useEffect(() => { if (insPath === 'insulin') goInsulin(); }, [insPath]); // eslint-disable-line react-hooks/exhaustive-deps
  const opts = conv && !conv.ended && phase !== 'blocked' ? A.options(conv) : [];
  const input = conv && !conv.ended ? A.inputFor(conv) : { text: false, photo: false };
  // PQ-13: before the summary / review card, once there is a product — the form's tiles, same order.
  const purposeAt = (() => {
    if (!conv || conv.ended || !purposeFor || !conv.draft || !conv.draft.name || !['confirm', 'review'].includes(conv.step)) return null;
    for (let i = conv.messages.length - 1; i >= 0; i--) { const k = conv.messages[i].kind; if (k === 'summary' || k === 'review') return conv.messages[i].id; }
    return null;
  })();
  const toggleGoal = (key) => setGoals((cur) => (cur.includes(key) ? cur.filter((g) => g !== key) : [...cur, key]));
  const lastApp = conv ? (() => { for (let i = conv.messages.length - 1; i >= 0; i--) if (conv.messages[i].from === 'app') return conv.messages[i].id; return null; })() : null;

  const Chip = ({ o }) => (
    <TouchableOpacity style={[s.pill, o.primary && s.pillPrimary]} onPress={() => tap(o)} disabled={busy} accessibilityRole="button">
      <WholeWordText style={[s.pillText, o.primary && s.pillTextPrimary]} numberOfLines={2}>{o.text != null ? o.text : tr(o.key, o.params)}</WholeWordText>
    </TouchableOpacity>
  );

  function renderMsg(m) {
    if (m.from === 'user') {
      const label = m.text != null ? m.text : tr(m.key, m.params);
      return (
        <View key={m.id} style={s.userWrap}>
          <View style={s.user}><WholeWordText style={s.userText}>{label}</WholeWordText></View>
        </View>
      );
    }
    if (m.kind === 'review') {
      return (
        <View key={m.id} style={s.review}>
          <WholeWordText style={s.reviewTitle}>{tr(m.key, m.params)}</WholeWordText>
          {(m.rows || []).map((r, i) => (
            <View key={i} style={s.kv}>
              <WholeWordText style={s.kvLabel}>{t(r.key)}</WholeWordText>
              <WholeWordText style={s.kvValue}>{unitText(typeof r.value === 'string' ? r.value : renderParam(t, r.value), language)}</WholeWordText>
            </View>
          ))}
        </View>
      );
    }
    const boxed = m.kind === 'deflect' || m.kind === 'error';
    return (
      <View key={m.id} style={boxed ? s.deflect : s.app}>
        <WholeWordText style={boxed ? s.deflectText : (m.kind === 'summary' ? s.appTextStrong : s.appText)}>{tr(m.key, m.params)}</WholeWordText>
      </View>
    );
  }

  const title = t(`ap_title_${door}`);

  return (
    <View style={s.root}>
      <View style={s.head}>
        <TouchableOpacity style={s.headSide} onPress={close} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} accessibilityRole="button">
          <WholeWordText style={s.headBtn}>{t('ap_close')}</WholeWordText>
        </TouchableOpacity>
        <View style={s.headMid}>
          <FeatureIcon name="ai_spark" size={18} color={c.ink2} />
          <WholeWordText style={s.headTitle} numberOfLines={1} accessibilityRole="header">{title}</WholeWordText>
        </View>
        <View style={s.headSide} />
      </View>
      {/* The editor around it keeps the composer on the keyboard on iPhone and Android
          (ProtocolsScreen editorKb, A-152): no keyboard padding of its own here. */}
      <View style={s.flex}>
        <ScrollView ref={scrollRef} style={s.flex} contentContainerStyle={s.list} keyboardShouldPersistTaps="handled" onContentSizeChange={() => scrollRef.current && scrollRef.current.scrollToEnd({ animated: true })}>
          {phase === 'starting' && (
            <View style={s.app}><View style={s.row}><ActivityIndicator size="small" color={c.ink2} /><WholeWordText style={s.appText}>{t('ap_starting')}</WholeWordText></View></View>
          )}
          {conv && conv.messages.map((m) => (
            <View key={m.id}>
              {m.id === purposeAt && (
                <View style={s.purpose}>
                  <PurposeTiles
                    key={conv.draft.type + ':' + (conv.draft.compoundId || conv.draft.name)}
                    name={conv.draft.name}
                    compoundId={conv.draft.compoundId || null}
                    ordered={purposeFor({ type: conv.draft.type, compoundId: conv.draft.compoundId || null, name: conv.draft.name, times: conv.draft.times })}
                    value={goals}
                    onToggle={toggleGoal}
                    t={t}
                  />
                </View>
              )}
              {renderMsg(m)}
              {m.id === lastApp && opts.length > 0 && (
                <View style={s.chips}>{opts.map((o) => <Chip key={o.id} o={o} />)}</View>
              )}
            </View>
          ))}
          {insPath === 'ask' && insNo !== conv.draft.name && (
            <View style={s.insQ}>
              <WholeWordText style={s.insQTitle}>{t('ins_q_title')}</WholeWordText>
              <View style={s.insQRow}>
                <TouchableOpacity style={s.insQBtn} onPress={goInsulin} accessibilityRole="button">
                  <WholeWordText style={s.insQBtnText}>{t('ins_q_yes')}</WholeWordText>
                </TouchableOpacity>
                <TouchableOpacity style={s.insQBtn} onPress={() => setInsNo(conv.draft.name)} accessibilityRole="button">
                  <WholeWordText style={s.insQBtnText}>{t('ins_q_no')}</WholeWordText>
                </TouchableOpacity>
              </View>
              <WholeWordText style={s.insQHint}>{t('ins_q_hint')}</WholeWordText>
            </View>
          )}
          {conv && opts.length > 0 && !lastApp && <View style={s.chips}>{opts.map((o) => <Chip key={o.id} o={o} />)}</View>}
          {phase === 'blocked' && blocked && (
            <>
              <View style={s.deflect}><WholeWordText style={s.deflectText}>{tr(blocked.key, blocked.params)}</WholeWordText></View>
              <View style={s.chips}>
                <TouchableOpacity style={[s.pill, s.pillPrimary]} onPress={close} accessibilityRole="button">
                  <WholeWordText style={[s.pillText, s.pillTextPrimary]}>{t('ap_opt_form')}</WholeWordText>
                </TouchableOpacity>
              </View>
            </>
          )}
          {busy && (
            <View style={s.app}><View style={s.row}><ActivityIndicator size="small" color={c.ink2} /><WholeWordText style={s.appTextMuted}>{t('ap_reading')}</WholeWordText></View></View>
          )}
        </ScrollView>
        {phase === 'ready' && input.text && (
          <View style={s.composer}>
            <View style={s.field}>
              {input.photo && scanLabel ? (
                <TouchableOpacity
                  style={s.cam}
                  onPress={() => setPhotoChoice({
                    title: t('vial_scan_choose_sub'),
                    options: [{ label: t('blood_source_camera'), onPress: () => photo(true) }, { label: t('blood_source_photo'), onPress: () => photo(false) }],
                    cancelLabel: t('cancel'),
                  })}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={t('ap_photo')}
                >
                  <FeatureIcon name="scan" size={20} color={c.ink} />
                </TouchableOpacity>
              ) : null}
              <TextInput
                style={s.input}
                value={text}
                onChangeText={setText}
                placeholder={t('ap_input_placeholder')}
                placeholderTextColor={c.ink3}
                maxLength={300}
                multiline
                editable={!busy}
                returnKeyType="send"
                blurOnSubmit
                onSubmitEditing={send}
              />
              <TouchableOpacity style={[s.send, (!text.trim() || busy) && s.sendOff]} onPress={send} disabled={!text.trim() || busy} accessibilityRole="button" accessibilityLabel={t('ap_send')}>
                {busy ? <ActivityIndicator size="small" color={c.onAct} /> : <FeatureIcon name="ai_spark" size={20} color={!text.trim() ? c.ink3 : c.onAct} />}
              </TouchableOpacity>
            </View>
          </View>
        )}
        <WholeWordText style={s.caveat}>{t('ap_caveat')}</WholeWordText>
      </View>

      <DTActionSheet config={photoChoice} onClose={() => setPhotoChoice(null)} />
      <DTPickerSheet
        visible={!!picker}
        title={conv && conv.step === 'mixed' ? t('ap_q_mixed') : t('ap_q_start')}
        doneLabel={t('done')}
        onDone={() => { const iso = picker && picker.iso; setPicker(null); if (iso && conv) setConv(A.answerDate(conv, iso)); }}
      >
        {picker && (
          <DTWheel
            columns={dateColumns(picker.iso, now(), MONTHS_SHORT[language] || MONTHS_SHORT.en)}
            onChange={(col, i) => setPicker((p) => ({ iso: dateAfter(p.iso, now(), col, i) }))}
          />
        )}
      </DTPickerSheet>
    </View>
  );
}

// Graduated (the food chat's look, prototype .chatsheet / .bub / .deflect / .composer2): the
// chat sits on the ground; app bubbles are raised, the user's are ink; one ink action (send).
const makeStyles = (c) => StyleSheet.create({
  root: { flex: 1, backgroundColor: c.ground },
  flex: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 52, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: c.line },
  headSide: { minWidth: 72, minHeight: 44, justifyContent: 'center' },
  headBtn: { fontSize: 17, fontWeight: '600', color: c.ink },
  headMid: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  headTitle: { fontSize: 17, fontWeight: '700', color: c.ink },
  list: { paddingHorizontal: 16, paddingVertical: 16, width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center', gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  app: { alignSelf: 'flex-start', maxWidth: '88%', backgroundColor: c.raised, borderRadius: 20, borderBottomLeftRadius: 6, paddingHorizontal: 14, paddingVertical: 12, marginVertical: 5 },
  appText: { fontSize: 17, lineHeight: 22, color: c.ink },
  appTextStrong: { fontSize: 17, lineHeight: 22, color: c.ink, fontWeight: '600' },
  appTextMuted: { fontSize: 15, lineHeight: 20, color: c.ink2 },
  userWrap: { alignSelf: 'flex-end', maxWidth: '84%', marginVertical: 5 },
  user: { backgroundColor: c.act, borderRadius: 20, borderBottomRightRadius: 6, paddingHorizontal: 14, paddingVertical: 12 },
  userText: { fontSize: 17, lineHeight: 22, color: c.onAct },
  deflect: { alignSelf: 'stretch', borderWidth: 1, borderColor: c.line, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 12, marginVertical: 5 },
  deflectText: { fontSize: 15, lineHeight: 20, color: c.ink2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2, marginBottom: 6 },
  insQ: { gap: 8, marginTop: 8, paddingHorizontal: 4 },
  insQTitle: { fontSize: 15, fontWeight: '700', color: c.ink },
  insQRow: { flexDirection: 'row', gap: 8 },
  insQBtn: { minHeight: 40, minWidth: 84, borderRadius: 20, borderWidth: 1, borderColor: c.line, backgroundColor: c.raised, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  insQBtnText: { fontSize: 15, fontWeight: '600', color: c.ink },
  insQHint: { fontSize: 13, lineHeight: 18, color: c.ink2 },
  pill: { minHeight: 40, maxWidth: '100%', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8, borderWidth: 1, borderColor: c.line, backgroundColor: c.raised, justifyContent: 'center' },
  pillPrimary: { backgroundColor: c.act, borderColor: c.act },
  pillText: { fontSize: 15, fontWeight: '600', color: c.ink },
  pillTextPrimary: { color: c.onAct },
  purpose: { alignSelf: 'stretch', marginVertical: 8 },
  review: { alignSelf: 'stretch', backgroundColor: c.raised, borderRadius: 18, padding: 14, gap: 8, marginVertical: 5 },
  reviewTitle: { fontSize: 13, fontWeight: '600', color: c.ink2 },
  kv: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, borderTopWidth: 1, borderTopColor: c.line, paddingTop: 7 },
  kvLabel: { fontSize: 15, color: c.ink2, flexShrink: 0 },
  kvValue: { fontSize: 15, color: c.ink, fontFamily: MONO['500'], textAlign: 'right', flexShrink: 1 },
  composer: { borderTopWidth: 1, borderTopColor: c.line, backgroundColor: c.ground, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 2 },
  field: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  cam: { width: 46, height: 46, borderRadius: 23, backgroundColor: c.well, alignItems: 'center', justifyContent: 'center' },
  input: { flex: 1, minHeight: 46, maxHeight: 120, backgroundColor: c.raised, borderWidth: 1, borderColor: c.line, borderRadius: 23, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, fontSize: 17, color: c.ink },
  send: { width: 46, height: 46, borderRadius: 23, backgroundColor: c.act, alignItems: 'center', justifyContent: 'center' },
  sendOff: { backgroundColor: c.well },
  caveat: { fontSize: 12, lineHeight: 16, fontWeight: '500', color: c.ink2, textAlign: 'center', paddingHorizontal: 16, paddingTop: 6, paddingBottom: 8 },
});
