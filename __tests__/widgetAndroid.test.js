'use strict';
// Widget package C (Android, docs/specs/widget-plano.md section 3.5, R7, R12, R13; WG-22, WG-29, WG-30, WG-31, WG-35,
// WG-38): the AppWidgetProvider's repeatable setup, its generated colours / strings / icons, the delivery of a tap
// (queue first, unique expedited work, immutable explicit PendingIntents) and the native module's contract. The
// behaviour on a phone is proved on the emulators (docs/evidence, not committed).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const KT = 'modules/dt-widget/android/src/main/java/expo/modules/dtwidget';
const RES = 'modules/dt-widget/android/src/main/res';
const LANGS = ['en', 'es', 'pt', 'fr', 'de', 'it'];

test('the generated resources are in the repo and up to date with theme.js and translations.js (WG-29, WG-30)', () => {
  const { render, RES: dir } = require('../scripts/widget-android-resources.cjs');
  const files = render();
  assert.ok(Object.keys(files).length >= 20);
  for (const [rel, content] of Object.entries(files)) assert.equal(fs.readFileSync(path.join(dir, rel), 'utf8'), content, rel);
});

test('colours: values/ is the light palette of lib/theme.js, values-night/ the dark one, dt_l_ / dt_d_ the two fixed ones (R13)', () => {
  const theme = read('lib/theme.js');
  const grab = (block) => { const o = {}; for (const m of block.matchAll(/\b(raised|well|line|ink|ink2|ink3|onInk|data|ok|attention):\s*'(#[0-9A-Fa-f]{6})'/g)) if (!o[m[1]]) o[m[1]] = m[2].toUpperCase(); return o; };
  const light = grab(theme.slice(theme.indexOf('export const LIGHT'), theme.indexOf('export const DARK')));
  const dark = grab(theme.slice(theme.indexOf('export const DARK'), theme.indexOf('export const DARK') + 6000));
  const parse = (xml) => { const o = {}; for (const m of xml.matchAll(/<color name="(\w+)">#FF([0-9A-F]{6})<\/color>/g)) o[m[1]] = '#' + m[2]; return o; };
  const day = parse(read(`${RES}/values/dt_widget_colors.xml`));
  const night = parse(read(`${RES}/values-night/dt_widget_colors.xml`));
  for (const k of Object.keys(light)) {
    assert.equal(day[`dt_${k}`], light[k], `dt_${k}`);
    assert.equal(night[`dt_${k}`], dark[k], `night dt_${k}`);
    assert.equal(day[`dt_l_${k}`], light[k], `dt_l_${k}`);
    assert.equal(day[`dt_d_${k}`], dark[k], `dt_d_${k}`);
  }
  assert.equal(Object.keys(light).length, 10);
});

test('strings: the neutral state, the gallery name and description and "not concluded yet" exist in all six languages (WG-30)', () => {
  const dirs = { en: 'values', es: 'values-es', pt: 'values-pt', fr: 'values-fr', de: 'values-de', it: 'values-it' };
  const { translations } = require('./helpers/translations').load();
  for (const l of LANGS) {
    const xml = read(`${RES}/${dirs[l]}/dt_widget_strings.xml`);
    for (const k of ['dt_widget_gallery_name', 'dt_widget_gallery_desc', 'dt_widget_neutral_title', 'dt_widget_neutral_body', 'dt_widget_busy']) assert.match(xml, new RegExp(`name="${k}"`), `${l} ${k}`);
    assert.ok(translations[l].widget_busy && translations[l].widget_neutral_body, l);
  }
});

test('the manifest: one provider for home and lock screen, the tap receiver private (R7, R12, WG-22, WG-38)', () => {
  const m = read('modules/dt-widget/android/src/main/AndroidManifest.xml');
  const provider = m.slice(m.indexOf('DtWidgetProvider') - 40, m.indexOf('</receiver>'));
  assert.match(provider, /android:exported="true"/);
  for (const a of ['android.appwidget.action.APPWIDGET_UPDATE', 'android.intent.action.TIMEZONE_CHANGED', 'android.intent.action.TIME_SET']) assert.ok(provider.includes(a), a);
  assert.match(provider, /android\.appwidget\.provider/);
  const tap = m.slice(m.indexOf('WidgetActionReceiver') - 40);
  assert.match(tap, /android:exported="false"/);
  assert.doesNotMatch(tap.slice(0, tap.indexOf('/>')), /intent-filter/);
  assert.doesNotMatch(m, /<activity|<service/);
  const info = read(`${RES}/xml/dt_widget_info.xml`);
  assert.match(info, /android:widgetCategory="home_screen\|keyguard"/);
  assert.match(info, /android:targetCellWidth="2"/);
  assert.match(info, /android:resizeMode="horizontal\|vertical"/);
});

test('the module: autolinked, the five functions of the contract, one native name for both platforms', () => {
  const cfg = require('../modules/dt-widget/expo-module.config.json');
  assert.deepEqual(cfg.android.modules, ['expo.modules.dtwidget.DtWidgetModule']);
  const kt = read(`${KT}/DtWidgetModule.kt`);
  assert.match(kt, /Name\("DtWidget"\)/);
  for (const f of ['writeSnapshot', 'clear', 'setBusy', 'readQueue', 'done']) assert.match(kt, new RegExp(`Function\\("${f}"\\)`), f);
  assert.match(read('modules/dt-widget/ios/DtWidgetModule.swift'), /Name\("DtWidget"\)/);
});

test('a tap (R7): queue to disk first, one unique expedited work item with a normal fallback, the headless task by name', () => {
  const rec = read(`${KT}/WidgetActionReceiver.kt`);
  assert.ok(rec.indexOf('WidgetStore.enqueue') > 0 && rec.indexOf('WidgetStore.enqueue') < rec.indexOf('WidgetActionWorker.enqueue'), 'queue before work');
  assert.match(rec, /tapMs \+ BUSY_MS/);
  assert.match(read('modules/dt-widget/index.js'), /HEADLESS_TASK = 'DoseTraceWidgetAction'/);
  assert.doesNotMatch(rec, /startActivity|FLAG_ACTIVITY/); // never an activity from the receiver
  const w = read(`${KT}/WidgetActionWorker.kt`);
  assert.match(w, /enqueueUniqueWork\(id, ExistingWorkPolicy\.KEEP/);
  assert.match(w, /setExpedited\(OutOfQuotaPolicy\.RUN_AS_NON_EXPEDITED_WORK_REQUEST\)/);
  assert.match(w, /TASK_KEY = "DoseTraceWidgetAction"/);
  assert.match(w, /getForegroundInfo/); // Android 11 and older run an expedited item as a foreground service
  // The JS timers stop with the task, so the worker holds it until the refresh that shows the result wrote its snapshot.
  assert.match(w, /WidgetStore\.snapshotWrites == writesBefore/);
  assert.match(read(`${KT}/WidgetStore.kt`), /snapshotWrites\+\+/);
  // ...and the JS task itself refreshes the widget after a drain (the debounced timer would stop with the task).
  assert.match(read('lib/widgetRuntime.js'), /const done = await drainWidgetQueueNow\(\); if \(done && done\.length\) await refreshWidgetNow\(\);/);
});

test('the PendingIntents are explicit and immutable, with one data URI per widget and action; "open" goes only to our package (R7, WG-34)', () => {
  const r = read(`${KT}/WidgetRenderer.kt`);
  assert.doesNotMatch(r, /FLAG_MUTABLE/);
  assert.equal((r.match(/PendingIntent\.FLAG_IMMUTABLE/g) || []).length, 2);
  assert.match(r, /Intent\(s\.c, WidgetActionReceiver::class\.java\)/);
  assert.match(r, /dtwidget:\/\/tap\/\$\{s\.widgetId\}\/\$name/);
  assert.match(r, /setPackage\(c\.packageName\)/);
  assert.match(r, /PendingIntent\.getActivity/);
});

test('the neutral state: unknown version, empty entries, past the horizon, another time zone, redraw on zone and clock change (R10, R12, WG-26)', () => {
  const r = read(`${KT}/WidgetRenderer.kt`);
  assert.match(r, /SUPPORTED = 1/);
  assert.match(r, /horizon <= now/);
  assert.match(r, /entries\.length\(\) == 0/);
  assert.match(r, /sameZone/);
  const p = read(`${KT}/DtWidgetProvider.kt`);
  for (const a of ['ACTION_TIMEZONE_CHANGED', 'ACTION_TIME_CHANGED', 'ACTION_REDRAW']) assert.ok(p.includes(a), a);
  assert.match(p, /onAppWidgetOptionsChanged/);
  const s = read(`${KT}/WidgetStore.kt`);
  assert.match(s, /fun clear\(c: Context\): Boolean = synchronized\(lock\) \{ prefs\(c\)\.edit\(\)\.clear\(\)\.commit\(\) \}/); // snapshot, queue and flags together
});

test('the renderer reads only fields of the frozen contract (WG-23) and carries no user-facing literal or colour of its own', () => {
  const { ALLOW } = require('../lib/widgetSchema');
  const r = read(`${KT}/WidgetRenderer.kt`);
  const known = new Set([...Object.keys(ALLOW.view), ...Object.keys(ALLOW.top || {}), ...Object.keys(ALLOW.entry || {}), ...Object.keys(ALLOW.action || {}), ...Object.keys(ALLOW.q || {}), ...Object.keys(ALLOW.row || {}), ...Object.keys(ALLOW.level || {}), ...Object.keys(ALLOW.button || {}), ...Object.keys(ALLOW.lock || {}), ...Object.keys(ALLOW.neutral || {}),
    'view', 'entries', 'actions', 'lock', 'from', 'url', 'mode', 'q', 'neutral', 'title', 'body', 'tz', 'theme', 'v', 'horizonMs', 'busyText', 'owner', 'secret', 'rowLabel']);
  const used = [...r.matchAll(/(?:str|optString|optJSONObject|optJSONArray|optInt|optLong|optDouble|optBoolean)\("(\w+)"/g)].map((m) => m[1]);
  assert.ok(used.length > 40);
  for (const f of used) assert.ok(known.has(f), `renderer reads "${f}", not in the contract`);
  for (const f of ['WidgetRenderer.kt', 'WidgetPaint.kt', 'WidgetStore.kt', 'DtWidgetModule.kt', 'DtWidgetProvider.kt', 'WidgetActionReceiver.kt', 'WidgetActionWorker.kt']) {
    const src = read(`${KT}/${f}`);
    assert.doesNotMatch(src, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u, f);
    assert.doesNotMatch(src, /Color\.parseColor\("#|0x[Ff][Ff][0-9A-Fa-f]{6}/, `${f}: a hard-coded colour`);
  }
  // Text shown comes from the snapshot or the generated resources, never a quoted word of ours.
  for (const call of r.match(/(?:setTextViewText|rv\.text)\([^;\n]*/g)) assert.doesNotMatch(call.replace(/\b(?:str|optString)\("\w+"\)/g, '').replace(/\?: ""/g, ''), /"[A-Za-z]{3,}/, call);
});

test('the layouts use only colour resources (both themes) and RemoteViews-safe views (WG-29, WG-31)', () => {
  const dir = path.join(root, RES, 'layout');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.xml'));
  assert.deepEqual(files.map((f) => f.replace('.xml', '')).sort(), ['dt_w_done', 'dt_w_level_m', 'dt_w_level_m1', 'dt_w_level_s', 'dt_w_lock', 'dt_w_msg', 'dt_w_msg_s', 'dt_w_next_m', 'dt_w_next_s', 'dt_w_preview', 'dt_w_short_m', 'dt_w_short_s', 'dt_w_today_m', 'dt_w_today_s', 'dt_w_vial_m', 'dt_w_vial_s']);
  const allowed = new Set(['FrameLayout', 'LinearLayout', 'RelativeLayout', 'TextView', 'ImageView', 'ProgressBar', 'Button', 'ImageButton']);
  const ids = new Set();
  for (const f of files) {
    const xml = fs.readFileSync(path.join(dir, f), 'utf8');
    assert.doesNotMatch(xml, /#[0-9A-Fa-f]{3,8}\b/, `${f}: a literal colour`);
    assert.doesNotMatch(xml, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u, f);
    assert.match(xml, /android:id="@\+id\/root"/);
    assert.match(xml, /android:id="@\+id\/bg"/);
    for (const m of xml.matchAll(/<(\w+)[\s>]/g)) assert.ok(allowed.has(m[1]), `${f}: ${m[1]} is not a RemoteViews view`);
    for (const m of xml.matchAll(/@\+id\/(\w+)/g)) ids.add(m[1]);
  }
  const r = read(`${KT}/WidgetRenderer.kt`);
  for (const m of r.matchAll(/R\.id\.(\w+)/g)) assert.ok(ids.has(m[1]), `R.id.${m[1]} is in no layout`);
  for (const m of r.matchAll(/R\.layout\.(\w+)/g)) assert.ok(files.includes(m[1] + '.xml'), m[1]);
});

test('the icons are the approved monoline set, vector, white strokes tinted at run time (WG-31)', () => {
  const { ICONS } = require('../scripts/widget-android-resources.cjs');
  assert.deepEqual(Object.keys(ICONS).sort(), ['check', 'curve', 'drop', 'food', 'list', 'lock', 'star', 'syringe', 'vial']);
  for (const k of Object.keys(ICONS)) assert.match(read(`${RES}/drawable/dt_ic_${k}.xml`), /strokeWidth="70"/);
});

test('app.json needs nothing more for Android: the module is autolinked and the widget adds no config plugin (WG-38)', () => {
  const plugins = require('../app.json').expo.plugins.map((p) => (Array.isArray(p) ? p[0] : p));
  assert.ok(!plugins.some((p) => /widget/i.test(String(p)) && !String(p).includes('apple-targets')));
});

// ---- drawing match (docs/design/widget-dosetrace.html, Android shapes) -----------------------------------------------

test('Doses de hoje rows match the drawing: a done or skipped row is dimmed, a pending status is bold, a skipped row has its own muted mark', () => {
  const xml = read(`${RES}/layout/dt_w_today_m.xml`);
  const r = read(`${KT}/WidgetRenderer.kt`);
  for (let i = 0; i < 4; i++) {
    const tag = (id) => (xml.match(new RegExp(`<TextView android:id="@\\+id/${id}"[^>]*>`)) || [''])[0];
    assert.match(tag(`row${i}_time_d`), /dt_ink2/, `row${i} dim time`);
    assert.match(tag(`row${i}_name_d`), /dt_ink2/, `row${i} dim name`);
    assert.match(tag(`row${i}_status_b`), /textStyle="bold"[^>]*/, `row${i} bold status`);
    assert.match(tag(`row${i}_status_b`), /dt_ink"/, `row${i} bold status is ink`);
    assert.doesNotMatch(tag(`row${i}_status`), /textStyle="bold"/);
    assert.match(xml, new RegExp(`<ImageView android:id="@\\+id/row${i}_skip"[^>]*dt_ink3`), `row${i} skipped mark`);
  }
  for (const k of ['ROW_TIME_D', 'ROW_NAME_D', 'ROW_STATUS_B', 'ROW_SKIP']) assert.match(r, new RegExp(k));
  assert.match(r, /"skipped"/);
});

test('the gallery picker has a preview of the real layout (API 31+) and a picture (older), neither with a word of its own (drawing, WG-30)', () => {
  const info = read(`${RES}/xml/dt_widget_info.xml`);
  assert.match(info, /android:previewLayout="@layout\/dt_w_preview"/);
  assert.match(info, /android:previewImage="@drawable\/dt_preview"/);
  const lay = read(`${RES}/layout/dt_w_preview.xml`);
  assert.doesNotMatch(lay, /android:text="[^@0-9]/);
  assert.match(lay, /android:text="@string\/dt_widget_preview_title"/);
  assert.ok(fs.existsSync(path.join(root, RES, 'drawable-nodpi/dt_preview.png')));
  const { translations } = require('./helpers/translations').load();
  for (const l of LANGS) assert.ok(translations[l].widget_title_next && translations[l].widget_on_syringe, l);
});

test('Nivel estimado small keeps its footnote on one line with the short text of the drawing ("Nao e um exame"), in six languages', () => {
  const { ALLOW } = require('../lib/widgetSchema');
  assert.equal(ALLOW.view.footnoteShort, 's');
  const xml = read(`${RES}/layout/dt_w_level_s.xml`);
  assert.match(xml.match(/<TextView android:id="@\+id\/footnote"[^>]*>/)[0], /maxLines="1"/);
  assert.match(read(`${KT}/WidgetRenderer.kt`), /footnoteShort/);
  const { translations } = require('./helpers/translations').load();
  for (const l of LANGS) assert.ok(translations[l].widget_level_footnote_short && translations[l].widget_level_footnote_short.length < translations[l].widget_level_footnote.length, l);
});

test('the lock layout takes its caption from the snapshot (lock.title), it never cuts a text at a separator', () => {
  const { ALLOW } = require('../lib/widgetSchema');
  assert.equal(ALLOW.lock.title, 's');
  const r = read(`${KT}/WidgetRenderer.kt`);
  assert.doesNotMatch(r, /substringBefore|" · "/);
  assert.match(r, /str\("title"\)/);
});

test('Kotlin: no deprecated Notification.Builder constructor in the worker', () => {
  const w = read(`${KT}/WidgetActionWorker.kt`);
  assert.doesNotMatch(w, /Notification\.Builder\(/);
  assert.match(w, /NotificationCompat\.Builder/);
});

test('Kotlin: the store never hands a nullable String to a parser (the String? warning)', () => {
  const s = read(`${KT}/WidgetStore.kt`);
  for (const m of s.matchAll(/(?:JSONObject|JSONArray)\(prefs\(c\)\.getString\([^\n]*\)\)/g)) assert.match(m[0], /\?: "/, m[0]);
});

test('Doses de hoje rows keep the drawing height (30dp) whatever the widget height, they do not stretch (drawing: .and .dr height 30px)', () => {
  const xml = read(`${RES}/layout/dt_w_today_m.xml`);
  for (let i = 0; i < 4; i++) {
    const tag = xml.match(new RegExp(`<LinearLayout android:id="@\\+id/row${i}"[^>]*>`))[0];
    assert.match(tag, /android:layout_height="30dp"/, `row${i}`);
    assert.doesNotMatch(tag, /layout_weight/, `row${i}`);
  }
});

test('Doses de hoje, discreet row as drawn: the word "Dose" (rowLabel) first, the units small beside it (drawing: Dose + 40 unidades)', () => {
  const r = read(`${KT}/WidgetRenderer.kt`);
  assert.match(r, /name \?: label \?: detail/);
  assert.match(r, /if \(\(name != null \|\| label != null\) && detail != null\)/);
});

test('the pending / skipped mark is a ring, not a disc: the ring is a stroked vector (a tinted stroke-only shape painted a full disc on the phone)', () => {
  const x = read(`${RES}/drawable/dt_shape_ring.xml`);
  assert.match(x, /<vector/);
  assert.match(x, /android:strokeColor="#FFFFFFFF"/);
  assert.match(x, /android:fillColor="#00000000"/);
});

// ── senior review round 4: Android 7-11 launchers, the worker on Android 10-11, the parse cache, the alarm ──────────

test('R4-1: no View.setAlpha through RemoteViews below API 31 (not @RemotableViewMethod: "Problem loading widget" on Android 7-11)', () => {
  for (const f of ['WidgetRenderer.kt', 'WidgetPaint.kt', 'DtWidgetProvider.kt', 'WidgetActionWorker.kt', 'DtWidgetModule.kt']) {
    const lines = read(`${KT}/${f}`).split('\n');
    lines.forEach((ln, i) => {
      if (!/"setAlpha"/.test(ln)) return;
      const guard = lines.slice(Math.max(0, i - 2), i + 1).join('\n');
      assert.match(guard, /SDK_INT >= (?:Build\.VERSION_CODES\.S\b|31)/, `${f}:${i + 1} setAlpha without an SDK_INT >= 31 guard`);
    });
  }
  const p = read(`${KT}/WidgetPaint.kt`);
  const pair = p.slice(p.indexOf('fun pair('), p.indexOf('fun bar('));
  assert.doesNotMatch(pair, /setAlpha|setFloat/);
  // The busy dim below 31 goes through remotable methods only.
  const r = read(`${KT}/WidgetRenderer.kt`);
  assert.match(r, /"setImageAlpha"/);
});

test('R4-2: the worker never declares a foreground service type below API 31 (SystemForegroundService has none: IllegalArgumentException on 10-11)', () => {
  const w = read(`${KT}/WidgetActionWorker.kt`);
  assert.doesNotMatch(w, /FOREGROUND_SERVICE_TYPE_DATA_SYNC/);
  assert.doesNotMatch(w, /ForegroundInfo\(NOTIF_ID, n, /);
  assert.match(w, /ForegroundInfo\(NOTIF_ID, n\)/);
  assert.doesNotMatch(read('modules/dt-widget/android/src/main/AndroidManifest.xml'), /dataSync|foregroundServiceType/);
});

test('R4-4: the renderer keeps no parse cache (nothing survives a clear() or crosses threads)', () => {
  const r = read(`${KT}/WidgetRenderer.kt`);
  assert.doesNotMatch(r, /cacheRaw|cacheObj/);
});

test('R4-5: the redraw alarm is a 60 s window, and the manifest receives ACTION_LOCALE_CHANGED which the provider handles', () => {
  const pr = read(`${KT}/DtWidgetProvider.kt`);
  assert.match(pr, /am\.setWindow\(AlarmManager\.RTC, at, 60_000L?, redrawIntent\(c\)\)/);
  assert.doesNotMatch(pr, /am\.set\(/);
  const m = read('modules/dt-widget/android/src/main/AndroidManifest.xml');
  const filter = m.slice(m.indexOf('<intent-filter>'), m.indexOf('</intent-filter>'));
  assert.match(filter, /android\.intent\.action\.LOCALE_CHANGED/);
  assert.match(pr, /Intent\.ACTION_LOCALE_CHANGED/);
});

test('forced theme -> System: System draws with its own layout ids (aliases), so a launcher never reuses a view painted at run time (R13)', () => {
  // Found on API 28: a launcher that reuses the drawn view of the SAME layout keeps the colours painted at run time (System
  // sets nothing to override them). A throwaway update first does not work: a launcher that is not in front stops listening
  // and the system hands it only the LAST views, so the layout id it compares is the real one. The id itself must differ:
  // System uses an alias of every layout (same XML, another id), forced themes the layout itself.
  const al = read(`${RES}/values/dt_widget_layouts.xml`);
  const layouts = fs.readdirSync(path.join(root, RES, 'layout')).map((f) => f.replace('.xml', '')).filter((n) => n !== 'dt_w_preview');
  assert.equal(layouts.length, 15);
  for (const n of layouts) assert.match(al, new RegExp(`<item name="${n}_sys" type="layout">@layout/${n}</item>`), n);
  assert.equal((al.match(/type="layout"/g) || []).length, layouts.length);
  const p = read(`${KT}/WidgetPaint.kt`);
  assert.match(p, /fun views\(layout: Int\): RemoteViews/);
  for (const n of layouts) assert.match(p, new RegExp(`R\\.layout\\.${n} -> R\\.layout\\.${n}_sys`), n);
  assert.match(p, /if \(forced != 0\) layout else when \(layout\)/);
  // nothing in the renderer builds a RemoteViews of a layout by itself, and no throwaway / swap machinery is left
  const r = read(`${KT}/WidgetRenderer.kt`);
  assert.doesNotMatch(r, /RemoteViews\(c\.packageName/);
  assert.match(r, /fun rv\(layout: Int\) = look\.views\(layout\)/);
  assert.match(r, /look\.views\(if \(medium\) R\.layout\.dt_w_msg else R\.layout\.dt_w_msg_s\)/);
  assert.match(r, /s\.rv\(if \(s\.medium\) R\.layout\.dt_w_msg else R\.layout\.dt_w_msg_s\)/);
  assert.doesNotMatch(r, /postDelayed|LOOK_SWAP_MS|lastLook/);
  assert.doesNotMatch(read(`${KT}/WidgetStore.kt`), /lastLook|dt_widget_look/);
  // the system palette is never baked at run time: a phone flip with the widget on screen must still repaint by itself
  assert.match(p, /fun text\(rv: RemoteViews, role: String, vararg ids: Int\) \{ if \(forced != 0\)/);
});

test('the message button is a pill that fits its text in medium and larger widgets; only the small message layout makes it full width, up to 2 lines (approved design)', () => {
  const btn = (n) => read(`${RES}/layout/${n}.xml`).match(/<FrameLayout android:id="@\+id\/btn"[^>]*>/)[0];
  assert.match(btn('dt_w_msg'), /android:layout_width="wrap_content"/);
  assert.match(btn('dt_w_msg'), /android:layout_height="40dp"/);
  assert.match(read(`${RES}/layout/dt_w_msg.xml`), /android:id="@\+id\/btn_text"[^>]*android:layout_width="wrap_content"[^>]*android:maxLines="1"/);
  assert.match(btn('dt_w_msg_s'), /android:layout_width="match_parent"/);
  assert.match(read(`${RES}/layout/dt_w_msg_s.xml`), /android:id="@\+id\/btn_text"[^>]*android:maxLines="2"/);
  // the provider picks the small one only below the medium breakpoint
  const r = read(`${KT}/WidgetRenderer.kt`);
  assert.match(r, /val medium = wDp >= 220/);
  assert.match(r, /if \(s\.medium\) R\.layout\.dt_w_msg else R\.layout\.dt_w_msg_s/);
});

test('the small message widget header (lbl) may take up to 2 lines and keeps autoSize, so the German "Geschaetzter Spiegel" is not cut with an ellipsis (same as the iPhone small title)', () => {
  const xml = read(`${RES}/layout/dt_w_msg_s.xml`);
  const lbl = xml.match(/<TextView android:id="@\+id\/lbl"[^>]*>/)[0];
  assert.match(lbl, /android:maxLines="2"/);
  assert.match(lbl, /android:autoSizeTextType="uniform"/);
  assert.match(lbl, /android:layout_width="0dp"/);
  // the medium message layout keeps its single-line header
  assert.match(read(`${RES}/layout/dt_w_msg.xml`).match(/<TextView android:id="@\+id\/lbl"[^>]*>/)[0], /android:maxLines="1"/);
});

const WRAP_OK = new Set(['dt_w_msg:btn_text', 'dt_w_vial_s:remaining', 'dt_w_level_s:chip']);
test('small (2x2) layouts and the message layout shrink their texts first (autoSize, legible minimum) and keep the ellipsis only for what does not fit even at the minimum (and Android 7, with no autoSize); no autoSize field has a wrap_content width', () => {
  for (const n of ['dt_w_msg', 'dt_w_msg_s', 'dt_w_next_s', 'dt_w_today_s', 'dt_w_vial_s', 'dt_w_level_s', 'dt_w_short_s']) {
    const xml = read(`${RES}/layout/${n}.xml`);
    const tags = xml.match(/<TextView [^>]*>/g);
    assert.ok(tags.length > 0, n);
    for (const t of tags) {
      assert.match(t, /android:ellipsize="end"/, `${n}: ${t.slice(0, 60)} needs the ellipsis next to autoSize`);
      const id = t.match(/@\+id\/(\w+)/)[1];
      // wrap_content stays only where the shape hugs the text (the message pill, the chip) or the next sibling takes the rest of the row (vial number)
      if (!WRAP_OK.has(`${n}:${id}`)) assert.doesNotMatch(t, /android:layout_width="wrap_content"/, `${n}:${id} autoSize needs a bounded width`);
      assert.match(t, /android:autoSizeTextType="uniform"/, `${n}: ${t.slice(0, 60)}`);
      const max = parseFloat(t.match(/autoSizeMaxTextSize="([\d.]+)dp"/)[1]);
      const min = parseFloat(t.match(/autoSizeMinTextSize="([\d.]+)dp"/)[1]);
      assert.equal(max, parseFloat(t.match(/android:textSize="([\d.]+)dp"/)[1]), `${n}: max = the approved size`);
      assert.ok(min >= 9 || min === max, `${n}: min ${min}dp is not legible`);
    }
  }
});

test('an "open" decided by the drain opens the app at the tap link, once: the item is removed first, then the app starts at its url (after 7dec0095)', () => {
  const KTD = 'modules/dt-widget/android/src/main/java/expo/modules/dtwidget';
  const mod = read(`${KTD}/DtWidgetModule.kt`);
  const done = mod.slice(mod.indexOf('Function("done")'));
  assert.match(done, /outcome == "open"/);
  assert.match(done, /WidgetStore\.urlOf\(c, id\)/);
  assert.ok(done.indexOf('WidgetStore.done(c, id)') > 0 && done.indexOf('WidgetStore.done(c, id)') < done.indexOf('startActivity'), 'out of the queue before the app opens: a second drain cannot open it again');
  assert.match(mod, /Intent\.ACTION_VIEW[\s\S]{0,120}setPackage\(c\.packageName\)/); // only our own app answers
  assert.match(read(`${KTD}/WidgetStore.kt`), /fun urlOf\(/);
  const rec = read(`${KTD}/WidgetActionReceiver.kt`);
  assert.match(rec, /put\("url"/); // the tap carries the link the app opens on 'open'
  assert.match(read(`${KTD}/WidgetRenderer.kt`), /putExtra\("url"/);
  assert.doesNotMatch(rec, /startActivity/); // still never from the receiver
});

// Found on the API 28 and API 30 emulators 2026-12-17: the picker showed an empty circle for the widget. Android 11 and
// older ignore previewLayout and draw previewImage; a layer-list with a white vector syringe is not drawn by their
// launcher. The picture must be a real raster file (PNG), light and dark, with the right PNG signature.
test('previewImage is a raster PNG that exists in drawable-nodpi and drawable-night-nodpi (picker on Android 11 and older)', () => {
  const info = read(`${RES}/xml/dt_widget_info.xml`);
  assert.match(info, /android:previewImage="@drawable\/dt_preview"/);
  assert.ok(!fs.existsSync(path.join(root, RES, 'drawable/dt_preview.xml')), 'no XML drawable named dt_preview');
  for (const d of ['drawable-nodpi', 'drawable-night-nodpi']) {
    const buf = fs.readFileSync(path.join(root, RES, d, 'dt_preview.png'));
    assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', d);
    assert.ok(buf.length > 2000, `${d} is a real picture`);
    assert.equal(buf.readUInt32BE(16), buf.readUInt32BE(20), `${d} is square`);
  }
});
