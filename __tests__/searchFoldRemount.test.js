'use strict';
// AS-18 / BK-10, Fold emulator 2026-12-02 (docs/evidence/app-search/fold-simulado-*.png): with the app
// search open as the right page of Ajustes and text typed, folding showed Ajustes with no search page;
// unfolding brought it back. BK-10: folding with an item open on the right shows it as a pushed screen.
// Cause: Ajustes, Meus protocolos and Corpo draw their phone header and their book header in two
// different trees, each with its own SearchCorner. Folding unmounts the book one and mounts the phone
// one, whose "was it a book?" memory starts at false, so the fold was never seen and the search stayed
// as the hidden right-page selection. The rule is now on the state, not on a remembered transition: one
// column with the search as the right page = move it to the phone search screen.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { foldMovesSearch } = require('../lib/searchCorner');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

test('AS-18 / BK-10: one column with the search as the right page moves it to the phone search', () => {
  assert.equal(foldMovesSearch({ book: false, sel: 'search' }), true, 'folded with the search open');
  assert.equal(foldMovesSearch({ book: true, sel: 'search' }), false, 'unfolded: it is the right page');
  assert.equal(foldMovesSearch({ book: false, sel: 'account' }), false, 'another right page');
  assert.equal(foldMovesSearch({ book: false, sel: null }), false);
});

test('AS-18 / BK-10: a SearchCorner mounted after the fold (Ajustes, Meus protocolos, Corpo) still moves the search', () => {
  const corner = read('components/SearchCorner.js');
  assert.match(corner, /if \(foldMovesSearch\(\{ book, sel \}\)\) \{\s*clearSelection\(tab\);\s*if \(navigation\.isFocused\(\)\) navigation\.navigate\('AppSearch', \{ from: tab, keep: true \}\);\s*\}\s*\}, \[book, sel\]\);/);
  assert.doesNotMatch(corner, /wasBook/, 'no remembered transition: a remounted corner never saw it');
  // The three tabs that draw two headers (the reason the transition was lost) still draw the corner in both.
  for (const f of ['screens/SettingsScreen.js', 'screens/ProtocolsScreen.js', 'screens/BodyScreen.js']) {
    assert.ok((read(f).match(/<SearchCorner /g) || []).length >= 2, f);
  }
});
