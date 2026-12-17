'use strict';
// Senior review of 1.3.3, finding 1: handledSlotIndexes credited a dose logged off the hour to the
// earliest free slot of the day. An insulin is logged at any typed time, several a day, so a correction
// dose at 10:30 cancelled the 12:00 reminder and a late basal at 00:40 cancelled that night's 22:00.
// Rule (insulin only): a dose counts for a slot only inside its window (60 min before to 120 min after
// the slot, never past the midpoint to the neighbouring slot); the closest slot wins; no window, no credit.
process.env.TZ = 'America/Sao_Paulo';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const plan = require('../lib/notificationPlan');

const { handledSlotIndexes } = plan;
const DAY = '2026-10-17';
const at = (h, m, d = 17) => new Date(2026, 9, d, h, m, 0, 0).toISOString();
const taken = (h, m, d) => ({ protocol_id: 9, outcome: 'Taken', logged_at: at(h, m, d) });
const INS = { id: 9, is_insulin: 1 };
const handled = (reminderTime, logs, protocol) => [...handledSlotIndexes({ reminderTime, logs, protocolId: 9, dayKey: DAY, protocol })].sort();

test('insulin rapid 08:00/12:00/19:00 with doses 08:20 and 10:30: only 08:00 is handled, 12:00 is still reminded', () => {
  assert.deepEqual(handled('08:00,12:00,19:00', [taken(8, 20), taken(10, 30)], INS), [0]);
});

test('insulin basal 22:00 with a dose at 00:40 the next day: that 22:00 is not handled', () => {
  assert.deepEqual(handled('22:00', [taken(0, 40, 18)], INS), []);
  assert.deepEqual(handled('22:00', [taken(0, 40, 17)], INS), []);
});

test('insulin: a dose at 11:55 handles the 12:00 slot (no second reminder after a taken dose)', () => {
  assert.deepEqual(handled('08:00,12:00,19:00', [taken(11, 55)], INS), [1]);
});

test('insulin window edges: 60 min before and 120 min after count, one minute further does not', () => {
  assert.deepEqual(handled('12:00', [taken(11, 0)], INS), [0]);
  assert.deepEqual(handled('12:00', [taken(14, 0)], INS), [0]);
  assert.deepEqual(handled('12:00', [taken(10, 59)], INS), []);
  assert.deepEqual(handled('12:00', [taken(14, 1)], INS), []);
});

test('insulin: the window never passes the midpoint to the neighbour and the closest slot wins', () => {
  // slots 12:00 and 13:00: midpoint 12:30; a dose at 12:20 is the 12:00 slot's, at 12:40 the 13:00 slot's
  assert.deepEqual(handled('12:00,13:00', [taken(12, 20)], INS), [0]);
  assert.deepEqual(handled('12:00,13:00', [taken(12, 40)], INS), [1]);
});

test('insulin: a Skipped row inside the window handles the slot too, and a dose never credits a later free slot', () => {
  assert.deepEqual(handled('08:00,12:00', [{ protocol_id: 9, outcome: 'Skipped', logged_at: at(8, 0) }], INS), [0]);
  assert.deepEqual(handled('08:00,12:00', [taken(7, 0)], INS), [0]);
  assert.deepEqual(handled('08:00,12:00', [taken(3, 0)], INS), []);
});

test('non-insulin protocols keep the earliest-free-slot matching, with or without the protocol argument', () => {
  const logs = [taken(10, 30)];
  assert.deepEqual(handled('08:00,12:00,19:00', logs, undefined), [0]);
  assert.deepEqual(handled('08:00,12:00,19:00', logs, { id: 9, is_insulin: 0 }), [0]);
  assert.deepEqual(handled('08:00,12:00,19:00', logs, { id: 9 }), [0]);
});

test('every caller passes the protocol (phone, server, Log screen)', () => {
  const n = fs.readFileSync(require.resolve('../lib/notifications.js'), 'utf8');
  const calls = n.match(/handledSlotIndexes\(\{[^}]*\}\)/g) || [];
  assert.ok(calls.length >= 4);
  for (const c of calls) assert.match(c, /protocol(: p)? \}\)$/, c);
  const s = fs.readFileSync(require.resolve('../supabase/functions/send-reminders/plan.js'), 'utf8');
  assert.match(s.match(/handledSlotIndexes\(\{[^}]*\}\)/)[0], /protocol: p/);
  const l = fs.readFileSync(require.resolve('../screens/LogScreen.js'), 'utf8');
  assert.match(l.match(/handledSlotIndexes\(\{[^}]*\}\)/)[0], /protocol: p/);
  const t = fs.readFileSync(require.resolve('../screens/TodayScreen.js'), 'utf8');
  const tc = t.match(/handledSlotIndexes\(\{[^}]*\}\)/g) || [];
  assert.ok(tc.length >= 1);
  for (const c of tc) assert.match(c, /protocol \}\)$/, c);
});
