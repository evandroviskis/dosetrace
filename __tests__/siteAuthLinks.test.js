// docs/specs/auth-links.md AL-2..AL-8: the site pages /auth/reset and /auth/confirm (design docs/specs/desenhos/auth-links.html,
// approved by the founder). The shared script web/auth/auth.js runs in node:vm against a small fake DOM built from the page's
// own HTML (ids, data-t, data-screen, hidden), with a fake fetch that records every call. Nothing here touches the network.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const WEB = path.join(ROOT, 'web');
const read = (p) => fs.readFileSync(path.join(WEB, p), 'utf8');
const JS_FILE = path.join('auth', 'auth.js');
const SUPA = 'https://mqfvnqfusqyhqhowfweh.supabase.co';
// The founder's own account address must never appear in these pages (built from parts so it is not written here either).
const FOUNDER_ADDR = new RegExp(['hello', 'dosetrace\\.io'].join('@'));

// ---------- fake DOM built from the page HTML ----------
function parseTags(html) {
  const out = [];
  const tagRe = /<([a-zA-Z][\w-]*)(\s[^>]*)?>/g;
  let m;
  while ((m = tagRe.exec(html))) {
    const attrs = {};
    const attrRe = /([\w-]+)(?:\s*=\s*"([^"]*)")?/g;
    let a;
    const s = m[2] || '';
    while ((a = attrRe.exec(s))) attrs[a[1]] = a[2] === undefined ? '' : a[2];
    out.push({ tag: m[1].toLowerCase(), attrs });
  }
  return out;
}

function makeEl(tag, attrs) {
  const listeners = {};
  const el = {
    tagName: tag.toUpperCase(),
    attrs: { ...attrs },
    textContent: '',
    value: attrs.value || '',
    type: attrs.type || '',
    id: attrs.id || '',
    hidden: 'hidden' in attrs,
    disabled: 'disabled' in attrs,
    focused: 0,
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'type') this.type = String(v); },
    removeAttribute(k) { delete this.attrs[k]; },
    hasAttribute(k) { return k in this.attrs; },
    addEventListener(t, fn) { (listeners[t] = listeners[t] || []).push(fn); },
    focus() { this.focused++; },
    _fire(t) {
      const ev = { type: t, target: el, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
      return Promise.all((listeners[t] || []).map((fn) => fn.call(el, ev)));
    },
  };
  return el;
}

function makeDom(html) {
  const tags = parseTags(html);
  const bodyTag = tags.find((t) => t.tag === 'body');
  const els = tags
    .filter((t) => t.attrs.id || Object.keys(t.attrs).some((k) => k.startsWith('data-')))
    .filter((t) => t.tag !== 'body' && t.tag !== 'html')
    .map((t) => makeEl(t.tag, t.attrs));
  const byId = new Map(els.filter((e) => e.id).map((e) => [e.id, e]));
  const doc = {
    title: '',
    body: makeEl('body', bodyTag.attrs),
    documentElement: makeEl('html', {}),
    getElementById: (id) => byId.get(id) || null,
    querySelectorAll(sel) {
      const m = /^\[([\w-]+)\]$/.exec(sel);
      if (!m) throw new Error('fake DOM: unsupported selector ' + sel);
      return els.filter((e) => m[1] in e.attrs);
    },
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
  };
  return { doc, els, byId };
}

