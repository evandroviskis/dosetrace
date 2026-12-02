// Run: node serve.cjs <worktree>/web 8791 & then node cdp.cjs jobs.json (jobs: [{out,w,h,dsf,mobile,q}]).
// Screenshots through the DevTools protocol with an exact viewport. Usage: node cdp.cjs <jobs.json>
// jobs: [{ out, w, h, dsf, mobile, q, after? (JS run before the shot) }]
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path');
const CH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const jobs = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const port = 9333;
const ch = spawn(CH, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--user-data-dir=' + path.join(require('os').tmpdir(), 'dc-board-chrome'), '--remote-debugging-port=' + port, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  let ver;
  for (let i = 0; i < 50; i++) { try { ver = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json(); if (ver.length) break; } catch (e) {} await sleep(200); }
  const page = ver.find((x) => x.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const pend = {};
  ws.onmessage = (m) => { const j = JSON.parse(m.data); if (j.id && pend[j.id]) { pend[j.id](j); delete pend[j.id]; } };
  const send = (method, params) => new Promise((r) => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  await send('Page.enable'); await send('Runtime.enable');
  for (const j of jobs) {
    await send('Emulation.setDeviceMetricsOverride', { width: j.w, height: j.h, deviceScaleFactor: j.dsf || 1, mobile: !!j.mobile });
    await send('Page.navigate', { url: 'http://127.0.0.1:8791/h.html?' + (j.q || '') });
    for (let i = 0; i < 60; i++) { const r = await send('Runtime.evaluate', { expression: 'document.body && document.body.getAttribute("data-ready")', returnByValue: true }); if (r.result && r.result.result && r.result.result.value === '1') break; await sleep(100); }
    await sleep(250);
    if (j.after) { await send('Runtime.evaluate', { expression: j.after, awaitPromise: true }); await sleep(300); }
    const chk = await send('Runtime.evaluate', { expression: 'JSON.stringify({sw:document.documentElement.scrollWidth,iw:innerWidth})', returnByValue: true });
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(j.out, Buffer.from(shot.result.data, 'base64'));
    console.log(path.basename(j.out), chk.result.result.value);
  }
  ws.close(); ch.kill();
})().catch((e) => { console.error(e); ch.kill(); process.exit(1); });
