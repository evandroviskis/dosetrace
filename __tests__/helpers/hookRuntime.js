'use strict';
// A minimal React hook runtime for plain node: the REAL hooks of lib/ (which require('react') and
// require('react-native') inside the function) run against fake useState / useEffect / useRef.
// installFakeReact({ os }) patches module loading once; mount(fn) → { value, rerender, unmount }.
// An effect whose deps changed re-runs (cleanup first); a setState re-renders after the effect that called it.
const Module = require('node:module');

let current = null; // the instance rendering now
const platform = { OS: 'ios' };

const fakeReact = {
  useState(init) {
    const inst = current; const i = inst.idx++;
    if (!(i in inst.slots)) inst.slots[i] = { v: typeof init === 'function' ? init() : init };
    const slot = inst.slots[i];
    return [slot.v, (nv) => { const next = typeof nv === 'function' ? nv(slot.v) : nv; if (!Object.is(next, slot.v)) { slot.v = next; inst.dirty = true; if (!inst.rendering && !inst.dead) inst.render(); } }];
  },
  useRef(init) {
    const inst = current; const i = inst.idx++;
    if (!(i in inst.slots)) inst.slots[i] = { ref: { current: init } };
    return inst.slots[i].ref;
  },
  useEffect(fn, deps) {
    const inst = current; const i = inst.idx++;
    const prev = inst.slots[i];
    const same = prev && deps && prev.deps && deps.length === prev.deps.length && deps.every((x, k) => Object.is(x, prev.deps[k]));
    if (same) return;
    inst.effects.push({ i, fn, deps });
  },
};

let installed = false;
function installFakeReact({ os = 'ios' } = {}) {
  platform.OS = os;
  if (installed) return;
  installed = true;
  const load = Module._load;
  Module._load = function (request, ...rest) {
    if (request === 'react') return fakeReact;
    if (request === 'react-native') return { Platform: platform };
    return load.call(this, request, ...rest);
  };
}

function mount(hook, props) {
  const inst = {
    slots: [], idx: 0, effects: [], dirty: false, rendering: false, dead: false, value: undefined, props, renders: 0,
    render() {
      inst.rendering = true;
      try {
        for (let guard = 0; guard < 20; guard++) {
          inst.idx = 0; inst.dirty = false; inst.effects.length = 0; inst.renders += 1;
          current = inst;
          try { inst.value = hook(inst.props); } finally { current = null; }
          for (const e of inst.effects.splice(0)) {
            const prev = inst.slots[e.i];
            if (prev && typeof prev.cleanup === 'function') prev.cleanup();
            inst.slots[e.i] = { deps: e.deps, cleanup: e.fn() };
          }
          if (!inst.dirty) return;
        }
        throw new Error('render loop');
      } finally { inst.rendering = false; }
    },
  };
  inst.render();
  return {
    get value() { return inst.value; },
    get renders() { return inst.renders; },
    rerender(p) { if (p !== undefined) inst.props = p; inst.render(); },
    unmount() { inst.dead = true; for (const s of inst.slots) if (s && typeof s.cleanup === 'function') { s.cleanup(); s.cleanup = null; } },
  };
}

module.exports = { installFakeReact, mount, platform };
