'use strict';
// DI-37 (docs/specs/diario-insulina.md; picture docs/design/diario-insulina-unidade-glicemia.html): the glucose
// unit is asked ONCE, with nothing preselected, when the diary is first opened; "Ainda não vou registrar
// glicemia" skips it and the question comes back at the first glucose entry; it is changed later in Ajustes
// with a message saying the past is not converted; nothing is ever converted.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const G = require('../lib/glucoseUnit');
const D = require('../lib/insulinDiary');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const mem = () => { const m = {}; return { m, getItem: async (k) => (k in m ? m[k] : null), setItem: async (k, v) => { m[k] = v; } }; };
const store = (up = true, writes = []) => {
  const storage = mem();
  return { storage, writes, st: G.createGlucoseUnitStore({ storage, writeMeta: async (d) => { writes.push(d); return up ? {} : { error: new Error('offline') }; } }) };
};

test('DI-37: nothing is chosen at first: no unit, not skipped, the diary asks; a locale or country never fills it', async () => {
  const { st } = store();
  const r = await st.read({ userId: 'A', meta: {} });
  assert.deepEqual(r, { unit: null, skipped: false });
  assert.equal(G.askAtDiary(r), true);
  assert.equal(G.askAtGlucose(r), true);
  assert.equal(G.unitFrom({ meta: { glucose_unit: 'mg/L' }, local: null, userId: 'A' }), null, 'an unknown value is not a choice');
});

test('DI-37: choosing stores one account key and this phone note; per account; a failed write is sent again', async () => {
  const writes = [];
  const { st, storage } = store(false, writes);
  assert.equal(await st.choose('A', 'mmol/L'), true, 'offline: the choice still holds on this phone');
  assert.deepEqual(await st.read({ userId: 'A', meta: {} }), { unit: 'mmol/L', skipped: false });
  assert.deepEqual(await st.read({ userId: 'B', meta: {} }), { unit: null, skipped: false }, 'another account is asked once too');
  assert.deepEqual(writes[0], { glucose_unit: 'mmol/L' }, 'one account key, merged by Supabase');
  const up = G.createGlucoseUnitStore({ storage, writeMeta: async (d) => { writes.push(d); return {}; } });
  await up.flush('A', {});
  assert.deepEqual(writes[writes.length - 1], { glucose_unit: 'mmol/L' });
  assert.equal(JSON.parse(storage.m[G.LOCAL_KEY]).sent, true);
  const fresh = G.createGlucoseUnitStore({ storage: mem(), writeMeta: async () => ({}) });
  assert.deepEqual(await fresh.read({ userId: 'A', meta: { glucose_unit: 'mg/dL' } }), { unit: 'mg/dL', skipped: false }, 'a new phone or an update: the account key');
});

test('DI-37: the newest word of this phone wins over a lagging cached account value', async () => {
  const { st } = store(true);
  await st.choose('A', 'mg/dL');
  await st.choose('A', 'mmol/L');
  assert.equal((await st.read({ userId: 'A', meta: { glucose_unit: 'mg/dL' } })).unit, 'mmol/L');
});

test('DI-37: "Ainda não vou registrar glicemia" closes the diary question only; the first glucose entry asks again', async () => {
  const writes = [];
  const { st } = store(true, writes);
  await st.skip('A');
  assert.deepEqual(writes[0], { glucose_unit_skipped: true });
  const r = await st.read({ userId: 'A', meta: {} });
  assert.deepEqual(r, { unit: null, skipped: true });
  assert.equal(G.askAtDiary(r), false, 'the diary does not ask again');
  assert.equal(G.askAtGlucose(r), true, 'the first glucose entry asks');
  await st.choose('A', 'mg/dL');
  const after = await st.read({ userId: 'A', meta: {} });
  assert.equal(G.askAtGlucose(after), false);
  assert.equal(G.askAtDiary(after), false);
});

