'use strict';
// Next-build check 2026-12-02 (founder decision 20: the 1-protocol free plan starts 48 hours after
// the publication of the version that carries it). The provisional start, 2026-12-01 00:00 New York,
// had already passed: an account made on 2026-12-02 on the store app (3 free protocols) would have
// dropped to 1 as soon as this version arrived. Until the publication moment is known the start is
// "not set" (far future), so every account keeps 3; on publication day it becomes publication + 48 h.
const test = require('node:test');
const assert = require('node:assert/strict');
const FP = require('../lib/freePlan.js');

test('an account created before the publication (2026-12-02, store app) keeps 3 free protocols', () => {
  assert.equal(FP.freeProtocolLimit({ id: 'u', created_at: '2026-12-02T16:00:00Z' }), 3);
});

test('the start is either "not set" or a real moment after 2026-12-02 (never the passed placeholder)', () => {
  const cut = Date.parse(FP.NEW_FREE_PLAN_FROM);
  assert.ok(Number.isFinite(cut));
  assert.ok(cut > Date.parse('2026-12-02T23:59:59Z'), FP.NEW_FREE_PLAN_FROM);
});

// Founder 224 A + 75445b28 (2026-12-05): the store build carries the ESTIMATED start, build day
// (2026-12-05) + ~2 days of Apple review + 48 h; a later publication only moves it by EAS Update.
test('the 1.3.2 store build carries the estimated start, 2026-12-10 12:00 New York (224 A)', () => {
  assert.equal(FP.NEW_FREE_PLAN_FROM, '2026-12-10T17:00:00.000Z');
  assert.equal(FP.freeProtocolLimit({ id: 'u', created_at: '2026-12-10T16:59:59Z' }), 3);
  assert.equal(FP.freeProtocolLimit({ id: 'u', created_at: '2026-12-10T17:00:00Z' }), 1);
});
