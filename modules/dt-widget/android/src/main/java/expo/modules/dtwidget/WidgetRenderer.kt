package expo.modules.dtwidget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProviderInfo
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.view.View
import android.widget.RemoteViews
import org.json.JSONArray
import org.json.JSONObject
import java.util.TimeZone

// Draws the widget (docs/specs/widget-snapshot.md): the one snapshot entry in force now, in the layout of its kind and
// size (small 2x2 / medium 4x2, lock screen = time only), or the neutral state. Every text is already written by the app
// in the app language; this file holds no dose rule and no user-facing string of its own (the neutral texts, the gallery
// name and "not concluded yet" come from the generated resources when there is no snapshot).
internal object WidgetRenderer {
  private const val SUPPORTED = 1

  // What the snapshot says for this moment.
  class Shown(
    val snap: JSONObject?, val entry: JSONObject?, val theme: String, val nextFrom: Long,
    val neutralTitle: String, val neutralBody: String, val busyText: String,
  )

  private fun parse(raw: String?): JSONObject? {
    if (raw == null) return null
    return try { JSONObject(raw) } catch (e: Exception) { null }
  }

  // R12: the phone's zone is the one the snapshot was built in (same id, or the same rules under another name).
  private fun sameZone(tz: String): Boolean {
    if (tz.isEmpty()) return false
    val here = TimeZone.getDefault()
    if (here.id == tz) return true
    return try { TimeZone.getTimeZone(tz).let { it.id == tz && it.hasSameRules(here) } } catch (e: Exception) { false }
  }

  fun resolve(c: Context, now: Long): Shown {
    val s = parse(WidgetStore.snapshot(c))
    val okVersion = s != null && s.optInt("v", 0) == SUPPORTED
    val nt = if (okVersion) s!!.optJSONObject("neutral")?.optString("title") else null
    val nb = if (okVersion) s!!.optJSONObject("neutral")?.optString("body") else null
    val title = if (!nt.isNullOrEmpty()) nt else c.getString(R.string.dt_widget_neutral_title)
    val body = if (!nb.isNullOrEmpty()) nb else c.getString(R.string.dt_widget_neutral_body)
    val busy = (if (okVersion) s!!.optString("busyText", "") else "").ifEmpty { c.getString(R.string.dt_widget_busy) }
    val theme = if (okVersion) s!!.optString("theme", "system") else "system"
    val neutral = Shown(s.takeIf { okVersion }, null, theme, 0L, title, body, busy)
    if (!okVersion) return neutral
    val snap = s!!
    val horizon = snap.optLong("horizonMs", 0L)
    val entries = snap.optJSONArray("entries")
    if (!sameZone(snap.optString("tz", "")) || horizon <= now || entries == null || entries.length() == 0) return neutral
    var cur = 0
    var next = 0L
    val list = ArrayList<JSONObject>()
    for (i in 0 until entries.length()) entries.optJSONObject(i)?.let { list.add(it) }
    list.sortBy { it.optLong("from", 0L) }
    if (list.isEmpty()) return neutral
    for (i in list.indices) if (list[i].optLong("from", 0L) <= now) cur = i
    for (i in cur + 1 until list.size) { val f = list[i].optLong("from", 0L); if (f > now) { next = f; break } }
    if (next == 0L) next = horizon
    return Shown(snap, list[cur], theme, next, title, body, busy)
  }

  // The next moment the picture changes by itself (0 = none): the next entry or the horizon, or the end of a "working" flag.
  fun nextChange(c: Context, now: Long): Long {
    val r = resolve(c, now)
    var at = if (r.entry != null) r.nextFrom else 0L
    val b = WidgetStore.busy(c, now)
    if (b.earliest > 0L) { val t = b.earliest + 500L; if (at == 0L || t < at) at = t }
    if (at in 1..now) at = now + 1000L
    return at
  }

