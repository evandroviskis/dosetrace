'use strict';
// SR-25 (founder 2026-12-05, panel c5a44ab9, chat "2 a"): "A: o servidor para de mandar os lembretes
// depois de 30 dias sem o app abrir, e a última mensagem pede para abrir o app."
// The phone reports its plan (reminder_device_plans.reported_at) at every app open. From reported_at +
// 30 days (720 hours, real time) the server sends nothing more to that iPhone; the LAST dose slot the
// server sends before that moment — its reminder and its +5/+10 repeats — ends with the app's own
// AD-87 A sentence (notif_window_end_body), as the phone's window end does. Morning summary and food
// question: never the sentence (the phone puts it only on dose reminders), and nothing at or after
// the cut either.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFn } = require('./helpers/extractFn');

const ROOT = path.join(__dirname, '..');
const S = require('../supabase/functions/send-reminders/plan.js');
const plan = require('../lib/notificationPlan');
const SR = require('../lib/serverReminders');

function loadTranslations() {
  const src = fs.readFileSync(path.join(ROOT, 'i18n/translations.js'), 'utf8');
  const mod = { exports: {} };
  new Function('module', 'exports', src.replace(/export\s+const/g, 'const') + '\nmodule.exports = { translations };')(mod, mod.exports);
  return mod.exports.translations;
}
const TR = loadTranslations();
const fill = loadFn('lib/notifications.js', 'function fill(', 'fill');

function inZone(tz, fn) {
  const prev = process.env.TZ;
  process.env.TZ = tz;
  try { return fn(); } finally { process.env.TZ = prev; }
}
const server = (fn) => inZone('UTC', fn);
const MIN = 60000, HOUR = 3600000, DAY = 86400000;
const TOKEN = 'ExponentPushToken[test-iphone-stale]';
const daily = (n, times, extra = {}) => ({ id: n, remote_id: `00000000-0000-4000-8000-00000000000${n}`, user_id: 'u1', name: `P${n}`, reminder_time: times, interval_days: 1, start_date: '2026-09-01', dose: 2.5, dose_unit: 'mg', type: 'oral', ...extra });
const cloud = (p) => ({ ...p, id: p.remote_id, active: true });

