'use strict';
// Delta council 1.3.2, regulatory/privacy (2026-12-05):
// (1) "Syringe guide" (6 languages) read as instructions, against the founder's no-manual-wording rule
//     (2026-12-04): the features and the empty-state lines use the app's own term, "Units on the syringe";
// (2) the privacy policy said the token goes at sign-out — offline it now goes at the next start (c86739a4),
//     and "reminders are scheduled on your phone" left out the iPhone server reminders. App x6, site, docs/legal.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const T = require('../i18n/translations.js');
const tr = T.translations || T.default || T;
const LANGS = ['en', 'pt', 'es', 'fr', 'de', 'it'];

test('no "syringe guide" in any language; the features name the units on the syringe', () => {
  for (const l of LANGS) {
    for (const k of ['onboarding_ready_feat_2', 'paywall_free_feat_2', 'protocols_syringe_no_data', 'protocols_syringe_no_data_conc']) {
      assert.doesNotMatch(tr[l][k], /guide|guia|guía|guida|Spritzenhilfe/i, `${l}.${k}`);
    }
    assert.equal(tr[l].onboarding_ready_feat_2, tr[l].ob_feat1_t, l);
    assert.equal(tr[l].paywall_free_feat_2, tr[l].ob_feat1_t, l);
  }
});

const OFFLINE = {
  en: 'if the phone is offline at that moment, the next time the app opens with a connection',
  pt: 'se o celular estiver sem internet nesse momento, na próxima vez que o app for aberto com internet',
  es: 'si el teléfono no tiene conexión en ese momento, la próxima vez que se abra la app con conexión',
  fr: "si le téléphone est hors ligne à ce moment-là, à la prochaine ouverture de l'app avec une connexion",
  de: 'ist das Smartphone in dem Moment offline, beim nächsten Öffnen der App mit Verbindung',
  it: "se in quel momento il telefono è offline, alla successiva apertura dell'app con connessione",
};
const IPHONE = {
  en: 'On iPhone, if you have not opened the app for a while, our server sends some of them (see below).',
  pt: 'No iPhone, se você não abre o app há algum tempo, alguns deles são enviados pelo nosso servidor (veja abaixo).',
  es: 'En iPhone, si llevas un tiempo sin abrir la app, nuestro servidor envía algunos de ellos (más abajo).',
  fr: "Sur iPhone, si vous n'avez pas ouvert l'app depuis un moment, notre serveur en envoie certains (voir ci-dessous).",
  de: 'Auf dem iPhone schickt unser Server einige davon, wenn du die App eine Weile nicht geöffnet hast (siehe unten).',
  it: "Su iPhone, se non apri l'app da un po', alcuni li invia il nostro server (vedi sotto).",
};
test('the policy says when the token goes after an offline sign-out, and that the iPhone server sends some reminders (app x6)', () => {
  for (const l of LANGS) {
    const b = tr[l].settings_privacy_body;
    assert.ok(b.includes(OFFLINE[l]), l + ' offline sign-out');
    assert.ok(b.includes(IPHONE[l]), l + ' iPhone server');
  }
});
test('same words on the site and in docs/legal (en, pt)', () => {
  const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
  for (const p of ['web/privacy-policy.html', 'docs/legal/privacy-policy-2026-10.md']) {
    assert.ok(read(p).includes(OFFLINE.en), p);
    assert.ok(read(p).includes(IPHONE.en), p);
  }
  const pt = read('docs/legal/privacy-policy-2026-10.pt.md');
  assert.ok(pt.includes(OFFLINE.pt) && pt.includes(IPHONE.pt));
});
