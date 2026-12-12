'use strict';
// Resolves with `fallback` when `promise` has not settled after `ms` (or rejects): a check that may never
// answer (RevenueCat unreachable) must never freeze a button. Never throws.
function withTimeout(promise, ms, fallback) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    Promise.resolve(promise).then(
      (v) => { clearTimeout(timer); resolve(v); },
      () => { clearTimeout(timer); resolve(fallback); },
    );
  });
}
module.exports = { withTimeout };
