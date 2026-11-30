'use strict';
/**
 * Site visit and store-button tap counter: POST /api/hit, sent by the site with navigator.sendBeacon.
 * Spec docs/specs/download-page.md §1 items 2, 6 and §4 (founder approved 2026-11-30).
 *
 * Body (JSON, at most 512 bytes, text/plain or application/json):
 *   { p: page path, e: 'visit'|'click_ios'|'click_android', src: ?src= (a group or a creator code),
 *     ref: the referrer HOST only, c: ?c= creator code, cmp: ?cmp= campaign, d: 'ios'|'android'|'desktop' }
 * The server reduces everything to the fixed groups and calls site_hit() (service role), which adds 1 to a
 * per-day counter. Nothing personal is stored or logged: no IP, user agent, cookie, full address or time.
 * The answer is ALWAYS 204 with no body (refused, bot, Supabase down or counted look the same to a robot).
 * Refused without a write: wrong Origin, body over 512 bytes, bad JSON, event outside the list, robot user agent.
 */
const C = require('./_creators.js');

const MAX_BYTES = 512;
const EVENTS = ['visit', 'click_ios', 'click_android'];
const SOURCES = ['tiktok', 'instagram', 'facebook', 'youtube', 'x', 'reddit', 'threads', 'email', 'site', 'google', 'bing', 'outro_site', 'direto', 'qr'];
const DEVICES = ['ios', 'android', 'desktop'];
const RPC_TIMEOUT_MS = 1500;
const BOT_RE = /bot|crawl|spider|slurp|facebookexternalhit|facebot|preview|headless|lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|embedly|whatsapp|telegram|discord|pinterest|vkshare|skypeuri|semrush|ahrefs|yandex|baidu|phantomjs|selenium|puppeteer|playwright|curl\/|wget\/|python-|okhttp|go-http-client|axios|node-fetch|scrapy|java\//i;

function header(req, name) { const v = (req.headers || {})[name]; return Array.isArray(v) ? v[0] : (v == null ? '' : String(v)); }

function allowedOrigin(origin) {
  if (origin === 'https://dosetrace.io') return true;
  return process.env.VERCEL_ENV !== 'production' && origin === 'http://localhost:4331';
}

const isBot = (ua) => !ua || BOT_RE.test(ua);

// Referrer host → group. The client sends the host only; a full URL is reduced to its host here and the rest dropped.
function refGroup(raw) {
  let host = String(raw == null ? '' : raw).trim().toLowerCase();
  if (!host) return 'direto';
  if (host.indexOf('/') >= 0 || host.indexOf(':') >= 0) {
    try { host = new URL(host.indexOf('://') >= 0 ? host : 'https://' + host).hostname; } catch (e) { return 'outro_site'; }
  }
  host = host.replace(/^www\./, '').replace(/\.$/, '');
  if (!/^[a-z0-9.-]{1,253}$/.test(host)) return 'outro_site';
  const has = (d) => host === d || host.endsWith('.' + d);
  if (has('tiktok.com')) return 'tiktok';
  if (has('instagram.com')) return 'instagram';
  if (has('facebook.com') || has('fb.com')) return 'facebook';
  if (has('youtube.com') || host === 'youtu.be') return 'youtube';
  if (has('x.com') || host === 't.co' || has('twitter.com')) return 'x';
  if (has('reddit.com')) return 'reddit';
  if (has('threads.net') || has('threads.com')) return 'threads';
  if (/(^|\.)google\.[a-z.]+$/.test(host)) return 'google';
  if (has('bing.com')) return 'bing';
  if (has('dosetrace.io')) return 'site';
  return 'outro_site';
}

