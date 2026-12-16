import { footerBottomPad } from './footerGap.js';
// How far a bottom sheet stays off the screen's bottom edge (A-136 (2), Fold 7 2026-10-17: the
// curve's "Choose compounds" sheet had its last row behind the Samsung taskbar). On Android the
// app draws edge to edge and a transparent Modal covers the whole window, the navigation bar or
// taskbar included, so a sheet must clear the system's bottom inset itself. iPhone keeps the
// approved prototype gaps (the same split as lib/tabBarStyle). Pure: the hook is
// components/useSheetInset.

// A floating sheet (the scrim's bottom padding, prototype .scrim.bot 30 pt): at least `base`,
// and on Android at least 8 above the system bar.
export function sheetGap(base, bottomInset = 0, os = 'ios') {
  if (os === 'ios') return base;
  return Math.max(base, Math.ceil(bottomInset || 0) + 8);
}

// An edge sheet (flush with the bottom, its own bottom padding): on Android the padding grows
// by the inset so the last row sits above the system bar.
export function sheetEdgePad(base, bottomInset = 0, os = 'ios') {
  if (os === 'ios') return base;
  return base + Math.ceil(bottomInset || 0);
}

// A floating sheet that keeps `extra` above the system's bottom area on every platform, home indicator
// included (founder 2026-12-13: nothing glued to the edge, nothing lower than before): the inset (at least 8)
// plus `extra`. Used by the sheets that always sat above it (curve cards, feature previews / explainers).
export function sheetGapAbove(extra, bottomInset = 0) {
  return Math.max(Math.ceil(bottomInset || 0), 8) + extra;
}

// An action sheet (Editar / Apagar / Cancelar): on Android it keeps the shared footer gap (lib/footerGap: the system bar's
// inset + FOOTER_GAP) like every pinned footer and sheet, never glued to the gesture bar (founder 2026-12-13); iPhone
// keeps the approved prototype gap.
export function sheetGapFooter(base, bottomInset = 0, os = 'ios') {
  if (os === 'ios') return base;
  return Math.max(base, footerBottomPad(bottomInset));
}

// An edge sheet's surface bleeds this far past the screen's bottom edge on Android, so sub-pixel rounding of the sheet's
// height or position (dt1, 1080x2340 at density 450: the last pixel row showed the scrim tint, 2026-12-14) can never leave
// a row of scrim under it. The Modal window clips what lies past the screen; iPhone is unchanged.
export const EDGE_BLEED_DP = 2;
export function sheetEdgeBleed(os = 'ios') {
  return os === 'android' ? { marginBottom: -EDGE_BLEED_DP } : {};
}

// The side safe area of a window (iPhone Duo closed: the status column on the right; a phone turned sideways: the
// notch). Every Modal keeps its content inside it (components/PresenceModal), so the close button and the title are
// never under the system. A normal phone upright and Android report 0 on both sides: no padding there.
export function sheetSidePad(left = 0, right = 0) {
  return { paddingLeft: Math.max(left || 0, 0), paddingRight: Math.max(right || 0, 0) };
}
