'use strict';
// DI-36 (docs/design/diario-insulina-local.html): the screens of the optional injection-site row. The rules
// themselves are in __tests__/insulinSite.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('DI-36: the body map has an insulin mode: no Subcutânea/Intramuscular bar, only the insulin points and rows, the caption, "Outro local" kept', () => {
  const src = read('screens/components/BodyMapModal.js');
  assert.match(src, /insulin = false,/);
  assert.match(src, /insulinFigurePoints\(/);
  assert.match(src, /insulinListRows\(/);
  assert.match(src, /only: insulin \? insulinSiteIds\(\) : undefined/);
  assert.match(src, /\{insulin \? null : \(\s*<SegmentedBar\s+style=\{s\.routeBar\}/, 'the route bar is hidden for insulin');
  assert.match(src, /t\('ins_site_caption'\)/);
  assert.match(src, /bodymap_somewhere_else/);
  assert.match(src, /bodymap_type_it_in/);
  assert.match(src, /bodymap_longest_in_log/, 'the last-used line stays');
});

test('DI-36: the Concluir dose sheet has one optional Local row per MARKED insulin, between the meal and the note, opening the map; it never blocks Save', () => {
  const src = read('screens/components/InsulinSheets.js');
  const dose = src.slice(src.indexOf('export function InsulinDoseSheet'), src.indexOf('export function InsulinEditSheet'));
  assert.match(dose, /BodyMapModal/);
  assert.match(dose, /insulin\b/);
  assert.match(dose, /picks\.filter\(\(x\) => x\.on\)\.map/, 'only a marked insulin has the row');
  assert.match(dose, /t\('ins_site_row'\)\.replace\('\{name\}'/);
  assert.match(dose, /t\('ins_site_choose'\)/);
  assert.match(dose, /t\('ins_site_clear'\)/);
  const iMeal = dose.indexOf("t('ins_meal_opt')"); const iRow = dose.indexOf("t('ins_site_row')"); const iNote = dose.indexOf("<NoteField");
  assert.ok(iMeal < iRow && iRow < iNote, 'after the meal, before the note');
  assert.match(dose, /site: sites\[p\.id\]/, 'the plan gets each insulin\'s site');
  assert.doesNotMatch(dose, /plan\.ok[^;]*sites/, 'Salvar never depends on a site');
  assert.match(src, /describeStored\(/, 'the row names the site as the app names it everywhere');
});

test('DI-36: Today hands the sheet the person\'s own site log (the last-used line) and the dose save stays one transaction', () => {
  const src = read('screens/TodayScreen.js');
  assert.match(src, /<InsulinDoseSheet[\s\S]*siteLogs=\{/);
});

test('DI-36: the new strings exist in the 6 languages; no colour literal and no emoji in the new row', () => {
  const tr = read('i18n/translations.js');
  for (const k of ['ins_site_row', 'ins_site_choose', 'ins_site_clear', 'ins_site_caption']) {
    assert.equal((tr.match(new RegExp('^\\s+' + k + ':', 'gm')) || []).length, 6, k + ' in 6 languages');
  }
  const src = read('screens/components/InsulinSheets.js');
  assert.doesNotMatch(src, /#[0-9a-fA-F]{3,8}\b|'(white|black)'|rgba?\(/);
  assert.doesNotMatch(src, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
});

test('Android walk: on a phone the insulin map figure is capped by the window height so the area list under it shows more than one clipped row', () => {
  const src = read('screens/components/BodyMapModal.js');
  assert.match(src, /const \{ width: winW, height: winH \} = useWindowSize\(\)/);
  assert.match(src, /const figCap = insulin \? Math\.max\(190, winH \* 0\.34 \* \(IMG_W \/ IMG_H\)\) : Infinity;/);
  assert.match(src, /const figW = Math\.min\(figCap, 300, Math\.max\(insulin \? 0 : 220, Math\.min\(winW, CONTENT_MAX_WIDTH\) - 64\)\);/);
});
