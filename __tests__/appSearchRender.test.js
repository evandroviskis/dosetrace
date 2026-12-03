'use strict';
// AS-15 (docs/specs/app-search.md), the drawing half. Found on the Fold emulator 2026-12-03: a two-letter word
// that lists 37 to 59 places ("ch", "co") took 85 to 144 ms to commit with the matcher at 2 ms, because every
// place row was drawn again on every keystroke. Fix: memoised rows with stable props (an unchanged row is not
// drawn again), and a keystroke draws at once the rows already on screen plus at most FIRST_NEW_ROWS new ones,
// the rest as the list is scrolled toward its end: the same rows in the same order, all reachable.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const code = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const S = require('../lib/appSearch');

const row = (id, g) => ({ id, g });
const GROUPS = S.groupRows([
  row('a1', 'today'), row('a2', 'today'), row('a3', 'today'),
  row('b1', 'prot'), row('b2', 'prot'), row('b3', 'prot'), row('b4', 'prot'),
  row('c1', 'body'), row('c2', 'body'),
]);
const ids = (gs) => gs.map((g) => `${g.g}:${g.rows.map((r) => r.id).join(',')}`).join(' ');

test('AS-15: the first draw is a prefix of the list (same order), counting only rows not drawn before', () => {
  // Nothing drawn before, 4 new rows allowed: the first 4 rows, the rest after.
  let d = S.firstDraw(GROUPS, new Set(), 4);
  assert.equal(ids(d.groups), 'today:a1,a2,a3 prot:b1');
  assert.equal(d.cut, true);
  // Rows already on screen are free: a narrowing word (most rows were drawn) draws everything at once.
  d = S.firstDraw(GROUPS, new Set(['a1', 'a2', 'a3', 'b1', 'b2', 'b3', 'b4', 'c1']), 1);
  assert.equal(ids(d.groups), ids(GROUPS));
  assert.equal(d.cut, false);
  // The cut never skips a new row to draw an old one after it (order kept): b2 is new and over the budget,
  // so c1 (drawn before) waits with it.
  d = S.firstDraw(GROUPS, new Set(['a1', 'a2', 'a3', 'b1', 'c1']), 0);
  assert.equal(ids(d.groups), 'today:a1,a2,a3 prot:b1');
  assert.equal(d.cut, true);
  // A group keeps its full count for the header: the drawn group carries the whole list in .all.
  assert.equal(d.groups[1].all.length, 4);
  // Unlimited: everything.
  d = S.firstDraw(GROUPS, new Set(), Infinity);
  assert.equal(ids(d.groups), ids(GROUPS));
  assert.equal(d.cut, false);
});

test('AS-15: the search screen draws rows through memoised components with stable props', () => {
  const s = code('screens/AppSearchScreen.js');
  assert.match(s, /const PlaceRow = memo\(function PlaceRow\(/, 'place rows are memoised');
  assert.match(s, /const TextRow = memo\(function TextRow\(/, 'text rows are memoised');
  // A new hit for the same paragraph, excerpt and marks does not draw the row again.
  assert.match(s, /\}, \(a, b\) => a\.sep === b\.sep && a\.s === b\.s && a\.colors === b\.colors && a\.onOpen === b\.onOpen && sameHit\(a\.hit, b\.hit\)\);/);
  // The tap handler is one stable function for every row (a new closure per row per keystroke drew them all again).
  assert.match(s, /const onPlace = useCallback\(\(r\) => openPlaceRef\.current\(r\), \[\]\)/);
  assert.match(s, /<PlaceRow key=\{r\.id\} row=\{r\} sep=\{i > 0\} s=\{s\} colors=\{colors\} onOpen=\{onPlace\} \/>/);
  assert.doesNotMatch(s, /onPress=\{\(\) => openPlace\(r\)\}/, 'no per-row closure in the screen');
  // The first draw after a keystroke is bounded; the rest is drawn as the list is scrolled toward its end, or at
  // once while the drawn rows do not fill the list (every row reachable).
  assert.match(s, /firstDraw\(listGroups, baseRef\.current, FIRST_NEW_ROWS \+ more\)/);
  // The base is what was drawn when the key came: a re-render between keystrokes never adds rows by itself.
  assert.match(s, /const onType = \(v\) => \{\s*baseRef\.current = drawnRef\.current; growRef\.current = 0;\s*setQ\(v\); setQuery\(v\); setShowAll\(false\); setMore\(0\);/);
  // The text rows are the list's last group, inside the same budget (a new text row costs as much as a place row).
  assert.match(s, /groups\.concat\(\[\{ g: TEXT_GROUP, rows: shownTexts\.map\(\(h\) => \(\{ id: textKey\(h\), hit: h \}\)\) \}\]\)/);
  assert.match(s, /onScroll=\{\(e\) => \{ metricsRef\.current\.y = e\.nativeEvent\.contentOffset\.y; askMore\(\); \}\}/);
  assert.match(s, /onContentSizeChange=\{\(w, h\) => \{ metricsRef\.current\.content = h; askMore\(\); \}\}/);
  assert.match(s, /onLayout=\{\(e\) => \{ metricsRef\.current\.h = e\.nativeEvent\.layout\.height; askMore\(\); \}\}/);
  assert.match(s, /if \(m\.content - \(m\.y \+ m\.h\) > m\.h \/ 4\) return;/);
  assert.match(s, /requestAnimationFrame\(\(\) => \{ if \(growRef\.current === next\) setMore\(next\); \}\)/);
  // "Mostrar mais" closes the list: shown once every row above it is drawn (order kept).
  assert.match(s, /!draw\.cut && texts\.length > shownTexts\.length/);
  // The group header keeps the full count while its rows are still being drawn.
  assert.match(s, /block\(t\(g\.titleKey\), g\.all\.length, g\.rows\.map\(placeRow\), g\.g\)/);
});

// The search rows' icons (Fold emulator 2026-12-03: a place row cost about 4 ms to draw for the first time, most
// of it SvgXml reading the icon's SVG text character by character on every mount). Each drawing (name + colour)
// is read once and reused; the drawing itself is unchanged (same SVG, stroke 72/1024).
test('AS-15: FeatureIcon reads each drawing once and reuses it', () => {
  const s = code('components/FeatureIcon.js');
  assert.match(s, /const DRAWINGS = new Map\(\)/);
  assert.match(s, /parse\(xml\.replace\(\/__C__\/g, color\)\.replace\(\/stroke-width="54"\/g, 'stroke-width="72"'\)\)/);
  assert.match(s, /<SvgAst ast=\{ast\} override=\{\{ width: size, height: size \}\} \/>/);
  assert.doesNotMatch(s, /<SvgXml/);
});
