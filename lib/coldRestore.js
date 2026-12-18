'use strict';
// What each sheet takes back when the phone kept its draft for an app the OS killed (DM-27, lib/persistedDrafts): one pure resolver
// per sheet, so the rules are tested without React. Every resolver gets the hit { state, at } (or null) and what the open sheet
// knows (its row, its defaults, the glucose unit) and returns the values to apply, or null when the draft is not for this very row.
//  - identity: the draft is for one row / protocol / log; a draft of another one is never applied (and never deleted: the stored
//    layer keeps one copy per identity, see sheetDraft.keep / takeCold);
//  - the saved time: a draft typed on "now" (whenMs null) comes back at the time it was kept, never at the time it is reopened;
//  - the shape version V: a draft written by another shape of the same sheet is dropped;
//  - the defaults: the restored fields are merged onto the sheet's own defaults, so a field a newer shape added is never undefined;
//  - the glucose unit: a glucose typed in one unit is dropped when the unit is another one now.

// The shape version of each sheet's draft: bump when the kept state changes shape.
const V = {
  measurement: 1, insulinDose: 1, insulinEdit: 1, doseEdit: 1, vialNew: 1, vialEdit: 1, meals: 1, ghk: 1, dtSheet: 1, insulinCreate: 1,
};

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const sameUnit = (typed, now) => !typed || !now || typed === now;

// ── measurement sheet ──
const measurementId = (row) => (row ? `row:${row.key}` : 'new');
const measurementMatch = (row) => (s) => isObj(s) && isObj(s.f) && (s.rowKey || null) === (row ? row.key : null);
// ctx: { row, blank, unit } -- blank: the sheet's empty fields, unit: the glucose unit in force (the row's own, else Ajustes')
function restoreMeasurement(hit, ctx) {
  if (!hit || !measurementMatch(ctx.row)(hit.state)) return null;
  const s = hit.state;
  let f = { ...ctx.blank, ...s.f };
  if (f.glucose && !sameUnit(f.unit, ctx.unit)) f = { ...f, glucose: '', unit: ctx.unit };
  return { f, protocolId: s.protocolId == null ? null : s.protocolId, whenMs: s.whenMs != null ? s.whenMs : hit.at, active: s.active == null ? null : s.active };
}

// ── insulin dose sheet (new dose) ──
// The sheet opened on one insulin (preselect) or on none: a draft typed on another opening is not offered to this one.
const insulinDoseMatch = (preselect) => (s) => isObj(s) && isObj(s.units) && (s.preselect == null ? null : s.preselect) === (preselect == null ? null : preselect);
// ctx: { glucoseUnit, preselect }
function restoreInsulinDose(hit, ctx) {
  const s = hit && hit.state;
  if (!insulinDoseMatch(ctx.preselect)(s)) return null;
  const glucoseDropped = !!s.glucose && !sameUnit(s.glucoseUnit, ctx.glucoseUnit);
  return {
    on: isObj(s.on) ? s.on : {}, units: s.units, glucose: glucoseDropped ? '' : (s.glucose || ''), meal: s.meal || null, note: s.note || '',
    active: s.active != null ? s.active : null, whenMs: s.whenMs != null ? s.whenMs : hit.at, sites: isObj(s.sites) ? s.sites : {},
  };
}

// ── insulin edit sheet (one diary row) ──
const insulinEditId = (row) => `row:${row.key}`;
const insulinEditMatch = (row) => (s) => isObj(s) && s.rowKey === row.key && isObj(s.draft) && isObj(s.initial);
// ctx: { row, base } -- base: the sheet's defaults for that row (editDraft)
function restoreInsulinEdit(hit, ctx) {
  if (!hit || !insulinEditMatch(ctx.row)(hit.state)) return null;
  const s = hit.state;
  return { draft: { ...ctx.base, ...s.draft }, active: s.active == null ? null : s.active, initial: { ...ctx.base, ...s.initial } };
}

// ── dose edit sheet (the Dose log) ──
const doseEditId = (edit) => `${edit.log.id}:${edit.mode}`;
const doseEditMatch = (edit) => (s) => isObj(s) && s.logId === edit.log.id && s.mode === edit.mode && Number.isFinite(s.at);
function restoreDoseEdit(hit, ctx) {
  if (!hit || !doseEditMatch(ctx.edit)(hit.state)) return null;
  return { at: hit.state.at, text: hit.state.text == null ? '' : String(hit.state.text) };
}

// ── vial windows ──
const vialNewId = (protocolId, mode) => `${mode || 'new'}:${protocolId}`;
const vialNewMatch = (protocolId, mode) => (s) => isObj(s) && s.protocolId === protocolId && (s.mode || 'new') === (mode || 'new') && s.month != null;
// ctx: { protocolId, mode, base } -- base: { month, day, expMonth, expYear } of an untouched window (today)
function restoreVialNew(hit, ctx) {
  if (!hit || !vialNewMatch(ctx.protocolId, ctx.mode)(hit.state)) return null;
  const s = hit.state;
  return { ...ctx.base, month: s.month, day: String(s.day == null ? ctx.base.day : s.day), expMonth: s.expMonth != null ? s.expMonth : null, expYear: s.expYear != null ? s.expYear : null };
}
const vialEditId = (protocolId, vialId) => `${protocolId}:${vialId == null ? 'none' : vialId}`;
const vialEditMatch = (protocolId, vialId) => (s) => isObj(s) && s.protocolId === protocolId && (s.vialId == null ? null : s.vialId) === (vialId == null ? null : vialId) && s.day != null;
// ctx: { protocolId, vialId, base } -- base: editVialStart(protocol, vial)
function restoreVialEdit(hit, ctx) {
  if (!hit || !vialEditMatch(ctx.protocolId, ctx.vialId)(hit.state)) return null;
  const s = hit.state;
  return { ...ctx.base, month: s.month != null ? s.month : null, day: String(s.day), validDays: s.validDays == null ? '' : s.validDays, dosesUsed: s.dosesUsed == null ? '' : s.dosesUsed, expMonth: s.expMonth != null ? s.expMonth : null, expYear: s.expYear != null ? s.expYear : null, capacity: s.capacity != null ? s.capacity : null };
}

