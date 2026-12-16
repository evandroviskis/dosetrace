// React Native's Modal, behind the app's ONE queue of windows (lib/sheetPresence, founder decision c082fe4e): a
// window asks for the slot while its visible prop is true and presents only when it is given (one at a time, the
// root sheets first, then the order of request); it keeps the slot until its native dismissal has ended
// (iOS onDismiss; Android the close animation plus a frame). Two native Modals at once leave one invisible and
// holding every touch on iPhone. The A-127 update notice never shows over a window, and the required screen never
// replaces the app while one is open (a form in a Modal keeps what was typed: another window waits, never covers).
// Every <Modal in the app comes from here (drift guard: __tests__/updateNoticeReview.test.js). React Native shows
// a Modal whose visible prop is missing. root (not a React Native prop): a root sheet of App.js (device / takeover,
// link, account, onboarding, dropped edit) goes ahead of the ordinary windows that wait. A PresenceModal rendered
// inside another one is its child: presented from it (iOS), it does not wait for it.
// A-204: a Modal is its own root (touches in it never reach App's view), so its content sits in one
// view that closes the keyboard on a tap away from the field being typed (components/tapAwayKeyboard).
// A-155: opening it ends the typing behind it (on Android the page field kept its focus and its
// keyboard came back once the sheet closed): useReleaseFieldBehind.
// Founder 2026-12-13: every Modal covers the same window on Android, status bar and navigation bar
// included (statusBarTranslucent + navigationBarTranslucent, set here once and never per sheet), so a
// sheet clears the system's bottom bar itself with the shared helpers (components/useSheetInset,
// lib/footerGap); the drift guard is __tests__/bottomInsetGuard.test.js.
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Modal as RNModal, View, StyleSheet, Animated, Easing, Platform } from 'react-native';
import { reapplyNavigationIcons, pinNavigationIconsLight } from '../modules/dt-exact-alarm';
import { onSheetShown } from '../lib/navBarIcons';
import { useSheetSlot } from '../lib/sheetPresence';
import { sheetMotion } from '../lib/sheetMotion';
import { sheetSidePad } from '../lib/sheetInset';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useWindowSize } from '../lib/windowSize';
import { tapAwayProps, useReleaseFieldBehind } from './tapAwayKeyboard';

// Founder 2026-12-14 (proven on iOS, docs/evidence/2026-12-14-toque-engolido): React Native's own slide / fade left
// the native window swallowing every touch for ~0.52 s after a sheet closed. The native Modal is therefore ALWAYS
// animationType "none": this component animates its own content (lib/sheetMotion: slide up like React Native's,
// or fade) and takes the native Modal away only when a SHORT close animation ends. The consumer's onDismiss runs
// then (iOS: the native onDismiss; elsewhere a timer), so useAfterDismiss queues still wait for the window.
const IOS_DISMISS_SAFETY_MS = 1500;
const noop = () => {};
// The id of the PresenceModal this one is rendered in (null at the top): see lib/sheetPresence (children).
const SheetParentContext = createContext(null);
// navIcons (Android): "light" / "dark" fixes this sheet's navigation-bar icons (a sheet on its own fixed surface, e.g. the
// black video player); left out, the icons follow the app theme.
export default function Modal({ children, navIcons, root, ...props }) {
  const wanted = props.visible === undefined ? true : !!props.visible;
  const parent = useContext(SheetParentContext);
  const slot = useSheetSlot(wanted, { root: !!root, parent });
  // on screen = wanted AND given the slot (a waiting window draws nothing and holds no native window)
  const shown = wanted && slot.granted;
  useReleaseFieldBehind(shown);
  const { height } = useWindowSize();
  const insets = useSafeAreaInsets();
  // iPhone Duo closed: the status column on the side must not cover the sheet's corner (0 on Android / a normal phone).
  const side = sheetSidePad(insets.left, insets.right);
  const motion = sheetMotion(props.animationType, props.transparent);
  const [mounted, setMounted] = useState(false);
  const p = useRef(new Animated.Value(motion.kind === 'none' ? 1 : 0)).current;
  const mountedRef = useRef(mounted);
  mountedRef.current = mounted;
  // The consumer resets its state as it sets visible=false: while the exit runs, keep drawing the last children seen
  // while visible (never the reset ones, e.g. a blank wizard).
  const frozen = useRef(children);
  if (shown) frozen.current = children;
  const closing = useRef(false);
  const timer = useRef(null);
  const onDismissRef = useRef(props.onDismiss);
  onDismissRef.current = props.onDismiss;
  const motionRef = useRef(motion);
  motionRef.current = motion;
  // The sheet's own window gets the app theme's navigation-bar icon style (or its navIcons pin) once React Native has set it up (Android).
  const onShow = (e) => { onSheetShown(navIcons, { reapplyNavigationIcons, pinNavigationIconsLight }); if (props.onShow) props.onShow(e); };
  const releaseRef = useRef(slot.release);
  releaseRef.current = slot.release;
  const fireDismiss = () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (!closing.current) return;
    closing.current = false;
    // the native window is gone: only now does the next window of the queue present
    releaseRef.current();
    if (onDismissRef.current) onDismissRef.current();
  };
  useEffect(() => {
    const m = motionRef.current;
    if (shown) {
      closing.current = false;
      if (timer.current) { clearTimeout(timer.current); timer.current = null; }
      setMounted(true);
      if (m.kind === 'none') { p.setValue(1); return undefined; }
      // a reopening in the middle of an exit continues from where the exit got to; only a fresh mount starts at 0
      if (!mountedRef.current) p.setValue(0);
      Animated.timing(p, { toValue: 1, duration: m.openMs, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
      return undefined;
    }
    if (!closing.current && !mountedRef.current) { releaseRef.current(); return undefined; } // never on screen: the turn is free at once
    closing.current = true;
    const done = () => {
      if (!closing.current) return;
      setMounted(false);
      // iOS reports the end through the native onDismiss (the timer is only a safety net so a missed callback never
      // keeps the queue shut); Android has none: one frame after the close animation.
      timer.current = setTimeout(fireDismiss, Platform.OS === 'ios' ? IOS_DISMISS_SAFETY_MS : 16);
    };
    if (m.closeMs === 0) { done(); return undefined; }
    Animated.timing(p, { toValue: 0, duration: m.closeMs, easing: Easing.in(Easing.quad), useNativeDriver: true })
      .start(({ finished }) => { if (finished) done(); });
    return undefined;
  }, [shown]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const anim = motion.kind === 'slide'
    ? { opacity: p, transform: [{ translateY: p.interpolate({ inputRange: [0, 1], outputRange: [height, 0] }) }] }
    : { opacity: p };
  return (
    <RNModal {...props} visible={mounted} animationType="none" onRequestClose={shown ? props.onRequestClose : noop} onDismiss={fireDismiss} onShow={onShow} statusBarTranslucent navigationBarTranslucent>
      <Animated.View style={[s.fill, anim]} pointerEvents={shown ? 'auto' : 'none'}>
        <SheetParentContext.Provider value={slot.id}>
          <View style={[s.fill, side]} {...tapAwayProps}>{shown ? children : frozen.current}</View>
        </SheetParentContext.Provider>
      </Animated.View>
    </RNModal>
  );
}

const s = StyleSheet.create({ fill: { flex: 1 } });
