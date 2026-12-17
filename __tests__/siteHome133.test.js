'use strict';
// Home page for app 1.3.3 (founder board, origin website, 2026-12-17, all A; proposal
// docs/design/home-e-privacidade-1-3-3.html part 1): three new feature cards (measurements diary, insulin in units,
// widget), "Measurements diary" in the Free list and in the answer to "Is DoseTrace free?", the diary in "What can I
// track?" and in the hero line, the same in the six languages. Published apart from the privacy policy and apart
// from the gallery slides (siteGallery.test.js).
// Text deviation from the proposal: the last clause of f7_d ("or replace your doctor" and its translations) is left out,
// because no public page may say "doctor" (siteSeo SEO-15, founder rule 2026-12-06).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const WEB = path.join(__dirname, '..', 'web');
const read = (p) => fs.readFileSync(path.join(WEB, p), 'utf8');
const LANGS = ['en', 'es', 'pt', 'fr', 'de', 'it'];
const KEYS = ['hero_lead', 'f7_t', 'f7_d', 'f8_t', 'f8_d', 'f9_t', 'f9_d', 'free_9', 'q1_a', 'q4_a'];
const NEW = ['f7_t', 'f7_d', 'f8_t', 'f8_d', 'f9_t', 'f9_d', 'free_9'];

