'use strict';
// The dose of a protocol in the form and on its card. A dose is required to leave the dose step and to save
// (Android 2026-12-13: a protocol saved with no dose read "Dose de  mg · Diariamente"); a stored row without one
// (old or synced) never prints an empty dose phrase.
const { parseDecimal } = require('./doseMath');
const { isInsulinProtocol } = require('./insulinFlag');

// The typed dose (in the app language) is not a number above zero.
function doseMissing(dose, language) {
  const n = parseDecimal(dose, language);
  return !(Number.isFinite(n) && n > 0);
}
// The form asks for a dose on every protocol but an insulin: an insulin has no fixed dose on purpose (DI-12, each
// injection is typed in the diary), so changing its reminder time must save with the dose empty. protocol: the stored
// row being edited (null = a new protocol).
function doseMissingFor(dose, language, protocol) {
  return !isInsulinProtocol(protocol) && doseMissing(dose, language);
}
// The row the form is editing: the active list first, then the ended one (an ended protocol can be edited too).
function editedProtocol(editingId, protocols, endedProtocols) {
  if (editingId == null) return undefined;
  return (protocols || []).find((p) => p.id === editingId) || (endedProtocols || []).find((p) => p.id === editingId);
}
// A stored row has a dose above zero.
function hasDose(p) {
  const n = Number(p && p.dose);
  return p != null && p.dose !== '' && p.dose !== null && Number.isFinite(n) && n > 0;
}
// The pieces of a meta line that are there, joined with " · ".
function joinMeta(parts) {
  return (parts || []).filter((x) => x != null && String(x).trim() !== '').join(' · ');
}
module.exports = { doseMissing, doseMissingFor, editedProtocol, hasDose, joinMeta };
