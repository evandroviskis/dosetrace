'use strict';
// Panel card "Saúde do sistema" (spec SA16 / SA19, picture approved by the founder with "123 Aprovo. A" on 2026-12-11,
// docs/specs/desenhos/saude-do-sistema.html). Option A: a block in Resumo (opens and closes) fed by GET /api/adm-health
// with the same admin session; the median and the worst of 24 h are computed on the page from checks[].ms; the hourly
// strip, the 1 s line, hatching where there is no data; the alert list; the state word in the header ("Sistema normal",
// "Lento", "Sem verificação"). Page pure block run as-is, labels in 6 languages, tokens only, 390 px. Dummy values only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'web', 'adm.html'), 'utf8');
const SCRIPT = HTML.match(/<script>\n([\s\S]*?)<\/script>/)[1];
const T = (0, eval)('(' + SCRIPT.match(/var T=(\{[\s\S]*?\n  \});/)[1] + ')');
const SPEC = fs.readFileSync(path.join(ROOT, 'docs', 'specs', 'admin-panel.md'), 'utf8');
const LANGS = ['en', 'pt', 'es', 'fr', 'de', 'it'];
const MIN = 60 * 1000, HOUR = 60 * MIN;
const NOW = Date.parse('2026-12-10T01:10:00Z'); // 20:10 in New York

function pure() {
  const m = HTML.match(/\/\/ \[sh-pure-start\]([\s\S]*?)\/\/ \[sh-pure-end\]/);
  assert.ok(m, 'sh pure block present');
  return (0, eval)('(function(){' + m[1] + '\nreturn {shState:shState,shStats:shStats,shHours:shHours,shClock:shClock,shSec:shSec,shAgo:shAgo,shOpen:shOpen,shInner:shInner};})()');
}
const at = (minAgo) => new Date(NOW - minAgo * MIN).toISOString();
const al = (id, kind, probe, minAgo) => ({ id, kind, probe, ms: 1200, created_at: at(minAgo), message: 'A leitura de dados levou 1,2 s às 14:05 (limite 1 s).' });
const ck = (minAgo, ms, ok) => ({ id: 1, probe: 'rest', checked_at: at(minAgo), ms, ok: ok !== false, detail: null });

test('SH state word: normal, slow (an open slow or down alert), no check (older than 15 min, null, not configured), not measured (call failed)', () => {
  const P = pure();
  assert.equal(P.shState({ last_check_at: at(4), alerts: [] }, NOW), 'ok');
  assert.equal(P.shState({ last_check_at: at(15), alerts: [] }, NOW), 'ok', 'exactly 15 min is still fresh');
  assert.equal(P.shState({ last_check_at: at(16), alerts: [] }, NOW), 'none');
  assert.equal(P.shState({ last_check_at: null, alerts: [] }, NOW), 'none');
  assert.equal(P.shState({ status: 'not_configured', alerts: [], checks: [], last_check_at: null }, NOW), 'none');
  assert.equal(P.shState({ last_check_at: at(4), alerts: [al(1, 'slow', 'rest', 30)] }, NOW), 'slow');
  assert.equal(P.shState({ last_check_at: at(4), alerts: [al(1, 'slow', 'rest', 30), al(2, 'down', 'rest', 20)] }, NOW), 'slow', 'down is open too');
  assert.equal(P.shState({ last_check_at: at(4), alerts: [al(1, 'slow', 'rest', 30), al(2, 'recovered', 'rest', 20)] }, NOW), 'ok', 'the last alert is recovered');
  assert.equal(P.shState({ last_check_at: at(4), alerts: [al(1, 'slow', 'rest', 50), al(2, 'recovered', 'rest', 40), al(3, 'slow', 'rest', 10)] }, NOW), 'slow', 'a new episode reopens it');
  assert.equal(P.shState({ last_check_at: at(4), alerts: [al(1, 'slow', 'rest', 30), al(2, 'recovered', 'auth', 20)] }, NOW), 'slow', 'the last alert of EACH probe counts');
  assert.equal(P.shState({ last_check_at: at(40), alerts: [al(1, 'slow', 'rest', 50)] }, NOW), 'none', 'stale wins: the panel cannot know');
  assert.equal(P.shState(null, NOW), 'nm');
  assert.equal(P.shState({ fail: true }, NOW), 'nm');
});

