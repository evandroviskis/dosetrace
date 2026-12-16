'use strict';
// The "which sheet is open" choice of a screen that is built again when the layout changes (fold / unfold on Android:
// the Dose log moves between Today's page and its own screen, the diary between the My Body pane and its own screen).
// Kept in lib/draftStore (memory only, app lifetime, cleared on sign-out) so the instance that mounts takes it back;
// null (closed, saved) clears it. A value is taken back only by a screen that mounts right after the old one went away
// (or at another window size): see lib/draftLife. Pure so plain Node tests can load it; the hook is components/useKeptState.js.
const { getDraft, setDraft, clearDraft } = require('./draftStore');
const life = require('./draftLife');
const { nowMs } = require('./monoClock');

const keyOf = (key) => `kept:${key}`;

// opts: { now, size, validate } — validate(kept) returns the value still worth reopening, or null (dropped and cleared).
function readKept(key, initial, opts = {}) {
  const sk = keyOf(key);
  const d = getDraft(sk);
  if (d === undefined) return initial;
  const now = opts.now == null ? nowMs() : opts.now;
  if (!life.fresh(sk, now, opts.size)) { clearDraft(sk); return initial; }
  if (opts.validate) {
    const v = opts.validate(d);
    if (v == null) { clearDraft(sk); return initial; }
    return v;
  }
  return d;
}

function writeKept(key, value) {
  if (value == null) clearDraft(keyOf(key));
  else setDraft(keyOf(key), value);
}

const holdKept = (key) => life.hold(keyOf(key));
const releaseKept = (key, now, size) => life.release(keyOf(key), now, size);

// setState accepts a value or an update function of the current value.
function nextKept(current, v) {
  return typeof v === 'function' ? v(current) : v;
}

// The setter of the hook: nothing is written once the screen is gone (a late callback must not recreate a window).
function makeKeptSetter({ key, ref, isMounted, setValue }) {
  return (v) => {
    if (!isMounted()) return;
    const next = nextKept(ref.current, v);
    ref.current = next;
    writeKept(key, next);
    setValue(next);
  };
}

module.exports = { readKept, writeKept, nextKept, holdKept, releaseKept, makeKeptSetter };
