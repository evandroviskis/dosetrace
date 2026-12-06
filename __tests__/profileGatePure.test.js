'use strict';
// 2026-12-06 (Website session, spec CC-3): the site must run the app's OWN profile gate on what it writes, and
// lib/supabase.js is phone-only. The gate lives in a pure CommonJS file, lib/profileGate.js, unchanged, and
// lib/supabase.js re-exports it so the app keeps one rule.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('the profile gate is a pure module with the same rule', () => {
  const g = require('../lib/profileGate');
  assert.deepEqual(g.REQUIRED_PROFILE_FIELDS, ['name', 'age', 'sex', 'country', 'goal', 'activity', 'tracking', 'provider']);
  const full = { display_name: 'Ana', birth_year: 1985, birth_month: 3, gender: 'female', country: 'BR', primary_goal: 'x', activity_level: 'y', tracking_types: ['peptides'], has_provider: 'no' };
  assert.deepEqual(g.missingProfileFields({ user_metadata: full }), []);
  assert.deepEqual(g.missingProfileFields({ user_metadata: { ...full, birth_year: 'abc', gender: 'other', tracking_types: [] } }), ['age', 'sex', 'tracking']);
  assert.deepEqual(g.missingProfileFields(null), g.REQUIRED_PROFILE_FIELDS);
  assert.equal(g.fieldPresent({ birth_year: 1985, birth_month: 0 }, 'age'), true);
  assert.equal(typeof g.validBirthYear, 'function');
  assert.equal(typeof g.validBirthMonth, 'function');
});

test('lib/supabase.js re-exports the gate and keeps no copy of it', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'lib/supabase.js'), 'utf8');
  assert.match(src, /from '\.\/profileGate'/);
  assert.doesNotMatch(src, /function fieldPresent\(/);
  assert.doesNotMatch(src, /REQUIRED_PROFILE_FIELDS = \[/);
});
