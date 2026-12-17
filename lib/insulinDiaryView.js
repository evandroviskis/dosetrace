'use strict';
// The insulin diary list and its row sheets: the text of each line (docs/specs/diario-insulina.md DI-25,
// DI-26; picture screen 10 of docs/design/diario-insulina.html). Pure (node --test:
// __tests__/insulinDiaryView.test.js). It shows what the person typed: no reading of a glucose number, and
// every number is written the same way.
const { formatDate, decimalText, inputNumber, WEEKDAYS_LONG } = require('./localeFormat');
const { groupByDay, parseUnits, parseGlucose, glucoseUnitOf, storedGlucoseUnit, GLUCOSE_UNITS } = require('./insulinDiary');
const { rowKind, valueOf: measureValueOf, supportParts, pressureText } = require('./measurements');

function fill(text, vars) {
  return String(text).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}
const capital = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const dayStart = (key) => new Date(key + 'T12:00:00');

// "Hoje · sex, 11 dez" / "Ontem · qui, 10 dez" / "Quarta-feira · 9 dez" (a day of another year carries the year).
function dayHeader(dayKey, nowMs, t, language) {
  const now = new Date(nowMs);
  const dayOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diff = Math.round((dayOf(now).getTime() - dayOf(dayStart(dayKey)).getTime()) / 86400000);
  if (diff === 0) return fill(t('ins_day_today'), { date: formatDate(dayKey, language, 'weekdayDayMonth', now) });
  if (diff === 1) return fill(t('ins_day_yesterday'), { date: formatDate(dayKey, language, 'weekdayDayMonth', now) });
  const d = dayStart(dayKey);
  const sameYear = d.getFullYear() === now.getFullYear();
  const wd = capital((WEEKDAYS_LONG[language] || WEEKDAYS_LONG.en)[d.getDay()]);
  return `${wd} · ${formatDate(dayKey, language, sameYear ? 'dayMonth' : 'dayMonthYear', now)}`;
}

// One dose: "Humalog 6 U" (the unit stored with the row; an old row is never relabelled U).
function doseText(d, t, language) {
  if (d.units == null) return d.name;
  const unit = d.unit && d.unit !== 'U' ? d.unit : t('ins_unit_u');
  return `${d.name} ${decimalText(d.units, language)}\u00A0${unit}`; // the number and its unit stay on one line
}
// "Humalog 6 U · Lantus 18 U"; a row with no insulin reads what it is (DM-11): "Glicemia", "Pressão arterial" or the name the
// person typed for another measure; a row left with only a meal or a note reads "Nota" or "Refeição".
function insulinLineOf(row, t, language) {
  if (row.doses && row.doses.length) return row.doses.map((d) => doseText(d, t, language)).join(' · ');
  const kind = rowKind(row);
  if (kind === 'pressure') return t('meas_pressure');
  if (kind === 'other') return row.otherName || t('meas_other');
  if (kind === 'glucose') return t('meas_glucose');
  return row.note || !row.meal ? t('ins_col_note') : t('ins_col_meal'); // only a note or a meal left in the row
}
// The saved site of each dose: "Lantus: Abdomen, lower left" (describe(stored) → the site's name, or null).
function siteLinesOf(row, describe) {
  if (typeof describe !== 'function') return [];
  const out = [];
  for (const d of row.doses || []) {
    const text = d.site ? describe(d.site) : null;
    if (text) out.push({ name: d.name, text });
  }
  return out;
}
// The remedy and the pulse (a pressure), meal and note, then the sites, under the main line.
function subLineOf(row, describe, t, language) {
  const parts = typeof t === 'function' ? supportParts(row, language, t('meas_pulse_line')) : [];
  return [...parts, row.meal, row.note, ...siteLinesOf(row, describe).map((x) => `${x.name}: ${x.text}`)].filter(Boolean).join(' · ');
}
// The number on the right: the typed value and its own unit (pressure "128/82" mmHg, an other measure as typed, a glucose
// with its unit); null when the row has none.
function glucoseOf(row, language) {
  return measureValueOf(row, language, storedGlucoseUnit);
}

