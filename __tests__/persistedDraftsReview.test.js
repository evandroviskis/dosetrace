'use strict';
// DM-27 senior review (2026-12-18): the sheets' cold restore must be for the SAME row, at the SAME time, in the same shape and unit,
// must never delete another row's draft, must wait for the phone's read, and every other typed draft of the app (protocol note,
// weigh-in, dose-log site, food chat, create-insulin window) must survive an OS kill too. The sheets are React Native files, so the
// restore rules live in lib/coldRestore (pure) and sheetDraft / persistedDrafts carry the rest; source pins check the wiring.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const ds = require('../lib/draftStore');
const { clearAllDrafts, clearDraft, getDraft, setDraft } = ds;
const { createSheetDraft } = require('../lib/sheetDraft');
const pd = require('../lib/persistedDrafts');
const cr = require('../lib/coldRestore');

const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
function fakeStorage() {
  const m = new Map();
  const gate = { hold: null };
  return {
    m, gate,
    getItem: async (k) => { if (gate.hold) await gate.hold; return m.has(k) ? m.get(k) : null; },
    setItem: async (k, v) => { m.set(k, v); },
    removeItem: async (k) => { m.delete(k); },
  };
}
let clock = 1_800_000_000_000;
let user = 'user-a';
const boot = (storage) => pd.configure({ storage, getUserId: () => user, now: () => clock });
// the process dies: memory is gone, the phone's storage stays (the write-through is unbound while the memory is emptied)
const kill = (storage, keys = []) => { ds.setPersistence(null); for (const k of keys) clearDraft(k); pd.bindDraftStore(); boot(storage); };
const SHEET_KEYS = ['vial:edit', 'vial:new', 'copper:ghk', 'measurements:sheet', 'insulinDiary:dose', 'insulinDiary:edit', 'doseEdit', 'meals:sheet', 'dtSheet:input', 'insulinCreate'];
const fresh = () => { user = 'user-a'; clearAllDrafts(); };

// ── 1. wrong protocol ──
test('finding 1: the Edit vial draft of protocol 7 never comes back on protocol 8, and 7 still gets it afterwards', async () => {
  fresh(); const st = fakeStorage(); boot(st);
  const state7 = { protocolId: 7, vialId: 'v1', month: 2, day: '4', validDays: '28', dosesUsed: '3', expMonth: null, expYear: null, capacity: null };
  const d = createSheetDraft('vial:edit'); d.sync(true);
  d.keep(state7, true, { id: cr.vialEditId(7, 'v1'), v: cr.V.vialEdit }); d.sync(false); // typed, then the app is killed with the window open: no sync(false)
  d.sync(true); d.keep(state7, true, { id: cr.vialEditId(7, 'v1'), v: cr.V.vialEdit }); await pd.settled();
  kill(st, SHEET_KEYS); await pd.hydrate('user-a');
  // the window opens on protocol 8 first (a notification tap): empty, and nothing of protocol 7's is lost
  const y = createSheetDraft('vial:edit'); y.sync(true);
  const base8 = { month: null, day: '', validDays: '', dosesUsed: '0', expMonth: null, expYear: null, capacity: null };
  const hit8 = y.takeCold({ id: cr.vialEditId(8, 'v9'), v: cr.V.vialEdit, match: cr.vialEditMatch(8, 'v9') });
  assert.equal(hit8, null);
  y.keep({ protocolId: 8, vialId: 'v9', ...base8 }, false, { id: cr.vialEditId(8, 'v9'), v: cr.V.vialEdit }); // the keep effect of the open (nothing typed)
  y.sync(false); await pd.settled();
  const x = createSheetDraft('vial:edit'); x.sync(true);
  const hit7 = x.takeCold({ id: cr.vialEditId(7, 'v1'), v: cr.V.vialEdit, match: cr.vialEditMatch(7, 'v1') });
  assert.deepEqual(restoreOk(cr.restoreVialEdit(hit7, { protocolId: 7, vialId: 'v1', base: base8 })).day, '4');
  fresh();
});
const restoreOk = (r) => { assert.ok(r, 'a restore'); return r; };

