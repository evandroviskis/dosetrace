'use strict';
// Scenario review of the insulin diary (2026-12-16): F2 (Concluir stays), F4 (switch off keeps the history),
// CSV (separator by language, BOM, formula guard) in the diary export and the records export.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./helpers/syncHarness');
const STORE = require('../lib/insulinDiaryStore');
const D = require('../lib/insulinDiary');
const T = require('../lib/insulinToday');
const S = require('../lib/insulinSheet');
const { BOM, csvSep, csvGuard } = require('../lib/csvSafe');
const { buildRecordsCSV } = require('../lib/exportRecords');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const U = 'user-1';
let seq = 0;
const newId = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`;
const NOW = new Date(2026, 11, 11, 13, 0).getTime();
const at = (h, m = 0, d = 11) => new Date(2026, 11, d, h, m).toISOString();
const lantus = { id: 8, is_insulin: 1, insulin_kind: 'basal', reminder_time: '07:30', active: 1 };

// ── F2 ──
test('F2: a timed insulin keeps Concluir after the first action of the day; only Pular depends on answered', () => {
  const taken = [{ protocol_id: 8, outcome: 'Taken', logged_at: at(7, 42), dose_amount: 18 }];
  const skipped = [{ protocol_id: 8, outcome: 'Skipped', logged_at: at(7, 30) }];
  const twice = [...taken, { protocol_id: 8, outcome: 'Taken', logged_at: at(19, 0), dose_amount: 10 }];
  for (const logs of [[], taken, skipped, twice]) assert.equal(T.insulinRow(lantus, logs, NOW).canTake, true);
  assert.equal(T.insulinRow(lantus, [], NOW).canSkip, true);
  assert.equal(T.insulinRow(lantus, taken, NOW).canSkip, false);
  assert.equal(T.insulinRow(lantus, skipped, NOW).canSkip, false);
  assert.deepEqual(T.insulinRow(lantus, twice, NOW).taken.map((x) => x.units), [18, 10], 'two Taken the same day both count');
  const src = read('screens/TodayScreen.js');
  assert.ok(!/r\.asNeeded \|\| !r\.answered/.test(src), 'the screen no longer hides Concluir');
  assert.match(src, /\{r\.canTake \? \(/);
});

test('F2: a second Taken the same day for one insulin writes a second row and never creates an auto-Missed', () => {
  const db = H.makeDb();
  const pid = db.runSync(`INSERT INTO protocols (user_id, name, compound_id, type, interval_days, doses_per_day, reminder_time, is_insulin, insulin_kind, active, created_at, updated_at, sync_status)
    VALUES (?, 'Lantus', 'rtu_insulin_lantus', 'rtu', 1, 1, '07:30', 1, 'basal', 1, '2026-12-01T08:00:00.000Z', 'L1', 'pending')`, [U]).lastInsertRowId;
  for (const [h, u] of [[7, '18'], [19, '10']]) {
    const nowMs = new Date(2026, 11, 11, h, 0).getTime();
    STORE.recordInsulinDose(db, { userId: U, plan: D.planInsulinSave({ picks: [{ protocol: { id: pid }, unitsText: u, on: true }], nowMs }), newId, now: nowMs });
  }
  assert.equal(STORE.readDiary(db, U).doses.length, 2);
  assert.match(read('lib/missedDoses.js'), /isInsulinProtocol\(p\)\) continue; \/\/ DI-22/);
});

// ── F4 ──
function ordinaryProtocol(db) {
  return db.runSync(`INSERT INTO protocols (user_id, name, compound_id, type, interval_days, doses_per_day, reminder_time, dose, dose_unit, active, created_at, updated_at, sync_status)
    VALUES (?, 'BPC-157', 'bpc157', 'vial', 1, 1, '08:00', 250, 'mcg', 1, '2026-12-01T08:00:00.000Z', 'L1', 'pending')`, [U]).lastInsertRowId;
}
function insulinProto(db) {
  return db.runSync(`INSERT INTO protocols (user_id, name, compound_id, type, interval_days, doses_per_day, reminder_time, dose_unit, is_insulin, insulin_kind, active, created_at, updated_at, sync_status)
    VALUES (?, 'Lantus', 'rtu_insulin_lantus', 'rtu', 1, 1, '07:30', 'U', 1, 'basal', 1, '2026-12-01T08:00:00.000Z', 'L1', 'pending')`, [U]).lastInsertRowId;
}

test('F4: turning "É uma insulina" off keeps the diary, the consult sheet and the CSV with the 18 U', () => {
  const db = H.makeDb();
  const lan = insulinProto(db);
  const bpc = ordinaryProtocol(db);
  const t0 = new Date(2026, 11, 11, 9, 0).getTime();
  STORE.recordInsulinDose(db, { userId: U, plan: D.planInsulinSave({ picks: [{ protocol: { id: lan }, unitsText: '18', on: true }], glucoseText: '120', glucoseUnit: 'mg/dL', nowMs: t0 }), newId, now: t0 });
  // a loose dose (no glucose, no entry), and an ordinary protocol dose that was never an insulin
  const t1 = t0 + 3600000;
  STORE.recordInsulinDose(db, { userId: U, plan: D.planInsulinSave({ picks: [{ protocol: { id: lan }, unitsText: '4', on: true }], nowMs: t1 }), newId, now: t1 });
  db.runSync(`INSERT INTO dose_logs (user_id, protocol_id, outcome, logged_at, updated_at, sync_status, dose_amount, dose_unit, outcome_by_person) VALUES (?, ?, 'Taken', ?, ?, 'pending', 250, 'mcg', 1)`, [U, bpc, new Date(t0).toISOString(), 'L1']);
  db.runSync(`INSERT INTO dose_logs (user_id, protocol_id, outcome, logged_at, updated_at, sync_status, dose_amount, dose_unit, outcome_by_person) VALUES (?, ?, 'Taken', ?, ?, 'pending', 3, 'U', 1)`, [U, bpc, new Date(t0 + 60000).toISOString(), 'L1']);
  // the switch off (ProtocolsScreen writeInsulinMode)
  db.runSync(`UPDATE protocols SET is_insulin = NULL, insulin_kind = NULL, insulin_no_reminder = NULL WHERE id = ?`, [lan]);
  const nameOf = (id) => (id === lan ? 'Lantus' : 'BPC-157');
  const rows = D.diaryRows({ ...STORE.readDiary(db, U), nameOf });
  const all = rows.flatMap((r) => r.doses);
  assert.deepEqual(all.map((d) => d.units).sort((a, b) => a - b), [4, 18], 'both insulin doses stay; the ordinary protocol doses never show');
  assert.ok(all.every((d) => d.name === 'Lantus'));
  const sheet = S.sheetRows({ rows, days: 14, nowMs: new Date(2026, 11, 11, 13, 0).getTime(), language: 'pt' });
  assert.ok(sheet.rows.some((r) => r.insulin.includes('Lantus 18')));
  const csv = S.csvText({ sheet, t: (k) => k, language: 'pt' });
  assert.ok(csv.includes('Lantus 18'));
  assert.ok(!csv.includes('BPC-157'));
});

// ── CSV ──
const t = (k) => ({ ins_col_date: 'Data', ins_col_time: 'Hora', ins_col_insulin: 'Insulina (U)', ins_col_glucose: 'Glicemia ({unit})', ins_col_meal: 'Refeição', ins_col_note: 'Nota' }[k] || k);
const row = (atMs, over) => ({ atMs, doses: [], glucose: null, unit: null, meal: null, note: null, ...over });

test('CSV: separator by language (; with a decimal comma, "," in English), BOM first, CRLF', () => {
  for (const l of ['pt', 'es', 'fr', 'de', 'it']) assert.equal(csvSep(l), ';');
  assert.equal(csvSep('en'), ',');
  const rows = [row(new Date(2026, 11, 11, 9, 0).getTime(), { doses: [{ name: 'Humalog', units: 6.5, unit: 'U' }], glucose: 112, unit: 'mg/dL', meal: 'Almoço' })];
  const pt = S.csvText({ sheet: S.sheetRows({ rows, days: 14, nowMs: NOW, language: 'pt' }), t, language: 'pt' });
  assert.ok(pt.startsWith(BOM + 'Data;Hora;Insulina (U);'));
  assert.ok(pt.split('\r\n')[1].includes(';Humalog 6,5;'), 'a decimal comma needs no quotes when the separator is ;');
  const en = S.csvText({ sheet: S.sheetRows({ rows, days: 14, nowMs: NOW, language: 'en' }), t, language: 'en' });
  assert.ok(en.startsWith(BOM + 'Data,Hora,'));
  assert.ok(en.endsWith('\r\n'));
});

test('CSV: a text cell starting with = + - @ gets an apostrophe; a cell holding the separator is quoted', () => {
  assert.equal(csvGuard('=1+1'), "'=1+1");
  assert.equal(csvGuard('+5'), "'+5");
  assert.equal(csvGuard('-x'), "'-x");
  assert.equal(csvGuard('@a'), "'@a");
  assert.equal(csvGuard('ok'), 'ok');
  const rows = [row(new Date(2026, 11, 11, 9, 0).getTime(), { meal: '=HYPERLINK("x")', note: '-2 pães; ok' })];
  const csv = S.csvText({ sheet: S.sheetRows({ rows, days: 14, nowMs: NOW, language: 'pt' }), t, language: 'pt' });
  const line = csv.split('\r\n')[1];
  assert.ok(line.includes(`"'=HYPERLINK(""x"")"`), line);
  assert.ok(line.includes(`"'-2 pães; ok"`), line);
});

test('CSV (records export): same rules, with the app language', () => {
  const labels = { labsHeading: 'Labs', vaccinesHeading: 'Vaccines', colDate: 'Date', colMarker: 'Marker', colValue: 'Value', colUnit: 'Unit', colVaccine: 'Vaccine', colGiven: 'Given', colNextDue: 'Next', colNotes: 'Notes', colManufacturer: 'M', colDose: 'D', colLot: 'L', colProvider: 'P', colLocation: 'Loc' };
  const data = { biomarkers: [], vaccines: [{ id: 1, name: '=cmd', date_given: '2026-10-01', notes: 'a;b', manufacturer: 'GSK' }] };
  const pt = buildRecordsCSV(data, { labels, language: 'pt' });
  assert.ok(pt.startsWith(BOM));
  assert.ok(pt.includes('Vaccine;Given;Next;M;D;L;P;Loc;Notes'));
  assert.ok(pt.includes("'=cmd;2026-10-01"));
  assert.ok(pt.includes('"a;b"'));
  const en = buildRecordsCSV(data, { labels, language: 'en' });
  assert.ok(en.includes('Vaccine,Given,Next') && en.includes("'=cmd,2026-10-01"));
  const body = read('screens/BodyScreen.js');
  assert.match(body, /buildRecordsCSV\(data, \{ labels, language, /);
  assert.match(read('screens/components/InsulinConsultSheet.js'), /csvText\(\{ sheet: fresh, t, language \}\)/);
});
