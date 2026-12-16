'use strict';
// One native date / time picker at a time (2026-12-16): two taps 0.15 s apart on a button that opens the system picker
// (Editar protocolo: start date, reminder time; the diary time; the meal times...) opened it twice, stacked. The second
// tap read the state of the first render (still "closed"), or a toggle closed the picker before its native dialog was
// on screen and left it orphaned. Every opener goes through openPicker: while a picker is open (isOpen, from the state
// the caller already has) or was asked for a moment ago (the state has not committed yet), a second request does
// nothing. Pure (node --test: __tests__/pickerGate.test.js).
const WINDOW_MS = 600;

function createPickerGate(now = Date.now, windowMs = WINDOW_MS) {
  let last = null;
  return {
    // Runs open() unless a picker is open or one was just asked for. Returns whether it ran.
    open(isOpen, open) {
      const t = now();
      if (isOpen || (last != null && t - last < windowMs)) return false;
      last = t;
      open();
      return true;
    },
  };
}

// The app has one picker on screen at a time, so one gate serves every opener.
const shared = createPickerGate();
const openPicker = (isOpen, open) => shared.open(isOpen, open);

module.exports = { createPickerGate, openPicker, WINDOW_MS };
