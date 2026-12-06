'use strict';
// 2026-12-06 (founder "1 a, 2 a, 3 a, 4 a, 5 abaixo da meta", panel fd2e76cd e64b36f0 de273bb2 c62cbe2a 6a30de55;
// clinical-safety review by the Website session, which shows the same words): the app points calorie changes to a
// health professional or dietitian (not a trainer), never calls a deviation "normal", never explains the cause of
// a person's lean mass change, never calls the reality-check burn "measured" or "what you actually burn", and never
// pushes to eat up to the plan ("to go" → "below goal").
const test = require('node:test');
const assert = require('node:assert/strict');
const { translations: T } = require('../i18n/translations');
const LANGS = ['en', 'es', 'pt', 'fr', 'de', 'it'];

test('Portuguese reads as approved', () => {
  assert.match(T.pt.nutri_week_talk, /converse com o profissional de saúde ou o nutricionista que acompanha você/);
  assert.match(T.pt.cal_disclaimer, /Os cálculos podem diferir em 10 a 15% do gasto real de cada pessoa\.$/);
  assert.equal(T.pt.cal_bc_note, 'Massa magra é tudo o que não é gordura: músculo, água, glicogênio e ossos. Nem toda subida é músculo.');
  assert.equal(T.pt.hy_rc_measured_chip, 'Dos seus registros');
  assert.equal(T.pt.pa_to_go_kcal, '{n} abaixo da meta');
  assert.equal(T.pt.pa_to_go_g_one, '{n} g abaixo da meta');
});

test('none of the old wording is left, in any language', () => {
  for (const l of LANGS) {
    const t = T[l];
    assert.doesNotMatch(t.nutri_week_talk, /trainer|entrenador|treinador|entraîneur|allenatore/i, `${l} talk`);
    assert.doesNotMatch(t.cal_disclaimer, /normal|normale/i, `${l} disclaimer`);
    assert.doesNotMatch(t.cal_bc_note, /train|entren|treino|entraîn|allen|water;|retid|retenue|eingelagert|trattenuta/i, `${l} lean mass`);
    for (const k of ['hy_rc_measured_chip', 'cal_burn_measured_when', 'cal_estimate_note', 'cal_measured_from_check', 'pw_prev_reality_unit', 'pw_prev_measured'])
      assert.doesNotMatch(t[k], /measur|medid|mesur|gemessen|misurat|de verdad|de verdade|réellement|wirklich|davvero|actually/i, `${l} ${k}`);
    for (const k of ['pa_to_go_kcal', 'pa_to_go_kcal_one', 'pa_to_go_g', 'pa_to_go_g_one']) {
      assert.match(t[k], /\{n\}/, `${l} ${k}`);
      assert.doesNotMatch(t[k], /to go|falta|il reste|noch|manca/i, `${l} ${k}`);
    }
  }
});
