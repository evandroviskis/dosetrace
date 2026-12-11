'use strict';
// Panel redesign, part 1 (F1). Founder, aba Decisões 82-88 (2026-11-29 and 2026-11-30, admin-panel/02-decisoes.md):
//   82 "O que precisa de mim" primeiro; 83 "30 dias"; 85 "Blocos fechados com a opção de eu abrir. E a opção de fechar
//   os blocos novamente"; 86 "grade"; 87 "Seguir recomendação" (Público só com totais, <5, idade em faixas, sem objetivo;
//   e-mail cortado na lista do celular); 88 "atualizar quando eu puxar ou solicitar refresh" (no automatic
//   "numbers updated" notice). Approved picture: docs/specs/desenhos/painel-marinho-marfim-ouro.html (decision 91:
//   MRR first and larger in navy, top bar navy with ivory letters in the Day theme). Dummy data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const F = require('./helpers/admAuthFake');
const ROOT = path.join(__dirname, '..');
process.env.ADMIN_TOKEN = 'x';
const adm = require('../api/adm.js');
const HTML = fs.readFileSync(path.join(ROOT, 'web', 'adm.html'), 'utf8');
const SCRIPT = HTML.match(/<script>\n([\s\S]*?)<\/script>/)[1];
const T = (0, eval)('(' + SCRIPT.match(/var T=(\{[\s\S]*?\n  \});/)[1] + ')');
const LANGS = ['en', 'es', 'pt', 'fr', 'de', 'it'];

const NOW = Date.now(); // the handler windows on the real clock
const day = (k) => new Date(NOW - k * 864e5).toISOString().slice(0, 10);
// 12 people: 7 BR in the last 7 days, 3 US, 2 PT long ago. Goal present on purpose: it must never leave the server.
function udim() {
  const out = [];
  for (let i = 0; i < 7; i++) out.push({ signup_date: day(2 + (i % 4)), country: 'BR', goal: 'fat_loss', activity: 'active', gender: 'male', age: 30 + i });
  for (let i = 0; i < 3; i++) out.push({ signup_date: day(20), country: 'US', goal: 'longevity', activity: 'moderate', gender: 'female', age: 61 });
  for (let i = 0; i < 2; i++) out.push({ signup_date: day(200), country: 'PT', goal: 'sleep', activity: '(unset)', gender: '(unset)', age: null });
  return out;
}

// ------------------------------------------------------------------ 87 (server)
test('87 server: the Público block leaves the server as summed totals only: no per-person rows (users_dim), no goal, groups under 5 as "<5", ages as ranges', async () => {
  F.envOn();
  try {
    const r = await F.call(adm, { headers: F.bearer('admin') }, { data: (u) => (/admin_metrics$/.test(u) ? F.json({ users_dim: udim(), totals: { users: 12 } }) : /admin_accounts$/.test(u) ? F.json({ accounts: [], protocols_live: 0 }) : F.json({})) });
    assert.equal(r.code, 200);
    const d = r.json.sources.supabase.data;
    assert.equal(d.users_dim, undefined, 'per-person rows stay on the server');
    assert.ok(!/goal/i.test(r.body), 'no goal / objetivo field anywhere in the answer');
    assert.ok(!/signup_date/.test(r.body), 'no per-person signup dates');
    const A = d.audience;
    assert.ok(A && A.windows, 'audience totals present');
    assert.deepEqual(Object.keys(A.windows).sort(), ['30', '7', '90', 'all']);
    const all = A.windows.all;
    assert.deepEqual(all.total, { n: 12 });
    assert.deepEqual(all.country, [{ k: 'BR', n: 7 }, { k: 'PT', lt5: true }, { k: 'US', lt5: true }], 'groups under 5 in name order, so their order says nothing about their size');
    assert.deepEqual(all.age.map((x) => x.k).sort(), ['25-34', '35-44', '55+', 'unset'].sort());
    for (const g of ['country', 'activity', 'gender', 'age']) for (const x of all[g]) {
      assert.deepEqual(Object.keys(x).sort(), x.lt5 ? ['k', 'lt5'] : ['k', 'n'], g + ' rows carry a label and a total only');
      if (!x.lt5) assert.ok(x.n >= 5, g + ' ' + x.k + ' shown only from 5');
    }
    assert.equal(all.goal, undefined);
    const w7 = A.windows['7'];
    assert.deepEqual(w7.total, { n: 7 });
    assert.deepEqual(A.windows['30'].country, [{ k: 'BR', n: 7 }, { k: 'US', lt5: true }]);
    assert.ok(!JSON.stringify(A).match(/"age":\s*\d/), 'no single age leaves the server');
  } finally { F.envOff(); }
});

