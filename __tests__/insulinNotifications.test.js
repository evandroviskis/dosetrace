'use strict';
// DI-23 / DI-23a (docs/specs/diario-insulina.md, plan section 4): an insulin reminder (local and the iPhone
// server sender) carries no dose, no units and no glucose; the "Show names in notifications" switch is
// respected; its category has ONE action, which only opens the dose sheet — never a Taken that would write a
// dose without units. A rapid insulin without a time has no reminder at all.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const P = require('../lib/notificationPlan');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
function loadTranslations() {
  const src = read('i18n/translations.js').replace(/export\s+const/g, 'const') + '\nmodule.exports = { translations };';
  const mod = { exports: {} };
  new Function('module', 'exports', src)(mod, mod.exports);
  return mod.exports.translations;
}
const TR = loadTranslations();
const tFor = (l) => (k) => TR[l][k] || k;
const lantus = { id: 8, name: 'Lantus', compound_id: 'rtu_insulin_lantus', type: 'rtu', is_insulin: 1, insulin_kind: 'basal', dose: '', dose_unit: 'U', reminder_time: '07:30', interval_days: 1, start_date: '2026-12-01', created_at: '2026-12-01T08:00:00Z' };

test('DI-23: the insulin reminder text — no dose, no units, no glucose, names only when allowed', () => {
  for (const l of Object.keys(TR)) {
    const t = tFor(l);
    const on = P.insulinReminder({ protocol: lantus, t, showNames: true });
    assert.equal(on.title, 'Lantus');
    assert.equal(on.body, t('notif_ins_body'));
    assert.equal(on.category, 'insulin-reminder');
    const off = P.insulinReminder({ protocol: lantus, t, showNames: false });
    assert.equal(off.title, t('notif_dose_title_private'), 'names off: the private title');
    for (const txt of [on.title, on.body, off.title, off.body]) {
      assert.ok(!/\d/.test(txt), `${l}: no number in "${txt}"`);
      assert.ok(!/\b(U|IE|mg\/dL|mmol\/L)\b/.test(txt), `${l}: no unit in "${txt}"`);
    }
  }
  assert.equal(P.insulinReminder({ protocol: { ...lantus, is_insulin: 0 }, t: tFor('en'), showNames: true }), null, 'not an insulin: the normal reminder');
});

test('DI-23 (server, before the migration): a catalog insulin id is an insulin even without is_insulin', () => {
  const noFlag = { ...lantus };
  delete noFlag.is_insulin;
  assert.ok(P.insulinReminder({ protocol: noFlag, t: tFor('pt'), showNames: true }));
});

test('DI-23a: a rapid insulin with no time has no reminder slot', () => {
  const rapid = { ...lantus, id: 7, compound_id: 'rtu_insulin_humalog', insulin_kind: 'rapid', reminder_time: '' };
  assert.deepEqual(P.doseSlots({ protocol: rapid, now: new Date(2026, 11, 11, 6, 0) }), []);
  assert.ok(P.doseSlots({ protocol: lantus, now: new Date(2026, 11, 11, 6, 0) }).length > 0, 'a basal with its habitual time is reminded');
});

test('DI-23a: a tap on an insulin reminder (or its one action) opens Today on the dose sheet of that insulin', () => {
  const resp = (action, data) => ({ actionIdentifier: action, notification: { request: { identifier: 'dose-8-2026-12-11-t0', content: { data } } } });
  const data = { type: 'dose_reminder', protocolId: 8, dayKey: '2026-12-11', ti: 0, slotMs: 1, insulin: 1 };
  for (const action of ['expo.modules.notifications.actions.DEFAULT', 'INS_LOG', 'MARK_TAKEN']) {
    const r = P.notifTapTarget(resp(action, data), 1000);
    assert.equal(r.params.screen, 'Today', action);
    assert.equal(r.params.params.insulinSheet.protocolId, 8, action);
    assert.equal(r.params.params.focusDose, undefined, action + ': never the Mark complete focus');
  }
});

test('DI-23a: the local reminder uses the insulin text and category; the category has one action that opens the app', () => {
  const src = read('lib/notifications.js');
  const sched = src.slice(src.indexOf('export async function scheduleDoseReminder('), src.indexOf('export async function dismissDeliveredDoseReminders('));
  assert.match(sched, /insulinReminder\(\{ protocol, t, showNames \}\)/);
  assert.match(sched, /insulin: 1/);
  const cats = src.slice(src.indexOf('export async function syncNotificationCategories('), src.indexOf('// ── DOSE REMINDERS'));
  assert.match(cats, /const INS_LOG = \{ identifier: 'INS_LOG', buttonTitle: t\('notif_ins_action'\), options: \{ opensAppToForeground: true \} \};/);
  assert.match(cats, /setNotificationCategoryAsync\('insulin-reminder', \[INS_LOG\]\)/);
});