// ---------- loader ----------
function load(page, url, opts = {}) {
  const html = read(path.join('auth', page));
  const { doc, els } = makeDom(html);
  const u = new URL(url, 'https://dosetrace.io');
  const calls = [];
  const replaced = [];
  const timers = [];
  const routes = opts.routes || {};
  const sandbox = {
    document: doc,
    navigator: {
      language: opts.lang || 'pt-BR',
      languages: [opts.lang || 'pt-BR'],
      userAgent: opts.ua || 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148 Safari/604.1',
      maxTouchPoints: 5,
    },
    location: { href: u.href, pathname: u.pathname, search: u.search, hash: u.hash },
    history: { replaceState: (s, t, p) => { replaced.push({ p, callsBefore: calls.length }); } },
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearTimeout: () => {},
    console,
    fetch: (reqUrl, init = {}) => {
      const p = new URL(reqUrl);
      const key = (init.method || 'GET') + ' ' + p.pathname;
      calls.push({
        url: reqUrl,
        key,
        method: init.method || 'GET',
        headers: init.headers || {},
        body: init.body ? JSON.parse(init.body) : undefined,
      });
      let r = routes[key];
      if (typeof r === 'function') r = r(calls[calls.length - 1]);
      if (r === undefined) return Promise.reject(new Error('unexpected fetch ' + key));
      if (r === 'offline') return Promise.reject(new TypeError('Failed to fetch'));
      return Promise.resolve({
        ok: r.status >= 200 && r.status < 300,
        status: r.status,
        text: async () => (r.body === undefined ? '' : JSON.stringify(r.body)),
      });
    },
  };
  for (const k of ['localStorage', 'sessionStorage', 'indexedDB']) {
    Object.defineProperty(sandbox, k, { get() { throw new Error(k + ' must not be used'); } });
  }
  Object.defineProperty(doc, 'cookie', { get() { throw new Error('cookie read'); }, set() { throw new Error('cookie write'); } });
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(WEB, JS_FILE), 'utf8'), sandbox, { filename: JS_FILE });

  const el = (id) => {
    const e = doc.getElementById(id);
    assert.ok(e, 'missing #' + id + ' in ' + page);
    return e;
  };
  const flush = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
  return {
    doc, els, calls, replaced, timers, sandbox, el,
    S: sandbox.DTAuth && sandbox.DTAuth.STR,
    screen() {
      const shown = els.filter((e) => 'data-screen' in e.attrs && !e.hidden).map((e) => e.id);
      assert.equal(shown.length, 1, 'exactly one screen visible, got ' + JSON.stringify(shown));
      return shown[0];
    },
    async click(id) { await el(id)._fire('click'); await flush(); },
    async submit(id) { await el(id)._fire('submit'); await flush(); },
    async type(id, v) { el(id).value = v; await el(id)._fire('input'); },
  };
}

const VERIFY_OK = { status: 200, body: { access_token: 'AT-123', token_type: 'bearer', user: { email: 'teste@exemplo.com' } } };
const RESET_URL = '/auth/reset?token_hash=th_abc&type=recovery';

// ---------- AL-2 ----------
test('AL-2: opening /auth/reset with token_hash makes no network call; only the Continuar tap calls verify', async () => {
  const p = load('reset.html', RESET_URL, { routes: { 'POST /auth/v1/verify': VERIFY_OK } });
  await new Promise((r) => setImmediate(r));
  assert.equal(p.calls.length, 0, 'no fetch on load');
  assert.equal(p.screen(), 'r1');
  assert.equal(p.el('r1-title').textContent, 'Redefinir senha');
  assert.equal(p.el('r1-go').textContent, 'Continuar');
  await p.click('r1-go');
  assert.equal(p.calls.length, 1);
  const c = p.calls[0];
  assert.equal(c.url, SUPA + '/auth/v1/verify');
  assert.equal(c.method, 'POST');
  assert.deepEqual(c.body, { type: 'recovery', token_hash: 'th_abc' });
  assert.ok(c.headers.apikey && c.headers.apikey.length > 40, 'apikey header');
  assert.equal(c.headers['Content-Type'], 'application/json');
  assert.equal(p.screen(), 'r2');
});

test('AL-2: opening /auth/confirm makes no network call either', async () => {
  const p = load('confirm.html', '/auth/confirm?token_hash=th_c&type=email');
  await new Promise((r) => setImmediate(r));
  assert.equal(p.calls.length, 0);
  assert.equal(p.screen(), 'c1');
});

