'use strict';
// Founder 2026-12-01 ("Pode corrigir agora", panel origem app sort 204): the consent and analytics
// texts must say exactly what the app collects, in the privacy policy's own words. The profile asks
// for sex assigned at birth and birth month and year (not "gender, age range"), and usage events carry
// a random ID of the installation, not linked to the account: pseudonymous, never "anonymous".
const test = require('node:test');
const assert = require('node:assert/strict');
const m = require('../i18n/translations.js');
const T = m.translations || m.default || m;
const L6 = ['pt', 'en', 'es', 'fr', 'de', 'it'];
const KEYS = ['consent_data_4', 'consent_right_3', 'consent_analytics_toggle', 'settings_analytics_sub'];

test('pt says sex at birth and birth month/year, and the random installation ID', () => {
  assert.equal(T.pt.consent_data_4, 'Informações de perfil (nome, mês e ano de nascimento, país, sexo atribuído no nascimento, objetivos) para personalizar sua experiência');
  assert.equal(T.pt.settings_analytics_sub, 'Ajude a melhorar o DoseTrace. Os eventos de uso levam só um ID aleatório da instalação, sem ligação com a sua conta.');
  assert.match(T.pt.consent_right_3, /ID aleatório da instalação/);
  assert.match(T.pt.consent_analytics_toggle, /ID aleatório da instalação/);
});

test('no consent or analytics text says anonymous, gender or age range, in any language', () => {
  const bad = /an[oô]nim|anonym|anónim|anonim|gênero|género|genre|Geschlecht\)|genere|gender|faixa et|age range|rango de edad|tranche d|Altersgruppe|fascia di et/i;
  for (const l of L6) for (const k of KEYS) assert.doesNotMatch(T[l][k], bad, `${l}.${k}: ${T[l][k]}`);
});

test('every language names the birth month and year and the sex assigned at birth, like its policy', () => {
  const birth = { pt: /mês e ano de nascimento/, en: /birth month and year/, es: /mes y año de nacimiento/, fr: /mois et année de naissance/, de: /Geburtsmonat und -jahr/, it: /mese e anno di nascita/ };
  const sex = { pt: /sexo atribuído no nascimento/, en: /sex assigned at birth/, es: /sexo asignado al nacer/, fr: /sexe assigné à la naissance/, de: /bei der Geburt zugewiesenes Geschlecht/, it: /sesso assegnato alla nascita/ };
  for (const l of L6) {
    assert.match(T[l].consent_data_4, birth[l], l);
    assert.match(T[l].consent_data_4, sex[l], l);
    assert.match(T[l].settings_privacy_body, birth[l], `${l} policy uses the same words`);
  }
});
