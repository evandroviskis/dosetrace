'use strict';
// A request for a Today sheet (glucose, insulin) made while another popup is up waits; a direct open or leaving
// Today drops what waited, so it never opens by itself later.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createPendingSheets } = require('../lib/pendingSheet');

test('pending sheets: a request while busy is kept; it opens when taken', () => {
  const p = createPendingSheets();
  assert.equal(p.requestGlucose(true), 'held');
  assert.equal(p.requestInsulin(true, { preselect: 3 }), 'held');
  assert.deepEqual(p.take(), { kind: 'glucose' });
  assert.deepEqual(p.take(), { kind: 'insulin', value: { preselect: 3 } });
  assert.equal(p.take(), null);
});

test('pending sheets: a direct request with something kept opens and clears it; emptying later opens nothing', () => {
  const p = createPendingSheets();
  p.requestGlucose(true);
  p.requestInsulin(true, { preselect: 1 });
  assert.equal(p.requestGlucose(false), 'open');
  assert.equal(p.requestInsulin(false, { preselect: 2 }), 'open');
  assert.equal(p.take(), null);
});

test('pending sheets: leaving Today clears both', () => {
  const p = createPendingSheets();
  p.requestGlucose(true);
  p.requestInsulin(true, { preselect: 1 });
  p.clear();
  assert.equal(p.take(), null);
});

test('TodayScreen uses the pending sheets module and clears it when Today loses focus', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'screens/TodayScreen.js'), 'utf8');
  assert.match(src, /createPendingSheets/);
  assert.match(src, /pendingSheetsRef\.current\.clear\(\)/);
  assert.doesNotMatch(src, /pendingGlucoseRef|pendingInsulinRef/);
});
