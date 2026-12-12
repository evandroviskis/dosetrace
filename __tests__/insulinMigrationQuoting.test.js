'use strict';
// 2026-12-12: the order guard of 20261211000000_insulin_diary.sql was written as `do $ ... $;` (a single dollar
// sign), which Postgres rejects: the whole migration would have failed at apply time. Every DO block and every
// function body in the migration must open and close with a matching dollar-quote tag ($$ or $tag$).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase/migrations/20261211000000_insulin_diary.sql'), 'utf8');
const code = sql.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');

test('no single-dollar quote opens or closes a block', () => {
  assert.doesNotMatch(code, /\bdo \$\s*\n/i, 'a DO block opened with a single $');
  assert.doesNotMatch(code, /^\$;\s*$/m, 'a block closed with a single $');
});

test('every dollar-quote tag appears an even number of times', () => {
  const tags = code.match(/\$[A-Za-z_]*\$/g) || [];
  const count = {};
  for (const t of tags) count[t] = (count[t] || 0) + 1;
  for (const [t, n] of Object.entries(count)) assert.equal(n % 2, 0, `tag ${t} appears ${n} times`);
});
