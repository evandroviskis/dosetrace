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
// is Premium (Dose in the body, Your real numbers, the marker chart, the food log after 7 free days) and cap6 sells the
// reminder check (iPhone server reminders still in test) instead of "Reminders that actually arrive". The store
// headlines keep the old wording until the app session changes them.
const CAPS = {
  en: ['Dose in the body — an estimate (Premium)', 'Every dose today, at a glance', 'Your syringe, in units and ml', 'Your real numbers (Premium)', 'Every lab result on one chart (Premium)', 'Log meals in your own words — free for 7 days from first use, then Premium', 'Check your reminders are on'],
  es: ['Dosis en el cuerpo — una estimación (Premium)', 'Las dosis del día de un vistazo', 'Tu jeringa, en unidades y ml', 'Tus cifras reales (Premium)', 'Todos tus análisis en un gráfico (Premium)', 'Registra comidas con tus palabras — gratis 7 días desde el primer uso, luego Premium', 'Comprueba que tus recordatorios estén activos'],
  pt: ['Dose no corpo — uma estimativa (Premium)', 'As doses do dia num relance', 'Sua seringa, em unidades e ml', 'Seus números reais (Premium)', 'Todos os exames num só gráfico (Premium)', 'Registre refeições com suas palavras — grátis por 7 dias a partir do primeiro uso, depois Premium', 'Verifique se seus lembretes estão ligados'],
  fr: ['Dose dans le corps — une estimation (Premium)', "Les doses du jour en un coup d'œil", 'Votre seringue, en unités et ml', 'Vos vrais chiffres (Premium)', 'Toutes vos analyses sur un graphique (Premium)', 'Notez vos repas avec vos mots — gratuit 7 jours dès la première utilisation, puis Premium', 'Vérifiez que vos rappels sont actifs'],
  de: ['Dosis im Körper — eine Schätzung (Premium)', 'Alle Dosen des Tages auf einen Blick', 'Deine Spritze, in Einheiten und ml', 'Deine echten Zahlen (Premium)', 'Alle Laborwerte in einem Diagramm (Premium)', 'Mahlzeiten in deinen Worten — 7 Tage ab der ersten Nutzung gratis, dann Premium', 'Prüfe, ob deine Erinnerungen aktiv sind'],
  it: ['Dose nel corpo — una stima (Premium)', "Le dosi del giorno a colpo d'occhio", 'La tua siringa, in unità e ml', 'I tuoi numeri reali (Premium)', 'Tutti gli esami in un grafico (Premium)', 'Registra i pasti con parole tue — gratis per 7 giorni dal primo uso, poi Premium', 'Verifica che i promemoria siano attivi'],
};
const LANG_ORDER = ['en', 'es', 'pt', 'fr', 'de', 'it'];

// Each language block keeps its captions on one line: cap0: '…', cap1: "…", …
function captionLines() {
  return i18n.split('\n').filter((l) => /\bcap0:/.test(l)).map((l) => {
    const out = {};
    for (const m of l.matchAll(/\b(cap\d):\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g)) out[m[1]] = (m[2] !== undefined ? m[2] : m[3]).replace(/\\'/g, "'");
    return out;
  });
}

test('gallery shows the seven store captures in store order, each file present', () => {
  const srcs = [...html.matchAll(/<figure class="shot">[\s\S]*?<img src="\/assets\/shots\/([^"]+)\.jpg"/g)].map((m) => m[1]);
  assert.deepStrictEqual(srcs, SHOTS);
  for (const s of SHOTS) assert.ok(fs.existsSync(path.join(WEB, 'assets', 'shots', s + '.jpg')), s + '.jpg missing');
  const caps = [...html.matchAll(/data-i18n="(cap\d)"/g)].map((m) => m[1]);
  assert.deepStrictEqual(caps, SHOTS.map((_, i) => 'cap' + i));
});

test('hero phone shows the current Today capture', () => {
  assert.match(html, /class="phone-screen"><img src="\/assets\/shots\/02-today\.jpg"/);
});

test('no old screenshot is left behind (replace, never pile up)', () => {
  const files = fs.readdirSync(path.join(WEB, 'assets', 'shots')).sort();
  assert.deepStrictEqual(files, SHOTS.map((s) => s + '.jpg').sort());
});

test('captions are the store headlines in all six languages', () => {
  const lines = captionLines();
  assert.strictEqual(lines.length, 6);
  LANG_ORDER.forEach((lang, li) => {
    CAPS[lang].forEach((cap, i) => assert.strictEqual(lines[li]['cap' + i], cap, `${lang} cap${i}`));
    assert.strictEqual(lines[li].cap7, undefined);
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
