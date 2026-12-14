'use strict';
// Review 2026-12-13: the silent push to a replaced phone is best effort (iOS drops it when the app was swiped away
// or in Low Power Mode), so the privacy policy must not promise that notifications to a replaced phone stop. In
// every language it says it tries to, and that it may not always work.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '..', 'i18n', 'translations.js'), 'utf8');
const bodies = src.split('\n').filter((l) => /^\s+settings_privacy_body:/.test(l));

const OLD = [
  /and to stop notifications to a phone that was replaced\./,
  /y para dejar de enviar notificaciones a un teléfono que fue sustituido\./,
  /e para deixar de enviar notificações a um celular que foi substituído\./,
  /et pour ne plus envoyer de notifications à un téléphone remplacé\./,
  /um einem ersetzten Smartphone keine Benachrichtigungen mehr zu schicken\./,
  /e per smettere di inviare notifiche a un telefono sostituito\./,
];
const BEST = [/best effort/, /mejor esfuerzo/, /nem sempre funcione|nem sempre funciona/, /pas toujours|sans garantie/, /nicht immer|ohne Gewähr/, /non sempre|senza garanzia/];

test('six privacy bodies; none promises that a replaced phone stops getting notifications', () => {
  assert.equal(bodies.length, 6);
  for (const re of OLD) assert.equal(bodies.some((b) => re.test(b)), false, String(re));
});

test('each language says it only tries and that it may not always work', () => {
  BEST.forEach((re, i) => assert.match(bodies[i], re, `language ${i}`));
});
