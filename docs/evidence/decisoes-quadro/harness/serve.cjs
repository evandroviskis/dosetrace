// Static server for the render evidence: web/ of the worktree + the harness page. Local only.
const http = require('http'), fs = require('fs'), path = require('path');
const WEB = process.argv[2], H = path.join(__dirname, 'h.html');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.ttf': 'font/ttf', '.css': 'text/css', '.png': 'image/png' };
http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const f = u === '/h.html' ? H : path.join(WEB, path.normalize(u).replace(/^(\.\.[\/\\])+/, ''));
  if (!f.startsWith(WEB) && f !== H) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (e, b) => { if (e) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(b); });
}).listen(Number(process.argv[3] || 8791), '127.0.0.1');
