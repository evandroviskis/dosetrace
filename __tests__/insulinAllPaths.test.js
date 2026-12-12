'use strict';
// DI-9 / DI-10 in EVERY creation path (founder: "nos outros caminhos, um nome desconhecido pergunta 'É insulina?'"):
// the form (already), the protocol assistant (wizard) and the onboarding protocol step. Sim goes straight to the
// insulin flow, skipping vial, syringe and dose steps; a catalog insulin never asks and always takes the insulin path.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const ID = require('../lib/insulinDiary');
const D = require('../lib/onboardingDraft');
const S = require('../lib/onboardingSteps');
const A = require('../lib/onboardingDraftApply');
const { protocolPayload, rtuVialFields } = require('../lib/protocolForm');
const { parseDecimal, dosesPerVial } = require('../lib/doseMath');
const { pastStartAsk, pastStartWrites } = require('../lib/pastDoses');

const known = (n) => ['bpc-157', 'tirzepatida'].includes(String(n).toLowerCase());

test('insulinPathFor: catalog -> insulin, unknown -> ask, known other compound -> none', () => {
  assert.equal(ID.insulinPathFor({ name: 'Lantus' }, { isKnownName: known }), 'insulin');
  assert.equal(ID.insulinPathFor({ compoundId: 'rtu_insulin_lispro', name: 'Lispro' }, { isKnownName: known }), 'insulin');
  assert.equal(ID.insulinPathFor({ name: 'Xultophy 100' }, { isKnownName: known }), 'ask');
  assert.equal(ID.insulinPathFor({ name: 'BPC-157' }, { isKnownName: known }), null);
  assert.equal(ID.insulinPathFor({ compoundId: 'lyo_bpc157', name: 'BPC-157' }, { isKnownName: known }), null);
  assert.equal(ID.insulinPathFor({ name: '  ' }, { isKnownName: known }), null);
});

