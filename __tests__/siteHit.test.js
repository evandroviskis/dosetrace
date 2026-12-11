// Download page + visit origin — server side (docs/specs/download-page.md §3-§5, founder approved 2026-11-30).
// api/hit.js (the counter), api/go.js ?info= (code shown on /download), vercel.json (/go/<creator>), api/adm.js ?part=site
// (the two panel tables) and the migration text. Fake Supabase only, dummy data, no real key.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const F = require('./helpers/admAuthFake');
const R = require('./helpers/fakeRest');
const hit = require('../api/hit.js');
const go = require('../api/go.js');
const adm = require('../api/adm.js');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1';
const SITE = { origin: 'https://dosetrace.io', 'user-agent': IPHONE, 'content-type': 'text/plain;charset=UTF-8' };

// One POST through api/hit.js with a fake Supabase that records the RPC calls. opts.fail → 500, opts.hang → never answers.
async function post(body, headers, opts) {
  const o = opts || {};
  F.envOn();
  const rpcs = [];
  const f = F.installFetch({ data: (url, b, init) => {
    if (url.endsWith('/rest/v1/rpc/site_hit')) {
      rpcs.push(b);
      if (o.hang) return new Promise((resolve, reject) => { init.signal.addEventListener('abort', () => reject(new Error('aborted'))); });
      if (o.fail) return new Response('{"message":"down"}', { status: 500 });
      if (o.throws) throw new Error('network down');
      return new Response(null, { status: 204 });
    }
    return new Response('{}', { status: 200 });
  } });
  const res = { statusCode: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(b) { if (b) this.body = String(b); } };
  const t0 = Date.now();
  try {
    await hit({ method: o.method || 'POST', url: '/api/hit', headers: Object.assign({}, SITE, headers || {}), body: typeof body === 'string' || body === undefined ? body : JSON.stringify(body) }, res);
  } finally { f.restore(); F.envOff(); }
  return { code: res.statusCode, body: res.body, headers: res.headers, rpcs, ms: Date.now() - t0, calls: f.calls };
}
const visit = (extra) => Object.assign({ p: '/download', e: 'visit', d: 'ios' }, extra);

test('DW7 (server): a valid visit and a tap call site_hit once each with only page, event, origin, creator, campaign and device; 204 with no body', async () => {
  const a = await post(visit({ src: 'tiktok', cmp: 'natal' }));
  assert.equal(a.code, 204); assert.equal(a.body, '');
  assert.deepEqual(a.rpcs, [{ p_page: '/download', p_event: 'visit', p_origin: 'tiktok', p_creator: '', p_campaign: 'natal', p_device: 'ios' }]);
  const b = await post({ p: '/', e: 'click_ios', src: 'instagram', d: 'android' });
  assert.deepEqual(b.rpcs, [{ p_page: '/', p_event: 'click_ios', p_origin: 'instagram', p_creator: '', p_campaign: '', p_device: 'android' }]);
  assert.equal((await post({ p: '/privacy-policy', e: 'click_android', d: 'tv' })).rpcs[0].p_page, '/privacy');
  assert.equal((await post({ p: '/privacy-policy', e: 'click_android', d: 'tv' })).rpcs[0].p_device, 'desktop', 'unknown device → desktop');
  assert.equal((await post({ p: '/somewhere', e: 'visit' })).rpcs[0].p_page, 'outra');
  const call = a.calls.find((c) => c.url.endsWith('/rpc/site_hit'));
  assert.equal(call.headers.apikey, 'dummy-service-key', 'service role, server side only');
  assert.ok(!JSON.stringify(call.body).includes('iPhone'), 'the user agent never goes to the database');
  // A body parsed by Vercel (object) and a Buffer work the same way.
  F.envOn();
  const f = F.installFetch({ data: () => new Response(null, { status: 204 }) });
  try {
    const res = { statusCode: 0, setHeader() {}, end() {} };
    await hit({ method: 'POST', headers: SITE, body: visit({ src: 'qr' }) }, res);
    await hit({ method: 'POST', headers: SITE, body: Buffer.from(JSON.stringify(visit({ src: 'email' }))) }, res);
    assert.deepEqual(f.calls.filter((c) => c.url.endsWith('/rpc/site_hit')).map((c) => c.body.p_origin), ['qr', 'email']);
  } finally { f.restore(); F.envOff(); }
});

