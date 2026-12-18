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
    if (d && typeof d === 'object' && !Array.isArray(d) && d._u) return d._u;
  }
  for (const w of waitingList()) if (w._u) return w._u;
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
// A null unit (the saved unit could not be read) drops nothing.
function dropUnitMismatch(keys, unit) {
  const out = [];
  for (const k of keys) {
    const d = getDraft(k);
    if (d && typeof d === 'object' && d._u && unit && d._u !== unit) { clearDraft(k); out.push(k); }
  }
  return out;
}

// A weigh-in typed for "today" and kept past midnight is not today's any more: it moves to the past weigh-in draft with the day it was
// typed (the past weigh-in takes days from `earliest` to `today`; an older one, or one without weight / body fat, is dropped). When a past
// weigh-in is already typed it is never overwritten and the stale one is never lost either: it waits under its own key and moves in on a
// later call, once the past weigh-in slot is free. Returns true when one moved. Call once before the screen reads its drafts.
const WAITING = 'progress:staleWeighIn';
function moveInto(d, { today, earliest }) {
  if (d._d > today || (earliest && d._d < earliest) || !(d.weight || d.bf)) return null; // nothing worth keeping
  return { date: d._d, weight: d.weight || '', bf: d.bf || '', open: !!d.open, _u: d._u || null };
}
// What waits under WAITING: one draft (an object) or, when several days went stale, a list of them (one per day).
const waitingList = () => {
  const w = getDraft(WAITING);
  return (Array.isArray(w) ? w : [w]).filter((x) => x && typeof x === 'object');
};
const keepWaiting = (list) => {
  if (!list.length) clearDraft(WAITING);
  else setDraft(WAITING, list.length === 1 ? list[0] : list);
};
function moveStaleToday({ today, earliest } = {}) {
  if (!today) return false;
  const typedPast = () => { const p = getDraft('progress:pastWeighIn'); return !!(p && typeof p === 'object' && (p.weight || p.bf)); };
  let moved = false;
  const left = [];
  for (const w of waitingList().sort((x, y) => String(x._d).localeCompare(String(y._d)))) {
    const target = moveInto(w, { today, earliest });
    if (!target) continue; // nothing worth keeping: dropped
    if (!typedPast()) { setDraft('progress:pastWeighIn', target); moved = true; } else left.push(w);
  }
  const d = getDraft('progress:todayWeigh');
  if (d && typeof d === 'object' && d._d && d._d !== today) {
    const target = moveInto(d, { today, earliest });
    if (!target) clearDraft('progress:todayWeigh');
    else if (!typedPast()) { clearDraft('progress:todayWeigh'); setDraft('progress:pastWeighIn', target); moved = true; }
    else { // waits for the slot, next to any other waiting one (one per day; never dropped while the slot is taken)
      clearDraft('progress:todayWeigh');
      const i = left.findIndex((x) => x._d === d._d);
      if (i >= 0) left[i] = { ...d }; else left.push({ ...d });
    }
  }
  keepWaiting(left);
  return moved;
}

// A parked stale weigh-in typed in another unit than `toUnit` is converted (its weight, by `convert(text, from, to)`) and re-stamped,
// never left with a stamp that would make it be dropped when it moves in. Returns true when one was converted.
function restampWaiting(toUnit, convert, { alsoKeys = [] } = {}) {
  if (!toUnit) return false;
  const list = waitingList();
  let changed = false;
  // Weigh-in drafts shown on screen (the past weigh-in a parked one moved into, today's sheet): converted too, never dropped for a unit
  // mismatch (typed data); the stamp only says which unit the weight text is in.
  for (const k of alsoKeys) {
    const d = getDraft(k);
    if (!d || typeof d !== 'object' || Array.isArray(d) || !d._u || d._u === toUnit) continue;
    let weight = d.weight;
    try { if (weight && convert) weight = convert(String(weight), d._u, toUnit); } catch { /* kept as typed */ }
    setDraft(k, { ...d, weight, _u: toUnit });
    changed = true;
  }
  const out = list.map((w) => {
    if (!w._u || w._u === toUnit) return w;
    changed = true;
    let weight = w.weight;
    try { if (weight && convert) weight = convert(String(weight), w._u, toUnit); } catch { /* kept as typed */ }
    return { ...w, weight, _u: toUnit };
  });
  if (changed) keepWaiting(out);
  return changed;
}

// The unit the saved inputs say, 'metric' when there is no saved row yet, and null when the read FAILED (then no draft is judged by it).
function savedUnitOf(saved, failed) {
  if (failed) return null;
  return saved && typeof saved === 'object' && saved.unit ? saved.unit : 'metric';
}

module.exports = { savedUnitOf, moveStaleToday, restampWaiting, keepProgress, readProgress, draftUnit, dropUnitMismatch };
