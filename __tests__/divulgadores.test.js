// Partner program ("Programa de divulgadores" / "Affiliate program"): public page, personal invite, panel form,
// invite e-mail (path A) and status line. Spec docs/specs/divulgadores.md DV2-DV9; approved design
// docs/specs/desenhos/divulgadores.html (decision 95). Dummy data only (fictional people).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const F = require('./helpers/admAuthFake');
const R = require('./helpers/fakeRest');
const C = require('../api/_creators.js');
const pub = require('../api/creator.js');
const adm = require('../api/adm-creators.js');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const LANGS = ['en', 'es', 'pt', 'fr', 'de', 'it'];
const KEY = Buffer.alloc(32, 7).toString('base64');
function env() { F.envOn(); process.env.CREATOR_DATA_KEY = KEY; }
function envOff() { F.envOff(); delete process.env.CREATOR_DATA_KEY; }
const ADMIN = Object.assign({}, F.bearer('admin'), F.ORIGIN);
const O = F.ORIGIN;
const MISSING = { creators: ['email', 'handle', 'network', 'invite_lang'], creator_links: ['sent_at', 'opened_at', 'accepted_at'] };
const tokenOf = (link) => link.split('#')[1].replace(/^i=/, '');

function loadInBox(file, extra) {
  const win = Object.assign({}, extra || {}), doc = { getElementById: () => null, body: { contains: () => false, getAttribute: () => null }, head: { appendChild() {} }, createElement: () => ({}), addEventListener() {}, documentElement: {} };
  new Function('window', 'document', read(file))(win, doc);
  return win;
}
async function create(db, body, opts) {
  const r = await R.run(adm, db, { method: 'POST', headers: ADMIN, body: Object.assign({ action: 'create' }, body) }, opts);
  assert.equal(r.code, 200, JSON.stringify(r.json));
  return r.json;
}
const ANA = { display_name: 'Ana Souza', platforms: ['instagram'], country: 'BR', email: 'ana.souza@exemplo.com', network: 'instagram', handle: '@ana.rotina', invite_lang: 'pt' };

// ------------------------------------------------------------------ DV2: the pages, the routes, the footer only
test('DV2: /divulgadores and /affiliates open the same page in the site layout (site nav and footer, styles.css, i18n, track.js)', () => {
  const h = read('web/divulgadores.html');
  assert.match(h, /<link rel="stylesheet" href="\/styles\.css"/);
  assert.match(h, /<header class="nav"/); assert.match(h, /<nav class="nav-links"/);
  assert.match(h, /<footer class="footer">/);
  assert.match(h, /<script src="\/track\.js" data-auto defer><\/script>/, 'counted like the other pages');
  assert.match(h, /<script src="\/i18n\.js" defer><\/script>/); assert.match(h, /<script src="\/main\.js" defer><\/script>/);
  assert.match(h, /<script src="\/divulgadores\.js" defer><\/script>/);
  assert.match(h, /lang="pt-BR"/, 'Portuguese by default');
  assert.match(h, /data-page-lang/, 'the address picks the language: /divulgadores pt, /affiliates en');
  for (const img of ['curva.jpg', 'hoje.jpg']) { assert.ok(h.includes('/assets/divulgadores/' + img)); assert.ok(fs.existsSync(path.join(ROOT, 'web/assets/divulgadores', img)), img); }
  // both languages of the approved page are there; the bonus stays out until the app proves the offer code
  assert.ok(h.includes('Programa de divulgadores') && h.includes('Affiliate program'));
  assert.ok(h.includes('Quero ser divulgador DoseTrace') && h.includes('Become a DoseTrace affiliate'));
  assert.ok(!/também ganha|1 mês extra|gets something too|1 extra month/i.test(h), 'the hidden bonus is not on the page');
  assert.ok(!/EvoxBiolabs/i.test(h + read('web/divulgadores.js')));
  assert.ok(!/—/.test(h) && !/—/.test(read('web/divulgadores.js')), 'no em dash in the new copy');
  assert.ok(!/criador/i.test(h.replace(/\/criador\/convite/g, '')), 'the page says divulgador');
  assert.match(h, /prefers-color-scheme:\s*dark/, 'both themes');
  const v = JSON.parse(read('vercel.json'));
  assert.ok(v.cleanUrls, '/divulgadores comes from cleanUrls');
  assert.ok(v.rewrites.some((r) => r.source === '/affiliates' && r.destination === '/divulgadores'), '/affiliates rewrite');
});

test('DV2: the link sits only in the site footers (index, download, privacy, the page itself), never in the top menu; 6 languages', () => {
  for (const p of ['web/index.html', 'web/download.html', 'web/privacy-policy.html', 'web/divulgadores.html']) {
    const h = read(p);
    const nav = h.slice(h.indexOf('<header class="nav"'), h.indexOf('</header>'));
    assert.ok(!/divulgadores|affiliates|f_affiliates/.test(nav), 'not in the top menu: ' + p);
    const foot = h.slice(h.lastIndexOf('<footer'));
    assert.match(foot, /href="\/(divulgadores|affiliates)"/, 'footer link: ' + p);
  }
  for (const p of ['web/index.html', 'web/download.html', 'web/divulgadores.html']) assert.match(read(p).slice(read(p).lastIndexOf('<footer')), /data-i18n="f_affiliates" data-i18n-href="f_affiliates_href"/, p);
  const src = read('web/i18n.js');
  assert.equal((src.match(/\bf_affiliates: /g) || []).length, 6);
  assert.equal((src.match(/\bf_affiliates_href: /g) || []).length, 6);
  const D = boxI18n({}).dict;
  assert.equal(D.pt.f_affiliates, 'Programa de divulgadores'); assert.equal(D.en.f_affiliates, 'Affiliate program');
  assert.equal(D.es.f_affiliates, 'Programa de afiliados'); assert.equal(D.fr.f_affiliates, 'Programme d’affiliation'); assert.equal(D.de.f_affiliates, 'Affiliate-Programm'); assert.equal(D.it.f_affiliates, 'Programma di affiliazione');
  assert.ok(!/Partnerprogramm/.test(src), 'German is Affiliate-Programm, never Partnerprogramm');
  assert.equal(D.pt.f_affiliates_href, '/divulgadores'); for (const l of ['en', 'es', 'fr', 'de', 'it']) assert.equal(D[l].f_affiliates_href, '/affiliates', l);
});

