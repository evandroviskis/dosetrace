'use strict';
// Founder decision c082fe4e (2026-12-16): ONE queue for every window of the app (lib/sheetPresence, used by
// components/PresenceModal). Two native Modals at once freeze the iPhone (one invisible, holding every touch), so
// a window presents only when the slot is given: one at a time, root sheets first, then the order of request,
// until the previous one's native dismissal ended. Behavior tests with the REAL hook (hookRuntime) and the real queue.
const test = require('node:test');
const assert = require('node:assert/strict');
const { installFakeReact, mount } = require('./helpers/hookRuntime');
installFakeReact({ os: 'ios' });
const sp = require('../lib/sheetPresence');
const { createUpdateGate } = require('../lib/updateGate');
const { createPendingSheets } = require('../lib/pendingSheet');

// A window as PresenceModal drives it: wanted = its visible prop; after the native dismissal it calls release().
function windowHook(p) { return sp.useSheetSlot(p.wanted, { root: !!p.root, parent: p.parent || null }); }
function win(wanted, extra = {}) { return mount(windowHook, { wanted, ...extra }); }
const clean = () => { /* the queue is a module singleton: every test unmounts what it mounted */ };
// setTimeout is the test's: an unmounted window frees its turn by a timer (500 ms), Today's question is delivered on the next turn.
test.mock.timers.enable({ apis: ['setTimeout'] });
const idle = () => { test.mock.timers.tick(600); assert.equal(sp.openSheetCount(), 0, 'the queue starts and ends every test empty'); };

test('1 two windows asked together: one on screen, the second only after the first one\'s native dismissal', () => {
  idle();
  const a = win(true); const b = win(true);
  assert.equal(a.value.granted, true);
  assert.equal(b.value.granted, false, 'the second waits, hidden');
  a.rerender({ wanted: false }); // the first is closed by the person: its close animation runs
  assert.equal(b.value.granted, false, 'not before the native dismissal of the first');
  a.value.release(); // onDismiss
  assert.equal(b.value.granted, true);
  b.unmount(); a.unmount(); idle();
});

test('2 a root sheet goes ahead of an ordinary window that is waiting', () => {
  const live = win(true);
  const ordinary = win(true);
  const root = win(true, { root: true });
  assert.equal(live.value.granted, true);
  assert.equal(root.value.granted, false, 'a window on screen is never covered, not even by a root sheet');
  live.rerender({ wanted: false }); live.value.release();
  assert.equal(root.value.granted, true, 'the root sheet was asked later but goes first');
  assert.equal(ordinary.value.granted, false);
  root.rerender({ wanted: false, root: true }); root.value.release();
  assert.equal(ordinary.value.granted, true);
  [live, ordinary, root].forEach((h) => h.unmount()); idle();
});

test('3 the order of request decides between two ordinary windows (and between two root sheets)', () => {
  const live = win(true); const a = win(true); const b = win(true); const r1 = win(true, { root: true }); const r2 = win(true, { root: true });
  live.rerender({ wanted: false }); live.value.release();
  assert.equal(r1.value.granted, true); assert.equal(r2.value.granted, false);
  r1.rerender({ wanted: false, root: true }); r1.value.release();
  assert.equal(r2.value.granted, true);
  r2.rerender({ wanted: false, root: true }); r2.value.release();
  assert.equal(a.value.granted, true); assert.equal(b.value.granted, false);
  [live, a, b, r1, r2].forEach((h) => h.unmount()); idle();
});

test('4 a window that stops being asked while it waits leaves the queue and never appears', () => {
  const live = win(true); const gone = win(true); const next = win(true);
  gone.rerender({ wanted: false });
  assert.equal(sp.openSheetCount(), 2, 'the withdrawn one is out at once (no native dismissal to wait for)');
  live.rerender({ wanted: false }); live.value.release();
  assert.equal(gone.value.granted, false, 'never shown');
  assert.equal(next.value.granted, true);
  [live, gone, next].forEach((h) => h.unmount()); idle();
});

test('5 unmounting a waiting window frees its place at once; a live one holds the turn until the native window is gone (timer)', () => {
  const live = win(true); const waiting = win(true); const last = win(true);
  waiting.unmount();
  assert.equal(last.value.granted, false, 'the live one still holds the turn');
  live.unmount(); // e.g. the HowtoPlayer rendered by a condition: its native dismissal is still running
  assert.equal(last.value.granted, false, 'not before the native window had time to go');
  test.mock.timers.tick(499);
  assert.equal(last.value.granted, false);
  test.mock.timers.tick(1);
  assert.equal(last.value.granted, true);
  last.unmount(); idle();
});

