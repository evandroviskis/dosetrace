'use strict';
// D-1 (device pass 2026-12-03 on the Android emulator dt1, docs/review/full-pass.md L-39; evidence
// docs/evidence/full-pass-1.3.2/L39-DEFECT-signout-here-stays-signed-in.png): signed out, a confirm-email link
// for an account active on ANOTHER phone (A-119) → screen 4 "Use your account on this phone?" → "Sair deste
// celular". Seen: no sign-out — "E-mail confirmado… você já entrou" over an empty Today, the account in
// Settings, nothing syncing; on a second try screen 4 did not show at all until a cold start.
//
// Required (founder rule A-119 / Gate B): "Sair deste celular" always ends signed out on the welcome screen,
// whatever signed in; "E-mail confirmado" never over a session the device check refused or signed out; screen 4
// shows on the first try.
//
// This runs the REAL App.js code — the root sheet choice of ThemedRoot (deviceSheet, linkSheet, the config and
// onClose of the root DTSheet), the App props of the device sheets, handleUrl, the sign-in work (onSignedIn) and
// the onAuthStateChange callback — cut out with @babel/parser and evaluated over fakes, with a model of DTSheet
// (screens/components/ProtocolParts.js: a button queues its action, calls onClose, and the action runs only once
// the config turned null).
const test = require('node:test');
const assert = require('node:assert/strict');
const { parse } = require('@babel/parser');
const { read } = require('./helpers/extractFn');
const { runSignOut } = require('../lib/settingsSignOut');
const { confirmLinkSignIn } = require('../lib/confirmLinkSignIn');
const { signInDeviceStep } = require('../lib/signInDevice');
const { rootSheetConfig, deviceSheetClose, createConfirmNotice, forcedSignOutCeiling, FORCED_SIGNOUT_CEILING_MS } = require('../lib/rootSheet');

const SRC = read('App.js');
const AST = parse(SRC, { sourceType: 'module', plugins: ['jsx'] });
const code = (n) => SRC.slice(n.start, n.end);

function walk(node, fn) {
  if (!node || typeof node.type !== 'string') return;
  fn(node);
  for (const k of Object.keys(node)) {
    if (k === 'loc' || k === 'start' || k === 'end' || k === 'leadingComments' || k === 'trailingComments') continue;
    const v = node[k];
    if (Array.isArray(v)) v.forEach((c) => c && typeof c.type === 'string' && walk(c, fn));
    else if (v && typeof v.type === 'string') walk(v, fn);
  }
}
function fnDecl(name) {
  let found = null;
  walk(AST, (n) => { if (!found && n.type === 'FunctionDeclaration' && n.id && n.id.name === name) found = n; });
  assert.ok(found, `function ${name} in App.js`);
  return found;
}
// const <name> = <init> declared directly or nested inside `within`.
function declInit(within, name) {
  let found = null;
  walk(within, (n) => { if (!found && n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && n.id.name === name) found = n.init; });
  return found;
}
function jsxAttr(within, element, attr) {
  let found = null;
  walk(within, (n) => {
    if (found || n.type !== 'JSXOpeningElement' || n.name.name !== element) return;
    const a = n.attributes.find((x) => x.type === 'JSXAttribute' && x.name.name === attr);
    if (a) found = a.value.expression;
  });
  return found;
}

const THEMED = fnDecl('ThemedRoot');
const APPFN = fnDecl('AppMain'); // App is the iOS background-launch gate (lib/foregroundGate); the screen logic lives in AppMain
// App's own arrow-function consts, by name (direct children of the App body).
const APP_ARROWS = new Map();
for (const st of APPFN.body.body) {
  if (st.type !== 'VariableDeclaration') continue;
  for (const d of st.declarations) if (d.id.type === 'Identifier' && d.init && d.init.type === 'ArrowFunctionExpression') APP_ARROWS.set(d.id.name, d.init);
}
// The root DTSheet: the one whose config names deviceSheet (or the root sheet built from it).
function rootDTSheet() {
  let el = null;
  walk(THEMED, (n) => {
    if (el || n.type !== 'JSXOpeningElement' || n.name.name !== 'DTSheet') return;
    const cfg = n.attributes.find((x) => x.type === 'JSXAttribute' && x.name.name === 'config');
    if (cfg && /deviceSheet|rootSheet/.test(code(cfg.value.expression)) && !/accountSheet|obSheet/.test(code(cfg.value.expression))) el = n;
  });
  assert.ok(el, 'the root DTSheet');
  const get = (a) => code(el.attributes.find((x) => x.type === 'JSXAttribute' && x.name.name === a).value.expression);
  return { config: get('config'), onClose: get('onClose') };
}
let listenerSrc = null;
walk(APPFN, (n) => {
  if (!listenerSrc && n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && n.callee.property.name === 'onAuthStateChange') listenerSrc = code(n.arguments[0]);
});

