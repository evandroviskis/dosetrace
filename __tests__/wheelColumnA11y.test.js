'use strict';
// Found 2026-12-03 reading the iOS accessibility tree on the iPhone simulator (docs/evidence/a11y-sheets/
// iphone-a11y-picker-sheet.txt): each wheel column (WheelColumn, screens/components/ProtocolParts.js) was an
// adjustable element with no label of its own, so VoiceOver read every value of the column as its label
// ("jan., fev., mar., …, dez., Barra de rolagem horizontal, 1 página"). Each column now says what it holds (Mês,
// Dia, Ano, Hora, Minuto, AM/PM), the chosen row is its value, and swipe up / down still turns it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { dateColumns, timeColumns } = require('../lib/wheelPick');
const { wheelColumns } = require('../lib/bodyDates');
const src = fs.readFileSync(path.join(__dirname, '../i18n/translations.js'), 'utf8').replace(/export\s+const/g, 'const') + '\nmodule.exports = { translations };';
const mod = { exports: {} };
new Function('module', 'exports', src)(mod, mod.exports);
const { translations } = mod.exports;

const ROOT = path.join(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const NOW = new Date(2026, 11, 3, 12, 0);
const KINDS = ['month', 'day', 'year', 'hour', 'minute', 'dayPart'];

test('WCA-1: every column the app builds says what it holds', () => {
  assert.deepEqual(dateColumns('2026-11-24', NOW, MN).map((c) => c.kind), ['month', 'day', 'year']);
  assert.deepEqual(dateColumns('', NOW, MN, { minISO: '2026-01-01', yearsAhead: 5 }).map((c) => c.kind), ['month', 'day', 'year']);
  assert.deepEqual(wheelColumns('2026-11-24', NOW, MN).map((c) => c.kind), ['month', 'day', 'year']);
  assert.deepEqual(timeColumns('19:42', true, ['AM', 'PM']).map((c) => c.kind), ['hour', 'minute', 'dayPart']);
  assert.deepEqual(timeColumns('19:42', false, ['AM', 'PM']).map((c) => c.kind), ['hour', 'minute']);
});

test('WCA-2: the column is labelled by its kind, valued by the chosen row, and still adjustable', () => {
  const parts = read('screens', 'components', 'ProtocolParts.js');
  const col = parts.slice(parts.indexOf('function WheelColumn('), parts.indexOf('export function DTWheel'));
  assert.match(col, /accessibilityRole="adjustable"/);
  assert.match(col, /accessibilityLabel=\{label\}/);
  assert.match(col, /accessibilityValue=\{\{ text: values\[live\] \}\}/);
  assert.match(col, /accessibilityActions=\{\[\{ name: 'increment' \}, \{ name: 'decrement' \}\]\}/);
  const wheel = parts.slice(parts.indexOf('export function DTWheel'), parts.indexOf('export function DTWheel') + 900);
  assert.match(wheel, /label=\{col\.kind \? t\(`wheel_\$\{col\.kind\}`\) : undefined\}/);
});

test('WCA-3: every DTWheel in the app gets columns that carry their kind', () => {
  const BUILDERS = /^(dateColumns|timeColumns|wheelColumns)\(/;
  const files = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.js$/.test(e.name)) files.push(p); } };
  walk(path.join(ROOT, 'screens'));
  let seen = 0;
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    const re = /<DTWheel[\s\S]*?columns=\{([\s\S]*?)\}\s*(?:onChange|\/>)/g;
    let m;
    while ((m = re.exec(src))) {
      seen++;
      const expr = m[1].trim();
      if (BUILDERS.test(expr) || expr === 'shown.wheel.columns') continue;
      assert.match(expr, /kind: '(month|day|year|hour|minute|dayPart)'/, `${path.relative(ROOT, f)}: a DTWheel column without its kind: ${expr}`);
    }
  }
  assert.ok(seen >= 10, `found ${seen} wheels`);
});

test('WCA-4: the column names exist in all six languages, read naturally', () => {
  for (const lang of ['en', 'es', 'pt', 'fr', 'de', 'it']) {
    for (const k of KINDS) assert.ok(translations[lang][`wheel_${k}`], `${lang}: wheel_${k}`);
  }
  assert.deepEqual(KINDS.map((k) => translations.pt[`wheel_${k}`]), ['Mês', 'Dia', 'Ano', 'Hora', 'Minuto', 'AM/PM']);
  assert.deepEqual(KINDS.map((k) => translations.en[`wheel_${k}`]), ['Month', 'Day', 'Year', 'Hour', 'Minute', 'AM/PM']);
});
