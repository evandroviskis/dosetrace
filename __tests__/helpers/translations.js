'use strict';
// i18n/translations.js is ESM; evaluate it as CommonJS (the same approach as i18n.test.js).
const fs = require('node:fs');
const path = require('node:path');
let cache = null;
function load() {
  if (cache) return cache;
  const src = fs.readFileSync(path.join(__dirname, '../../i18n/translations.js'), 'utf8').replace(/export\s+const/g, 'const') + '\nmodule.exports = { translations, LANGUAGES };';
  const mod = { exports: {} };
  new Function('module', 'exports', src)(mod, mod.exports);
  cache = mod.exports;
  return cache;
}
const tFor = (lang) => { const { translations } = load(); return (k) => (translations[lang] && translations[lang][k]) || translations.en[k] || k; };
module.exports = { load, tFor };