// Evaluates App.js source in one flat scope: the state, its setters (setX writes x), the fakes; anything
// else is a harmless async no-op.
function evaluate(scope, src) {
  // eslint-disable-next-line no-new-func
  return new Function('S', `with (S) { return (${src}); }`)(scope);
}
function makeWorld(opts = {}) {
  const state = {
    session: null, device: {}, deviceHeld: false, switchSignOut: null, justConfirmed: false, switchAsk: null,
    linkResult: null, linkFailed: false, recovery: null, accountHeld: false, gateUser: null,
  };
  const timers = [];
  const log = [];
  const world = { state, log, timers };
  const fakes = {
    t: (k) => k, language: 'pt', timeFormat: '24h',
    gated: () => false,
    verdictSheet: (o) => ({ id: 'verdict', locked: true, buttons: [{ label: 'continue', onPress: o.onContinue }] }),
    askSheet: (o) => ({ id: 'ask', locked: true, buttons: [{ label: 'useHere', onPress: o.onUseHere }, { label: 'signOut', onPress: o.onSignOut }] }),
    signOutSheet: (o) => ({ id: 'signout', buttons: [{ label: 'stay', onPress: o.onStay }, { label: 'anyway', onPress: o.onAnyway }], onDismiss: o.onStay }),
    noticeSheet: (o) => ({ id: 'notice', buttons: [{ label: 'ok', onPress: o.onOk }], onDismiss: o.onOk }),
    errorSheet: () => ({ id: 'error', buttons: [{ label: 'ok' }] }),
    expiredSheet: { id: 'expired', buttons: [{ label: 'ok' }] },
    rootSheetConfig, deviceSheetClose, forcedSignOutCeiling, FORCED_SIGNOUT_CEILING_MS,
    runSignOut, signInDeviceStep,
    switchGuard: { current: { run: (f) => Promise.resolve().then(f) } },
    confirmNotice: { current: createConfirmNotice() },
    reloadDevice: () => {},
    readDeviceState: async () => state.device,
    releaseAfterReload: ({ setHeld }) => setHeld(false),
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
    // The sign-out: auth-js fires SIGNED_OUT; the intended wipe forgets the device state (A-119 clearOnSignOut).
    signOutIntended: async ({ force = false } = {}) => {
      log.push(force ? 'signOut:force' : 'signOut');
      if (opts.blockFirst && !force) return { blocked: true, offline: false, summary: null, lastBackup: null };
      // Gate B (0897a895): forceSync / removePushToken never answer; world.finishForce() lets it end late.
      if (force && opts.forceHangs) await new Promise((r) => { world.finishForce = r; });
      world.listener('SIGNED_OUT', null);
      state.device = {};
      return { blocked: false };
    },
    onSignedOutNow: () => true,
    takeAccountGone: () => false,
    consumeExplicitSignIn: () => false,
    guardSignedIn: async () => 'continue',
    isLocalDBEmpty: () => true,
    // The A-119 check of a SIGNED_IN that is not the person's own sign-in (OD-14): screen 4 when another
    // device holds the account.
    deviceGate: async () => {
      const dev = world.activeElsewhere ? { go: false, reason: 'ask' } : { go: true, outcome: 'normal' };
      if (world.activeElsewhere) state.device = { ask: { userId: state.session.user.id } };
      return dev;
    },
    deviceFlow: () => ({ useHere: async () => ({ go: true }), dismissNotice: async () => {}, refreshVerdict: async () => {} }),
    // handleUrl
    authLinkKind: () => 'confirm', linkKey: (u) => u, isTransientLinkError: () => false, cancelled: false,
    seenLinks: { current: new Set() },
    AsyncStorage: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
    currentSession: async () => state.session,
    readSession: async () => ({ session: state.session, error: null }),
    confirmLinkSignIn, // the real one (lib/confirmLinkSignIn)
    exchangeAuthCodeFromUrl: async () => {
      if (opts.linkFails) return { ok: false, error: { message: 'expired' } };
      world.listener('SIGNED_IN', { user: { id: 'u1', email: 'qa@example.test' } });
      return { ok: true };
    },
  };
  const noop = () => Promise.resolve(undefined);
  const S = new Proxy({}, {
    has: () => true,
    get: (_t, k) => {
      if (k === Symbol.unscopables) return undefined;
      if (k in state) return state[k];
      if (k in fakes) return fakes[k];
      if (k in world.app) return world.app[k];
      // Any other arrow function App declares (e.g. its small helpers) runs as written, in this scope.
      if (typeof k === 'string' && APP_ARROWS.has(k)) { world.app[k] = evaluate(S, code(APP_ARROWS.get(k))); return world.app[k]; }
      if (typeof k === 'string' && /^set[A-Z]/.test(k)) {
        const key = k[3].toLowerCase() + k.slice(4);
        return (v) => { state[key] = typeof v === 'function' ? v(state[key]) : v; };
      }
      if (k in globalThis) return globalThis[k];
      return noop;
    },
    set: (_t, k, v) => { state[k] = v; return true; },
  });
  world.app = {};
  // App's own functions and the props it gives ThemedRoot.
  world.app.onSignedIn = evaluate(S, code(declInit(APPFN, 'onSignedIn')));
  world.app.continueSignedIn = evaluate(S, code(declInit(APPFN, 'continueSignedIn')));
  world.app.handleUrl = evaluate(S, code(declInit(APPFN, 'handleUrl')));
  for (const p of ['onDeviceSheetClose', 'onSwitchSignOutClose', 'onAskSignOut', 'onUseHere', 'onNoticeSeen', 'onConfirmedShown', 'onLinkFailedShown', 'onSwitchClose', 'onSwitchCancel', 'onVerdictContinue']) {
    const e = jsxAttr(APPFN, 'ThemedRoot', p);
    if (e) world.app[p] = evaluate(S, code(e));
  }
  world.listener = evaluate(S, listenerSrc);
  // ThemedRoot's render of the root sheet, in source order.
  const names = ['onMain', 'dev', 'deviceSheet', 'closeDeviceSheet', 'linkSheet', 'closeLinkSheet', 'rootSheet'];
  const root = rootDTSheet();
  world.render = () => {
    const local = {};
    const R = new Proxy({}, { has: () => true, get: (_t, k) => (k in local ? local[k] : S[k]) });
    for (const n of names) { const init = declInit(THEMED, n); if (init) local[n] = evaluate(R, code(init)); }
    return { config: evaluate(R, root.config), onClose: evaluate(R, root.onClose) };
  };
  world.flush = async () => {
    for (let round = 0; round < 50; round++) {
      for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
      if (!timers.length) break;
      const fn = timers.shift();
      await fn();
    }
  };
  // DTSheet: the button queues its action and closes; the action runs once the config is null (Android: at
  // once). A config still up keeps the action queued (lost when another button replaces it).
  let pending = null;
  world.press = async (label) => {
    const { config, onClose } = world.render();
    assert.ok(config, `a sheet is up to press "${label}"`);
    const b = config.buttons.find((x) => x.label === label);
    assert.ok(b, `"${label}" on sheet ${config.id || config.title}`);
    pending = b.onPress || null;
    onClose();
    await world.flush();
    if (!world.render().config && pending) { const fn = pending; pending = null; await fn(); }
    await world.flush();
    return { stuck: !!pending };
  };
  world.sheet = () => { const c = world.render().config; return c ? (c.id || c.title) : null; };
  return world;
}

