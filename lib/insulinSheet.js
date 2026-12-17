'use strict';
// The sheet for the consultation (docs/specs/diario-insulina.md DI-27, DI-28; pictures 11 and 11b of
// docs/design/diario-insulina.html). Pure (node --test: __tests__/insulinSheet.test.js).
//
// It lists what the person typed, oldest to newest, and nothing else: no reading of a glucose number, no
// summary line, no mark on any value. Every number has the same look in the table, the CSV and the page.
const { formatDate, decimalText } = require('./localeFormat');
const { localISO } = require('./localDate');
const { glucoseUnitOf, DEFAULT_GLUCOSE_UNIT, GLUCOSE_UNITS } = require('./insulinDiary');
const { formatTime } = require('./timeFormat');

const DAYS = [14, 30];
const DASH = '—';

function pad2(n) { return String(n).padStart(2, '0'); }
function hhmm(ms) { const d = new Date(ms); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; }
function daysOf(days) { return DAYS.includes(days) ? days : 14; }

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

// rows: diaryRows (any order). days: 14 or 30. → { rows (oldest first), period { fromKey, toKey, n },
// glucoseUnit (the unit of the rows; null when they mix units; defaultUnit when none has a value) }.
// Each row: { atMs, dayKey, date ('DD/MM' of the language), dateFull (with the year), time (formatTime: the language / Ajustes look),
// insulin, glucose (text; with its own unit when the rows mix units), meal, note }.
function sheetRows({ rows = [], days = 14, nowMs = Date.now(), language = 'en', defaultUnit = DEFAULT_GLUCOSE_UNIT, timeFormat, siteOf } = {}) {
  const n = daysOf(days);
  const now = new Date(nowMs);
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (n - 1));
  const fromMs = from.getTime();
  const toKey = localISO(now);
  const fromKey = localISO(from);
  const inside = (rows || []).filter((r) => r && Number.isFinite(r.atMs) && r.atMs >= fromMs && r.atMs <= nowMs)
    .sort((a, b) => a.atMs - b.atMs);
  const units = new Set(inside.filter((r) => r.glucose != null).map((r) => glucoseUnitOf(r.unit)));
  const mixed = units.size > 1;
  // DI-37: no reading and no unit chosen yet: no unit is named (never a guessed mg/dL).
  const glucoseUnit = mixed ? null : (units.size === 1 ? [...units][0] : (GLUCOSE_UNITS.includes(defaultUnit) ? defaultUnit : null));
  const out = inside.map((r) => ({
    atMs: r.atMs,
    dayKey: localISO(new Date(r.atMs)),
    date: formatDate(r.atMs, language, 'numericDayMonth'),
    dateFull: formatDate(r.atMs, language, 'numeric'),
    time: formatTime(hhmm(r.atMs), language, timeFormat), // the app's own time look, as the list shows it
    insulin: insulinText(r.doses, language, siteOf),
    glucose: r.glucose == null ? '' : decimalText(r.glucose, language) + (mixed ? ` ${glucoseUnitOf(r.unit)}` : ''),
    meal: r.meal || '',
    note: r.note || '',
  }));
  return { rows: out, period: { fromKey, toKey, n }, glucoseUnit };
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

// The column names; the glucose one carries the unit, or none when the rows mix units.
function columns(sheet, t) {
  const g = sheet.glucoseUnit ? fill(t('ins_col_glucose'), { unit: sheet.glucoseUnit }) : t('ins_col_glucose').replace(/\s*\(\{unit\}\)/, '');
  return [t('ins_col_date'), t('ins_col_time'), t('ins_col_insulin'), g, t('ins_col_meal'), t('ins_col_note')];
}

// ── CSV (RFC 4180): CRLF lines, a header row, a value in quotes when it holds the separator, a quote or a line
// break. The separator follows the language (lib/csvSafe: ";" with a decimal comma), a UTF-8 BOM opens the file
// and a text cell (insulin name, meal, note) that starts with = + - @ gets an apostrophe (formula injection).
function csvText({ sheet, t, language = 'en' }) {
  const sep = csvSep(language);
  const cell = (v) => csvQuote(v, sep);
  const lines = [columns(sheet, t).map(cell).join(sep)];
  for (const r of sheet.rows) lines.push([r.dateFull, r.time, csvGuard(r.insulin), r.glucose, csvGuard(r.meal), csvGuard(r.note)].map(cell).join(sep));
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

function a4Html({ sheet, t, language = 'en' }) {
  const head = columns(sheet, t);
  const body = sheet.rows.map((r) => `<tr><td>${esc(r.date)}</td><td>${esc(r.time)}</td><td>${esc(r.insulin)}</td><td class="n">${esc(r.glucose)}</td><td>${esc(r.meal)}</td><td>${esc(r.note)}</td></tr>`).join('\n');
  const unitRow = sheet.glucoseUnit ? `<b>${esc(t('ins_cs_unit_label'))}</b><span>${esc(sheet.glucoseUnit)}</span>` : '';
  return `<!DOCTYPE html>
<html lang="${esc(language)}"><head><meta charset="utf-8"><title>${esc(t('ins_hub_title'))}</title><style>${PAPER_STYLE}</style></head><body>
<h1>${esc(t('ins_hub_title'))}</h1>
<p class="by">${esc(t('ins_cs_by_user'))}</p>
<div class="meta"><b>${esc(t('ins_cs_period_label'))}</b><span>${esc(periodValue(sheet, t, language))}</span>${unitRow}</div>
<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>
${body}
</tbody></table>
${sheet.rows.length ? '' : `<p class="empty">${esc(t('ins_cs_empty'))}</p>`}
<div class="notice">${esc(t('ins_notice_body'))}</div>
</body></html>`;
}

// DI-15: the "Outro horario" chip. A time later than now is saved as yesterday, so a registro that falls on
// another day shows the day word first ("Ontem, 21:38"); one of today shows only the time.
function whenChipLabel(whenMs, nowMs, language, timeFormat, yesterdayWord) {
  const time = formatTime(hhmm(whenMs), language, timeFormat);
  const a = new Date(whenMs), b = new Date(nowMs);
  const sameDay = a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  return sameDay ? time : `${yesterdayWord}, ${time}`;
}

module.exports = { whenChipLabel, DAYS, sheetRows, periodLine, periodValue, columns, csvText, a4Html, insulinText };