test('finding 1: identity mismatch in every resolver (vial new / edit, GHK-Cu, measurement row, insulin edit row, dose edit log, DTSheet title)', () => {
  const at = clock;
  assert.equal(cr.restoreVialNew({ state: { protocolId: 7, mode: 'new', month: 1, day: '3' }, at }, { protocolId: 8, mode: 'new', base: {} }), null);
  assert.equal(cr.restoreVialNew({ state: { protocolId: 7, mode: 'new', month: 1, day: '3' }, at }, { protocolId: 7, mode: 'rtu', base: {} }), null);
  assert.equal(cr.restoreVialEdit({ state: { protocolId: 7, vialId: 'a', day: '3' }, at }, { protocolId: 7, vialId: 'b', base: {} }), null);
  assert.equal(cr.restoreGhk({ state: { protocolId: 7, text: '1' }, at }, { protocolId: 8 }), null);
  assert.equal(cr.restoreGhk({ state: { text: '1' }, at }, { protocolId: 8 }), null, 'an old state with no identity is not applied');
  assert.equal(cr.restoreMeasurement({ state: { rowKey: 'a', f: { glucose: '1' } }, at }, { row: { key: 'b' }, blank: {}, unit: 'mgdl' }), null);
  assert.equal(cr.restoreMeasurement({ state: { rowKey: null, f: { glucose: '1' } }, at }, { row: { key: 'b' }, blank: {}, unit: 'mgdl' }), null);
  assert.equal(cr.restoreInsulinEdit({ state: { rowKey: 'a', draft: {}, initial: {} }, at }, { row: { key: 'b' }, base: {} }), null);
  assert.equal(cr.restoreDoseEdit({ state: { logId: 'l1', mode: 'edit', at: 5, text: '1' }, at }, { edit: { log: { id: 'l2' }, mode: 'edit' } }), null);
  assert.equal(cr.restoreDtSheet({ state: { title: 'Peso', text: '1' }, at }, { title: 'Altura' }), null);
});

test('finding 1: the in-memory take path of the sheets checks the same identity (source pins)', () => {
  assert.ok(read('screens/components/NewVialPrompt.js').includes('vialNewMatch(protocol ? protocol.id : null, mode)(k)'));
  assert.ok(read('screens/components/NewVialPrompt.js').includes('vialEditMatch(protocol ? protocol.id : null, vialKey)(k)'));
  assert.ok(read('screens/components/CopperSheets.js').includes('ghkMatch(protocolId)(k)'));
  assert.ok(read('screens/ProtocolsScreen.js').includes('<GhkAmountSheet visible={sheet === \'ghk\'} name={name} protocolId={p.id}'));
});

// ── 2. wrong time ──
test('finding 2: a draft typed on "now" comes back at the time it was kept, 10 h later', async () => {
  fresh(); const st = fakeStorage(); boot(st);
  const keptAt = clock;
  const f = { kind: 'glucose', glucose: '154', unit: 'mgdl', sys: '', dia: '', pulse: '', name: '', value: '', otherUnit: '', note: '' };
  const d = createSheetDraft('measurements:sheet'); d.sync(true);
  d.keep({ rowKey: null, f, protocolId: null, whenMs: null, active: 'g' }, true, { id: cr.measurementId(null), v: cr.V.measurement });
  const doseD = createSheetDraft('insulinDiary:dose'); doseD.sync(true);
  doseD.keep({ on: { 1: true }, units: { 1: '10' }, glucose: '', meal: null, note: '', active: 1, whenMs: null, sites: {}, glucoseUnit: 'mgdl' }, true, { v: cr.V.insulinDose });
  await pd.settled();
  clock += 10 * 3600 * 1000; kill(st, SHEET_KEYS); await pd.hydrate('user-a');
  const hit = createSheetDraft('measurements:sheet').takeCold({ id: 'new', v: 1, match: cr.measurementMatch(null) });
  assert.equal(cr.restoreMeasurement(hit, { row: null, blank: f, unit: 'mgdl' }).whenMs, keptAt);
  const hit2 = createSheetDraft('insulinDiary:dose').takeCold({ v: 1 });
  assert.equal(cr.restoreInsulinDose(hit2, { glucoseUnit: 'mgdl' }).whenMs, keptAt);
  // a time the person chose stays theirs
  assert.equal(cr.restoreMeasurement({ state: { rowKey: null, f, whenMs: 123 }, at: keptAt }, { row: null, blank: f, unit: 'mgdl' }).whenMs, 123);
  fresh();
});

