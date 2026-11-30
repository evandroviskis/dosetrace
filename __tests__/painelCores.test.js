// Navy, ivory and gold in the panel and DT Admin (docs/specs/painel-cores.md, decision 91, PC1-PC4).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const HTML = read('web/adm.html');

function block(sel) {
  const i = HTML.indexOf(sel + '{');
  assert.ok(i > -1, sel);
  return HTML.slice(i, HTML.indexOf('}', i));
}
function tok(b, name) {
  const m = b.match(new RegExp('--' + name + ':\\s*(#[0-9A-Fa-f]{6})'));
  assert.ok(m, name);
  return m[1].toUpperCase();
}
function lum(h) {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const NIGHT = block('  :root');
const DAY = block('  :root[data-theme="light"]');

test('PC1: Night is navy with ivory letters, Day is ivory with navy letters, gold as the accent', () => {
  assert.strictEqual(tok(NIGHT, 'bg'), '#172D4D');
  assert.strictEqual(tok(NIGHT, 'ink'), '#F4F1EA');
  assert.strictEqual(tok(NIGHT, 'accent2'), '#B58A45');
  assert.strictEqual(tok(DAY, 'bg'), '#F4F1EA');
  assert.strictEqual(tok(DAY, 'ink'), '#172D4D');
  for (const old of ['#0C1B2E', '#12263C', '#EAF2FB', '#EEF3F9', '#0C2340', '#46C6EE', '#2CD3A7', '#E8776B']) {
    assert.ok(!HTML.toUpperCase().includes(old), 'old colour ' + old + ' still in adm.html');
  }
});

test('PC2: the logo stays original (blue dot in the panel, DT Admin launcher icon unchanged)', () => {
  assert.strictEqual(tok(NIGHT, 'brand'), '#4FA3E8');
  assert.strictEqual(tok(DAY, 'brand'), '#2A78C2');
  assert.match(HTML, /\.brand \.dot\{[^}]*background:var\(--brand\)/);
  const icon = read('dtadmin/res/drawable/ic_launcher.xml');
  assert.ok(icon.includes('android:fillColor="#0C2340"') && icon.includes('android:fillColor="#4F8EF7"') && icon.includes('android:strokeColor="#FFFFFF"'));
});

test('PC3: text and accents are readable in both themes', () => {
  for (const [b, name] of [[NIGHT, 'Night'], [DAY, 'Day']]) {
    for (const bg of ['bg', 'surface', 'surface2']) {
      for (const fg of ['ink', 'muted', 'accent', 'good', 'warn']) {
        const r = ratio(tok(b, fg), tok(b, bg));
        assert.ok(r >= 4.5, `${name}: ${fg} on ${bg} = ${r.toFixed(2)}`);
      }
      assert.ok(ratio(tok(b, 'bad'), tok(b, bg)) >= 4.3, `${name}: bad on ${bg}`);
    }
    assert.ok(ratio(tok(b, 'accent-ink'), tok(b, 'accent')) >= 4.5, `${name}: text on accent buttons`);
  }
});

test('PC4: Geist comes from the site itself and the /adm policy keeps font-src self', () => {
  for (const w of ['400Regular', '500Medium', '600SemiBold', '700Bold']) {
    assert.ok(fs.existsSync(path.join(ROOT, 'web/assets/fonts/Geist_' + w + '.ttf')), w);
    assert.ok(HTML.includes('url(/assets/fonts/Geist_' + w + '.ttf)'), w);
  }
  assert.ok(fs.existsSync(path.join(ROOT, 'web/assets/fonts/OFL.txt')));
  const v = JSON.parse(read('vercel.json'));
  const csp = v.headers.filter((h) => h.source === '/adm').flatMap((h) => h.headers).find((x) => x.key === 'Content-Security-Policy').value;
  assert.match(csp, /font-src 'self'/);
  assert.ok(!/fonts\.googleapis|fonts\.gstatic/.test(HTML));
});

test('PC6 (code half): DT Admin native screens use the palette', () => {
  const main = read('dtadmin/src/io/outcom/dtadmin/MainActivity.java');
  assert.match(main, /NAVY = "#172D4D", IVORY = "#F4F1EA"/);
  assert.ok(!/#0C2340|#EEF2F7|Color\.WHITE/.test(main));
  assert.match(read('dtadmin/src/io/outcom/dtadmin/AlertJob.java'), /setColor\(android\.graphics\.Color\.parseColor\("#B58A45"\)\)/);
});