// Runs web/i18n.js against a tiny DOM: { lang } after boot, and the dictionary.
function boxI18n(o) {
  const attrs = { 'data-page-lang': o.page || null };
  const els = (o.links || []).map((k) => ({ attr: { 'data-i18n': k[0], 'data-i18n-href': k[1] }, innerHTML: '', href: '', getAttribute(n) { return this.attr[n]; }, setAttribute(n, v) { if (n === 'href') this.href = v; } }));
  const de = { lang: '', getAttribute: (n) => attrs[n] };
  const doc = { readyState: 'complete', documentElement: de, getElementById: () => null, querySelector: () => null, addEventListener() {},
    querySelectorAll: (s) => (s === '[data-i18n]' ? els.filter((e) => e.attr['data-i18n']) : s === '[data-i18n-href]' ? els.filter((e) => e.attr['data-i18n-href']) : []) };
  const store = { 'dt-lang': o.stored || null };
  const win = { document: doc, location: { search: o.search || '' }, localStorage: { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; } }, navigator: { language: o.nav || 'en-US' }, URLSearchParams };
  const src = read('web/i18n.js');
  new Function('window', 'document', 'location', 'localStorage', 'navigator', 'URLSearchParams', src)(win, doc, win.location, win.localStorage, win.navigator, URLSearchParams);
  return { lang: de.lang, dict: win.DT_I18N, els };
}
test('DV2: the address decides the page language (/divulgadores pt even for an English visitor; /affiliates never pt); ?lang still wins; the footer link follows the language', () => {
  assert.equal(boxI18n({ page: 'pt', stored: 'en' }).lang, 'pt-BR');
  assert.equal(boxI18n({ page: 'intl', stored: 'pt' }).lang, 'en');
  assert.equal(boxI18n({ page: 'intl', stored: 'es' }).lang, 'es', 'Spanish keeps its language, and the page body is in Spanish too');
  assert.equal(boxI18n({ page: 'pt', search: '?lang=en' }).lang, 'en');
  assert.equal(boxI18n({ nav: 'fr-FR' }).lang, 'fr', 'other pages unchanged');
  const b = boxI18n({ page: 'pt', links: [['f_affiliates', 'f_affiliates_href']] });
  assert.equal(b.els[0].innerHTML, 'Programa de divulgadores'); assert.equal(b.els[0].href, '/divulgadores');
  const e = boxI18n({ nav: 'de-DE', links: [['f_affiliates', 'f_affiliates_href']] });
  assert.equal(e.els[0].href, '/affiliates');
  const p = read('web/divulgadores.html');
  assert.match(p, /\/\^\\\/affiliates/, 'the inline head script marks /affiliates as intl');
});

