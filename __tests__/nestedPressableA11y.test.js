'use strict';
// Found 2026-12-03 reading the iOS accessibility tree on the iPhone simulator: a button inside a button cannot be
// reached by VoiceOver. A Pressable / Touchable is ONE accessibility element by default, so whatever it holds is read
// as part of its label and is never focused on its own: My Protocols read "Composto 1, …, Pó para diluir, Concluir"
// as one button (Concluir never reachable), each blood-marker row hid its favourite star, and the food card held a
// second button with the card's own action.
// The rule: a touchable that holds another control is either
//   - a container (accessible={false}) whose own action is still reachable: one part of it is the row's button for
//     the screen reader ({...rowButtonA11y(open)}, lib/a11yRow.js), and the inner control stays its own button; or
//   - one element with the inner action as a custom accessibility action (accessibilityActions); or
//   - the inner control does the same as the row and is hidden from the screen reader (accessible={false} plus
//     accessibilityElementsHidden / importantForAccessibility="no-hide-descendants").
// Sheets (scrim + card in a Modal) are covered by dtSheetA11y.test.js and pass here as containers.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parse } = require('@babel/parser');

const ROOT = path.join(__dirname, '..');
const TOUCHABLES = new Set(['Pressable', 'TouchableOpacity', 'TouchableHighlight', 'TouchableWithoutFeedback', 'TouchableNativeFeedback']);
const CONTROLS = new Set([...TOUCHABLES, 'TextInput', 'Switch', 'GradSwitch']);

function appFiles() {
  const out = [path.join(ROOT, 'App.js')];
  const walkDir = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walkDir(p);
      else if (/\.js$/.test(e.name)) out.push(p);
    }
  };
  for (const d of ['screens', 'components', 'lib']) walkDir(path.join(ROOT, d));
  return out;
}

