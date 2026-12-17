'use strict';
// Measurements diary (docs/specs/diario-medicoes.md; approved picture docs/design/diario-medicoes.html).
// The pure rules of the new measurement types (blood pressure, other measure), the "Dia" row of the back-dating
// (7 days at most), the export period, and the protocol notice "Usar no diario". No React Native imports
// (node --test: __tests__/measurements.test.js).
//
// Hard line (CLAUDE.md, AI / SaMD): nothing here classifies, ranges, colours, averages or interprets a number.
// The app only records what the person types. The one check is a neutral "confira" line that never blocks.
const { parseDecimal } = require('./doseMath');
const { localISO } = require('./localDate');
const { MAX_BACK_DAYS, earliestMs, clampWhenBack } = require('./backDate');
const { isInsulinProtocol } = require('./insulinFlag');
const { isInsulinCompound, catalogKind } = require('./insulinDiary');
const { formatDate, decimalText, WEEKDAYS_SHORT } = require('./localeFormat');

const KINDS = ['glucose', 'pressure', 'other'];

// DM-19: the diary and the measurements go back 7 days, never more (lib/backDate; common protocols are not limited).
const EXPORT_DAYS = [7, 14, 30, 90, 'all'];
const DEFAULT_EXPORT_DAYS = 30;

function cleanText(s) {
  const v = String(s == null ? '' : s).trim();
  return v ? v : null;
}

// A typed positive number in the app language (a comma decimal in pt/es/fr/de/it), or null. Never rounded.
function parsePositive(text, language) {
  const v = parseDecimal(String(text == null ? '' : text).trim(), language);
  return Number.isFinite(v) && v > 0 ? v : null;
}

