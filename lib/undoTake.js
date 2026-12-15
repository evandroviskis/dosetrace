'use strict';
// The ONE executor of "Undo" for a dose just taken (docs/specs/widget-plano.md R1, WG-42). Today's Undo bar and the
// widget's Desfazer both run exactly this, so the two cannot drift: the data part of what TodayScreen.applyUndo did
// (lib/markTaken.js planUndoTake is the plan). It restores a flipped Skipped / Missed / NoDose row as it was, deletes a
// row it wrote, gives the dose back to the vial (reopening one this dose finished, unless a newer vial is active) or
// to the oral bottle, and never undoes the same dose twice. The screen's own work (counts, toasts, the reminder
// re-plan, the sync) stays with the caller. Pure CommonJS: every effect is in deps.
//   deps: getProtocolById, getVialById, getActiveVials, updateDoseLog, deleteDoseLog, updateVial, updateProtocol,
//         wasDeleted(logId), isUndone(logId), markUndone(logId)
const { planUndoTake } = require('./markTaken');

// → { undone: false } (nothing to do) | { undone: true, plan }
function undoDoseTake(record, d) {
  // A row deleted from the Dose log is gone: its Undo would give the dose back a second time, or write the deleted row back.
  if (!record || record.logId == null || d.isUndone(record.logId) || d.wasDeleted(record.logId)) return { undone: false };
  d.markUndone(record.logId);
  // Supply goes back by one dose from what it is NOW, read fresh (another dose may have moved it since).
  const proto = d.getProtocolById(record.protocolId);
  const vialNow = record.vialId ? d.getVialById(record.vialId) : null;
  const otherActiveVial = !!(record.vialId && proto
    && (d.getActiveVials(proto.user_id) || []).some((v) => v.protocol_id === record.protocolId && v.id !== record.vialId));
  const plan = planUndoTake(record, { vialNow, otherActiveVial, unitsNow: proto ? (proto.units_taken || 0) : null });
  // A-78: a logged skip goes back to Skipped at its own time, with its own site. UP-36: and with who had written it.
  if (plan.restoreMissedId != null) {
    d.updateDoseLog(plan.restoreMissedId, { outcome: plan.restoreOutcome, outcome_by_person: plan.restoreOutcomeByPerson, injection_site: plan.restoreSite, ...(plan.restoreLoggedAt ? { logged_at: plan.restoreLoggedAt } : {}) });
  }
  for (const id of plan.deleteIds) d.deleteDoseLog(id);
  if (plan.vialRestore) {
    const { id, ...fields } = plan.vialRestore;
    d.updateVial(id, fields);
  }
  if (plan.oralRestore) d.updateProtocol(plan.oralRestore.protocolId, { units_taken: plan.oralRestore.units_taken });
  return { undone: true, plan };
}

// The undo record of a take, from recordDoseTaken's result: only what the undo needs (no names, no protocol object),
// so it can be kept on the phone for the widget's Desfazer.
function undoRecordFrom(res, protocolId, extra = {}) {
  return {
    logId: res.logId, flipped: !!res.flipped, flippedFrom: res.flippedFrom || null, prevLoggedAt: res.prevLoggedAt || null,
    prevInjectionSite: res.prevInjectionSite || null, prevOutcomeByPerson: res.prevOutcomeByPerson == null ? null : res.prevOutcomeByPerson,
    protocolId, extraDeleteIds: [], vialId: res.vialId || null, prevDosesTaken: res.prevVialDosesTaken == null ? null : res.prevVialDosesTaken,
    vialFinished: !!res.vialFinished, oralPrevUnitsTaken: res.oralPrevUnitsTaken == null ? null : res.oralPrevUnitsTaken,
    oralUnitsAdded: res.oralUnitsAdded == null ? null : res.oralUnitsAdded, ...extra,
  };
}

module.exports = { undoDoseTake, undoRecordFrom };