  fun update(c: Context, mgr: AppWidgetManager, id: Int) {
    val rv = try { build(c, mgr, id) } catch (e: Throwable) { neutralViews(c, resolve(c, System.currentTimeMillis()), false) }
    try { mgr.updateAppWidget(id, rv) } catch (e: Throwable) { /* the launcher is gone; the next update retries */ }
  }

  private fun build(c: Context, mgr: AppWidgetManager, id: Int): RemoteViews {
    val now = System.currentTimeMillis()
    val opts = mgr.getAppWidgetOptions(id)
    val keyguard = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_HOST_CATEGORY, AppWidgetProviderInfo.WIDGET_CATEGORY_HOME_SCREEN) == AppWidgetProviderInfo.WIDGET_CATEGORY_KEYGUARD
    val wDp = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0)
    val hDp = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0)
    val medium = wDp >= 220
    val r = resolve(c, now)
    val look = Look(c, r.theme)
    val view = r.entry?.optJSONObject("view")
    val s = Ctx(c, id, look, r, view, r.entry?.optJSONObject("actions"), medium, hDp, WidgetStore.busy(c, now))
    if (view == null) return neutralViews(c, r, medium)
    if (keyguard) return lock(s)
    val state = view.optString("state", "ok")
    return when (view.optString("kind")) {
      "next" -> if (state == "done") done(s) else if (state == "ok") next(s) else msg(s)
      "today" -> if (state == "ok") today(s) else msg(s)
      "vial" -> if (state == "ok") vial(s) else msg(s)
      "level" -> if (state == "ok") level(s) else msg(s)
      "shortcuts" -> if (state == "ok") shortcuts(s) else msg(s)
      else -> msg(s)
    }
  }

  // Everything one draw needs.
  class Ctx(
    val c: Context, val widgetId: Int, val look: Look, val shown: Shown, val view: JSONObject?, val actions: JSONObject?,
    val medium: Boolean, val hDp: Int, val busy: WidgetStore.Busy,
  ) {
    val v: JSONObject get() = view ?: JSONObject()
    fun rv(layout: Int) = look.views(layout)
  }

  // ---- taps ---------------------------------------------------------------------------------------------------

  // "Open" taps: the app, at the link (or its front door); only our own package can answer (setPackage). Never started from
  // a receiver.
  private fun openPI(c: Context, url: String?): PendingIntent {
    val i = if (url.isNullOrEmpty()) (c.packageManager.getLaunchIntentForPackage(c.packageName) ?: Intent()) else Intent(Intent.ACTION_VIEW, Uri.parse(url))
    i.setPackage(c.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    return PendingIntent.getActivity(c, 0, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  }

  private fun urlOf(s: Ctx, name: String?): String? = if (name == null) null else s.actions?.optJSONObject(name)?.optString("url")?.takeIf { it.isNotEmpty() }

  // Concluir / Desfazer: a direct tap goes to the queue (explicit, immutable, not exported, one data URI per widget and
  // action); anything else just opens the app at the action's link.
  private fun tapPI(s: Ctx, name: String): PendingIntent {
    val a = s.actions?.optJSONObject(name)
    if (a == null || a.optString("mode") != "direct" || (name != "conclude" && name != "undo")) return openPI(s.c, urlOf(s, name) ?: urlOf(s, "today"))
    val q = a.optJSONObject("q") ?: JSONObject()
    val i = Intent(s.c, WidgetActionReceiver::class.java).setAction(WidgetActionReceiver.ACTION_TAP)
      .setData(Uri.parse("dtwidget://tap/${s.widgetId}/$name"))
      .putExtra("action", name).putExtra("pid", q.optString("pid")).putExtra("day", q.optString("day"))
      .putExtra("ti", q.optInt("ti")).putExtra("slot", q.optLong("slot")).putExtra("undoGen", q.optInt("undoGen")).putExtra("rec", q.optString("rec"))
      .putExtra("owner", s.shown.snap?.optString("owner") ?: "").putExtra("secret", s.shown.snap?.optString("secret") ?: "")
      .putExtra("url", urlOf(s, name) ?: urlOf(s, "today") ?: "")
    return PendingIntent.getBroadcast(s.c, s.widgetId, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  }

  private fun bodyTap(rv: RemoteViews, s: Ctx) {
    val name = if (s.v.optString("kind") == "vial" && urlOf(s, "vial") != null) "vial" else "today"
    rv.setOnClickPendingIntent(R.id.root, openPI(s.c, urlOf(s, name)))
  }

  // ---- small helpers ------------------------------------------------------------------------------------------

  private fun RemoteViews.show(id: Int, on: Boolean) = setViewVisibility(id, if (on) View.VISIBLE else View.GONE)
  private fun RemoteViews.text(id: Int, t: String?) { if (t.isNullOrEmpty()) setViewVisibility(id, View.GONE) else { setTextViewText(id, t); setViewVisibility(id, View.VISIBLE) } }
  private fun JSONObject.str(k: String): String? = if (has(k) && !isNull(k)) optString(k).takeIf { it.isNotEmpty() } else null

  private fun iconRes(name: String?): Int = when (name) {
    "check" -> R.drawable.dt_ic_check; "food" -> R.drawable.dt_ic_food; "drop" -> R.drawable.dt_ic_drop; "vial" -> R.drawable.dt_ic_vial
    "curve" -> R.drawable.dt_ic_curve; "star" -> R.drawable.dt_ic_star; "lock" -> R.drawable.dt_ic_lock; "list" -> R.drawable.dt_ic_list
    else -> R.drawable.dt_ic_syringe
  }

  private fun header(rv: RemoteViews, s: Ctx) {
    s.look.base(rv)
    rv.setImageViewResource(R.id.lbl_icon, iconRes(s.view?.str("icon")))
    rv.setTextViewText(R.id.lbl, s.view?.str("title") ?: "")
  }

  // A filled button (Concluir, See Premium): the label, its icon, and what a tap does. While a tap waits for the app it is
  // dimmed and opens Today; past its time the button gives way to the "not concluded yet" text.
  private fun button(rv: RemoteViews, s: Ctx, id: Int, bg: Int, icon: Int, label: Int, b: JSONObject?, ghost: Boolean) {
    if (b == null) { rv.show(id, false); return }
    rv.show(id, true)
    rv.setTextViewText(label, b.str("label") ?: "")
    rv.setImageViewResource(icon, iconRes(b.str("icon")))
    val role = if (ghost) "ink" else "onInk"
    s.look.tint(rv, if (ghost) "well" else "ink", bg)
    s.look.tint(rv, role, icon); s.look.text(rv, role, label)
    val name = b.optString("action")
    rv.setOnClickPendingIntent(id, if (s.busy.state != 0 && (name == "conclude" || name == "undo")) openPI(s.c, urlOf(s, "today")) else tapPI(s, name))
    dim(rv, s, id, bg, icon, label, role, s.busy.state == 1 && (name == "conclude" || name == "undo"))
  }

  // The "working" dim. View.setAlpha is remotable only from API 31; below it the pieces dim through setImageAlpha and an
  // alpha text colour (both remotable since API 16 / 1). Always set both ways: a redraw reuses the view.
  private fun dim(rv: RemoteViews, s: Ctx, id: Int, bg: Int, icon: Int, label: Int, role: String, on: Boolean) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) { rv.setFloat(id, "setAlpha", if (on) 0.5f else 1f); return }
    val a = if (on) 128 else 255
    rv.setInt(bg, "setImageAlpha", a); rv.setInt(icon, "setImageAlpha", a)
    rv.setTextColor(label, (s.look.color(role) and 0x00FFFFFF) or (a shl 24))
  }

  // After the "working" time with the tap still in the queue: the app has to be opened.
  private fun busyExpired(rv: RemoteViews, s: Ctx, buttonId: Int, textId: Int) {
    val expired = s.busy.state == 2
    if (expired) rv.show(buttonId, false)
    rv.show(textId, expired)
    if (expired) {
      rv.setTextViewText(textId, s.shown.busyText)
      s.look.text(rv, "ink", textId)
      rv.setOnClickPendingIntent(textId, openPI(s.c, urlOf(s, "today")))
    }
  }

  // ---- neutral / message --------------------------------------------------------------------------------------

  fun neutralViews(c: Context, r: Shown, medium: Boolean): RemoteViews {
    val look = Look(c, r.theme)
    val rv = look.views(if (medium) R.layout.dt_w_msg else R.layout.dt_w_msg_s)
    look.base(rv)
    rv.setImageViewResource(R.id.lbl_icon, R.drawable.dt_ic_syringe)
    rv.setTextViewText(R.id.lbl, r.neutralTitle)
    rv.setTextViewText(R.id.body, r.neutralBody)
    look.text(rv, "ink", R.id.body)
    rv.setViewVisibility(R.id.btn, View.GONE)
    rv.setOnClickPendingIntent(R.id.root, openPI(c, null))
    return rv
  }

  private fun msg(s: Ctx): RemoteViews {
    val rv = s.rv(if (s.medium) R.layout.dt_w_msg else R.layout.dt_w_msg_s)
    header(rv, s)
    rv.setTextViewText(R.id.body, s.v.str("body") ?: "")
    s.look.text(rv, "ink", R.id.body)
    val b = s.v.optJSONObject("button")
    button(rv, s, R.id.btn, R.id.btn_bg, R.id.btn_icon, R.id.btn_text, b, false)
    bodyTap(rv, s)
    return rv
  }

  // ---- lock screen: the time of the next dose only (WG-22) ----------------------------------------------------

  private fun lock(s: Ctx): RemoteViews {
    val rv = s.rv(R.layout.dt_w_lock)
    s.look.base(rv)
    rv.setImageViewResource(R.id.lbl_icon, R.drawable.dt_ic_syringe)
    val lk = s.entryLock()
    val time = lk?.str("time")
    // The time is shown big; the caption is the snapshot's own lock title (the label alone when there is no time).
    rv.setTextViewText(R.id.lbl, lk?.str("title") ?: lk?.str("label") ?: "")
    rv.text(R.id.time, time)
    s.look.text(rv, "ink", R.id.time)
    rv.setOnClickPendingIntent(R.id.root, openPI(s.c, null))
    return rv
  }
  private fun Ctx.entryLock(): JSONObject? = shown.entry?.optJSONObject("lock")

  // ---- Proxima dose --------------------------------------------------------------------------------------------

  private fun next(s: Ctx): RemoteViews {
    val v = s.v
    val rv = s.rv(if (s.medium) R.layout.dt_w_next_m else R.layout.dt_w_next_s)
    header(rv, s)
    rv.setTextViewText(R.id.time, v.str("time") ?: "")
    val named = v.str("name")
    rv.text(R.id.when_text, v.str("when"))
    rv.text(R.id.name, named)
    // Discreet: "40 unidades na seringa". Named: the volume line ("0,4 mL · 40 unidades"); `detail` repeats the name then.
    rv.text(R.id.detail, if (named != null) v.str("volume") else v.str("detail"))
    s.look.text(rv, "ink", R.id.time, R.id.name); s.look.text(rv, "ink2", R.id.when_text, R.id.detail)
    if (s.medium) {
      button(rv, s, R.id.btn, R.id.btn_bg, R.id.btn_icon, R.id.btn_text, v.optJSONObject("button"), false)
      busyExpired(rv, s, R.id.btn, R.id.busy_text)
    }
    bodyTap(rv, s)
    return rv
  }

  private fun done(s: Ctx): RemoteViews {
    val v = s.v
    val rv = s.rv(R.layout.dt_w_done)
    header(rv, s)
    rv.setTextViewText(R.id.done_text, v.str("doneText") ?: "")
    rv.text(R.id.next_text, v.str("nextText"))
    s.look.tint(rv, "ok", R.id.ok_bg); s.look.tint(rv, "raised", R.id.ok_chk)
    s.look.text(rv, "ink", R.id.done_text); s.look.text(rv, "ink2", R.id.next_text)
    if (s.medium) {
      val undo = v.optJSONObject("undo")
      button(rv, s, R.id.ubtn, R.id.ubtn_bg, R.id.ubtn_icon, R.id.ubtn_text, undo, true)
      rv.show(R.id.ubtn_icon, false)
      busyExpired(rv, s, R.id.ubtn, R.id.busy_text)
    } else { rv.show(R.id.ubtn, false); rv.show(R.id.busy_text, false) }
    bodyTap(rv, s)
    return rv
  }

  // ---- Doses de hoje -------------------------------------------------------------------------------------------

  private val DOTS = intArrayOf(R.id.dot0, R.id.dot1, R.id.dot2, R.id.dot3, R.id.dot4, R.id.dot5, R.id.dot6, R.id.dot7)
  private val DOTS_OK = intArrayOf(R.id.dot0_ok, R.id.dot1_ok, R.id.dot2_ok, R.id.dot3_ok, R.id.dot4_ok, R.id.dot5_ok, R.id.dot6_ok, R.id.dot7_ok)
  private val DOTS_RING = intArrayOf(R.id.dot0_ring, R.id.dot1_ring, R.id.dot2_ring, R.id.dot3_ring, R.id.dot4_ring, R.id.dot5_ring, R.id.dot6_ring, R.id.dot7_ring)
  private val ROW = intArrayOf(R.id.row0, R.id.row1, R.id.row2, R.id.row3)
  private val ROW_LINE = intArrayOf(R.id.row0_line, R.id.row1_line, R.id.row2_line, R.id.row3_line)
  private val ROW_RING = intArrayOf(R.id.row0_ring, R.id.row1_ring, R.id.row2_ring, R.id.row3_ring)
  private val ROW_OK = intArrayOf(R.id.row0_ok, R.id.row1_ok, R.id.row2_ok, R.id.row3_ok)
  private val ROW_CHK = intArrayOf(R.id.row0_chk, R.id.row1_chk, R.id.row2_chk, R.id.row3_chk)
  private val ROW_TIME = intArrayOf(R.id.row0_time, R.id.row1_time, R.id.row2_time, R.id.row3_time)
  private val ROW_NAME = intArrayOf(R.id.row0_name, R.id.row1_name, R.id.row2_name, R.id.row3_name)
  private val ROW_DETAIL = intArrayOf(R.id.row0_detail, R.id.row1_detail, R.id.row2_detail, R.id.row3_detail)
  private val ROW_STATUS = intArrayOf(R.id.row0_status, R.id.row1_status, R.id.row2_status, R.id.row3_status)
  // The drawing: a done (or skipped) row is dimmed and its status regular; a pending row is full ink with a bold status. A
  // RemoteViews cannot change a weight or follow the phone's mode with one view, so each piece has a twin, one visible.
  private val ROW_TIME_D = intArrayOf(R.id.row0_time_d, R.id.row1_time_d, R.id.row2_time_d, R.id.row3_time_d)
  private val ROW_NAME_D = intArrayOf(R.id.row0_name_d, R.id.row1_name_d, R.id.row2_name_d, R.id.row3_name_d)
  private val ROW_STATUS_B = intArrayOf(R.id.row0_status_b, R.id.row1_status_b, R.id.row2_status_b, R.id.row3_status_b)
  private val ROW_SKIP = intArrayOf(R.id.row0_skip, R.id.row1_skip, R.id.row2_skip, R.id.row3_skip)

  private fun today(s: Ctx): RemoteViews {
    val v = s.v
    val rv = s.rv(if (s.medium) R.layout.dt_w_today_m else R.layout.dt_w_today_s)
    header(rv, s)
    val look = s.look
    if (!s.medium) {
      rv.setTextViewText(R.id.count, v.str("count") ?: "")
      look.text(rv, "ink", R.id.count, R.id.next_time, R.id.next_name, R.id.all_done); look.text(rv, "ink2", R.id.next_detail)
      val dots = v.optJSONArray("dots") ?: JSONArray()
      for (i in DOTS.indices) {
        val on = i < dots.length()
        rv.show(DOTS[i], on)
        if (on) { val d = dots.optBoolean(i, false); rv.show(DOTS_OK[i], d); rv.show(DOTS_RING[i], !d) }
        look.tint(rv, "ok", DOTS_OK[i]); look.tint(rv, "ink", DOTS_RING[i])
      }
      rv.text(R.id.next_time, v.str("nextTime")); rv.text(R.id.next_detail, v.str("nextDetail"))
      rv.text(R.id.next_name, v.str("name"))
      rv.text(R.id.all_done, if (v.str("nextTime") == null) v.str("body") else null)
    } else {
      rv.setTextViewText(R.id.count, v.str("count") ?: "")
      look.text(rv, "ink2", R.id.count, R.id.more)
      val rows = v.optJSONArray("rows") ?: JSONArray()
      val cap = if (s.hDp in 1..139) 3 else 4
      val n = minOf(rows.length(), cap)
      val label = v.str("rowLabel")
      for (i in ROW.indices) {
        rv.show(ROW[i], i < n)
        look.fill(rv, "line", ROW_LINE[i])
        look.tint(rv, "ink", ROW_RING[i]); look.tint(rv, "ok", ROW_OK[i]); look.tint(rv, "raised", ROW_CHK[i])
        look.tint(rv, "ink3", ROW_SKIP[i])
        look.text(rv, "ink", ROW_TIME[i], ROW_NAME[i], ROW_STATUS_B[i]); look.text(rv, "ink2", ROW_DETAIL[i], ROW_STATUS[i], ROW_TIME_D[i], ROW_NAME_D[i])
        if (i >= n) continue
        val r = rows.optJSONObject(i) ?: JSONObject()
        val status = r.optString("status")
        val done = status == "done"
        val skipped = status == "skipped"
        val pending = !done && !skipped
        rv.show(ROW_RING[i], pending); rv.show(ROW_SKIP[i], skipped); rv.show(ROW_OK[i], done); rv.show(ROW_CHK[i], done)
        rv.show(ROW_TIME[i], pending); rv.show(ROW_TIME_D[i], !pending)
        rv.show(ROW_NAME[i], pending); rv.show(ROW_NAME_D[i], !pending)
        rv.show(ROW_STATUS[i], !pending); rv.show(ROW_STATUS_B[i], pending)
        rv.setTextViewText(if (pending) ROW_TIME[i] else ROW_TIME_D[i], r.str("time") ?: "")
        val name = r.str("name")
        val detail = r.str("detail")
        // Named: the compound and its dose beside it. Discreet: the word "Dose" and the dose beside it, as drawn (WG-5).
        rv.setTextViewText(if (pending) ROW_NAME[i] else ROW_NAME_D[i], name ?: label ?: detail ?: "")
        if ((name != null || label != null) && detail != null) { rv.setTextViewText(ROW_DETAIL[i], detail); rv.show(ROW_DETAIL[i], true) } else rv.show(ROW_DETAIL[i], false)
        rv.setTextViewText(if (pending) ROW_STATUS_B[i] else ROW_STATUS[i], r.str("statusText") ?: "")
      }
      val hidden = rows.length() - n
      rv.text(R.id.more, v.str("more") ?: if (hidden > 0) "+$hidden" else null)
      rv.show(R.id.msg, false)
    }
    bodyTap(rv, s)
    return rv
  }

  // ---- Frasco --------------------------------------------------------------------------------------------------

  private fun vial(s: Ctx): RemoteViews {
    val v = s.v
    val rv = s.rv(if (s.medium) R.layout.dt_w_vial_m else R.layout.dt_w_vial_s)
    header(rv, s)
    val look = s.look
    rv.setTextViewText(R.id.remaining, v.str("remaining") ?: "")
    rv.setTextViewText(R.id.caption, v.str("remainingCaption") ?: "")
    rv.setTextViewText(R.id.days, v.str("days") ?: "")
    rv.text(R.id.name, v.str("name"))
    look.text(rv, "ink", R.id.remaining, R.id.days); look.text(rv, "ink2", R.id.caption)
    look.text(rv, if (s.medium) "ink" else "ink2", R.id.name)
    look.bar(rv, R.id.bar_sys, R.id.bar_l, R.id.bar_d, (v.optDouble("bar", 0.0).coerceIn(0.0, 1.0) * 1000).toInt())
    bodyTap(rv, s)
    return rv
  }

  // ---- Estimated amount now ------------------------------------------------------------------------------------------

  private fun curveOf(l: JSONObject): DoubleArray {
    val a = l.optJSONArray("curve") ?: return DoubleArray(0)
    return DoubleArray(a.length()) { a.optDouble(it, 0.0) }
  }

  private fun level(s: Ctx): RemoteViews {
    val v = s.v
    val levels = v.optJSONArray("levels") ?: JSONArray()
    if (levels.length() == 0) return msg(s)
    val look = s.look
    val first = levels.optJSONObject(0) ?: JSONObject()
    val rv = s.rv(if (!s.medium) R.layout.dt_w_level_s else if (levels.length() == 1) R.layout.dt_w_level_m1 else R.layout.dt_w_level_m)
    header(rv, s)
    rv.setTextViewText(R.id.chip, v.str("chip") ?: "")
    look.tint(rv, "well", R.id.chip_bg); look.text(rv, "ink", R.id.chip)
    look.text(rv, "ink3", R.id.footnote)
    // The small size (and the many-rows medium) has one line: the short form of the drawing; the one-row medium has the full note.
    rv.setTextViewText(R.id.footnote, if (!s.medium || levels.length() > 1) (v.str("footnoteShort") ?: v.str("footnote") ?: "") else (v.str("footnote") ?: ""))
    val lineColor = Curves.protocolColor(first.str("color"), look)
    fun pic(idL: Int, idD: Int, l: JSONObject, wDp: Float, hDp: Float, big: Boolean) {
      val color = Curves.protocolColor(l.str("color"), look)
      val curve = curveOf(l)
      val nx = l.optDouble("nowX", 1.0)
      rv.setImageViewBitmap(idL, Curves.draw(s.c, look, curve, nx, wDp, hDp, color, look.pair(1), big))
      rv.setImageViewBitmap(idD, Curves.draw(s.c, look, curve, nx, wDp, hDp, color, look.pair(2), big))
    }
    fun value(l: JSONObject): String = listOfNotNull(l.str("value"), l.str("unit")).joinToString(" ")
    // The narrowest small widget (Fold closed, about 120 dp) drops "agora/now" from the title: two lines, whole words.
    if (!s.medium && s.hDp in 1..139) rv.setTextViewText(R.id.lbl, v.str("titleShort") ?: v.str("title") ?: "")
    if (!s.medium) {
      pic(R.id.cv_l, R.id.cv_d, first, 124f, 36f, false)
      rv.setImageViewResource(R.id.dot, R.drawable.dt_shape_circle); rv.setInt(R.id.dot, "setColorFilter", lineColor)
      rv.setTextViewText(R.id.value, value(first)); look.text(rv, "ink", R.id.value, R.id.name)
      rv.text(R.id.name, first.str("nameShort") ?: first.str("name"))
    } else if (levels.length() == 1) {
      pic(R.id.cv_l, R.id.cv_d, first, 112f, 78f, true)
      rv.setTextViewText(R.id.value, value(first)); rv.setTextViewText(R.id.caption, v.str("caption") ?: "")
      rv.text(R.id.name, first.str("name"))
      look.text(rv, "ink", R.id.value, R.id.name); look.text(rv, "ink2", R.id.caption)
    } else {
      val ids = arrayOf(
        intArrayOf(R.id.lrow0, R.id.lrow0_dot, R.id.lrow0_name, R.id.lrow0_value, R.id.lrow0_spacer, R.id.lrow0_cv_l, R.id.lrow0_cv_d),
        intArrayOf(R.id.lrow1, R.id.lrow1_dot, R.id.lrow1_name, R.id.lrow1_value, R.id.lrow1_spacer, R.id.lrow1_cv_l, R.id.lrow1_cv_d),
        intArrayOf(R.id.lrow2, R.id.lrow2_dot, R.id.lrow2_name, R.id.lrow2_value, R.id.lrow2_spacer, R.id.lrow2_cv_l, R.id.lrow2_cv_d),
      )
      val lines = intArrayOf(R.id.lrow0_line, R.id.lrow1_line, R.id.lrow2_line)
      val cvs = intArrayOf(R.id.lrow0_cv, R.id.lrow1_cv, R.id.lrow2_cv)
      val cap = if (s.hDp in 1..129) 2 else 3
      val n = minOf(levels.length(), cap)
      // A row name never ends in an ellipsis: two lines when each row has about 30 dp, otherwise the short name (one line).
      val twoLineName = n <= 2 || s.hDp == 0 || s.hDp >= 150
      for (i in 0 until 3) {
        val r = ids[i]
        rv.show(r[0], i < n)
        look.text(rv, "ink", r[2], r[3])
        if (i >= n) continue
        val l = levels.optJSONObject(i) ?: JSONObject()
        val named = l.str("name")
        rv.setInt(r[1], "setColorFilter", Curves.protocolColor(l.str("color"), look))
        val label = if (twoLineName) named else (l.str("nameShort") ?: named)
        rv.text(r[2], label); rv.show(r[4], named == null)
        rv.setTextViewText(r[3], value(l))
        pic(r[5], r[6], l, if (named != null) 50f else 84f, 20f, false)
        // The curve frame is 84 dp; with a name it shrinks to the 50 dp picture so the name keeps the room (Android 12+; before that the picture is centred in the frame).
        if (named != null && Build.VERSION.SDK_INT >= 31) rv.setViewLayoutWidth(cvs[i], 50f, android.util.TypedValue.COMPLEX_UNIT_DIP)
      }
      rv.setViewVisibility(R.id.lrow0_line, View.GONE)
      for (ln in lines) look.fill(rv, "line", ln)
      val hidden = levels.length() - n
      rv.text(R.id.more, v.str("more") ?: if (hidden > 0) "+$hidden" else null)
      look.text(rv, "ink", R.id.more)
    }
    bodyTap(rv, s)
    return rv
  }

  // ---- Atalhos -------------------------------------------------------------------------------------------------

  private fun shortcuts(s: Ctx): RemoteViews {
    val v = s.v
    val rv = s.rv(if (s.medium) R.layout.dt_w_short_m else R.layout.dt_w_short_s)
    s.look.tint(rv, "raised", R.id.bg)
    val buttons = v.optJSONArray("buttons") ?: JSONArray()
    val tiles = arrayOf(intArrayOf(R.id.t0, R.id.t0_bg, R.id.t0_icon, R.id.t0_text), intArrayOf(R.id.t1, R.id.t1_bg, R.id.t1_icon, R.id.t1_text))
    for (i in tiles.indices) {
      val t = tiles[i]
      val b = buttons.optJSONObject(i)
      rv.show(t[0], b != null)
      s.look.tint(rv, "well", t[1]); s.look.tint(rv, "ink", t[2]); s.look.text(rv, "ink", t[3])
      if (b == null) continue
      rv.setImageViewResource(t[2], iconRes(b.str("icon")))
      rv.setTextViewText(t[3], b.str("label") ?: "")
      rv.setOnClickPendingIntent(t[0], openPI(s.c, urlOf(s, b.optString("action"))))
    }
    bodyTap(rv, s)
    return rv
  }
}
