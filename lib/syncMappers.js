// Local-row → Supabase-payload mapping, extracted from the sync engine so the
// field coverage is unit-testable (a dropped field here = data that silently
// fails to sync, e.g. the diluent/injection_site class of bug). CommonJS so
// `node --test` can require it; Metro imports it fine.
//
// Note: local uses an INTEGER protocol_id FK; the cloud uses the protocol's
// UUID (protocol_remote_id), which is why child tables remap it here.

// The columns each table is expected to send to the cloud. Kept as data so a
// test can assert the payload never silently drops one.
const CLOUD_FIELDS = {
  protocols: [
    'name', 'compound_id', 'type', 'color', 'amount', 'unit', 'water', 'diluent', 'dose',
    'dose_unit', 'syringe_size', 'concentration', 'concentration_unit',
    'frequency', 'reminder_time', 'interval_days', 'doses_per_day',
    'start_date', 'schedule_total', 'vial_valid_days', 'goal', 'notes', 'note', 'composition',
    'serving_strength', 'serving_strength_unit', 'serving_units', 'container_units', 'units_taken', 'divisible',
    'active', 'deleted_at', 'ends_on',
  ],
  vials: ['protocol_id', 'mixed_on', 'water_ml', 'total_doses', 'doses_taken', 'expires_on', 'active'],
  dose_logs: ['protocol_id', 'outcome', 'injection_site', 'logged_at'],
  // A-203: qualifier (the sign) and value_text (a result in words, value NULL) — regular columns
  // (production migration 20261031200000), always sent, NULL included, so removing a sign reaches the cloud.
  biomarkers: ['report_date', 'marker', 'value', 'unit', 'qualifier', 'value_text'],
  vaccines: ['name', 'date_given', 'next_due', 'notes', 'manufacturer', 'batch_lot', 'dose_number', 'provider', 'location'],
  food_logs: ['entry_date', 'raw_text', 'parsed_items', 'kcal', 'protein_g', 'carb_g', 'fat_g', 'source', 'parse_status'],
  reality_checks: ['entry_date', 'tdee', 'rate_per_week_kg'],
  calc_snapshots: ['entry_date', 'weight_kg', 'waist_cm', 'body_fat_pct', 'lbm', 'bmr', 'tdee'],
  calc_targets: ['entry_date', 'target_weight_kg', 'target_body_fat_pct', 'target_date', 'start_date', 'start_weight_kg', 'start_body_fat_pct'],
  // stopped_at is sent only when set (see toCloudPayload): an open row can never
  // clear a stop that another device already pushed (Stop wins).
  reality_check_open: ['start_date', 'start_weight_kg', 'stopped_at', 'created_at'],
  calc_inputs: ['payload'],
  // DV-006 (1.3.2): removed_at is always sent, NULL included — starring a marker again must clear
  // the cloud's tombstone.
  lab_prefs: ['kind', 'test_key', 'item_key', 'value', 'removed_at'],
  // Profile synced: one JSON payload per account (lib/profileStore pushes it merged per key).
  account_profile: ['payload'],
  // Insulin diary (docs/specs/diario-insulina.md DI-19): glucose (with its own unit, never converted),
  // meal and note of one save or one "+ Glicemia" reading. removed_at always sent, NULL included (the
  // lab_prefs rule): a delete is a tombstone that reaches the cloud and the other phone.
  diary_entries: ['logged_at', 'glucose_value', 'glucose_unit', 'meal', 'note', 'removed_at'],
};

