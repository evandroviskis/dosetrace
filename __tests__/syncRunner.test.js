'use strict';
// Gate B F2 (MEDIUM): forceSync returned at once when a sync was already running, so a sign-out
// checked "not backed up" while the push was still under way (a false "Connect to the internet
// first" online), and "Sign out anyway" could wipe rows mid-push. lib/syncRunner: forceSync waits
// for the running pass and then runs one fresh pass; waitIdle lets the SIGNED_OUT wipe wait for any
// running sync before deleting.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSyncRunner } = require('../lib/syncRunner');

const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));

test('forceSync waits for the running pass, then runs a fresh one', async () => {
  const order = [];
  let n = 0;
  const runner = createSyncRunner(async () => { const k = ++n; order.push(`start${k}`); await tick(20); order.push(`end${k}`); });
  runner.run(); // a background sync is running
  await tick(2);
  await runner.forceSync();
  assert.deepEqual(order, ['start1', 'end1', 'start2', 'end2']);
});

test('a second background request while running shares the running pass (no overlap)', async () => {
  let running = 0, max = 0, n = 0;
  const runner = createSyncRunner(async () => { n++; running++; max = Math.max(max, running); await tick(10); running--; });
  const a = runner.run(); const b = runner.run();
  await Promise.all([a, b]);
  assert.equal(n, 1);
  assert.equal(max, 1);
});

test('waitIdle resolves only after the running pass (the wipe waits for the push)', async () => {
  const events = [];
  const runner = createSyncRunner(async () => { await tick(15); events.push('pushed'); });
  runner.run();
  await runner.waitIdle();
  events.push('wipe');
  assert.deepEqual(events, ['pushed', 'wipe']);
  await runner.waitIdle(); // idle → returns at once
});

test('a failing pass does not leave the runner stuck', async () => {
  let n = 0;
  const runner = createSyncRunner(async () => { n++; if (n === 1) throw new Error('net'); });
  await runner.run().catch(() => {});
  await runner.forceSync();
  assert.equal(n, 2);
  assert.equal(runner.isRunning(), false);
});