// ── Back-dating (DM-19) ───────────────────────────────────────────────────────────────────────
// The days the "Dia" row offers: today first, then each day back to MAX_BACK_DAYS (8 choices).
// → [{ offset, key (local YYYY-MM-DD), kind: 'today' | 'yesterday' | 'day', weekday (short), date ('DD/MM' of the language) }]
function dayChoices(nowMs = Date.now(), language = 'en') {
  const now = new Date(nowMs);
  const out = [];
  for (let offset = 0; offset <= MAX_BACK_DAYS; offset++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
    const wd = (WEEKDAYS_SHORT[language] || WEEKDAYS_SHORT.en)[d.getDay()];
    out.push({
      offset,
      key: localISO(d),
      kind: offset === 0 ? 'today' : offset === 1 ? 'yesterday' : 'day',
      weekday: wd.charAt(0).toUpperCase() + wd.slice(1).replace(/\.$/, ''),
      date: formatDate(d, language, 'numericDayMonth'),
    });
  }
  return out;
}
// A chosen day (offset 0..7 days back) and an "HH:MM": that moment, clamped (a time of today later than now is now;
// no day older than the limit). Not a valid time: now.
function whenFromDayTime(offset, hhmm, nowMs = Date.now()) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  if (!m) return nowMs;
  const now = new Date(nowMs);
  const back = Math.max(0, Math.min(MAX_BACK_DAYS, Number.isFinite(offset) ? Math.trunc(offset) : 0));
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back, Number(m[1]), Number(m[2]), 0, 0);
  return clampWhenBack(d.getTime(), nowMs);
}
// The day offset (0..7) of a moment, for the picker's selection (a moment older than the limit shows the oldest day).
function offsetOf(ms, nowMs = Date.now()) {
  const a = new Date(ms); const b = new Date(nowMs);
  const days = Math.round((new Date(b.getFullYear(), b.getMonth(), b.getDate()) - new Date(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);
  return Math.max(0, Math.min(MAX_BACK_DAYS, days));
}

// ── The measurement entry (DM-5..DM-10) ────────────────────────────────────────────────────────
// A neutral "confira" line (never red, never a block): shown when a typed number looks like a typing slip: the
// máxima lower than the mínima, or any pressure / pulse number above 300. It reads no meaning into the numbers.
const CHECK_ABOVE = 300;
function pressureCheck({ sys, dia, pulse }) {
  if (sys != null && dia != null && sys < dia) return true;
  return [sys, dia, pulse].some((v) => v != null && v > CHECK_ABOVE);
}

// input: { kind, glucoseText, glucoseUnit, sysText, diaText, pulseText, name, valueText, unitText, protocolRef, note,
//          whenMs, nowMs, language }. → { ok, entry, check } with entry ready for lib/insulinDiaryStore insertEntry:
//   { kind, logged_at, glucose_value, glucose_unit, systolic, diastolic, pulse, other_name, other_value, other_unit,
//     protocol_ref, meal: null, note }.
// glucose: a value and a chosen unit (DI-37: no unit, no save). pressure: máxima and mínima positive (pulse optional).
// other: a name and a value (the unit may stay empty); the value is kept exactly as typed.
function planMeasurement(input = {}) {
  const { kind, language = 'en', nowMs = Date.now() } = input;
  const base = { kind: null, logged_at: new Date(clampWhenBack(input.whenMs, nowMs)).toISOString(), glucose_value: null, glucose_unit: null,
    systolic: null, diastolic: null, pulse: null, other_name: null, other_value: null, other_unit: null,
    protocol_ref: cleanText(input.protocolRef), meal: null, note: cleanText(input.note) };
  if (kind === 'glucose') {
    const g = parsePositive(input.glucoseText, language);
    if (g == null || !['mg/dL', 'mmol/L'].includes(input.glucoseUnit)) return { ok: false, entry: null, check: false };
    return { ok: true, check: false, entry: { ...base, kind: null, glucose_value: g, glucose_unit: input.glucoseUnit } };
  }
  if (kind === 'pressure') {
    const sys = parsePositive(input.sysText, language);
    const dia = parsePositive(input.diaText, language);
    const pulseTyped = cleanText(input.pulseText);
    const pulse = pulseTyped ? parsePositive(pulseTyped, language) : null;
    if (sys == null || dia == null || (pulseTyped && pulse == null)) return { ok: false, entry: null, check: false };
    return { ok: true, check: pressureCheck({ sys, dia, pulse }), entry: { ...base, kind: 'pressure', systolic: sys, diastolic: dia, pulse } };
  }
  if (kind === 'other') {
    const name = cleanText(input.name);
    const value = cleanText(input.valueText);
    if (!name || !value) return { ok: false, entry: null, check: false };
    return { ok: true, check: false, entry: { ...base, kind: 'other', other_name: name, other_value: value, other_unit: cleanText(input.unitText) } };
  }
  return { ok: false, entry: null, check: false };
}

// Anything typed in the measurement sheet (closing it asks before discarding). Only what the open type shows counts
// (kind): a value left in another type's hidden fields is not "typed" (the blank Outra medida never asks); the note is
// shared by every type. No kind = every field counts.
function hasTypedMeasurement(d = {}) {
  const filled = (v) => String(v == null ? '' : v).trim() !== '';
  const keys = {
    glucose: ['glucoseText', 'note'],
    pressure: ['sysText', 'diaText', 'pulseText', 'note'],
    other: ['name', 'valueText', 'unitText', 'note'],
  }[d.kind] || ['glucoseText', 'sysText', 'diaText', 'pulseText', 'name', 'valueText', 'unitText', 'note'];
  return keys.some((k) => filled(d[k]));
}

// ── The shown text (DM-11, DM-12) ──────────────────────────────────────────────────────────────
// The kind of a diary row: 'pressure' | 'other' | 'glucose' (an entry with a glucose) | null (insulin only).
function rowKind(row) {
  if (!row) return null;
  if (row.kind === 'pressure' || row.kind === 'other') return row.kind;
  if (row.glucose != null) return 'glucose';
  return null;
}
// "128/82" (the typed numbers, one look).
function pressureText(row, language) {
  return `${decimalText(row.systolic, language)}/${decimalText(row.diastolic, language)}`;
}
// The number on the right of a row and its unit: pressure "128/82" "mmHg"; other: the typed value and unit;
// glucose: the value and its own unit. null when the row has none.
function valueOf(row, language, glucoseUnitOf = (u) => u || 'mg/dL') {
  if (row.kind === 'pressure') return { value: pressureText(row, language), unit: 'mmHg' };
  if (row.kind === 'other') return { value: row.otherValue, unit: row.otherUnit || '' };
  if (row.glucose != null) return { value: decimalText(row.glucose, language), unit: glucoseUnitOf(row.unit) };
  return null;
}
// The support line: remedy · pulso N bpm (pressure) · meal · note, only what the row has.
function supportParts(row, language, pulseLabel) {
  const parts = [];
  if (row.remedy) parts.push(row.remedy);
  if (row.kind === 'pressure' && row.pulse != null) parts.push(String(pulseLabel).replace('{n}', decimalText(row.pulse, language)));
  return parts;
}

// ── Export period (DM-20) ───────────────────────────────────────────────────────────────────────
// The first day of the export: n days ending today (n = 14: today and the 13 before); 'all' = the day of the oldest row
// (today when there is none). → { fromMs, n }.
function exportRange(days, rows, nowMs = Date.now()) {
  const now = new Date(nowMs);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (days === 'all') {
    const times = (rows || []).map((r) => r && r.atMs).filter((v) => Number.isFinite(v) && v <= nowMs);
    if (!times.length) return { fromMs: today.getTime(), n: 1 };
    const first = new Date(Math.min(...times));
    const from = new Date(first.getFullYear(), first.getMonth(), first.getDate());
    return { fromMs: from.getTime(), n: Math.round((today - from) / 86400000) + 1 };
  }
  const n = EXPORT_DAYS.includes(days) && days !== 'all' ? days : DEFAULT_EXPORT_DAYS;
  return { fromMs: new Date(today.getFullYear(), today.getMonth(), today.getDate() - (n - 1)).getTime(), n };
}

// ── "Usar no diario" (DM-16..DM-18) ─────────────────────────────────────────────────────────────
// The notice shows on the page of a protocol that looks like an insulin (the catalog match of DI-10: a catalog id, or a
// name / alias) and is not in the diary yet. Never on a protocol already in the diary, an ended one or any other.
function offersUseInDiary(p, labelOf = null) {
  if (!p || isInsulinProtocol(p)) return false;
  if (p.deleted_at || p.purged_at || p.active === 0 || p.active === false || p.ended_at) return false;
  return isInsulinCompound({ compoundId: p.compound_id || null, name: p.name || '' }, labelOf);
}
// What the confirmation writes: the protocol becomes a diary insulin (its catalog kind). Nothing else is touched.
function useInDiaryFields(p, labelOf = null) {
  return { is_insulin: 1, insulin_kind: catalogKind({ compoundId: p && p.compound_id || null, name: p && p.name || '' }, labelOf) || 'other' };
}

// The measurements of today (rows with no insulin dose: glucose alone, pressure, other), oldest first like the day reads.
function todayMeasurements(rows, nowMs = Date.now()) {
  const day = (ms) => localISO(new Date(ms));
  const today = day(nowMs);
  return (Array.isArray(rows) ? rows : [])
    .filter((r) => r && !(r.doses && r.doses.length) && (r.kind || r.glucose != null) && day(r.atMs) === today)
    .sort((a, b) => a.atMs - b.atMs);
}

// ── The remedy (DM-9) ────────────────────────────────────────────────────────────────────────
// The cloud id a measurement keeps for a protocol (its remote_id, or the client id sent as the cloud id); null when the
// protocol has neither yet (the store assigns one when the measurement is saved).
function protocolRefFor(p) { return p ? (p.remote_id || p.client_id || null) : null; }
// The "Remédio (opcional)" choices: the person's own protocols that are running (never an ended or deleted one), in the
// order given. → [{ id, name }]
function remedyChoices(protocols, nameOf) {
  return (Array.isArray(protocols) ? protocols : [])
    .filter((p) => p && p.active !== 0 && p.active !== false && !p.deleted_at)
    .map((p) => ({ id: p.id, name: nameOf(p) }))
    .filter((x) => x.name);
}
// The choices of the edit sheet: the running protocols plus, when the stored link points to an ended one, that protocol too
// (still selected, with its name). A new measurement never gets an ended protocol (remedyChoices).
function remedyChoicesFor(protocols, nameOf, currentRef) {
  const list = Array.isArray(protocols) ? protocols : [];
  const out = remedyChoices(list, nameOf);
  if (!currentRef) return out;
  const p = list.find((x) => x && !x.deleted_at && protocolRefFor(x) === currentRef);
  if (p && !out.some((x) => x.id === p.id)) { const name = nameOf(p); if (name) out.push({ id: p.id, name }); }
  return out;
}
// What the sheet hands to the store: a new measurement sends the chosen protocol (or none); an edit sends undefined (the
// stored link stays) unless the person touched the remedy field, then the choice or null for an explicit "Nenhum".
function protocolIdToSend({ editing, touched, protocolId, choices }) {
  if (editing && !touched) return undefined;
  return protocolId != null && (choices || []).some((x) => x.id === protocolId) ? protocolId : null;
}
// Link -> remedy name over every protocol the phone still holds (running or ended; the caller leaves out the purged).
function remedyResolver(protocols, nameOf) {
  return (ref) => remedyNameOf(ref, protocols, nameOf);
}
// The remedy name a stored link reads as: running or ended protocols keep their name (DM-9); '' only when the protocol is gone from the phone (deleted or purged), and the measurement then reads as no remedy.
function remedyNameOf(ref, protocols, nameOf) {
  if (!ref) return '';
  const p = (Array.isArray(protocols) ? protocols : []).find((x) => protocolRefFor(x) === ref);
  return p ? nameOf(p) : '';
}

// Whole calendar days between a moment and now, not capped (offsetOf is capped for the picker).
function daysBack(ms, nowMs = Date.now()) {
  const a = new Date(ms); const b = new Date(nowMs);
  return Math.round((new Date(b.getFullYear(), b.getMonth(), b.getDate()) - new Date(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);
}
// Editing the time of a stored row: the row's own day with a new "HH:MM" (never later than now). The 7-day limit is for
// new records only; an edit never moves the day.
function whenKeepingDay(ms, hhmm, nowMs = Date.now()) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  if (!m || !Number.isFinite(ms)) return Number.isFinite(ms) ? ms : nowMs;
  const d = new Date(ms);
  return Math.min(new Date(d.getFullYear(), d.getMonth(), d.getDate(), Number(m[1]), Number(m[2]), 0, 0).getTime(), nowMs);
}

// ── The notices (DM-13, DM-15) ──────────────────────────────────────────────────────────────────
// The footer sentence of the diary: the insulin wording for a person with insulin, a plain one without.
function footerKey(hasInsulin) { return hasInsulin ? 'meas_footer' : 'meas_footer_plain'; }
// The "Entendi" notice lines: the intro, the "before you start" text (with the hypoglycemia sentence only for a person
// with insulin), and the line about the account (DM-15).
function noticeBodyKeys(hasInsulin) {
  return hasInsulin ? ['ins_notice_body', 'meas_notice_account'] : ['meas_footer_plain', 'meas_notice_account'];
}

module.exports = {
  todayMeasurements,
  protocolRefFor, remedyChoices, remedyChoicesFor, protocolIdToSend, remedyResolver, remedyNameOf, daysBack, whenKeepingDay,
  KINDS, MAX_BACK_DAYS, EXPORT_DAYS, DEFAULT_EXPORT_DAYS, CHECK_ABOVE,
  parsePositive, earliestMs, clampWhenBack, dayChoices, whenFromDayTime, offsetOf,
  pressureCheck, planMeasurement, hasTypedMeasurement,
  rowKind, pressureText, valueOf, supportParts, exportRange,
  offersUseInDiary, useInDiaryFields, footerKey, noticeBodyKeys,
};
