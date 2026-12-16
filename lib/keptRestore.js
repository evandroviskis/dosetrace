'use strict';
// A window kept open across a fold / unfold is reopened only while it still shows the truth: a Dose log row deleted or
// changed meanwhile (its result, dose or time), a diary row gone or edited, or another popup already on screen, drops the
// window. Reopening an old copy would let "Done" bring a deleted dose back or "Change dose" apply an old difference to
// the vial. Pure (node --test: __tests__/keptRestore.test.js).

const num = (v) => (v == null || v === '' ? null : Number(v));
const sameLog = (a, b) => (a.user_id ?? null) === (b.user_id ?? null) && a.outcome === b.outcome && Date.parse(a.logged_at) === Date.parse(b.logged_at) && a.dose_unit === b.dose_unit && num(a.dose_amount) === num(b.dose_amount);

// kept: the dose sheet's row, or the editor's { mode, log, ... }. fresh: the row as it is now (null / undefined = gone).
// Returns kept when it can reopen, else null.
function restorableDoseSheet(kept, fresh) {
  if (!kept) return null;
  const log = kept.log || kept;
  if (!log || log.id == null || !fresh) return null;
  if (fresh.sync_status === 'deleted') return null;
  return sameLog(log, fresh) ? kept : null;
}

// kept: the diary row being edited. rows: the diary's rows now. Returns kept itself (same key, same content: the sheet
// must not see a new object and redraw its draft) or null.
function restorableDiaryRow(kept, rows) {
  if (!kept || !Array.isArray(rows)) return null;
  const now = rows.find((r) => r.key === kept.key);
  if (!now) return null;
  const sig = (r) => JSON.stringify([r.atMs, r.glucose, r.unit, r.meal, r.note, (r.doses || []).map((d) => [d.id, d.protocolId, d.units, d.unit, d.site])]);
  return sig(now) === sig(kept) ? kept : null;
}

// The restored window takes its place in Today's popup queue: with the queue or the gate busy it is dropped (never two
// popups). gate: { showing() } = a popup is on screen now (a queued question is not one), or null (a screen of its own).
function restoreDecision(gate) {
  if (gate && gate.showing && gate.showing()) return 'discard';
  return 'restore';
}

module.exports = { restorableDoseSheet, restorableDiaryRow, restoreDecision };