// ── 3. takeCold consumes only a match; remove never deletes another row ──
test('finding 3: takeCold with a match that fails leaves the entry; a later match gets it', async () => {
  fresh(); const st = fakeStorage(); boot(st);
  const a = createSheetDraft('doseEdit'); a.sync(true); a.keep({ logId: 'X', mode: 'edit', at: 1, text: '5' }, true, { id: 'X:edit', v: 1 }); await pd.settled();
  kill(st, SHEET_KEYS); await pd.hydrate('user-a');
  assert.equal(createSheetDraft('doseEdit').takeCold({ id: 'X:edit', v: 1, match: () => false }), null);
  assert.ok(createSheetDraft('doseEdit').takeCold({ id: 'X:edit', v: 1, match: (s) => s.logId === 'X' }));
  fresh();
});
test('finding 3: opening row Y first (keep effect of an untouched sheet, then close) never deletes row X\'s draft, on every row-keyed sheet', async () => {
  const cases = [
    ['doseEdit', (r) => ({ logId: r, mode: 'edit', at: 1, text: '5' }), (r) => `${r}:edit`],
    ['insulinDiary:edit', (r) => ({ rowKey: r, draft: { glucose: '9' }, active: 'g', initial: {} }), (r) => `row:${r}`],
    ['measurements:sheet', (r) => ({ rowKey: r, f: { glucose: '9' } }), (r) => `row:${r}`],
  ];
  for (const [key, mk, idOf] of cases) {
    fresh(); const st = fakeStorage(); boot(st);
    const x = createSheetDraft(key); x.sync(true); x.keep(mk('X'), true, { id: idOf('X'), v: 1 }); await pd.settled();
    kill(st, SHEET_KEYS); await pd.hydrate('user-a');
    const y = createSheetDraft(key); y.sync(true);
    assert.equal(y.takeCold({ id: idOf('Y'), v: 1, match: (s) => JSON.stringify(s).includes('"Y"') }), null, key);
    y.keep(mk('Y'), false, { id: idOf('Y'), v: 1 }); // the keep effect of the open: nothing typed on Y
    y.sync(false); await pd.settled();
    assert.ok(st.m.has(pd.STORAGE_KEY), key + ' phone copy stays');
    const again = createSheetDraft(key).takeCold({ id: idOf('X'), v: 1 });
    assert.ok(again && JSON.stringify(again.state).includes('"X"'), key + ' row X still restores');
  }
  fresh();
});

// ── 4. version + merge onto defaults ──
test('finding 4: a draft of another shape version is dropped (and cleaned from the phone); fields missing in an older shape come from the defaults', async () => {
  fresh(); const st = fakeStorage(); boot(st);
  const d = createSheetDraft('copper:ghk'); d.sync(true); d.keep({ protocolId: 7, text: '1' }, true, { id: 'p:7', v: 1 }); await pd.settled();
  kill(st, SHEET_KEYS); await pd.hydrate('user-a');
  assert.equal(createSheetDraft('copper:ghk').takeCold({ id: 'p:7', v: 2 }), null);
  await pd.settled();
  assert.equal(st.m.has(pd.STORAGE_KEY), false, 'dropped from the phone');
  const blank = { kind: 'glucose', glucose: '', unit: 'mgdl', sys: '', dia: '', pulse: '', name: '', value: '', otherUnit: '', note: '' };
  const r = cr.restoreMeasurement({ state: { rowKey: null, f: { kind: 'glucose', glucose: '90' } }, at: clock }, { row: null, blank, unit: 'mgdl' });
  assert.deepEqual(Object.keys(r.f).sort(), Object.keys(blank).sort());
  const e = cr.restoreInsulinEdit({ state: { rowKey: 'k', draft: { glucose: '9' }, initial: {} }, at: clock }, { row: { key: 'k' }, base: { glucose: '', note: '', units: {} } });
  assert.deepEqual(e.draft, { glucose: '9', note: '', units: {} });
  // no version written (a draft from before this fix) = dropped
  fresh();
});
test('finding 4: the sheets pass their version and keep it in every entry', () => {
  const src = ['MeasurementSheet', 'InsulinSheets', 'DoseEditSheet', 'NewVialPrompt', 'CopperSheets', 'MealTimesSheet', 'InsulinCreateFlow'].map((f) => read(`screens/components/${f}.js`)).join('\n') + read('screens/components/ProtocolParts.js');
  for (const v of ['measurement', 'insulinDose', 'insulinEdit', 'doseEdit', 'vialNew', 'vialEdit', 'meals', 'ghk', 'dtSheet', 'insulinCreate']) assert.ok(src.includes(`COLD_V.${v}`), v);
});

