'use strict';
// AD-95 / F2 (founder 2026-10-26, picture docs/design/f2-dose-time-edit.html): what the Dose log's
// dose sheet lets the person correct on a Taken dose — its time (the curve follows it, never later than
// now) and, for an injectable, its own amount (only this dose; the curve changes from it on). Pure.
const { parseDecimal } = require('./doseMath');
const { vialForDose, tsMs } = require('./deleteDose');
const { stampForTaken, sameMass } = require('./doseStamp');
const { vialTotalAfterOneDoseEdit, vialTotalAfterDoseEdit, vialMass } = require('./protocolForm');

const INJECTABLE = ['recon', 'rtu'];
const GRACE_MS = 60 * 1000;

const canEditTime = (log) => !!log && log.outcome === 'Taken';
// An oral dose counts capsules (its supply), not the curve: its amount is the protocol's.
const canEditDose = (log) => canEditTime(log) && INJECTABLE.includes(log.protocols && log.protocols.type);

// 'future' when the chosen moment is later than now (the minute being edited is fine), else null.
function checkEditedTime(ms, nowMs) {
  if (!Number.isFinite(ms)) return 'invalid';
  return ms > nowMs + GRACE_MS ? 'future' : null;
}

// The day of dateMs at the hour and minute of timeMs (local time, seconds dropped).
function combineDateTime(dateMs, timeMs) {
  const d = new Date(dateMs);
  const t = new Date(timeMs);
  d.setHours(t.getHours(), t.getMinutes(), 0, 0);
  return d.getTime();
}

// The typed amount in the app language ("0,5" in Portuguese), above zero.
function parseDoseEdit(text, language) {
  const n = parseDecimal(String(text || '').trim(), language);
  return Number.isFinite(n) && n > 0 ? { amount: n } : { error: 'invalid' };
}

// The unit a corrected amount is saved in: the row's own, else its protocol's (review 5: a row with no
// unit was saved as NULL, read as mg — a mcg protocol weighed 1000x).
const unitForDoseEdit = (log) => (log && (log.dose_unit || log.protocol_dose_unit)) || null;

// AD-95 F3 / DL-15 (council 2026-10-27, by logic): "Alterar dose" on one Taken dose moves the vial it came
// from by the difference — only the active vial (a finished or put-away vial is history). The old amount is
// the row's stamp, else the dose in force at its time. next: { amount, unit }. ctx: { protocol, vials,
// takenLogs } (lib/deleteDose vialForDose). → { id, total_doses } to write, or null (nothing moves).
function vialAfterOneDoseEdit(log, next, { protocol = null, vials = [], takenLogs = [] } = {}) {
  if (!log || log.outcome !== 'Taken' || !protocol || !next) return null;
  const vial = vialForDose(log, vials, takenLogs);
  if (!vial || !(vial.active === 1 || vial.active === true || vial.active === '1')) return null;
  const stamp = log.dose_amount != null
    ? { dose_amount: Number(log.dose_amount), dose_unit: unitForDoseEdit(log) || protocol.dose_unit }
    : stampForTaken(protocol, Date.parse(log.logged_at));
  if (!stamp) return null;
  const newUnit = next.unit || stamp.dose_unit;
  if (sameMass(stamp.dose_amount, stamp.dose_unit, next.amount, newUnit)) return null;
  // Review 2026-10-27 #2: with the vial's mass known, recomputed from the mass minus every taken dose's own
  // amount (this one at its new value) — editing back gives the vial back; otherwise by the difference.
  const m = vialMass(protocol, vial);
  const total = m.mass != null
    ? vialTotalAfterDoseEdit({ total: vial.total_doses, taken: vial.doses_taken, ...m, oldDose: protocol.dose, oldUnit: protocol.dose_unit, newDose: protocol.dose, newUnit: protocol.dose_unit,
      used: vialUsedAmounts((takenLogs || []).map((r) => (r && r.id === log.id ? { ...r, dose_amount: next.amount, dose_unit: newUnit } : r)), vial, log.protocol_id) })
    : vialTotalAfterOneDoseEdit({
      total: vial.total_doses, taken: vial.doses_taken, dose: protocol.dose, doseUnit: protocol.dose_unit,
      oldAmount: stamp.dose_amount, oldUnit: stamp.dose_unit, newAmount: next.amount, newUnit,
    });
  if (total == null || total === Number(vial.total_doses)) return null;
  return { id: vial.id, total_doses: total };
}

