'use strict';
// iPhone SE at the largest accessibility text size (AX5), 2026-12-18: in "Folha para a consulta" the foot buttons grew
// with the text: "Exportar CSV" ran over "PDF" and the Premium tag left the right edge; "Fechar" took half the top bar.
// The bars (top bar and foot buttons) stop growing at 1.4x, as the other bars of the app do.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '../screens/components/InsulinConsultSheet.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

test('top bar and foot buttons of the consultation sheet are capped at 1.4x', () => {
  assert.match(src, /const BAR_MAX_SCALE = 1\.4;/);
  for (const st of ['s\\.close', 's\\.navTitle', 's\\.btnPrimaryText', 's\\.btnSecondaryText', 's\\.tagText']) {
    const m = src.match(new RegExp('<WholeWordText style=\\{' + st + '\\}[^>]*>'));
    assert.ok(m, st + ' found');
    assert.match(m[0], /maxScale=\{BAR_MAX_SCALE\}/, st);
  }
});