// Days newest first, each with its header and its rows (newest first).
function listDays(rows, nowMs, t, language) {
  return groupByDay(rows).map((g) => ({ dayKey: g.dayKey, header: dayHeader(g.dayKey, nowMs, t, language), rows: g.rows }));
}

// What the delete sheet lists: each dose, the glucose, the meal, the note — only what the row has.
function deleteLines(row, t, language, describe) {
  const out = [];
  for (const d of row.doses || []) {
    // The dose's own site goes on its line ("Lantus 12 U · Abdomen"), like the row shows it.
    const site = typeof describe === 'function' && d.site ? describe(d.site) : null;
    const tail = site ? ` · ${site}` : '';
    if (d.units == null) { out.push(d.name + tail); continue; }
    if (d.unit && d.unit !== 'U') { out.push(`${d.name} ${decimalText(d.units, language)}\u00A0${d.unit}${tail}`); continue; }
    out.push(fill(t('ins_del_dose'), { name: d.name, n: decimalText(d.units, language) }) + tail);
  }
  if (row.glucose != null) out.push(fill(t('ins_del_glucose'), { v: decimalText(row.glucose, language), unit: storedGlucoseUnit(row.unit) }).trim());
  if (row.kind === 'pressure') out.push(fill(t('meas_del_pressure'), { v: pressureText(row, language) }) + (row.pulse != null ? ' · ' + fill(t('meas_pulse_line'), { n: decimalText(row.pulse, language) }) : ''));
  if (row.kind === 'other') out.push([row.otherName, row.otherValue, row.otherUnit].filter(Boolean).join(' '));
  if (row.remedy) out.push(row.remedy);
  if (row.meal) out.push(fill(t('ins_del_meal'), { meal: row.meal }));
  if (row.note) out.push(fill(t('ins_del_note'), { note: row.note }));
  return out;
}

// The edit sheet starts from what is stored, typed back with the language's decimal mark.
function editDraft(row, language, defaultUnit) {
  const units = {};
  const sites = {};
  for (const d of row.doses || []) { units[d.id] = d.units == null ? '' : inputNumber(d.units, language); sites[d.id] = d.site || null; }
  return {
    units,
    sites,
    glucose: row.glucose == null ? '' : inputNumber(row.glucose, language),
    // DI-37: a row with a glucose keeps its own unit; otherwise the chosen unit, or none while nothing is chosen.
    unit: row.glucose != null && row.unit ? (storedGlucoseUnit(row.unit) || null) : (GLUCOSE_UNITS.includes(defaultUnit) ? defaultUnit : null),
    meal: row.meal || '',
    note: row.note || '',
  };
}

const clean = (s) => { const v = String(s == null ? '' : s).trim(); return v || null; };

// What Salvar writes (lib/database editInsulinDiaryRow): every dose with the units typed (a positive number), the
// glucose (empty is none), meal and note. ok is false while a dose has no units, or when a row with no insulin
// would be left with nothing at all (delete the row instead). entry is null when nothing is left in it.
function planEdit(row, draft, language) {
  const doses = [];
  for (const d of row.doses || []) {
    const amount = parseUnits(draft.units && draft.units[d.id], language);
    if (amount == null) return { ok: false, edits: null };
    const dose = { id: d.id, dose_amount: amount };
    if (draft.sites && d.id in draft.sites) dose.injection_site = draft.sites[d.id] || null;
    doses.push(dose);
  }
  const g = GLUCOSE_UNITS.includes(draft.unit) ? parseGlucose(draft.glucose, language) : null; // DI-37: no unit, no glucose
  const meal = clean(draft.meal);
  const note = clean(draft.note);
  const hasEntry = g != null || !!meal || !!note;
  if (!doses.length && !hasEntry) return { ok: false, edits: null };
  const entry = hasEntry ? { glucose_value: g, glucose_unit: g == null ? null : glucoseUnitOf(draft.unit), meal, note } : null;
  return { ok: true, edits: { doses, entry } };
}

module.exports = { dayHeader, doseText, insulinLineOf, subLineOf, siteLinesOf, glucoseOf, listDays, deleteLines, editDraft, planEdit };