test('SH numbers: median and worst of 24 h come from checks[].ms; null ms ignored; nothing measured gives null', () => {
  const P = pure();
  const s = P.shStats([ck(30, 300), ck(25, 1200), ck(20, 400), ck(10, null, false)]);
  assert.equal(s.median, 400);
  assert.equal(s.worst, 1200);
  assert.equal(s.worstAt, Date.parse(at(25)));
  assert.equal(P.shStats([ck(30, 300), ck(25, 500), ck(20, 400), ck(10, 100)]).median, 350, 'even count: mean of the two middle values');
  assert.equal(P.shStats([]), null);
  assert.equal(P.shStats([ck(5, null, false)]), null);
});

test('SH strip: 24 hour buckets in New York hours ending with the current hour; worst ms per hour; null (hatched) where no data', () => {
  const P = pure();
  const h = P.shHours([ck(5, 300), ck(8, 2400), ck(70, 500), ck(6 * 60 + 10, 700)], NOW);
  assert.equal(h.length, 24);
  assert.equal(h[23].hour, '20'); assert.equal(h[0].hour, '21');
  assert.equal(h[23].worst, 2400, 'worst of the hour, not the last');
  assert.equal(h[22].worst, 500);
  assert.equal(h[17].worst, 700);
  assert.equal(h[10].worst, null, 'no data stays null, never 0');
  assert.equal(h.filter((x) => x.worst != null).length, 3);
  assert.equal(P.shHours([ck(5, null, false)], NOW)[23].fail, true, 'only failures in the hour');
  assert.equal(P.shHours([ck(25 * 60, 300)], NOW).filter((x) => x.worst != null).length, 0, 'older than the strip is dropped');
});

test('SH format: seconds with the language decimal, New York clock, minutes ago', () => {
  const P = pure();
  assert.equal(P.shSec(300, 'pt'), '0,3 s');
  assert.equal(P.shSec(2400, 'en'), '2.4 s');
  assert.equal(P.shClock(Date.parse('2026-12-09T19:05:00Z')), '14:05');
  assert.equal(P.shClock(Date.parse('2026-12-10T05:30:00Z')), '00:30', 'midnight is 00, not 24');
  assert.equal(P.shClock(Date.parse('2026-07-09T18:05:00Z')), '14:05', 'summer time follows New York');
  assert.deepEqual(P.shAgo(NOW - 4 * MIN, NOW), { h: 0, m: 4 });
  assert.deepEqual(P.shAgo(NOW - (3 * 60 + 9) * MIN, NOW), { h: 3, m: 9 });
});

