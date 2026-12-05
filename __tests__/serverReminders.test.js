'use strict';
// Server-sent iPhone reminders (AD-87 B) — docs/specs/server-reminders.md SR-1..SR-22.
// The server plan (supabase/functions/send-reminders/plan.js) runs on a UTC host, as in production;
// the phone's side runs in the phone's zone. Node re-reads process.env.TZ when it is set, so each
// helper below switches the zone around its own calls.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFn, read, sliceBlock } = require('./helpers/extractFn');

const ROOT = path.join(__dirname, '..');
const S = require('../supabase/functions/send-reminders/plan.js');
const plan = require('../lib/notificationPlan');
const SR = require('../lib/serverReminders');
const M = require('../lib/mealReminders');
const FT = require('../lib/foodThread');
const { protocolDisplayName } = require('../lib/protocolName');
const { decimalText, unitText } = require('../lib/localeFormat');
const { pluralKey } = require('../lib/plural');
const { generate, OUT } = require('../scripts/gen-server-reminders.cjs');

function loadTranslations() {
  const src = fs.readFileSync(path.join(ROOT, 'i18n/translations.js'), 'utf8');
  const mod = { exports: {} };
  new Function('module', 'exports', src.replace(/export\s+const/g, 'const') + '\nmodule.exports = { translations };')(mod, mod.exports);
  return mod.exports.translations;
}
const TR = loadTranslations();
const LANGS = ['en', 'es', 'pt', 'fr', 'de', 'it'];
const tOf = (lang) => Object.assign((k) => (TR[lang] && TR[lang][k]) || TR.en[k] || k, { language: lang });
const fill = loadFn('lib/notifications.js', 'function fill(', 'fill');
const formatList = loadFn('lib/notifications.js', 'function formatList(', 'formatList');

function inZone(tz, fn) {
  const prev = process.env.TZ;
  process.env.TZ = tz;
  try { return fn(); } finally { process.env.TZ = prev; }
}
const server = (fn) => inZone('UTC', fn);
const MIN = 60000, HOUR = 3600000, DAY = 86400000;
const TOKEN = 'ExponentPushToken[test-iphone]';

// The phone's full iPhone plan at `nowMs` in `tz` (the real allocation + the real report builder).
function phonePlan({ tz, nowMs, protocols, total = 40, windowDays = 10, persistent = false }) {
  return inZone(tz, () => {
    const now = new Date(nowMs);
    const slotsById = {};
    for (const p of protocols) slotsById[p.id] = plan.doseSlots({ protocol: p, now, windowDays, persistent, wholeSlots: true });
    const shares = plan.allocateSoonest(slotsById, total, nowMs);
    const kept = [];
    for (const p of protocols) for (const s of slotsById[p.id].slice(0, shares.counts[p.id])) kept.push({ ...s, pid: p.id });
    const report = SR.buildPlanReport({
      token: TOKEN, timezone: tz, language: 'en', permission: 'granted', protocols,
      untilById: shares.untilById, doseBound: SR.windowBoundMs(now, windowDays),
      summaryUntil: SR.windowBoundMs(now, 7), foodUntil: SR.windowBoundMs(now, 7),
    });
    return { kept, report, shares, slotsById };
  });
}
// The cloud rows of the phone's protocols (uuid id), the report's dose_until keyed by them.
const cloud = (p) => ({ ...p, id: p.remote_id, active: true });
function deviceOf(report, extra = {}) {
  return { ...report, user_id: 'u1', ...extra };
}
// Runs the sender every `stepMin` minutes from `fromMs` to `toMs`; returns every item it sent.
function runServer({ device, protocols, prefs = {}, logs = [], fromMs, toMs, stepMin = 5, food = null }) {
  return server(() => {
    const sent = new Set();
    const out = [];
    for (let now = Math.ceil(fromMs / (stepMin * MIN)) * stepMin * MIN; now <= toMs; now += stepMin * MIN) {
      const items = S.planDevice({ device, protocols, logs, prefs, food, nowMs: now });
      const { send, skip } = S.dueItems(items, now, sent);
      for (const it of [...send, ...skip]) sent.add(it.key);
      out.push(...send.map((it) => ({ ...it, sentAt: now })));
    }
    return out;
  });
}

const daily = (n, times, extra = {}) => ({ id: n, remote_id: `00000000-0000-4000-8000-00000000000${n}`, user_id: 'u1', name: `P${n}`, reminder_time: times, interval_days: 1, start_date: '2026-11-01', dose: 2.5, dose_unit: 'mg', type: 'oral', ...extra });

// ── SR-3 / SR-4 / SR-5: hand-over, no duplicate, no gap ─────────────────────────────────────────
for (const n of [1, 3, 6]) {
  for (const persistent of [false, true]) {
    test(`SR-3: ${n} protocol(s)${persistent ? ' with repeats' : ''}, app never reopened → exactly one notification per slot (phone up to the point, server after it)`, () => {
      const tz = 'America/New_York';
      const ps = Array.from({ length: n }, (_, i) => daily(i + 1, i % 2 ? '08:00,20:00' : '09:30'));
      const T0 = inZone(tz, () => new Date(2026, 11, 1, 7, 2).getTime());
      const { kept, report } = phonePlan({ tz, nowMs: T0, protocols: ps, total: 40, persistent });
      const end = T0 + 13 * DAY;
      const sent = runServer({ device: deviceOf(report), protocols: ps.map(cloud), prefs: { persistent_reminders: persistent }, fromMs: T0, toMs: end });
      // Every expected reminder (each due slot, its repeats when on) between T0 and the end.
      const expected = new Map();
      inZone(tz, () => {
        for (const p of ps) for (const s of plan.doseSlots({ protocol: p, now: new Date(T0), windowDays: 13, persistent, wholeSlots: true })) {
          if (s.fireMs <= end) expected.set(`${p.id}:${s.id}`, 0);
        }
      });
      for (const k of kept) expected.set(`${k.pid}:${k.id}`, (expected.get(`${k.pid}:${k.id}`) || 0) + 1);
      for (const it of sent.filter((i) => i.kind === 'dose' || i.kind === 'followup')) {
        const local = it.data.origId;
        expected.set(`${it.data.protocolId}:${local}`, (expected.get(`${it.data.protocolId}:${local}`) || 0) + 1);
        assert.equal(it.sentAt, it.momentMs, `sent on its moment (${local})`);
      }
      const bad = [...expected].filter(([, c]) => c !== 1);
      assert.deepEqual(bad, [], 'each reminder exactly once');
      assert.ok(sent.some((i) => i.kind === 'dose'), 'the server took over');
      assert.ok(sent.some((i) => i.kind === 'summary'), 'and the morning summary after its 7 days');
    });
  }
}