// ------------------------------------------------------------------ DV3: the invite says hello, a bad one says nothing
test('DV3: a valid #i=<token> answers only the first name and the end date; a wrong, expired or revoked token and an ended partner all get the same 401', async () => {
  env();
  try {
    const db = R.makeDb();
    const j = await create(db, ANA);
    assert.match(j.links.program, /^https:\/\/dosetrace\.io\/divulgadores#i=[A-Za-z0-9_-]{40,64}$/, 'the e-mail link points to the program page');
    const tok = tokenOf(j.links.program);
    assert.equal(tok, tokenOf(j.links.invite), 'the same invite token as the sign-up');
    const ok = await R.run(pub, db, { method: 'POST', headers: O, body: { op: 'invite_hello', token: tok } });
    assert.equal(ok.code, 200);
    assert.deepEqual(Object.keys(ok.json).sort(), ['accepted_at', 'expires_at', 'first_name']);
    assert.equal(ok.json.first_name, 'Ana');
    assert.ok(!JSON.stringify(ok.json).includes('exemplo.com') && !JSON.stringify(ok.json).includes('Souza'), 'nothing else about the partner');
    const wrong = await R.run(pub, db, { method: 'POST', headers: O, body: { op: 'invite_hello', token: C.newToken() } });
    const junk = await R.run(pub, db, { method: 'POST', headers: O, body: { op: 'invite_hello', token: 'abc' } });
    const live = db.creator_links.find((l) => l.kind === 'invite');
    live.expires_at = new Date(Date.now() - 1000).toISOString();
    const expired = await R.run(pub, db, { method: 'POST', headers: O, body: { op: 'invite_hello', token: tok } });
    live.expires_at = new Date(Date.now() + 864e5).toISOString(); live.revoked_at = new Date().toISOString();
    const revoked = await R.run(pub, db, { method: 'POST', headers: O, body: { op: 'invite_hello', token: tok } });
    live.revoked_at = null; db.creators[0].status = 'ended';
    const ended = await R.run(pub, db, { method: 'POST', headers: O, body: { op: 'invite_hello', token: tok } });
    for (const r of [wrong, junk, expired, revoked, ended]) { assert.equal(r.code, 401); assert.equal(r.body, JSON.stringify({ error: 'unauthorized' }), 'no reason given'); }
    assert.equal((await R.run(pub, db, { method: 'POST', headers: { origin: 'https://evil.example' }, body: { op: 'invite_hello', token: tok } })).code, 403);
  } finally { envOff(); }
});

test('DV3: the page reads the token after #i=, shows "Olá, <nome>" only on 200 and keeps the public page otherwise (no reason shown)', async () => {
  const P = require('../web/divulgadores.js');
  const tok = C.newToken();
  assert.equal(P.parseInvite('#i=' + tok), tok);
  for (const bad of ['', '#', '#i=', '#i=abc', '#x=' + tok, '#i=' + tok + '<b>']) assert.equal(P.parseInvite(bad), null, bad);
  assert.equal(P.hello('pt', 'Ana', '2026-12-14T14:05:00Z').name, 'Olá, Ana');
  assert.match(P.hello('pt', 'Ana', '2026-12-14T14:05:00Z').sub, /Este convite é para você\. Ele vale até 14\/12\/2026\./);
  assert.equal(P.hello('en', 'Jordan', '2026-12-14T14:05:00Z').name, 'Hi, Jordan');
  assert.match(P.hello('en', 'Jordan', '2026-12-14T14:05:00Z').sub, /This invitation is for you\. It is valid until December 14, 2026\./);
  const seen = [];
  const fake = (status, j) => (url, init) => { seen.push({ url, init }); return Promise.resolve({ status, ok: status === 200, json: () => Promise.resolve(j) }); };
  assert.deepEqual(await P.call(fake(200, { first_name: 'Ana', expires_at: 'x', accepted_at: null }), 'invite_hello', tok), { first_name: 'Ana', expires_at: 'x', accepted_at: null });
  assert.equal(await P.call(fake(401, { error: 'unauthorized' }), 'invite_hello', tok), null, '401: plain public page');
  assert.equal(await P.call(() => Promise.reject(new Error('offline')), 'invite_hello', tok), null);
  const s = read('web/divulgadores.js');
  assert.ok(/\.textContent = /.test(s) && !/innerHTML\s*=\s*[^;]*first_name/.test(s), 'the name goes in as text, never as HTML');
});

// ------------------------------------------------------------------ DV4: the tap records the acceptance once
test('DV4: "Quero ser divulgador DoseTrace" records accepted_at once; the first valid view records opened_at once; next steps lead to the existing sign-up', async () => {
  env();
  try {
    const db = R.makeDb();
    const j = await create(db, ANA);
    const tok = tokenOf(j.links.program);
    const inv = () => db.creator_links.find((l) => l.kind === 'invite' && !l.revoked_at);
    assert.equal(inv().opened_at, undefined);
    await R.run(pub, db, { method: 'POST', headers: O, body: { op: 'invite_hello', token: tok } });
    const opened = inv().opened_at; assert.ok(opened, 'opened_at on the first valid view');
    await new Promise((r) => setTimeout(r, 5));
    await R.run(pub, db, { method: 'POST', headers: O, body: { op: 'invite_hello', token: tok } });
    assert.equal(inv().opened_at, opened, 'opened_at only once');
    await R.run(pub, db, { method: 'POST', headers: O, body: { op: 'invite_hello', token: C.newToken() } });
    const a1 = await R.run(pub, db, { method: 'POST', headers: O, body: { op: 'invite_accept', token: tok } });
    assert.equal(a1.code, 200); assert.ok(a1.json.ok && a1.json.accepted_at);
    await new Promise((r) => setTimeout(r, 5));
    const a2 = await R.run(pub, db, { method: 'POST', headers: O, body: { op: 'invite_accept', token: tok } });
    assert.equal(a2.json.accepted_at, a1.json.accepted_at, 'accepted_at only once');
    assert.equal(inv().accepted_at, a1.json.accepted_at);
    const again = await R.run(pub, db, { method: 'POST', headers: O, body: { op: 'invite_hello', token: tok } });
    assert.equal(again.json.accepted_at, a1.json.accepted_at, 'a later visit knows it was accepted');
    assert.equal((await R.run(pub, db, { method: 'POST', headers: O, body: { op: 'invite_accept', token: C.newToken() } })).code, 401);
    const P = require('../web/divulgadores.js');
    assert.equal(P.signupLink(tok), '/criador/convite#' + tok, 'next steps: the sign-up of today, token after #');
  } finally { envOff(); }
});

test('DV4: an accepted invite puts a line in "Precisa de você" (until the sign-up arrives)', async () => {
  env();
  try {
    const db = R.makeDb();
    const j = await create(db, ANA);
    await R.run(pub, db, { method: 'POST', headers: O, body: { op: 'invite_accept', token: tokenOf(j.links.program) } });
    const list = await R.run(adm, db, { url: '/api/adm-creators', headers: F.bearer('admin') });
    assert.equal(list.code, 200);
    const c = list.json.creators[0];
    assert.ok(c.invite && c.invite.accepted_at, 'the list carries the invite stamps');
    const W = loadInBox('web/adm-creators.js', { DTADM: { lang: () => 'pt' } });
    const items = W.CR_FN.needItems(list.json.creators);
    const line = items.find((x) => x[2] === 'open' && /aceitou o convite/.test(x[0]));
    assert.ok(line, JSON.stringify(items)); assert.match(line[0], /^Ana Souza aceitou o convite em \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}\. O cadastro ainda não chegou\.$/);
    db.creators[0].status = 'submitted';
    const l2 = await R.run(adm, db, { url: '/api/adm-creators', headers: F.bearer('admin') });
    assert.ok(!W.CR_FN.needItems(l2.json.creators).some((x) => /aceitou o convite/.test(x[0])), 'gone once the sign-up arrived');
  } finally { envOff(); }
});

