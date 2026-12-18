'use strict';
// Senior review fixes of the measurements diary (docs/specs/diario-medicoes.md): an edit keeps the remedy link and the
// day of the row, an ended protocol keeps its name, a revived protocol re-points its diary links, the pulse column
// shows only when some row has a pulse.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./helpers/syncHarness');
const core = require('../lib/syncCore');
const STORE = require('../lib/insulinDiaryStore');
const D = require('../lib/insulinDiary');
const M = require('../lib/measurements');
const S = require('../lib/insulinSheet');

const U = 'user-1';
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
let seq = 0;
const newId = () => `00000000-0000-4000-8000-${String(++seq + 5000).padStart(12, '0')}`;
const NOW = new Date(2026, 11, 16, 9, 30).getTime();
const other = (over = {}) => M.planMeasurement({ kind: 'other', name: 'Temperatura', valueText: '36,8', unitText: '°C', nowMs: NOW, whenMs: NOW - 3600000, language: 'pt', ...over });
const rowOf = (db) => D.diaryRows({ entries: STORE.readDiary(db, U).entries })[0];
const addProtocol = (db, over = {}) => {
  db.runSync(`INSERT INTO protocols (user_id, name, type, dose, active, remote_id, client_id, sync_status) VALUES (?, 'Losartana', 'recon', '1', ?, ?, NULL, 'synced')`, [U, over.active == null ? 1 : over.active, over.remote_id || 'cloud-p1']);
  return db.getFirstSync('SELECT id FROM protocols ORDER BY id DESC LIMIT 1').id;
};

test('review 1: editing the note of a row tied to an ended protocol keeps protocol_ref (store keeps it when protocolId is undefined)', () => {
  const db = H.makeDb();
  const pid = addProtocol(db);
  const r = STORE.recordMeasurement(db, { userId: U, plan: other(), protocolId: pid, newId, now: NOW });
  db.runSync('UPDATE protocols SET active = 0 WHERE id = ?', [pid]); // ended
  STORE.editMeasurementRow(db, { row: rowOf(db), plan: other({ note: 'novo' }), newId, now: NOW + 5 });
  const e = db.getFirstSync('SELECT protocol_ref, note FROM diary_entries WHERE id = ?', [r.entryId]);
  assert.deepEqual([e.protocol_ref, e.note], ['cloud-p1', 'novo']);
});

test('review 1: the sheet sends undefined for an untouched remedy on edit, and null only for an explicit Nenhum', () => {
  const choices = [{ id: 1, name: 'A' }];
  assert.equal(M.protocolIdToSend({ editing: true, touched: false, protocolId: 7, choices }), undefined);
  assert.equal(M.protocolIdToSend({ editing: true, touched: true, protocolId: null, choices }), null);
  assert.equal(M.protocolIdToSend({ editing: true, touched: true, protocolId: 1, choices }), 1);
  assert.equal(M.protocolIdToSend({ editing: false, touched: false, protocolId: 1, choices }), 1);
  assert.equal(M.protocolIdToSend({ editing: false, touched: false, protocolId: null, choices }), null);
});

test('review 1: an ended protocol that is the current link is still a choice, with its name', () => {
  const ended = { id: 3, active: 0, name: 'Losartana', remote_id: 'cloud-p1' };
  const running = { id: 4, active: 1, name: 'Outro', remote_id: 'cloud-p2' };
  const nameOf = (p) => p.name;
  assert.deepEqual(M.remedyChoices([ended, running], nameOf).map((x) => x.id), [4], 'new links: running only');
  assert.deepEqual(M.remedyChoicesFor([ended, running], nameOf, 'cloud-p1').map((x) => x.id), [4, 3]);
  assert.deepEqual(M.remedyChoicesFor([ended, running], nameOf, null).map((x) => x.id), [4]);
  assert.match(read('screens/components/MeasurementSheet.js'), /protocolIdToSend/);
});

test('review 2: the remedy name resolves against ended protocols too (history and export)', () => {
  const history = [{ id: 3, active: 0, name: 'Losartana', remote_id: 'cloud-p1' }];
  const resolve = M.remedyResolver(history, (p) => p.name);
  assert.equal(resolve('cloud-p1'), 'Losartana');
  assert.equal(resolve('gone'), '');
  assert.doesNotMatch(read('screens/components/useInsulinDiary.js'), /remedyOf:[^\n]*active/);
  const rows = D.diaryRows({ entries: [{ id: 1, client_id: 'a', logged_at: new Date(NOW).toISOString(), kind: 'other', other_name: 'T', other_value: '1', protocol_ref: 'cloud-p1' }], remedyOf: resolve });
  const sh = S.sheetRows({ rows, days: 14, nowMs: NOW + 60000, language: 'pt' });
  assert.equal(sh.rows[0].remedy, 'Losartana');
});

