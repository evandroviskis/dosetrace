// Admin panel — fourth session on the "Decisões" board: Website (the site-with-login session; card adm 111,
// docs/specs/decisoes-quadro.md §7, QW-1..QW-4). Migration text, API, page and listener. Dummy data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const F = require('./helpers/admAuthFake');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const MIG = 'supabase/migrations/20261206000000_founder_decisions_website.sql';
const LANGS = ['en', 'es', 'pt', 'fr', 'de', 'it'];
const NOW = Date.parse('2026-12-05T20:00:00Z');
const id = (n) => 'eeeeeeee-eeee-4eee-8eee-' + String(n).padStart(12, '0');
const code = (sql) => sql.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');

// ------------------------------------------------------------------ QW-1: the migration
test('QW-1 SQL: website is accepted in the four checks and the two functions that list the sessions; nothing else changes; applied files untouched', () => {
  const body = code(read(MIG));
  const four = "\\('app', 'adm', 'ads', 'website'\\)";
  assert.match(body, new RegExp('alter table public\\.founder_decisions drop constraint if exists founder_decisions_origem_check;\\nalter table public\\.founder_decisions add constraint founder_decisions_origem_check check \\(origem in ' + four + '\\);'));
  assert.match(body, new RegExp('alter table public\\.founder_decision_pings add constraint founder_decision_pings_origem_check check \\(origem is null or origem in ' + four + '\\);'));
  assert.match(body, new RegExp('alter table public\\.founder_decision_signal_keys add constraint founder_decision_signal_keys_label_check check \\(label in ' + four + '\\);'));
  assert.match(body, new RegExp("alter table public\\.founder_decision_messages add constraint founder_decision_messages_author_check check \\(author in \\('evandro', 'app', 'adm', 'ads', 'website'\\)\\);"));
  assert.match(body, new RegExp("if p_origem is not null and p_origem not in " + four + " then return jsonb_build_object\\('state', 'bad_origem'\\); end if;"));
  assert.match(body, /foreach o in array array\['app', 'adm', 'ads', 'website'\] loop/);
  // Same security as the applied versions.
  assert.match(body, /revoke all on function public\.founder_decision_ping\(uuid, text\) from public, anon, authenticated;\ngrant execute on function public\.founder_decision_ping\(uuid, text\) to service_role;/);
  assert.match(body, /revoke all on function public\.founder_decisions_signal\(text\) from public;\ngrant execute on function public\.founder_decisions_signal\(text\) to anon, authenticated, service_role;/);
  assert.equal((body.match(/security definer/g) || []).length, 2);
  assert.match(body, /if n >= 20 then/, 'the 20 an hour limit stays');
  assert.doesNotMatch(body, /\bbegin;|\bcommit;/, 'apply_migration adds its own transaction');
  assert.doesNotMatch(body, /drop table|create table|nina_inbox|founder_decision_notify|insert into public\.founder_decision_signal_keys|update public\.founder_decisions /i, 'only the session list changes; Nina stays Ads only; no key written here');
  // The applied migrations stay as applied.
  assert.match(read('supabase/migrations/20261124020000_founder_decisions_origem.sql'), /check \(origem in \('app', 'adm', 'ads'\)\)/);
  assert.match(read('supabase/migrations/20261125000000_founder_decisions_depois_avisos.sql'), /label text not null check \(label in \('app', 'adm', 'ads'\)\)/);
});

