'use strict';
// Panel redesign, part 2 (F2): docs/specs/redesenho-f2.md rows F2-2..F2-10, design approved "101 A" (2026-11-30,
// docs/specs/desenhos/redesenho-f2.html): the filter counts count with the other chosen filters; in the Plano column
// only "pago" has a colour. Server: api/adm-snapshot.js (the daily copy), api/adm.js?part=plans, the funnel stops.
// Page: web/adm.html pure blocks run as-is. Fake Supabase and RevenueCat, dummy ids, keys and e-mails only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const F = require('./helpers/admAuthFake.js');

const ROOT = path.join(__dirname, '..');
const SNAP_PATH = path.join(ROOT, 'api', 'adm-snapshot.js');
const SNAP_SRC = fs.existsSync(SNAP_PATH) ? fs.readFileSync(SNAP_PATH, 'utf8') : '';
const MIG_PATH = path.join(ROOT, 'supabase', 'migrations', '20261202000000_admin_plan_days.sql');
const MIG = fs.existsSync(MIG_PATH) ? fs.readFileSync(MIG_PATH, 'utf8') : '';
const MIG_ID_PATH = path.join(ROOT, 'supabase', 'migrations', '20261202010000_admin_accounts_id.sql');
const MIG_ID = fs.existsSync(MIG_ID_PATH) ? fs.readFileSync(MIG_ID_PATH, 'utf8') : '';
const SQL = fs.readFileSync(path.join(ROOT, 'supabase_admin_rpcs.sql'), 'utf8');
const HTML = fs.readFileSync(path.join(ROOT, 'web', 'adm.html'), 'utf8');
const SCRIPT = HTML.match(/<script>\n([\s\S]*?)<\/script>/)[1];
const T = (0, eval)('(' + SCRIPT.match(/var T=(\{[\s\S]*?\n  \});/)[1] + ')');
const LANGS = ['en', 'es', 'pt', 'fr', 'de', 'it'];
const snap = () => require(SNAP_PATH);
const adm = require('../api/adm.js');

const RC = 'https://api.revenuecat.com/v2';
const PROJECT = 'projdummyF2';
const ENT = 'entl0dummyF2';
const READ_KEY = 'dummy-rc-read-key-F2';
const CRON = 'dummy-cron-secret-0123456789abcdef';
const DAY = 864e5;
const TODAY = () => new Date().toISOString().slice(0, 10);
const ID = (n) => 'f2f2f2f2-0000-4000-8000-' + String(n).padStart(12, '0');

function envAll() {
  F.envOn();
  process.env.REVENUECAT_API_KEY = READ_KEY;
  process.env.REVENUECAT_PROJECT_ID = PROJECT;
  process.env.REVENUECAT_ENTITLEMENT_ID = ENT;
  process.env.CRON_SECRET = CRON;
}
function envNone() {
  F.envOff();
  for (const k of ['REVENUECAT_API_KEY', 'REVENUECAT_PROJECT_ID', 'REVENUECAT_ENTITLEMENT_ID', 'CRON_SECRET']) delete process.env[k];
}
const withEnv = (fn) => async () => { envAll(); try { await fn(); } finally { envNone(); } };

