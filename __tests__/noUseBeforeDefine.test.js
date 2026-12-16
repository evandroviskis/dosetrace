'use strict';
// Lesson of 7ad2e499: a const/let read (also in a hook dependency list, which runs at every render) before its
// declaration in the same function throws a ReferenceError (temporal dead zone) at run time. The project has no
// ESLint, so this is the no-use-before-define rule for variables only (functions and classes are hoisted, a
// reference inside a nested function runs later and is allowed), checked on the two biggest files.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const parser = require('@babel/parser');
const traverse = require('@babel/traverse').default;

function useBeforeDefine(src) {
  const ast = parser.parse(src, { sourceType: 'module', plugins: ['jsx'] });
  const found = [];
  traverse(ast, {
    Scope(p) {
      const scope = p.scope;
      if (scope !== p.scope.getFunctionParent() && !scope.path.isProgram()) return;
      for (const [name, b] of Object.entries(scope.bindings)) {
        if (b.kind !== 'const' && b.kind !== 'let') continue;
        for (const ref of b.referencePaths) {
          if (ref.node.start >= b.identifier.start) continue;
          // the nearest function around the reference must be the function that owns the binding
          const fn = ref.getFunctionParent();
          const owner = b.scope.getFunctionParent() || b.scope.getProgramParent();
          const same = fn ? fn.scope === owner : owner.path.isProgram();
          if (same) found.push(`${name} used at line ${ref.node.loc.start.line} before its declaration (line ${b.identifier.loc.start.line})`);
        }
      }
    },
  });
  return found;
}

test('the checker catches a variable read before its const, also in a dependency list', () => {
  const bad = 'function C() { useEffect(() => {}, [x]); const [x, setX] = useState(0); return x; }';
  assert.equal(useBeforeDefine(bad).length, 1);
  const ok = 'function C() { const f = () => x; const x = 1; function g() { return y; } const y = 2; return f() + g(); }';
  assert.deepEqual(useBeforeDefine(ok), []);
});

for (const f of ['screens/TodayScreen.js', 'App.js']) {
  test(`${f}: no const/let is read before its declaration in the same function`, () => {
    assert.deepEqual(useBeforeDefine(fs.readFileSync(path.join(__dirname, '..', f), 'utf8')), []);
  });
}
