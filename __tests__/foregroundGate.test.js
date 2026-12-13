'use strict';
// F1 (senior review of 84d92cc2): with remote-notification declared, iOS can launch the whole app in the
// background for the silent device_replaced push. App.js must NOT run its cold start then (token refresh,
// purchases, sync engine, auth listener): on iOS, launched in the background, it renders nothing and
// mounts the app at the first 'active'. Notification actions and the background tasks live at module scope
// (index.js imports), so they run without App mounting — proven below.
const test = require('node:test');
const assert = require('node:assert/strict');
const { read, loadFn, sliceBlock } = require('./helpers/extractFn');
const G = require('../lib/foregroundGate');

test('gate: only iOS launched in the background waits; inactive / unknown / active / Android never do', () => {
  assert.equal(G.launchedInBackground('ios', 'background'), true);
  for (const st of ['active', 'inactive', 'unknown', undefined, null]) assert.equal(G.launchedInBackground('ios', st), false, String(st));
  for (const st of ['background', 'active', 'inactive']) assert.equal(G.launchedInBackground('android', st), false, 'android ' + st);
});

function fakeApp(initial) {
  const handlers = new Set();
  const app = { currentState: initial, removed: 0, addEventListener: (ev, cb) => { assert.equal(ev, 'change'); handlers.add(cb); return { remove: () => { handlers.delete(cb); app.removed += 1; } }; }, emit: (st) => { app.currentState = st; [...handlers].forEach((h) => h(st)); }, handlers };
  return app;
}

test('gate: opens at the FIRST active change, once, and stops listening', () => {
  const app = fakeApp('background');
  let opened = 0;
  G.watchForeground({ getState: () => app.currentState, subscribe: (cb) => app.addEventListener('change', cb), onActive: () => { opened += 1; } });
  app.emit('inactive'); app.emit('background');
  assert.equal(opened, 0);
  app.emit('active'); app.emit('background'); app.emit('active');
  assert.equal(opened, 1);
  assert.equal(app.handlers.size, 0, 'listener removed after it opened');
});

test('gate: a state that became active between the first read and the subscription still opens', () => {
  const app = fakeApp('background');
  let opened = 0;
  G.watchForeground({ getState: () => app.currentState, subscribe: (cb) => { app.currentState = 'active'; return app.addEventListener('change', cb); }, onActive: () => { opened += 1; } });
  assert.equal(opened, 1);
  assert.equal(app.handlers.size, 0);
});

test('gate: the returned stop removes the listener and nothing opens afterwards', () => {
  const app = fakeApp('background');
  let opened = 0;
  const stop = G.watchForeground({ getState: () => app.currentState, subscribe: (cb) => app.addEventListener('change', cb), onActive: () => { opened += 1; } });
  stop();
  app.emit('active');
  assert.equal(opened, 0);
  assert.equal(app.removed, 1);
});

test('App.js: App is a thin gate that renders nothing until the gate opens; the whole mount (every effect) lives in AppMain', () => {
  const src = read('App.js');
  const gate = sliceBlock(src, 'export default function App(');
  assert.match(gate, /return null;/);
  assert.match(gate, /<AppMain \/>/);
  assert.doesNotMatch(gate, /supabase|initPurchases|startSyncEngine|checkAccountGone|onAuthStateChange|syncAllNotifications|registerPushToken/, 'no part of the cold start in the gate');
  const main = sliceBlock(src, 'function AppMain(');
  for (const piece of ['startSyncEngine()', 'onAuthStateChange(', 'checkAccountGone(', 'initPurchases', 'syncAllNotifications()', 'registerReminderRefresh()', 'startAutoRefresh()']) assert.ok(main.includes(piece), piece + ' still runs, now inside AppMain');
  assert.match(src, /import \{[^}]*launchedInBackground[^}]*watchForeground[^}]*\} from '\.\/lib\/foregroundGate'|import \{[^}]*watchForeground[^}]*launchedInBackground[^}]*\} from '\.\/lib\/foregroundGate'/);
  // the module scope of App.js has no cold-start call of its own
  const top = src.replace(sliceBlock(src, 'function AppMain('), '').replace(gate, '');
  assert.doesNotMatch(top, /^(startSyncEngine|initPurchases|checkAccountGone|initNotifications)\(/m, 'nothing at module scope');
});

test('index.js: the background-capable handlers are registered at module scope, before App is imported (they never wait for the gate)', () => {
  const idx = read('index.js');
  const app = idx.indexOf("import App from './App'");
  for (const piece of ["import './lib/notificationActions'", 'defineReminderRefreshTask()', 'registerHeadlessReminderRefresh()', 'defineReplacedWakeTask()', 'installBgSafeFetch()']) {
    assert.ok(idx.includes(piece), piece);
    assert.ok(idx.indexOf(piece) < app, piece + ' before App');
  }
});

test('notification actions: listener, launch drain and AppState drain are module-scope code, independent of App mounting', () => {
  const src = read('lib/notificationActions.js');
  const reg = src.slice(src.indexOf('// ── Module-scope registration'));
  assert.match(reg, /\nif \(N\) \{/, 'a top-level block');
  assert.match(reg, /addNotificationResponseReceivedListener\(\(resp\) => \{ handleNotificationResponse\(resp\); \}\)/);
  assert.match(reg, /\n  drainLast\(\);/, 'the launch response is drained at import time');
  assert.match(reg, /AppState\.addEventListener\('change'/);
  assert.doesNotMatch(src, /from '\.\.\/App'|from '\.\/App'|require\('\.\.\/App'\)/, 'never imports App');
  assert.doesNotMatch(read('App.js'), /from '\.\/lib\/notificationActions'/, 'App.js does not carry the handlers; it only navigates');
});

test('notification actions on iOS: every button that does work OPENS the app (foreground → the gate opens); the one that does not open it writes nothing', async () => {
  const cats = {};
  const N = { setNotificationCategoryAsync: async (id, actions) => { cats[id] = actions; } };
  const fn = loadFn('lib/notifications.js', 'export async function syncNotificationCategories(', 'syncNotificationCategories', { getNotifications: () => N, getT: async () => (k) => k, Platform: { OS: 'ios' } });
  await fn();
  assert.ok(Object.keys(cats).length >= 8);
  const background = [];
  for (const [id, actions] of Object.entries(cats)) for (const a of actions) if (!a.options.opensAppToForeground) background.push(a.identifier);
  assert.deepEqual([...new Set(background)], ['FOOD_MEAL_SKIP'], 'only "Skip this meal" runs without opening the app; it writes nothing (lib/notificationActions)');
  const acts = read('lib/notificationActions.js');
  assert.match(acts, /else if \(r\.action === 'FOOD_MEAL_SKIP'\) \{ \/\* nothing to write/);
});

test('the iOS app launched by a tapped action opens in the foreground: the response is read at mount too (App.js getLastNotificationResponseAsync)', () => {
  assert.match(sliceBlock(read('App.js'), 'function AppMain('), /getLastNotificationResponseAsync\(\)\.then\(\(last\) => \{ if \(last\) routeTap\(last\); \}\)/);
});
