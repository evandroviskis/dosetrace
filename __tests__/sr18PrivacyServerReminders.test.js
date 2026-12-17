'use strict';
// SR-18 (docs/specs/server-reminders.md, signed 2026-12-05; Question 1 = A): when the app has not
// been opened for a while, the server prepares the iPhone reminders and their text travels through
// the push service (Expo → Apple). The privacy policy's push-service line says so in every copy —
// the in-app text in six languages, the website page and the legal copies (en, pt) — and says the
// compound name is included only when the Settings switch "Show names in notifications" is on,
// named exactly as the app names it in that language. The plan report the iPhone sends (how far
// ahead it scheduled, whether notifications are allowed) is named too.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { translations } = require('../i18n/translations.js');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const LANGS = ['en', 'es', 'pt', 'fr', 'de', 'it'];

// The facts, written natively per language: not opened for a while / the server prepares the
// reminders / their text goes through Expo and Apple / the name only when the switch is on /
// the report of how far ahead reminders are scheduled and whether notifications are allowed.
const FACTS = {
  en: [/If you have not opened the app for a while, our server prepares the reminders that are due/, /sends their text through Expo and Apple Push Notification service/, /the compound name is included only when/, /how far ahead it has scheduled your reminders and whether notifications are allowed/],
  es: [/Si llevas un tiempo sin abrir la app, nuestro servidor prepara los recordatorios previstos/, /envía su texto a través de Expo y Apple Push Notification service/, /el nombre del compuesto solo se incluye cuando/, /hasta cuándo tiene programados tus recordatorios y si las notificaciones están permitidas/],
  pt: [/Se você ficar algum tempo sem abrir o app, o nosso servidor prepara os lembretes previstos/, /envia o texto deles pelo Expo e pelo Apple Push Notification service/, /o nome do composto só é incluído quando/, /até quando os seus lembretes estão agendados e se as notificações estão permitidas/],
  fr: [/Si vous n'avez pas ouvert l'app depuis un moment, notre serveur prépare les rappels prévus/, /envoie leur texte par Expo et Apple Push Notification service/, /le nom du composé n'y figure que si/, /jusqu'à quand vos rappels sont programmés et si les notifications sont autorisées/],
  de: [/Wenn du die App eine Weile nicht geöffnet hast, bereitet unser Server die fälligen Erinnerungen vor/, /schickt ihren Text über Expo und den Apple Push Notification service/, /der Substanzname ist nur enthalten, wenn/, /bis wann deine Erinnerungen geplant sind und ob Benachrichtigungen erlaubt sind/],
  it: [/Se non apri l'app da qualche tempo, il nostro server prepara i promemoria previsti/, /ne invia il testo tramite Expo e Apple Push Notification service/, /il nome del composto è incluso solo quando/, /fino a quando i tuoi promemoria sono programmati e se le notifiche sono consentite/],
};
const QUOTE = { en: ['"', '"'], es: ['«', '»'], pt: ['“', '”'], fr: ['« ', ' »'], de: ['„', '“'], it: ['«', '»'] };
const DATE = { en: 'Last updated: December 16, 2026', es: 'Última actualización: 16 de diciembre de 2026', pt: 'Última atualização: 16 de dezembro de 2026', fr: 'Dernière mise à jour : 16 décembre 2026', de: 'Zuletzt aktualisiert: 16. Dezember 2026', it: 'Ultimo aggiornamento: 16 dicembre 2026' };

// Section 4 of a policy text (in-app "4. REMINDERS…" or website "## 4. Reminders…"; the pt legal
// copy opens with a numbered lawyer's list, so a "## " heading wins when the text has one).
function section4(text) {
  const md = text.includes('\n## 4. ');
  const start = md ? text.indexOf('\n## 4. ') : text.search(/(^|\n)4\. /);
  const end = md ? text.indexOf('\n## 5. ') : text.search(/(^|\n)5\. /);
  assert.ok(start >= 0 && end > start, 'has sections 4 and 5');
  return text.slice(start, end);
}

function checkCopy(text, lang, where) {
  const s4 = section4(text);
  // the push-service paragraph is the one that names the switch
  const para = s4.split(/\n\s*\n/).find((p) => p.includes(translations[lang].settings_notif_names));
  assert.ok(para, `${where}: section 4 names the switch "${translations[lang].settings_notif_names}" exactly`);
  const [o, c] = QUOTE[lang];
  assert.ok(para.includes(`${o}${translations[lang].settings_notif_names}${c}`), `${where}: the switch name in ${lang} quotes`);
  for (const f of FACTS[lang]) assert.match(para, f, `${where}: ${f}`);
  assert.match(para, /Expo \(/, `${where}: in the paragraph that names Expo as the push service`);
}

for (const lang of LANGS) {
  test(`SR-18 ${lang}: the in-app privacy policy says server reminders' text goes through Expo and Apple, name only with the switch on`, () => {
    const body = translations[lang].settings_privacy_body;
    checkCopy(body, lang, `app ${lang}`);
    assert.ok(body.includes(DATE[lang]), `${lang}: dated December 16, 2026`);
  });
}

test('SR-18: the website page and the legal copies carry the same sentence and date', () => {
  const html = read('web/privacy-policy.html').replace(/<\/?(strong|p)[^>]*>/g, (m) => (m.startsWith('</p') ? '\n\n' : m.startsWith('<p') ? '\n\n' : ''));
  const web = html.replace(/<h2[^>]*>(.*?)<\/h2>/g, '\n\n## $1\n\n');
  checkCopy(web, 'en', 'web/privacy-policy.html');
  assert.ok(web.includes(DATE.en), 'web dated');
  const md = read('docs/legal/privacy-policy-2026-10.md').replace(/\*\*/g, '');
  checkCopy(md, 'en', 'docs/legal en');
  assert.match(md, /^Last updated: December 16, 2026$/m);
  const pt = read('docs/legal/privacy-policy-2026-10.pt.md').replace(/\*\*/g, '');
  checkCopy(pt, 'pt', 'docs/legal pt');
  assert.match(pt, /^Última atualização: 16 de dezembro de 2026$/m);
});
