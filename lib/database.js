/**
 * DoseTrace Local Database (SQLite)
 *
 * This is the app's source of truth. All reads/writes go here first.
 * The sync engine (sync.js) handles pushing changes to Supabase.
 *
 * Every mutable row has:
 *   - sync_status: 'synced' | 'pending' | 'deleted'
 *   - updated_at: ISO timestamp of last local modification
 *   - remote_id: UUID from Supabase (null until first sync)
 */

import * as SQLite from 'expo-sqlite';
import PE from './protocolEnd';
import { correctWeighIn, deleteWeighIn } from './weighInEdit';
import { TABLES } from './syncCore';
import { exportTableNames } from './exportTables';
import { createSchema, upgradeDoseLogsSourceKey, pruneDoseTapKeys, upgradeClientIds, upgradeDoseAmounts, upgradeBiomarkersQualifier, upgradeDoseObservation, upgradeCopperColumns, upgradeInsulinColumns, upgradeDiaryMeasurements } from './schema';
import { cleanContext, cleanNote } from './doseObservation';
import { stampForTaken, nextDoseHistory, sameMass, historyOf } from './doseStamp';
import { nextScheduleHistory, SCHEDULE_FIELDS } from './scheduleHistory';
import { recordCalcInputs } from './calcInputsSync';
import { historyCut } from './declared';
import { DEFAULT_PROTOCOL_COLOR } from './protocolColors';
import { localISO } from './localDate';
import * as Crypto from 'expo-crypto';
import DIARY from './insulinDiaryStore';
import { changeMarks } from './insulinMarks';

let _db = null;

export function getDB() {
  if (!_db) {
    _db = SQLite.openDatabaseSync('dosetrace.db');
    // The reminder refresh and notification-action tasks open their own connection (another JS runtime):
    // wait up to 5 s for a lock instead of failing at once with "database is locked" (Fold 2026-11-01).
    try { _db.execSync(`PRAGMA busy_timeout = 5000;`); } catch (e) { /* the open itself still works */ }
  }
  return _db;
}

// ── Schema setup ─────────────────────────────────────────────────
export function initDatabase() {
  const db = getDB();

  db.execSync(`PRAGMA journal_mode = WAL;`);
  db.execSync(`PRAGMA foreign_keys = ON;`);

  // Canonical tables + indexes (shared with the test harness via lib/schema.js).
  createSchema(db);

  // Migrations for pre-existing installs — no-ops on a fresh DB, which already
  // has these columns from createSchema.
  try { db.execSync(`ALTER TABLE protocols ADD COLUMN concentration_unit TEXT DEFAULT 'mg';`); } catch (e) { /* column already exists */ }
  try { db.execSync(`ALTER TABLE protocols ADD COLUMN diluent TEXT;`); } catch (e) { /* column already exists */ }
  try { db.execSync(`ALTER TABLE dose_logs ADD COLUMN injection_site TEXT;`); } catch (e) { /* column already exists */ }
  try { db.execSync(`ALTER TABLE protocols ADD COLUMN compound_id TEXT;`); } catch (e) { /* column already exists */ }
  try { db.execSync(`ALTER TABLE protocols ADD COLUMN vial_valid_days INTEGER;`); } catch (e) { /* column already exists */ }
  // Free-text per-protocol note (distinct from `notes`, which stores the oral form).
  try { db.execSync(`ALTER TABLE protocols ADD COLUMN note TEXT;`); } catch (e) { /* column already exists */ }
  // Per-vial blend composition — a journaling label of what's in the vial (e.g.
  // "50 GHK / 10 KPV / 10 TB / 10 BPC"). Free text; NEVER parsed and NEVER feeds
  // the serum curve (the curve stays a pure half-life model).
  let compositionAdded = false;
  try { db.execSync(`ALTER TABLE protocols ADD COLUMN composition TEXT;`); compositionAdded = true; } catch (e) { /* column already exists */ }
  if (compositionAdded) {
    // One-time, on the upgrade that adds the column: rewind the protocols pull
    // watermark (synced rows only — nothing pending is touched) so the next sync
    // re-pulls every protocol, including a composition another device already
    // saved. Each re-pulled row gets its cloud updated_at back.
    try { db.execSync(`UPDATE protocols SET updated_at = '1970-01-01T00:00:00.000Z' WHERE sync_status = 'synced';`); } catch (e) { /* best effort */ }
  }
  // Oral serving calculator + supply tracking.
  try { db.execSync(`ALTER TABLE protocols ADD COLUMN serving_strength REAL;`); } catch (e) { /* column already exists */ }
  try { db.execSync(`ALTER TABLE protocols ADD COLUMN serving_strength_unit TEXT;`); } catch (e) { /* column already exists */ }
  try { db.execSync(`ALTER TABLE protocols ADD COLUMN serving_units REAL;`); } catch (e) { /* column already exists */ }
  try { db.execSync(`ALTER TABLE protocols ADD COLUMN container_units REAL;`); } catch (e) { /* column already exists */ }
  try { db.execSync(`ALTER TABLE protocols ADD COLUMN units_taken REAL DEFAULT 0;`); } catch (e) { /* column already exists */ }
  try { db.execSync(`ALTER TABLE protocols ADD COLUMN divisible INTEGER;`); } catch (e) { /* column already exists */ }
  // Explicit vial expiry date (from the box) — used by ready-to-use vials.
  try { db.execSync(`ALTER TABLE vials ADD COLUMN expires_on TEXT;`); } catch (e) { /* column already exists */ }
  // Vaccine detail fields (remote table already has these columns).
  try { db.execSync(`ALTER TABLE vaccines ADD COLUMN manufacturer TEXT;`); } catch (e) { /* column already exists */ }
  try { db.execSync(`ALTER TABLE vaccines ADD COLUMN batch_lot TEXT;`); } catch (e) { /* column already exists */ }
  try { db.execSync(`ALTER TABLE vaccines ADD COLUMN dose_number INTEGER;`); } catch (e) { /* column already exists */ }
  try { db.execSync(`ALTER TABLE vaccines ADD COLUMN provider TEXT;`); } catch (e) { /* column already exists */ }
  try { db.execSync(`ALTER TABLE vaccines ADD COLUMN location TEXT;`); } catch (e) { /* column already exists */ }
  // A-83: an ended protocol keeps its history (lib/protocolEnd); NULL = not ended.
  try { db.execSync(`ALTER TABLE protocols ADD COLUMN ended_at TEXT;`); } catch (e) { /* column already exists */ }
  // A-30: "different dose before" → the curve draws nothing before this day (lib/serumModel).
  try { db.execSync(`ALTER TABLE protocols ADD COLUMN history_from TEXT;`); } catch (e) { /* column already exists */ }
  // R4: optional columns a push had to drop (the cloud lacked them), re-sent once accepted. Local only.
  try { db.execSync(`ALTER TABLE protocols ADD COLUMN optional_pending TEXT;`); } catch (e) { /* column already exists */ }
  // Delete forever = a tombstone (purged_at); a purged row is never shown (lib/protocolEnd).
  try { db.execSync(`ALTER TABLE protocols ADD COLUMN purged_at TEXT;`); } catch (e) { /* column already exists */ }
  // A Restore not yet pushed (local only): a revive keeps it restored (lib/syncCore reviveProtocol).
  try { db.execSync(`ALTER TABLE protocols ADD COLUMN restored_at TEXT;`); } catch (e) { /* column already exists */ }
  // DV-010 (DL-29): the calc_inputs keys changed here since the last sync (local only; NULL on a row
  // an older build left pending = its whole payload is sent, merged over the cloud's).
  try { db.execSync(`ALTER TABLE calc_inputs ADD COLUMN pending_patch TEXT;`); } catch (e) { /* column already exists */ }
  // Profile synced, offline edit (founder 2026-11-24 B): an Edit profile save user_metadata has not accepted
  // yet (lib/profileStore keepProfileEdit; local only) on a table made before the column.
  try { db.execSync(`ALTER TABLE account_profile ADD COLUMN pending_meta TEXT;`); } catch (e) { /* column already exists */ }
  // Gate B 2026-11-24: its bookkeeping (lib/profileStore pending_meta_info; local only).
  try { db.execSync(`ALTER TABLE account_profile ADD COLUMN pending_meta_info TEXT;`); } catch (e) { /* column already exists */ }
  // DV-184 re-verification C: the notification tap that wrote a dose row (local only) + its unique index.
  upgradeDoseLogsSourceKey(db);
  // A-143: the client id a first insert sends as the cloud id (local only, every synced table), so a
  // retry after a lost answer never inserts the row twice (lib/syncCore insertWithClientId).
  upgradeClientIds(db);
  upgradeDoseAmounts(db); // AD-95: before anything reads or writes a dose row
  upgradeCopperColumns(db); // Copper this cycle: protocols.copper_form / ghk_cu_mg on an older install
  upgradeInsulinColumns(db); // Insulin diary: protocols.is_insulin / insulin_kind, dose_logs.diary_entry_id
  upgradeDiaryMeasurements(db); // Measurements diary: the measurement columns of diary_entries on an older install
  upgradeBiomarkersQualifier(db); // A-203: a lab result's sign and words (qualifier, value_text)
  upgradeDoseObservation(db); // DO-1: a dose's mark and observation, the protocol's repeat
  // The tap ledger (dose_tap_keys, created by createSchema): last 14 days, at most 500 keys.
  try { pruneDoseTapKeys(db, Date.now()); } catch (e) { /* never blocks the start */ }
  // A-87: set when THIS device changes the status (end, delete, restore); only then does the push
  // send active / deleted_at / ended_at, so another phone's stale edit never undoes an end.
  PE.addStatusAtColumn(db);
  // A-121 / A-148: the planned end (ends_on, a local day) and the last "it continues" answer
  // (still_going_at), both synced. Added over an older version, the next protocols pull starts from
  // the beginning once (DL-117, lib/syncCore).
  PE.addPlannedEndColumns(db);
}

