'use strict';
// "E uma insulina?" (DI-9) under the name field: with the keyboard up the sheet's visible part is short (iPhone Duo
// 2026-12-13: Sim / Nao sat half behind the footer, so the question went unseen and Proximo ran past it). The name
// block scrolls to the top when it fits; when the question would end below the visible part, the sheet scrolls just
// far enough for the whole question to show.
const test = require('node:test');
const assert = require('node:assert/strict');
const { read } = require('./helpers/extractFn');
const { nameBlockScrollY } = require('../lib/editorScroll');

test('F: the name block goes to the top when block and question fit the visible part', () => {
  assert.equal(nameBlockScrollY({ nameTop: 400, questionBottom: 700, viewHeight: 500 }), 392);
});

test('F: when the question would end below the visible part, scroll until its bottom shows', () => {
  assert.equal(nameBlockScrollY({ nameTop: 400, questionBottom: 1000, viewHeight: 500 }), 508);
});

test('F: no question measured yet, or no view height: the old rule (name block to the top)', () => {
  assert.equal(nameBlockScrollY({ nameTop: 400, questionBottom: 0, viewHeight: 500 }), 392);
  assert.equal(nameBlockScrollY({ nameTop: 400, questionBottom: 1000, viewHeight: 0 }), 392);
  assert.equal(nameBlockScrollY({ nameTop: 3, questionBottom: 0, viewHeight: 0 }), 0);
});

test('F: ProtocolsScreen measures the name block and the question against the scroll content and uses the rule', () => {
  const PS = read('screens/ProtocolsScreen.js');
  assert.match(PS, /nb\.measureLayout\(inner,/);
  assert.match(PS, /q\.measureLayout\(inner, \(qx, qy, qw, qh\) => go\(qy \+ qh\)/);
  assert.match(PS, /nameBlockScrollY\(\{ nameTop: ny, questionBottom: qb, viewHeight: editorViewH\.current \}\)/);
  assert.match(PS, /ref=\{insQRef\} onLayout=\{\(\) => \{ setTimeout\(scrollNameBlock, 200\); \}\}/); // measured after it draws: scrolls again
  assert.match(PS, /ref=\{nameBlockRef\}/);
  assert.match(PS, /editorViewH\.current = e\.nativeEvent\.layout\.height/);
});
