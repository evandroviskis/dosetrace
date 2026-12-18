'use strict';
// Insulin diary storage (docs/specs/diario-insulina.md DI-19, DI-20, DI-26; plan sections 2 and 3).
// Pure CommonJS over an expo-sqlite-shaped handle (db.runSync / getAllSync / execSync), so the node
// harness (__tests__/helpers/syncHarness) drives the real code. lib/database.js wraps it with getDB().
//
// Every write is a synced row (sync_status 'pending', lib/syncCore): never AsyncStorage, never
// user_metadata. A diary entry's delete is a tombstone (removed_at, the row stays and syncs); a dose row's
// delete is the app's usual pushed delete (sync_status 'deleted', lib/database deleteDoseLog).
// The insulin dose ALWAYS carries its own typed amount and 'U': the server trigger dt_stamp_dose stamps a
// row WITHOUT an amount with the protocol's dose and unit ('mg'), which an insulin row must never get.

const { clampWhenBack, earliestMs } = require('./backDate');
// An edit never moves a record into the future, and never older than the limit unless the row itself already is (the 7 days
// back apply to new records only: a row older than that keeps its own date).
function clampEdit(ms, ownMs, now) { return Math.max(Math.min(earliestMs(now), Number.isFinite(ownMs) ? ownMs : Infinity), Math.min(ms, now)); }

function iso(v) { return new Date(v).toISOString(); }

function protocolRemoteId(db, protocolId) {
  const r = db.getFirstSync('SELECT remote_id FROM protocols WHERE id = ?', [protocolId]);
  return (r && r.remote_id) || null;
}

// A deleted record keeps no health value on the phone either (council 1.3.3): the tombstone blanks every content column.
const BLANK_HEALTH = 'glucose_value = NULL, glucose_unit = NULL, meal = NULL, note = NULL, kind = NULL, systolic = NULL, diastolic = NULL, pulse = NULL, other_name = NULL, other_value = NULL, other_unit = NULL, protocol_ref = NULL';

function insertEntry(db, userId, entry, clientId, nowIso) {
  const r = db.runSync(
    `INSERT INTO diary_entries (remote_id, client_id, user_id, logged_at, glucose_value, glucose_unit, meal, note, removed_at, created_at, updated_at, sync_status,
       kind, systolic, diastolic, pulse, other_name, other_value, other_unit, protocol_ref)
     VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?)`,
    [clientId, userId, entry.logged_at, entry.glucose_value ?? null, entry.glucose_value == null ? null : (entry.glucose_unit || null), entry.meal || null, entry.note || null, nowIso, nowIso,
      entry.kind || null, entry.systolic ?? null, entry.diastolic ?? null, entry.pulse ?? null, entry.other_name || null, entry.other_value == null ? null : String(entry.other_value), entry.other_unit || null, entry.protocol_ref || null]
  );
  return r.lastInsertRowId;
}

// DM-9 / DM-22: the id a measurement keeps for the protocol it is tied to — the protocol's cloud id: its remote_id, or the
// client id its first insert sends as the cloud id (assigned here when it has none yet, A-143). null for "Nenhum" or a
// protocol that is not on this phone. Stored as text with no foreign key: archiving or deleting the protocol never
// deletes the measurement, which then reads as having no remedy.
function protocolRefOf(db, protocolId, newId) {
  if (protocolId == null) return null;
  const p = db.getFirstSync('SELECT id, remote_id, client_id FROM protocols WHERE id = ?', [protocolId]);
  if (!p) return null;
  if (p.remote_id) return p.remote_id;
  if (p.client_id) return p.client_id;
  const id = typeof newId === 'function' ? newId() : null;
  if (!id) return null;
  db.runSync('UPDATE protocols SET client_id = ? WHERE id = ? AND client_id IS NULL', [id, p.id]);
  const again = db.getFirstSync('SELECT client_id FROM protocols WHERE id = ?', [p.id]);
  return (again && again.client_id) || null;
}

function insertDose(db, userId, dose, entryClientId, nowIso) {
  const r = db.runSync(
    `INSERT INTO dose_logs (remote_id, user_id, protocol_id, protocol_remote_id, outcome, injection_site, logged_at, updated_at, sync_status, dose_amount, dose_unit, outcome_by_person, diary_entry_id)
     VALUES (NULL, ?, ?, ?, 'Taken', ?, ?, ?, 'pending', ?, 'U', 1, ?)`,
    [userId, dose.protocol_id, protocolRemoteId(db, dose.protocol_id), dose.injection_site || null, dose.logged_at, nowIso, dose.dose_amount, entryClientId || null]
  );
  return r.lastInsertRowId;
}

function inTransaction(db, fn) {
  db.execSync('BEGIN');
  try {
    const out = fn();
    db.execSync('COMMIT');
    return out;
  } catch (e) {
    try { db.execSync('ROLLBACK'); } catch { /* nothing to roll back */ }
    throw e;
  }
}

