'use strict';
// Review fix 1 (feat/diario-insulina): on a new phone right after "Usar aqui" or a fresh sign-in,
// Protocols and Today showed the empty state until the first pull landed. The gate now says whether
// it has settled at least once (hasSettledOnce, not isOpen), and the screens show Today's skeleton
// while the list is empty and the gate has never settled.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { read } = require('./helpers/extractFn');

function loadEsm(file) {
  const src = read(file).replace(/^export\s+/gm, '');
  const names = [...src.matchAll(/^(?:async\s+)?function\s+(\w+)|^const\s+(\w+)\s*=/gm)].map((m) => m[1] || m[2]);
  // eslint-disable-next-line no-new-func
  return new Function(`${src}\nreturn { ${names.join(', ')} };`)();
}
const lib = loadEsm('lib/stillGoingGate.js');

function fakeSync(online = null) {
  let listeners = [];
  const bus = {
    online,
    addSyncListener: (fn) => { listeners.push(fn); },
    isOnlineNow: () => bus.online,
    emit: (e) => { for (const fn of listeners) fn(e); },
  };
  return bus;
}
const mk = (bus, extra = {}) => lib.createFirstSyncGate({ addSyncListener: bus.addSyncListener, isOnlineNow: bus.isOnlineNow, ...extra });
const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('firstPull gate: hasSettledOnce is false until the first result, true after, and stays true when a foreground closes the gate', () => {
  const bus = fakeSync(true);
  let fg; let t = 1000;
  const gate = mk(bus, { addForegroundListener: (fn) => { fg = fn; }, requestSync: () => {}, now: () => t, setTimer: () => 1, clearTimer: () => {} });
  assert.equal(gate.hasSettledOnce(), false);
  bus.emit({ type: 'sync_skipped' });
  assert.equal(gate.hasSettledOnce(), false, 'sync_skipped does not settle');
  bus.emit({ type: 'sync_start' });
  assert.equal(gate.hasSettledOnce(), false);
  bus.emit({ type: 'sync_complete' });
  assert.equal(gate.hasSettledOnce(), true);
  t += 120000; fg();
  assert.equal(gate.isOpen(), false);
  assert.equal(gate.hasSettledOnce(), true, 'an empty account must not flash a loader on every foreground');
});

test('firstPull gate: known offline counts as settled; an error settles; a full import resets then settles', () => {
  const off = fakeSync(false);
  assert.equal(mk(off).hasSettledOnce(), true);
  const bus = fakeSync(true);
  const gate = mk(bus);
  bus.emit({ type: 'sync_error' });
  assert.equal(gate.hasSettledOnce(), true);
  bus.emit({ type: 'import_start' });
  assert.equal(gate.hasSettledOnce(), false, 'a full import replaces the data: not settled until it ends');
  bus.emit({ type: 'import_complete' });
  assert.equal(gate.hasSettledOnce(), true);
});

test('firstPull gate: the cap opening settles it (never sticks) and subscribers hear every change', () => {
  const bus = fakeSync(true);
  let fg; let capFn; let t = 1000;
  const gate = mk(bus, { addForegroundListener: (fn) => { fg = fn; }, requestSync: () => {}, now: () => t, setTimer: (fn) => { capFn = fn; return 1; }, clearTimer: () => {} });
  let n = 0;
  gate.subscribe(() => { n++; });
  bus.emit({ type: 'sync_complete' });
  assert.ok(n >= 1);
  t += 120000; fg(); capFn();
  assert.equal(gate.isOpen(), true);
  assert.equal(gate.hasSettledOnce(), true);
});

test('firstPull: the empty state is not chosen while unsettled, and is chosen once settled with zero protocols', () => {
  const { showFirstPullPlaceholder } = lib;
  assert.equal(showFirstPullPlaceholder({ count: 0, loading: false, settledOnce: false }), true);
  assert.equal(showFirstPullPlaceholder({ count: 0, loading: false, settledOnce: true }), false);
  assert.equal(showFirstPullPlaceholder({ count: 2, loading: false, settledOnce: false }), false);
  assert.equal(showFirstPullPlaceholder({ count: 0, loading: true, settledOnce: false }), false);
});

