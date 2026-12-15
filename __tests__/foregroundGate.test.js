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

// A minimal hook runtime: enough to run the REAL useForegroundOpen (App.js) with fake useState / useEffect,
// AppState, Platform and Linking. render() runs the hook; effects whose deps changed re-run (cleanup first);
// a setState re-renders after the effect that called it.
function renderHook(hook) {
  const slots = []; let idx = 0; let pending = false; let rendering = false; let value; let renders = 0; const effects = [];
  const useState = (init) => {
    const i = idx++;
    if (!(i in slots)) slots[i] = { v: typeof init === 'function' ? init() : init };
    const slot = slots[i];
    return [slot.v, (nv) => { const next = typeof nv === 'function' ? nv(slot.v) : nv; if (next !== slot.v) { slot.v = next; pending = true; if (!rendering) render(); } }];
  };
  const useEffect = (fn, deps) => {
    const i = idx++;
    const prev = slots[i];
    const same = prev && deps && prev.deps && deps.length === prev.deps.length && deps.every((x, k) => Object.is(x, prev.deps[k]));
    if (same) return;
    effects.push({ i, fn, deps });
  };
  function render() {
    rendering = true;
    try { return renderLoop(); } finally { rendering = false; }
  }
  function renderLoop() {
    for (let guard = 0; guard < 10; guard++) {
      idx = 0; pending = false; effects.length = 0; renders += 1;
      value = hook(useState, useEffect);
      for (const e of effects.splice(0)) {
        const prev = slots[e.i];
        if (prev && typeof prev.cleanup === 'function') prev.cleanup();
        slots[e.i] = { deps: e.deps, cleanup: e.fn() };
      }
      if (!pending) return value;
    }
    throw new Error('render loop');
  }
  render();
  return { get value() { return value; }, unmount() { for (const s of slots) if (s && typeof s.cleanup === 'function') { s.cleanup(); s.cleanup = null; } }, get renders() { return renders; } };
}

function fakeLinking() {
  const handlers = new Set();
  return { handlers, addEventListener: (ev, cb) => { assert.equal(ev, 'url'); handlers.add(cb); return { remove: () => handlers.delete(cb) }; }, emit: (url) => [...handlers].forEach((h) => h({ url })) };
}

function mountGate({ os, state }) {
  const app = fakeApp(state);
  const Linking = fakeLinking();
  // the hook closes over useState / useEffect by name: the runtime hands its own in
  const h = renderHook((useState, useEffect) => loadFn('App.js', 'function useForegroundOpen(', 'useForegroundOpen', {
    useState, useEffect, launchedInBackground: G.launchedInBackground, watchForeground: G.watchForeground, holdUrls: G.holdUrls,
    Platform: { OS: os }, AppState: app, Linking,
  })());
  return { app, Linking, h };
}

test('useForegroundOpen (the real hook): iOS launched in the background stays closed until the first active, then opens once and stops listening', () => {
  G.takeBufferedUrls();
  const { app, Linking, h } = mountGate({ os: 'ios', state: 'background' });
  assert.equal(h.value, false);
  app.emit('inactive'); app.emit('background');
  assert.equal(h.value, false);
  assert.equal(app.handlers.size, 1);
  app.emit('active');
  assert.equal(h.value, true);
  assert.equal(app.handlers.size, 0, 'the AppState listener is gone once open');
  assert.equal(Linking.handlers.size, 0, 'the gate stops listening to Linking once AppMain can');
  h.unmount();
});

test('useForegroundOpen: a normal foreground launch, inactive / unknown, and Android open at once and never subscribe', () => {
  for (const [os, state] of [['ios', 'active'], ['ios', 'inactive'], ['ios', 'unknown'], ['android', 'background']]) {
    const { app, Linking, h } = mountGate({ os, state });
    assert.equal(h.value, true, os + ' ' + state);
    assert.equal(app.handlers.size, 0);
    assert.equal(Linking.handlers.size, 0);
    h.unmount();
  }
});

