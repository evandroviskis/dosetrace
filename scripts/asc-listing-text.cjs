// App Store description, keywords, name and subtitle of the NEW version (1.3.2, PREPARE_FOR_SUBMISSION) from
// store/listing/<lang>.md (body, apple_keywords, apple_name, apple_subtitle). Founder panel 278f5d37 A (2026-12-05):
// the texts without "calculator" go with 1.3.2; a new version copies them from 1.3.1, which still says "calcul…"
// (delta council 1.3.2, release engineer). Run after asc-create-and-submit.cjs created the version, before --submit.
//   node scripts/asc-listing-text.cjs            # dry run: shows what changes
//   node scripts/asc-listing-text.cjs --commit   # writes and reads back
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

const path = require("path");
const COMMIT = process.argv.includes("--commit");
const LOC = { "en-US": "en", "pt-BR": "pt", "es-ES": "es", "es-MX": "es", "fr-FR": "fr", "de-DE": "de", it: "it", "it-IT": "it" };
function listing(lang) {
  const src = fs.readFileSync(path.join(__dirname, "..", "store", "listing", lang + ".md"), "utf8");
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(src);
  if (!m) throw new Error(lang + ": no front matter");
  const fm = {};
  for (const line of m[1].split("\n")) { const kv = /^(\w+):\s*"(.*)"\s*$/.exec(line); if (kv) fm[kv[1]] = kv[2].replace(/\\"/g, "\""); }
  const L = { description: m[2].trim() + "\n\n" + (fm.apple_terms || "").replace(/\\n/g, "\n"), keywords: fm.apple_keywords, name: fm.apple_name, subtitle: fm.apple_subtitle };
  const MAX = { description: 4000, keywords: 100, name: 30, subtitle: 30 };
  for (const [k, max] of Object.entries(MAX)) { if (!L[k]) throw new Error(lang + ": missing " + k); if ([...L[k]].length > max) throw new Error(lang + ": " + k + " " + [...L[k]].length + " > " + max); }
  // Apple 3.1.2: the subscription terms and the EULA line (apple_terms, Apple only) must be in the description.
  if (!L.description.includes("stdeula")) throw new Error(lang + ": no EULA line (apple_terms)");
  if (/\b(Android|Google Play)\b/.test(L.description)) throw new Error(lang + ": names Android in the App Store text");
  return L;
}
async function patch(kind, id, attrs, label) {
  const r = await api("/v1/" + kind + "/" + id, "PATCH", { data: { type: kind, id, attributes: attrs } });
  if (r.s >= 300) throw new Error(label + ": " + r.s + " " + JSON.stringify(r.b).slice(0, 300));
  const back = await api("/v1/" + kind + "/" + id);
  const ok = Object.keys(attrs).every((k) => back.b.data.attributes[k] === attrs[k]);
  console.log("  " + label + " read back: " + (ok ? "OK" : "MISMATCH"));
  if (!ok) process.exitCode = 1;
}
(async () => {
  const v = await api("/v1/apps/" + APP_ID + "/appStoreVersions?filter[platform]=IOS&filter[appStoreState]=PREPARE_FOR_SUBMISSION&limit=1");
  const ver = v.b.data && v.b.data[0];
  if (!ver) throw new Error("no version in PREPARE_FOR_SUBMISSION (create it with asc-create-and-submit.cjs first): " + v.s);
  console.log("version", ver.attributes.versionString);
  const l = await api("/v1/appStoreVersions/" + ver.id + "/appStoreVersionLocalizations?limit=50");
  for (const loc of l.b.data) {
    const lang = LOC[loc.attributes.locale];
    if (!lang) { console.log(loc.attributes.locale, "skipped (no listing)"); continue; }
    const L = listing(lang);
    const attrs = {};
    if (loc.attributes.description !== L.description) attrs.description = L.description;
    if (loc.attributes.keywords !== L.keywords) attrs.keywords = L.keywords;
    console.log(loc.attributes.locale + ": " + (Object.keys(attrs).length ? "CHANGE " + Object.keys(attrs).join(", ") : "already current"));
    if (COMMIT && Object.keys(attrs).length) await patch("appStoreVersionLocalizations", loc.id, attrs, loc.attributes.locale);
  }
  // Name and subtitle live on the app info that is still editable (the one not READY_FOR_SALE).
  const infos = await api("/v1/apps/" + APP_ID + "/appInfos");
  const info = (infos.b.data || []).find((i) => !["READY_FOR_DISTRIBUTION", "READY_FOR_SALE"].includes(i.attributes.appStoreState || i.attributes.state));
  if (!info) { console.log("app info: no editable one (name/subtitle unchanged)"); }
  else {
    const il = await api("/v1/appInfos/" + info.id + "/appInfoLocalizations?limit=50");
    for (const loc of il.b.data) {
      const lang = LOC[loc.attributes.locale]; if (!lang) continue;
      const L = listing(lang); const attrs = {};
      // The App Store name changes only with --with-name: item 77 / panel 278f5d37 approved the subtitle, not the name.
      if (process.argv.includes("--with-name") && loc.attributes.name !== L.name) attrs.name = L.name;
      if (loc.attributes.subtitle !== L.subtitle) attrs.subtitle = L.subtitle;
      console.log("app info " + loc.attributes.locale + ": " + (Object.keys(attrs).length ? "CHANGE " + Object.keys(attrs).join(", ") : "already current"));
      if (COMMIT && Object.keys(attrs).length) await patch("appInfoLocalizations", loc.id, attrs, "app info " + loc.attributes.locale);
    }
  }
  if (!COMMIT) console.log("DRY RUN — nothing written.");
})().catch((e) => { console.error(String(e.message || e)); process.exit(1); });