function pageOf(p) {
  const path = String(p == null ? '' : p).split(/[?#]/)[0].replace(/\.html$/, '').replace(/\/+$/, '') || '/';
  if (path === '/' || path === '/index') return '/';
  if (path === '/download') return '/download';
  if (path === '/privacy' || path === '/privacy-policy') return '/privacy';
  return 'outra';
}

const str = (v) => (typeof v === 'string' ? v.trim().toLowerCase() : '');
const slugOfCode = (v) => { const pc = C.parseCode(v); return pc ? C.slugOf(pc.base) : null; };

/**
 * The validated body → the site_hit() arguments, or null when it must not be counted.
 * Origin rule: src (a group) wins over ref; src that is not a group is a creator code when it has the shape of one,
 * else 'outro'. A creator (c, or src) goes as p_creator with p_origin = the src group or '' (the database turns an
 * unknown or paused creator into that origin, or 'outro' when the creator was the only source).
 */
function classify(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return null;
  const e = b.e;
  if (typeof e !== 'string' || EVENTS.indexOf(e) < 0) return null;
  const src = str(b.src), c = str(b.c);
  let origin, creator = '';
  const srcGroup = src && SOURCES.indexOf(src) >= 0 ? src : '';
  if (c) {
    const slug = slugOfCode(c);
    if (slug) { creator = slug; origin = srcGroup; } else origin = srcGroup || 'outro';
  } else if (src) {
    if (srcGroup) origin = srcGroup;
    else { const slug = slugOfCode(src); if (slug) { creator = slug; origin = ''; } else origin = 'outro'; }
  } else origin = refGroup(b.ref);
  const cmp = str(b.cmp);
  const d = str(b.d);
  return {
    p_page: pageOf(b.p), p_event: e, p_origin: origin, p_creator: creator,
    p_campaign: /^[a-z0-9_-]{0,32}$/.test(cmp) ? cmp : '',
    p_device: DEVICES.indexOf(d) >= 0 ? d : 'desktop',
  };
}

// The body as an object, or null (too big / not JSON). Vercel may have parsed it already (object or string).
async function readBody(req) {
  const len = Number(header(req, 'content-length'));
  if (len > MAX_BYTES) return null;
  let raw = req.body;
  if (raw === undefined && typeof req.on === 'function') {
    raw = await new Promise((resolve) => {
      const chunks = []; let size = 0; let done = false;
      const end = (v) => { if (!done) { done = true; resolve(v); } };
      req.on('data', (ch) => { size += ch.length; if (size > MAX_BYTES) { end(null); return; } chunks.push(ch); });
      req.on('end', () => end(Buffer.concat(chunks).toString('utf8')));
      req.on('error', () => end(null));
    });
    if (raw === null) return null;
  }
  if (raw == null) return null;
  if (Buffer.isBuffer(raw)) raw = raw.toString('utf8');
  if (typeof raw === 'string') {
    if (Buffer.byteLength(raw, 'utf8') > MAX_BYTES) return null;
    try { return JSON.parse(raw); } catch (e) { return null; }
  }
  if (typeof raw === 'object') {
    let s; try { s = JSON.stringify(raw); } catch (e) { return null; }
    return Buffer.byteLength(s, 'utf8') > MAX_BYTES ? null : raw;
  }
  return null;
}

async function siteHit(args) {
  const url = (process.env.SUPABASE_URL || '').replace(/\/$/, ''), key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return false;
  const ctrl = new AbortController(); const tm = setTimeout(() => ctrl.abort(), RPC_TIMEOUT_MS);
  try {
    const r = await fetch(`${url}/rest/v1/rpc/site_hit`, { method: 'POST', signal: ctrl.signal, headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    return r.ok;
  } catch (e) { return false; } finally { clearTimeout(tm); }
}

function noContent(res) {
  res.statusCode = 204; if (typeof res.status === 'function') res.status(204);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end();
}

async function handler(req, res) {
  try {
    if (String(req.method || '').toUpperCase() !== 'POST') return noContent(res);
    if (!allowedOrigin(header(req, 'origin'))) return noContent(res);
    if (isBot(header(req, 'user-agent'))) return noContent(res);
    const args = classify(await readBody(req));
    if (args) await siteHit(args);
  } catch (e) { /* never an error page: always 204 */ }
  return noContent(res);
}

module.exports = handler;
Object.assign(module.exports, { classify, refGroup, pageOf, isBot, allowedOrigin, readBody, MAX_BYTES, SOURCES, EVENTS, RPC_TIMEOUT_MS });