test('SH card: shows last check, median, worst, strip with the 1 s line and hatching, the alerts; no user data; a failed call says "not measured"', () => {
  const P = pure();
  const t = (k, v) => k + (v ? JSON.stringify(v) : '');
  const esc = (s) => String(s).replace(/[&<>"]/g, '');
  const H = { last_check_at: at(4), last_id: 3, alerts: [Object.assign(al(3, 'slow', 'rest', 5), { email: 'leak@x.y', user_id: 'u-1' })],
    checks: [Object.assign(ck(5, 2400), { email: 'leak@x.y' }), ck(60, 300), ck(120, 280)] };
  const html = P.shInner(H, NOW, t, esc, 'pt');
  for (const k of ['sh_last', 'sh_median', 'sh_worst', 'sh_strip', 'sh_limit', 'sh_alerts', 'sh_tag_slow']) assert.ok(html.includes(k), k);
  assert.ok(html.includes('0,3 s') || html.includes('0,4 s'), 'median');
  assert.ok(html.includes('2,4 s'), 'worst');
  assert.ok(html.includes('class="shgap"'), 'hatching on hours without data');
  assert.ok(html.includes('class="shlim"'), 'the 1 s line');
  assert.ok(html.includes('A leitura de dados levou 1,2 s'), 'the alert text comes from the server');
  assert.ok(!/leak@x\.y|u-1/.test(html), 'nothing of a user');
  const bad = P.shInner({ fail: true }, NOW, t, esc, 'pt');
  assert.ok(bad.includes('sh_nm') && !bad.includes('sh_last'), 'failed call: not measured, nothing invented');
  const stale = P.shInner({ last_check_at: at(200), alerts: [], checks: [ck(200, 300)] }, NOW, t, esc, 'pt');
  assert.ok(stale.includes('sh_stale'), 'the warning box when the check stopped');
  const never = P.shInner({ status: 'not_configured', last_check_at: null, alerts: [], checks: [] }, NOW, t, esc, 'pt');
  assert.ok(never.includes('sh_never'));
  const none = P.shInner({ last_check_at: at(4), alerts: [], checks: [ck(4, 300)] }, NOW, t, esc, 'pt');
  assert.ok(none.includes('sh_alerts_none'));
});

test('SH page wiring: one more call (GET /api/adm-health, same session) with load() and Recarregar; header word on desktop and phone; block in Resumo (desktop and phone)', () => {
  assert.match(SCRIPT, /function loadHealth\(\)\{[\s\S]*?AUTH\.api\('GET',null,'\/api\/adm-health'\)/);
  assert.match(SCRIPT, /function loadHealth\(\)\{[\s\S]*?HEALTH=\{fail:true\}/, 'failure: the card says not measured');
  const load = SCRIPT.match(/function load\(\)\{[\s\S]*?\n  \}\n/)[0];
  assert.ok(load.includes('loadHealth();'), 'with the load and with Recarregar (both call load)');
  assert.match(SCRIPT, /function secSaude\(\)\{return blk\('saude',t\('sh_title'\)/);
  assert.match(SCRIPT, /<div class="rcol">'\+secFunnelQ\(\)\+secPremium\(\)\+secFicam\(\)\+secSaude\(\)/, 'desktop: in Resumo');
  assert.match(SCRIPT, /mobSection\('saude',/, 'phone: its own section in Resumo');
  const hdr = SCRIPT.match(/function render\(\)\{[\s\S]*?<\/header>';/)[0];
  assert.ok(hdr.includes('shWord('), 'desktop header carries the word');
  const mob = SCRIPT.match(/function mobHeader\(\)\{[\s\S]*?\n  \}\n/)[0];
  assert.ok(mob.includes('shWord(') && mob.indexOf('shWord(') < mob.indexOf('mobmenu'), 'phone: the word sits before the menu');
  const def = SCRIPT.match(/\{id:"SH1"[^\n]*\}/);
  assert.ok(def, 'dictionary row SH1');
  assert.ok(/name:/.test(def[0]) && /src:"Supabase/.test(def[0]) && /def:/.test(def[0]) && /range:/.test(def[0]) && /proven:null/.test(def[0]));
  assert.match(SCRIPT, /srcBtn\('SH1'\)/);
});

test('SH labels: 6 languages, none empty, no em dash, no emoji, same placeholders; formal pt with the approved words', () => {
  const keys = ['sh_title', 'sh_word_ok', 'sh_word_slow', 'sh_word_none', 'sh_last', 'sh_ago', 'sh_ago_h', 'sh_median', 'sh_median_n', 'sh_median_until', 'sh_worst', 'sh_worst_at',
    'sh_strip', 'sh_limit', 'sh_alerts', 'sh_alerts_none', 'sh_tag_slow', 'sh_tag_down', 'sh_tag_rec', 'sh_open', 'sh_stale', 'sh_never', 'sh_nm', 'sh_nm_why', 'sh_foot', 'sh_span', 'sh_loading', 'sh_more', 'sh_nodata'];
  for (const l of LANGS) for (const k of keys) {
    const v = String(T[l][k] || '');
    assert.ok(v.trim(), l + ' ' + k);
    assert.ok(!/—/.test(v), 'no em dash ' + l + ' ' + k);
    assert.ok(!/\p{Extended_Pictographic}/u.test(v), 'no emoji ' + l + ' ' + k);
    assert.deepEqual((v.match(/\{[a-z]+\}/g) || []).sort(), (String(T.en[k]).match(/\{[a-z]+\}/g) || []).sort(), 'placeholders ' + l + ' ' + k);
  }
  assert.equal(T.pt.sh_title, 'Saúde do sistema');
  assert.equal(T.pt.sh_word_ok, 'Sistema normal');
  assert.equal(T.pt.sh_word_slow, 'Lento');
  assert.equal(T.pt.sh_word_none, 'Sem verificação');
  assert.equal(T.pt.sh_median, 'Tempo de resposta mediano');
  assert.equal(T.pt.sh_worst, 'Pior das 24 h');
  assert.match(T.pt.sh_stale, /Nenhuma verificação desde \{t\}/);
  assert.ok(!/\bvocê\b|\bvc\b/i.test(Object.keys(T.pt).filter((k) => k.startsWith('sh_')).map((k) => T.pt[k]).join(' ')), 'pt formal, never "você"');
});

test('SH css: only colour tokens (Noite and Dia define them), never wider than a 390 px phone, the word fits next to the menu', () => {
  const css = HTML.match(/\/\* \[sh-css-start\] \*\/([\s\S]*?)\/\* \[sh-css-end\] \*\//);
  assert.ok(css, 'sh css block');
  assert.ok(!/#[0-9a-f]{3,8}\b|rgba?\(|\bwhite\b|\bblack\b/i.test(css[1].replace(/white-space/g, '')), 'tokens only');
  assert.match(css[1], /minmax\(0,/, 'columns can shrink');
  assert.match(css[1], /repeating-linear-gradient/, 'hatching');
  assert.ok(!/min-width:\s*\d{3,}px/.test(css[1]) && !/[^-]width:\s*\d{3,}px/.test(css[1]), 'no fixed wide width');
  const used = [...new Set((css[1].match(/var\((--[a-z0-9-]+)\)/g) || []).map((v) => v.slice(4, -1)))];
  const dark = HTML.match(/:root\{([\s\S]*?)\}/)[1], light = HTML.match(/\[data-theme="light"\]\{([\s\S]*?)\}/)[1];
  for (const v of used) { assert.ok(dark.includes(v + ':'), 'Noite defines ' + v); assert.ok(light.includes(v + ':'), 'Dia defines ' + v); }
  assert.match(HTML, /\.mobtop \.shword\{[^}]*flex:none/, 'the phone word never shrinks into overflow');
  assert.match(HTML, /\.mobtop \.mobtitle\{[^}]*overflow:hidden/, 'the brand gives way before the page scrolls sideways');
});

test('SH spec: SA16 done, SA19 (card, word) and SA20 (stale alert for DT Admin: not built, needs a new APK) written', () => {
  assert.ok(!/\| SA16 \|[^\n]*\[ \] TODO/.test(SPEC), 'SA16 no longer TODO');
  assert.match(SPEC, /\| SA16 \|[^\n]*\[~\]/);
  assert.match(SPEC, /\| SA19 \|[^\n]*Saúde do sistema/);
  const r = SPEC.match(/\| SA20 \|[^\n]*/);
  assert.ok(r && /APK/.test(r[0]) && /\[ \]/.test(r[0]), 'SA20 open, says the APK');
});
