'use strict';
// Found 2026-12-03 reading the iOS accessibility tree of "Link expirado" (panel 219) on the iPhone simulator:
// the whole DTSheet was ONE button, 440 x 611 pt, labelled "Link expirado, Este link expirou…, E-mail, Use o
// e-mail mais recente…, Enviar novo link, Agora não". The scrim and the card are Pressables, and a Pressable is
// an accessibility element by default, so VoiceOver could not reach the field or either button on its own.
// The scrim and the card are containers only (accessible={false}); the card stays the modal view and the
// VoiceOver escape gesture closes the sheet the way a tap outside does.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '..', 'screens', 'components', 'ProtocolParts.js'), 'utf8');

test('DSA-1: DTSheet scrim and card are not accessibility elements; the field and every button are reachable', () => {
  const sheet = src.slice(src.indexOf('export function DTSheet'), src.indexOf('<Modal visible={open}', src.indexOf('export function DTSheet')));
  const scrim = sheet.match(/<Pressable style=\{\[s\.scrim, \{ paddingBottom: centerGap \}\]\} onPress=\{dismiss\}([^>]*)>/);
  assert.ok(scrim, 'the scrim');
  assert.match(scrim[1], /accessible=\{false\}/);
  assert.doesNotMatch(scrim[1], /accessibilityRole="button"/, 'a role on a container makes it one button again');
  const card = sheet.match(/<Pressable style=\{\[s\.sheet, maxHeight \? \{ maxHeight \} : null, !maxHeight && cap \? \{ maxHeight: cap \} : null\]\} onPress=\{\(\) => \{\}\}([^>]*)>/);
  assert.ok(card, 'the card');
  assert.match(card[1], /accessible=\{false\}/);
  assert.match(card[1], /accessibilityViewIsModal/);
  assert.match(card[1], /onAccessibilityEscape=\{dismiss\}/);
});

// 2026-12-03, after DSA-1: the same scrim + card pattern was left in every other sheet of the app (the action
// sheet, the picker sheet, the end-date sheet, the dose sheet of the Dose log, the unrecorded-doses sheet, the
// fit explainer, the copper sheets, the update notice, the curve picker, the enlarged syringe, the dose fix and
// dose edit sheets, the onboarding language sheet). Each was ONE VoiceOver button holding the whole sheet. This
// scan reads every screen and component, so a sheet added later with the old pattern fails here too.
const { parse } = require('@babel/parser');

const ROOT = path.join(__dirname, '..');
const TOUCHABLES = new Set(['Pressable', 'TouchableOpacity', 'TouchableHighlight', 'TouchableWithoutFeedback', 'TouchableNativeFeedback']);
const INTERACTIVE = new Set([...TOUCHABLES, 'TextInput', 'Switch', 'GradSwitch', 'DateTimePicker', 'SystemPicker']);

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

function eachElement(node, cb, ancestors = []) {
  if (!node || typeof node.type !== 'string') return;
  if (node.type === 'JSXElement') cb(node, ancestors);
  const next = node.type === 'JSXElement' ? [...ancestors, node] : ancestors;
  for (const k of Object.keys(node)) {
    if (k === 'loc' || k === 'start' || k === 'end' || k === 'extra') continue;
    const v = node[k];
    if (Array.isArray(v)) v.forEach((c) => c && typeof c.type === 'string' && eachElement(c, cb, next));
    else if (v && typeof v.type === 'string') eachElement(v, cb, next);
  }
}

const PASSED_IN = new Set(['children', 'content', 'body']);
const TEXTS = new Set(['Text', 'WholeWordText', 'DecoratedText']);

// Does this element hold something a VoiceOver user must reach on its own (a button, a field, a switch, a wheel,
// or content passed in from outside: {children}, {content}, {body})?
function holdsInteractive(el) {
  let found = false;
  const look = (n) => {
    if (found || !n || typeof n.type !== 'string') return;
    if (n !== el && n.type === 'JSXElement' && INTERACTIVE.has(tagName(n))) { found = true; return; }
    if (n.type === 'JSXExpressionContainer' && n.expression.type === 'Identifier' && PASSED_IN.has(n.expression.name)) { found = true; return; }
    if (n !== el && n.type === 'JSXElement' && TEXTS.has(tagName(n))) return; // words only
    for (const k of Object.keys(n)) {
      if (k === 'loc' || k === 'start' || k === 'end' || k === 'extra' || k === 'openingElement' || k === 'closingElement') continue;
      const v = n[k];
      if (Array.isArray(v)) v.forEach(look);
      else if (v && typeof v.type === 'string') look(v);
    }
  };
  look(el);
  return found;
}

