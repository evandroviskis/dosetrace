'use strict';
// DM-27 + CLAUDE.md "NEVER lose user-entered data": sheet drafts survive an app the OS killed. The storage is a fake (the app binds
// AsyncStorage in lib/persistedDraftsStore); a "kill" is configure() again on the same storage with the in-memory drafts gone.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { clearAllDrafts, clearDraft, getDraft } = require('../lib/draftStore');
const { createSheetDraft } = require('../lib/sheetDraft');
const pd = require('../lib/persistedDrafts');

const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
function fakeStorage(opts = {}) {
  const m = new Map();
  return {
    m,
    getItem: async (k) => { if (opts.failRead) throw new Error('read'); return m.has(k) ? m.get(k) : null; },
    setItem: async (k, v) => { if (opts.failWrite) throw new Error('write'); m.set(k, v); },
    removeItem: async (k) => { if (opts.failWrite) throw new Error('write'); m.delete(k); },
  };
}
let clock = 1_000_000_000_000;
let user = 'user-a';
function boot(storage) { pd.configure({ storage, getUserId: () => user, now: () => clock }); }
// the app was killed: nothing in memory, the phone's storage stays
function kill(storage, keys) { for (const k of keys) clearDraft(k); boot(storage); }

const SHEETS = {
  'measurements:sheet': { rowKey: null, f: { kind: 'glucose', glucose: '154', unit: 'mgdl', sys: '', dia: '', pulse: '', name: '', value: '', otherUnit: '', note: 'depois do almoco' }, protocolId: null, whenMs: null, active: 'g' },
  'insulinDiary:dose': { on: { 7: true }, units: { 7: '12' }, glucose: '180', meal: null, note: '', active: 7, whenMs: null, sites: {} },
  'insulinDiary:edit': { rowKey: 'k1', draft: { glucose: '99' }, active: 'g', initial: { glucose: '' } },
  doseEdit: { logId: 'l1', mode: 'edit', at: 1_700_000_000_000, text: '42' },
  'vial:new': { month: 3, day: '9', expMonth: 5, expYear: 2027 },
  'vial:edit': { month: 2, day: '4', validDays: '28', dosesUsed: '3', expMonth: null, expYear: null, capacity: null },
  'meals:sheet': { plan: 'custom', custom: [{ kind: 'breakfast', at: 480 }], editing: null },
  'copper:ghk': { text: '1,5' },
  'dtSheet:input': { title: 'Peso', text: '81,2' },
};

for (const [key, state] of Object.entries(SHEETS)) {
  test(`cold start restores ${key} exactly`, async () => {
    clearAllDrafts(); const st = fakeStorage(); boot(st);
    const d = createSheetDraft(key); d.sync(true); d.keep(state, true);
    await pd.settled();
    kill(st, Object.keys(SHEETS));
    await pd.hydrate('user-a');
    assert.deepEqual(createSheetDraft(key).takeCold(), state);
    assert.equal(createSheetDraft(key).takeCold(), null, 'handed out once');
    clearAllDrafts();
  });
}

test('a blank state, Salvar / explicit close (open -> closed) and clear() remove the phone copy', async () => {
  for (const how of ['blank', 'close', 'clear']) {
    clearAllDrafts(); const st = fakeStorage(); boot(st);
    const d = createSheetDraft('measurements:sheet'); d.sync(true);
    d.keep(SHEETS['measurements:sheet'], true); await pd.settled();
    assert.ok(st.m.has(pd.STORAGE_KEY), how);
    if (how === 'blank') d.keep(SHEETS['measurements:sheet'], false);
    if (how === 'close') d.sync(false);
    if (how === 'clear') d.clear();
    await pd.settled();
    kill(st, ['measurements:sheet']); await pd.hydrate('user-a');
    assert.equal(createSheetDraft('measurements:sheet').takeCold(), null, how);
    assert.equal(st.m.has(pd.STORAGE_KEY), false, how);
  }
});

