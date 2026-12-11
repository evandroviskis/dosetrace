// Download page and site counting, browser side (docs/specs/download-page.md, DW2-DW8).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const T = require('../web/track.js');

const web = (f) => fs.readFileSync(path.join(__dirname, '..', 'web', f), 'utf8');

test('DW2: src and cmp go to both stores', () => {
  const o = T.originOf({ src: 'tiktok', cmp: 'natal' }, '');
  const l = T.storeLinks(o.origin, 'natal', '');
  assert.match(l.ios, /ct=tiktok&mt=8$/);
  assert.match(l.ios, /pt=117222982/);
  assert.strictEqual(decodeURIComponent(l.android.split('referrer=')[1]), 'utm_source=tiktok&utm_campaign=natal');
});

test('DW2 + AP7: with a creator code the Play referrer has the shape the app reads (utm_medium=creator, code in utm_content)', () => {
  const l = T.storeLinks('anaclara', '', 'ANA-IG', 'anaclara', 'instagram');
  assert.strictEqual(decodeURIComponent(l.android.split('referrer=')[1]), 'utm_source=instagram&utm_medium=creator&utm_campaign=anaclara&utm_content=ANA-IG');
  const n = T.storeLinks('anaclara', '', 'ANA', 'anaclara', '');
  assert.strictEqual(decodeURIComponent(n.android.split('referrer=')[1]), 'utm_source=site&utm_medium=creator&utm_campaign=anaclara&utm_content=ANA');
  assert.ok(!/<|>/.test(T.storeLinks('a', '', '<x>', 'a', '').android));
});

test('?code= is read like ?c= (creator links that carry the code)', () => {
  assert.deepStrictEqual(T.originOf({ code: 'ANA-IG' }, ''), { origin: 'ana-ig', creator: 'ana-ig' });
});

