'use strict';
// Review fix 3 (feat/diario-insulina): FeatureExplainerGate recorded the explainer as shown (saveShown) before it
// was visible; blocked by a sheet that opened during its awaits, then left, it was lost for good. It re-checks
// mayShowDiscovery after the awaits and records only when it really shows.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const g = fs.readFileSync(path.join(__dirname, '..', 'components/FeatureExplainerGate.js'), 'utf8');

test('explainer gate: mayShowDiscovery is checked again after the awaits, before setKey and saveShown', () => {
  const run = g.slice(g.indexOf('const run = async'), g.indexOf('const arm ='));
  const afterState = run.slice(run.indexOf('loadExplainerState'));
  assert.match(afterState, /mayShowDiscovery\(/, 'a second check after the awaits');
  assert.ok(afterState.indexOf('mayShowDiscovery(') < afterState.indexOf('setKey(k)'));
  assert.ok(afterState.indexOf('mayShowDiscovery(') < afterState.indexOf('saveShown('));
  assert.ok(afterState.indexOf('setKey(k)') < afterState.indexOf('saveShown('), 'saved only after it is on screen (no await between the check and setKey)');
});