// ── GHK-Cu amount window ──
const ghkId = (protocolId) => `p:${protocolId}`;
const ghkMatch = (protocolId) => (s) => isObj(s) && s.protocolId === protocolId && typeof s.text === 'string';
function restoreGhk(hit, ctx) {
  if (!hit || !ghkMatch(ctx.protocolId)(hit.state)) return null;
  return { text: hit.state.text };
}

// ── DTSheet with a field (the same window = the same title) ──
const dtSheetId = (title) => `t:${title}`;
const dtSheetMatch = (title) => (s) => isObj(s) && s.title === title && typeof s.text === 'string';
function restoreDtSheet(hit, ctx) {
  if (!hit || !dtSheetMatch(ctx.title)(hit.state)) return null;
  return { text: hit.state.text };
}

// ── meal times sheet ──
const mealsMatch = () => (s) => isObj(s) && typeof s.plan === 'string' && Array.isArray(s.custom);
function restoreMeals(hit) {
  if (!hit || !mealsMatch()(hit.state)) return null;
  const s = hit.state;
  return { plan: s.plan, custom: s.custom, editing: s.editing != null ? s.editing : null };
}
// Typed = different from the saved choice. Before the saved choice is read nothing counts as typed (the default preset shown first
// is not the person's), except a draft just restored from the phone (still theirs until it equals the saved choice).
// saved: normalizeMeals(food_meals) | null; presetThree: presetMeals('three')
function mealsTyped({ plan, custom }, saved, loaded, restored, presetThree) {
  if (!loaded) return !!restored;
  const savedPlan = saved ? saved.plan : 'three';
  if (plan !== savedPlan) return true;
  if (plan !== 'custom') return false;
  const savedCustom = saved && saved.plan === 'custom' ? saved.meals : presetThree;
  return JSON.stringify(custom) !== JSON.stringify(savedCustom);
}

// ── the create-insulin window ──
// It is not mounted while closed and its screen empties it at every opening, so the phone's copy comes back only for the SAME start
// (the "É uma insulina?" / picker entry it was opened from), and is kept only when something was typed beyond what the start gave.
const startSig = (start) => JSON.stringify(start ? { picked: Array.from(start.picked || []).sort(), other: start.other || null, skip: !!start.skipPicker } : null);
const insulinCreateId = (start) => startSig(start);
const insulinCreateMatch = (start) => (s) => isObj(s) && s.startSig === startSig(start) && Array.isArray(s.picked);
function insulinCreateTyped(st, start) {
  const base = start && start.picked ? Array.from(start.picked).sort() : [];
  const picked = Array.from(st.picked || []).sort();
  const lines = st.lines && Object.keys(st.lines).length > 0;
  const mode = st.mode && Object.keys(st.mode).length > 0;
  return !!(st.query || lines || mode || JSON.stringify(picked) !== JSON.stringify(base) || (st.other && JSON.stringify(st.other) !== JSON.stringify((start && start.other) || { on: false, name: '', kind: null })));
}
// ctx.activeIds: the insulins already in the diary (the picker never offers them): one added another way since is not created twice.
function restoreInsulinCreate(hit, ctx) {
  if (!hit || !insulinCreateMatch(ctx.start)(hit.state)) return null;
  const s = hit.state;
  const picked = ctx.activeIds ? s.picked.filter((id) => !ctx.activeIds.has(id)) : s.picked;
  let step = s.step || null;
  if (ctx.activeIds && picked.length === 0 && !(s.other && s.other.on) && step === 'schedule') step = 'pick'; // nothing left to schedule
  return { step, query: s.query || '', picked, other: s.other || ctx.emptyOther, lines: isObj(s.lines) ? s.lines : {}, mode: isObj(s.mode) ? s.mode : {}, fromStart: !!s.fromStart };
}

module.exports = {
  V,
  measurementId, measurementMatch, restoreMeasurement,
  insulinDoseMatch, restoreInsulinDose,
  insulinEditId, insulinEditMatch, restoreInsulinEdit,
  doseEditId, doseEditMatch, restoreDoseEdit,
  vialNewId, vialNewMatch, restoreVialNew, vialEditId, vialEditMatch, restoreVialEdit,
  ghkId, ghkMatch, restoreGhk,
  dtSheetId, dtSheetMatch, restoreDtSheet,
  mealsMatch, restoreMeals, mealsTyped,
  startSig, insulinCreateId, insulinCreateMatch, insulinCreateTyped, restoreInsulinCreate,
};