test('DW3: malicious or long src is dropped, never reflected', () => {
  assert.strictEqual(T.clean('<script>alert(1)</script>'), '');
  assert.strictEqual(T.clean('a'.repeat(200)), '');
  const o = T.originOf({ src: '"><img src=x onerror=1>' }, '');
  assert.strictEqual(o.origin, 'direto');
  const l = T.storeLinks('<b>', '', '<i>');
  assert.ok(!/[<>"]/.test(l.ios + l.android));
  const b = JSON.parse(T.body('/download', 'visit', o, { src: '<x>', cmp: '<y>' }, '', 'ios'));
  assert.strictEqual(b.src, '');
  assert.strictEqual(b.cmp, '');
});

test('DW4: referrer host becomes a group; full address never sent', () => {
  assert.strictEqual(T.refGroup('l.instagram.com'), 'instagram');
  assert.strictEqual(T.refGroup('www.tiktok.com'), 'tiktok');
  assert.strictEqual(T.refGroup('t.co'), 'x');
  assert.strictEqual(T.refGroup('www.google.com.br'), 'google');
  assert.strictEqual(T.refGroup('notinstagram.com'), 'outro_site');
  assert.strictEqual(T.refGroup(''), 'direto');
  const o = T.originOf({}, 'l.instagram.com');
  const b = JSON.parse(T.body('/download', 'visit', o, {}, 'l.instagram.com', 'android'));
  assert.deepStrictEqual(Object.keys(b).sort(), ['c', 'cmp', 'd', 'e', 'p', 'ref', 'src']);
  assert.strictEqual(b.ref, 'l.instagram.com');
  assert.ok(!/[/?=]/.test(b.ref));
});

test('src wins over the referrer; creator wins over src', () => {
  assert.strictEqual(T.originOf({ src: 'youtube' }, 'l.instagram.com').origin, 'youtube');
  const o = T.originOf({ c: 'AnaClara', src: 'youtube' }, '');
  assert.deepStrictEqual(o, { origin: 'anaclara', creator: 'anaclara' });
});

test('DW8: a browser marked do-not-count sends nothing', () => {
  assert.strictEqual(T.counts({ getItem: () => '1' }), false);
  assert.strictEqual(T.counts({ getItem: () => null }), true);
  assert.strictEqual(T.counts({ getItem: () => { throw new Error('blocked'); } }), true);
});

test('pages and devices are reduced to the fixed lists', () => {
  assert.strictEqual(T.pageOf('/download.html'), '/download');
  assert.strictEqual(T.pageOf('/'), '/');
  assert.strictEqual(T.pageOf('/privacy-policy'), '/privacy');
  assert.strictEqual(T.pageOf('/adm'), 'outra');
  assert.strictEqual(T.device('Mozilla/5.0 (Linux; Android 15)', 5), 'android');
  assert.strictEqual(T.device('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)', 5), 'ios');
  assert.strictEqual(T.device('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5), 'ios');
  assert.strictEqual(T.device('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0), 'desktop');
});

test('download page: counting script loaded, code box hidden until a creator loads, no em dash in the head', () => {
  const h = web('download.html');
  assert.ok(h.includes('<script src="/track.js"></script>'));
  assert.match(h, /id="dl-code" hidden/);
  assert.match(h, /\.dl-code\[hidden\][^{]*\{display:none\}/);
  assert.ok(!h.split('<body')[0].includes('—'));
  assert.ok(h.includes('/assets/qr/download.svg'));
});

test('QR code file is a plain SVG for the download link', () => {
  const q = web('assets/qr/download.svg');
  assert.match(q, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
  assert.ok(q.includes('https://dosetrace.io/download?src=qr'));
  assert.ok(!/<script|on\w+=/i.test(q));
});

test('download page keys exist in all 6 languages', () => {
  const src = web('i18n.js');
  const keys = ['dl_title', 'dl_more', 'dl_home', 'dl_free', 'dl_noads', 'dl_private', 'dl_code_label', 'dl_copy', 'dl_copied', 'dl_code_help', 'dl_qr_title', 'dl_qr_text'];
  for (const k of keys) {
    const n = (src.match(new RegExp('\\b' + k + ': ', 'g')) || []).length;
    assert.strictEqual(n, 6, k + ' appears ' + n + ' times');
  }
  const h = web('download.html');
  for (const m of h.matchAll(/data-i18n="([a-z0-9_]+)"/g)) {
    const n = (src.match(new RegExp('\\b' + m[1] + ': ', 'g')) || []).length;
    assert.strictEqual(n, 6, m[1] + ' used on the page but in ' + n + ' languages');
  }
});

test('DW8 + DW11 panel: opening the panel marks the browser, the origin block reads part=site and drops "Direct / store" and "Hours"', () => {
  const h = web('adm.html');
  assert.ok(h.includes("localStorage.setItem('dt_nocount','1')"));
  assert.ok(h.includes("AUTH.api('GET',null,'/api/adm?part=site')"));
  const canais = h.slice(h.indexOf('function secCanais(){'), h.indexOf('function secFicam(){'));
  assert.ok(!canais.includes("t('ch_direct')") && !canais.includes("t('ch_hours')"));
  assert.ok(!/mobSection\('canais'[^\n]*ch_hours/.test(h));
  for (const k of ['site_t_visits', 'site_t_clicks', 'site_note_visits', 'site_note_clicks', 'site_note_direct', 'site_note_store', 'site_missing', 'og_direto', 'og_qr']) {
    const n = (h.match(new RegExp('\\b' + k + ":'", 'g')) || []).length;
    assert.strictEqual(n, 6, k + ' in ' + n + ' languages');
  }
});

test('iPhone: with a live creator code, the App Store tap copies DTCODE:<code> and shows the notice (decision 2, 2026-11-30)', () => {
  const h = web('download.html');
  assert.ok(h.includes("document.getElementById('dl-ios').addEventListener('click'"));
  assert.ok(h.includes("navigator.clipboard.writeText('DTCODE:' + j.code)"));
  assert.match(h, /id="dl-auto" hidden data-i18n="dl_code_auto"/);
  const i18n = web('i18n.js');
  assert.strictEqual((i18n.match(/\bdl_code_auto: /g) || []).length, 6);
});

// Website session, painel-site.md CC-7 (checklist signed by the founder 2026-12-06): a creator's code that came with the
// visit reaches the site-with-login, so "Minha conta" carries it as /app?c=CODE; without a code it stays /app.
function fakeWin(search, href) {
  const acc = { attrs: { class: 'account-btn', href: href || '/app' }, getAttribute(k) { return this.attrs[k]; }, setAttribute(k, v) { this.attrs[k] = String(v); } };
  const store = () => ({ m: {}, getItem(k) { return this.m[k] || null; }, setItem(k, v) { this.m[k] = v; } });
  const doc = {
    referrer: '',
    querySelectorAll(sel) { return /account-btn/.test(sel) ? [acc] : []; },
  };
  return {
    acc,
    win: {
      document: doc, location: { search, pathname: '/', hostname: 'dosetrace.io' },
      URLSearchParams, URL, Blob,
      navigator: { userAgent: 'Mozilla/5.0 (Macintosh)', maxTouchPoints: 0, sendBeacon() { return true; } },
      localStorage: store(), sessionStorage: store(),
    },
  };
}

test('CC-7: with ?c= on the visit, "Minha conta" goes to /app?c=CODE; with nothing or a bad value it stays /app', () => {
  let f = fakeWin('?c=ana-ig');
  T.start(f.win);
  assert.strictEqual(f.acc.attrs.href, '/app?c=ANA-IG');
  f = fakeWin('?code=Bia7');
  T.start(f.win);
  assert.strictEqual(f.acc.attrs.href, '/app?c=BIA7');
  for (const s of ['', '?src=tiktok', '?c=%3Cscript%3E', '?c=' + 'x'.repeat(40)]) {
    f = fakeWin(s);
    T.start(f.win);
    assert.strictEqual(f.acc.attrs.href, '/app', s);
  }
});

// The language addresses send /app?lang=<code> (siteAccountLink): the creator's code is added after it, never replacing it.
test('CC-7 + lang: on a language address the code is appended (/app?lang=pt&c=CODE); without a code the link stays', () => {
  let f = fakeWin('?c=ana-ig', '/app?lang=pt');
  T.start(f.win);
  assert.strictEqual(f.acc.attrs.href, '/app?lang=pt&c=ANA-IG');
  f = fakeWin('', '/app?lang=es');
  T.start(f.win);
  assert.strictEqual(f.acc.attrs.href, '/app?lang=es');
});
