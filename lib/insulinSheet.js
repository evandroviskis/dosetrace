'use strict';
// The sheet for the consultation (docs/specs/diario-insulina.md DI-27, DI-28; docs/specs/diario-medicoes.md DM-20, DM-21;
// pictures 11 and 11b of docs/design/diario-insulina.html, 3b of docs/design/diario-medicoes.html). Pure (node --test:
// __tests__/insulinSheet.test.js).
//
// It lists what the person typed, oldest to newest, and nothing else: no reading of a number, no summary line, no
// average row, no mark on any value. Every number has the same look in the table, the CSV and the page. All measurement
// types share the same neutral columns: date, time, [insulin], what, value, unit, remedy, [meal], note.
const { formatDate, decimalText, WEEKDAYS_SHORT } = require('./localeFormat');
const { localISO } = require('./localDate');
const { storedGlucoseUnit } = require('./insulinDiary');
const { formatTime } = require('./timeFormat');
const { EXPORT_DAYS, DEFAULT_EXPORT_DAYS, exportRange, pressureText, footerKey } = require('./measurements');

const DASH = '—';

function pad2(n) { return String(n).padStart(2, '0'); }
function hhmm(ms) { const d = new Date(ms); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; }
function daysOf(days) { return EXPORT_DAYS.includes(days) ? days : DEFAULT_EXPORT_DAYS; }

// "Humalog 6; Lantus 18": each insulin with the units typed; a dose with no amount shows only its name.
function insulinText(doses, language, siteOf) {
  if (!doses || !doses.length) return DASH;
  return doses.map((d) => {
    if (d.units == null) return d.name;
    const unit = d.unit && d.unit !== 'U' ? ` ${d.unit}` : '';
    const site = typeof siteOf === 'function' && d.site ? siteOf(d.site) : null;
    return `${d.name} ${decimalText(d.units, language)}${unit}${site ? ` (${site})` : ''}`;
  }).join('; ');
}

// rows: diaryRows (any order). days: 7, 14, 30, 90 or 'all' (DM-20). → { rows (oldest first), period { fromKey, toKey, n },
// hasInsulin (some row has an insulin dose), hasMeal }.
// Each row: { atMs, dayKey, date ('DD/MM' of the language), dateFull (with the year), time (formatTime: the language / Ajustes look),
// insulin, whatKind ('glucose' | 'pressure' | 'other' | ''), whatName (the typed name of an other measure), value (text: the typed
// number, "128/82", or the typed text), unit (its own unit), remedy, pulse (text, pressure only), meal, note }.
function sheetRows({ rows = [], days = DEFAULT_EXPORT_DAYS, nowMs = Date.now(), language = 'en', timeFormat, siteOf } = {}) {
  const n = daysOf(days);
  const span = exportRange(n, rows, nowMs);
  const toKey = localISO(new Date(nowMs));
  const fromKey = localISO(new Date(span.fromMs));
  const inside = (rows || []).filter((r) => r && Number.isFinite(r.atMs) && r.atMs >= span.fromMs && r.atMs <= nowMs)
    .sort((a, b) => a.atMs - b.atMs);
  const out = inside.map((r) => {
    const base = {
      atMs: r.atMs,
      dayKey: localISO(new Date(r.atMs)),
      date: formatDate(r.atMs, language, 'numericDayMonth'),
      dateFull: formatDate(r.atMs, language, 'numeric'),
      time: formatTime(hhmm(r.atMs), language, timeFormat), // the app's own time look, as the list shows it
      insulin: insulinText(r.doses, language, siteOf),
      whatKind: '', whatName: '', value: '', unit: '', pulse: '',
      remedy: r.remedy || '',
      meal: r.meal || '',
      note: r.note || '',
    };
    if (r.kind === 'pressure') { base.whatKind = 'pressure'; base.value = pressureText(r, language); base.unit = 'mmHg'; if (r.pulse != null) base.pulse = decimalText(r.pulse, language); }
    else if (r.kind === 'other') { base.whatKind = 'other'; base.whatName = r.otherName || ''; base.value = r.otherValue == null ? '' : String(r.otherValue); base.unit = r.otherUnit || ''; }
    else if (r.glucose != null) { base.whatKind = 'glucose'; base.value = decimalText(r.glucose, language); base.unit = storedGlucoseUnit(r.unit); }
    return base;
  });
  return { rows: out, period: { fromKey, toKey, n: span.n }, hasInsulin: out.some((r) => r.insulin !== DASH), hasMeal: out.some((r) => r.meal), hasPulse: out.some((r) => r.pulse) };
}

const { BOM, csvSep, csvGuard, csvQuote } = require('./csvSafe');

