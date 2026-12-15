// The DoseTrace home-screen widget (iPhone WidgetKit extension). One Widget kind, four families (docs/specs/widget-plano.md).
// The App Group is the one the app already declares in app.json (ios.entitlements); the snapshot file lives there.
/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = (config) => ({
  type: 'widget',
  name: 'DoseTraceWidget',
  displayName: 'DoseTrace',
  bundleIdentifier: '.widget',
  deploymentTarget: '16.4',
  frameworks: ['SwiftUI', 'WidgetKit'],
  entitlements: {
    'com.apple.security.application-groups': config.ios.entitlements['com.apple.security.application-groups'],
  },
});