test('DI-37: nothing is saved with a glucose value while the unit is not chosen; past entries keep their unit', () => {
  const g = D.planGlucoseSave({ glucoseText: '112', glucoseUnit: null, language: 'pt' });
  assert.equal(g.ok, false);
  const i = D.planInsulinSave({ picks: [{ on: true, protocol: { id: 1 }, unitsText: '8' }], glucoseText: '112', glucoseUnit: null, language: 'pt' });
  assert.equal(i.ok, true);
  assert.equal(i.entry, null, 'the insulin dose still saves; a glucose number never gets a guessed unit');
  const ok = D.planGlucoseSave({ glucoseText: '5,6', glucoseUnit: 'mmol/L', language: 'pt' });
  assert.equal(ok.entry.glucose_value, 5.6);
  assert.equal(ok.entry.glucose_unit, 'mmol/L');
  const rows = D.diaryRows({ doses: [], entries: [{ id: 1, client_id: 'c', logged_at: '2026-12-01T10:00:00Z', glucose_value: 112, glucose_unit: 'mg/dL' }], nameOf: () => '' });
  assert.equal(rows[0].unit, 'mg/dL', 'an old entry keeps the unit it was saved with');
});

test('DI-37: no conversion anywhere in the glucose unit code', () => {
  for (const f of ['lib/glucoseUnit.js', 'lib/glucoseUnitRuntime.js', 'screens/components/GlucoseUnitSheets.js', 'screens/components/GlucoseUnitRow.js']) {
    const src = read(f);
    assert.ok(!/\*\s*18\b|\/\s*18\b|0\.0555|18\.0\d*/.test(src.replace(/\/\/.*$/gm, '')), `${f}: no 18 factor`);
    assert.ok(!/convert/i.test(src.replace(/\/\/.*$/gm, '')), `${f}: no convert code`);
  }
});

