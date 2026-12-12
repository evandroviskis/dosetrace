#!/usr/bin/env node
'use strict';
// Server-sent iPhone reminders (docs/specs/server-reminders.md SR-6 / SR-7): the sender
// (supabase/functions/send-reminders) plans and writes reminders with the app's OWN rules and words,
// never a hand-kept copy. This script writes supabase/functions/send-reminders/shared.gen.js from the
// app's pure modules (lib/notificationPlan.js and what it needs) and the notification strings of
// i18n/translations.js. __tests__/serverReminders.test.js fails when the file is out of date.
//
//   node scripts/gen-server-reminders.cjs          → writes the file
//   node scripts/gen-server-reminders.cjs --check  → exit 1 when it is out of date
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'supabase', 'functions', 'send-reminders', 'shared.gen.js');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

// Whole pure modules (CommonJS) copied as they are.
const CJS = ['notificationPlan', 'nutrition', 'mealReminders', 'vialExpiry', 'doseMath', 'localeFormat', 'timeFormat', 'foodThread', 'realityCheckRules', 'protocolName', 'insulinFlag', 'insulinCatalog', 'siteQuestion'];
// Pure ES modules turned into CommonJS (export function / export const → module.exports).
const ESM = ['localDate', 'plural'];

// The source from `header` to its matching closing brace (strings and comments skipped).
function sliceBlock(src, header) {
  const start = src.indexOf(header);
  if (start < 0) throw new Error(`not found: ${header}`);
  let i = src.indexOf('{', start);
  const paren = src.indexOf('(', start);
  if (paren >= 0 && paren < i) {
    let depth = 0, j = paren;
    for (; j < src.length; j++) { if (src[j] === '(') depth++; else if (src[j] === ')') { depth--; if (depth === 0) break; } }
    i = src.indexOf('{', j);
  }
  let depth = 0;
  for (let k = i; k < src.length; k++) {
    const ch = src[k];
    if (ch === '/' && src[k + 1] === '/') { k = src.indexOf('\n', k); continue; }
    if (ch === '/' && src[k + 1] === '*') { k = src.indexOf('*/', k) + 1; continue; }
    if (ch === "'" || ch === '"' || ch === '`') { for (k++; k < src.length && src[k] !== ch; k++) if (src[k] === '\\') k++; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) return src.slice(start, k + 1); }
  }
  throw new Error(`unbalanced: ${header}`);
}
function sliceLine(src, header) {
  const start = src.indexOf(header);
  if (start < 0) throw new Error(`not found: ${header}`);
  return src.slice(start, src.indexOf('\n', start));
}

function esmToCjs(src) {
  const names = [];
  const body = src.replace(/^export (function|const) (\w+)/gm, (_, kind, name) => { names.push(name); return `${kind} ${name}`; });
  return `${body}\nmodule.exports = { ${names.join(', ')} };\n`;
}

// lib/schedule.js and lib/protocolEnd.js pull in the whole dose history; the reminders need only
// four of their functions, cut out of the real files.
function scheduleShim() {
  const sched = read('lib/schedule.js');
  const end = read('lib/protocolEnd.js');
  return [
    "const { localISO } = require('./localDate');",
    sliceBlock(end, 'function isEnded('),
    sliceBlock(end, 'function endedAtMs('),
    sliceBlock(sched, 'function slotAfterEnd('),
    sliceBlock(sched, 'function scheduleAnchor('),
    'module.exports = { isEnded, endedAtMs, slotAfterEnd, scheduleAnchor };',
  ].join('\n');
}

