// A row that holds a second button (My Protocols' Concluir, a blood marker's favourite star) cannot be one
// accessibility element: VoiceOver would read the inner button as part of the row and never reach it
// (__tests__/nestedPressableA11y.test.js). The row's touchable stays as it is for the finger and becomes a
// container (accessible={false}); the part of the row that is not the inner button gets these props, so the screen
// reader reads it as the row's own button and a double tap runs the row's action. The inner button is its own
// element beside it. Pure (no react-native import): the caller passes Platform.OS.
//   iOS: onAccessibilityTap (VoiceOver activate).
//   Android: the 'activate' action (TalkBack's click; RN maps it to ACTION_CLICK). Not on iOS, where RN would
//   list it as a custom action named "activate".
function rowButtonA11y(onActivate, os, extra = {}) {
  const props = { accessible: true, accessibilityRole: 'button', ...extra };
  if (os === 'android') {
    props.accessibilityActions = [{ name: 'activate' }];
    props.onAccessibilityAction = (e) => { if (e && e.nativeEvent && e.nativeEvent.actionName === 'activate') onActivate(); };
  } else {
    props.onAccessibilityTap = onActivate;
  }
  return props;
}

module.exports = { rowButtonA11y };
