#!/usr/bin/env node
// Listener of the "Decisões" board for one Claude session (founder 2026-12-02, aba 105; docs/specs/decisoes-quadro.md §2).
// Run it with the Monitor tool when the session opens:
//   node "<this file>" "<path to the session's signal key file>"
// Every line it prints wakes the session. It prints only:
//   "ouvinte ligado (<origem>)"                      once, when the channel is open
//   "decisao <origem> nº <sort> <evento> <id> <hora>" each time the founder answers, writes, moves or finishes a card
//   "aviso <origem> <hora>"                           when he presses "Avisar as sessões"
//   "nina <origem> mensagem nina:<id> <hora>"          a message in Nina's inbox (Ads session, same channel)
//   "decisao <origem>: mudou enquanto a conexão caiu" after a reconnect, when the signal moved meanwhile
//   "ouvinte parado: <motivo>"                         when it cannot work (missing key file, key refused)
// It never prints the key nor the channel name (the Monitor output enters the session's context).
// Needs Node 22+ (global WebSocket and fetch). Reads the Supabase URL and the public anon key from the app's eas.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HOME = process.env.HOME || '';
const EAS = process.env.DT_EAS_JSON || path.join(HOME, 'Desktop/Second Brain/dosetrace/codigo/eas.json');
const HEARTBEAT_MS = 25000;

export function readConf(easText) {
  const url = (easText.match(/"EXPO_PUBLIC_SUPABASE_URL"\s*:\s*"([^"]+)"/) || [])[1];
  const anon = (easText.match(/"EXPO_PUBLIC_SUPABASE_ANON_KEY"\s*:\s*"([^"]+)"/) || [])[1];
  return url && anon ? { url: url.replace(/\/$/, ''), anon } : null;
}

export function socketUrl(conf) {
  return conf.url.replace(/^http/, 'ws') + '/realtime/v1/websocket?apikey=' + encodeURIComponent(conf.anon) + '&vsn=1.0.0';
}

export function joinMessage(topic, ref) {
  return JSON.stringify({ topic: 'realtime:' + topic, event: 'phx_join', ref: String(ref), join_ref: String(ref),
    payload: { config: { broadcast: { self: false, ack: false }, presence: { key: '' }, private: false } } });
}

const clean = (s, max) => String(s == null ? '' : s).replace(/[^\p{L}\p{N}:.+\- ]/gu, '').slice(0, max || 40);

// One line for one Realtime frame, or null when the frame is not a board notice.
export function lineFor(frame, label) {
  if (!frame || frame.event !== 'broadcast' || !frame.payload || frame.payload.event !== 'decisao') return null;
  const p = frame.payload.payload || {};
  const o = clean(p.origem || label, 7) || clean(label, 7);
  if (p.event === 'aviso') return 'aviso ' + (clean(p.origem, 7) || 'todas') + ' ' + clean(p.at);
  // Nina's inbox (Ads session, 2026-12-02) rides the ads channel with id "nina:<id>" and no card number.
  if (p.event === 'nina' || /^nina:/.test(String(p.id || ''))) return 'nina ' + o + ' mensagem ' + clean(p.id, 60) + ' ' + clean(p.at);
  const ev = { resposta: 'resposta', mensagem: 'mensagem', feito: 'feito' }[p.event];
  if (!ev) return null;
  return 'decisao ' + o + ' nº ' + (Number.isFinite(Number(p.sort)) ? Number(p.sort) : '?') + ' ' + ev + ' ' + clean(p.id, 36) + ' ' + clean(p.at);
}

async function rpc(conf, name, body) {
  const r = await fetch(conf.url + '/rest/v1/rpc/' + name, {
    method: 'POST',
    headers: { apikey: conf.anon, Authorization: 'Bearer ' + conf.anon, 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error('rpc ' + r.status);
  return r.json();
}

function signalMark(sig, label) {
  const s = sig && sig[label];
  return s ? [s.ultima_resposta || '-', s.ultimo_aviso || '-'].join('|') : null;
}

export async function main(argv, out) {
  const say = out || ((s) => process.stdout.write(s + '\n'));
  const keyFile = argv[0];
  let key = '';
  try { key = fs.readFileSync(keyFile, 'utf8').trim(); } catch (e) { say('ouvinte parado: sem o arquivo da chave'); return 1; }
  let conf = null;
  try { conf = readConf(fs.readFileSync(EAS, 'utf8')); } catch (e) { conf = null; }
  if (!conf) { say('ouvinte parado: sem o endereço do Supabase'); return 1; }
  let ch = null;
  try { ch = await rpc(conf, 'founder_decisions_channel', { p_token: key }); } catch (e) { ch = null; }
  if (!ch || !ch.topic || !ch.label) { say('ouvinte parado: chave recusada'); return 1; }
  const label = ch.label, topic = ch.topic;
  let mark = null;
  try { mark = signalMark(await rpc(conf, 'founder_decisions_signal', { p_token: key }), label); } catch (e) { mark = null; }

  let ref = 0, announced = false, wait = 2000, hb = null;
  const connect = () => {
    const ws = new WebSocket(socketUrl(conf));
    ws.onopen = () => {
      ws.send(joinMessage(topic, ++ref));
      hb = setInterval(() => { try { ws.send(JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++ref) })); } catch (e) { /* reconnects below */ } }, HEARTBEAT_MS);
    };
    ws.onmessage = async (m) => {
      let f = null; try { f = JSON.parse(typeof m.data === 'string' ? m.data : String(m.data)); } catch (e) { return; }
      if (f.event === 'phx_reply' && f.topic === 'realtime:' + topic && f.payload && f.payload.status === 'ok') {
        wait = 2000;
        if (!announced) { announced = true; say('ouvinte ligado (' + label + ')'); return; }
        // Reconnected: did anything change while the socket was down?
        try {
          const now = signalMark(await rpc(conf, 'founder_decisions_signal', { p_token: key }), label);
          if (mark && now && now !== mark) say('decisao ' + label + ': mudou enquanto a conexão caiu; ler a aba');
          if (now) mark = now;
        } catch (e) { /* next notice or the per-prompt hook covers it */ }
        return;
      }
      const line = lineFor(f, label);
      if (line) say(line);
    };
    ws.onclose = () => { if (hb) clearInterval(hb); hb = null; setTimeout(connect, wait); wait = Math.min(wait * 2, 60000); };
    ws.onerror = () => { try { ws.close(); } catch (e) { /* onclose reconnects */ } };
  };
  connect();
  return new Promise(() => {}); // runs until the Monitor stops it
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main(process.argv.slice(2)).then((code) => { if (code) process.exit(code); });
}