test('only the closed sheet is cleared; another sheet typed stays', async () => {
  clearAllDrafts(); const st = fakeStorage(); boot(st);
  const a = createSheetDraft('measurements:sheet'); const b = createSheetDraft('insulinDiary:dose');
  a.sync(true); b.sync(true); a.keep(SHEETS['measurements:sheet'], true); b.keep(SHEETS['insulinDiary:dose'], true);
  a.sync(false); await pd.settled();
  kill(st, Object.keys(SHEETS)); await pd.hydrate('user-a');
  assert.equal(createSheetDraft('measurements:sheet').takeCold(), null);
  assert.deepEqual(createSheetDraft('insulinDiary:dose').takeCold(), SHEETS['insulinDiary:dose']);
  clearAllDrafts();
});

test('a real sign-out (clearAllDrafts, the wipe) removes everything on the phone', async () => {
  clearAllDrafts(); const st = fakeStorage(); boot(st);
  const d = createSheetDraft('doseEdit'); d.sync(true); d.keep(SHEETS.doseEdit, true); await pd.settled();
  assert.ok(st.m.has(pd.STORAGE_KEY));
  clearAllDrafts(); await pd.settled();
  assert.equal(st.m.has(pd.STORAGE_KEY), false);
  assert.equal(getDraft('doseEdit'), undefined);
  kill(st, []); await pd.hydrate('user-a');
  assert.equal(createSheetDraft('doseEdit').takeCold(), null);
});

test('a token refresh / re-auth of the same user (hydrate again, no wipe) keeps the phone copy', async () => {
  clearAllDrafts(); const st = fakeStorage(); boot(st);
  const d = createSheetDraft('meals:sheet'); d.sync(true); d.keep(SHEETS['meals:sheet'], true); await pd.settled();
  kill(st, Object.keys(SHEETS)); await pd.hydrate('user-a');
  await pd.hydrate('user-a'); await pd.hydrate('user-a');
  assert.ok(st.m.has(pd.STORAGE_KEY), 'still on the phone');
  assert.deepEqual(createSheetDraft('meals:sheet').takeCold(), SHEETS['meals:sheet']);
  assert.ok(st.m.has(pd.STORAGE_KEY), 'taking it does not remove it: only Salvar / close does');
  clearAllDrafts();
});

test('another user never sees the draft, and it is removed from the phone', async () => {
  clearAllDrafts(); const st = fakeStorage(); boot(st);
  const d = createSheetDraft('measurements:sheet'); d.sync(true); d.keep(SHEETS['measurements:sheet'], true); await pd.settled();
  kill(st, Object.keys(SHEETS)); user = 'user-b';
  await pd.hydrate('user-b'); await pd.settled();
  assert.equal(createSheetDraft('measurements:sheet').takeCold(), null);
  assert.equal(st.m.has(pd.STORAGE_KEY), false);
  // and what B types is written for B only
  const b = createSheetDraft('copper:ghk'); b.sync(true); b.keep(SHEETS['copper:ghk'], true); await pd.settled();
  assert.equal(JSON.parse(st.m.get(pd.STORAGE_KEY)).userId, 'user-b');
  kill(st, Object.keys(SHEETS)); user = 'user-a'; await pd.hydrate('user-a');
  assert.equal(createSheetDraft('copper:ghk').takeCold(), null);
  user = 'user-a'; clearAllDrafts();
});

test('nothing is written without a signed-in user', async () => {
  clearAllDrafts(); const st = fakeStorage(); user = null; boot(st);
  const d = createSheetDraft('copper:ghk'); d.sync(true); d.keep(SHEETS['copper:ghk'], true); await pd.settled();
  assert.equal(st.m.size, 0);
  user = 'user-a'; clearAllDrafts();
});

