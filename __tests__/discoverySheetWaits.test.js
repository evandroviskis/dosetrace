'use strict';
// Invisible blocker after a takeover (iOS, feat/diario-insulina): the takeover notice ("Sua conta estava
// em outro aparelho") was pending while a feature-discovery sheet ("As unidades na seringa") opened on
// Protocolos. Two React Native Modals presented at once on iOS: only one presents, the other stays
// mounted and invisible and its touch layer swallowed the tab bar. The discovery sheet now waits while
// a root sheet / the takeover notice is pending or any other sheet is open.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const sp = require('../lib/sheetPresence');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('mayShowDiscovery: only when no root sheet is pending and no other sheet is open', () => {
  assert.equal(sp.mayShowDiscovery({ rootPending: false, otherSheetsOpen: false }), true);
  assert.equal(sp.mayShowDiscovery({ rootPending: true, otherSheetsOpen: false }), false);
  assert.equal(sp.mayShowDiscovery({ rootPending: false, otherSheetsOpen: true }), false);
  assert.equal(sp.mayShowDiscovery({ rootPending: true, otherSheetsOpen: true }), false);
  assert.equal(sp.mayShowDiscovery(), true);
});

test('root pending flag: set/clear notifies subscribers once per change and is readable', () => {
  let n = 0;
  const off = sp.onSheetsChange(() => { n++; });
  assert.equal(sp.rootSheetPending(), false);
  sp.setRootSheetPending(true);
  assert.equal(sp.rootSheetPending(), true);
  sp.setRootSheetPending(true);
  assert.equal(n, 1, 'no change, no notification');
  sp.setRootSheetPending(false);
  assert.equal(sp.rootSheetPending(), false);
  assert.equal(n, 2);
  off();
});

test('wiring: App publishes the pending root sheet / takeover notice; the explainer gate waits on it', () => {
  const a = src('App.js');
  assert.match(a, /setRootSheetPending\(/);
  assert.match(a, /rootSheetPendingNow\(/);
  const g = src('components/FeatureExplainerGate.js');
  assert.match(g, /mayShowDiscovery\(/);
  assert.match(g, /rootSheetPending\(\)/);
  assert.match(g, /onSheetsChange\(/);
  assert.match(g, /featureKey=\{blocked \? null : key\}/, 'a shown explainer is hidden (not stacked) while a root sheet is pending');
});

test('rootSheetPendingNow: a notice that is pending but not yet on Main still counts', () => {
  const { rootSheetPendingNow } = require('../lib/rootSheet');
  assert.equal(rootSheetPendingNow({}), false);
  assert.equal(rootSheetPendingNow({ rootSheet: {} }), true);
  assert.equal(rootSheetPendingNow({ accountSheet: {} }), true);
  assert.equal(rootSheetPendingNow({ noticePending: true }), true);
  assert.equal(rootSheetPendingNow({ deviceHeld: true }), true);
});