// The example accounts (F2-3): one per plan, plus a whitelist one and two test accounts.
const entRef = () => ({ object: 'list', items: [{ object: 'entitlement', id: ENT, lookup_key: 'DoseTrace Pro' }] });
function world(o) {
  o = o || {};
  const now = Date.now();
  const end = (d) => now + d * DAY;
  const real = [
    { id: ID(1), email: 'pago@x.y', rc: { subs: [{ store: 'app_store', status: 'active', gives_access: true, current_period_ends_at: end(20), entitlements: entRef() }] } },
    { id: ID(2), email: 'trial@x.y', rc: { subs: [{ store: 'play_store', status: 'trialing', gives_access: true, current_period_ends_at: end(3), entitlements: entRef() }] } },
    { id: ID(3), email: 'cortesia@x.y', rc: { subs: [{ store: 'promotional', status: 'active', gives_access: true, current_period_ends_at: end(5), ends_at: end(5), entitlements: entRef() }] } },
    { id: ID(4), email: 'vida@x.y', rc: { purchases: [{ store: 'app_store', status: 'owned', entitlements: entRef() }] } },
    { id: ID(5), email: 'gratis@x.y', rc: null },
    { id: ID(6), email: 'hello@dosetrace.io', rc: { subs: [] } },
  ];
  const tests = [{ id: ID(90), email: 'ana.12345@gmail.com' }, { id: ID(91), email: 'qa@dosetrace.io' }];
  const W = { writes: [], rcCalls: 0, deletes: [], metricDays: o.metricDays || [], order: [] };
  W.data = async (u, body, init) => {
    const method = String((init && init.method) || 'GET').toUpperCase();
    if (u.startsWith(F.SB + '/rest/v1/admin_metric_days?select=day&day=eq.')) {
      if (o.missing) return F.json({ code: '42P01', message: 'relation "public.admin_metric_days" does not exist' }, 404);
      const d = u.split('eq.')[1];
      return F.json(W.metricDays.filter((x) => x.day === d));
    }
    if (u === F.SB + '/rest/v1/rpc/admin_accounts_list') return F.json({ rows: real.map((r) => ({ id: r.id, email: r.email, created: '2026-11-01' })), tests });
    if (u.startsWith(F.SB + '/rest/v1/admin_plan_days') || u.startsWith(F.SB + '/rest/v1/admin_metric_days')) {
      const table = u.includes('admin_plan_days') ? 'admin_plan_days' : 'admin_metric_days';
      if (method === 'DELETE') { W.deletes.push(u); return new Response(null, { status: 204 }); }
      if (method === 'POST') {
        W.order.push(table);
        assert.match(String(init.headers.Prefer || ''), /resolution=merge-duplicates/, 'an upsert, so a re-run merges');
        if (o.writeFail === table) return F.json({ message: 'boom' }, 500);
        W.writes.push({ table, rows: body });
        if (table === 'admin_metric_days') W.metricDays.push(...body);
        return new Response(null, { status: 201 });
      }
    }
    if (u === RC + '/projects/' + PROJECT + '/metrics/overview') return F.json({ metrics: [{ id: 'mrr', value: 39.5, unit: '$' }, { id: 'active_subscriptions', value: 2 }] });
    if (u.startsWith(RC + '/projects/' + PROJECT + '/customers/')) {
      W.rcCalls++;
      assert.equal((init.headers || {}).Authorization, 'Bearer ' + READ_KEY, 'the read key, never the write key');
      assert.ok(init.signal, 'every RevenueCat call carries a timeout signal');
      if (o.rcFail && W.rcCalls > 4) return F.json({ type: 'server_error' }, 503);
      const m = u.slice((RC + '/projects/' + PROJECT + '/customers/').length).match(/^([^/?]+)(\/[a-z]+)?/);
      const acc = real.find((r) => r.id === decodeURIComponent(m[1]));
      assert.ok(acc, 'only real accounts are read: ' + m[1]);
      if (!acc.rc) return F.json({ type: 'resource_missing' }, 404);
      if (!m[2]) return F.json({ object: 'customer', id: acc.id, active_entitlements: { items: [] } });
      if (m[2] === '/subscriptions') return F.json({ items: acc.rc.subs || [] });
      if (m[2] === '/purchases') return F.json({ items: acc.rc.purchases || [] });
    }
    throw new Error('unexpected call ' + method + ' ' + u);
  };
  W.real = real; W.tests = tests;
  return W;
}
const cron = (W, method) => F.call(snap(), { method: method || 'GET', url: '/api/adm-snapshot', headers: { authorization: 'Bearer ' + CRON } }, { data: W.data });

// ------------------------------------------------------------------ F2-2 the daily copy
test('F2-2: the cron run writes one plan row per real account (test accounts out), then one totals row, and answers 204 with no body', withEnv(async () => {
  const W = world();
  const r = await cron(W);
  assert.equal(r.code, 204);
  assert.equal(r.body, '', 'never returns data');
  const plans = W.writes.filter((w) => w.table === 'admin_plan_days').flatMap((w) => w.rows);
  assert.deepEqual(plans.map((p) => p.user_id).sort(), W.real.map((x) => x.id).sort(), 'one row per real account');
  for (const t of W.tests) assert.ok(!plans.some((p) => p.user_id === t.id), 'test account out');
  for (const p of plans) { assert.equal(p.day, TODAY()); assert.deepEqual(Object.keys(p).sort(), ['day', 'expires_at', 'plan', 'store', 'user_id']); }
  assert.ok(!/@/.test(JSON.stringify(W.writes)), 'no e-mail is written');
  assert.deepEqual(W.order, ['admin_plan_days', 'admin_metric_days'], 'plan rows first, the totals row last');
  const tot = W.writes.find((w) => w.table === 'admin_metric_days').rows;
  assert.deepEqual(tot, [{ day: TODAY(), mrr_cents: 3950, currency: 'USD', active_subs: 1, trials: 1, courtesies: 2, real_accounts: 6 }]);
}));

