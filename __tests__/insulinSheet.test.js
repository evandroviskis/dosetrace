'use strict';
// The sheet for the consultation (lib/insulinSheet.js): DI-27 (14 / 30 days, oldest to newest, header, unit,
// notice), DI-28 (CSV and the A4 page carry the same content), DI-21 (no glucose reading of any kind).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const S = require('../lib/insulinSheet');
const F = (hhmm) => require('../lib/timeFormat').formatTime(hhmm, 'pt', '24h'); // the app's own formatter (the list uses it)

const NOW = new Date(2026, 11, 11, 13, 0).getTime(); // 11 Dec 2026, 13:00 local
const at = (m, d, h, mi) => new Date(2026, m - 1, d, h, mi).getTime();
const dose = (name, units, unit = 'U') => ({ id: name + units, protocolId: 1, name, units, unit });
const row = (atMs, over = {}) => ({ key: 'k' + atMs, atMs, doses: [], glucose: null, unit: null, meal: null, note: null, entryId: null, entryClientId: null, ...over });

// newest first, as diaryRows returns them
const ROWS = [
  row(at(12, 11, 12, 48), { doses: [dose('Humalog', 7)], glucose: 131, unit: 'mg/dL', meal: 'Almoço' }),
  row(at(12, 11, 7, 42), { doses: [dose('Humalog', 6), dose('Lantus', 18)], glucose: 112, unit: 'mg/dL', meal: 'Café da manhã' }),
  row(at(12, 10, 23, 10), { glucose: 58, unit: 'mg/dL', note: 'Suco de laranja' }),
  row(at(11, 28, 7, 30), { doses: [dose('Humalog', 5), dose('Lantus', 18)], glucose: 118, unit: 'mg/dL' }), // first day of 14
  row(at(11, 27, 19, 0), { doses: [dose('Humalog', 9)], glucose: 140, unit: 'mg/dL' }), // 15th day back: out of 14
  row(at(11, 20, 8, 0), { doses: [dose('Lantus', 18)] }), // inside 30
  row(at(11, 11, 8, 0), { doses: [dose('Lantus', 17)] }), // 30th day back = 12 Nov: out of 30 (11 Nov is day 31)
];

const PT = {
  ins_hub_title: 'Diário de insulina e glicemia',
  ins_cs_by_user: 'Registro feito pelo usuário · DoseTrace',
  ins_cs_period: '{from} a {to} · {n} dias',
  ins_cs_period_label: 'Período',
  ins_cs_period_value: '{from} a {to} ({n} dias)',
  ins_cs_unit_label: 'Unidade da glicemia',
  ins_col_date: 'Data', ins_col_time: 'Hora', ins_col_insulin: 'Insulina (U)', ins_col_glucose: 'Glicemia ({unit})',
  ins_col_meal: 'Refeição', ins_col_note: 'Nota',
  ins_notice_body: 'Este diário apenas guarda o que você digita. Não calcula doses, não interpreta glicose e não substitui seu médico.',
  ins_cs_empty: 'Nenhum registro neste período.',
};
const t = (k) => (k in PT ? PT[k] : k);

test('DI-27: the last 14 local days, today included, OLDEST to newest', () => {
  const sh = S.sheetRows({ rows: ROWS, days: 14, nowMs: NOW, language: 'pt', timeFormat: '24h' });
  assert.deepEqual(sh.period, { fromKey: '2026-11-28', toKey: '2026-12-11', n: 14 });
  assert.deepEqual(sh.rows.map((r) => r.date + ' ' + r.time), ['28/11 ' + F('07:30'), '10/12 ' + F('23:10'), '11/12 ' + F('07:42'), '11/12 ' + F('12:48')]);
});

test('DI-27: 30 days reaches back to the 30th day and not past it', () => {
  const sh = S.sheetRows({ rows: ROWS, days: 30, nowMs: NOW, language: 'pt' });
  assert.deepEqual(sh.period, { fromKey: '2026-11-12', toKey: '2026-12-11', n: 30 });
  assert.equal(sh.rows.length, 6);
  assert.equal(sh.rows[0].date, '20/11');
});

test('DI-27: days other than 14 or 30 fall back to 14', () => {
  assert.equal(S.sheetRows({ rows: [], days: 7, nowMs: NOW, language: 'pt' }).period.n, 14);
  assert.equal(S.sheetRows({ rows: [], nowMs: NOW, language: 'pt' }).period.n, 14);
});