test('SR-4: the iPhone share holds whole slots — a slot and its +5/+10 repeats together — and "planned until" is the first slot left out', () => {
  const tz = 'America/New_York';
  const ps = [1, 2, 3].map((i) => daily(i, '08:00,14:00,20:00'));
  const T0 = inZone(tz, () => new Date(2026, 11, 1, 6, 0).getTime());
  const { kept, shares, slotsById } = phonePlan({ tz, nowMs: T0, protocols: ps, total: 44, persistent: true });
  const bySlot = new Map();
  for (const k of kept) { const base = `${k.pid}:${k.dayKey}:${k.ti}`; bySlot.set(base, (bySlot.get(base) || 0) + 1); }
  for (const [slot, c] of bySlot) assert.equal(c, 3, `${slot} is whole`);
  assert.equal(kept.length, 42, '14 whole slots of 3 fit in 44');
  for (const p of ps) {
    const left = slotsById[p.id].slice(shares.counts[p.id]);
    assert.equal(shares.untilById[p.id], left.length ? Math.min(...left.map((s) => s.slotMs)) : null);
    for (const k of kept.filter((x) => x.pid === p.id)) assert.ok(k.slotMs < shares.untilById[p.id]);
  }
});

test('SR-5: the app opened again → the new report moves "planned until" and the server sends nothing more for that period; a slot it already sent is never sent twice', () => {
  const tz = 'America/New_York';
  const ps = [daily(1, '08:00')];
  const T0 = inZone(tz, () => new Date(2026, 11, 1, 7, 0).getTime());
  const first = phonePlan({ tz, nowMs: T0, protocols: ps, total: 3 }); // the phone holds 3 days
  const reopen = T0 + 4 * DAY + 2 * HOUR; // day 5, 09:00: the server sent days 4 and 5
  const before = runServer({ device: deviceOf(first.report), protocols: ps.map(cloud), fromMs: T0, toMs: reopen });
  assert.deepEqual(before.map((i) => i.data.dayKey), ['2026-12-04', '2026-12-05']);
  const again = phonePlan({ tz, nowMs: reopen, protocols: ps, total: 3 });
  // The same claims carry over (one send record per slot).
  const after = server(() => {
    const sent = new Set(before.map((i) => i.key));
    const out = [];
    for (let now = reopen; now <= reopen + 3 * DAY; now += 5 * MIN) {
      const { send, skip } = S.dueItems(S.planDevice({ device: deviceOf(again.report), protocols: ps.map(cloud), prefs: {}, nowMs: now }), now, sent);
      for (const it of [...send, ...skip]) sent.add(it.key);
      out.push(...send);
    }
    return out;
  });
  assert.deepEqual(after, [], 'the phone holds the next 3 days again');
});

// ── SR-6: the phone's rules ─────────────────────────────────────────────────────────────────────
test('SR-6: due days, every time, a finite course, every-N-days, Taken / Skipped slots and repeats follow the phone', () => {
  const tz = 'Europe/Lisbon';
  const T = inZone(tz, () => new Date(2026, 11, 10, 0, 1).getTime());
  const ps = [
    daily(1, '08:00,20:00'),
    daily(2, '21:30', { interval_days: 3, start_date: '2026-12-01', schedule_total: 4 }), // 1, 4, 7, 10 Dec: today is the last
    daily(3, '07:15', { interval_days: 2, start_date: '2026-12-01' }),                     // odd days only: not today
    daily(4, null),                                                                       // no time: no reminder
  ];
  const device = { expo_token: TOKEN, timezone: tz, language: 'en', dose_until: {}, summary_until: T - DAY, food_until: T - DAY };
  for (const p of ps) device.dose_until[p.remote_id] = { u: T, l: p.id };
  const logs = [{ protocol_id: ps[0].remote_id, outcome: 'Skipped', logged_at: inZone(tz, () => new Date(2026, 11, 10, 8, 0).toISOString()) }];
  const items = server(() => S.planDevice({ device, protocols: ps.map(cloud), logs, prefs: { persistent_reminders: true }, nowMs: T }));
  const doseIds = items.filter((i) => i.kind !== 'summary').map((i) => i.data.origId).sort();
  // The phone's own plan for the same day (the 08:00 slot handled by its Skipped row).
  const phone = inZone(tz, () => {
    const out = [];
    for (const p of ps) {
      const handled = plan.handledSlotIndexes({ reminderTime: p.reminder_time, logs: logs.map((l) => ({ ...l, protocol_id: p.id === 1 ? 1 : -1 })), protocolId: p.id, dayKey: '2026-12-10' });
      for (const s of plan.doseSlots({ protocol: p, now: new Date(T), windowDays: 1, persistent: true, handledToday: handled, wholeSlots: true })) out.push({ id: s.id, fireMs: s.fireMs });
    }
    return out;
  });
  assert.deepEqual(doseIds, phone.map((s) => s.id).sort());
  for (const it of items.filter((i) => i.kind !== 'summary')) assert.equal(it.momentMs, phone.find((s) => s.id === it.data.origId).fireMs, it.data.origId);
  assert.ok(!doseIds.some((id) => id.startsWith('dose-1-2026-12-10-t0')), 'the skipped slot gets nothing');
  assert.ok(doseIds.includes('dose-2-2026-12-10-t0'), 'the 4th of 4 still reminds');
  // Without persistent reminders: no repeats.
  const plain = server(() => S.planDevice({ device, protocols: ps.map(cloud), logs: [], prefs: {}, nowMs: T }));
  assert.ok(plain.every((i) => i.kind !== 'followup'));
  // The course is over the next time it is due: nothing.
  const later = server(() => S.planDevice({ device, protocols: ps.map(cloud), prefs: {}, nowMs: T + 3 * DAY }));
  assert.ok(!later.some((i) => i.protocolId === ps[1].remote_id));
});