test('F2-2: run twice on the same day: the second answers 204 and calls neither RevenueCat nor writes again', withEnv(async () => {
  const W = world();
  await cron(W);
  const calls = W.rcCalls, writes = W.writes.length;
  const again = await cron(W, 'POST');
  assert.equal(again.code, 204);
  assert.equal(W.rcCalls, calls, 'no RevenueCat call');
  assert.equal(W.writes.length, writes, 'nothing written');
}));

test('F2-2: the panel trigger (admin session, GET) runs it too; without a session or the cron secret → 401 before any call', withEnv(async () => {
  const W = world();
  const p = await F.call(snap(), { method: 'GET', url: '/api/adm-snapshot', headers: F.bearer('viewer') }, { data: W.data });
  assert.equal(p.code, 204);
  assert.equal(p.body, '');
  assert.equal(W.metricDays.length, 1);
  for (const h of [{}, { authorization: 'Bearer wrong-secret-0123456789abcdef' }, { authorization: CRON }]) {
    const r = await F.call(snap(), { method: 'GET', url: '/api/adm-snapshot', headers: h }, { data: W.data });
    assert.equal(r.code, 401);
    assert.equal(r.dataCalls.length, 0);
  }
}));

test('F2-2: the tables missing (migration not applied) → 503, no RevenueCat call, nothing written', withEnv(async () => {
  const W = world({ missing: true });
  const r = await cron(W);
  assert.equal(r.code, 503);
  assert.equal(r.body, '');
  assert.equal(W.rcCalls, 0);
  assert.equal(W.writes.length, 0);
}));

test('F2-2: a RevenueCat failure in the middle → 503 and nothing written (the next call tries again); a failed plan write → no totals row', withEnv(async () => {
  const W = world({ rcFail: true });
  const r = await cron(W);
  assert.equal(r.code, 503);
  assert.equal(W.writes.length, 0);
  const W2 = world({ writeFail: 'admin_plan_days' });
  const r2 = await cron(W2);
  assert.equal(r2.code, 503);
  assert.ok(!W2.order.includes('admin_metric_days'), 'no totals row after a failed plan write');
}));

test('F2-2: keys missing → 503 before any call; retention deletes rows older than 400 days from both tables', withEnv(async () => {
  delete process.env.REVENUECAT_ENTITLEMENT_ID;
  const W = world();
  const r = await cron(W);
  assert.equal(r.code, 503); assert.equal(r.dataCalls.length, 0);
  process.env.REVENUECAT_ENTITLEMENT_ID = ENT;
  const W2 = world();
  await cron(W2);
  const old = new Date(Date.parse(TODAY() + 'T00:00:00Z') - 400 * DAY).toISOString().slice(0, 10);
  assert.deepEqual(W2.deletes.sort(), [F.SB + '/rest/v1/admin_metric_days?day=lt.' + old, F.SB + '/rest/v1/admin_plan_days?day=lt.' + old]);
}));

test('F2-2: source rules: no console, no write key, a bounded pool and a per-call timeout; vercel.json has the 06:00 UTC cron and a maxDuration', () => {
  assert.ok(SNAP_SRC, 'api/adm-snapshot.js exists');
  assert.ok(!/console\./.test(SNAP_SRC));
  assert.ok(!/REVENUECAT_WRITE_KEY/.test(SNAP_SRC));
  assert.match(SNAP_SRC, /AbortSignal\.timeout\(RC_TIMEOUT_MS\)/);
  assert.ok(snap().RC_POOL >= 1 && snap().RC_POOL <= 5, 'small pool');
  assert.match(SNAP_SRC, /require\('\.\/_rcPlan\.js'\)/, 'reuses the 3.2 classification');
  const v = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
  assert.deepEqual(v.crons, [{ path: '/api/adm-snapshot', schedule: '0 6 * * *' }]);
  assert.ok(v.functions['api/adm-snapshot.js'].maxDuration >= 60);
});