// ── PROTOCOLS ────────────────────────────────────────────────────

export function getActiveProtocols(userId) {
  return getDB().getAllSync(PE.SQL_ACTIVE, [userId]);
}

// A-83: protocols the user ended ("Yes, it's finished") — stopped, history kept.
export function getEndedProtocols(userId) {
  return getDB().getAllSync(PE.SQL_ENDED, [userId]);
}
// Active + ended: every protocol whose history counts (adherence, streak days, report, curve past).
export function getHistoryProtocols(userId) {
  return getDB().getAllSync(PE.SQL_HISTORY, [userId]);
}
export function endProtocol(id) { PE.endProtocol(getDB(), id); }
// The inactivity prompt's end: dated at the last Taken dose, app-written Missed rows after it go (A-86).
export function endProtocolAtLastDose(id) { return PE.endAtLastDose(getDB(), id); }
// A-121 / A-148 (lib/protocolEnd, the only writer of the planned end):
// "Continua" — the span of "Still going?" restarts at that moment, kept on the protocol (synced).
export function markProtocolStillGoing(id, atIso) { return PE.markStillGoing(getDB(), id, atIso); }
// Save / move (a 'YYYY-MM-DD' local day) or clear (null) the planned end. → false when refused.
export function setProtocolPlannedEnd(id, dayKey, opts) { return PE.setPlannedEnd(getDB(), id, dayKey, opts); }
// "Continuar" on "Ciclo concluído": the end date and a legacy total go, the span restarts.
export function continueProtocolCourse(id) { PE.continueCourse(getDB(), id); }
// The one End ("Encerrar"): Ended, vials off, dated by the course rules. → the end (ISO)
export function endProtocolNow(id) { return PE.endNow(getDB(), id); }
// Restart = a new run with the same settings, started today (lib/protocolEnd restartAsNew).
export function restartEndedProtocol(id, { sameContainer = false } = {}) {
  const d = new Date();
  return PE.restartAsNew(getDB(), id, { nowIso: d.toISOString(), todayKey: localISO(d), sameContainer });
}

export function getProtocolById(id) {
  const db = getDB();
  return db.getFirstSync(`SELECT * FROM protocols WHERE id = ?`, [id]);
}

// Recently deleted (lib/protocolEnd recentlyDeletedQuery: all of them while the purge is paused).
export function getDeletedProtocols(userId) {
  const q = PE.recentlyDeletedQuery();
  return getDB().getAllSync(q.sql, [userId, ...q.params]);
}

export function insertProtocol(data) {
  const db = getDB();
  const now = new Date().toISOString();
  const result = db.runSync(
    `INSERT INTO protocols (remote_id, user_id, name, compound_id, type, color, amount, unit, water, diluent, dose, dose_unit, syringe_size, concentration, concentration_unit, frequency, reminder_time, interval_days, doses_per_day, start_date, schedule_total, vial_valid_days, goal, notes, note, composition, serving_strength, serving_strength_unit, serving_units, container_units, units_taken, divisible, is_insulin, insulin_kind, insulin_no_reminder, active, created_at, updated_at, sync_status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 'pending')`,
    [
      data.remote_id || null, data.user_id, data.name, data.compound_id || null, data.type || 'recon',
      data.color || DEFAULT_PROTOCOL_COLOR, data.amount || null, data.unit || null,
      data.water || null, data.diluent || null, data.dose || null, data.dose_unit || null,
      data.syringe_size || null, data.concentration || null, data.concentration_unit || 'mg',
      data.frequency || null, data.reminder_time || null,
      data.interval_days || 1, data.doses_per_day || 1,
      data.start_date || null, data.schedule_total || null, data.vial_valid_days || null,
      data.goal || null, data.notes || null, data.note || null, data.composition || null,
      data.serving_strength ?? null, data.serving_strength_unit || null, data.serving_units ?? null,
      data.container_units ?? null, data.units_taken ?? 0,
      data.divisible == null ? null : (data.divisible ? 1 : 0),
      // Insulin diary (plan section 2): 1 or NULL, and the kind only on an insulin.
      data.is_insulin ? 1 : null, data.is_insulin ? (data.insulin_kind || 'other') : null, data.is_insulin && data.insulin_no_reminder ? 1 : null,
      data.created_at || now, now,
    ]
  );
  return result.lastInsertRowId;
}

export function updateProtocol(id, data) {
  const db = getDB();
  const now = new Date().toISOString();
  // Strip internal fields — these are managed by the database layer, not callers
  const safe = Object.fromEntries(
    Object.entries(data).filter(([k]) => !['id', 'sync_status', 'updated_at', 'remote_id'].includes(k))
  );
  if (Object.keys(safe).length === 0) return;
  // A-87: a status written here is this device's status change (sent on the next push).
  if (['active', 'deleted_at', 'ended_at'].some((k) => k in safe)) safe.status_at = now;
  // AD-95 B: a dose (or dose unit) change is remembered with the moment it takes effect, so the doses
  // marked before it keep their dose (lib/doseStamp nextDoseHistory). Every caller that edits the dose
  // passes through here. Founder 2026-10-27, option A ("Desde quando você usa…?"): __doseFix =
  // { mode: 'now' } (nothing marked changes), { mode: 'start' } (every dose at the old value and the
  // estimated past take the new one) or { mode: 'from', from: ISO } (the doses at the old value from that
  // dose on). Without an answer: a typo nothing used is replaced; anything else counts from now (never a
  // rewrite the person did not choose). A unit-only change with the same mass changes no history.
  let fx = safe.__doseFix;
  delete safe.__doseFix;
  if (fx === true) fx = { mode: 'start' };
  if (fx === false) fx = { mode: 'now' };
  let fixRows = null;
  if (('dose' in safe || 'dose_unit' in safe) && !('dose_history' in safe)) {
    try {
      const prev = db.getFirstSync('SELECT id, dose, dose_unit, dose_history, start_date, created_at, history_from FROM protocols WHERE id = ?', [id]);
      if (prev) {
        const nextDose = 'dose' in safe ? safe.dose : prev.dose;
        const nextUnit = 'dose_unit' in safe ? safe.dose_unit : prev.dose_unit;
        if (!sameMass(prev.dose, prev.dose_unit, nextDose, nextUnit)) {
          const ctx = doseCtx(db, id, prev);
          const mode = (fx && fx.mode) || (ctx.rows.length === 0 && !ctx.estimated ? 'start' : 'now');
          const at = mode === 'from' && fx.from ? isoOf(fx.from) : now;
          const h = nextDoseHistory(prev, nextDose, nextUnit, at, mode);
          if (h) safe.dose_history = h;
          else if (mode === 'start' && prev.dose_history) safe.dose_history = null;
          if (mode !== 'now') {
            const st = stampForTaken({ dose: nextDose, dose_unit: nextUnit }, Date.now());
            const fromMs = mode === 'from' ? Date.parse(at) : -Infinity;
            const ids = ctx.rows.filter((r) => r.atOld && Date.parse(r.logged_at) >= fromMs).map((r) => r.id);
            if (st && ids.length) fixRows = { ids, st };
          }
        }
      }
    } catch { /* the edit itself still saves */ }
  }
  // DV-247 (AD-95): a schedule change (interval, doses per day, dose times) is kept with the moment it
  // took effect, so the past days keep the schedule they had (lib/scheduleHistory).
  if (SCHEDULE_FIELDS.some((f) => f in safe) && !('schedule_history' in safe)) {
    try {
      const prev = db.getFirstSync('SELECT interval_days, doses_per_day, reminder_time, schedule_history FROM protocols WHERE id = ?', [id]);
      const sh = nextScheduleHistory(prev, safe, now);
      if (sh) safe.schedule_history = sh;
    } catch { /* the edit itself still saves */ }
  }
  // Insulin / copper fields written here are marked "changed here" so the push carries them (lib/insulinMarks).
  // If the marks cannot be read (a database without the columns), none are written, so the UPDATE never names a missing column.
  try { const prev = db.getFirstSync('SELECT insulin_changed, copper_changed FROM protocols WHERE id = ?', [id]); Object.assign(safe, changeMarks(safe, now, prev)); } catch { /* old schema: no marks */ }
  const fields = Object.keys(safe).map(k => `${k} = ?`).join(', ');
  const values = Object.values(safe);
  // One step (council 2026-10-27): the protocol and its corrected doses are written together or not at all.
  db.execSync('SAVEPOINT dose_edit');
  try {
    db.runSync(
      `UPDATE protocols SET ${fields}, updated_at = ?, sync_status = 'pending' WHERE id = ?`,
      [...values, now, id]
    );
    if (fixRows) for (const rid of fixRows.ids) {
      db.runSync(`UPDATE dose_logs SET dose_amount = ?, dose_unit = ?, updated_at = ?, sync_status = 'pending' WHERE id = ? AND sync_status != 'deleted'`, [fixRows.st.dose_amount, fixRows.st.dose_unit, now, rid]);
    }
    db.execSync('RELEASE dose_edit');
  } catch (e) {
    try { db.execSync('ROLLBACK TO dose_edit'); db.execSync('RELEASE dose_edit'); } catch { /* ignore */ }
    throw e;
  }
  // The rows corrected (DL-15 counts those of the active vial): [{ id, logged_at }].
  return { fixed: fixRows && fixRows.ids.length ? db.getAllSync(`SELECT id, logged_at FROM dose_logs WHERE id IN (${fixRows.ids.map(() => '?').join(',')})`, fixRows.ids) : [] };
}

