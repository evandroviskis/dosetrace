'use strict';
// Insulin and glucose diary — the pure rules (docs/specs/diario-insulina.md, plan sections 2, 3, 5).
// No React Native / Expo imports (node --test: __tests__/insulinDiary.test.js).
//
// Hard line (CLAUDE.md, AI / SaMD): the diary only stores and shows what the person typed. Nothing
// here calculates, suggests, pre-fills or limits a quantity, and nothing reads meaning into a glucose
// value (no band, range, colour, average or alert). The one check is the neutral "Confira se digitou
// certo: N U" above 50 U, which never blocks (DI-16).
const { parseDecimal } = require('./doseMath');
const { isInsulinProtocol, insulinKindOf } = require('./insulinFlag');
const { isCatalogInsulinId, catalogInsulinForName, catalogEntry } = require('./insulinCatalog');
const { localISO } = require('./localDate');
const { clampWhenBack } = require('./backDate');

// ── Is it an insulin? (DI-9, DI-10) ─────────────────────────────────────────────────────────────

// A catalog insulin: a catalog id, or a typed name that IS a catalog insulin (brand, label, alias).
function isInsulinCompound({ compoundId = null, name = '' } = {}, labelOf = null) {
  if (isCatalogInsulinId(compoundId)) return true;
  if (compoundId) return false; // another catalog compound
  return !!catalogInsulinForName(name, labelOf);
}

// The kind a catalog insulin has (null when not a catalog insulin).
function catalogKind({ compoundId = null, name = '' } = {}, labelOf = null) {
  const e = compoundId ? catalogEntry(compoundId) : catalogInsulinForName(name, labelOf);
  return e ? e.kind : null;
}

// "É uma insulina?" (picture screen 4): asked under the name field of a creation path when the
// typed name is unknown — no catalog compound picked, not a catalog insulin, and not the name of
// another known compound (isKnownName, from the caller's catalog). A catalog name never asks.
function needsInsulinQuestion({ compoundId = null, name = '' } = {}, { isKnownName = null, labelOf = null } = {}) {
  if (compoundId) return false;
  const n = String(name || '').trim();
  if (!n) return false;
  if (catalogInsulinForName(n, labelOf)) return false;
  if (typeof isKnownName === 'function' && isKnownName(n)) return false;
  return true;
}

// The name the "É uma insulina?" question is about in the form. The name field is select-first: while the person
// types, `name` stays empty until a suggestion or the "add" row is tapped, so the question must read the TYPED text
// too (iPhone re-check: typing "Zorbalix" never showed it). A typed text counts once it is 2+ letters long and no
// catalog suggestion matches it (a half-typed known name never asks). Empty string = no question.
function insulinQuestionName({ compoundId = null, name = '', typed = '', suggestionCount = 0 } = {}) {
  if (compoundId) return '';
  const n = String(name || '').trim();
  if (n) return n;
  const q = String(typed || '').trim();
  return q.length >= 2 && !(suggestionCount > 0) ? q : '';
}

// The one answer for a creation path (form, protocol assistant, onboarding): a catalog insulin ('insulin': straight
// to the insulin path, never asking), an unknown name ('ask': "É uma insulina?"), anything else null (DI-9, DI-10).
function insulinPathFor({ compoundId = null, name = '' } = {}, { isKnownName = null, labelOf = null } = {}) {
  if (isInsulinCompound({ compoundId, name }, labelOf)) return 'insulin';
  return needsInsulinQuestion({ compoundId, name }, { isKnownName, labelOf }) ? 'ask' : null;
}

// ── Typed numbers (DI-14, DI-16, DI-17) ───────────────────────────────────────────────────────

// Units typed for one application, in the app language (comma decimals). A positive number, or null.
// Never rounded, never capped: what was typed is what is saved.
function parseUnits(text, language) {
  const v = parseDecimal(String(text == null ? '' : text).trim(), language);
  return Number.isFinite(v) && v > 0 ? v : null;
}

// The neutral check line threshold (DI-16): strictly above 50 U. Not a maximum.
const CHECK_ABOVE_U = 50;
function checkLineUnits(units) {
  return Number.isFinite(units) && units > CHECK_ABOVE_U ? units : null;
}

const GLUCOSE_UNITS = ['mg/dL', 'mmol/L'];
const DEFAULT_GLUCOSE_UNIT = 'mg/dL';
// For a WRITE: an unknown unit is validated to the default. For a STORED row (what is shown): the unit it holds when it is
// one of the two known, else none ('') — never a guessed unit next to a real number (pharmacometrics review 1.3.3).
function glucoseUnitOf(v) { return GLUCOSE_UNITS.includes(v) ? v : DEFAULT_GLUCOSE_UNIT; }
function storedGlucoseUnit(v) { return GLUCOSE_UNITS.includes(v) ? v : ''; }

