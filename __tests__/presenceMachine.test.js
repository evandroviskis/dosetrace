'use strict';
// Review of the window queue (be36d919): the state machine of one PresenceModal, as a pure function (lib/presenceMachine)
// so the order of events is proven without React Native: onShow, the close animation, the native dismissal, the timers.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createPresenceMachine } = require('../lib/presenceMachine');

function rig({ ios = true, closeMs = 200 } = {}) {
  const log = []; let now = 0; let nextId = 1; const timers = new Map(); let closeCb = null;
  const m = createPresenceMachine({
    isIOS: ios,
    setTimer: (fn, ms) => { const id = nextId++; timers.set(id, { at: now + ms, fn }); return id; },
    clearTimer: (id) => timers.delete(id),
    ui: {
      mount: (v) => log.push('mount:' + v), open: () => log.push('open'), close: (_m, cb) => { log.push('close'); closeCb = cb; },
      release: () => log.push('release'), dismissing: () => log.push('dismissing'), consumerDismiss: () => log.push('consumerDismiss'),
    },
  });
  const advance = (ms) => { const end = now + ms; for (;;) { const due = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0]; if (!due) break; now = due[1].at; timers.delete(due[0]); due[1].fn(); } now = end; };
  return { m, log, advance, motion: { kind: 'slide', closeMs }, endClose: (finished = true) => closeCb(finished), count: (x) => log.filter((l) => l === x).length };
}

test('shown dropping before onShow does not start the close until onShow arrives', () => {
  const r = rig();
  r.m.setShown(true, r.motion);
  r.m.setShown(false, r.motion); // the visible prop blinked
  assert.equal(r.count('close'), 0, 'the native window is still being presented');
  r.m.nativeShown();
  assert.equal(r.count('close'), 1);
});

test('no onShow at all: the safety timer starts the close', () => {
  const r = rig();
  r.m.setShown(true, r.motion);
  r.m.setShown(false, r.motion);
  r.advance(1499); assert.equal(r.count('close'), 0);
  r.advance(1); assert.equal(r.count('close'), 1);
});

test('the turn is marked dismissing when the native window is taken away and released only at the native dismissal', () => {
  const r = rig();
  r.m.setShown(true, r.motion); r.m.nativeShown();
  r.m.setShown(false, r.motion);
  r.endClose(true);
  assert.deepEqual(r.log.filter((l) => /dismissing|release|consumer/.test(l)), ['dismissing']);
  r.m.nativeDismissed();
  assert.deepEqual(r.log.filter((l) => /dismissing|release|consumer/.test(l)), ['dismissing', 'release', 'consumerDismiss']);
});

test('a close animation that ends with finished=false and no reopening still frees the turn by the timer', () => {
  const r = rig({ closeMs: 200 });
  r.m.setShown(true, r.motion); r.m.nativeShown();
  r.m.setShown(false, r.motion);
  r.endClose(false);
  assert.equal(r.count('release'), 0);
  r.advance(200 + 1499); assert.equal(r.count('release'), 0);
  r.advance(1); assert.equal(r.count('release'), 1);
  assert.equal(r.count('consumerDismiss'), 1);
});

test('a page sheet closed by the finger: the native dismissal came first, the turn is freed as soon as the close starts', () => {
  const r = rig();
  r.m.setShown(true, r.motion); r.m.nativeShown();
  r.m.nativeDismissed(); // swiped down
  assert.equal(r.count('release'), 0, 'the person\'s consumer has not closed it yet');
  r.m.setShown(false, r.motion);
  assert.equal(r.count('release'), 1);
  assert.equal(r.count('close'), 0, 'nothing left to animate');
  assert.equal(r.count('consumerDismiss'), 1);
});

test('Android has no native onDismiss: one frame after the close', () => {
  const r = rig({ ios: false });
  r.m.setShown(true, r.motion); r.m.nativeShown();
  r.m.setShown(false, r.motion); r.endClose(true);
  r.advance(15); assert.equal(r.count('release'), 0);
  r.advance(1); assert.equal(r.count('release'), 1);
});

test('reopened in the middle of the exit: no release, no dismissal', () => {
  const r = rig();
  r.m.setShown(true, r.motion); r.m.nativeShown();
  r.m.setShown(false, r.motion);
  r.m.setShown(true, r.motion);
  r.endClose(false);
  r.advance(5000);
  assert.equal(r.count('release'), 0);
  assert.equal(r.count('consumerDismiss'), 0);
});

test('never on screen: the turn is freed at once', () => {
  const r = rig();
  r.m.setShown(false, r.motion);
  assert.equal(r.count('release'), 1);
});