const EXPECT = {
 "en": {
  "hero_lead": "DoseTrace is a private journal for medications, injectables, and supplements. Log doses and insulin, record your glucose and blood pressure, see the units on the syringe for the dose you entered, track vials, and journal your bloodwork — synced securely to your private account.",
  "f7_t": "Measurements diary",
  "f7_d": "Record blood glucose, blood pressure and pulse, or any other measure with the name and unit you choose, exactly as you type it. Tie a measurement to a medicine if you like. The diary only keeps what you type: it does not interpret your measurements.",
  "f8_t": "Insulin, in units",
  "f8_d": "Log each insulin application as the units you type and, if you like, a glucose reading and a note. The app does not calculate a dose, and insulin stays out of the Dose in the body estimate.",
  "f9_t": "Home-screen widget",
  "f9_d": "See your next dose, today’s doses or your vial on the home screen and the lock screen. The compound name stays hidden unless you choose to show it. The widget sends nothing off your phone.",
  "free_9": "Measurements diary",
  "q4_a": "Medications, injectables, and supplements: doses, schedules, vials and supply, bloodwork and labs over time, vaccines, a measurements diary (insulin, blood glucose, blood pressure, and other measures you name), plus energy/protein estimates and a “Dose in the body” estimate from your logged doses (Premium).",
  "q1_a": "Yes. Dose tracking, reminders, 1 active protocol, units on the syringe, the energy &amp; protein estimate, lab &amp; vaccine journals, a measurements diary, cloud sync, and 3 AI scans a month are all free. Premium unlocks unlimited protocols, more AI scans, the labs &amp; vaccines PDF, and progress tracking — with a free trial."
 },
 "es": {
  "hero_lead": "DoseTrace es un diario privado para medicamentos, inyectables y suplementos. Registra dosis e insulina, anota tu glucosa y tu presión arterial, ve las unidades en la jeringa para la dosis que indicaste, controla viales y registra tus análisis — sincronizado de forma segura con tu cuenta privada.",
  "f7_t": "Diario de mediciones",
  "f7_d": "Registra glucosa, presión arterial y pulso, u otra medida con el nombre y la unidad que elijas, tal como la escribas. Si quieres, une una medición a un medicamento. El diario solo guarda lo que escribes: no interpreta tus mediciones.",
  "f8_t": "Insulina, en unidades",
  "f8_d": "Registra cada aplicación de insulina con las unidades que escribas y, si quieres, una glucosa y una nota. La app no calcula dosis, y la insulina queda fuera de la estimación de Dosis en el cuerpo.",
  "f9_t": "Widget en la pantalla de inicio",
  "f9_d": "Mira tu próxima dosis, las dosis de hoy o tu vial en la pantalla de inicio y en la de bloqueo. El nombre del compuesto queda oculto, salvo que elijas mostrarlo. El widget no envía nada fuera de tu teléfono.",
  "free_9": "Diario de mediciones",
  "q4_a": "Medicamentos, inyectables y suplementos: dosis, calendarios, viales y suministro, análisis de sangre a lo largo del tiempo, vacunas, un diario de mediciones (insulina, glucosa, presión arterial y otras medidas que nombras tú), además de estimaciones de energía/proteína y una estimación de «Dosis en el cuerpo» a partir de tus dosis (Premium).",
  "q1_a": "Sí. El registro de dosis, los recordatorios, 1 protocolo activo, las unidades en la jeringa, la estimación de energía y proteína, los diarios de análisis y vacunas, el diario de mediciones, la sincronización en la nube y 3 escaneos con IA al mes son gratis. Premium desbloquea protocolos ilimitados, más escaneos, el PDF de análisis y vacunas y seguimiento del progreso — con prueba gratuita."
 },
 "pt": {
  "hero_lead": "DoseTrace é um diário privado para medicamentos, injetáveis e suplementos. Registre doses e insulina, anote sua glicemia e sua pressão arterial, veja as unidades na seringa para a dose que você digitou, controle frascos e acompanhe seus exames — sincronizado com segurança com a sua conta privada.",
  "f7_t": "Diário de medições",
  "f7_d": "Registre glicemia, pressão arterial e pulso, ou qualquer outra medida com o nome e a unidade que você escolher, exatamente como digitar. Se quiser, ligue uma medição a um medicamento. O diário apenas guarda o que você digita: não interpreta suas medições.",
  "f8_t": "Insulina, em unidades",
  "f8_d": "Registre cada aplicação de insulina com as unidades que você digitar e, se quiser, uma glicemia e uma anotação. O app não calcula dose, e a insulina fica fora da estimativa de Dose no corpo.",
  "f9_t": "Widget na tela inicial",
  "f9_d": "Veja sua próxima dose, as doses de hoje ou seu frasco na tela inicial e na tela de bloqueio. O nome do composto fica escondido, a menos que você escolha mostrá-lo. O widget não envia nada para fora do seu celular.",
  "free_9": "Diário de medições",
  "q4_a": "Medicamentos, injetáveis e suplementos: doses, cronogramas, frascos e estoque, exames ao longo do tempo, vacinas, um diário de medições (insulina, glicemia, pressão arterial e outras medidas que você nomeia), além de estimativas de energia/proteína e uma estimativa de “Dose no corpo” a partir das suas doses (Premium).",
  "q1_a": "Sim. Registro de doses, lembretes, 1 protocolo ativo, unidades na seringa, estimativa de energia e proteína, diários de exames e vacinas, o diário de medições, sincronização na nuvem e 3 leituras com IA por mês são grátis. O Premium libera protocolos ilimitados, mais leituras, o PDF de exames e vacinas e acompanhamento — com teste grátis."
 },
 "fr": {
  "hero_lead": "DoseTrace est un journal privé pour les médicaments, les injectables et les compléments. Enregistrez les doses et l’insuline, notez votre glycémie et votre tension artérielle, voyez les unités sur la seringue pour la dose saisie, suivez les flacons et consignez vos analyses — synchronisé en toute sécurité avec votre compte privé.",
  "f7_t": "Journal de mesures",
  "f7_d": "Notez votre glycémie, votre tension artérielle et votre pouls, ou toute autre mesure avec le nom et l’unité de votre choix, exactement comme vous la saisissez. Si vous le souhaitez, associez une mesure à un médicament. Le journal garde seulement ce que vous saisissez : il n’interprète pas vos mesures.",
  "f8_t": "Insuline, en unités",
  "f8_d": "Enregistrez chaque injection d’insuline avec les unités que vous saisissez et, si vous le souhaitez, une glycémie et une note. L’appli ne calcule aucune dose, et l’insuline reste en dehors de l’estimation « Dose dans le corps ».",
  "f9_t": "Widget sur l’écran d’accueil",
  "f9_d": "Voyez votre prochaine dose, les doses du jour ou votre flacon sur l’écran d’accueil et l’écran verrouillé. Le nom du composé reste masqué, sauf si vous choisissez de l’afficher. Le widget n’envoie rien hors de votre téléphone.",
  "free_9": "Journal de mesures",
  "q4_a": "Médicaments, injectables et compléments : doses, calendriers, flacons et stock, analyses dans le temps, vaccins, un journal de mesures (insuline, glycémie, tension artérielle et autres mesures que vous nommez), plus des estimations d’énergie/protéines et une estimation « Dose dans le corps » à partir de vos doses (Premium).",
  "q1_a": "Oui. Le suivi des doses, les rappels, 1 protocole actif, les unités sur la seringue, l’estimation d’énergie et protéines, les journaux d’analyses et vaccins, le journal de mesures, la synchro cloud et 3 scans IA par mois sont gratuits. Premium débloque protocoles illimités, plus de scans, le PDF des analyses et vaccins et suivi des progrès — avec essai gratuit."
 },
 "de": {
  "hero_lead": "DoseTrace ist ein privates Tagebuch für Medikamente, Injektionen und Nahrungsergänzung. Erfasse Dosen und Insulin, notiere Blutzucker und Blutdruck, sieh die Einheiten auf der Spritze für die eingegebene Dosis, verfolge Vials und halte deine Blutwerte fest — sicher mit deinem privaten Konto synchronisiert.",
  "f7_t": "Messwerte-Tagebuch",
  "f7_d": "Halte Blutzucker, Blutdruck und Puls fest, oder jeden anderen Messwert mit Namen und Einheit deiner Wahl, genau so, wie du ihn eingibst. Auf Wunsch verknüpfst du eine Messung mit einem Medikament. Das Tagebuch speichert nur, was du eingibst: Es deutet deine Messwerte nicht.",
  "f8_t": "Insulin, in Einheiten",
  "f8_d": "Erfasse jede Insulingabe mit den Einheiten, die du eingibst, und auf Wunsch mit Blutzucker und Notiz. Die App berechnet keine Dosis, und Insulin bleibt aus der „Dosis im Körper“-Schätzung heraus.",
  "f9_t": "Widget auf dem Startbildschirm",
  "f9_d": "Sieh deine nächste Dosis, die heutigen Dosen oder dein Vial auf dem Startbildschirm und dem Sperrbildschirm. Der Name des Wirkstoffs bleibt verborgen, solange du ihn nicht einblendest. Das Widget sendet nichts von deinem Handy.",
  "free_9": "Messwerte-Tagebuch",
  "q4_a": "Medikamente, Injektionen und Supplements: Dosen, Zeitpläne, Vials und Vorrat, Blutwerte über die Zeit, Impfungen, ein Messwerte-Tagebuch (Insulin, Blutzucker, Blutdruck und weitere Messwerte, die du selbst benennst), dazu Energie-/Protein-Schätzungen und eine „Dosis im Körper“-Schätzung aus deinen Dosen (Premium).",
  "q1_a": "Ja. Dosen-Tracking, Erinnerungen, 1 aktives Protokoll, Einheiten auf der Spritze, die Energie- &amp; Protein-Schätzung, Labor- &amp; Impf-Journale, das Messwerte-Tagebuch, Cloud-Sync und 3 KI-Scans pro Monat sind kostenlos. Premium schaltet unbegrenzte Protokolle, mehr Scans, das PDF von Labor &amp; Impfungen und Fortschritt frei — mit kostenloser Testphase."
 },
 "it": {
  "hero_lead": "DoseTrace è un diario privato per farmaci, iniettabili e integratori. Registra le dosi e l’insulina, segna glicemia e pressione arteriosa, vedi le unità sulla siringa per la dose inserita, monitora i flaconi e annota le analisi — sincronizzato in sicurezza con il tuo account privato.",
  "f7_t": "Diario delle misurazioni",
  "f7_d": "Registra glicemia, pressione arteriosa e polso, o qualsiasi altra misurazione con il nome e l’unità che scegli, esattamente come la scrivi. Se vuoi, collega una misurazione a un farmaco. Il diario conserva solo ciò che scrivi: non interpreta le tue misurazioni.",
  "f8_t": "Insulina, in unità",
  "f8_d": "Registra ogni somministrazione di insulina con le unità che scrivi e, se vuoi, una glicemia e una nota. L’app non calcola dosi, e l’insulina resta fuori dalla stima «Dose nel corpo».",
  "f9_t": "Widget nella schermata Home",
  "f9_d": "Vedi la prossima dose, le dosi di oggi o il flacone nella schermata Home e nel blocco schermo. Il nome del composto resta nascosto, a meno che tu scelga di mostrarlo. Il widget non invia nulla fuori dal tuo telefono.",
  "free_9": "Diario delle misurazioni",
  "q4_a": "Farmaci, iniettabili e integratori: dosi, calendari, flaconi e scorta, analisi nel tempo, vaccini, un diario delle misurazioni (insulina, glicemia, pressione arteriosa e altre misure a cui dai un nome), oltre a stime di energia/proteine e una stima «Dose nel corpo» dalle tue dosi (Premium).",
  "q1_a": "Sì. Registro dosi, promemoria, 1 protocollo attivo, le unità sulla siringa, la stima di energia e proteine, i diari di analisi e vaccini, il diario delle misurazioni, la sincronizzazione cloud e 3 scansioni con IA al mese sono gratis. Premium sblocca protocolli illimitati, più scansioni, il PDF di analisi e vaccini e monitoraggio — con prova gratuita."
 }
};