// A typed glucose value: a positive number, or null (left empty / not a number). Never converted.
function parseGlucose(text, language) {
  const v = parseDecimal(String(text == null ? '' : text).trim(), language);
  return Number.isFinite(v) && v > 0 ? v : null;
}

// "Quando" (DI-15, DM-19): now by default, an earlier time allowed up to 7 days back, never the future.
function clampWhen(ms, nowMs = Date.now()) {
  return clampWhenBack(ms, nowMs);
}

// ── What one "Concluir dose" save writes (DI-14, DI-19) ───────────────────────────────────────
// picks: [{ protocol, unitsText, on }] (on = the insulin is marked). → { ok, reason, doses, entry }
//   doses: [{ protocol_id, dose_amount, dose_unit: 'U', logged_at }] — one per marked insulin.
//   entry: { glucose_value, glucose_unit, meal, note, logged_at } when any of the three is given, else null.
// ok is false only when no insulin is marked or a marked one has no units (Salvar waits for them).
function planInsulinSave({ picks = [], glucoseText = '', glucoseUnit = DEFAULT_GLUCOSE_UNIT, meal = '', note = '', whenMs, nowMs = Date.now(), language = 'en' }) {
  const marked = (picks || []).filter((x) => x && x.on && x.protocol);
  if (!marked.length) return { ok: false, reason: 'none', doses: [], entry: null };
  const at = new Date(clampWhen(whenMs, nowMs)).toISOString();
  const doses = [];
  for (const x of marked) {
    const u = parseUnits(x.unitsText, language);
    if (u == null) return { ok: false, reason: 'units', doses: [], entry: null };
    // DI-36: the optional injection site of this insulin (the stored text of the body map), never required.
    doses.push({ protocol_id: x.protocol.id, dose_amount: u, dose_unit: 'U', logged_at: at, injection_site: cleanText(x.site) });
  }
  const entry = entryOf({ glucoseText, glucoseUnit, meal, note, at, language });
  return { ok: true, reason: null, doses, entry };
}

// The doses of a save that were logged on the same calendar day as nowMs: only those answer today's reminder.
// A dose logged for another day (last night's 22:00 basal at 00:30) must never cancel tonight's.
function dosesLoggedOn(doses, nowMs = Date.now()) {
  const day = (ms) => { const d = new Date(ms); return d.getFullYear() * 10000 + d.getMonth() * 100 + d.getDate(); };
  return (doses || []).filter((d) => d && day(new Date(d.logged_at).getTime()) === day(nowMs));
}

// Anything the person typed in a sheet (units, glucose, meal, note): closing it asks before discarding.
function hasTypedInput({ units = {}, glucose = '', note = '', meal = null, sites = {} } = {}) {
  const filled = (v) => String(v == null ? '' : v).trim() !== '';
  return Object.values(units || {}).some(filled) || filled(glucose) || filled(note) || !!meal || Object.values(sites || {}).some(filled);
}

// "+ Glicemia" (DI-20): a reading without insulin. ok needs a value.
function planGlucoseSave({ glucoseText = '', glucoseUnit = DEFAULT_GLUCOSE_UNIT, note = '', whenMs, nowMs = Date.now(), language = 'en' }) {
  const g = parseGlucose(glucoseText, language);
  // DI-37: a reading never gets a guessed unit: with no unit chosen yet (null) nothing is saved.
  if (g == null || !GLUCOSE_UNITS.includes(glucoseUnit)) return { ok: false, entry: null };
  const at = new Date(clampWhen(whenMs, nowMs)).toISOString();
  return { ok: true, entry: { glucose_value: g, glucose_unit: glucoseUnitOf(glucoseUnit), meal: null, note: cleanText(note), logged_at: at } };
}

function cleanText(s) {
  const v = String(s == null ? '' : s).trim();
  return v ? v : null;
}

function entryOf({ glucoseText, glucoseUnit, meal, note, at, language }) {
  const g = GLUCOSE_UNITS.includes(glucoseUnit) ? parseGlucose(glucoseText, language) : null; // DI-37: no unit chosen, no glucose
  const m = cleanText(meal);
  const n = cleanText(note);
  if (g == null && !m && !n) return null;
  return { glucose_value: g, glucose_unit: g == null ? null : glucoseUnitOf(glucoseUnit), meal: m, note: n, logged_at: at };
}

