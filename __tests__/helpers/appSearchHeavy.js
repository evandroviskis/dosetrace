'use strict';
// The heavy account of AS-15 (10 protocols, 40 markers, 20 vaccines) and the phrases typed on the device, shared by
// __tests__/appSearchSpeed.test.js (parallel suite) and __tests__/serial/appSearchSpeedAbsolute.serial.js (alone).
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const src = fs.readFileSync(path.join(ROOT, 'i18n/translations.js'), 'utf8');
const mod = { exports: {} };
new Function('module', 'exports', src.replace(/export\s+const/g, 'const') + '\nmodule.exports = { translations };')(mod, mod.exports);
const tr = mod.exports.translations;
const LANGS = ['en', 'pt', 'es', 'fr', 'de', 'it'];
const tFor = (l) => (k) => (tr[l][k] !== undefined ? tr[l][k] : tr.en[k] !== undefined ? tr.en[k] : k);

const S = require('../../lib/appSearch');
const REC = require('../../lib/appSearchRecords');
const BEFORE = require('../fixtures/appSearchMatcherBefore');
const { MARKER_NAMES } = require('../../lib/markerNames');

const FLAGS_ALL = { pending: true, alerts: true, ended: true, deleted: true };
// The Fold emulator account of 2026-12-03 (+qa4 with the QA15 seed): 10 active protocols, 40 markers, 20 vaccines.
const CIDS = ['lyo_bpc_157', 'lyo_tb_500', 'lyo_ghk_cu', 'lyo_ipamorelin', 'lyo_tesamorelin', 'lyo_mots_c', 'lyo_kpv', 'lyo_sermorelin', 'rtu_testosterone_cypionate', null];
const PROTOCOLS = CIDS.map((cid, i) => ({ id: 100 + i, compound_id: cid, name: cid ? `QA15 ${i}` : 'Vitamina D3', color: '#387BC4', type: i === 9 ? 'oral' : cid && cid.startsWith('rtu') ? 'rtu' : 'lyophilized' }));
const LABS = MARKER_NAMES.slice(0, 40).map((r, i) => ({ id: 500 + i, marker: r[0], value: i, unit: 'x', report_date: '2026-01-01' }));
const VAX = ['Gripe 2026', 'Hepatite B', 'Tétano', 'Febre amarela', 'Sarampo', 'HPV', 'Covid-19', 'Pneumocócica', 'Meningite', 'Varicela',
  'Herpes zóster', 'Raiva', 'Hepatite A', 'Dengue', 'Febre tifoide', 'Coqueluche', 'Rubéola', 'Caxumba', 'Poliomielite', 'Rotavírus'].map((name, i) => ({ id: 900 + i, name }));

function indexFor(l) {
  return S.buildPlaceIndex({
    translations: tr, language: l, flags: FLAGS_ALL,
    protocols: REC.protocolEntries(PROTOCOLS, { translations: tr, t: tFor(l) }),
    records: REC.markerRecords(LABS, l).concat(REC.vaccineRecords(VAX)),
  });
}

// Every prefix of every typed phrase: what a person sees letter by letter.
const PHRASES = {
  pt: ['doses perdidas', 'colesterol', 'frasco', 'colestero', 'tema escuro', 'idioma', 'excluir dados', 'calculadora bpc'],
  en: ['missed doses', 'cholesterol', 'vial', 'missed do', 'dark theme', 'language', 'delete my data', 'calculator bpc'],
  es: ['dosis perdidas', 'colesterol', 'vial', 'tema oscuro', 'idioma', 'borrar datos'],
  fr: ['doses manquées', 'cholestérol', 'flacon', 'thème sombre', 'langue', 'supprimer données'],
  de: ['verpasste dosen', 'cholesterin', 'fläschchen', 'dunkles design', 'sprache', 'daten löschen'],
  it: ['dosi saltate', 'colesterolo', 'flacone', 'tema scuro', 'lingua', 'eliminare dati'],
};
const prefixes = (s) => Array.from({ length: s.length }, (_, k) => s.slice(0, k + 1));

module.exports = { tr, tFor, LANGS, S, REC, BEFORE, indexFor, PHRASES, prefixes, MARKER_NAMES };
