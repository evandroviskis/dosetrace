// Home page says only what app 1.3.2 does (Website session, 2026-12-10, every line checked in the 1.3.2 code
// and on the live site): the "Estimated amount in the body" curve is Premium and is an estimate (app name, settings_premium_feat_1);
// the chart of each lab marker is Premium (BodyScreen A-211), the free plan keeps the list; the AI food log is free for
// 7 days from first use, then Premium (lib/foodThread FL-41); the reality-check result is Premium (lib/weighInAccess);
// iPhone server reminders are still in test, so the site sells the reminder check, not "reminders that actually
// arrive" (settings_rc_title); the labs & vaccines PDF is Premium and CSV is free (BodyScreen doExport).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const LANGS = ['en', 'es', 'pt', 'fr', 'de', 'it'];
function dict() {
  const ctx = { window: {}, document: { readyState: 'loading', addEventListener() {} } };
  vm.runInNewContext(read('web/i18n.js'), ctx);
  return ctx.window.DT_I18N;
}
const D = dict();
const NAME = { en: 'estimated amount in the body', es: 'cantidad estimada en el cuerpo', pt: 'quantidade estimada no corpo', fr: 'quantité estimée dans le corps', de: 'geschätzte menge im körper', it: 'quantità stimata nel corpo' };
const OLD_CURVE = /serum|sérica|sérique|serumkurve|sierica|accumulation|acumulación|acumulação|akkumulation|accumulo/i;
const ARRIVE = { en: /arrive/i, es: /llegan/i, pt: /chegam/i, fr: /arrivent/i, de: /ankommen/i, it: /arrivano/i };

test('home: the curve is "Estimated amount in the body", Premium, an estimate, in 6 languages', () => {
  for (const l of LANGS) {
    const d = D[l];
    for (const k of ['f5_t', 'cap0', 'prem_8', 'q4_a']) {
      assert.ok(d[k].toLowerCase().includes(NAME[l]), l + ' ' + k + ' uses the app name');
      assert.doesNotMatch(d[k], OLD_CURVE, l + ' ' + k + ' drops the serum-curve / accumulation wording');
    }
    for (const k of ['f5_t', 'cap0', 'q4_a']) assert.match(d[k], /\(Premium\)/, l + ' ' + k);
  }
});

test('home: lab charts, real numbers and the food log say what is Premium; the PDF is labs & vaccines and CSV is free', () => {
  for (const l of LANGS) {
    const d = D[l];
    assert.match(d.cap3, /\(Premium\)$/, l + ' cap3');
    assert.match(d.cap4, /\(Premium\)$/, l + ' cap4');
    assert.match(d.cap5, /7/, l + ' cap5 says 7 days');
    assert.match(d.cap5, /Premium/, l + ' cap5');
    assert.match(d.f3_d, /Premium/, l + ' f3_d: the marker chart is Premium');
    assert.match(d.q5_a, /Premium/, l + ' q5_a: the marker chart is Premium');
    assert.match(d.prem_4, /CSV/, l + ' prem_4');
    assert.doesNotMatch(d.cap6, ARRIVE[l], l + ' cap6 promises no delivery');
  }
  assert.doesNotMatch(D.en.hero_lead + D.en.f3_d + D.en.q5_a, /chart your bloodwork|into charts|charts them/i);
  assert.match(D.en.q1_a, /the labs &amp; vaccines PDF/);
  assert.equal(D.en.cap6, 'Check your reminders are on');
});

test('home: the English page text read before JavaScript matches i18n.js, and the head says the same', () => {
  const html = read('web/index.html');
  for (const k of ['hero_lead', 'f3_d', 'f5_t', 'cap0', 'cap3', 'cap4', 'cap5', 'cap6', 'prem_4', 'prem_8', 'q1_a', 'q4_a', 'q5_a']) {
    const m = html.match(new RegExp('data-i18n="' + k + '">([^<]*)<'));
    assert.ok(m, k + ' in index.html');
    assert.equal(m[1], D.en[k], k + ' static text = i18n.js en');
  }
  assert.doesNotMatch(html, /chart your bloodwork|dose-accumulation curve|dose accumulation curve|serum-curve/i);
  assert.match(html, /<meta name="description" content="[^"]*journal your bloodwork/);
});
