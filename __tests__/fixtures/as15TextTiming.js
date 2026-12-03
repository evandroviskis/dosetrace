'use strict';
// Run by __tests__/appSearchSpeed.test.js under node --jitless (an interpreter, as Hermes on the phone runs the
// bundle): the total time of the old and the fast text search over every keystroke of the given phrases.
// argv[2] = JSON { lang: [phrases] }. Prints JSON { lang: [fastMs, oldMs] }.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..', '..');
const src = fs.readFileSync(path.join(ROOT, 'i18n/translations.js'), 'utf8');
const mod = { exports: {} };
new Function('module', 'exports', src.replace(/export\s+const/g, 'const') + '\nmodule.exports = { translations };')(mod, mod.exports);
const tr = mod.exports.translations;
const tFor = (l) => (k) => (tr[l][k] !== undefined ? tr[l][k] : tr.en[k] !== undefined ? tr.en[k] : k);
const TX = require('../../lib/appSearchText');
const TX_BEFORE = require('./appSearchTextBefore');
const phrases = JSON.parse(process.argv[2]);
const out = {};
for (const l of Object.keys(phrases)) {
  const fast = TX.makeTextSearch(TX.buildTextIndex(tFor(l), 'android'));
  const old = TX_BEFORE.makeTextSearch(TX_BEFORE.buildTextIndex(tFor(l), 'android'));
  const qs = phrases[l].flatMap((s) => Array.from({ length: s.length }, (_, k) => s.slice(0, k + 1)));
  const time = (fn) => { let best = Infinity; for (let r = 0; r < 2; r++) { const t0 = process.hrtime.bigint(); qs.forEach((q) => fn(q)); best = Math.min(best, Number(process.hrtime.bigint() - t0) / 1e6); } return best; };
  out[l] = [time(fast), time(old)];
}
process.stdout.write(JSON.stringify(out));
