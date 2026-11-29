// Expo SDK 58 (React Native 0.88, 2026-11-28): React Native removed InteractionManager and the
// Touchable root export. In a release build `require('react-native').InteractionManager` is
// undefined, so code that still calls InteractionManager.createInteractionHandle() throws a
// TypeError the moment it runs; @react-navigation/stack 7.8.9 did exactly that at the start of every
// card transition (views/Stack/Card.js), i.e. on opening any screen of the main stack. Neither the
// app nor a navigation package it runs may read those exports straight off react-native.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const REMOVED = ['InteractionManager', 'Touchable'];

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === '__tests__' || e.name === '__mocks__') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.js$/.test(p)) out.push(p);
  }
  return out;
}

// `import { ..., InteractionManager, ... } from 'react-native'` (or the CommonJS destructure).
function readsRemoved(src) {
  const hits = [];
  for (const m of src.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]react-native['"]/g)) {
    for (const n of m[1].split(',').map((x) => x.trim().split(/\s+as\s+/)[0])) if (REMOVED.includes(n)) hits.push(n);
  }
  for (const m of src.matchAll(/\{([^}]*)\}\s*=\s*require\(['"]react-native['"]\)/g)) {
    for (const n of m[1].split(',').map((x) => x.trim().split(/\s*:\s*/)[0])) if (REMOVED.includes(n)) hits.push(n);
  }
  return hits;
}

test('the installed React Native no longer exports InteractionManager (the reason for this guard)', () => {
  const rn = JSON.parse(fs.readFileSync(path.join(ROOT, 'node_modules/react-native/package.json'), 'utf8')).version;
  const [maj, min] = rn.split('.').map(Number);
  if (maj === 0 && min < 87) return; // older React Native still had it
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'node_modules/react-native/index.js'), 'utf8'), /get InteractionManager\(\)\s*\{\s*return require/);
});

test('neither the app nor the navigation packages read a removed React Native export', () => {
  const dirs = ['App.js', 'index.js', 'lib', 'components', 'screens'].map((d) => path.join(ROOT, d));
  for (const p of ['stack', 'native', 'bottom-tabs', 'elements', 'core']) dirs.push(path.join(ROOT, 'node_modules/@react-navigation', p, 'lib/module'));
  const bad = [];
  for (const d of dirs) {
    const files = d.endsWith('.js') ? [d] : walk(d);
    for (const f of files) {
      const hits = readsRemoved(fs.readFileSync(f, 'utf8'));
      if (hits.length) bad.push(`${path.relative(ROOT, f)}: ${hits.join(', ')}`);
    }
  }
  assert.deepEqual(bad, []);
});