// ── 5. meal times: typed only when it differs from the saved choice ──
test('finding 5: the meal sheet keeps nothing until it differs from the saved choice', () => {
  const three = [{ kind: 'breakfast', at: 480 }];
  const custom = { plan: 'custom', meals: [{ kind: 'breakfast', at: 500 }] };
  assert.equal(cr.mealsTyped({ plan: 'three', custom: three }, null, false, false, three), false, 'saved choice not read yet: the default preset is not typed');
  assert.equal(cr.mealsTyped({ plan: 'three', custom: three }, custom, false, false, three), false);
  assert.equal(cr.mealsTyped({ plan: 'three', custom: three }, null, true, false, three), false, 'untouched');
  assert.equal(cr.mealsTyped({ plan: 'custom', custom: custom.meals }, custom, true, false, three), false, 'equals the saved custom times');
  assert.equal(cr.mealsTyped({ plan: 'five', custom: three }, null, true, false, three), true);
  assert.equal(cr.mealsTyped({ plan: 'custom', custom: [{ kind: 'breakfast', at: 510 }] }, custom, true, false, three), true);
  assert.equal(cr.mealsTyped({ plan: 'custom', custom: three }, null, false, true, three), true, 'a draft just restored is the person\'s until the saved choice is read');
});

// ── 6. owner ──
test('finding 6: takeCold gives nothing to a user who is not the owner, and hydrate for another user resets what was read', async () => {
  fresh(); const st = fakeStorage(); boot(st);
  const d = createSheetDraft('copper:ghk'); d.sync(true); d.keep({ protocolId: 7, text: '1' }, true, { id: 'p:7', v: 1 }); await pd.settled();
  kill(st, SHEET_KEYS); await pd.hydrate('user-a');
  user = 'user-b'; // the session changed under the sheet before it asked
  assert.equal(createSheetDraft('copper:ghk').takeCold({ id: 'p:7', v: 1 }), null);
  await pd.hydrate('user-b');
  user = 'user-a'; // and back: what user-a had read is gone, never offered to a later session by mistake
  assert.equal(createSheetDraft('copper:ghk').takeCold({ id: 'p:7', v: 1 }), null);
  fresh();
});

// ── 7. another user's record is not deleted ──
test('finding 7: a different session appearing never deletes the first user\'s record', async () => {
  fresh(); const st = fakeStorage(); boot(st);
  const d = createSheetDraft('copper:ghk'); d.sync(true); d.keep({ protocolId: 7, text: '1' }, true, { id: 'p:7', v: 1 }); await pd.settled();
  const before = st.m.get(pd.STORAGE_KEY);
  kill(st, SHEET_KEYS); user = 'user-b'; await pd.hydrate('user-b'); await pd.settled();
  assert.equal(st.m.get(pd.STORAGE_KEY), before);
  assert.equal(createSheetDraft('copper:ghk').takeCold({ id: 'p:7', v: 1 }), null, 'not offered');
  clearAllDrafts(); await pd.settled();
  assert.equal(st.m.has(pd.STORAGE_KEY), false, 'the sign-out wipe still removes it');
  fresh();
});

