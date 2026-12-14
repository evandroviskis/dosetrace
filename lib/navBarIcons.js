'use strict';
// Android navigation-bar icons follow the app's resolved theme (2026-12-14, 3-button navigation): a dark theme draws
// pale icons, a light theme dark icons. Accepts the resolved scheme ('dark' | 'light') or isDark.
function navIconsLight(scheme) {
  return scheme === true || scheme === 'dark';
}

// A sheet's window was just set up by React Native. Normal sheets get the theme style again; a sheet that sits on its
// own fixed surface (navIcons "light" = pale icons, "dark" = dark icons; the video player is black in both themes)
// pins that window instead, and the native side then skips it on every later re-apply.
// bridge = { reapplyNavigationIcons, pinNavigationIconsLight } (modules/dt-exact-alarm).
function onSheetShown(navIcons, bridge) {
  if (navIcons === 'light' || navIcons === 'dark') bridge.pinNavigationIconsLight(navIcons === 'light');
  else bridge.reapplyNavigationIcons();
}

module.exports = { navIconsLight, onSheetShown };