// Founder 2026-10-27 (slot_at): "Alterar horário" moves the dose (the curve follows it) and keeps the slot it
// was first marked for — its first logged_at, kept through later edits — so the Missed scan still counts
// it there (lib/missedDoses coverMsOf).
const timeEditFields = (log, iso) => ({ logged_at: iso, slot_at: (log && (log.slot_at || log.logged_at)) || null });

// DL-15 with the precision principle (simulator 2026-10-27): the amounts of the doses taken from this vial —
// this protocol's Taken rows since the vial was started, newest first, as many as the vial counts. Rows are
// read after this save's own corrections. → [{ amount, unit }] (no stamp: amount null, counted at the old dose).
function vialUsedAmounts(rows, vial, protocolId) {
  if (!vial) return [];
  const from = tsMs(vial.created_at);
  const n = Math.max(0, Number(vial.doses_taken) || 0);
  return (rows || [])
    .filter((r) => r && r.outcome === 'Taken' && String(r.protocol_id) === String(protocolId) && r.sync_status !== 'deleted')
    .map((r) => ({ r, t: tsMs(r.slot_at || r.logged_at) })) // the vial of its slot (a corrected time keeps it)
    .filter((x) => Number.isFinite(x.t) && (!Number.isFinite(from) || x.t >= from))
    .sort((a, b) => b.t - a.t)
    .slice(0, n)
    .map(({ r }) => ({ amount: r.dose_amount != null ? Number(r.dose_amount) : null, unit: r.dose_unit || null }));
}

// The same list before saving ("Desde quando…?" summary, review #3): the doses the answer would correct
// (fixedIds) counted at the new dose, exactly as the save writes them.
function previewUsedAmounts(rows, vial, protocolId, fixedIds, newDose, newUnit) {
  const ids = new Set((fixedIds || []).map(String));
  const n = parseDecimal(newDose);
  return vialUsedAmounts((rows || []).map((r) => (r && ids.has(String(r.id)) ? { ...r, dose_amount: n, dose_unit: newUnit || r.dose_unit } : r)), vial, protocolId);
}

// The state DoseEditSheet starts with. A kept state (a remount while open) wins; otherwise the dose's own time and amount, never
// "now": a first render that differs from the dose looks like a change and writes a draft with the wrong time.
function initialEditState(edit, kept, startText, now) {
  if (kept) return { at: kept.at, text: kept.text };
  const ms = edit ? Date.parse(edit.log.logged_at) : NaN;
  return { at: Number.isFinite(ms) ? ms : now, text: edit ? startText : '' };
}
// Whether what the sheet holds differs from the dose it opened on (only then a draft is kept).
function editChanged(edit, at, text, startText) {
  const first = Date.parse(edit.log.logged_at);
  return edit.mode === 'time' ? at !== (Number.isFinite(first) ? first : at) : text !== startText;
}

// The sheet stays mounted with edit=null; when edit becomes a dose, the reset effect marks the seed and the first keep pass (still
// the old at/text) must not write a draft. True = skip this pass (and the mark is cleared).
function consumeSeed(seeded) {
  if (!seeded || !seeded.current) return false;
  seeded.current = false;
  return true;
}

module.exports = { consumeSeed, initialEditState, editChanged, canEditTime, canEditDose, checkEditedTime, combineDateTime, parseDoseEdit, unitForDoseEdit, vialAfterOneDoseEdit, timeEditFields, vialUsedAmounts, previewUsedAmounts };
