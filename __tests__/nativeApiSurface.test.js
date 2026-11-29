// Expo SDK upgrade guard (SDK 54 -> 58, 2026-11-28): every function, constant and component the app
// takes from a native package must still be exported by the INSTALLED version of that package. An
// SDK bump that removes or renames an export does not fail the bundle (Metro resolves the package,
// the member is just undefined), and most of these calls sit behind try/catch, so a removed API would
// quietly turn a reminder, an export or a purchase into a no-op. This reads the app's own source and
// the package's published type declarations (build/**/*.d.ts); it runs no native code.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

const PACKAGES = [
  'expo-notifications', 'expo-sqlite', 'expo-file-system/legacy', 'expo-video', 'expo-sharing', 'expo-print',
  'expo-image-picker', 'expo-document-picker', 'expo-apple-authentication', 'expo-web-browser', 'expo-auth-session',
  'expo-task-manager', 'expo-background-task', 'expo-localization', 'expo-constants', 'expo-crypto',
  'expo-secure-store', 'expo-haptics', 'expo-battery', 'expo-application', 'expo-intent-launcher', 'expo-font',
  'expo-status-bar', 'expo-blur', 'expo-modules-core', 'react-native-purchases',
  '@react-native-google-signin/google-signin', '@react-native-async-storage/async-storage',
  '@react-native-community/netinfo', '@react-native-community/datetimepicker', 'react-native-safe-area-context',
  'react-native-reanimated', 'react-native-worklets', 'react-native-svg', '@react-navigation/native',
  '@react-navigation/stack', '@react-navigation/bottom-tabs',
];

function walk(dir, test_, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === '__tests__') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, test_, out);
    else if (test_(p)) out.push(p);
  }
  return out;
}

const appFiles = () => ['App.js', 'index.js', ...['lib', 'screens', 'components', 'i18n'].flatMap((d) => walk(path.join(ROOT, d), (p) => p.endsWith('.js')).map((p) => path.relative(ROOT, p)))];

