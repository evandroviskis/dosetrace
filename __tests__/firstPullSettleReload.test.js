'use strict';
// Review fix 1b (feat/diario-insulina): a sync_error / import_error (or the foreground cap) raises the gate's
// settle epoch but neither screen reloads its list on those events, so listedEpoch < settleEpoch kept the
// skeleton for a new/empty account whose first sync failed. The screens now reload once whenever the settle
// epoch rises above the epoch of their last list read.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { read } = require('./helpers/extractFn');

function loadEsm(file) {
  const src = read(file).replace(/^export\s+/gm, '');
  const names = [...src.matchAll(/^(?:async\s+)?function\s+(\w+)|^const\s+(\w+)\s*=/gm)].map((m) => m[1] || m[2]);
  // eslint-disable-next-line no-new-func
  return new Function(`${src}\nreturn { ${names.join(', ')} };`)();
}
const lib = loadEsm('lib/stillGoingGate.js');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('needsSettleReload: only when the epoch rose above the last read and was not already asked for', () => {
  assert.equal(lib.needsSettleReload({ settleEpoch: 1, listedEpoch: -1, requestedEpoch: 0 }), true);
  assert.equal(lib.needsSettleReload({ settleEpoch: 1, listedEpoch: 0, requestedEpoch: 0 }), true);
  assert.equal(lib.needsSettleReload({ settleEpoch: 1, listedEpoch: 1, requestedEpoch: 0 }), false, 'the read already began after the settle');
  assert.equal(lib.needsSettleReload({ settleEpoch: 1, listedEpoch: 0, requestedEpoch: 1 }), false, 'once per epoch');
  assert.equal(lib.needsSettleReload({ settleEpoch: 0, listedEpoch: -1, requestedEpoch: 0 }), false, 'nothing settled yet');
  assert.equal(lib.needsSettleReload({ settleEpoch: 2, listedEpoch: 1, requestedEpoch: 1 }), true, 'a new epoch asks again');
});

test('wiring: the hook reloads on a settle rise; Today and Protocols pass their epoch and reload', () => {
  const h = src('lib/useFirstPullSettled.js');
  assert.match(h, /needsSettleReload\(/);
  assert.match(h, /firstSyncGate\.settleEpoch\(\)/);
  assert.match(src('screens/TodayScreen.js'), /useFirstPullSettled\(\{ listedEpoch, reload: \(\) => fetchProtocols\(\) \}\)/);
  assert.match(src('screens/ProtocolsScreen.js'), /useFirstPullSettled\(\{ listedEpoch, reload: \(\) => fetchProtocols\(\) \}\)/);
});
