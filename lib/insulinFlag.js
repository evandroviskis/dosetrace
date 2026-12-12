'use strict';
// Insulin diary (docs/specs/diario-insulina.md, plan section 2): a protocol row is an insulin when
// protocols.is_insulin is set (1 / true / '1'). THE one reader of the flag, so every exclusion
// (no curve, no vial or supply questions, no Missed rows, no rings or streaks, no analytics dose
// event) asks the same question. No imports: lib/schedule.js and every other pure module use it.

function isInsulinProtocol(p) {
  if (!p) return false;
  const v = p.is_insulin;
  return v === 1 || v === true || v === '1';
}

// The kinds stored in protocols.insulin_kind (null when unknown / not an insulin).
const INSULIN_KINDS = ['basal', 'rapid', 'premix', 'other'];

function insulinKindOf(p) {
  if (!isInsulinProtocol(p)) return null;
  return INSULIN_KINDS.includes(p.insulin_kind) ? p.insulin_kind : 'other';
}

module.exports = { isInsulinProtocol, insulinKindOf, INSULIN_KINDS };
