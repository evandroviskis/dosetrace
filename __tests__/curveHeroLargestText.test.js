'use strict';
// Found on the iPhone Duo simulator 2026-12-18 at Accessibility extra large text: the hero of the curve screen
// ("Quantidade estimada no corpo", one compound) showed the level "0,12-1,2" cut to "0,12..." because the
// Estimado tag sat beside it and took the room. From 1.3x (the size where the other cards already stack) the tag
// drops under the level, so the number keeps the full row.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '../screens/SerumCurveScreen.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

test('the curve hero puts the Estimado tag under the level from 1.3x', () => {
  assert.match(src, /const stackHeroTag = fontScale >= 1\.3;/);
  assert.match(src, /<View key=\{stackHeroTag \? 'hero-stack' : 'hero-row'\} style=\{\[s\.heroRow, stackHeroTag && s\.heroRowStack\]\}>/);
  assert.match(src, /heroRowStack: \{ flexDirection: 'column'[^}]*\}/);
});

// Same pass, same screen: the three stats under the chart (Qtd. estimada | Meia-vida | Doses contadas) sat in three
// narrow columns, the level at 13 pt and the half-life number apart from its unit ("5" over "d"). From 1.3x they
// stack, one full-width row each.
test('the three curve stats stack from 1.3x', () => {
  assert.match(src, /const stackStats = fontScale >= 1\.3;/);
  assert.match(src, /<View key=\{stackStats \? 'stats-stack' : 'stats-row'\} style=\{\[s\.curvestats, stackStats && s\.curvestatsStack\]\}>/);
  assert.equal((src.match(/<View style=\{\[s\.statCol, stackStats && s\.statColStack\]\}>/g) || []).length, 3);
  assert.match(src, /curvestatsStack: \{ flexDirection: 'column'/);
  assert.match(src, /statColStack: \{ flex: 0, flexGrow: 0, flexShrink: 0, alignSelf: 'stretch' \}/);
});
