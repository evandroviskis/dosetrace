'use strict';
// A deleted diary entry (tombstone) keeps no health value in the cloud: trigger of the not-yet-applied measurements migration.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase/migrations/20261217000000_measurements_diary.sql'), 'utf8');
const m1 = fs.readFileSync(path.join(__dirname, '..', 'supabase/migrations/20261211000000_insulin_diary.sql'), 'utf8');

const KEEP = ['id', 'user_id', 'logged_at', 'removed_at', 'created_at', 'updated_at'];
const fn = (sql.match(/create or replace function public\.diary_entries_blank_removed\(\)[\s\S]*?\n\$\$;/) || [''])[0];

test('diary blank: header says NOT APPLIED and the real count (8 columns, no index)', () => {
  assert.match(sql, /^-- STATUS: (NOT )?APPLIED/m);
  assert.match(sql, /8 nullable columns/);
  assert.doesNotMatch(sql, /nine nullable|one index/);
  assert.equal((sql.match(/add column if not exists/g) || []).length, 8);
  assert.doesNotMatch(sql.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n'), /create index/i);
});

test('diary blank: trigger on insert and update, security invoker, fixed search_path, idempotent, rollback noted', () => {
  assert.ok(fn, 'function exists');
  assert.match(fn, /security invoker set search_path = public, pg_temp/);
  assert.match(sql, /drop trigger if exists diary_entries_blank_removed on public\.diary_entries;\s*create trigger diary_entries_blank_removed before insert or update on public\.diary_entries\s*for each row/);
  assert.match(fn, /if new\.removed_at is not null then/);
  assert.match(sql, /--\s+drop trigger if exists diary_entries_blank_removed/);
  assert.match(sql, /--\s+drop function if exists public\.diary_entries_blank_removed/);
});

test('diary blank: every user-typed diary column is nulled, id/user_id/logged_at/removed_at/timestamps are kept', () => {
  const table = (m1.match(/create table if not exists public\.diary_entries \(([\s\S]*?)\n\);/) || ['', ''])[1];
  const base = table.split('\n').map((l) => (l.match(/^\s+([a-z_]+) (?:uuid|timestamptz|numeric|text)\b/) || [])[1]).filter(Boolean);
  const added = [...sql.matchAll(/add column if not exists ([a-z_]+) /g)].map((x) => x[1]);
  const typed = [...base, ...added].filter((c) => !KEEP.includes(c));
  assert.deepEqual([...typed].sort(), ['diastolic', 'glucose_unit', 'glucose_value', 'kind', 'meal', 'note', 'other_name', 'other_unit', 'other_value', 'protocol_ref', 'pulse', 'systolic']);
  for (const c of typed) assert.match(fn, new RegExp(`new\\.${c} := null;`), c);
  for (const c of KEEP) assert.doesNotMatch(fn, new RegExp(`new\\.${c} :=`), `${c} must stay`);
});

test('diary blank: old tombstones are blanked by one touch; a blanked row passes every check (all accept NULL)', () => {
  assert.match(sql, /update public\.diary_entries set removed_at = removed_at where removed_at is not null;/);
  assert.match(sql, /kind is null or kind in/);
  assert.match(sql, /kind is distinct from 'pressure' or/);
  assert.match(sql, /kind is distinct from 'other' or/);
  assert.match(m1, /glucose_value is null or glucose_value > 0/);
  assert.match(m1, /\(glucose_value is null\) = \(glucose_unit is null\)/);
});