// The phone's own text helpers and timing constants (lib/notifications.js, not exported there).
const NOTIF_CONSTS = ['SUMMARY_WINDOW_DAYS', 'SUMMARY_HORIZON_DAYS', 'MORNING_HOUR', 'MORNING_MIN', 'FOLLOWUP_DELAYS', 'FOOD_HOUR', 'FOOD_MIN', 'FOOD_WINDOW_DAYS', 'MEAL_IOS_HORIZON_MS'];
function notificationTextModule() {
  const src = read('lib/notifications.js');
  return [
    sliceBlock(src, 'function fill('),
    sliceBlock(src, 'function formatList('),
    ...NOTIF_CONSTS.map((c) => sliceLine(src, `const ${c} = `)),
    `module.exports = { fill, formatList, ${NOTIF_CONSTS.join(', ')} };`,
  ].join('\n');
}

// Every reminder string (notif_*) and every catalogue compound name, in the 6 languages.
function strings() {
  const tr = require(path.join(ROOT, 'i18n', 'translations.js'));
  const T = tr.translations || tr.default || tr;
  const { LYOPHILIZED_KEYS, RTU_KEYS, ORAL_KEYS, BLEND_IDS } = require(path.join(ROOT, 'lib', 'compounds.js'));
  // Insulin diary: the catalog brands an insulin reminder names (lib/insulinCatalog).
  const { INSULIN_PICKER } = require(path.join(ROOT, 'lib', 'insulinCatalog.js'));
  const compounds = new Set([...LYOPHILIZED_KEYS, ...RTU_KEYS, ...ORAL_KEYS, ...BLEND_IDS, ...INSULIN_PICKER.map((e) => e.id)]);
  const out = {};
  for (const lang of ['en', 'es', 'pt', 'fr', 'de', 'it']) {
    const src = T[lang] || {};
    const keys = Object.keys(src).filter((k) => k.startsWith('notif_') || compounds.has(k)).sort();
    out[lang] = {};
    for (const k of keys) if (typeof src[k] === 'string') out[lang][k] = src[k];
  }
  return out;
}

function generate() {
  const mods = {};
  for (const m of CJS) mods[m] = read(`lib/${m}.js`);
  for (const m of ESM) mods[m] = esmToCjs(read(`lib/${m}.js`));
  mods.schedule = scheduleShim();
  mods.notificationText = notificationTextModule();
  const names = Object.keys(mods).sort();
  const defs = names.map((n) => `  ${JSON.stringify(n)}: function (module, exports, require) {\n${mods[n]}\n  },`).join('\n');
  const S = strings();
  const strLines = Object.keys(S).map((l) => `  ${l}: ${JSON.stringify(S[l])},`).join('\n');
  return `// GENERATED by scripts/gen-server-reminders.cjs from lib/ and i18n/translations.js — do not edit.
// Server-sent iPhone reminders (docs/specs/server-reminders.md SR-6 / SR-7): the app's own planning
// rules and words. Run the script again after changing any of those files (a test checks it).
/* eslint-disable */
const __defs = {
${defs}
};
const __cache = {};
function __require(name) {
  const key = String(name).replace(/^\\.\\//, '').replace(/\\.js$/, '');
  if (__cache[key]) return __cache[key].exports;
  if (!__defs[key]) throw new Error('shared.gen: no module ' + key);
  const module = { exports: {} };
  __cache[key] = module;
  __defs[key](module, module.exports, __require);
  return module.exports;
}
export const plan = __require('notificationPlan');
export const meals = __require('mealReminders');
export const foodThread = __require('foodThread');
export const localeFormat = __require('localeFormat');
export const plural = __require('plural');
export const protocolName = __require('protocolName');
export const siteQuestion = __require('siteQuestion');
export const text = __require('notificationText');
export const STRINGS = {
${strLines}
};
`;
}

module.exports = { generate, OUT };

if (require.main === module) {
  const out = generate();
  if (process.argv.includes('--check')) {
    const cur = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (cur !== out) { console.error('shared.gen.js is out of date: run node scripts/gen-server-reminders.cjs'); process.exit(1); }
    console.log('shared.gen.js is up to date');
  } else {
    fs.writeFileSync(OUT, out);
    console.log(`wrote ${path.relative(ROOT, OUT)} (${out.length} bytes)`);
  }
}