// Every name the package's declarations export (top-level exports and the static members of an
// exported class, e.g. Purchases.configure). An over-approximation on purpose: it catches removals.
const exportCache = new Map();
function exportsOf(pkg) {
  if (exportCache.has(pkg)) return exportCache.get(pkg);
  const base = pkg.split('/').slice(0, pkg.startsWith('@') ? 2 : 1).join('/');
  // expo-modules-core sits under expo/node_modules since SDK 55 (Metro still resolves it).
  const dir = [path.join(ROOT, 'node_modules', base), path.join(ROOT, 'node_modules', 'expo', 'node_modules', base)].find((d) => fs.existsSync(d));
  const names = new Set();
  exportCache.set(pkg, names);
  if (!dir) return names;
  const files = walk(dir, (p) => p.endsWith('.d.ts'));
  for (const f of files) {
    const s = fs.readFileSync(f, 'utf8');
    for (const m of s.matchAll(/export\s+(?:declare\s+)?(?:default\s+)?(?:abstract\s+)?(?:function|const|let|var|class|enum|type|interface|namespace)\s+(\w+)/g)) names.add(m[1]);
    for (const m of s.matchAll(/export\s+(?:type\s+)?\{([^}]*)\}/g)) {
      for (const part of m[1].split(',')) {
        const p = part.trim().replace(/^type\s+/, '');
        if (!p) continue;
        const as = /\bas\s+(\w+)$/.exec(p);
        names.add(as ? as[1] : p.split(/\s/)[0]);
      }
    }
    // export * from 'another-package' (e.g. @react-navigation/native re-exports @react-navigation/core)
    for (const m of s.matchAll(/export \* from '((?:@[\w-]+\/)?[\w-]+)'/g)) for (const n of exportsOf(m[1])) names.add(n);
    for (const m of s.matchAll(/^\s*(?:public\s+|private\s+|protected\s+)?static\s+(?:readonly\s+|async\s+)?(\w+)/gm)) names.add(m[1]);
    for (const m of s.matchAll(/^\s*(\w+)\s*[:=(]/gm)) if (/export default\s*\{|export declare const \w+\s*:\s*\{/.test(s)) names.add(m[1]);
  }
  return names;
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

// What the app takes from each package: names imported directly, and members read off a namespace
// binding (import * as X / X = require(pkg) / require(pkg).member).
function usages() {
  const out = [];
  for (const f of appFiles()) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const pkg of PACKAGES) {
      const q = `['"]${esc(pkg)}['"]`;
      if (!new RegExp(q).test(src)) continue;
      const add = (name, how) => out.push({ f, pkg, name, how });
      const ns = new Set();
      for (const m of src.matchAll(new RegExp(`import\\s+\\*\\s+as\\s+(\\w+)\\s+from\\s+${q}`, 'g'))) ns.add(m[1]);
      for (const m of src.matchAll(new RegExp(`(\\w+)\\s*=\\s*require\\(${q}\\)(?!\\.)`, 'g'))) ns.add(m[1]);
      for (const m of src.matchAll(new RegExp(`import\\s+(?:\\w+\\s*,\\s*)?\\{([^}]*)\\}\\s+from\\s+${q}`, 'g'))) {
        for (const part of m[1].split(',')) { const n = part.trim().split(/\s+as\s+|\s/)[0]; if (n && n !== 'type') add(n, 'import'); }
      }
      for (const m of src.matchAll(new RegExp(`(?:const|let|var)\\s*\\{([^}]*)\\}\\s*=\\s*require\\(${q}\\)`, 'g'))) {
        for (const part of m[1].split(',')) { const n = part.trim().split(/\s*:\s*|\s/)[0]; if (n) add(n, 'require'); }
      }
      for (const m of src.matchAll(new RegExp(`require\\(${q}\\)\\.(\\w+)`, 'g'))) add(m[1], 'require');
      // lib/notifications.js reads expo-notifications through a lazy getter.
      if (pkg === 'expo-notifications' && /function getNotifications\(\)/.test(src)) {
        for (const m of src.matchAll(/(?:const|let)\s+(\w+)\s*=\s*getNotifications\(\)/g)) ns.add(m[1]);
        for (const m of src.matchAll(/getNotifications\(\)\.(\w+)/g)) add(m[1], 'getter');
      }
      // A default-import of a class (e.g. Purchases) is read like a namespace.
      for (const m of src.matchAll(new RegExp(`import\\s+(\\w+)(?:\\s*,\\s*\\{[^}]*\\})?\\s+from\\s+${q}`, 'g'))) if (pkg === 'react-native-purchases' || pkg === '@react-native-community/netinfo') ns.add(m[1]);
      for (const b of ns) {
        for (const m of src.matchAll(new RegExp(`(?<![\\w.])${esc(b)}\\.(\\w+)`, 'g'))) add(m[1], `${b}.`);
      }
    }
  }
  return out;
}

test('the guard finds the app\'s native API calls (sanity)', () => {
  const u = usages();
  const has = (pkg, name) => u.some((x) => x.pkg === pkg && x.name === name);
  assert.ok(has('expo-sqlite', 'openDatabaseSync'));
  assert.ok(has('expo-notifications', 'scheduleNotificationAsync'));
  assert.ok(has('react-native-purchases', 'configure'));
  assert.ok(has('expo-file-system/legacy', 'documentDirectory') || has('expo-file-system/legacy', 'writeAsStringAsync'));
  assert.ok(has('expo-video', 'useVideoPlayer'));
});

test('every API the app takes from a native package is exported by the installed version', () => {
  // JS built-ins read off a binding by accident (none expected; listed so a false hit is explicit).
  const IGNORE = new Set(['default', 'prototype', 'then', 'call', 'apply', 'bind']);
  const missing = [];
  for (const u of usages()) {
    if (IGNORE.has(u.name)) continue;
    if (!exportsOf(u.pkg).has(u.name)) missing.push(`${u.f}: ${u.pkg} ${u.how}${u.name}`);
  }
  assert.deepEqual([...new Set(missing)], []);
});

// Members read off an object the package hands back: the SQLite database (lib/database: the whole
// local store, every user's data) and GoogleSignin.
function declaredMembers(file, owner) {
  const s = fs.readFileSync(path.join(ROOT, 'node_modules', file), 'utf8');
  const start = s.indexOf(owner);
  assert.ok(start >= 0, `${owner} declared in ${file}`);
  return new Set([...s.slice(start).matchAll(/^\s+(?:readonly\s+)?(\w+)\s*[(<:?]/gm)].map((m) => m[1]));
}

test('the SQLite database methods the app calls exist on the installed expo-sqlite SQLiteDatabase', () => {
  const members = declaredMembers('expo-sqlite/build/SQLiteDatabase.d.ts', 'export declare class SQLiteDatabase');
  const used = new Set();
  for (const f of appFiles()) {
    for (const m of fs.readFileSync(path.join(ROOT, f), 'utf8').matchAll(/\b(?:_db|db)\.(\w+Sync|\w+Async)\(/g)) used.add(m[1]);
  }
  for (const n of ['execSync', 'runSync', 'getAllSync', 'getFirstSync']) assert.ok(used.has(n), `sanity: the app calls ${n}`);
  for (const n of used) assert.ok(members.has(n), `SQLiteDatabase.${n}`);
});

// Xcode 27 / iOS 27 SDK: RevenueCat iOS 5.67.1 (react-native-purchases 9.15.2) no longer compiles
// (PaywallColor.swift: invalid redeclaration of the synthesized init(stringRepresentation:)). The
// iOS SDK comes through PurchasesHybridCommon pinned in the package's podspec. Version 12 of the
// package is Swift Package Manager only (a preview in Expo 58), so the app stays on a CocoaPods line.
test('react-native-purchases pulls a RevenueCat iOS SDK that builds with Xcode 27, through CocoaPods', () => {
  const dir = path.join(ROOT, 'node_modules/react-native-purchases');
  const v = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version;
  const major = Number(v.split('.')[0]);
  assert.ok(major >= 11 && major < 12, `react-native-purchases ${v}: 11.x (12 is SPM only)`);
  const pod = fs.readFileSync(path.join(dir, 'RNPurchases.podspec'), 'utf8');
  const hc = /dependency\s+"PurchasesHybridCommon",\s*'(\d+)\.(\d+)\.(\d+)'/.exec(pod);
  assert.ok(hc, 'PurchasesHybridCommon pinned in the podspec');
  assert.ok(Number(hc[1]) > 20 || (Number(hc[1]) === 20 && Number(hc[2]) >= 15), `PurchasesHybridCommon ${hc.slice(1).join('.')} (20.15.0 = RevenueCat 5.103.2)`);
});

test('the GoogleSignin methods the app calls exist on the installed google-signin', () => {
  const members = declaredMembers('@react-native-google-signin/google-signin/lib/typescript/src/signIn/GoogleSignin.d.ts', 'export declare const GoogleSignin');
  const used = new Set();
  for (const f of appFiles()) for (const m of fs.readFileSync(path.join(ROOT, f), 'utf8').matchAll(/GoogleSignin\.(\w+)/g)) used.add(m[1]);
  assert.ok(used.has('signIn'));
  for (const n of used) assert.ok(members.has(n), `GoogleSignin.${n}`);
});