// ------------------------------------------------------------------ F2-3 the plan of each example account
test('F2-3: pago, trial, cortesia, vitalício and grátis come out right, with the store and the end', withEnv(async () => {
  const W = world();
  await cron(W);
  const by = Object.fromEntries(W.writes.filter((w) => w.table === 'admin_plan_days').flatMap((w) => w.rows).map((p) => [p.user_id, p]));
  const day = (n) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);
  assert.equal(by[ID(1)].plan, 'pago'); assert.equal(by[ID(1)].store, 'app_store'); assert.equal(by[ID(1)].expires_at.slice(0, 10), day(20));
  assert.equal(by[ID(2)].plan, 'trial'); assert.equal(by[ID(2)].store, 'play_store'); assert.equal(by[ID(2)].expires_at.slice(0, 10), day(3));
  assert.equal(by[ID(3)].plan, 'cortesia'); assert.equal(by[ID(3)].store, 'panel'); assert.equal(by[ID(3)].expires_at.slice(0, 10), day(5));
  assert.deepEqual([by[ID(4)].plan, by[ID(4)].store, by[ID(4)].expires_at], ['vitalicio', null, null]);
  assert.deepEqual([by[ID(5)].plan, by[ID(5)].store, by[ID(5)].expires_at], ['gratis', null, null], 'a customer RevenueCat does not know is free');
  assert.deepEqual([by[ID(6)].plan, by[ID(6)].store], ['cortesia', 'whitelist'], 'the app list is a courtesy, never paying');
}));

test('F2-3: planOf: a paid subscription wins over a trial and a grant; adm-premium still answers the same plan (shared code)', () => {
  const { planOf } = require('../api/_rcPlan.js');
  const e = '2026-12-20T00:00:00.000Z';
  assert.deepEqual(planOf({ sources: [{ kind: 'play_store', expires_at: e, trial: true }, { kind: 'app_store', expires_at: e }, { kind: 'promotional', expires_at: e }] }), { plan: 'pago', store: 'app_store', expires_at: e });
  assert.deepEqual(planOf({ sources: [] }), { plan: 'gratis', store: null, expires_at: null });
  assert.deepEqual(planOf(null), { plan: 'gratis', store: null, expires_at: null });
  assert.equal(require('../api/adm-premium.js').planState, require('../api/_rcPlan.js').planState);
});

// ------------------------------------------------------------------ F2-4 the migration text
test('F2-4: the migration: NOT APPLIED, the two tables as specified, no e-mail or health column, cascade with the account, RLS on, 0 policies, service_role only, 400-day note, rollback', () => {
  assert.ok(MIG, 'migration exists');
  assert.match(MIG, /STATUS: NOT APPLIED/);
  assert.match(MIG, /^begin;$/m); assert.match(MIG, /^commit;$/m);
  const plan = MIG.match(/create table if not exists public\.admin_plan_days \(([\s\S]*?)\n\);/)[1];
  assert.match(plan, /day date not null/);
  assert.match(plan, /user_id uuid not null references auth\.users \(id\) on delete cascade/);
  assert.match(plan, /plan text not null check \(plan in \('pago', 'trial', 'cortesia', 'vitalicio', 'gratis'\)\)/);
  assert.match(plan, /store text/); assert.match(plan, /expires_at timestamptz/);
  assert.match(plan, /primary key \(day, user_id\)/);
  const met = MIG.match(/create table if not exists public\.admin_metric_days \(([\s\S]*?)\n\);/)[1];
  for (const c of ['day date primary key', 'mrr_cents bigint', 'currency text', 'active_subs integer', 'trials integer', 'courtesies integer', 'real_accounts integer', 'created_at timestamptz not null default now()']) assert.ok(met.includes(c), c);
  for (const body of [plan, met]) assert.ok(!/email|dose|biomarker|protocol|weight|lab/i.test(body), 'no e-mail and no health column');
  for (const t of ['admin_plan_days', 'admin_metric_days']) {
    assert.match(MIG, new RegExp('alter table public\\.' + t + ' enable row level security;'));
    assert.match(MIG, new RegExp('revoke all on table public\\.' + t + ' from public, anon, authenticated, service_role;'));
    assert.match(MIG, new RegExp('grant select, insert, update, delete on table public\\.' + t + ' to service_role;'));
  }
  assert.ok(!/create policy/i.test(MIG), '0 policies');
  assert.ok(!/grant [^;]* to (anon|authenticated|public)/i.test(MIG), 'nothing for anon / authenticated');
  assert.match(MIG, /400 days/);
  assert.match(MIG, /-- Rollback[\s\S]*drop table if exists public\.admin_plan_days;[\s\S]*drop table if exists public\.admin_metric_days;/);
  assert.ok(!/(alter|update|insert into|delete from|drop)\s+(table\s+)?auth\./i.test(MIG), 'nothing in the auth schema');
});