function fill(text, vars) {
  return String(text).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}
function periodVars(sheet, language) {
  return { from: formatDate(sheet.period.fromKey, language, 'numeric'), to: formatDate(sheet.period.toKey, language, 'numeric'), n: sheet.period.n };
}
// "28/11/2026 a 11/12/2026 · 14 dias" (the screen) and "... (14 dias)" (the page header).
function periodLine(sheet, t, language) { return fill(t('ins_cs_period'), periodVars(sheet, language)); }
function periodValue(sheet, t, language) { return fill(t('ins_cs_period_value'), periodVars(sheet, language)); }

// The column names (DM-21): the insulin column only when some row has an insulin, the meal column only when some row has a meal.
function columns(sheet, t) {
  const cols = [t('ins_col_date'), t('ins_col_time')];
  if (sheet.hasInsulin) cols.push(t('ins_col_insulin'));
  cols.push(t('meas_col_what'), t('meas_col_value'), t('meas_col_unit'));
  if (sheet.hasPulse) cols.push(t('meas_col_pulse'));
  cols.push(t('meas_col_remedy'));
  if (sheet.hasMeal) cols.push(t('ins_col_meal'));
  cols.push(t('ins_col_note'));
  return cols;
}
// What a row measures: "Glicemia", "Pressão arterial" or the name the person typed.
function whatText(r, t) {
  return r.whatKind === 'glucose' ? t('meas_glucose') : r.whatKind === 'pressure' ? t('meas_pressure') : r.whatName;
}
// The note cell: only the note typed (the pulse has its own column).
function noteText(r) {
  return r.note || '';
}
// The cells of one row, in the order of columns(): text the person typed goes through csvGuard in the CSV.
function cells(sheet, r, t) {
  const c = [r.dateFull, r.time];
  if (sheet.hasInsulin) c.push(r.insulin);
  c.push(whatText(r, t), r.value, r.unit);
  if (sheet.hasPulse) c.push(r.pulse);
  c.push(r.remedy);
  if (sheet.hasMeal) c.push(r.meal);
  c.push(noteText(r));
  return c;
}
// The on-screen folha (picture 3b): the date as day and month when the whole period is in one year (it reads on a phone;
// the period line above carries the years), the full date otherwise. The CSV and the PDF keep cells() with the full date.
function previewCells(sheet, r, t) {
  const c = cells(sheet, r, t);
  const sameYear = sheet.period && String(sheet.period.fromKey).slice(0, 4) === String(sheet.period.toKey).slice(0, 4);
  if (sameYear && r.date) c[0] = r.date;
  return c;
}
// The widths of the on-screen columns, one per column of columns() (they add up to 1).
function columnWidths(sheet) {
  const w = [0.085, 0.08];
  if (sheet.hasInsulin) w.push(0.14);
  w.push(0.13, 0.105, 0.125);
  if (sheet.hasPulse) w.push(0.085);
  w.push(0.115);
  if (sheet.hasMeal) w.push(0.09);
  w.push(0.15);
  const sum = w.reduce((a, b) => a + b, 0);
  return w.map((x) => x / sum);
}
// On-screen table columns in pixels: the proportional width, never narrower than the column's longest word (header or
// cell), so no word breaks in the middle; when the minimums do not fit the screen the table is wider and scrolls sideways.
function tableColumnsPx({ head, rows, widths, available, fontSize = 9 }) {
  const longest = (i) => Math.max(...[head[i], ...rows.map((r) => r[i])].map((v) => Math.max(0, ...String(v == null ? '' : v).split(/\s+/).map((w) => w.length))));
  const cols = widths.map((w, i) => Math.max(Math.ceil(longest(i) * fontSize * 0.66 + 5), w * (available || 0)));
  return { cols, total: cols.reduce((a, b) => a + b, 0) };
}
// Which cells hold text the person typed (the CSV guards them against formulas): everything but date, time and the
// fixed words of the app.
function typedCell(sheet, r, i) {
  const first = sheet.hasInsulin ? 3 : 2; // index of "what"
  const idx = i - first; // 0 what, 1 value, 2 unit, 3 pulse, 4 remedy, 5 meal | note
  if (i < 2) return false;
  if (sheet.hasInsulin && i === 2) return true;
  if (idx === 0) return r.whatKind === 'other';
  if (idx === 1) return r.whatKind === 'other';
  if (idx === 2) return r.whatKind === 'other';
  if (idx === 3 && sheet.hasPulse) return false; // the pulse is a number the app formats
  return true;
}

