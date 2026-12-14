// Config plugin: Android navigation-bar contrast scrim off (3-button navigation), icons kept legible.
//
// React Native's Modal with navigationBarTranslucent (components/PresenceModal) calls Window.enableEdgeToEdge on its dialog
// window, which sets isNavigationBarContrastEnforced from the theme attribute android:enforceNavigationBarContrast. The Expo
// template sets it to true on AppTheme, so under 3-button navigation Android paints its translucent contrast scrim over the
// nav-bar zone of every sheet (33,35,42 in dark instead of the sheet's own 40,43,48). false lets the sheet colour show.
// But React Native sets the nav-bar ICON appearance (isAppearanceLightNavigationBars = !dark) only inside
// "if (enforceNavigationBarContrast)", so with false the icons would follow the theme default (white) on light sheets.
// AppTheme therefore also sets android:windowLightNavigationBar from a bool: true in values, false in values-night. The
// app's own Light / Dark / System choice reaches values-night because Appearance.setColorScheme drives AppCompat's night
// mode (AppearanceModule.kt), so the qualifier follows the in-app theme, not only the phone's.
// CNG-correct: no checked-in styles.xml; this runs at prebuild and needs a native build (not an EAS Update).

const fs = require('node:fs');
const path = require('node:path');
const { withAndroidStyles, withDangerousMod } = require('@expo/config-plugins');

const CONTRAST = 'android:enforceNavigationBarContrast';
const LIGHT_ICONS = 'android:windowLightNavigationBar';
const LIGHT_ICONS_BOOL = 'dt_light_nav_bar_icons';

function setNavBarContrast(styles) {
  const app = (styles.resources.style || []).find((s) => s.$ && s.$.name === 'AppTheme');
  if (!app) return styles;
  app.item = (app.item || []).filter((i) => !(i.$ && (i.$.name === CONTRAST || i.$.name === LIGHT_ICONS)));
  app.item.push({ $: { name: CONTRAST, 'tools:targetApi': '29' }, _: 'false' });
  app.item.push({ $: { name: LIGHT_ICONS, 'tools:targetApi': '27' }, _: '@bool/' + LIGHT_ICONS_BOOL });
  return styles;
}

function navBarIconsXml(light) {
  return '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n  <bool name="' + LIGHT_ICONS_BOOL + '">'
    + (light ? 'true' : 'false') + '</bool>\n</resources>\n';
}

module.exports = function withNavBarContrastOff(config) {
  config = withAndroidStyles(config, (cfg) => {
    cfg.modResults = setNavBarContrast(cfg.modResults);
    return cfg;
  });
  return withDangerousMod(config, ['android', (cfg) => {
    const res = path.join(cfg.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res');
    [['values', true], ['values-night', false]].forEach(([dir, light]) => {
      fs.mkdirSync(path.join(res, dir), { recursive: true });
      fs.writeFileSync(path.join(res, dir, 'nav_bar_icons.xml'), navBarIconsXml(light));
    });
    return cfg;
  }]);
};
module.exports.setNavBarContrast = setNavBarContrast;
module.exports.navBarIconsXml = navBarIconsXml;
module.exports.LIGHT_ICONS_BOOL = LIGHT_ICONS_BOOL;