test('6 no window appears before the onDismiss of the previous one, however many ask meanwhile', () => {
  const a = win(true); const late = [win(true), win(true), win(true)];
  a.rerender({ wanted: false });
  late.forEach((h) => assert.equal(h.value.granted, false));
  late.forEach((h) => h.rerender({ wanted: true })); // re-renders change nothing
  late.forEach((h) => assert.equal(h.value.granted, false));
  a.value.release();
  assert.deepEqual(late.map((h) => h.value.granted), [true, false, false], 'exactly one, the first asked');
  a.unmount(); late.forEach((h) => h.unmount()); idle();
});

test('7 a window asked again while it is leaving takes its turn back: before the dismissal ended it is live again; after the native window was taken away it waits for release() and then goes first', () => {
  const a = win(true); const b = win(true);
  a.rerender({ wanted: false });
  a.rerender({ wanted: true });
  assert.equal(a.value.granted, true, 'still closing (animation): it simply comes back');
  a.rerender({ wanted: false });
  a.value.dismissing(); // done(): the native window was taken away
  a.rerender({ wanted: true });
  assert.equal(a.value.granted, false, 'the native window is leaving: it cannot be presented yet');
  assert.equal(b.value.granted, false);
  const c = win(true);
  a.value.release(); // onDismiss
  assert.equal(a.value.granted, true, 'it goes back to the front');
  assert.equal(b.value.granted, false);
  assert.equal(c.value.granted, false);
  a.unmount(); b.unmount(); c.unmount(); idle();
});

test('8 a window rendered inside another one is presented from it (iOS) and does not wait for it', () => {
  const edit = win(true); const other = win(true);
  const country = win(true, { parent: edit.value.id });
  assert.equal(country.value.granted, true, 'the country list opens over Edit profile');
  assert.equal(other.value.granted, false);
  country.rerender({ wanted: false, parent: edit.value.id }); country.value.release();
  assert.equal(edit.value.granted, true);
  assert.equal(other.value.granted, false);
  edit.unmount(); // the parent goes away: its children go with it
  assert.equal(other.value.granted, false, 'its native window needs a moment to go');
  test.mock.timers.tick(500);
  assert.equal(other.value.granted, true);
  country.unmount(); other.unmount(); idle();
});

test('9 the update invitation respects the queue: it waits for a window that is only asked or still leaving', async () => {
  const timers = [];
  const shown = [];
  const gate = createUpdateGate({
    flow: { state: async () => ({ required: null }), flushPending: async () => {}, inviteCandidate: async () => ({ version: '9', lines: [], askOptIn: false }), recordShown: async () => {} },
    sheets: { count: sp.openSheetCount, subscribe: sp.onSheetsChange },
    rootState: () => ({ index: 0, routes: [{ name: 'Main', state: { index: 0, routes: [{ name: 'MainTabs' }] } }] }),
    ctx: () => ({ uid: 'u', meta: {}, onMain: true, language: 'en', blocked: false }),
    firstScreenMs: 0,
    onRequired: () => {}, onInvite: (i) => shown.push(i),
    setTimer: (fn, ms) => { timers.push(fn); return timers.length; }, clearTimer: () => {},
  });
  const a = win(true); const b = win(true);
  gate.requestInvite(false);
  timers.splice(0).forEach((f) => f());
  await new Promise((r) => setImmediate(r));
  assert.equal(shown.length, 0, 'a window on screen and one waiting');
  a.rerender({ wanted: false });
  await new Promise((r) => setImmediate(r));
  assert.equal(shown.length, 0, 'still leaving');
  a.value.release();
  await new Promise((r) => setImmediate(r));
  assert.equal(shown.length, 0, 'the second one is on screen now');
  b.rerender({ wanted: false }); b.value.release();
  await new Promise((r) => setImmediate(r));
  assert.equal(shown.length, 1, 'once the queue is empty, once');
  gate.dispose(); a.unmount(); b.unmount(); idle();
});

const tick = async () => { test.mock.timers.tick(5); await Promise.resolve(); };

