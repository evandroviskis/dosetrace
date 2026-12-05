// Founder panel 4b3daf5b A + chat "6 a" (2026-12-05): the app never names "your doctor" as where the person's
// records go (rule of 2026-12-04: no doctor or prescription as a condition; stay neutral). The PDF and the report
// are "to keep or share"; the 30-day summary goes to "your health professional" (as en/pt/es already said).
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../i18n/translations.js');
const tr = T.translations || T.default || T;

const KEYS = ['pw_prem_pdf', 'pw_prev_pdf_title', 'export_premium_sub', 'obi_obs_sub', 'obi_obs_report',
  'dose_obs_note_placeholder', 'settings_report_preview_note', 'settings_report_sub'];
const DOCTOR = /doctor|médico|médecin|\bArzt|Ärztin|\bmedico\b/i;

test('the PDF, report and observation texts never say "your doctor", in any language', () => {
  for (const l of ['en', 'pt', 'es', 'fr', 'de', 'it']) {
    for (const k of KEYS) {
      assert.ok(tr[l][k], `${l}.${k} missing`);
      assert.doesNotMatch(tr[l][k], DOCTOR, `${l}.${k}: ${tr[l][k]}`);
    }
  }
});

test('the PDF is "to keep or share" in every language', () => {
  const want = { en: /keep or share/, pt: /guardar ou compartilhar/, es: /guardar o compartir/, fr: /conserver ou à partager/, de: /Aufbewahren oder Teilen/, it: /conservare o condividere/ };
  for (const [l, re] of Object.entries(want)) assert.match(tr[l].pw_prem_pdf, re, l);
});

// Found while recapturing store photo 3 (2026-12-05): the German Today footer and share line still sent people to
// "deinem Arzt" only, while the other five languages name a health professional (founder 4b3daf5b A, chat 6 a).
test('German Today disclaimers name a health professional, like the other languages', () => {
  const T = require('../i18n/translations.js');
  const tr = T.translations || T.default || T;
  for (const k of ['today_disclaimer', 'today_share_disclaimer']) {
    assert.doesNotMatch(tr.de[k], /Arzt/, k);
    assert.match(tr.de[k], /medizinische(n)? Fachperson/, k);
  }
});
