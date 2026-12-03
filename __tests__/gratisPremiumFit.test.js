'use strict';
// Found on 2026-12-03 in the evidence of the "Leituras com IA" row (commit 07c54108) on the "Grátis e
// Premium" sheet and the paywall table:
//  (a) iPhone, German, normal text size: the column header "Kostenlos" broke as "Kostenlo / s" (62-pt
//      column; WholeWordText only stops GROWING, it never went under the default size);
//  (b) Android, German: the Premium cell of "Essensprotokoll mit KI" showed only "jeden" ("Tag" cut): the
//      bold value hugged its own width inside a centred cell, Android drew it a hair wider than it measured,
//      "Tag" went to a second line the box had no height for;
//  (c) one name for one thing: the paywall table said "Gratuito vs Premium" while the sheet says "Grátis e
//      Premium" (glossary of the 2026-11-30 text review: pt "plano grátis", never alternated with
//      "gratuito"; es "plan gratuito", it "piano gratuito").
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const code = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const T = (() => { const m = require('../i18n/translations.js'); return m.translations || m.default || m; })();
const L6 = ['pt', 'en', 'es', 'fr', 'de', 'it'];
const style = (src, k) => { const m = src.match(new RegExp(`\\n  ${k}: (\\{[^}]*\\})`)); assert.ok(m, k); return m[1]; };

test('GPF-1: a word that cannot fit its box even at the default size makes the text a little smaller (never under minScale), only where minScale is given', () => {
  const { wordShrink } = require('../lib/searchCorner');
  // "Kostenlos" (13 pt semibold, SF) ~64 pt in a 62-pt column at the default size
  const k = wordShrink({ boxWidth: 62, wordWidth: 64, fontScale: 1, minScale: 0.8 });
  assert.ok(Math.abs(k - 0.98 * 62 / 64) < 1e-9, String(k));
  assert.equal(wordShrink({ boxWidth: 62, wordWidth: 58, fontScale: 1, minScale: 0.8 }), null, 'fits: drawn as is');
  assert.equal(wordShrink({ boxWidth: 62, wordWidth: 64, fontScale: 1, minScale: undefined }), null, 'no minScale: unchanged behaviour');
  assert.equal(wordShrink({ boxWidth: 62, wordWidth: null, fontScale: 1, minScale: 0.8 }), null, 'not measured yet');
  assert.equal(wordShrink({ boxWidth: 20, wordWidth: 64, fontScale: 1, minScale: 0.8 }), 0.8, 'never under minScale');
  // a larger text size: the cap (wordCap) handles it while the word fits at or above the default size
  assert.equal(wordShrink({ boxWidth: 62, wordWidth: 70, fontScale: 1.3, minScale: 0.8 }), null);
  // a larger text size where even the default size is too wide: the cap stops at 1 and the size goes under it
  const big = wordShrink({ boxWidth: 62, wordWidth: 90, fontScale: 1.3, minScale: 0.8 });
  assert.ok(Math.abs(big - 1.3 * 0.98 * 62 / 90) < 1e-9, String(big));
  // a smaller system size (Android "small"): relative to what is drawn
  const small = wordShrink({ boxWidth: 62, wordWidth: 64, fontScale: 0.9, minScale: 0.8 });
  assert.ok(Math.abs(small - 0.98 * 62 / 64) < 1e-9, String(small));
  // measured again at the smaller size and corrected once (the font is wider when small)
  const { refineShrink } = require('../lib/searchCorner');
  assert.equal(refineShrink({ shrink: 0.95, boxWidth: 62, wordWidth: 60, minScale: 0.8 }), 0.95, 'fits at the shrink: kept');
  const r = refineShrink({ shrink: 0.95, boxWidth: 62, wordWidth: 63, minScale: 0.8 });
  assert.ok(Math.abs(r - 0.95 * 0.98 * 62 / 63) < 1e-9, String(r));
  assert.equal(refineShrink({ shrink: 0.82, boxWidth: 30, wordWidth: 63, minScale: 0.8 }), 0.8);
  assert.equal(refineShrink({ shrink: 0.95, boxWidth: 62, wordWidth: null, minScale: 0.8 }), 0.95, 'not measured yet');

  const w = code('components/WholeWordText.js');
  assert.match(w, /minScale = undefined/);
  assert.match(w, /wordShrink\(\{ boxWidth, wordWidth, fontScale, minScale \}\)/);
  assert.match(w, /refineShrink\(/);
  // the shrink scales the font size and the line height of the shown text
  assert.match(w, /fontSize: \(st\.fontSize \|\| 14\) \* k, \.\.\.\(st\.lineHeight \? \{ lineHeight: st\.lineHeight \* k \}/);
  assert.match(w, /const shrunkStyle = smaller\(flat, shrink\);/);
});

test('GPF-1b: the word measure ignores the text\'s own width (the header carries width: 62; measured inside it, "Kostenlos" wrapped and never read wider than the column, iPhone 2026-12-03)', () => {
  const sc = code('components/SearchCorner.js');
  const m = sc.match(/\n  text: (\{[^}]*\}),\n\}\);/);
  assert.ok(m, 'WordsMeasure text style');
  assert.match(m[1], /width: 'auto'/);
  assert.match(m[1], /maxWidth: '100%'/);
});

