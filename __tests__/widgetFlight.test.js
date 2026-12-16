'use strict';
// How widget work runs (lib/widgetFlight, lib/widgetDeps): a link delivered twice is handled once, the Android queue
// drains one run at a time, the Desfazer re-plans the reminders (WG-42), and a kept note of that survives the app
// being closed.
const test = require('node:test');
const assert = require('node:assert/strict');
const { coalesce, dedupeByKey, makeWidgetHandlers } = require('../lib/widgetFlight');
const { makeUndoFollowUp, REPLAN_KEY } = require('../lib/widgetDeps');
const { parseWidgetUrl } = require('../lib/widgetLinks');

const tick = () => new Promise((r) => setImmediate(r));
const U = (name) => `dosetrace://widget/${name}?pid=p&day=2026-12-15&ti=0&slot=1&o=x&s=y`;

test('a conclude / undo link delivered twice (iOS launch URL + url event) runs once; a retry after a failure runs again', async () => {
  let runs = 0;
  let clock = 1000;
  const h = makeWidgetHandlers({
    parseWidgetUrl, platform: 'ios', now: () => clock, afterRun: () => {}, buildDeps: () => ({}), drainWidgetQueue: async () => [],
    handleWidgetAction: async () => { runs += 1; await tick(); return { result: 'done' }; },
  });
  const [a, b] = await Promise.all([h.handleWidgetUrl(U('conclude')), h.handleWidgetUrl(U('conclude'))]);
  assert.deepEqual([a, b], [{ result: 'done' }, { result: 'done' }]);
  assert.equal(runs, 1);
  assert.equal((await h.handleWidgetUrl(U('conclude'))).result, 'done');
  assert.equal(runs, 1, 'a late duplicate within a few seconds is the same tap');
  clock += 60000;
  await h.handleWidgetUrl(U('conclude'));
  assert.equal(runs, 2, 'a real second tap a minute later is handled (the dose row then says "already")');
  let n = 0;
  const flaky = makeWidgetHandlers({ parseWidgetUrl, platform: 'ios', now: () => 5, afterRun: () => {}, buildDeps: () => ({}), drainWidgetQueue: async () => [], handleWidgetAction: async () => { n += 1; if (n === 1) throw new Error('db locked'); return { result: 'done' }; } });
  await assert.rejects(flaky.handleWidgetUrl(U('undo')));
  assert.equal((await flaky.handleWidgetUrl(U('undo'))).result, 'done');
});

test('links that only open a screen are never merged: each tap opens it (the sheet nonce is new each time)', async () => {
  let runs = 0;
  const h = makeWidgetHandlers({ parseWidgetUrl, platform: 'ios', now: () => 1, afterRun: () => {}, buildDeps: () => ({}), drainWidgetQueue: async () => [], handleWidgetAction: async () => { runs += 1; return { result: 'open' }; } });
  await h.handleWidgetUrl('dosetrace://widget/glucose');
  await h.handleWidgetUrl('dosetrace://widget/glucose');
  assert.equal(runs, 2);
  assert.deepEqual(await h.handleWidgetUrl('dosetrace://confirm-email?x=1'), { result: 'ignored' });
});

test('the Android queue: the mount drain, the AppState drain and the headless task never overlap; a call during a run asks for one more', async () => {
  let active = 0; let maxActive = 0; let runs = 0;
  const h = makeWidgetHandlers({
    parseWidgetUrl, platform: 'android', now: () => 1, afterRun: () => {}, buildDeps: () => ({}), handleWidgetAction: async () => ({ result: 'open' }),
    drainWidgetQueue: async () => { active += 1; maxActive = Math.max(maxActive, active); runs += 1; await tick(); active -= 1; return [{ id: 'q', result: 'done' }]; },
  });
  await Promise.all([h.drainWidgetQueueNow(), h.drainWidgetQueueNow(), h.drainWidgetQueueNow()]);
  assert.equal(maxActive, 1);
  assert.equal(runs, 2, 'one run, plus one more for the calls that came while it ran (an item may have been added)');
  const ios = makeWidgetHandlers({ parseWidgetUrl, platform: 'ios', now: () => 1, afterRun: () => {}, buildDeps: () => ({}), handleWidgetAction: async () => ({}), drainWidgetQueue: async () => { throw new Error('never'); } });
  assert.deepEqual(await ios.drainWidgetQueueNow(), []);
});

test('coalesce and dedupeByKey: a failing run does not wedge them', async () => {
  let n = 0;
  const c = coalesce(async () => { n += 1; if (n === 1) throw new Error('x'); return n; });
  await assert.rejects(c());
  assert.equal(await c(), 2);
  const d = dedupeByKey(async (k) => k, { ttlMs: 10, now: () => 0 });
  assert.equal(await d('a'), 'a');
});

