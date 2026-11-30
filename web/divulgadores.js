/* Partner program page: /divulgadores (pt) and /affiliates (en, and es, fr, de, it by the site language switcher). Spec docs/specs/divulgadores.md DV2-DV5, design
   docs/specs/desenhos/divulgadores.html (approved, decision 95).
   Personal invite: /divulgadores#i=<token>. The token stays after "#" (never in a URL a server sees, a log or a
   referrer) and goes only in the body of POST /api/creator. A valid invite shows "Olá, <nome>" and the button
   "Quero ser divulgador DoseTrace"; the tap records the acceptance and shows the next steps (the sign-up of today,
   /criador/convite#<token>). A wrong or expired invite leaves the public page as it is, with no reason. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) { module.exports = api; return; }
  root.DTPartner = api;
  var go = function () { try { api.start(window); } catch (e) {} };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var TOKEN_RE = /^#i=([A-Za-z0-9_-]{40,64})$/;
  function parseInvite(hash) { var m = TOKEN_RE.exec(String(hash || '')); return m ? m[1] : null; }
  function signupLink(token) { return '/criador/convite#' + token; }

  /* The page speaks the six site languages (the switcher sets html lang); any other language reads English. */
  var LOC = { pt: 'pt-BR', en: 'en-US', es: 'es-ES', fr: 'fr-FR', de: 'de-DE', it: 'it-IT' };
  function langOf(code) { var l = String(code || '').slice(0, 2).toLowerCase(); return LOC[l] ? l : 'en'; }
  var TXT = {
    pt: { hi: 'Olá, {n}', for_you: 'Este convite é para você.', valid: 'Ele vale até {d}.', thanks: 'Obrigado, {n}.', received: 'Recebemos o seu aceite em {d}, às {t}.', fine: 'O cadastro fica salvo neste aparelho enquanto o convite valer, até {d}.', copied: 'Copiado', month: 'mês', thousand: ' mil', title: 'Programa de divulgadores DoseTrace', currency: 'Moeda', chart: 'Exemplo de ganhos por mês' },
    en: { hi: 'Hi, {n}', for_you: 'This invitation is for you.', valid: 'It is valid until {d}.', thanks: 'Thank you, {n}.', received: 'We received your acceptance on {d} at {t}.', fine: 'Your sign-up is saved on this device while the invitation is valid, until {d}.', copied: 'Copied', month: 'month', thousand: 'k', title: 'DoseTrace Affiliate program', currency: 'Currency', chart: 'Example earnings per month' },
    es: { hi: 'Hola, {n}', for_you: 'Esta invitación es para ti.', valid: 'Es válida hasta el {d}.', thanks: 'Gracias, {n}.', received: 'Recibimos tu aceptación el {d}, a las {t}.', fine: 'El registro queda guardado en este dispositivo mientras la invitación sea válida, hasta el {d}.', copied: 'Copiado', month: 'mes', thousand: 'k', title: 'Programa de afiliados DoseTrace', currency: 'Moneda', chart: 'Ejemplo de ganancias por mes' },
    fr: { hi: 'Bonjour, {n}', for_you: 'Cette invitation est pour vous.', valid: 'Elle est valable jusqu’au {d}.', thanks: 'Merci, {n}.', received: 'Nous avons reçu votre acceptation le {d}, à {t}.', fine: 'Votre inscription reste enregistrée sur cet appareil tant que l’invitation est valable, jusqu’au {d}.', copied: 'Copié', month: 'mois', thousand: 'k', title: 'Programme d’affiliation DoseTrace', currency: 'Devise', chart: 'Exemple de gains par mois' },
    de: { hi: 'Hallo, {n}', for_you: 'Diese Einladung ist für dich.', valid: 'Sie gilt bis zum {d}.', thanks: 'Danke, {n}.', received: 'Wir haben deine Zusage am {d} um {t} erhalten.', fine: 'Deine Anmeldung bleibt auf diesem Gerät gespeichert, solange die Einladung gilt, bis zum {d}.', copied: 'Kopiert', month: 'Monat', thousand: 'k', title: 'DoseTrace Affiliate-Programm', currency: 'Währung', chart: 'Beispiel für Einnahmen pro Monat' },
    it: { hi: 'Ciao, {n}', for_you: 'Questo invito è per te.', valid: 'È valido fino al {d}.', thanks: 'Grazie, {n}.', received: 'Abbiamo ricevuto la tua accettazione il {d} alle {t}.', fine: 'L’iscrizione resta salvata su questo dispositivo finché l’invito è valido, fino al {d}.', copied: 'Copiato', month: 'mese', thousand: 'k', title: 'Programma di affiliazione DoseTrace', currency: 'Valuta', chart: 'Esempio di guadagni al mese' },
  };
  function tx(lang, k, v) { var s = (TXT[lang] || TXT.en)[k]; Object.keys(v || {}).forEach(function (p) { s = s.split('{' + p + '}').join(v[p]); }); return s; }

  function day(lang, iso) {
    var d = new Date(iso);
    if (isNaN(d)) return '';
    return lang === 'pt' ? d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
      : d.toLocaleDateString(LOC[lang] || 'en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  }
  function time(lang, iso) {
    var d = new Date(iso);
    return lang === 'en' ? d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : d.toLocaleTimeString(LOC[lang] || 'pt-BR', { hour: '2-digit', minute: '2-digit' });
  }
  /* The "Olá" card above the title. */
  function hello(lang, name, expires) {
    lang = langOf(lang);
    return { name: tx(lang, 'hi', { n: name }), sub: tx(lang, 'for_you') + (expires ? ' ' + tx(lang, 'valid', { d: day(lang, expires) }) : '') };
  }
  /* After the tap. */
  function thanks(lang, name, acceptedAt, expires) {
    lang = langOf(lang);
    return { h1: tx(lang, 'thanks', { n: name }), when: acceptedAt ? tx(lang, 'received', { d: day(lang, acceptedAt), t: time(lang, acceptedAt) }) : '', fine: expires ? tx(lang, 'fine', { d: day(lang, expires) }) : '' };
  }

  /* POST /api/creator with the token in the body. The answer, or null for anything but 200 (the public page stays). */
  function call(fetchFn, op, token) {
    try {
      return fetchFn('/api/creator', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op: op, token: token }), credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' })
        .then(function (r) { return r.status === 200 ? r.json() : null; }, function () { return null; })
        .then(function (j) { return j && typeof j === 'object' ? j : null; }, function () { return null; });
    } catch (e) { return Promise.resolve(null); }
  }

  /* ------------------------------------------------------------ earnings example (the approved calculator) */
  var EACH = { brl: 14.90 * 0.85 * 0.35, usd: 4.99 * 0.85 * 0.35 };
  function money(cur, lang, v) {
    var o = { minimumFractionDigits: v < 100 ? 2 : 0, maximumFractionDigits: v < 100 ? 2 : 0 };
    if (lang === 'pt' || lang === 'en') return cur === 'brl' ? 'R$ ' + v.toLocaleString('pt-BR', o) : 'US$ ' + v.toLocaleString('en-US', o);
    return (cur === 'brl' ? 'R$ ' : 'US$ ') + v.toLocaleString(LOC[lang] || 'en-US', o);
  }
  function niceStep(x) { var p = Math.pow(10, Math.floor(Math.log10(x || 1))), f = x / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; }

  function start(win) {
    var doc = win.document, html = doc.documentElement;
    var $ = function (id) { return doc.getElementById(id); };
    function lang() { return langOf(html.lang); }
    var cur = null;
    function css(n) { return win.getComputedStyle(html).getPropertyValue(n).trim(); }
    function setPressed() { var c = cur || (lang() === 'pt' ? 'brl' : 'usd'); $('cur-brl').setAttribute('aria-pressed', String(c === 'brl')); $('cur-usd').setAttribute('aria-pressed', String(c === 'usd')); }
    function draw() {
      var range = $('subs'); if (!range) return;
      var l = lang(), c = cur || (l === 'pt' ? 'brl' : 'usd'), n = +range.value, e = EACH[c], months = [], total = 0;
      for (var m = 1; m <= 12; m++) { var v = n * m * e; months.push(v); total += v; }
      setPressed();
      $('subs-val').textContent = n;
      $('r-month').textContent = money(c, l, months[11]);
      $('r-total').textContent = money(c, l, total);
      $('r-active').textContent = (n * 12).toLocaleString(LOC[l]);
      $('r-each').textContent = money(c, l, e);
      var W = 640, H = 330, L = 64, R = 12, T = 18, B = 40;
      var max = months[11], step = niceStep(max / 4), top = Math.ceil(max / step) * step || 1;
      var accent = css('--accent'), accent2 = css('--accent-2'), line = css('--line'), muted = css('--muted');
      var short = function (v) { var sym = c === 'brl' ? 'R$' : 'US$'; if (v >= 1000) return sym + ' ' + (v / 1000).toLocaleString(LOC[l], { maximumFractionDigits: 1 }) + tx(l, 'thousand'); return sym + ' ' + Math.round(v); };
      var bw = (W - L - R) / 12, s = '<defs><linearGradient id="dvg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + accent2 + '"/><stop offset="1" stop-color="' + accent + '"/></linearGradient></defs>';
      for (var t = 0; t <= top + 1e-9; t += step) { var y = T + (H - T - B) * (1 - t / top); s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '" stroke="' + line + '" stroke-width="1"/><text x="' + (L - 8) + '" y="' + (y + 4) + '" text-anchor="end" font-size="12" font-family="Inter,system-ui" fill="' + muted + '">' + short(t) + '</text>'; }
      months.forEach(function (v, i) { var h = (H - T - B) * (v / top), x = L + i * bw + bw * 0.18, w = bw * 0.64, y = H - B - h; s += '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="6" fill="url(#dvg)"' + (i === 11 ? '' : ' opacity=".82"') + '/><text x="' + (x + w / 2) + '" y="' + (H - B + 18) + '" text-anchor="middle" font-size="12" font-family="Inter,system-ui" fill="' + muted + '">' + (i + 1) + '</text>'; });
      var lx = L + 11 * bw + bw / 2, ly = H - B - (H - T - B) * (months[11] / top) - 10;
      s += '<text x="' + lx + '" y="' + Math.max(ly, T + 12) + '" text-anchor="end" font-size="13" font-weight="700" font-family="Plus Jakarta Sans,system-ui" fill="' + accent + '">' + money(c, l, months[11]) + '</text>';
      s += '<text x="' + ((W + L) / 2) + '" y="' + (H - 4) + '" text-anchor="middle" font-size="12" font-family="Inter,system-ui" fill="' + muted + '">' + tx(l, 'month') + '</text>';
      $('chart').innerHTML = s;
      $('chart').setAttribute('aria-label', tx(l, 'chart'));
      var seg = doc.querySelector('.dv-seg'); if (seg) seg.setAttribute('aria-label', tx(l, 'currency'));
      if (doc.title !== tx(l, 'title')) doc.title = tx(l, 'title');
    }
    if ($('subs')) {
      $('subs').addEventListener('input', draw);
      $('cur-brl').addEventListener('click', function () { cur = 'brl'; draw(); });
      $('cur-usd').addEventListener('click', function () { cur = 'usd'; draw(); });
    }
    var copy = $('dv-copy');
    if (copy) copy.addEventListener('click', function () {
      var st = $('dv-status');
      try { win.navigator.clipboard.writeText('hello@dosetrace.io').then(function () { st.textContent = tx(lang(), 'copied'); }, function () {}); } catch (e) {}
    });

    /* ------------------------------------------------------------ personal invite */
    var inv = null;
    function paint() {
      draw();
      if (!inv) return;
      var l = lang(), hh = hello(l, inv.first_name, inv.expires_at);
      $('dv-hello-name').textContent = hh.name;
      $('dv-hello-sub').textContent = hh.sub;
      if (inv.done) {
        var ty = thanks(l, inv.first_name, inv.accepted_at, inv.expires_at);
        $('dv-ty-h1').textContent = ty.h1; $('dv-ty-when').textContent = ty.when; $('dv-ty-fine').textContent = ty.fine;
      }
    }
    function accept(ev) {
      if (ev) ev.preventDefault();
      if (!inv || inv.busy) return;
      inv.busy = true;
      call(win.fetch.bind(win), 'invite_accept', inv.token).then(function (j) {
        inv.busy = false;
        // Not recorded (server not ready): the next steps still open, without the time line.
        if (j && j.accepted_at) inv.accepted_at = j.accepted_at;
        inv.done = true;
        html.classList.add('is-accepted');
        $('dv-start').setAttribute('href', signupLink(inv.token));
        paint();
        try { win.scrollTo(0, 0); } catch (e) {}
      });
    }
    var token = parseInvite(win.location.hash);
    if (token) {
      call(win.fetch.bind(win), 'invite_hello', token).then(function (j) {
        if (!j || !j.first_name) return; // wrong, expired or revoked: the public page, no reason
        inv = { token: token, first_name: String(j.first_name), expires_at: j.expires_at || null, accepted_at: j.accepted_at || null };
        html.classList.add('is-invite');
        doc.querySelectorAll('[data-accept]').forEach(function (b) { b.addEventListener('click', accept); });
        paint();
      });
    }
    /* The sign-up page opens in the language of this page. */
    var startBtn = $('dv-start');
    if (startBtn) startBtn.addEventListener('click', function () { try { win.sessionStorage.setItem('cr_lang', lang()); } catch (e) {} });

    if (win.MutationObserver) new win.MutationObserver(paint).observe(html, { attributes: true, attributeFilter: ['data-theme', 'lang'] });
    try { win.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', draw); } catch (e) {}
    draw();
  }

  return { parseInvite: parseInvite, signupLink: signupLink, hello: hello, thanks: thanks, call: call, start: start, TXT: TXT, langOf: langOf };
});
