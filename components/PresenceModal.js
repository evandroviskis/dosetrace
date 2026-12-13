// React Native's Modal, reporting itself while it is visible (lib/sheetPresence): the A-127 update
// notice never shows over it, and the required screen never replaces the app while one is open (a
// form in a Modal keeps what was typed). Every <Modal in the app comes from here (drift guard:
// __tests__/updateNoticeReview.test.js). React Native shows a Modal whose visible prop is missing.
// A-204: a Modal is its own root (touches in it never reach App's view), so its content sits in one
// view that closes the keyboard on a tap away from the field being typed (components/tapAwayKeyboard).
// A-155: opening it ends the typing behind it (on Android the page field kept its focus and its
// keyboard came back once the sheet closed): useReleaseFieldBehind.
// Founder 2026-12-13: every Modal covers the same window on Android, status bar and navigation bar
// included (statusBarTranslucent + navigationBarTranslucent, set here once and never per sheet), so a
// sheet clears the system's bottom bar itself with the shared helpers (components/useSheetInset,
// lib/footerGap); the drift guard is __tests__/bottomInsetGuard.test.js.
import { Modal as RNModal, View, StyleSheet } from 'react-native';
import { useSheetPresence } from '../lib/sheetPresence';
import { tapAwayProps, useReleaseFieldBehind } from './tapAwayKeyboard';

export default function Modal({ children, ...props }) {
  const shown = props.visible === undefined ? true : !!props.visible;
  useSheetPresence(shown);
  useReleaseFieldBehind(shown);
  return (
    <RNModal {...props} statusBarTranslucent navigationBarTranslucent>
      <View style={s.fill} {...tapAwayProps}>{children}</View>
    </RNModal>
  );
}

const s = StyleSheet.create({ fill: { flex: 1 } });