test('F2-4/F2-9: admin_accounts gains only the account id (new migration, NOT APPLIED, mirror identical) and the summary never sends those rows', () => {
  const { latestFn, sqlFnIn } = require('./helpers/sqlLatest.js');
  assert.match(MIG_ID, /STATUS: NOT APPLIED/);
  const fn = latestFn('admin_accounts');
  assert.equal(fn, sqlFnIn(SQL, 'admin_accounts'), 'the versioned SQL carries the newest body');
  assert.match(fn, /jsonb_build_object\(\n\s+'id', u\.id,\n\s+'c',/);
  assert.match(MIG_ID, /revoke execute on function public\.admin_accounts\(\) from public, anon, authenticated;/);
  assert.match(MIG_ID, /grant execute on function public\.admin_accounts\(\) to service_role;/);
});

// ------------------------------------------------------------------ server: part=plans and the funnel stops
test('F2-5 server: part=plans answers the last 90 days of copies, the newest day and its plan per account; { missing: true } without the tables; the summary keeps its four calls', async () => {
  F.envOn();
  try {
    const d = (k) => new Date(Date.now() - k * DAY).toISOString().slice(0, 10);
    const data = (u) => {
      if (u.startsWith(F.SB + '/rest/v1/admin_metric_days?')) { assert.match(u, new RegExp('day=gte\\.' + d(89))); return F.json([{ day: d(2), mrr_cents: 1900, currency: 'USD', active_subs: 1, trials: 0, courtesies: 1, real_accounts: 9 }, { day: d(0), mrr_cents: 3900, currency: 'USD', active_subs: 2, trials: 1, courtesies: 1, real_accounts: 10 }]); }
      if (u.startsWith(F.SB + '/rest/v1/admin_plan_days?')) { assert.match(u, new RegExp('day=eq\\.' + d(0))); return F.json([{ user_id: ID(1), plan: 'pago', store: 'app_store', expires_at: '2026-12-20T00:00:00+00:00' }, { user_id: 'bad', plan: 'pago' }]); }
      throw new Error(u);
    };
    const r = await F.call(adm, { url: '/api/adm?part=plans', headers: F.bearer('admin') }, { data });
    assert.equal(r.code, 200);
    const p = r.json.plans;
    assert.equal(p.days.length, 2); assert.equal(p.latest.day, d(0)); assert.equal(p.latest.active_subs, 2);
    assert.deepEqual(p.by_user, { [ID(1)]: { p: 'pago', s: 'app_store', e: '2026-12-20T00:00:00+00:00' } });
    assert.ok(!/@/.test(r.body), 'no e-mail');
    const miss = await F.call(adm, { url: '/api/adm?part=plans', headers: F.bearer('admin') }, { data: () => F.json({ message: 'relation does not exist' }, 404) });
    assert.deepEqual(miss.json.plans, { missing: true });
    const none = await F.call(adm, { url: '/api/adm?part=plans', headers: {} });
    assert.equal(none.code, 401);
  } finally { F.envOff(); }
});

test('F2-9 server: attachFunnelStops marks each Contas row with the steps it reached the one before and not this one; rows without an id join stay untouched', () => {
  const accts = [{ id: ID(1), e: false, o: false, pr: false, d: false }, { id: ID(2), e: true, o: false, pr: true, d: false }, { id: ID(3), e: true, o: true, pr: true, d: true }];
  const rows = [{ id: ID(1) }, { id: ID(2) }, { id: ID(3) }, { id: ID(4) }];
  assert.equal(adm.attachFunnelStops(accts, rows), true);
  assert.deepEqual(rows.map((r) => r.stuck), [[2], [3, 5], [], undefined]);
  const old = [{ id: ID(1) }];
  assert.equal(adm.attachFunnelStops([{ e: true }], old), false, 'admin_accounts without ids (migration not applied)');
  assert.equal(old[0].stuck, undefined);
});

test('F2-9 server: the summary attaches the stops to the Contas rows and still never sends the admin_accounts rows', async () => {
  F.envOn();
  try {
    const now = Date.now(), c = new Date(now - 3 * DAY).toISOString().slice(0, 10);
    const r = await F.call(adm, { headers: F.bearer('admin') }, { data: (u) => (/admin_accounts$/.test(u) ? F.json({ accounts: [{ id: ID(1), c, t: false, e: true, o: false, pr: false, d: false, ev: [], pu: [], ua: [], w: [] }], protocols_live: 0 }) : /admin_accounts_list$/.test(u) ? F.json({ rows: [{ id: ID(1), email: 'a@x.y', created: c }], tests: [] }) : F.json({})) });
    assert.equal(r.dataCalls.length, 4);
    const d = r.json.sources.supabase.data;
    assert.equal(d.accounts, undefined);
    assert.deepEqual(d.accounts_list.rows[0].stuck, [3]);
  } finally { F.envOff(); }
});
