'use strict';
// Pass 3 of the iOS proof of the measurements diary: the time column is one fixed width in every language and
// 12 / 24 h; the "Confira os numeros" line takes the place of the pressure hint (no gap, no jump).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { formatTime, timeColumnWidth } = require('../lib/timeFormat');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('pass3 defect 2: the diary time column has one width that fits the longest time of every language and format', () => {
  const src = read('screens/components/InsulinDiarySection.js');
  assert.match(src, /timeColumnWidth\(language, timeFormat\)/, 'the list gets its width from timeColumnWidth');
  assert.ok(!/minWidth: 48/.test(src), 'no minWidth that grows with the text');
  for (const language of ['en', 'pt', 'es', 'fr', 'de', 'it']) {
    for (const fmt of ['auto', '12h', '24h']) {
      const w = timeColumnWidth(language, fmt);
      for (let h = 0; h < 24; h++) for (const m of [0, 9, 31, 59]) {
        const txt = formatTime(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`, language, fmt);
        assert.ok(txt.length * 14 * 0.6 <= w, `${language}/${fmt}: "${txt}" fits ${w}`);
      }
    }
  }
  assert.ok(timeColumnWidth('en', '12h') > timeColumnWidth('en', '24h'), '12 h is wider than 24 h');
});

test('pass3 defect 4: the pressure hint and the "Confira os numeros" line share one place (no reserved gap, no shift)', () => {
  const sheet = read('screens/components/MeasurementSheet.js');
  const block = sheet.slice(sheet.indexOf("f.kind === 'pressure' ?"), sheet.indexOf("f.kind === 'other' ?"));
  assert.ok(!/checkSlot/.test(sheet), 'no reserved slot');
  assert.match(block, /plan\.ok && plan\.check \? t\('meas_check_line'\) : t\('meas_pressure_hint'\)/, 'one Text: the check line when it applies, else the hint');
  assert.equal((block.match(/meas_pressure_hint/g) || []).length, 1);
  assert.equal((block.match(/meas_check_line/g) || []).length, 1);
});

test('pass3 defect 3: the explainer sheet fits the window inside its side and top safe areas (iPhone Duo closed: 466 wide, 84 of it a status column)', () => {
  const { explainerSheetBox } = require('../lib/sheetInset');
  // the Duo, as measured on the simulator: window 466x678, right inset 84, bottom gap 56 (proof pass 3)
  const duo = explainerSheetBox({ winW: 466, winH: 678, left: 0, right: 84, top: 0, bottomGap: 56 });
  assert.ok(duo.width <= 466 - 84 - 16, `width ${duo.width} fits the content area beside the status column`);
  assert.ok(duo.maxHeight <= 678 - 56, `maxHeight ${duo.maxHeight} leaves the bottom gap`);
  // a normal phone, a wide window and a tiny one: never wider than the window minus 16, 560 at most
  assert.equal(explainerSheetBox({ winW: 393, winH: 852, left: 0, right: 0, top: 59, bottomGap: 56 }).width, 377);
  assert.equal(explainerSheetBox({ winW: 1000, winH: 800, left: 0, right: 0, top: 0, bottomGap: 22 }).width, 560);
  assert.equal(explainerSheetBox({ winW: 320, winH: 480, left: 44, right: 44, top: 0, bottomGap: 22 }).width, 216);
  // the height never goes under the status bar
  assert.ok(explainerSheetBox({ winW: 393, winH: 852, left: 0, right: 0, top: 59, bottomGap: 56 }).maxHeight <= 852 - 56 - 59);
  const src = fs.readFileSync(path.join(__dirname, '..', 'components/FeatureExplainers.js'), 'utf8');
  assert.match(src, /explainerSheetBox\(/, 'the sheet takes its box from explainerSheetBox');
  assert.ok(!/const sheetW = Math\.min\(winW - 16, 560\)/.test(src), 'no width from the bare window size');
});
