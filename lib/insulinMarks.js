'use strict';
// "Changed here" marks of the insulin diary and the copper cycle (protocols.insulin_changed / copper_changed,
// local only, never sent): the A-87 status_at / ends_on_changed pattern, one mark per group. The value lists the
// fields this phone wrote and the cloud has not accepted yet ("is_insulin,insulin_kind"). The push carries a field
// only when it is listed (or on an insert), so a NULL that only means "never pulled" or "untouched here" never
// erases the cloud's value, and a NULL the person chose (insulin switched off, copper back to "Não sei") still goes up.
const INSULIN_FIELDS = ['is_insulin', 'insulin_kind', 'insulin_no_reminder'];
const COPPER_FIELDS = ['copper_form', 'ghk_cu_mg'];

const union = (prev, fields, written) => {
  const set = new Set(String(prev || '').split(',').filter(Boolean));
  for (const k of fields) if (k in written) set.add(k);
  return [...set].join(',');
};

// The marks to write together with a protocols update of `fields`: { insulin_changed?, copper_changed? }.
// prev: the row's current marks ({ insulin_changed, copper_changed }), kept and extended.
function changeMarks(fields, nowIso, prev) {
  const out = {};
  const f = fields || {};
  const p = prev || {};
  if (INSULIN_FIELDS.some((k) => k in f)) out.insulin_changed = union(p.insulin_changed, INSULIN_FIELDS, f);
  if (COPPER_FIELDS.some((k) => k in f)) out.copper_changed = union(p.copper_changed, COPPER_FIELDS, f);
  return out;
}

// Is the field marked (changed here)? A mark written by an older build of this code ("T1", no list) counts for the whole group.
function marked(mark, field, group) {
  if (!mark) return false;
  const list = String(mark).split(',');
  return list.includes(field) || !list.some((x) => group.includes(x));
}

module.exports = { changeMarks, marked, INSULIN_FIELDS, COPPER_FIELDS };
