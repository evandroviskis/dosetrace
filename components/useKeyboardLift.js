// Keeps a focused field of a scrolling page above the keyboard (A-136 (9), A-152). Spread
// scrollProps on the page's ScrollView, put spacer at the end of its content (room to scroll the
// last field up while the keyboard is open), and either spread fieldProps(key) on each field or
// call liftField(ref) from the field's onFocus; on a page with several fields, fieldProps(key,
// { next }) / nextProps(ref) make the return key move to the next field (A-170). The field is lifted on focus, again once the
// keyboard has opened, again once the spacer has laid out (a lift before that stopped short: the
// page could not scroll that far yet — the protocol page's note on the Fold, A-152), and again
// while a multiline field grows. Rule: lib/keyboardLift.
// Android: the keyboard's screenY is measured from the top of the window and a page's
// measureInWindow from the bottom of the status bar (RN 0.81 edge to edge), so each lift measures
// that shift on the scroll view (measure pageY - measureInWindow y) and the rule moves the keyboard
// into the field's space (A-152, Fold 7 cover 2026-10-21: the Waist field stopped 42.3 dp short).
// iPhone: no shift, no extra measure.
// enabled = false turns it off (no listeners, no spacer, no lift): a sheet whose
// KeyboardAvoidingView already lifts it on iPhone uses it on Android only (food editor, Fold
// 2026-10-17, foodEditorKeyboard.test.js).
// opts.auto: with no field registered, lift the focused input itself (TextInput.State). Only for a
// ScrollView that is the sole place to type in its window (a Modal's form): on a page a sheet's
// field would move the page behind it.
import { useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, TextInput, View } from 'react-native';
import { liftScrollY, windowShift, footerLift } from '../lib/keyboardLift';
import { keyboardFrame, reportsFloating, isOffscreenFrame } from '../lib/keyboardFrame';
import { useWindowSize } from '../lib/windowSize';

