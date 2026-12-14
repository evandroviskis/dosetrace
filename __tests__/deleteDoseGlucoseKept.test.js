'use strict';
// Founder decision 1574e5b4: deleting an INSULIN dose from the Dose log whose diary entry (dose_logs.diary_entry_id =
// diary_entries.client_id) holds a glucose reading adds one line to the confirmation: the glucose stays in the diary.
// planDeleteDose returns glucoseKept { value, unit } as stored; the screen formats it for the language.
const test = require('node:test');
const assert = require('node:assert/strict');
const { planDeleteDose } = require('../lib/deleteDose');
const { read } = require('./helpers/extractFn');

const insulin = { id: 3, user_id: 'u1', type: 'injectable', is_insulin: 1, insulin_kind: 'rapid' };
const recon = { id: 7, user_id: 'u1', type: 'recon', amount: '10', unit: 'mg', dose: '1', dose_unit: 'mg', doses_per_day: 1 };
const dose = (over = {}) => ({ id: 21, protocol_id: 3, outcome: 'Taken', logged_at: '2026-12-13T08:00:00.000Z', diary_entry_id: 'c-1', ...over });
const entry = (over = {}) => ({ id: 9, client_id: 'c-1', glucose_value: 180, glucose_unit: 'mg/dL', removed_at: null, sync_status: 'synced', ...over });

test('insulin dose whose entry has glucose: glucoseKept with the stored value and unit', () => {
  const p = planDeleteDose(dose(), { protocol: insulin, diaryEntries: [entry()] });
  assert.deepEqual(p.glucoseKept, { value: 180, unit: 'mg/dL' });
  assert.deepEqual(p.deleteIds, [21]);
  assert.deepEqual(planDeleteDose(dose(), { protocol: insulin, diaryEntries: [entry({ glucose_value: 5.6, glucose_unit: 'mmol/L' })] }).glucoseKept, { value: 5.6, unit: 'mmol/L' });
});

test('no glucose, no entry, other entry, removed entry or no link: no line', () => {
  assert.equal(planDeleteDose(dose(), { protocol: insulin, diaryEntries: [entry({ glucose_value: null, glucose_unit: null })] }).glucoseKept, null);
  assert.equal(planDeleteDose(dose(), { protocol: insulin, diaryEntries: [] }).glucoseKept, null);
  assert.equal(planDeleteDose(dose(), { protocol: insulin }).glucoseKept, null);
  assert.equal(planDeleteDose(dose(), { protocol: insulin, diaryEntries: [entry({ client_id: 'other' })] }).glucoseKept, null);
  assert.equal(planDeleteDose(dose(), { protocol: insulin, diaryEntries: [entry({ removed_at: '2026-12-13T09:00:00Z' })] }).glucoseKept, null);
  assert.equal(planDeleteDose(dose({ diary_entry_id: null }), { protocol: insulin, diaryEntries: [entry()] }).glucoseKept, null);
});

test('a non-insulin protocol never gets the line', () => {
  const p = planDeleteDose(dose({ protocol_id: 7 }), { protocol: recon, vials: [], diaryEntries: [entry()] });
  assert.equal(p.glucoseKept, null);
});

test('the Dose log asks the diary and adds the line (all 6 languages carry the key)', () => {
  const src = read('screens/LogScreen.js');
  assert.match(src, /glucoseKept/);
  assert.match(src, /log_delete_glucose_kept/);
  const tr = read('i18n/translations.js');
  assert.equal((tr.match(/^\s+log_delete_glucose_kept:/gm) || []).length, 6);
});
