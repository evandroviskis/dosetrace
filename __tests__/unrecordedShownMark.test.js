'use strict';
// Review fix 8 (be36d919): Today's "doses with no record" question is marked as seen when it APPEARS (the window's
// onShow), not when it is requested: a question that waited in the queue and never showed stays unseen and asks again.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createShownMark } = require('../lib/unrecordedPeriod');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

test('asked and never shown: it is not marked as seen', () => {
  const marks = [];
  const m = createShownMark((p) => marks.push(p));
  m.arm({ dayKey: '2026-12-16' });
  m.cancel(); // closed or withdrawn while it waited
  m.shown(); // a late onShow of nothing
  assert.deepEqual(marks, []);
});

test('shown: marked once, with what was asked', () => {
  const marks = [];
  const m = createShownMark((p) => marks.push(p));
  m.arm({ dayKey: '2026-12-16' });
  m.shown(); m.shown();
  assert.deepEqual(marks, [{ dayKey: '2026-12-16' }]);
});

test('source: Today marks it from the sheet\'s onShow, not at the request', () => {
  const t = read('screens/TodayScreen.js');
  assert.doesNotMatch(t, /open\(asks\)\) return;\s*try \{ await AsyncStorage\.setItem\(unrecKey\(user\.id\), JSON\.stringify\(afterShown/);
  assert.match(t, /unrecHostRef\.current\.open\(asks, null, \(\) => noteUnrecorded\(\(cur\) => afterShown\(cur, \{ dayKey, newestMs \}\)\)\)/);
  assert.match(read('screens/components/UnrecordedHost.js'), /createShownMark/);
  assert.match(read('screens/components/UnrecordedSheet.js'), /<Modal visible transparent animationType="fade" onRequestClose=\{onLater\} onShow=\{onShown\}>/);
});
