'use strict';
// The sheet for the consultation (lib/insulinSheet.js): DI-27 (oldest to newest, header, notice), DI-28 (CSV and the A4 page
// carry the same content), DI-21 (no glucose reading of any kind), DM-20 (7 / 14 / 30 / 90 days or all) and DM-21 (the
// neutral columns for every measurement type).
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
  ins_hub_title: 'Diário de medições',
  ins_cs_by_user: 'Registro feito pelo usuário · DoseTrace',
  ins_cs_period: '{from} a {to} · {n} dias',
  ins_cs_period_label: 'Período',
  ins_cs_period_value: '{from} a {to} ({n} dias)',
  ins_col_date: 'Data', ins_col_time: 'Hora', ins_col_insulin: 'Insulina (U)',
  meas_col_what: 'Medição', meas_col_value: 'Valor', meas_col_unit: 'Unidade', meas_col_pulse: 'Pulso (bpm)', meas_col_remedy: 'Remédio',
  meas_glucose: 'Glicemia', meas_pressure: 'Pressão arterial', meas_pulse_line: 'pulso {n} bpm',
  ins_col_meal: 'Refeição', ins_col_note: 'Nota',
  ins_notice_body: 'Este diário apenas guarda o que você digita. Não calcula doses, não interpreta glicose e não substitui seu médico.',
  meas_footer: 'Este diário apenas guarda o que você digita. Não calcula doses, não interpreta suas medições e não substitui seu médico.',
  meas_footer_plain: 'Este diário apenas guarda o que você digita. Não interpreta suas medições e não substitui seu médico.',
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

test('DM-20: 7, 14, 30 and 90 days each end today; any other value falls back to 30; Tudo starts at the oldest record', () => {
  const p = (days, rows = []) => S.sheetRows({ rows, days, nowMs: NOW, language: 'pt' }).period;
  assert.deepEqual(p(7), { fromKey: '2026-12-05', toKey: '2026-12-11', n: 7 });
  assert.deepEqual(p(90), { fromKey: '2026-09-13', toKey: '2026-12-11', n: 90 });
  assert.equal(p(5).n, 30);
  assert.equal(p(undefined).n, 30);
  assert.deepEqual(p('all', ROWS), { fromKey: '2026-11-11', toKey: '2026-12-11', n: 31 }, 'Tudo: from the day of the oldest record');
  assert.equal(S.sheetRows({ rows: ROWS, days: 'all', nowMs: NOW, language: 'pt' }).rows.length, ROWS.length, 'every record');
  assert.equal(S.sheetRows({ rows: ROWS, days: 7, nowMs: NOW, language: 'pt' }).rows.length, 3);
});

test('DM-21: glucose is the typed number as text with its own unit in its own cell, the same for every row', () => {
  const sh = S.sheetRows({ rows: ROWS, days: 14, nowMs: NOW, language: 'pt' });
  assert.deepEqual(sh.rows.map((r) => r.value), ['118', '58', '112', '131']);
  assert.deepEqual(sh.rows.map((r) => r.unit), ['mg/dL', 'mg/dL', 'mg/dL', 'mg/dL']);
  const mm = S.sheetRows({ rows: [row(at(12, 11, 9, 0), { glucose: 5.6, unit: 'mmol/L' })], days: 14, nowMs: NOW, language: 'pt' });
  assert.deepEqual([mm.rows[0].value, mm.rows[0].unit], ['5,6', 'mmol/L']);
});

test('DM-21: rows with mixed units: each value shows its own unit, no unit is guessed for the sheet', () => {
  const rows = [row(at(12, 11, 9, 0), { glucose: 5.6, unit: 'mmol/L' }), row(at(12, 11, 8, 0), { glucose: 100, unit: 'mg/dL' })];
  const sh = S.sheetRows({ rows, days: 14, nowMs: NOW, language: 'pt' });
  assert.deepEqual(sh.rows.map((r) => [r.value, r.unit]), [['100', 'mg/dL'], ['5,6', 'mmol/L']]);
  assert.match(S.a4Html({ sheet: sh, t, language: 'pt' }), /<th>Unidade<\/th>/);
});

const MEAS = [
  row(at(12, 10, 8, 0), { kind: 'other', otherName: 'Temperatura', otherValue: '36,8', otherUnit: '°C' }),
  row(at(12, 11, 8, 5), { kind: 'pressure', systolic: 128, diastolic: 82, pulse: 68, remedy: 'Losartana', note: 'em casa' }),
  row(at(12, 11, 9, 0), { kind: 'pressure', systolic: 126, diastolic: 80, pulse: null }),
];

test('DM-21: pressure, other measure and glucose share the same neutral columns: date, time, what, value, unit, pulse (its own column), remedy, note', () => {
  const sh = S.sheetRows({ rows: MEAS, days: 14, nowMs: NOW, language: 'pt' });
  assert.equal(sh.hasInsulin, false);
  assert.deepEqual(S.columns(sh, t), ['Data', 'Hora', 'Medição', 'Valor', 'Unidade', 'Pulso (bpm)', 'Remédio', 'Nota']);
  const cells = sh.rows.map((r) => S.cells(sh, r, t));
  assert.deepEqual(cells[0].slice(2), ['Temperatura', '36,8', '°C', '', '', '']);
  assert.deepEqual(cells[1].slice(2), ['Pressão arterial', '128/82', 'mmHg', '68', 'Losartana', 'em casa']);
  assert.deepEqual(cells[2].slice(2), ['Pressão arterial', '126/80', 'mmHg', '', '', '']);
});

