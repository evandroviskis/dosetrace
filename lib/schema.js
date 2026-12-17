// Canonical table shapes for the local SQLite DB, in one place so the app
// (database.js initDatabase) and the Node test harness build an identical schema
// — no drift. CommonJS so `node --test` can require it; database.js (ESM) imports
// it fine. These are the *final* shapes; database.js still runs its ALTER-TABLE
// migrations separately to upgrade old installs.

const TABLE_DDL = {
  protocols: `
    CREATE TABLE IF NOT EXISTS protocols (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      remote_id TEXT,
      client_id TEXT,
      user_id TEXT,
      name TEXT NOT NULL,
      compound_id TEXT,
      type TEXT DEFAULT 'recon',
      color TEXT DEFAULT '#185FA5',
      amount TEXT,
      unit TEXT,
      water TEXT,
      diluent TEXT,
      dose TEXT,
      dose_unit TEXT,
      syringe_size REAL,
      concentration TEXT,
      concentration_unit TEXT DEFAULT 'mg',
      frequency TEXT,
      reminder_time TEXT,
      interval_days INTEGER DEFAULT 1,
      doses_per_day INTEGER DEFAULT 1,
      start_date TEXT,
      schedule_total INTEGER,
      vial_valid_days INTEGER,
      goal TEXT,
      notes TEXT,
      note TEXT,
      composition TEXT,
      serving_strength REAL,
      serving_strength_unit TEXT,
      serving_units REAL,
      container_units REAL,
      units_taken REAL DEFAULT 0,
      divisible INTEGER,
      active INTEGER DEFAULT 1,
      deleted_at TEXT,
      ended_at TEXT,
      history_from TEXT,
      optional_pending TEXT,
      purged_at TEXT,
      restored_at TEXT,
      status_at TEXT,
      ends_on TEXT,
      ends_on_changed TEXT,
      still_going_at TEXT,
      dose_history TEXT,
      schedule_history TEXT,
      unrecorded_unknown TEXT,
      repeat_dose_context TEXT,
      repeat_dose_note TEXT,
      copper_form TEXT,
      ghk_cu_mg REAL,
      is_insulin INTEGER,
      insulin_kind TEXT,
      insulin_no_reminder INTEGER,
      insulin_changed TEXT,
      copper_changed TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      sync_status TEXT DEFAULT 'pending'
    );
  `,
  vials: `
    CREATE TABLE IF NOT EXISTS vials (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      remote_id TEXT,
      client_id TEXT,
      user_id TEXT,
      protocol_id INTEGER,
      protocol_remote_id TEXT,
      mixed_on TEXT,
      water_ml REAL,
      total_doses INTEGER,
      doses_taken INTEGER DEFAULT 0,
      expires_on TEXT,
      active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      sync_status TEXT DEFAULT 'pending'
    );
  `,
  dose_logs: `
    CREATE TABLE IF NOT EXISTS dose_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      remote_id TEXT,
      client_id TEXT,
      user_id TEXT,
      protocol_id INTEGER,
      protocol_remote_id TEXT,
      outcome TEXT DEFAULT 'Taken',
      injection_site TEXT,
      logged_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      sync_status TEXT DEFAULT 'pending',
      source_key TEXT,
      dose_amount REAL,
      dose_unit TEXT,
      optional_pending TEXT,
      dose_edited INTEGER,
      slot_at TEXT,
      outcome_by_person INTEGER,
      dose_context TEXT,
      dose_note TEXT,
      diary_entry_id TEXT
    );
  `,
  biomarkers: `
    CREATE TABLE IF NOT EXISTS biomarkers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      remote_id TEXT,
      client_id TEXT,
      user_id TEXT,
      report_date TEXT,
      marker TEXT,
      value REAL,
      unit TEXT,
      qualifier TEXT,
      value_text TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      sync_status TEXT DEFAULT 'pending'
    );
  `,
  vaccines: `
    CREATE TABLE IF NOT EXISTS vaccines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      remote_id TEXT,
      client_id TEXT,
      user_id TEXT,
      name TEXT,
      date_given TEXT,
      next_due TEXT,
      notes TEXT,
      manufacturer TEXT,
      batch_lot TEXT,
      dose_number INTEGER,
      provider TEXT,
      location TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      sync_status TEXT DEFAULT 'pending'
    );
  `,
  // AI nutrition logger (build 52). One row per logging action (a "submit"),
  // grouped by entry_date. parsed_items is a JSON TEXT array of the foods in
  // this entry ({food, qty, unit, kcal, protein_g, carb_g, fat_g}); kcal/
  // protein_g/carb_g/fat_g are this entry's totals (fat stored, not surfaced).
  // raw_text is what the user typed; the AI never writes prose back. Offline-
  // first: the row saves immediately (parse_status 'pending'), the AI parse is
  // an async enrichment that fills the numbers and flips parse_status 'done'.
  food_logs: `
    CREATE TABLE IF NOT EXISTS food_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      remote_id TEXT,
      client_id TEXT,
      user_id TEXT,
      entry_date TEXT,
      raw_text TEXT,
      parsed_items TEXT,
      kcal REAL,
      protein_g REAL,
      carb_g REAL,
      fat_g REAL,
      source TEXT DEFAULT 'ai',
      parse_status TEXT DEFAULT 'pending',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      sync_status TEXT DEFAULT 'pending'
    );
  `,
  // Calculator health history — moved off Supabase user_metadata into synced
  // tables (build 55) so appends are INSERTs, not whole-array rewrites that a
  // stale read could truncate. One row per entry_date (latest wins); one-per-date
  // is enforced by the app's upsert CRUD + read-time dedupe, NOT a UNIQUE
  // constraint (that would break the insert-based sync engine across devices).
  reality_checks: `
    CREATE TABLE IF NOT EXISTS reality_checks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      remote_id TEXT,
      client_id TEXT,
      user_id TEXT,
      entry_date TEXT,
      tdee REAL,
      rate_per_week_kg REAL,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      sync_status TEXT DEFAULT 'pending'
    );
  `,
  calc_snapshots: `
    CREATE TABLE IF NOT EXISTS calc_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      remote_id TEXT,
      client_id TEXT,
      user_id TEXT,
      entry_date TEXT,
      weight_kg REAL,
      waist_cm REAL,
      body_fat_pct REAL,
      lbm REAL,
      bmr REAL,
      tdee REAL,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      sync_status TEXT DEFAULT 'pending'
    );
  `,
  // The user's personal TARGET (one active row per user). Weight and/or body-fat
  // may be targeted; either target value may be null. All measurements are stored
  // in CANONICAL units (kg, %) so a later unit switch (kg<->lb) never corrupts the
  // target. start_* is the snapshot at the moment the target was set — it anchors
  // the progress bar to movement since the user committed, not since birth. The
  // ETA is NOT stored (it is derived at render from the measured rate, so it can
  // never go stale). entry_date is the set-date, kept for the sync engine's
  // per-date dedupe/upsert parity with the other calc tables.
  calc_targets: `
    CREATE TABLE IF NOT EXISTS calc_targets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      remote_id TEXT,
      client_id TEXT,
      user_id TEXT,
      entry_date TEXT,
      target_weight_kg REAL,
      target_body_fat_pct REAL,
      target_date TEXT,
      start_date TEXT,
      start_weight_kg REAL,
      start_body_fat_pct REAL,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      sync_status TEXT DEFAULT 'pending'
    );
  `,
};

