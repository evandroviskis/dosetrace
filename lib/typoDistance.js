// The typo check of the app search (lib/appSearch places, lib/appSearchText texts).
// Pure CommonJS (node --test); Metro imports it fine.
'use strict';

// Letters one word has more of than the other (the larger of the two counts; 0, no answer, when a letter is outside ASCII): each edit
// changes it by one at most, so it never exceeds the distance; a cheap first test before the table.
const BAG = new Int32Array(128);
function bagGap(a, b) {
  for (let i = 0; i < a.length; i++) if (a.charCodeAt(i) > 127) return 0;
  for (let i = 0; i < b.length; i++) if (b.charCodeAt(i) > 127) return 0;
  for (let i = 0; i < a.length; i++) BAG[a.charCodeAt(i)] += 1;
  for (let i = 0; i < b.length; i++) BAG[b.charCodeAt(i)] -= 1;
  let more = 0, less = 0;
  for (let i = 0; i < a.length; i++) { const c = a.charCodeAt(i), v = BAG[c]; if (v > 0) more += v; else if (v < 0) less -= v; BAG[c] = 0; }
  for (let i = 0; i < b.length; i++) { const c = b.charCodeAt(i), v = BAG[c]; if (v > 0) more += v; else if (v < 0) less -= v; BAG[c] = 0; }
  return more > less ? more : less;
}

// Is the Damerau-Levenshtein distance (optimal string alignment, as dl) of a and b at most max? The same
// verdict as dl(a, b) <= max (__tests__/appSearchSpeed.test.js), but it stops as soon as the answer is known
// (AS-15, Fold emulator 2026-12-03: the full table for every word of every row took up to 432 ms a keystroke):
// a length gap over max is already too far, and once every cell of a row is over max the distance can only
// grow (a row's smallest cell never drops below the previous row's, transpositions included).
function dlWithin(a, b, max) {
  const m = a.length, n = b.length;
  if (Math.abs(m - n) > max) return false;
  if (a === b) return true;
  if (bagGap(a, b) > max) return false;
  let p2 = null, p1 = new Array(n + 1), cur;
  for (let j = 0; j <= n; j++) p1[j] = j;
  for (let i = 1; i <= m; i++) {
    cur = new Array(n + 1);
    cur[0] = i;
    let rowMin = i;
    for (let j = 1; j <= n; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(p1[j] + 1, cur[j - 1] + 1, p1[j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1);
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return false;
    p2 = p1; p1 = cur;
  }
  return p1[n] <= max;
}

module.exports = { dlWithin, bagGap };