test('10 the frozen app of the iPhone Duo: the device notice asked while the unrecorded-doses question is open waits, loses nothing, and a held question comes back once', async () => {
  let shownCount = 0;
  let kept = false;
  let qh = null;
  // Today: askUnrecordedToday asks nothing while a root sheet blocks and is asked again when the root sheet is gone
  const ask = () => {
    if (sp.rootSheetBlocking()) { kept = true; return; }
    shownCount += 1;
    if (qh) qh.rerender({ wanted: true }); else qh = win(true);
  };
  const off = sp.onRootSheetsGone(() => { if (kept) { kept = false; ask(); } });
  ask();
  assert.equal(qh.value.granted, true, 'the question is open, the person is typing in it');
  const device = win(true, { root: true }); // the takeover notice arrives
  assert.equal(device.value.granted, false, 'it does not cover the question');
  assert.equal(qh.value.granted, true, 'nothing typed in the open window is lost');
  qh.rerender({ wanted: false }); qh.value.release(); // answered
  assert.equal(device.value.granted, true, 'the notice follows, after the native dismissal');
  ask(); // another question tries to open over the notice: held back
  assert.equal(shownCount, 1);
  sp.setRootDeviceHeld(true);
  device.rerender({ wanted: false, root: true }); device.value.release(); // "Usar aqui" pressed: the answer is in flight
  assert.equal(shownCount, 1, 'the device answer is still pending');
  sp.setRootDeviceHeld(false);
  await tick();
  assert.equal(shownCount, 2, 'it comes back, once');
  qh.rerender({ wanted: false }); qh.value.release();
  const again = win(true, { root: true }); again.rerender({ wanted: false, root: true }); again.value.release();
  await tick();
  assert.equal(shownCount, 2, 'and not again');
  off(); qh.unmount(); device.unmount(); again.unmount(); idle();
});

test('10b a question that was kept back by a root sheet comes back once, after the root sheet is gone', async () => {
  let asks = 0;
  let again = false;
  const off = sp.onRootSheetsGone(() => { if (again) { again = false; asks += 1; } });
  const root = win(true, { root: true });
  again = true; // the question wanted to open but a root sheet was up: it asks again when the root sheet is gone
  root.rerender({ wanted: false, root: true });
  assert.equal(asks, 0, 'the sheet is closing: its native dismissal has not ended');
  root.value.release();
  assert.equal(asks, 0, 'not inside the release itself');
  await tick();
  assert.equal(asks, 1);
  const r2 = win(true, { root: true }); r2.rerender({ wanted: false, root: true }); r2.value.release();
  await tick();
  assert.equal(asks, 1, 'once');
  off(); root.unmount(); r2.unmount(); idle();
});

test('11 the widget requests (Glucose, Insulin) open once: a held request is taken one time, and a direct open drops the held one', () => {
  const p = createPendingSheets();
  assert.equal(p.requestGlucose(true), 'held');
  assert.equal(p.requestGlucose(true), 'held');
  assert.deepEqual(p.take(), { kind: 'glucose' });
  assert.equal(p.take(), null);
  assert.equal(p.requestInsulin(true, 3), 'held');
  assert.equal(p.requestInsulin(false), 'open');
  assert.equal(p.take(), null, 'the direct open dropped the held one');
});

test('12 the discovery sheets and Today wait for a root sheet from the queue itself (requested, on screen, leaving)', () => {
  const root = win(true, { root: true });
  assert.equal(sp.rootSheetBlocking(), true);
  assert.equal(sp.mayShowDiscovery({ otherSheetsOpen: sp.openSheetCount() > 0 }), false);
  root.rerender({ wanted: false, root: true });
  assert.equal(sp.rootSheetBlocking(), true, 'leaving counts');
  root.value.release();
  assert.equal(sp.rootSheetBlocking(), false);
  assert.equal(sp.mayShowDiscovery({ otherSheetsOpen: sp.openSheetCount() > 0 }), true);
  root.unmount(); idle();
});

test('16 two children of the same mother: one in the air at a time; grandchildren are free', () => {
  const mother = win(true);
  const c1 = win(true, { parent: mother.value.id }); const c2 = win(true, { parent: mother.value.id });
  assert.equal(c1.value.granted, true);
  assert.equal(c2.value.granted, false, 'the second inner sheet of Edit protocol waits for the first');
  const g = win(true, { parent: c1.value.id });
  assert.equal(g.value.granted, true, 'a grandchild is presented from its mother');
  g.rerender({ wanted: false, parent: c1.value.id }); g.value.release();
  c1.rerender({ wanted: false, parent: mother.value.id });
  assert.equal(c2.value.granted, false, 'not before the first one\'s native dismissal');
  c1.value.release();
  assert.equal(c2.value.granted, true);
  [mother, c1, c2, g].forEach((h) => h.unmount()); idle();
});

