'use strict';
// Insulin diary picker catalog (docs/specs/diario-insulina.md DI-4 / DI-10; approved picture
// docs/design/diario-insulina.html screen 3). Pure CommonJS (node --test).
//
// The id is the i18n key of the brand as shown (brands stay brands; en carries the US name next to
// the international one where they differ). `generic` is the i18n key of the line under it
// (glargina, lispro, "Humulin N, Novolin N" …). `kind` is what protocols.insulin_kind stores.
// The four generic ids that already existed (rtu_insulin_lispro / aspart / glargine / degludec,
// lib/compounds RTU_KEYS) are catalog insulins too: an old protocol or a pick from the "Pronto para
// uso" list is recognized as insulin and always takes the insulin path (DI-10). They are not shown in
// the picker, which lists the brands of the picture.

const PICKER = [
  // Basal
  { id: 'rtu_insulin_lantus', kind: 'basal', generic: 'ins_generic_glargine', aliases: ['lantus'] },
  { id: 'rtu_insulin_toujeo', kind: 'basal', generic: 'ins_generic_glargine_u300', aliases: ['toujeo'] },
  { id: 'rtu_insulin_basaglar', kind: 'basal', generic: 'ins_generic_glargine', aliases: ['basaglar', 'abasaglar'] },
  { id: 'rtu_insulin_semglee', kind: 'basal', generic: 'ins_generic_glargine', aliases: ['semglee'] },
  { id: 'rtu_insulin_tresiba', kind: 'basal', generic: 'ins_generic_degludec', aliases: ['tresiba'] },
  { id: 'rtu_insulin_nph', kind: 'basal', generic: 'ins_generic_nph', aliases: ['nph', 'humulin n', 'novolin n', 'insulatard'] },
  // Rápida (Regular included)
  { id: 'rtu_insulin_humalog', kind: 'rapid', generic: 'ins_generic_lispro', aliases: ['humalog'] },
  { id: 'rtu_insulin_novorapid', kind: 'rapid', generic: 'ins_generic_aspart', aliases: ['novorapid', 'novolog'] },
  { id: 'rtu_insulin_fiasp', kind: 'rapid', generic: 'ins_generic_aspart', aliases: ['fiasp'] },
  { id: 'rtu_insulin_lyumjev', kind: 'rapid', generic: 'ins_generic_lispro', aliases: ['lyumjev'] },
  { id: 'rtu_insulin_apidra', kind: 'rapid', generic: 'ins_generic_glulisine', aliases: ['apidra'] },
  { id: 'rtu_insulin_regular', kind: 'rapid', generic: 'ins_generic_regular', aliases: ['regular', 'humulin r', 'novolin r', 'actrapid'] },
  // Pré-misturas
  { id: 'rtu_insulin_novomix30', kind: 'premix', generic: 'ins_generic_aspart_mix', aliases: ['novomix', 'novomix 30', 'novolog mix', 'novolog mix 70/30'] },
  { id: 'rtu_insulin_humalog_mix', kind: 'premix', generic: 'ins_generic_lispro_mix', aliases: ['humalog mix', 'humalog mix 25', 'humalog mix 75/25', 'humalog mix 50'] },
];

const LEGACY = [
  { id: 'rtu_insulin_lispro', kind: 'rapid', aliases: ['lispro', 'insulin lispro', 'insulina lispro', 'insuline lispro'] },
  { id: 'rtu_insulin_aspart', kind: 'rapid', aliases: ['aspart', 'insulin aspart', 'insulina aspart', 'insulina asparte', 'insuline aspart'] },
  { id: 'rtu_insulin_glargine', kind: 'basal', aliases: ['glargine', 'insulin glargine', 'insulina glargina', 'insuline glargine', 'insulin glargin'] },
  { id: 'rtu_insulin_degludec', kind: 'basal', aliases: ['degludec', 'insulin degludec', 'insulina degludec', 'insulina degludeca', 'insuline degludec'] },
];

const ALL = [...PICKER, ...LEGACY];
const BY_ID = new Map(ALL.map((e) => [e.id, e]));

// Groups in the picker's order (screen 3): Basal, Rápida, Pré-misturas.
const GROUPS = [
  { kind: 'basal', label: 'ins_group_basal' },
  { kind: 'rapid', label: 'ins_group_rapid' },
  { kind: 'premix', label: 'ins_group_premix' },
];

// Lower case, no accents, single spaces, no punctuation but "/" — the same shape for a typed name
// and an alias ("Humalog Mix 75/25", "  NOVOLOG ").
function normName(s) {
  return String(s || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9/ ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function isCatalogInsulinId(id) {
  return typeof id === 'string' && BY_ID.has(id);
}

function catalogEntry(id) {
  return BY_ID.get(id) || null;
}

// The catalog insulin a typed name IS (the whole name equals a brand, its shown label or an alias;
// never a substring: "Insulina Glargina Biomm" is not known and asks "É uma insulina?", picture
// screen 4). labelOf(id) → the label shown in the app language, optional.
function catalogInsulinForName(name, labelOf = null) {
  const n = normName(name);
  if (!n) return null;
  for (const e of ALL) {
    if (e.aliases.some((a) => normName(a) === n)) return e;
    if (labelOf) {
      const lab = normName(labelOf(e.id));
      if (lab && lab === n) return e;
    }
  }
  return null;
}

// The picker list, filtered by a search (brand, generic line or alias), in group order.
// t(key) gives the shown texts.
function pickerSections(query, t = (k) => k) {
  const q = normName(query);
  const hit = (e) => {
    if (!q) return true;
    if (normName(t(e.id)).includes(q)) return true;
    if (e.generic && normName(t(e.generic)).includes(q)) return true;
    return e.aliases.some((a) => normName(a).includes(q));
  };
  return GROUPS.map((g) => ({ ...g, items: PICKER.filter((e) => e.kind === g.kind && hit(e)) }))
    .filter((g) => g.items.length);
}

module.exports = {
  INSULIN_PICKER: PICKER, INSULIN_LEGACY: LEGACY, INSULIN_GROUPS: GROUPS,
  normName, isCatalogInsulinId, catalogEntry, catalogInsulinForName, pickerSections,
};