const LINK = 'dosetrace://confirm-email#access_token=x&refresh_token=y&type=magiclink';

test('D-1: confirm link, account active on another phone → screen 4, never "E-mail confirmado" over it', async () => {
  const w = makeWorld();
  w.activeElsewhere = true;
  await w.app.handleUrl(LINK);
  await w.flush();
  assert.ok(w.state.session, 'signed in by the link');
  assert.equal(w.sheet(), 'ask', 'screen 4 shows on the first try');
  assert.equal(w.state.justConfirmed, false, 'the refused session is never told "E-mail confirmado"');
});

test('D-1: "Sair deste celular" on screen 4 after a confirm link signs out → the welcome screen, no sheet left', async () => {
  const w = makeWorld();
  w.activeElsewhere = true;
  await w.app.handleUrl(LINK);
  await w.flush();
  const r = await w.press('signOut');
  assert.equal(r.stuck, false, 'the sign-out action ran (it was swallowed by "E-mail confirmado")');
  assert.deepEqual(w.log, ['signOut']);
  assert.equal(w.state.session, null, 'signed out (the navigator shows the welcome / sign-in screen)');
  assert.equal(w.sheet(), null, 'no "E-mail confirmado" over the welcome screen');
  assert.equal(w.state.deviceHeld, false, 'nothing held: the next sign-in shows screen 4 again');
  // Second try (the defect: no screen 4 until a cold start).
  w.listener('SIGNED_IN', { user: { id: 'u1', email: 'qa@example.test' } });
  await w.flush();
  assert.equal(w.sheet(), 'ask', 'screen 4 shows again on the next sign-in');
});