// ── 8. glucose unit ──
test('finding 8: a glucose typed in mg/dL is dropped when the unit is mmol/L now (measurement and dose)', () => {
  const blank = { kind: 'glucose', glucose: '', unit: 'mmol', sys: '', dia: '', pulse: '', name: '', value: '', otherUnit: '', note: '' };
  const m = cr.restoreMeasurement({ state: { rowKey: null, f: { ...blank, glucose: '154', unit: 'mgdl', note: 'x' }, whenMs: 1 }, at: 5 }, { row: null, blank, unit: 'mmol' });
  assert.equal(m.f.glucose, ''); assert.equal(m.f.unit, 'mmol'); assert.equal(m.f.note, 'x', 'the rest stays');
  const same = cr.restoreMeasurement({ state: { rowKey: null, f: { ...blank, glucose: '8,5', unit: 'mmol' }, whenMs: 1 }, at: 5 }, { row: null, blank, unit: 'mmol' });
  assert.equal(same.f.glucose, '8,5');
  const dose = cr.restoreInsulinDose({ state: { units: { 1: '10' }, glucose: '154', glucoseUnit: 'mgdl', whenMs: 1 }, at: 5 }, { glucoseUnit: 'mmol' });
  assert.equal(dose.glucose, ''); assert.deepEqual(dose.units, { 1: '10' });
  assert.equal(cr.restoreInsulinDose({ state: { units: {}, glucose: '9', glucoseUnit: 'mmol' }, at: 5 }, { glucoseUnit: 'mmol' }).glucose, '9');
  assert.ok(read('screens/components/InsulinSheets.js').includes('glucoseUnit: glucoseUnit || null, preselect'));
});

