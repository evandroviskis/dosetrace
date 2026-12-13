// Founder 2026-12-12 (panel bb409e6d, 2a1277e8 "A"): tapping the tab already chosen returns it to its
// start (closes the screens over it and any in-screen detail); at the start, a second tap scrolls the
// main list to the top. One small shared registry (lib/tabReset) between the glass bar and the screens.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

function load(file, fakes = {}) {
  const { code } = babel.transformSync(read(file), { presets: [], plugins: ['@babel/plugin-transform-modules-commonjs'], babelrc: false, configFile: false });
  const mod = { exports: {} };
  const req = (name) => {
    if (Object.prototype.hasOwnProperty.call(fakes, name)) return fakes[name];
    throw new Error(`unexpected import ${name}`);
  };
  new Function('module', 'exports', 'require', code)(mod, mod.exports, req);
  return mod.exports;
}

const TABS = ['Today', 'Protocols', 'Journey', 'Body', 'Settings'];
const routes = TABS.map((name) => ({ key: name, name }));

function world() {
  const reg = load('lib/tabReset.js');
  const bar = load('lib/mainBar.js', { './tabReset': reg });
  return { reg, bar };
}

test('registry: not at start -> goes to start (no scroll); at start -> scrolls to top; no screen registered -> nothing', () => {
  const { reg } = world();
  assert.equal(reg.resetTab('Body', { scroll: true }), 'none');
  const calls = [];
  let atStart = false;
  const off = reg.registerTabReset('Body', { isAtStart: () => atStart, toStart: () => { calls.push('start'); atStart = true; }, scrollTop: () => calls.push('top') });
  assert.equal(reg.resetTab('Body', { scroll: true }), 'start');
  assert.equal(reg.resetTab('Body', { scroll: true }), 'top');
  assert.deepEqual(calls, ['start', 'top']);
  assert.equal(reg.resetTab('Body', { scroll: false }), 'none', 'closing screens over the tab never scrolls');
  off();
  assert.equal(reg.resetTab('Body', { scroll: true }), 'none');
});

test('registry: a stale unsubscribe never removes a newer registration', () => {
  const { reg } = world();
  const a = { isAtStart: () => true, toStart() {}, scrollTop() {} };
  const b = { isAtStart: () => true, toStart() {}, scrollTop() {} };
  const offA = reg.registerTabReset('Today', a);
  reg.registerTabReset('Today', b);
  offA();
  assert.equal(reg.resetTab('Today', { scroll: true }), 'top');
});

test('bar: the chosen tab tapped again resets it (detail first, then scroll to top); another tab only switches', () => {
  const { reg, bar } = world();
  const calls = [];
  let atStart = false;
  reg.registerTabReset('Protocols', { isAtStart: () => atStart, toStart: () => { calls.push('start'); atStart = true; }, scrollTop: () => calls.push('top') });
  const nav = { popTo: (...a) => calls.push(['popTo', ...a]), navigate: (...a) => calls.push(['navigate', ...a]) };
  const b = { index: 1, routes, overTabs: false };
  bar.mainBarPress(nav, b, 'Protocols');
  bar.mainBarPress(nav, b, 'Protocols');
  bar.mainBarPress(nav, b, 'Body');
  assert.deepEqual(calls, ['start', 'top', ['navigate', 'MainTabs', { screen: 'Body' }]]);
});

test('bar: over the tabs, the chosen tab pops the screens AND returns to its start (no scroll); another tab keeps its own state', () => {
  const { reg, bar } = world();
  const calls = [];
  reg.registerTabReset('Protocols', { isAtStart: () => false, toStart: () => calls.push('start'), scrollTop: () => calls.push('top') });
  reg.registerTabReset('Body', { isAtStart: () => false, toStart: () => calls.push('bodystart'), scrollTop: () => calls.push('bodytop') });
  const nav = { popTo: (...a) => calls.push(['popTo', ...a]), navigate: () => {} };
  bar.mainBarPress(nav, { index: 1, routes, overTabs: true }, 'Protocols');
  bar.mainBarPress(nav, { index: 1, routes, overTabs: true }, 'Body');
  assert.deepEqual(calls, [['popTo', 'MainTabs', { screen: 'Protocols' }], 'start', ['popTo', 'MainTabs', { screen: 'Body' }]]);
});

test('bar: locked still does nothing, reset included', () => {
  const { reg, bar } = world();
  const calls = [];
  reg.registerTabReset('Today', { isAtStart: () => false, toStart: () => calls.push('start'), scrollTop: () => calls.push('top') });
  bar.mainBarPress({ popTo() { calls.push('pop'); }, navigate() {} }, { index: 0, routes, overTabs: false, locked: true }, 'Today');
  assert.deepEqual(calls, []);
});

test('wiring: all five tabs register through the one hook; Protocols and Body return from their detail with the screen\'s own back; the others only scroll', () => {
  for (const [tab, f] of [['Today', 'TodayScreen'], ['Protocols', 'ProtocolsScreen'], ['Journey', 'JourneyScreen'], ['Body', 'BodyScreen'], ['Settings', 'SettingsScreen']]) {
    const src = read(`screens/${f}.js`);
    assert.match(src, new RegExp(`useTabReset\\('${tab}'`), `${tab} registers`);
  }
  const prot = read('screens/ProtocolsScreen.js');
  assert.match(prot, /useTabReset\('Protocols', \{\s*isAtStart: \(\) => view === 'heroes'/);
  assert.match(prot, /toStart: \(\) => \{[^}]*closeProtocol\(\)[^}]*setInsPage\(false\)[^}]*setShowList\(false\)/);
  const body = read('screens/BodyScreen.js');
  assert.match(body, /useTabReset\('Body', \{\s*isAtStart: \(\) => \(book \? !explicit : section === null\)/);
  assert.match(body, /toStart: \(\) => \{[^}]*setDetail\(null\)[^}]*setSection\(null\)[^}]*fetchReports\(\)/);
  const hook = read('lib/useTabReset.js');
  assert.match(hook, /registerTabReset\(tab,/);
});