test('DI-23a: the notification Taken never records an insulin dose (a banner from before, or a server one)', () => {
  const src = read('lib/notificationActions.js');
  const fn = src.slice(src.indexOf('export async function concludeSlot('), src.indexOf('recordDoseTaken(', src.indexOf('export async function concludeSlot(')));
  assert.match(fn, /if \(isInsulinProtocol\(protocol\)\) return 'insulin'; \/\/ DI-23a/);
});

test('DI-23: the server sender reads is_insulin when the cloud has it, and uses the same insulin text', () => {
  const idx = read('supabase/functions/send-reminders/index.ts');
  assert.match(idx, /is_insulin/);
  // Review of 1.3.3: the columns exist in production; a read error is an error, never a silent retry without them.
  assert.doesNotMatch(idx, /protocolColsWithoutInsulin/);
  assert.match(idx, /const protocols: Row\[\] = await readIn\(admin, 'protocols', protocolCols \+ ', is_insulin, insulin_no_reminder', ids, activeOnly\);/);
  const block = idx.slice(idx.indexOf('const protocols: Row[] ='), idx.indexOf('const logs = await readIn'));
  assert.doesNotMatch(block, /catch/, 'no fallback read after an error');
  const plan = read('supabase/functions/send-reminders/plan.js');
  assert.match(plan, /P\.insulinReminder\(\{ protocol: p, t, showNames \}\)/);
  const gen = read('supabase/functions/send-reminders/shared.gen.js');
  assert.match(gen, /notif_ins_body/, 'the server has the words');
  assert.match(gen, /rtu_insulin_lantus/, 'and the brand names');
  assert.match(gen, /"insulinCatalog": function/);
});

test('plan section 4: the iPhone 64-reminder budget counts an insulin only when it has a dose time', () => {
  const rapid = { ...lantus, id: 7, reminder_time: '' };
  assert.equal(P.reminderProtocolCount([lantus, rapid, { id: 1, reminder_time: '' }]), 2, 'a normal protocol without a time still counts (as before)');
  const n = read('lib/notifications.js');
  assert.ok(!/protocolCount: protocols\.length/.test(n) && !/protocolCount: active\.length/.test(n));
  assert.equal((n.match(/reminderProtocolCount\(/g) || []).length, 3);
});

test('picture 3b: a habitual time with "Lembrete neste horário" off has no reminder (local and server) and no budget share', () => {
  const quiet = { ...lantus, insulin_no_reminder: 1 };
  assert.deepEqual(P.doseSlots({ protocol: quiet, now: new Date(2026, 11, 11, 6, 0) }), []);
  assert.equal(P.reminderProtocolCount([quiet, lantus]), 1);
  assert.match(read('supabase/functions/send-reminders/index.ts'), /is_insulin, insulin_no_reminder/);
});

test('review fix 2: ONE helper of reminder times - an insulin with its reminder off or no time owes nothing (Reminder check never blocks on it)', () => {
  const NP = require('../lib/notificationPlan');
  const RH = require('../lib/reminderHealth');
  const off = { id: 3, is_insulin: 1, insulin_kind: 'basal', reminder_time: '07:30', insulin_no_reminder: 1, active: 1, start_date: '2026-12-01', interval_days: 1 };
  const asNeeded = { id: 4, is_insulin: 1, insulin_kind: 'rapid', reminder_time: '', active: 1, start_date: '2026-12-01', interval_days: 1 };
  const timed = { id: 5, is_insulin: 1, insulin_kind: 'basal', reminder_time: '07:30', active: 1, start_date: '2026-12-01', interval_days: 1 };
  const now = new Date(2026, 11, 12, 6, 0);
  assert.deepEqual(NP.protocolReminderTimes(off), []);
  assert.equal(NP.protocolReminderTimes(timed).length, 1);
  assert.equal(NP.doseSlots({ protocol: off, now }).length, 0);
  assert.equal(RH.dueInWindow([off, asNeeded], now), 0, 'nothing owed, so no false block');
  assert.deepEqual(Object.keys(RH.duePerProtocol([off, asNeeded, timed], now)), ['5']);
  assert.ok(RH.dueInWindow([timed], now) > 0);
  assert.equal(NP.reminderProtocolCount([off, asNeeded, timed]), 1);
});
