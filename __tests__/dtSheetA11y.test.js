'use strict';
// Found 2026-12-03 reading the iOS accessibility tree of "Link expirado" (panel 219) on the iPhone simulator:
// the whole DTSheet was ONE button, 440 x 611 pt, labelled "Link expirado, Este link expirou…, E-mail, Use o
// e-mail mais recente…, Enviar novo link, Agora não". The scrim and the card are Pressables, and a Pressable is
// an accessibility element by default, so VoiceOver could not reach the field or either button on its own.
// The scrim and the card are containers only (accessible={false}); the card stays the modal view and the
// VoiceOver escape gesture closes the sheet the way a tap outside does.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '..', 'screens', 'components', 'ProtocolParts.js'), 'utf8');

test('DSA-1: DTSheet scrim and card are not accessibility elements; the field and every button are reachable', () => {
  const sheet = src.slice(src.indexOf('export function DTSheet'), src.indexOf('<Modal visible={open}', src.indexOf('export function DTSheet')));
  const scrim = sheet.match(/<Pressable style=\{\[s\.scrim, \{ paddingBottom: centerGap \}\]\} onPress=\{dismiss\}([^>]*)>/);
  assert.ok(scrim, 'the scrim');
  assert.match(scrim[1], /accessible=\{false\}/);
  assert.doesNotMatch(scrim[1], /accessibilityRole="button"/, 'a role on a container makes it one button again');
  const card = sheet.match(/<Pressable style=\{\[s\.sheet, maxHeight \? \{ maxHeight \} : null\]\} onPress=\{\(\) => \{\}\}([^>]*)>/);
  assert.ok(card, 'the card');
  assert.match(card[1], /accessible=\{false\}/);
  assert.match(card[1], /accessibilityViewIsModal/);
  assert.match(card[1], /onAccessibilityEscape=\{dismiss\}/);
});
