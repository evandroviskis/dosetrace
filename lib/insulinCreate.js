'use strict';
// Insulin diary creation path (docs/specs/diario-insulina.md DI-4, DI-5, DI-6, DI-9; pictures 3 and 3b).
// Pure CommonJS (node --test: __tests__/insulinCreate.test.js). The screens: screens/components/InsulinCreateFlow.
//
// The picker's state: a Set of catalog ids marked, plus "Outra insulina" { on, name, kind }. Every marked
// insulin gets its own schedule line { time: 'HH:MM' | '', reminder }. Creating writes ONE protocols row per
// insulin: type 'rtu', is_insulin 1, its kind, no dose, no vial, no concentration, no syringe — the units are
// typed at each application. Nothing here suggests a quantity.
const { catalogEntry } = require('./insulinCatalog');
const { localISO } = require('./localDate');

const KINDS = ['basal', 'rapid', 'premix'];
const isClock = (v) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

// The insulins the picker has marked, in the picture's order (catalog order, then the typed one).
// picked: Set (or array) of catalog ids; other: { on, name, kind }; labelOf(id) → the shown brand.
function markedInsulins({ picked, other, order = [], labelOf = (id) => id }) {
  const set = new Set(picked || []);
  const out = [];
  for (const id of order) if (set.has(id)) { const e = catalogEntry(id); if (e) out.push({ key: id, catalogId: id, name: labelOf(id), kind: e.kind }); }
  for (const id of set) if (!order.includes(id)) { const e = catalogEntry(id); if (e) out.push({ key: id, catalogId: id, name: labelOf(id), kind: e.kind }); }
  const n = other && String(other.name || '').trim();
  if (other && other.on && n) out.push({ key: 'other', catalogId: null, name: n, kind: KINDS.includes(other.kind) ? other.kind : null });
  return out;
}

// "Continuar · {n} escolhidas": the count, and whether Continuar may go on (a typed insulin needs its kind).
function pickerState({ picked, other }) {
  const count = new Set(picked || []).size + (other && other.on && String(other.name || '').trim() ? 1 : 0);
  const otherIncomplete = !!(other && other.on && (!String(other.name || '').trim() || !KINDS.includes(other.kind)));
  return { count, canContinue: count > 0 && !otherIncomplete, otherIncomplete };
}

// A schedule line's default: no fixed time, no reminder (everything optional, picture 3b).
function defaultLine() { return { time: '', reminder: false }; }

// The protocols rows to insert (lib/database insertProtocol), one per insulin.
// insulins: markedInsulins(); lines: { [key]: { time, reminder } }; now: the creation moment.
function insulinRows({ insulins, lines = {}, userId, now = new Date(), frequencyLabel = '' }) {
  return (insulins || []).map((x) => {
    const line = lines[x.key] || defaultLine();
    const time = isClock(line.time) ? line.time : '';
    return {
      user_id: userId,
      name: x.name,
      compound_id: x.catalogId || null,
      type: 'rtu',
      is_insulin: 1,
      insulin_kind: KINDS.includes(x.kind) ? x.kind : 'other',
      // The habitual time is the protocol's dose time; with "Lembrete" off it is kept without a reminder.
      reminder_time: time,
      insulin_no_reminder: time && !line.reminder ? 1 : null,
      interval_days: 1,
      doses_per_day: 1,
      frequency: frequencyLabel,
      start_date: localISO(now),
      dose: null,
      dose_unit: 'U',
      amount: null, unit: null, water: null, concentration: null, syringe_size: null,
    };
  });
}

// "É uma insulina?" → Sim (picture screen 4): the typed name goes straight to the insulin schedule as
// "Outra insulina" (its kind still to choose there), skipping every vial, concentration, syringe and dose step.
// A catalog insulin typed or picked goes in as that insulin.
function startFromName({ compoundId = null, name = '' }, { catalogInsulinForName }) {
  const e = compoundId ? catalogEntry(compoundId) : catalogInsulinForName(name);
  if (e) return { picked: [e.id], other: { on: false, name: '', kind: null }, skipPicker: true };
  return { picked: [], other: { on: true, name: String(name || '').trim(), kind: null }, skipPicker: true };
}

module.exports = { INSULIN_KINDS_PICKABLE: KINDS, markedInsulins, pickerState, defaultLine, insulinRows, startFromName };