// ── the protocol assistant ──
test('assistant: asks under the conversation, Sim leaves for the insulin flow, a catalog insulin goes at once', () => {
  const AS = read('screens/components/ProtocolAssistant.js');
  assert.match(AS, /insulinPathFor\(\{ compoundId: conv\.draft\.compoundId[^}]*name: conv\.draft\.name \}/);
  assert.match(AS, /t\('ins_q_title'\)/);
  assert.match(AS, /t\('ins_q_yes'\)/);
  assert.match(AS, /t\('ins_q_no'\)/);
  assert.match(AS, /onFinish\('insulin'/);
  const PS = read('screens/ProtocolsScreen.js');
  const fn = PS.slice(PS.indexOf('function finishAssistantInsulin(result)'), PS.indexOf('function finishAssistant(kind, result)'));
  assert.match(fn, /openInsulinFlow\(startFromName\(/);
  assert.doesNotMatch(fn, /applyForm/, 'no form fill: the insulin path skips vial, syringe and dose');
  assert.match(PS, /kind === 'insulin' \? finishAssistantInsulin\(result\)/);
});

// ── the onboarding ──
const TYPED = (name) => D.typedCompound(null, name, ['peptides']);

test('onboarding: a typed catalog insulin is an insulin at once; an unknown name only after Sim', () => {
  assert.equal(D.isInsulinDraft(TYPED('Lantus')), true);
  const unk = TYPED('Xultophy 100');
  assert.equal(D.isInsulinDraft(unk), false);
  assert.equal(D.insulinQuestionFor(unk, { isKnownName: known }), true);
  const yes = D.markInsulin(unk, true);
  assert.equal(D.isInsulinDraft(yes), true);
  assert.equal(D.insulinQuestionFor(yes, { isKnownName: known }), false);
  const no = D.markInsulin(unk, false);
  assert.equal(D.isInsulinDraft(no), false);
  assert.equal(D.insulinQuestionFor(no, { isKnownName: known }), false, 'Nao: the question goes away');
  assert.equal(D.insulinQuestionFor(TYPED('Lantus'), { isKnownName: known }), false);
  assert.equal(D.insulinQuestionFor(D.pickCompound(null, { base: 'bpc157', label: 'BPC-157', forms: { recon: 'lyo_bpc157' } }), { isKnownName: known }), false);
});

test('onboarding: an insulin skips How it comes, Vial, Frequency and Start', () => {
  const steps = S.activeSteps({ signedIn: false, protocol: D.markInsulin(TYPED('Xultophy 100'), true) });
  for (const x of ['form', 'vial', 'frequency', 'start']) assert.ok(!steps.includes(x), x);
  assert.ok(steps.includes('compound') && steps.includes('ready') && steps.includes('about'));
  assert.ok(S.canContinue('compound', { protocol: D.markInsulin(TYPED('Xultophy 100'), true) }));
  const b = S.activeSteps({ mode: 'builder', protocol: D.markInsulin(TYPED('Xultophy 100'), true) });
  assert.deepEqual(b, ['compound', 'ready']);
  assert.ok(S.activeSteps({ signedIn: false, protocol: TYPED('BPC-157') }).includes('vial'), 'other protocols unchanged');
});

test('onboarding: the ready summary of an insulin has no vial, dose or frequency row', () => {
  const rows = D.summaryRows(D.markInsulin(TYPED('Xultophy 100'), true), { t: (k) => k, language: 'en', timeFormat: 'auto', now: new Date(), weekdayName: () => '', dateText: () => '' });
  assert.deepEqual(rows.map((r) => r.key), ['compound']);
});

const NOW = Date.parse('2026-12-12T15:00:00.000Z');
function memStorage() { const m = new Map(); return { m, getItem: async (k) => (m.has(k) ? m.get(k) : null), setItem: async (k, v) => { m.set(k, String(v)); }, removeItem: async (k) => { m.delete(k); } }; }
async function setup(protocol, { active = 0, hasInsulin = false, limit = 1 } = {}) {
  const store = D.createDraftStore(memStorage());
  await store.save({ help: [], language: 'pt', protocol, handoffAt: '2026-12-12T14:50:00.000Z' }, '2026-12-12T14:40:00.000Z');
  const rows = { protocols: [], vials: [], after: [] };
  const deps = {
    store, limit, activeCount: () => active, hasInsulin: () => hasInsulin, premium: async () => false,
    findSince: () => null, withTransaction: (fn) => fn(), frequencyLabel: () => 'daily',
    save: { insertProtocol: (row) => { rows.protocols.push(row); return rows.protocols.length; }, insertVial: (r) => { rows.vials.push(r); return 9; }, protocolPayload, parseDecimal, dosesPerVial, rtuVialFields },
    past: { getProtocolById: () => null, getVialById: () => null, updateProtocol() {}, updateVial() {}, pastStartAsk, pastStartWrites, historyQuestion: () => true },
    after: (id) => rows.after.push(id),
  };
  return { rows, deps };
}

test('onboarding save: an insulin draft is one insulin protocols row, no vial, no dose, reminders planned', async () => {
  const { rows, deps } = await setup(D.markInsulin(TYPED('Lantus'), true));
  const r = await A.applyDraft({ user: { id: 'u1', created_at: '2026-12-12T14:55:00.000Z' }, nowMs: NOW }, deps);
  assert.equal(r.action, 'inserted');
  assert.equal(rows.protocols.length, 1);
  const p = rows.protocols[0];
  assert.equal(p.user_id, 'u1'); assert.equal(p.name, 'Lantus'); assert.equal(p.is_insulin, 1); assert.equal(p.insulin_kind, 'basal');
  assert.equal(p.dose, null); assert.equal(p.type, 'rtu');
  assert.equal(rows.vials.length, 0, 'no vial');
  assert.deepEqual(rows.after, [r.newId]);
});

test('onboarding save: an unknown insulin keeps its typed name, kind other', async () => {
  const { rows, deps } = await setup(D.markInsulin(TYPED('Xultophy 100'), true));
  await A.applyDraft({ user: { id: 'u1', created_at: '2026-12-12T14:55:00.000Z' }, nowMs: NOW }, deps);
  assert.equal(rows.protocols[0].name, 'Xultophy 100'); assert.equal(rows.protocols[0].insulin_kind, 'other');
});

test('onboarding save: a second insulin over an existing diary is never refused at the free limit (DI-8)', async () => {
  const { rows, deps } = await setup(D.markInsulin(TYPED('Humalog'), true), { active: 1, hasInsulin: true, limit: 1 });
  const r = await A.applyDraft({ user: { id: 'u1', created_at: '2020-01-01T00:00:00.000Z' }, nowMs: NOW }, deps);
  assert.equal(r.action, 'ask', 'an existing account is asked to keep it, not refused with the limit');
  const k = await A.keepDraft({ user: { id: 'u1' }, nowMs: NOW, draft: r.draft }, deps);
  assert.equal(k.action, 'inserted'); assert.equal(rows.protocols.length, 1);
});

test('onboarding screen: the question under the compound step, same words as the form; builder and sign-up share it', () => {
  const OS = read('screens/components/OnboardingProtocolSteps.js');
  assert.match(OS, /insulinQuestionFor\(/);
  assert.match(OS, /t\('ins_q_title'\)/);
  assert.match(OS, /markInsulin\(/);
  assert.doesNotMatch(OS.slice(OS.indexOf('function InsulinQuestion')), /#[0-9a-fA-F]{3,8}\b|'(white|black)'/);
});