test('SR-6: ended, deleted and purged protocols are never read (the sender asks only for active, not deleted, not purged rows)', () => {
  const src = read('supabase/functions/send-reminders/index.ts');
  assert.match(src, /\.eq\('active', true\)\.is\('deleted_at', null\)\.is\('purged_at', null\)/);
  assert.match(src, /from\('dose_logs'\)|'dose_logs'/);
});

// ── SR-7 / SR-8: the phone's words ──────────────────────────────────────────────────────────────
test('SR-7: same title, body, follow-up, decimal and unit, translated compound name and morning summary as the phone, in all 6 languages', () => {
  const tz = 'America/Sao_Paulo';
  const T = inZone(tz, () => new Date(2026, 11, 10, 0, 1).getTime());
  const ps = [
    daily(1, '08:00', { compound_id: 'lyo_bpc_157', type: 'recon', dose: 0.25, dose_unit: 'mg' }),
    daily(2, '09:00', { name: 'Vitamina D', dose: 5000, dose_unit: 'IU' }),
    daily(3, '10:00', { compound_id: 'oral_creatine', dose: 1.5, dose_unit: 'g' }),
    daily(4, '11:00', { name: 'Zinco', dose: null, dose_unit: null }),
  ];
  for (const lang of LANGS) {
    const device = { expo_token: TOKEN, timezone: tz, language: lang, dose_until: {}, summary_until: T - DAY, food_until: T - DAY };
    for (const p of ps) device.dose_until[p.remote_id] = { u: T, l: p.id };
    const items = server(() => S.planDevice({ device, protocols: ps.map(cloud), prefs: { persistent_reminders: true }, nowMs: T }));
    const t = tOf(lang);
    for (const p of ps) {
      const vars = { dose: p.dose ? decimalText(p.dose, lang) : '', unit: p.dose_unit ? unitText(p.dose_unit, lang) : '' };
      const main = items.find((i) => i.kind === 'dose' && i.data.protocolId === p.id);
      const rep = items.find((i) => i.kind === 'followup' && i.data.protocolId === p.id);
      assert.equal(main.title, protocolDisplayName(p, t), `${lang} title ${p.id}`);
      assert.equal(main.body, fill(t('notif_dose_body'), vars), `${lang} body ${p.id}`);
      assert.equal(rep.body, fill(t('notif_followup_body'), vars), `${lang} follow-up ${p.id}`);
    }
    const sum = items.find((i) => i.kind === 'summary');
    assert.equal(sum.title, t('notif_morning_title'));
    assert.equal(sum.body, fill(t('notif_morning_due_body'), { list: formatList(ps.map((p) => protocolDisplayName(p, t))) }), `${lang} summary`);
  }
  // A quiet day: "next dose in N days" / "tomorrow", as the phone says it.
  const weekly = [daily(5, '08:00', { interval_days: 7, start_date: '2026-12-04' })];
  const dev = { expo_token: TOKEN, timezone: tz, language: 'pt', dose_until: { [weekly[0].remote_id]: { u: T, l: 5 } }, summary_until: T - DAY };
  const q = server(() => S.planDevice({ device: dev, protocols: weekly.map(cloud), prefs: {}, nowMs: T }));
  assert.equal(q.find((i) => i.kind === 'summary').body, fill(tOf('pt')('notif_morning_next1_body'), {}), '10 Dec: next dose tomorrow (11 Dec)');
});

test('SR-7: the server text is generated from the app (lib/ + i18n), never hand-kept — the generated file is up to date', () => {
  assert.equal(fs.readFileSync(OUT, 'utf8'), generate(), 'run: node scripts/gen-server-reminders.cjs');
  const { STRINGS } = require('../supabase/functions/send-reminders/shared.gen.js');
  for (const lang of LANGS) {
    for (const k of ['notif_dose_body', 'notif_followup_body', 'notif_dose_title_private', 'notif_morning_title', 'notif_morning_due_body', 'notif_morning_due_private', 'notif_morning_due_private_one', 'notif_morning_next1_body', 'notif_morning_next_body', 'notif_food_title', 'notif_food_body', 'notif_meal_so_far', 'lyo_bpc_157']) {
      assert.equal(STRINGS[lang][k], TR[lang][k], `${lang}.${k}`);
    }
  }
  assert.doesNotMatch(read('supabase/functions/send-reminders/index.ts'), /const STRINGS|MEAL_STRINGS/, 'no hand-kept copy of the words');
});

test('SR-8: "Show names in notifications" off → no compound name anywhere (title, morning summary, data); on → the phone\'s name; the rule is one constant', () => {
  const tz = 'America/New_York';
  const T = inZone(tz, () => new Date(2026, 11, 10, 0, 1).getTime());
  const ps = [daily(1, '08:00', { compound_id: 'lyo_bpc_157' }), daily(2, '09:00', { name: 'Tirzepatide secret' })];
  const device = { expo_token: TOKEN, timezone: tz, language: 'en', dose_until: {}, summary_until: T - DAY };
  for (const p of ps) device.dose_until[p.remote_id] = { u: T, l: p.id };
  const off = server(() => S.planDevice({ device, protocols: ps.map(cloud), prefs: { notif_show_names: false }, nowMs: T }));
  const text = JSON.stringify(off);
  assert.doesNotMatch(text, /BPC|Tirzepatide/);
  for (const it of off.filter((i) => i.kind === 'dose')) assert.equal(it.title, 'Dose reminder');
  assert.equal(off.find((i) => i.kind === 'summary').body, fill(TR.en[pluralKey('notif_morning_due_private', 2, 'en')], { n: 2 }));
  const on = server(() => S.planDevice({ device, protocols: ps.map(cloud), prefs: {}, nowMs: T }));
  assert.equal(on.find((i) => i.data.protocolId === 1).title, 'BPC-157');
  for (const it of on) assert.doesNotMatch(JSON.stringify(it.data), /BPC|Tirzepatide/, 'never a name in the data');
  // Question 1 option B is one line: the rule 'never' hides the name even with the switch on.
  assert.equal(S.SERVER_NAME_RULE, 'setting');
  const never = server(() => S.planDevice({ device, protocols: ps.map(cloud), prefs: {}, nowMs: T, nameRule: 'never' }));
  assert.doesNotMatch(JSON.stringify(never), /BPC|Tirzepatide/);
});