export default function useKeyboardLift(extRef, enabled = true, opts = {}) {
  const auto = !!(opts && opts.auto);
  const scroll = useRef(null);
  const scrollY = useRef(0);
  const kbTop = useRef(null);
  const floating = useRef(false); // Gboard switched to floating: sends only a keyboardDidShow with no usable height
  const field = useRef(null);
  const nodes = useRef({});
  const winHeight = useRef(0);
  winHeight.current = useWindowSize().height; // the measured window (A-129), for keyboardFrame
  const [kbHeight, setKbHeight] = useState(0);

  function focusedNode() {
    const registered = field.current && field.current.current;
    if (registered) return registered;
    if (!auto) return null;
    try { return TextInput.State.currentlyFocusedInput(); } catch { return null; }
  }

  // How far measureInWindow's origin sits below screenY's, on the scroll view (A-152).
  function measureShift(sv, sy, done) {
    if (Platform.OS !== 'android' || !sv.measure) { done(0); return; }
    sv.measure((x, y, w, h, pageX, pageY) => done(windowShift(pageY, sy)));
  }

  function lift() {
    const node = focusedNode();
    const sv = scroll.current;
    if (!node || !sv || kbTop.current == null || !node.measureInWindow || !sv.measureInWindow) return;
    sv.measureInWindow((sx, sy) => {
      measureShift(sv, sy, (shift) => {
        node.measureInWindow((fx, fy, fw, fh) => {
          const y = liftScrollY({ fieldTop: fy, fieldBottom: fy + fh, kbTop: kbTop.current, viewTop: sy, scrollY: scrollY.current, windowShift: shift });
          if (y != null) sv.scrollTo({ y, animated: true });
        });
      });
    });
  }

  useEffect(() => {
    if (!enabled) {
      // Turned off (a sheet closed with the keyboard up): forget the keyboard, so the next
      // opening never starts with a keyboard-tall blank space.
      kbTop.current = null;
      field.current = null;
      setKbHeight(0);
      return undefined;
    }
    const show = Keyboard.addListener('keyboardDidShow', (e) => {
      const ec = e && e.endCoordinates;
      // A-188: a split-screen report with no usable height is estimated (lib/keyboardFrame).
      const k = keyboardFrame(ec, winHeight.current, Platform.OS === 'android');
      floating.current = reportsFloating(ec, Platform.OS === 'android');
      kbTop.current = k ? k.kbTop : null;
      setKbHeight(k ? k.kbHeight : 0);
      setTimeout(lift, 60); // once the spacer has laid out (onContentSizeChange lifts again)
    });
    // iPhone (and any Android version that sends it): the frame moved while the keyboard stays open.
    const change = Keyboard.addListener('keyboardDidChangeFrame', (e) => {
      const ec = e && e.endCoordinates;
      if (isOffscreenFrame(ec, winHeight.current)) return; // iOS: the frame of a hiding keyboard (lib/keyboardFrame)
      const k = keyboardFrame(ec, winHeight.current, Platform.OS === 'android');
      if (!k) return;
      floating.current = reportsFloating(ec, Platform.OS === 'android');
      kbTop.current = k.kbTop;
      setKbHeight(k.kbHeight);
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      kbTop.current = null;
      floating.current = false;
      field.current = null;
      setKbHeight(0);
    });
    return () => { show.remove(); hide.remove(); change.remove(); };
  }, [enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  const liftField = (ref) => { if (!enabled) return; field.current = ref; lift(); };

  // The return key moves on to the next field (A-170, Fold 2026-10-22: with the keyboard open on
  // Your name, Birth year sat under it and the name keyboard said Done). target: a fieldProps key
  // or a ref. submitBehavior 'submit' keeps the keyboard open, so the next field's focus lifts it
  // at once. With the lift off (Edit profile on iPhone) it only moves the focus. The last field
  // of a page gets none of this: it keeps its own key (Done / submit).
  const focusField = (target) => {
    const box = typeof target === 'string' ? nodes.current[target] : target;
    const n = box && box.current;
    if (n && typeof n.focus === 'function') n.focus();
  };
  const nextProps = (target) => ({ returnKeyType: 'next', submitBehavior: 'submit', onSubmitEditing: () => focusField(target) });

  // Props for one field: its ref (kept by key, so a field needs no ref of its own), the lift on
  // focus, and a lift while it grows (multiline). extra: the field's own onFocus /
  // onContentSizeChange / ref, still called; extra.next: the key of the field the return key
  // moves to (A-170).
  const fieldProps = (key, extra = {}) => {
    if (!nodes.current[key]) nodes.current[key] = { current: null };
    const box = nodes.current[key];
    return {
      ...(extra.next ? nextProps(extra.next) : null),
      ref: (n) => {
        box.current = n;
        if (typeof extra.ref === 'function') extra.ref(n); else if (extra.ref) extra.ref.current = n;
      },
      onFocus: (e) => { liftField(box); if (extra.onFocus) extra.onFocus(e); },
      onContentSizeChange: (e) => { if (field.current === box && kbTop.current != null) lift(); if (extra.onContentSizeChange) extra.onContentSizeChange(e); },
    };
  };

  return {
    scrollProps: {
      ref: (n) => { scroll.current = n; if (extRef) extRef.current = n; },
      onScroll: (e) => { scrollY.current = e.nativeEvent.contentOffset.y; },
      scrollEventThrottle: 32,
      // A-204: the first tap on an option works while the keyboard is open (the tap-away view closes it).
      keyboardShouldPersistTaps: 'handled',
      // The spacer (or anything else) changed the page's height while a field waits: lift again.
      onContentSizeChange: () => { if (enabled && kbTop.current != null) lift(); },
    },
    kbHeight: enabled ? kbHeight : 0, // a fixed footer lifts itself above the keyboard (AuthScreen)
    // How far a pinned footer rises to sit on the keyboard (lib/keyboardLift footerLift): from the keyboard's top, never height - inset.
    footerLift: (bottomInset = 0) => (enabled ? footerLift({ kbTop: kbTop.current, kbHeight, windowHeight: winHeight.current, bottomInset, android: Platform.OS === 'android', floating: floating.current }) : 0),
    spacer: enabled && kbHeight > 0 ? <View style={{ height: kbHeight }} /> : null,
    liftField,
    fieldProps,
    nextProps,
  };
}