test('review 3: editing the time of a 10-day-old row keeps its date', () => {
  const db = H.makeDb();
  const old = new Date(2026, 11, 6, 8, 0).getTime(); // 10 days back
  const r = STORE.recordMeasurement(db, { userId: U, plan: other({ whenMs: old, nowMs: old + 3600000 }), newId, now: old + 3600000 });
  const row = rowOf(db);
  const later = M.whenKeepingDay(row.atMs, '21:15', NOW);
  STORE.editMeasurementRow(db, { row, plan: other({ whenMs: later }), atMs: later, newId, now: NOW });
  const at = new Date(db.getFirstSync('SELECT logged_at FROM diary_entries WHERE id = ?', [r.entryId]).logged_at);
  assert.deepEqual([at.getFullYear(), at.getMonth(), at.getDate(), at.getHours(), at.getMinutes()], [2026, 11, 6, 21, 15]);
  assert.equal(M.daysBack(old, NOW), 10);
  assert.match(read('screens/components/InsulinSheets.js'), /whenKeepingDay/);
});

test('review 3: a time edit of an older row in editDiaryRow does not move its day either', () => {
  const db = H.makeDb();
  const old = new Date(2026, 11, 6, 8, 0).getTime();
  const r = STORE.recordGlucose(db, { userId: U, plan: { ok: true, entry: { logged_at: new Date(old).toISOString(), glucose_value: 100, glucose_unit: 'mg/dL', meal: null, note: null } }, newId, now: old });
  const row = D.diaryRows({ entries: STORE.readDiary(db, U).entries })[0];
  const at = new Date(2026, 11, 6, 20, 0).getTime();
  STORE.editDiaryRow(db, { userId: U, row, edits: { atMs: at, doses: [], entry: { glucose_value: 100, glucose_unit: 'mg/dL', meal: null, note: 'x' } }, newId, now: NOW });
  const d = new Date(db.getFirstSync('SELECT logged_at FROM diary_entries WHERE id = ?', [r.entryId || row.entryId]).logged_at);
  assert.deepEqual([d.getDate(), d.getHours()], [6, 20]);
});

test('review 4: the migration has no unused protocol_ref index and stays APPLIED', () => {
  const sql = read('supabase/migrations/20261217000000_measurements_diary.sql');
  assert.doesNotMatch(sql, /diary_entries_protocol_ref_idx/);
  assert.match(sql, /-- STATUS: APPLIED 2026-12-17/);
});

test('review 5: a revived protocol re-points the diary links to its new cloud id', async () => {
  const db = H.makeDb();
  const cloud = H.makeCloud();
  const p = await cloud.insert('protocols', { user_id: U, name: 'P', type: 'recon', dose: '250', active: true, deleted_at: null });
  await core.pullChanges(db, cloud, U);
  const pid = db.getFirstSync('SELECT id FROM protocols WHERE remote_id = ?', [p.data.id]).id;
  const r = STORE.recordMeasurement(db, { userId: U, plan: other(), protocolId: pid, newId, now: NOW });
  await core.pushPending(db, cloud, U);
  await cloud.delete('protocols', p.data.id); // an older build purged it: the cloud row is gone
  db.runSync(`UPDATE protocols SET name = 'P2', updated_at = 'L1', sync_status = 'pending' WHERE id = ?`, [pid]);
  await core.pushPending(db, cloud, U);
  const now = db.getFirstSync('SELECT remote_id FROM protocols WHERE id = ?', [pid]).remote_id;
  const e = db.getFirstSync('SELECT protocol_ref FROM diary_entries WHERE id = ?', [r.entryId]);
  assert.equal(e.protocol_ref, now);
});

test('review 6: the pulse column shows only when some exported row has a pulse (CSV, A4 and the screen)', () => {
  const t = (k) => ({ ins_col_date: 'Data', ins_col_time: 'Hora', meas_col_what: 'Medição', meas_col_value: 'Valor', meas_col_unit: 'Unidade', meas_col_pulse: 'Pulso (bpm)', meas_col_remedy: 'Remédio', ins_col_note: 'Nota', ins_hub_title: 'Diário' }[k] || k);
  const base = { id: 1, client_id: 'a', logged_at: new Date(NOW - 3600000).toISOString(), kind: 'pressure', systolic: 128, diastolic: 82 };
  const mk = (pulse) => S.sheetRows({ rows: D.diaryRows({ entries: [{ ...base, pulse }] }), days: 14, nowMs: NOW, language: 'pt' });
  const without = mk(null);
  assert.equal(without.hasPulse, false);
  assert.ok(!S.columns(without, t).includes('Pulso (bpm)'));
  assert.ok(!S.csvText({ sheet: without, t, language: 'pt' }).includes('Pulso'));
  assert.ok(!S.a4Html({ sheet: without, t, language: 'pt' }).includes('Pulso'));
  assert.equal(S.cells(without, without.rows[0], t).length, S.columns(without, t).length);
  const withP = mk(68);
  assert.equal(withP.hasPulse, true);
  assert.ok(S.columns(withP, t).includes('Pulso (bpm)'));
  assert.ok(S.csvText({ sheet: withP, t, language: 'pt' }).includes('Pulso (bpm)'));
  assert.ok(S.a4Html({ sheet: withP, t, language: 'pt' }).includes('Pulso (bpm)'));
  assert.equal(S.cells(withP, withP.rows[0], t).length, S.columns(withP, t).length);
});

