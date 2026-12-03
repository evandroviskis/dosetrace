'use strict';
// Found on the iPhone simulator 2026-12-03 (+qa, pt, dark; every language): the system text size changed
// while the app runs (no relaunch).
// 1. Largest size -> "large": on Evolução the Progresso tile ran past the right edge and pushed Dose no
//    corpo off the screen. The two tiles (flex: 1) kept the flex basis Yoga computed while they were
//    stacked (the tile's height at the largest size): Yoga recomputes a child's basis only when the child
//    itself changes, and only the row's direction changed. A row that flips between side by side and
//    stacked is mounted again when it flips (a key on the decision), so its tiles start fresh.
// 2. "large" -> largest size: the tab bar showed "Pro…", "Ev…", "Me…", "Aju…". The bar read the font
//    scale once (PixelRatio.getFontScale) and never drew again when it changed. Every place that sizes
//    text from the font scale reads it through a hook that draws again on a change.
// 3. WholeWordText kept the widths it measured at the old size (and a hugging box only re-opens when it
//    grows): a measure belongs to the font scale it was taken at, and the text and its word measure are
//    mounted again at a new scale so they report fresh sizes.
// 4. Goal / purpose / compound / frequency tiles at the largest size: each tile stopped growing on its
//    own, so tiles side by side had different text sizes. The tiles of one group share ONE size, the
//    smallest any of them needs (as the tab bar and the week strip, 49987ebd), measured in the selected
//    (bold) style so a tap never changes it.
// 5. Food receipt at the largest size: "·" started a line. A no-break space keeps it on the item before
//    it (lib/textBreaks joinUnits, display only).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const parser = require('@babel/parser');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const code = (f) => read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const walkFiles = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((d) => {
  const rel = path.join(dir, d.name);
  if (d.isDirectory()) return walkFiles(rel);
  return /\.jsx?$/.test(d.name) ? [rel] : [];
});

test('every place that sizes text from the font scale draws again when the system text size changes (read through useWindowSize, never PixelRatio.getFontScale)', () => {
  const files = [...walkFiles('screens'), ...walkFiles('components'), 'App.js'];
  const reads = files.filter((f) => /PixelRatio\.getFontScale\(\)/.test(code(f)));
  assert.deepEqual(reads, [], `font scale read once, never redrawn on a change:\n${reads.join('\n')}`);
  // the ones that measure: the tab bar, the week strip, WholeWordText, My Protocols, the curve, the title fit
  assert.match(code('components/GlassTabBar.js'), /const \{ fontScale \} = useWindowSize\(\);/);
  assert.match(code('screens/components/TodayTracker.js'), /const \{ fontScale \} = useWindowSize\(\);/);
  assert.match(code('components/WholeWordText.js'), /useWindowSize\(\)\.fontScale/);
  assert.match(code('screens/ProtocolsScreen.js'), /const \{ width: titleWinW, fontScale \} = useWindowSize\(\);/);
  assert.match(code('components/SearchCorner.js'), /const \{ width, fontScale \} = useWindowSize\(\);/);
});

// A View whose style flips its own flexDirection by a condition (`cond && s.x` where s.x sets flexDirection).
function directionFlips(rel) {
  const src = read(rel);
  const ast = parser.parse(src, { sourceType: 'module', plugins: ['jsx', 'flow', 'classProperties'] });
  const dirStyles = new Set([...src.matchAll(/\n\s+(\w+): \{[^}\n]*flexDirection:[^}\n]*\}/g)].map((m) => m[1]));
  const out = [];
  const walk = (node) => {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'JSXElement') {
      const attrs = node.openingElement.attributes.filter((a) => a.type === 'JSXAttribute');
      const style = attrs.find((a) => a.name.name === 'style');
      if (style && style.value && style.value.type === 'JSXExpressionContainer') {
        const e = style.value.expression;
        const items = e.type === 'ArrayExpression' ? e.elements : [e];
        for (const it of items) {
          if (it && it.type === 'LogicalExpression' && it.operator === '&&' && it.right.type === 'MemberExpression'
            && it.right.object.name === 's' && dirStyles.has(it.right.property.name)) {
            const key = attrs.find((a) => a.name.name === 'key');
            out.push({ cond: src.slice(it.left.start, it.left.end), key: key ? src.slice(key.value.start, key.value.end) : null, at: src.slice(node.start, node.openingElement.end) });
          }
        }
      }
    }
    for (const k of Object.keys(node)) {
      if (k === 'loc' || k === 'start' || k === 'end') continue;
      const v = node[k];
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v.type === 'string') walk(v);
    }
  };
  walk(ast.program);
  return out;
}