const tagName = (el) => (el.openingElement.name.type === 'JSXIdentifier' ? el.openingElement.name.name : null);
const attrOf = (el, k) => el.openingElement.attributes.find((a) => a.type === 'JSXAttribute' && a.name.name === k);
const isFalse = (a) => !!(a && a.value && a.value.type === 'JSXExpressionContainer' && a.value.expression.type === 'BooleanLiteral' && a.value.expression.value === false);
const isTrue = (a) => !!(a && (a.value == null || (a.value.type === 'JSXExpressionContainer' && a.value.expression.type === 'BooleanLiteral' && a.value.expression.value === true)));
// accessible={false} or accessible={!something} (a container while it holds another control)
const isContainer = (el, src) => {
  const a = attrOf(el, 'accessible');
  if (isFalse(a)) return true;
  return !!(a && a.value && a.value.type === 'JSXExpressionContainer' && /^!/.test(src.slice(a.value.expression.start, a.value.expression.end)));
};
const hiddenFromReader = (el) => {
  const ih = attrOf(el, 'importantForAccessibility');
  return (isTrue(attrOf(el, 'accessibilityElementsHidden')) || (ih && ih.value && ih.value.type === 'StringLiteral' && ih.value.value === 'no-hide-descendants'))
    && (isFalse(attrOf(el, 'accessible')) || isTrue(attrOf(el, 'accessibilityElementsHidden')));
};
const spreadsRowButton = (el, src) => el.openingElement.attributes.some((a) => a.type === 'JSXSpreadAttribute' && /rowButtonA11y\(/.test(src.slice(a.argument.start, a.argument.end)));

function children(n) {
  const out = [];
  for (const k of Object.keys(n)) {
    if (k === 'loc' || k === 'start' || k === 'end' || k === 'extra') continue;
    const v = n[k];
    if (Array.isArray(v)) v.forEach((c) => c && typeof c.type === 'string' && out.push(c));
    else if (v && typeof v.type === 'string') out.push(v);
  }
  return out;
}

function eachElement(node, cb) {
  if (!node || typeof node.type !== 'string') return;
  if (node.type === 'JSXElement') cb(node);
  children(node).forEach((c) => eachElement(c, cb));
}

// The controls a touchable holds (not looking inside a hidden subtree or a nested Modal).
function innerControls(el) {
  const found = [];
  const look = (n, top) => {
    if (!n || typeof n.type !== 'string') return;
    if (!top && n.type === 'JSXElement') {
      if (tagName(n) === 'Modal') return;
      if (hiddenFromReader(n)) return;
      if (CONTROLS.has(tagName(n))) { found.push(n); return; }
    }
    children(n).forEach((c) => look(c, false));
  };
  look(el, true);
  return found;
}

const styleSays = (el, src) => { const st = attrOf(el, 'style'); return !!(st && /scrim|backdrop|overlay|sheet/i.test(src.slice(st.start, st.end))); };
// A sheet's scrim or card (it closes by the VoiceOver escape, dtSheetA11y.test.js): by its style, or the style of the
// one view it wraps (TouchableWithoutFeedback draws nothing itself).
const isScrimOrCard = (el, src) => {
  if (styleSays(el, src)) return true;
  const kids = el.children.filter((c) => c.type === 'JSXElement');
  if (tagName(el) === 'TouchableWithoutFeedback' && kids.length === 1 && styleSays(kids[0], src)) return true;
  const p = attrOf(el, 'onPress');
  if (!p || !p.value || p.value.type !== 'JSXExpressionContainer') return false;
  const code = src.slice(p.value.expression.start, p.value.expression.end).replace(/\s+/g, ' ');
  return /^\(\) => \{ ?\}$/.test(code) || /^(\(\) => )?Keyboard\.dismiss(\(\))?$/.test(code);
};

function defectsIn(src, rel) {
  const bad = [];
  const ast = parse(src, { sourceType: 'module', plugins: ['jsx'] });
  eachElement(ast.program, (el) => {
    if (!TOUCHABLES.has(tagName(el)) || el.selfClosing) return;
    const inner = innerControls(el);
    if (!inner.length) return;
    const where = `${rel}:${el.loc.start.line} <${tagName(el)}>`;
    if (attrOf(el, 'accessibilityActions')) return; // the inner action is a custom action of the row
    if (!isContainer(el, src)) {
      bad.push(`${where} holds <${tagName(inner[0])}> (line ${inner[0].loc.start.line}): VoiceOver reads them as one button and never reaches the inner one`);
      return;
    }
    // A container row keeps its own action reachable: one part of it is the row's button for the screen reader.
    if (attrOf(el, 'onPress') && !isScrimOrCard(el, src)) {
      let reach = false;
      eachElement(el, (n) => { if (n !== el && (spreadsRowButton(n, src) || attrOf(n, 'onAccessibilityTap'))) reach = true; });
      // or an inner button does exactly what the container does (the red warning box and its "Why?")
      const code = (x) => { const p = attrOf(x, 'onPress'); return p && p.value ? src.slice(p.value.start, p.value.end).replace(/\s+/g, ' ') : null; };
      if (inner.some((n) => code(n) && code(n) === code(el))) reach = true;
      if (!reach) bad.push(`${where} is a container but its own action is out of the screen reader's reach (give one part {...rowButtonA11y(...)})`);
    }
  });
  return bad;
}

function appDefects() {
  const bad = [];
  for (const f of appFiles()) {
    const src = fs.readFileSync(f, 'utf8');
    if (!/<(Pressable|Touchable)/.test(src)) continue;
    bad.push(...defectsIn(src, path.relative(ROOT, f)));
  }
  return bad;
}

test('NPA-1: no button anywhere in the app holds another control the screen reader cannot reach', () => {
  const bad = appDefects();
  assert.deepEqual(bad, [], bad.join('\n'));
});

test('NPA-2: the scan catches a button inside a row button, and accepts the three fixes', () => {
  const wrap = (body) => `const x = (<View>${body}</View>);`;
  const nested = '<TouchableOpacity onPress={open}><Text>Row</Text><TouchableOpacity onPress={take}><Text>Take</Text></TouchableOpacity></TouchableOpacity>';
  assert.equal(defectsIn(wrap(nested), 'x').length, 1, 'a button inside a row button');
  const container = '<TouchableOpacity onPress={open} accessible={false}><View {...rowButtonA11y(open)}><Text>Row</Text></View><TouchableOpacity onPress={take}><Text>Take</Text></TouchableOpacity></TouchableOpacity>';
  assert.deepEqual(defectsIn(wrap(container), 'x'), [], 'container + row button part');
  const lost = '<TouchableOpacity onPress={open} accessible={false}><Text>Row</Text><TouchableOpacity onPress={take}><Text>Take</Text></TouchableOpacity></TouchableOpacity>';
  assert.equal(defectsIn(wrap(lost), 'x').length, 1, 'a container whose own action nobody can reach');
  const actions = '<TouchableOpacity onPress={open} accessibilityActions={acts} onAccessibilityAction={run}><Text>Row</Text><TouchableOpacity onPress={take}><Text>Take</Text></TouchableOpacity></TouchableOpacity>';
  assert.deepEqual(defectsIn(wrap(actions), 'x'), [], 'custom actions');
  const same = '<TouchableOpacity onPress={open}><Text>Row</Text><TouchableOpacity onPress={open} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Text>Open</Text></TouchableOpacity></TouchableOpacity>';
  assert.deepEqual(defectsIn(wrap(same), 'x'), [], 'same action, hidden duplicate');
});

test('NPA-3: the row part is a button that runs the row action on both platforms (VoiceOver activate, TalkBack click)', () => {
  const { rowButtonA11y } = require('../lib/a11yRow');
  let n = 0;
  const ios = rowButtonA11y(() => n++, 'ios', { accessibilityState: { selected: true } });
  assert.equal(ios.accessible, true);
  assert.equal(ios.accessibilityRole, 'button');
  assert.deepEqual(ios.accessibilityState, { selected: true });
  assert.equal(ios.accessibilityActions, undefined, 'iOS would list "activate" as a custom action');
  ios.onAccessibilityTap();
  const android = rowButtonA11y(() => n++, 'android');
  assert.deepEqual(android.accessibilityActions, [{ name: 'activate' }]);
  android.onAccessibilityAction({ nativeEvent: { actionName: 'activate' } });
  android.onAccessibilityAction({ nativeEvent: { actionName: 'longpress' } });
  assert.equal(n, 2);
});

test('NPA-4: the three rows found on 2026-12-03 keep both actions reachable', () => {
  const P = fs.readFileSync(path.join(ROOT, 'screens', 'ProtocolsScreen.js'), 'utf8');
  assert.match(P, /accessible=\{!onTake\}/);
  assert.match(P, /<View style=\{s\.pcardBody\} \{\.\.\.\(onTake \? rowButtonA11y\(open, Platform\.OS/);
  assert.match(P, /<TouchableOpacity style=\{s\.ptake\} onPress=\{onTake\} accessibilityRole="button" accessibilityLabel=/);
  const B = fs.readFileSync(path.join(ROOT, 'screens', 'BodyScreen.js'), 'utf8');
  assert.match(B, /onPress=\{\(\) => \(inBook \? selectMarker\(mk\.key\) : openMarker\(mk\.key\)\)\}\s*accessible=\{false\}/);
  assert.match(B, /<View style=\{s\.liBody\} \{\.\.\.rowButtonA11y\(\(\) => \(inBook \? selectMarker\(mk\.key\) : openMarker\(mk\.key\)\), Platform\.OS\)\}>/);
  const H = fs.readFileSync(path.join(ROOT, 'screens', 'components', 'FoodLogHero.js'), 'utf8');
  assert.match(H, /<TouchableOpacity style=\{s\.emphCta\} onPress=\{openFood\} activeOpacity=\{0\.8\} accessible=\{false\} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">/);
});

// Seen in the same tree (2026-12-03, Diário de exames): "+ Enviar", the sort pill, the Favoritos filter and each test
// card by date were reachable but read without the button trait (XCUITest Other / Cell), so VoiceOver never said
// they can be tapped.
test('NPA-5: the lab journal buttons say they are buttons', () => {
  const B = fs.readFileSync(path.join(ROOT, 'screens', 'BodyScreen.js'), 'utf8');
  const upload = B.match(/<TouchableOpacity style=\{s\.addBtn\} onPress=\{handleUploadPress\}[^>]*>/g) || [];
  assert.equal(upload.length, 2);
  upload.forEach((u) => assert.match(u, /accessibilityRole="button"/));
  assert.match(B, /<TouchableOpacity style=\{s\.pill\} onPress=\{\(\) => setNewestFirst\(v => !v\)\} accessibilityRole="button">/);
  assert.match(B, /onPress=\{\(\) => setFavOnly\(v => !v\)\}\s*accessibilityRole="button"/);
  assert.match(B, /onPress=\{\(\) => \(inBook \? selectReport\(key\) : openReport\(key\)\)\}\s*accessibilityRole="button"/);
});

module.exports = { defectsIn };
