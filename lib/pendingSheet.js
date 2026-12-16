'use strict';
// The glucose and insulin sheets of Today: a request made while another Today popup or a root sheet is up
// waits; a request that opens directly drops the one that waited (it would open a second time later), and
// leaving Today drops both. Pure (node --test: __tests__/pendingSheet.test.js).
function createPendingSheets() {
  let glucose = false;
  let insulin = null;
  return {
    // → 'open' (open it now) or 'held' (it waits for take()).
    requestGlucose(busy) {
      if (busy) { glucose = true; return 'held'; }
      glucose = false;
      return 'open';
    },
    requestInsulin(busy, value) {
      if (busy) { insulin = { value }; return 'held'; }
      insulin = null;
      return 'open';
    },
    // The next kept request (glucose first), removed from the store; null when none.
    take() {
      if (glucose) { glucose = false; return { kind: 'glucose' }; }
      if (insulin) { const v = insulin.value; insulin = null; return { kind: 'insulin', value: v }; }
      return null;
    },
    clear() { glucose = false; insulin = null; },
  };
}
module.exports = { createPendingSheets };