test('D-1: the old order (E-mail confirmado already set) still signs out from screen 4', async () => {
  const w = makeWorld();
  w.state.session = { user: { id: 'u1' } };
  w.state.device = { ask: { userId: 'u1' } };
  w.state.justConfirmed = true; // set before the device check answered (the old handleUrl did)
  assert.equal(w.sheet(), 'ask');
  const r = await w.press('signOut');
  assert.equal(r.stuck, false);
  assert.equal(w.state.session, null);
  assert.equal(w.sheet(), null, 'the confirmation of a session that signed out is gone');
  assert.equal(w.state.justConfirmed, false);
});

test('D-1: screen 4 → something unsent → "Sign out anyway" signs out (screen 4 no longer swallows it)', async () => {
  const w = makeWorld({ blockFirst: true });
  w.activeElsewhere = true;
  await w.app.handleUrl(LINK);
  await w.flush();
  await w.press('signOut');
  assert.equal(w.sheet(), 'signout', 'the one sign-out sheet');
  const r = await w.press('anyway');
  assert.equal(r.stuck, false);
  assert.deepEqual(w.log, ['signOut', 'signOut:force']);
  assert.equal(w.state.session, null);
  assert.equal(w.sheet(), null);
  assert.equal(w.state.deviceHeld, false);
});

// Gate B (0897a895, LOW): the forced sign-out held the root sheet slot until it ended; one that never ends
// (forceSync / removePushToken hanging, lib/signOutCore) left no root sheet able to show again. After
// FORCED_SIGNOUT_CEILING_MS the slot is released and "Couldn't sign out" is set; a late success clears it.
test('Gate B: "Sign out anyway" that never answers releases the root sheet slot after the ceiling and says it could not sign out', async () => {
  assert.equal(FORCED_SIGNOUT_CEILING_MS, 15000);
  const w = makeWorld({ blockFirst: true, forceHangs: true });
  w.activeElsewhere = true;
  await w.app.handleUrl(LINK);
  await w.flush();
  await w.press('signOut');
  assert.equal(w.sheet(), 'signout');
  await w.press('anyway');
  assert.deepEqual(w.log, ['signOut', 'signOut:force']);
  assert.ok(w.state.session, 'still signed in: the sign-out never ended');
  assert.equal(w.state.deviceHeld, false, 'the slot is free again');
  assert.equal(w.state.linkFailed, 'signout_failed', 'the existing "Couldn\'t sign out" sheet');
  assert.equal(w.sheet(), 'ask', 'a root sheet shows again (screen 4 first, then the failure sheet)');
  // The sign-out ends late, signed out: no "Couldn't sign out" over the welcome screen.
  w.finishForce();
  await w.flush();
  assert.equal(w.state.session, null);
  assert.equal(w.state.linkFailed, false);
  assert.equal(w.sheet(), null);
  assert.equal(w.state.deviceHeld, false);
});

test('lib/rootSheet forcedSignOutCeiling: in time → release once; too late → release + timeout, the late answer reported once', () => {
  const ev = [];
  const mk = () => forcedSignOutCeiling({ release: () => ev.push('release'), onTimeout: () => ev.push('timeout'), onLate: (r) => ev.push(['late', r]) });
  let c = mk();
  c.done({ blocked: false }); c.timeout(); c.done('again');
  assert.deepEqual(ev, ['release']);
  ev.length = 0; c = mk();
  c.timeout(); c.timeout(); c.done({ blocked: false }); c.done('twice');
  assert.deepEqual(ev, ['release', 'timeout', ['late', { blocked: false }]]);
});

test('D-1: screen 4 → the sign-out sheet → "Stay" shows screen 4 again, still signed in', async () => {
  const w = makeWorld({ blockFirst: true });
  w.activeElsewhere = true;
  await w.app.handleUrl(LINK);
  await w.flush();
  await w.press('signOut');
  await w.press('stay');
  assert.ok(w.state.session);
  assert.equal(w.sheet(), 'ask');
  assert.equal(w.state.deviceHeld, false);
});