// One "Concluir dose" save (lib/insulinDiary planInsulinSave): one dose row per marked insulin and, when
// the plan has one, the entry — in ONE transaction (all of it or nothing). newId(): a UUID (the entry's
// client_id, which the A-143 insert sends as its cloud id). → { entryId, entryClientId, doseIds }.
function recordInsulinDose(db, { userId, plan, newId, now = Date.now() }) {
  if (!plan || !plan.ok || !plan.doses || !plan.doses.length) throw new Error('nothing to save');
  const nowIso = iso(now);
  return inTransaction(db, () => {
    let entryId = null;
    let entryClientId = null;
    if (plan.entry) {
      entryClientId = newId();
      entryId = insertEntry(db, userId, plan.entry, entryClientId, nowIso);
    }
    const doseIds = plan.doses.map((d) => insertDose(db, userId, d, entryClientId, nowIso));
    return { entryId, entryClientId, doseIds };
  });
}

// "+ Glicemia" (planGlucoseSave): a reading without insulin.
function recordGlucose(db, { userId, plan, newId, now = Date.now() }) {
  if (!plan || !plan.ok || !plan.entry) throw new Error('nothing to save');
  const clientId = newId();
  const id = insertEntry(db, userId, plan.entry, clientId, iso(now));
  return { entryId: id, entryClientId: clientId };
}

// "+ Medição" (lib/measurements planMeasurement): a glucose, a blood pressure or another measure, tied to a protocol (a local
// protocol id) or to none. The entry is a synced diary_entries row like a glucose one (DM-22).
function recordMeasurement(db, { userId, plan, protocolId = null, newId, now = Date.now() }) {
  if (!plan || !plan.ok || !plan.entry) throw new Error('nothing to save');
  const clientId = newId();
  return inTransaction(db, () => {
    const ref = protocolRefOf(db, protocolId, newId);
    const id = insertEntry(db, userId, { ...plan.entry, protocol_ref: ref }, clientId, iso(now));
    return { entryId: id, entryClientId: clientId };
  });
}

// Edit one measurement row (its own edit sheet): the typed values, the remedy and the note; the time only when the person
// changed it (atMs, clamped to the 7 days back). The kind never changes. protocolId: undefined keeps the link as it is,
// null clears it, a local id sets it.
function editMeasurementRow(db, { row, plan, atMs, protocolId, newId, now = Date.now() }) {
  if (!row || row.entryId == null || !plan || !plan.ok || !plan.entry) throw new Error('nothing to save');
  const nowIso = iso(now);
  const e = plan.entry;
  return inTransaction(db, () => {
    const at = Number.isFinite(atMs) ? iso(clampEdit(atMs, row.atMs, now)) : null;
    const ref = protocolId === undefined ? (row.protocolRef || null) : protocolRefOf(db, protocolId, newId);
    db.runSync(
      `UPDATE diary_entries SET logged_at = COALESCE(?, logged_at), glucose_value = ?, glucose_unit = ?, systolic = ?, diastolic = ?, pulse = ?,
         other_name = ?, other_value = ?, other_unit = ?, protocol_ref = ?, note = ?, updated_at = ?, sync_status = 'pending' WHERE id = ? AND removed_at IS NULL`,
      [at, e.glucose_value ?? null, e.glucose_value == null ? null : (e.glucose_unit || null), e.systolic ?? null, e.diastolic ?? null, e.pulse ?? null,
        e.other_name || null, e.other_value == null ? null : String(e.other_value), e.other_unit || null, ref, e.note || null, nowIso, row.entryId]
    );
    return true;
  });
}

// DI-11: the switch "É uma insulina" off changes only the mode, the history stays. After it the protocol row
// no longer says insulin (is_insulin and insulin_kind are cleared), so a dose is still an insulin dose when
// it is linked to a diary entry, or when it carries what only the insulin path writes: units ('U') on a
// protocol created on that path (type rtu, units as its own dose unit, no vial amount / concentration /
// water). A dose of an ordinary protocol (mg, mcg, IU, a vial) never matches.
const PAST_INSULIN_DOSE = "(d.dose_unit = 'U' AND p.type = 'rtu' AND p.dose_unit = 'U' AND p.amount IS NULL AND p.concentration IS NULL AND p.water IS NULL)";

// The diary's rows of an account: its insulin dose rows (Taken, not deleted, of an insulin protocol) and
// its live entries. Fed to lib/insulinDiary diaryRows. DI-38: the doses of a DELETED or purged protocol leave
// (the same condition as the Dose log, lib/protocolEnd SQL_ALL_LOGS); an ENDED protocol keeps its rows.
function readDiary(db, userId) {
  const doses = db.getAllSync(
    `SELECT d.* FROM dose_logs d JOIN protocols p ON p.id = d.protocol_id
      WHERE d.user_id = ? AND d.outcome = 'Taken' AND d.sync_status != 'deleted'
        AND p.deleted_at IS NULL AND p.purged_at IS NULL AND p.sync_status != 'deleted' AND (p.is_insulin = 1 OR d.diary_entry_id IS NOT NULL OR ${PAST_INSULIN_DOSE})
      ORDER BY d.logged_at DESC`, [userId]);
  const entries = db.getAllSync(
    `SELECT * FROM diary_entries WHERE user_id = ? AND removed_at IS NULL AND sync_status != 'deleted' ORDER BY logged_at DESC`, [userId]);
  return { doses, entries };
}

