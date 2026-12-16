// The unrecorded-period queue on a screen (Today, the Dose log, My Body's lab journal): the sheet, the one
// write per answer (lib/doseActions saveUnrecordedAnswer, one transaction), the "Desfazer" bar of the last
// answer (undoUnrecordedAnswer) and, after the last question, the usual vial prompt for a vial an answer
// finished (UP-15). docs/specs/unrecorded-period.md UP-15, UP-17, UP-20, UP-22, UP-24.
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import DecoratedText from '../../components/DecoratedText';
import UnrecordedSheet from './UnrecordedSheet';
import { saveUnrecordedAnswer, undoUnrecordedAnswer } from '../../lib/doseActions';
import { getActiveVials } from '../../lib/database';
import { createShownMark } from '../../lib/unrecordedPeriod';
import { vialCapacity } from '../../lib/supplyLow';
import { requestSync } from '../../lib/sync';
import { syncAllNotifications } from '../../lib/notifications';
import { requestVialPrompt } from '../../lib/vialPromptRequests';
import { useTheme } from '../../lib/theme';
import { useLanguage } from '../../i18n/LanguageContext';
import WholeWordText from '../../components/WholeWordText';

const UNDO_MS = 5000;

// onOpenChange(open): the screen's one-popup gate (BK-20). onAnswered(): an answer was saved (the screen
// refreshes its rows, the Today state counts it). onLater(): "Agora não" / closed (Today counts it, UP-21).
// onChanged(): rows changed (after a save or an undo).
const UnrecordedHost = forwardRef(function UnrecordedHost({ onOpenChange, onAnswered, onLater, onChanged }, ref) {
  const { colors } = useTheme();
  const { t } = useLanguage();
  const s = styles(colors);
  const [queue, setQueue] = useState(null);
  const [context, setContext] = useState(null);
  const [toast, setToast] = useState(null); // { undo, at }
  const timer = useRef(null);
  const finished = useRef([]); // vials an answer finished: their prompt opens after the queue
  const openRef = useRef(false);
  const toastRef = useRef(null); // the undo record while its "Desfazer" bar shows
  const shownMark = useRef(null); // the caller's "seen" write, done when the sheet appears (never at the request)
  if (!shownMark.current) shownMark.current = createShownMark((cb) => cb());

  useImperativeHandle(ref, () => ({
    open(asks, ctx = null, onShown = null) {
      if (!asks || !asks.length || openRef.current) return false;
      openRef.current = true;
      if (onShown) shownMark.current.arm(onShown);
      setContext(ctx);
      setQueue(asks);
      if (onOpenChange) onOpenChange(true);
      return true;
    },
    isOpen: () => openRef.current,
  }));
  useEffect(() => () => clearTimeout(timer.current), []);

  function close() {
    openRef.current = false;
    shownMark.current.cancel(); // closed before it ever appeared: not seen
    setQueue(null);
    setContext(null);
    if (onOpenChange) onOpenChange(false);
    flushPrompts();
  }
  // UP-15 + review #4b: the usual vial prompt of a vial an answer finished opens only once the queue has closed
  // AND that answer's Undo window has ended — never over the queue, never next to a live Undo (an Undo drops it).
  function flushPrompts() {
    if (openRef.current || toastRef.current) return;
    const list = finished.current;
    finished.current = [];
    for (const v of list) requestVialPrompt(v);
  }
  function showUndo(undo) {
    clearTimeout(timer.current);
    toastRef.current = undo;
    setToast({ undo });
    timer.current = setTimeout(() => { toastRef.current = null; setToast(null); flushPrompts(); }, UNDO_MS);
  }
  function save(ask, { choice, picked }) {
    let res = null;
    let failed = false;
    try { res = saveUnrecordedAnswer({ protocolId: ask.protocol.id, entries: ask.entries, choice, picked, zoneHistory: ask.zoneHistory || null }); } catch { res = null; failed = true; }
    // KLOW 2026-11-19: nothing left to write (answered meanwhile, the protocol gone) → the question is out of
    // date: move on and refresh, never a dead Salvar. Only a failed write keeps the sheet where it is.
    if (!res) {
      if (failed) return false;
      if (onChanged) onChanged();
      if (queue && queue[queue.length - 1] === ask) close();
      return true;
    }
    if (res.plan.vialFinished) {
      const id = res.undo.insertedIds.length ? res.undo.insertedIds[res.undo.insertedIds.length - 1] : (res.plan.updates[0] && res.plan.updates[0].id);
      finished.current.push({ protocol: ask.protocol, logId: id });
    }
    showUndo(res.undo);
    requestSync();
    syncAllNotifications().catch(() => {});
    if (onAnswered) onAnswered();
    if (onChanged) onChanged();
    const last = queue && queue[queue.length - 1] === ask;
    if (last) close();
    return true;
  }
  function undo() {
    const u = toast && toast.undo;
    clearTimeout(timer.current);
    toastRef.current = null;
    setToast(null);
    if (!u) return;
    try { undoUnrecordedAnswer(u); } catch { /* nothing changed */ }
    finished.current = finished.current.filter((v) => v.protocol.id !== u.protocolId);
    flushPrompts(); // another answer's vial (its own Undo window has passed)
    requestSync();
    syncAllNotifications().catch(() => {});
    if (onChanged) onChanged();
  }
  function later() {
    close();
    if (onLater) onLater();
  }

  const bar = toast ? { text: t('unrec_saved'), action: t('today_undo'), onPress: undo } : null;
  return (
    <>
      <UnrecordedSheet queue={queue} context={context} capacityOf={vialCapacity}
        vialFor={(p) => { try { return (getActiveVials(p.user_id) || []).find((v) => v.protocol_id === p.id) || null; } catch { return null; } }}
        onSave={save} onLater={later} onShown={() => shownMark.current.shown()} toast={bar} />
      {!queue && bar ? (
        <View style={s.bar} accessibilityLiveRegion="polite">
          <WholeWordText style={s.barText} numberOfLines={2}>{bar.text}</WholeWordText>
          <TouchableOpacity onPress={undo} accessibilityRole="button" hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <DecoratedText style={s.barAction}>{bar.action}</DecoratedText>
          </TouchableOpacity>
        </View>
      ) : null}
    </>
  );
});

export default UnrecordedHost;

const styles = (c) => StyleSheet.create({
  // Today's Undo bar look (screens/TodayScreen undoBar).
  bar: { position: 'absolute', left: 12, right: 12, bottom: 18, flexDirection: 'row', alignItems: 'center', gap: 18, backgroundColor: c.toast, borderRadius: 18, paddingHorizontal: 18, paddingVertical: 14 },
  barText: { flex: 1, fontSize: 17, color: c.toastText },
  barAction: { fontSize: 17, color: c.toastText, fontWeight: '700', textDecorationLine: 'underline' },
});