function followUp({ active }) {
  const m = new Map();
  const log = [];
  const storage = { getItem: async (k) => m.get(k) || null, setItem: async (k, v) => { m.set(k, v); }, removeItem: async (k) => { m.delete(k); } };
  let isActive = active;
  const f = makeUndoFollowUp({ storage, isActive: () => isActive, replan: async () => { log.push('replan'); }, notifyDataChanged: () => log.push('notify') });
  return { f, m, log, setActive: (v) => { isActive = v; } };
}

test('WG-42: a Desfazer with the app in front re-plans the reminders and syncs at once', async () => {
  const x = followUp({ active: true });
  await x.f.afterUndo();
  assert.deepEqual(x.log, ['notify', 'replan']);
  assert.equal(x.m.has(REPLAN_KEY), false);
});

test('WG-42: a Desfazer in the background keeps a note and re-plans the next time the app comes to the front, once', async () => {
  const x = followUp({ active: false });
  await x.f.afterUndo();
  assert.deepEqual(x.log, ['notify']);
  assert.equal(x.m.get(REPLAN_KEY), '1');
  x.setActive(true);
  assert.equal(await x.f.onActive(), true);
  assert.deepEqual(x.log, ['notify', 'replan']);
  assert.equal(x.m.has(REPLAN_KEY), false);
  assert.equal(await x.f.onActive(), false, 'nothing owed any more');
  assert.deepEqual(x.log, ['notify', 'replan']);
});

test('WG-42: a re-plan that fails in front keeps the note for the next time', async () => {
  const m = new Map();
  const storage = { getItem: async (k) => m.get(k) || null, setItem: async (k, v) => { m.set(k, v); }, removeItem: async (k) => { m.delete(k); } };
  const f = makeUndoFollowUp({ storage, isActive: () => true, replan: async () => { throw new Error('notifications busy'); }, notifyDataChanged: () => {} });
  await f.afterUndo();
  assert.equal(m.get(REPLAN_KEY), '1');
});

test('a link whose answer was a soft failure (nothing, blocked, refused) is not remembered: a quick retry runs again', async () => {
  const answers = ['nothing', 'blocked', 'refused', 'done'];
  let n = 0;
  const h = makeWidgetHandlers({
    parseWidgetUrl, platform: 'ios', now: () => 1, afterRun: () => {}, buildDeps: () => ({}), drainWidgetQueue: async () => [],
    handleWidgetAction: async () => ({ result: answers[n++] }),
  });
  const url = 'dosetrace://widget/conclude?pid=x&day=2026-12-15&ti=0&slot=1&o=o&s=s&g=0';
  assert.equal((await h.handleWidgetUrl(url)).result, 'nothing');
  assert.equal((await h.handleWidgetUrl(url)).result, 'blocked');
  assert.equal((await h.handleWidgetUrl(url)).result, 'refused');
  assert.equal((await h.handleWidgetUrl(url)).result, 'done');
  assert.equal((await h.handleWidgetUrl(url)).result, 'done', 'a real answer is still remembered');
  assert.equal(n, 4);
});

test('WG-21 cold start: an opening link (glucose, food, today...) whose guard is not ready yet is retried, never dropped on Today', async () => {
  let calls = 0;
  const h = makeWidgetHandlers({
    parseWidgetUrl: (u) => ({ name: 'glucose', params: {} }),
    handleWidgetAction: async () => { calls++; return calls < 3 ? { result: 'blocked' } : { result: 'open', target: { screen: 'Today' } }; },
    drainWidgetQueue: async () => [], buildDeps: () => ({}), platform: 'android', afterRun: () => {}, now: () => 1, sleep: async () => {},
  });
  const r = await h.handleWidgetUrl('dosetrace://widget/glucose');
  assert.equal(r.result, 'open');
  assert.equal(calls, 3);
});

test('WG-21: a link that stays blocked (signed out) gives up after a few tries', async () => {
  let calls = 0;
  const h = makeWidgetHandlers({
    parseWidgetUrl: () => ({ name: 'glucose', params: {} }),
    handleWidgetAction: async () => { calls++; return { result: 'blocked' }; },
    drainWidgetQueue: async () => [], buildDeps: () => ({}), platform: 'android', afterRun: () => {}, now: () => 1, sleep: async () => {},
  });
  const r = await h.handleWidgetUrl('dosetrace://widget/glucose');
  assert.equal(r.result, 'blocked');
  assert.ok(calls > 1 && calls <= 12);
});
