'use strict';
// DI-1, DI-2, DI-8, DI-9, DI-10, DI-12 (screens): the creation path is wired into the new-protocol window.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const PS = read('screens/ProtocolsScreen.js');
const FLOW = read('screens/components/InsulinCreateFlow.js');

test('DI-1: a fourth card "Insulina" next to the three existing ones (unchanged), new protocols only', () => {
  assert.match(PS, /\{ val: 'recon', icon: 'type_vial', label: t\('protocols_lyophilized'\), sub: t\('protocols_mix_with_water'\) \},\n\s+\{ val: 'rtu', icon: 'syringe', label: t\('protocols_rtu'\), sub: t\('protocols_pre_mixed'\) \},\n\s+\{ val: 'oral', icon: 'type_capsule', label: t\('protocols_oral'\), sub: t\('protocols_supplement'\) \},/);
  assert.match(PS, /\.\.\.\(!editingId \? \[\{ val: 'insulin', icon: 'droplet', label: t\('ins_type_title'\), sub: t\('ins_type_sub'\) \}\] : \[\]\)/);
  assert.match(PS, /if \(typeOpt\.val === 'insulin'\) \{ openInsulinFlow\(null\); return; \}/);
});

test('DI-2: the notice comes first unless this account saw it; Entendi records it', () => {
  assert.match(FLOW, /insulinNoticeSeen\(\)\.then\(\(seen\) => \{ if \(alive\) setStep\(seen \? after : 'notice'\); \}\)/);
  assert.match(FLOW, /dismissInsulinNotice\(\)/);
  assert.match(FLOW, /t\('ins_notice_ok'\)/);
});

test('DI-9 / DI-10: the question under the name field; a catalog insulin (picked or typed) always takes the insulin path', () => {
  assert.match(PS, /needsInsulinQuestion\(\{ compoundId, name: insQName \}, \{ isKnownName: isKnownCompoundName \}\)/);
  assert.match(PS, /openInsulinFlow\(startFromName\(\{ name: insQName \}, \{ catalogInsulinForName \}\)\)/, 'Sim: straight to the insulin path');
  assert.match(PS, /onPress=\{\(\) => setInsulinNo\(insQName\)\}/, 'Não: as today');
  assert.match(PS, /if \(!editingId && isCatalogInsulinId\(key\)\) \{ openInsulinFlow\(startFromName\(\{ compoundId: key \}, \{ catalogInsulinForName \}\)\); return; \}/);
  assert.match(PS, /if \(!editingId && catalogInsulinForName\(custom\)\) \{ openInsulinFlow/);
});

test('DI-12: the insulin path has no vial, concentration, syringe or dose field', () => {
  const code = FLOW.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
  for (const w of ['concentration', 'syringe', 'vial', 'protocols_dose', 'dosesPerVial']) assert.ok(!new RegExp(w, 'i').test(code), w);
});

test('DI-8 + privacy: creating insulins asks the free-plan rule with an insulin and fires no analytics event', () => {
  const fn = PS.slice(PS.indexOf('async function createInsulins(rows) {'), PS.indexOf('function closeWizard()') > PS.indexOf('async function createInsulins(rows) {') ? undefined : PS.indexOf('// ── ', PS.indexOf('async function createInsulins(rows) {')));
  const body = fn.slice(0, fn.indexOf('\n  }\n') + 4);
  assert.match(body, /freeLimitBlocks\(\{ protocols: list, adding: \{ is_insulin: 1 \}, limit: freeProtocolLimit\(user\) \}\)/);
  assert.ok(!/Analytics\./.test(body), 'no analytics for an insulin');
  assert.match(body, /afterProtocolChange\(\{ saved \}\)/, 'its reminders are planned');
});

test('DI-34: theme tokens only, no emoji, in the creation screens', () => {
  assert.doesNotMatch(FLOW, /#[0-9a-fA-F]{3,8}\b|'(white|black)'|rgba?\(/);
  assert.doesNotMatch(FLOW, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
});

test('review fix 4: several insulins are inserted in ONE transaction (all or none); reminders re-planned after the commit', () => {
  const i = PS.indexOf('async function createInsulins(rows) {');
  const body = PS.slice(i, PS.indexOf('\n  }\n', i) + 4);
  assert.match(body, /withImmediateTransaction\(\(\) => rows\.map\(\(row\) => insertProtocol\(\{ \.\.\.row, user_id: user\.id \}\)\)\)/);
  assert.ok(body.indexOf('withImmediateTransaction') < body.indexOf('afterProtocolChange'), 'planning only after the commit');
});

test('review fix 5: a free account at its limit sees Premium to START the diary (card / Sim), before the form; the save check stays as the net', () => {
  const i = PS.indexOf('async function openInsulinFlow(');
  assert.ok(i > 0, 'openInsulinFlow is async');
  const body = PS.slice(i, PS.indexOf('\n  }\n', i) + 4);
  assert.match(body, /await isOverFreeLimit\(\{ is_insulin: 1 \}\)/);
  assert.match(body, /promptUpgrade\(\)/);
  assert.ok(body.indexOf('promptUpgrade') < body.indexOf('setInsulinFlow'), 'before the form opens');
  assert.match(PS, /freeLimitBlocks\(\{ protocols: list, adding: \{ is_insulin: 1 \}, limit: freeProtocolLimit\(user\) \}\) && !\(await hasPremium\(\)\)/, 'the save check stays');
});

test('review fix 5b: at the limit, Premium opens ON TOP of the wizard (typed fields kept); closing it returns to the form, buying continues the insulin path with the name', () => {
  const i = PS.indexOf('async function openInsulinFlow(');
  const body = PS.slice(i, PS.indexOf('\n  }\n', i) + 4);
  assert.match(body, /if \(showModal\) \{ promptUpgrade\(\{ inWizard: true, resume: start \}\); return; \}/);
  assert.match(PS, /async function promptUpgrade\(\{ inWizard = false, resume = undefined \} = \{\}\)/);
  const p = PS.slice(PS.indexOf('async function promptUpgrade('), PS.indexOf('// DI-8 (docs/specs/diario-insulina.md): adding'));
  assert.match(p, /\(inWizard \? setWizSheet : setScreenSheet\)\(/);
  assert.match(p, /upgradeResumeRef\.current = \{ start: resume \}; setShowModal\(false\);/, 'hidden without reset: the form state stays');
  assert.match(PS, /upgradeResumeRef\.current = null;[\s\S]{0,300}await isOverFreeLimit\(\{ is_insulin: 1 \}\)[\s\S]{0,200}openInsulinFlow\(r\.start\)[\s\S]{0,80}setShowModal\(true\)/, 'on return: bought continues, otherwise the form comes back');
});

test('Android walk 1: createInsulins skips an active insulin; the picker marks it "Already in your diary" and does not toggle it', () => {
  const i = PS.indexOf('async function createInsulins(rows) {');
  const body = PS.slice(i, PS.indexOf('\n  }\n', i) + 4);
  assert.match(body, /rows = skipActiveInsulins\(rows, list\)/);
  assert.ok(body.indexOf('skipActiveInsulins') < body.indexOf('freeLimitBlocks'));
  assert.match(PS, /activeIds=\{activeInsulinKeys\(protocols\)\.ids\}/);
  assert.match(FLOW, /if \(!used\) toggle\(e\.id\)/);
  assert.match(FLOW, /t\('ins_pick_in_diary'\)/);
});