// ------------------------------------------------------------------ DV5: the token never reaches a server URL
test('DV5: the token travels only after # and in a POST body: never in a URL the server sees, a log or the referrer', async () => {
  const P = require('../web/divulgadores.js');
  const tok = C.newToken();
  const seen = [];
  await P.call((url, init) => { seen.push({ url, init }); return Promise.resolve({ status: 200, json: () => Promise.resolve({}) }); }, 'invite_accept', tok);
  assert.equal(seen[0].url, '/api/creator');
  assert.equal(seen[0].init.method, 'POST'); assert.equal(seen[0].init.referrerPolicy, 'no-referrer'); assert.equal(seen[0].init.credentials, 'omit');
  assert.deepEqual(JSON.parse(seen[0].init.body), { op: 'invite_accept', token: tok });
  const page = read('web/divulgadores.html'), js = read('web/divulgadores.js');
  assert.match(page, /<meta name="referrer" content="no-referrer"/);
  assert.ok(!/location\.search|searchParams/.test(js), 'the page never reads ?i=');
  assert.ok(!/fetch\([^)]*\+/.test(js), 'no token concatenated into a fetch URL');
  const v = JSON.parse(read('vercel.json'));
  for (const s of ['/divulgadores', '/affiliates']) {
    const h = v.headers.find((x) => x.source === s);
    assert.ok(h, s + ' headers'); assert.equal(h.headers.find((x) => x.key === 'Referrer-Policy').value, 'no-referrer');
  }
  // track.js counts the visit from the query only: the #i= token never goes in the beacon
  const T = require('../web/track.js');
  const sent = [];
  const win = { document: { referrer: '', querySelectorAll: () => [] }, location: { search: '', hash: '#i=' + tok, pathname: '/divulgadores', hostname: 'dosetrace.io' }, navigator: { userAgent: 'x', maxTouchPoints: 0, sendBeacon: (u, b) => { sent.push(b); return true; } }, localStorage: { getItem: () => null }, sessionStorage: { getItem: () => null, setItem() {} }, URLSearchParams, URL, Blob: function (parts) { this.text = parts.join(''); } };
  T.start(win);
  assert.equal(sent.length, 1); assert.ok(!sent[0].text.includes(tok));
  // the API has no GET route for the invite, and logs nothing
  env();
  try {
    const db = R.makeDb();
    const g = await R.run(pub, db, { url: '/api/creator?op=invite_hello&token=' + tok });
    assert.equal(g.code, 404);
  } finally { envOff(); }
  assert.ok(!/console\.(log|info|warn|error)/.test(read('api/creator.js')), 'nothing logged');
});

// ------------------------------------------------------------------ DV6: register with e-mail, network, @, language
test('DV6: "Cadastrar divulgador" stores e-mail, network, @ and invite language; an invalid e-mail, @, network or language is refused', async () => {
  env();
  try {
    const db = R.makeDb();
    await create(db, Object.assign({}, ANA, { email: '  Ana.Souza@Exemplo.com ', handle: 'ana.rotina' }));
    const c = db.creators[0];
    assert.deepEqual({ e: c.email, n: c.network, h: c.handle, l: c.invite_lang }, { e: 'ana.souza@exemplo.com', n: 'instagram', h: '@ana.rotina', l: 'pt' });
    assert.ok(!JSON.stringify(db.creator_audit).includes('@'), 'no e-mail or @ in the audit');
    for (const [k, v] of [['email', 'ana.souza.exemplo.com'], ['email', 'ana@'], ['email', 'a b@x.com'], ['handle', '@ana rotina'], ['handle', '@' + 'x'.repeat(41)], ['network', 'myspace'], ['invite_lang', 'ja']]) {
      const r = await R.run(adm, db, { method: 'POST', headers: ADMIN, body: Object.assign({ action: 'create' }, ANA, { code: 'OTHER', [k]: v }) });
      assert.equal(r.code, 400, k + '=' + v); assert.equal(r.json.field, k);
    }
    assert.equal(db.creators.length, 1);
    // e-mail optional (the founder may send the link by WhatsApp)
    await create(db, { display_name: 'Bruno Lima', platforms: ['youtube'], invite_lang: 'en' });
    assert.equal(db.creators[1].email, null); assert.equal(db.creators[1].invite_lang, 'en');
    const W = loadInBox('web/adm-creators.js', { DTADM: { lang: () => 'pt' } });
    assert.equal(W.CR_FN.emailError('ana.souza.exemplo.com'), 'Confira o e-mail: falta o @.');
    assert.equal(W.CR_FN.emailError('ana@'), 'Confira o e-mail.');
    assert.equal(W.CR_FN.emailError(''), null); assert.equal(W.CR_FN.emailError('ana.souza@exemplo.com'), null);
  } finally { envOff(); }
});

test('DV6: before the migration (columns missing) today\'s creators tab keeps working; creating still works and says the new fields were not saved', async () => {
  env();
  try {
    const db = R.makeDb();
    const o = { missing: MISSING };
    const j = await create(db, ANA, o);
    assert.equal(j.extra_saved, false); assert.equal(db.creators.length, 1);
    const list = await R.run(adm, db, { url: '/api/adm-creators', headers: F.bearer('admin') }, o);
    assert.equal(list.code, 200, JSON.stringify(list.json));
    assert.deepEqual(list.json.features, { invite_fields: false, invite_stamps: false });
    const one = await R.run(adm, db, { url: '/api/adm-creators?id=' + j.id, headers: F.bearer('admin') }, o);
    assert.equal(one.code, 200); assert.ok(one.json.links.invite.program_url);
    const tok = tokenOf(j.links.program);
    const h = await R.run(pub, db, { method: 'POST', headers: O, body: { op: 'invite_hello', token: tok } }, o);
    assert.equal(h.code, 200); assert.equal(h.json.first_name, 'Ana');
    const a = await R.run(pub, db, { method: 'POST', headers: O, body: { op: 'invite_accept', token: tok } }, o);
    assert.equal(a.code, 503, 'the acceptance cannot be recorded yet, and says so');
    const sent = await R.run(adm, db, { method: 'POST', headers: ADMIN, body: { action: 'invite_sent', id: j.id } }, o);
    assert.equal(sent.code, 409); assert.equal(sent.json.error, 'migration_pending');
    // and with the migration applied the same calls answer the full data
    const l2 = await R.run(adm, db, { url: '/api/adm-creators', headers: F.bearer('admin') });
    assert.deepEqual(l2.json.features, { invite_fields: true, invite_stamps: true });
  } finally { envOff(); }
});

