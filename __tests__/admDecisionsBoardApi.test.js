// Admin panel — "Decisões" as a board (founder 2026-12-02, aba 105 "105 A, pode construir e publicar";
// docs/specs/decisoes-quadro.md). Server side: columns, board counts, options always strings, the conversation of a
// card, "Tarefa sua" done by him, order inside a column; the migration text; the session listener. Dummy data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const F = require('./helpers/admAuthFake');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const dec = () => require(path.join(ROOT, 'api/adm-decisions.js'));
const NOW = Date.parse('2026-12-02T20:00:00Z');
const id = (n) => 'bbbbbbbb-bbbb-4bbb-8bbb-' + String(n).padStart(12, '0');

function row(o) {
  return Object.assign({ created_at: '2026-12-01T12:00:00Z', updated_at: '2026-12-01T12:00:00Z', area: 'painel', kind: 'outro', title: 'T', question: 'Q', context: null, founder_said: null, recommendation: null, options: [], links: [], images: [], status: 'pendente', choice: null, note: null, decided_at: null, later_at: null, rework_at: null, executed_at: null, executed_note: null, started_at: null, position: null, source: 't', sort: 0, origem: 'adm' }, o);
}
function world(o) {
  o = o || {};
  const W = {
    rows: [
      row({ id: id(1), sort: 1, created_at: new Date(Date.now() - 864e5).toISOString(), options: [{ key: 'A', label: 'Sim' }, { key: 'B', label: 'Não' }], origem: 'app' }),
      row({ id: id(2), sort: 2, created_at: new Date(Date.now() - 12 * 864e5).toISOString(), origem: 'ads' }), // aguarda, 12 days old → stale
      row({ id: id(3), sort: 3, status: 'aprovado', decided_at: '2026-12-01T13:00:00Z' }), // decidido
      row({ id: id(4), sort: 4, status: 'aprovado', decided_at: '2026-12-01T13:00:00Z', started_at: '2026-12-02T10:00:00Z', origem: 'app' }), // execucao
      row({ id: id(5), sort: 5, status: 'alterando', decided_at: '2026-12-01T13:00:00Z', rework_at: '2026-12-02T09:00:00Z' }), // execucao
      row({ id: id(6), sort: 6, status: 'aprovado', decided_at: '2026-11-30T13:00:00Z', executed_at: '2026-12-01T09:00:00Z' }), // feito
      row({ id: id(7), sort: 7, status: 'depois', later_at: '2026-12-01T09:00:00Z', kind: 'tarefa' }), // depois
    ],
    messages: [
      { id: 1, decision_id: id(1), at: '2026-12-02T10:00:00Z', author: 'app', body: 'Pergunta da sessão', read_at: null },
      { id: 2, decision_id: id(1), at: '2026-12-02T11:00:00Z', author: 'evandro', body: 'Resposta dele', read_at: null },
      { id: 3, decision_id: id(3), at: '2026-12-02T11:00:00Z', author: 'adm', body: 'Lida', read_at: '2026-12-02T12:00:00Z' },
    ],
    rpc: [],
  };
  W.data = (url, body, init) => {
    const u = new URL(url);
    const method = String((init && init.method) || 'GET').toUpperCase();
    const fn = u.pathname.replace('/rest/v1/rpc/', '');
    if (u.pathname.startsWith('/rest/v1/rpc/')) {
      W.rpc.push([fn, body]);
      if (fn === 'founder_decision_message_add') {
        if (o.msgLimit) return F.json({ state: 'limited', retry_after: 300 });
        if (!W.rows.find((r) => r.id === body.p_id)) return F.json({ state: 'unknown' });
        return F.json({ state: 'saved', id: 9, at: '2026-12-02T20:00:00Z' });
      }
      if (fn === 'founder_decision_messages_seen') { W.messages.forEach((m) => { if (m.decision_id === body.p_id && m.author !== 'evandro') m.read_at = 'now'; }); return F.json(null); }
      if (fn === 'founder_decision_done') {
        const r = W.rows.find((x) => x.id === body.p_id);
        if (!r) return F.json({ state: 'unknown' });
        if (r.kind !== 'tarefa') return F.json({ state: 'bad_transition' });
        return F.json({ state: 'saved', id: r.id, executed_at: '2026-12-02T20:00:00Z' });
      }
      if (fn === 'founder_decision_order') return F.json(W.rows.find((x) => x.id === body.p_id) ? { state: 'saved' } : { state: 'unknown' });
      if (fn === 'founder_decision_ping') return F.json({ state: 'sent', at: 'x', origem: null });
      return F.json({ message: 'unexpected rpc ' + fn }, 500);
    }
    if (u.pathname === '/rest/v1/founder_decisions' && method === 'GET') {
      let out = W.rows.slice();
      const q = u.searchParams.get('id');
      if (q) out = out.filter((x) => 'eq.' + x.id === q);
      return F.json(JSON.parse(JSON.stringify(out)));
    }
    if (u.pathname === '/rest/v1/founder_decision_messages' && method === 'GET') {
      if (o.noMessages) return F.json({ code: 'PGRST205' }, 404);
      let out = W.messages.slice();
      const q = u.searchParams.get('decision_id');
      if (q) out = out.filter((x) => 'eq.' + x.decision_id === q);
      return F.json(JSON.parse(JSON.stringify(out)));
    }
    if (u.pathname === '/rest/v1/founder_decision_pings') return F.json([]);
    return F.json({ message: 'unexpected ' + method + ' ' + u.pathname }, 500);
  };
  return W;
}
function withEnv(fn) { return async () => { F.envOn(); try { await fn(); } finally { F.envOff(); } }; }
const ADMIN = () => Object.assign({}, F.bearer('admin', { totpS: 30 }), F.ORIGIN);
const get = (W, q) => F.call(dec(), { method: 'GET', url: '/api/adm-decisions' + (q || ''), headers: F.bearer('admin') }, { data: W.data, now: NOW });
const post = (W, body, h) => F.call(dec(), { method: 'POST', url: '/api/adm-decisions', headers: h || ADMIN(), body }, { data: W.data, now: NOW });

