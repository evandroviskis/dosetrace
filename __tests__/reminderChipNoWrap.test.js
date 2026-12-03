'use strict';
// Video 10 recording, Android dt1 in Spanish (Ads session, 2026-12-01): at the end of the Lembretes
// conversation the primary chip "Terminar" broke onto a second line next to the long "Enviar un
// recordatorio de prueba". A chip never shrinks inside the row (flexShrink 0), so the row's flexWrap moves
// the next chip to its own line, and its text uses Android's simple break strategy (the high-quality one
// measures bold text narrower than it draws it). RS-11 (signed) still holds: no numberOfLines, a label at
// the largest system text wraps inside its chip, never cut.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'components', 'ReminderConversation.js'), 'utf8');
const T = (() => { const m = require('../i18n/translations.js'); return m.translations || m.default || m; })();

test('a chip never shrinks inside the row, so the row wraps it to its own line', () => {
  const chip = /\n  chip: \{([^}]*)\}/.exec(src);
  assert.ok(chip, 'chip style');
  assert.match(chip[1], /flexShrink: 0/);
  assert.match(chip[1], /maxWidth: '100%'/);
  assert.match(/\n  chips: \{([^}]*)\}/.exec(src)[1], /flexWrap: 'wrap'/);
});

test('every chip label uses the simple break strategy and is never cut (RS-11)', () => {
  const texts = src.match(/<(?:Text|WholeWordText) style=\{\[s\.chipText, chip\.primary && s\.chipTextPrimary\]\}[^>]*>/g) || [];
  assert.ok(texts.length >= 2, 'both chip renderers found');
  for (const tag of texts) {
    assert.match(tag, /textBreakStrategy="simple"/, tag);
    assert.doesNotMatch(tag, /numberOfLines/, tag);
  }
});

test('the summary pair exists in all 6 languages (finish is short, the test chip is the long one)', () => {
  for (const l of ['pt', 'en', 'es', 'fr', 'de', 'it']) {
    assert.ok(T[l].rcv_finish && T[l].rc_test_btn, l);
    assert.ok(T[l].rcv_finish.length < T[l].rc_test_btn.length, l);
  }
});
