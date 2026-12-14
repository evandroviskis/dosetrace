'use strict';
// Android navigation-bar icons follow the app's resolved theme (2026-12-14, 3-button navigation): a dark theme draws
// pale icons, a light theme dark icons. Accepts the resolved scheme ('dark' | 'light') or isDark.
function navIconsLight(scheme) {
  return scheme === true || scheme === 'dark';
}

module.exports = { navIconsLight };
