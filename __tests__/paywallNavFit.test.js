'use strict';
// Found on the Android emulator dt1 (1080x2340, density 450, 411 dp wide), German, largest text (font scale
// 1.3), pre-build re-walk of 1.3.2 (2026-12-05): the paywall's top bar drew "< Zurück" under the title
// "Upgrade auf Premium" ("ZurückUpgrade auf Premium"). The back label had no bound (a Text in a row does not
// shrink unless told to, so adjustsFontSizeToFit never ran) and the title took all the room it wanted.
// The title now takes at most 60% of the bar and the back label shrinks inside its side, so they never touch.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const code = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const style = (src, name) => src.match(new RegExp(`\\n\\s*${name}: (\\{[^}]*\\})`))[1];

test('paywall top bar: the back label shrinks inside its side and the title takes at most 60%, so they never overlap', () => {
  const src = code('screens/PaywallScreen.js');
  assert.match(src, /<Text style=\{s\.navBackText\} numberOfLines=\{1\} adjustsFontSizeToFit minimumFontScale=\{0\.8\}>\{t\('back'\)\}<\/Text>/);
  assert.match(src, /<Text style=\{s\.navTitle\} numberOfLines=\{1\} adjustsFontSizeToFit minimumFontScale=\{0\.8\}>\{t\('paywall_title'\)\}<\/Text>/);
  assert.match(style(src, 'navBackText'), /flexShrink: 1/, 'the back label is bounded by its side');
  const title = style(src, 'navTitle');
  assert.match(title, /flexShrink: 1/);
  assert.match(title, /maxWidth: '60%'/, `the title leaves room for both sides: ${title}`);
  assert.match(style(src, 'navSide'), /flex: 1/, 'both sides share what the title leaves');
});
