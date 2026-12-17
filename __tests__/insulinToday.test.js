'use strict';
// DI-13 / DI-22a: the insulin rows on Today (lib/insulinToday) and their wiring (screens/TodayScreen).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const T = require('../lib/insulinToday');

const NOW = new Date(2026, 11, 11, 13, 0).getTime();
const at = (h, m = 0, d = 11) => new Date(2026, 11, d, h, m).toISOString();
const lantus = { id: 8, is_insulin: 1, insulin_kind: 'basal', reminder_time: '07:30', active: 1 };
const humalog = { id: 7, is_insulin: 1, insulin_kind: 'rapid', reminder_time: '', active: 1 };

test('DI-13: a basal with a habitual time offers Concluir and Pular until answered; a rapid always Concluir', () => {
  const rows = T.insulinRows([humalog, lantus, { id: 1, reminder_time: '08:00' }], [], NOW);
  assert.deepEqual(rows.map((r) => [r.protocol.id, r.time, r.asNeeded, r.canSkip]), [[8, '07:30', false, true], [7, null, true, false]], 'timed first; not-insulin rows left out');
  const logs = [{ protocol_id: 8, outcome: 'Taken', logged_at: at(7, 42), dose_amount: 18 }, { protocol_id: 7, outcome: 'Taken', logged_at: at(7, 42), dose_amount: 6 }, { protocol_id: 7, outcome: 'Taken', logged_at: at(12, 48), dose_amount: 7 }];
  const after = T.insulinRows([humalog, lantus], logs, NOW);
  assert.equal(after[0].answered, true);
  assert.equal(after[0].canSkip, false);
  assert.deepEqual(after[1].taken.map((x) => x.units), [6, 7], 'any number of applications a day');
  assert.equal(after[1].canSkip, false);
  assert.equal(T.insulinRows([lantus], [{ protocol_id: 8, outcome: 'Taken', logged_at: at(7, 42, 10) }], NOW)[0].answered, false, 'yesterday does not answer today');
  assert.equal(new Date(T.skipSlotMs(rows[0], NOW)).getHours(), 7);
});

test('DI-13 / DI-22: Today keeps insulin out of every existing path and draws its own block, with the Glicemia button', () => {
  const src = fs.readFileSync(path.join(__dirname, '../screens/TodayScreen.js'), 'utf8');
  assert.match(src, /setProtocols\(\(data \|\| \[\]\)\.filter\(\(p\) => !isInsulinProtocol\(p\)\)\);/, 'rings, cards, early dose, alerts never see an insulin');
  assert.match(src, /setInsulins\(\(data \|\| \[\]\)\.filter\(isInsulinProtocol\)\);/);
  assert.match(src, /\{insulinEl\}\{measEl\}\{measSheetEl\}\{dosesEl\}/, 'phone layout');
  assert.match(src, /<InsulinDoseSheet/);
  assert.match(src, /<MeasurementSheet/, 'DM-3: the + Medição sheet');
  assert.match(src, /t\('meas_btn'\)/, 'DM-3: the button of the insulin group says + Medição');
  assert.ok(!/ins_today_glucose_btn|GlucoseSheet/.test(src), 'the old Glicemia button and sheet are gone');
  assert.match(src, /route\.params\?\.insulinSheet/, 'a reminder tap opens that insulin\'s sheet');
  const body = src.slice(src.indexOf('async function saveInsulinDose('), src.indexOf('async function saveMeasurement('));
  assert.ok(!/Analytics\./.test(body), 'no analytics for an insulin');
  assert.match(body, /recordInsulinDose\(user\.id, plan\)/);
});

test('review fix 1: a dose logged on ANOTHER day never cancels today\'s reminder; every save re-plans from the real logs', () => {
  const D = require('../lib/insulinDiary');
  const now = new Date(2026, 11, 12, 0, 30).getTime();
  const lastNight = new Date(2026, 11, 11, 22, 0).toISOString();
  const today = new Date(2026, 11, 12, 0, 10).toISOString();
  assert.deepEqual(D.dosesLoggedOn([{ protocol_id: 8, logged_at: lastNight }, { protocol_id: 9, logged_at: today }], now).map((d) => d.protocol_id), [9]);
  const src = fs.readFileSync(path.join(__dirname, '../screens/TodayScreen.js'), 'utf8');
  const fn = src.slice(src.indexOf('async function saveInsulinDose(plan)'), src.indexOf('async function saveGlucose(plan)'));
  assert.match(fn, /dosesLoggedOn\(plan\.doses, Date\.now\(\)\)/);
  assert.match(fn, /syncAllNotifications\(\)/, 'the re-plan reads the real logs');
});