// ---- second iPhone proof pass (design mismatches) ----
test('proof 2a: every monospace style of the diary sheets uses a real font name (MONO is an object: fontFamily: MONO drew the system font)', () => {
  for (const f of ['screens/components/InsulinSheets.js', 'screens/components/InsulinDiarySection.js', 'screens/components/GlucoseUnitSheets.js', 'screens/components/DoseFixSheet.js']) {
    assert.ok(!/fontFamily: MONO[,} ]/.test(read(f)), `${f}: fontFamily must be MONO['500'], not the MONO object`);
  }
});

test('proof 2b: the "Confira os numeros" line of the pressure sheet takes the place of the hint, without the insulin indentation', () => {
  const sheet = read('screens/components/MeasurementSheet.js');
  const block = sheet.slice(sheet.indexOf("f.kind === 'pressure' ?"), sheet.indexOf("f.kind === 'other' ?"));
  assert.ok(!/style=\{s\.check\}/.test(block), 'the insulin check style (indented) is not used');
  assert.ok(!/checkSlot/.test(sheet), 'no reserved slot (pass 3: it left a gap under the hint)');
});

test('proof 2c: the Settings group of the diary carries the diary name in 6 languages (same as the hub title)', () => {
  const src = read('i18n/translations.js').replace(/export\s+const/g, 'const') + '\nmodule.exports = { translations };';
  const mod = { exports: {} };
  new Function('module', 'exports', src)(mod, mod.exports);
  for (const l of ['en', 'es', 'pt', 'fr', 'de', 'it']) assert.equal(mod.exports.translations[l].ins_set_group, mod.exports.translations[l].ins_hub_title, l);
});

test('proof 2d: the on-screen consult table never breaks a word: every column is at least as wide as its longest word, the table scrolls sideways when the screen is narrower', () => {
  const S2 = require('../lib/insulinSheet');
  const head = ['Data', 'Hora', 'Medição', 'Valor', 'Unidade', 'Pulso (bpm)', 'Remédio', 'Nota'];
  const rows = [['17/12', '00:47', 'Pressão arterial', '130/85', 'mmHg', '68', 'Humalog', '']];
  const widths = [0.085, 0.08, 0.13, 0.105, 0.125, 0.085, 0.115, 0.15].map((x) => x / 0.875);
  const narrow = S2.tableColumnsPx({ head, rows, widths, available: 330, fontSize: 9 });
  assert.equal(narrow.cols.length, 8);
  const word = (txt) => Math.max(...String(txt).split(/\s+/).map((w) => w.length));
  const cells = [head, ...rows];
  narrow.cols.forEach((w, i) => assert.ok(w >= Math.max(...cells.map((r) => word(r[i]))) * 9 * 0.6, `col ${i} fits its longest word`));
  assert.ok(narrow.total >= 330 && narrow.total === narrow.cols.reduce((a, b) => a + b, 0));
  const wide = S2.tableColumnsPx({ head, rows, widths, available: 2000, fontSize: 9 });
  assert.ok(Math.abs(wide.total - 2000) < 1, 'a wide screen keeps the proportional table');
  const sheet = read('screens/components/InsulinConsultSheet.js');
  assert.match(sheet, /horizontal/);
  assert.match(sheet, /tableColumnsPx/);
});

test('proof 2e: when the consult table is wider than the screen (Android phone, 1080 px) the person is told to swipe sideways and the scroll bar stays visible; the hint exists in 6 languages and shows only on overflow', () => {
  const sheet = read('screens/components/InsulinConsultSheet.js');
  assert.match(sheet, /persistentScrollbar/);
  assert.match(sheet, /px\.total > tableW \+ 1 \? \(\s*<WholeWordText style=\{s\.pSwipe\}[^>]*>\{t\('ins_cs_swipe'\)\}/);
  const src = read('i18n/translations.js').replace(/export\s+const/g, 'const') + '\nmodule.exports = { translations };';
  const mod = { exports: {} };
  new Function('module', 'exports', src)(mod, mod.exports);
  for (const l of ['en', 'es', 'pt', 'fr', 'de', 'it']) assert.ok(String(mod.exports.translations[l].ins_cs_swipe || '').length > 10, l);
});
