// dosetrace.io shows the app as it is in the stores (founder 2026-11-02: "O website ainda está com os
// screenshots incorretos"). The gallery uses the same seven real captures as the App Store / Google Play
// slides (store/screenshots/raw/en on redesign/graduated), with the store headlines as captions in all six
// languages, and no caption names a screen the app no longer has.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const WEB = path.join(__dirname, '..', 'web');
const html = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8');
const i18n = fs.readFileSync(path.join(WEB, 'i18n.js'), 'utf8');

const SHOTS = ['01-curve', '02-today', '03-doses', '04-progress', '05-labs', '06-food', '07-reminders'];

// Store headlines (store/screenshots/captions.json, h without the cobalt markers). Exception, ads panel 98
// (04/12): cap2 drops "syringe math" (founder 2026-12-04, no calculation wording) and names the app screen
// (Your syringe, in units and ml); the store's caption 03 still says "Syringe math" until the app session changes it.
// Exception, Website session 2026-12-10 (checked in app 1.3.2, siteHomeTruth.test.js): cap0, cap3, cap4 and cap5 say what
// is Premium (Estimated amount in the body, Your real numbers, the marker chart, the food log after 7 free days) and cap6 sells the
// reminder check (iPhone server reminders still in test) instead of "Reminders that actually arrive". The store
// headlines keep the old wording until the app session changes them.
const CAPS = {
  en: ['Estimated amount in the body (Premium)', 'Every dose today, at a glance', 'Your syringe, in units and ml', 'Your real numbers (Premium)', 'Every lab result on one chart (Premium)', 'Log meals in your own words — free for 7 days from first use, then Premium', 'Check your reminders are on'],
  es: ['Cantidad estimada en el cuerpo (Premium)', 'Las dosis del día de un vistazo', 'Tu jeringa, en unidades y ml', 'Tus cifras reales (Premium)', 'Todos tus análisis en un gráfico (Premium)', 'Registra comidas con tus palabras — gratis 7 días desde el primer uso, luego Premium', 'Comprueba que tus recordatorios estén activos'],
  pt: ['Quantidade estimada no corpo (Premium)', 'As doses do dia num relance', 'Sua seringa, em unidades e ml', 'Seus números reais (Premium)', 'Todos os exames num só gráfico (Premium)', 'Registre refeições com suas palavras — grátis por 7 dias a partir do primeiro uso, depois Premium', 'Verifique se seus lembretes estão ligados'],
  fr: ['Quantité estimée dans le corps (Premium)', "Les doses du jour en un coup d'œil", 'Votre seringue, en unités et ml', 'Vos vrais chiffres (Premium)', 'Toutes vos analyses sur un graphique (Premium)', 'Notez vos repas avec vos mots — gratuit 7 jours dès la première utilisation, puis Premium', 'Vérifiez que vos rappels sont actifs'],
  de: ['Geschätzte Menge im Körper (Premium)', 'Alle Dosen des Tages auf einen Blick', 'Deine Spritze, in Einheiten und ml', 'Deine echten Zahlen (Premium)', 'Alle Laborwerte in einem Diagramm (Premium)', 'Mahlzeiten in deinen Worten — 7 Tage ab der ersten Nutzung gratis, dann Premium', 'Prüfe, ob deine Erinnerungen aktiv sind'],
  it: ['Quantità stimata nel corpo (Premium)', "Le dosi del giorno a colpo d'occhio", 'La tua siringa, in unità e ml', 'I tuoi numeri reali (Premium)', 'Tutti gli esami in un grafico (Premium)', 'Registra i pasti con parole tue — gratis per 7 giorni dal primo uso, poi Premium', 'Verifica che i promemoria siano attivi'],
};
const LANG_ORDER = ['en', 'es', 'pt', 'fr', 'de', 'it'];

// App 1.3.3 slides (founder board, origin website, 2026-12-17, option A): two more slides after the seven, the
// measurements diary and the home-screen widget. They sit in blocks marked SLIDE-1.3.3 so they can leave on
// publication day without touching anything else (delete the block, keep cap7/cap8 in i18n.js or delete them).
// The captures do not exist yet (to be taken: store position 3 and 4); the site never shows a stand-in picture.
const NEW_SLIDES = [
  { id: 'diary', file: '08-diario', cap: 'cap7' },
  { id: 'widget', file: '09-widget', cap: 'cap8' },
];
const NEW_CAPS = {
  en: ['Your measurements, day by day', 'Your next dose on the home screen'],
  es: ['Tus mediciones, día a día', 'Tu próxima dosis en la pantalla de inicio'],
  pt: ['Suas medições, dia a dia', 'Sua próxima dose na tela inicial'],
  fr: ['Vos mesures, jour après jour', 'Votre prochaine dose sur l’écran d’accueil'],
  de: ['Deine Messwerte, Tag für Tag', 'Deine nächste Dosis auf dem Startbildschirm'],
  it: ['Le tue misurazioni, giorno per giorno', 'La prossima dose nella schermata Home'],
};
const BLOCK = (id) => new RegExp('<!-- SLIDE-1\\.3\\.3 ' + id + ' [^>]*-->\\n([\\s\\S]*?)\\n[ \\t]*<!-- /SLIDE-1\\.3\\.3 ' + id + ' -->');
const withoutNewSlides = () => NEW_SLIDES.reduce((h, n) => h.replace(BLOCK(n.id), ''), html);