// Founder 2026-10-27, option A: the Taken doses since the protocol's current dose began (newest first) —
// atOld: marked at that very value and not corrected by hand (only those can change); estimated: the
// protocol has an estimated past (a start date before the day it was added, no dose history yet).
// Dates are compared as times, never as text (two stored formats exist).
// A stored time as ISO ("YYYY-MM-DD HH:MM:SS" is SQLite's UTC form) — the dose history keeps one format.
function isoOf(v) {
  const s = String(v || '');
  const ms = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(s) ? Date.parse(s.replace(' ', 'T') + 'Z') : Date.parse(s);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : s;
}

function doseCtx(db, id, prev) {
  const h = historyOf(prev);
  const since = h.length ? h[h.length - 1].from : null;
  const sinceMs = since ? Date.parse(since) : -Infinity;
  const all = db.getAllSync(`SELECT id, logged_at, slot_at, dose_amount, dose_unit, dose_edited FROM dose_logs WHERE protocol_id = ? AND outcome = 'Taken' AND sync_status != 'deleted'`, [id]) || [];
  // A corrected time keeps the dose period of its slot (slot_at, review 2026-10-27 #6).
  const rows = all.filter((r) => { const tm = Date.parse(r.slot_at || r.logged_at); return Number.isFinite(tm) ? tm >= sinceMs : true; })
    .sort((a, b) => Date.parse(b.logged_at) - Date.parse(a.logged_at))
    .map((r) => ({ id: r.id, logged_at: r.logged_at, dose_amount: r.dose_amount, dose_unit: r.dose_unit,
      atOld: !r.dose_edited && (r.dose_amount == null || sameMass(r.dose_amount, r.dose_unit, prev.dose, prev.dose_unit)) }));
  let estimated = false;
  if (!h.length && !historyCut(prev) && prev.start_date && prev.created_at) {
    const c = new Date(prev.created_at); c.setHours(0, 0, 0, 0);
    const st = new Date(String(prev.start_date).slice(0, 10) + 'T00:00:00');
    estimated = Number.isFinite(st.getTime()) && st.getTime() < c.getTime();
  }
  return { rows, atOld: rows.filter((r) => r.atOld).length, estimated, since };
}

// The Save question: the context of a protocol's current dose (above).
export function doseEditContext(id) {
  const db = getDB();
  const prev = db.getFirstSync('SELECT id, dose, dose_unit, dose_history, start_date, created_at, history_from FROM protocols WHERE id = ?', [id]);
  return prev ? doseCtx(db, id, prev) : { rows: [], atOld: 0, estimated: false, since: null };
}

// Kept for older callers: how many doses are marked at the protocol's current dose.
export function countTakenAtCurrentDose(id) {
  const db = getDB();
  const prev = db.getFirstSync('SELECT id, dose, dose_unit, dose_history, start_date, created_at, history_from FROM protocols WHERE id = ?', [id]);
  return prev ? doseCtx(db, id, prev).atOld : 0;
}

// Soft delete (lib/protocolEnd softDeleteRow): an Ended row keeps its end so Restore keeps it ended.
export function softDeleteProtocol(id) {
  PE.softDeleteRow(getDB(), id);
}

// Restore from Recently deleted (lib/protocolEnd restoreDeleted): an ended one goes back to Ended.
// → 'ended' | 'active' | null
export function restoreProtocol(id, opts) {
  return PE.restoreDeleted(getDB(), id, undefined, opts);
}

// User-initiated "delete for good" from the Recently Deleted list. Same
// mechanism as the 7-day auto-purge (hardDeleteOldProtocols): flag the
// protocol + its vials sync_status='deleted' so every query hides them and the
// sync engine pushes the deletion to the cloud, then purges the local rows.
// Delete forever: the protocol, its dose logs and its vials, everywhere (lib/protocolEnd purgeProtocol).
export function permanentlyDeleteProtocol(id) {
  PE.purgeProtocol(getDB(), id);
}

// The 7-day purge of DELETED protocols only — an ended one is never purged (A-83).
export function hardDeleteOldProtocols(userId) {
  PE.purgeOldDeleted(getDB(), userId);
}

// ── VIALS ────────────────────────────────────────────────────────

export function getActiveVials(userId) {
  const db = getDB();
  return db.getAllSync(
    `SELECT * FROM vials WHERE user_id = ? AND active = 1 AND sync_status != 'deleted' ORDER BY created_at DESC`,
    [userId]
  );
}

// One vial by id, active or not (S-20: an undo reads the vial as it is NOW).
export function getVialById(id) {
  const db = getDB();
  return db.getFirstSync(`SELECT * FROM vials WHERE id = ? AND sync_status != 'deleted'`, [id]) || null;
}

export function insertVial(data) {
  const db = getDB();
  const now = new Date().toISOString();
  const result = db.runSync(
    `INSERT INTO vials (remote_id, user_id, protocol_id, protocol_remote_id, mixed_on, water_ml, total_doses, doses_taken, expires_on, active, created_at, updated_at, sync_status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 'pending')`,
    [
      data.remote_id || null, data.user_id, data.protocol_id,
      data.protocol_remote_id || null, data.mixed_on || null,
      data.water_ml || null, data.total_doses || 0, data.doses_taken || 0,
      data.expires_on || null,
      data.created_at || now, now,
    ]
  );
  return result.lastInsertRowId;
}

export function updateVial(id, data) {
  const db = getDB();
  const now = new Date().toISOString();
  // Strip internal fields — these are managed by the database layer, not callers
  const safe = Object.fromEntries(
    Object.entries(data).filter(([k]) => !['id', 'sync_status', 'updated_at', 'remote_id'].includes(k))
  );
  if (Object.keys(safe).length === 0) return;
  const fields = Object.keys(safe).map(k => `${k} = ?`).join(', ');
  const values = Object.values(safe);
  db.runSync(
    `UPDATE vials SET ${fields}, updated_at = ?, sync_status = 'pending' WHERE id = ?`,
    [...values, now, id]
  );
}

