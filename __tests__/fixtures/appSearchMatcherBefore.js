'use strict';
// The place matcher of lib/appSearch.js as it was before the AS-15 speed fix (2026-12-03, commit c6e78854),
// frozen here as the reference: __tests__/appSearchSpeed.test.js proves the fast matcher returns exactly
// the same rows in the same order. Do not edit: it is the "before".
const { norm, queryTokens, GROUP_ORDER } = require('../../lib/appSearch');

function dl(a, b) {
  const m = a.length, n = b.length, d = [];
  for (let i = 0; i <= m; i++) d[i] = [i];
  for (let j = 0; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[m][n];
}

function allowed(tok) { return tok.length >= 9 ? 2 : tok.length >= 4 ? 1 : 0; }

function tokScore(tok, words) {
  let best = 0;
  for (let k = 0; k < words.length; k++) {
    const w = words[k];
    if (w === tok) return 4;
    if (w.indexOf(tok) === 0 && tok.length >= 2) { best = Math.max(best, 3); continue; }
    const al = allowed(tok);
    if (al && best < 1 && Math.abs(w.length - tok.length) <= al + 3) {
      if (dl(tok, w) <= al || (tok.length >= 6 && dl(tok, w.slice(0, tok.length)) <= al)) best = 1;
    }
  }
  return best;
}

function searchPlaces(index, q) {
  const nq = norm(q);
  const toks = queryTokens(q);
  if (!toks.length) return [];
  const hits = [];
  index.rows.forEach((r) => {
    let score = 0, ownStrong = false, titleHit = false, needHit = !r.need;
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      const so = tokScore(t, r.own), sn = tokScore(t, r.name), s = Math.max(so, sn);
      if (!s) return;
      const st = so ? tokScore(t, r.titleWords) : 0;
      if (so >= 3 || st) ownStrong = true;
      if (st) titleHit = true;
      if (r.need && r.need.some((w) => tokScore(t, [norm(w)]) >= 3)) needHit = true;
      score += s;
    }
    if (r.per && !ownStrong) return;
    if (!needHit) return;
    if (titleHit) score += 2;
    if (r.phrases.some((ph) => ph.indexOf(nq) === 0)) score += 3;
    hits.push({ r, score });
  });
  const best = {};
  hits.forEach((h) => { best[h.r.g] = Math.max(best[h.r.g] || 0, h.score); });
  hits.sort((a, b) => {
    const ga = a.r.g, gb = b.r.g;
    if (ga !== gb) return (best[gb] - best[ga]) || (GROUP_ORDER.indexOf(ga) - GROUP_ORDER.indexOf(gb));
    return (b.score - a.score) || (a.r.idx - b.r.idx);
  });
  return hits.map((h) => h.r);
}

module.exports = { dl, tokScore, searchPlaces };