// ------------------------------------------------------------------ QW-2: the API
function world() {
  const row = (o) => Object.assign({ created_at: '2026-12-05T12:00:00Z', updated_at: '2026-12-05T12:00:00Z', area: 'site', kind: 'outro', title: 'T', question: 'Q', context: null,
    founder_said: null, recommendation: null, options: [], links: [], images: [], status: 'pendente', choice: null, note: null, decided_at: null, later_at: null,
    rework_at: null, executed_at: null, executed_note: null, started_at: null, position: null, origem: 'app' }, o);
  const W = { rows: [row({ id: id(1), sort: 1, origem: 'website', title: 'Site com login: endereço' }), row({ id: id(2), sort: 2, origem: 'website', status: 'aprovado', decided_at: '2026-12-05T13:00:00Z' }), row({ id: id(3), sort: 3 })], rpc: [] };
  W.data = (url, body, init) => {
    const u = new URL(url);
    const method = String((init && init.method) || 'GET').toUpperCase();
    if (u.pathname === '/rest/v1/rpc/founder_decision_ping') { W.rpc.push(body); return F.json({ state: 'sent', at: 'x', origem: body.p_origem }); }
    if (u.pathname === '/rest/v1/founder_decisions' && method === 'GET') return F.json(JSON.parse(JSON.stringify(W.rows)));
    if (u.pathname === '/rest/v1/founder_decision_messages') return F.json([]);
    if (u.pathname === '/rest/v1/founder_decision_pings') return F.json([]);
    return F.json({ message: 'unexpected ' + method + ' ' + u.pathname }, 500);
  };
  return W;
}
const dec = () => require(path.join(ROOT, 'api/adm-decisions.js'));
const withEnv = (fn) => async () => { F.envOn(); try { await fn(); } finally { F.envOff(); } };
const get = (W, q) => F.call(dec(), { method: 'GET', url: '/api/adm-decisions' + (q || ''), headers: F.bearer('admin') }, { data: W.data, now: NOW });
const post = (W, body) => F.call(dec(), { method: 'POST', url: '/api/adm-decisions', headers: Object.assign({}, F.bearer('admin', { totpS: 30 }), F.ORIGIN), body }, { data: W.data, now: NOW });

test('QW-2: ?origem=website filters; by_origem and board_by_origem carry website; a notice can go to Website alone; an unknown session stays 400', withEnv(async () => {
  const W = world();
  const r = await get(W);
  assert.equal(r.code, 200);
  assert.deepEqual(Object.keys(r.json.by_origem).sort(), ['adm', 'ads', 'app', 'website']);
  assert.equal(r.json.by_origem.website.total, 2);
  assert.equal(r.json.board_by_origem.website.aguarda, 1);
  assert.equal(r.json.board_by_origem.website.decidido, 1);
  assert.deepEqual(r.json.items.filter((x) => x.origem === 'website').map((x) => x.sort).sort(), [1, 2], 'the website origin is kept, never folded into app');
  assert.deepEqual((await get(W, '?origem=website')).json.items.map((x) => x.sort).sort(), [1, 2]);
  assert.equal((await get(W, '?origem=site')).code, 400);
  const p = await post(W, { action: 'ping', origem: 'website' });
  assert.equal(p.code, 200);
  assert.equal(W.rpc[0].p_origem, 'website');
  assert.equal((await post(W, { action: 'ping', origem: 'web' })).code, 400);
}));

// ------------------------------------------------------------------ QW-3: the page
const SRC = () => read('web/adm-decisions.js');
const doc = { getElementById: () => null, querySelectorAll: () => [], body: { contains: () => false }, head: { appendChild() {} }, createElement: () => ({}), addEventListener() {}, documentElement: {} };
function boot(lang) {
  const win = { DTADM: { api: () => Promise.resolve({ status: 200, j: {} }), needsStepUp: () => false, openStepUp: (f) => f(), toast() {}, lang: () => lang, isMobile: () => false, openExternal() {}, expired() {}, noauth() {} } };
  new Function('window', 'document', SRC())(win, doc);
  win.DCTab._state.now = NOW;
  return { D: win.DCTab, st: win.DCTab._state };
}
function reply() {
  const COLS = ['aguarda', 'decidido', 'execucao', 'feito', 'depois'];
  const z = () => Object.fromEntries(COLS.map((c) => [c, 0]));
  const it = (n, o) => Object.assign({ id: id(n), sort: n, origem: 'app', area: 'site', kind: 'outro', title: 'Card ' + n, question: 'Q', context: null, options: [], links: [], images: [], status: 'pendente', choice: null, note: null,
    decided_at: null, later_at: null, rework_at: null, executed_at: null, executed_note: null, started_at: null, position: null, created_at: '2026-12-05T12:00:00Z', updated_at: '2026-12-05T12:00:00Z', messages_count: 0, unread: 0, stale: false, column: 'aguarda' }, o);
  const items = [it(1, { origem: 'website', title: 'Site com login: endereço' }), it(2, { origem: 'website', status: 'aprovado', decided_at: '2026-12-05T13:00:00Z', column: 'decidido' }), it(3)];
  const b = z(), bo = { app: z(), adm: z(), ads: z(), website: z() };
  items.forEach((r) => { b[r.column]++; bo[r.origem][r.column]++; });
  return { items, counts: {}, by_origem: {}, board: b, board_by_origem: bo, last_ping_at: null, generated_at: new Date(NOW).toISOString() };
}

