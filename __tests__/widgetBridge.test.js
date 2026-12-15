'use strict';
// widgetMayShow, the wipe points and the refresh-vs-clear race (plan R3, R4, WG-26, WG-27).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { widgetMayShowFrom, bumpWidgetGeneration } = require('../lib/widgetGuard');
const { refreshWidget, clearWidgetData, getSecret, readState } = require('../lib/widgetBridge');
const { ACCOUNT_KEYS } = require('../lib/accountKeys');
const { tFor } = require('./helpers/translations');
const { registerWipe, runRegisteredWipe, afterAccountGone } = require('../lib/signedOut');
const { discardPreviousAccount } = require('../lib/accountGuard');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const U = { id: 'u1' };
test('widgetMayShow: only a signed-in, unreplaced account with its own data and no wipe pending', () => {
  assert.equal(widgetMayShowFrom({ user: U }), true);
  assert.equal(widgetMayShowFrom({ user: U, localOwner: 'u1' }), true);
  assert.equal(widgetMayShowFrom({ user: null }), false, 'signed out');
  assert.equal(widgetMayShowFrom({ user: U, localOwner: 'u2' }), false, 'another account\'s data on the phone (DV-242)');
  assert.equal(widgetMayShowFrom({ user: U, ownerUnread: true }), false, 'an unread owner is never "mine"');
  assert.equal(widgetMayShowFrom({ user: U, verdict: { kind: 'replaced', userId: 'u1' } }), false, 'this phone lost the account (WG-27)');
  assert.equal(widgetMayShowFrom({ user: U, verdict: { kind: 'replaced', userId: 'u2' } }), true);
  assert.equal(widgetMayShowFrom({ user: U, wipePending: 'deleted:u1' }), false, 'a wipe in progress');
});

function mkStorage() {
  const m = new Map();
  return { m, getItem: async (k) => (m.has(k) ? m.get(k) : null), setItem: async (k, v) => { m.set(k, v); }, multiRemove: async (ks) => { ks.forEach((k) => m.delete(k)); } };
}
const baseDeps = (over = {}) => {
  const writes = [];
  const storage = mkStorage();
  const t = tFor('pt');
  return {
    writes, storage,
    native: { writeSnapshot: (j) => writes.push(JSON.parse(j)), clear: () => writes.push('CLEAR') },
    now: () => new Date(2026, 11, 15, 14, 0).getTime(),
    mayShow: async () => true,
    readBase: async () => ({ tz: 'UTC', theme: 'system', language: 'pt', t, widgetKind: 'next', showName: false, timeFormat: '24h' }),
    read: async () => ({ ownerId: 'u1', protocols: [], logs: [], vials: [], premium: false }),
    ...over,
  };
};

test('refresh writes a snapshot with a per-account secret and an owner tag, never the account id', async () => {
  const d = baseDeps();
  assert.equal(await refreshWidget(d), 'written');
  const s = d.writes[0];
  assert.ok(s.secret && s.secret.length === 32);
  assert.equal(s.secret, await getSecret(d.storage));
  assert.equal(JSON.stringify(s).includes('u1"'), false);
});

test('not allowed to show: the neutral snapshot goes out, with no entries', async () => {
  const d = baseDeps({ mayShow: async () => false });
  assert.equal(await refreshWidget(d), 'neutral');
  assert.deepEqual(d.writes[0].entries, []);
});

test('a clear that lands while a refresh is reading wins: the refresh writes nothing (R4)', async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const d = baseDeps({ read: async () => { await gate; return { ownerId: 'u1', protocols: [], logs: [], vials: [], premium: false }; } });
  const p = refreshWidget(d);
  await new Promise((r) => setImmediate(r));
  await clearWidgetData({ native: d.native, storage: d.storage });
  release();
  assert.equal(await p, 'stale');
  assert.deepEqual(d.writes, ['CLEAR']);
});

test('clearWidgetData clears the native snapshot and removes the secret and the undo state', async () => {
  const d = baseDeps();
  await refreshWidget(d);
  assert.ok(d.storage.m.size >= 1);
  await clearWidgetData({ native: d.native, storage: d.storage });
  assert.equal(d.storage.m.size, 0);
  assert.equal(d.writes[d.writes.length - 1], 'CLEAR');
  assert.deepEqual((await readState(d.storage)).undo, null);
});

test('the widget keys belong to the account: they are in ACCOUNT_KEYS (cleared on sign-out and account switch)', () => {
  assert.ok(ACCOUNT_KEYS.includes('dosetrace_widget_secret'));
  assert.ok(ACCOUNT_KEYS.includes('dosetrace_widget_state'));
});

test('every wipe point clears the widget: signed-out steps, cancelled branch, account guard, device flow', async () => {
  let n = 0;
  registerWipe(() => ({ stopSyncEngine() {}, clearWidgetData: () => { n += 1; } }));
  runRegisteredWipe();
  assert.equal(n, 1, 'signedOut runWipeSteps');
  let g = 0;
  await discardPreviousAccount({ clearWidgetData: async () => { g += 1; } });
  assert.equal(g, 1, 'accountGuard discardPreviousAccount');
  let c = 0;
  const r = await afterAccountGone({ stopSyncEngine() {}, getLocalOwner: () => null, cancelAllNotifications: async () => {}, dismissAllNotifications: async () => {}, clearWidgetData: async () => { c += 1; }, signOutLocally: async () => {} }, { kind: 'revoked', hasSession: true });
  assert.equal(r, 'cancelled');
  assert.equal(c, 1, 'afterAccountGone cancelled branch');
  assert.match(read('lib/deviceRuntime.js'), /cancelReminders: async \(\) => \{[\s\S]*?clearWidgetData/);
  assert.match(read('App.js'), /clearWidgetData/);
});
