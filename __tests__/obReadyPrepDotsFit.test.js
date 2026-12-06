'use strict';
// Found on the Fold emulator at the cover-screen size (1080x2520, as fold7c), German, largest text (font
// scale 1.3), pre-build re-walk of 1.3.2 (2026-12-05): onboarding "Dein Protokoll ist fertig", the card
// "Deine Spritzenberechnung wird vorbereitet" pushed its three loading dots past the card's right edge.
// The title shares a row with the dots, and a Text in a row does not shrink unless told to: it took the
// whole width and the dots went outside. The title must shrink (and wrap at words) so the dots stay inside.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const code = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

test('onboarding ready card: the "preparing" title shrinks in its row, so the loading dots stay inside the card', () => {
  const src = code('screens/components/OnboardingProtocolSteps.js');
  const card = src.match(/function PreparingCard\([\s\S]*?\n\}/)[0];
  const row = card.match(/<View style=\{s\.inline\}>([\s\S]*?)<\/View>\s*<WholeWordText/)[1];
  const title = row.match(/<WholeWordText style=\{s\.(\w+)\}>\{t\('ob_ready_prep_title'\)\}<\/WholeWordText>/);
  assert.ok(title, 'the preparing title sits in the row with the dots');
  const style = src.match(new RegExp(`\\n\\s*${title[1]}: (\\{[^}]*\\})`))[1];
  assert.match(style, /flexShrink: 1/, `${title[1]}: ${style}`);
  assert.match(style, /fontSize: 17, lineHeight: 22, fontWeight: '600'/, 'same look as the other ready-card titles');
  const dots = src.match(/\n\s*dots: (\{[^}]*\})/)[1];
  assert.match(dots, /flexShrink: 0/, `the dots keep their size: ${dots}`);
});
