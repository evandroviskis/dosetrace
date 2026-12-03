// Founder 2026-12-02, aba 106 "106 A": outcom.io opens a GoDaddy parking page with ads, so no page of the site links
// to it; the text "Outcom" stays (his rule of the same day: what already exists may stay if it does not hurt the image).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const WEB = path.join(__dirname, '..', 'web');
const files = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? files(path.join(d, e.name)) : /\.(html|js)$/.test(e.name) ? [path.join(d, e.name)] : []);

test('106 A: no page links to outcom.io; the footer still says Outcom as plain text', () => {
  for (const f of files(WEB)) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /href=["']https?:\/\/(www\.)?outcom\.io/i, path.relative(WEB, f));
  for (const p of ['index.html', 'divulgadores.html']) {
    assert.match(fs.readFileSync(path.join(WEB, p), 'utf8'), /<span class="f-text">Outcom<\/span>/, p);
  }
  assert.match(fs.readFileSync(path.join(WEB, 'styles.css'), 'utf8'), /\.footer \.f-col \.f-text\s*\{/);
});