// S-03: the open reality check (one row per check; stopped_at is set on Stop
// and NEVER reverts — Stop wins across devices) and the calculator inputs (one
// row per user, payload = JSON text, last writer wins). Moved off AsyncStorage +
// user_metadata so they are durable and synced (NEVER lose user-entered data).
TABLE_DDL.reality_check_open = `
    CREATE TABLE IF NOT EXISTS reality_check_open (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      remote_id TEXT,
      client_id TEXT,
      user_id TEXT,
      start_date TEXT,
      start_weight_kg REAL,
      stopped_at TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      sync_status TEXT DEFAULT 'pending'
    );
  `;
TABLE_DDL.calc_inputs = `
    CREATE TABLE IF NOT EXISTS calc_inputs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      remote_id TEXT,
      client_id TEXT,
      user_id TEXT,
      payload TEXT,
      pending_patch TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      sync_status TEXT DEFAULT 'pending'
    );
  `;

// DV-006 (1.3.2): My Body's lab stars and test labels, one row per starred marker (kind 'star',
// test_key '') or per label of a test (kind 'label', test_key = the report date). Removing one is a
// TOMBSTONE (removed_at set, the row stays and syncs), so the one-time copy from user_metadata can never
// bring it back; starring it again clears removed_at on the same row (lib/labPrefsStore).
TABLE_DDL.lab_prefs = `
    CREATE TABLE IF NOT EXISTS lab_prefs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      remote_id TEXT,
      user_id TEXT,
      kind TEXT,
      test_key TEXT DEFAULT '',
      item_key TEXT,
      value TEXT,
      removed_at TEXT,
      client_id TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      sync_status TEXT DEFAULT 'pending'
    );
  `;

