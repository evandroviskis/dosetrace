'use strict';
// Council 1.3.3 finding 3: one transient read error does not fail the whole send-reminders run; the retry is the same
// read, never one without the insulin columns.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const src = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'functions', 'send-reminders', 'index.ts'), 'utf8');
const start = src.indexOf('const RETRY_PAUSE_MS');
const end = src.indexOf('async function rcLookup');
assert.ok(start > 0 && end > start, 'readIn block found');
const chunksDef = src.match(/const chunks = [^\n]+/)[0];
const code = ts.transpileModule(`type Row = Record<string, any>;\n${chunksDef}\n${src.slice(start, end)}\nmodule.exports = { readIn };`, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const mod = { exports: {} };
new Function('module', 'exports', code.replace(/RETRY_PAUSE_MS = 400/, 'RETRY_PAUSE_MS = 1'))(mod, mod.exports);
const { readIn } = mod.exports;

// A fake admin: each from().select(cols).in() is awaited; results[i] is the i-th answer.
function fakeAdmin(answers) {
  const calls = [];
  return {
    calls,
    from(table) {
      return { select(cols) { return { in(col, part) { calls.push({ table, cols, part }); const a = answers[calls.length - 1] || { data: [], error: null }; return Promise.resolve(a); } }; } };
    },
  };
}

test('one transient error is retried once with the same columns and the run goes on', async () => {
  const cols = 'id, user_id, is_insulin, insulin_no_reminder';
  const admin = fakeAdmin([{ data: null, error: new Error('network') }, { data: [{ id: 1, user_id: 'u' }], error: null }]);
  const rows = await readIn(admin, 'protocols', cols, ['u']);
  assert.deepEqual(rows, [{ id: 1, user_id: 'u' }]);
  assert.equal(admin.calls.length, 2);
  assert.equal(admin.calls[0].cols, cols);
  assert.equal(admin.calls[1].cols, cols, 'the insulin columns stay in the retry');
});

test('a second error is still an error (no silent fallback)', async () => {
  const admin = fakeAdmin([{ data: null, error: new Error('a') }, { data: null, error: new Error('b') }]);
  await assert.rejects(() => readIn(admin, 'protocols', 'id, is_insulin', ['u']), /b/);
  assert.equal(admin.calls.length, 2);
});

test('a clean read is read once', async () => {
  const admin = fakeAdmin([{ data: [{ id: 2 }], error: null }]);
  await readIn(admin, 'protocols', 'id', ['u']);
  assert.equal(admin.calls.length, 1);
});