test('DW3: an unknown or malicious src (<script>, 200 characters) is recorded as "outro" and nothing is reflected', async () => {
  for (const src of ['<script>alert(1)</script>', 'a'.repeat(200), 'tiktok.com', '"; drop table site_hits; --', 'ÁÉÍ']) {
    const r = await post(visit({ src }));
    assert.equal(r.code, 204); assert.equal(r.body, '', 'no body, nothing reflected');
    assert.ok(!JSON.stringify(r.headers).includes(src.slice(0, 8)), 'not in a header either');
    assert.equal(r.rpcs.length, 1);
    assert.equal(r.rpcs[0].p_origin, 'outro', src.slice(0, 20));
    assert.equal(r.rpcs[0].p_creator, '', 'never sent as a creator');
  }
  // A malicious campaign and creator are dropped too.
  const c = await post(visit({ cmp: '<b>x</b>', c: '<img src=x>' }));
  assert.equal(c.rpcs[0].p_campaign, ''); assert.equal(c.rpcs[0].p_creator, ''); assert.equal(c.rpcs[0].p_origin, 'outro');
  assert.equal((await post(visit({ cmp: 'x'.repeat(33) }))).rpcs[0].p_campaign, '', 'campaign over 32 → empty');
});

test('DW4: without src the referrer host becomes a group (l.instagram.com → instagram, none → direto); a full URL is reduced to its host', async () => {
  const cases = { 'l.instagram.com': 'instagram', 'instagram.com': 'instagram', 'www.tiktok.com': 'tiktok', 'vm.tiktok.com': 'tiktok', 'l.facebook.com': 'facebook', 'm.facebook.com': 'facebook',
    'youtu.be': 'youtube', 'www.youtube.com': 'youtube', 't.co': 'x', 'twitter.com': 'x', 'x.com': 'x', 'old.reddit.com': 'reddit', 'threads.net': 'threads',
    'www.google.com.br': 'google', 'google.de': 'google', 'bing.com': 'bing', 'dosetrace.io': 'site', 'www.dosetrace.io': 'site', 'example.org': 'outro_site', 'notinstagram.com': 'outro_site', '': 'direto' };
  for (const [ref, want] of Object.entries(cases)) assert.equal((await post(visit({ ref }))).rpcs[0].p_origin, want, ref || '(empty)');
  assert.equal((await post(visit({}))).rpcs[0].p_origin, 'direto', 'no ref field at all');
  const full = await post(visit({ ref: 'https://l.instagram.com/?u=https%3A%2F%2Fdosetrace.io%2Fdownload&e=secret' }));
  assert.equal(full.rpcs[0].p_origin, 'instagram');
  assert.ok(!JSON.stringify(full.rpcs[0]).includes('secret'), 'the rest of the address never reaches the database');
  // src wins over ref.
  assert.equal((await post(visit({ src: 'youtube', ref: 'l.instagram.com' }))).rpcs[0].p_origin, 'youtube');
});

test('DW5 (server): a creator from c or src goes as p_creator (slug); the origin is the src group or empty, so the database decides criador / outro', async () => {
  assert.deepEqual((({ p_origin, p_creator }) => ({ p_origin, p_creator }))((await post(visit({ c: 'ana' }))).rpcs[0]), { p_origin: '', p_creator: 'ana' });
  assert.equal((await post(visit({ c: 'ANA-YT' }))).rpcs[0].p_creator, 'ana', 'a code with a platform suffix → the slug');
  const both = (await post(visit({ c: 'ana', src: 'tiktok' }))).rpcs[0];
  assert.equal(both.p_creator, 'ana'); assert.equal(both.p_origin, 'tiktok');
  const viaSrc = (await post(visit({ src: 'ana' }))).rpcs[0];
  assert.equal(viaSrc.p_creator, 'ana'); assert.equal(viaSrc.p_origin, '');
  assert.equal((await post(visit({ c: 'ana', ref: 'l.instagram.com' }))).rpcs[0].p_origin, '', 'with a creator the referrer is ignored');
});

