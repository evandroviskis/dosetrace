'use strict';
// Two small pieces every widget write shares (lib/widgetActions, lib/widgetBridge): the one-at-a-time queue and the
// key of a Concluir. Kept apart so the bridge can use them without requiring the actions (no cycle).

const keyOf = (pid, day, ti, gen) => `widget|${pid}|${day}|${ti}|${gen || 0}`;

// The version of a slot's Concluir links: starts at the kept one and moves up while that key is already in the tap
// ledger / a dose row (a row deleted or changed in the Dose log, or a state file wiped by a revoke while the ledger
// survives). Returns { gen, rolled }; never goes back down.
function freeGen(start, pid, day, ti, keyUsed) {
  let gen = Number(start) || 0;
  let rolled = false;
  for (let i = 0; i < 1000 && keyUsed && keyUsed(keyOf(pid, day, ti, gen)); i++) { gen += 1; rolled = true; }
  return { gen, rolled };
}

// One widget action at a time in this process (a link delivered twice, the queue drain and a link, the foreground and
// the headless task): each reads the state the previous one wrote. A run that hangs is given up on after timeoutMs, so
// it cannot block the ones behind it (its caller gets an error; what it already wrote stays decided by the dose rows).
function makeSerial({ timeoutMs = 15000, setT = setTimeout, clearT = clearTimeout } = {}) {
  let tail = Promise.resolve();
  return function serial(fn) {
    const guarded = () => new Promise((resolve, reject) => {
      const timer = setT(() => reject(new Error('widget action timed out')), timeoutMs);
      Promise.resolve().then(fn).then(
        (v) => { clearT(timer); resolve(v); },
        (e) => { clearT(timer); reject(e); },
      );
    });
    const run = tail.then(guarded, guarded);
    tail = run.catch(() => {});
    return run;
  };
}

module.exports = { keyOf, freeGen, makeSerial, serial: makeSerial() };