test('firstPull wiring: Protocols and Today use the placeholder instead of the empty state', () => {
  const p = src('screens/ProtocolsScreen.js');
  const t = src('screens/TodayScreen.js');
  assert.match(p, /useFirstPullSettled/);
  assert.match(p, /showFirstPullPlaceholder/);
  assert.match(p, /const emptyState = firstPull \? <SkeletonBlock/);
  assert.match(t, /showFirstPullPlaceholder/);
  assert.match(t, /!loading && firstPullSettled && listedEpoch >= firstSyncGate\.settleEpoch\(\) && \(\s*<View style=\{s\.empty\}/);
});

test('firstPull gate: reset() returns to the never-settled state (sign-out, then a new sign-in in the same run)', () => {
  const bus = fakeSync(true);
  let fg; let t = 1000; let cleared = 0;
  const gate = mk(bus, { addForegroundListener: (fn) => { fg = fn; }, requestSync: () => {}, now: () => t, setTimer: () => 7, clearTimer: () => { cleared++; } });
  bus.emit({ type: 'sync_complete' });
  t += 120000; fg(); // closes + arms the cap
  assert.equal(gate.hasSettledOnce(), true);
  let n = 0;
  gate.subscribe(() => { n++; });
  gate.reset();
  assert.equal(gate.hasSettledOnce(), false, 'a new session shows the skeleton, not the empty state');
  assert.equal(gate.isOpen(), false);
  assert.ok(cleared >= 1, 'the cap timer is stopped');
  assert.ok(n >= 1, 'screens are told');
  t += 120000; fg(); // before the new session's first result the foreground only waits (settledAt reset)
  assert.equal(gate.hasSettledOnce(), false);
  bus.emit({ type: 'sync_complete' });
  assert.equal(gate.hasSettledOnce(), true);
});

test('firstPull wiring: the deferred SIGNED_OUT path resets the gate, never inline', () => {
  const a = src('App.js');
  assert.match(a, /firstSyncGate\.reset\(\)/);
  const i = a.indexOf('firstSyncGate.reset()');
  const block = a.slice(a.lastIndexOf("if (_event === 'SIGNED_OUT')", i), i);
  assert.match(block, /setTimeout\(/, 'the reset sits inside the deferred setTimeout');
});

// One-frame empty card after a takeover: settle (import_complete) comes BEFORE the screen's coalesced
// reload has refilled the list. The empty state needs a list read that began after the settle.
test('firstPull epoch: settle -> (no read yet) keeps the placeholder; a read with rows or empty then ends it', () => {
  const { showFirstPullPlaceholder } = lib;
  const bus = fakeSync(true);
  const gate = mk(bus);
  assert.equal(gate.settleEpoch(), 0);
  let listedEpoch = -1;
  const view = (count) => showFirstPullPlaceholder({ count, loading: false, settledOnce: gate.hasSettledOnce(), settleEpoch: gate.settleEpoch(), listedEpoch });
  listedEpoch = gate.settleEpoch(); // a first read that began before the settle
  assert.equal(view(0), true);
  bus.emit({ type: 'import_complete' });
  assert.equal(gate.settleEpoch(), 1);
  assert.equal(view(0), true, 'settled, but no read began after the settle: still the placeholder (the one-frame empty card)');
  listedEpoch = gate.settleEpoch(); // the coalesced reload finished
  assert.equal(view(0), false, 'a genuinely empty account ends on the empty card right after that read');
  assert.equal(view(3), false, 'rows: no placeholder');
  bus.emit({ type: 'sync_complete' });
  assert.equal(gate.settleEpoch(), 1, 'later syncs do not move the epoch (no loader flash)');
  assert.equal(view(0), false);
  bus.emit({ type: 'import_start' });
  bus.emit({ type: 'import_complete' });
  assert.equal(gate.settleEpoch(), 2);
  assert.equal(view(0), true);
});

test('firstPull epoch: a read that STARTED before the settle does not count; callers without epochs keep the old rule', () => {
  const { showFirstPullPlaceholder } = lib;
  assert.equal(showFirstPullPlaceholder({ count: 0, loading: false, settledOnce: true, settleEpoch: 1, listedEpoch: 0 }), true);
  assert.equal(showFirstPullPlaceholder({ count: 0, loading: false, settledOnce: true, settleEpoch: 0, listedEpoch: 0 }), false);
  assert.equal(showFirstPullPlaceholder({ count: 0, loading: false, settledOnce: true }), false);
});

test('firstPull epoch wiring: both screens stamp the epoch at the START of each list read and pass it on', () => {
  for (const f of ['screens/ProtocolsScreen.js', 'screens/TodayScreen.js']) {
    const x = src(f);
    assert.match(x, /const readEpoch = firstSyncGate\.settleEpoch\(\);\s*\n\s*const user = await getCachedUser\(\);/, f);
    assert.match(x, /setListedEpoch\(\(e\) => Math\.max\(e, readEpoch\)\)/, f);
    assert.match(x, /listedEpoch/, f);
  }
  assert.match(src('screens/ProtocolsScreen.js'), /settleEpoch: firstSyncGate\.settleEpoch\(\), listedEpoch/);
});
