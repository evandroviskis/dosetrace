'use strict';
// How a sheet (components/PresenceModal) moves in and out, from the animationType its screen asks for.
// React Native's own Modal animation is never used: on iOS the native window swallows every touch until its
// UIKit dismiss ends (about 0.52 s after the sheet closes; proven in docs/evidence/2026-12-14-toque-engolido),
// so the sheet animates itself and closes SHORT (the native window blocks touches for the whole close animation).
// "slide" = content rises from the bottom like React Native's slide (about 300 ms); "fade" = opacity.
const OPEN_MS = { slide: 300, fade: 200 };
const CLOSE_MS = 150;

// An OPAQUE modal (transparent not true) has no motion at all: its native window does not show the screen underneath, so
// an exit animation would reveal plain white, and an opening that starts at opacity 0 shows React Native's white
// container (dark theme flash). These are full screens, so they appear and go at once.
function sheetMotion(animationType, transparent) {
  if (!transparent) return { kind: 'none', openMs: 0, closeMs: 0 };
  const closeMs = CLOSE_MS;
  if (animationType === 'slide') return { kind: 'slide', openMs: OPEN_MS.slide, closeMs };
  if (animationType === 'fade') return { kind: 'fade', openMs: OPEN_MS.fade, closeMs };
  return { kind: 'none', openMs: 0, closeMs: 0 };
}

module.exports = { sheetMotion, OPEN_MS, CLOSE_MS };
