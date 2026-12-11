// Site says only what the app and the privacy policy do (Ads session text, ads cards 99/100 A, founder 2026-12-05;
// Second Brain dosetrace/conversas/pecas-2026-12-05/site-3-correcoes.md):
//  1. data: synced to the private account (encrypted in transit and at rest) and works offline — never "lives on your
//     device", "optional backup" or "multi-device sync" (one phone at a time);
//  2. the PDF is "to keep or share", never "for your doctor";
//  3. free plan: 3 AI scans a month (the server's FREE_SCAN_LIMIT), Premium "more" scans (never "unlimited", rule S-24);
//     "up to 3 active protocols" until the app's new free plan starts (then "1 active protocol", same day).
//     The new free plan started 2026-12-10 17:00 UTC (app 1.3.2 lib/freePlan NEW_FREE_PLAN_FROM; website card 5dd39782 A):
//     every new account has 1 active protocol free, older accounts keep 3 (more, never less).
// Checked over web/i18n.js (6 languages) and the static English of web/index.html. SITE_ROOT lets the test run on
// another checkout (it failed on main 58ccdfe4).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = process.env.SITE_ROOT || path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const LANGS = ['en', 'es', 'pt', 'fr', 'de', 'it'];

function dict() {
  // Read the object literal straight from the source (no page script run).
  const src = read('web/i18n.js');
  const out = {};
  for (const l of LANGS) {
    const head = new RegExp('\\n[ \\t]*' + l + '[ \\t]*:[ \\t]*\\{').exec(src);
    const rest = src.slice(head.index + head[0].length);
    const b = rest.search(/\n[ \t]*(en|es|pt|fr|de|it)[ \t]*:[ \t]*\{/);
    const blk = b < 0 ? rest : rest.slice(0, b);
    out[l] = {};
    for (const m of blk.matchAll(/\b([a-z0-9_]+):\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/g)) out[l][m[1]] = new Function('return ' + m[2])();
  }
  return out;
}
function staticText(key) {
  const m = read('web/index.html').match(new RegExp('data-i18n="' + key + '"[^>]*>([\\s\\S]*?)</(?:p|span|div)>'));
  return m ? m[1] : null;
}
const KEYS = ['priv_lead', 'priv_c1', 'priv_c2', 'q2_a', 'prem_4', 'free_2', 'free_7', 'f3_tag', 'prem_3', 'q1_a', 'q5_a', 'f6_d'];

test('site data claims: synced to the private account and offline, never "on your device", optional backup or multi-device', () => {
  const D = dict();
  const BAD = /lives on your device|on your device and synced|optional encrypted backup|multi-device|across your devices|viven en tu dispositivo|copia cifrada opcional|ficam no seu aparelho|no seu aparelho e sincronizado|backup criptografado opcional|restent sur votre appareil|sauvegarde chiffrée optionnelle|liegen auf deinem gerät|auf deinem gerät und|optionales verschlüsseltes backup|restano sul tuo dispositivo|sul tuo dispositivo e|backup cifrato opzionale/i;
  for (const l of LANGS) for (const k of KEYS) assert.doesNotMatch(String(D[l][k]), BAD, l + ' ' + k);
  for (const k of KEYS) assert.doesNotMatch(String(staticText(k)), BAD, 'index.html ' + k);
  assert.match(D.en.priv_lead, /works offline/);
  assert.match(D.pt.priv_c2, /Funciona sem internet/);
});

test('site PDF and plan claims: no "for your doctor", 3 AI scans a month, Premium never "unlimited" scanning, "active" protocols', () => {
  const D = dict();
  const DOCTOR = /for your doctor|para tu médico|para seu médico|pour votre médecin|arzt|per il tuo medico/i;
  const UNLIMITED_SCAN = /unlimited (ai )?(lab|scan)|unlimited scanning|scanning unlimited|escaneo ilimitado|escaneos ilimitados|leitura ilimitada|leituras ilimitad|scan illimité|scans illimités|unbegrenztes (ki-)?scannen|scannen unbegrenzt|scansione illimitata|scansioni illimitat/i;
  const ONE_SCAN = /1 free ai|one ai lab scan|one scan is free|un escaneo|1 escaneo|uma leitura|1 leitura|un scan|1 scan|ein scan|ein ki-laborscan|1 kostenloser|una scansione|1 scansione/i;
  for (const l of LANGS) {
    for (const k of KEYS) {
      const v = String(D[l][k]);
      assert.doesNotMatch(v, DOCTOR, l + ' ' + k);
      assert.doesNotMatch(v, UNLIMITED_SCAN, l + ' ' + k);
      assert.doesNotMatch(v, ONE_SCAN, l + ' ' + k);
    }
    assert.match(D[l].free_7, /^3 /, l + ' free_7');
    assert.match(D[l].f3_tag, /^3 /, l + ' f3_tag');
    assert.match(D[l].q1_a, /3 /, l + ' q1_a');
  }
  for (const k of KEYS) {
    const v = String(staticText(k));
    assert.doesNotMatch(v, DOCTOR, 'index.html ' + k);
    assert.doesNotMatch(v, UNLIMITED_SCAN, 'index.html ' + k);
  }
  const ONE = { en: '1 active protocol', es: '1 protocolo activo', pt: '1 protocolo ativo', fr: '1 protocole actif', de: '1 aktives Protokoll', it: '1 protocollo attivo' };
  for (const l of LANGS) {
    assert.equal(D[l].free_2, ONE[l].charAt(0).toUpperCase() + ONE[l].slice(1), l + ' free_2: the free plan of a new account');
    assert.ok(D[l].q1_a.includes(ONE[l]), l + ' q1_a says 1 active protocol');
    assert.doesNotMatch(D[l].q1_a + D[l].free_2, /\b3 (active )?protocol|3 protocolos|3 protocoles|3 aktive|3 protocolli/i, l + ' no 3 protocols');
  }
  assert.equal(staticText('free_2'), D.en.free_2);
  assert.equal(staticText('prem_4'), D.en.prem_4);
  assert.equal(staticText('f6_d'), D.en.f6_d, 'the static English matches i18n.js');
});

// Ads card 101 A (pecas-2026-12-05/site-101-duas-frases.md): "never shared" says only what the policy says (not with
// advertisers; the app needs its server and the AI reading), and the affiliates page drops "take to a doctor".
test('site sharing claim matches the policy ("with advertisers") and the affiliates page never says "take to a doctor"', () => {
  const D = dict();
  const ADV = { en: /advertisers/, es: /anunciantes/, pt: /anunciantes/, fr: /annonceurs/, de: /Werbetreibende/, it: /inserzionisti/ };
  for (const l of LANGS) for (const k of ['f6_d', 'priv_c3', 'q2_a']) assert.match(D[l][k], ADV[l], l + ' ' + k);
  for (const k of ['f6_d', 'priv_c3', 'q2_a']) assert.match(String(staticText(k)), /advertisers/, 'index.html ' + k);
  const div = read('web/divulgadores.html');
  assert.doesNotMatch(div, /levar ao médico|take to a doctor|llevar al médico|montrer au médecin|Arztbesuch|portare al medico/);
  for (const w of ['guardar ou compartilhar', 'keep or share', 'guardar o compartir', 'garder ou à partager', 'Aufbewahren oder Teilen', 'conservare o condividere']) assert.ok(div.includes(w), w);
});