test('QD-2: every card carries its column; board counts over all cards and per session; options always strings; stale after 7 days in Aguarda; message count and unread', withEnv(async () => {
  const W = world();
  const r = await get(W);
  assert.equal(r.code, 200, r.body);
  const col = (n) => r.json.items.find((x) => x.id === id(n)).column;
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map(col), ['aguarda', 'aguarda', 'decidido', 'execucao', 'execucao', 'feito', 'depois']);
  assert.deepEqual(r.json.board, { aguarda: 2, decidido: 1, execucao: 2, feito: 1, depois: 1 });
  assert.deepEqual(r.json.board_by_origem.app, { aguarda: 1, decidido: 0, execucao: 1, feito: 0, depois: 0 });
  assert.deepEqual(r.json.board_by_origem.ads, { aguarda: 1, decidido: 0, execucao: 0, feito: 0, depois: 0 });
  assert.deepEqual(r.json.items.find((x) => x.id === id(1)).options, ['A) Sim', 'B) Não'], '{key,label} options become "A) Sim"');
  assert.equal(r.json.items.find((x) => x.id === id(2)).stale, true);
  assert.equal(r.json.items.find((x) => x.id === id(1)).stale, false);
  const one = r.json.items.find((x) => x.id === id(1));
  assert.equal(one.messages_count, 2); assert.equal(one.unread, 1, 'only the session message he has not seen');
  assert.equal(r.json.items.find((x) => x.id === id(3)).unread, 0);
  assert.equal(r.json.items.find((x) => x.id === id(4)).started_at, '2026-12-02T10:00:00Z');
  assert.ok(r.json.counts && r.json.by_origem, 'the old counts stay for the badge');
}));

test('QD-2: without the messages table the board still loads (counts 0)', withEnv(async () => {
  const r = await get(world({ noMessages: true }));
  assert.equal(r.code, 200);
  assert.ok(r.json.items.every((x) => x.messages_count === 0 && x.unread === 0));
}));

test('QD-5: GET ?id= brings the conversation in order and marks the sessions\' messages seen', withEnv(async () => {
  const W = world();
  const r = await get(W, '?id=' + id(1));
  assert.equal(r.code, 200, r.body);
  assert.deepEqual(r.json.messages.map((m) => [m.author, m.body]), [['app', 'Pergunta da sessão'], ['evandro', 'Resposta dele']]);
  assert.ok(r.json.messages.every((m) => Object.keys(m).sort().join() === 'at,author,body,id'));
  assert.ok(W.rpc.some(([fn, b]) => fn === 'founder_decision_messages_seen' && b.p_id === id(1)));
  assert.deepEqual(r.json.item.options, ['A) Sim', 'B) Não']);
}));

test('QD-5: POST message — through founder_decision_message_add with the admin as actor; 1..4000 characters; unknown 404; rate 429; same write rule as a save', withEnv(async () => {
  const W = world();
  const ok = await post(W, { action: 'message', id: id(1), body: '  Em inglês fica "reconstitute"?\nObrigado  ' });
  assert.equal(ok.code, 200, ok.body); assert.equal(ok.json.state, 'saved');
  const call = W.rpc.find(([fn]) => fn === 'founder_decision_message_add');
  assert.deepEqual(call[1], { p_id: id(1), p_actor: F.USERS.admin.id, p_body: 'Em inglês fica "reconstitute"?\nObrigado' });
  for (const b of [{ action: 'message', id: id(1), body: '' }, { action: 'message', id: id(1), body: 'x'.repeat(4001) }, { action: 'message', id: 'nope', body: 'oi' }, { action: 'message', id: id(1), body: 'a\u0007b' }, { action: 'message', id: id(1), body: 'oi', extra: 1 }]) {
    assert.equal((await post(W, b)).code, 400, JSON.stringify(b).slice(0, 80));
  }
  assert.equal((await post(W, { action: 'message', id: id(1), body: 'x'.repeat(4000) })).code, 200);
  assert.equal((await post(W, { action: 'message', id: id(99), body: 'oi' })).code, 404);
  assert.equal((await post(world({ msgLimit: true }), { action: 'message', id: id(1), body: 'oi' })).code, 429);
  assert.equal((await post(W, { action: 'message', id: id(1), body: 'oi' }, F.bearer('admin', { totpS: 30 }))).code, 403, 'no Origin');
  assert.equal((await post(W, { action: 'message', id: id(1), body: 'oi' }, Object.assign({}, F.bearer('admin', { totpS: 3600 }), F.ORIGIN))).code, 401, 'step-up');
}));