export function deactivateVialsByProtocol(protocolId) {
  const db = getDB();
  const now = new Date().toISOString();
  db.runSync(
    `UPDATE vials SET active = 0, updated_at = ?, sync_status = 'pending' WHERE protocol_id = ? AND active = 1`,
    [now, protocolId]
  );
}

export function getNewestVialForProtocol(protocolId) {
  const db = getDB();
  return db.getFirstSync(
    `SELECT * FROM vials WHERE protocol_id = ? AND sync_status != 'deleted' ORDER BY created_at DESC LIMIT 1`, // DV-022: never a deleted vial
    [protocolId]
  );
}

// Every vial of one protocol, open or finished (the Dose log's delete finds the vial a dose
// used: lib/deleteDose.js vialForDose).
export function getVialsForProtocol(protocolId) {
  const db = getDB();
  return db.getAllSync(
    `SELECT * FROM vials WHERE protocol_id = ? AND sync_status != 'deleted' ORDER BY created_at ASC`,
    [protocolId]
  );
}

// ── DOSE LOGS ────────────────────────────────────────────────────

// A-159: logged_at is stored in more than one text form ("…T08:00:00.000Z" from this phone,
// "…T08:00:00+00:00" / "…T08:00:00.123+00:00" from a pull, "2026-10-20 08:00:00" from the column
// default and the oldest rows), so datetime() stays the exact test. In front of it an indexable
// text bound lets idx_dose_logs_date (logged_at, protocol_id) do the work: every form of a time at
// or after X starts with a day no earlier than the UTC day before X (an offset never moves a time
// by a whole day), and every form of a time before Y with a day before the UTC day two after Y.
// The bounds only ever let more rows through; datetime() keeps exactly the rows it kept before.
// (Written out in each query: the tests run each function on its own, __tests__/a159LogsSinceIndex.)

// Today = [start of today, start of tomorrow), local day. A-145: rows dated tomorrow (logged
// while the phone clock was ahead) are tomorrow's, never today's done doses. Both ends are built
// from the date parts (as lib/markTaken markTakenDay): on a day whose midnight does not exist
// (America/Santiago's clock change) copying "start of today" (01:00) ended the day at 01:00.
export function getTodayLogs(userId, nowMs = Date.now()) {
  const now = new Date(nowMs);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const db = getDB();
  return db.getAllSync(
    `SELECT * FROM dose_logs WHERE user_id = ? AND logged_at >= date(?, '-1 day') AND datetime(logged_at) >= datetime(?) AND logged_at < date(?, '+2 days') AND datetime(logged_at) < datetime(?) AND sync_status != 'deleted' ORDER BY logged_at DESC`,
    [userId, today.toISOString(), today.toISOString(), tomorrow.toISOString(), tomorrow.toISOString()]
  );
}

export function getLogsSince(userId, sinceDate) {
  const db = getDB();
  // A dose whose time was corrected far back is still read by its slot (slot_at) — spec audit 2026-10-27
  // (DC-3). A second small read (only rows with a slot), so the main one keeps its index (A-159).
  let moved = [];
  try { moved = db.getAllSync(`SELECT * FROM dose_logs WHERE user_id = ? AND slot_at IS NOT NULL AND datetime(slot_at) >= datetime(?) AND datetime(logged_at) < datetime(?) AND sync_status != 'deleted'`, [userId, sinceDate, sinceDate]) || []; } catch { moved = []; }
  const rows = db.getAllSync(
    `SELECT * FROM dose_logs WHERE user_id = ? AND logged_at >= date(?, '-1 day') AND datetime(logged_at) >= datetime(?) AND sync_status != 'deleted' ORDER BY logged_at DESC`,
    [userId, sinceDate, sinceDate]
  );
  return moved.length ? [...rows, ...moved] : rows; // the moved ones are older than every row above
}

// The streak readers' rows (lib/doseStreak reportStreaks): Taken, plus DV-243's "no dose" answers
// (slots that were never owed, so they never break a streak).
export function getTakenLogsSince(userId, sinceDate) {
  const db = getDB();
  return db.getAllSync(
    `SELECT protocol_id, logged_at, slot_at, outcome FROM dose_logs WHERE user_id = ? AND outcome IN ('Taken', 'NoDose') AND logged_at >= date(?, '-1 day') AND datetime(logged_at) >= datetime(?) AND sync_status != 'deleted'`,
    [userId, sinceDate, sinceDate]
  );
}

// Copper this cycle (docs/specs/ghk-cu-copper.md): the Taken rows of ONE protocol row (a run), with the amount
// each was taken at; lib/copperCycle decides which of them are in the cycle. [] when the read fails.
export function getProtocolTakenLogs(protocolId) {
  if (protocolId == null) return [];
  try {
    return getDB().getAllSync(
      `SELECT id, protocol_id, outcome, logged_at, slot_at, dose_amount, dose_unit, sync_status FROM dose_logs WHERE protocol_id = ? AND outcome = 'Taken' AND sync_status != 'deleted'`,
      [protocolId]
    ) || [];
  } catch { return []; }
}

// The Dose log: rows of active AND ended protocols (A-83: ending never hides a dose).
export function getAllLogs(userId) {
  return getDB().getAllSync(PE.SQL_ALL_LOGS, [userId]);
}

// AD-95 B: the dose a row becoming Taken at loggedAt was taken at — the protocol's dose in force then
// (lib/doseStamp). Every Taken write passes through insertDoseLog / updateDoseLog, so every path (Today,
// a notification, the Dose log, a recovered Missed / Skipped dose) is stamped here.
function takenStamp(db, protocolId, loggedAt) {
  if (protocolId == null) return null;
  try {
    const p = db.getFirstSync('SELECT dose, dose_unit, dose_history FROM protocols WHERE id = ?', [protocolId]);
    return p ? stampForTaken(p, Date.parse(loggedAt)) : null;
  } catch { return null; }
}