// Columns the cloud may not have yet (a migration written but not applied): sent only when set,
// and pushPending retries without one the cloud reports missing (PGRST204), so the client works
// before and after the migration. Pulled only when the cloud row has the key.
// purged_at (Delete forever, a positive tombstone) is never in the ordinary payload — only the purge
// writes it (lib/syncCore pushPurge), so an edit can never clear a tombstone.
// still_going_at (A-148): the last "it continues" answer — only ever moves forward, so it is sent when
// set and a cloud NULL never erases it (another phone's or 1.3.0's row without it).
// DV-247: protocols.schedule_history (the schedule changes, lib/scheduleHistory) — the same rule.
// AD-95 B: protocols.dose_history (the dose changes, lib/doseStamp) and dose_logs.dose_amount /
// dose_unit (the dose a Taken row was taken at) only ever gain a value: sent when set, a cloud NULL
// never erases them.
const OPTIONAL_COLUMNS = {
  // UP-35 (founder 2026-11-04): protocols.unrecorded_unknown — the "Não lembro" answers (lib/unrecordedPeriod),
  // JSON TEXT; an empty list is "[]" (never null), so taking the last one away still reaches the cloud.
  // UP-36: dose_logs.outcome_by_person — who wrote the outcome (boolean in the cloud, 1 / 0 here).
  protocols: ['ended_at', 'history_from', 'purged_at', 'still_going_at', 'dose_history', 'schedule_history', 'unrecorded_unknown'],
  // Insulin diary: dose_logs.diary_entry_id — the client_id of the diary entry the dose was saved with.
  // Only ever gains a value (a dose's entry is deleted together with the dose).
  dose_logs: ['dose_amount', 'dose_unit', 'slot_at', 'dose_edited', 'outcome_by_person', 'diary_entry_id'],
  // Measurements diary (docs/specs/diario-medicoes.md DM-22 / DM-24): the new columns of diary_entries, sent only when set,
  // so a cloud before migration 20261217000000 still takes a glucose / insulin entry (PGRST204: retried without them) and
  // a measurement waits on the phone until the columns exist. kind is empty for a glucose entry (as before this build).
  diary_entries: ['kind', 'systolic', 'diastolic', 'other_name', 'other_value'],
};

// A-121 DL-115: REGULAR columns added after the cloud schema — always sent, NULL included (a clear
// must reach the cloud and the other phone), and a pulled NULL is written. Until the migration is
// applied the cloud answers PGRST204: the write is retried without the column, which stays marked
// (optional_pending) and is re-sent — NULL included — once accepted; a pull from a cloud without the
// column (the key absent), or while this phone's value still waits to go up, leaves the local value.
// Dose observation (founder 2026-11-24, docs/specs/dose-observation.md DO-2..DO-4): a dose's mark and
// observation, and the protocol's "Repetir nas próximas doses" — always sent, NULL included, so removing a
// mark, clearing an observation or switching the repeat off reaches the cloud.
// Copper this cycle (docs/specs/ghk-cu-copper.md CU-11/12): protocols.copper_form and ghk_cu_mg — always sent, NULL
// included (a choice taken back to "Não sei" reaches the cloud); a cloud before migration 20261124000200 answers
// PGRST204 and the protocol goes up without them, a value waiting on the phone until it is accepted.
// Insulin diary (DI-30a): protocols.is_insulin and insulin_kind — always sent, NULL included, so switching
// "É uma insulina" off reaches the cloud and another phone (an OPTIONAL column would never send the off).
// is_insulin goes up as 1 or NULL (NULL = not an insulin), so a protocol that is not an insulin has no value
// waiting while the cloud lacks the column (migration 20261211000000 not applied: PGRST204).
const CLEARABLE_COLUMNS = {
  // insulin_no_reminder (1 or NULL): a habitual time without a reminder (picture 3b).
  protocols: ['ends_on', 'repeat_dose_context', 'repeat_dose_note', 'copper_form', 'ghk_cu_mg', 'is_insulin', 'insulin_kind', 'insulin_no_reminder'],
  dose_logs: ['dose_context', 'dose_note'],
  // Measurements diary: what an edit can empty (the pulse, the unit of an other measure, the remedy link) is always sent,
  // NULL included, so the clear reaches the cloud and the other phone (the rest never changes after the first save).
  diary_entries: ['pulse', 'other_unit', 'protocol_ref'],
};
const { marked, INSULIN_FIELDS, COPPER_FIELDS } = require('./insulinMarks');
const COPPER_FORMS = ['complex', 'acetate', 'bis'];
const INSULIN_KINDS = ['basal', 'rapid', 'premix', 'other'];

