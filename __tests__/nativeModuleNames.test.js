// Expo SDK upgrade guard (SDK 54 -> 58, 2026-11-28): the app asks "is this native module in the
// binary?" by NAME (lib/nativeModule hasNativeModule) before it requires an optional package. If an
// SDK renames the module, the check silently says "not there" and the feature degrades with no crash
// and no error: SDK 55 renamed expo-blur's Android module from ExpoBlurView to ExpoBlur, which would
// have dropped the glass bar's blur on Android. Every name the app checks must be the module name the
// INSTALLED package registers (the first Name("...") of its ModuleDefinition), on every platform the
// app checks it on.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

// Every name the app checks, the package that must define it, and the platforms it is checked on.
const CHECKED = [
  { name: 'ExpoBlur', pkg: 'expo-blur', platforms: ['android'] },
  { name: 'ExpoPrint', pkg: 'expo-print', platforms: ['android', 'ios'] },
  { name: 'ExponentImagePicker', pkg: 'expo-image-picker', platforms: ['android', 'ios'] },
];

function walk(dir, ext, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, ext, out);
    else if (p.endsWith(ext)) out.push(p);
  }
  return out;
}

// The module names a package registers: the first Name("...") after each ModuleDefinition opens.
function moduleNames(pkg, platform) {
  const base = path.join(ROOT, 'node_modules', pkg);
  const files = platform === 'android' ? walk(path.join(base, 'android', 'src'), '.kt') : walk(path.join(base, 'ios'), '.swift');
  const names = new Set();
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    const re = /ModuleDefinition\s*\{/g;
    let m;
    while ((m = re.exec(src))) {
      const n = /Name\(\s*(?:"([^"]+)"|(\w+))\s*\)/.exec(src.slice(m.index));
      if (n && n[1]) names.add(n[1]);
      else if (n && n[2]) {
        // Name(moduleName) with `private const val moduleName = "X"` / `let moduleName = "X"`.
        const c = new RegExp(`\\b${n[2]}\\s*(?::\\s*String\\s*)?=\\s*"([^"]+)"`).exec(src);
        if (c) names.add(c[1]);
      }
    }
  }
  return names;
}

test('every hasNativeModule name the app checks is the module name its installed package registers', () => {
  for (const { name, pkg, platforms } of CHECKED) {
    for (const platform of platforms) {
      const names = moduleNames(pkg, platform);
      assert.ok(names.has(name), `${pkg} (${platform}) registers ${[...names].join(', ') || 'nothing'}, the app checks ${name}`);
    }
  }
});

test('the list above covers every name the app checks', () => {
  const files = ['lib/nativeViews.js', 'screens/ProtocolsScreen.js', 'screens/SettingsScreen.js', 'screens/BodyScreen.js', 'screens/components/VaccinesSection.js'];
  const used = new Set();
  for (const f of files) for (const m of read(f).matchAll(/has(?:Native)?Module\('([^']+)'\)/g)) used.add(m[1]);
  assert.ok(used.size > 0);
  for (const n of used) assert.ok(CHECKED.some((c) => c.name === n), `${n} is checked by the app but not guarded here`);
});
