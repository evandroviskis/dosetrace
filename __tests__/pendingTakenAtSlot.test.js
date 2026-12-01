'use strict';
// Founder's own phone, 2026-12-01 01:10 EST (defect, 02-decisoes 2026-12-01 01:12): after 2 days away,
// "Pendente de ontem" kept showing 30/11 20:00 doses he had just completed; "Concluir dose" answered
// "Nada novo registrado" and "Pular dose" did nothing. Cause: the slot matching is greedy, earliest slot
// first, and a log covers a slot up to slot + 12 h INCLUSIVE, so the Taken row written AT 20:00 was taken
// by the 08:00 slot (exactly 12 h before, never logged) and the 20:00 slot looked open again — while the
// writes (planSkipPending, the site question's questionAnswered) saw the row at 20:00 and wrote nothing.
// A row at a slot's own minute answers THAT slot first (the DV-243 rule for "no dose" rows, now for
// every row), in the Missed scan and in the pending block alike.
process.env.TZ = 'America/New_York';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { pendingFromYesterday } = require('../lib/pendingYesterday');
const { computeMissedDoses } = require('../lib/missedDoses');
const { planMarkTaken, planSkipPending } = require('../lib/markTaken');
const { slotReminderIds } = require('../lib/notificationPlan');
const { translations: T } = require('../i18n/translations');

const local = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min, 0, 0).getTime();
const proto = (over = {}) => ({ id: 7, user_id: 'u', name: 'KLOW', active: 1, type: 'recon', start_date: '2026-11-16', interval_days: 1, doses_per_day: 2, reminder_time: '08:00,20:00', created_at: '2026-11-17T01:05:37.947+00:00', ...over });
// The server's own format (space separator) and the app's ISO format.
const rows = [
  { protocol_id: 7, outcome: 'Taken', logged_at: '2026-11-30 01:00:00+00' }, // 29/11 20:00 EST
  { protocol_id: 7, outcome: 'Taken', logged_at: '2026-12-01T01:00:00.000Z' }, // 30/11 20:00 EST, written by "Concluir dose"
];
const NOW = local(2026, 12, 1, 1, 10);
const ZH = [{ tz: 'America/New_York', sinceMs: 0 }];

for (const [label, zoneHistory] of [['device zone', null], ['zone history (A-51)', ZH]]) {
  for (const reminder_time of ['08:00,20:00', '20:00,08:00']) {
    test(`${label}, ${reminder_time}: a dose completed at 20:00 leaves Pendente de ontem, even with 08:00 never logged`, () => {
      const p = proto({ reminder_time });
      const before = pendingFromYesterday({ protocols: [p], logs: rows.slice(0, 1), nowMs: NOW, zoneHistory });
      assert.deepEqual(before.map((x) => x.slotMs), [local(2026, 11, 30, 20, 0)], 'before the tap: 20:00 is pending');
      const after = pendingFromYesterday({ protocols: [p], logs: rows, nowMs: NOW, zoneHistory });
      assert.deepEqual(after, [], 'after the tap: nothing pending');
    });
  }
}

test('every slot the block offers can be written: Concluir writes a dose, Pular writes a Skipped row', () => {
  const p = proto();
  const logs = [rows[0], { protocol_id: 7, outcome: 'Taken', logged_at: '2026-11-30T13:00:00.000Z' }];
  for (const zoneHistory of [null, ZH]) {
    const list = pendingFromYesterday({ protocols: [p], logs, nowMs: NOW, zoneHistory });
    assert.equal(list.length, 1);
    for (const it of list) {
      const take = planMarkTaken({ protocol: p, todayLogs: logs, dayKey: it.dayKey, slotMs: it.slotMs, nowMs: NOW });
      assert.equal(take.alreadyTaken, false);
      assert.ok(take.insert || take.update);
      const skip = planSkipPending({ protocol: p, todayLogs: logs, dayKey: it.dayKey, slotMs: it.slotMs, nowMs: NOW });
      assert.ok(skip.insert, 'Pular dose writes a row');
    }
  }
});

