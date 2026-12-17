'use strict';
// DM-19 (docs/specs/diario-medicoes.md): a dose of the insulin diary and a measurement go back 7 days, never more;
// never into the future. Common protocols are NOT limited by this. Pure, no imports.
const MAX_BACK_DAYS = 7;

// The first moment a record may have: 00:00 of the day MAX_BACK_DAYS before today (on 16/12: 09/12).
function earliestMs(nowMs = Date.now()) {
  const d = new Date(nowMs);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - MAX_BACK_DAYS).getTime();
}
// The moment a record gets: never in the future, never older than the limit (any path: the picker, an edit of the
// time). A value that is not a number is now.
function clampWhenBack(ms, nowMs = Date.now()) {
  if (!Number.isFinite(ms)) return nowMs;
  return Math.max(earliestMs(nowMs), Math.min(ms, nowMs));
}

module.exports = { MAX_BACK_DAYS, earliestMs, clampWhenBack };
