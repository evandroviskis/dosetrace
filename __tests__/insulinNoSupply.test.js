'use strict';
// DI-12 / DI-22: an insulin has no vial, pen supply or syringe, so no supply-low alert and no "New vial"
// button, even if a stray vial row or a ready-to-use pen row exists for it.
const test = require('node:test');
const assert = require('node:assert/strict');
const { supplyState, bottleState } = require('../lib/supplyLow');
const { showsNewVialButton } = require('../lib/newVial');

const pen = { id: 1, type: 'rtu', name: 'Humalog', is_insulin: 1, dose: '10', dose_unit: 'iu', interval_days: 1, doses_per_day: 1 };
const vial = { id: 9, protocol_id: 1, total_doses: 20, doses_taken: 19 };

test('supply: the same vial is low for a normal protocol and never for an insulin', () => {
  assert.equal(supplyState(vial, { ...pen, is_insulin: 0 }).low, true);
  assert.deepEqual(supplyState(vial, pen), { capacity: null, remaining: null, low: false });
});

test('bottle state: none for an insulin', () => {
  assert.deepEqual(bottleState({ ...pen, type: 'oral', container_units: '30', units_taken: '29', dose: '1' }), { capacity: null, remaining: null, low: false });
});

test('"New vial" button: offered to a normal ready-to-use protocol, never to an insulin', () => {
  assert.equal(showsNewVialButton({ ...pen, is_insulin: 0 }, null), true);
  assert.equal(showsNewVialButton(pen, null), false);
  assert.equal(showsNewVialButton(pen, vial), false);
});
