'use strict';
// Site SEO (docs/specs/site-seo.md; founder: website card 4be4784f A, "1a", 2026-12-06): canonicals on every public
// page, an address of its own for each language of the home page and /download (static HTML Google reads without
// JavaScript), hreflang, a sitemap with every address, and the PR 3 pages saying only what the app does.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const WEB = path.join(ROOT, 'web');
const read = (rel) => fs.readFileSync(path.join(WEB, rel), 'utf8');
const SITE = 'https://dosetrace.io';
const LANGS = { en: 'en', es: 'es', pt: 'pt-BR', fr: 'fr', de: 'de', it: 'it' };
const OTHER = ['es', 'pt', 'fr', 'de', 'it'];
const PAGES = { 'index.html': '', 'download.html': '/download' };

function walk(dir, acc) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(abs, acc); else acc.push(abs);
  }
  return acc;
}
function publicHtml() {
  return walk(WEB, []).map((a) => path.relative(WEB, a).split(path.sep).join('/'))
    .filter((r) => r.endsWith('.html') && r !== 'adm.html' && !/^(auth|criador)\//.test(r) && !/^google[0-9a-f]{16}\.html$/.test(r));
}
function address(rel) {
  const p = rel.replace(/\.html$/, '').replace(/(^|\/)index$/, '');
  return SITE + '/' + p;
}
function url(code, page) { const u = SITE + (code === 'en' ? '' : '/' + code) + PAGES[page]; return u === SITE ? SITE + '/' : u; }
function dict() {
  const vm = require('vm');
  const ctx = { window: {}, document: { readyState: 'loading', addEventListener() {} } };
  vm.runInNewContext(read('i18n.js'), ctx);
  return ctx.window.DT_I18N;
}
const strip = (s) => String(s).replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const attr = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

test('SEO-2 every public page, llms.txt and the arithmetic-page scripts avoid "calculator" and "does the math"', () => {
  const WORD = /\b(calculators?|calculadoras?|calculatrices?|calculateurs?|\w*rechner\w*|calcolator[ei]|calcolatric[ei])\b/i;
  const MATH = /syringe math|does the math|run the numbers|logs and calculates|calculates with|faz as contas|hace las cuentas|fait les calculs|fa i calcoli/i;
  for (const f of [...publicHtml(), 'llms.txt']) {
    const t = read(f).replace(/<script type="application\/ld\+json">/g, '<script>');
    const w = t.match(WORD); assert.equal(w, null, f + ': ' + (w && w[0]));
    const m = t.match(MATH); assert.equal(m, null, f + ': ' + (m && m[0]));
  }
});

test('SEO-3 the PR 3 pages say the PDF is to keep or share and call DoseTrace a journal', () => {
  for (const f of publicHtml()) {
    assert.doesNotMatch(read(f), /clinician|for your doctor|journal and calculator/i, f);
  }
  assert.match(read('how-dosetrace-keeps-a-dose-history.html'), /PDF[^.]*to keep or share/);
  assert.match(read('help-and-limits.html'), /a personal journal for iPhone and Android/);
});

test('SEO-4 every public page has one absolute canonical equal to its own address (the partner page uses its hreflang pair)', () => {
  for (const f of publicHtml()) {
    const html = read(f);
    const c = [...html.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map((m) => m[1]);
    if (f === 'divulgadores.html') { assert.equal(c.length, 0, 'one file serves /divulgadores and /affiliates'); continue; }
    assert.deepEqual(c, [address(f)], f);
  }
});

test('SEO-5 the home page and /download exist in each language as static HTML in that language', () => {
  const D = dict();
  for (const page of Object.keys(PAGES)) {
    const en = read(page);
    for (const code of OTHER) {
      const rel = code + '/' + page;
      assert.ok(fs.existsSync(path.join(WEB, rel)), rel);
      const html = read(rel);
      assert.match(html, new RegExp('<html lang="' + LANGS[code] + '" data-page-lang="' + code + '">'), rel);
      const keys = [...en.matchAll(/data-i18n="([a-z0-9_]+)"/g)].map((m) => m[1]);
      assert.ok(keys.length > 5, page);
      for (const k of keys) {
        if (D[code][k] == null) continue;
        const re = new RegExp('data-i18n="' + k + '"[^>]*>([\\s\\S]*?)<\\/');
        const got = html.match(re);
        assert.ok(got, rel + ' ' + k);
        assert.ok(strip(D[code][k]).startsWith(strip(got[1])), rel + ' ' + k + ': ' + strip(got[1]).slice(0, 60));
      }
      const title = strip(html.match(/<title>([^<]*)<\/title>/)[1]);
      const want = page === 'index.html' ? 'DoseTrace — ' + strip(D[code].hero_h1) : strip(D[code].dl_title) + ' · ' + strip(D[code].hero_eyebrow);
      assert.equal(title, want, rel + ' title');
      const desc = attr(html.match(/<meta name="description" content="([^"]*)"/)[1]);
      assert.equal(desc, strip(D[code].hero_lead), rel + ' description');
      assert.equal(attr(html.match(/<meta property="og:description" content="([^"]*)"/)[1]), desc, rel + ' og');
      assert.equal(html.match(/<meta property="og:url" content="([^"]*)"/)[1], url(code, page), rel + ' og:url');
      assert.doesNotMatch(html, /href="\/download"|href="\/#/, rel + ' links stay in the language');
    }
  }
});

test('SEO-6 each language page and its English page carry the same hreflang set and a canonical to itself', () => {
  for (const page of Object.keys(PAGES)) {
    for (const code of Object.keys(LANGS)) {
      const rel = code === 'en' ? page : code + '/' + page;
      const html = read(rel);
      const alts = [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)" \/>/g)].map((m) => m[1] + ' ' + m[2]);
      const want = Object.keys(LANGS).map((c) => LANGS[c] + ' ' + url(c, page)).concat('x-default ' + url('en', page));
      assert.deepEqual(alts, want, rel);
      const c = [...html.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map((m) => m[1]);
      assert.deepEqual(c, [url(code, page)], rel + ' canonical');
    }
  }
});

test('SEO-7 a language address keeps its language; the menu goes to the chosen language address', () => {
  const src = read('i18n.js');
  assert.match(src, /if \(page && DICT\[page\]\) return page;/, 'data-page-lang wins over the saved choice and the phone language');
  assert.match(src, /link\[rel="alternate"\]\[hreflang\]/);
  // Behaviour: run i18n.js on a fake /pt page and click "English".
  const vm = require('vm');
  const store = { 'dt-lang': 'de' };
  let went = null;
  const html = { lang: 'en', getAttribute: (n) => (n === 'data-page-lang' ? 'pt' : null) };
  const links = Object.keys(LANGS).map((c) => ({ getAttribute: (n) => (n === 'hreflang' ? LANGS[c] : url(c, 'index.html')) }));
  const buttons = Object.keys(LANGS).map((c) => {
    const b = { h: {}, getAttribute: (n) => (n === 'data-lang' ? c : null), setAttribute() {}, addEventListener: (e, f) => { b.h[e] = f; } };
    return b;
  });
  const menu = { hasAttribute: () => true, setAttribute() {}, removeAttribute() {}, querySelectorAll: () => buttons };
  const wrap = { querySelector: (s) => (s === '.lang-btn' ? { addEventListener() {}, setAttribute() {} } : menu), contains: () => true };
  const document = {
    readyState: 'complete', documentElement: html, addEventListener() {},
    getElementById: (id) => (id === 'lang' ? wrap : null), querySelector: () => null,
    querySelectorAll: (s) => (s.startsWith('link[rel="alternate"]') ? links : s.includes('[data-lang]') ? buttons : []),
  };
  const location = { search: '', pathname: '/pt', set href(v) { went = v; } };
  const ctx = { window: {}, document, location, navigator: { language: 'fr-FR' }, URLSearchParams,
    localStorage: { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; } } };
  vm.runInNewContext(src, ctx);
  assert.equal(html.lang, 'pt-BR', 'stays Portuguese on /pt even with "de" saved and a French phone');
  buttons[0].h.click();
  assert.equal(went, '/', 'English goes to / (a path, so a preview stays on its own host)');
  assert.equal(store['dt-lang'], 'en', 'the choice is saved before leaving');
});

test('SEO-8 the generated language pages and the sitemap are up to date with their sources', () => {
  const out = execFileSync(process.execPath, [path.join(ROOT, 'scripts/site-langs.cjs'), '--check'], { encoding: 'utf8' });
  assert.match(out, /up to date/);
});

test('SEO-9 the sitemap lists every public address with language alternates, never private paths', () => {
  const xml = read('sitemap.xml');
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).sort();
  const want = publicHtml().map(address).concat(SITE + '/affiliates').sort();
  assert.deepEqual(locs, want);
  assert.doesNotMatch(xml, /\/(adm|auth|criador|app)(\/|<|")/);
  assert.match(xml, /xmlns:xhtml="http:\/\/www\.w3\.org\/1999\/xhtml"/);
  const home = xml.match(/<url>\s*<loc>https:\/\/dosetrace\.io\/pt<\/loc>([\s\S]*?)<\/url>/)[1];
  for (const c of Object.keys(LANGS)) assert.ok(home.includes('hreflang="' + LANGS[c] + '" href="' + url(c, 'index.html') + '"'), c);
  const robots = read('robots.txt');
  for (const c of OTHER) assert.doesNotMatch(robots, new RegExp('Disallow: /' + c + '\\b'));
});

test('SEO-10 the home JSON-LD names Outcom with the real logo, never a rating or a store score', () => {
  const html = read('index.html');
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  const org = ld['@graph'].find((n) => n['@type'] === 'Organization');
  assert.equal(org.logo, SITE + '/assets/logo/dosetrace-drop.png');
  assert.ok(fs.existsSync(path.join(WEB, 'assets/logo/dosetrace-drop.png')));
  assert.doesNotMatch(html, /aggregateRating|ratingValue|reviewCount/);
  for (const f of publicHtml()) assert.doesNotMatch(read(f), /nosnippet|max-snippet/, f + ': keeps the page in AI answers');
});

// Founder card adm 114 A ("114a", 2026-12-06): no page that does the syringe math on the site, one page per question
// (the lab-marker pair merged into the guide), no sentences written for a reviewer; and website b5cae98e: the pages
// do not put Outcom forward (the company stays in the footer and the policy only, as the law asks).
test('SEO-11 (adm 114 A) no math pages, one page per question, no reviewer filler, Outcom only in the footer', () => {
  const GONE = ['how-to-convert-mg-to-ml-for-a-syringe', 'how-to-calculate-reconstitution-concentration', 'how-to-convert-mcg-and-mg',
    'how-to-calculate-a-tablet-fraction', 'how-a-lab-marker-is-charted-over-time', 'about-outcom-help-and-limits'];
  for (const g of GONE) assert.equal(fs.existsSync(path.join(WEB, g + '.html')), false, g);
  for (const f of ['calc-math.js', 'calc-ui.js']) assert.equal(fs.existsSync(path.join(WEB, f)), false, f);
  assert.ok(fs.existsSync(path.join(WEB, 'help-and-limits.html')));
  const FILLER = /already published on this site|does not publish a Premium price|not on this page yet|Nothing is shown in its place|home page says the same thing|does arithmetic only|arithmetic pages|Who publishes DoseTrace/i;
  for (const f of [...publicHtml(), 'llms.txt']) {
    const t = read(f);
    for (const g of GONE) assert.ok(!t.includes('/' + g + '"') && !t.includes('/' + g + ')'), f + ' links to ' + g);
    assert.doesNotMatch(t, /calc-math\.js|calc-ui\.js/, f);
    const m = t.match(FILLER); assert.equal(m, null, f + ': ' + (m && m[0]));
    const main = (t.match(/<main[\s\S]*?<\/main>/) || [''])[0];
    if (f !== 'privacy-policy.html') assert.doesNotMatch(main, /Outcom/, f + ': Outcom in the page body (the policy names it by law)');
  }
});

// Search Console (website 4be4784f A, card adm 117): Google's ownership file sits at the site root, exactly as
// Google gave it (one line), and stays out of the sitemap and the canonical step (it is not a page).
test('SEO-14 the Google verification file is at the root, unchanged, and not a public page', () => {
  const F = 'googlea5789debf7f1489f.html';
  assert.equal(read(F), 'google-site-verification: ' + F);
  assert.ok(!publicHtml().includes(F), 'not a page');
  assert.doesNotMatch(read('sitemap.xml'), /google[0-9a-f]{16}/);
  // The HTML-tag method too (the file sits behind the cleanUrls 308), on the home page only.
  const TAG = '<meta name="google-site-verification" content="5ewwQwRaI2DKVmJF5dshSAt3JG5oWFsxF3Bi7zIbw2M" />';
  const home = read('index.html');
  assert.equal(home.split(TAG).length, 2, 'once on the home page');
  assert.ok(home.indexOf(TAG) < home.indexOf('</head>'), 'in the head');
});

// Ads session check 2026-12-06 (ads card 104, recommendation A; same rule as app 233): the site never says
// "prescribed" or points to "your doctor"/"prescriber". The two old video title cards that read "Prescribed: 250 mcg"
// and "Prescribed: 800 mg" leave the guides, and the tablet guide says to ask a pharmacist. The partner page keeps
// its list of businesses that may not be promoted ("clinics that prescribe").
test('SEO-15 no page says prescribed, prescriber or doctor, and no prescribed title card is shown', () => {
  for (const f of publicHtml()) {
    if (f === 'divulgadores.html') continue;
    const t = read(f);
    assert.doesNotMatch(t, /prescri|doctor|physician/i, f);
  }
  assert.doesNotMatch(read('llms.txt'), /prescri|doctor|physician/i, 'llms.txt');
  assert.match(read('how-is-half-of-a-tablet-calculated.html'), /Ask your pharmacist\./);
});