test('DW9: wrong Origin, no Origin, a body over 512 bytes, bad JSON, an event outside the list or a robot → 204 and no write', async () => {
  const refused = [
    ['wrong origin', visit(), { origin: 'https://evil.example' }],
    ['no origin', visit(), { origin: '' }],
    ['www subdomain', visit(), { origin: 'https://www.dosetrace.io' }],
    ['http', visit(), { origin: 'http://dosetrace.io' }],
    ['big body', visit({ cmp: 'a', pad: 'x'.repeat(520) }), {}],
    ['big content-length', visit(), { 'content-length': '4096' }],
    ['bad json', '{"p":"/","e":', {}],
    ['not an object', '[1,2]', {}],
    ['empty body', '', {}],
    ['no body', undefined, {}],
    ['bad event', visit({ e: 'purchase' }), {}],
    ['no event', { p: '/' }, {}],
    ['googlebot', visit(), { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' }],
    ['facebook preview', visit(), { 'user-agent': 'facebookexternalhit/1.1' }],
    ['headless', visit(), { 'user-agent': 'Mozilla/5.0 HeadlessChrome/120.0' }],
    ['lighthouse', visit(), { 'user-agent': 'Mozilla/5.0 Chrome-Lighthouse' }],
    ['spider', visit(), { 'user-agent': 'Baiduspider' }],
    ['crawler', visit(), { 'user-agent': 'SomeCrawler/1.0' }],
    ['slurp', visit(), { 'user-agent': 'Yahoo! Slurp' }],
    ['no user agent', visit(), { 'user-agent': '' }],
  ];
  for (const [name, body, headers] of refused) {
    const r = await post(body, headers);
    assert.equal(r.code, 204, name); assert.equal(r.body, '', name);
    assert.equal(r.rpcs.length, 0, name + ': no write');
  }
  for (const m of ['GET', 'PUT', 'OPTIONS']) { const r = await post(visit(), {}, { method: m }); assert.equal(r.code, 204, m); assert.equal(r.rpcs.length, 0, m); }
});

test('DW9: http://localhost:4331 is accepted only outside production', async () => {
  const prev = process.env.VERCEL_ENV;
  try {
    process.env.VERCEL_ENV = 'preview';
    assert.equal((await post(visit(), { origin: 'http://localhost:4331' })).rpcs.length, 1);
    process.env.VERCEL_ENV = 'production';
    assert.equal((await post(visit(), { origin: 'http://localhost:4331' })).rpcs.length, 0);
    assert.equal((await post(visit(), { origin: 'https://dosetrace.io' })).rpcs.length, 1);
    assert.equal((await post(visit(), { origin: 'http://localhost:9999' })).rpcs.length, 0);
  } finally { if (prev === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = prev; }
});

test('DW12: Supabase failing, throwing, hanging or not configured → still 204 quickly', async () => {
  for (const o of [{ fail: true }, { throws: true }]) { const r = await post(visit(), {}, o); assert.equal(r.code, 204); assert.equal(r.body, ''); }
  const slow = await post(visit(), {}, { hang: true });
  assert.equal(slow.code, 204);
  assert.ok(slow.ms < hit.RPC_TIMEOUT_MS + 1000, 'gave up after about 1.5 s (' + slow.ms + ' ms)');
  // Not configured: no call at all.
  const res = { statusCode: 0, setHeader() {}, end() {} };
  const f = F.installFetch({});
  try { await hit({ method: 'POST', headers: SITE, body: JSON.stringify(visit()) }, res); } finally { f.restore(); }
  assert.equal(res.statusCode, 204); assert.equal(f.calls.length, 0);
});

test('api/hit.js: nothing logged, no personal field ever sent', () => {
  const src = read('api/hit.js');
  assert.ok(!/console\./.test(src));
  assert.ok(!/header\(req, '(cookie|x-forwarded-for|x-real-ip|referer|x-vercel-forwarded-for)'\)|remoteAddress|req\.cookies|req\.socket/i.test(src), 'never reads the IP, a cookie or the Referer header');
});

// ------------------------------------------------------------------ api/go.js ?info=
function seedCreators() {
  return R.makeDb({ creators: [
    { id: 'c0000000-0000-4000-8000-000000000001', code: 'ANA', slug: 'ana', display_name: 'Ana Ribeiro', platforms: ['instagram'], status: 'active', is_test: false },
    { id: 'c0000000-0000-4000-8000-000000000002', code: 'BIA', slug: 'bia', display_name: 'Bia Paused', platforms: ['tiktok'], status: 'paused', is_test: false },
    { id: 'c0000000-0000-4000-8000-000000000003', code: 'END', slug: 'end', display_name: 'Ended One', platforms: ['tiktok'], status: 'ended', is_test: false },
  ] });
}

test('go.js info mode: an active creator → 200 { code, name } only, short cache, never counted; paused, ended, unknown, bad shape → 404', async () => {
  F.envOn();
  try {
    const db = seedCreators();
    const a = await R.run(go, db, { url: '/api/go?info=ana' });
    assert.equal(a.code, 200);
    assert.deepEqual(a.json, { code: 'ANA', name: 'Ana Ribeiro' }, 'no other field');
    assert.match(a.headers['content-type'], /application\/json/);
    assert.match(a.headers['cache-control'], /max-age=60/);
    assert.deepEqual((await R.run(go, db, { url: '/api/go?info=ANA-IG' })).json, { code: 'ANA-IG', name: 'Ana Ribeiro' }, 'a platform code keeps its suffix');
    assert.equal(db.creator_clicks.length, 0, 'the info read never counts a click');
    for (const q of ['bia', 'end', 'nobody', '%3Cscript%3E', '', 'a'.repeat(40)]) {
      const r = await R.run(go, db, { url: '/api/go?info=' + q });
      assert.equal(r.code, 404, q); assert.ok(!('name' in (r.json || {})) && !('code' in (r.json || {})), q);
    }
    // The old links keep working and keep counting.
    const old = await R.run(go, db, { url: '/api/go?c=ana&p=instagram', headers: { 'user-agent': 'Mozilla/5.0 (Linux; Android 15) Chrome/131 Mobile' } });
    assert.equal(old.code, 302); assert.equal(db.creator_clicks.length, 1);
  } finally { F.envOff(); }
  // Supabase down: not a 200 (the page shows no code and still works).
  const down = await R.run(go, R.makeDb(), { url: '/api/go?info=ana' });
  assert.notEqual(down.code, 200);
});

// ------------------------------------------------------------------ vercel.json
test('DW6: /go/<creator> → /download?c=<creator> (a redirect, so the page reads ?c=), /go/<creator>/<platform> and /c/<code> unchanged; /download served by cleanUrls; hit.js has a limit', () => {
  const v = JSON.parse(read('vercel.json'));
  assert.equal(v.cleanUrls, true, '/download serves web/download.html');
  assert.ok(fs.existsSync(path.join(ROOT, 'web', 'download.html')));
  assert.deepEqual(v.rewrites.slice(0, 2), [{ source: '/go/:creator/:platform', destination: '/api/go?c=:creator&p=:platform' }, { source: '/c/:code', destination: '/api/go?k=:code' }], 'the old links win exactly as before');
  // the only other rewrites: /affiliates → /divulgadores (docs/specs/divulgadores.md DV2) and /app, /app/:path* →
  // the dosetrace-app project (card adm 113); no /go or /c link matches them
  assert.deepEqual(v.rewrites.slice(2), [{ source: '/affiliates', destination: '/divulgadores' }, { source: '/app', destination: 'https://dosetrace-app.vercel.app/app' }, { source: '/app/:path*', destination: 'https://dosetrace-app.vercel.app/app/:path*' }]);
  const r = (v.redirects || []).find((x) => x.source === '/go/:creator');
  assert.ok(r, 'short link present');
  assert.equal(r.destination, '/download?c=:creator'); assert.equal(r.permanent, false);
  // ":creator" is one path segment: a two-segment link never matches the short-link rule.
  const toRe = (src) => new RegExp('^' + src.replace(/:[a-z]+/g, '([^/]+)') + '$');
  assert.ok(toRe('/go/:creator').test('/go/ana'));
  assert.ok(!toRe('/go/:creator').test('/go/ana/youtube'), 'the old /go/<creator>/<platform> link is not caught by the short link');
  assert.ok(toRe(v.rewrites[0].source).test('/go/ana/youtube'));
  assert.ok(v.functions['api/hit.js'] && v.functions['api/hit.js'].maxDuration <= 10);
});

// ------------------------------------------------------------------ api/adm.js ?part=site
const NOW = Date.parse('2026-11-30T15:00:00Z');
const ANA = 'c0000000-0000-4000-8000-000000000001';
function siteDb() {
  const db = seedCreators();
  const row = (day, origin, event, n, extra) => Object.assign({ day, page: '/download', origin, creator_id: null, campaign: '', event, device: 'ios', n }, extra);
  db.site_hits = [
    row('2026-11-29', 'tiktok', 'visit', 6), row('2026-11-28', 'tiktok', 'visit', 3), row('2026-11-29', 'tiktok', 'click_ios', 2), row('2026-11-29', 'tiktok', 'click_android', 1, { device: 'android' }),
    row('2026-11-29', 'direto', 'visit', 1),
    row('2026-11-29', 'criador', 'visit', 4, { creator_id: ANA }), row('2026-11-29', 'criador', 'click_ios', 1, { creator_id: ANA }),
    row('2026-11-30', 'instagram', 'visit', 5), // today: not in the full-day windows
    row('2026-10-01', 'reddit', 'visit', 7), // inside 90 days only
  ];
  db.creator_clicks = [
    { creator_id: ANA, platform: 'instagram', day: '2026-11-27', device: 'android', n: 2 },
    { creator_id: ANA, platform: 'instagram', day: '2026-11-27', device: 'desktop', n: 1 },
  ];
  return db;
}
async function getSite(db, who) {
  F.envOn();
  try { return await F.call(adm, { url: '/api/adm?part=site', headers: F.bearer(who || 'admin') }, { data: R.handlerFor(db) }); } finally { F.envOff(); }
}

test('adm.js site block: visits by origin with %, taps by origin (iPhone, Android, total, % of visits), creators by name with the old /go clicks, per panel window', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: NOW });
  const r = await getSite(siteDb());
  assert.equal(r.code, 200);
  const s = r.json.site;
  assert.equal(s.since, '2026-10-01');
  assert.deepEqual(Object.keys(s.windows).sort(), ['30', '7', '90', 'today']);
  const w7 = s.windows['7'];
  assert.deepEqual(w7.window, { start: '2026-11-23', end: '2026-11-30' });
  assert.equal(w7.visits_total, 14);
  assert.deepEqual(w7.visits.map((v) => [v.origin, v.label, v.n, v.pct]), [['tiktok', 'TikTok', 9, 64.3], ['criador', 'Ana Ribeiro', 4, 28.6], ['direto', 'Direct', 1, 7.1]]);
  assert.equal(w7.visits[1].creator, 'ANA');
  const tk = w7.clicks.find((c) => c.origin === 'tiktok');
  assert.deepEqual({ ios: tk.ios, android: tk.android, total: tk.total, visits: tk.visits, pct: tk.pct_of_visits }, { ios: 2, android: 1, total: 3, visits: 9, pct: 33.3 });
  const ana = w7.clicks.find((c) => c.origin === 'criador');
  assert.deepEqual({ label: ana.label, ios: ana.ios, android: ana.android, other: ana.other, total: ana.total, visits: ana.visits }, { label: 'Ana Ribeiro', ios: 1, android: 2, other: 1, total: 4, visits: 4 }, 'page taps + old /go links');
  assert.equal(w7.clicks_total, 7);
  assert.equal(s.windows.today.visits_total, 5, 'today has its own block');
  assert.equal(s.windows['90'].visits.find((v) => v.origin === 'reddit').n, 7);
  assert.ok(!r.body.includes('c0000000-'), 'no creator id leaves the server');
  assert.ok(!('management' in r.json) && !('sources' in r.json), 'the site read is separate from the summary');
});

