'use strict';
// The widget snapshot contract (docs/specs/widget-snapshot.md; WG-23). ONE closed list of what the app may write
// into the shared store the widget reads: nothing else goes in (no email, account id, token, weight, lab, glucose
// value or note), and the compound name and volume only when the name switch is on. lib/widgetData.js builds the
// snapshot, lib/widgetBridge.js refuses to write one that does not pass validateSnapshot, the native sides read
// exactly these fields. Pure CommonJS (node --test).

const WIDGET_VERSION = 1;
const KINDS = ['next', 'today', 'vial', 'level', 'shortcuts'];
const THEMES = ['light', 'dark', 'system'];
const LANGS = ['en', 'es', 'pt', 'fr', 'de', 'it'];
const ICONS = ['syringe', 'check', 'list', 'vial', 'curve', 'food', 'drop', 'star', 'lock', 'clock'];
const STATES = ['ok', 'empty', 'done', 'premium', 'choose'];
const ROW_STATUS = ['done', 'pending', 'skipped'];
const ACTION_NAMES = ['conclude', 'undo', 'today', 'vial', 'food', 'glucose', 'premium'];
const ACTION_MODES = ['direct', 'open'];

// n number, s string, b boolean, [x] array of x, { ... } nested object, 'actions' = name -> action
const ALLOW = {
  top: { v: 'n', rev: 'n', gen: 'n', builtAt: 'n', horizonMs: 'n', tz: 's', theme: 's', lang: 's', premium: 'b', discreet: 'b', kind: 's', secret: 's', owner: 's', neutral: 'neutral', busyText: 's', entries: ['entry'] },
  neutral: { title: 's', body: 's' },
  entry: { from: 'n', view: 'view', lock: 'lock', actions: 'actions' },
  lock: { time: 's', label: 's', title: 's' },
  action: { url: 's', mode: 's', q: 'q' },
  q: { pid: 's', day: 's', ti: 'n', slot: 'n', undoGen: 'n', rec: 's' },
  view: {
    kind: 's', state: 's', icon: 's', title: 's', titleShort: 's', body: 's',
    time: 's', when: 's', detail: 's', name: 's', volume: 's', button: 'button', undo: 'button', doneText: 's', nextText: 's',
    count: 's', rowLabel: 's', rows: ['row'], more: 's', dots: ['b'], nextTime: 's', nextDetail: 's',
    remaining: 's', remainingCaption: 's', bar: 'n', days: 's',
    chip: 's', levels: ['level'], caption: 's', footnote: 's', footnoteShort: 's',
    buttons: ['button'],
  },
  level: { color: 's', name: 's', nameShort: 's', total: 'b', value: 's', unit: 's', curve: ['n'], nowX: 'n' },
  row: { time: 's', status: 's', statusText: 's', name: 's', detail: 's' },
  button: { label: 's', action: 's', icon: 's' },
};

function typeOk(kind, v) {
  return kind === 'n' ? typeof v === 'number' && Number.isFinite(v) : kind === 's' ? typeof v === 'string' : kind === 'b' ? typeof v === 'boolean' : false;
}

function walk(node, spec, where, out) {
  if (node == null || typeof node !== 'object' || Array.isArray(node)) { out.push(`${where}: not an object`); return; }
  const allow = ALLOW[spec];
  for (const k of Object.keys(node)) {
    const kind = allow[k];
    const at = `${where}.${k}`;
    if (kind === undefined) { out.push(`${at}: field not allowed`); continue; }
    const v = node[k];
    if (v === undefined) continue;
    if (typeof kind === 'string' && ALLOW[kind] && kind !== 'actions') walk(v, kind, at, out);
    else if (kind === 'actions') {
      if (v == null || typeof v !== 'object' || Array.isArray(v)) { out.push(`${at}: not an object`); continue; }
      for (const name of Object.keys(v)) {
        if (!ACTION_NAMES.includes(name)) out.push(`${at}.${name}: action not allowed`);
        else walk(v[name], 'action', `${at}.${name}`, out);
      }
    } else if (Array.isArray(kind)) {
      if (!Array.isArray(v)) { out.push(`${at}: not an array`); continue; }
      v.forEach((item, i) => {
        if (typeof kind[0] === 'string' && ALLOW[kind[0]]) walk(item, kind[0], `${at}[${i}]`, out);
        else if (!typeOk(kind[0], item)) out.push(`${at}[${i}]: wrong type`);
      });
    } else if (!typeOk(kind, v)) out.push(`${at}: wrong type`);
  }
}

