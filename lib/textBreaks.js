// Pure text helpers for line breaking. No React Native imports — safe under plain Node.
// CommonJS so `node --test` can require it; Metro/Babel import it via named imports.
//
// breakAfterHyphens: Android reads a hyphenated compound ("Laborwerte-Tagebuch") as one word and,
// when it does not fit, cuts it anywhere ("Laborwerte-Tag / ebuch", Fold how-to recording
// 2026-11-30). A zero-width space after each hyphen that sits between two letters gives the line
// a break opportunity there, so it wraps as "Laborwerte- / Tagebuch". Display only: never store it.
'use strict';

const ZW = '​';

function breakAfterHyphens(text) {
  if (typeof text !== 'string' || text.indexOf('-') === -1) return text;
  return text.replace(/-(?=[^\s​-])/gu, `-${ZW}`);
}

// joinUnits: at the largest text size a number and its unit wrapped apart ("35 / g", iPhone simulator
// 2026-12-03). A no-break space between a number and the unit after it keeps them on one line
// ("35 g", "2.200 kcal", "120 g/dia", "15 %"); a word that only starts like a unit ("2 gramas") is left
// alone. Display only (WholeWordText applies it to what it shows): never store it, never parse it.
// The "·" between two items never starts a line either (food receipt at the largest size, iPhone simulator
// 2026-12-03): the spaces before it become no-break spaces, so it stays on the item before it.
const NBSP = '\u00A0';
const UNIT_GAP = /(\d) (?=(?:kcal|kJ|kg|mg|mcg|µg|ml|mL|IU|UI|IE|lbs|lb|oz|cm|min|g|l|L|u|h|%)(?![\p{L}\p{N}'’]))/gu;

const DOT_GAP = / +(?=\u00B7)/g;

function joinUnits(text) {
  if (typeof text !== 'string' || text.indexOf(' ') === -1) return text;
  return text.replace(UNIT_GAP, `$1${NBSP}`).replace(DOT_GAP, (gap) => NBSP.repeat(gap.length));
}

module.exports = { breakAfterHyphens, joinUnits };
