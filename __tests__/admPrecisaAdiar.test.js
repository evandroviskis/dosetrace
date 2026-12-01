'use strict';
// "Precisa de você" waits after the founder acted (founder 2026-11-30: "se eu executo, faço a tarefa... você precisa
// me relembrar só talvez em mais 4, 5, 6, 7 dias... senão a pessoa vai ficar recebendo um monte de e-mail de
// confirmação"). docs/specs/admin-panel.md row RS5. An account leaves the list for SNOOZE_DAYS (5) after a successful
// Reenviar (resend_confirmation) or Mensagem (message_send) from the panel; after that, if still stuck, it comes back
// with "reenviado em dd/mm". Server: GET /api/adm?part=acted. Fake Supabase, dummy ids and e-mails only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const F = require('./helpers/admAuthFake.js');
const adm = require('../api/adm.js');

const ROOT = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'web', 'adm.html'), 'utf8');
const SCRIPT = HTML.match(/<script>\n([\s\S]*?)<\/script>/)[1];
const T = (0, eval)('(' + SCRIPT.match(/var T=(\{[\s\S]*?\n  \});/)[1] + ')');
const LANGS = ['en', 'es', 'pt', 'fr', 'de', 'it'];
const DAY = 864e5;
const NOW = Date.parse('2026-11-30T15:00:00Z');
const day = (k) => new Date(NOW - k * DAY).toISOString().slice(0, 10);
const at = (k) => new Date(NOW - k * DAY).toISOString();
const ID = (n) => 'adadadad-0000-4000-8000-' + String(n).padStart(12, '0');
const PURE = (() => {
  const m = HTML.match(/\/\/ \[resumo-pure-start\]([\s\S]*?)\/\/ \[resumo-pure-end\]/);
  return (0, eval)('(function(){' + m[1] + '\nreturn {needsYou:needsYou,nyActedMark:typeof nyActedMark==="function"?nyActedMark:null,SNOOZE_DAYS:typeof SNOOZE_DAYS==="number"?SNOOZE_DAYS:null};})()');
})();

const ROWS = [
  { id: ID(1), email: 'a@x.y', created: day(6), confirmed: false, onboarded: false, has_active_protocol: false }, // unconfirmed 6 d → resend
  { id: ID(2), email: 'b@x.y', created: day(3), confirmed: true, onboarded: true, has_active_protocol: false },   // no protocol 3 d → message
  { id: ID(3), email: 'c@x.y', created: day(2), confirmed: false, onboarded: false, has_active_protocol: false }, // unconfirmed 2 d, never acted
];

test('RS5-1: needsYou hides an account for 5 days after a successful Reenviar / Mensagem; the badge list counts only the lines shown and says how many wait', () => {
  assert.equal(PURE.SNOOZE_DAYS, 5);
  const acted = { [ID(1)]: { resend: at(1) }, [ID(2)]: { message: at(4.9) } };
  const ny = PURE.needsYou(ROWS, NOW, acted);
  assert.deepEqual(ny.map((x) => x.id), [ID(3)], 'only the account nobody acted on');
  assert.equal(ny.waiting, 2, 'two accounts waiting for the answer');
  assert.equal(ny[0].acted, undefined, 'no note on an account never acted on');
  // without the map (part=acted not answered yet, or a viewer): the list is as before
  const plain = PURE.needsYou(ROWS, NOW);
  assert.deepEqual(plain.map((x) => x.id), [ID(3), ID(2), ID(1)]);
  assert.equal(plain.waiting, 0);
  // the action must match the line: a Mensagem does not hide an unconfirmed e-mail line, a resend does not hide a no-protocol line
  const cross = PURE.needsYou(ROWS, NOW, { [ID(1)]: { message: at(1) }, [ID(2)]: { resend: at(1) } });
  assert.deepEqual(cross.map((x) => x.id).sort(), [ID(1), ID(2), ID(3)].sort());
  // ids compare without case (the map keys are always lower case: server and nyActedMark)
  const upper = ROWS.map((r) => Object.assign({}, r, { id: r.id.toUpperCase() }));
  assert.equal(PURE.needsYou(upper, NOW, { [ID(1)]: { resend: at(1) } }).waiting, 1);
});

