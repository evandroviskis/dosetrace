'use strict';
// AS-15 (docs/specs/app-search.md), the absolute limit: no keystroke of the device phrases takes 8 ms or more with the heavy account
// (10 protocols, 40 markers, 20 vaccines). A wall-clock limit is only meaningful when nothing else runs, so this file is NOT picked up by
// the parallel `node --test`: npm test runs it alone afterwards (`node --test --test-concurrency=1 __tests__/serial/...`).
const test = require('node:test');
const assert = require('node:assert/strict');
const { LANGS, S, indexFor, PHRASES, prefixes } = require('../helpers/appSearchHeavy');

test('AS-15 (alone): every keystroke of the place matcher takes under 8 ms with 10 protocols, 40 markers, 20 vaccines', () => {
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
    let worst = 0, worstQ = '';
    for (const q of PHRASES[l].concat(PHRASES.en).flatMap(prefixes)) {
      const t = timeOf(() => S.searchPlaces(idx, q));
      if (t > worst) { worst = t; worstQ = q; }
    }
    assert.ok(worst < 8, `${l}: worst keystroke "${worstQ}" ${worst.toFixed(2)} ms (limit 8 ms)`);
  }
});
