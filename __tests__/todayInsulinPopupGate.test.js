'use strict';
// iOS walk 9: Today became unresponsive: the catch-up ("1 of 4") sheet opened while the insulin dose / glucose
// sheet was open or still closing, so iOS never presented it and it stayed "open" (invisible) behind Today. The
// insulin sheets are Today popups: every other Today question waits for them (the one-popup gate).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const TODAY = fs.readFileSync(path.join(__dirname, '..', 'screens/TodayScreen.js'), 'utf8');

test('the insulin dose and glucose sheets count as an open Today popup', () => {
  assert.match(TODAY, /const insulinPopupRef = useRef\(false\);/);
  assert.match(TODAY, /insulinPopupRef\.current = !!insulinSheet \|\| glucoseOpen;/);
  const busy = TODAY.slice(TODAY.indexOf('function todayPopupBusy() {'), TODAY.indexOf('function todayPopupBusy() {') + 400);
  assert.match(busy, /insulinPopupRef\.current/);
});

test('the "still going" question and the catch-up question never open over them, and the queue resumes when they close', () => {
  const ask = TODAY.slice(TODAY.indexOf('const unrecBlocked = () =>'), TODAY.indexOf('async function askUnrecordedToday'));
  assert.match(ask, /todayPopupBusy\(\)/, 'the catch-up gate reads the Today popup gate');
  const q = TODAY.slice(TODAY.indexOf("const q = nextTodayQuestion(protocols, logs, new Date());"), TODAY.indexOf('setInactiveProtocol(q.p);'));
  assert.match(q, /insulinPopupRef\.current/);
  assert.match(TODAY, /if \(was && !open\) setTimeout\(\(\) => openNextQuestion\(\), 450\)/);
});