test('a draft older than 24 h is dropped silently; one of 23 h comes back', async () => {
  clearAllDrafts(); const st = fakeStorage(); boot(st);
  const a = createSheetDraft('copper:ghk'); a.sync(true); a.keep(SHEETS['copper:ghk'], true); await pd.settled();
  clock += 23 * 3600 * 1000;
  kill(st, Object.keys(SHEETS)); await pd.hydrate('user-a');
  assert.deepEqual(createSheetDraft('copper:ghk').takeCold(), SHEETS['copper:ghk']);
  clearAllDrafts();
  boot(st); const b = createSheetDraft('copper:ghk'); b.sync(true); b.keep(SHEETS['copper:ghk'], true); await pd.settled();
  clock += 24 * 3600 * 1000 + 1000;
  kill(st, Object.keys(SHEETS)); await pd.hydrate('user-a'); await pd.settled();
  assert.equal(createSheetDraft('copper:ghk').takeCold(), null);
  assert.equal(st.m.has(pd.STORAGE_KEY), false, 'the stale record is cleaned up');
  clearAllDrafts();
});

test('storage errors never throw and the in-memory draft still works', async () => {
  clearAllDrafts(); const st = fakeStorage({ failRead: true, failWrite: true }); boot(st);
  const d = createSheetDraft('doseEdit');
  assert.doesNotThrow(() => { d.sync(true); d.keep(SHEETS.doseEdit, true); });
  await pd.settled();
  assert.deepEqual(createSheetDraft('doseEdit').take(), SHEETS.doseEdit, 'memory path unchanged');
  await assert.doesNotReject(() => pd.hydrate('user-a'));
  assert.equal(d.takeCold(), null);
  assert.doesNotThrow(() => { d.sync(false); d.clear(); pd.clearAll(); });
  clearAllDrafts();
  st.m.set(pd.STORAGE_KEY, '{not json'); boot(fakeStorage()); await assert.doesNotReject(() => pd.hydrate('user-a'));
});

test('unconfigured (plain unit tests, headless start) is a no-op', () => {
  pd.configure(null);
  const d = createSheetDraft('copper:ghk');
  assert.doesNotThrow(() => { d.keep({ text: '1' }, true); d.clear(); });
  assert.equal(d.takeCold(), null);
});

test('the create-insulin window is not kept on the phone (every opening starts empty)', async () => {
  clearAllDrafts(); const st = fakeStorage(); boot(st);
  const d = createSheetDraft('insulinCreate'); d.sync(true); d.keep({ step: 'pick' }, true); await pd.settled();
  assert.equal(st.m.size, 0);
  clearAllDrafts();
});

test('source pins: every kept sheet takes the phone copy where it opens; App reads it outside the auth callback', () => {
  const sheets = {
    'screens/components/MeasurementSheet.js': 'kept.takeCold()', 'screens/components/InsulinSheets.js': 'doseDraft.takeCold()',
    'screens/components/DoseEditSheet.js': 'kept.takeCold()', 'screens/components/NewVialPrompt.js': 'kept.takeCold()',
    'screens/components/CopperSheets.js': 'kept.takeCold()', 'screens/components/MealTimesSheet.js': 'kept.takeCold()',
    'screens/components/ProtocolParts.js': 'kept.takeCold()',
  };
  for (const [f, pin] of Object.entries(sheets)) assert.ok(read(f).includes(pin), f);
  assert.ok(read('screens/components/InsulinSheets.js').includes('editKept.takeCold()'));
  const app = read('App.js');
  assert.ok(app.includes("from './lib/persistedDraftsStore'") && app.includes('hydrateSheetDrafts(draftUserId)'));
  const cb = app.slice(app.indexOf('onAuthStateChange((_event, session) => {'), app.indexOf("if (_event === 'SIGNED_IN'"));
  assert.ok(!/hydrateSheetDrafts|persistedDrafts/.test(cb), 'nothing of the drafts inside onAuthStateChange');
  assert.ok(read('lib/persistedDraftsStore.js').includes('AsyncStorage'));
});