// parsed_items is JSON TEXT locally (SQLite) but a JSONB object/array in the
// cloud. On PUSH we parse the TEXT to a real value so supabase-js serializes it
// into JSONB (sending the raw string would double-encode it into a JSONB
// *string*). Guarded: already-object, null, and bad JSON all degrade to null.
function jsonTextToValue(v) {
  if (v == null) return null;
  if (typeof v !== 'string') return v;
  try { return JSON.parse(v); } catch { return null; }
}

// opts.status (A-87): send a protocol's status (active, deleted_at, ended_at) even without a local
// status change — a re-insert or a tombstone carries the whole row.
function toCloudPayload(table, row, opts = {}) {
  const base = {};

  if (table === 'protocols') {
    base.name = row.name;
    base.compound_id = row.compound_id;
    base.type = row.type;
    base.color = row.color;
    base.amount = row.amount;
    base.unit = row.unit;
    base.water = row.water;
    base.diluent = row.diluent;
    base.dose = row.dose;
    base.dose_unit = row.dose_unit;
    base.syringe_size = row.syringe_size;
    base.concentration = row.concentration;
    base.concentration_unit = row.concentration_unit;
    base.frequency = row.frequency;
    base.reminder_time = row.reminder_time;
    base.interval_days = row.interval_days;
    base.doses_per_day = row.doses_per_day;
    base.start_date = row.start_date;
    base.schedule_total = row.schedule_total;
    base.vial_valid_days = row.vial_valid_days;
    base.goal = row.goal;
    base.notes = row.notes;
    base.note = row.note;
    base.composition = row.composition;
    base.serving_strength = row.serving_strength;
    base.serving_strength_unit = row.serving_strength_unit;
    base.serving_units = row.serving_units;
    base.container_units = row.container_units;
    base.units_taken = row.units_taken ?? 0; // never push NULL (Postgres default 0 only applies on omit)
    base.divisible = row.divisible == null ? null : row.divisible === 1;
    // A-87 End / Delete wins: the status goes up only from the device that changed it (status_at,
    // set by end / delete / restore), on a first insert, or when the whole row is re-sent. Any
    // other edit (a dose's units_taken, a renamed protocol) never undoes another phone's end.
    if (opts.status || !row.remote_id || row.status_at) {
      base.active = row.active === 1;
      base.deleted_at = row.deleted_at;
      // A-83: optional column (OPTIONAL_COLUMNS) — sent only when set; a cloud without it
      // yet takes the row without it (syncCore pushPending retries).
      if (row.ended_at) base.ended_at = row.ended_at;
      else if (row.status_at) base.ended_at = null; // a restore to active clears the end
    }
    if (row.history_from) base.history_from = row.history_from; // A-30, optional (OPTIONAL_COLUMNS)
    // A-121 planned end, a clear included (CLEARABLE_COLUMNS) — Gate B 1, the A-87 pattern: sent only
    // when this phone changed it (ends_on_changed, local), on a first insert, or with the whole row;
    // another edit (a capsule's units_taken, "Continua") never sends a stale value over another phone's.
    if (opts.status || !row.remote_id || row.ends_on_changed) base.ends_on = row.ends_on ?? null;
    if (row.still_going_at) base.still_going_at = row.still_going_at; // A-148, optional (OPTIONAL_COLUMNS)
    if (row.dose_history) base.dose_history = row.dose_history; // AD-95, optional (OPTIONAL_COLUMNS)
    if (row.schedule_history) base.schedule_history = row.schedule_history; // DV-247, optional (OPTIONAL_COLUMNS)
    if (row.unrecorded_unknown) base.unrecorded_unknown = row.unrecorded_unknown; // UP-35, optional ("[]" included)
    base.repeat_dose_context = row.repeat_dose_context ?? null; // DO-2 (CLEARABLE_COLUMNS): NULL = repeat off
    base.repeat_dose_note = row.repeat_dose_note ?? null;
    // Copper this cycle (CLEARABLE_COLUMNS), NULL included; only a known form and an amount above zero go up. Sent only when
    // this phone wrote the group (copper_changed, local; lib/insulinMarks), on a first insert, or with the whole row:
    // a NULL that only means "untouched here" never erases the cloud's value (the ends_on_changed pattern).
    // Each field on its own: the mark lists what was written (filling only ghk_cu_mg never sends copper_form's NULL).
    { const all = opts.status || !row.remote_id, m = (k) => all || marked(row.copper_changed, k, COPPER_FIELDS);
      if (m('copper_form')) base.copper_form = COPPER_FORMS.includes(row.copper_form) ? row.copper_form : null;
      if (m('ghk_cu_mg')) { const g = row.ghk_cu_mg == null ? NaN : Number(row.ghk_cu_mg); base.ghk_cu_mg = Number.isFinite(g) && g > 0 ? g : null; } }
    // Insulin diary (CLEARABLE_COLUMNS): 1 or NULL; the kind only on an insulin, and only a known kind. Same rule (insulin_changed).
    { const all = opts.status || !row.remote_id, m = (k) => all || marked(row.insulin_changed, k, INSULIN_FIELDS);
      const on = row.is_insulin === 1 || row.is_insulin === true || row.is_insulin === '1';
      if (m('is_insulin')) base.is_insulin = on ? 1 : null;
      if (m('insulin_kind')) base.insulin_kind = on && INSULIN_KINDS.includes(row.insulin_kind) ? row.insulin_kind : null;
      if (m('insulin_no_reminder')) base.insulin_no_reminder = on && Number(row.insulin_no_reminder) === 1 ? 1 : null; }
    // A-30 (e): the device's own creation time, not the server time of the first push (an offline
    // creation synced later must not make the doses logged in between look declared elsewhere).
    if (row.created_at) base.created_at = row.created_at;
  } else if (table === 'vials') {
    base.protocol_id = row.protocol_remote_id;
    base.mixed_on = row.mixed_on;
    base.water_ml = row.water_ml;
    base.total_doses = row.total_doses;
    base.doses_taken = row.doses_taken;
    base.expires_on = row.expires_on;
    base.active = row.active === 1;
  } else if (table === 'dose_logs') {
    base.protocol_id = row.protocol_remote_id;
    base.outcome = row.outcome;
    base.injection_site = row.injection_site;
    base.logged_at = row.logged_at;
    // AD-95 B, optional (OPTIONAL_COLUMNS): the dose this row was taken at.
    if (row.dose_amount != null) { base.dose_amount = row.dose_amount; base.dose_unit = row.dose_unit || null; }
    else if (row.outcome && row.outcome !== 'Taken') { base.dose_amount = null; base.dose_unit = null; } // review 7: no longer a dose
    if (row.slot_at) base.slot_at = row.slot_at; // founder 2026-10-27: an edited time keeps its slot (optional)
    // Founder 2026-10-27 (option A): the amount was set by hand — 1 / 0 when known (optional, smallint).
    if (row.dose_edited != null) base.dose_edited = row.dose_edited ? 1 : 0;
    // UP-36: who wrote the outcome — true / false when known (optional, boolean in the cloud).
    if (row.outcome_by_person != null) base.outcome_by_person = !!row.outcome_by_person;
    if (row.diary_entry_id) base.diary_entry_id = row.diary_entry_id; // insulin diary (optional)
    // DO-2 (CLEARABLE_COLUMNS): the mark and the observation, NULL included.
    base.dose_context = row.dose_context ?? null;
    base.dose_note = row.dose_note ?? null;
  } else if (table === 'biomarkers') {
    base.report_date = row.report_date;
    base.marker = row.marker;
    base.value = row.value ?? null; // A-203: NULL for a result in words (the cloud checks value or value_text)
    base.unit = row.unit;
    base.qualifier = row.qualifier || null;
    base.value_text = row.value_text || null;
    // DV-001 / A-202: the phone's stamp goes up on the first INSERT (lib/syncCore strips it from an
    // update), so a test keeps one stamp in the cloud and a value added inside it later joins it there.
    if (row.created_at) base.created_at = row.created_at;
  } else if (table === 'vaccines') {
    base.name = row.name;
    base.date_given = row.date_given;
    base.next_due = row.next_due;
    base.notes = row.notes;
    base.manufacturer = row.manufacturer;
    base.batch_lot = row.batch_lot;
    base.dose_number = row.dose_number;
    base.provider = row.provider;
    base.location = row.location;
  } else if (table === 'food_logs') {
    base.entry_date = row.entry_date;
    base.raw_text = row.raw_text;
    base.parsed_items = jsonTextToValue(row.parsed_items); // TEXT -> JSONB value
    base.kcal = row.kcal;
    base.protein_g = row.protein_g;
    base.carb_g = row.carb_g;
    base.fat_g = row.fat_g;
    base.source = row.source;
    base.parse_status = row.parse_status;
  } else if (table === 'reality_checks') {
    base.entry_date = row.entry_date;
    base.tdee = row.tdee;
    base.rate_per_week_kg = row.rate_per_week_kg;
  } else if (table === 'calc_snapshots') {
    base.entry_date = row.entry_date;
    base.weight_kg = row.weight_kg;
    base.waist_cm = row.waist_cm;
    base.body_fat_pct = row.body_fat_pct;
    base.lbm = row.lbm;
    base.bmr = row.bmr;
    base.tdee = row.tdee;
  } else if (table === 'calc_targets') {
    base.entry_date = row.entry_date;
    base.target_weight_kg = row.target_weight_kg;
    base.target_body_fat_pct = row.target_body_fat_pct;
    base.target_date = row.target_date;
    base.start_date = row.start_date;
    base.start_weight_kg = row.start_weight_kg;
    base.start_body_fat_pct = row.start_body_fat_pct;
  } else if (table === 'reality_check_open') {
    base.start_date = row.start_date;
    base.start_weight_kg = row.start_weight_kg;
    if (row.stopped_at) base.stopped_at = row.stopped_at; // never send null: Stop wins
    base.created_at = row.created_at; // same duplicate tie-break on every device
  } else if (table === 'calc_inputs') {
    base.payload = jsonTextToValue(row.payload); // TEXT -> JSONB value
  } else if (table === 'account_profile') {
    base.payload = jsonTextToValue(row.payload); // TEXT -> JSONB value
  } else if (table === 'lab_prefs') {
    base.kind = row.kind;
    base.test_key = row.test_key || '';
    base.item_key = row.item_key;
    base.value = row.value;
    base.removed_at = row.removed_at ?? null;
  } else if (table === 'diary_entries') {
    base.logged_at = row.logged_at;
    { const g = row.glucose_value == null ? NaN : Number(row.glucose_value); base.glucose_value = Number.isFinite(g) ? g : null; }
    base.glucose_unit = base.glucose_value == null ? null : (row.glucose_unit === 'mmol/L' ? 'mmol/L' : 'mg/dL');
    base.meal = row.meal || null;
    base.note = row.note || null;
    base.removed_at = row.removed_at ?? null;
    if (row.created_at) base.created_at = row.created_at;
    // Measurements diary (OPTIONAL_COLUMNS): only what the person typed goes up, as typed.
    if (row.kind === 'pressure' || row.kind === 'other') base.kind = row.kind;
    for (const k of ['systolic', 'diastolic']) { const v = row[k] == null ? NaN : Number(row[k]); if (Number.isFinite(v)) base[k] = v; }
    if (row.other_name) base.other_name = row.other_name;
    if (row.other_value != null && String(row.other_value) !== '') base.other_value = String(row.other_value);
    // CLEARABLE_COLUMNS: NULL included.
    { const v = row.pulse == null ? NaN : Number(row.pulse); base.pulse = Number.isFinite(v) ? v : null; }
    base.other_unit = row.other_unit || null;
    base.protocol_ref = row.protocol_ref || null;
    // A deleted record carries no content: the keys are REMOVED (not set to NULL), so an old cloud without the
    // measurement columns accepts the tombstone and no health value travels (the server trigger blanks them too).
    if (row.removed_at) {
      for (const k of ['glucose_value', 'glucose_unit', 'meal', 'note', 'kind', 'systolic', 'diastolic', 'other_name', 'other_value', 'pulse', 'other_unit', 'protocol_ref']) delete base[k];
    }
  }

  return base;
}

module.exports = { OPTIONAL_COLUMNS, CLEARABLE_COLUMNS, toCloudPayload, CLOUD_FIELDS };
