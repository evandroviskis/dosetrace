'use strict';
// iPhone re-check: editing a dose's site ADDED a second site ("Abdomen, Thigh"). One dose has one site: the new pick
// replaces the old one; removing it leaves none. The insulin map never offers "Both".
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const B = require('../lib/bodySites');
const MODAL = fs.readFileSync(path.join(__dirname, '..', 'screens', 'components', 'BodyMapModal.js'), 'utf8');

test('singleSite: a new pick replaces the saved one, never adds', () => {
  assert.deepEqual(B.singleSite(['abdomen_ll'], B.toggleSite(['abdomen_ll'], 'thigh_f_r')), ['thigh_f_r']);
  assert.deepEqual(B.singleSite([], B.toggleSite([], 'abdomen_ll')), ['abdomen_ll']);
  assert.deepEqual(B.singleSite(['abdomen_ll'], B.toggleSite(['abdomen_ll'], 'abdomen_ll')), [], 'tapping the picked spot clears it');
});

test('singleSite: the area bar replaces too (Both added two ids, the first one wins)', () => {
  assert.equal(B.singleSite(['abdomen_ll'], ['abdomen_ll', 'thigh_f_r']).join(), 'thigh_f_r');
  assert.equal(B.singleSite([], ['thigh_f_l', 'thigh_f_r']).length, 1);
});

test('the map in insulin mode routes both the figure and the bar through singleSite and has no Both', () => {
  assert.match(MODAL, /setSelected\(insulin \? singleSite\(selected, toggleSite\(selected, id\)\) : toggleSite\(selected, id\)\)/);
  assert.match(MODAL, /setSelected\(insulin \? singleSite\(selected, next\) : next\)/);
  assert.match(MODAL, /if \(!insulin\) items\.push\(\{ key: 'both'/);
});