test('QW-3: "Ver" = Tudo · App · Ads · Painel · Website; the label in 6 languages; the card tag and colour; "Avisar" to Website alone', () => {
  const names = { en: 'Website', es: 'Sitio web', pt: 'Site', fr: 'Site web', de: 'Website', it: 'Sito web' };
  for (const l of LANGS) {
    const { D, st } = boot(l);
    st.data = reply();
    const h = D._board();
    const seg = h.match(/<div class="dc-seg"[\s\S]*?<\/div>/)[0];
    assert.deepEqual([...seg.matchAll(/data-a="ver" data-v="([a-z]*)"/g)].map((m) => m[1]), ['', 'app', 'ads', 'adm', 'website'], l);
    assert.ok(seg.includes('>' + names[l] + ' '), l + ' label ' + names[l]);
    assert.ok(new RegExp('class="dc-k dc-o-website[^"]*"[\\s\\S]*?<span class="dc-tag">' + names[l] + '</span>').test(h), l + ' card tag');
  }
  const { D, st } = boot('pt');
  st.data = reply();
  st.ver = 'website';
  const h = D._board();
  assert.equal(D._pingOrigem(), 'website');
  assert.match(h, /Avisar Site · 1</);
  assert.deepEqual([...h.matchAll(/class="dc-k [^"]*"[^>]*data-id="([^"]+)"/g)].map((m) => Number(m[1].slice(-12))).sort(), [1, 2], 'only Website cards');
});

test('QW-3 / QD-9: the Website colour is defined for Noite and Dia and passes contrast like the other three', () => {
  const src = SRC(), html = read('web/adm.html');
  const night = src.match(/var COLORS = ':root\{([^}]*)\}/)[1];
  const day = src.match(/:root\[data-theme="light"\]\{([^}]*)\}/)[1];
  const surf = { night: html.match(/:root\{[\s\S]*?--surface:(#[0-9A-Fa-f]{6})/)[1], day: html.match(/:root\[data-theme="light"\]\{[\s\S]*?--surface:(#[0-9A-Fa-f]{6})/)[1] };
  const hex = (x) => [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16));
  const lum = (c) => { const a = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  for (const [name, css] of [['night', night], ['day', day]]) {
    const s = hex(surf[name]);
    const c = css.match(/--dc-website:(#[0-9A-Fa-f]{6})/);
    const tint = css.match(/--dc-website-t:rgba\((\d+),(\d+),(\d+),([.\d]+)\)/);
    assert.ok(c && tint, name + ' website defined');
    const col = hex(c[1]), a = Number(tint[4]);
    const bg = col.map((v, i) => a * Number(tint[i + 1]) + (1 - a) * s[i]);
    assert.ok(ratio(col, bg) >= 4.5, name + ' tag text ' + ratio(col, bg).toFixed(2));
    assert.ok(ratio(col, s) >= 3, name + ' stripe');
    for (const o of ['app', 'ads', 'adm']) assert.notEqual(c[1].toLowerCase(), (css.match(new RegExp('--dc-' + o + ':(#[0-9A-Fa-f]{6})')) || [])[1].toLowerCase(), 'its own colour');
  }
  assert.match(src, /\.dc-o-website\{--dc-c:var\(--dc-website\);--dc-t:var\(--dc-website-t\)\}/);
});

// ------------------------------------------------------------------ QW-4: the listener
test('QW-4: the listener prints the whole session name for Website', async () => {
  for (const file of ['scripts/ouvinte-decisoes.mjs']) {
    const L = await import(path.join(ROOT, file));
    const f = (p) => ({ event: 'broadcast', topic: 'realtime:fd-secret', payload: { event: 'decisao', payload: p } });
    assert.equal(L.lineFor(f({ id: id(1), sort: 4, origem: 'website', event: 'resposta', at: 'x' }), 'website'), 'decisao website nº 4 resposta ' + id(1) + ' x');
    assert.equal(L.lineFor(f({ event: 'aviso', origem: 'website', at: 'x' }), 'website'), 'aviso website x');
    assert.equal(L.lineFor(f({ id: id(1), sort: 7, origem: 'adm', event: 'mensagem', at: 'x' }), 'adm'), 'decisao adm nº 7 mensagem ' + id(1) + ' x', 'the three-letter sessions unchanged');
  }
});
