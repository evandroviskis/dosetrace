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
