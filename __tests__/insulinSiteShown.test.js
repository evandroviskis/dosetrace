'use strict';
// iOS walk 3 (DI-36): the injection site saved on a dose (dose_logs.injection_site) is shown in the diary row, the
// delete list, the edit sheet (and can be changed there), and the consultation sheet / CSV / PDF.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./helpers/syncHarness');
const core = require('../lib/syncCore');
const STORE = require('../lib/insulinDiaryStore');
const D = require('../lib/insulinDiary');
const V = require('../lib/insulinDiaryView');
const S = require('../lib/insulinSheet');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const U = 'user-1';
const describe = (stored) => (stored ? 'Abdomen, lower left' : null);
const t = (k) => ({ ins_del_dose: '{name} {n} U', ins_del_site: 'Site · {name}: {site}', ins_unit_u: 'U', ins_no_insulin: 'No insulin' }[k] || k);
const dose = (over = {}) => ({ id: 1, protocolId: 1, name: 'Lantus', units: 12, unit: 'U', site: null, ...over });
const row = (over = {}) => ({ key: 'k', atMs: Date.now(), doses: [dose()], glucose: null, unit: null, meal: 'Dinner', note: null, entryId: null, entryClientId: null, ...over });

test('diaryRows carries each dose\'s stored site', () => {
  const rows = D.diaryRows({ doses: [{ id: 5, protocol_id: 1, outcome: 'Taken', logged_at: '2026-12-12T02:06:00Z', dose_amount: 12, dose_unit: 'U', injection_site: 'abdomen_ll' }], entries: [], nameOf: () => 'Lantus' });
  assert.equal(rows[0].doses[0].site, 'abdomen_ll');
});

test('the row\'s second line names each dose\'s site after meal and note; the delete list lists it', () => {
  const r = row({ doses: [dose({ site: 'abdomen_ll' }), dose({ id: 2, name: 'Humalog', units: 5 })] });
  assert.equal(V.subLineOf(r, describe), 'Dinner · Lantus: Abdomen, lower left');
  assert.equal(V.subLineOf(row()), 'Dinner', 'no site: unchanged');
  assert.deepEqual(V.deleteLines(r, t, 'en', describe).slice(0, 2), ['Lantus 12 U · Abdomen, lower left', 'Humalog 5 U'], 'the delete list puts each dose\'s site on its own line');
});

test('the edit draft starts from the stored site and planEdit hands it back (null clears it)', () => {
  const r = row({ doses: [dose({ site: 'abdomen_ll' })] });
  const d = V.editDraft(r, 'en', 'mg/dL');
  assert.deepEqual(d.sites, { 1: 'abdomen_ll' });
  assert.equal(V.planEdit(r, d, 'en').edits.doses[0].injection_site, 'abdomen_ll');
  const cleared = { ...d, sites: { 1: null } };
  assert.equal(V.planEdit(r, cleared, 'en').edits.doses[0].injection_site, null);
});

test('the store writes a changed site on the dose row (pending, synced) and leaves an unchanged one alone', () => {
  const db = H.makeDb();
  const pid = db.runSync(`INSERT INTO protocols (user_id, name, compound_id, type, interval_days, doses_per_day, reminder_time, is_insulin, insulin_kind, active, created_at, updated_at, sync_status) VALUES (?, 'Lantus', 'rtu_insulin_lantus', 'rtu', 1, 1, '', 1, 'basal', 1, '2026-12-01T08:00:00.000Z', 'L1', 'pending')`, [U]).lastInsertRowId;
  const t0 = Date.parse('2026-12-12T02:06:00Z');
  const plan = D.planInsulinSave({ picks: [{ protocol: { id: pid }, unitsText: '12', on: true, site: 'abdomen_ll' }], nowMs: t0 });
  STORE.recordInsulinDose(db, { userId: U, plan, newId: () => 'c1', now: t0 });
  assert.equal(db.getFirstSync('SELECT injection_site FROM dose_logs').injection_site, 'abdomen_ll', 'stored on dose_logs.injection_site');
  const [r] = D.diaryRows({ ...STORE.readDiary(db, U), nameOf: () => 'Lantus' });
  db.runSync(`UPDATE dose_logs SET sync_status = 'synced'`);
  STORE.editDiaryRow(db, { userId: U, row: r, edits: { doses: [{ id: r.doses[0].id, dose_amount: 12, injection_site: 'abdomen_ll' }], entry: null }, newId: () => 'c2', now: t0 + 1000 });
  assert.equal(db.getFirstSync('SELECT sync_status FROM dose_logs').sync_status, 'synced', 'unchanged: untouched');
  STORE.editDiaryRow(db, { userId: U, row: r, edits: { doses: [{ id: r.doses[0].id, dose_amount: 12, injection_site: 'thigh_f_r' }], entry: null }, newId: () => 'c3', now: t0 + 2000 });
  const after = db.getFirstSync('SELECT injection_site, sync_status FROM dose_logs');
  assert.deepEqual([after.injection_site, after.sync_status], ['thigh_f_r', 'pending']);
  STORE.editDiaryRow(db, { userId: U, row: { ...r, doses: [{ ...r.doses[0], site: 'thigh_f_r' }] }, edits: { doses: [{ id: r.doses[0].id, dose_amount: 12, injection_site: null }], entry: null }, newId: () => 'c4', now: t0 + 3000 });
  assert.equal(db.getFirstSync('SELECT injection_site FROM dose_logs').injection_site, null);
});

test('the consultation sheet (table, CSV, PDF) names the site in the insulin cell', () => {
  const rows = [{ atMs: new Date(2026, 11, 12, 2, 6).getTime(), doses: [{ name: 'Lantus', units: 12, unit: 'U', site: 'abdomen_ll' }, { name: 'Humalog', units: 5, unit: 'U', site: null }], glucose: null, unit: null, meal: '', note: '' }];
  const sh = S.sheetRows({ rows, days: 14, nowMs: new Date(2026, 11, 12, 12, 0).getTime(), language: 'en', timeFormat: '24h', siteOf: describe });
  assert.match(sh.rows[0].insulin, /Lantus 12 \(Abdomen, lower left\)/);
  assert.doesNotMatch(sh.rows[0].insulin, /Humalog 5 \(/);
  assert.doesNotMatch(S.sheetRows({ rows, days: 14, nowMs: new Date(2026, 11, 12, 12, 0).getTime(), language: 'en' }).rows[0].insulin, /Abdomen|\(/, 'without a describer nothing changes');
});

test('screens: the row, the delete sheet, the edit sheet (a Local row per dose that opens the insulin map) and the consultation sheet use the site', () => {
  const sec = read('screens/components/InsulinDiarySection.js');
  assert.match(sec, /subLineOf\(r, siteText, t, language\)/);
  assert.match(sec, /deleteLines\(row, t, language, siteText\)/);
  assert.match(sec, /describeStored\(stored, t\)/);
  const sh = read('screens/components/InsulinSheets.js');
  const edit = sh.slice(sh.indexOf('export function InsulinEditSheet'));
  assert.match(edit, /BodyMapModal[\s\S]*insulin/);
  assert.match(edit, /t\('ins_site_row'\)/);
  assert.match(edit, /sites: \{ \.\.\.draft\.sites/);
  assert.match(read('screens/components/InsulinConsultSheet.js'), /siteOf: siteText/);
  assert.match(read('lib/insulinDiary.js'), /site: d\.injection_site \|\| null/);
});