// ------------------------------------------------------------------ DV7: the invite e-mail, path A
test('DV7: the e-mail text in the chosen language (6), signed "Equipe DoseTrace", with the program link; mailto prefilled; "Sim, enviei" records sent_at', async () => {
  const W = loadInBox('web/adm-creators.js', { DTADM: { lang: () => 'pt' } });
  const link = 'https://dosetrace.io/divulgadores#i=' + C.newToken();
  const pt = W.CR_FN.mailFor('pt', { name: 'Ana Souza', network: 'instagram', link, expires_at: '2026-12-14T14:05:00Z' });
  assert.equal(pt.subject, 'Convite para o Programa de divulgadores DoseTrace');
  assert.ok(pt.body.startsWith('Olá, Ana,\n\nQueremos convidar você para o Programa de divulgadores do DoseTrace. Pensamos em você pelo seu trabalho no Instagram.'));
  assert.ok(pt.body.includes('"Quero ser divulgador DoseTrace":\n' + link + '\n\nO convite vale até 14/12/2026.'));
  assert.ok(pt.body.endsWith('Um abraço,\nEquipe DoseTrace'));
  const en = W.CR_FN.mailFor('en', { name: 'Jordan Lee', network: 'youtube', link, expires_at: '2026-12-14T14:05:00Z' });
  assert.equal(en.subject, 'Invitation to the DoseTrace Affiliate program');
  assert.ok(en.body.startsWith('Hi Jordan,') && en.body.includes('Become a DoseTrace affiliate') && en.body.includes('December 14, 2026') && en.body.endsWith('The DoseTrace Team'));
  for (const l of LANGS) {
    const m = W.CR_FN.mailFor(l, { name: 'Ana Souza', network: null, link, expires_at: '2026-12-14T14:05:00Z' });
    assert.ok(m.subject && m.body.includes(link) && /DoseTrace/.test(m.body.split('\n').pop()), l);
    assert.ok(!/Evandro|—|\{|\}/.test(m.subject + m.body), l + ': team signature, no em dash, no placeholder left');
    assert.ok(!/  |\. \n/.test(m.body), l + ': no gap where the network sentence was');
  }
  const mt = W.CR_FN.mailto('ana.souza@exemplo.com', pt);
  assert.ok(mt.startsWith('mailto:ana.souza@exemplo.com?subject='));
  assert.equal(decodeURIComponent(mt.split('&body=')[1]), pt.body);
  assert.equal(decodeURIComponent(mt.split('?subject=')[1].split('&')[0]), pt.subject);
  const src = read('web/adm-creators.js');
  assert.match(src, /a === 'openMail'[\s\S]{0,400}location\.href = /, 'the confirmation opens the mail app');
  assert.match(src, /a === 'sentYes'[\s\S]{0,200}action: 'invite_sent'/, '"Sim, enviei" records the send');
  env();
  try {
    const db = R.makeDb();
    const j = await create(db, ANA);
    const r = await R.run(adm, db, { method: 'POST', headers: ADMIN, body: { action: 'invite_sent', id: j.id } });
    assert.equal(r.code, 200); assert.ok(r.json.sent_at);
    assert.equal(db.creator_links.find((l) => l.kind === 'invite' && !l.revoked_at).sent_at, r.json.sent_at);
    assert.ok(db.creator_audit.some((a) => a.action === 'invite_sent'));
    const stale = await R.run(adm, db, { method: 'POST', headers: Object.assign({}, F.bearer('admin', { totpS: 3600 }), F.ORIGIN), body: { action: 'invite_sent', id: j.id } });
    assert.equal(stale.code, 401, 'step-up like every write');
    const one = await R.run(adm, db, { url: '/api/adm-creators?id=' + j.id, headers: F.bearer('admin') });
    assert.equal(one.json.links.invite.program_url, j.links.program, 'the panel shows the same link again');
    assert.equal(one.json.creator.email, 'ana.souza@exemplo.com');
  } finally { envOff(); }
});

