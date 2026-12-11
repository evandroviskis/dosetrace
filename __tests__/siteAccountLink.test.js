// "Minha conta" in the dosetrace.io menu (founder 2026-12-05/06 in the Website session: "lá no menu do site coloca
// minha conta"; design approved "1 aprovo", artifact NygpQwMADQYWdfypeniXiD section "Minha conta"): same outline as the
// language button, after the theme button and before "Get the app"; computer = person icon + text; phone = icon only,
// with the name as aria-label in the page language. Goes to dosetrace.io/app (the site-with-login, Website session).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const LANGS = ['en', 'es', 'pt', 'fr', 'de', 'it'];
const NAMES = { en: 'My account', es: 'Mi cuenta', pt: 'Minha conta', fr: 'Mon compte', de: 'Mein Konto', it: 'Il mio account' };

test('Minha conta: in the menu between the theme button and Get the app, links to /app, icon + text, aria-label', () => {
  const html = read('web/index.html');
  const actions = html.match(/<div class="nav-actions">([\s\S]*?)\n    <\/div>/)[1];
  const iTheme = actions.indexOf('class="theme-toggle"'), iAcc = actions.indexOf('class="account-btn"'), iCta = actions.indexOf('data-i18n="nav_cta"');
  assert.ok(iTheme >= 0 && iAcc > iTheme && iCta > iAcc, 'order: language, theme, Minha conta, Get the app');
  const a = actions.match(/<a class="account-btn"[^>]*>[\s\S]*?<\/a>/)[0];
  assert.match(a, /href="\/app"/);
  assert.match(a, /data-i18n-aria="nav_account"/);
  assert.match(a, /aria-label="My account"/);
  assert.match(a, /<svg[^>]*aria-hidden="true"/, 'the icon is decoration');
  assert.match(a, /<span class="account-label" data-i18n="nav_account">My account<\/span>/);
  assert.doesNotMatch(a, /target=|rel="noopener"/, 'same site, same tab');
});

test('Minha conta: the name in 6 languages; the aria-label follows the page language', () => {
  const src = read('web/i18n.js');
  for (const l of LANGS) {
    const head = new RegExp('\\n[ \\t]*' + l + '[ \\t]*:[ \\t]*\\{').exec(src);
    const rest = src.slice(head.index + head[0].length);
    const b = rest.search(/\n[ \t]*(en|es|pt|fr|de|it)[ \t]*:[ \t]*\{/);
    const blk = b < 0 ? rest : rest.slice(0, b);
    assert.ok(blk.includes("nav_account: '" + NAMES[l] + "'"), l);
  }
  assert.match(src, /querySelectorAll\('\[data-i18n-aria\]'\)[\s\S]{0,200}setAttribute\('aria-label', d\[k\]\)/);
});

test('Minha conta: same outline as the language button; on a phone only the icon (38 px circle)', () => {
  const css = read('web/styles.css');
  const rule = css.match(/\.account-btn \{([^}]*)\}/)[1];
  for (const d of ['border: 1px solid var(--line)', 'border-radius: var(--r-pill)', 'background: var(--surface)', 'color: var(--ink)', 'height: 40px']) assert.ok(rule.includes(d), d);
  const phone = css.match(/@media \(max-width: 600px\) \{([\s\S]*?)\n\}/)[1];
  assert.match(phone, /\.account-btn \{ width: 38px; height: 38px; padding: 0; justify-content: center; \}/);
  assert.match(phone, /\.account-btn \.account-label \{ display: none; \}/);
  assert.doesNotMatch(rule, /#[0-9a-f]{3,6}\b/i, 'tokens only, both themes');
});

// Measured in the browser 2026-12-06 (Site SEO review): with "Minha conta" the menu squeezed the logo from 821 to
// ~1100 px in all 6 languages, and the site already overlapped from 821 to 960 px without it. Fix: the logo never
// shrinks, the section links hide below 1040 px (as below 820 before), "Minha conta" is icon only below 1100 px.
test('Minha conta: the menu never covers the logo between the phone and the wide computer layouts', () => {
  const css = read('web/styles.css');
  assert.match(css, /\.nav \.brand \{ flex-shrink: 0; \}/);
  assert.match(css, /@media \(max-width: 1040px\) \{ \.nav-links \{ display: none; \} \}/);
  assert.doesNotMatch(css, /@media \(max-width: 820px\) \{ \.nav-links/);
  assert.match(css, /@media \(max-width: 1099px\) \{ \.account-btn \{ width: 40px; padding: 0; justify-content: center; \} \.account-btn \.account-label \{ display: none; \} \}/);
});

// Website session 2026-12-10 (end-to-end check of /app): a visitor who lands straight on /pt has no saved dt-lang, so
// /app opened in English. /app reads ?lang= first, so each language address sends its own code. English (/) keeps
// /app: there the language comes from the visitor's saved choice or browser, which /app reads the same way.
test('Minha conta: each language address sends its language to /app (?lang=), the English page keeps /app', () => {
  assert.match(read('web/index.html'), /<a class="account-btn" href="\/app"/);
  for (const l of LANGS.filter((x) => x !== 'en')) {
    for (const p of ['web/' + l + '/index.html', 'web/' + l + '/download.html']) {
      const html = read(p);
      if (!/class="account-btn"/.test(html)) continue;
      assert.match(html, new RegExp('<a class="account-btn" href="/app\\?lang=' + l + '"'), p);
    }
  }
});
