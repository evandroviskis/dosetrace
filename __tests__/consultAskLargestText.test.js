'use strict';
// iPhone SE at the largest accessibility text size (AX5), 2026-12-18: the question "Quantos dias exportar?" grew
// taller than the screen; its last choice and the Continuar button ran past the bottom edge and could not be reached.
// The sheet never grows past the window: the choices scroll, the title bar and Continuar stay.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '../screens/components/InsulinConsultSheet.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const ask = src.slice(src.indexOf('{!asked ? ('), src.indexOf('<DTSheet config={problem}'));

test('the days question caps its height and scrolls the choices above a pinned Continuar', () => {
  assert.match(ask, /maxHeight: '92%'/);
  const iScroll = ask.indexOf('<ScrollView');
  const iList = ask.indexOf('radioList');
  const iBtn = ask.indexOf("t('ins_continue')");
  assert.ok(iScroll > 0 && iScroll < iList, 'the choices are inside the scroll view');
  assert.ok(ask.indexOf('</ScrollView>') < iBtn, 'Continuar is outside it');
  assert.match(ask, /s\.btnPrimary, s\.askBtn/);
  assert.match(src, /askBtn: \{ flex: 0, flexShrink: 0 \}/);
  assert.match(src, /askScroll: \{ flexGrow: 0, flexShrink: 1 \}/);
});
