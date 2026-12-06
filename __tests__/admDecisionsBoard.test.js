// Admin panel — "Decisões" as a board (Kanban), the PAGE side (founder 2026-12-02, aba nº 105: "105 A, pode construir
// e publicar"). Spec and acceptance rows: docs/specs/decisoes-quadro.md (QD-2, QD-3, QD-4, QD-5, QD-9, QD-10, QD-11).
// Approved design: docs/specs/desenhos/decisoes-quadro.html. The page is web/adm-decisions.js, run here in a box with
// a fake DTADM bridge (no network, no DOM): every write is checked as the request it sends.
// The page rules of the old list kept their intent here: DC5 (6 languages, no emoji, formal Portuguese, panel tokens,
// escaped texts, https links only), DC6 (read only while being changed or carried out), DC7 (segmented by session =
// now the "Ver" switch), DL3 ("Tarefa sua", keep for later / back), DA3 (Atualizar, Avisar as sessões, Novidades).
// The server side is in admDecisionsBoardApi.test.js (main session). Dummy data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const SRC = () => read('web/adm-decisions.js');
const LANGS = ['en', 'es', 'pt', 'fr', 'de', 'it'];
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F000}-\u{1F2FF}]/u;
const DAY = 864e5;
const NOW = Date.parse('2026-12-02T18:00:00Z');
const iso = (msAgo) => new Date(NOW - msAgo).toISOString();
const LIST = '/api/adm-decisions';
const id = (n) => 'cccccccc-cccc-4ccc-8ccc-' + String(n).padStart(12, '0');

function memStore() { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; }, _m: m }; }
const doc = { getElementById: () => null, querySelectorAll: () => [], body: { contains: () => false }, head: { appendChild() {} }, createElement: () => ({}), addEventListener() {}, documentElement: {} };
// Loads the page in a box with a fake bridge. reply(m, b, p) answers each API call.
function boot(o) {
  o = o || {};
  const calls = [], toasts = [];
  const win = { DTADM: {
    api: (m, b, p) => { calls.push({ m, b, p: p || '' }); return Promise.resolve(o.reply ? o.reply(m, b, p || '') : { status: 200, j: {} }); },
    needsStepUp: () => !!o.stepUp, openStepUp: (f) => { calls.push({ m: 'STEPUP' }); f(); }, toast: (m, k) => toasts.push([m, k]),
    lang: () => o.lang || 'en', isMobile: () => !!o.mob, openExternal() {}, expired() {}, noauth() {},
  } };
  if (o.store !== undefined) win.localStorage = o.store;
  new Function('window', 'document', SRC())(win, doc);
  win.DCTab._state.now = NOW;
  return { win, calls, toasts, st: win.DCTab._state, D: win.DCTab };
}
const tick = () => new Promise((r) => setTimeout(r, 0));
const settle = async () => { for (let i = 0; i < 6; i++) await tick(); };