test('adm.js site block: site_hits missing (migration not applied) → site { missing: true } with 200; old /go clicks alone still show; login required', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: NOW });
  const db = seedCreators(); // no site_hits table in the fake → PostgREST 404
  const r = await getSite(db);
  assert.equal(r.code, 200); assert.deepEqual(r.json.site, { missing: true });
  const db2 = siteDb(); db2.site_hits = [];
  const only = await getSite(db2);
  assert.deepEqual(only.json.site.windows['7'].clicks.map((c) => [c.label, c.total]), [['Ana Ribeiro', 3]]);
  assert.equal(only.json.site.since, null);
  F.envOn();
  try {
    const no = await F.call(adm, { url: '/api/adm?part=site', headers: {} }, { data: R.handlerFor(siteDb()) });
    assert.equal(no.code, 401); assert.equal(no.dataCalls.length, 0);
    const stranger = await F.call(adm, { url: '/api/adm?part=site', headers: F.bearer('stranger') }, { data: R.handlerFor(siteDb()) });
    assert.notEqual(stranger.code, 200);
  } finally { F.envOff(); }
  // Not configured → an error marker, never a crash.
  const f = F.installFetch({});
  try { assert.deepEqual(await adm.fetchSite(NOW), { error: 'not_configured' }); } finally { f.restore(); }
});

