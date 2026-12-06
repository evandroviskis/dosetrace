'use strict';
// Ship-check Gate C (2026-12-05): the 1.3.2 App Store description is written from store/listing (shared with Play),
// which had no subscription terms and no EULA line — the live 1.3.1 text has both (Apple 3.1.2). Each language
// keeps an Apple-only block (apple_terms) that scripts/asc-listing-text.cjs appends; it stays out of Play.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const EULA = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/';
const fm = (lang) => {
  const src = fs.readFileSync(path.join(ROOT, 'store/listing', lang + '.md'), 'utf8');
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(src);
  const o = {}; for (const line of m[1].split('\n')) { const kv = /^(\w+):\s*"(.*)"\s*$/.exec(line); if (kv) o[kv[1]] = kv[2].replace(/\\"/g, '"'); }
  return { fm: o, body: m[2].trim() };
};
test('every language has Apple subscription terms with the EULA link; the full App Store text fits 4000', () => {
  for (const lang of ['en', 'pt', 'es', 'fr', 'de', 'it']) {
    const { fm: f, body } = fm(lang);
    assert.ok(f.apple_terms, lang);
    const terms = f.apple_terms.replace(/\\n/g, '\n');
    assert.ok(terms.includes(EULA), lang + ' EULA');
    assert.match(terms, /24/, lang + ' renewal 24 h');
    assert.match(terms, /Premium/, lang);
    assert.doesNotMatch(terms, /\bPro\b/, lang + ' old plan name');
    assert.ok([...(body + '\n\n' + terms)].length <= 4000, lang + ' length');
    assert.ok(!body.includes(EULA), lang + ' Play body stays without the Apple EULA');
  }
});
test('asc-listing-text.cjs appends apple_terms to the description', () => {
  const s = fs.readFileSync(path.join(ROOT, 'scripts/asc-listing-text.cjs'), 'utf8');
  assert.match(s, /description: m\[2\]\.trim\(\) \+ "\\n\\n" \+ \(fm\.apple_terms \|\| ""\)\.replace\(\/\\\\n\/g, "\\n"\)/);
  assert.match(s, /if \(!L\.description\.includes\("stdeula"\)\) throw/);
});