test('a row that stacks at a large text size is mounted again when it flips, so its tiles never keep the stacked width (Evolução and My Body tiles past the edge, sim 2026-12-03)', () => {
  const files = [...walkFiles('screens'), ...walkFiles('components')];
  const flips = files.flatMap((f) => directionFlips(f).map((x) => ({ f, ...x })));
  assert.ok(flips.some((x) => x.f.endsWith('JourneyScreen.js')), 'the Evolução duo is found');
  assert.ok(flips.some((x) => x.f.endsWith('BodyScreen.js')), 'the My Body duo is found');
  const bad = flips.filter((x) => !x.key || !x.key.includes(x.cond));
  assert.deepEqual(bad.map((x) => `${x.f}: ${x.at}`), [], 'a direction flip without a key on the same condition');
});

test('WholeWordText: a measure belongs to the font scale it was taken at; at a new scale the text and its word measure are mounted again', () => {
  const { measureAt } = require('../lib/searchCorner');
  assert.equal(measureAt({ w: 120, k: 3.12 }, 3.12), 120);
  assert.equal(measureAt({ w: 120, k: 3.12 }, 1), null, 'taken at another size: unknown');
  assert.equal(measureAt(null, 2), null);
  const w = code('components/WholeWordText.js');
  assert.match(w, /const boxWidth = measureAt\(boxAt, fontScale\);/);
  assert.match(w, /const wordWidth = measureAt\(wordAt, fontScale\);/);
  assert.match(w, /<Text key=\{`t\$\{fontScale\}`\}/);
  assert.match(w, /<WordsMeasure key=\{`w\$\{fontScale\}`\}/);
  assert.match(w, /<WordsMeasure key=\{`c\$\{fontScale\}`\}/);
});

test('tiles of one group share one text size: the smallest any of them needs (goal tiles each shrank on their own, sim 2026-12-03)', () => {
  const { groupCap } = require('../lib/searchCorner');
  assert.equal(groupCap([]), null);
  assert.equal(groupCap([null, undefined]), null, 'nobody needs a cap');
  assert.equal(groupCap([2.4, null, 1.8, 2.1]), 1.8);
  const w = code('components/WholeWordText.js');
  assert.match(w, /export function useCapGroup\(\)/);
  assert.match(w, /report\(id, cap \?\? null\)/);
  assert.match(w, /const shownCap = /);
  assert.match(w, /maxFontSizeMultiplier=\{shownCap \|\| maxScale\}/);
  assert.match(w, /shownCap == null \? w !== boxWidth : w > boxWidth/, 'a box that hugs its text never spirals the cap down');
  for (const f of ['components/GoalTiles.js', 'components/PurposeTiles.js', 'components/CompoundPills.js', 'screens/components/OnboardingProtocolSteps.js']) {
    const src = code(f);
    assert.match(src, /= useCapGroup\(\);/, f);
    assert.match(src, /<WholeWordText style=\{\[s\.tileText, on && s\.tileTextOn\]\} measureStyle=\{\[s\.tileText, s\.tileTextOn\]\} group=\{tileGroup\}>/, f);
  }
  assert.match(code('screens/components/OnboardingProtocolSteps.js'), /<WholeWordText style=\{s\.tileSub\} group=\{subGroup\}>/);
});

test('the food receipt: "·" never starts a line, it stays on the item before it (display only)', () => {
  const { joinUnits } = require('../lib/textBreaks');
  const NB = ' ';
  assert.equal(joinUnits('35 g carboidratos · 7 g proteína · 3 g fibra'), `35${NB}g carboidratos${NB}· 7${NB}g proteína${NB}· 3${NB}g fibra`);
  assert.equal(joinUnits('estimativa  ·  3 dias grátis'), `estimativa${NB}${NB}·  3 dias grátis`);
  assert.equal(joinUnits('Hoje · ~205 kcal'), `Hoje${NB}· ~205${NB}kcal`);
  assert.equal(joinUnits('sem ponto'), 'sem ponto');
});