// A level row's name is neutral only when it is a combined-total row carrying exactly the neutral label (the builder's
// tx.t('curve_combined') in the snapshot's language, passed in as neutralName). Anything else is a compound name.
function levelNameIsNeutral(l, neutralName) {
  return l.total === true && typeof neutralName === 'string' && neutralName !== '' && l.name === neutralName;
}

// → a list of problems; empty = the snapshot is within the contract. neutralName: the discreet "Total combinado" label.
function validateSnapshot(s, neutralName) {
  const out = [];
  if (s == null || typeof s !== 'object' || Array.isArray(s)) return ['snapshot: not an object'];
  walk(s, 'top', 'snapshot', out);
  if (s.v !== WIDGET_VERSION) out.push(`snapshot.v: ${s.v} is not ${WIDGET_VERSION}`);
  if (!KINDS.includes(s.kind)) out.push(`snapshot.kind: ${s.kind}`);
  if (!THEMES.includes(s.theme)) out.push(`snapshot.theme: ${s.theme}`);
  if (s.lang !== undefined && !LANGS.includes(s.lang)) out.push(`snapshot.lang: ${s.lang}`);
  if (typeof s.premium !== 'boolean') out.push('snapshot.premium: wrong type');
  if (typeof s.discreet !== 'boolean') out.push('snapshot.discreet: wrong type');
  const entries = Array.isArray(s.entries) ? s.entries : [];
  entries.forEach((e, i) => {
    const at = `snapshot.entries[${i}]`;
    const view = (e && e.view) || {};
    if (view.icon !== undefined && !ICONS.includes(view.icon)) out.push(`${at}.view.icon: ${view.icon}`);
    if (view.state !== undefined && !STATES.includes(view.state)) out.push(`${at}.view.state: ${view.state}`);
    for (const r of view.rows || []) if (r && r.status !== undefined && !ROW_STATUS.includes(r.status)) out.push(`${at}.view.rows.status: ${r.status}`);
    for (const a of Object.values((e && e.actions) || {})) if (a && a.mode !== undefined && !ACTION_MODES.includes(a.mode)) out.push(`${at}.actions.mode: ${a.mode}`);
    // WG-5: discreet = no compound name and no volume anywhere in the view.
    if (s.discreet === true) {
      if (view.name !== undefined) out.push(`${at}.view.name: present in discreet mode`);
      if (view.volume !== undefined) out.push(`${at}.view.volume: present in discreet mode`);
      for (const r of view.rows || []) if (r && r.name !== undefined) out.push(`${at}.view.rows.name: present in discreet mode`);
      for (const l of view.levels || []) {
        if (l && l.name !== undefined && !levelNameIsNeutral(l, neutralName)) out.push(`${at}.view.levels.name: present in discreet mode`);
        if (l && l.nameShort !== undefined) out.push(`${at}.view.levels.nameShort: present in discreet mode`);
      }
    }
  });
  return out;
}

// True when any view part carries a compound name.
function hasName(s, neutralName) {
  return ((s && s.entries) || []).some((e) => {
    const v = (e && e.view) || {};
    return v.name !== undefined || (v.rows || []).some((r) => r && r.name !== undefined) || (v.levels || []).some((l) => l && ((l.name !== undefined && !levelNameIsNeutral(l, neutralName)) || l.nameShort !== undefined));
  });
}

module.exports = { WIDGET_VERSION, KINDS, THEMES, LANGS, ICONS, STATES, ROW_STATUS, ACTION_NAMES, ACTION_MODES, ALLOW, validateSnapshot, hasName };
