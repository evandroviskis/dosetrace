'use strict';
// Founder 2026-12-13: no screen, tab, modal or sheet may have its bottom eaten by the device's bottom area
// (Android 3-button / gesture bar, Fold taskbar, iOS home indicator); every one adjusts like the others, with the
// shared helpers (components/useSheetInset useSheetGap / useSheetEdgePad, lib/footerGap footerBottomPad,
// lib/tabBarStyle). This guard fails on a Modal that clears no bottom inset, on a screen-level absolute
// bottom, on a raw window-size read, and on a Modal that is not the shared PresenceModal.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parse } = require('@babel/parser');

const ROOT = path.join(__dirname, '..');
function jsFiles(dir, deep = true) {
  const out = [];
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) { if (deep) out.push(...jsFiles(rel)); } else if (e.name.endsWith('.js')) out.push(rel);
  }
  return out;
}
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const APP_FILES = [...jsFiles('screens'), ...jsFiles('components'), 'App.js'];

// A Modal that is allowed to clear no bottom inset itself, with the reason. Should stay empty.
const ALLOW = {
  'components/HowtoPlayer.js': 'the Modal is the always-mounted shell (visible follows the video); its body, PlayerBody, pads the bottom with insets.bottom',
};

const CLEARS = /useSheetGap\(|useSheetGapFooter\(|useSheetGapAbove\(|useSheetEdgePad\(|insets\.bottom|footerBottomPad/;

// Every <Modal ...>...</Modal> in a file, with the source of its enclosing function.
function modalsOf(src) {
  const ast = parse(src, { sourceType: 'module', plugins: ['jsx'] });
  const found = [];
  (function walk(node, fns) {
    if (!node || typeof node.type !== 'string') return;
    let next = fns;
    if (/Function/.test(node.type) && node.type !== 'ObjectMethod') next = fns.concat(node);
    if (node.type === 'JSXElement') {
      const n = node.openingElement.name;
      if (n.type === 'JSXIdentifier' && n.name === 'Modal') {
        const fn = fns[fns.length - 1];
        found.push({ slice: src.slice(node.start, node.end), fn: fn ? src.slice(fn.start, fn.end) : '', src, line: node.loc.start.line });
      }
    }
    for (const k of Object.keys(node)) {
      if (k === 'loc' || k === 'start' || k === 'end') continue;
      const v = node[k];
      if (Array.isArray(v)) v.forEach((c) => c && typeof c.type === 'string' && walk(c, next));
      else if (v && typeof v.type === 'string') walk(v, next);
    }
  })(ast.program, []);
  return found;
}

// A SafeAreaView in the slice whose edges include the bottom (no edges prop = all four).
function safeBottom(slice) {
  const re = /<SafeAreaView\b([^>]*)>/g;
  let m;
  while ((m = re.exec(slice))) {
    const attrs = m[1];
    if (!/edges=/.test(attrs)) return true;
    if (/edges=\{[^}]*'bottom'/.test(attrs)) return true;
  }
  return false;
}

// Does this Modal clear the bottom inset? The slice uses a helper / insets.bottom / a SafeAreaView with a
// bottom edge, or the enclosing function takes a value from useSheetGap / useSheetEdgePad / footerBottomPad.
function clearsBottom({ slice, fn, src = '' }) {
  if (CLEARS.test(slice) || safeBottom(slice)) return true;
  if (/insets\.bottom/.test(fn)) return true; // the enclosing component reads the inset for its sheet
  // a file-local hook (InsulinSheets useSheet) that itself calls useSheetGap, used by the enclosing function
  const local = /function (use\w+)\(/g;
  let h;
  while ((h = local.exec(src))) {
    const body = src.slice(h.index, src.indexOf('\n}\n', h.index));
    if (/useSheetGap\(|useSheetGapAbove\(|useSheetEdgePad\(/.test(body) && new RegExp(`=\\s*${h[1]}\\(`).test(fn)) return true;
  }
  const names = [];
  const re = /const\s+(\w+)\s*=\s*(?:useSheetGapAbove|useSheetGapFooter|useSheetGap|useSheetEdgePad|footerBottomPad)\(/g;
  let m;
  while ((m = re.exec(fn))) names.push(m[1]);
  return names.some((n) => (fn.match(new RegExp(`\\b${n}\\b`, 'g')) || []).length > 1); // declared and used in the function
}

test('the detector: a bare Modal fails, a Modal with useSheetGap / insets.bottom / SafeAreaView passes', () => {
  const bare = 'export default function A() { return (<Modal visible><View style={s.scrim}><Text>x</Text></View></Modal>); }';
  assert.equal(clearsBottom(modalsOf(bare)[0]), false);
  const gap = 'export default function A() { const g = useSheetGap(16); return (<Modal visible><View style={[s.scrim, { paddingBottom: g }]} /></Modal>); }';
  assert.equal(clearsBottom(modalsOf(gap)[0]), true);
  const ins = 'export default function A() { const insets = useSafeAreaInsets(); return (<Modal visible><View style={{ paddingBottom: insets.bottom + 8 }} /></Modal>); }';
  assert.equal(clearsBottom(modalsOf(ins)[0]), true);
  const saf = 'export default function A() { return (<Modal visible><SafeAreaView style={s.r}><Text>x</Text></SafeAreaView></Modal>); }';
  assert.equal(clearsBottom(modalsOf(saf)[0]), true);
  const top = "export default function A() { return (<Modal visible><SafeAreaView edges={['top']}><Text>x</Text></SafeAreaView></Modal>); }";
  assert.equal(clearsBottom(modalsOf(top)[0]), false);
  const local = 'function useSheet(v) { const gap = useSheetGap(0); return { gap }; }\nexport default function A() { const { gap } = useSheet(true); return (<Modal visible><View /></Modal>); }';
  assert.equal(clearsBottom(modalsOf(local)[0]), true);
  const unused = 'export default function A() { const g = useSheetGap(16); return (<Modal visible><View /></Modal>); }';
  assert.equal(clearsBottom(modalsOf(unused)[0]), false);
});

test('every Modal in a screen or component clears the bottom inset (or is in ALLOW with a reason)', () => {
  const bad = [];
  for (const f of APP_FILES) {
    if (f === path.join('components', 'PresenceModal.js')) continue;
    for (const m of modalsOf(read(f))) {
      if (clearsBottom(m)) continue;
      if (ALLOW[f]) continue;
      bad.push(`${f}:${m.line}`);
    }
  }
  assert.deepEqual(bad, [], 'a Modal with no bottom inset: use useSheetGap / useSheetEdgePad / insets.bottom / footerBottomPad');
  for (const [f, why] of Object.entries(ALLOW)) assert.ok(why && fs.existsSync(path.join(ROOT, f)), `ALLOW ${f} needs a reason`);
});

// Toasts that sit over a tab screen, which takes no bottom edge: the glass bar's room (lib/tabBarStyle) is already
// under the screen, so the toast's fixed bottom is measured from above it.
const ABSOLUTE_BOTTOM_ALLOW = {
  'screens/TodayScreen.js': 'undoBar / takeNoticeBar: toasts over a tab screen, above the glass bar that takes its own room',
};

test('no screen pins a view with position absolute + a fixed bottom (it would sit under the system bar)', () => {
  const bad = [];
  for (const f of jsFiles('screens', false)) {
    if (ABSOLUTE_BOTTOM_ALLOW[f]) continue;
    read(f).split('\n').forEach((ln, i) => {
      if (/position: 'absolute'/.test(ln) && /\bbottom: -?\d+/.test(ln) && !/\btop: \d+/.test(ln)) bad.push(`${f}:${i + 1}`);
    });
  }
  assert.deepEqual(bad, []);
  // The one allowed screen keeps only its two toasts absolute with a fixed bottom.
  const hits = read('screens/TodayScreen.js').split('\n').filter((ln) => /position: 'absolute'/.test(ln) && /\bbottom: \d+/.test(ln) && !/\btop: \d+/.test(ln));
  assert.equal(hits.length, 2);
  assert.ok(hits.every((ln) => /undoBar|takeNoticeBar/.test(ln)));
});

test('the window size comes from lib/windowSize, never Dimensions.get / useWindowDimensions', () => {
  const bad = [];
  for (const f of APP_FILES) {
    if (/Dimensions\.get\(|useWindowDimensions/.test(read(f))) bad.push(f);
  }
  assert.deepEqual(bad, []);
});

test('PresenceModal sets both translucent flags once, and every Modal import comes from it', () => {
  const pm = read('components/PresenceModal.js');
  assert.match(pm, /<RNModal \{\.\.\.props\}[^>]*statusBarTranslucent/);
  assert.match(pm, /<RNModal \{\.\.\.props\}[^>]*navigationBarTranslucent/);
  const bad = [];
  for (const f of APP_FILES) {
    if (f === path.join('components', 'PresenceModal.js')) continue;
    const src = read(f);
    for (const m of src.matchAll(/import\s*\{([^}]*)\}\s*from\s*'react-native'/g)) {
      if (/\bModal\b/.test(m[1].replace(/\bModal as \w+/g, 'Modal'))) bad.push(f);
    }
    for (const m of src.matchAll(/import\s+Modal\s+from\s+'([^']+)'/g)) {
      if (!/PresenceModal$/.test(m[1])) bad.push(`${f}: ${m[1]}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('DTSheet keeps the system inset with the keyboard closed (the keyboard branch only adds padding)', () => {
  const src = read('screens/components/ProtocolParts.js');
  const i = src.indexOf('<Pressable style={[s.scrim, { paddingBottom: centerGap }]}');
  assert.ok(i > 0, 'the scrim carries centerGap');
  const dt = src.slice(src.lastIndexOf('export function DTSheet', i), i);
  assert.match(dt, /const centerGap = useSheetGap\(16\)/);
  // the keyboard branch wraps the SAME scrim in a padding KeyboardAvoidingView: no second scrim without the inset
  assert.match(src, /<KeyboardAvoidingView style=\{s\.kbFill\} behavior="padding">\{scrim\}<\/KeyboardAvoidingView>/);
});

test('the notice and explainer sheets use the shared helpers, not their own Math.max(insets.bottom, ...) formula', () => {
  for (const f of ['components/UpdateNotice.js', 'components/FeatureExplainers.js', 'components/CurveCards.js', 'components/FeaturePreviews.js']) {
    assert.doesNotMatch(read(f), /Math\.max\(insets\.bottom/, f);
    assert.match(read(f), /useSheetGapAbove\(|footerBottomPad\(/, f);
  }
});

test('the demo, prompt and zoom sheets scroll inside a capped height and clear the bottom bar', () => {
  for (const [f, gapName] of [['screens/FoodChatScreen.js', 'demoGap'], ['screens/TodayScreen.js', 'promptGap'], ['screens/ProtocolsScreen.js', 'zoomGap']]) {
    const src = read(f);
    assert.match(src, new RegExp(`const ${gapName} = useSheetGap\\(16\\)`), f);
    assert.match(src, new RegExp(`paddingBottom: ${gapName}`), f);
    assert.match(src, /maxHeight: Math\.round\(win\w*\.?\w* \* 0\.86\)|maxHeight: Math\.round\(winH \* 0\.86\)|maxHeight: Math\.round\(windowHeight \* 0\.86\)/, f);
  }
  const vial = read('screens/components/NewVialPrompt.js');
  assert.equal((vial.match(/: \[s\.promptOverlay, \{ paddingBottom: sheetGap \}\]/g) || []).length, 2);
});

test('the curve, preview and explainer sheets sit no lower than before on any platform (iOS home indicator 34, Android 0 / 24 / 48)', async () => {
  const { sheetGapAbove } = await import('../lib/sheetInset.js');
  const before = (inset, extra) => Math.max(inset, 8) + extra; // the formulas removed 2026-12-13
  for (const [name, extra] of [['CurveCards', 8], ['FeaturePreviews', 8], ['FeatureExplainers', 22]]) {
    for (const inset of [0, 24, 34, 48]) assert.ok(sheetGapAbove(extra, inset) >= before(inset, extra), `${name} inset ${inset}`);
  }
  assert.equal(sheetGapAbove(8, 34), 42);
  assert.equal(sheetGapAbove(22, 34), 56);
  assert.equal(sheetGapAbove(8, 0), 16);
  assert.match(read('components/CurveCards.js'), /useSheetGapAbove\(8\)/);
  assert.match(read('components/FeaturePreviews.js'), /useSheetGapAbove\(8\)/);
  assert.match(read('components/FeatureExplainers.js'), /useSheetGapAbove\(22\)/);
});

// Fold 7 cover, gesture bar, 2026-12-13: the insulin diary row sheet (Editar / Apagar / Cancelar, DTActionSheet)
// sat about 25 px above the bar, tighter than the other sheets (about 60 px). Every action sheet keeps the shared
// footer gap (lib/footerGap FOOTER_GAP) above the system bar on Android, through useSheetGapFooter.
test('the action sheet keeps the shared footer gap above the system bar (Android inset + FOOTER_GAP), iOS unchanged', async () => {
  const { sheetGapFooter } = await import('../lib/sheetInset.js');
  const { footerBottomPad } = require('../lib/footerGap');
  for (const inset of [0, 24, 48]) {
    assert.ok(sheetGapFooter(30, inset, 'android') >= footerBottomPad(inset), `android ${inset}`);
    assert.ok(sheetGapFooter(30, inset, 'android') >= 30, `android keeps its base ${inset}`);
  }
  assert.equal(sheetGapFooter(30, 24, 'android'), 48);
  assert.equal(sheetGapFooter(30, 34, 'ios'), 30);
  const src = read('screens/components/ProtocolParts.js');
  const act = src.slice(src.indexOf('export function DTActionSheet'), src.indexOf('export function DTActionSheet') + 400);
  assert.match(act, /const gap = useSheetGapFooter\(30\)/);
  assert.match(src, /import \{[^}]*useSheetGapFooter[^}]*\} from '\.\.\/\.\.\/components\/useSheetInset'/);
});

test('no action sheet (DTActionSheet) goes back to the bare useSheetGap', () => {
  const src = read('screens/components/ProtocolParts.js');
  const i = src.indexOf('export function DTActionSheet');
  assert.doesNotMatch(src.slice(i, src.indexOf('\n}\n', i)), /useSheetGap\(/);
});

// Android 2026-12-13 (fold7c closed, dt1, both themes, gesture and 3-button): the glucose-unit sheets showed a thin strip of a
// different tint between the sheet and the navigation bar. The change sheet floated its edge-style (top corners only)
// surface above the scrim by useSheetGap (the scrim's tint under it); the question's bottom area was the native
// SafeAreaView padding. Both now extend their OWN surface under the bar: the sheet's paddingBottom (useSheetEdgePad) and
// the footer's, with the scrim / SafeAreaView adding nothing at the bottom.
test('glucose-unit sheets: the area under them is the sheet\'s own surface, not the scrim or the SafeAreaView', () => {
  const src = read('screens/components/GlucoseUnitSheets.js');
  assert.doesNotMatch(src, /useSheetGap\(/, 'no scrim gap under an edge sheet');
  assert.match(src, /const edgePad = useSheetEdgePad\(/);
  assert.match(src, /style=\{\[s\.sheet, \{ paddingBottom: edgePad \}\]\}/);
  assert.match(src, /style=\{\[s\.foot, \{ paddingBottom: footPad \}\]\}/);
  assert.match(src, /<SafeAreaView style=\{s\.screen\} edges=\{\['top', 'left', 'right'\]\}>/);
  assert.match(src, /style=\{s\.scrim\}/);
  assert.doesNotMatch(src, /s\.scrim, \{ paddingBottom/);
});

// Android 2026-12-14 (fold7c, dt1, gesture nav): the insulin dose / glucose / edit sheets (edge sheets, top corners only)
// ended ~90 px above the screen bottom with the scrim tint under them: the scrim carried useSheetGap, the sheet nothing.
// Rule for EVERY edge sheet (a style with borderTopLeftRadius): its own surface runs to the screen bottom (the sheet's
// paddingBottom carries the system inset through useSheetEdgePad / insets.bottom) and the file never lifts the sheet with a
// scrim gap (useSheetGap). Floating sheets (rounded on all corners) keep their gap. The list shrinks, never grows:
// a new edge sheet must follow the pattern; an exception needs a reason.
const EDGE_SHEET_FILES = [
  'screens/SerumCurveScreen.js', 'screens/LogScreen.js', 'screens/components/UnrecordedSheet.js',
  'screens/components/GlucoseUnitSheets.js', 'screens/components/BodyMapModal.js', 'screens/components/DoseFixSheet.js',
  'screens/components/DoseEditSheet.js', 'screens/components/InsulinSheets.js',
];
const EDGE_ALLOW = {}; // file -> reason, should stay empty

test('edge-sheet detector: every file with a top-corners-only sheet style is in EDGE_SHEET_FILES', () => {
  const found = APP_FILES.filter((f) => /borderTopLeftRadius: \d/.test(read(f)));
  const missing = found.filter((f) => !EDGE_SHEET_FILES.includes(f));
  assert.deepEqual(missing, [], 'a new edge sheet: add it to EDGE_SHEET_FILES and give its own surface the system inset');
});

test('every edge sheet puts the system inset in its own paddingBottom and never lifts itself with a scrim gap', () => {
  const bad = [];
  for (const f of EDGE_SHEET_FILES) {
    if (EDGE_ALLOW[f]) continue;
    const src = read(f);
    if (/useSheetGap\(|useSheetGapAbove\(|useSheetGapFooter\(/.test(src)) bad.push(`${f}: scrim gap helper`);
    if (!/style=\{\[s\.\w*[sS]heet\b[^\]]*paddingBottom: [^}]*(?:insets\.bottom|edgePad|pickerPad|sheetPad)/.test(src)) bad.push(`${f}: sheet paddingBottom without the inset`);
  }
  assert.deepEqual(bad, []);
  for (const [f, why] of Object.entries(EDGE_ALLOW)) assert.ok(why && fs.existsSync(path.join(ROOT, f)), `EDGE_ALLOW ${f} needs a reason`);
});

test('insulin sheets: the surface runs under the bar (sheet paddingBottom), the scrim only lifts above the keyboard', () => {
  const src = read('screens/components/InsulinSheets.js');
  assert.match(src, /const edgePad = useSheetEdgePad\(18\)/);
  assert.doesNotMatch(src, /useSheetGap\(/);
  assert.equal((src.match(/style=\{\[s\.sheet, \{ paddingBottom: kb\.lift \? 18 : edgePad \}, kb\.sheetStyle\]\}/g) || []).length, 2);
  const meas = read('screens/components/MeasurementSheet.js'); // DM-3: the "+ Medição" sheet sits the same way
  assert.match(meas, /const edgePad = useSheetEdgePad\(18\)/);
  assert.match(meas, /style=\{\[s\.sheet, \{ paddingBottom: kb\.lift \? 18 : edgePad \}, kb\.sheetStyle\]\}/);
  assert.equal((src.match(/style=\{\[s\.scrim, kb\.lift \? \{ paddingBottom: kb\.lift\.bottom \} : null\]\}/g) || []).length, 2);
});

// dt1 (1080x2340, density 450) 2026-12-14: the last pixel row under the dose sheet showed the scrim tint (sub-pixel
// rounding of the sheet's bottom). Every edge sheet's surface bleeds EDGE_BLEED dp past the screen bottom on Android
// (marginBottom: -2, spread from EDGE_BLEED of components/useSheetInset), so the last row is always the sheet's own.
test('edge-sheet bleed: Android surface runs past the bottom edge, iOS untouched', () => {
  const { sheetEdgeBleed, EDGE_BLEED_DP } = require('../lib/sheetInset');
  assert.deepEqual(sheetEdgeBleed('android'), { marginBottom: -EDGE_BLEED_DP });
  assert.ok(EDGE_BLEED_DP >= 1);
  assert.deepEqual(sheetEdgeBleed('ios'), {});
});

test('every edge sheet style spreads EDGE_BLEED (the surface covers the last pixel row)', () => {
  const bad = [];
  for (const f of EDGE_SHEET_FILES) {
    const src = read(f);
    if (!/import \{[^}]*\bEDGE_BLEED\b[^}]*\} from '[./]+\/components\/useSheetInset'/.test(src)) bad.push(`${f}: no EDGE_BLEED import`);
    if (!/\.\.\.EDGE_BLEED\b/.test(src)) bad.push(`${f}: sheet style without ...EDGE_BLEED`);
  }
  assert.deepEqual(bad, []);
});

// iPhone Duo closed, 2026-12-16: the status column (time, Wi-Fi) sits on the screen's right side and covered the right
// corner of every edge-to-edge sheet and window (the Glucose sheet lost its close button, the unrecorded-doses question
// lost its title). A Modal is its own root, so PresenceModal (the one Modal every window uses) keeps its content inside the
// side safe area. Android and a normal iPhone in portrait report 0 on both sides: nothing changes there.
test('sheetSidePad: the side safe area becomes left / right padding, 0 stays 0', () => {
  const { sheetSidePad } = require('../lib/sheetInset');
  assert.deepEqual(sheetSidePad(0, 0), { paddingLeft: 0, paddingRight: 0 });
  assert.deepEqual(sheetSidePad(undefined, undefined), { paddingLeft: 0, paddingRight: 0 });
  assert.deepEqual(sheetSidePad(0, 52.4), { paddingLeft: 0, paddingRight: 52.4 });
  assert.deepEqual(sheetSidePad(47, 0), { paddingLeft: 47, paddingRight: 0 });
  assert.deepEqual(sheetSidePad(-3, 5), { paddingLeft: 0, paddingRight: 5 });
});

test('PresenceModal keeps every window inside the side safe area (insets.left / insets.right)', () => {
  const pm = read('components/PresenceModal.js');
  assert.match(pm, /useSafeAreaInsets\(\)/);
  assert.match(pm, /sheetSidePad\(insets\.left, insets\.right\)/);
  assert.match(pm, /<View style=\{\[s\.fill, side\]\} \{\.\.\.tapAwayProps\}>/);
});
