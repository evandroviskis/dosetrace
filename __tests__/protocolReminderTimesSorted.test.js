'use strict';
// Bug (phone, 2026-12-04): an oral protocol's page showed the Schedule & reminders row "Reminder" as
// "12:00 · 02:40 · 06:00" — the times in the order they were typed, not in clock order. Every other screen
// reads a protocol's times through lib/schedule sortedDoseTimes ("users may enter them out of order"); the
// protocol page must too, earliest first.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { sortedDoseTimes } = require('../lib/schedule');

const SCREEN = fs.readFileSync(path.join(__dirname, '..', 'screens/ProtocolsScreen.js'), 'utf8');

test('sortedDoseTimes puts the reported times in clock order', () => {
  assert.deepEqual(sortedDoseTimes({ reminder_time: '12:00,02:40,06:00' }), ['02:40', '06:00', '12:00']);
});

test('the protocol page Reminder row lists the times through sortedDoseTimes (earliest first)', () => {
  const row = SCREEN.split('\n').find((l) => l.includes("label: t('protocols_reminder')"));
  assert.ok(row, 'the Reminder row exists');
  assert.match(row, /sortedDoseTimes\(p\)/, row.trim());
  assert.doesNotMatch(row, /p\.reminder_time \|\| '—'\)\.split/, 'never the stored (typed) order');
  assert.match(SCREEN, /import \{[^}]*\bsortedDoseTimes\b[^}]*\} from '\.\.\/lib\/schedule';/);
});
