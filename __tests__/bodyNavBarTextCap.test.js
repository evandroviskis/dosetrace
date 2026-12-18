'use strict';
// Found on the iPhone SE simulator 2026-12-18 at Accessibility extra large text: the Body screens' nav row (back link
// and the actions: Folha para a consulta, Exportar, upload) grew with the text, so the back link filled half the row
// and the action drew in a narrow strip of three lines, the icons small and crowded beside it. Like the other bars
// (Settings sheets, search top row, legal reader) the nav row stops growing at 1.4x; the page below still grows.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '../screens/BodyScreen.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

test('the Body nav row (back link and its actions) stops growing at 1.4x', () => {
  assert.match(src, /const NAV_MAX_SCALE = 1\.4;/);
  for (const st of ['backText', 'txtBtnText', 'addBtnText']) {
    const all = [...src.matchAll(new RegExp(`<WholeWordText style=\\{s\\.${st}\\}([^>]*)>`, 'g'))];
    assert.ok(all.length > 0, st);
    for (const m of all) assert.match(m[1], /maxScale=\{NAV_MAX_SCALE\}/, `${st}: ${m[0]}`);
  }
});
