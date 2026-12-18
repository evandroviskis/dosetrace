'use strict';
// AS-15 (docs/specs/app-search.md): the place matcher must answer fast with a heavy account (10 active
// protocols, 40 lab markers, 20 vaccines) and give EXACTLY the results it gave before the speed fix.
// Found on the Fold emulator 2026-12-03: the typo check (Damerau-Levenshtein) ran against every word of
// every row, and the per-protocol rows repeat the same catalogue words ten times: up to 184 ms for
// "colestero" (pt) and 432 ms for "missed do" (en) per keystroke on the device.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { tr, tFor, LANGS, S, REC, BEFORE, indexFor, PHRASES, prefixes, MARKER_NAMES } = require('./helpers/appSearchHeavy');

// The generated set is about 21,000 queries a language; the suite runs a fixed spread of 600 of them a language plus
// every prefix of the typed phrases (DT_AS15_FULL=1 runs all of them, 127,740: 0 differences on 2026-12-03, about 45 min a language because of the old matcher).
const FULL = process.env.DT_AS15_FULL === '1';
test('AS-15: the fast place matcher returns exactly the rows of the old matcher (all six languages, generated queries)', () => {
  let n = 0;
  for (const l of LANGS) {
    const idx = indexFor(l);
    const words = new Set();
    idx.rows.forEach((r) => r.own.concat(r.name, r.titleWords).forEach((w) => words.add(w)));
    const qs = [];
    // Every prefix of every word of the index, the word with its last letter wrong, two letters swapped,
    // a letter dropped, a letter doubled, a second word, and every prefix of the typed phrases of all languages.
    [...words].forEach((w) => {
      prefixes(w).forEach((p) => qs.push(p));
      qs.push(w.slice(0, -1) + 'x');
      if (w.length > 3) qs.push(w.slice(0, 1) + w.charAt(2) + w.charAt(1) + w.slice(3));
      if (w.length > 4) qs.push(w.slice(0, 2) + w.slice(3));
      qs.push(w + w.slice(-1));
      qs.push(`${w} do`);
      qs.push(`${w.slice(0, 5)} ${w.slice(-4)}`);
    });
    const step = FULL ? 1 : Math.max(1, Math.floor(qs.length / 600));
    const picked = qs.filter((_, i) => i % step === 0);
    Object.values(PHRASES).forEach((list) => list.forEach((ph) => prefixes(ph).forEach((p) => picked.push(p))));
    for (const q of picked) {
      const a = BEFORE.searchPlaces(idx, q).map((r) => r.id).join('|');
      const b = S.searchPlaces(idx, q).map((r) => r.id).join('|');
      assert.equal(b, a, `${l}: "${q}"`);
      n++;
    }
  }
  assert.ok(n > (FULL ? 100000 : 5000), `only ${n} queries`);
});

test('AS-15: the bounded typo check gives the same distance verdict as the full Damerau-Levenshtein', () => {
  const words = ['colesterol', 'colestero', 'cholesterol', 'missed', 'doses', 'frasco', 'flacon', 'idioma', 'vial', 'via', 'avil',
    'calculadora', 'calcualdora', 'ab', 'ba', 'abc', 'acb', 'cab', 'x', '', 'perdidas', 'perdiads', 'verpasste', 'vreapsste'];
  for (const a of words) {
    for (const b of words) {
      for (const max of [0, 1, 2]) assert.equal(require("../lib/typoDistance").dlWithin(a, b, max), BEFORE.dl(a, b) <= max, `${a} ${b} ${max}`);
    }
  }
});