// A card swallows the tap so it does not reach the scrim: onPress={() => {}} or a tap that only closes the keyboard.
function isCard(el, src) {
  const p = attrOf(el, 'onPress');
  if (!p || !p.value || p.value.type !== 'JSXExpressionContainer') return false;
  const code = src.slice(p.value.expression.start, p.value.expression.end).replace(/\s+/g, ' ');
  return /^\(\) => \{ ?\}$/.test(code) || /^(\(\) => )?Keyboard\.dismiss(\(\))?$/.test(code);
}
const isScrim = (el, src) => {
  const st = attrOf(el, 'style');
  return !el.selfClosing && el.children.length > 0 && !!st && /scrim|backdrop|overlay/i.test(src.slice(st.start, st.end));
};

function sheetDefects() {
  const bad = [];
  for (const f of appFiles()) {
    const src = fs.readFileSync(f, 'utf8');
    if (!/<(Pressable|Touchable)/.test(src)) continue;
    const ast = parse(src, { sourceType: 'module', plugins: ['jsx'] });
    const rel = path.relative(ROOT, f);
    eachElement(ast.program, (el, anc) => {
      const name = tagName(el);
      if (!TOUCHABLES.has(name)) return;
      const where = `${rel}:${el.loc.start.line} <${name}>`;
      const scrim = isScrim(el, src);
      const card = isCard(el, src);
      const inModal = anc.some((a) => tagName(a) === 'Modal');
      const wraps = !el.selfClosing && holdsInteractive(el);
      if ((scrim || card || (inModal && wraps)) && !isFalse(attrOf(el, 'accessible'))) {
        bad.push(`${where}: ${scrim ? 'a scrim' : card ? 'a card' : 'a touchable holding buttons/fields'} must be accessible={false}`);
      }
      if (scrim && (attrOf(el, 'accessibilityRole') || attrOf(el, 'accessibilityLabel'))) {
        bad.push(`${where}: a role or label on the scrim makes it one button again`);
      }
      if (card && attrOf(el, 'accessibilityViewIsModal') && !attrOf(el, 'onAccessibilityEscape')) {
        bad.push(`${where}: the modal card closes on the VoiceOver escape gesture (onAccessibilityEscape), like a tap outside`);
      }
      if (scrim) {
        // The sheet still closes for VoiceOver: the escape gesture on the scrim or on its card.
        let escape = !!attrOf(el, 'onAccessibilityEscape');
        eachElement(el, (inner) => { if (inner !== el && TOUCHABLES.has(tagName(inner)) && attrOf(inner, 'onAccessibilityEscape')) escape = true; });
        if (!escape) bad.push(`${where}: no VoiceOver escape on the scrim or its card`);
      }
    });
  }
  return bad;
}

test('DSA-2: no sheet anywhere in the app is one VoiceOver button (scrims, cards and touchables holding buttons in a Modal are containers)', () => {
  const bad = sheetDefects();
  assert.deepEqual(bad, [], bad.join('\n'));
});

test('DSA-3: the scan itself catches the old pattern (a scrim Pressable holding a card Pressable)', () => {
  const sample = [
    '<Modal visible transparent onRequestClose={close}>',
    '  <Pressable style={s.scrim} onPress={close} accessibilityRole="button">',
    '    <Pressable style={s.sheet} onPress={() => {}} accessibilityViewIsModal>',
    '      <TouchableOpacity onPress={close} accessibilityRole="button"><Text>OK</Text></TouchableOpacity>',
    '    </Pressable>',
    '  </Pressable>',
    '</Modal>',
  ].join('\n');
  const ast = parse(`const x = (${sample});`, { sourceType: 'module', plugins: ['jsx'] });
  const found = [];
  eachElement(ast.program, (el, anc) => {
    if (!TOUCHABLES.has(tagName(el))) return;
    const src = `const x = (${sample});`;
    if ((isScrim(el, src) || isCard(el, src) || (anc.some((a) => tagName(a) === 'Modal') && holdsInteractive(el))) && !isFalse(attrOf(el, 'accessible'))) found.push(el.loc.start.line);
  });
  assert.deepEqual(found, [2, 3]);
});
