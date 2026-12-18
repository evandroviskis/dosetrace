'use strict';
// The "Estimated amount in the body" rename (decision cbb3157a / 1babd2dc): no user-facing string, in any language, still carries
// an old name of the feature. (lib/appSearchCatalog.js keeps "Dose no corpo" as a search synonym on purpose; it is not in translations.)
const test = require('node:test');
const assert = require('node:assert/strict');
const tr = require('../i18n/translations');

const OLD = [/Dose no corpo/i, /Dose in the body/i, /N[ií]vel estimado/i, /Estimated level/i, /nivel estimado/i, /niveau estimé/i,
  /geschätzten Spiegel/i, /livello stimato/i, /Estimativa no corpo/];

test('no user-facing string in any of the 6 languages contains an old feature name', () => {
  const langs = Object.keys(tr.translations || tr);
  const src = tr.translations || tr;
  const hits = [];
  for (const l of langs) {
    const dict = src[l];
    if (!dict || typeof dict !== 'object') continue;
    for (const [k, v] of Object.entries(dict)) {
      if (typeof v !== 'string') continue;
      for (const re of OLD) if (re.test(v)) hits.push(`${l}.${k}: ${re}`);
    }
  }
  assert.deepEqual(hits, []);
});