export function insertDoseLog(data) {
  const db = getDB();
  const now = new Date().toISOString();
  const outcome = data.outcome || 'Taken';
  const loggedAt = data.logged_at || now;
  const stamp = outcome === 'Taken' && data.dose_amount == null ? takenStamp(db, data.protocol_id, loggedAt) : null;
  // UP-36 (founder 2026-11-04): who wrote the outcome — the person unless the caller says it is the app (the
  // Missed scan passes outcome_by_person: false).
  const byPerson = data.outcome_by_person == null ? 1 : (data.outcome_by_person ? 1 : 0);
  const result = db.runSync(
    `INSERT INTO dose_logs (remote_id, user_id, protocol_id, protocol_remote_id, outcome, injection_site, logged_at, updated_at, sync_status, source_key, dose_amount, dose_unit, slot_at, outcome_by_person, dose_context, dose_note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.remote_id || null, data.user_id, data.protocol_id,
      data.protocol_remote_id || null, outcome,
      data.injection_site || null,
      loggedAt, now,
      data.source_key || null,
      stamp ? stamp.dose_amount : (data.dose_amount ?? null), stamp ? stamp.dose_unit : (data.dose_unit ?? null),
      data.slot_at || null, byPerson,
      // DO-13 / DO-21: a mark and an observation only on a completed dose (the repeat's copy, lib/doseActions).
      outcome === 'Taken' ? cleanContext(data.dose_context) : null, outcome === 'Taken' ? cleanNote(data.dose_note) : null,
    ]
  );
  return result.lastInsertRowId;
}

// Review 2026-11-04 #2: a cheap fingerprint of what the unrecorded-period queue reads (lib/doseActions
// unrecordedQueue) — every dose row write moves updated_at or the count, every protocol edit its updated_at.
export function unrecordedDataKey(userId) {
  const db = getDB();
  const d = db.getFirstSync('SELECT COUNT(*) AS n, MAX(updated_at) AS u FROM dose_logs WHERE user_id = ?', [userId]) || {};
  const p = db.getFirstSync('SELECT COUNT(*) AS n, MAX(updated_at) AS u FROM protocols WHERE user_id = ?', [userId]) || {};
  return `${d.n}|${d.u}|${p.n}|${p.u}`;
}

// DV-184 re-verification C: the row a notification tap wrote, deleted ones included (an Undo of
// that dose is never re-logged by a replay of the tap).
// Also the tap ledger (dose_tap_keys): the row may be gone (an Undo pushed hard-deletes it).
export function doseLogBySourceKey(key) {
  if (!key) return null;
  const db = getDB();
  return db.getFirstSync('SELECT id, sync_status FROM dose_logs WHERE source_key = ? LIMIT 1', [key])
    || db.getFirstSync('SELECT key AS id, \'ledger\' AS sync_status FROM dose_tap_keys WHERE key = ? LIMIT 1', [key]);
}

// One dose row as it is now, for a window kept open across a fold: gone or deleted -> null (lib/keptRestore).
export function getDoseLogForRestore(id) {
  if (id == null) return null;
  try {
    // user_id comes back so lib/keptRestore can tell the kept row from another account's row with the same id.
    return getDB().getFirstSync("SELECT id, user_id, outcome, logged_at, dose_amount, dose_unit, sync_status FROM dose_logs WHERE id = ? AND sync_status != 'deleted' LIMIT 1", [id]) || null;
  } catch { return null; }
}

// What an Undo needs to know of one dose row, deleted ones included (the widget's Desfazer decides by it).
export function getDoseLogState(id) {
  if (id == null) return null;
  return getDB().getFirstSync('SELECT id, outcome, sync_status, source_key FROM dose_logs WHERE id = ? LIMIT 1', [id]) || null;
}

// The tap ledger: called inside the dose write's transaction (lib/doseActions recordDoseTaken).
export function recordDoseTapKey(key) {
  if (!key) return;
  getDB().runSync('INSERT OR IGNORE INTO dose_tap_keys (key, at) VALUES (?, ?)', [key, new Date().toISOString()]);
}

// Runs fn inside BEGIN IMMEDIATE (its read and write see no other writer in between); rolled
// back if it throws.
export function withImmediateTransaction(fn) {
  const db = getDB();
  db.execSync('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.execSync('COMMIT');
    return out;
  } catch (e) {
    try { db.execSync('ROLLBACK'); } catch { /* ignore */ }
    throw e;
  }
}

export function updateDoseLog(id, data) {
  const db = getDB();
  const now = new Date().toISOString();
  // Strip internal fields — these are managed by the database layer, not callers
  const safe = Object.fromEntries(
    Object.entries(data).filter(([k]) => !['id', 'sync_status', 'updated_at', 'remote_id'].includes(k))
  );
  if (Object.keys(safe).length === 0) return;
  // UP-36 (founder 2026-11-04): an outcome written here is the person's (the Dose log editor, Today, a
  // notification, the unrecorded-period answers); an undo passes the previous value back explicitly.
  // (An undo of a row from before this version passes null: it stays "unknown", counted as the app's.)
  const ob = (v) => (v == null ? null : (v ? 1 : 0));
  if ('outcome_by_person' in safe) safe.outcome_by_person = ob(safe.outcome_by_person);
  else if ('outcome' in safe) safe.outcome_by_person = 1;
  // Founder 2026-10-27: an amount the person sets (Alterar dose) is hers — never rewritten by a protocol
  // correction; a row leaving Taken loses it with its dose.
  if ('dose_amount' in safe && safe.dose_amount != null) safe.dose_edited = 1;
  // AD-95 review 7: a row leaving Taken (an Undo, Skipped, Missed) drops its dose; taken again later it
  // gets the dose in force at its time.
  if (safe.outcome && safe.outcome !== 'Taken' && !('dose_amount' in safe)) { safe.dose_amount = null; safe.dose_unit = null; safe.dose_edited = 0; }
  // DO-13 (founder 2026-11-24): only a completed dose carries a mark or an observation — a row leaving Taken
  // (an Undo of a completed Missed / Skipped dose, any outcome change) loses them in the same write.
  if (safe.outcome && safe.outcome !== 'Taken') { safe.dose_context = null; safe.dose_note = null; }
  if ('dose_context' in safe) safe.dose_context = cleanContext(safe.dose_context);
  if ('dose_note' in safe) safe.dose_note = cleanNote(safe.dose_note);
  // AD-95 B: a row becoming Taken without a dose yet (a Missed / Skipped dose recovered, a flip) gets the
  // dose in force at its time; a row that already has one keeps it (the amount the person gave).
  if (safe.outcome === 'Taken' && safe.dose_amount == null) {
    try {
      const cur = db.getFirstSync('SELECT protocol_id, logged_at, dose_amount FROM dose_logs WHERE id = ?', [id]);
      if (cur && cur.dose_amount == null) {
        const st = takenStamp(db, cur.protocol_id, safe.logged_at || cur.logged_at);
        if (st) { safe.dose_amount = st.dose_amount; safe.dose_unit = st.dose_unit; }
      }
    } catch { /* the outcome still saves */ }
  }
  const fields = Object.keys(safe).map(k => `${k} = ?`).join(', ');
  const values = Object.values(safe);
  db.runSync(
    // Never touch a deleted log: a late edit (e.g. a site picked after Undo)
    // would flip it back to 'pending' and resurrect the dose on sync.
    `UPDATE dose_logs SET ${fields}, updated_at = ?, sync_status = 'pending' WHERE id = ? AND sync_status != 'deleted'`,
    [...values, now, id]
  );
}

// DO-7 / DO-9 / DO-13: the dose sheet's write of the mark and / or the observation — only on a row that is
// still a completed dose (an Undo or another page may have changed it while the sheet was open) and never on
// a deleted one. → true when it was written.
export function setDoseObservation(id, fields) {
  const db = getDB();
  const set = {};
  if (fields && 'dose_context' in fields) set.dose_context = cleanContext(fields.dose_context);
  if (fields && 'dose_note' in fields) set.dose_note = cleanNote(fields.dose_note);
  const keys = Object.keys(set);
  if (!keys.length) return false;
  const r = db.runSync(
    `UPDATE dose_logs SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ?, sync_status = 'pending' WHERE id = ? AND outcome = 'Taken' AND sync_status != 'deleted'`,
    [...keys.map((k) => set[k]), new Date().toISOString(), id],
  );
  return !!(r && r.changes);
}

export function deleteDoseLog(id) {
  const db = getDB();
  const now = new Date().toISOString();
  db.runSync(
    `UPDATE dose_logs SET sync_status = 'deleted', updated_at = ? WHERE id = ?`,
    [now, id]
  );
}

// ── INSULIN DIARY (docs/specs/diario-insulina.md; lib/insulinDiaryStore) ─────────────────────────
// The diary's writes and reads, on this phone's database. newId: the UUID maker of the app (expo-crypto).

export function recordInsulinDose(userId, plan) {
  return DIARY.recordInsulinDose(getDB(), { userId, plan, newId: () => Crypto.randomUUID() });
}
export function recordGlucoseReading(userId, plan) {
  return DIARY.recordGlucose(getDB(), { userId, plan, newId: () => Crypto.randomUUID() });
}
// Measurements diary: "+ Medição" (a glucose, a blood pressure or another measure) and the edit of one.
export function recordMeasurement(userId, plan, protocolId = null) {
  return DIARY.recordMeasurement(getDB(), { userId, plan, protocolId, newId: () => Crypto.randomUUID() });
}
export function editMeasurement(row, plan, { atMs, protocolId } = {}) {
  return DIARY.editMeasurementRow(getDB(), { row, plan, atMs, protocolId, newId: () => Crypto.randomUUID() });
}
export function readInsulinDiary(userId) {
  return DIARY.readDiary(getDB(), userId);
}
export function deleteInsulinDiaryRow(plan) {
  return DIARY.deleteDiaryRow(getDB(), { plan });
}
export function editInsulinDiaryRow(userId, row, edits) {
  return DIARY.editDiaryRow(getDB(), { userId, row, edits, newId: () => Crypto.randomUUID() });
}

// ── BIOMARKERS ───────────────────────────────────────────────────

export function getBiomarkers(userId) {
  const db = getDB();
  return db.getAllSync(
    `SELECT * FROM biomarkers WHERE user_id = ? AND sync_status != 'deleted' ORDER BY report_date DESC, marker ASC`,
    [userId]
  );
}

export function insertBiomarkers(rows) {
  const db = getDB();
  const now = new Date().toISOString();
  for (const r of rows) {
    // A-203: a signed result keeps its sign (qualifier); a result in words has value NULL + value_text.
    db.runSync(
      `INSERT INTO biomarkers (remote_id, user_id, report_date, marker, value, qualifier, value_text, unit, created_at, updated_at, sync_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
      [r.remote_id || null, r.user_id, r.report_date, r.marker, r.value ?? null, r.qualifier || null, r.value_text || null, r.unit || null, r.created_at || now, now]
    );
  }
}