test('GPF-2: the Grátis e Premium sheet and the paywall table: headers and values keep their words whole (minScale) and fill their cell (no hugging box)', () => {
  const eo = code('screens/EntryOfferScreen.js');
  assert.match(eo, /<WholeWordText style=\{\[s\.cmpHead, s\.cmpFree\]\} minScale=\{CELL_MIN_SCALE\}>\{t\('eo_cmp_free'\)\}<\/WholeWordText>/);
  assert.match(eo, /<WholeWordText style=\{\[s\.cmpHead, s\.cmpCell, s\.cmpHeadPremium\]\} minScale=\{CELL_MIN_SCALE\}>\{t\('paywall_premium'\)\}<\/WholeWordText>/);
  assert.match(eo, /<WholeWordText style=\{\[s\.cmpAmount, premium && s\.cmpPremiumText\]\} minScale=\{CELL_MIN_SCALE\}>\{v\}<\/WholeWordText>/);
  assert.match(eo, /\nconst CELL_MIN_SCALE = 0\.8;/);
  assert.match(style(eo, 'cmpAmount'), /alignSelf: 'stretch'/, 'the value is laid out at the cell width, never at its own (Android cut "jeden Tag")');
  assert.match(style(eo, 'cmpAmount'), /textAlignVertical: 'center'/, 'measured on two lines, drawn on one ("todos los días", es, dt1): centred in its box');

  const pw = code('screens/PaywallScreen.js');
  assert.match(pw, /<WholeWordText style=\{\[s\.cmpHead, s\.cmpCell\]\} minScale=\{CELL_MIN_SCALE\}>\{t\('paywall_free'\)\}<\/WholeWordText>/);
  assert.match(pw, /<WholeWordText style=\{\[s\.cmpHead, s\.cmpCell, s\.cmpHeadPremium\]\} minScale=\{CELL_MIN_SCALE\}>\{t\('paywall_premium'\)\}<\/WholeWordText>/);
  assert.match(pw, /<WholeWordText style=\{s\.cmpAmount\} minScale=\{CELL_MIN_SCALE\}>\{r\.free\}<\/WholeWordText>/);
  assert.match(pw, /\nconst CELL_MIN_SCALE = 0\.8;/);
  assert.match(style(pw, 'cmpAmount'), /alignSelf: 'stretch'/);
  assert.match(style(pw, 'cmpAmount'), /textAlignVertical: 'center'/);
});

test('GPF-3: one name for one thing: the paywall table and the Grátis e Premium sheet use the same word for the free plan, in all 6 languages', () => {
  for (const l of L6) {
    const free = T[l].eo_cmp_free;
    assert.equal(T[l].paywall_free, free, `${l}: paywall column = sheet column`);
    assert.ok(T[l].paywall_free_vs_premium.startsWith(`${free} `), `${l}: paywall title "${T[l].paywall_free_vs_premium}"`);
    assert.ok(T[l].eo_cmp_title.startsWith(`${free} `), `${l}: sheet title "${T[l].eo_cmp_title}"`);
  }
  assert.equal(T.pt.eo_cmp_free, 'Grátis');
  assert.equal(T.pt.paywall_free_vs_premium, 'Grátis vs Premium');
  // the glossary (docs/review/revisao-textos-2026-11-30.md): es "plan gratuito", it "piano gratuito"
  assert.equal(T.es.eo_cmp_free, 'Gratuito');
  assert.equal(T.es.eo_cmp_title, 'Gratuito y Premium');
  assert.equal(T.it.eo_cmp_free, 'Gratuito');
  assert.equal(T.it.eo_cmp_title, 'Gratuito e Premium');
  // the paywall's first Premium line names the plan the same way ("plano grátis", never "gratuito")
  assert.equal(T.pt.paywall_feat_1, 'Tudo do plano grátis');
  // de said "Gratisversion" there while the offer says "kostenlose Version" and the table "Kostenlos" (iPhone 2026-12-03)
  assert.equal(T.de.paywall_feat_1, 'Alles aus der kostenlosen Version');
  assert.match(T.de.eo_free_link, /kostenlose Version/);
});

test('GPF-4: every row name of the Grátis e Premium sheet is drawn at the same size as "Leituras com IA" (no adjustsFontSizeToFit): on Android it drew the plain names at 85% next to the AI-scans name at 100% (Fold emulator, open and folded, pt, 2026-12-03); the paywall table already draws them as WholeWordText', () => {
  const eo = code('screens/EntryOfferScreen.js');
  const m = eo.match(/r\.detail \? \(([\s\S]*?)\) : \(([\s\S]*?)\)\}\n/);
  assert.ok(m, 'the two branches of the row name');
  assert.match(m[2], /<WholeWordText style=\{s\.cmpLabel\}>\{r\.label\}<\/WholeWordText>/);
  assert.doesNotMatch(m[2], /adjustsFontSizeToFit|minimumFontScale|numberOfLines/);
  assert.match(m[1], /<WholeWordText style=\{s\.cmpLabel\}>\{r\.label\}<\/WholeWordText>/, 'the same component and style in both branches');
});
