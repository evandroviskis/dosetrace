'use strict';
// Pre-build pass 2026-10-03, M3: Today's Skip button wrapped mid-word in German
// ("Überspringe / n", shot 249). The Skip button is one third of the action row next to the
// take button (flex 1 : 2, gap 10), 16 pt padding each side, 17 pt bold text. Row = screen −
// 2 × 16 card margin − 2 × 18 card padding: the text has 67 pt on a 375 pt iPhone and 73 pt on a
// 393 pt iPhone. German says "Auslassen" (natural for a dose: "eine Dosis auslassen"); the label
// keeps one line and may shrink to 0.8 like the shared SegmentedBar's long labels (founder
// 2026-10-02), so it can never break inside a word. The Skip sheet says the same verb.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function load() {
  const src = fs.readFileSync(path.join(__dirname, '../i18n/translations.js'), 'utf8');
  const mod = { exports: {} };
  new Function('module', 'exports', src.replace(/export\s+const/g, 'const') + '\nmodule.exports = { translations };')(mod, mod.exports);
  return mod.exports.translations;
}
const tr = load();

const WANT = { en: 'Skip', es: 'Omitir', pt: 'Pular', fr: 'Sauter', de: 'Auslassen', it: 'Salta' }; // fr: council UX 2026-10-28, one verb with the log's "sautée"
// SF Pro 17 pt bold widths (NSFont systemFont 17 bold, same method as todayTakeButtonFit).
const MEASURED = { Sauter: 54.0, 'Sauter la dose': 115.8, Skip: 35.9, Omitir: 50.8, Pular: 42.4, Passer: 55.3, Auslassen: 83.4, Salta: 41.3,
  Skipped: 66.8, Omitida: 64.1, Pulada: 55.7, 'Sautée': 56.8, Ausgelassen: 103.7, Saltata: 57.4, // DE pending: Ausgelassen (one term, round 2)
  // Founder 2026-10-28 (picture docs/design/pending-skip-word.html, "B"): the pending button says the action.
  'Skip dose': 79.5, 'Omitir dosis': 98.3, 'Pular dose': 86.1, 'Passer la dose': 117.1, 'Dosis auslassen': 130.6, 'Salta dose': 84.9 };
const PENDING_WANT = { en: 'Skip dose', es: 'Omitir dosis', pt: 'Pular dose', fr: 'Sauter la dose', de: 'Dosis auslassen', it: 'Salta dose' };
const MIN_SCALE = 0.8;
const skipRoom = (screen) => ((screen - 2 * 16 - 2 * 18) - 10) / 3 - 2 * 16;
// "Pending from yesterday": two equal buttons in the pending card (margin 16, padding 16).
const pendRoom = (screen) => ((screen - 2 * 16 - 2 * 16) - 10) / 2 - 2 * 16;

test('the Skip label in six languages', () => {
  for (const [l, v] of Object.entries(WANT)) assert.equal(tr[l].today_skip, v, l);
});

test('the Skip label fits one line on a 375 pt iPhone (at most the 0.8 shrink)', () => {
  assert.ok(Math.abs(skipRoom(375) - 67) < 0.1 && Math.abs(skipRoom(393) - 73) < 0.1);
  for (const l of Object.keys(WANT)) {
    const w = MEASURED[tr[l].today_skip];
    assert.ok(w != null, `${l}: measured`);
    assert.ok(w * MIN_SCALE <= skipRoom(375), `${l}: ${w} pt × ${MIN_SCALE} over ${skipRoom(375).toFixed(1)}`);
  }
  // Only German needs the shrink; the others fit at full size.
  for (const l of ['en', 'es', 'pt', 'fr', 'it']) assert.ok(MEASURED[tr[l].today_skip] <= skipRoom(375), l);
});

test('the pending-from-yesterday button says the action: "Pular dose" (founder 2026-10-28, B)', () => {
  for (const [l, v] of Object.entries(PENDING_WANT)) assert.equal(tr[l].today_pending_skip, v, l);
});

