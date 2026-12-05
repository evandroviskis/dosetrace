// App Store promotional text (changes any time, no new version) from store/listing/<lang>.md apple_promo,
// written to every localization of the live App Store version. Founder panel 278f5d37 A + chat "4 sim" (2026-12-05).
//   node scripts/asc-promo-text.cjs            # dry run: shows live vs new
//   node scripts/asc-promo-text.cjs --commit   # writes and reads back
const crypto = require('crypto');
const fs = require('fs');
const https = require('https');

const KEY_ID = 'N493SYFP2T';
const ISSUER = '69a6de85-8f0f-47e3-e053-5b8c7c11a4d1';
const APP_ID = '6761788157';
const p8 = require('./ascKey.cjs').readKey();
const b64 = (b) => Buffer.from(b).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
const now = Math.floor(Date.now() / 1000);
const si = b64(JSON.stringify({ alg: 'ES256', kid: KEY_ID, typ: 'JWT' })) + '.' +
  b64(JSON.stringify({ iss: ISSUER, iat: now, exp: now + 600, aud: 'appstoreconnect-v1' }));
const TOKEN = si + '.' + b64(crypto.sign('sha256', Buffer.from(si), { key: p8, dsaEncoding: 'ieee-p1363' }));
const api = (p, method = "GET", body) => new Promise((res, rej) => {
  const r = https.request('https://api.appstoreconnect.apple.com' + p, { method, headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" } },
    (x) => { let d = ''; x.on('data', (c) => (d += c)); x.on('end', () => { try { res({ s: x.statusCode, b: JSON.parse(d || '{}') }); } catch { res({ s: x.statusCode, b: d }); } }); });
  r.on("error", rej); if (body) r.write(JSON.stringify(body)); r.end();
});

const path = require('path');
const COMMIT = process.argv.includes('--commit');
const LOC = { 'en-US': 'en', 'pt-BR': 'pt', 'es-ES': 'es', 'es-MX': 'es', 'fr-FR': 'fr', 'de-DE': 'de', it: 'it', 'it-IT': 'it' };
const promo = (lang) => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'store', 'listing', `${lang}.md`), 'utf8');
  const m = /^apple_promo:\s*"(.*)"\s*$/m.exec(src);
  if (!m) throw new Error(`${lang}: no apple_promo`);
  const t = m[1].replace(/\\"/g, '"');
  if ([...t].length > 170) throw new Error(`${lang}: promo ${[...t].length} > 170`);
  return t;
};
(async () => {
  const v = await api(`/v1/apps/${APP_ID}/appStoreVersions?filter[platform]=IOS&filter[appStoreState]=READY_FOR_SALE&limit=1`);
  const ver = v.b.data && v.b.data[0];
  if (!ver) throw new Error('no READY_FOR_SALE version: ' + v.s);
  console.log('version', ver.attributes.versionString);
  const l = await api(`/v1/appStoreVersions/${ver.id}/appStoreVersionLocalizations?limit=50`);
  for (const loc of l.b.data) {
    const lang = LOC[loc.attributes.locale];
    if (!lang) { console.log(loc.attributes.locale, 'skipped (no listing)'); continue; }
    const next = promo(lang);
    const same = loc.attributes.promotionalText === next;
    console.log(`${loc.attributes.locale}: ${same ? 'already current' : 'CHANGE'} (${[...next].length}/170)`);
    if (!COMMIT || same) continue;
    const r = await api(`/v1/appStoreVersionLocalizations/${loc.id}`, 'PATCH', { data: { type: 'appStoreVersionLocalizations', id: loc.id, attributes: { promotionalText: next } } });
    if (r.s >= 300) throw new Error(`${loc.attributes.locale}: ${r.s} ${JSON.stringify(r.b).slice(0, 300)}`);
    const back = await api(`/v1/appStoreVersionLocalizations/${loc.id}`);
    console.log(`  read back: ${back.b.data.attributes.promotionalText === next ? 'OK' : 'MISMATCH'}`);
  }
  if (!COMMIT) console.log('DRY RUN — nothing written.');
})().catch((e) => { console.error(String(e.message || e)); process.exit(1); });
