'use strict';
// Galaxy S25, TalkBack 2026-12-03 (HV-2, seen in passing): after the how-to video player closed, the
// screen reader landed on "Voltar" at the top of the FAQ instead of back on the video row that opened
// it, so a blind user had to swipe through the whole list again. On every close (×, Android back, the
// swipe, the video's end) the screen reader goes back to the video row once the player is gone; when
// the video could not load (the row became the offline line) it goes to the open question above it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const H = require('../lib/howtoVideos');
const faq = fs.readFileSync(path.join(__dirname, '..', 'screens', 'FAQScreen.js'), 'utf8');

function harness() {
  const calls = [];
  const timers = [];
  const deps = {
    findNode: (v) => (v && v.node) || null,
    setFocus: (n) => calls.push(n),
    later: (fn, ms) => timers.push({ fn, ms }),
  };
  return { calls, timers, deps, run: () => timers.splice(0).forEach((t) => t.fn()) };
}

test('focus back: nothing moves while the player is still closing; then the row that opened it', () => {
  const h = harness();
  const row = { current: { node: 41 } };
  const question = { current: { node: 7 } };
  H.focusBackAfterPlayer({ target: row, fallback: question, ...h.deps });
  assert.equal(h.calls.length, 0, 'never while the player is on screen');
  assert.equal(h.timers.length, 1);
  assert.ok(h.timers[0].ms >= 500, 'after the fade-out of the player and the reader\'s own move to the top');
  h.run();
  assert.deepEqual(h.calls, [41], 'the video row, not Voltar');
});

test('focus back: the row read when the timer fires (the node is looked up after the player is gone)', () => {
  const h = harness();
  const row = { current: null };
  H.focusBackAfterPlayer({ target: row, fallback: { current: null }, ...h.deps });
  row.current = { node: 9 };
  h.run();
  assert.deepEqual(h.calls, [9]);
});

test('focus back: the video could not load (the row became the offline line): the open question', () => {
  const h = harness();
  H.focusBackAfterPlayer({ target: { current: null }, fallback: { current: { node: 7 } }, ...h.deps });
  h.run();
  assert.deepEqual(h.calls, [7]);
});

test('focus back: nothing to focus or no screen-reader API: no crash', () => {
  const h = harness();
  H.focusBackAfterPlayer({ target: { current: null }, fallback: null, ...h.deps });
  h.run();
  assert.deepEqual(h.calls, []);
  const t = harness();
  H.focusBackAfterPlayer({ target: { current: { node: 3 } }, ...t.deps, setFocus: () => { throw new Error('not available'); } });
  assert.doesNotThrow(() => t.run());
});

test('FAQ: every way the player closes sends the screen reader back to the row that opened it', () => {
  assert.match(faq, /AccessibilityInfo\.setAccessibilityFocus/);
  assert.match(faq, /findNodeHandle/);
  assert.match(faq, /focusBackAfterPlayer\(/);
  // the video row and the open question carry the refs
  const row = faq.slice(faq.indexOf("{row === 'play' ? ("), faq.indexOf("{row === 'offline'"));
  assert.match(row, /ref=\{vidRef\}/);
  assert.match(faq, /ref=\{isOpen \? qRef : undefined\}/);
  // ×, Android back and the swipe (onClose), the end (onFinished) and the failure (onFailed) all close through it
  const p = faq.slice(faq.indexOf('<HowtoPlayer'));
  assert.match(p, /onClose=\{closePlayer\}/);
  assert.match(p, /onFinished=\{\(\) => \{ Analytics\.howtoVideoFinished\(eventProps\(playing\.id, playing\.video\)\); closePlayer\(\); \}\}/);
  assert.match(p, /onFailed=\{\(\) => \{ markOffline\(\); closePlayer\(\); \}\}/);
  assert.match(faq, /const closePlayer = \(\) => \{\s*setPlaying\(null\);[\s\S]{0,260}focusBackAfterPlayer\(\{\s*target: vidRef,\s*fallback: qRef,/);
});

// Galaxy S25, TalkBack, release APK 2028d64f (2026-12-03): after the × the focus still stayed on Voltar.
// On Android (new architecture) setAccessibilityFocus only sends TYPE_VIEW_FOCUSED, which TalkBack does
// not follow; a hover-enter on the row's own view (sendAccessibilityEvent 'viewHoverEnter', host
// instance, Fabric-aware) is what moves TalkBack. iOS keeps setAccessibilityFocus (VoiceOver follows it).
test('FAQ: on Android the focus goes back with a hover-enter on the row itself, iOS keeps setAccessibilityFocus', () => {
  const close = faq.slice(faq.indexOf('const closePlayer = () => {'), faq.indexOf('};', faq.indexOf('const closePlayer = () => {')));
  assert.match(close, /Platform\.OS === 'android'/);
  assert.match(close, /AccessibilityInfo\.sendAccessibilityEvent\(n, 'viewHoverEnter'\)/);
  assert.match(close, /findNode: Platform\.OS === 'android' \? \(v\) => v : findNodeHandle/, 'Android passes the host instance, iOS the node handle');
  assert.match(close, /AccessibilityInfo\.setAccessibilityFocus\(n\)/);
});
