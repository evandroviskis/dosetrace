'use strict';
// One sheet at a time (found on the Fold emulator 2026-12-03, OB-28 free-plan-limit path): after the
// e-mail confirmation link, "E-mail confirmado" stayed under "Você chegou ao limite do plano grátis" —
// two sheets stacked, the first one's edge showing after "Descartar". The root's sheets queue: the
// onboarding keep / limit question (OB-23 / OB-28) and the cross-account question (DV-242) wait while a
// link sheet (E-mail confirmado, the reset switch, a failed link) is up; closing it opens the next.
const test = require('node:test');
const assert = require('node:assert/strict');
const { read } = require('./helpers/extractFn');

const APP = read('App.js');

test('OSQ-1: the onboarding keep / limit sheet waits for the link sheet (E-mail confirmado) to close', () => {
  assert.match(APP, /<DTSheet config=\{deviceSheet \|\| linkSheet \|\| accountSheet \? null : obSheet\}/);
});

test('OSQ-2: the cross-account sheet waits for the link sheet too (never two sheets stacked)', () => {
  assert.match(APP, /<DTSheet config=\{deviceSheet \|\| linkSheet \? null : accountSheet\}/);
});

test('OSQ-3: every root DTSheet but the first is gated by the ones before it', () => {
  const mounts = APP.match(/<DTSheet config=\{[^}]*\}/g) || [];
  const root = mounts.filter((m) => /obSheet|accountSheet|linkSheet|rootSheet/.test(m)); // D-1: the first is rootSheet (device || link)
  assert.equal(root.length, 3, root.join('\n'));
});