// Let the user correct an extracted value: marker name, value (A-203: its sign or words), unit, or date.
export function updateBiomarker(id, data) {
  const db = getDB();
  const now = new Date().toISOString();
  const safe = Object.fromEntries(
    Object.entries(data).filter(([k]) => !['id', 'sync_status', 'updated_at', 'remote_id'].includes(k))
  );
  if (Object.keys(safe).length === 0) return;
  const fields = Object.keys(safe).map(k => `${k} = ?`).join(', ');
  const values = Object.values(safe);
  db.runSync(
    `UPDATE biomarkers SET ${fields}, updated_at = ?, sync_status = 'pending' WHERE id = ?`,
    [...values, now, id]
  );
}

// Soft delete: flag 'deleted' so queries hide it and the sync engine removes
// the cloud copy, then purges the local row.
export function deleteBiomarker(id) {
  const db = getDB();
  const now = new Date().toISOString();
  db.runSync(`UPDATE biomarkers SET sync_status = 'deleted', updated_at = ? WHERE id = ?`, [now, id]);
}

// Delete a whole uploaded blood-test report (a mistaken or duplicate upload) so
// the user can re-upload. One upload = every row sharing the same report_date AND
// created_at (created_at is stamped once per insertBiomarkers batch and never
// changed by edits/sync), so scoping by (report_date, created_at) removes exactly
// that one upload instance and leaves any other report from the same date intact.
// Keyed at the DB level (not the on-screen rows) so an active marker search filter
// can't leave part of the report behind. Soft delete → sync removes the cloud copy.
export function deleteBiomarkerReport(userId, reportDate, createdAt) {
  const db = getDB();
  const now = new Date().toISOString();
  db.runSync(
    `UPDATE biomarkers SET sync_status = 'deleted', updated_at = ?
     WHERE user_id = ? AND report_date = ? AND created_at = ? AND sync_status != 'deleted'`,
    [now, userId, reportDate, createdAt]
  );
}

// AD-100 "Change this test's date": every live value of ONE uploaded test (its card's upload
// stamps, lib/labReports) moves to `toDate` in place — the same rows, marked pending, so the sync
// sends them as edits (never a copy, never a lost value). One transaction: all or none. Scoped like
// deleteBiomarkerReport, so another test on the same day is untouched. Returns the rows moved.
export function moveBiomarkerReport(userId, fromDate, createdAts, toDate) {
  const list = Array.isArray(createdAts) ? createdAts : [];
  if (!userId || !toDate || !list.length || fromDate === toDate) return 0;
  const db = getDB();
  const now = new Date().toISOString();
  db.execSync('BEGIN IMMEDIATE');
  try {
    let moved = 0;
    for (const c of list) {
      const stamp = c ? 'created_at = ?' : "(created_at IS NULL OR created_at = '')";
      const r = db.runSync(
        `UPDATE biomarkers SET report_date = ?, updated_at = ?, sync_status = 'pending'
         WHERE user_id = ? AND report_date = ? AND ${stamp} AND sync_status != 'deleted'`,
        c ? [toDate, now, userId, fromDate, c] : [toDate, now, userId, fromDate]
      );
      moved += (r && r.changes) || 0;
    }
    db.execSync('COMMIT');
    return moved;
  } catch (e) {
    try { db.execSync('ROLLBACK'); } catch { /* ignore */ }
    throw e;
  }
}

