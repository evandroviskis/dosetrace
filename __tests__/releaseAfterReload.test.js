'use strict';
// Review fix 1 (be36d919): the device slot is released only AFTER the device state was re-read, so the render that
// follows never shows the old notice / screen 4 again (it asked for the turn, appeared and closed at once).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { releaseAfterReload } = require('../lib/rootSheet');

test('setHeld(false) never runs before setDevice with the new state', async () => {
  const log = [];
  let resolve;
  const read = () => new Promise((r) => { resolve = r; });
  releaseAfterReload({ read, setDevice: (d) => log.push('device:' + d), setHeld: (v) => log.push('held:' + v) });
  assert.deepEqual(log, [], 'nothing while the read is in flight');
  resolve('new');
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(log, ['device:new', 'held:false']);
});

test('a failed read still releases the slot', async () => {
  const log = [];
  releaseAfterReload({ read: () => Promise.reject(new Error('x')), setDevice: () => log.push('device'), setHeld: (v) => log.push('held:' + v) });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(log, ['held:false']);
});

test('source: App.js never releases before reloading again', () => {
  const a = fs.readFileSync(path.join(__dirname, '..', 'App.js'), 'utf8');
  assert.doesNotMatch(a, /setDeviceHeld\(false\);\s*reloadDevice\(\)/);
});