test('DM-21: with insulin the insulin column and (with a meal) the meal column appear; without, they do not', () => {
  const sh = S.sheetRows({ rows: ROWS, days: 14, nowMs: NOW, language: 'pt' });
  assert.deepEqual(S.columns(sh, t), ['Data', 'Hora', 'Insulina (U)', 'Medição', 'Valor', 'Unidade', 'Remédio', 'Refeição', 'Nota']);
  assert.ok(!S.columns(S.sheetRows({ rows: MEAS, days: 14, nowMs: NOW, language: 'pt' }), t).includes('Refeição'));
});

test('DM-21 / DM-12: the exports carry no colour, range, summary or average row', () => {
  const sh = S.sheetRows({ rows: MEAS, days: 14, nowMs: NOW, language: 'pt' });
  const csv = S.csvText({ sheet: sh, t, language: 'pt' });
  assert.equal(csv.split('\r\n').filter(Boolean).length, 1 + MEAS.length, 'the header and one line per record, nothing else');
  assert.doesNotMatch(csv + S.a4Html({ sheet: sh, t, language: 'pt' }), /\b(alto|baixo|normal|média|media|average|total)\b/i);
});

test('DM-21: the CSV guards what the person typed in an "other measure" (name, value, unit) against formulas, and keeps the decimal comma quoted', () => {
  const rows = [row(at(12, 11, 9, 0), { kind: 'other', otherName: '=HYPERLINK("x")', otherValue: '+5', otherUnit: '@u', note: '-1' })];
  const sh = S.sheetRows({ rows, days: 14, nowMs: NOW, language: 'pt' });
  const line = S.csvText({ sheet: sh, t, language: 'pt' }).split('\r\n')[1];
  assert.ok(line.includes("'=HYPERLINK"), line);
  assert.ok(line.includes("'+5") && line.includes("'@u") && line.includes("'-1"), line);
  assert.doesNotMatch(line, /(^|;)[=+@-]/, 'no cell starts with a formula character');
  const n = S.csvText({ sheet: S.sheetRows({ rows: [row(at(12, 11, 9, 0), { kind: 'pressure', systolic: 128.5, diastolic: 82, pulse: 70 })], days: 14, nowMs: NOW, language: 'pt' }), t, language: 'pt' });
  assert.ok(n.includes('128,5/82') && !n.includes('"128,5/82"'), n); // a comma decimal is no separator with ";"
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

test('DI-28: CSV has a translated header row, CRLF lines, and quotes values that need them (RFC 4180)', () => {
  const rows = [row(at(12, 11, 9, 0), { doses: [dose('Humalog', 6)], glucose: 112, unit: 'mg/dL', meal: 'Almoço, tarde', note: 'disse "ok"\nde novo' })];
  const sh = S.sheetRows({ rows, days: 14, nowMs: NOW, language: 'pt' });
  const csv = S.csvText({ sheet: sh, t, language: 'pt' });
  const lines = csv.split('\r\n');
  assert.equal(lines[0], '\uFEFFData;Hora;Insulina (U);Medição;Valor;Unidade;Remédio;Refeição;Nota');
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

test('DI-28: the A4 page: title, by-user line, period, the table oldest first, the notice at the foot', () => {
  const sh = S.sheetRows({ rows: ROWS, days: 14, nowMs: NOW, language: 'pt' });
  const html = S.a4Html({ sheet: sh, t, language: 'pt' });
  assert.match(html, /^<!DOCTYPE html>/);
  for (const need of ['Diário de medições', 'Registro feito pelo usuário · DoseTrace', '28/11/2026 a 11/12/2026 (14 dias)', 'mg/dL', '<th>Unidade</th>', '<th>Valor</th>', 'Glicemia', 'Humalog 6; Lantus 18', 'Suco de laranja']) {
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

test('DM-21 / DM-32: the on-screen folha draws one width per column (found on the iPhone: the widths ignored the pulse column, so every column after Unidade took its neighbour width and headers broke inside words)', () => {
  const none = S.sheetRows({ rows: MEAS.filter((r) => !r.pulse && r.kind !== 'pressure' || r.kind === 'other'), days: 14, nowMs: NOW, language: 'pt' });
  for (const sh of [S.sheetRows({ rows: MEAS, days: 14, nowMs: NOW, language: 'pt' }), S.sheetRows({ rows: ROWS, days: 14, nowMs: NOW, language: 'pt' }), none]) {
    const w = S.columnWidths(sh);
    assert.equal(w.length, S.columns(sh, t).length, 'one width per column');
    assert.ok(Math.abs(w.reduce((a, b) => a + b, 0) - 1) < 1e-9, 'the widths add up to 1');
  }
});

test('DM-21 / DM-32: the on-screen folha shows the short date (day and month, as picture 3b) when the whole period is in one year, and the full date when it crosses a year; the CSV and the PDF keep the full date', () => {
  const sh = S.sheetRows({ rows: MEAS, days: 14, nowMs: NOW, language: 'pt' });
  assert.equal(S.previewCells(sh, sh.rows[0], t)[0], sh.rows[0].date);
  assert.notEqual(S.previewCells(sh, sh.rows[0], t)[0], sh.rows[0].dateFull);
  assert.equal(S.cells(sh, sh.rows[0], t)[0], sh.rows[0].dateFull, 'the file cells keep the full date');
  const crossing = S.sheetRows({ rows: [row(new Date(2026, 0, 3, 9, 0).getTime(), { kind: 'other', otherName: 'X', otherValue: '1', otherUnit: 'u' })], days: 'all', nowMs: new Date(2027, 0, 20, 9, 0).getTime(), language: 'pt' });
  assert.equal(S.previewCells(crossing, crossing.rows[0], t)[0], crossing.rows[0].dateFull, 'a period that crosses a year keeps the year');
});