// ------------------------------------------------------------------ DV8: the status line
test('DV8: the status line shows cadastrado, convite enviado, aberto, aceito and código ativo, each with date and time', async () => {
  env();
  try {
    const db = R.makeDb();
    const j = await create(db, ANA);
    const W = loadInBox('web/adm-creators.js', { DTADM: { lang: () => 'pt' } });
    const get = async () => (await R.run(adm, db, { url: '/api/adm-creators?id=' + j.id, headers: F.bearer('admin') })).json.creator;
    let s = W.CR_FN.statusLine(await get());
    assert.deepEqual(s.map((x) => x.k), ['reg', 'sent', 'open', 'acc', 'code']);
    assert.deepEqual(s.map((x) => x.state), ['done', 'next', 'todo', 'todo', 'todo']);
    assert.match(s[0].when, /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);
    assert.equal(s[1].when, 'ainda não');
    await R.run(adm, db, { method: 'POST', headers: ADMIN, body: { action: 'invite_sent', id: j.id } });
    await R.run(pub, db, { method: 'POST', headers: O, body: { op: 'invite_hello', token: tokenOf(j.links.program) } });
    await R.run(pub, db, { method: 'POST', headers: O, body: { op: 'invite_accept', token: tokenOf(j.links.program) } });
    s = W.CR_FN.statusLine(await get());
    assert.deepEqual(s.map((x) => x.state), ['done', 'done', 'done', 'done', 'next']);
    assert.equal(s[4].when, 'ainda não · nasce quando você aprovar o cadastro');
    assert.equal(W.CR_FN.stageOf(await get()), 'acc');
    db.creators[0].status = 'active'; db.creators[0].approved_at = new Date().toISOString();
    s = W.CR_FN.statusLine(await get());
    assert.ok(s.every((x) => x.state === 'done' && /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/.test(x.when)), JSON.stringify(s));
    // a new invite link keeps the history of the earlier one
    await R.run(adm, db, { method: 'POST', headers: ADMIN, body: { action: 'rotate_link', id: j.id, kind: 'invite' } });
    assert.equal(W.CR_FN.statusLine(await get())[3].state, 'done');
  } finally { envOff(); }
});

// ------------------------------------------------------------------ DV9: "divulgador(es)" in every visible text, 6 languages
test('DV9: the panel tab, the sign-up pages and the copy messages say divulgador / affiliate in the 6 languages (same keys, no em dash in the new keys)', () => {
  const TC = loadInBox('web/adm-creators.js').CR_TC;
  const T = loadInBox('web/criador/i18n.js').CR_T;
  const OLD = { pt: /criador/i, en: /creator/i, es: /creador/i, fr: /créat(eur|rice)/i, de: /creator|ersteller/i, it: /creator|creatore|creatrice/i };
  const NEW = { pt: /divulgador/i, en: /affiliate/i, es: /afiliad/i, fr: /affili/i, de: /affiliate|partner/i, it: /affiliat/i };
  const en = Object.keys(TC.en).sort();
  for (const l of LANGS) {
    assert.deepEqual(Object.keys(TC[l]).sort(), en, l + ' parity');
    for (const [k, v] of Object.entries(TC[l])) assert.ok(!OLD[l].test(v), l + ' ' + k + ': ' + v);
    for (const [k, v] of Object.entries(T[l])) assert.ok(!OLD[l].test(v), 'sign-up ' + l + ' ' + k + ': ' + v);
    for (const k of ['new_btn', 'm_new', 'back', 'k_rev']) assert.match(TC[l][k], NEW[l], l + ' ' + k);
    assert.match(T[l].brand, NEW[l]);
  }
  assert.equal(TC.pt.new_btn, '+ Cadastrar divulgador'); assert.equal(TC.pt.m_new, 'Cadastrar divulgador'); assert.equal(TC.pt.create, 'Cadastrar');
  assert.equal(TC.pt.send_btn, 'Enviar convite por e-mail'); assert.equal(TC.pt.yes_sent, 'Sim, enviei');
  const W = loadInBox('web/adm-creators.js');
  for (const l of Object.keys(W.CR_MSG)) assert.ok(!OLD[l].test(W.CR_MSG[l]) && NEW[l].test(W.CR_MSG[l]), 'copy message ' + l);
  const NEWKEYS = ['f_email', 'f_net', 'f_handle', 'f_lang', 'st_h', 'inv_h', 'send_btn', 'm_send', 'm_back', 'need_acc', 'yes_sent', 'not_yet', 'open_mail'];
  for (const l of LANGS) for (const k of NEWKEYS) assert.ok(TC[l][k] && !/—/.test(TC[l][k]), l + ' ' + k);
  const src = read('web/adm-creators.js');
  assert.ok(!/EvoxBiolabs/i.test(src));
});

