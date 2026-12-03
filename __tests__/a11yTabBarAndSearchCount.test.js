'use strict';
// Found on the iPhone simulator accessibility tree 2026-12-03 (+qa, pt, Escuro, text size large), test first:
// 1. Glass tab bar (components/GlassTabBar): the tabs carried role "tab" with no tab-bar container. iOS has no
//    trait for "tab", so each tab reached VoiceOver with no trait at all (type Other, only "selected"): it would
//    say just "Hoje". Fix, as UIKit's own tab bar: on iOS the bar is a "tabbar" container (UIAccessibilityTraitTabBar,
//    VoiceOver reads its children as "tab, 1 of 5") and each tab a button; on Android the bar is a "tablist" and each
//    tab a "tab" (TalkBack: "tab list", "tab", "selected"). Every tab keeps accessibilityState selected.
// 2. App search group header (screens/AppSearchScreen): the count was a separate bare number ("6"). The header
//    is now one element, header trait kept, read as "Hoje, 6 resultados" with the plural strings already used
//    for the announced count (search_count / search_count_one, six languages).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const code = (f) => read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const tbSrc = read('lib/tabBarStyle.js');
const { code: tbCode } = babel.transformSync(tbSrc, { presets: [], plugins: ['@babel/plugin-transform-modules-commonjs'], babelrc: false, configFile: false });
const tbMod = { exports: {} }; new Function('module', 'exports', 'require', tbCode)(tbMod, tbMod.exports, require);
const T = tbMod.exports;
const trMod = { exports: {} };
new Function('module', 'exports', read('i18n/translations.js').replace(/export\s+const/g, 'const') + '\nmodule.exports = { translations };')(trMod, trMod.exports);
const tr = trMod.exports.translations;
const { isOne } = require('../lib/plural');
const S = require('../lib/appSearch');

test('tab bar roles: iOS = tabbar container + button tabs (as UIKit), Android = tablist + tab', () => {
  assert.equal(typeof T.tabBarRoles, 'function', 'lib/tabBarStyle exports tabBarRoles(os)');
  assert.deepEqual(T.tabBarRoles('ios'), { bar: 'tabbar', tab: 'button' });
  assert.deepEqual(T.tabBarRoles('android'), { bar: 'tablist', tab: 'tab' });
});

test('GlassTabBar: the capsule carries the container role, each tab its role and its selected state', () => {
  const bar = code('components/GlassTabBar.js');
  assert.match(bar, /const roles = tabBarRoles\(Platform\.OS\);/);
  assert.match(bar, /accessibilityRole=\{roles\.bar\}/, 'the bar is the tab container');
  assert.match(bar, /accessibilityRole=\{roles\.tab\} accessibilityState=\{\{ selected: focused \}\}/, 'each tab: role + selected');
  assert.doesNotMatch(bar, /accessibilityRole="tab"/, 'no bare "tab" role (no trait on iOS)');
});

test('search group header: one element, header trait, "Hoje, 6 resultados" in the six languages', () => {
  assert.equal(typeof S.groupHeaderLabel, 'function', 'lib/appSearch exports groupHeaderLabel');
  const t = (lang) => (k) => tr[lang][k];
  assert.equal(S.groupHeaderLabel('Hoje', 6, t('pt'), isOne(6, 'pt')), 'Hoje, 6 resultados');
  assert.equal(S.groupHeaderLabel('Evolução', 1, t('pt'), isOne(1, 'pt')), 'Evolução, 1 resultado');
  assert.equal(S.groupHeaderLabel('Today', 2, t('en'), isOne(2, 'en')), 'Today, 2 results');
  assert.equal(S.groupHeaderLabel('Today', 1, t('en'), isOne(1, 'en')), 'Today, 1 result');
  assert.equal(S.groupHeaderLabel('Hoy', 3, t('es'), isOne(3, 'es')), 'Hoy, 3 resultados');
  assert.equal(S.groupHeaderLabel("Aujourd'hui", 0, t('fr'), isOne(0, 'fr')), "Aujourd'hui, 0 résultat");
  assert.equal(S.groupHeaderLabel('Heute', 4, t('de'), isOne(4, 'de')), 'Heute, 4 Treffer');
  assert.equal(S.groupHeaderLabel('Oggi', 1, t('it'), isOne(1, 'it')), 'Oggi, 1 risultato');
  // No count (the shortcuts block): the title alone.
  assert.equal(S.groupHeaderLabel('Atalhos', null, t('pt'), false), 'Atalhos');

  const s = code('screens/AppSearchScreen.js');
  // The row is one accessible header element with the full label; the number is not read on its own.
  assert.match(s, /<View style=\{s\.lab\} accessible accessibilityRole="header" accessibilityLabel=\{groupHeaderLabel\(label, count, t, isOne\(count, language\)\)\}>/);
  assert.doesNotMatch(s, /accessibilityRole="header">\{label\}/, 'the header role sits on the row, not on the title alone');
});
