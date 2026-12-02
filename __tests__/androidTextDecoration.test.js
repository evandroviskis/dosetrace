'use strict';
// Bug 2026-12-02: on Android no underline (and no line-through) was painted anywhere in the app:
// the paywall's "Tenho um código de indicação", "Termos de uso", "Política de privacidade",
// "Restaurar compras" and every other underlined link (docs/evidence/referral-card/ap1-paywall-link-claro.png).
// Cause, proven on the dt1 emulator (React Native 0.88.1, Fabric): the ReactUnderlineSpan IS in
// the text, but ReactTextView paints CanvasEffectSpans only when it already has a Layout, and it
// never has one when it draws. textDecorationColor was NOT the cause: underline-only,
// underline + colour, line-through, nested spans, minified or not, key remount and frame change all
// showed nothing. iOS paints them natively.
// Rule: every Text that is (or contains a nested Text that is) decorated goes through
// components/DecoratedText, which keeps the native Text on iOS and draws the line itself on Android.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { parse } = require('@babel/parser');
const D = require('../lib/textDecoration');

const ROOT = path.join(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');

function listJs(dir) {
  const out = [];
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listJs(rel));
    else if (e.name.endsWith('.js')) out.push(rel);
  }
  return out;
}

function walk(node, visit, ancestors = []) {
  if (!node || typeof node.type !== 'string') return;
  visit(node, ancestors);
  const next = ancestors.concat([node]);
  for (const k of Object.keys(node)) {
    if (k === 'loc' || k === 'start' || k === 'end' || k === 'extra') continue;
    const v = node[k];
    if (Array.isArray(v)) v.forEach((c) => c && typeof c.type === 'string' && walk(c, visit, next));
    else if (v && typeof v.type === 'string') walk(v, visit, next);
  }
}

const elName = (el) => {
  const n = el.openingElement.name;
  return n.type === 'JSXIdentifier' ? n.name : n.type === 'JSXMemberExpression' ? `${n.object.name}.${n.property.name}` : '?';
};
const isDecorationProp = (p) => p && p.type === 'ObjectProperty' && ((p.key.type === 'Identifier' && p.key.name === 'textDecorationLine') || (p.key.type === 'StringLiteral' && p.key.value === 'textDecorationLine'));

// Every JSX element whose style uses a decorated style (a named style with textDecorationLine, or
// an inline object with it), with whether it sits on or inside a DecoratedText.
function decoratedUses(rel) {
  const src = read(rel);
  const ast = parse(src, { sourceType: 'module', plugins: ['jsx'] });
  const decoratedNames = new Set();
  walk(ast, (node) => {
    if (node.type === 'ObjectProperty' && node.value && node.value.type === 'ObjectExpression' && node.value.properties.some(isDecorationProp)) {
      const k = node.key.type === 'Identifier' ? node.key.name : node.key.value;
      if (k) decoratedNames.add(k);
    }
  });
  const uses = [];
  walk(ast, (node, ancestors) => {
    if (node.type !== 'JSXElement') return;
    const styleAttr = node.openingElement.attributes.find((a) => a.type === 'JSXAttribute' && a.name.name === 'style');
    if (!styleAttr || !styleAttr.value) return;
    let decorated = false;
    walk(styleAttr.value, (n) => {
      if (n.type === 'MemberExpression' && !n.computed && n.property.type === 'Identifier' && decoratedNames.has(n.property.name)) decorated = true;
      if (n.type === 'ObjectExpression' && n.properties.some(isDecorationProp)) decorated = true;
    });
    if (!decorated) return;
    const inside = elName(node) === 'DecoratedText' || ancestors.some((a) => a.type === 'JSXElement' && elName(a) === 'DecoratedText');
    uses.push({ file: rel, line: node.loc.start.line, el: elName(node), inside });
  });
  return uses;
}

const FILES = [...listJs('screens'), ...listJs('components')].filter((f) => !f.endsWith(path.join('components', 'DecoratedText.js')));

test('AD-1: every decorated Text in screens/ and components/ is a DecoratedText or sits inside one', () => {
  const all = FILES.flatMap(decoratedUses);
  assert.ok(all.length >= 40, `the scan finds the app's underlined and struck texts (found ${all.length})`);
  const bare = all.filter((u) => !u.inside).map((u) => `${u.file}:${u.line} <${u.el}>`);
  assert.deepEqual(bare, [], 'decorated Text outside DecoratedText (no line on Android)');
});