// Profile synced (docs/specs/profile-synced.md): the account profile, ONE row per account, ONE JSON
// payload merged per key (lib/profileStore; the calc_inputs pattern). pending_patch = keys written here
// and not sent yet (override the cloud); pending_fill = keys copied from user_metadata (only where the
// cloud has none). Both local only. pending_meta = an edit saved on this phone that user_metadata has not
// accepted yet (offline, founder 2026-11-24 B): it wins on read and goes to user_metadata first when the
// internet is back. Local only. pending_meta_info = the app's bookkeeping for it (Gate B 2026-11-24: each
// kept key's change number for A-119, the attempt count, the values a refusal cleared until the notice is seen).
TABLE_DDL.account_profile = `
    CREATE TABLE IF NOT EXISTS account_profile (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      remote_id TEXT,
      user_id TEXT,
      payload TEXT,
      pending_patch TEXT,
      pending_fill TEXT,
      pending_meta TEXT,
      pending_meta_info TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      sync_status TEXT DEFAULT 'synced'
    );
  `;

// Insulin and glucose diary (docs/specs/diario-insulina.md, plan section 2): one row per "Concluir dose"
// save that has glucose, meal or note, and one per "+ Glicemia" reading. The insulin of a save lives in
// dose_logs (one row per insulin, typed units, dose_unit 'U'), linked here by dose_logs.diary_entry_id =
// this row's client_id. glucose_unit is stamped on every row (mg/dL or mmol/L), never converted.
// Removing a row is a TOMBSTONE (removed_at set, the row stays and syncs), like lab_prefs. A LATE table:
// the app works before the cloud table exists (lib/syncCore LATE_TABLES).
TABLE_DDL.diary_entries = `
    CREATE TABLE IF NOT EXISTS diary_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      remote_id TEXT,
      client_id TEXT,
      user_id TEXT,
      logged_at TEXT,
      glucose_value REAL,
      glucose_unit TEXT,
      meal TEXT,
      note TEXT,
      removed_at TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      sync_status TEXT DEFAULT 'pending',
      kind TEXT,
      systolic REAL,
      diastolic REAL,
      pulse REAL,
      other_name TEXT,
      other_value TEXT,
      other_unit TEXT,
      protocol_ref TEXT,
      optional_pending TEXT
    );
  `;

