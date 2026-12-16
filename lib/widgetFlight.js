'use strict';
// How widget work runs in this process (WG-42, senior review): the debounced refresh timer, one drain of the Android
// queue at a time, and a widget link delivered twice (iOS: the launch URL and the 'url' event) handled once. These
// only keep the runs from overlapping; what is written or undone is still decided by the dose rows
// (lib/widgetActions). Pure CommonJS: timers and clocks are injected for node --test.

// At most one run at a time. A call made during a run asks for ONE more run after it (the queue may have grown since
// it was read) and gets that run's answer.
function coalesce(fn) {
  let running = null;
  let again = false;
  return function call() {
    if (running) { again = true; return running; }
    running = (async () => {
      try {
        let out;
        do { again = false; out = await fn(); } while (again);
        return out;
      } finally { running = null; again = false; }
    })();
    return running;
  };
}

// The same key within ttlMs of the first call (running or finished) gets the first call's answer. A failed call is
// forgotten at once so the person can tap again; so is an answer keep(out) refuses (a soft failure the person may
// simply retry).
function dedupeByKey(fn, { ttlMs = 5000, now = Date.now, keep = () => true } = {}) {
  const seen = new Map();
  return function call(key, ...rest) {
    const t = now();
    for (const [k, v] of seen) if (v.done && t - v.at > ttlMs) seen.delete(k);
    const hit = seen.get(key);
    if (hit) return hit.p;
    const rec = { at: t, done: false, p: null };
    rec.p = Promise.resolve().then(() => fn(key, ...rest)).then(
      (out) => { if (keep(out)) { rec.done = true; rec.at = now(); } else seen.delete(key); return out; },
      (e) => { seen.delete(key); throw e; },
    );
    seen.set(key, rec);
    return rec.p;
  };
}

// The debounced runner: a burst of changes makes one run; cancel() drops a pending run (a wipe started).
function makeScheduler(run, { setT = setTimeout, clearT = clearTimeout } = {}) {
  let timer = null;
  return {
    schedule(ms = 1200) {
      if (timer) clearT(timer);
      timer = setT(() => { timer = null; try { Promise.resolve(run()).catch(() => {}); } catch { /* ignore */ } }, ms);
    },
    cancel() { if (timer) { clearT(timer); timer = null; } },
    pending: () => timer != null,
  };
}

// The widget entry points of the app. deps: { handleWidgetAction, drainWidgetQueue, parseWidgetUrl, buildDeps(os),
// platform, afterRun() (schedule a refresh), now }.
const SOFT = new Set(['nothing', 'blocked', 'refused']);
function makeWidgetHandlers(deps) {
  const writes = dedupeByKey(async (url) => {
    const r = await deps.handleWidgetAction(url, deps.buildDeps(deps.platform));
    deps.afterRun();
    return r;
  }, { now: deps.now, keep: (r) => !(r && SOFT.has(r.result)) });
  // A link: conclude / undo are the writing ones (delivered twice, handled once); the others only open a screen.
  async function handleWidgetUrl(url) {
    const parsed = deps.parseWidgetUrl(url);
    if (!parsed) return { result: 'ignored' };
    if (parsed.name === 'conclude' || parsed.name === 'undo') return writes(String(url));
    // Cold start: the guard (session, database) may not be ready for a moment; an opening link is retried for a few
    // seconds instead of being dropped on Today. A link that stays blocked (signed out) gives up.
    const sleep = deps.sleep || ((ms) => new Promise((res) => setTimeout(res, ms)));
    let r = await deps.handleWidgetAction(url, deps.buildDeps(deps.platform));
    for (let i = 0; i < 8 && r && r.result === 'blocked'; i++) {
      await sleep(750);
      r = await deps.handleWidgetAction(url, deps.buildDeps(deps.platform));
    }
    deps.afterRun();
    return r;
  }
  const drainWidgetQueueNow = coalesce(async () => {
    if (deps.platform !== 'android') return [];
    const r = await deps.drainWidgetQueue(deps.buildDeps('android'));
    if (r.length) deps.afterRun();
    return r;
  });
  return { handleWidgetUrl, drainWidgetQueueNow };
}

module.exports = { coalesce, dedupeByKey, makeScheduler, makeWidgetHandlers };
