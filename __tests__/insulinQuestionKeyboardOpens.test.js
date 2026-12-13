'use strict';
// New-protocol form: when the keyboard opens AFTER "E uma insulina?" (or the suggestions) is already on screen,
// nothing scrolled it back into view: the effect only ran when the question or the suggestions flipped. The
// keyboard opening on the name step with one of them showing scrolls the name block again.
const test = require('node:test');
const assert = require('node:assert/strict');
const { nameBlockScrollOnKeyboard } = require('../lib/editorScroll');
const { read } = require('./helpers/extractFn');

const base = { showModal: true, insQShown: true, suggShown: false, editingId: null, step: 1, kbOpen: true };

test('keyboard open on the name step with the question (or the suggestions) shown: scroll again', () => {
  assert.equal(nameBlockScrollOnKeyboard(base), true);
  assert.equal(nameBlockScrollOnKeyboard({ ...base, insQShown: false, suggShown: true }), true);
});

test('never: keyboard down, nothing shown, another step (the dose field), an edit, the sheet closed', () => {
  assert.equal(nameBlockScrollOnKeyboard({ ...base, kbOpen: false }), false);
  assert.equal(nameBlockScrollOnKeyboard({ ...base, insQShown: false }), false);
  assert.equal(nameBlockScrollOnKeyboard({ ...base, step: 3 }), false);
  assert.equal(nameBlockScrollOnKeyboard({ ...base, editingId: 7 }), false);
  assert.equal(nameBlockScrollOnKeyboard({ ...base, showModal: false }), false);
});

test('the sheet runs it when the keyboard opens, after the sheet has re-laid out under the keyboard', () => {
  const PS = read('screens/ProtocolsScreen.js');
  assert.match(PS, /const kbOpen = !!editorKb\.lift;/);
  assert.match(PS, /if \(!nameBlockScrollOnKeyboard\(\{ showModal, insQShown, suggShown, editingId, step, kbOpen \}\)\) return;\s*const id = setTimeout\(scrollNameBlock, 260\);[\s\S]*?\}, \[kbOpen\]\);/);
});
