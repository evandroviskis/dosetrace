'use strict';
// Found 2026-12-24 while making the store photos: with no time format chosen in Settings, the app follows the language
// (English 1:00 PM) but the home-screen widget always showed 24 h (13:00). The widget must follow the same default.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { storedTimeFormat, formatTime } = require('../lib/timeFormat');
test('no saved choice (or an unknown one) = auto, the language default; an explicit choice is kept', () => {
  for (const v of [null, undefined, '', 'auto', 'x']) assert.equal(storedTimeFormat(v), 'auto');
  assert.equal(storedTimeFormat('12h'), '12h');
  assert.equal(storedTimeFormat('24h'), '24h');
  assert.equal(formatTime('13:00', 'en', storedTimeFormat(null)), '1:00 PM');
  assert.equal(formatTime('13:00', 'pt', storedTimeFormat(null)), '13:00');
});
test('the widget reads the saved time format through storedTimeFormat, never a fixed 24 h', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'lib/widgetRuntime.js'), 'utf8');
  assert.match(src, /storedTimeFormat\(await AsyncStorage\.getItem\(TIME_FORMAT_KEY\)\)/);
  assert.doesNotMatch(src, /timeFormat = '24h'/);
});