// ── SR-9: the switches ──────────────────────────────────────────────────────────────────────────
test('SR-9: Silent mode → nothing; dose reminders off → no dose reminder and no morning summary; food reminder off → no food question', () => {
  const tz = 'America/New_York';
  const T = inZone(tz, () => new Date(2026, 11, 10, 0, 1).getTime());
  const ps = [daily(1, '08:00')];
  const device = { expo_token: TOKEN, timezone: tz, language: 'en', dose_until: { [ps[0].remote_id]: { u: T, l: 1 } }, summary_until: T, food_until: T };
  const food = { rcStart: '2026-12-01', closedDays: [], entries: [], access: { canLog: true, mode: 'premium' } };
  const all = (prefs) => server(() => S.planDevice({ device, protocols: ps.map(cloud), prefs, food, nowMs: T })).map((i) => i.kind).sort();
  assert.deepEqual(all({}), ['dose', 'food', 'summary']);
  assert.deepEqual(all({ silent_mode: true }), []);
  assert.deepEqual(all({ dose_reminders: false }), ['food']);
  assert.deepEqual(all({ food_reminders: false }), ['dose', 'summary']);
  // Read at every run from the account (reminder_prefs), never from the report.
  assert.match(read('supabase/functions/send-reminders/index.ts'), /rpc\('reminder_prefs'/);
});

// ── SR-10: buttons, taps, payload ───────────────────────────────────────────────────────────────
test('SR-10: the payload carries type, the phone\'s protocol id, day, slot, slot time, injectable flag and the phone\'s own id; the category is the phone\'s', () => {
  const tz = 'America/New_York';
  const T = inZone(tz, () => new Date(2026, 11, 10, 0, 1).getTime());
  const ps = [daily(7, '08:00', { type: 'recon', interval_days: 1 }), daily(8, '09:00', { interval_days: 3, start_date: '2026-12-01' })];
  const device = { expo_token: TOKEN, timezone: tz, language: 'en', dose_until: { [ps[0].remote_id]: { u: T, l: 7 }, [ps[1].remote_id]: { u: T, l: 8 } } };
  const items = server(() => S.planDevice({ device, protocols: ps.map(cloud), prefs: { persistent_reminders: true }, nowMs: T }));
  const inj = items.find((i) => i.data.protocolId === 7 && i.kind === 'dose');
  const slotMs = inZone(tz, () => new Date(2026, 11, 10, 8, 0).getTime());
  assert.deepEqual(inj.data, { type: 'dose_reminder', protocolId: 7, dayKey: '2026-12-10', ti: 0, slotMs, inj: true, origId: 'dose-7-2026-12-10-t0', server: 1 });
  assert.equal(inj.categoryId, 'dose-reminder-inj', 'Taken opens the app (S-25)');
  const rep = items.find((i) => i.data.protocolId === 7 && i.kind === 'followup');
  assert.equal(rep.data.type, 'dose_followup');
  assert.equal(rep.data.origId, 'dose-7-2026-12-10-t0-f0');
  assert.equal(items.find((i) => i.data.protocolId === 8).categoryId, 'dose-reminder-long', 'less than daily: also Tomorrow');
  const msg = S.expoMessage(inj, TOKEN, slotMs);
  assert.equal(msg.categoryId, 'dose-reminder-inj');
  assert.equal(msg.priority, 'high');
  assert.equal(msg.sound, 'default');
  // A remote notification (Apple's own id) routes and acts like the local one.
  const remote = (data, action = 'expo.modules.notifications.actions.DEFAULT') => ({ actionIdentifier: action, notification: { date: 1, request: { identifier: 'A1B2-apple', content: { data }, trigger: { type: 'push' } } } });
  const tgt = plan.notifTapTarget(remote(inj.data), 5);
  assert.deepEqual(tgt, { screen: 'MainTabs', params: { screen: 'Today', params: { focusDose: { protocolId: 7, dayKey: '2026-12-10', ti: 0, slotMs, nonce: 5 } } } });
  // iOS may leave the data only in the push payload.
  const payloadOnly = { actionIdentifier: 'x', notification: { request: { identifier: 'z', content: { data: {} }, trigger: { type: 'push', payload: { body: inj.data } } } } };
  assert.equal(plan.notifTapTarget(payloadOnly, 5).params.params.focusDose.protocolId, 7);
  assert.equal(plan.notifTapTarget(remote(inj.data, 'SNOOZE_HOUR'), 5), null, 'snooze stays a shortcut');
  // Mark complete and the snooze read the phone's id from data.origId.
  const act = read('lib/notificationActions.js');
  assert.match(act, /const data = notifData\(request\);/);
  assert.match(act, /parseDoseId\(r\.data\.origId \|\| r\.id\)/);
  assert.match(sliceBlock(read('lib/notifications.js'), 'async function snoozeNotificationLocked('), /const origId = data\.origId \|\| request\.identifier;/);
  // Answering in the app clears a delivered server reminder of that slot too.
  assert.deepEqual(plan.slotReminderIds([{ identifier: 'apple-1', data: { origId: 'dose-7-2026-12-10-t0', slotMs } }], { protocolId: 7, dayKey: '2026-12-10', ti: 0, slotMs }), ['apple-1']);
  // Food: Log it / Nothing else today on the server question too.
  const fd = { expo_token: TOKEN, timezone: tz, language: 'en', dose_until: {}, food_until: T };
  const f = server(() => S.planDevice({ device: fd, protocols: [], prefs: {}, food: { rcStart: '2026-12-01', closedDays: [], entries: [], access: null }, nowMs: T }));
  assert.equal(f[0].categoryId, 'food-evening');
  assert.deepEqual(f[0].data, { type: 'food_log', dayKey: '2026-12-10', origId: 'food-log-2026-12-10', server: 1 });
  assert.equal(plan.foodReminderDay(f[0].data.origId, f[0].data), '2026-12-10');
  // The morning summary has no buttons.
  const sum = server(() => S.planDevice({ device: { ...fd, summary_until: T }, protocols: ps.map(cloud), prefs: {}, nowMs: T })).find((i) => i.kind === 'summary');
  assert.equal(sum.categoryId, null);
  assert.equal(S.expoMessage(sum, TOKEN, T).categoryId, undefined);
});

test('SR-10: a protocol the report did not list (no local id) is still reminded, with a plain tap that opens Today and no buttons', () => {
  const tz = 'America/New_York';
  const T = inZone(tz, () => new Date(2026, 11, 10, 0, 1).getTime());
  const p = daily(9, '08:00');
  const device = { expo_token: TOKEN, timezone: tz, language: 'en', dose_until: { other: { u: T, l: 1 } } };
  const items = server(() => S.planDevice({ device, protocols: [cloud(p)], prefs: {}, nowMs: T }));
  assert.equal(items.length, 1);
  assert.equal(items[0].categoryId, null);
  assert.equal(items[0].data.protocolId, undefined);
  assert.deepEqual(plan.notifTapTarget({ notification: { request: { content: { data: items[0].data } } } }, 1), { screen: 'MainTabs', params: { screen: 'Today' } });
});

// ── SR-11: the food question ────────────────────────────────────────────────────────────────────
test('SR-11: the food question only while a check is open, not on a closed day, at 20:00 local, only while the log is open (Premium, free days, grace week); locked → nothing; unknown → kept', () => {
  const tz = 'America/New_York';
  const T = inZone(tz, () => new Date(2026, 11, 10, 0, 1).getTime());
  const device = { expo_token: TOKEN, timezone: tz, language: 'en', dose_until: {}, food_until: T, meal_until: T };
  const run = (food, prefs = {}) => server(() => S.planDevice({ device, protocols: [], prefs, food, nowMs: T }));
  const open = (extra = {}) => ({ rcStart: '2026-11-01', closedDays: [], entries: [], access: null, ...extra });
  const q = run(open());
  assert.equal(q.length, 1);
  assert.equal(q[0].momentMs, inZone(tz, () => new Date(2026, 11, 10, 20, 0).getTime()));
  assert.equal(q[0].title, TR.en.notif_food_title);
  assert.equal(q[0].body, TR.en.notif_food_body);
  assert.equal(run(open({ closedDays: ['2026-12-10'] })).length, 0, 'the day was closed');
  assert.equal(run({ rcStart: null }).length, 0, 'no open check');
  assert.equal(run(open({ access: { canLog: false, mode: 'locked' } })).length, 0, 'locked');
  assert.equal(run(open({ access: { canLog: true, mode: 'free_days', until: '2026-12-09' } })).length, 0, 'past the last open day');
  assert.equal(run(open({ access: { canLog: true, mode: 'premium' } })).length, 1);
  // Day 40 of the check: no day-21 cut-off (FL-42).
  assert.equal(run(open({ rcStart: '2026-10-31' })).length, 1);
  // The access rule is the phone's (lib/foodThread foodLogAccess) on the server's rows.
  server(() => {
    const nowMs = Date.parse('2026-12-10T15:00:00Z');
    const cases = [
      [{ state: 'active', expiresMs: null }, [], null],
      [{ state: 'inactive', expiresMs: null }, ['2026-12-08'], null],
      [{ state: 'inactive', expiresMs: null }, ['2026-11-20'], null],
      [{ state: 'inactive', expiresMs: Date.parse('2026-12-06T12:00:00Z') }, ['2026-11-01'], null],
      [{ state: 'inactive', expiresMs: null }, [], { created_at: '2026-12-09T03:30:00Z', entry_date: '2026-12-09' }],
    ];
    for (const [rc, markers, first] of cases) {
      const got = S.foodAccess({ rc, rcStart: '2026-12-03', markerDays: markers, firstTyped: first, tz, nowMs });
      const typed = first ? ['2026-12-08'] : []; // 03:30 UTC = 22:30 the day before in New York
      const { firstUse } = FT.freeStartDay({ markerDays: markers, typedDays: typed });
      const want = FT.foodLogAccess({ premium: rc.state === 'active', firstUse, premiumEndedOn: rc.expiresMs ? '2026-12-06' : null, rcStart: { date: '2026-12-03' }, todayISO: '2026-12-10' });
      assert.deepEqual(got, want, JSON.stringify([rc, markers, first]));
    }
    assert.equal(S.foodAccess({ rc: null, rcStart: '2026-12-03', tz, nowMs }), null, 'RevenueCat unknown → keep the plan');
  });
  assert.deepEqual(S.entitlementInfo({ subscriber: { entitlements: { 'DoseTrace Pro': { expires_date: '2099-01-01T00:00:00Z' } } } }, Date.now()).state, 'active');
  assert.deepEqual(S.entitlementInfo({ subscriber: { entitlements: {} } }, Date.now()).state, 'inactive');
});

test('SR-11 / MR: meal times chosen → the server sends the phone\'s meal reminders (the day\'s last after food_until, the others after meal_until), with the day\'s totals', () => {
  const tz = 'America/New_York';
  const T = inZone(tz, () => new Date(2026, 11, 10, 0, 1).getTime());
  const meals = { plan: 'three' };
  const device = { expo_token: TOKEN, timezone: tz, language: 'pt', dose_until: {}, food_until: T + 2 * DAY, meal_until: T };
  const lunch = { entry_date: '2026-12-10', created_at: inZone(tz, () => new Date(2026, 11, 10, 12, 40).toISOString()), kcal: 650, protein_g: 45, source: 'ai' };
  const items = server(() => S.planDevice({ device, protocols: [], prefs: { food_meals: meals }, food: { rcStart: '2026-12-01', closedDays: [], entries: [lunch], access: null }, nowMs: T }));
  // Phone's plan for the same day: breakfast and lunch (dinner is the day's last, planned by the phone
  // 7 days ahead → food_until; lunch was logged in its window → skipped).
  const want = inZone(tz, () => M.mealReminderPlan({ meals: M.presetMeals('three'), days: ['2026-12-10'], todayKey: '2026-12-10', nowMs: T, entries: [lunch] }).filter((i) => !i.last));
  assert.deepEqual(items.map((i) => i.data.origId), want.map((i) => i.id));
  for (const it of items) {
    const w = want.find((x) => x.id === it.data.origId);
    assert.equal(it.momentMs, w.fireMs);
    const c = M.mealReminderContent({ t: tOf('pt'), language: 'pt', item: w, totals: M.mealDayTotals([lunch], '2026-12-10'), plan: null });
    assert.equal(it.title, c.title);
    assert.equal(it.body, c.body);
    assert.equal(it.categoryId, c.category);
  }
});

// ── SR-12: time zones and clock changes ─────────────────────────────────────────────────────────
test('SR-12: every server moment is the moment the phone\'s JavaScript gives the same wall time — 5 zones, around every clock change of 2026–2027', () => {
  const zones = ['America/New_York', 'Europe/Lisbon', 'America/Sao_Paulo', 'Australia/Sydney', 'America/Santiago'];
  const days = [];
  for (let d = Date.UTC(2026, 0, 1); d < Date.UTC(2027, 11, 31); d += DAY) days.push(new Date(d));
  for (const tz of zones) {
    let checked = 0;
    for (const day of days) {
      for (const [h, m] of [[0, 0], [0, 30], [1, 30], [2, 30], [3, 0], [8, 0], [23, 59]]) {
        const wall = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), h, m);
        const phone = inZone(tz, () => new Date(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), h, m).getTime());
        assert.equal(S.instantOf(wall, tz), phone, `${tz} ${day.toISOString().slice(0, 10)} ${h}:${m}`);
        checked++;
      }
    }
    assert.ok(checked > 5000);
  }
});