test('QD-3: POST done only for "Tarefa sua" (409 otherwise); POST order sets the position; bad position 400', withEnv(async () => {
  const W = world();
  assert.equal((await post(W, { action: 'done', id: id(7) })).code, 200);
  assert.equal((await post(W, { action: 'done', id: id(1) })).code, 409);
  assert.equal((await post(W, { action: 'done', id: id(99) })).code, 404);
  const o = await post(W, { action: 'order', id: id(1), position: 1.5 });
  assert.equal(o.code, 200, o.body);
  assert.deepEqual(W.rpc.find(([fn]) => fn === 'founder_decision_order')[1], { p_id: id(1), p_actor: F.USERS.admin.id, p_position: 1.5 });
  for (const p of ['1', null, Infinity, 1e12]) assert.equal((await post(W, { action: 'order', id: id(1), position: p })).code, 400, String(p));
  assert.equal((await post(W, { action: 'ping' })).code, 200, 'ping still works');
}));

test('QD-8 SQL: the board migration — messages table RLS on, no policy, service_role SELECT only; the notice carries no text; channel by key only; applied after aba 105', () => {
  const sql = read('supabase/migrations/20261202000000_founder_decisions_quadro.sql');
  assert.match(sql, /STATUS: APPLIED 2026-12-02/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /grant select on table public\.founder_decision_messages to service_role/);
  assert.doesNotMatch(sql, /create policy/i);
  const notify = sql.slice(sql.indexOf('function public.founder_decision_notify'), sql.indexOf('$$;', sql.indexOf('function public.founder_decision_notify')));
  assert.match(notify, /jsonb_build_object\('id', d\.id, 'sort', d\.sort, 'origem', d\.origem, 'event', p_event, 'at', now\(\)\)/);
  assert.doesNotMatch(notify, /title|question|context|body|note|choice/);
  assert.match(sql, /grant execute on function public\.founder_decisions_channel\(text\) to anon/);
  for (const f of ['founder_decision_message_add', 'founder_decision_done', 'founder_decision_order', 'founder_decision_messages_seen']) {
    assert.match(sql, new RegExp('grant execute on function public\\.' + f + '\\([^)]*\\) to service_role;'));
    assert.doesNotMatch(sql, new RegExp('grant execute on function public\\.' + f + '\\([^)]*\\) to (anon|authenticated)'));
  }
});

test('QD-7: the listener prints one line per notice, never the key or the channel, and ignores other frames', async () => {
  const L = await import(path.join(ROOT, 'scripts/ouvinte-decisoes.mjs'));
  const f = (p) => ({ event: 'broadcast', topic: 'realtime:fd-secret', payload: { event: 'decisao', payload: p } });
  assert.equal(L.lineFor(f({ id: id(1), sort: 105, origem: 'adm', event: 'resposta', at: '2026-12-02T22:14:11Z' }), 'adm'), 'decisao adm nº 105 resposta ' + id(1) + ' 2026-12-02T22:14:11Z');
  assert.equal(L.lineFor(f({ id: id(1), sort: 7, origem: 'adm', event: 'mensagem', at: 'x' }), 'adm'), 'decisao adm nº 7 mensagem ' + id(1) + ' x');
  assert.equal(L.lineFor(f({ event: 'aviso', origem: null, at: 'x' }), 'adm'), 'aviso todas x');
  assert.equal(L.lineFor(f({ event: 'outra' }), 'adm'), null);
  // Nina's inbox (Ads, 02/12) uses the ads channel with id "nina:<id>" and no sort: its own line, never "nº 0".
  assert.equal(L.lineFor(f({ id: 'nina:42', sort: null, origem: 'ads', event: 'mensagem', at: 'x' }), 'ads'), 'nina ads mensagem nina:42 x');
  assert.equal(L.lineFor(f({ id: 'nina:42', origem: 'ads', event: 'nina', at: 'x' }), 'ads'), 'nina ads mensagem nina:42 x');
  assert.equal(L.lineFor({ event: 'phx_reply', payload: {} }, 'adm'), null);
  assert.equal(L.lineFor(f({ id: '$(rm -rf)\n', sort: 'x', origem: 'adm', event: 'resposta', at: 'a\nb' }), 'adm').includes('\n'), false, 'no control characters reach the session');
  const src = read('scripts/ouvinte-decisoes.mjs');
  assert.doesNotMatch(src, /say\([^)]*\b(key|topic)\b[^)]*\)/, 'never prints the key or the channel');
  assert.match(L.joinMessage('fd-x', 1), /"private":false/);
  const out = [];
  assert.equal(await L.main(['/nonexistent/key'], (s) => out.push(s)), 1);
  assert.deepEqual(out, ['ouvinte parado: sem o arquivo da chave']);
});