test('17 Today\'s question is not called before the request a root sheet\'s own onDismiss makes', async () => {
  let asked = 0;
  const off = sp.onRootSheetsGone(() => { asked += 1; });
  const root = win(true, { root: true });
  root.rerender({ wanted: false, root: true });
  root.value.release(); // the native dismissal ended: the button's action (its onDismiss) now asks another root sheet
  const next = win(true, { root: true });
  await tick();
  assert.equal(asked, 0, 'a root sheet is requested again: Today keeps waiting');
  next.rerender({ wanted: false, root: true }); next.value.release();
  await tick();
  assert.equal(asked, 1);
  off(); root.unmount(); next.unmount(); idle();
});

test('18 the how-to player is always mounted by the FAQ (visible follows the video): a Modal unmounted while on screen leaves its native window with no one to report it', () => {
  const faq = read('screens/FAQScreen.js');
  assert.doesNotMatch(faq, /\{playing \? \(\s*<HowtoPlayer/);
  assert.match(faq, /<HowtoPlayer\s+video=\{playing \? playing\.video : null\}/);
  assert.match(read('components/HowtoPlayer.js'), /<Modal visible=\{!!video\}/);
});

// ── wiring pins (the component needs React Native; its drive is on the device pass) ─────────────────────────
const fs = require('node:fs');
const path = require('node:path');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

test('13 PresenceModal drives the queue through lib/presenceMachine (release at the native dismissal, dismissing at done, onShow before any close)', () => {
  const m = read('components/PresenceModal.js');
  assert.match(m, /const slot = useSheetSlot\(wanted, \{ root: !!root, parent \}\);/);
  assert.match(m, /const shown = wanted && slot\.granted;/);
  assert.match(m, /createPresenceMachine\(/);
  assert.match(m, /release: \(\) => slotRef\.current\.release\(\)/);
  assert.match(m, /dismissing: \(\) => slotRef\.current\.dismissing\(\)/);
  assert.match(m, /machine\.current\.nativeShown\(\)/);
  assert.match(m, /onDismiss=\{onNativeDismiss\}/);
  assert.match(m, /const onNativeDismiss = \(\) => machine\.current\.nativeDismissed\(\)/);
  assert.match(m, /<SheetParentContext\.Provider value=\{slot\.id\}>/);
});

test('14 every DTSheet of App.js is a root sheet of the queue; the old patches are gone', () => {
  const a = read('App.js');
  assert.match(a, /function DTSheet\(\{ config, onClose \}\) \{\s*return <BaseDTSheet root config=\{config\} onClose=\{onClose\} \/>;/);
  assert.doesNotMatch(a, /<BaseDTSheet config=/);
  assert.match(read('screens/components/ProtocolParts.js'), /<Modal root=\{root\} visible=\{open\}/);
  const all = [read('lib/sheetPresence.js'), a, read('screens/TodayScreen.js'), read('components/useUpdateNotice.js'), read('lib/updateGate.js')].join('\n');
  for (const gone of ['useRootSheetSlot', 'watchRootSheetGone', 'rootSlotStep', 'ROOT_SLOT_SETTLE_MS', 'setRootSheetWanted', 'useSheetPresence', 'markSheet', 'settleMs']) {
    assert.ok(!all.includes(gone), gone + ' was replaced by the queue');
  }
});

test('15 no screen or component uses React Native\'s own Modal: only PresenceModal imports it', () => {
  const { execSync } = require('node:child_process');
  const files = execSync("grep -rlE \"\\bModal\\b.*from 'react-native'|from 'react-native'.*\\bModal\\b\" App.js screens components lib || true", { cwd: path.join(__dirname, '..'), encoding: 'utf8' }).split('\n').filter(Boolean);
  const raw = files.filter((f) => /import \{[^}]*\bModal\b[^}]*\} from 'react-native'/.test(read(f)));
  assert.deepEqual(raw.filter((f) => f !== 'components/PresenceModal.js'), []);
});