// Speed, the heavy account: every keystroke of the phrases the device run typed. Timed five times, the best kept. The
// relative check (3x faster than the old matcher, measured in the same run, so the load of the machine hits both) holds
// under any load. The absolute limit (8 ms a keystroke) lives in __tests__/serial/appSearchSpeedAbsolute.serial.js, run alone
// after the parallel suite by npm test: a wall-clock limit means nothing while other test files run beside it.
test('AS-15: the place matcher is at least 3x faster than the old one on every keystroke of the device phrases (node, relative)', () => {
  const timeOf = (fn) => {
    let best = Infinity;
    for (let r = 0; r < 5; r++) {
      const t0 = process.hrtime.bigint();
      fn();
      best = Math.min(best, Number(process.hrtime.bigint() - t0) / 1e6);
    }
    return best;
  };
  for (const l of LANGS) {
    const idx = indexFor(l);
    let sumNew = 0, sumOld = 0;
    for (const q of PHRASES[l].concat(PHRASES.en).flatMap(prefixes)) {
      sumNew += timeOf(() => S.searchPlaces(idx, q)); sumOld += timeOf(() => BEFORE.searchPlaces(idx, q));
    }
    assert.ok(sumNew * 3 < sumOld, `${l}: all keystrokes ${sumNew.toFixed(1)} ms, old ${sumOld.toFixed(1)} ms (want at least 3x faster)`);
  }
});

// The texts ("Ajuda e textos legais"): the same paragraphs, order, excerpts and marks as before the fix (each
// distinct word scored once per keystroke, a paragraph without the word passed over, the bounded typo check).
const TX = require('../lib/appSearchText');
const TX_BEFORE = require('./fixtures/appSearchTextBefore');
test('AS-15: the fast text search returns exactly the hits of the old one (all six languages, both platforms)', () => {
  let n = 0;
  for (const l of LANGS) {
    for (const os of ['ios', 'android']) {
      const units = TX.buildTextIndex(tFor(l), os);
      const fast = TX.makeTextSearch(units);
      const old = TX_BEFORE.makeTextSearch(TX_BEFORE.buildTextIndex(tFor(l), os));
      const words = new Set();
      units.forEach((u) => TX.textTokens(`${u.title || ''} ${u.heading || ''} ${u.body}`).forEach((w) => words.add(w)));
      const qs = [];
      [...words].forEach((w) => {
        qs.push(w.slice(0, 3), w, w.slice(0, -1) + 'x', `${w} ${w.slice(0, 4)}`);
        if (w.length > 7) qs.push(w.slice(0, 2) + w.charAt(3) + w.charAt(2) + w.slice(4), w.slice(0, 5));
      });
      Object.values(PHRASES).forEach((list) => list.forEach((ph) => prefixes(ph).forEach((p) => qs.push(p))));
      // DT_AS15_FULL=1: about 4,000 a language and platform (all of them, about 71,000 old searches, ran over an hour and a half without ending, 2026-12-03).
      const step = Math.max(1, Math.floor(qs.length / (FULL ? 4000 : 400)));
      qs.filter((_, i) => i % step === 0).forEach((q) => {
        assert.deepEqual(fast(q), old(q), `${l} ${os}: "${q}"`);
        n++;
      });
    }
  }
  assert.ok(n > (FULL ? 40000 : 4000), `only ${n} queries`);
});

// Timed without the JIT (node --jitless, an interpreter like Hermes on the phone; with the JIT the old search is
// already fast in node): the old text search took up to 19 ms a keystroke on the Fold emulator.
test('AS-15: the text search answers the keystrokes at least twice as fast as before (node --jitless)', () => {
  const { execFileSync } = require('node:child_process');
  const want = {};
  LANGS.forEach((l) => { want[l] = PHRASES[l].slice(0, 3); });
  const res = JSON.parse(execFileSync(process.execPath, ['--jitless', path.join(__dirname, 'fixtures', 'as15TextTiming.js'), JSON.stringify(want)], { encoding: 'utf8' }));
  for (const l of LANGS) {
    const [fast, old] = res[l];
    assert.ok(fast * 2 < old, `${l}: ${fast.toFixed(1)} ms, old ${old.toFixed(1)} ms (want at least 2x faster)`);
  }
});
