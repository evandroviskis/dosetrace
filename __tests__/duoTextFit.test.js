// iPhone Duo simulator (Expo SDK 58, 2026-11-29): text cut on the Today ring card and a tab title
// broken inside its word. A cut number or a word split in two is a bug (founder rule), on any phone.
//
// 1. Open Duo: the Today left page (the embedded Dose log) lost the window's side inset a second time.
//    BookPanes already sits in the screen's safe area; an embedded page that asks for the left/right
//    edges again was padded by the ~84 pt status column too, so the ring card shrank and "30 dias" /
//    "9 de 13" were cut to "30 d…" / "9 de…". An embedded page takes no side edge.
// 2. Closed Duo (366 pt of page): the side labels' size is an estimate calibrated on Android; on iOS
//    "30 dias" still ran past its column and was cut. The labels stay on one line (A-136) and shrink
//    to fit, measured by the platform, never cut.
// 3. "Meus protocolos" broke as "protocolo / s": the title fit counted the closed Duo's status column
//    as page (fixed with lib/bookLayout pageWidth, tested in bookLayout.test.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('an embedded book page takes no side safe-area edge (the screen around BookPanes already did)', () => {
  for (const f of ['screens/LogScreen.js', 'screens/ProgressScreen.js', 'screens/SerumCurveScreen.js', 'screens/AppSearchScreen.js']) {
    const m = read(f).match(/<SafeAreaView style=\{s\.container\} edges=\{embedded \? (\[[^\]]*\])/);
    assert.ok(m, `${f}: embedded edges`);
    assert.equal(m[1], '[]', `${f}: ${m[1]}`);
  }
  const chat = read('screens/FoodChatScreen.js').match(/const edges = embedded \? (\[[^\]]*\]) :/);
  assert.ok(chat);
  assert.equal(chat[1], '[]');
});

test('the ring card side labels stay on one line and shrink to fit, never cut', () => {
  const src = read('screens/components/TodayTracker.js');
  for (const st of ['sideLabel', 'sideSub']) {
    assert.match(src, new RegExp(`style=\\{\\[s\\.${st}, \\{ fontSize: (label|sub)Size \\}\\]\\} numberOfLines=\\{1\\} adjustsFontSizeToFit minimumFontScale=\\{0\\.75\\}>`), st);
  }
});

// 4. Closed Duo, "Meus protocolos": the title's words are measured one per line in a hidden box. The box
//    was 1 pt tall with overflow hidden; React Native 0.88 reports onTextLayout lines only inside the
//    box's height, so only "Meus" (87 pt) came back, never "protocolos" (~172 pt), and the title never
//    went under the corner (read from the Duo simulator log: titleWordW 87.5, page 382, slot 169).
//    The box keeps its height to its content (still off screen, invisible, out of the flow).
test('the title-word measure box does not clip its lines (every word is measured)', () => {
  const src = read('components/SearchCorner.js');
  const box = /box: \{([^}]*)\}/.exec(src);
  assert.ok(box, 'm.box');
  assert.doesNotMatch(box[1], /height:|overflow: 'hidden'/, box[1]);
  assert.match(box[1], /position: 'absolute'/);
  assert.match(box[1], /opacity: 0/);
  assert.match(box[1], /left: -3000/);
});

// The trackerFit rules on the closed Duo's page (366 pt: slab 334, interior 294), every language: the
// text column it leaves holds the longest label and count at the smallest size the text may take.
function loadFit() {
  const { code } = babel.transformSync(read('lib/trackerFit.js'), { plugins: ['@babel/plugin-transform-modules-commonjs'], babelrc: false, configFile: false });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', code)(mod, mod.exports, require);
  return mod.exports;
}
const T = (lang, key) => {
  const src = read('i18n/translations.js');
  const blocks = src.split(/\n  (?='[a-z]{2}': \{)/);
  const block = blocks.find((b) => b.startsWith(`'${lang}': {`));
  const m = block && new RegExp(`\\n\\s+${key}: '([^']*)'`).exec(block);
  return m ? m[1] : null;
};

test('closed Duo, all 6 languages: the side labels fit their column at their smallest size', () => {
  const F = loadFit();
  const inner = 294;
  const fit = F.trackerFit(inner, [43, 69]);
  const column = F.textColumn(inner, fit, [43, 69]);
  assert.ok(column >= F.TRACKER.TEXT_MIN - 1, `column ${column}`);
  for (const lang of ['en', 'es', 'pt', 'fr', 'de', 'it']) {
    const l7 = T(lang, 'today_ring_7d');
    const l30 = T(lang, 'today_ring_30d');
    const of = T(lang, 'vials_count_of');
    assert.ok(l7 && l30 && of, lang);
    const size = F.sideTextSize(column, [l7, l30], 15, F.labelEm);
    assert.ok(F.labelEm(l30) * size * 0.75 <= column, `${lang} "${l30}" at its smallest size fits ${column}`);
    const sub = of.replace('{x}', '99').replace('{y}', '99');
    const subSize = F.sideTextSize(column, [sub], 13, 0.5);
    assert.ok(sub.length * 0.5 * subSize * 0.75 <= column, `${lang} "${sub}"`);
  }
});
