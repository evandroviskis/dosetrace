'use strict';
// DL-81: the in-app policy (6 languages), the legal copies and the web page carry the site's
// "This website" paragraph (visit counting without cookies), in section 7, before section 8.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { translations } = require('../i18n/translations.js');

const MARK = { en: 'This website.', es: 'Este sitio web.', pt: 'Este site.', fr: 'Ce site web.', de: 'Diese Website.', it: 'Questo sito web.' };
const NOCOOKIE = { en: /no cookies/, es: /No usa cookies/, pt: /não usa cookies/, fr: /aucun cookie/, de: /keine Cookies/, it: /Non usa cookie/ };

for (const lang of Object.keys(MARK)) {
  test(`DL-81 website visit counting in the in-app policy (${lang})`, () => {
    const body = translations[lang].settings_privacy_body;
    const i = body.indexOf(MARK[lang]);
    assert.ok(i > 0, 'paragraph missing');
    const sec7 = body.search(/\n\n7\. /);
    const sec8 = body.search(/\n\n8\. /);
    assert.ok(i > sec7 && i < sec8, 'must sit inside section 7');
    assert.match(body.slice(i, sec8), /dosetrace\.io/);
    assert.match(body.slice(i, sec8), NOCOOKIE[lang]);
  });
}

test('DL-81 website visit counting in the legal copies and the web page', () => {
  const root = path.join(__dirname, '..');
  const files = [['docs/legal/privacy-policy-2026-10.md', '**This website.**', /\n## 8\./], ['docs/legal/privacy-policy-2026-10.pt.md', '**Este site.**', /\n## 8\./], ['web/privacy-policy.html', '<strong>This website.</strong>', /<h2>8\./]];
  for (const [f, mark, next] of files) {
    const t = fs.readFileSync(path.join(root, f), 'utf8');
    const i = t.indexOf(mark);
    assert.ok(i > 0, f + ' missing paragraph');
    assert.ok(i < t.search(next) && i > t.search(/7\. /), f + ' wrong place');
  }
});