test('the Missed scan agrees: the 08:00 slot is the one missed, never the 20:00 that has its row', () => {
  const p = proto();
  const out = computeMissedDoses([p], rows, local(2026, 12, 1, 9, 0), 0, { lookbackDays: 1 });
  assert.deepEqual(out.map((m) => m.scheduledAtMs), [local(2026, 11, 30, 8, 0)]);
  const zoned = computeMissedDoses([p], rows, local(2026, 12, 1, 9, 0), 0, { lookbackDays: 1, zoneHistory: ZH });
  assert.deepEqual(zoned.map((m) => m.scheduledAtMs), [local(2026, 11, 30, 8, 0)]);
});

test('a dose tapped early (19:55) for 20:00 still covers by number: one open slot of the day, no double', () => {
  const p = proto();
  const logs = [{ protocol_id: 7, outcome: 'Taken', logged_at: new Date(local(2026, 11, 30, 19, 55)).toISOString() }];
  const list = pendingFromYesterday({ protocols: [p], logs, nowMs: NOW });
  assert.ok(list.length <= 1);
});

test('the delivered reminder of a pending slot is found by its slot (follow-ups and snoozed copies too)', () => {
  const slotMs = local(2026, 11, 30, 20, 0);
  const n = (identifier, data = {}) => ({ identifier, data });
  const presented = [
    n('dose-7-2026-11-30-t1', { protocolId: 7, slotMs }),
    n('dose-7-2026-11-30-t1-f0', { protocolId: 7, slotMs }),
    n('snz-dose-7-2026-11-30-t1', { protocolId: 7, dayKey: '2026-11-30' }), // a snoozed copy: no slotMs, the id says it
    n('dose-7-2026-11-30-t0', { protocolId: 7, slotMs: local(2026, 11, 30, 8, 0) }),
    n('dose-7-2026-12-01-t1', { protocolId: 7, slotMs: local(2026, 12, 1, 20, 0) }),
    n('dose-8-2026-11-30-t1', { protocolId: 8, slotMs }),
    n('vial-7', {}),
  ];
  assert.deepEqual(slotReminderIds(presented, { protocolId: 7, dayKey: '2026-11-30', ti: 1, slotMs }),
    ['dose-7-2026-11-30-t1', 'dose-7-2026-11-30-t1-f0', 'snz-dose-7-2026-11-30-t1']);
  assert.equal(slotReminderIds(presented, { protocolId: '7', dayKey: '2026-11-30', ti: 1, slotMs }).length, 3);
});

const today = fs.readFileSync(path.join(__dirname, '..', 'screens', 'TodayScreen.js'), 'utf8');
const fnBody = (name) => {
  const i = today.indexOf(`function ${name}(`);
  return today.slice(i, today.indexOf('\n  }\n', i));
};

test('Pendente de ontem: a take or a skip clears that slot\'s delivered reminder; a skip that writes nothing says why', () => {
  assert.match(fnBody('afterPendingWrite'), /dismissDeliveredSlotReminders\(/);
  assert.match(fnBody('skipPending'), /showTakeRefused\(/);
});

test('the refusal reads naturally in 6 languages: nothing new TO log, and where the dose is (the dose log screen; the app has no Log tab)', () => {
  const want = { en: 'Nothing new to log', pt: 'Nada novo a registrar', es: 'No hay nada nuevo que registrar', fr: 'Rien de nouveau à enregistrer', de: 'Nichts Neues einzutragen', it: 'Niente di nuovo da registrare' };
  for (const [l, title] of Object.entries(want)) {
    assert.equal(T[l].notif_taken_nothing_title, title, l);
    const body = T[l].today_take_logged_body;
    assert.ok(body.includes(T[l].log_title), `${l}: names the ${T[l].log_title} screen`);
    assert.doesNotMatch(body, /\baba\b|\btab\b|pestaña|onglet|scheda/i, `${l}: no tab that does not exist`);
    assert.doesNotMatch(body, /\(/, `${l}: no aside about notifications or another device`);
  }
});