// ── The diary rows (DI-25, DI-27) ─────────────────────────────────────────────────────────────
// One row per entry (with the dose rows that point at it through diary_entry_id) and one per
// insulin dose row with no entry. doses: insulin dose_logs rows (Taken, with dose_amount);
// entries: diary_entries rows (not removed); nameOf(protocol_id) → the insulin's shown name.
// → rows newest first: { key, atMs, doses: [{ id, protocolId, name, units, unit }] (unit: the stored dose_unit, 'U' when none), glucose, unit, meal,
//   note, entryId, entryClientId }.
// DM-9..DM-11: an entry may be a measurement (kind 'pressure' | 'other', a glucose without kind) tied to a protocol
// (protocol_ref = the protocol's cloud id); remedyOf(ref) → its name ('' when the protocol is gone: no remedy, no error).
function diaryRows({ doses = [], entries = [], nameOf = () => '', remedyOf = () => '' }) {
  const live = (entries || []).filter((e) => e && !e.removed_at && e.sync_status !== 'deleted');
  const byClient = new Map();
  const rows = [];
  for (const e of live) {
    const atMs = Date.parse(e.logged_at);
    if (!Number.isFinite(atMs)) continue;
    const row = { key: 'e' + (e.client_id || e.id), atMs, doses: [], glucose: e.glucose_value == null ? null : Number(e.glucose_value), unit: e.glucose_unit || null, meal: e.meal || null, note: e.note || null, entryId: e.id, entryClientId: e.client_id || null,
      kind: e.kind === 'pressure' || e.kind === 'other' ? e.kind : null,
      systolic: e.systolic == null ? null : Number(e.systolic), diastolic: e.diastolic == null ? null : Number(e.diastolic), pulse: e.pulse == null ? null : Number(e.pulse),
      otherName: e.other_name || null, otherValue: e.other_value == null ? null : String(e.other_value), otherUnit: e.other_unit || null,
      protocolRef: e.protocol_ref || null, remedy: e.protocol_ref ? (remedyOf(e.protocol_ref) || '') : '' };
    if (e.client_id) byClient.set(e.client_id, row);
    rows.push(row);
  }
  for (const d of doses || []) {
    if (!d || d.outcome !== 'Taken' || d.sync_status === 'deleted') continue;
    const atMs = Date.parse(d.logged_at);
    if (!Number.isFinite(atMs)) continue;
    const dose = { id: d.id, protocolId: d.protocol_id, name: nameOf(d.protocol_id) || '', units: d.dose_amount == null ? null : Number(d.dose_amount), unit: d.dose_unit || 'U', site: d.injection_site || null };
    const owner = d.diary_entry_id ? byClient.get(d.diary_entry_id) : null;
    if (owner) { owner.doses.push(dose); continue; }
    rows.push({ key: 'd' + d.id, atMs, doses: [dose], glucose: null, unit: null, meal: null, note: null, entryId: null, entryClientId: null, kind: null, remedy: '' });
  }
  // The doses of one save share the exact moment (planInsulinSave stamps one logged_at): dose rows
  // with no entry and the same moment are one row (two insulins saved together without glucose,
  // meal or note).
  const merged = [];
  const loose = new Map();
  for (const r of rows.sort((a, b) => b.atMs - a.atMs)) {
    if (r.entryId == null) {
      const k = r.atMs;
      const into = loose.get(k);
      if (into) { into.doses.push(...r.doses); continue; }
      loose.set(k, r);
    }
    merged.push(r);
  }
  for (const r of merged) r.doses.sort((a, b) => String(a.name).localeCompare(String(b.name)));
  return merged;
}

// Rows grouped by local day, newest day first: [{ dayKey, rows }].
function groupByDay(rows) {
  const out = [];
  let cur = null;
  for (const r of rows || []) {
    const key = localISO(new Date(r.atMs));
    if (!cur || cur.dayKey !== key) { cur = { dayKey: key, rows: [] }; out.push(cur); }
    cur.rows.push(r);
  }
  return out;
}

// The Meu corpo card (DI-24): only the last entry time and the count of the last 7 days (today
// included). No glucose number. → { lastMs, weekCount } or null when nothing is logged.
function hubSummary(rows, nowMs = Date.now()) {
  const list = rows || [];
  if (!list.length) return null;
  const lastMs = Math.max(...list.map((r) => r.atMs));
  const start = new Date(nowMs); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - 6);
  const weekCount = list.filter((r) => r.atMs >= start.getTime() && r.atMs <= nowMs).length;
  return { lastMs, weekCount };
}