// ── 9. the sheet opened before the phone's read finished ──
test('finding 9: a sheet opened in the first ms gets the restore when the read finishes, and closing it untouched deletes nothing', async () => {
  fresh(); const st = fakeStorage(); boot(st);
  const d = createSheetDraft('copper:ghk'); d.sync(true); d.keep({ protocolId: 7, text: '1,5' }, true, { id: 'p:7', v: 1 }); await pd.settled();
  kill(st, SHEET_KEYS);
  let release; st.gate.hold = new Promise((r) => { release = r; });
  pd.prefetch(); const reading = pd.hydrate('user-a');
  const s = createSheetDraft('copper:ghk'); s.sync(true); // notification tap: the sheet opens now
  let applied = null;
  const o = { id: 'p:7', v: 1, match: cr.ghkMatch(7), apply: (hit) => { applied = hit.state.text; } };
  assert.equal(s.takeCold(o), null, 'not read yet');
  s.keep({ protocolId: 7, text: '' }, false, { id: 'p:7', v: 1 }); // the keep effect of the open: untouched
  release(); await reading;
  assert.equal(applied, '1,5');
  // a sheet opened early and closed untouched (never saw the draft) does not discard it
  kill(st, SHEET_KEYS); st.gate.hold = new Promise((r) => { release = r; }); pd.prefetch();
  const reading2 = pd.hydrate('user-a');
  const t = createSheetDraft('copper:ghk'); t.sync(true); t.takeCold({ ...o, apply: () => {} }); t.keep({ protocolId: 7, text: '' }, false, { id: 'p:7', v: 1 }); t.sync(false);
  release(); await reading2; await pd.settled();
  assert.ok(createSheetDraft('copper:ghk').takeCold({ id: 'p:7', v: 1 }), 'still there');
  fresh();
});
test('finding 9: something typed before the read finished wins over the old copy, and the merged entries are written back', async () => {
  fresh(); const st = fakeStorage(); boot(st);
  const a = createSheetDraft('copper:ghk'); a.sync(true); a.keep({ protocolId: 7, text: 'old' }, true, { id: 'p:7', v: 1 });
  const b = createSheetDraft('doseEdit'); b.sync(true); b.keep({ logId: 'L', mode: 'edit', at: 1, text: '9' }, true, { id: 'L:edit', v: 1 }); await pd.settled();
  kill(st, SHEET_KEYS);
  let release; st.gate.hold = new Promise((r) => { release = r; }); pd.prefetch();
  const reading = pd.hydrate('user-a');
  const c = createSheetDraft('copper:ghk'); c.sync(true); c.keep({ protocolId: 7, text: 'new' }, true, { id: 'p:7', v: 1 }); // typed in the first ms
  release(); await reading; await pd.settled();
  const rec = JSON.parse(st.m.get(pd.STORAGE_KEY));
  assert.equal(rec.entries['copper:ghk#p:7'].state.text, 'new');
  assert.ok(rec.entries['doseEdit#L:edit'], 'the other entry was not overwritten by the early write');
  fresh();
});
test('finding 9: an entry removed (Salvar) before the read finished is not brought back by it', async () => {
  fresh(); const st = fakeStorage(); boot(st);
  const a = createSheetDraft('copper:ghk'); a.sync(true); a.keep({ protocolId: 7, text: '1' }, true, { id: 'p:7', v: 1 }); await pd.settled();
  kill(st, SHEET_KEYS);
  let release; st.gate.hold = new Promise((r) => { release = r; }); pd.prefetch();
  const reading = pd.hydrate('user-a');
  const s = createSheetDraft('copper:ghk'); s.sync(true); s.keep({ protocolId: 7, text: '2' }, true, { id: 'p:7', v: 1 }); s.sync(false); // typed and saved at once
  release(); await reading; await pd.settled();
  assert.equal(createSheetDraft('copper:ghk').takeCold({ id: 'p:7', v: 1 }), null);
  assert.equal(st.m.has(pd.STORAGE_KEY), false);
  fresh();
});
test('finding 9: a sign-out while the read runs: the late result is not applied', async () => {
  fresh(); const st = fakeStorage(); boot(st);
  const a = createSheetDraft('copper:ghk'); a.sync(true); a.keep({ protocolId: 7, text: '1' }, true, { id: 'p:7', v: 1 }); await pd.settled();
  kill(st, SHEET_KEYS);
  let release; st.gate.hold = new Promise((r) => { release = r; }); pd.prefetch();
  const reading = pd.hydrate('user-a');
  clearAllDrafts(); release(); await reading; await pd.settled();
  assert.equal(createSheetDraft('copper:ghk').takeCold({ id: 'p:7', v: 1 }), null);
  fresh();
});
test('finding 9: App waits (bounded) for the phone\'s read before the first screen', () => {
  const app = read('App.js');
  assert.ok(app.includes('!draftsGate') && app.includes('draftsGateOpen(') && !app.includes('setDraftsGate') && app.includes('setTimeout(open, 1500)') && app.includes('hydrateSheetDrafts(draftUserId).then('));
  assert.ok(read('lib/persistedDraftsStore.js').includes('prefetch()'));
});