test('DI-37: the question and the change sheet use theme tokens only and nothing is preselected', () => {
  const src = read('screens/components/GlucoseUnitSheets.js');
  assert.ok(!/#[0-9a-fA-F]{3,8}\b|'white'|'black'|rgba?\(/.test(src), 'no raw colour');
  assert.match(src, /useState\(null\)/, 'the question starts with no pick');
  assert.match(src, /disabled=\{!pick \|\| busy\}/, 'Continuar is off until a pick');
  for (const k of ['ins_gu_title', 'ins_gu_intro', 'ins_gu_mgdl_name', 'ins_gu_mmol_name', 'ins_gu_meter', 'ins_gu_same_head', 'ins_gu_same_body', 'ins_gu_later', 'ins_gu_continue', 'ins_gu_skip', 'ins_gu_change_head', 'ins_gu_change_body', 'ins_gu_use']) {
    assert.ok(src.includes(`'${k}'`), k);
  }
});

test('DI-37: the diary opens the question once; glucose fields ask when no unit is chosen; Ajustes changes it with the message', () => {
  const sec = read('screens/components/InsulinDiarySection.js');
  assert.match(sec, /GlucoseUnitQuestion/);
  assert.match(sec, /askAtDiary/);
  const sheets = read('screens/components/InsulinSheets.js') + read('screens/components/MeasurementSheet.js');
  assert.ok((sheets.match(/\{gu\.question\}/g) || []).length >= 3, 'dose sheet, + Medição (glicemia) and edit sheet ask at the glucose field');
  const row = read('screens/components/GlucoseUnitRow.js');
  assert.match(row, /GlucoseUnitChangeSheet/);
  assert.match(row, /ins_gu_row_sub/);
  const hook = read('screens/components/useInsulinDiary.js');
  assert.match(hook, /readGlucoseUnit/);
  const today = read('screens/TodayScreen.js');
  assert.match(today, /readGlucoseUnit/);
});

test('DI-37: the new texts exist in the six languages, natural and formal in pt', () => {
  const src = read('i18n/translations.js').replace(/export\s+const/g, 'const') + '\nmodule.exports = { translations };';
  const mod = { exports: {} };
  new Function('module', 'exports', src)(mod, mod.exports);
  const tr = mod.exports.translations;
  const keys = ['ins_gu_title', 'ins_gu_intro', 'ins_gu_mgdl_name', 'ins_gu_mmol_name', 'ins_gu_meter', 'ins_gu_same_head', 'ins_gu_same_body', 'ins_gu_later', 'ins_gu_continue', 'ins_gu_skip', 'ins_gu_change_head', 'ins_gu_change_body', 'ins_gu_use', 'ins_gu_row_sub', 'ins_gu_not_set'];
  for (const l of ['en', 'es', 'pt', 'fr', 'de', 'it']) for (const k of keys) assert.ok(tr[l][k] && tr[l][k].length > 1, `${l}.${k}`);
  assert.equal(tr.pt.ins_gu_title, 'Em qual unidade você quer a glicemia no diário?');
  assert.equal(tr.pt.ins_gu_later, 'Você pode mudar depois em Ajustes › Unidade da glicemia.');
  assert.equal(tr.pt.ins_gu_skip, 'Ainda não vou registrar glicemia');
  assert.equal(tr.pt.ins_gu_continue, 'Continuar');
  assert.equal(tr.pt.ins_gu_same_head, 'Os dois números acima são a mesma leitura');
  assert.equal(tr.pt.ins_gu_change_head, 'O que muda e o que não muda');
  assert.equal(tr.pt.ins_gu_use, 'Usar {unit}');
  assert.equal(tr.pt.ins_gu_row_sub, 'Vale para as glicemias novas. Os registros antigos não mudam.');
});

test('DI-37: the edit sheet and the sheet for the consultation never name a guessed unit', () => {
  const V = require('../lib/insulinDiaryView');
  const S = require('../lib/insulinSheet');
  const row = { doses: [], glucose: null, unit: null, meal: null, note: null };
  assert.equal(V.editDraft(row, 'pt', null).unit, null, 'no unit chosen: the draft has none');
  assert.equal(V.editDraft(row, 'pt', 'mmol/L').unit, 'mmol/L');
  assert.equal(V.editDraft({ ...row, glucose: 112, unit: 'mg/dL' }, 'pt', 'mmol/L').unit, 'mg/dL', 'an old entry keeps its own unit');
  const noUnit = V.planEdit({ doses: [], ...row }, { units: {}, glucose: '112', unit: null, meal: '', note: 'x' }, 'pt');
  assert.equal(noUnit.edits.entry.glucose_value, null, 'a number with no unit is never saved');
  const sheet = S.sheetRows({ rows: [], days: 14, nowMs: Date.now(), language: 'pt' });
  assert.ok(!('glucoseUnit' in sheet), 'the sheet has no single unit: every row carries its own (DM-20)');
});

test('DI-37: a flush waiting for the account never undoes a choice made meanwhile (one operation at a time)', async () => {
  const storage = mem();
  storage.m.dt_glucose_unit = JSON.stringify({ userId: 'u1', unit: 'mg/dL', skipped: false, sent: false });
  const writes = [];
  let release;
  const gate = new Promise((r) => { release = r; });
  let first = true;
  const st = G.createGlucoseUnitStore({
    storage,
    writeMeta: async (d) => { writes.push(d); if (first) { first = false; await gate; } return {}; },
  });
  await st.readNow({ userId: 'u1', meta: null });
  const choosing = st.choose('u1', 'mmol/L');
  await new Promise((r) => setTimeout(r, 5));
  release();
  assert.equal(await choosing, true);
  await st.read({ userId: 'u1', meta: null });
  const local = JSON.parse(storage.m.dt_glucose_unit);
  assert.equal(local.unit, 'mmol/L');
  assert.equal(writes[writes.length - 1].glucose_unit, 'mmol/L');
});
