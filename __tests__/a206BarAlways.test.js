// A-206 (founder 2026-10-31, docs/specs/a206-glass-tab-bar.md), changed by the founder 2026-11-01 on
// build 82: the iPhone uses the same glass bar as Android ("Igual ao Android"), and the bar is never
// hidden, on either platform ("não deixa a barra oculta em momento algum, tanto no Android quanto no
// iPhone"). One bar under every screen of the main stack: the tabs and the screens opened from them.
// Android's capsule keeps the real blur when expo-blur's native view is in the binary.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const exists = (f) => fs.existsSync(path.join(ROOT, f));

// Loads an ES module source under node with its imports replaced by the given fakes.
function load(file, fakes) {
  const { code } = babel.transformSync(read(file), { presets: [], plugins: ['@babel/plugin-transform-modules-commonjs'], babelrc: false, configFile: false });
  const mod = { exports: {} };
  const req = (name) => {
    if (Object.prototype.hasOwnProperty.call(fakes, name)) return fakes[name];
    throw new Error(`unexpected import ${name}`);
  };
  new Function('module', 'exports', 'require', code)(mod, mod.exports, req);
  return mod.exports;
}

const nativeViews = () => load('lib/nativeViews.js', {
  'react-native': { Platform: { OS: 'ios' } },
  './nativeModule': { hasNativeModule: () => false },
});
const TABS = ['Today', 'Protocols', 'Journey', 'Body', 'Settings'];

test('iPhone = the same glass bar as Android: no Apple tab bar, no minimize, no native tab pieces left', () => {
  const app = read('App.js');
  assert.match(app, /const Tab = createBottomTabNavigator\(\);/);
  assert.doesNotMatch(app, /loadNativeTabs|NATIVE_TABS|minimizeBehavior|TAB_ICONS|tabNavProps/);
  assert.match(app, /const GLASS_TAB_BAR = \(props\) => <GlassTabBar \{\.\.\.props\} \/>;/, 'not Android-only any more');
  assert.ok(!exists('components/NativeTabs.js') && !exists('lib/tabIcons.js') && !exists('assets/tab-icons'), 'rebuild = replace');
  assert.doesNotMatch(read('lib/nativeViews.js'), /hasNativeTabs|loadNativeTabs|bottom-tabs/);
  assert.doesNotMatch(read('lib/tabBarStyle.js'), /TAB_SCROLL_PROPS|isTabBarHidden|export function tabBarStyle/);
  for (const f of ['screens/TodayScreen.js', 'screens/ProtocolsScreen.js', 'screens/JourneyScreen.js', 'screens/BodyScreen.js', 'screens/SettingsScreen.js']) {
    assert.doesNotMatch(read(f), /TAB_SCROLL_PROPS/, f);
  }
});