test('AD-2: the paywall links and the referral link go through DecoratedText', () => {
  const pw = read('screens', 'PaywallScreen.js');
  for (const k of ['restoreText', 'legalLink']) assert.match(pw, new RegExp(`<DecoratedText style=\\{s\\.${k}\\}`), k);
  assert.match(read('components', 'ReferralCodeCard.js'), /<DecoratedText style=\{s\.link\}>\{t\('ref_paywall_link'\)\}<\/DecoratedText>/);
});

test('AD-3: iOS keeps the native Text untouched; only Android draws the line', () => {
  assert.equal(D.paintsNatively('ios'), true);
  assert.equal(D.paintsNatively('android'), false);
  const src = read('components', 'DecoratedText.js');
  assert.match(src, /if \(NATIVE\) return <Text \{\.\.\.props\} \/>;/, 'iOS renders exactly the Text it replaces');
  assert.doesNotMatch(src, /#[0-9a-fA-F]{3,8}\b|'white'|'black'/, 'no hardcoded colour: the line takes the style\'s own token');
});

test('AD-4: Android style split: decoration out of the Text, colour = textDecorationColor (c.tick) else the text colour, box keys to the wrapper', () => {
  const tick = '#71766F';
  const a = D.splitDecoratedStyle([{ fontSize: 15, color: '#111', textDecorationLine: 'underline', textDecorationColor: tick }, null, false]);
  assert.equal(a.line, 'underline');
  assert.equal(a.color, tick);
  assert.deepEqual(a.textStyle, { fontSize: 15, color: '#111' });
  const b = D.splitDecoratedStyle({ fontSize: 17, color: '#222', textDecorationLine: 'line-through', minHeight: 32, textAlignVertical: 'center', marginTop: 4 });
  assert.equal(b.line, 'line-through');
  assert.equal(b.color, '#222');
  assert.deepEqual(b.boxStyle, { minHeight: 32, justifyContent: 'center', marginTop: 4 });
  assert.deepEqual(b.textStyle, { fontSize: 17, color: '#222' });
  assert.equal(D.splitDecoratedStyle({ fontSize: 15 }).line, null);
  assert.deepEqual(D.textPadding({ paddingHorizontal: 4 }), { left: 4, top: 0 });
});

test('AD-5: the line sits just under each laid-out line, trimmed of a wrapped line\'s trailing space', () => {
  const lines = [
    { x: 0, y: 0, width: 300, height: 22, baseline: 17, xHeight: 8, text: 'a long link that wraps ' },
    { x: 0, y: 22, width: 120, height: 22, baseline: 39, xHeight: 8, text: 'here' },
  ];
  const r = D.wholeTextRects(lines, { line: 'underline', fontSize: 17, origin: { x: 10, y: 5 } });
  assert.equal(r.length, 2);
  assert.equal(r[0].left, 10);
  assert.ok(r[0].top > 5 + 17 && r[0].top < 5 + 22, 'below the baseline, inside the line');
  assert.ok(Math.abs(r[0].width - (300 - 17 * 0.25)) < 0.01, 'trailing space trimmed');
  assert.equal(r[1].width, 120);
  const s = D.wholeTextRects([{ x: 4, y: 0, width: 80, height: 18, baseline: 14, xHeight: 7, text: 'R$ 199,90' }], { line: 'line-through', fontSize: 13 });
  assert.ok(s[0].top < 14 && s[0].top > 14 - 7, 'line-through crosses the letters');
});

test('AD-6: a nested link that wraps is drawn from its start marker to its end marker, line by line', () => {
  const lines = [
    { x: 0, y: 0, width: 330, height: 20, baseline: 15, text: 'a sentence with a nested link ' },
    { x: 0, y: 20, width: 200, height: 20, baseline: 35, text: 'that ends and more.' },
  ];
  const r = D.spanRects({ x: 150, y: 15 }, { x: 80, y: 35 }, lines, { line: 'underline', fontSize: 15, padding: { left: 0, top: 0 } });
  assert.equal(r.length, 2);
  assert.equal(r[0].left, 150);
  assert.ok(Math.abs(r[0].left + r[0].width - (330 - 15 * 0.25)) < 0.01, 'to the end of the first line');
  assert.equal(r[1].left, 0);
  assert.equal(r[1].width, 80);
  const one = D.spanRects({ x: 40, y: 15 }, { x: 90, y: 15 }, lines, { line: 'underline', fontSize: 15 });
  assert.equal(one.length, 1);
  assert.equal(one[0].width, 50);
  assert.deepEqual(D.spanRects(null, { x: 1, y: 1 }, lines, { line: 'underline', fontSize: 15 }), [], 'not measured yet: nothing drawn');
});
