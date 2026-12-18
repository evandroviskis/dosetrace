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

const ROOT = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'i18n/translations.js'), 'utf8');
const mod = { exports: {} };
new Function('module', 'exports', src.replace(/export\s+const/g, 'const') + '\nmodule.exports = { translations };')(mod, mod.exports);
const tr = mod.exports.translations;
const LANGS = ['en', 'pt', 'es', 'fr', 'de', 'it'];
const tFor = (l) => (k) => (tr[l][k] !== undefined ? tr[l][k] : tr.en[k] !== undefined ? tr.en[k] : k);

const S = require('../lib/appSearch');
const REC = require('../lib/appSearchRecords');
const BEFORE = require('./fixtures/appSearchMatcherBefore');
const { MARKER_NAMES } = require('../lib/markerNames');

const FLAGS_ALL = { pending: true, alerts: true, ended: true, deleted: true };
// The Fold emulator account of 2026-12-03 (+qa4 with the QA15 seed): 10 active protocols, 40 markers, 20 vaccines.
const CIDS = ['lyo_bpc_157', 'lyo_tb_500', 'lyo_ghk_cu', 'lyo_ipamorelin', 'lyo_tesamorelin', 'lyo_mots_c', 'lyo_kpv', 'lyo_sermorelin', 'rtu_testosterone_cypionate', null];
const PROTOCOLS = CIDS.map((cid, i) => ({ id: 100 + i, compound_id: cid, name: cid ? `QA15 ${i}` : 'Vitamina D3', color: '#387BC4', type: i === 9 ? 'oral' : cid && cid.startsWith('rtu') ? 'rtu' : 'lyophilized' }));
const LABS = MARKER_NAMES.slice(0, 40).map((r, i) => ({ id: 500 + i, marker: r[0], value: i, unit: 'x', report_date: '2026-01-01' }));
const VAX = ['Gripe 2026', 'Hepatite B', 'Tétano', 'Febre amarela', 'Sarampo', 'HPV', 'Covid-19', 'Pneumocócica', 'Meningite', 'Varicela',
  'Herpes zóster', 'Raiva', 'Hepatite A', 'Dengue', 'Febre tifoide', 'Coqueluche', 'Rubéola', 'Caxumba', 'Poliomielite', 'Rotavírus'].map((name, i) => ({ id: 900 + i, name }));

function indexFor(l) {
  return S.buildPlaceIndex({
    translations: tr, language: l, flags: FLAGS_ALL,
    protocols: REC.protocolEntries(PROTOCOLS, { translations: tr, t: tFor(l) }),
    records: REC.markerRecords(LABS, l).concat(REC.vaccineRecords(VAX)),
  });
}

// Every prefix of every typed phrase: what a person sees letter by letter.
const PHRASES = {
  pt: ['doses perdidas', 'colesterol', 'frasco', 'colestero', 'tema escuro', 'idioma', 'excluir dados', 'calculadora bpc'],
  en: ['missed doses', 'cholesterol', 'vial', 'missed do', 'dark theme', 'language', 'delete my data', 'calculator bpc'],
  es: ['dosis perdidas', 'colesterol', 'vial', 'tema oscuro', 'idioma', 'borrar datos'],
  fr: ['doses manquées', 'cholestérol', 'flacon', 'thème sombre', 'langue', 'supprimer données'],
  de: ['verpasste dosen', 'cholesterin', 'fläschchen', 'dunkles design', 'sprache', 'daten löschen'],
  it: ['dosi saltate', 'colesterolo', 'flacone', 'tema scuro', 'lingua', 'eliminare dati'],
};
const prefixes = (s) => Array.from({ length: s.length }, (_, k) => s.slice(0, k + 1));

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

// Speed, the heavy account: every keystroke of the phrases the device run typed. Timed five times, the best
// kept (the suite runs files in parallel beside builds). The old matcher took up to ~25 ms per keystroke here
// in node (184 / 432 ms on the Fold emulator). The relative check (3x faster than the old matcher, measured in the same
// run, so the load of the machine hits both) always holds. The absolute check is 8 ms on a quiet machine and 25 ms
// while the machine is busy (1-minute load above 70 % of its cores, e.g. the suite beside a build): a wall-clock
// limit is not what AS-15 promises (50 ms a keystroke on the devices), the matcher being several times under it is.
test('AS-15: the place matcher answers each keystroke fast with 10 protocols, 40 markers, 20 vaccines (node)', () => {
  const timeOf = (fn) => {
    let best = Infinity;
    for (let r = 0; r < 5; r++) {
      const t0 = process.hrtime.bigint();
      fn();
      best = Math.min(best, Number(process.hrtime.bigint() - t0) / 1e6);
    }
    return best;
  };
  const os = require('node:os');
  const busy = os.loadavg()[0] > 0.7 * os.cpus().length;
  const limitMs = busy ? 25 : 8;
  for (const l of LANGS) {
    const idx = indexFor(l);
    let worstNew = 0, worstOld = 0, sumNew = 0, sumOld = 0;
    for (const q of PHRASES[l].concat(PHRASES.en).flatMap(prefixes)) {
      const tn = timeOf(() => S.searchPlaces(idx, q));
      const to = timeOf(() => BEFORE.searchPlaces(idx, q));
      worstNew = Math.max(worstNew, tn); worstOld = Math.max(worstOld, to);
      sumNew += tn; sumOld += to;
    }
    assert.ok(worstNew < limitMs, `${l}: worst keystroke ${worstNew.toFixed(2)} ms (old ${worstOld.toFixed(2)} ms, limit ${limitMs} ms)`);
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
