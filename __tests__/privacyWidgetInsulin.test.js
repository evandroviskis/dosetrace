'use strict';
// The privacy page names the insulin / glucose diary and the home-screen widget (2026-12-16), and the widget claims
// are the ones the code keeps: discreet mode default, snapshot without email / lab / weight / glucose / note.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

test('the website privacy page names insulin, glucose, blood pressure, other measures and the widget', () => {
  const html = read('web/privacy-policy.html').toLowerCase();
  for (const w of ['insulin', 'glucose', 'widget', 'discreet mode', 'app group', 'blood pressure', 'systolic', 'diastolic', 'pulse', 'other measures', 'deleted with delete account']) assert.ok(html.includes(w), w);
  assert.match(html, /deleted when you sign out/);
  assert.match(html, /sends nothing off your phone/);
  assert.doesNotMatch(html, /encrypted on (your|the) (phone|device)/);
});

test('the code keeps the widget privacy claims', () => {
  const data = read('lib/widgetData.js');
  assert.match(data, /discreet: input\.showName !== true/);
  assert.match(read('lib/widgetRuntime.js'), /showName: profile\.widgetShowName === true/);
});

// DM-28 (docs/specs/diario-medicoes.md): the app policy in six languages and the legal copies say the same about the measurements.
test('DM-28: the app policy (6 languages) and the legal copies name blood pressure and other measures and the deletion with Excluir conta', () => {
  const src = read('i18n/translations.js');
  for (const w of ['blood pressure', 'presión arterial', 'pressão arterial', 'tension artérielle', 'Blutdruck', 'pressione arteriosa', 'Delete account', 'Eliminar cuenta', 'Excluir conta', 'Supprimer le compte', 'Konto löschen', 'Elimina account']) assert.ok(src.includes(w), w);
  assert.match(read('docs/legal/privacy-policy-2026-10.md'), /other measures you type[\s\S]*deleted with Delete account/);
  assert.match(read('docs/legal/privacy-policy-2026-10.pt.md'), /pressão arterial[\s\S]*outras medidas[\s\S]*removido com Excluir conta/);
});