// One card per situation, across the three sessions.
function item(n, x) {
  return Object.assign({ id: id(n), sort: n, origem: 'app', area: 'app', kind: 'texto', title: 'Card ' + n, question: 'Question ' + n, context: null, options: [], links: [], images: [],
    status: 'pendente', choice: null, note: null, decided_at: null, later_at: null, rework_at: null, executed_at: null, executed_note: null, started_at: null, position: null,
    created_at: iso(DAY), updated_at: iso(DAY), messages_count: 0, unread: 0, stale: false }, x);
}
function board() {
  return [
    item(105, { origem: 'adm', title: 'Quadro de decisões', messages_count: 1 }),
    item(201, { origem: 'app', title: 'Verbo para preparar o frasco', options: ['A) Reconstituir', 'B) Diluir', 'C) Misturar'], messages_count: 2, unread: 1 }),
    item(63, { origem: 'ads', title: 'Consulta com o advogado', created_at: iso(9 * DAY), stale: true }),
    item(70, { origem: 'ads', status: 'aprovado', choice: 'A) Refazer os 192 vídeos', decided_at: iso(DAY / 2), options: ['A) Refazer os 192 vídeos', 'B) Manter'] }),
    item(184, { origem: 'app', status: 'recusado', decided_at: iso(DAY / 3) }),
    item(71, { origem: 'ads', status: 'aprovado', decided_at: iso(DAY), started_at: iso(DAY / 4) }),
    item(176, { origem: 'app', status: 'alterando', decided_at: iso(2 * DAY), rework_at: iso(DAY) }),
    item(104, { origem: 'adm', status: 'aprovado', decided_at: iso(3 * DAY), executed_at: iso(DAY), executed_note: 'No ar.' }),
    item(69, { origem: 'ads', status: 'aprovado', decided_at: iso(30 * DAY), executed_at: iso(20 * DAY), executed_note: 'Antigo.' }),
    item(80, { origem: 'adm', kind: 'tarefa', status: 'depois', later_at: iso(DAY), note: 'Faço com o Fold.' }),
    item(78, { origem: 'adm', kind: 'tarefa', status: 'pendente', title: 'Criar a chave do assistente' }),
  ];
}
// The list the server sends (column computed by the server; board counts over all items).
function listReply(items) {
  const COLS = ['aguarda', 'decidido', 'execucao', 'feito', 'depois'];
  const col = (r) => (r.executed_at ? 'feito' : r.status === 'pendente' ? 'aguarda' : r.status === 'depois' ? 'depois' : r.status === 'alterando' || r.started_at ? 'execucao' : 'decidido');
  const z = () => Object.fromEntries(COLS.map((c) => [c, 0]));
  const b = z(), bo = { app: z(), adm: z(), ads: z(), website: z() };
  const out = items.map((r) => Object.assign({}, r, { column: col(r) }));
  out.forEach((r) => { b[r.column]++; bo[r.origem][r.column]++; });
  return { items: out, counts: {}, by_origem: {}, board: b, board_by_origem: bo, last_ping_at: iso(3600e3), generated_at: new Date(NOW).toISOString() };
}
function withBoard(o) { const B = boot(o); B.st.data = listReply(board()); return B; }
const cardIds = (h) => [...h.matchAll(/class="dc-k [^"]*"[^>]*data-id="([^"]+)"/g)].map((m) => Number(m[1].slice(-12)));
function colHtml(h, col) { const m = h.match(new RegExp('<div class="dc-col[^"]*" data-col="' + col + '"[\\s\\S]*?(?=<div class="dc-col|<\\/div><!--board-->)')); return m ? m[0] : ''; }

// ------------------------------------------------------------------ QD-10 / DC5: labels, language, tokens
test('QD-10 / DC5: labels in 6 languages with the same keys, no emoji, formal Portuguese, the approved board words', () => {
  const { win } = boot();
  const T = win.DC_T;
  assert.deepEqual(Object.keys(T).sort(), LANGS.slice().sort());
  const en = Object.keys(T.en).sort();
  for (const l of LANGS) {
    assert.deepEqual(Object.keys(T[l]).sort(), en, l + ' parity');
    for (const [k, v] of Object.entries(T[l])) {
      assert.ok(typeof v === 'string' && v.length, l + ' ' + k);
      assert.ok(!EMOJI.test(v), 'emoji ' + l + ' ' + k);
      assert.deepEqual((v.match(/\{[a-z]+\}/g) || []).sort(), (T.en[k].match(/\{[a-z]+\}/g) || []).sort(), 'placeholders ' + l + ' ' + k);
    }
  }
  const P = T.pt;
  assert.ok(!/\b(você|vocês|a gente|dá para|deu para)\b/i.test(JSON.stringify(P)), 'formal Portuguese');
  assert.equal(P.col_aguarda, 'Aguarda o senhor'); assert.equal(P.col_decidido, 'Decidido'); assert.equal(P.col_execucao, 'Em execução'); assert.equal(P.col_feito, 'Feito'); assert.equal(P.col_depois, 'Guardado para depois');
  assert.equal(P.ver, 'Ver'); assert.equal(P.o_all, 'Tudo'); assert.equal(P.o_app, 'App'); assert.equal(P.o_ads, 'Ads'); assert.equal(P.o_adm, 'Painel');
  assert.equal(P.approve_opt, 'Aprovar {o}'); assert.equal(P.refuse, 'Recusar'); assert.equal(P.adjust, 'Precisa ajustar'); assert.equal(P.later, 'Guardar para depois');
  assert.equal(P.move, 'Mover'); assert.equal(P.k_tarefa, 'Tarefa sua'); assert.equal(P.stale, 'parado há {n} dias'); assert.equal(P.more, 'Ver mais ({n})');
  assert.equal(P.e_sessions, 'Em execução e Feito são das sessões.'); assert.equal(P.h_thread, 'Conversa do cartão'); assert.equal(P.wait_pill, 'Aguarda o senhor · {n}');
  assert.equal(P.refresh, 'Atualizar'); assert.equal(P.ping_all, 'Avisar as sessões'); assert.equal(P.ping_one, 'Avisar {s}');
  assert.equal(P.h_question, 'O que decidir'); assert.equal(P.h_said, 'O que o senhor disse'); assert.equal(P.h_rec, 'Recomendação do Claude');
  assert.match(P.mic_hint, /microfone do teclado/);
});

test('QD-10 / DC5: styles use the panel tokens only (the session colours live in their own block), long texts escaped, links https only', () => {
  const src = SRC();
  const style = src.match(/var STYLE = ([\s\S]*?);\n/)[1];
  assert.ok(!/#[0-9a-fA-F]{3,8}\b|rgba?\(|:\s*(white|black)\b/.test(style), 'no literal colour in the tab styles');
  assert.match(style, /var\(--dc-c\)/, 'the card stripe and tag use the session token');
  assert.match(style, /\.dcm \.dc-mv\{[^}]*min-height:36px/, 'Mover big enough on the phone');
  assert.match(style, /white-space:pre-wrap/, 'line breaks kept');
  const { win, D, st } = boot();
  const evil = '<img src=x onerror=alert(1)>';
  st.data = listReply([item(1, { title: evil, question: evil })]);
  assert.ok(!D._board().includes(evil), 'card title and line escaped');
  st.sel = id(1); st.det = item(1, { title: evil, context: evil, founder_said: evil, recommendation: evil, links: [{ label: 'ok', url: 'https://claude.ai/x' }, { label: 'bad', url: 'javascript:alert(1)' }] });
  st.msgs = [{ id: 'm1', at: iso(60e3), author: 'app', body: evil }]; st.draft = { choice: null, note: '' };
  const s = D._sheet();
  assert.ok(!s.includes(evil), 'every text in the open card escaped');
  assert.ok(s.includes('https://claude.ai/x') && !s.includes('javascript:'), 'only https links');
  assert.equal(win.DCTab._safeUrl('http://x.y'), null); assert.equal(win.DCTab._safeUrl('data:text/html,1'), null);
});

// ------------------------------------------------------------------ QD-9: session colours
test('QD-9: App, Ads and Painel colours defined for Noite and Dia; tag text on its tint and the stripe pass contrast on the card; the tag always carries the name', () => {
  const src = SRC();
  const block = src.match(/var COLORS = ([\s\S]*?);\n/)[1];
  const night = block.match(/:root\{([^}]*)\}/)[1], day = block.match(/:root\[data-theme="light"\]\{([^}]*)\}/)[1];
  const html = read('web/adm.html');
  const surf = { night: html.match(/:root\{[\s\S]*?--surface:(#[0-9A-Fa-f]{6})/)[1], day: html.match(/:root\[data-theme="light"\]\{[\s\S]*?--surface:(#[0-9A-Fa-f]{6})/)[1] };
  const hex = (x) => [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16));
  const lum = (c) => { const a = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  for (const [name, css] of [['night', night], ['day', day]]) {
    const s = hex(surf[name]);
    for (const o of ['app', 'ads', 'adm']) {
      const c = css.match(new RegExp('--dc-' + o + ':(#[0-9A-Fa-f]{6})'));
      const tint = css.match(new RegExp('--dc-' + o + '-t:rgba\\((\\d+),(\\d+),(\\d+),([.\\d]+)\\)'));
      assert.ok(c && tint, name + ' ' + o + ' defined');
      const col = hex(c[1]), a = Number(tint[4]);
      const bg = col.map((v, i) => a * Number(tint[i + 1]) + (1 - a) * s[i]);
      assert.ok(ratio(col, bg) >= 4.5, name + ' ' + o + ' tag text ' + ratio(col, bg).toFixed(2));
      assert.ok(ratio(col, s) >= 3, name + ' ' + o + ' stripe');
    }
  }
  const { D, st } = boot({ lang: 'pt' });
  st.data = listReply(board());
  const h = D._board();
  for (const [o, n] of [['app', 'App'], ['ads', 'Ads'], ['adm', 'Painel']]) assert.ok(new RegExp('class="dc-k dc-o-' + o + '[^"]*"[\\s\\S]*?<span class="dc-tag">' + n + '</span>').test(h), 'tag with the name for ' + o);
});

// ------------------------------------------------------------------ QD-2: columns
test('QD-2: five columns in order; each card in the column of its status (the server column first, the status when absent); Feito shows 14 days with "Ver mais (N)"', () => {
  const { D, st } = withBoard();
  const c = D._colOf;
  assert.equal(c({ status: 'pendente' }), 'aguarda');
  assert.equal(c({ status: 'aprovado' }), 'decidido'); assert.equal(c({ status: 'ajustar' }), 'decidido'); assert.equal(c({ status: 'recusado' }), 'decidido');
  assert.equal(c({ status: 'aprovado', started_at: 'x' }), 'execucao'); assert.equal(c({ status: 'alterando' }), 'execucao');
  assert.equal(c({ status: 'aprovado', executed_at: 'x' }), 'feito'); assert.equal(c({ status: 'depois' }), 'depois');
  assert.equal(c({ status: 'pendente', column: 'decidido' }), 'decidido', 'the server column wins');
  const h = D._board();
  assert.deepEqual([...h.matchAll(/data-col="([a-z]+)"/g)].map((m) => m[1]), ['aguarda', 'decidido', 'execucao', 'feito', 'depois']);
  assert.deepEqual(cardIds(colHtml(h, 'aguarda')).sort((a, b) => a - b), [63, 78, 105, 201]);
  assert.deepEqual(cardIds(colHtml(h, 'decidido')).sort((a, b) => a - b), [70, 184]);
  assert.deepEqual(cardIds(colHtml(h, 'execucao')).sort((a, b) => a - b), [71, 176]);
  assert.deepEqual(cardIds(colHtml(h, 'feito')), [104], 'only the last 14 days');
  assert.deepEqual(cardIds(colHtml(h, 'depois')), [80]);
  assert.match(colHtml(h, 'feito'), /data-a="more"[^>]*>See more \(1\)</);
  st.moreFeito = true;
  assert.deepEqual(cardIds(colHtml(D._board(), 'feito')), [104, 69], 'expanded, newest first');
  assert.match(h, /class="dc-wait">Waiting for you · 4</);
  assert.equal(D.pending(), 4, 'tab badge = cards waiting for him, all sessions');
});

test('QD-2: card footer — his choice when decided, "Tarefa sua", message count with the gold dot, "parado há N dias", "começado", "feito"; one line of context', () => {
  const { D, st } = withBoard({ lang: 'pt' });
  const card = (n) => D._card(st.data.items.find((r) => r.sort === n));
  assert.match(card(70), /class="dc-ans">A\) Refazer os 192 vídeos</);
  assert.match(card(184), /class="dc-ans">Recusado</);
  assert.match(card(78), /class="dc-yours">Tarefa sua</);
  assert.match(card(201), /class="dc-msg new"[^>]*>[\s\S]*?2<\/span>/, 'unread = gold dot');
  assert.match(card(105), /class="dc-msg"[^>]*>[\s\S]*?1<\/span>/, 'read = no dot');
  assert.ok(!/dc-msg/.test(card(63)), 'no count when no message');
  assert.match(card(63), /class="dc-stale">parado há 9 dias</);
  assert.match(card(71), /começado hoje \d\d:\d\d/);
  assert.match(card(104), /class="dc-ok">feito \d\d\/\d\d</);
  assert.match(card(201), /class="dc-kc">Question 201</);
  assert.match(card(201), /nº 201/);
});

test('QD-2: order inside a column follows position (then nº); Feito by date', () => {
  const { D, st } = boot();
  st.data = listReply([item(5, {}), item(3, { position: 9.5 }), item(9, { position: 1 }), item(7, {})]);
  assert.deepEqual(D._colItems('aguarda').map((r) => r.sort), [9, 5, 7, 3]);
});

// ------------------------------------------------------------------ QD-11: the "Ver" switch
test('QD-11: "Ver" = Tudo · App · Ads · Painel (· Website, card adm 111) with what he owes each one; the whole board follows; remembered on this device', async () => {
  const store = memStore();
  const { D, st, win } = withBoard({ lang: 'pt', store });
  let h = D._board();
  const seg = h.match(/<div class="dc-seg"[\s\S]*?<\/div>/)[0];
  assert.deepEqual([...seg.matchAll(/data-a="ver" data-v="([a-z]*)"/g)].map((m) => m[1]), ['', 'app', 'ads', 'adm', 'website']);
  assert.deepEqual([...seg.matchAll(/<b>(\d+)<\/b>/g)].map((m) => m[1]), ['4', '1', '1', '2', '0'], 'cards waiting for him per session');
  assert.match(seg, />Tudo </); assert.match(seg, />Painel </);
  st.ver = 'ads';
  h = D._board();
  assert.deepEqual(cardIds(h).sort((a, b) => a - b), [63, 70, 71], 'only Ads cards on the whole board (69 is behind Ver mais)');
  assert.match(h, /class="dc-wait">Aguarda o senhor · 1</, 'the waiting count follows');
  assert.match(colHtml(h, 'decidido'), /<small>1<\/small>/, 'column counts follow');
  assert.match(colHtml(h, 'depois'), /Nenhum cartão da sessão Ads aqui/);
  assert.equal(D.pending(), 4, 'the tab badge stays the total');
  // a click on the switch is remembered on this device and read back on the next load
  win.DCTab._click('ver', 'adm');
  assert.equal(st.ver, 'adm');
  assert.equal(store._m.dt_adm_dc_ver, 'adm');
  const again = boot({ store });
  assert.equal(again.st.ver, 'adm', 'read back on the next opening');
  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() {} };
  const b2 = boot({ store: broken });
  assert.equal(b2.st.ver, '', 'blocked storage = Tudo, nothing breaks');
  b2.win.DCTab._click('ver', 'app'); assert.equal(b2.st.ver, 'app');
});

// ------------------------------------------------------------------ QD-3: moving cards
test('QD-3: Aguarda → Decidido opens the card to choose and writes nothing; Aguarda or Decidido (not started) → Depois and Depois → Aguarda move straight away', async () => {
  const reply = (m, b, p) => (m === 'PATCH' ? { status: 200, j: { ok: true, id: b.id, status: b.status, choice: b.choice, note: b.note, decided_at: null, later_at: b.status === 'depois' ? iso(0) : null } } : m === 'GET' && /\?id=/.test(p) ? { status: 200, j: { item: board().find((r) => p.includes(r.id)), messages: [] } } : { status: 200, j: listReply(board()) });
  const B = withBoard({ reply });
  const by = (n) => B.st.data.items.find((r) => r.sort === n);
  assert.equal(B.D._verdict(by(201), 'decidido'), 'sheet');
  await B.D._perform(by(201).id, 'decidido'); await settle();
  assert.equal(B.st.sel, by(201).id, 'the card opens'); assert.equal(B.st.choose, true, 'with the hint to choose');
  assert.ok(!B.calls.some((c) => c.m === 'PATCH'), 'never approves on a drop');
  B.calls.length = 0; B.st.sel = null;
  await B.D._perform(by(105).id, 'depois'); await settle();
  assert.deepEqual(B.calls.find((c) => c.m === 'PATCH').b, { id: by(105).id, status: 'depois', choice: null, note: null });
  assert.ok(B.calls.some((c) => c.m === 'GET' && c.p === LIST), 'the board is reloaded after the write');
  B.calls.length = 0;
  B.st.data = listReply(board());
  await B.D._perform(by(70).id, 'depois'); await settle();
  assert.deepEqual(B.calls.find((c) => c.m === 'PATCH').b, { id: by(70).id, status: 'depois', choice: 'A) Refazer os 192 vídeos', note: null }, 'his answer travels with it');
  B.calls.length = 0;
  B.st.data = listReply(board());
  await B.D._perform(by(80).id, 'aguarda'); await settle();
  assert.deepEqual(B.calls.find((c) => c.m === 'PATCH').b, { id: by(80).id, status: 'pendente', choice: null, note: 'Faço com o Fold.' });
});

test('QD-3: Em execução and Feito belong to the sessions — the card goes back with a short notice, nothing written; a "Tarefa sua" can go to Feito (POST done)', async () => {
  const reply = (m, b) => (m === 'POST' && b.action === 'done' ? { status: 200, j: { state: 'saved', executed_at: iso(0) } } : { status: 200, j: listReply(board()) });
  const B = withBoard({ reply, lang: 'pt' });
  const by = (n) => B.st.data.items.find((r) => r.sort === n);
  for (const [n, to] of [[201, 'execucao'], [201, 'feito'], [70, 'execucao'], [70, 'feito'], [71, 'depois'], [176, 'aguarda'], [104, 'aguarda']]) {
    B.calls.length = 0; B.toasts.length = 0;
    await B.D._perform(by(n).id, to); await settle();
    assert.equal(B.calls.length, 0, n + ' → ' + to + ' writes nothing');
    assert.ok(B.toasts.length === 1, n + ' → ' + to + ' says why');
  }
  B.toasts.length = 0; await B.D._perform(by(201).id, 'feito');
  assert.equal(B.toasts[0][0], 'Em execução e Feito são das sessões.');
  B.toasts.length = 0; await B.D._perform(by(184).id, 'aguarda');
  assert.equal(B.toasts[0][0], 'Este cartão não pode ir para essa coluna.');
  B.calls.length = 0;
  await B.D._perform(by(78).id, 'feito'); await settle();
  assert.deepEqual(B.calls.find((c) => c.m === 'POST').b, { action: 'done', id: by(78).id });
  assert.deepEqual(B.D._moves(by(201)), ['decidido', 'depois']);
  assert.deepEqual(B.D._moves(by(78)), ['decidido', 'feito', 'depois'], 'a task of his can be marked done');
  assert.deepEqual(B.D._moves(by(70)), ['depois']);
  assert.deepEqual(B.D._moves(by(71)), [], 'started: his answer stays, the session owns it');
  assert.deepEqual(B.D._moves(by(80)), ['aguarda', 'decidido', 'feito']);
});

test('QD-3: reordering inside a column = POST order with a position between the neighbours (top and bottom too); Feito is not reordered', async () => {
  const B = boot({ reply: () => ({ status: 200, j: { state: 'saved' } }) });
  B.st.data = listReply([item(1, { position: 10 }), item(2, { position: 20 }), item(3, { position: 30 })]);
  const P = (i, before) => B.D._reorderPos(B.D._colItems('aguarda'), id(i), before == null ? null : id(before));
  assert.equal(P(3, 2), 15, 'between 1 and 2'); assert.equal(P(1, null), 31, 'to the end'); assert.equal(P(3, 1), 9, 'to the top');
  assert.equal(P(2, 3), null, 'same place: nothing to do'); assert.equal(P(1, 2), null);
  await B.D._reorder(id(3), id(2)); await settle();
  assert.deepEqual(B.calls.find((c) => c.m === 'POST').b, { action: 'order', id: id(3), position: 15 });
  assert.deepEqual(B.D._colItems('aguarda').map((r) => r.sort), [1, 3, 2], 'shown at once in the new place');
  B.calls.length = 0;
  B.st.data = listReply([item(4, { status: 'aprovado', executed_at: iso(DAY) }), item(5, { status: 'aprovado', executed_at: iso(2 * DAY) })]);
  await B.D._reorder(id(5), id(4)); await settle();
  assert.equal(B.calls.length, 0, 'Feito keeps the date order');
});

test('QD-3: a refused write puts the card back and says why (409 transition, 429 rate); the step-up is asked before a write when due', async () => {
  let n = 0;
  const B = withBoard({ stepUp: true, reply: (m) => (m === 'PATCH' ? (n++ ? { status: 429, j: { error: 'rate', retry_after: 120 } } : { status: 409, j: { error: 'transition' } }) : { status: 200, j: listReply(board()) }) });
  const by = (x) => B.st.data.items.find((r) => r.sort === x);
  await B.D._perform(by(105).id, 'depois'); await settle();
  assert.equal(B.calls[0].m, 'STEPUP', 'step-up first');
  assert.match(B.toasts.pop()[0], /changed meanwhile/);
  assert.equal(B.D._colOf(by(105)), 'aguarda', 'still where it was');
  await B.D._perform(by(105).id, 'depois'); await settle();
  assert.match(B.toasts.pop()[0], /Try again in 2 min/);
});

// ------------------------------------------------------------------ QD-4: phone
test('QD-4: phone — the columns become tabs with counts, the "Ver" switch right under them, search, Atualizar and Avisar, every card with "Mover"; the Mover sheet lists only allowed places plus up and down', () => {
  const B = withBoard({ mob: true, lang: 'pt' });
  B.st.pcol = 'aguarda';
  const h = B.D._board();
  const tabs = h.match(/<div class="dc-ptabs"[\s\S]*?<\/div>/)[0];
  assert.deepEqual([...tabs.matchAll(/data-a="pcol" data-v="([a-z]+)"/g)].map((m) => m[1]), ['aguarda', 'decidido', 'execucao', 'feito', 'depois']);
  assert.deepEqual([...tabs.matchAll(/<b>(\d+)<\/b>/g)].map((m) => m[1]), ['4', '2', '2', '2', '1']);
  assert.match(tabs, />Aguarda<b>/); assert.match(tabs, />Depois<b>/);
  assert.ok(h.indexOf('class="dc-ptabs"') < h.indexOf('class="dc-seg"'), 'Ver under the tabs');
  assert.ok(!/data-col=/.test(h), 'no desktop columns on the phone');
  assert.ok(!/draggable="true"/.test(h), 'no mouse drag on the phone');
  for (const k of ['data-a="refresh"', 'data-a="ping"', 'id="dc-q"', 'data-a="ver"']) assert.ok(h.includes(k), 'phone has ' + k);
  const cards = h.match(/class="dc-k /g).length;
  assert.equal(cards, 4); assert.equal((h.match(/data-a="move"/g) || []).length, 4, 'Mover on every card');
  const r = B.st.data.items.find((x) => x.sort === 201);
  B.st.mv = r.id;
  const mv = B.D._moveSheet();
  assert.deepEqual([...mv.matchAll(/data-a="moveto" data-v="([a-z]+)"/g)].map((m) => m[1]), ['decidido', 'depois']);
  assert.ok(/data-a="reorder" data-v="up"/.test(mv) || /data-a="reorder" data-v="down"/.test(mv), 'reorder on the phone too');
  assert.match(mv, /Em execução e Feito são das sessões/);
  B.st.pcol = 'feito';
  assert.match(B.D._board(), /data-a="more"/, 'Ver mais on the phone too');
});

test('QD-4: desktop — cards draggable, each with a Mover menu for the keyboard, cards focusable', () => {
  const B = withBoard();
  const h = B.D._board();
  assert.equal((h.match(/draggable="true"/g) || []).length, (h.match(/class="dc-k /g) || []).length);
  assert.ok(/class="dc-k [^"]*" role="button" tabindex="0"/.test(h));
  assert.ok((h.match(/data-a="move"/g) || []).length >= 8, 'Mover on every card that can move');
  assert.match(h, /<input id="dc-q"[^>]*placeholder="Search by title"/);
});

// ------------------------------------------------------------------ the open card (DC6, DL3 intent kept)
test('Open card: options as radio, Aprovar <opção> needs an option, Recusar, Precisa ajustar, Guardar para depois; the answer is one PATCH with the choice and the note', async () => {
  const items = board();
  const reply = (m, b, p) => (m === 'PATCH' ? { status: 200, j: { ok: true, id: b.id, status: b.status, choice: b.choice, note: b.note, decided_at: iso(0), later_at: null } } : /\?id=/.test(p) ? { status: 200, j: { item: items.find((r) => p.includes(r.id)), messages: [] } } : { status: 200, j: listReply(items) });
  const B = withBoard({ reply, lang: 'pt' });
  const r = B.st.data.items.find((x) => x.sort === 201);
  await B.D._open(r.id); await settle();
  let s = B.D._sheet();
  assert.equal((s.match(/role="radio"/g) || []).length, 3);
  assert.deepEqual([...s.matchAll(/data-a="decide" data-v="([a-z]+)"/g)].map((m) => m[1]), ['aprovado', 'recusado', 'ajustar', 'depois']);
  assert.match(s, /data-v="aprovado"[^>]*disabled/, 'no approval without an option');
  B.calls.length = 0; await B.D._decide('aprovado');
  assert.equal(B.calls.length, 0);
  B.win.DCTab._click('choice', '0');
  s = B.D._sheet();
  assert.match(s, />Aprovar A</);
  B.st.draft.note = 'Usar nos 6 idiomas.';
  await B.D._decide('aprovado'); await settle();
  assert.deepEqual(B.calls.find((c) => c.m === 'PATCH').b, { id: r.id, status: 'aprovado', choice: 'A) Reconstituir', note: 'Usar nos 6 idiomas.' });
  assert.ok(B.calls.some((c) => c.m === 'GET' && c.p === LIST), 'board refreshed');
  assert.ok(B.calls.some((c) => c.m === 'GET' && c.p.includes(r.id)), 'card refreshed');
  assert.equal(B.D._approveLabel({ options: [] }, null), 'Aprovar');
});

test('DL3 intent: a kept card offers the three answers plus "Voltar para Aguarda"; a task of his shows "Tarefa sua" and "Marcar como feito"', () => {
  const B = withBoard({ lang: 'pt' });
  B.st.sel = id(80); B.st.det = board().find((r) => r.sort === 80); B.st.msgs = []; B.st.draft = { choice: null, note: '' };
  const s = B.D._sheet();
  assert.deepEqual([...s.matchAll(/data-a="decide" data-v="([a-z]+)"/g)].map((m) => m[1]), ['aprovado', 'recusado', 'ajustar', 'pendente']);
  assert.match(s, />Voltar para Aguarda</);
  assert.ok(s.includes('dc-banner later') && s.includes('Faço com o Fold.'), 'kept-since banner with his note');
  assert.match(s, /data-a="done"[^>]*>Marcar como feito</);
  assert.match(s, /Tarefa sua/);
  assert.equal(B.D._readOnly(), false);
  B.st.det = board().find((r) => r.sort === 71); // started
  assert.ok(!/data-v="depois"/.test(B.D._sheet()), 'no "for later" once the session started');
});

test('DC6 intent: being changed or carried out opens read only — banner, his last answer, no options, no answer buttons, no note; the conversation stays open', () => {
  const B = withBoard();
  B.st.sel = id(176); B.st.det = Object.assign(board().find((r) => r.sort === 176), { options: ['A', 'B'], choice: 'B', note: 'Mais contraste.' }); B.st.msgs = []; B.st.draft = { choice: null, note: '' };
  let s = B.D._sheet();
  assert.ok(s.includes('dc-banner acc') && !s.includes('dc-banner good'));
  assert.ok(s.includes('Mais contraste.') && s.includes('Option chosen: B'));
  for (const k of ['data-a="decide"', 'data-a="choice"', 'id="dc-note"']) assert.ok(!s.includes(k), 'no ' + k);
  assert.ok(s.includes('id="dc-msg"') && s.includes('data-a="send"'), 'he can still write');
  assert.equal(B.D._readOnly(), true);
  B.st.det = board().find((r) => r.sort === 104);
  s = B.D._sheet();
  assert.ok(s.includes('dc-banner good') && !s.includes('data-a="decide"'));
  B.st.det = Object.assign(board().find((r) => r.sort === 176), { status: 'ajustar', rework_at: null });
  assert.ok(B.D._sheet().includes('data-a="decide"'), 'editable again');
});

// ------------------------------------------------------------------ QD-5: the conversation
test('QD-5: the card conversation — in order, his messages right (gold), the sessions left with their name and time; sending = POST message, then the thread and the board reload', async () => {
  const msgs = [{ id: 'm1', at: iso(DAY), author: 'app', body: 'Reconstituir é o termo da bula.' }, { id: 'm2', at: iso(120e3), author: 'evandro', body: 'Em inglês fica reconstitute?' }, { id: 'm3', at: iso(60e3), author: 'ads', body: 'Vale também nos vídeos.' }];
  const items = board();
  const reply = (m, b, p) => (m === 'POST' && b.action === 'message' ? { status: 200, j: { state: 'saved', id: 'm4', at: iso(0) } } : /\?id=/.test(p) ? { status: 200, j: { item: items.find((r) => p.includes(r.id)), messages: msgs } } : { status: 200, j: listReply(items) });
  const B = withBoard({ reply, lang: 'pt' });
  const r = B.st.data.items.find((x) => x.sort === 201);
  await B.D._open(r.id); await settle();
  assert.equal(r.unread, 0, 'opening clears the gold dot');
  const s = B.D._sheet();
  const th = s.match(/<div class="dc-thread">[\s\S]*?<\/div><\/div>/)[0];
  assert.deepEqual([...th.matchAll(/class="dc-bub (me|ses)/g)].map((m) => m[1]), ['ses', 'me', 'ses']);
  assert.ok(th.indexOf('termo da bula') < th.indexOf('reconstitute') && th.indexOf('reconstitute') < th.indexOf('nos vídeos'), 'in order');
  assert.match(th, /<small>App · \d\d\/\d\d \d\d:\d\d<\/small>/); assert.match(th, /<small>O senhor · \d\d:\d\d<\/small>/); assert.match(th, /dc-o-ads"><small>Ads · /);
  assert.match(s, /<textarea id="dc-msg"[^>]*maxlength="4000"[^>]*placeholder="Escrever para a sessão App…"/);
  assert.match(s, /microfone do teclado/);
  B.calls.length = 0;
  B.st.msg = '   '; await B.D._send(); assert.equal(B.calls.length, 0, 'empty text not sent');
  B.st.msg = 'x'.repeat(4001); await B.D._send(); assert.equal(B.calls.length, 0, 'over 4000 not sent'); assert.ok(B.st.msgErr);
  B.st.msg = '  Sim, pode seguir.\n'; await B.D._send(); await settle();
  assert.deepEqual(B.calls[0], { m: 'POST', b: { action: 'message', id: r.id, body: 'Sim, pode seguir.' }, p: LIST });
  assert.ok(B.calls[1].m === 'GET' && B.calls[1].p.includes(r.id), 'thread reloaded');
  assert.ok(B.calls.some((c) => c.m === 'GET' && c.p === LIST), 'board reloaded');
  assert.equal(B.st.msg, '', 'field cleared after sending');
});

test('QD-5: a message that fails stays in the field with the reason (429, 404)', async () => {
  let code = 429;
  const B = withBoard({ reply: (m, b) => (m === 'POST' ? (code === 429 ? { status: 429, j: { error: 'rate', retry_after: 60 } } : { status: 404, j: { error: 'unknown' } }) : { status: 200, j: listReply(board()) }) });
  B.st.sel = id(201); B.st.det = board().find((r) => r.sort === 201); B.st.msgs = [];
  B.st.msg = 'Texto'; await B.D._send(); await settle();
  assert.equal(B.st.msg, 'Texto'); assert.match(B.st.msgErr, /Try again in 1 min/);
  code = 404; await B.D._send(); await settle();
  assert.match(B.st.msgErr, /no longer exists/);
});

// ------------------------------------------------------------------ DA3 intent: Atualizar, Avisar, Novidades
test('DA3 intent: "Atualizar" and "Avisar as sessões" at the top; the notice follows "Ver" and shows how many answers wait; Novidades = what the sessions did since the last look', () => {
  const B = withBoard();
  let h = B.D._board();
  assert.ok(h.includes('data-a="refresh"') && h.includes('data-a="ping"'));
  assert.match(h, /Notify the sessions · 2</, 'answers waiting in Decidido, all sessions');
  B.st.ver = 'ads'; h = B.D._board();
  assert.match(h, /Notify Ads · 1</);
  assert.equal(B.D._pingOrigem(), 'ads');
  B.st.ver = ''; assert.equal(B.D._pingOrigem(), null);
  const items = [
    { id: 'c', status: 'aprovado', executed_at: '2026-11-25T00:10:00Z', executed_note: 'Registrado.', title: 'C', created_at: '2026-11-24T10:00:00Z', updated_at: '2026-11-25T00:10:00Z' },
    { id: 'd', status: 'alterando', rework_at: '2026-11-25T00:21:00Z', title: 'D', created_at: '2026-11-24T10:00:00Z', updated_at: '2026-11-25T00:21:00Z' },
    { id: 'e', status: 'pendente', title: 'E', created_at: '2026-11-25T00:30:00Z', updated_at: '2026-11-25T00:30:00Z' },
    { id: 'g', status: 'pendente', title: 'G', created_at: '2026-11-24T10:00:00Z', updated_at: '2026-11-24T11:00:00Z' },
  ];
  const n = B.D._news(items, '2026-11-25T00:00:00Z');
  assert.deepEqual(n.map((x) => x.id + ':' + x.what), ['e:new', 'd:rework', 'c:executed']);
  B.st.news = n; h = B.D._board();
  assert.ok(h.includes('class="dc-new"') && h.includes('Registrado.'));
});

test('DA3 intent: "Avisar as sessões" posts the ping for the chosen session', async () => {
  const B = withBoard({ reply: (m, b) => (m === 'POST' ? { status: 200, j: { state: 'sent', at: iso(0), origem: b.origem } } : { status: 200, j: listReply(board()) }) });
  B.st.ver = 'adm';
  await B.D._ping(); await settle();
  assert.deepEqual(B.calls.find((c) => c.m === 'POST').b, { action: 'ping', origem: 'adm' });
  assert.ok(B.st.sent && B.st.sent.origem === 'adm');
});
