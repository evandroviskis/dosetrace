/* DoseTrace site: counts page visits and store-button taps per day and origin (docs/specs/download-page.md).
   Nothing personal leaves the browser: no cookie, no full address, only the referrer's host reduced to a group,
   and the server keeps one counter per day. The founder's own browser is marked "do not count". */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) { module.exports = api; return; }
  root.DTTrack = api;
  /* Home and privacy pages load this with data-auto; the download page starts it itself. */
  var me = typeof document !== 'undefined' && document.currentScript;
  if (me && me.hasAttribute('data-auto')) {
    var go = function () { try { api.start(window); } catch (e) {} };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SOURCES = ['tiktok', 'instagram', 'facebook', 'youtube', 'x', 'reddit', 'threads', 'email', 'site', 'qr'];

  /* Referrer host -> origin group. Same table as api/hit.js. */
  function refGroup(host) {
    host = String(host || '').toLowerCase().replace(/^www\./, '');
    if (!host) return 'direto';
    var has = function (d) { return host === d || host.slice(-(d.length + 1)) === '.' + d; };
    if (has('tiktok.com')) return 'tiktok';
    if (has('instagram.com')) return 'instagram';
    if (has('facebook.com') || has('fb.com')) return 'facebook';
    if (has('youtube.com') || host === 'youtu.be') return 'youtube';
    if (has('x.com') || host === 't.co' || has('twitter.com')) return 'x';
    if (has('reddit.com')) return 'reddit';
    if (has('threads.net') || has('threads.com')) return 'threads';
    if (/(^|\.)google\.[a-z.]+$/.test(host)) return 'google';
    if (has('bing.com')) return 'bing';
    if (has('dosetrace.io')) return 'site';
    return 'outro_site';
  }

  /* Text from the address: lowercase, letters, digits, - and _, at most 32. Anything else is dropped. */
  function clean(v) {
    v = String(v || '').toLowerCase();
    return /^[a-z0-9_-]{1,32}$/.test(v) ? v : '';
  }

  function device(ua, touchPoints) {
    ua = String(ua || '');
    if (/Android/i.test(ua)) return 'android';
    if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)) return 'ios';
    return 'desktop';
  }

  function pageOf(path) {
    path = String(path || '/').replace(/\.html$/, '').replace(/\/+$/, '') || '/';
    if (path === '/' || path === '/index') return '/';
    if (path === '/download') return '/download';
    if (path === '/privacy-policy' || path === '/privacy') return '/privacy';
    return 'outra';
  }

  /* What the visit came from: ?c= creator, else ?src=, else the referrer group. */
  function originOf(params, refHost) {
    var c = clean(params.c) || clean(params.code);
    var src = clean(params.src);
    if (c) return { origin: c, creator: c };
    if (src) return { origin: src, creator: '' };
    return { origin: refGroup(refHost), creator: '' };
  }

  /* Store links carry the origin so the stores report it too (App Store ct, Play referrer). */
  /* With a creator code the Play referrer follows docs/specs/creators-app-side.md AP7, the only shape the app reads:
     utm_source=<platform>&utm_medium=creator&utm_campaign=<creator>&utm_content=<CODE>. */
  function storeLinks(origin, cmp, code, creator, src) {
    var o = clean(origin) || 'site';
    var ios = 'https://apps.apple.com/app/apple-store/id6761788157?pt=117222982&ct=' + o + '&mt=8';
    var ref = 'utm_source=' + o;
    if (clean(cmp)) ref += '&utm_campaign=' + clean(cmp);
    if (code && /^[A-Za-z0-9_-]{1,32}$/.test(code)) {
      ref = 'utm_source=' + (clean(src) || 'site') + '&utm_medium=creator&utm_campaign=' + (clean(creator) || o) + '&utm_content=' + code;
    }
    var play = 'https://play.google.com/store/apps/details?id=io.outcom.dosetrace&referrer=' + encodeURIComponent(ref);
    return { ios: ios, android: play };
  }

  function counts(storage) {
    try { return storage.getItem('dt_nocount') !== '1'; } catch (e) { return true; }
  }

  function body(page, event, o, params, refHost, dev) {
    return JSON.stringify({
      p: page, e: event,
      src: o.creator ? '' : clean(params.src),
      ref: o.creator || clean(params.src) ? '' : String(refHost || '').toLowerCase().slice(0, 64),
      c: o.creator, cmp: clean(params.cmp), d: dev
    });
  }

  function start(win) {
    var doc = win.document, loc = win.location;
    var q = {};
    try { new win.URLSearchParams(loc.search).forEach(function (v, k) { q[k] = v; }); } catch (e) {}
    var refHost = '';
    try { refHost = doc.referrer ? new win.URL(doc.referrer).hostname : ''; } catch (e) {}
    if (refHost === loc.hostname) refHost = 'dosetrace.io';
    var page = pageOf(loc.pathname);
    var o = originOf(q, refHost);
    var dev = device(win.navigator.userAgent, win.navigator.maxTouchPoints || 0);
    var on = counts(win.localStorage);

    function send(event) {
      if (!on || !win.navigator.sendBeacon) return;
      try {
        win.navigator.sendBeacon('/api/hit', new win.Blob([body(page, event, o, q, refHost, dev)], { type: 'text/plain' }));
      } catch (e) {}
    }

    var seen = 'dt_v' + page;
    var first = true;
    try { first = win.sessionStorage.getItem(seen) !== '1'; win.sessionStorage.setItem(seen, '1'); } catch (e) {}
    if (first) send('visit');

    var links = storeLinks(o.origin, q.cmp, '');
    doc.querySelectorAll('a[href*="apps.apple.com"], a[href*="play.google.com"]').forEach(function (a) {
      var isIos = a.href.indexOf('apps.apple.com') > -1;
      a.href = isIos ? links.ios : links.android;
      a.addEventListener('click', function () { send(isIos ? 'click_ios' : 'click_android'); });
    });

    /* Website session, painel-site.md CC-7: the creator's code of this visit goes with "Minha conta" to the
       site-with-login, which records it like the app (source "link"). o.creator is already cleaned to [a-z0-9_-]. */
    if (o.creator) {
      // Language addresses link to /app?lang=<code> (scripts/site-langs.cjs); the code goes after it.
      doc.querySelectorAll('a.account-btn[href^="/app"]').forEach(function (a) {
        var h = a.getAttribute('href');
        if (h !== '/app' && !/^\/app\?lang=[a-z]{2}$/.test(h)) return;
        a.setAttribute('href', h + (h.indexOf('?') < 0 ? '?' : '&') + 'c=' + encodeURIComponent(o.creator.toUpperCase()));
      });
    }

    return {
      page: page, origin: o, device: dev, counting: on,
      setCode: function (code) {
        var l = storeLinks(o.origin, q.cmp, code, o.creator, q.src);
        doc.querySelectorAll('a[href*="play.google.com"]').forEach(function (a) { a.href = l.android; });
      }
    };
  }

  return { refGroup: refGroup, clean: clean, device: device, pageOf: pageOf, originOf: originOf,
           storeLinks: storeLinks, counts: counts, body: body, start: start, SOURCES: SOURCES };
});