// ---------- AL-3 ----------
test('AL-3: reset runs verify -> PUT user with the bearer -> Senha atualizada -> logout; token leaves the address bar first', async () => {
  const p = load('reset.html', RESET_URL, {
    routes: {
      'POST /auth/v1/verify': VERIFY_OK,
      'PUT /auth/v1/user': { status: 200, body: { id: 'u1' } },
      'POST /auth/v1/logout': { status: 204 },
    },
  });
  assert.equal(p.replaced.length, 1, 'replaceState on load');
  assert.equal(p.replaced[0].p, '/auth/reset');
  assert.equal(p.replaced[0].callsBefore, 0, 'before any call');
  await p.click('r1-go');
  assert.equal(p.el('r2-user').value, 'teste@exemplo.com', 'username for the password manager');
  await p.type('r2-p1', 'nova-senha-1');
  await p.type('r2-p2', 'nova-senha-1');
  assert.equal(p.el('r2-rule-len').getAttribute('data-ok'), '1');
  assert.equal(p.el('r2-rule-match').getAttribute('data-ok'), '1');
  await p.submit('r2-form');
  assert.deepEqual(p.calls.map((c) => c.key), ['POST /auth/v1/verify', 'PUT /auth/v1/user', 'POST /auth/v1/logout']);
  const put = p.calls[1];
  assert.equal(put.headers.Authorization, 'Bearer AT-123');
  assert.deepEqual(put.body, { password: 'nova-senha-1' });
  assert.equal(p.calls[2].headers.Authorization, 'Bearer AT-123');
  assert.equal(p.screen(), 'r3');
  assert.equal(p.el('r3-title').textContent, 'Senha atualizada');
  assert.equal(p.el('r2-p1').value, '', 'password cleared from the form');
  const open = p.el('r3-open');
  assert.equal(open.hidden, false, 'Abrir o DoseTrace on a phone');
  assert.match(open.getAttribute('href'), /^dosetrace:\/\//);
});

test('AL-3: the "Abrir o DoseTrace" button is hidden on a computer; the store links stay', () => {
  const p = load('reset.html', RESET_URL, { ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0' });
  p.sandbox.navigator.maxTouchPoints = 0;
  assert.equal(p.el('r3-open').hidden, true);
  const html = read('auth/reset.html');
  assert.match(html, /https:\/\/apps\.apple\.com\/app\/id6761788157/);
  assert.match(html, /https:\/\/play\.google\.com\/store\/apps\/details\?id=io\.outcom\.dosetrace/);
});

test('AL-3: no localStorage, sessionStorage, cookies, innerHTML, external scripts or fonts; robots noindex', () => {
  const js = read(JS_FILE);
  for (const f of ['auth/reset.html', 'auth/confirm.html', JS_FILE, 'auth/auth.css']) {
    const s = read(f);
    assert.doesNotMatch(s, /localStorage|sessionStorage|document\.cookie|indexedDB/, f);
    assert.doesNotMatch(s, /fonts\.googleapis|fonts\.gstatic|@import/, f);
  }
  assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|eval\(|new Function/);
  for (const f of ['auth/reset.html', 'auth/confirm.html']) {
    const html = read(f);
    assert.match(html, /<meta name="robots" content="noindex[^"]*">/, f);
    const srcs = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(srcs, ['/auth/auth.js'], f + ' scripts');
    for (const m of html.matchAll(/<link\b[^>]*\bhref="([^"]+)"/g)) assert.match(m[1], /^\//, f + ' link ' + m[1]);
    assert.doesNotMatch(html, FOUNDER_ADDR);
  }
  assert.doesNotMatch(js, FOUNDER_ADDR);
  assert.doesNotMatch(js, /service_role/);
});

test('AL-3: the embedded key is the public anon key of the DoseTrace project', () => {
  const js = read(JS_FILE);
  const m = js.match(/eyJ[\w-]+\.(eyJ[\w-]+)\.[\w-]+/);
  assert.ok(m, 'anon key present');
  const payload = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8'));
  assert.equal(payload.role, 'anon');
  assert.equal(payload.ref, 'mqfvnqfusqyhqhowfweh');
  assert.equal((js.match(/eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+/g) || []).length, 1, 'only one key');
});

// ---------- AL-4 ----------
test('AL-4: mismatched or short passwords make no call and say why', async () => {
  const p = load('reset.html', RESET_URL, { routes: { 'POST /auth/v1/verify': VERIFY_OK } });
  await p.click('r1-go');
  await p.type('r2-p1', 'abcdef1');
  await p.type('r2-p2', 'abcdef2');
  assert.equal(p.el('r2-rule-match').getAttribute('data-ok'), '0');
  await p.submit('r2-form');
  assert.equal(p.calls.length, 1, 'only verify');
  assert.equal(p.el('r2-err').hidden, false);
  assert.equal(p.el('r2-err').textContent, 'As senhas não coincidem.');
  await p.type('r2-p1', 'abc');
  await p.type('r2-p2', 'abc');
  assert.equal(p.el('r2-rule-len').getAttribute('data-ok'), '0');
  await p.submit('r2-form');
  assert.equal(p.calls.length, 1);
  assert.equal(p.el('r2-err').textContent, 'A senha deve ter pelo menos 6 caracteres.');
  assert.equal(p.screen(), 'r2');
});

test('AL-4: a password refused by the server is shown in clear words, and the form stays', async () => {
  let n = 0;
  const p = load('reset.html', RESET_URL, {
    routes: {
      'POST /auth/v1/verify': VERIFY_OK,
      'PUT /auth/v1/user': () => {
        n++;
        if (n === 1) return { status: 422, body: { code: 422, error_code: 'weak_password', msg: 'Password is known to be weak and easy to guess, please choose a different one.', weak_password: { reasons: ['pwned'] } } };
        if (n === 2) return { status: 422, body: { code: 422, error_code: 'same_password', msg: 'New password should be different from the old password.' } };
        return { status: 422, body: { code: 422, error_code: 'weak_password', msg: 'Password should be at least 8 characters.', weak_password: { reasons: ['length'] } } };
      },
    },
  });
  await p.click('r1-go');
  await p.type('r2-p1', 'senha123');
  await p.type('r2-p2', 'senha123');
  await p.submit('r2-form');
  assert.equal(p.el('r2-err').textContent, 'Escolha uma senha mais forte: mais longa, com letras e números.');
  await p.submit('r2-form');
  assert.equal(p.el('r2-err').textContent, 'A nova senha precisa ser diferente da anterior.');
  await p.submit('r2-form');
  assert.equal(p.el('r2-err').textContent, 'A senha deve ter pelo menos 6 caracteres.');
  assert.equal(p.screen(), 'r2');
  assert.ok(!p.calls.some((c) => c.key === 'POST /auth/v1/logout'), 'no logout while the form is still open');
});

test('AL-4: no internet says so and the same button tries again', async () => {
  let n = 0;
  const p = load('reset.html', RESET_URL, { routes: { 'POST /auth/v1/verify': () => (++n === 1 ? 'offline' : VERIFY_OK) } });
  await p.click('r1-go');
  assert.equal(p.screen(), 'r1');
  assert.equal(p.el('r1-err').hidden, false);
  assert.equal(p.el('r1-err').textContent, 'Problema de conexão. Verifique sua internet e tente novamente.');
  assert.equal(p.el('r1-go').disabled, false, 'can try again');
  await p.click('r1-go');
  assert.equal(p.screen(), 'r2');
  assert.equal(p.el('r1-err').hidden, true);
});

test('AL-4: an expired or used link shows r4; Enviar novo link calls recover; r5 says the honest sentence; Usar outro e-mail goes back', async () => {
  const p = load('reset.html', RESET_URL, {
    routes: {
      'POST /auth/v1/verify': { status: 403, body: { code: 403, error_code: 'otp_expired', msg: 'Email link is invalid or has expired' } },
      'POST /auth/v1/recover': { status: 200, body: {} },
    },
  });
  await p.click('r1-go');
  assert.equal(p.screen(), 'r4');
  assert.equal(p.el('r4-title').textContent, 'Link expirado');
  assert.equal(p.el('r4-body').textContent, 'Este link expirou ou já foi usado. Digite seu e-mail para receber um novo.');
  assert.equal(p.el('r4-send').textContent, 'Enviar novo link');
  await p.type('r4-email', 'nao-e-email');
  await p.submit('r4-form');
  assert.equal(p.calls.length, 1, 'invalid email: no call');
  assert.equal(p.el('r4-err').textContent, 'Digite um e-mail válido.');
  await p.type('r4-email', '  ana@exemplo.com ');
  await p.submit('r4-form');
  const rec = p.calls[1];
  assert.equal(rec.url, SUPA + '/auth/v1/recover');
  assert.equal(rec.method, 'POST');
  assert.deepEqual(rec.body, { email: 'ana@exemplo.com' });
  assert.ok(rec.headers.apikey);
  assert.equal(rec.headers.Authorization, undefined);
  assert.equal(p.screen(), 'r5');
  assert.equal(p.el('r5-title').textContent, 'Verifique seu e-mail');
  assert.equal(p.el('r5-msg').textContent, 'Se houver uma conta com ana@exemplo.com, enviamos um novo link.');
  await p.click('r5-other');
  assert.equal(p.screen(), 'r4');
  assert.equal(p.el('r4-email').value, '');
});

test('AL-4: a session refused at save time (expired) also leads to r4', async () => {
  const p = load('reset.html', RESET_URL, {
    routes: { 'POST /auth/v1/verify': VERIFY_OK, 'PUT /auth/v1/user': { status: 401, body: { code: 401, error_code: 'bad_jwt', msg: 'invalid JWT' } } },
  });
  await p.click('r1-go');
  await p.type('r2-p1', 'nova-senha-1');
  await p.type('r2-p2', 'nova-senha-1');
  await p.submit('r2-form');
  assert.equal(p.screen(), 'r4');
});

test('AL-4: /auth/reset with no token at all offers a new link (r4) without any call', () => {
  const p = load('reset.html', '/auth/reset');
  assert.equal(p.screen(), 'r4');
  assert.equal(p.calls.length, 0);
});

// ---------- AL-5 ----------
for (const type of ['email', 'signup']) {
  test('AL-5: confirm with type=' + type + ' -> verify -> E-mail confirmado -> logout', async () => {
    const p = load('confirm.html', '/auth/confirm?token_hash=th_' + type + '&type=' + type, {
      routes: { 'POST /auth/v1/verify': VERIFY_OK, 'POST /auth/v1/logout': { status: 204 } },
    });
    assert.equal(p.replaced[0].p, '/auth/confirm');
    assert.equal(p.el('c1-title').textContent, 'Confirme seu e-mail');
    assert.equal(p.el('c1-go').textContent, 'Confirmar e-mail');
    await p.click('c1-go');
    assert.deepEqual(p.calls.map((c) => c.key), ['POST /auth/v1/verify', 'POST /auth/v1/logout']);
    assert.deepEqual(p.calls[0].body, { type, token_hash: 'th_' + type });
    assert.equal(p.calls[1].headers.Authorization, 'Bearer AT-123');
    assert.equal(p.screen(), 'c2');
    assert.equal(p.el('c2-title').textContent, 'E-mail confirmado');
    assert.equal(p.el('c2-body').textContent, 'Seu e-mail foi confirmado. Abra o DoseTrace e entre.');
  });
}

// AL-10 (Website session, spec painel-site.md CC-6, checklist signed by the founder 2026-12-06): an account created on
// the website (user_metadata.signup_source === 'web', set only by the website sign-up) ends the confirmation with
// "Entrar no painel" to /app; an account made in the app keeps today's page.
const PANEL = { pt: 'Entrar no painel', en: 'Open the dashboard', es: 'Entrar al panel', fr: 'Ouvrir le tableau de bord', de: 'Zum Dashboard', it: 'Apri la dashboard' };
const verifyWith = (meta) => ({ status: 200, body: { access_token: 'AT-123', token_type: 'bearer', user: { email: 'teste@exemplo.com', user_metadata: meta } } });

test('AL-10: a website sign-up gets "Entrar no painel" to /app after the confirmation; the app buttons stay', async () => {
  const p = load('confirm.html', '/auth/confirm?token_hash=th_w&type=signup', {
    routes: { 'POST /auth/v1/verify': verifyWith({ signup_source: 'web' }), 'POST /auth/v1/logout': { status: 204 } },
  });
  assert.equal(p.el('c2-panel').hidden, true, 'hidden before the confirmation');
  await p.click('c1-go');
  assert.equal(p.screen(), 'c2');
  const b = p.el('c2-panel');
  assert.equal(b.hidden, false);
  assert.equal(b.textContent, 'Entrar no painel');
  assert.equal(b.attrs.href, '/app');
  assert.equal(p.el('c2-open').getAttribute('class'), 'btn sec2', 'the app button becomes the outlined one');
  assert.deepEqual(p.calls.map((c) => c.key), ['POST /auth/v1/verify', 'POST /auth/v1/logout']);
  const html = read('auth/confirm.html');
  const c2 = html.match(/<section id="c2"[\s\S]*?<\/section>/)[0];
  assert.ok(c2.indexOf('id="c2-panel"') < c2.indexOf('id="c2-open"') && c2.includes('class="stores"'), 'panel button first, then the app button and the stores');
  assert.doesNotMatch(c2.match(/<a[^>]*id="c2-panel"[^>]*>/)[0], /target=|data-phone|data-desktop/, 'same tab, phone and computer');
});

for (const meta of [undefined, {}, { signup_source: 'app' }, { signup_source: 'WEB' }]) {
  test('AL-10: an account not made on the website keeps today\'s page (user_metadata ' + JSON.stringify(meta) + ')', async () => {
    const p = load('confirm.html', '/auth/confirm?token_hash=th_a&type=email', {
      routes: { 'POST /auth/v1/verify': verifyWith(meta), 'POST /auth/v1/logout': { status: 204 } },
    });
    await p.click('c1-go');
    assert.equal(p.screen(), 'c2');
    assert.equal(p.el('c2-panel').hidden, true);
    assert.equal(p.el('c2-open').getAttribute('class'), 'btn');
  });
}

test('AL-10: "Entrar no painel" in the six languages (Website session wording)', () => {
  const S = load('confirm.html', '/auth/confirm').S;
  for (const [l, v] of Object.entries(PANEL)) assert.equal(S[l].web_open_panel, v, l);
});

test('AL-5: confirm with an expired link shows c3; with no token shows c3 without a call', async () => {
  const p = load('confirm.html', '/auth/confirm?token_hash=th_x&type=email', {
    routes: { 'POST /auth/v1/verify': { status: 403, body: { error_code: 'otp_expired' } } },
  });
  await p.click('c1-go');
  assert.equal(p.screen(), 'c3');
  assert.equal(p.el('c3-title').textContent, 'Link expirado');
  assert.equal(p.el('c3-body').textContent, 'Este link expirou ou já foi usado. Se você já confirmou seu e-mail, basta entrar.');
  const q = load('confirm.html', '/auth/confirm');
  assert.equal(q.screen(), 'c3');
  assert.equal(q.calls.length, 0);
});

test('AL-5: confirm without internet says so and lets the person try again', async () => {
  const p = load('confirm.html', '/auth/confirm?token_hash=th_x&type=signup', { routes: { 'POST /auth/v1/verify': 'offline' } });
  await p.click('c1-go');
  assert.equal(p.screen(), 'c1');
  assert.equal(p.el('c1-err').textContent, 'Problema de conexão. Verifique sua internet e tente novamente.');
  assert.equal(p.el('c1-go').disabled, false);
});

// ---------- AL-6 ----------
test('AL-6: an old ?code= link still builds the app deep link (and opens it on a phone)', () => {
  const p = load('reset.html', '/auth/reset?code=pkce-123');
  assert.equal(p.screen(), 'legacy');
  assert.equal(p.el('legacy-open').getAttribute('href'), 'dosetrace://reset-password?code=pkce-123');
  assert.equal(p.calls.length, 0);
  assert.equal(p.replaced[0].p, '/auth/reset', 'code also leaves the address bar');
  assert.equal(p.timers.length, 1);
  p.timers[0].fn();
  assert.equal(p.sandbox.location.href, 'dosetrace://reset-password?code=pkce-123');
});

test('AL-6: an old #fragment link is forwarded the same way', () => {
  const p = load('reset.html', '/auth/reset#access_token=a&type=recovery');
  assert.equal(p.screen(), 'legacy');
  assert.equal(p.el('legacy-open').getAttribute('href'), 'dosetrace://reset-password?access_token=a&type=recovery');
});

// ---------- AL-7 ----------
test('AL-7: vercel.json sends /auth to / with a permanent redirect and protects /auth/*', () => {
  const v = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
  const r = (v.redirects || []).find((x) => x.source === '/auth');
  assert.ok(r, '/auth redirect');
  assert.equal(r.destination, '/');
  assert.ok(r.permanent === true || r.statusCode === 308, '308');
  const h = (v.headers || []).find((x) => x.source === '/auth/(.*)');
  assert.ok(h, '/auth/(.*) headers');
  const get = (k) => (h.headers.find((x) => x.key === k) || {}).value;
  assert.equal(get('Referrer-Policy'), 'no-referrer');
  assert.match(get('X-Robots-Tag'), /noindex/);
  assert.equal(get('X-Frame-Options'), 'DENY');
  assert.equal(get('X-Content-Type-Options'), 'nosniff');
  assert.match(get('Cache-Control'), /no-store/);
  const csp = get('Content-Security-Policy');
  const dir = Object.fromEntries(csp.split(';').map((s) => s.trim()).filter(Boolean).map((s) => { const [k, ...rest] = s.split(/\s+/); return [k, rest.join(' ')]; }));
  assert.equal(dir['default-src'], "'none'");
  assert.equal(dir['script-src'], "'self' 'unsafe-inline'");
  assert.equal(dir['connect-src'], "'self' " + SUPA);
  assert.equal(dir['frame-ancestors'], "'none'");
  assert.doesNotMatch(dir['style-src'] || '', /https?:/);
  assert.doesNotMatch(dir['font-src'] || "'self'", /https?:/);
  for (const src of ['/.well-known/apple-app-site-association', '/.well-known/assetlinks.json']) {
    assert.ok(v.headers.some((x) => x.source === src), src + ' headers kept');
  }
});

// ---------- AL-8 ----------
const PT_TABLE = {
  // docs/design/textos-links-padrao.md (app commit cb8026e2), "pt proposto" and the new Painel 219 rows
  auth_link_failed_title: 'Link expirado',
  auth_confirm_link_failed_msg: 'Este link expirou ou já foi usado. Se você já confirmou seu e-mail, basta entrar.',
  forgot_password_check_title: 'Verifique seu e-mail',
  signup_wrong_email: 'Usar outro e-mail',
  link_new_body_unknown: 'Este link expirou ou já foi usado. Digite seu e-mail para receber um novo.',
  link_new_send: 'Enviar novo link',
  link_new_hint: 'Use sempre o e-mail mais recente.',
  link_new_sent_maybe: 'Se houver uma conta com {email}, enviamos um novo link.',
  // phrases that "stay as in any app": the app's i18n/translations.js
  reset_pw_title: 'Crie uma nova senha',
  reset_pw_new: 'Nova senha',
  reset_pw_confirm: 'Confirmar senha',
  reset_pw_save: 'Salvar nova senha',
  reset_pw_done_title: 'Senha atualizada',
  reset_pw_mismatch: 'As senhas não coincidem.',
  auth_password_too_short: 'A senha deve ter pelo menos 6 caracteres.',
  confirm_email_done_title: 'E-mail confirmado',
  // the approved design's own sentences
  web_reset_title: 'Redefinir senha',
  web_reset_done_msg: 'Abra o DoseTrace e entre com seu e-mail e a nova senha.',
  web_open_app: 'Abrir o DoseTrace',
  web_confirm_title: 'Confirme seu e-mail',
  web_confirm_btn: 'Confirmar e-mail',
  web_confirm_done_msg: 'Seu e-mail foi confirmado. Abra o DoseTrace e entre.',
};
const EN_TABLE = {
  auth_link_failed_title: 'Link expired',
  link_new_send: 'Send new link',
  link_new_sent_maybe: 'If an account exists for {email}, we sent a new link.',
  reset_pw_save: 'Save new password',
  reset_pw_done_title: 'Password updated',
  confirm_email_done_title: 'Email confirmed',
};

test('AL-8: six languages with the same keys, none empty; pt and en follow the wording table', () => {
  const p = load('reset.html', RESET_URL);
  const S = p.S;
  assert.deepEqual(Object.keys(S).sort(), ['de', 'en', 'es', 'fr', 'it', 'pt']);
  const keys = Object.keys(S.pt).sort();
  for (const l of Object.keys(S)) {
    assert.deepEqual(Object.keys(S[l]).sort(), keys, l + ' keys');
    for (const k of keys) assert.ok(typeof S[l][k] === 'string' && S[l][k].trim(), l + '.' + k);
    assert.match(S[l].link_new_sent_maybe, /\{email\}/, l);
  }
  for (const [k, v] of Object.entries(PT_TABLE)) assert.equal(S.pt[k], v, 'pt.' + k);
  for (const [k, v] of Object.entries(EN_TABLE)) assert.equal(S.en[k], v, 'en.' + k);
  assert.equal(S.de.forgot_password_check_title, 'Prüfe deine E-Mails');
});

test('AL-8: every data-t key in both pages exists, and the page language follows the browser (fallback en)', () => {
  for (const page of ['reset.html', 'confirm.html']) {
    const html = read('auth/' + page);
    const p = load(page, page === 'reset.html' ? RESET_URL : '/auth/confirm?token_hash=x&type=email');
    for (const m of html.matchAll(/data-t(?:-ph)?="([^"]+)"/g)) assert.ok(p.S.pt[m[1]], page + ' key ' + m[1]);
  }
  const fr = load('reset.html', RESET_URL, { lang: 'fr-CA' });
  assert.equal(fr.doc.documentElement.getAttribute('lang'), 'fr');
  assert.equal(fr.el('r1-go').textContent, fr.S.fr.ob_continue);
  const ja = load('reset.html', RESET_URL, { lang: 'ja-JP' });
  assert.equal(ja.doc.documentElement.getAttribute('lang'), 'en');
  assert.equal(ja.el('r1-title').textContent, 'Reset password');
});

test('AL-8: light and dark themes in the site colours; phone width safe', () => {
  const css = read('auth/auth.css');
  assert.match(css, /prefers-color-scheme:\s*dark/);
  for (const c of ['#F4F7FB', '#1E77C4', '#0C1B2E', '#4FA3E8']) assert.ok(css.includes(c), c);
  assert.match(css, /overflow-wrap:\s*anywhere/, 'long e-mails wrap');
  for (const m of css.matchAll(/(?:^|[;{\s])(?:min-)?width:\s*(\d+)px/g)) assert.ok(Number(m[1]) <= 358, 'fixed width ' + m[1]);
  for (const page of ['reset.html', 'confirm.html']) {
    assert.match(read('auth/' + page), /<meta name="viewport" content="width=device-width, initial-scale=1[^"]*">/);
  }
});