test('87 server: a window with fewer than 5 people says "<5" for the total too', () => {
  const a = adm.audienceTotals([{ signup_date: day(2), country: 'BR', activity: 'active', gender: 'male', age: 40 }], NOW);
  assert.deepEqual(a.windows['7'].total, { lt5: true });
  assert.deepEqual(a.windows['7'].country, [{ k: 'BR', lt5: true }]);
  assert.deepEqual(adm.audienceTotals(null, NOW).windows.all.total, { n: 0 });
});

// ------------------------------------------------------------------ 87 (page)
test('87 page: the panel has no goal / objetivo anywhere and reads only the server totals; "<5" is shown as is', () => {
  assert.ok(!/users_dim|UDIM/.test(HTML), 'the page no longer reads per-person rows');
  assert.ok(!/GOAL_KEYS|relabelGoals|aud_goal|goal_wellness|primary goal/i.test(HTML), 'no goal field or label left');
  for (const l of LANGS) for (const k of Object.keys(T[l])) assert.ok(!/^goal_|aud_goal/.test(k), l + ' ' + k);
  assert.match(SCRIPT, /function secAudience\(\)\{[\s\S]*?D\.audience/, 'Público reads D.audience');
  assert.match(SCRIPT, /function audN\(x\)\{return x&&x\.lt5\?'<5':/, '"<5" for small groups');
});

function pure() {
  const m = HTML.match(/\/\/ \[f1-pure-start\]([\s\S]*?)\/\/ \[f1-pure-end\]/);
  assert.ok(m, 'F1 pure block present');
  return (0, eval)('(function(){' + m[1] + '\nreturn {maskEmail:maskEmail,worstStep:worstStep,readOpen:readOpen,readWin:readWin};})()');
}

test('87 page: on the phone the Contas list shows the e-mail cut (first 3 letters + … + @domain); the full address only on the open account card', () => {
  const P = pure();
  assert.equal(P.maskEmail('ana.teste@example.com'), 'ana…@example.com');
  assert.equal(P.maskEmail('jo@outlook.com'), 'jo…@outlook.com');
  assert.equal(P.maskEmail('semarroba'), 'sem…');
  assert.equal(P.maskEmail(''), '');
  assert.equal(P.maskEmail(null), '');
  assert.match(SCRIPT, /function accRowReal\(r\)\{[\s\S]*?<td class="em">'\+esc\(listEmail\(r\.email\)\)/, 'real rows use the phone mask');
  assert.match(SCRIPT, /function accRowTest\(x\)\{[\s\S]*?<td class="em">'\+esc\(listEmail\(x\.email\)\)/, 'test rows too');
  assert.match(SCRIPT, /function listEmail\(e\)\{return isMobile\(\)\?maskEmail\(e\):String\(e==null\?'':e\);\}/, 'cut only on the phone');
  const card = SCRIPT.match(/function usCardHtml\(st,t,esc\)\{[\s\S]*?\n  \}/)[0];
  assert.ok(!/maskEmail|listEmail/.test(card), 'the open card shows the whole address');
});

// ------------------------------------------------------------------ 82, 86, MRR card
test('82: the Resumo starts with "Precisa de você" on the desktop and on the phone', () => {
  assert.match(SCRIPT, /if\(TAB==='mgmt'\)\{\n\s*if\(MG\)\{h\+=secPrecisa\(\);h\+=secKpis\(\);/, 'desktop: Precisa de você first');
  const m = SCRIPT.match(/function mobResumo\(\)\{[\s\S]*?\n  \}\n/)[0];
  assert.match(m, /var h=mobSection\('precisa'/, 'phone: Precisa de você first');
});

test('86 B: on the desktop the Resumo blocks sit in a 2-column grid (each opens inside its own column); the phone stays one column', () => {
  assert.match(SCRIPT, /'<div class="rgrid"><div class="rcol">'\+secChegam\(\)\+secCanais\(\)\+'<\/div><div class="rcol">'\+secFunnelQ\(\)\+secPremium\(\)\+secFicam\(\)\+secSaude\(\)\+'<\/div><\/div>'/);
  assert.match(HTML, /\.rgrid\{display:grid;grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\);gap:12px;align-items:start\}/);
  assert.match(HTML, /@media\(max-width:820px\)\{\.rgrid\{grid-template-columns:minmax\(0,1fr\)\}\}/);
});

test('MRR card: first and larger, on the navy hero surface; no invented monthly line (RevenueCat gives no series here)', () => {
  const k = SCRIPT.match(/function secKpis\(\)\{[\s\S]*?\n  \}/)[0];
  assert.ok(k.indexOf('mrrCard()') > -1 && k.indexOf('mrrCard()') < k.indexOf('kpi_real'), 'MRR comes first');
  assert.match(HTML, /\.kpis\.f1\{grid-template-columns:minmax\(0,1\.5fr\) repeat\(3,minmax\(0,1fr\)\)\}/, 'MRR column is larger');
  assert.match(SCRIPT, /function mrrCard\(\)\{[\s\S]*?class="card kpi hero"/);
  assert.match(HTML, /\.kpi\.hero\{background:var\(--hero\);border-color:var\(--hero\);color:var\(--hero-ink\)\}/);
  assert.match(SCRIPT, /function mrrSpark\(\)\{[\s\S]*?mrr_series/, 'a line only if a monthly series ever arrives');
  const m = SCRIPT.match(/function mobResumo\(\)\{[\s\S]*?\n  \}\n/)[0];
  assert.ok(m.indexOf("mobKpiHtml(t('mob_kpi_mrr')") < m.indexOf("mobKpiHtml(t('kpi_real')"), 'phone: MRR first too');
});

function block(sel) { const i = HTML.indexOf(sel + '{'); assert.ok(i > -1, sel); return HTML.slice(i, HTML.indexOf('}', i)); }
function tok(b, name) { const m = b.match(new RegExp('--' + name + ':\\s*(#[0-9A-Fa-f]{6})')); assert.ok(m, name); return m[1].toUpperCase(); }
function lum(h) { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('Top bar: navy with ivory letters in the Day theme (darker navy at night); hero tokens readable in both themes', () => {
  const N = block('  :root'), D = block('  :root[data-theme="light"]');
  assert.equal(tok(D, 'top'), '#172D4D'); assert.equal(tok(D, 'top-ink'), '#F4F1EA');
  assert.equal(tok(N, 'top'), '#122640'); assert.equal(tok(N, 'top-ink'), '#F4F1EA');
  for (const b of [N, D]) {
    assert.ok(ratio(tok(b, 'top-ink'), tok(b, 'top')) >= 4.5); assert.ok(ratio(tok(b, 'top-muted'), tok(b, 'top')) >= 4.5);
    assert.ok(ratio(tok(b, 'hero-ink'), tok(b, 'hero')) >= 4.5); assert.ok(ratio(tok(b, 'hero-muted'), tok(b, 'hero')) >= 4.5);
  }
  assert.match(HTML, /header\.top\{[^}]*background:var\(--top\);[^}]*color:var\(--top-ink\)/);
  assert.match(HTML, /\.mobtop::before\{[^}]*background:var\(--top\)/);
  assert.match(SCRIPT, /h\+=tabsBar\(\);/);
});

// ------------------------------------------------------------------ 83
test('83: the panel opens on 30 days and remembers the last window chosen (dt_adm_win)', () => {
  const P = pure();
  const mem = (v) => ({ getItem: () => v });
  assert.equal(P.readWin(mem(null)), 30);
  assert.equal(P.readWin(mem('7')), 7);
  assert.equal(P.readWin(mem('90')), 90);
  assert.equal(P.readWin(mem('12')), 30, 'anything else falls back to 30');
  assert.equal(P.readWin({ getItem() { throw new Error('blocked'); } }), 30);
  assert.match(SCRIPT, /MWIN=readWin\(localStorage\)/);
  assert.match(SCRIPT, /window\.setMwin=function\(n\)\{MWIN=\[7,30,90\]\.indexOf\(n\)>=0\?n:30;try\{localStorage\.setItem\('dt_adm_win',String\(MWIN\)\);\}catch\(e\)\{\}render\(\);\};/);
});

// ------------------------------------------------------------------ 85
test('85: summary blocks start closed (Precisa de você open, as in the picture), a tap opens and a second tap closes, in 200 ms, off under reduced motion; open/closed is remembered per block (dt_adm_open)', () => {
  const P = pure();
  assert.deepEqual(P.readOpen({ getItem: () => null }), { precisa: true });
  assert.deepEqual(P.readOpen({ getItem: () => '{"chegam":true,"precisa":false}' }), { precisa: false, chegam: true });
  assert.deepEqual(P.readOpen({ getItem: () => 'not json' }), { precisa: true });
  assert.match(SCRIPT, /function blk\(id,title,line,inner,extra\)\{/);
  assert.match(SCRIPT, /window\.blkToggle=function\(id\)\{[\s\S]*?OPEN\[id\]=![\s\S]*?localStorage\.setItem\('dt_adm_open',JSON\.stringify\(OPEN\)\)/);
  assert.match(HTML, /\.blk>\.bb\{display:grid;grid-template-rows:0fr;transition:grid-template-rows 200ms cubic-bezier\(\.23,1,\.32,1\)\}/);
  assert.match(HTML, /\.blk\.open>\.bb\{grid-template-rows:1fr\}/);
  assert.match(HTML, /@media \(prefers-reduced-motion:reduce\)\{[^\n]*\.blk>\.bb,\.blk \.chev\{transition:none\}/);
  for (const id of ['precisa', 'chegam', 'funil', 'canais', 'ficam']) assert.match(SCRIPT, new RegExp("blk\\('" + id + "'"), id);
  assert.ok(!/var MOB=\{tab:'resumo',open:/.test(SCRIPT), 'one open state for desktop and phone');
});

// ------------------------------------------------------------------ 88
test('88: no automatic "numbers updated" notice; on the phone a pull down at the top (with a small indicator) or Recarregar refreshes', () => {
  assert.ok(!/toast\(t\('upd_fresh'/.test(SCRIPT), 'no toast when fresh numbers arrive');
  for (const l of LANGS) assert.equal(T[l].upd_fresh, undefined, l + ' upd_fresh gone');
  assert.match(SCRIPT, /toast\(t\('upd_fail'/, 'a failed refresh still says so');
  assert.match(SCRIPT, /function ptrInit\(\)\{/);
  assert.match(SCRIPT, /document\.addEventListener\('touchstart',[\s\S]*?window\.scrollY>0/);
  assert.match(SCRIPT, /if\(PTR\.dy>=PTR_TRIGGER\)\{[^\n]*load\(\)/);
  assert.match(HTML, /<div id="ptr" aria-live="polite">/);
  assert.match(SCRIPT, /function mobHeader\(\)\{[\s\S]*?class="mobreload" onclick="mobRefresh\(\)"/);
  assert.match(SCRIPT, /class="mobstamp">'\+esc\(t\('f1_pull',\{d:timeOf\(D\.generated_at\)\}\)\)/);
  assert.match(HTML, /@media\(max-width:699px\)\{[\s\S]*?body\{overscroll-behavior-y:contain\}/, 'the browser\'s own pull-to-reload does not fight ours');
});

test('F1 labels exist in the 6 languages with the same keys; Portuguese formal', () => {
  const en = Object.keys(T.en).filter((k) => /^f1_/.test(k)).sort();
  assert.ok(en.length >= 8);
  for (const l of LANGS) {
    assert.deepEqual(Object.keys(T[l]).filter((k) => /^f1_/.test(k)).sort(), en, l + ' f1_ parity');
    for (const k of en) assert.ok(typeof T[l][k] === 'string' && T[l][k].length, l + ' ' + k);
  }
  assert.equal(T.pt.f1_pull, 'puxe para atualizar · {d}');
  assert.equal(T.pt.refresh, 'Recarregar');
  assert.ok(!/a gente|dá para|você pode/i.test(Object.keys(T.pt).filter((k) => /^f1_/.test(k)).map((k) => T.pt[k]).join(' ')));
});

test('worstStep names the funnel step that loses the most people', () => {
  const P = pure();
  assert.deepEqual(P.worstStep([{ id: 'W1', total: 42 }, { id: 'W2', total: 35 }, { id: 'W3', total: 30 }, { id: 'W4', total: 24 }, { id: 'W5', total: 13 }]), { from: 'W4', to: 'W5', lost: 11 });
  assert.equal(P.worstStep([{ id: 'W1', total: 3 }, { id: 'W2', total: 3 }]), null, 'nobody lost → no line');
  assert.equal(P.worstStep(null), null);
});