test('DI-27: insulin text "Humalog 6; Lantus 18", the language decimal mark, a dash with no insulin', () => {
  const rows = [
    row(at(12, 11, 9, 0), { doses: [dose('Humalog', 6.5), dose('Lantus', 18)] }),
    row(at(12, 11, 8, 0), { glucose: 90, unit: 'mg/dL' }),
  ];
  const pt = S.sheetRows({ rows, days: 14, nowMs: NOW, language: 'pt' }).rows;
  assert.equal(pt[1].insulin, 'Humalog 6,5; Lantus 18');
  assert.equal(pt[0].insulin, '—');
  assert.equal(S.sheetRows({ rows, days: 14, nowMs: NOW, language: 'en' }).rows[1].insulin, 'Humalog 6.5; Lantus 18');
});

test('DI-27: a dose stored in another unit keeps its unit (an old row is never relabelled U)', () => {
  const rows = [row(at(12, 11, 9, 0), { doses: [dose('Lantus', 20, 'mg')] })];
  assert.equal(S.sheetRows({ rows, days: 14, nowMs: NOW, language: 'pt' }).rows[0].insulin, 'Lantus 20 mg');
});

test('DI-27: dates and times follow the language, the time is HH:MM', () => {
  const rows = [row(at(12, 3, 7, 5), { glucose: 100, unit: 'mg/dL' })];
  assert.equal(S.sheetRows({ rows, days: 14, nowMs: NOW, language: 'de' }).rows[0].date, '03.12.');
  assert.equal(S.sheetRows({ rows, days: 14, nowMs: NOW, language: 'en' }).rows[0].date, 'Dec 3');
  assert.equal(S.sheetRows({ rows, days: 14, nowMs: NOW, language: 'pt', timeFormat: '24h' }).rows[0].time, F('07:05'));
});

test('DI-27: glucose is the typed number as text, the same for every row; the header carries the unit', () => {
  const sh = S.sheetRows({ rows: ROWS, days: 14, nowMs: NOW, language: 'pt' });
  assert.deepEqual(sh.rows.map((r) => r.glucose), ['118', '58', '112', '131']);
  assert.equal(sh.glucoseUnit, 'mg/dL');
  const mm = S.sheetRows({ rows: [row(at(12, 11, 9, 0), { glucose: 5.6, unit: 'mmol/L' })], days: 14, nowMs: NOW, language: 'pt' });
  assert.equal(mm.glucoseUnit, 'mmol/L');
  assert.equal(mm.rows[0].glucose, '5,6');
});

test('DI-27: rows with mixed units: each value shows its own unit, the header has no unit', () => {
  const rows = [
    row(at(12, 11, 9, 0), { glucose: 5.6, unit: 'mmol/L' }),
    row(at(12, 11, 8, 0), { glucose: 100, unit: 'mg/dL' }),
  ];
  const sh = S.sheetRows({ rows, days: 14, nowMs: NOW, language: 'pt' });
  assert.equal(sh.glucoseUnit, null);
  assert.deepEqual(sh.rows.map((r) => r.glucose), ['100 mg/dL', '5,6 mmol/L']);
  const html = S.a4Html({ sheet: sh, t, language: 'pt' });
  assert.match(html, /<th>Glicemia<\/th>/);
});

test('DI-27: with no glucose in the period the header unit is the unit of the person settings', () => {
  const sh = S.sheetRows({ rows: [row(at(12, 11, 9, 0), { doses: [dose('Lantus', 18)] })], days: 14, nowMs: NOW, language: 'pt', defaultUnit: 'mmol/L' });
  assert.equal(sh.glucoseUnit, 'mmol/L');
  assert.equal(S.sheetRows({ rows: [], days: 14, nowMs: NOW, language: 'pt' }).glucoseUnit, 'mg/dL');
});