test('deep link tapped while the gate is closed (iOS background launch) is kept and reaches AppMain after the first active', async () => {
  G.takeBufferedUrls();
  const { app, Linking, h } = mountGate({ os: 'ios', state: 'background' });
  assert.equal(Linking.handlers.size, 1, 'the gate listens to Linking while closed');
  Linking.emit('dosetrace://confirm-email?token_hash=abc&type=signup');
  Linking.emit('https://dosetrace.io/auth/reset?code=zzz');
  app.emit('active');
  assert.equal(h.value, true);
  // AppMain's mount: the launch URL is null (nothing in the launch options), the buffer has what was tapped
  const urls = await G.urlsToHandle(async () => null);
  assert.deepEqual(urls, ['dosetrace://confirm-email?token_hash=abc&type=signup', 'https://dosetrace.io/auth/reset?code=zzz']);
  assert.deepEqual(await G.urlsToHandle(async () => null), [], 'taken once');
  h.unmount();
});

test('urlsToHandle: the launch URL first, then what was buffered, the same link only once; a failing getInitialURL still hands over the buffer', async () => {
  G.takeBufferedUrls();
  const L = fakeLinking();
  const stop = G.holdUrls(L);
  L.emit('dosetrace://confirm-email?token_hash=a&type=recovery');
  L.emit('dosetrace://confirm-email?token_hash=b&type=recovery');
  stop();
  assert.equal(L.handlers.size, 0);
  L.emit('dosetrace://confirm-email?token_hash=c&type=recovery'); // after stop: not buffered
  assert.deepEqual(await G.urlsToHandle(async () => 'dosetrace://confirm-email?token_hash=a&type=recovery'), ['dosetrace://confirm-email?token_hash=a&type=recovery', 'dosetrace://confirm-email?token_hash=b&type=recovery']);
  G.holdUrls(L); L.emit('dosetrace://confirm-email?token_hash=d&type=recovery');
  assert.deepEqual(await G.urlsToHandle(async () => { throw new Error('x'); }), ['dosetrace://confirm-email?token_hash=d&type=recovery']);
  assert.deepEqual(await G.urlsToHandle(async () => ''), []);
  L.handlers.clear();
});

test('holdUrls: keeps only the latest few links and ignores empty events', () => {
  G.takeBufferedUrls();
  const L = fakeLinking();
  G.holdUrls(L);
  L.emit(''); L.emit(undefined);
  for (let i = 0; i < 9; i++) L.emit('dosetrace://x/' + i);
  const got = G.takeBufferedUrls();
  assert.equal(got.length, 5);
  assert.equal(got[4], 'dosetrace://x/8');
  L.handlers.clear();
});

test('AppMain reads the launch URL together with the buffered ones, once, for the auth links and the widget links', () => {
  const main = sliceBlock(read('App.js'), 'function AppMain(');
  assert.equal(main.match(/sharedUrlsToHandle\(\(\) => Linking\.getInitialURL\(\)\)/g).length, 2);
  assert.doesNotMatch(main, /[^d]urlsToHandle\(/, 'no reader of its own: it would empty the buffer for the other');
});

test('the auth handler and the widget handler BOTH receive the held links (one reading empties the buffer)', async () => {
  G.takeBufferedUrls(); G.resetSharedUrls();
  const L = fakeLinking();
  G.holdUrls(L);
  const reset = 'dosetrace://reset-password?token_hash=r&type=recovery';
  const widget = 'dosetrace://widget/conclude?pid=p&day=2026-12-15&ti=0&slot=1&o=x&s=y';
  L.emit(reset); L.emit(widget);
  const auth = []; const wid = [];
  // the two effects of AppMain, in the order they run
  const a = G.sharedUrlsToHandle(async () => null).then((urls) => urls.forEach((u) => auth.push(u)));
  const b = G.sharedUrlsToHandle(async () => null).then((urls) => urls.forEach((u) => wid.push(u)));
  await Promise.all([a, b]);
  assert.deepEqual(auth, [reset, widget]);
  assert.deepEqual(wid, [reset, widget], 'the widget handler still sees what the auth handler read');
  G.resetSharedUrls();
  L.handlers.clear();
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