// Delete one diary row (DI-26), after the confirmation sheet: its dose rows go (pushed deletes) and its
// entry becomes a tombstone. Nothing else is touched.
function deleteDiaryRow(db, { plan, now = Date.now() }) {
  const nowIso = iso(now);
  return inTransaction(db, () => {
    for (const id of (plan && plan.doseIds) || []) {
      db.runSync(`UPDATE dose_logs SET sync_status = 'deleted', updated_at = ? WHERE id = ?`, [nowIso, id]);
    }
    if (plan && plan.entryId != null) {
      db.runSync(`UPDATE diary_entries SET removed_at = ?, ${BLANK_HEALTH}, updated_at = ?, sync_status = 'pending' WHERE id = ? AND removed_at IS NULL`, [nowIso, nowIso, plan.entryId]);
    }
    return true;
  });
}

// Edit one diary row (DI-26): the units of each of its doses, the time, and the glucose / meal / note.
// edits: { atMs, doses: [{ id, dose_amount }], entry: { glucose_value, glucose_unit, meal, note } | null }.
// A row without an entry gets one when glucose, meal or note is added (its doses are linked to it); an
// entry left with nothing becomes a tombstone (its doses stay, unlinked in the list). A dose whose amount the
// person changed is written as typed units (dose_edited = 1); the others keep their stored amount and unit.
function editDiaryRow(db, { userId, row, edits, newId, now = Date.now() }) {
  const nowIso = iso(now);
  const at = Number.isFinite(edits && edits.atMs) ? iso(clampEdit(edits.atMs, row.atMs, now)) : null; // DM-19: never future; the 7 days back are for new records
  return inTransaction(db, () => {
    let clientId = row.entryClientId || null;
    const e = edits && edits.entry;
    const hasEntryContent = !!e && (e.glucose_value != null || !!e.meal || !!e.note);
    if (row.entryId != null) {
      if (hasEntryContent) {
        db.runSync(
          `UPDATE diary_entries SET logged_at = COALESCE(?, logged_at), glucose_value = ?, glucose_unit = ?, meal = ?, note = ?, updated_at = ?, sync_status = 'pending' WHERE id = ?`,
          [at, e.glucose_value ?? null, e.glucose_value == null ? null : (e.glucose_unit || null), e.meal || null, e.note || null, nowIso, row.entryId]
        );
      } else {
        db.runSync(`UPDATE diary_entries SET removed_at = ?, ${BLANK_HEALTH}, updated_at = ?, sync_status = 'pending' WHERE id = ?`, [nowIso, nowIso, row.entryId]);
      }
    } else if (hasEntryContent) {
      clientId = newId();
      const entryAt = at || iso(row.atMs);
      insertEntry(db, userId, { ...e, logged_at: entryAt }, clientId, nowIso);
      for (const d of row.doses || []) {
        db.runSync(`UPDATE dose_logs SET diary_entry_id = ?, updated_at = ?, sync_status = 'pending' WHERE id = ? AND sync_status != 'deleted'`, [clientId, nowIso, d.id]);
      }
    }
    const sites = new Map(((edits && edits.doses) || []).filter((d) => 'injection_site' in d).map((d) => [d.id, d.injection_site || null]));
    const amounts = new Map(((edits && edits.doses) || []).map((d) => [d.id, d.dose_amount]));
    for (const d of row.doses || []) {
      const amount = amounts.has(d.id) ? amounts.get(d.id) : d.units;
      if (!(Number.isFinite(amount) && amount > 0)) throw new Error('units');
      if (amount !== d.units) {
        // The amount changed: the person typed it; the row keeps its own stored unit (an old IU / mg row stays so).
        db.runSync(
          `UPDATE dose_logs SET dose_amount = ?, dose_unit = COALESCE(dose_unit, 'U'), dose_edited = 1, logged_at = COALESCE(?, logged_at), updated_at = ?, sync_status = 'pending' WHERE id = ? AND sync_status != 'deleted'`,
          [amount, at, nowIso, d.id]
        );
      } else if (at) {
        // Only the time changed: the stored amount, unit and edited mark stay as they were.
        db.runSync(
          `UPDATE dose_logs SET logged_at = ?, updated_at = ?, sync_status = 'pending' WHERE id = ? AND sync_status != 'deleted'`,
          [at, nowIso, d.id]
        );
      }
    }
    // The site the person chose (or cleared) in the edit sheet: only a changed one is written.
    for (const d of row.doses || []) {
      if (sites.has(d.id) && sites.get(d.id) !== (d.site || null)) {
        db.runSync(`UPDATE dose_logs SET injection_site = ?, updated_at = ?, sync_status = 'pending' WHERE id = ? AND sync_status != 'deleted'`, [sites.get(d.id), nowIso, d.id]);
      }
    }
    return { entryClientId: clientId };
  });
}

module.exports = { recordInsulinDose, recordGlucose, recordMeasurement, editMeasurementRow, protocolRefOf, readDiary, deleteDiaryRow, editDiaryRow };