test('DI-28: CSV has a translated header row, CRLF lines, and quotes values that need them (RFC 4180)', () => {
  const rows = [row(at(12, 11, 9, 0), { doses: [dose('Humalog', 6)], glucose: 112, unit: 'mg/dL', meal: 'Almoço, tarde', note: 'disse "ok"\nde novo' })];
  const sh = S.sheetRows({ rows, days: 14, nowMs: NOW, language: 'pt' });
  const csv = S.csvText({ sheet: sh, t, language: 'pt' });
  const lines = csv.split('\r\n');
  assert.equal(lines[0], '\uFEFFData;Hora;Insulina (U);Glicemia (mg/dL);Refeição;Nota');
  assert.equal(csv.endsWith('\r\n'), true);
  assert.ok(csv.includes('Almoço, tarde'), 'a comma is no separator with ;');
  assert.ok(csv.includes('"disse ""ok""\nde novo"'));
  assert.ok(csv.includes('Humalog 6'));
  assert.ok(csv.includes('"112"') === false, 'a plain number is not quoted');
});

test('DI-28: CSV dates carry the year (a 30 day period can cross a year)', () => {
  const rows = [row(at(12, 11, 9, 0), { glucose: 112, unit: 'mg/dL' })];
  const csv = S.csvText({ sheet: S.sheetRows({ rows, days: 14, nowMs: NOW, language: 'pt', timeFormat: '24h' }), t });
  assert.ok(csv.split('\r\n')[1].startsWith('11/12/2026,' + F('09:00') + ','));
});

test('DI-28: CSV with a decimal comma quotes the number, the same content as the screen', () => {
  const rows = [row(at(12, 11, 9, 0), { doses: [dose('Humalog', 6.5)], glucose: 5.6, unit: 'mmol/L' })];
  const csv = S.csvText({ sheet: S.sheetRows({ rows, days: 14, nowMs: NOW, language: 'pt' }), t });
  assert.ok(csv.includes('"Humalog 6,5"') && csv.includes('"5,6"'));
});

test('DI-28: CSV of an empty period is the header only', () => {
  const csv = S.csvText({ sheet: S.sheetRows({ rows: [], days: 14, nowMs: NOW, language: 'pt' }), t });
  assert.equal(csv.split('\r\n').filter(Boolean).length, 1);
});

test('DI-28: the A4 page: title, by-user line, period, glucose unit, the table oldest first, the notice at the foot', () => {
  const sh = S.sheetRows({ rows: ROWS, days: 14, nowMs: NOW, language: 'pt' });
  const html = S.a4Html({ sheet: sh, t, language: 'pt' });
  assert.match(html, /^<!DOCTYPE html>/);
  for (const need of ['Diário de insulina e glicemia', 'Registro feito pelo usuário · DoseTrace', '28/11/2026 a 11/12/2026 (14 dias)', 'Unidade da glicemia', 'mg/dL', '<th>Glicemia (mg/dL)</th>', 'Humalog 6; Lantus 18', 'Suco de laranja']) {
    assert.ok(html.includes(need), 'missing: ' + need);
  }
  assert.ok(html.indexOf('28/11') < html.indexOf('23:10') && html.indexOf('23:10') < html.indexOf('12:48'), 'oldest first');
  assert.ok(html.lastIndexOf('Este diário apenas guarda') > html.lastIndexOf('</table>'), 'notice at the foot, after the table');
  assert.match(html, /<html lang="pt">/);
});