// What deleting one diary row removes (DI-26): its dose rows and its entry, listed in the sheet.
function rowDeletePlan(row) {
  if (!row) return { doseIds: [], entryId: null };
  return { doseIds: (row.doses || []).map((d) => d.id).filter((x) => x != null), entryId: row.entryId != null ? row.entryId : null };
}

// ── Free plan (DI-7, DI-8; plan section 5) ────────────────────────────────────────────────────
// The number the free-plan gates compare with freeProtocolLimit(user): the active protocols that
// are not insulin, plus 1 when any active insulin exists — the whole diary is ONE protocol.
function isActiveRow(p) {
  return !!p && p.active !== 0 && p.active !== false && !p.deleted_at && p.sync_status !== 'deleted';
}
function freeLimitCount(protocols) {
  const live = (protocols || []).filter(isActiveRow);
  const others = live.filter((p) => !isInsulinProtocol(p)).length;
  return others + (live.some(isInsulinProtocol) ? 1 : 0);
}
// Adding (or restarting / restoring) `adding` counts as a new protocol for the free plan unless it
// is an insulin and the diary already has an active insulin.
function addsToFreeCount(protocols, adding) {
  if (isInsulinProtocol(adding)) {
    return !(protocols || []).filter(isActiveRow).some(isInsulinProtocol);
  }
  return true;
}

// THE free-plan gate (DI-8): does adding / restarting / restoring `adding` need Premium? adding = the
// protocol (or { is_insulin: 1 } for a new insulin); null = not known yet (the "+" before a type is
// chosen) counts like any new protocol. premium: Premium is unlimited.
function freeLimitBlocks({ protocols = [], adding = null, limit, premium = false }) {
  if (premium) return false;
  if (!addsToFreeCount(protocols, adding || {})) return false;
  return freeLimitCount(protocols) >= Number(limit);
}
// Switching an insulin OFF frees it as a normal protocol: it counts on its own again. Does that need Premium?
// (the same gate as creating a protocol; the other rows of the account are counted without it.)
function switchOffBlocks({ protocols = [], protocol, limit, premium = false }) {
  const rest = (protocols || []).filter((p) => p && protocol && p.id !== protocol.id);
  return freeLimitBlocks({ protocols: rest, adding: { ...protocol, is_insulin: null }, limit, premium });
}
// Insulins already active in the diary: catalog ids and typed names (lower case). Creating never repeats one.
function activeInsulinKeys(protocols) {
  const ids = new Set(); const names = new Set();
  for (const p of (protocols || []).filter(isActiveRow).filter(isInsulinProtocol)) {
    if (p.compound_id) ids.add(p.compound_id);
    const n = String(p.name || '').trim().toLowerCase();
    if (n) names.add(n);
  }
  return { ids, names };
}
function skipActiveInsulins(rows, protocols) {
  const a = activeInsulinKeys(protocols);
  return (rows || []).filter((r) => !((r.compound_id && a.ids.has(r.compound_id)) || a.names.has(String(r.name || '').trim().toLowerCase())));
}
// The diary exists (an active insulin): adding another insulin never counts (the "+" still opens).
function hasActiveInsulin(protocols) {
  return (protocols || []).filter(isActiveRow).some(isInsulinProtocol);
}

// ── Display ───────────────────────────────────────────────────────────────────────────────────
// "Lantus · basal" (Today, the protocol page). kindLabel(kind) → the shown word.
function insulinLine(p, nameOf, kindLabel) {
  const name = nameOf(p);
  const k = insulinKindOf(p);
  return k && kindLabel ? `${name} · ${kindLabel(k)}` : name;
}

module.exports = {
  isInsulinCompound, catalogKind, needsInsulinQuestion, insulinQuestionName, insulinPathFor,
  parseUnits, CHECK_ABOVE_U, checkLineUnits, GLUCOSE_UNITS, DEFAULT_GLUCOSE_UNIT, glucoseUnitOf, storedGlucoseUnit, parseGlucose, clampWhen,
  planInsulinSave, planGlucoseSave, dosesLoggedOn, hasTypedInput, diaryRows, groupByDay, hubSummary, rowDeletePlan,
  isActiveRow, freeLimitCount, addsToFreeCount, freeLimitBlocks, switchOffBlocks, hasActiveInsulin, activeInsulinKeys, skipActiveInsulins, insulinLine,
};