const INDEX_DDL = [
  `CREATE INDEX IF NOT EXISTS idx_protocols_active ON protocols(active, user_id);`,
  `CREATE INDEX IF NOT EXISTS idx_vials_protocol ON vials(protocol_id, active);`,
  `CREATE INDEX IF NOT EXISTS idx_dose_logs_date ON dose_logs(logged_at, protocol_id);`,
  `CREATE INDEX IF NOT EXISTS idx_sync_pending ON protocols(sync_status) WHERE sync_status = 'pending';`,
  `CREATE INDEX IF NOT EXISTS idx_food_logs_date ON food_logs(user_id, entry_date);`,
  `CREATE INDEX IF NOT EXISTS idx_reality_checks_date ON reality_checks(user_id, entry_date);`,
  `CREATE INDEX IF NOT EXISTS idx_calc_snapshots_date ON calc_snapshots(user_id, entry_date);`,
  `CREATE INDEX IF NOT EXISTS idx_calc_targets_user ON calc_targets(user_id);`,
  `CREATE INDEX IF NOT EXISTS idx_reality_check_open_user ON reality_check_open(user_id);`,
  `CREATE INDEX IF NOT EXISTS idx_calc_inputs_user ON calc_inputs(user_id);`,
  `CREATE INDEX IF NOT EXISTS idx_lab_prefs_user ON lab_prefs(user_id, kind);`,
  `CREATE INDEX IF NOT EXISTS idx_account_profile_user ON account_profile(user_id);`,
  `CREATE INDEX IF NOT EXISTS idx_diary_entries_user ON diary_entries(user_id, logged_at);`,
  // A-93: every merge / import looks a row up by remote_id (senior review 2026-10-04).
  `CREATE INDEX IF NOT EXISTS idx_protocols_remote ON protocols(remote_id);`,
  `CREATE INDEX IF NOT EXISTS idx_vials_remote ON vials(remote_id);`,
  `CREATE INDEX IF NOT EXISTS idx_dose_logs_remote ON dose_logs(remote_id);`,
  `CREATE INDEX IF NOT EXISTS idx_biomarkers_remote ON biomarkers(remote_id);`,
  `CREATE INDEX IF NOT EXISTS idx_vaccines_remote ON vaccines(remote_id);`,
  `CREATE INDEX IF NOT EXISTS idx_food_logs_remote ON food_logs(remote_id);`,
  `CREATE INDEX IF NOT EXISTS idx_reality_checks_remote ON reality_checks(remote_id);`,
  `CREATE INDEX IF NOT EXISTS idx_calc_snapshots_remote ON calc_snapshots(remote_id);`,
  `CREATE INDEX IF NOT EXISTS idx_calc_targets_remote ON calc_targets(remote_id);`,
  `CREATE INDEX IF NOT EXISTS idx_reality_check_open_remote ON reality_check_open(remote_id);`,
  `CREATE INDEX IF NOT EXISTS idx_calc_inputs_remote ON calc_inputs(remote_id);`,
  `CREATE INDEX IF NOT EXISTS idx_lab_prefs_remote ON lab_prefs(remote_id);`,
  `CREATE INDEX IF NOT EXISTS idx_account_profile_remote ON account_profile(remote_id);`,
  `CREATE INDEX IF NOT EXISTS idx_diary_entries_remote ON diary_entries(remote_id);`,
];

// Measurements diary (docs/specs/diario-medicoes.md DM-22): the new measurement columns of diary_entries on an install
// from before (the 1.3.2 of the stores, or a test build between). Each on its own, additive: a second start finds them
// and does nothing, every old row (glucose, meal, note) stays as it is. kind: NULL = a glucose / insulin entry as before,
// 'pressure' or 'other'; protocol_ref: the cloud id of the protocol the measurement is tied to (no foreign key).
// optional_pending: the re-send marker of columns the cloud lacks until the migration is applied (lib/syncCore).
const DIARY_MEASURE_COLUMNS = ['kind TEXT', 'systolic REAL', 'diastolic REAL', 'pulse REAL', 'other_name TEXT', 'other_value TEXT', 'other_unit TEXT', 'protocol_ref TEXT', 'optional_pending TEXT'];
function upgradeDiaryMeasurements(db) {
  let cols = null;
  try { cols = db.getAllSync('PRAGMA table_info(diary_entries)').map((c) => c.name); } catch { return; }
  if (!cols.length) return; // no table yet: createSchema makes it with the columns
  for (const def of DIARY_MEASURE_COLUMNS) {
    if (!cols.includes(def.split(' ')[0])) { try { db.execSync(`ALTER TABLE diary_entries ADD COLUMN ${def};`); } catch { /* exists */ } }
  }
}

