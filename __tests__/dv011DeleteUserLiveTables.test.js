// DV-011 (DL-93; parked-error sweep 2026-10-31): delete-user's list did not name ai_assistant_usage (the ledger
// rule) or profiles (keyed by id), missed app_release_pushes, and listed notification_preferences and
// notification_sends, which do not exist in production. Checked against the live tables with a user column
// (information_schema, read 2026-10-31): every one is deleted by name, or exempt with a reason.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// 2026-12-02 (sessão app, conferência do próximo build): the creators program added creator_attributions
// (user_id) and rc_events (RevenueCat webhook ledger, app_user_id / original_app_user_id); spec
// creators-app-side.md AP9 says delete-user removes both. admin_devices and admin_plan_days are the
// admin panel’s own records (exempt, like admin_users).
// 2026-12-05 (server reminders, migration 20261205200000 applied): reminder_device_plans and notification_sends.
const LIVE_USER_TABLES = ['account_devices', 'creator_attributions', 'account_profile', 'account_profile_copy_errors', 'admin_actions_log', 'admin_users', 'ai_assistant_usage', 'ai_food_usage', 'ai_scan_usage',
  'analytics_events', 'app_release_pushes', 'apple_tokens', 'biomarkers', 'calc_inputs', 'calc_snapshots', 'calc_targets', 'dose_logs',
  'food_logs', 'lab_prefs', 'notification_sends', 'protocols', 'push_tokens', 'reality_check_open', 'reality_checks', 'referral_codes', 'reminder_device_plans', 'reminders',
  'team_messages', 'user_devices', 'vaccines', 'vials'];
// Admin-side records, not the person's own data (kept as the admin audit trail; never synced to the app).
const EXEMPT = ['admin_actions_log', 'admin_users', 'admin_devices', 'admin_plan_days'];
// Profile synced (docs/specs/profile-synced.md): migration applied in production 2026-12-03 (panel 227); its
// copy-error log keeps the user_id with no link to the account, so both are deleted by name (council 1.3.2).
// Insulin diary (2026-12-11): migration 20261211000000_insulin_diary written in the cloud session, NOT applied —
// delete-user names diary_entries already (it cascades too), so the deletion covers it from the day it exists.
const NOT_YET_APPLIED = ['diary_entries'];
const NAMED_NO_FK = ['account_profile', 'account_profile_copy_errors'];

const src = fs.readFileSync(path.join(__dirname, '..', 'supabase/functions/delete-user/index.ts'), 'utf8');
const list = (name) => {
  const m = src.match(new RegExp(`${name}\\s*=\\s*\\[([\\s\\S]*?)\\];`));
  return m ? m[1].split('\n').map((l) => l.replace(/\/\/.*$/, '').trim()).join('').split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean) : [];
};

test('DV-011: every live user table is deleted by name (or exempt), and nothing absent is listed', () => {
  const named = new Set([...list('userDataTables'), ...list('deviceTables')]);
  const missing = LIVE_USER_TABLES.filter((t) => !named.has(t) && !EXEMPT.includes(t));
  assert.deepEqual(missing, []);
  const absent = [...named].filter((t) => !LIVE_USER_TABLES.includes(t) && !NOT_YET_APPLIED.includes(t));
  assert.deepEqual(absent, []);
  assert.match(src, /\.from\('profiles'\)\s*\.delete\(\)\s*\.eq\('id', user\.id\)/);
  assert.match(src, /\.from\('referrals'\)/);
  for (const t of NAMED_NO_FK) assert.ok(named.has(t), t + ' must be deleted by name (no foreign key to the account)');
});

// Council 1.3.2 (regulatory, 2026-12-03): an anonymous purchase followed by sign-in leaves the account id only in
// aliases (text[]), so those rows are deleted too.
test('AP9: the RevenueCat event ledger rows of the account are deleted (app_user_id, original_app_user_id and aliases)', () => {
  assert.match(src, /\.from\('rc_events'\)\s*\.delete\(\)\s*\.or\(`app_user_id\.eq\.\$\{user\.id\},original_app_user_id\.eq\.\$\{user\.id\},aliases\.cs\.\{\$\{user\.id\}\}`\)/);
});
