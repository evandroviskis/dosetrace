'use strict';
// Review fix (feat/diario-insulina): Protocols reloaded only on tab focus. After a takeover or fresh
// sign-in, while the person sat on Protocols, import_complete settled the gate but the list stayed
// empty (the empty card) until they left and came back. Protocols now listens to the same sync
// events as Today and reloads.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('Protocols reloads its list on import_complete, sync_complete, data_changed and protocol pull_table', () => {
  const p = src('screens/ProtocolsScreen.js');
  assert.match(p, /addSyncListener/);
  const m = p.match(/addSyncListener\(\(e\) => \{[\s\S]*?\n {4}\}\);/);
  assert.ok(m, 'a sync listener effect exists');
  for (const ev of ['import_complete', 'sync_complete', 'data_changed', 'pull_table']) assert.ok(m[0].includes(ev), ev);
  assert.match(m[0], /fetchProtocols\(\)/);
  assert.match(p, /return unsub;|return addSyncListener/);
});