// ------------------------------------------------------------------ the migration (not applied)
test('DV migration: APPLIED header (20261130080242); creators gets email, handle, network, invite_lang; the invite links get sent_at, opened_at, accepted_at; no grant to anon or authenticated', () => {
  const sql = read('supabase/migrations/20261201000000_divulgadores.sql');
  assert.match(sql.split('\n').slice(0, 3).join('\n'), /STATUS: APPLIED 2026-11-30 \(schema_migrations 20261130080242/);
  assert.ok(!/NOT APPLIED/.test(sql));
  for (const c of ['email', 'handle', 'network', 'invite_lang']) assert.match(sql, new RegExp('add column if not exists ' + c + ' text'), c);
  for (const c of ['sent_at', 'opened_at', 'accepted_at']) assert.match(sql, new RegExp('add column if not exists ' + c + ' timestamptz'), c);
  assert.match(sql, /alter table public\.creator_links/);
  assert.ok(!/grant[^;]*\b(anon|authenticated)\b/i.test(sql), 'nothing granted to anon/authenticated');
  assert.ok(!/create (or replace )?function/i.test(sql) || /revoke all on function[\s\S]*from public, anon, authenticated/.test(sql), 'any function is service_role only');
  assert.match(sql, /begin;[\s\S]*commit;/);
  assert.match(sql, /Rollback/);
});

test('DV9 panel tab: the creators tab is named for affiliates in the 6 languages', () => {
  const h = require('fs').readFileSync(require('path').join(__dirname, '..', 'web', 'adm.html'), 'utf8');
  for (const v of ['Affiliates', 'Afiliados', 'Divulgadores', 'Affiliés', 'Affiliati']) assert.ok(h.includes('tab_creators:"' + v + '"'), v);
  assert.ok(!/tab_creators:"(Creators|Creadores|Criadores|Créateurs|Creator)"/.test(h));
});

// ------------------------------------------------------------------ DV9 languages: the page in es, fr, de, it (founder 2026-11-30)
const PAGE_LANGS = ['pt', 'en', 'es', 'fr', 'de', 'it'];
const strip = (x) => x.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
// Every translated piece of the page: consecutive siblings data-l="pt", "en", "es", "fr", "de", "it", same tag and class.
function pageGroups(h) {
  const body = h.slice(h.indexOf('<body>'));
  const re = /<(\w+)([^>]*?)\sdata-l="(\w+)"([^>]*)>([\s\S]*?)<\/\1>/g;
  const all = []; let m;
  while ((m = re.exec(body))) all.push({ tag: m[1], attrs: (m[2] + m[4]).trim(), lang: m[3], text: strip(m[5]), raw: m[5] });
  const groups = [];
  for (let i = 0; i < all.length; i += PAGE_LANGS.length) groups.push(all.slice(i, i + PAGE_LANGS.length));
  return { all, groups };
}
test('DV9 languages: every visible piece of the partner page exists in pt, en, es, fr, de and it, in that order, same element, same numbers', () => {
  const h = read('web/divulgadores.html');
  const { all, groups } = pageGroups(h);
  assert.ok(all.length >= 6 * 60, 'the whole page is translated: ' + all.length);
  assert.equal(all.length % PAGE_LANGS.length, 0, 'every piece has its 6 languages');
  const nums = (x) => (x.replace(/(\d)[.,](\d)/g, '$1$2').match(/\d+/g) || []).sort().join(' ');
  groups.forEach((g, i) => {
    assert.deepEqual(g.map((x) => x.lang), PAGE_LANGS, 'group ' + i + ' (' + g[0].text.slice(0, 40) + ')');
    for (const x of g) {
      assert.equal(x.tag + ' ' + x.attrs, g[0].tag + ' ' + g[0].attrs, 'same element ' + i + ' ' + x.lang);
      assert.ok(x.text.length > 0, 'not empty ' + i + ' ' + x.lang);
      assert.ok(!/data-l=/.test(x.raw), 'no nested language pieces ' + i);
      assert.equal(nums(x.text), nums(g[0].text), 'same numbers as pt in group ' + i + ' ' + x.lang + ': ' + x.text);
    }
    // a sentence left in English is a miss (short words like "Questions" or "Contact" can be the same in French)
    for (const l of ['es', 'fr', 'de', 'it']) assert.ok(!(g[1].text.length > 12 && g[PAGE_LANGS.indexOf(l)].text === g[1].text), 'translated, not English, group ' + i + ' ' + l + ': ' + g[1].text);
  });
  // the language switcher shows each language's pieces; any other language falls back to English
  for (const l of ['es', 'fr', 'de', 'it']) assert.ok(h.includes('html[lang^="' + l + '"] [data-l="' + l + '"]'), l + ' css');
  // names and buttons the founder chose
  const count = (re) => (h.match(re) || []).length;
  const btnPt = count(/>Quero ser divulgador DoseTrace</g);
  assert.ok(btnPt >= 3);
  for (const b of ['Quiero ser afiliado de DoseTrace', 'Devenir affilié DoseTrace', 'DoseTrace-Affiliate werden', 'Diventa affiliato DoseTrace']) assert.equal(count(new RegExp('>' + b + '<', 'g')), btnPt, b);
  for (const n of ['Programa de afiliados', 'Programme d’affiliation', 'Affiliate-Programm', 'Programma di affiliazione']) assert.ok(h.includes('>' + n + '<'), n);
  assert.ok(!/Partnerprogramm/.test(h), 'German: Affiliate-Programm');
  assert.ok(!/Partnerprogramm/.test(read('web/adm-creators.js')), 'the German invite e-mail and panel text say Affiliate-Programm too');
  // the hidden buyer bonus stays hidden; no creator wording; no em dash; no EvoxBiolabs
  assert.ok(!/também ganha|1 mês extra|gets something too|1 extra month|mes extra|mois (supplémentaire|offert)|Extra-?monat|zusätzlichen Monat|mese (extra|in più)/i.test(h), 'no bonus in any language');
  assert.ok(!/creador|créat(eur|rice)|Ersteller|\bCreator\b|creatore|creatrice/i.test(strip(h.slice(h.indexOf('<body>')))), 'affiliate, never creator');
  assert.ok(!/—/.test(h) && !/EvoxBiolabs/i.test(h));
});

test('DV9 languages: the page script speaks the 6 languages (hello card, thanks, copied, chart labels) with the same keys as pt and en', () => {
  const P = require('../web/divulgadores.js');
  const keys = Object.keys(P.TXT.pt).sort();
  assert.deepEqual(Object.keys(P.TXT.en).sort(), keys);
  for (const l of PAGE_LANGS) {
    assert.deepEqual(Object.keys(P.TXT[l]).sort(), keys, l + ' parity with pt/en');
    for (const [k, v] of Object.entries(P.TXT[l])) assert.ok(typeof v === 'string' && v.length && !/—/.test(v), l + ' ' + k);
    const hh = P.hello(l, 'Ana', '2026-12-14T14:05:00Z');
    assert.ok(hh.name.includes('Ana') && /2026/.test(hh.sub) && /14/.test(hh.sub), l + ' hello ' + JSON.stringify(hh));
    const ty = P.thanks(l, 'Ana', '2026-11-30T22:22:00Z', '2026-12-14T14:05:00Z');
    assert.ok(ty.h1.includes('Ana') && /2026/.test(ty.when) && /2026/.test(ty.fine), l + ' thanks ' + JSON.stringify(ty));
    assert.equal(P.hello(l, 'Ana', null).sub.includes('{'), false, l + ' no placeholder left');
  }
  // pt and en stay as approved
  assert.equal(P.hello('pt', 'Ana', '2026-12-14T14:05:00Z').sub, 'Este convite é para você. Ele vale até 14/12/2026.');
  assert.equal(P.hello('es', 'Ana', null).name, 'Hola, Ana');
  assert.equal(P.hello('de', 'Ana', null).name, 'Hallo, Ana');
  assert.equal(P.hello('fr', 'Ana', null).name, 'Bonjour, Ana');
  assert.equal(P.hello('it', 'Ana', null).name, 'Ciao, Ana');
  assert.deepEqual(PAGE_LANGS.map((l) => P.langOf(l === 'pt' ? 'pt-BR' : l)), PAGE_LANGS);
  assert.equal(P.langOf('ja'), 'en', 'any other language: English');
});

// ------------------------------------------------------------------ DV4 Resumo: accepted invites in the summary's "Precisa de você"
const ADMH = read('web/adm.html');
const ADM_PURE = (() => {
  const m = ADMH.match(/\/\/ \[resumo-pure-start\]([\s\S]*?)\/\/ \[resumo-pure-end\]/);
  return (0, eval)('(function(){' + m[1] + '\nreturn {acceptedPartners:typeof acceptedPartners==="function"?acceptedPartners:null,accWhen:typeof accWhen==="function"?accWhen:null};})()');
})();
test('DV4 Resumo: an accepted invite whose sign-up has not arrived is a line in the summary\'s "Precisa de você" (data from /api/adm-creators)', async () => {
  assert.ok(ADM_PURE.acceptedPartners && ADM_PURE.accWhen, 'acceptedPartners and accWhen in the pure block');
  env();
  try {
    const db = R.makeDb();
    const j = await create(db, ANA);
    await create(db, Object.assign({}, ANA, { display_name: 'Bruno Lima', email: 'bruno.lima@exemplo.com', handle: '@bruno.lima' }));
    const list0 = await R.run(adm, db, { url: '/api/adm-creators', headers: F.bearer('admin') });
    assert.deepEqual(ADM_PURE.acceptedPartners(list0.json.creators), [], 'nobody accepted yet');
    await R.run(pub, db, { method: 'POST', headers: O, body: { op: 'invite_accept', token: tokenOf(j.links.program) } });
    const list = await R.run(adm, db, { url: '/api/adm-creators', headers: F.bearer('admin') });
    const acc = ADM_PURE.acceptedPartners(list.json.creators);
    assert.equal(acc.length, 1); assert.equal(acc[0].name, 'Ana Souza'); assert.equal(acc[0].id, list.json.creators.find((c) => c.name === 'Ana Souza').id);
    assert.ok(acc[0].accepted_at);
    assert.match(ADM_PURE.accWhen(acc[0].accepted_at, 'pt'), /^\d{2}\/\d{2} \d{2}:\d{2}$/);
    db.creators.find((c) => c.display_name === 'Ana Souza').status = 'submitted';
    const l2 = await R.run(adm, db, { url: '/api/adm-creators', headers: F.bearer('admin') });
    assert.deepEqual(ADM_PURE.acceptedPartners(l2.json.creators), [], 'gone once the sign-up arrived');
    assert.deepEqual(ADM_PURE.acceptedPartners(null), []);
  } finally { envOff(); }
  // the text, 6 languages
  const T = (0, eval)('(' + ADMH.match(/<script>\n([\s\S]*?)<\/script>/)[1].match(/var T=(\{[\s\S]*?\n  \});/)[1] + ')');
  for (const l of LANGS) for (const k of ['ny_acc', 'ny_acc_sub', 'ny_see']) { assert.ok(T[l][k] && !/—/.test(T[l][k]), l + ' ' + k); if (k === 'ny_acc') assert.ok(T[l][k].includes('{n}') && T[l][k].includes('{d}'), l); }
  assert.equal(T.pt.ny_acc, '{n} aceitou o convite em {d} · cadastro ainda não chegou');
});
test('DV4 Resumo: desktop and phone show the lines, the count badge includes them, a tap opens the partner in the Divulgadores tab; the summary API is untouched', () => {
  const sec = ADMH.match(/function secPrecisa\(\)\{[\s\S]*?\n  \}/)[0];
  assert.match(sec, /acceptedPartners\(CRN\)/); assert.match(sec, /list\.length\+acc\.length/);
  const mob = ADMH.match(/function mobResumo\(\)\{[\s\S]*?\n  \}\n/)[0];
  assert.match(mob, /acceptedPartners\(CRN\)/); assert.match(mob, /ny\.length\+acc\.length/);
  assert.match(ADMH, /function nyAccRow\(x\)\{return '<li onclick="nyCreator\(\\''\+esc\(x\.id\)\+'\\'\)">/);
  assert.match(ADMH, /function loadCreatorsNeed\(\)\{AUTH\.api\('GET',null,'\/api\/adm-creators'\)/);
  assert.match(ADMH, /loadSite\(\);\n\s*loadCreatorsNeed\(\);/, 'loaded once after the main load, like the website numbers');
  const go = ADMH.match(/window\.nyCreator=function\(id\)\{[^\n]*/)[0];
  assert.match(go, /MOB\.tab='criadores'/); assert.match(go, /TAB='creators'/); assert.match(go, /window\.CRTab\.select\(id\)/);
  const W = loadInBox('web/adm-creators.js', { DTADM: { lang: () => 'pt' } });
  W.CRTab._state.det = { creator: { id: 'old' } };
  W.CRTab.select('c-123');
  assert.equal(W.CRTab._state.sel, 'c-123'); assert.equal(W.CRTab._state.det, null, 'the partner screen loads fresh');
  assert.ok(!/adm-creators|creator_links/.test(read('api/adm.js')), 'no new Supabase call in the summary');
});