function dict() {
  const ctx = { window: {}, document: { readyState: 'loading', addEventListener() {} } };
  vm.runInNewContext(read('i18n.js'), ctx);
  return ctx.window.DT_I18N;
}
const strip = (s) => String(s).replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const home = read('index.html');
function staticText(key) {
  const m = home.match(new RegExp('data-i18n="' + key + '"[^>]*>([\\s\\S]*?)</(?:p|span|h3|div)>'));
  return m ? m[1] : null;
}

test('1.3.3 home: the new and changed texts are exactly the proposal in the six languages', () => {
  const D = dict();
  for (const l of LANGS) for (const k of KEYS) assert.equal(D[l][k], EXPECT[l][k], l + ' ' + k);
});

test('1.3.3 home: the static English of index.html says the same as i18n.js (no script needed)', () => {
  const D = dict();
  for (const k of NEW.concat(['hero_lead', 'q1_a', 'q4_a'])) assert.equal(staticText(k), D.en[k], 'index.html ' + k);
});

test('1.3.3 home: the feature grid has nine cards, the three new ones last, in the same markup as the others', () => {
  const grid = home.slice(home.indexOf('<div class="features-grid">'), home.indexOf('<!-- SCREENS -->'));
  const cards = [...grid.matchAll(/<article class="(fcard reveal(?: d\d)?)">([\s\S]*?)<\/article>/g)];
  assert.equal(cards.length, 9);
  assert.deepEqual(cards.map((c) => (c[2].match(/data-i18n="(f\d_t)"/) || [])[1]), ['f1_t', 'f2_t', 'f3_t', 'f4_t', 'f5_t', 'f6_t', 'f7_t', 'f8_t', 'f9_t']);
  assert.deepEqual(cards.slice(6).map((c) => c[1]), ['fcard reveal', 'fcard reveal d1', 'fcard reveal d2']);
  for (const c of cards.slice(6)) {
    assert.match(c[2], /<div class="ficon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">/);
    assert.doesNotMatch(c[2], /style=|<img|class="tag"/);
  }
  assert.match(cards[6][2], /data-i18n="f7_d"/);
  assert.match(cards[7][2], /data-i18n="f8_d"/);
  assert.match(cards[8][2], /data-i18n="f9_d"/);
});

