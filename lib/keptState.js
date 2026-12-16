'use strict';
// The "which sheet is open" choice of a screen that is built again when the layout changes (fold / unfold on Android:
// the Dose log moves between Today's page and its own screen, the diary between the My Body pane and its own screen).
// Kept in lib/draftStore (memory only, app lifetime, cleared on sign-out) so the instance that mounts takes it back;
// null (closed, saved) clears it. Pure so plain Node tests can load it; the hook is components/useKeptState.js.
const { getDraft, setDraft, clearDraft } = require('./draftStore');

const keyOf = (key) => `kept:${key}`;

function readKept(key, initial) {
  const d = getDraft(keyOf(key));
  return d === undefined ? initial : d;
}

function writeKept(key, value) {
  if (value == null) clearDraft(keyOf(key));
  else setDraft(keyOf(key), value);
}

// setState accepts a value or an update function of the current value.
function nextKept(current, v) {
  return typeof v === 'function' ? v(current) : v;
}

module.exports = { readKept, writeKept, nextKept };