// ── CSV (RFC 4180): CRLF lines, a header row, a value in quotes when it holds the separator, a quote or a line
// break. The separator follows the language (lib/csvSafe: ";" with a decimal comma), a UTF-8 BOM opens the file
// and a text cell (insulin name, meal, note) that starts with = + - @ gets an apostrophe (formula injection).
function csvText({ sheet, t, language = 'en' }) {
  const sep = csvSep(language);
  const cell = (v) => csvQuote(v, sep);
  const lines = [columns(sheet, t).map(cell).join(sep)];
  for (const r of sheet.rows) lines.push(cells(sheet, r, t).map((v, i) => (typedCell(sheet, r, i) ? csvGuard(v) : v)).map(cell).join(sep) + '');
  return BOM + lines.join('\r\n') + '\r\n';
}

// ── The A4 page ─────────────────────────────────────────────────────────────────────────────────
function esc(v) {
  return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// A printed page: white paper and black text in every theme, so these fixed values are deliberate (CLAUDE.md:
// a deliberately fixed surface). Numbers have the same weight as the other cells.
/* paper-style-begin */
const PAPER_STYLE = `
@page { size: A4; margin: 14mm; }
* { box-sizing: border-box; }
body { margin: 0; background: #fff; color: #000; font-family: -apple-system, Helvetica, Arial, sans-serif; font-size: 10pt; line-height: 1.35; }
h1 { font-size: 16pt; margin: 0 0 2pt; }
.by { font-size: 10pt; margin: 0 0 8pt; }
.meta { display: grid; grid-template-columns: auto 1fr; gap: 2pt 10pt; font-size: 10pt; margin: 0 0 10pt; }
.meta b { font-weight: 600; }
table { width: 100%; border-collapse: collapse; font-size: 9pt; }
thead { display: table-header-group; }
th { text-align: left; font-weight: 600; border-bottom: 1px solid #000; padding: 3pt 4pt; }
td { border-bottom: 1px solid #ccc; padding: 3pt 4pt; vertical-align: top; }
tr { page-break-inside: avoid; }
.n { font-variant-numeric: tabular-nums; }
.empty { margin: 14pt 0; }
.notice { margin-top: 12pt; padding-top: 6pt; border-top: 1px solid #999; font-size: 8.5pt; }
`;
/* paper-style-end */

// hasInsulin: the person has an insulin in the diary (the footer then keeps the insulin wording, DM-13); default: the period has one.
function a4Html({ sheet, t, language = 'en', hasInsulin }) {
  const head = columns(sheet, t);
  const body = sheet.rows.map((r) => `<tr>${cells(sheet, r, t).map((v, i) => `<td${i === (sheet.hasInsulin ? 4 : 3) ? ' class="n"' : ''}>${esc(v)}</td>`).join('')}</tr>`).join('\n');
  return `<!DOCTYPE html>
<html lang="${esc(language)}"><head><meta charset="utf-8"><title>${esc(t('ins_hub_title'))}</title><style>${PAPER_STYLE}</style></head><body>
<h1>${esc(t('ins_hub_title'))}</h1>
<p class="by">${esc(t('ins_cs_by_user'))}</p>
<div class="meta"><b>${esc(t('ins_cs_period_label'))}</b><span>${esc(periodValue(sheet, t, language))}</span></div>
<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>
${body}
</tbody></table>
${sheet.rows.length ? '' : `<p class="empty">${esc(t('ins_cs_empty'))}</p>`}
<div class="notice">${esc(t(footerKey(hasInsulin === undefined ? sheet.hasInsulin : hasInsulin)))}</div>
</body></html>`;
}

// DI-15, DM-19: the "Outro horario" chip. A record of another day shows the day first ("Ontem, 21:38"; an older day, "Seg 14/12,
// 21:30"); one of today shows only the time.
function whenChipLabel(whenMs, nowMs, language, timeFormat, yesterdayWord) {
  const time = formatTime(hhmm(whenMs), language, timeFormat);
  const a = new Date(whenMs), b = new Date(nowMs);
  const dayOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const back = Math.round((dayOf(b) - dayOf(a)) / 86400000);
  if (back <= 0) return time;
  if (back === 1) return `${yesterdayWord}, ${time}`;
  const wd = (WEEKDAYS_SHORT[language] || WEEKDAYS_SHORT.en)[a.getDay()];
  return `${wd.charAt(0).toUpperCase() + wd.slice(1).replace(/\.$/, '')} ${formatDate(whenMs, language, 'numericDayMonth')}, ${time}`;
}

module.exports = { whenChipLabel, sheetRows, periodLine, periodValue, columns, cells, previewCells, columnWidths, tableColumnsPx, whatText, noteText, csvText, a4Html, insulinText };
