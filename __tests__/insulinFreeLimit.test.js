'use strict';
// DI-7 / DI-8 (docs/specs/diario-insulina.md, plan section 5): every active insulin together counts as ONE
// protocol against freeProtocolLimit(user) — 1 for a new account, 3 for an older one — in every gate: new
// protocol (the "+" and the save safety net), Restart, Restore and the onboarding save. Adding a second
// insulin, or restarting / restoring one, while the diary exists is never refused; the first insulin at
// the limit asks for Premium like any protocol; nothing is locked or hidden.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const D = require('../lib/insulinDiary');
const { freeProtocolLimit, NEW_FREE_PLAN_FROM } = require('../lib/freePlan');

const ins = (id, extra = {}) => ({ id, is_insulin: 1, active: 1, ...extra });
const other = (id, extra = {}) => ({ id, active: 1, ...extra });
const newAccount = { created_at: new Date(Date.parse(NEW_FREE_PLAN_FROM) + 3600000).toISOString() };
const oldAccount = { created_at: '2026-01-01T00:00:00Z' };
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('limit 1 (new account): the diary alone is the one protocol; a second insulin is never refused', () => {
  const limit = freeProtocolLimit(newAccount);
  assert.equal(limit, 1);
  assert.equal(D.freeLimitBlocks({ protocols: [], adding: { is_insulin: 1 }, limit }), false, 'the first insulin of an empty account');
  assert.equal(D.freeLimitBlocks({ protocols: [ins(1)], adding: { is_insulin: 1 }, limit }), false, 'a second insulin');
  assert.equal(D.freeLimitBlocks({ protocols: [ins(1), ins(2)], adding: ins(3, { active: 0 }), limit }), false, 'restart or restore a third');
  assert.equal(D.freeLimitBlocks({ protocols: [ins(1)], adding: other(9), limit }), true, 'another protocol needs Premium');
  assert.equal(D.freeLimitBlocks({ protocols: [ins(1)], adding: null, limit }), true, 'the "+" before a type counts like any protocol');
  assert.equal(D.freeLimitBlocks({ protocols: [other(5)], adding: { is_insulin: 1 }, limit }), true, 'the first insulin at the limit asks for Premium');
});

test('limit 3 (older account): two others + the whole diary = 3', () => {
  const limit = freeProtocolLimit(oldAccount);
  assert.equal(limit, 3);
  const list = [other(1), other(2), ins(3), ins(4)];
  assert.equal(D.freeLimitCount(list), 3);
  assert.equal(D.freeLimitBlocks({ protocols: list, adding: { is_insulin: 1 }, limit }), false);
  assert.equal(D.freeLimitBlocks({ protocols: list, adding: other(9), limit }), true);
  assert.equal(D.freeLimitBlocks({ protocols: [other(1), other(2)], adding: { is_insulin: 1 }, limit }), false, 'the diary fits as the third');
});

test('Premium is unlimited; an ended insulin does not keep the diary open', () => {
  assert.equal(D.freeLimitBlocks({ protocols: [other(1)], adding: other(2), limit: 1, premium: true }), false);
  assert.equal(D.hasActiveInsulin([ins(1, { active: 0 })]), false);
  assert.equal(D.freeLimitBlocks({ protocols: [ins(1, { active: 0 }), other(2)], adding: { is_insulin: 1 }, limit: 1 }), true);
});

test('every gate counts with the diary rule (ProtocolsScreen "+", save safety net, Restart, Restore; onboarding save)', () => {
  const ps = read('screens/ProtocolsScreen.js');
  assert.ok(!/atFreeProtocolLimit\(\{ activeCount: count,/.test(ps), 'isOverFreeLimit no longer counts rows');
  assert.ok(!/const activeCount = \(getActiveProtocols\(user\.id\) \|\| \[\]\)\.length;/.test(ps), 'the save safety net no longer counts rows');
  assert.match(ps, /async function isOverFreeLimit\(adding = null\) \{[\s\S]*?freeLimitBlocks\(/);
  assert.match(ps, /if \(await isOverFreeLimit\(p\)\) \{ promptUpgrade\(\); return; \}/, 'Restart asks with the protocol');
  assert.match(ps, /const allowActive = !\(await isOverFreeLimit\(getProtocolById\(id\)\)\);/, 'Restore asks with the protocol');
  const ob = read('lib/onboardingApp.js');
  assert.match(ob, /activeCount: \(uid\) => freeLimitCount\(getActiveProtocols\(uid\) \|\| \[\]\)/);
});

test('DI-7: the free-plan line is a new string, true for a limit of 1 or 3 (it never states the number)', () => {
  const src = read('i18n/translations.js');
  const m = src.match(/ins_free_line: "([^"]+)"/g) || [];
  assert.equal(m.length, 6);
  for (const line of m) assert.ok(!/\b3\b/.test(line), 'never the 3 of older accounts');
});
