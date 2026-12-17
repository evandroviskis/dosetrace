'use strict';
// How long a kept value (an open window, typed text) may be taken back by a screen that mounts later. A mount right after
// the unmount (within GRACE_MS) is a remount; a mount at a DIFFERENT size within SIZE_GRACE_MS is a fold; a mount at the
// SAME size as the stamp comes back only when the window size changed after the stamp and that change is recent (the
// fold lasted however long, and it is now unfolded to the size of the stamp). A rotation or split screen hours later, or
// a plain new visit, never reopens a window with the old copy of a row (nothing typed lost on a legitimate remount,
// nothing stale comes back, and the validator rereads the row). Pure; memory only (lib/draftStore, cleared with clearAllDrafts).
const { getDraft, setDraft, clearDraft } = require('./draftStore');

const GRACE_MS = 1500;
const SIZE_GRACE_MS = 10000; // a fold changes the window size within seconds, never hours later
const metaKey = (storedKey) => `life:${storedKey}`;
let lastSize = null; // the last window size seen by noteSize
let lastChangeAt = null; // when that size last CHANGED (not the first measure)
const holders = new Map(); // storedKey -> how many mounted instances hold it

function sameSize(a, b) {
  if (!a || !b) return true; // unknown size: no change is claimed
  return a.width === b.width && a.height === b.height;
}

// The root of the app tells every window measure. A change of size (a fold, an unfold) is remembered with its time: the
// sheet of Today does not mount while folded, so the stamp of release() still holds the size from before the fold, and
// a fold of minutes would look like "same size, long ago".
function noteSize(size, now) {
  if (!size) return;
  if (lastSize && !sameSize(lastSize, size)) lastChangeAt = now;
  lastSize = { width: size.width, height: size.height };
}
function resetSizeNotes() { lastSize = null; lastChangeAt = null; }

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
  if (age < 0) return false;
  if (age <= GRACE_MS || (!sameSize(was, size) && age <= SIZE_GRACE_MS)) return true;
  // the window size changed after the stamp, and recently: the fold itself, however long it lasted
  return sameSize(was, size) && lastChangeAt != null && lastChangeAt > m.at && now - lastChangeAt >= 0 && now - lastChangeAt <= SIZE_GRACE_MS;
}

module.exports = { GRACE_MS, SIZE_GRACE_MS, hold, release, fresh, sameSize, noteSize, resetSizeNotes };