// Founder 2026-10-28 (rule): only a button that said the bare participle ("Pulada") becomes the action
// "Pular dose"; a phrase that is already correct stays. The Dose log's Missed sheet keeps the pair
// "Marcar como concluída / Marcar como pulada" (×6), and status words (Dose pulada, Puladas) stay.
const MARK_SKIPPED = { en: 'Mark as skipped', es: 'Marcar como omitida', pt: 'Marcar como pulada', fr: 'Marquer comme sautée', de: 'Als ausgelassen markieren', it: 'Segna come saltata' };
test('the Dose log Missed sheet keeps "Marcar como pulada" next to "Marcar como concluída"', () => {
  for (const [l, v] of Object.entries(MARK_SKIPPED)) assert.equal(tr[l].log_mark_skipped, v, l);
});

test('the pending-from-yesterday skip label fits its half of the row (German may use the 0.8 shrink)', () => {
  for (const l of Object.keys(WANT)) {
    const w = MEASURED[tr[l].today_pending_skip];
    assert.ok(w != null, `${l}: measured ${tr[l].today_pending_skip}`);
    assert.ok(w * MIN_SCALE <= pendRoom(375), `${l}: ${w} × ${MIN_SCALE} over ${pendRoom(375)}`);
  }
  for (const l of ['en', 'es', 'pt', 'fr', 'it']) assert.ok(MEASURED[tr[l].today_pending_skip] <= pendRoom(375), l);
});

test('the Skip text keeps one line and may shrink to 0.8, never wraps inside a word', () => {
  const src = fs.readFileSync(path.join(__dirname, '../screens/TodayScreen.js'), 'utf8');
  const uses = src.match(/<(?:Text|WholeWordText) style=\{s\.btnSkipText\}[^>]*>/g) || [];
  assert.ok(uses.length >= 2, 'dose card and pending card');
  for (const u of uses) {
    assert.match(u, /numberOfLines=\{[12]\}/, u); // the pending card may take a second line (council 2026-10-28), never a break inside a word
    assert.match(u, /adjustsFontSizeToFit/, u);
    assert.match(u, /minimumFontScale=\{0\.8\}/, u);
  }
});

test('the German Skip sheet uses the same verb as the button', () => {
  assert.match(tr.de.today_skip_title, /auslassen/);
  assert.match(tr.de.today_skip_confirm, /auslassen/);
});

// Founder 2026-10-28 ("Aprovo as trocas sugeridas"): the pending card's right button says the action
// too, next to "Pular dose": pt "Concluir dose" (es Completar dosis, fr Valider la dose, it Completa
// dose, en Mark complete like Today's card; de "Erledigt" is already the natural button word). It may
// shrink to 0.8 on a 375 pt iPhone like the skip button (SF Pro 17 bold widths, measured).
const TAKE_WANT = { en: 'Mark complete', es: 'Completar dosis', pt: 'Concluir dose', fr: 'Valider la dose', de: 'Erledigt', it: 'Completa dose' };
const TAKE_W = { 'Mark complete': 121.6, 'Completar dosis': 133.3, 'Concluir dose': 112.0, 'Valider la dose': 118.6, Erledigt: 63.7, 'Completa dose': 122.5 };
test('the pending card\'s take button says the action and fits its half (0.8 shrink)', () => {
  for (const [l, v] of Object.entries(TAKE_WANT)) {
    assert.equal(tr[l].today_pending_take, v, l);
    assert.ok(TAKE_W[v] * MIN_SCALE <= pendRoom(375), `${l}: ${TAKE_W[v]} × 0.8 over ${pendRoom(375)}`);
  }
  const src = fs.readFileSync(path.join(__dirname, '../screens/TodayScreen.js'), 'utf8');
  assert.match(src, /<(?:Text|WholeWordText) style=\{s\.btnActText\} numberOfLines=\{2\} adjustsFontSizeToFit minimumFontScale=\{0\.8\}>\{t\('today_pending_take'\)\}<\/(?:Text|WholeWordText)>/);
});
