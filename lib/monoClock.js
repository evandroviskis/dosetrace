'use strict';
// A clock that only moves forward (performance.now), for the "how long ago did the old screen go away" stamps of the
// fold / unfold keepers: a device clock set back or forward must not make an old window look new. Date.now() is the
// fallback where there is no performance clock.
function nowMs() {
  const p = typeof global !== 'undefined' && global.performance;
  return p && typeof p.now === 'function' ? p.now() : Date.now();
}
module.exports = { nowMs };