test('SR-12: 08:00 stays 08:00 local across a daylight-saving change; a time that happens twice fires once', () => {
  const tz = 'America/New_York';
  const p = daily(1, '08:00,01:30', { start_date: '2026-10-01' });
  const T0 = inZone(tz, () => new Date(2026, 10, 1, 0, 0).getTime() - DAY); // 31 Oct; clocks go back 1 Nov 02:00
  const device = { expo_token: TOKEN, timezone: tz, language: 'en', dose_until: { [p.remote_id]: { u: T0, l: 1 } } };
  const sent = runServer({ device, protocols: [cloud(p)], fromMs: T0, toMs: T0 + 3 * DAY, stepMin: 5 });
  const local = sent.map((i) => inZone(tz, () => { const d = new Date(i.momentMs); return `${plan.ymd(d)} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; }));
  assert.deepEqual(local.filter((x) => x.endsWith('8:00')), ['2026-10-31 8:00', '2026-11-01 8:00', '2026-11-02 8:00']);
  assert.equal(local.filter((x) => x === '2026-11-01 1:30').length, 1, 'the repeated 01:30 fires once');
});

// ── SR-13 / SR-14: on time, once, never a pile ──────────────────────────────────────────────────
test('SR-13 / SR-14: due within the minute, one send record per item; a phone back after hours gets one reminder per slot, never a stale pile; expiry and time-to-live', () => {
  const tz = 'America/New_York';
  const p = daily(1, '08:00,20:00');
  const T = inZone(tz, () => new Date(2026, 11, 10, 0, 1).getTime());
  const device = { expo_token: TOKEN, timezone: tz, language: 'en', dose_until: { [p.remote_id]: { u: T, l: 1 } }, summary_until: T };
  const at = (h, m) => inZone(tz, () => new Date(2026, 11, 10, h, m).getTime());
  const items = server(() => S.planDevice({ device, protocols: [cloud(p)], prefs: { persistent_reminders: true }, nowMs: at(8, 0) }));
  const d1 = S.dueItems(items, at(8, 0));
  assert.deepEqual(d1.send.map((i) => i.kind).sort(), ['dose', 'summary']);
  // Expo down from 08:00 to 10:00: at 10:00 one reminder for the 08:00 slot (its last repeat), none twice.
  const d2 = S.dueItems(items, at(10, 0));
  const slot = d2.send.filter((i) => i.group.endsWith(':t0'));
  assert.equal(slot.length, 1);
  assert.equal(slot[0].data.origId, 'dose-1-2026-12-10-t0-f1');
  assert.equal(d2.skip.length, 2);
  // Already claimed → nothing.
  assert.equal(S.dueItems(items, at(10, 0), new Set(items.map((i) => i.key))).send.length, 0);
  // Expiry: the dose at slot + 12 h, the summary at 12:00, the food question at 23:59.
  const main = items.find((i) => i.data.origId === 'dose-1-2026-12-10-t0');
  assert.equal(main.expiresMs, at(20, 0));
  assert.equal(S.dueItems(items, at(20, 0)).send.filter((i) => i.group.endsWith(':t0')).length, 0, 'expired');
  assert.equal(items.find((i) => i.kind === 'summary').expiresMs, at(12, 0));
  assert.equal(S.expoMessage(main, TOKEN, at(8, 0)).ttl, 12 * 3600);
  const food = server(() => S.planDevice({ device: { ...device, food_until: T }, protocols: [], prefs: {}, food: { rcStart: '2026-12-01', closedDays: [], entries: [], access: null }, nowMs: T }))[0];
  assert.equal(food.expiresMs, at(23, 59));
  // Keys: one per token, kind, protocol, day, slot and repeat; no token in it.
  const keys = items.map((i) => i.key);
  assert.equal(new Set(keys).size, keys.length);
  for (const k of keys) assert.ok(!k.includes(TOKEN) && k.startsWith(S.tokenHash(TOKEN)));
  assert.notEqual(S.tokenHash(TOKEN), S.tokenHash(TOKEN + 'x'));
  // One run at a time (database claim) and one send record per item claimed before sending.
  const idx = read('supabase/functions/send-reminders/index.ts');
  assert.match(idx, /rpc\('claim_send_reminders'\)/);
  assert.match(idx, /upsert\(part\.map\(\(w\) => rec\(w\)\), \{ onConflict: 'dedupe_key', ignoreDuplicates: true \}\)\.select\('dedupe_key'\)/);
  assert.match(idx, /release\.push\(part\[i\]\.item\.key\)/, 'not accepted by Expo → released, retried next minute');
});

// ── SR-15: dead tokens ──────────────────────────────────────────────────────────────────────────
test('SR-15: a token Expo / Apple reports as gone (send answer or receipt) is deleted; never for age alone', () => {
  const slice = [{ to: 'a' }, { to: 'b' }, { to: 'c' }];
  assert.deepEqual(S.deadTokens(slice, [{ status: 'ok' }, { status: 'error', details: { error: 'DeviceNotRegistered' } }, { status: 'error', details: { error: 'MessageRateExceeded' } }]), ['b']);
  assert.deepEqual(S.deadFromReceipts([{ ticket_id: 't1', expo_token: 'a' }, { ticket_id: 't2', expo_token: 'b' }], { t1: { status: 'error', details: { error: 'DeviceNotRegistered' } }, t2: { status: 'ok' } }), ['a']);
  const idx = read('supabase/functions/send-reminders/index.ts');
  assert.match(idx, /from\('push_tokens'\)\.delete\(\)\.in\('expo_token', dead\)/);
  assert.doesNotMatch(idx, /updated_at'?, ?['"]?lt|older than|stale token/i, 'no deletion by age');
  const sql = read('supabase/migrations/20261205200000_server_reminders.sql');
  assert.match(sql, /references public\.push_tokens \(user_id, expo_token\) on delete cascade/, 'the report goes with its token');
});

// ── SR-16: leaving ──────────────────────────────────────────────────────────────────────────────
test('SR-16: sign-out removes the token (and so the report), account deletion cascades, a replaced phone and permission off get nothing; registering never asks', () => {
  assert.match(sliceBlock(read('lib/notifications.js'), 'export async function removePushToken('), /from\('push_tokens'\)\.delete\(\)\.eq\('expo_token', tk\)/); // through lib/pushForget removeToken (delta council 1.3.2)
  const sql = read('supabase/migrations/20261205200000_server_reminders.sql');
  assert.match(sql, /user_id uuid not null references auth\.users\(id\) on delete cascade/);
  const dev = { permission: 'granted', timezone: 'America/New_York', device_id: 'phone-A' };
  assert.equal(S.deviceEligible({ device: dev, platform: 'ios', activeDevice: 'phone-A' }), true);
  assert.equal(S.deviceEligible({ device: dev, platform: 'ios', activeDevice: 'phone-B' }), false, 'replaced (A-119)');
  assert.equal(S.deviceEligible({ device: { ...dev, permission: 'denied' }, platform: 'ios', activeDevice: null }), false);
  assert.equal(S.deviceEligible({ device: dev, platform: 'ios', activeDevice: null }), true, 'an account without the A-119 row');
  assert.equal(S.deviceEligible({ device: { ...dev, timezone: 'Mars/Base' }, platform: 'ios', activeDevice: null }), false);
  const reg = sliceBlock(read('lib/notifications.js'), 'export async function registerPushToken(');
  assert.doesNotMatch(reg, /requestPermissionsAsync/, 'AD-88');
});

// ── SR-1 / SR-21: iPhone only; Android unchanged ────────────────────────────────────────────────
test('SR-1 / SR-21: only iPhones with a report get a server reminder; Android never; the dead Android server-push path is gone', () => {
  assert.equal(S.deviceEligible({ device: { permission: 'granted', timezone: 'UTC' }, platform: 'android', activeDevice: null }), false);
  const sql = read('supabase/migrations/20261205200000_server_reminders.sql');
  assert.match(sql, /if plat <> 'ios' then return jsonb_build_object\('accepted', false, 'reason', 'not_ios'\)/);
  for (const f of ['lib/notifications.js', 'lib/notificationActions.js', 'App.js']) assert.doesNotMatch(read(f), /usesServerPush|SERVER_PUSH_ACTIVE/, f);
  const n = read('lib/notifications.js');
  assert.match(n, /if \(Platform\.OS === 'ios' && !\(doses && doses\.ok === false\)\) reportPlan\(bounds, cutMs\)\.catch/);
  // Android keeps its own order and budget (mains first, 21 days).
  assert.match(n, /wholeSlots: Platform\.OS === 'ios'/);
  assert.equal(plan.doseBudget({ os: 'android', protocolCount: 2 }).windowDays, 21);
});

// ── SR-2 / SR-18: the report ────────────────────────────────────────────────────────────────────
test('SR-2 / SR-18: the report carries ids, moments, zone, language, version and permission — never a name or a dose; the 64 cut lowers every bound', () => {
  const ps = [{ id: 3, remote_id: 'r3', name: 'Secret', dose: 2, dose_unit: 'mg' }, { id: 4, remote_id: null }, { id: 5, remote_id: 'r5' }];
  const r = SR.buildPlanReport({ token: TOKEN, deviceId: 'd1', timezone: 'Europe/Lisbon', language: 'pt', appVersion: '1.3.2', permission: 'granted', protocols: ps, untilById: { 3: 1000, 5: null }, doseBound: 5000, summaryUntil: 4000, foodUntil: 4500, mealUntil: 2000 });
  assert.deepEqual(r, { expo_token: TOKEN, device_id: 'd1', timezone: 'Europe/Lisbon', language: 'pt', app_version: '1.3.2', permission: 'granted', dose_until: { r3: { u: 1000, l: 3 }, r5: { u: 5000, l: 5 } }, summary_until: 4000, food_until: 4500, meal_until: 2000 });
  assert.doesNotMatch(JSON.stringify(r), /Secret|"dose"|mg/);
  const cut = SR.buildPlanReport({ token: TOKEN, timezone: 'UTC', permission: 'granted', protocols: ps, untilById: { 3: 1000 }, doseBound: 5000, summaryUntil: 4000, foodUntil: 4500, cutMs: 3000 });
  assert.deepEqual([cut.dose_until.r3.u, cut.dose_until.r5.u, cut.summary_until, cut.food_until, cut.meal_until], [1000, 3000, 3000, 3000, 3000]);
  assert.equal(SR.buildPlanReport({ token: null, timezone: 'UTC' }), null);
  // Debounce: an identical report within a minute is not sent again.
  assert.equal(SR.reportDue({ at: 1000, print: JSON.stringify(r) }, r, 30000), false);
  assert.equal(SR.reportDue({ at: 1000, print: JSON.stringify(r) }, r, 1000 + 61000), true);
  assert.equal(SR.reportDue({ at: 1000, print: 'other' }, r, 2000), true);
  // Sent after the scheduling, never awaited; offline → the next resync.
  const n = read('lib/notifications.js');
  assert.match(sliceBlock(n, 'async function reportPlanNow('), /rpc\('report_reminder_plan', \{ p: report \}\)/);
  // Logs: counts only.
  const idx = read('supabase/functions/send-reminders/index.ts');
  const logs = idx.match(/console\.\w+\([^)]*\)/g) || [];
  for (const l of logs) assert.doesNotMatch(l, /token|user_id|title|body|name/i, l);
  // The send record keeps no text.
  const sql = read('supabase/migrations/20261205200000_server_reminders.sql');
  const sends = sql.slice(sql.indexOf('create table if not exists public.notification_sends'), sql.indexOf(');', sql.indexOf('create table if not exists public.notification_sends')));
  assert.doesNotMatch(sends, /title|body|text\b.*name/);
});

test('SR-2: the bounds are the phone\'s windows — doses (whole-slot share), 7 mornings, 7 food days, meals other than the last 24 h on iPhone', () => {
  const n = read('lib/notifications.js');
  // B1 (delta council 1.3.2): the same bound is computed once and also handed to the phone's own scheduling.
  assert.match(n, /const doseBoundMs = shares \? windowBoundMs\(new Date\(\), b\.windowDays\) : null;\s*if \(shares\) planBound\('dose', \{ untilById: shares\.untilById \|\| \{\}, bound: doseBoundMs, protocols \}\)/);
  assert.match(n, /planBound\('summary', windowBoundMs\(new Date\(\), SUMMARY_WINDOW_DAYS\)\)/);
  assert.match(n, /planBound\('meal', Math\.min\(now\.getTime\(\) \+ MEAL_IOS_HORIZON_MS \+ 1/);
  inZone('America/New_York', () => {
    assert.equal(SR.windowBoundMs(new Date(2026, 10, 1, 15, 0).getTime(), 7), new Date(2026, 10, 8).getTime());
  });
});

// ── SR-17: AD-87 A becomes the fallback ─────────────────────────────────────────────────────────
test('SR-17: covered = report accepted with the switch on, ≤ 2 days, same token, permission granted; then no "Open DoseTrace…" sentence and no Today warning', () => {
  const now = 10 * DAY;
  const rec = { at: now - HOUR, covering: true, token: TOKEN };
  assert.equal(SR.serverCovers(rec, { nowMs: now, token: TOKEN, permission: 'granted' }), true);
  assert.equal(SR.serverCovers({ ...rec, covering: false }, { nowMs: now, token: TOKEN, permission: 'granted' }), false, 'switch off / dry run');
  assert.equal(SR.serverCovers({ ...rec, at: now - 3 * DAY }, { nowMs: now, token: TOKEN, permission: 'granted' }), false, 'not accepted for 2 days');
  assert.equal(SR.serverCovers(rec, { nowMs: now, token: null, permission: 'granted' }), false, 'no token');
  assert.equal(SR.serverCovers(rec, { nowMs: now, token: TOKEN, permission: 'denied' }), false, 'permission off');
  assert.equal(SR.serverCovers(null, { nowMs: now, token: TOKEN, permission: 'granted' }), false);
  const n = read('lib/notifications.js');
  assert.match(n, /const windowEnd = shares && shares\.windowEnd && !\(await serverCoversNow\(\)\) \? shares\.windowEnd : null;/);
  const R = require('../lib/reminderHealth');
  const h = { os: 'ios', remindersOn: true, silent: false, activeWithTime: 1, capUntilMs: now + DAY, lastScheduledMs: now + DAY, nowMs: now };
  assert.ok(R.shouldWarnWindow(h), 'not covered: the warning');
  assert.equal(R.shouldWarnWindow({ ...h, serverCovers: true }), null, 'covered: no warning');
  assert.ok(require('../lib/accountKeys').ACCOUNT_KEYS.includes('dosetrace_server_cover'), 'goes with the account');
});

// ── SR-19 / SR-20: cost, limits, abuse ─────────────────────────────────────────────────────────
test('SR-19 / SR-20: reads only reports past their earliest bound, 100 per Expo request, kill switch and dry run, one claim per 50 s, service-role only', () => {
  assert.equal(S.EXPO_BATCH, 100);
  const idx = read('supabase/functions/send-reminders/index.ts');
  assert.match(idx, /\.lte\('min_until', new Date\(nowMs\)\.toISOString\(\)\)/);
  assert.match(idx, /if \(!flag \|\| flag\.enabled !== true\) return json\(\{ ok: true, skipped: 'off' \}\)/);
  assert.match(idx, /if \(!testUsers\.size\) return json\(\{ ok: true, dry, \.\.\.counts \}\)/ /* dry run: nothing sent but the SR-24 test accounts */);
  assert.match(idx, /if \(!hostIsUtc\(\)\)/);
  const sql = read('supabase/migrations/20261205200000_server_reminders.sql');
  assert.match(sql, /ran_at > now\(\) - interval '50 seconds'/);
  assert.match(sql, /pg_advisory_xact_lock\(hashtext\('dosetrace-send-reminders'\)\)/);
  assert.match(sql, /grant execute on function public\.claim_send_reminders\(\) to service_role;/);
  assert.match(sql, /revoke all on function public\.reminder_prefs\(uuid\[\]\) from public, anon, authenticated;/);
  assert.match(sql, /insert into public\.app_flags \(name, enabled, dry_run\) values \('send_reminders', false, true\)/, 'starts off, in dry run');
  for (const t of ['app_flags', 'notification_sends', 'send_reminder_runs']) {
    assert.match(sql, new RegExp(`alter table public\\.${t} enable row level security; -- no policy`), t);
    assert.doesNotMatch(sql, new RegExp(`create policy [^;]* on public\\.${t}`), t);
  }
  assert.match(sql, /create policy "own plan insert" on public\.reminder_device_plans for insert to authenticated with check \(auth\.uid\(\) = user_id\)/);
  assert.match(sql, /'dosetrace-send-reminders',\s*'\* \* \* \* \*'/);
  assert.equal(server(() => S.hostIsUtc()), true);
  assert.equal(inZone('America/New_York', () => S.hostIsUtc()), false, 'the plan refuses a host that is not on UTC');
});

// ── SR-22: the old sender is gone ───────────────────────────────────────────────────────────────
test('SR-22: one send-reminders function, rebuilt on the shared rules — the old plan copy, the 15-minute window and the old food text are gone', () => {
  const dir = path.join(ROOT, 'supabase/functions/send-reminders');
  assert.deepEqual(fs.readdirSync(dir).sort(), ['index.ts', 'plan.js', 'shared.gen.js']);
  const idx = read('supabase/functions/send-reminders/index.ts');
  assert.doesNotMatch(idx, /RUN_WINDOW_MIN|CRON_SECRET|it keeps your reality-check honest/);
  assert.ok(!fs.existsSync(path.join(ROOT, 'supabase_notification_sends_table.sql')), 'the old repo SQL is replaced by the migration');
});
