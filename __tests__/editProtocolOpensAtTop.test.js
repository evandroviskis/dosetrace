'use strict';
// iPhone 2026-12-12: "Editar protocolo" opened already scrolled (type cards under the step bar, "Qual e o
// composto?" hidden). Cause: openEdit shows the compound list with the saved name (showSuggestions), and the
// effect that brings the name block into view when the suggestions show scrolled the sheet down. Editing an
// existing protocol must open at the top; the scroll stays for a new protocol while the person types.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { nameBlockScrollWanted } = require('../lib/editorScroll');

test('new protocol: the name block scrolls into view when suggestions or the insulin question show', () => {
  assert.equal(nameBlockScrollWanted({ showModal: true, insQShown: false, suggShown: true, editingId: null }), true);
  assert.equal(nameBlockScrollWanted({ showModal: true, insQShown: true, suggShown: false, editingId: null }), true);
});

test('edit: never scrolled on open (editingId set), and nothing while the sheet is closed or nothing shows', () => {
  assert.equal(nameBlockScrollWanted({ showModal: true, insQShown: false, suggShown: true, editingId: 7 }), false);
  assert.equal(nameBlockScrollWanted({ showModal: false, insQShown: false, suggShown: true, editingId: null }), false);
  assert.equal(nameBlockScrollWanted({ showModal: true, insQShown: false, suggShown: false, editingId: null }), false);
});

test('the sheet effect uses the rule and the edit open scrolls to the top', () => {
  const PS = fs.readFileSync(path.join(__dirname, '..', 'screens', 'ProtocolsScreen.js'), 'utf8');
  assert.match(PS, /if \(!nameBlockScrollWanted\(\{ showModal, insQShown, suggShown, editingId \}\)\) return;/);
  assert.match(PS, /\}, \[insQShown, suggShown, showModal, editingId\]\);/);
});
