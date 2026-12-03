'use strict';
// Found on the iPhone simulator 2026-12-03 at the largest text size (AS-22 pass, +qa, pt and de):
// the language window (opened from a search hit) drew its title "Idioma" one letter per line and cut
// the code tiles (E-N, D-E); the My Protocols cards split "Protoko / lle" and "Protoco / los".
// A word never breaks inside itself (coordinator 2026-11-04); sheet bars stop growing at 1.4x as the
// search's top row (TOP_ROW_MAX_SCALE) and the system bars do.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const code = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

test('sheet bars in Settings stop growing at 1.4x: title, Done / Save and Cancel', () => {
  const s = code('screens/SettingsScreen.js');
  assert.match(s, /const NAV_MAX_SCALE = 1\.4;/);
  for (const st of ['modalTitle', 'modalClose', 'modalCancel']) {
    const all = [...s.matchAll(new RegExp(`<Text style=\\{s\\.${st}\\}([^>]*)>`, 'g'))];
    assert.ok(all.length > 0, st);
    for (const m of all) assert.match(m[1], /maxFontSizeMultiplier=\{NAV_MAX_SCALE\}/, `${st}: ${m[0]}`);
  }
});

test('the language code tile grows with its text (no fixed 40 x 40 box that cuts EN, DE)', () => {
  const tile = code('screens/SettingsScreen.js').match(/\n\s*langCode: (\{[^}]*\})/)[1];
  assert.doesNotMatch(tile, /\bwidth: 40\b|\bheight: 40\b/, tile);
  assert.match(tile, /minWidth: 40/);
  assert.match(tile, /minHeight: 40/);
});

test('My Protocols cards: the card titles keep their words whole (WholeWordText caps them where the longest word fits)', () => {
  const p = code('screens/ProtocolsScreen.js');
  assert.match(p, /<WholeWordText style=\{s\.heroTitle\}>\{t\('today_protocols'\)\}<\/WholeWordText>/);
  assert.match(p, /<WholeWordText style=\{s\.heroTitle\}>\{t\('log_title'\)\}<\/WholeWordText>/);
  const w = code('components/WholeWordText.js');
  assert.match(w, /wordCap\(\{ boxWidth, wordWidth, fontScale \}\)/);
  assert.match(w, /maxFontSizeMultiplier=\{shownCap \|\| maxScale\}/); // the cap, or its group's (fontScaleChange)
  assert.match(w, /<WordsMeasure key=\{`w\$\{fontScale\}`\} title=\{text\} style=\{measured\} onWords=\{onWords\} maxScale=\{maxScale\} \/>/);
  assert.match(w, /shownCap == null \? w !== boxWidth : w > boxWidth/, 'a box that hugs its text never spirals the cap down');
  const { wordCap } = require('../lib/searchCorner');
  assert.equal(wordCap({ boxWidth: 300, wordWidth: 200, fontScale: 3 }), null, 'fits: no cap');
  assert.equal(wordCap({ boxWidth: 300, wordWidth: null, fontScale: 3 }), null, 'not measured yet');
  const c = wordCap({ boxWidth: 290, wordWidth: 330, fontScale: 3.12 });
  assert.ok(Math.abs(c - 3.12 * 0.98 * 290 / 330) < 1e-9, String(c));
  assert.equal(wordCap({ boxWidth: 100, wordWidth: 400, fontScale: 3 }), 1, 'never under the default size');
});

test('the legal reader (opened at a search hit): the bar stops at 1.4x, the title, headings and paragraphs keep their words whole ("Datenschut / zrichtlinie" at the largest size)', () => {
  const l = code('components/LegalModal.js');
  assert.match(l, /import WholeWordText from '\.\/WholeWordText';/);
  assert.match(l, /<WholeWordText style=\{s\.modalTitle\} maxScale=\{NAV_MAX_SCALE\} numberOfLines=\{2\} adjustsFontSizeToFit minimumFontScale=\{0\.8\}>\{title\}<\/WholeWordText>/);
  assert.match(l, /<Text style=\{s\.modalClose\} maxFontSizeMultiplier=\{NAV_MAX_SCALE\}/);
  assert.match(l, /<WholeWordText key=\{i\} onLayout=\{anchor != null \? onBlockLayout\(i\) : undefined\} style=\{\[s\.legalHeading, i === 0 && s\.legalHeadingFirst\]\} accessibilityRole="header">\{b\.text\}<\/WholeWordText>/);
  assert.match(l, /<WholeWordText key=\{i\} onLayout=\{anchor != null \? onBlockLayout\(i\) : undefined\} style=\{s\.legalText\} words=\{b\.text\}>\{paragraph\(b, i\)\}<\/WholeWordText>/);
  assert.match(l, /const NAV_MAX_SCALE = 1\.4;/);
});