// A-202 "+ Adicionar valor": a value the scan missed, added to ONE uploaded test (its card,
// lib/labReports) with the card's own stamp (createdAt), so it joins that test's first batch here and,
// as the stamp goes up on the insert (DV-001), in the cloud and on any phone that imports it. The test's
// other rows are not touched. → the new row's local id, or null when the card has no usable stamp.
export function addBiomarkerToReport(userId, card, row) {
  if (!userId || !card || !card.date || !card.createdAt) return null;
  const db = getDB();
  const now = new Date().toISOString();
  const r = db.runSync(
    `INSERT INTO biomarkers (remote_id, user_id, report_date, marker, value, qualifier, value_text, unit, created_at, updated_at, sync_status)
     VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
    [userId, card.date, row.marker, row.value ?? null, row.qualifier || null, row.value_text || null, row.unit || null, card.createdAt, now]
  );
  return r ? r.lastInsertRowId : null;
}

// ── FOOD LOGS (AI nutrition logger, build 52) ────────────────────
// One row per logging action, grouped by entry_date. Offline-first: the row is
// inserted immediately (parse_status 'pending'); the AI parse fills numbers +
// parsed_items and flips parse_status 'done' via updateFoodLog. parsed_items is
// JSON TEXT locally (the sync mapper converts to/from JSONB). The app never
// stores model prose here — only structured items the user can see and correct.

export function getFoodLogsByDate(userId, entryDate) {
  const db = getDB();
  return db.getAllSync(
    `SELECT * FROM food_logs WHERE user_id = ? AND entry_date = ? AND sync_status != 'deleted' ORDER BY created_at ASC`,
    [userId, entryDate]
  );
}

// The distinct local days the logger was used (the local day each entry was typed; marker rows never count),
// ascending — the first 3 are the free days (FL-41).
export function getFoodLogTypedDays(userId) {
  const db = getDB();
  const rows = db.getAllSync(
    `SELECT DISTINCT COALESCE(date(created_at, 'localtime'), entry_date) AS d FROM food_logs WHERE user_id = ? AND sync_status != 'deleted' AND entry_date IS NOT NULL AND COALESCE(source, 'ai') NOT IN ('not_recorded', 'day_closed', 'free_start') ORDER BY d ASC`,
    [userId]
  ) || [];
  return rows.map((r) => r.d).filter(Boolean);
}

// Entries on/after a date — for the rolling 7-day average that feeds the reality-check.
export function getFoodLogsSince(userId, sinceDate) {
  const db = getDB();
  return db.getAllSync(
    `SELECT * FROM food_logs WHERE user_id = ? AND entry_date >= ? AND sync_status != 'deleted' ORDER BY entry_date ASC, created_at ASC`,
    [userId, sinceDate]
  );
}

// Insert an entry and return its local id so the caller can enrich it after the
// AI parse. `parsed_items` should be a JSON string (or null when not yet parsed).
export function insertFoodLog(data) {
  const db = getDB();
  const now = new Date().toISOString();
  const r = db.runSync(
    `INSERT INTO food_logs (user_id, entry_date, raw_text, parsed_items, kcal, protein_g, carb_g, fat_g, source, parse_status, created_at, updated_at, sync_status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
    [data.user_id, data.entry_date, data.raw_text || null, data.parsed_items || null,
     data.kcal ?? null, data.protein_g ?? null, data.carb_g ?? null, data.fat_g ?? null,
     data.source || 'ai', data.parse_status || 'pending', now, now]
  );
  return r.lastInsertRowId;
}

// Enrich/correct an entry (post-parse numbers, or a user portion fix). Marks it
// pending so the change re-syncs.
export function updateFoodLog(id, data) {
  const db = getDB();
  const now = new Date().toISOString();
  const safe = Object.fromEntries(
    Object.entries(data).filter(([k]) => !['id', 'sync_status', 'updated_at', 'remote_id', 'user_id'].includes(k))
  );
  if (Object.keys(safe).length === 0) return;
  const fields = Object.keys(safe).map(k => `${k} = ?`).join(', ');
  const values = Object.values(safe);
  // Never touch a deleted row: a parse finishing after the user removed the entry
  // would flip it back to 'pending' and bring it back. Returns rows changed.
  const r = db.runSync(
    `UPDATE food_logs SET ${fields}, updated_at = ?, sync_status = 'pending' WHERE id = ? AND sync_status != 'deleted'`,
    [...values, now, id]
  );
  return r?.changes ?? 0;
}

// The free-days anchor rows (FL-41): 'free_start' markers, any device (synced).
export function getFoodFreeStartDays(userId) {
  const db = getDB();
  return (db.getAllSync(
    `SELECT entry_date FROM food_logs WHERE user_id = ? AND source = 'free_start' AND sync_status != 'deleted' ORDER BY entry_date ASC`,
    [userId]
  ) || []).map((r) => r.entry_date).filter(Boolean);
}

// One entry by local id (deleted rows included, so a caller can tell).
export function getFoodLogById(id) {
  const db = getDB();
  return db.getFirstSync(`SELECT * FROM food_logs WHERE id = ?`, [id]) || null;
}

// A day marker (FL-3 / FL-29): a food_logs row with no food, source
// 'not_recorded' (the user said a past day wasn't recorded) or 'day_closed'
// ("Nothing else today"). Stored as an ordinary synced row so it survives
// updates, re-installs and other devices. Idempotent per user/day/source.
export function insertFoodDayMarker(userId, entryDate, source) {
  if (!userId || !entryDate || !['not_recorded', 'day_closed', 'free_start', 'ate_nothing'].includes(source)) return null;
  const db = getDB();
  const existing = db.getFirstSync(
    `SELECT id FROM food_logs WHERE user_id = ? AND entry_date = ? AND source = ? AND sync_status != 'deleted' LIMIT 1`,
    [userId, entryDate, source]
  );
  if (existing) return existing.id;
  return insertFoodLog({
    user_id: userId, entry_date: entryDate, raw_text: '', parsed_items: '[]',
    kcal: 0, protein_g: 0, carb_g: 0, fat_g: 0, source, parse_status: 'done',
  });
}

// Soft delete one entry (the sync engine removes the cloud copy, then purges local).
export function deleteFoodLog(id) {
  const db = getDB();
  const now = new Date().toISOString();
  db.runSync(`UPDATE food_logs SET sync_status = 'deleted', updated_at = ? WHERE id = ?`, [now, id]);
}

// ── CALCULATOR HISTORY (reality_checks / calc_snapshots) ─────────
// Moved off Supabase user_metadata into synced tables (build 55) so a save is an
// INSERT/UPDATE of one row, never a whole-array rewrite a stale read could
// truncate. One row per entry_date (latest wins), enforced by upsert + read-dedupe.

function dedupeByDate(rows) {
  // rows come ORDER BY entry_date ASC, updated_at DESC — keep the newest per date.
  const byDate = new Map();
  for (const r of rows) if (!byDate.has(r.entry_date)) byDate.set(r.entry_date, r);
  return [...byDate.values()];
}

export function getRealityChecks(userId) {
  const db = getDB();
  const rows = db.getAllSync(
    `SELECT * FROM reality_checks WHERE user_id = ? AND sync_status != 'deleted' ORDER BY entry_date ASC, updated_at DESC`,
    [userId]
  );
  return dedupeByDate(rows);
}

export function upsertRealityCheck(userId, e) {
  const db = getDB();
  const now = new Date().toISOString();
  const existing = db.getFirstSync(
    `SELECT id FROM reality_checks WHERE user_id = ? AND entry_date = ? AND sync_status != 'deleted' ORDER BY updated_at DESC LIMIT 1`,
    [userId, e.entry_date]
  );
  if (existing) {
    db.runSync(
      `UPDATE reality_checks SET tdee = ?, rate_per_week_kg = ?, updated_at = ?, sync_status = 'pending' WHERE id = ?`,
      [e.tdee ?? null, e.rate_per_week_kg ?? null, now, existing.id]
    );
    return existing.id;
  }
  const r = db.runSync(
    `INSERT INTO reality_checks (user_id, entry_date, tdee, rate_per_week_kg, created_at, updated_at, sync_status)
     VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
    [userId, e.entry_date, e.tdee ?? null, e.rate_per_week_kg ?? null, now, now]
  );
  return r.lastInsertRowId;
}

// AD-91 / DV-004: Stop ends only the open check (lib/realityCheck clearRealityStart); the
// saved results are never wiped, so there is no "clear every result" function here.

// DV-057: a weigh-in on or after this local day (this phone holds one account's rows).
export function hasWeighInOnOrAfter(dateKey) {
  try {
    return !!getDB().getFirstSync(`SELECT 1 FROM calc_snapshots WHERE entry_date >= ? AND weight_kg IS NOT NULL AND sync_status != 'deleted' LIMIT 1`, [dateKey]);
  } catch { return false; }
}

export function getCalcSnapshots(userId) {
  const db = getDB();
  const rows = db.getAllSync(
    `SELECT * FROM calc_snapshots WHERE user_id = ? AND sync_status != 'deleted' ORDER BY entry_date ASC, updated_at DESC`,
    [userId]
  );
  return dedupeByDate(rows);
}

// Fix or delete a weigh-in (PO-20 / PO-23, lib/weighInEdit): a correction in place for that
// day, or a synced tombstone (sync_status='deleted') that the sync engine pushes as a delete.
export function correctCalcSnapshot(userId, entryDate, values) {
  return correctWeighIn(getDB(), userId, entryDate, values, new Date().toISOString());
}
export function deleteCalcSnapshot(userId, entryDate, rcStart = null) {
  deleteWeighIn(getDB(), userId, entryDate, new Date().toISOString(), rcStart);
}

export function upsertCalcSnapshot(userId, e) {
  const db = getDB();
  const now = new Date().toISOString();
  const existing = db.getFirstSync(
    `SELECT id FROM calc_snapshots WHERE user_id = ? AND entry_date = ? AND sync_status != 'deleted' ORDER BY updated_at DESC LIMIT 1`,
    [userId, e.entry_date]
  );
  if (existing) {
    db.runSync(
      `UPDATE calc_snapshots SET weight_kg = ?, waist_cm = ?, body_fat_pct = ?, lbm = ?, bmr = ?, tdee = ?, updated_at = ?, sync_status = 'pending' WHERE id = ?`,
      [e.weight_kg ?? null, e.waist_cm ?? null, e.body_fat_pct ?? null, e.lbm ?? null, e.bmr ?? null, e.tdee ?? null, now, existing.id]
    );
    return existing.id;
  }
  const r = db.runSync(
    `INSERT INTO calc_snapshots (user_id, entry_date, weight_kg, waist_cm, body_fat_pct, lbm, bmr, tdee, created_at, updated_at, sync_status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
    [userId, e.entry_date, e.weight_kg ?? null, e.waist_cm ?? null, e.body_fat_pct ?? null, e.lbm ?? null, e.bmr ?? null, e.tdee ?? null, now, now]
  );
  return r.lastInsertRowId;
}

// ── CALCULATOR TARGET (calc_targets) ─────────────────────────────
// One active target per user (weight and/or body-fat). Stored in canonical
// units (kg, %) so a unit switch never corrupts it. Upsert matches on user_id
// (not entry_date) — there is a single logical target, edited in place. Clear
// tombstones it so the sync engine removes the cloud copy too.

export function getCalcTarget(userId) {
  const db = getDB();
  return db.getFirstSync(
    `SELECT * FROM calc_targets WHERE user_id = ? AND sync_status != 'deleted' ORDER BY updated_at DESC LIMIT 1`,
    [userId]
  ) || null;
}

export function upsertCalcTarget(userId, e) {
  const db = getDB();
  const now = new Date().toISOString();
  const existing = db.getFirstSync(
    `SELECT id FROM calc_targets WHERE user_id = ? AND sync_status != 'deleted' ORDER BY updated_at DESC LIMIT 1`,
    [userId]
  );
  if (existing) {
    db.runSync(
      `UPDATE calc_targets SET entry_date = ?, target_weight_kg = ?, target_body_fat_pct = ?, target_date = ?, start_date = ?, start_weight_kg = ?, start_body_fat_pct = ?, updated_at = ?, sync_status = 'pending' WHERE id = ?`,
      [e.entry_date ?? null, e.target_weight_kg ?? null, e.target_body_fat_pct ?? null, e.target_date ?? null,
       e.start_date ?? null, e.start_weight_kg ?? null, e.start_body_fat_pct ?? null, now, existing.id]
    );
    return existing.id;
  }
  const r = db.runSync(
    `INSERT INTO calc_targets (user_id, entry_date, target_weight_kg, target_body_fat_pct, target_date, start_date, start_weight_kg, start_body_fat_pct, created_at, updated_at, sync_status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
    [userId, e.entry_date ?? null, e.target_weight_kg ?? null, e.target_body_fat_pct ?? null, e.target_date ?? null,
     e.start_date ?? null, e.start_weight_kg ?? null, e.start_body_fat_pct ?? null, now, now]
  );
  return r.lastInsertRowId;
}

export function clearCalcTarget(userId) {
  const db = getDB();
  const now = new Date().toISOString();
  db.runSync(`UPDATE calc_targets SET sync_status = 'deleted', updated_at = ? WHERE user_id = ? AND sync_status != 'deleted'`, [now, userId]);
}

// ── VACCINES ─────────────────────────────────────────────────────
// A personal vaccine log: name, date given, optional next-due date, notes.
// The user enters everything; the app never advises which vaccines to get.

export function getVaccines(userId) {
  const db = getDB();
  return db.getAllSync(
    `SELECT * FROM vaccines WHERE user_id = ? AND sync_status != 'deleted' ORDER BY date_given DESC, name ASC`,
    [userId]
  );
}

export function insertVaccine(data) {
  const db = getDB();
  const now = new Date().toISOString();
  const result = db.runSync(
    `INSERT INTO vaccines (remote_id, user_id, name, date_given, next_due, notes, manufacturer, batch_lot, dose_number, provider, location, created_at, updated_at, sync_status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
    [
      data.remote_id || null, data.user_id, data.name || null,
      data.date_given || null, data.next_due || null, data.notes || null,
      data.manufacturer || null, data.batch_lot || null,
      data.dose_number ?? null, data.provider || null, data.location || null,
      data.created_at || now, now,
    ]
  );
  return result.lastInsertRowId;
}

export function updateVaccine(id, data) {
  const db = getDB();
  const now = new Date().toISOString();
  // Strip internal fields — managed by the database layer, not callers.
  const safe = Object.fromEntries(
    Object.entries(data).filter(([k]) => !['id', 'sync_status', 'updated_at', 'remote_id'].includes(k))
  );
  if (Object.keys(safe).length === 0) return;
  const fields = Object.keys(safe).map(k => `${k} = ?`).join(', ');
  const values = Object.values(safe);
  db.runSync(
    `UPDATE vaccines SET ${fields}, updated_at = ?, sync_status = 'pending' WHERE id = ?`,
    [...values, now, id]
  );
}

// Soft delete: flag 'deleted' so every query hides it and the sync engine
// pushes the removal to the cloud, then purges the local row.
export function deleteVaccine(id) {
  const db = getDB();
  const now = new Date().toISOString();
  db.runSync(`UPDATE vaccines SET sync_status = 'deleted', updated_at = ? WHERE id = ?`, [now, id]);
}

// ── SYNC HELPERS ─────────────────────────────────────────────────
// The push/pull/merge helpers (getPendingChanges, markSynced, hardDeleteSynced,
// deleteLocalRow, importFromCloud, …) now live in lib/syncCore.js, which takes
// the db handle as a parameter so it can be unit-tested under plain Node. The
// sync engine (lib/sync.js) wires getDB() into those functions.

// ── CLEAR ALL LOCAL DATA ────────────────────────────────────────

export function clearLocalDatabase() {
  const db = getDB();
  db.execSync(`DELETE FROM dose_logs;`);
  db.execSync(`DELETE FROM vials;`);
  db.execSync(`DELETE FROM biomarkers;`);
  db.execSync(`DELETE FROM vaccines;`);
  db.execSync(`DELETE FROM food_logs;`);
  db.execSync(`DELETE FROM reality_checks;`);
  db.execSync(`DELETE FROM calc_snapshots;`);
  db.execSync(`DELETE FROM calc_targets;`);
  db.execSync(`DELETE FROM reality_check_open;`);
  db.execSync(`DELETE FROM calc_inputs;`);
  db.execSync(`DELETE FROM lab_prefs;`); // DV-006 lab stars and labels (its "table read" note is in local_meta)
  // Profile synced: the account profile copy (user_metadata keeps the mirror; the cloud row stays).
  try { db.execSync(`DELETE FROM account_profile;`); } catch { /* an install before the table */ }
  // Insulin diary: glucose, meal and note (health data) leave with the rest on a real sign-out.
  try { db.execSync(`DELETE FROM diary_entries;`); } catch { /* an install before the table */ }
  db.execSync(`DELETE FROM protocols;`);
  // A-121: the local sync notes of this account (the next sign-in imports everything anyway).
  try { db.execSync(`DELETE FROM local_meta;`); } catch { /* an install without the table */ }
  db.execSync(`DELETE FROM dose_tap_keys;`); // DV-184 tap ledger (local only)
}

// ── OPEN REALITY CHECK + CALCULATOR INPUTS (S-03, synced) ─────────
// reality_check_open: one row per check; stopped_at set on Stop and never
// cleared (Stop wins). calc_inputs: one row per user (newest wins on read).

export function getRealityCheckRows(userId) {
  return getDB().getAllSync(
    `SELECT * FROM reality_check_open WHERE user_id = ? AND sync_status != 'deleted' ORDER BY start_date DESC, id DESC`,
    [userId]
  );
}

export function insertRealityCheckOpen({ user_id, start_date, start_weight_kg, stopped_at = null }) {
  const now = new Date().toISOString();
  return getDB().runSync(
    `INSERT INTO reality_check_open (user_id, start_date, start_weight_kg, stopped_at, created_at, updated_at, sync_status) VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
    [user_id, start_date, start_weight_kg, stopped_at, now, now]
  ).lastInsertRowId;
}

export function updateRealityCheckWeight(id, startWeightKg) {
  const now = new Date().toISOString();
  getDB().runSync(
    `UPDATE reality_check_open SET start_weight_kg = ?, updated_at = ?, sync_status = 'pending' WHERE id = ? AND stopped_at IS NULL`,
    [startWeightKg, now, id]
  );
}

// Stop every open check of this user (defensive: a duplicate open row can never
// resurface after a Stop). stopped_at is only ever set, never cleared.
export function stopOpenRealityChecks(userId, stoppedAt) {
  getDB().runSync(
    `UPDATE reality_check_open SET stopped_at = ?, updated_at = ?, sync_status = 'pending' WHERE user_id = ? AND stopped_at IS NULL AND sync_status != 'deleted'`,
    [stoppedAt, stoppedAt, userId]
  );
}

export function getCalcInputsRow(userId) {
  return getDB().getFirstSync(
    `SELECT * FROM calc_inputs WHERE user_id = ? AND sync_status != 'deleted' ORDER BY updated_at DESC, id DESC LIMIT 1`,
    [userId]
  );
}

// DV-010 (DL-29): changes = the keys this save changed (lib/calcInputsSync calcInputsChanges); the
// push sends only those over the cloud's payload. Without changes (the legacy migration) the whole
// payload is this phone's to send.
export function upsertCalcInputs(userId, payloadText, changes = null) {
  return recordCalcInputs(getDB(), userId, payloadText, changes, new Date().toISOString());
}

// Commit the one-time legacy migration atomically: every planned row lands, or none.
export function commitRealityMigration(plan) {
  const db = getDB();
  db.execSync('BEGIN');
  try {
    for (const r of plan.openInserts || []) insertRealityCheckOpen(r);
    if (plan.inputsUpsert) upsertCalcInputs(plan.inputsUpsert.user_id, plan.inputsUpsert.payload);
    db.execSync('COMMIT');
  } catch (e) {
    try { db.execSync('ROLLBACK'); } catch { /* ignore */ }
    throw e;
  }
}

// Which user does the local data belong to? Returns that user_id, or null if the
// local DB holds no user data. Used by the sign-in cross-account guard so a
// different account signing in on this device never coexists with the prior
// user's rows (the wipe is skipped on a spurious sign-out, so this closes the leak).
// null = no owner (no rows). DV-242 re-verification 2: a read error THROWS — a transient table
// error must never count as "no owner" (the cross-account guard would let another account in over
// the data). Only a table missing on a very old install is skipped.
export function getLocalDataUserId() {
  const db = getDB();
  for (const table of ['protocols', 'vials', 'dose_logs', 'biomarkers', 'food_logs', 'vaccines', 'reality_checks', 'calc_snapshots', 'calc_targets', 'reality_check_open', 'calc_inputs', 'lab_prefs', 'account_profile', 'diary_entries']) {
    let row;
    try {
      row = db.getFirstSync(`SELECT user_id FROM ${table} WHERE user_id IS NOT NULL LIMIT 1`);
    } catch (e) {
      if (/no such table/i.test(String((e && e.message) || e))) continue; // a very old install
      throw e;
    }
    if (row?.user_id) return row.user_id;
  }
  return null;
}

// ── DATA EXPORT ──────────────────────────────────────────────────

// Everything the user entered, one key per synced table (S-07: never a hand-kept list).
export function getAllDataForExport(userId) {
  const db = getDB();
  const out = {};
  for (const table of exportTableNames(TABLES)) {
    out[table] = db.getAllSync(`SELECT * FROM ${table} WHERE user_id = ? AND sync_status != 'deleted'`, [userId]);
  }
  return out;
}
