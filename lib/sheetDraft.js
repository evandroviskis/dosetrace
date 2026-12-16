'use strict';
// A sheet that empties its fields every time it is opened (visible false -> true) but must keep what was typed when the
// layout changes under it (fold / unfold on Android remounts the sheet while it is still open): the draft is kept in
// lib/draftStore (memory only, app lifetime), taken back by the instance that mounts already open, and cleared when the
// sheet closes or saves. Pure (node --test: __tests__/insulinSheetDraft.test.js).
const { getDraft, setDraft, clearDraft } = require('./draftStore');

function createSheetDraft(key) {
  return {
    // The kept state (a remount while open), or null (a fresh open starts empty).
    take() { const d = getDraft(key); return d === undefined ? null : d; },
    // Keeps the state when something was typed; a blank state is no draft.
    keep(state, typed) { if (typed) setDraft(key, state); else clearDraft(key); },
    clear() { clearDraft(key); },
  };
}

module.exports = { createSheetDraft };
