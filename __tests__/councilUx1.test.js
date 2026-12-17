'use strict';
// DT Council UX/UI findings, build 1.3.3 (2026-12-17): consult sheet (frozen date column, no empty ruled row, Premium chip token,
// empty period), Hoje measurement rows (mono time and value, glyph size), diary rows that fit their content, and the Android
// picker picture for Android 9-11 (transparent margin so the launcher never crops the rounded corners).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const sheet = read('screens/components/InsulinConsultSheet.js');

test('consult sheet: the date column stays frozen while the table scrolls sideways', () => {
  assert.match(sheet, /Animated\.ScrollView/, 'the table scrolls in an Animated.ScrollView');
  assert.match(sheet, /Animated\.event\(\s*\[\s*\{\s*nativeEvent:\s*\{\s*contentOffset:\s*\{\s*x:\s*scrollX/, 'the offset feeds scrollX');
  assert.match(sheet, /translateX:\s*scrollX/, 'the date cells follow the offset');
  assert.match(sheet, /zIndex:\s*1/, 'the date cells draw over the cells that slide under them');
});

test('consult sheet: the last row has no rule of its own (the notice carries the rule), so no empty ruled row shows', () => {
  assert.match(sheet, /tRowLast/);
  assert.match(sheet, /tRowLast:\s*\{[^}]*borderBottomWidth:\s*0/);
});

test('consult sheet: the Premium chip uses the same outlined chip as the rest of the app', () => {
  const tag = sheet.match(/\btag:\s*\{([^}]*)\}/)[1];
  assert.match(tag, /borderColor:\s*c\.line/);
  assert.doesNotMatch(tag, /backgroundColor/);
  assert.match(sheet.match(/tagText:\s*\{([^}]*)\}/)[1], /color:\s*c\.ink2/);
});

test('consult sheet: a period with no records shows the empty state and offers no CSV or PDF', () => {
  assert.match(sheet, /const empty = sheet\.rows\.length === 0/);
  assert.match(sheet, /empty \? \(\s*<View style=\{s\.emptyBox\}/, 'the paper shows the empty state instead of the table');
  assert.match(sheet, /disabled=\{!!busy \|\| empty\}/);
  assert.match(sheet, /if \(busy \|\| empty\) return;/, 'share does nothing for an empty period');
});

test('Hoje: the measurement rows use the mono token for the time and the value, and a glyph as readable as the dose marker', () => {
  const today = read('screens/TodayScreen.js');
  assert.match(today, /insMono:\s*\{\s*fontFamily:\s*MONO\['500'\]/);
  const i = today.indexOf('todayMeas.map(');
  const block = today.slice(i, i + 1800);
  assert.match(block, /style=\{s\.insMono\}/);
  assert.match(block, /'pressure' \|\| r\.kind === 'other' \? 22 : 16/);
});

test('diary list: a row with no second line is as tall as its content', () => {
  const d = read('screens/components/InsulinDiarySection.js');
  const row = d.match(/\n  row:\s*\{([^}]*)\}/)[1];
  assert.doesNotMatch(row, /minHeight:\s*56/);
  assert.match(row, /minHeight:\s*44/);
});

function decodePng(buf) {
  let p = 8; const idat = []; let w; let h;
  while (p < buf.length) {
    const len = buf.readUInt32BE(p); const type = buf.subarray(p + 4, p + 8).toString('latin1');
    const data = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); assert.equal(data[8], 8); assert.equal(data[9], 6); assert.equal(data[12], 0); }
    if (type === 'IDAT') idat.push(data);
    p += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat)); const bpp = 4; const stride = w * bpp;
  const out = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x];
      const a = x >= bpp ? out[y * stride + x - bpp] : 0; const b = y ? out[(y - 1) * stride + x] : 0; const c = x >= bpp && y ? out[(y - 1) * stride + x - bpp] : 0;
      const pa = Math.abs(b - c); const pb = Math.abs(a - c); const pc = Math.abs(a + b - 2 * c);
      const pr = f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? ((a + b) >> 1) : (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
      out[y * stride + x] = (v + pr) & 255;
    }
  }
  return { w, h, alpha: (x, y) => out[y * stride + x * bpp + 3], px: (x, y) => [...out.subarray(y * stride + x * bpp, y * stride + x * bpp + 3)] };
}

test('picker picture for Android 9-11: the card sits inside a transparent margin (a launcher that crops the edge never clips the corners), light and dark', () => {
  for (const d of ['drawable-nodpi', 'drawable-night-nodpi']) {
    const img = decodePng(fs.readFileSync(path.join(root, 'modules/dt-widget/android/src/main/res', d, 'dt_preview.png')));
    const m = Math.round(img.w * 0.05);
    for (let k = 0; k < m; k++) {
      for (let i = 0; i < img.w; i += 7) { assert.equal(img.alpha(i, img.h - 1 - k), 0, `${d} bottom margin`); assert.equal(img.alpha(i, k), 0, `${d} top margin`); assert.equal(img.alpha(k, i), 0, `${d} left margin`); assert.equal(img.alpha(img.w - 1 - k, i), 0, `${d} right margin`); }
    }
    assert.equal(img.alpha(Math.floor(img.w / 2), Math.floor(img.h / 2)), 255, `${d} the card is opaque`);
    assert.equal(img.alpha(img.w * 0.075 | 0, img.h * 0.075 | 0), 0, `${d} top-left corner is rounded (transparent)`);
    assert.equal(img.alpha(img.w * 0.925 | 0, img.h * 0.925 | 0), 0, `${d} bottom-right corner is rounded (transparent)`);
  }
  const l = decodePng(fs.readFileSync(path.join(root, 'modules/dt-widget/android/src/main/res/drawable-nodpi/dt_preview.png')));
  const n = decodePng(fs.readFileSync(path.join(root, 'modules/dt-widget/android/src/main/res/drawable-night-nodpi/dt_preview.png')));
  assert.ok(l.px(220, 380)[0] > 200 && n.px(220, 380)[0] < 80, 'light card is light, dark card is dark');
});