// ------------------------------------------------------------------ migration text
test('DW10 (static, before applying): site_hits has no IP, user agent, cookie, referrer or time column; RLS on; only service_role; site_hit() rules', () => {
  const sql = read('supabase/migrations/20261130000000_site_hits.sql');
  const code = sql.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');
  const table = code.match(/create table if not exists public\.site_hits \(([\s\S]*?)\n\);/)[1];
  const cols = table.split('\n').map((l) => l.trim().match(/^([a-z_]+)\s+(date|text|uuid|int|timestamptz|inet)\b/)).filter(Boolean).map((m) => m[1]);
  assert.deepEqual(cols, ['day', 'page', 'origin', 'creator_id', 'campaign', 'event', 'device', 'n']);
  for (const bad of ['ip', 'user_agent', 'ua', 'referer', 'referrer', 'cookie', 'created_at', 'at', 'ts', 'hour']) assert.ok(cols.indexOf(bad) < 0, bad);
  assert.ok(!/timestamptz|inet/.test(table), 'no time of day, no address');
  assert.match(table, /page in \('\/','\/download','\/privacy','outra'\)/);
  assert.match(table, /event in \('visit','click_ios','click_android'\)/);
  assert.match(table, /device in \('ios','android','desktop'\)/);
  assert.match(table, /campaign ~ '\^\[a-z0-9_-\]\{0,32\}\$'/);
  assert.match(code, /alter table public\.site_hits enable row level security/);
  assert.ok(!/create policy/i.test(code), 'no policies');
  assert.match(code, /revoke all on table public\.site_hits from public, anon, authenticated, service_role/);
  const grants = [...code.matchAll(/^grant .* to ([a-z_, ]+);$/gm)].map((m) => m[1].trim());
  assert.ok(grants.length >= 2); for (const g of grants) assert.equal(g, 'service_role');
  assert.match(code, /revoke all on function public\.site_hit\(text, text, text, text, text, text\) from public, anon, authenticated/);
  const fn = code.match(/create or replace function public\.site_hit\([\s\S]*?\n end; \$\$;|create or replace function public\.site_hit\([\s\S]*?end; \$\$;/)[0];
  assert.match(fn, /security definer set search_path to 'public'/);
  assert.match(fn, /'tiktok','instagram','facebook','youtube','x','reddit','threads','email','site','google','bing','outro_site','direto','qr'/);
  assert.match(fn, /v_origin := 'outro'/);
  assert.match(fn, /c\.status = 'active' or \(c\.is_test and c\.status <> 'ended'\)/, 'same live rule as creator_go');
  assert.match(fn, />= 200 then\s+v_campaign := ''/, 'cap of 200 campaigns per day');
  assert.match(fn, /\(now\(\) at time zone 'utc'\)::date/, 'UTC day');
  assert.match(fn, /do update set n = public\.site_hits\.n \+ 1/);
  assert.match(sql, /STATUS: APPLIED 2026-11-30 \(schema_migrations 20261130063740/);
  assert.ok(!/NOT APPLIED/.test(sql));
});
