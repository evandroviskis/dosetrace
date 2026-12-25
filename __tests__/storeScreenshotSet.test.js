// Store screenshot sets (founder 2026-12-24, panel 6999106b = A): Google Play takes 8 slides (no reminders
// photo), the App Store keeps 9; the upload script sends exactly the Play set. Captions 04 and 06 claim only
// what the app does (panel 8834b92d = A).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SHOTS = path.join(ROOT, 'store/screenshots');
const CAP = JSON.parse(fs.readFileSync(path.join(SHOTS, 'captions.json'), 'utf8'));
const LANGS = ['pt', 'en', 'es', 'fr', 'de', 'it'];
const pngs = (store, lang) => fs.readdirSync(path.join(SHOTS, store, lang)).filter((f) => f.endsWith('.png')).sort();
const APPLE = ['01_curve', '02_today', '03_diary', '04_widget', '05_doses', '06_progress', '07_labs', '08_food', '09_reminders'];

test('App Store set is 9 slides, Google Play set is the first 8, in all six languages', () => {
  assert.deepEqual(CAP.play_skip, ['09_reminders']);
  for (const l of LANGS) {
    assert.deepEqual(CAP[l].map((c) => c.file), APPLE, l);
    assert.deepEqual(pngs('apple', l), APPLE.map((f) => f + '.png'), `apple/${l}`);
    assert.deepEqual(pngs('play', l), APPLE.slice(0, 8).map((f) => f + '.png'), `play/${l}`);
  }
});

test('the slide builder and the Play upload both follow play_skip', () => {
  const read = (f) => fs.readFileSync(path.join(ROOT, 'scripts', f), 'utf8');
  assert.match(read('store-slides.cjs'), /store === 'play' && captions\.play_skip\.includes\(cap\.file\)\) continue/);
  assert.match(read('play-screenshots.cjs'), /files\.join\(\) !== want\.join\(\)/);
});

test('captions 04 and 06: no one-tap completion claim, about 3 weeks and never 7 days', () => {
  const weeks = { pt: 'cerca de 3 semanas', en: 'about 3 weeks', es: 'unas 3 semanas', fr: 'environ 3 semaines', de: 'etwa 3 Wochen', it: 'circa 3 settimane' };
  for (const l of LANGS) {
    const s = (file) => CAP[l].find((c) => c.file === file).s;
    assert.ok(s('06_progress').includes(weeks[l]), `${l} 06`);
    assert.doesNotMatch(s('06_progress'), /\b7\b/);
    assert.doesNotMatch(s('04_widget'), /toque|tap\b|toucher|geste|Tippen|tocco|widget|Widget/, `${l} 04`);
  }
});

// 2026-12-24: the labs caption promised a check BEFORE saving; the app saves what was read and lets you correct it after
// (BodyScreen, and the approved store listing says so).
test('the labs caption says the values are checked after the reading, never before saving', () => {
  const C = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'store/screenshots/captions.json'), 'utf8'));
  const langs = C.pt ? C : (C.captions || C.langs || Object.values(C).find((x) => x && x.pt));
  for (const l of ['pt', 'en', 'es', 'fr', 'de', 'it']) {
    const s = langs[l].find((x) => x.file === '07_labs').s;
    assert.doesNotMatch(s, /before|antes de|avant d|vor dem|prima di/i, l);
    assert.match(s, /afterwards|depois|después|ensuite|danach|poi /i, l);
  }
});
