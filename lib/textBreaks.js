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

module.exports = { breakAfterHyphens };