test('never hidden: MainStack draws ONE bar under every screen (tabs and the screens opened from them); the tab navigator draws none', () => {
  const app = read('App.js');
  const main = app.slice(app.indexOf('function MainTabs('), app.indexOf('\n}\n', app.indexOf('function MainTabs(')));
  assert.match(main, /tabBar=\{NO_TAB_BAR\}/);
  const stack = app.slice(app.indexOf('function MainStack('), app.indexOf('\n}\n', app.indexOf('function MainStack(')));
  assert.match(stack, /layout=\{\(props\) => <MainStackLayout \{\.\.\.props\} \/>\}/);
  for (const r of ['Log', 'SerumCurve', 'Progress', 'FAQ', 'TeamMessages', 'ReminderCheck', 'Paywall', 'FoodChat']) {
    assert.match(stack, new RegExp('<Stack.Screen name="' + r + '"'), r + ' opens under the bar');
  }
  const layout = app.slice(app.indexOf('function MainStackLayout('), app.indexOf('\n}\n', app.indexOf('function MainStackLayout(')));
  assert.match(layout, /<View style=\{\{ flex: 1 \}\}>\{children\}<\/View>\s*<MainBar stackState=\{state\} navigation=\{navigation\} descriptors=\{descriptors\} \/>/, 'the bar sits outside the cards: it never slides with a screen');
  // Nothing hides it: no display none in the bar, no screen sets it.
  assert.doesNotMatch(read('components/GlassTabBar.js'), /display === 'none'|return null/);
  assert.doesNotMatch(read('screens/ProtocolsScreen.js'), /setOptions\(\{ tabBarStyle|display: 'none' \}/);
});

test('the chosen tab is the tab under the stack; a screen over the tabs is noted', () => {
  const M = load('lib/mainBar.js', { './tabReset': load('lib/tabReset.js') });
  const st = (top, tabIndex, extra) => ({ index: top, routes: [{ name: 'MainTabs', state: tabIndex == null ? undefined : { index: tabIndex, routes: TABS.map((name) => ({ name })) } }, ...(extra || [])] });
  assert.deepEqual(M.mainBarState(st(0, 2), TABS).index, 2);
  assert.equal(M.mainBarState(st(0, 2), TABS).overTabs, false);
  const curve = M.mainBarState(st(1, 2, [{ name: 'SerumCurve' }]), TABS);
  assert.equal(curve.index, 2, 'Dose accumulation opened from Journey: Journey stays chosen');
  assert.equal(curve.overTabs, true);
  assert.equal(M.mainBarState(st(0, null), TABS).index, 0, 'before the tab navigator reports: Today');
  assert.equal(M.mainBarState({ index: 0, routes: [{ name: 'MainTabs', params: { screen: 'Body' } }] }, TABS).index, 3, 'the tab asked for');
  assert.equal(M.mainBarState(undefined, TABS).index, 0);
  assert.deepEqual(M.mainBarState(st(0, 1), TABS).routes.map((r) => r.name), TABS);
});

test('a tap on any tab closes the screens over the tabs and shows that tab; on the tabs it switches tab', () => {
  const M = load('lib/mainBar.js', { './tabReset': load('lib/tabReset.js') });
  const calls = [];
  const nav = { popTo: (...a) => calls.push(['popTo', ...a]), navigate: (...a) => calls.push(['navigate', ...a]) };
  const routes = TABS.map((name) => ({ key: name, name }));
  M.mainBarPress(nav, { index: 2, routes, overTabs: true }, 'Journey');
  M.mainBarPress(nav, { index: 2, routes, overTabs: true }, 'Today');
  M.mainBarPress(nav, { index: 2, routes, overTabs: false }, 'Body');
  M.mainBarPress(nav, { index: 2, routes, overTabs: false }, 'Journey');
  assert.deepEqual(calls, [
    ['popTo', 'MainTabs', { screen: 'Journey' }],
    ['popTo', 'MainTabs', { screen: 'Today' }],
    ['navigate', 'MainTabs', { screen: 'Body' }],
  ]);
});

test('GB-4: the opening skeleton (BootTabs) draws the same glass bar with the same tab options', () => {
  const app = read('App.js');
  const boot = app.slice(app.indexOf('function BootTabs('), app.indexOf('\n}\n', app.indexOf('function BootTabs(')));
  assert.match(boot, /screenOptions=\{TAB_SCREEN_OPTIONS\} tabBar=\{GLASS_TAB_BAR\}/);
  assert.match(boot, /options=\{\{ \.\.\.tabOptions\(tab\), preventsDefault: true \}\}/);
  const bar = app.slice(app.indexOf('function MainBar('), app.indexOf('\n}\n', app.indexOf('function MainBar(')));
  assert.match(bar, /descriptors\[tab\.name\] = \{ options: tabOptions\(tab\) \}/);
  assert.match(bar, /<GlassTabBar state=\{bar\} descriptors=\{descriptors\} navigation=\{barNav\} insets=\{insets\} \/>/);
});

test('fallback: Android blurs only when expo-blur\'s native module (ExpoBlur since SDK 55) is in the binary; any error means no', () => {
  const N = nativeViews();
  assert.equal(N.hasNativeBlur({ os: 'android', hasModule: (n) => n === 'ExpoBlur' }), true);
  assert.equal(N.hasNativeBlur({ os: 'android', hasModule: (n) => n === 'ExpoBlurView' }), false, 'the SDK 54 name is gone');
  assert.equal(N.hasNativeBlur({ os: 'android', hasModule: () => false }), false, 'today\'s dev client: no native module');
  assert.equal(N.hasNativeBlur({ os: 'android', hasModule: () => { throw new Error('boom'); } }), false, 'never a crash');
  assert.equal(N.hasNativeBlur({ os: 'ios', hasModule: () => true }), false, 'the iPhone paints the glass fill, like Android\'s look');
  // The packages are required only after the check, so a binary without them never loads their views.
  const src = read('lib/nativeViews.js');
  assert.match(src, /if \(!hasNativeBlur\(\)\) return null;[\s\S]*?require\('expo-blur'\)/);
  assert.doesNotMatch(src, /^import .*(expo-blur|react-native-bottom-tabs|@bottom-tabs)/m, 'no top-level import of a native view package');
});

test('Android blur (option A): a BlurView behind the capsule with the glass tint on top; without the native view, today\'s bar exactly', () => {
  const bar = read('components/GlassTabBar.js');
  assert.match(bar, /const BlurView = loadBlurView\(\);/);
  // SDK 55: experimentalBlurMethod became blurMethod, and Android blurs only a BlurTargetView it is
  // given (without one it falls back to no blur). The target is the bar's own ground, a sibling under
  // the capsule (the target may not contain the BlurView that blurs it).
  assert.match(bar, /const BlurTargetView = loadBlurTargetView\(\);/);
  assert.match(bar, /blurMethod="dimezisBlurView"/);
  assert.doesNotMatch(bar, /experimentalBlurMethod/);
  assert.match(bar, /blurTarget=\{blurTarget\}/);
  assert.match(bar, /<BlurTargetView ref=\{blurTarget\} pointerEvents="none" style=\{\[StyleSheet\.absoluteFill, \{ backgroundColor: c\.ground \}\]\} \/>/);
  assert.match(bar, /intensity=\{isDark \? BLUR\.dark : BLUR\.light\}/);
  assert.match(bar, /tint=\{isDark \? 'dark' : 'light'\}/);
  // The glass* tokens stay the tint layer over the blur.
  assert.match(bar, /<View style=\{\[StyleSheet\.absoluteFill, \{ backgroundColor: c\.glassFill \}\]\} \/>/);
  // Fallback: no BlurView → the capsule paints glassFill itself, as before.
  assert.match(bar, /backgroundColor: BlurView \? c\.ground : c\.glassFill/);
  assert.match(bar, /\{BlurView \? \(/);
  // Still in the layout (GB-3) and colours from the theme only (GB-6).
  assert.match(bar, /glassBarRoom\(insets\.bottom\)/);
  assert.doesNotMatch(bar, /#[0-9a-fA-F]{3,8}\b|'white'|'black'|rgba\(/);
});

// Expo SDK 58 upgrade (2026-11-28): the native tab packages had stayed in the binary only "until the
// next native build" (c488bdf7, 2026-11-01); the iPhone uses the glass bar since. react-native-bottom-tabs
// 1.4.0 no longer compiles with React Native 0.88 (RCTConversions.h), and the SDK upgrade is a native
// build anyway, so they go (rebuild = replace), with the react-native.config.js entry that kept them
// off Android.
test('config: no native tab package left; no plugin needed for the blur', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.dependencies['react-native-bottom-tabs'], undefined);
  assert.equal(pkg.dependencies['@bottom-tabs/react-navigation'], undefined);
  assert.ok(!exists('react-native.config.js'), 'nothing left to keep off Android');
  assert.match(pkg.dependencies['expo-blur'], /^~5[5-8]\.0\./, 'the SDK version');
  const app = JSON.parse(read('app.json'));
  const plugins = app.expo.plugins.map((p) => (Array.isArray(p) ? p[0] : p));
  assert.ok(!plugins.includes('react-native-bottom-tabs'), 'Android AppTheme stays as it is');
  assert.ok(!plugins.includes('expo-blur'), 'expo-blur has no config plugin');
  // The iOS pod (SwiftUIIntrospect, Swift) builds with the static frameworks already in use, iOS 16 ≥ its 14.
  const bp = app.expo.plugins.find((p) => Array.isArray(p) && p[0] === 'expo-build-properties')[1];
  assert.equal(bp.ios.useFrameworks, 'static');
  assert.ok(parseFloat(bp.ios.deploymentTarget) >= 16.4, "Expo SDK 56+ supports iOS 16.4 and later");
});

// Senior review 2026-11-01 (B1): a notification tap navigates to MainTabs while a screen is open over
// the tabs; the stack may then hold two MainTabs. The bar reads the MainTabs nearest the top.
test('B1: with two MainTabs in the stack the bar follows the upper one; a screen over it still counts', () => {
  const M = load('lib/mainBar.js', { './tabReset': load('lib/tabReset.js') });
  const tabs = (i) => ({ index: i, routes: TABS.map((name) => ({ name })) });
  const two = { index: 2, routes: [{ key: 'a', name: 'MainTabs', state: tabs(2) }, { key: 'b', name: 'SerumCurve' }, { key: 'c', name: 'MainTabs', state: tabs(0) }] };
  const b = M.mainBarState(two, TABS);
  assert.equal(b.index, 0, 'Today, the tab on screen');
  assert.equal(b.overTabs, false);
  const over = { ...two, index: 3, routes: [...two.routes, { key: 'd', name: 'Log' }] };
  assert.equal(M.mainBarState(over, TABS).index, 0);
  assert.equal(M.mainBarState(over, TABS).overTabs, true);
  // Notification and pending taps go back to the MainTabs already in the stack (no second copy).
  const app = read('App.js');
  assert.match(app, /nav\.navigate\('Main', \{ screen: target\.screen, params: target\.params, pop: true \}\);/);
  // The Fold's unfold move reads the tab under the stack the same way.
  const bp = read('components/BookPanes.js');
  assert.doesNotMatch(bp, /routes\.find\(\(r\) => r\.name === 'MainTabs'\)/);
});

// Senior review 2026-11-01 (B2): Premium during a purchase and the food chat while a message is sent
// turn their swipe-back off (gestureEnabled false) — the bar must not take the person away either.
test('B2: a tab tap does nothing while the screen on top holds the person (gestureEnabled false)', () => {
  const M = load('lib/mainBar.js', { './tabReset': load('lib/tabReset.js') });
  const st = { index: 1, routes: [{ key: 'a', name: 'MainTabs', state: { index: 2, routes: TABS.map((name) => ({ name })) } }, { key: 'f', name: 'FoodChat' }] };
  assert.equal(M.mainBarState(st, TABS, { f: { options: { gestureEnabled: false } } }).locked, true);
  assert.equal(M.mainBarState(st, TABS, { f: { options: { gestureEnabled: true } } }).locked, false);
  assert.equal(M.mainBarState(st, TABS).locked, false);
  const calls = [];
  const nav = { popTo: (...a) => calls.push(a), navigate: (...a) => calls.push(a) };
  M.mainBarPress(nav, M.mainBarState(st, TABS, { f: { options: { gestureEnabled: false } } }), 'Today');
  assert.deepEqual(calls, []);
  const app = read('App.js');
  assert.match(app, /function MainStackLayout\(\{ state, navigation, descriptors, children \}\)/);
  assert.match(app, /<MainBar stackState=\{state\} navigation=\{navigation\} descriptors=\{descriptors\} \/>/);
});

// Senior review 2026-11-01 (B3): the screens opened from a tab now end above the bar, which already
// clears the home indicator / system bar — a bottom safe-area edge on them added that inset again.
test('B3: the screens opened over the tabs take no bottom safe-area edge', () => {
  for (const f of ['screens/LogScreen.js', 'screens/SerumCurveScreen.js', 'screens/PaywallScreen.js', 'screens/FAQScreen.js', 'screens/TeamMessagesScreen.js', 'screens/ReminderCheckScreen.js', 'screens/FoodChatScreen.js', 'screens/ProgressScreen.js']) {
    const src = read(f);
    const views = src.match(/<SafeAreaView [^>]*>/g) || [];
    assert.ok(views.length > 0, f);
    for (const v of views) {
      assert.match(v, /edges=/, `${f}: ${v}`);
      assert.doesNotMatch(v, /'bottom'/, `${f}: ${v}`);
    }
    assert.doesNotMatch(src, /const edges = [^\n]*'bottom'/, f);
  }
});
