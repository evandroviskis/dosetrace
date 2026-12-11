// Card adm 113 (founder "113 pode", 2026-12-07; publish needs "113 pode publicar"): dosetrace.io/app is the
// Website session's separate Vercel project (dosetrace-app, team Dosetrace), served through a rewrite so the
// visitor stays on dosetrace.io. Address sent by the Website session 2026-12-10 after its proofs LG-4, LG-6,
// CC-3, DD-2. That project serves its own security headers and the SPA fallback for every /app section.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const V = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
const ORIGIN = 'https://dosetrace-app.vercel.app';

test('113: /app and every /app path go to the dosetrace-app project, same path', () => {
  const rw = V.rewrites || [];
  const find = (src) => rw.find((r) => r.source === src);
  assert.deepEqual(find('/app'), { source: '/app', destination: ORIGIN + '/app' });
  assert.deepEqual(find('/app/:path*'), { source: '/app/:path*', destination: ORIGIN + '/app/:path*' });
  const other = rw.filter((r) => /^https?:/.test(r.destination) && !r.destination.startsWith(ORIGIN + '/app'));
  assert.equal(other.length, 0, 'no other external rewrite');
});

test('113: nothing in this site shadows /app (no web/app page, no redirect, no header block)', () => {
  assert.ok(!fs.existsSync(path.join(ROOT, 'web', 'app')), 'no web/app directory');
  assert.ok(!fs.existsSync(path.join(ROOT, 'web', 'app.html')), 'no web/app.html');
  assert.ok(!(V.redirects || []).some((r) => /^\/app(\/|$)/.test(r.source)), 'no redirect on /app');
  assert.ok(!(V.headers || []).some((h) => /^\/app(\/|$|\()/.test(h.source)), 'headers come from the dosetrace-app project');
});

test('113: the sitemap never lists /app', () => {
  const map = fs.readFileSync(path.join(ROOT, 'web', 'sitemap.xml'), 'utf8');
  assert.doesNotMatch(map, /dosetrace\.io\/app/);
});
