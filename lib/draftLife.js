'use strict';
// How long a kept value (an open window, typed text) may be taken back by a screen that mounts later. A fold / unfold
// builds the screen again within a moment, or changes the window size; a screen that mounts hours later, or at the same
// size, is a new visit and must not reopen a window with the old copy of a row (founder rule: nothing typed is lost on a
// legitimate remount, nothing stale comes back). Pure; memory only (lib/draftStore, cleared with clearAllDrafts).
const { getDraft, setDraft, clearDraft } = require('./draftStore');

const GRACE_MS = 1500;
const SIZE_GRACE_MS = 10000; // a fold changes the window size within seconds, never hours later
const metaKey = (storedKey) => `life:${storedKey}`;
const holders = new Map(); // storedKey -> how many mounted instances hold it

function sameSize(a, b) {
  if (!a || !b) return true; // unknown size: no change is claimed
  return a.width === b.width && a.height === b.height;
}

// An instance that holds the key is mounted (a sheet: and open). Its mount clears the "unmounted at" mark of an older one.
function hold(storedKey) {
  holders.set(storedKey, (holders.get(storedKey) || 0) + 1);
  clearDraft(metaKey(storedKey));
}

// The instance unmounted (or let go). The last one out stamps the time and the window size, when something is kept.
function release(storedKey, now, size) {
  const n = (holders.get(storedKey) || 0) - 1;
  if (n > 0) { holders.set(storedKey, n); return; }
  holders.delete(storedKey);
  if (getDraft(storedKey) !== undefined) setDraft(metaKey(storedKey), { at: now, width: size ? size.width : null, height: size ? size.height : null });
}

// A mount reads the kept value: true when it may take it (no stamp = a live instance wrote it, or it just changed hands),
// false when the previous owner went away long ago at the same size. Consumes the stamp.
function fresh(storedKey, now, size) {
  const m = getDraft(metaKey(storedKey));
  if (!m) return true;
  clearDraft(metaKey(storedKey));
  const was = m.width == null || m.height == null ? null : { width: m.width, height: m.height };
  const age = now - m.at;
  return age >= 0 && (age <= GRACE_MS || (!sameSize(was, size) && age <= SIZE_GRACE_MS));
}

module.exports = { GRACE_MS, SIZE_GRACE_MS, hold, release, fresh, sameSize };