// Local-only key/value notes of the sync engine (never synced, kept across sign-out): e.g. the
// one-time protocols pull rewind after a new column (A-121 DL-117, lib/syncCore pullChanges).
const LOCAL_META_DDL = `CREATE TABLE IF NOT EXISTS local_meta (key TEXT PRIMARY KEY, value TEXT);`;

// Create all tables + indexes on an expo-sqlite-style handle (has execSync).
function createSchema(db) {
  db.execSync(LOCAL_META_DDL);
  for (const table of ['protocols', 'vials', 'dose_logs', 'biomarkers', 'vaccines', 'food_logs', 'reality_checks', 'calc_snapshots', 'calc_targets', 'reality_check_open', 'calc_inputs', 'lab_prefs', 'account_profile', 'diary_entries']) {
    db.execSync(TABLE_DDL[table]);
  }
  for (const ix of INDEX_DDL) db.execSync(ix);
  // A-119 Gate B round 2: the local change sequence (lib/changeSeq), on fresh and existing installs.
  require("./changeSeq").installChangeSeq(db);
  // On a fresh database (the column is in the DDL); an older one gets it from the upgrade below.
  try { db.execSync(SOURCE_KEY_INDEX); } catch { /* older table without source_key yet */ }
  db.execSync(TAP_KEYS_DDL);
}

// DV-184 tap ledger: every notification tap that wrote a dose (its source_key), local only and
// never synced. It outlives the dose row: an Undo that is pushed hard-deletes the row and its
// source_key, and a late replay of the tap must still find it. Pruned at start (pruneDoseTapKeys).
const TAP_KEYS_DDL = 'CREATE TABLE IF NOT EXISTS dose_tap_keys (key TEXT PRIMARY KEY, at TEXT);';
const TAP_KEYS_DAYS = 14;
const TAP_KEYS_MAX = 500;
// Keeps the last 14 days, at most the newest 500 keys (a banner is replayed within minutes of a
// relaunch; a notification is not kept for weeks).
function pruneDoseTapKeys(db, nowMs) {
  const cutoff = new Date(nowMs - TAP_KEYS_DAYS * 86400000).toISOString();
  db.runSync('DELETE FROM dose_tap_keys WHERE at IS NULL OR at < ?', [cutoff]);
  db.runSync('DELETE FROM dose_tap_keys WHERE key NOT IN (SELECT key FROM dose_tap_keys ORDER BY at DESC, key DESC LIMIT ?)', [TAP_KEYS_MAX]);
}

// DV-184 re-verification C: dose_logs.source_key — the notification tap that wrote the row (local
// only: never in the push payload, never written by a pull). At most one row per tap.
const SOURCE_KEY_INDEX = 'CREATE UNIQUE INDEX IF NOT EXISTS idx_dose_logs_source_key ON dose_logs(source_key) WHERE source_key IS NOT NULL;';
// initDatabase, after createSchema: adds the column to an older install (its rows keep NULL), then
// the index. Safe to run on every launch.
function upgradeDoseLogsSourceKey(db) {
  try { db.execSync('ALTER TABLE dose_logs ADD COLUMN source_key TEXT;'); } catch { /* column already exists */ }
  // Never breaks the app's start: without the index, recordDoseTaken's own read still finds the key.
  try { db.execSync(SOURCE_KEY_INDEX); } catch { /* ignore */ }
}

