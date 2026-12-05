'use strict';
// Founder decision 2026-12-04 (app panel 235, Apple guideline 1.4.2): the word "calculator" leaves all
// DoseTrace text, in the six languages. The app did it in 6b5a50bb (feat/referral-link); this is the site's
// side, asked by the app session: the public pages and the privacy policy, which must match the app's text.
// The admin panel (adm.html, internal event labels) is not public text and stays out of this check.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const WORD = /\b(calculators?|calculadoras?|calculatrices?|calculateurs?|\w*rechner\w*|calcolator[ei]|calcolatric[ei])\b/i;
const web = (f) => fs.readFileSync(path.join(__dirname, '..', 'web', f), 'utf8');

test('public site pages never say "calculator" in any language', () => {
  for (const f of ['index.html', 'i18n.js', 'download.html', 'divulgadores.html', 'privacy-policy.html', 'main.js']) {
    const hit = web(f).match(WORD);
    assert.equal(hit, null, f + ': ' + (hit && hit[0]));
  }
});

test('the privacy policy carries the three sentences the app uses (6b5a50bb)', () => {
  const p = web('privacy-policy.html');
  assert.match(p, /DoseTrace is a personal journal that does arithmetic with the numbers you enter\./);
  assert.match(p, /to run its calculations\./);
  assert.match(p, /On the calculation screens you can also enter/);
});

test('the home page says what the app shows instead: the units on the syringe for the dose entered', () => {
  assert.match(web('index.html'), /the units on the syringe for the dose you entered/);
  assert.match(web('i18n.js'), /the units on the syringe for the dose you entered/);
});

// Ads panel 98 (04/12): the "doing the math" idea goes too, in the six languages (store wording: "a journal,
// not a manual"; "you enter the dose, the app shows the units on the syringe"). The affiliate earnings
// estimate ("Estimate my earnings", "Le calcul", "Die Rechnung", "Il calcolo") is about the affiliate's
// money, not the app, and stays.
const MATH = /syringe math|spritzen-?rechnung|does the math|run the numbers|units to draw|fait les calculs|calcul de la seringue|calcolo della siringa|conta da seringa|cuenta de la jeringa|faz as contas|hace las cuentas|fa i calcoli|unidades aspirar|unidades cargar|unités prélever|unità aspirare|logs and calculates/i;

test('the public pages do not describe the app as doing the math (ads panel 98)', () => {
  for (const f of ['index.html', 'i18n.js', 'download.html', 'divulgadores.html']) {
    const hit = web(f).match(MATH);
    assert.equal(hit, null, f + ': ' + (hit && hit[0]));
  }
});

test('the home page uses the store line "a journal, not a manual" in every language', () => {
  const s = web('i18n.js');
  for (const phrase of ['A journal, not a manual', 'Un diario, no un manual', 'Um diário, não um manual', 'Ein Tagebuch, kein Handbuch']) {
    assert.ok(s.includes(phrase), phrase);
  }
});