// The phone's iPhone plan and report at `nowMs` (the real allocation + report builder); reported_at = nowMs.
function phoneReport({ tz, nowMs, protocols, total = 40, language = 'en', persistent = false }) {
  return inZone(tz, () => {
    const now = new Date(nowMs);
    const slotsById = {};
    for (const p of protocols) slotsById[p.id] = plan.doseSlots({ protocol: p, now, windowDays: 10, persistent, wholeSlots: true });
    const shares = plan.allocateSoonest(slotsById, total, nowMs);
    const report = SR.buildPlanReport({
      token: TOKEN, timezone: tz, language, permission: 'granted', protocols,
      untilById: shares.untilById, doseBound: SR.windowBoundMs(now, 10),
      summaryUntil: SR.windowBoundMs(now, 7), foodUntil: SR.windowBoundMs(now, 7),
    });
    return { ...report, user_id: 'u1', reported_at: new Date(nowMs).toISOString() };
  });
}
// The sender every `stepMin` minutes from fromMs to toMs; every item it sent, with when.
function runServer({ device, protocols, prefs = {}, food = null, fromMs, toMs, stepMin = 5 }) {
  return server(() => {
    const sent = new Set();
    const out = [];
    for (let now = Math.ceil(fromMs / (stepMin * MIN)) * stepMin * MIN; now <= toMs; now += stepMin * MIN) {
      const { send, skip } = S.dueItems(S.planDevice({ device, protocols, prefs, food, nowMs: now }), now, sent);
      for (const it of [...send, ...skip]) sent.add(it.key);
      out.push(...send.map((it) => ({ ...it, sentAt: now })));
    }
    return out;
  });
}
const doses = (list) => list.filter((i) => i.kind === 'dose' || i.kind === 'followup');
const localOf = (tz, ms) => inZone(tz, () => { const d = new Date(ms); return `${plan.ymd(d)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; });
const SENTENCE = { en: 'Open DoseTrace to keep getting your reminders.', pt: 'Abra o DoseTrace para continuar recebendo seus lembretes.' };

test('SR-25: the cut is reported_at + 30 days (720 h); 29 days without the app → still sent, 30 days → nothing', () => {
  assert.equal(S.STALE_AFTER_MS, 30 * DAY);
  const tz = 'America/New_York';
  const p = daily(1, '09:00');
  const T0 = inZone(tz, () => new Date(2026, 11, 1, 10, 0).getTime()); // the app's last open: 1 Dec 10:00
  const device = phoneReport({ tz, nowMs: T0, protocols: [p], total: 3 });
  assert.equal(S.staleCutoffMs(device), T0 + 30 * DAY);
  assert.equal(S.deviceStale(device, T0 + 30 * DAY - 1), false);
  assert.equal(S.deviceStale(device, T0 + 30 * DAY), true);
  // Day 29, at the 09:00 slot: still sent.
  const day29 = inZone(tz, () => new Date(2026, 11, 30, 9, 0).getTime());
  const due29 = server(() => S.dueItems(S.planDevice({ device, protocols: [cloud(p)], prefs: {}, nowMs: day29 }), day29).send).filter((i) => i.kind === 'dose');
  assert.equal(due29.length, 1);
  assert.equal(due29[0].kind, 'dose');
  // Day 30 and later: nothing at all, not even the 31 Dec 09:00 slot still inside its 12 h pending window.
  for (const at of [T0 + 30 * DAY, T0 + 30 * DAY + 23 * HOUR, inZone(tz, () => new Date(2027, 0, 1, 9, 0).getTime()), T0 + 90 * DAY]) {
    assert.deepEqual(server(() => S.planDevice({ device, protocols: [cloud(p)], prefs: {}, nowMs: at })), [], localOf(tz, at));
  }
  // A device without a report time (never read by the sender: its query asks reported_at > cut) is not cut here.
  const { reported_at, ...noTime } = device;
  assert.equal(S.staleCutoffMs(noTime), null);
  assert.equal(S.deviceStale(noTime, T0 + 90 * DAY), false);
});

for (const lang of ['en', 'pt']) {
  for (const persistent of [false, true]) {
    test(`SR-25 (${lang}${persistent ? ', repeats on' : ''}): the app never opened again → the last dose slot before the cut carries the AD-87 A sentence, nothing earlier does, nothing after`, () => {
      const tz = 'America/New_York';
      const ps = [daily(1, '08:00,20:00'), daily(2, '21:30')];
      const T0 = inZone(tz, () => new Date(2026, 11, 1, 22, 0).getTime()); // 1 Dec 22:00 → cut 31 Dec 22:00
      const device = phoneReport({ tz, nowMs: T0, protocols: ps, language: lang, persistent });
      const cut = T0 + 30 * DAY;
      const sent = runServer({ device, protocols: ps.map(cloud), prefs: { persistent_reminders: persistent }, fromMs: T0, toMs: cut + 2 * DAY });
      assert.ok(sent.length > 50, 'the server took over after the phone window');
      for (const it of sent) {
        assert.ok(it.sentAt < cut, `nothing at or after the cut (${localOf(tz, it.sentAt)})`);
        assert.ok(it.momentMs < cut);
      }
      const doses = sent.filter((i) => i.kind === 'dose' || i.kind === 'followup');
      const lastMain = doses.filter((i) => i.kind === 'dose').sort((a, b) => a.momentMs - b.momentMs).pop();
      assert.equal(localOf(tz, lastMain.momentMs), '2026-12-31 21:30', 'the last slot before 22:00 on day 30');
      assert.equal(lastMain.protocolId, ps[1].remote_id);
      const withSentence = sent.filter((i) => i.body.includes(SENTENCE[lang]));
      assert.deepEqual(withSentence.map((i) => i.group), Array(persistent ? 3 : 1).fill(lastMain.group), 'only that slot: its reminder and its repeats');
      for (const it of withSentence) {
        const plain = fill(TR[lang][it.kind === 'dose' ? 'notif_dose_body' : 'notif_followup_body'], { dose: lang === 'pt' ? '2,5' : '2.5', unit: 'mg' });
        assert.equal(it.body, fill(TR[lang].notif_window_end_body, { body: plain }), 'the phone\'s own words');
        assert.equal(it.data.windowEnd, true, 'marked like the phone\'s window end');
      }
      for (const it of sent.filter((i) => i.group !== lastMain.group)) {
        assert.ok(!it.body.includes(SENTENCE[lang]), `no sentence earlier (${it.kind} ${localOf(tz, it.momentMs)})`);
        assert.ok(!(it.data && it.data.windowEnd));
      }
      assert.ok(sent.some((i) => i.kind === 'summary'), 'the morning summary ran too, without the sentence');
    });
  }
}

test('SR-25: the sentence never appears while the cut is far — runs on days 10 and 20 carry none; only the cut\'s last slot does', () => {
  const tz = 'Europe/Lisbon';
  const p = daily(1, '08:00,20:00');
  const T0 = inZone(tz, () => new Date(2026, 11, 1, 12, 0).getTime());
  const device = phoneReport({ tz, nowMs: T0, protocols: [p], total: 6 });
  for (const at of [T0 + 10 * DAY, T0 + 20 * DAY]) {
    const items = server(() => S.planDevice({ device, protocols: [cloud(p)], prefs: {}, nowMs: at }));
    assert.ok(items.length > 0);
    assert.ok(items.every((i) => !i.data.windowEnd));
  }
  // The cut is 31 Dec 12:00: 31 Dec 08:00 is the last slot before it (31 Dec 20:00 is after).
  const at = inZone(tz, () => new Date(2026, 11, 31, 8, 0).getTime());
  const due = server(() => S.dueItems(S.planDevice({ device, protocols: [cloud(p)], prefs: {}, nowMs: at }), at).send).filter((i) => i.kind === 'dose');
  assert.equal(due.length, 1);
  assert.equal(due[0].data.windowEnd, true);
  // The day before at 20:00 (30 Dec): an ordinary reminder.
  const before = inZone(tz, () => new Date(2026, 11, 30, 20, 0).getTime());
  const d2 = server(() => S.dueItems(S.planDevice({ device, protocols: [cloud(p)], prefs: {}, nowMs: before }), before).send).filter((i) => i.kind === 'dose');
  assert.equal(d2.length, 1);
  assert.ok(!d2[0].data.windowEnd);
});

test('SR-25 / SR-12: time zones — the cut is real time, so across a clock change the last slot is the one before the real moment', () => {
  // New York: report 5 Oct 10:00 EDT; clocks go back 1 Nov → the cut, 720 h later, is 4 Nov 09:00 EST.
  // A 09:30 daily slot: the last before the cut is 3 Nov 09:30 (4 Nov 09:30 is after the cut).
  const ny = 'America/New_York';
  const p = daily(1, '09:30');
  const T0 = inZone(ny, () => new Date(2026, 9, 5, 10, 0).getTime());
  const device = phoneReport({ tz: ny, nowMs: T0, protocols: [p], total: 3 });
  assert.equal(localOf(ny, S.staleCutoffMs(device)), '2026-11-04 09:00');
  const sent = doses(runServer({ device, protocols: [cloud(p)], fromMs: inZone(ny, () => new Date(2026, 10, 1, 0, 0).getTime()), toMs: T0 + 32 * DAY }));
  assert.deepEqual(sent.map((i) => localOf(ny, i.momentMs)), ['2026-11-01 09:30', '2026-11-02 09:30', '2026-11-03 09:30']);
  assert.deepEqual(sent.map((i) => !!i.data.windowEnd), [false, false, true]);
  // Sydney: report 10 Sep 07:00 AEST; clocks go forward 4 Oct → the cut is 10 Oct 08:00 AEDT. A 07:45 slot on 10 Oct is the last.
  const syd = 'Australia/Sydney';
  const q = daily(1, '07:45,21:00');
  const T1 = inZone(syd, () => new Date(2026, 8, 10, 7, 0).getTime());
  const dev2 = phoneReport({ tz: syd, nowMs: T1, protocols: [q], total: 4 });
  assert.equal(localOf(syd, S.staleCutoffMs(dev2)), '2026-10-10 08:00');
  const s2 = doses(runServer({ device: dev2, protocols: [cloud(q)], fromMs: T1 + 28 * DAY, toMs: T1 + 31 * DAY }));
  const marked = s2.filter((i) => i.data.windowEnd).map((i) => localOf(syd, i.momentMs));
  assert.deepEqual(marked, ['2026-10-10 07:45']);
  assert.equal(localOf(syd, s2[s2.length - 1].momentMs), '2026-10-10 07:45', 'nothing after it');
  // São Paulo (no clock change): report 1 Dec 06:00 → cut 31 Dec 06:00; the last 21:00 slot is 30 Dec.
  const sp = 'America/Sao_Paulo';
  const r = daily(1, '21:00');
  const T2 = inZone(sp, () => new Date(2026, 11, 1, 6, 0).getTime());
  const dev3 = phoneReport({ tz: sp, nowMs: T2, protocols: [r], total: 3, language: 'pt' });
  const s3 = runServer({ device: dev3, protocols: [cloud(r)], fromMs: T2 + 27 * DAY, toMs: T2 + 31 * DAY });
  assert.deepEqual(s3.filter((i) => i.data.windowEnd).map((i) => localOf(sp, i.momentMs)), ['2026-12-30 21:00']);
  assert.ok(s3.filter((i) => i.data.windowEnd)[0].body.endsWith(SENTENCE.pt));
});

test('SR-25: a protocol every 7 days — its last slot before the cut carries the sentence even days before the cut; a later daily slot of another protocol wins', () => {
  const tz = 'America/New_York';
  const weekly = daily(1, '10:00', { interval_days: 7, start_date: '2026-12-02' }); // 2, 9, 16, 23, 30 Dec, 6 Jan
  const T0 = inZone(tz, () => new Date(2026, 11, 3, 12, 0).getTime()); // cut 2 Jan 12:00
  const device = phoneReport({ tz, nowMs: T0, protocols: [weekly], total: 1 });
  const sent = doses(runServer({ device, protocols: [cloud(weekly)], fromMs: T0, toMs: T0 + 35 * DAY, stepMin: 10 }));
  assert.deepEqual(sent.map((i) => localOf(tz, i.momentMs)), ['2026-12-16 10:00', '2026-12-23 10:00', '2026-12-30 10:00']);
  assert.deepEqual(sent.map((i) => !!i.data.windowEnd), [false, false, true]);
  // With a daily protocol too, the daily one's last slot (2 Jan 08:00) is the last; the weekly 30 Dec is ordinary.
  const d = daily(2, '08:00');
  const dev2 = phoneReport({ tz, nowMs: T0, protocols: [weekly, d], total: 2 });
  const s2 = runServer({ device: dev2, protocols: [cloud(weekly), cloud(d)], fromMs: T0, toMs: T0 + 35 * DAY, stepMin: 10 });
  assert.deepEqual(s2.filter((i) => i.data.windowEnd).map((i) => `${i.protocolId === d.remote_id ? 'daily' : 'weekly'} ${localOf(tz, i.momentMs)}`), ['daily 2027-01-02 08:00']);
});

test('SR-25: a course that ends before the cut gets no sentence (nothing is owed after it, as the phone\'s window end); one that ends after the cut does', () => {
  const tz = 'America/New_York';
  const c = daily(1, '09:00', { start_date: '2026-12-01', schedule_total: 15 }); // 1..15 Dec
  const T0 = inZone(tz, () => new Date(2026, 11, 1, 10, 0).getTime());
  const device = phoneReport({ tz, nowMs: T0, protocols: [c], total: 3 });
  const sent = doses(runServer({ device, protocols: [cloud(c)], fromMs: T0, toMs: T0 + 31 * DAY, stepMin: 10 }));
  assert.equal(localOf(tz, sent[sent.length - 1].momentMs), '2026-12-15 09:00');
  assert.deepEqual(sent.filter((i) => i.data.windowEnd), []);
  const longer = daily(1, '09:00', { start_date: '2026-12-01', schedule_total: 40 }); // 1 Dec .. 9 Jan
  const dev2 = phoneReport({ tz, nowMs: T0, protocols: [longer], total: 3 });
  const s2 = doses(runServer({ device: dev2, protocols: [cloud(longer)], fromMs: T0, toMs: T0 + 41 * DAY, stepMin: 10 }));
  assert.equal(localOf(tz, s2[s2.length - 1].momentMs), '2026-12-31 09:00', 'nothing after the cut (31 Dec 10:00)');
  assert.deepEqual(s2.filter((i) => i.data.windowEnd).map((i) => localOf(tz, i.momentMs)), ['2026-12-31 09:00']);
});

test('SR-25: the morning summary and the food question never carry the sentence and stop at the cut too; Show names off keeps the private text with the sentence', () => {
  const tz = 'America/New_York';
  const p = daily(1, '08:00');
  const T0 = inZone(tz, () => new Date(2026, 11, 1, 7, 30).getTime()); // cut 31 Dec 07:30: the 07:00 summary still goes, 08:00 not
  const device = phoneReport({ tz, nowMs: T0, protocols: [p], total: 3 });
  const food = { rcStart: '2026-12-01', closedDays: [], entries: [], access: null };
  const sent = runServer({ device, protocols: [cloud(p)], prefs: { notif_show_names: false }, food, fromMs: T0 + 25 * DAY, toMs: T0 + 31 * DAY, stepMin: 10 });
  const kinds = (k) => sent.filter((i) => i.kind === k).map((i) => localOf(tz, i.momentMs));
  assert.equal(kinds('summary').pop(), '2026-12-31 07:00', 'the summary before the cut still goes');
  assert.equal(kinds('food').pop(), '2026-12-30 20:00', 'the food question stops before the cut');
  assert.equal(kinds('dose').pop(), '2026-12-30 08:00');
  for (const it of sent.filter((i) => i.kind !== 'dose')) assert.ok(!it.body.includes(SENTENCE.en) && !it.data.windowEnd, it.kind);
  const last = sent.filter((i) => i.data.windowEnd);
  assert.equal(last.length, 1);
  assert.equal(last[0].title, TR.en.notif_dose_title_private, 'Show names off: no name');
  assert.equal(last[0].body, fill(TR.en.notif_window_end_body, { body: fill(TR.en.notif_dose_body, { dose: '2.5', unit: 'mg' }) }));
});

test('SR-25: the sender reads only reports younger than 30 days (a stale one never fills the read limit) and counts the others; logs keep counts only', () => {
  const idx = fs.readFileSync(path.join(ROOT, 'supabase/functions/send-reminders/index.ts'), 'utf8');
  assert.match(idx, /STALE_AFTER_MS/);
  assert.match(idx, /\.select\('[^']*reported_at[^']*'\)/, 'reported_at is read with the plan');
  assert.match(idx, /\.gt\('reported_at', staleIso\)/, 'only reports younger than the cut are read');
  assert.match(idx, /\.lte\('reported_at', staleIso\)/, 'the stale ones are counted');
  assert.match(idx, /counts\.stale = /);
  assert.match(idx, /stale: 0/);
});