test('RS5-2: after the 5 days a still-stuck account comes back with the date he acted ("reenviado em", "mensagem enviada em")', () => {
  const acted = { [ID(1)]: { resend: at(5.1) }, [ID(2)]: { message: at(8) } };
  const ny = PURE.needsYou(ROWS, NOW, acted);
  assert.deepEqual(ny.map((x) => x.id), [ID(3), ID(2), ID(1)]);
  assert.equal(ny.waiting, 0);
  assert.equal(ny.find((x) => x.id === ID(1)).acted, at(5.1));
  assert.equal(ny.find((x) => x.id === ID(2)).acted, at(8));
  // the row renderer shows the note in the "why" line
  const nyRow = SCRIPT.match(/function nyRow\(x\)\{[\s\S]*?\n/)[0];
  assert.match(nyRow, /x\.acted/);
  assert.match(nyRow, /ny_acted_resend/);
  assert.match(nyRow, /ny_acted_message/);
  assert.equal(T.pt.ny_acted_resend.replace('{d}', '30/11'), 'reenviado em 30/11');
  assert.equal(T.pt.ny_acted_message.replace('{d}', '30/11'), 'mensagem enviada em 30/11');
});

test('RS5-3: a successful Reenviar or Mensagem hides the line at once (the in-memory map), a failed or refused one does not', () => {
  assert.ok(PURE.nyActedMark, 'nyActedMark in the pure block');
  let map = PURE.nyActedMark(null, ID(1).toUpperCase(), 'resend', NOW);
  map = PURE.nyActedMark(map, ID(2), 'message', NOW);
  assert.equal(map[ID(1)].resend, new Date(NOW).toISOString());
  assert.equal(map[ID(2)].message, new Date(NOW).toISOString());
  assert.deepEqual(PURE.needsYou(ROWS, NOW, map).map((x) => x.id), [ID(3)]);
  // the page marks only inside the success branch of each send
  const rs = SCRIPT.match(/function rsSend\(\)\{[\s\S]*?\n  \}\n/)[0];
  const rsOk = rs.match(/if\(x\.status===200&&x\.j&&x\.j\.ok\)\{([^\n]*?)return;\}/)[1];
  assert.match(rsOk, /ACTED=nyActedMark\(ACTED,id,'resend',Date\.now\(\)\)/);
  assert.equal((rs.match(/nyActedMark/g) || []).length, 1, 'never on an error, refusal or limit');
  const ms = SCRIPT.match(/function msgSend\(\)\{[\s\S]*?\n  \}\n/)[0];
  const msOk = ms.match(/if\(x\.status===200&&x\.j&&x\.j\.ok\)\{([^\n]*?)return;\}/)[1];
  assert.match(msOk, /ACTED=nyActedMark\(ACTED,id,'message',Date\.now\(\)\)/);
  assert.equal((ms.match(/nyActedMark/g) || []).length, 1);
});

// ------------------------------------------------------------------ server: GET /api/adm?part=acted
function fakeData(o) {
  o = o || {};
  const seen = [];
  const data = (u) => {
    seen.push(u);
    if (u.startsWith(F.SB + '/rest/v1/admin_actions_log?')) {
      if (o.missing) return F.json({ message: 'relation does not exist' }, 404);
      return F.json([
        { at: at(1), action: 'resend_confirmation', user_id: ID(1), status: 'ok' },
        { at: at(3), action: 'resend_confirmation', user_id: ID(1), status: 'ok' },      // older: the newest wins
        { at: at(0.5), action: 'resend_confirmation', user_id: ID(3), status: 'failed' }, // failed: never counts
        { at: at(0.4), action: 'message_send', user_id: ID(3), status: 'refused' },       // refused: never counts
        { at: at(0.3), action: 'message_send', user_id: ID(3), status: 'pending' },       // pending: never counts
        { at: at(2), action: 'message_send', user_id: ID(2), status: 'ok' },
        { at: at(2), action: 'premium_grant', user_id: ID(2), status: 'ok' },              // other actions: out
        { at: at(31), action: 'message_send', user_id: ID(1), status: 'ok' },             // older than 30 days: out
        { at: at(1), action: 'resend_confirmation', user_id: ID(9), status: 'ok' },       // not in the Contas list: out
      ]);
    }
    if (u === F.SB + '/rest/v1/rpc/admin_accounts_list') {
      return F.json({ rows: ROWS.map((r) => Object.assign({}, r)), tests: [] });
    }
    throw new Error('unexpected ' + u);
  };
  return { data, seen };
}

test('RS5-4 server: part=acted answers the newest successful resend / message per account of the Contas list, last 30 days, no e-mail', async () => {
  F.envOn();
  try {
    const f = fakeData();
    const r = await F.call(adm, { url: '/api/adm?part=acted', headers: F.bearer('admin') }, { data: f.data });
    assert.equal(r.code, 200);
    assert.deepEqual(r.json.acted, { [ID(1)]: { resend: at(1) }, [ID(2)]: { message: at(2) } });
    assert.ok(!/@/.test(r.body), 'no e-mail in the answer');
    const q = f.seen.find((u) => u.includes('admin_actions_log'));
    assert.match(q, /select=at,action,user_id,status/);
    assert.match(q, /status=eq\.ok/);
    assert.match(q, /action=in\.\(resend_confirmation,message_send\)/);
    const since = decodeURIComponent(q.match(/at=gte\.([^&]+)/)[1]);
    const age = (Date.now() - Date.parse(since)) / DAY;
    assert.ok(age > 29.9 && age < 30.1, '30-day window, got ' + age);
  } finally { F.envOff(); }
});

test('RS5-5 server: part=acted is for the admin only (viewer 403, no session 401) and says { missing: true } without the log table', async () => {
  F.envOn();
  try {
    const v = await F.call(adm, { url: '/api/adm?part=acted', headers: F.bearer('viewer') }, { data: fakeData().data });
    assert.equal(v.code, 403);
    assert.ok(!v.json.acted);
    const none = await F.call(adm, { url: '/api/adm?part=acted', headers: {} });
    assert.equal(none.code, 401);
    const miss = await F.call(adm, { url: '/api/adm?part=acted', headers: F.bearer('admin') }, { data: fakeData({ missing: true }).data });
    assert.deepEqual(miss.json.acted, { missing: true });
  } finally { F.envOff(); }
});

test('RS5-6 page: the acted map is read apart (part=acted) once after the main load, admin only, and both Precisa renderers pass it; a muted line says how many wait', () => {
  assert.match(SCRIPT, /function loadActed\(\)\{if\(!ME_ADMIN\)return;AUTH\.api\('GET',null,'\/api\/adm\?part=acted'\)/);
  const load = SCRIPT.match(/function load\(\)\{[\s\S]*?\n  \}\n/)[0];
  assert.ok(load.indexOf('loadActed();') > load.indexOf('render();'), 'after the main answer');
  assert.match(SCRIPT, /function secPrecisa\(\)\{[\s\S]*?needsYou\(rows,Date\.now\(\),ACTED\)/);
  assert.match(SCRIPT, /function mobResumo\(\)\{[\s\S]*?needsYou\(\(D\.accounts_list\|\|\{\}\)\.rows,Date\.now\(\),ACTED\)/);
  const inner = SCRIPT.match(/function precisaInner\([\s\S]*?\n/)[0];
  assert.match(inner, /list\.waiting/);
  assert.match(inner, /ny_waiting_1/);
  assert.match(inner, /ny_waiting_n/);
});

test('RS5-7: the new strings exist in the 6 languages, filled, no em dash, no emoji', () => {
  const keys = ['ny_acted_resend', 'ny_acted_message', 'ny_waiting_1', 'ny_waiting_n'];
  for (const l of LANGS) {
    for (const k of keys) {
      const v = T[l][k];
      assert.ok(typeof v === 'string' && v.trim(), l + ' ' + k);
      assert.ok(!/—/.test(v), 'no em dash: ' + l + ' ' + k);
      assert.ok(!/\p{Extended_Pictographic}/u.test(v), 'no emoji: ' + l + ' ' + k);
      assert.ok(v.includes('{d}'), l + ' ' + k + ' carries {d}');
    }
    assert.ok(T[l].ny_waiting_n.includes('{n}'), l + ' ny_waiting_n carries {n}');
  }
  assert.equal(T.pt.ny_waiting_n.replace('{n}', '2').replace('{d}', '5'), '2 contas esperando a resposta (você agiu nos últimos 5 dias)');
});

test('RS5-8 (founder 2026-12-01, "corrige o há 1 dia"): one day reads in the singular in all 6 languages', () => {
  const ONE = { en: /\b1 day\b/, es: /\b1 día\b/, pt: /\b1 dia\b/, fr: /\b1 jour\b/, de: /\b1 Tag\b/, it: /\b1 giorno\b/ };
  for (const l of LANGS) {
    for (const k of ['ny_unconfirmed_1', 'ny_no_protocol_1']) {
      assert.equal(typeof T[l][k], 'string', l + ' ' + k);
      assert.match(T[l][k], ONE[l], l + ' ' + k + ' singular');
      assert.ok(!T[l][k].includes('{d}'), l + ' ' + k + ' has the number written in');
    }
  }
  const row = HTML.match(/function nyRow\(x\)\{[^\n]*/)[0];
  assert.match(row, /x\.days===1\?'_1':''/, 'nyRow picks the singular text when the count is 1');
});