test('1.3.3 home: "Measurements diary" is in the Free list, not in the Premium list', () => {
  const free = home.slice(home.indexOf('data-i18n="free_name"'), home.indexOf('class="plan featured'));
  assert.match(free, /data-i18n="free_8">[^<]*<\/span><\/li>\s*<li><svg[^>]*><path d="M20 6L9 17l-5-5"\/><\/svg><span data-i18n="free_9">Measurements diary<\/span><\/li>/);
  assert.doesNotMatch(home.slice(home.indexOf('class="plan featured')), /data-i18n="free_9"/);
});

test('1.3.3 home: the structured data, llms.txt and the help page list the diary and the widget', () => {
  assert.ok(home.includes('"Measurements diary: insulin, blood glucose, blood pressure and other measures you name",'));
  assert.ok(home.includes('"Home-screen widget",'));
  const llms = read('llms.txt');
  assert.ok(llms.includes('- Measurements diary: insulin, blood glucose, blood pressure and other measures you name\n'));
  assert.ok(llms.includes('- Home-screen widget\n'));
  assert.ok(read('help-and-limits.html').includes('<li>A diary of insulin, glucose, blood pressure and other measures you type, and a home-screen widget.</li>'));
});

test('1.3.3 home text rules: nothing says the app interprets, alerts, recommends or diagnoses; no doctor, calculator, prescribed or emoji', () => {
  const D = dict();
  const BAD = /your doctor|doctor|médic|médec|arzt|ärzt|medico|calculator|does the math|prescri|recommends|alerts you|diagnos|advises|aconseja|recomienda|alerta|recomenda|recommande|alerte|empfiehlt|warnt|consiglia|avvisa/i;
  for (const l of LANGS) for (const k of NEW.concat(['hero_lead'])) {
    const v = D[l][k];
    // "médic" would also hit "medicamento"/"médicaments"; those are allowed words for medicines
    assert.doesNotMatch(v.replace(/medicament\w*|médicament\w*|Medikament\w*|medicine/gi, ''), BAD, l + ' ' + k);
    assert.doesNotMatch(v, /[\u{1F000}-\u{1FAFF}\u2600-\u27BF]/u, l + ' ' + k + ' emoji');
  }
  // the only verb of interpretation allowed is the denial "does not interpret" (and translations)
  assert.match(D.en.f7_d, /does not interpret your measurements\.$/);
  for (const l of LANGS) assert.doesNotMatch(D[l].f7_d, /replace|substitu|remplace|ersetzt|sostituisce/i, l);
});