// Each language block keeps its captions on one line: cap0: '…', cap1: "…", …
function captionLines() {
  return i18n.split('\n').filter((l) => /\bcap0:/.test(l)).map((l) => {
    const out = {};
    for (const m of l.matchAll(/\b(cap\d):\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g)) out[m[1]] = (m[2] !== undefined ? m[2] : m[3]).replace(/\\'/g, "'");
    return out;
  });
}

test('gallery shows the seven store captures in store order, each file present, then the two 1.3.3 slides', () => {
  const srcs = [...html.matchAll(/<figure class="shot">[\s\S]*?<img src="\/assets\/shots\/([^"]+)\.jpg"/g)].map((m) => m[1]);
  assert.deepStrictEqual(srcs, SHOTS.concat(NEW_SLIDES.map((n) => n.file)));
  for (const s of SHOTS) assert.ok(fs.existsSync(path.join(WEB, 'assets', 'shots', s + '.jpg')), s + '.jpg missing');
  const caps = [...html.matchAll(/data-i18n="(cap\d)"/g)].map((m) => m[1]);
  assert.deepStrictEqual(caps, SHOTS.concat(NEW_SLIDES.map((n) => n.file)).map((_, i) => 'cap' + i));
});

test('1.3.3 slides: each one is a marked block that names its image path, and removing both leaves the old gallery intact', () => {
  for (const n of NEW_SLIDES) {
    const m = html.match(BLOCK(n.id));
    assert.ok(m, n.id + ' block');
    assert.match(m[0], new RegExp('^<!-- SLIDE-1\\.3\\.3 ' + n.id + ' [^>]*web/assets/shots/' + n.file + '\\.jpg'), n.id + ' comment documents the path');
    assert.equal((m[1].match(/<figure class="shot">/g) || []).length, 1, n.id + ' is one figure');
    assert.ok(m[1].includes('<img src="/assets/shots/' + n.file + '.jpg"'), n.id + ' image path');
    assert.ok(m[1].includes('data-i18n="' + n.cap + '"'), n.id + ' caption key');
    assert.ok(m[1].includes('loading="lazy"') && /alt="[^"]{10,}"/.test(m[1]), n.id + ' alt text');
  }
  const rest = withoutNewSlides();
  const srcs = [...rest.matchAll(/<figure class="shot">[\s\S]*?<img src="\/assets\/shots\/([^"]+)\.jpg"/g)].map((m) => m[1]);
  assert.deepStrictEqual(srcs, SHOTS);
  assert.deepStrictEqual([...rest.matchAll(/data-i18n="(cap\d)"/g)].map((m) => m[1]), SHOTS.map((_, i) => 'cap' + i));
  assert.doesNotMatch(rest, /SLIDE-1\.3\.3|08-diario|09-widget/);
});

// The pictures are still to be taken (no stand-in image, founder option A). Until they are in web/assets/shots this is
// reported as TODO; once a file exists it must be a real jpg of the store size.
for (const n of NEW_SLIDES) {
  const file = path.join(WEB, 'assets', 'shots', n.file + '.jpg');
  test('1.3.3 slide image ' + n.file + '.jpg is present (640 x 1391 jpg)', { todo: fs.existsSync(file) ? false : 'capture still to be taken; publish without the slide until it exists' }, () => {
    const b = fs.readFileSync(file);
    assert.equal(b[0], 0xff); assert.equal(b[1], 0xd8);
  });
}

test('hero phone shows the current Today capture', () => {
  assert.match(html, /class="phone-screen"><img src="\/assets\/shots\/02-today\.jpg"/);
});

test('no old screenshot is left behind (replace, never pile up)', () => {
  const files = fs.readdirSync(path.join(WEB, 'assets', 'shots')).sort();
  const allowed = SHOTS.concat(NEW_SLIDES.map((n) => n.file)).map((s) => s + '.jpg').sort();
  assert.ok(files.every((f) => allowed.includes(f)), 'unexpected file in assets/shots: ' + files.filter((f) => !allowed.includes(f)));
  for (const s of SHOTS) assert.ok(files.includes(s + '.jpg'), s);
});

test('captions are the store headlines in all six languages', () => {
  const lines = captionLines();
  assert.strictEqual(lines.length, 6);
  LANG_ORDER.forEach((lang, li) => {
    CAPS[lang].forEach((cap, i) => assert.strictEqual(lines[li]['cap' + i], cap, `${lang} cap${i}`));
    assert.strictEqual(lines[li].cap7, NEW_CAPS[lang][0], lang + ' cap7');
    assert.strictEqual(lines[li].cap8, NEW_CAPS[lang][1], lang + ' cap8');
    assert.strictEqual(lines[li].cap9, undefined);
  });
});

// The app calls the Reality check "Seus números reais" / "Tus cifras reales" / "Vos vrais chiffres" /
// "Deine echten Zahlen" / "I tuoi numeri reali" (founder 2026-10-02); the site uses the same term.
test('site names the Reality check with the app term in every language', () => {
  assert.doesNotMatch(i18n, /teste de realidade|chequeo real|bilan réel|Realitäts-Check|check di realtà/i);
  for (const term of ['Seus números reais', 'Tus cifras reales', 'Vos vrais chiffres', 'Deine echten Zahlen', 'I tuoi numeri reali']) {
    assert.ok((i18n.match(new RegExp(term, 'gi')) || []).length >= 2, term);
  }
});

test('site copy says one phone at a time (no multi-device sync)', () => {
  assert.doesNotMatch(i18n, /across your devices|multi-device|multidispositivo|entre seus aparelhos|en tus dispositivos/);
});