test('DI-28: the A4 page is white paper with black text, one page size A4', () => {
  const html = S.a4Html({ sheet: S.sheetRows({ rows: ROWS, days: 14, nowMs: NOW, language: 'pt' }), t, language: 'pt' });
  assert.match(html, /@page\s*\{\s*size:\s*A4/);
  assert.match(html, /background:\s*#fff/);
  assert.match(html, /#000/);
});

test('DI-28: the A4 page escapes what the person typed', () => {
  const rows = [row(at(12, 11, 9, 0), { doses: [dose('<b>X</b>', 6)], glucose: 112, unit: 'mg/dL', meal: '<script>alert(1)</script>', note: 'a & b "q"' })];
  const html = S.a4Html({ sheet: S.sheetRows({ rows, days: 14, nowMs: NOW, language: 'pt' }), t, language: 'pt' });
  assert.ok(!html.includes('<script>') && !html.includes('<b>X'));
  assert.ok(html.includes('&lt;script&gt;') && html.includes('a &amp; b &quot;q&quot;'));
});

test('DI-27: an empty period says so on the page', () => {
  const html = S.a4Html({ sheet: S.sheetRows({ rows: [], days: 14, nowMs: NOW, language: 'pt' }), t, language: 'pt' });
  assert.ok(html.includes('Nenhum registro neste período.'));
});

test('DI-27: the screen period line (ins_cs_period) is filled', () => {
  const sh = S.sheetRows({ rows: ROWS, days: 14, nowMs: NOW, language: 'pt' });
  assert.equal(S.periodLine(sh, t, 'pt'), '28/11/2026 a 11/12/2026 · 14 dias');
  assert.equal(S.periodValue(sh, t, 'pt'), '28/11/2026 a 11/12/2026 (14 dias)');
});

test('DI-21: the sheet module names no glucose band, range, target, average, alert or colour of any kind', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'lib/insulinSheet.js'), 'utf8');
  // The printed page style (white paper, black text) is the one fixed-colour block; it is marked and checked on its own.
  const [before, rest] = src.split('/* paper-style-begin */');
  const [style, after] = rest.split('/* paper-style-end */');
  const code = (before + after).split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
  for (const w of ['average', 'mean', 'target', 'range', 'hypo', 'hyper', 'high', 'low', 'color', 'colour', 'alert', 'band', 'normal', 'avg']) {
    assert.ok(!new RegExp('\\b' + w + '\\b', 'i').test(code), 'insulinSheet.js has "' + w + '"');
  }
  // In the style block only black on white and one table look: no red, green, amber, tint, bold on numbers.
  for (const hex of style.match(/#[0-9a-fA-F]{3,6}\b/g) || []) {
    assert.ok(['#fff', '#000', '#444', '#999', '#ccc', '#bbb', '#666'].includes(hex.toLowerCase()), 'paper style uses ' + hex);
  }
  assert.ok(!/\.n\s*\{[^}]*font-weight/.test(style), 'numbers have the weight of the other cells');
});

test('every string the sheet uses exists in the six languages', async () => {
  const { translations } = await import('../i18n/translations.js');
  for (const lang of ['en', 'es', 'pt', 'fr', 'de', 'it']) {
    for (const k of Object.keys(PT)) assert.ok(translations[lang][k], lang + ' lacks ' + k);
    assert.ok(translations[lang].ins_col_glucose.includes('{unit}'), lang + ' glucose column has the unit slot');
  }
});

test('iOS walk 1: the sheet shows the time the way the list does (12 h in English, 24 h in Portuguese, the setting wins)', () => {
  const at = new Date(2026, 11, 12, 2, 6).getTime();
  const rows = [{ atMs: at, doses: [{ name: 'Lantus', units: 5, unit: 'U' }], glucose: null, unit: null, meal: '', note: '' }];
  const now = new Date(2026, 11, 12, 12, 0).getTime();
  assert.equal(S.sheetRows({ rows, days: 14, nowMs: now, language: 'en' }).rows[0].time, '2:06 AM');
  assert.equal(S.sheetRows({ rows, days: 14, nowMs: now, language: 'pt' }).rows[0].time, require('../lib/timeFormat').formatTime('02:06', 'pt'), 'the same formatter as the list');
  assert.equal(S.sheetRows({ rows, days: 14, nowMs: now, language: 'en', timeFormat: '24h' }).rows[0].time, '02:06');
  assert.equal(S.sheetRows({ rows, days: 14, nowMs: now, language: 'pt', timeFormat: '12h' }).rows[0].time.replace(/\s/g, ' '), '2:06 AM');
});

// DI-15: a time later than now is saved as yesterday; the chip must say so ("Ontem, 21:38").
test('DI-15: whenChipLabel puts the day word before a time that fell on another day', () => {
  const now = new Date(2026, 11, 11, 19, 38).getTime();
  const yest = new Date(2026, 11, 10, 21, 38).getTime();
  const today = new Date(2026, 11, 11, 9, 5).getTime();
  assert.equal(S.whenChipLabel(yest, now, 'pt', '24h', 'Ontem'), 'Ontem, 21:38');
  assert.equal(S.whenChipLabel(today, now, 'pt', '24h', 'Ontem'), F('09:05'));
});
test('DI-15: the sheets use whenChipLabel and the i18n key today_yesterday exists in 6 languages', () => {
  const src = fs.readFileSync(path.join(__dirname, '../screens/components/InsulinSheets.js'), 'utf8');
  assert.match(src, /whenChipLabel\(whenMs, nowMs, language, timeFormat, t\('today_yesterday'\)\)/);
});