// A-143: the id a row's FIRST insert sends as the cloud row's id (a UUID, local only), stored before the
// request goes out, so a retry after a lost answer finds the row it already made instead of making a
// second one (lib/syncCore insertWithClientId). NULL on rows that came from the cloud or were synced
// before; an older install gets the column here, on every launch (initDatabase), and the index the
// pull's link-by-client-id lookup uses.
// account_profile gets the column like calc_inputs (unused: one row per account, never a client id insert).
const CLIENT_ID_TABLES = ['protocols', 'vials', 'dose_logs', 'biomarkers', 'vaccines', 'food_logs', 'reality_checks', 'calc_snapshots', 'calc_targets', 'reality_check_open', 'calc_inputs', 'lab_prefs', 'account_profile', 'diary_entries'];
function upgradeClientIds(db) {
  for (const t of CLIENT_ID_TABLES) {
    let has = false;
    try { has = db.getAllSync(`PRAGMA table_info(${t})`).some((c) => c.name === 'client_id'); } catch { /* read failed: try the ALTER */ }
    if (!has) { try { db.execSync(`ALTER TABLE ${t} ADD COLUMN client_id TEXT;`); } catch { /* column already exists */ } }
    try { db.execSync(`CREATE INDEX IF NOT EXISTS idx_${t}_client ON ${t}(client_id) WHERE client_id IS NOT NULL;`); } catch { /* never blocks the start */ }
  }
}

// AD-95 B (founder 2026-10-26): dose_logs.dose_amount / dose_unit — the dose a Taken row was taken at —
// and protocols.dose_history (lib/doseStamp). An older install gets the columns here, on every launch
// (initDatabase); the FIRST time, its Taken rows are stamped with their protocol's dose at that moment
// (the only value the phone has — the cloud migration stamps its rows the same way). Silent: the
// rows are not marked pending (the cloud has the same stamp) and updated_at does not move.
function upgradeDoseAmounts(db) {
  const has = (t, col) => { try { return db.getAllSync(`PRAGMA table_info(${t})`).some((c) => c.name === col); } catch { return true; } };
  if (!has('protocols', 'dose_history')) { try { db.execSync('ALTER TABLE protocols ADD COLUMN dose_history TEXT;'); } catch { /* exists */ } }
  // DV-247: the schedule changes (lib/scheduleHistory).
  if (!has('protocols', 'schedule_history')) { try { db.execSync('ALTER TABLE protocols ADD COLUMN schedule_history TEXT;'); } catch { /* exists */ } }
  // Each column on its own (review 4): a start cut between two ALTERs completes on the next one.
  if (!has('dose_logs', 'dose_unit')) { try { db.execSync('ALTER TABLE dose_logs ADD COLUMN dose_unit TEXT;'); } catch { /* exists */ } }
  // Review 6: the re-send marker of the optional columns (lib/syncCore markOptionalDropped / resendOptional).
  // Founder 2026-10-27: dose_edited (local: an amount the person set) and slot_at (the slot an edited time
  // was marked for — synced, OPTIONAL_COLUMNS).
  // UP-36 (founder 2026-11-04): outcome_by_person — who wrote the outcome (1 the person, 0 the app's Missed
  // scan; NULL = an older row, counted as the app). Synced, OPTIONAL_COLUMNS.
  for (const col of ['dose_edited INTEGER', 'slot_at TEXT', 'outcome_by_person INTEGER']) { if (!has('dose_logs', col.split(' ')[0])) { try { db.execSync(`ALTER TABLE dose_logs ADD COLUMN ${col};`); } catch { /* exists */ } } }
  // UP-35: protocols.unrecorded_unknown — the "Não lembro" answers (lib/unrecordedPeriod), synced.
  if (!has('protocols', 'unrecorded_unknown')) { try { db.execSync('ALTER TABLE protocols ADD COLUMN unrecorded_unknown TEXT;'); } catch { /* exists */ } }
  if (!has('dose_logs', 'optional_pending')) { try { db.execSync('ALTER TABLE dose_logs ADD COLUMN optional_pending TEXT;'); } catch { /* exists */ } }
  // Council 2026-10-27: the cloud migration stamped the rows on 27/10 without moving updated_at, and a
  // dose changed on 1.3.0 since has no history here — the first pull reads dose_logs from the beginning
  // once and the cloud's stamp wins on every synced row (lib/syncCore pullChanges, DOSE_REWIND_KEY).
  // Review #8: noted BEFORE the column is added, and while it is pending every start stamps what is left,
  // so a start cut in between still stamps and still rewinds.
  if (has('dose_logs', 'dose_amount')) {
    let pending = false;
    try { pending = !!db.getFirstSync('SELECT value FROM local_meta WHERE key = ?', ['pull_rewind:dose_logs']); } catch { pending = false; }
    if (pending) stampTakenRows(db);
    return;
  }
  try { db.runSync('INSERT OR REPLACE INTO local_meta (key, value) VALUES (?, ?)', ['pull_rewind:dose_logs', 'pending']); } catch { /* no meta table: no rewind */ }
  try { db.execSync('ALTER TABLE dose_logs ADD COLUMN dose_amount REAL;'); } catch { return; }
  stampTakenRows(db);
}
// Every Taken row without a stamp gets its protocol's dose in force at the row's time (lib/doseStamp).
function stampTakenRows(db) {
  const { stampForTaken } = require('./doseStamp');
  let rows = [];
  try {
    rows = db.getAllSync(`SELECT dl.id, dl.logged_at, p.dose, p.dose_unit, p.dose_history FROM dose_logs dl JOIN protocols p ON p.id = dl.protocol_id WHERE dl.outcome = 'Taken' AND dl.dose_amount IS NULL`);
  } catch { return; }
  for (const r of rows) {
    const st = stampForTaken(r, Date.parse(r.logged_at));
    if (st) { try { db.runSync('UPDATE dose_logs SET dose_amount = ?, dose_unit = ? WHERE id = ? AND dose_amount IS NULL', [st.dose_amount, st.dose_unit, r.id]); } catch { /* next launch */ } }
  }
}