test('D-1: password / Google / Apple / recovery sign-in with a link sheet pending → "Sair deste celular" still signs out', async () => {
  for (const pendingSheet of [{ linkFailed: 'confirm' }, { linkResult: { id: 'sent', buttons: [{ label: 'ok' }] } }, { linkFailed: 'signout_failed' }]) {
    const w = makeWorld();
    w.activeElsewhere = true;
    Object.assign(w.state, pendingSheet);
    w.listener('SIGNED_IN', { user: { id: 'u1', email: 'qa@example.test' } });
    await w.flush();
    assert.equal(w.sheet(), 'ask', JSON.stringify(pendingSheet));
    const r = await w.press('signOut');
    assert.equal(r.stuck, false, JSON.stringify(pendingSheet));
    assert.equal(w.state.session, null, JSON.stringify(pendingSheet));
    assert.equal(w.state.deviceHeld, false);
  }
});

test('D-1: "Use here" on screen 4 runs its takeover even with a link sheet pending', async () => {
  const w = makeWorld();
  w.state.session = { user: { id: 'u1' } };
  w.state.device = { ask: { userId: 'u1' } };
  w.state.linkResult = { id: 'sent', buttons: [{ label: 'ok' }] };
  let took = 0;
  const flow = { useHere: async () => { took++; w.state.device = {}; return { go: false }; }, dismissNotice: async () => {}, refreshVerdict: async () => {} };
  w.state.deviceFlow = () => flow; // the state is read before the fakes
  const r = await w.press('useHere');
  assert.equal(r.stuck, false);
  assert.equal(took, 1);
  assert.equal(w.state.deviceHeld, false);
});

test('Regression: confirm link for an account not in use elsewhere → "E-mail confirmado" shows, OK closes it', async () => {
  const w = makeWorld();
  w.activeElsewhere = false;
  await w.app.handleUrl(LINK);
  await w.flush();
  assert.equal(w.sheet(), 'confirm_email_done_title');
  await w.press('ok');
  assert.equal(w.sheet(), null);
  assert.ok(w.state.session, 'still signed in');
});

test('Regression: a confirm link that fails → "Link expirado", never "E-mail confirmado"', async () => {
  const w = makeWorld({ linkFails: true });
  await w.app.handleUrl(LINK);
  await w.flush();
  assert.equal(w.state.linkFailed, 'confirm');
  assert.equal(w.sheet(), 'expired');
  // A later password sign-in never brings a stale "E-mail confirmado".
  w.state.linkFailed = false;
  w.listener('SIGNED_IN', { user: { id: 'u1', email: 'qa@example.test' } });
  await w.flush();
  assert.equal(w.sheet(), null);
});

test('lib/rootSheet: the root sheet waits while a device sheet answer is pending; the confirm notice is order-free', () => {
  const dev = { id: 'ask' };
  const link = { id: 'link' };
  assert.equal(rootSheetConfig({ deviceSheet: dev, linkSheet: link, deviceHeld: false }), dev);
  assert.equal(rootSheetConfig({ deviceSheet: null, linkSheet: link, deviceHeld: true }), null);
  assert.equal(rootSheetConfig({ deviceSheet: null, linkSheet: link, deviceHeld: false }), link);
  assert.deepEqual(deviceSheetClose({ switchSignOut: {}, verdict: null }), { hold: true, dropSwitch: true });
  assert.deepEqual(deviceSheetClose({ switchSignOut: {}, verdict: {} }), { hold: true, dropSwitch: false });
  const n = createConfirmNotice();
  assert.equal(n.checked({ held: false }), false, 'no link → nothing to say');
  n.opened(); assert.equal(n.checked({ held: true }), false, 'refused → never');
  assert.equal(n.checked({ held: false }), false, 'once only');
  n.opened(); assert.equal(n.checked({ held: false }), true);
  n.opened(); n.signedOut(); assert.equal(n.checked({ held: false }), false);
  n.opened(); n.failed(); assert.equal(n.checked({ held: false }), false);
});

test('Gate B: the onAuthStateChange callback stays synchronous (no await, no supabase call inline)', () => {
  assert.ok(listenerSrc);
  assert.doesNotMatch(listenerSrc, /\bawait\b|\basync\b/);
  // supabase.* only inside the deferred setTimeout bodies (none today in this callback).
  assert.doesNotMatch(listenerSrc, /supabase\./);
});
