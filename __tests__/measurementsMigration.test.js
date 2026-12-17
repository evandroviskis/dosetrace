'use strict';
// Measurements diary: the migration is additive and not applied, account deletion covers the measurements, the widget
// ignores them (docs/specs/diario-medicoes.md DM-24, DM-26, DM-29).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const FILE = 'supabase/migrations/20261217000000_measurements_diary.sql';
const code = (s) => s.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');

test('DM-24: the migration only adds — no drop of a table or column, no delete, no update, no truncate, re-runnable, marked NOT APPLIED', () => {
  const sql = read(FILE);
  assert.match(sql, /^-- STATUS: NOT APPLIED \(needs founder pode\)$/m);
  const body = code(sql);
  // the only allowed exceptions: the blanking trigger of deleted entries and the touch that fires it on old tombstones
  const plain = body.replace(/drop trigger if exists diary_entries_blank_removed on public\.diary_entries;/g, '').replace(/update public\.diary_entries set removed_at = removed_at where removed_at is not null;/g, '');
  assert.doesNotMatch(plain, /\b(delete\s+from|truncate|drop\s+table|drop\s+column|update\s+public\.|alter\s+column|rename)\b/i);
  assert.doesNotMatch(plain, /\bdrop\s+(?!constraint if exists)(?!index)/i);
  for (const col of ['kind', 'systolic', 'diastolic', 'pulse', 'other_name', 'other_value', 'other_unit', 'protocol_ref']) {
    assert.match(body, new RegExp(`add column if not exists ${col} `), col);
  }
  assert.doesNotMatch(plain.replace(/create trigger diary_entries_blank_removed before insert or update on public\.diary_entries/, ''), /create policy|drop policy|create trigger|drop trigger/i); // the table's own cover the new columns
  assert.match(body, /kind is null or kind in \('pressure', 'other'\)/); // kind NULL stays valid: rows from before are untouched
  assert.doesNotMatch(body, /systolic\s*(>=|<|<=)\s*[1-9]|diastolic\s*(>=|<|<=)\s*[1-9]|between/i); // no range, no meaning
  assert.match(body, /begin;/);
  assert.match(body, /commit;/);
});

test('DM-24: the app wiring names the same columns the migration adds', () => {
  const mappers = require('../lib/syncMappers');
  const cols = [...mappers.OPTIONAL_COLUMNS.diary_entries, ...mappers.CLEARABLE_COLUMNS.diary_entries, 'kind'];
  const sql = read(FILE);
  for (const c of new Set(cols)) assert.match(sql, new RegExp(`add column if not exists ${c} `), c);
});

test('DM-26: Excluir conta removes the measurements — they are columns of diary_entries, which delete-user names and the account cascades', () => {
  const fn = read('supabase/functions/delete-user/index.ts');
  assert.match(fn, /'diary_entries'/);
  assert.match(fn, /DM-26/);
  assert.match(read('supabase/migrations/20261211000000_insulin_diary.sql'), /user_id uuid not null references auth\.users\(id\) on delete cascade/);
  assert.match(read('lib/database.js'), /DELETE FROM diary_entries;/); // a real sign-out wipes the table on the phone
});

test('DM-29: the widget data builder ignores every measurement', () => {
  for (const f of ['lib/widgetData.js', 'lib/widgetSchema.js', 'lib/widgetSerial.js', 'lib/widgetRuntime.js', 'lib/widgetBridge.js']) {
    const src = read(f).replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(src, /diary_entries|systolic|diastolic|pulse|other_value|measurement|readInsulinDiary|diaryRows/i, f);
  }
});