// A-203 option C (founder 2026-10-31): biomarkers.qualifier ('<', '>', '≤', '≥' or NULL) and
// value_text (a result in words; value NULL then) — synced (lib/syncMappers CLOUD_FIELDS). An older
// install gets them here, on every launch (initDatabase); its rows keep NULL (a plain number). The
// local value column never had NOT NULL, so a word result fits as it is. Each column on its own.
function upgradeBiomarkersQualifier(db) {
  let cols = [];
  try { cols = db.getAllSync('PRAGMA table_info(biomarkers)').map((c) => c.name); } catch { cols = []; }
  for (const col of ['qualifier', 'value_text']) {
    if (!cols.includes(col)) { try { db.execSync(`ALTER TABLE biomarkers ADD COLUMN ${col} TEXT;`); } catch { /* column already exists */ } }
  }
}

// Dose observation, option B (founder 2026-11-24, docs/specs/dose-observation.md DO-1): a completed dose's
// mark (dose_logs.dose_context: 'fasted' | 'meal' | NULL) and observation (dose_note), and the protocol's
// "Repetir nas próximas doses" (repeat_dose_context / repeat_dose_note; both NULL = off). All synced as
// regular columns sent with NULL (lib/syncMappers CLEARABLE_COLUMNS). An older install gets them here, on
// every launch (initDatabase); its rows keep NULL. Each column on its own.
function upgradeDoseObservation(db) {
  const has = (t, col) => { try { return db.getAllSync(`PRAGMA table_info(${t})`).some((c) => c.name === col); } catch { return true; } };
  for (const [t, col] of [['dose_logs', 'dose_context'], ['dose_logs', 'dose_note'], ['protocols', 'repeat_dose_context'], ['protocols', 'repeat_dose_note']]) {
    if (!has(t, col)) { try { db.execSync(`ALTER TABLE ${t} ADD COLUMN ${col} TEXT;`); } catch { /* exists */ } }
  }
}

// Copper this cycle (docs/specs/ghk-cu-copper.md CU-11): protocols.copper_form (complex · acetate · bis; NULL = Não sei)
// and protocols.ghk_cu_mg (a blend's GHK-Cu in mg; NULL = Não sei) on an install from before. Each on its own, so a
// start cut between the two completes on the next one; a second start finds them and does nothing.
function upgradeCopperColumns(db) {
  const has = (col) => { try { return db.getAllSync('PRAGMA table_info(protocols)').some((c) => c.name === col); } catch { return true; } };
  for (const col of ['copper_form TEXT', 'ghk_cu_mg REAL']) {
    if (!has(col.split(' ')[0])) {
      // Same as the insulin columns: the older build pulled the rows without them and moved its watermark past them,
      // so the first pull after the upgrade reads protocols from the beginning once (note written BEFORE the column).
      try { db.runSync('INSERT OR REPLACE INTO local_meta (key, value) VALUES (?, ?)', ['pull_rewind:protocols', 'pending']); } catch { /* no meta table: no rewind */ }
      try { db.execSync(`ALTER TABLE protocols ADD COLUMN ${col};`); } catch { /* exists */ }
    }
  }
  addChangeMark(db, 'copper_changed', ['copper_form', 'ghk_cu_mg']);
}