test('lib/sync uses the runner and the SIGNED_OUT wipe waits for it', () => {
  const fs = require('node:fs'); const path = require('node:path');
  const sync = fs.readFileSync(path.join(__dirname, '../lib/sync.js'), 'utf8');
  assert.match(sync, /createSyncRunner\(/);
  assert.match(sync, /export function waitForSyncIdle\(\)/);
  const app = fs.readFileSync(path.join(__dirname, '../App.js'), 'utf8');
  assert.match(app, /\n\s+waitForSyncIdle,\n/); // handed to lib/signedOut
  assert.match(fs.readFileSync(path.join(__dirname, '../lib/signedOut.js'), 'utf8'), /await d\.waitForSyncIdle\(\)/); // behaviour: signedOutHandler.test.js
});

// Deterministic (no timers racing the machine's load): every wait is a gate the test opens, and "the pass has
// started" / "the import is running" are observed in the log, never guessed with a sleep.
const gate = () => { let open; const p = new Promise((r) => { open = r; }); return { p, open }; };
const later = () => new Promise((r) => setImmediate(r));
test('an exclusive job (the full import) never overlaps a pass, and waitIdle waits for it', async () => {
  const log = [];
  const firstPass = gate(); const importGate = gate();
  let passes = 0;
  const runner = createSyncRunner(async () => { log.push('pass'); if (++passes === 1) await firstPass.p; });
  runner.run();
  const imp = runner.runExclusive(async () => { log.push('import-start'); await importGate.p; log.push('import-end'); });
  await later(); // the first pass has started and is held open
  const late = runner.run(); // asked while the pass still runs: one follow-up pass first (2026-11-27)
  firstPass.open();
  while (!log.includes('import-start')) await later(); // the import is running now
  const shared = runner.run(); // requested during the import: shares it
  const idle = runner.waitIdle().then(() => log.slice());
  importGate.open();
  await imp; await shared; await late;
  assert.deepEqual(log, ['pass', 'pass', 'import-start', 'import-end']);
  assert.deepEqual(await idle, ['pass', 'pass', 'import-start', 'import-end'], 'waitIdle returned only after the import');
});

// A-93 (senior review 2026-10-04, reproduced: max concurrency 2): forceSync awaited the running
// pass once and then started, so an exclusive job queued on that same pass (the first full import,
// the sign-out wipe's second pass) ran alongside it, and each one's finally cleared the other's
// `running`, so waitIdle returned while a job was still going.
test('forceSync never overlaps an exclusive job queued on the same pass, and waitIdle waits for both', async () => {
  let live = 0, max = 0;
  const work = async () => { live++; max = Math.max(max, live); await tick(15); live--; };
  const runner = createSyncRunner(work);
  runner.run();
  await tick(2);
  const ex = runner.runExclusive(work);
  const fs = runner.forceSync();
  await tick(1);
  const idle = runner.waitIdle().then(() => live);
  await Promise.all([ex, fs]);
  assert.equal(max, 1, 'never two at once');
  assert.equal(await idle, 0, 'waitIdle resolves only when nothing runs');
});

// Council 2 senior review #5: a job that throws synchronously left `running` stuck on a rejected
// promise (the finally read the job's promise before it existed), so forceSync / runExclusive
// would loop forever. The runner must stay usable.
test('a job that throws synchronously never leaves the runner stuck', async () => {
  const runner = createSyncRunner(async () => {});
  await runner.runExclusive(() => { throw new Error('sync throw'); }).catch(() => {});
  assert.equal(runner.isRunning(), false);
  await Promise.race([runner.forceSync(), new Promise((_, rej) => setTimeout(() => rej(new Error('stuck')), 200))]);
});

// How-to recording 2026-11-27 (iPhone, +qa): Mark complete on "Pending from yesterday", then Undo
// about 2 s later. The take's pass was already pushing when the Undo asked for a sync; that request
// shared the running pass, which had read its pending rows before the Undo, so the deletion stayed
// on the phone (sync_status 'deleted') and the server kept the Taken row until some later sync.
// A request that arrives once a pass has started runs ONE more pass right after it (several such
// requests share that one); a request made before the pass begins still shares it.
test('a request while a pass is under way runs one more pass after it (the Undo reaches the server)', async () => {
  const order = [];
  let n = 0;
  const runner = createSyncRunner(async () => { const k = ++n; order.push(`start${k}`); await tick(15); order.push(`end${k}`); });
  runner.run();        // the take's pass
  await tick(3);       // it is pushing
  const a = runner.run(); // the Undo asks for a sync
  const b = runner.run(); // another change meanwhile: shares the same follow-up
  await Promise.all([a, b]);
  assert.deepEqual(order, ['start1', 'end1', 'start2', 'end2']);
  assert.equal(runner.isRunning(), false);
});

test('the follow-up pass keeps the runner busy until it ends (no gap for waitIdle / forceSync)', async () => {
  let live = 0, max = 0, n = 0;
  const runner = createSyncRunner(async () => { n++; live++; max = Math.max(max, live); await tick(10); live--; });
  runner.run();
  await tick(2);
  runner.run(); // follow-up asked
  await runner.waitIdle();
  assert.equal(n, 2, 'waitIdle returned only after the follow-up');
  runner.run(); await tick(2); runner.run();
  await runner.forceSync();
  assert.equal(max, 1, 'never two passes at once');
});

test('a pass that throws still runs the follow-up asked during it, and the runner ends idle', async () => {
  let n = 0;
  const runner = createSyncRunner(async () => { n++; await tick(5); if (n === 1) throw new Error('net'); });
  const first = runner.run().catch(() => 'failed');
  await tick(2);
  const follow = runner.run();
  assert.equal(await first, 'failed');
  await follow;
  assert.equal(n, 2);
  assert.equal(runner.isRunning(), false);
});
