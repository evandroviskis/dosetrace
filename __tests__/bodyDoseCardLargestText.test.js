'use strict';
// Found on the iPhone SE simulator 2026-12-18 at Accessibility extra large text, free account: the "Quantidade estimada
// no corpo" card on Meu corpo split its title inside its words ("Quantid / ade estimad / a no corpo") because the
// Premium tag and the lock took the room beside it. From 1.3x (the size where the duo already stacks) the tag drops
// under the title row, so the title keeps the room and WholeWordText can keep its words whole.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '../screens/BodyScreen.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

test('the dose card puts the Premium tag under the title row from 1.3x', () => {
  const card = src.slice(src.indexOf('function renderDoseCard'), src.indexOf('function renderReportDetail'));
  assert.match(card, /const stackTag = !premium && fontScale >= 1\.3;/);
  assert.match(card, /stackTag \? <FeatureIcon name="lock"[^>]*\/> : \(\s*<>\s*<View style=\{s\.otag\}>/, 'beside the title only below 1.3x');
  assert.match(card, /\{stackTag \? <View style=\{\[s\.otag, s\.otagOwn\]\}>/, 'its own line from 1.3x');
  assert.match(src, /otagOwn: \{[^}]*alignSelf: 'flex-start'/);
  assert.match(card, /<WholeWordText style=\{\[s\.title, s\.grow\]\}>\{t\('body_card_dosing_title'\)\}<\/WholeWordText>/);
});
