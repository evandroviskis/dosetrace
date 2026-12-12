'use strict';
// Theme "System" (Settings > Appearance), pure rules. The app follows the phone's light/dark only while the mode is
// 'system'; light and dark pin RN's Appearance natively (alerts, keyboard, pickers) and 'system' must hand it back.
// iPhone re-check 2026-12-12: with Sistema the app stayed light after the simulator went dark, even after a
// foreground cycle (the previous fix only re-read RN's cached value, which can be the pinned one).

const MODES = ['light', 'dark', 'system'];

// What Appearance.setColorScheme receives: the mode itself for light/dark; 'auto' (never null: RN 0.88 Android
// throws on null) for system, which removes any pin.
function nativeSchemeArg(mode) {
  return mode === 'system' ? 'auto' : mode;
}

// The scheme the app draws: a chosen mode as it is; system = the phone's live scheme ('dark' only when it says so).
// live is the most recent reading (listener, app focus, re-reads); hook is useColorScheme; a reading that is not
// 'light' / 'dark' is ignored.
function effectiveScheme({ mode, live = null, hook = null } = {}) {
  if (mode === 'light' || mode === 'dark') return mode;
  const pick = [live, hook].find((v) => v === 'light' || v === 'dark');
  return pick === 'dark' ? 'dark' : 'light';
}

// When the system scheme is read again after the mode goes to 'system' or the app comes back to the front: right
// away and a few times later, because the native side updates its value after the window's pin is removed.
const REREAD_DELAYS_MS = [0, 250, 1000, 2500];

module.exports = { MODES, nativeSchemeArg, effectiveScheme, REREAD_DELAYS_MS };
