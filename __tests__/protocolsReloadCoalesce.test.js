'use strict';
// Review fix (feat/diario-insulina): one sync pass sends up to 4 reload events (3 pull_table + sync_complete);
// Protocols must reload once, ~250 ms after the burst, and drop a pending reload on unmount.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { coalesceReload } = require('../lib/coalesceReload');

test('a burst of events triggers one reload after the wait', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let n = 0;
  const c = coalesceReload(() => { n += 1; }, 250);
  c.trigger(); c.trigger(); t.mock.timers.tick(100); c.trigger(); c.trigger();
  assert.equal(n, 0);
  t.mock.timers.tick(249);
  assert.equal(n, 0);
  t.mock.timers.tick(1);
  assert.equal(n, 1);
  c.trigger(); t.mock.timers.tick(250);
  assert.equal(n, 2);
});

test('cancel (unmount) drops a pending reload', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let n = 0;
  const c = coalesceReload(() => { n += 1; }, 250);
  c.trigger(); c.cancel(); t.mock.timers.tick(1000);
  assert.equal(n, 0);
});

test('ProtocolsScreen routes its sync events through the coalescer and cancels on unmount', () => {
  const p = fs.readFileSync(path.join(__dirname, '..', 'screens/ProtocolsScreen.js'), 'utf8');
  const m = p.match(/coalesceReload\([\s\S]*?\n {2}\}, \[\]\);/);
  assert.ok(m, 'coalesced listener effect');
  assert.match(m[0], /reload\.trigger\(\)/);
  assert.doesNotMatch(m[0], /^\s*fetchProtocols\(\);/m);
  assert.match(m[0], /reload\.cancel\(\)/);
});