// ── 10. the other drafts of draftStore ──
const FAMILY = {
  'protocolNote:12': { text: 'tomar com comida', base: '' },
  'doseNote:abc': { text: 'dor leve', base: '' },
  'progress:rcWeigh': { then: '82', startDate: '2026-12-01', thenAuto: false },
  'progress:todayWeigh': { weight: '81,2', bf: '', waist: '', open: true },
  'progress:target': { weight: '78', bf: '', date: '2027-03-01' },
  'progress:pastWeighIn': { date: '2026-11-01', weight: '83', bf: '', open: true },
  'progress:weighInEdit': { date: '2026-11-02', weight: '83', bodyFat: '', waist: '', original: {} },
  'logSite:L9': { type: 'site', view: 'front', selected: ['abdomen_l'], other: '' },
  'foodChat:answer:r1:0': 'duas fatias',
};
for (const [key, value] of Object.entries(FAMILY)) {
  test(`finding 10: ${key} survives an OS kill, is cleared with clearDraft and is not offered to another user`, async () => {
    fresh(); const st = fakeStorage(); boot(st);
    setDraft(key, value); await pd.settled();
    kill(st, [...Object.keys(FAMILY)]); await pd.hydrate('user-a');
    assert.deepEqual(getDraft(key), value);
    clearDraft(key); await pd.settled();
    kill(st, [...Object.keys(FAMILY)]); await pd.hydrate('user-a');
    assert.equal(getDraft(key), undefined, 'cleared on purpose = gone for good');
    setDraft(key, value); await pd.settled();
    kill(st, [...Object.keys(FAMILY)]); user = 'user-b'; await pd.hydrate('user-b');
    assert.equal(getDraft(key), undefined, 'another user never sees it');
    fresh();
  });
}
test('finding 10: a real sign-out wipes the family drafts from the phone; keys outside the family stay memory only', async () => {
  fresh(); const st = fakeStorage(); boot(st);
  setDraft('progress:target', { weight: '70' }); setDraft('draftLife:meta:x', { at: 1 }); await pd.settled();
  const rec = JSON.parse(st.m.get(pd.STORAGE_KEY));
  assert.deepEqual(Object.keys(rec.entries), ['progress:target']);
  clearAllDrafts(); await pd.settled();
  assert.equal(st.m.has(pd.STORAGE_KEY), false);
  fresh();
});
test('finding 10: the create-insulin window comes back only when the same entry is opened again after a kill, and only when something was typed', async () => {
  fresh(); const st = fakeStorage(); boot(st);
  const start = { picked: ['ins_a'], other: null, skipPicker: false };
  const other = { picked: [], other: { on: true, name: 'x', kind: null }, skipPicker: true };
  const emptyOther = { on: false, name: '', kind: null };
  const mk = (s, extra = {}) => ({ step: 'pick', query: '', picked: s.picked, other: emptyOther, lines: {}, mode: {}, fromStart: false, startSig: cr.startSig(s), ...extra });
  const keep = (d, s, state) => d.keep(state, true, { id: cr.insulinCreateId(s), v: cr.V.insulinCreate, persist: cr.insulinCreateTyped(state, s) });
  // just opened, nothing typed: nothing on the phone
  const d = createSheetDraft('insulinCreate'); d.sync(true); keep(d, start, mk(start)); await pd.settled();
  assert.equal(st.m.has(pd.STORAGE_KEY), false);
  // typed
  keep(d, start, mk(start, { query: 'glargina', lines: { ins_a: { units: '10' } } })); await pd.settled();
  assert.ok(st.m.has(pd.STORAGE_KEY));
  kill(st, SHEET_KEYS); await pd.hydrate('user-a');
  // the screen empties the window at each opening: memory only
  createSheetDraft('insulinCreate').clearMemory();
  // another entry: nothing
  assert.equal(createSheetDraft('insulinCreate').takeCold({ id: cr.insulinCreateId(other), v: 1, match: cr.insulinCreateMatch(other) }), null);
  // the same entry: back
  const hit = createSheetDraft('insulinCreate').takeCold({ id: cr.insulinCreateId(start), v: 1, match: cr.insulinCreateMatch(start) });
  const r = cr.restoreInsulinCreate(hit, { start, emptyOther });
  assert.equal(r.query, 'glargina'); assert.deepEqual(r.lines, { ins_a: { units: '10' } });
  // closing it on purpose (the screen's clear, a fresh instance) removes the phone's copy
  createSheetDraft('insulinCreate').clear(); await pd.settled();
  assert.equal(st.m.has(pd.STORAGE_KEY), false);
  fresh();
});
test('finding 10: the screen empties the window in memory only at an opening, and clears everything at a close (source pins)', () => {
  const p = read('screens/ProtocolsScreen.js');
  assert.ok(p.includes('resetInsulinCreateDraftForOpening(); // a new opening starts empty'));
  assert.ok(p.includes('function closeInsulinFlow() {\n    clearInsulinCreateDraft(insulinFlow ? insulinFlow.start : null);'));
  assert.ok(read('screens/components/InsulinCreateFlow.js').includes('persist: step != null && insulinCreateTyped(st, start)'));
});
