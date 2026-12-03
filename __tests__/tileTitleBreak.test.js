'use strict';
// How-to recording on the open Fold, 2026-11-30 (Ads session): in German the My body card title
// "Laborwerte-Tagebuch" broke inside a word ("Laborwerte-Tag / ebuch"). Android reads a hyphenated
// compound as one word and, when it does not fit the tile, cuts it anywhere. The tile title now gets a
// break opportunity (zero-width space) right after each hyphen, so it wraps as "Laborwerte- / Tagebuch".
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { breakAfterHyphens } = require('../lib/textBreaks');
const T = (() => { const m = require('../i18n/translations.js'); return m.translations || m.default || m; })();

const ZW = '​';

test('a hyphenated compound gets a break opportunity after each hyphen', () => {
  assert.equal(breakAfterHyphens('Laborwerte-Tagebuch'), `Laborwerte-${ZW}Tagebuch`);
  assert.equal(breakAfterHyphens('Impf-Tagebuch'), `Impf-${ZW}Tagebuch`);
  assert.equal(breakAfterHyphens('a-b-c'), `a-${ZW}b-${ZW}c`);
});

test('text without a hyphen, empty or not a string is returned as is', () => {
  assert.equal(breakAfterHyphens('Diario delle analisi'), 'Diario delle analisi');
  assert.equal(breakAfterHyphens(''), '');
  assert.equal(breakAfterHyphens(null), null);
  assert.equal(breakAfterHyphens(undefined), undefined);
});

test('running it twice adds nothing (no double break)', () => {
  const once = breakAfterHyphens('Laborwerte-Tagebuch');
  assert.equal(breakAfterHyphens(once), once);
});

test('a hyphen at the end or followed by a space gets no break mark', () => {
  assert.equal(breakAfterHyphens('Vor- und Nachteile'), 'Vor- und Nachteile');
  assert.equal(breakAfterHyphens('Labor-'), 'Labor-');
});

test('the German tile titles that are hyphenated compounds come out breakable', () => {
  for (const k of ['body_card_labs_title', 'body_card_vax_title']) {
    const v = T.de[k];
    if (v.includes('-')) assert.ok(breakAfterHyphens(v).includes(`-${ZW}`), `${k}: ${v}`);
  }
});

test('DashTile renders its title through breakAfterHyphens', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'screens', 'components', 'DashTile.js'), 'utf8');
  assert.match(src, /require\('\.\.\/\.\.\/lib\/textBreaks'\)|from '\.\.\/\.\.\/lib\/textBreaks'/);
  assert.match(src, /<(?:Text|WholeWordText) style=\{s\.tileTitle\}[^>]*>\{breakAfterHyphens\(title\)\}<\/(?:Text|WholeWordText)>/);
});

test('the lab journal page titles use the same break (same word, larger type)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'screens', 'BodyScreen.js'), 'utf8');
  const n = (src.match(/\{breakAfterHyphens\(t\('body_card_labs_title'\)\)\}/g) || []).length;
  assert.equal(n, 2);
});
