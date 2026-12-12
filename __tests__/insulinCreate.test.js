'use strict';
// DI-4 / DI-5 / DI-6 / DI-9 / DI-12: the insulin creation path (lib/insulinCreate).
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../lib/insulinCreate');
const { INSULIN_PICKER, catalogInsulinForName } = require('../lib/insulinCatalog');

const order = INSULIN_PICKER.map((e) => e.id);
const labelOf = (id) => ({ rtu_insulin_lantus: 'Lantus', rtu_insulin_humalog: 'Humalog' }[id] || id);

test('DI-4: several insulins marked, basal and rapid together; Continuar shows the count', () => {
  const picked = new Set(['rtu_insulin_humalog', 'rtu_insulin_lantus']);
  const list = C.markedInsulins({ picked, other: null, order, labelOf });
  assert.deepEqual(list.map((x) => [x.name, x.kind]), [['Lantus', 'basal'], ['Humalog', 'rapid']], 'catalog order');
  assert.deepEqual(C.pickerState({ picked, other: null }), { count: 2, canContinue: true, otherIncomplete: false });
  assert.equal(C.pickerState({ picked: new Set(), other: null }).canContinue, false);
});

test('DI-5: "Outra insulina" needs a typed name and a kind; then it counts like a catalog one', () => {
  assert.equal(C.pickerState({ picked: new Set(), other: { on: true, name: 'Glargina Biomm', kind: null } }).canContinue, false);
  const ok = { on: true, name: ' Glargina Biomm ', kind: 'basal' };
  assert.deepEqual(C.pickerState({ picked: new Set(['rtu_insulin_humalog']), other: ok }), { count: 2, canContinue: true, otherIncomplete: false });
  const list = C.markedInsulins({ picked: new Set(), other: ok, order, labelOf });
  assert.deepEqual(list, [{ key: 'other', catalogId: null, name: 'Glargina Biomm', kind: 'basal' }]);
});

test('DI-6 / DI-12: one protocols row per insulin — rtu, is_insulin, its kind, optional time and reminder, no dose, vial, concentration or syringe', () => {
  const insulins = C.markedInsulins({ picked: new Set(['rtu_insulin_lantus', 'rtu_insulin_humalog']), other: null, order, labelOf });
  const rows = C.insulinRows({ insulins, lines: { rtu_insulin_lantus: { time: '07:30', reminder: true }, rtu_insulin_humalog: { time: '', reminder: false } }, userId: 'u', now: new Date(2026, 11, 11, 9) });
  assert.equal(rows.length, 2);
  const [lan, hum] = rows;
  assert.deepEqual([lan.type, lan.is_insulin, lan.insulin_kind, lan.reminder_time, lan.insulin_no_reminder, lan.compound_id, lan.start_date], ['rtu', 1, 'basal', '07:30', null, 'rtu_insulin_lantus', '2026-12-11']);
  assert.deepEqual([hum.insulin_kind, hum.reminder_time, hum.insulin_no_reminder], ['rapid', '', null], 'rapid "Sem horário fixo": as-needed, no reminder');
  for (const r of rows) for (const k of ['dose', 'amount', 'water', 'concentration', 'syringe_size']) assert.equal(r[k], null, k);
  const quiet = C.insulinRows({ insulins: [insulins[0]], lines: { rtu_insulin_lantus: { time: '07:30', reminder: false } }, userId: 'u' });
  assert.equal(quiet[0].insulin_no_reminder, 1, 'a habitual time without a reminder');
  assert.equal(C.insulinRows({ insulins: [insulins[0]], lines: { rtu_insulin_lantus: { time: '7:3', reminder: true } }, userId: 'u' })[0].reminder_time, '', 'never a bad time');
});

test('DI-9: "Sim" goes straight to the insulin schedule — an unknown name as "Outra insulina", a catalog one as itself', () => {
  assert.deepEqual(C.startFromName({ name: 'Insulina Glargina Biomm' }, { catalogInsulinForName }), { picked: [], other: { on: true, name: 'Insulina Glargina Biomm', kind: null }, skipPicker: true });
  assert.deepEqual(C.startFromName({ name: 'Toujeo' }, { catalogInsulinForName }).picked, ['rtu_insulin_toujeo']);
  assert.deepEqual(C.startFromName({ compoundId: 'rtu_insulin_lispro' }, { catalogInsulinForName }).picked, ['rtu_insulin_lispro']);
});

// Android walk 1: an insulin already active in the diary is never created twice.
test('active insulins: matched by catalog id or typed name; skipActiveInsulins drops them', () => {
  const D = require('../lib/insulinDiary');
  const protos = [
    { id: 1, is_insulin: 1, compound_id: 'rtu_insulin_lantus', name: 'Lantus', active: 1 },
    { id: 2, is_insulin: 1, compound_id: null, name: 'Minha Glargina', active: 1 },
    { id: 3, is_insulin: 1, compound_id: 'rtu_insulin_toujeo', name: 'Toujeo', active: 0 },
  ];
  const a = D.activeInsulinKeys(protos);
  assert.ok(a.ids.has('rtu_insulin_lantus'));
  assert.ok(!a.ids.has('rtu_insulin_toujeo'), 'an ended insulin can be added again');
  assert.ok(a.names.has('minha glargina'));
  const rows = [{ compound_id: 'rtu_insulin_lantus', name: 'Lantus' }, { compound_id: null, name: ' minha glargina ' }, { compound_id: 'rtu_insulin_toujeo', name: 'Toujeo' }];
  assert.deepEqual(D.skipActiveInsulins(rows, protos).map((r) => r.name), ['Toujeo']);
});