// "Changed here" mark (lib/insulinMarks), local only. Added to an install that has none: NO rewind (the mark alone
// asks for nothing); a row still pending with a value in the group was written here and not yet accepted, so it is
// marked and still goes up (the ends_on_changed migration pattern). Does nothing once the column is there.
function addChangeMark(db, col, fields) {
  const has = () => { try { return db.getAllSync('PRAGMA table_info(protocols)').some((c) => c.name === col); } catch { return true; } };
  if (has()) return;
  try { db.execSync(`ALTER TABLE protocols ADD COLUMN ${col} TEXT;`); } catch { return; }
  try { db.runSync(`UPDATE protocols SET ${col} = ? WHERE sync_status = 'pending' AND remote_id IS NOT NULL AND (${fields.map((f) => `${f} IS NOT NULL`).join(' OR ')})`, [fields.join(',')]); } catch { /* start-up never fails on it */ }
}

// Insulin diary (plan section 2): protocols.is_insulin (1 = insulin; NULL / 0 = not), protocols.insulin_kind
// (basal · rapid · premix · other) and dose_logs.diary_entry_id (the client_id of its diary entry) on an
// install from before. Each on its own; a second start finds them and does nothing. The diary_entries
// table itself is made by createSchema (CREATE TABLE IF NOT EXISTS), which runs on every start.
function upgradeInsulinColumns(db) {
  const has = (t, col) => { try { return db.getAllSync(`PRAGMA table_info(${t})`).some((c) => c.name === col); } catch { return true; } };
  // insulin_no_reminder: 1 = a habitual time WITHOUT a reminder at it (picture 3b, "Lembrete neste horário" off).
  // An update over a build without these columns (the 1.3.2 of the stores, or any build between) pulled the
  // rows WITHOUT them and moved its watermark past them: the new columns would stay NULL until the row
  // changed in the cloud (an insulin shown as a plain protocol, a dose without its diary link). So the
  // first pull after the upgrade reads protocols and dose_logs from the beginning once (the same rewind as
  // ends_on / dose_amount, lib/syncCore REWINDS); the cloud's values win on synced rows, a pending local
  // edit is never overwritten. The note is written BEFORE the column, so a start cut in between still rewinds.
  for (const [t, col] of [['protocols', 'is_insulin INTEGER'], ['protocols', 'insulin_kind TEXT'], ['protocols', 'insulin_no_reminder INTEGER'], ['dose_logs', 'diary_entry_id TEXT']]) {
    if (!has(t, col.split(' ')[0])) {
      try { db.runSync('INSERT OR REPLACE INTO local_meta (key, value) VALUES (?, ?)', [`pull_rewind:${t}`, 'pending']); } catch { /* no meta table: no rewind */ }
      try { db.execSync(`ALTER TABLE ${t} ADD COLUMN ${col};`); } catch { /* exists */ }
    }
  }
  addChangeMark(db, 'insulin_changed', ['is_insulin', 'insulin_kind', 'insulin_no_reminder']);
}

module.exports = { upgradeDiaryMeasurements, DIARY_MEASURE_COLUMNS, upgradeInsulinColumns, upgradeCopperColumns, TABLE_DDL, INDEX_DDL, createSchema, upgradeDoseLogsSourceKey, pruneDoseTapKeys, upgradeClientIds, upgradeDoseAmounts, stampTakenRows, upgradeBiomarkersQualifier, upgradeDoseObservation };
