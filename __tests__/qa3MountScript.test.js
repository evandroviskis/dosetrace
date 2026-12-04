// S25 2026-11-28: the recording account's D-2 meal is one fixed row upserted at every remount. Its chat bubble sits
// under the day of created_at, so a remount on another day must move created_at too — otherwise the bubble showed
// "ter., 24 de nov." above a receipt dated "qui., 26 de nov." (the row was first written on 26/11).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'sql', 'qa3-estado-de-partida.sql'), 'utf8');

test('qa3 mount: the D-2 meal upsert moves created_at with entry_date', () => {
  const m = sql.match(/ON CONFLICT \(id\) DO UPDATE SET([^;]*);/);
  assert.ok(m, 'the meal upsert exists');
  assert.match(m[1], /created_at\s*=\s*EXCLUDED\.created_at/);
  assert.match(m[1], /entry_date\s*=\s*EXCLUDED\.entry_date/);
});

// Re-recording 2026-12-04: the reset scripts between takes (vials_mix, dose_change) touch only the recording
// account, never hard-delete a protocol (a phone would send it back) and remount through the tombstone.
for (const f of ['qa3-reset-vials-mix.sql', 'qa3-reset-dose-change.sql']) {
  test(`qa3 reset ${f}: fixed test account, tombstone, no protocol hard delete`, () => {
    const s = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'sql', f), 'utf8');
    assert.match(s, /v_email text := 'evandro1985\+qa3@gmail\.com'/);
    assert.doesNotMatch(s, /hello@dosetrace\.io'/);
    assert.doesNotMatch(s, /DELETE FROM public\.protocols/i);
    assert.match(s, /purged_at = now\(\)/);
  });
}
