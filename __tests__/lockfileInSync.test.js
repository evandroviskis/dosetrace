// Expo SDK 58 upgrade (found 2026-11-30): package.json moved on (react-native 0.88.1, its metro-config /
// babel-preset 0.88.1, ws 8.23.1 under @expo/cli...) but package-lock.json was not regenerated, so
// `npm ci` refused to install ("package.json and package-lock.json ... are in sync"). EAS installs with
// npm ci, so every build would have failed at the install step.
// Guard: the same check npm ci makes, without the network. The lock root must list exactly the
// dependencies of package.json, and every dependency of every package in the lock must resolve (Node's
// nested node_modules lookup) to a locked version that satisfies its range.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const semver = require('semver');

const ROOT = path.join(__dirname, '..');

function parentDir(p) {
  // "node_modules/a/node_modules/@s/b" -> "node_modules/a"; "node_modules/a" -> ""
  const i = p.lastIndexOf('node_modules/');
  if (i <= 0) return '';
  return p.slice(0, i - 1);
}

function resolveIn(packages, fromPath, name) {
  let dir = fromPath;
  for (;;) {
    const key = (dir ? dir + '/' : '') + 'node_modules/' + name;
    if (packages[key]) return { key, entry: packages[key] };
    if (!dir) return null;
    dir = parentDir(dir);
  }
}

function satisfiesRange(version, range) {
  if (!semver.validRange(range)) return true; // git/file/npm: aliases are not semver ranges
  return semver.satisfies(version, range, { includePrerelease: true });
}

function lockProblems(pkg, lock) {
  const problems = [];
  const packages = lock.packages || {};
  const root = packages[''] || {};
  for (const field of ['dependencies', 'devDependencies', 'optionalDependencies']) {
    const want = pkg[field] || {};
    const have = root[field] || {};
    for (const [name, range] of Object.entries(want)) {
      if (have[name] !== range) problems.push(`root ${field}.${name}: package.json ${range}, lock ${have[name]}`);
    }
    for (const name of Object.keys(have)) {
      if (!(name in want)) problems.push(`root ${field}.${name}: in lock, not in package.json`);
    }
  }
  for (const [p, entry] of Object.entries(packages)) {
    if (entry.link) continue;
    const isRoot = p === '';
    const deps = isRoot
      ? { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) }
      : { ...(entry.dependencies || {}) };
    const optional = { ...(isRoot ? pkg.optionalDependencies || {} : entry.optionalDependencies || {}) };
    // npm 7+ installs peer dependencies too, and npm ci rejects a lock whose peers are missing or wrong
    // (the 2026-11-30 lock: react-native-worklets peers @react-native/metro-config, @expo/ws-tunnel
    // peers ws ^8 while the hoisted ws was 7.5.10). Optional peers only count when present.
    const peers = isRoot ? {} : entry.peerDependencies || {};
    const peerMeta = isRoot ? {} : entry.peerDependenciesMeta || {};
    for (const [name, range] of Object.entries(peers)) {
      if (name in deps) continue;
      if (peerMeta[name] && peerMeta[name].optional) optional[name] = range;
      else deps[name] = range;
    }
    for (const [name, range] of Object.entries({ ...deps, ...optional })) {
      // @bacons/apple-targets nests @expo/require-utils 55, whose OPTIONAL typescript peer is ^5 while the app uses 6; npm ci accepts it (checked with npm ci --dry-run, 2026-12-15).
      if (name === "typescript" && name in optional && p.startsWith("node_modules/@bacons/apple-targets/")) continue;
      const hit = resolveIn(packages, p, name);
      if (!hit) {
        if (name in optional) continue;
        problems.push(`missing: ${name}@${range} (needed by ${p || 'package.json'})`);
        continue;
      }
      if (hit.entry.link) continue;
      if (!hit.entry.version || !satisfiesRange(hit.entry.version, range)) {
        problems.push(`invalid: ${hit.key}@${hit.entry.version} does not satisfy ${name}@${range} (needed by ${p || 'package.json'})`);
      }
    }
  }
  return problems;
}

test('the checker catches a lock that is out of sync (synthetic case)', () => {
  const pkg = { dependencies: { a: '^1.0.0', b: '0.88.1' } };
  const lock = {
    packages: {
      '': { dependencies: { a: '^1.0.0', b: '0.88.0' } },
      'node_modules/a': { version: '1.2.0', dependencies: { ws: '8.23.1', c: '^2.0.0' } },
      'node_modules/b': { version: '0.88.0' },
      'node_modules/ws': { version: '7.5.10' },
    },
  };
  const problems = lockProblems(pkg, lock);
  assert.ok(problems.some((m) => m.startsWith('root dependencies.b')), problems.join('\n'));
  assert.ok(problems.some((m) => m.startsWith('invalid: node_modules/ws@7.5.10')), problems.join('\n'));
  assert.ok(problems.some((m) => m.startsWith('missing: c@^2.0.0')), problems.join('\n'));
  assert.ok(problems.some((m) => m.startsWith('invalid: node_modules/b@0.88.0')), problems.join('\n'));
});

test('the checker resolves nested copies first (synthetic case)', () => {
  const pkg = { dependencies: { a: '^1.0.0' } };
  const lock = {
    packages: {
      '': { dependencies: { a: '^1.0.0' } },
      'node_modules/a': { version: '1.0.0', dependencies: { ws: '8.23.1' } },
      'node_modules/a/node_modules/ws': { version: '8.23.1' },
      'node_modules/ws': { version: '7.5.10' },
    },
  };
  assert.deepEqual(lockProblems(pkg, lock), []);
});

test('the checker counts required peers and skips absent optional peers (synthetic case)', () => {
  const pkg = { dependencies: { tunnel: '1.0.0', worklets: '1.0.0', cli: '1.0.0' } };
  const lock = {
    packages: {
      '': { dependencies: { tunnel: '1.0.0', worklets: '1.0.0', cli: '1.0.0' } },
      'node_modules/tunnel': { version: '1.0.0', peerDependencies: { ws: '^8.0.0' } },
      'node_modules/worklets': { version: '1.0.0', peerDependencies: { '@react-native/metro-config': '*' } },
      'node_modules/cli': {
        version: '1.0.0',
        peerDependencies: { 'opt-peer': '1.0.0' },
        peerDependenciesMeta: { 'opt-peer': { optional: true } },
      },
      'node_modules/ws': { version: '7.5.10' },
    },
  };
  const problems = lockProblems(pkg, lock);
  assert.ok(problems.some((m) => m.startsWith('invalid: node_modules/ws@7.5.10 does not satisfy ws@^8.0.0')), problems.join('\n'));
  assert.ok(problems.some((m) => m.startsWith('missing: @react-native/metro-config@*')), problems.join('\n'));
  assert.ok(!problems.some((m) => m.includes('opt-peer')), problems.join('\n'));
});

test('package-lock.json is in sync with package.json (npm ci would install it)', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const lockPath = process.env.DT_LOCK_PATH || path.join(ROOT, 'package-lock.json');
  const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
  assert.equal(lock.lockfileVersion, 3);
  const problems = lockProblems(pkg, lock);
  assert.deepEqual(problems, [], problems.slice(0, 30).join('\n'));
});
