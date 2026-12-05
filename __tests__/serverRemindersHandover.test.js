'use strict';
// Delta council 1.3.2, senior engineer B1 (2026-12-05, reproduced): the iPhone's shares were cut at one `now`
// (iosDoseShares → untilById, reported to the server) and scheduleDoseReminder rebuilt the slot list at a
// later `now` with fresh Taken / snooze state and kept the first `count` items. A slot passing `now`, or a dose
// marked / snoozed during the resync, shifted the list by one: the first slot at or after the reported limit
// was scheduled on the phone AND sent by the server. The hand-over is by the slot's time, the count only a cap.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const P = require('../lib/notificationPlan.js');

const H = 3600e3;
const slot = (id, slotMs, kind = 'main') => ({ id, slotMs, fireMs: slotMs + (kind === 'main' ? 0 : 5 * 60e3), kind });

test('B1: a slot at or after the reported limit is never scheduled on the phone, even when the list shifted', () => {
  const T = Date.UTC(2026, 11, 9, 13); // the reported limit: Dec 9 08:00 New York
  // Cut at 07:59:59 (4 items before T); rebuilt at 08:00:01 — the 07:59 slot passed, so the list moved by one.
  const rebuilt = [slot('d8-t1', T - 12 * H), slot('d8-t1-f1', T - 12 * H, 'followup'), slot('d9-t0', T), slot('d9-t0-f1', T, 'followup')];
  const kept = P.handOverSlots(rebuilt, { untilMs: T, count: 4 });
  assert.deepEqual(kept.map((s) => s.id), ['d8-t1', 'd8-t1-f1']);
});

test('B1: the count stays a cap; no limit (everything fits) keeps the count rule', () => {
  const T = 1e12;
  const list = [slot('a', T), slot('a-f1', T, 'followup'), slot('b', T + H), slot('c', T + 2 * H)];
  assert.deepEqual(P.handOverSlots(list, { untilMs: T + 10 * H, count: 3 }).map((s) => s.id), ['a', 'a-f1', 'b']);
  assert.deepEqual(P.handOverSlots(list, { untilMs: null, count: 2 }).map((s) => s.id), ['a', 'a-f1']);
  assert.deepEqual(P.handOverSlots(list, { untilMs: T + H, count: 0 }), []);
});

test('B1: the iPhone resync hands each protocol its own limit (untilById, else the reported window bound)', () => {
  const n = fs.readFileSync(path.join(__dirname, '..', 'lib/notifications.js'), 'utf8');
  assert.match(n, /scheduleDoseReminder\(p, shares \? \(shares\.counts\[p\.id\] \|\| 0\) : b\.perProtocol, b\.windowDays, \{ windowEnd: end, untilMs: shares \? \(\(shares\.untilById \|\| \{\}\)\[p\.id\] \?\? doseBoundMs\) : null \}\)/);
  assert.match(n, /handOverSlots\(slots, \{ untilMs: Platform\.OS === 'ios' \? untilMs : null, count: maxNotifs \}\)/);
});
