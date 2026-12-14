// Config plugin: Android navigation-bar contrast scrim off (3-button navigation).
//
// React Native's Modal with navigationBarTranslucent (components/PresenceModal) calls Window.enableEdgeToEdge on its dialog
// window, which sets isNavigationBarContrastEnforced from the theme attribute android:enforceNavigationBarContrast. The Expo
// template sets it to true on AppTheme, so under 3-button navigation Android paints its translucent contrast scrim over the
// nav-bar zone of every sheet (33,35,42 in dark instead of the sheet's own 40,43,48). false lets the sheet colour show.
// CNG-correct: no checked-in styles.xml; this runs at prebuild and needs a native build (not an EAS Update).

const { withAndroidStyles } = require('@expo/config-plugins');

const NAME = 'android:enforceNavigationBarContrast';

function setNavBarContrast(styles) {
  const app = (styles.resources.style || []).find((s) => s.$ && s.$.name === 'AppTheme');
  if (!app) return styles;
  app.item = (app.item || []).filter((i) => !(i.$ && i.$.name === NAME));
  app.item.push({ $: { name: NAME, 'tools:targetApi': '29' }, _: 'false' });
  return styles;
}

module.exports = function withNavBarContrastOff(config) {
  return withAndroidStyles(config, (cfg) => {
    cfg.modResults = setNavBarContrast(cfg.modResults);
    return cfg;
  });
};
module.exports.setNavBarContrast = setNavBarContrast;
