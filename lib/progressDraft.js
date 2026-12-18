'use strict';
// The Progress screen's kept drafts (lib/draftStore keys "progress:*") carry what they were typed in: the weight / waist unit
// shown (kg / lb, cm / in) and, for the "Log today's weight" sheet, the day. A draft read back in another unit, or on another day,
// is dropped: a 82,4 typed at 23:50 never becomes the next morning's weigh-in, and a 180 lb never reads as 180 kg (DM-27 review,
// 2026-12-18). The stamps live inside the draft (_u, _d), so the phone keeps them too; callers never see them.
// Pure CommonJS (node --test: __tests__/persistedDraftsReview2.test.js).
const { getDraft, setDraft, clearDraft, isBlank } = require('./draftStore');

const strip = (d) => {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return d;
  const { _u, _d, ...rest } = d; // eslint-disable-line no-unused-vars
  return rest;
};

// Keeps `value` for `key` stamped with the unit (and day) it was typed in. A blank value is no draft, unless always is true
// (a sheet that is open while its draft exists).
function keepProgress(key, value, { unit, day, always } = {}) {
  if (!always && isBlank(value)) { clearDraft(key); return; }
  const stamped = { ...value, _u: unit || null };
  if (day) stamped._d = day;
  setDraft(key, stamped);
}

// The unit the first stamped draft among `keys` was typed in, else null.
function draftUnit(keys) {
  for (const k of keys) {
    const d = getDraft(k);
    if (d && typeof d === 'object' && d._u) return d._u;
  }
  return null;
}

// The draft without its stamps, or undefined when there is none, when it was typed in another unit or on another day (then it is
// cleared, in memory and on the phone).
function readProgress(key, { unit, today } = {}) {
  const d = getDraft(key);
  if (d === undefined) return undefined;
  if (d && typeof d === 'object') {
    if ((unit && d._u && d._u !== unit) || (today && d._d && d._d !== today)) { clearDraft(key); return undefined; }
  }
  return strip(d);
}

// Clears the drafts among `keys` that were typed in another unit than `unit`; returns the keys cleared.
function dropUnitMismatch(keys, unit) {
  const out = [];
  for (const k of keys) {
    const d = getDraft(k);
    if (d && typeof d === 'object' && d._u && unit && d._u !== unit) { clearDraft(k); out.push(k); }
  }
  return out;
}

module.exports = { keepProgress, readProgress, draftUnit, dropUnitMismatch };
