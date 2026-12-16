package expo.modules.dtwidget

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.graphics.Path
import android.view.View
import android.widget.RemoteViews

// Theme (R13): the snapshot's theme is light | dark | system. 'system' keeps what the layouts say (the colour resources
// of values/ and values-night/, which the launcher resolves with the phone's own mode, even when the phone flips with
// the widget on screen). A forced theme paints every coloured piece at run time from the two fixed palettes
// (dt_l_* / dt_d_*), both generated from lib/theme.js (scripts/widget-android-resources.cjs).
internal class Look(val c: Context, theme: String) {
  val forced: Int = when (theme) { "light" -> 1; "dark" -> 2; else -> 0 }

  fun color(role: String, which: Int = forced): Int {
    val dark = which == 2 || (which == 0 && (c.resources.configuration.uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK) == android.content.res.Configuration.UI_MODE_NIGHT_YES)
    val res = when (role) {
      "raised" -> if (dark) R.color.dt_d_raised else R.color.dt_l_raised
      "well" -> if (dark) R.color.dt_d_well else R.color.dt_l_well
      "line" -> if (dark) R.color.dt_d_line else R.color.dt_l_line
      "ink" -> if (dark) R.color.dt_d_ink else R.color.dt_l_ink
      "ink2" -> if (dark) R.color.dt_d_ink2 else R.color.dt_l_ink2
      "ink3" -> if (dark) R.color.dt_d_ink3 else R.color.dt_l_ink3
      "onInk" -> if (dark) R.color.dt_d_onInk else R.color.dt_l_onInk
      "data" -> if (dark) R.color.dt_d_data else R.color.dt_l_data
      "ok" -> if (dark) R.color.dt_d_ok else R.color.dt_l_ok
      else -> if (dark) R.color.dt_d_attention else R.color.dt_l_attention
    }
    return c.getColor(res)
  }

  fun text(rv: RemoteViews, role: String, vararg ids: Int) { if (forced != 0) for (i in ids) rv.setTextColor(i, color(role)) }
  fun tint(rv: RemoteViews, role: String, vararg ids: Int) { if (forced != 0) for (i in ids) rv.setInt(i, "setColorFilter", color(role)) }
  fun fill(rv: RemoteViews, role: String, vararg ids: Int) { if (forced != 0) for (i in ids) rv.setInt(i, "setBackgroundColor", color(role)) }

  // Every RemoteViews of the widget comes from here. System uses an alias of the layout (dt_widget_layouts.xml: same XML, another
  // id), a forced theme the layout itself: a launcher reuses a drawn view when the layout id is the same, and a view painted at
  // run time by a forced theme would keep its colours after the switch to System (found on API 28). A throwaway update first
  // does not work: a launcher that is not in front is handed only the last views.
  fun views(layout: Int): RemoteViews = RemoteViews(c.packageName, if (forced != 0) layout else when (layout) {
    R.layout.dt_w_done -> R.layout.dt_w_done_sys
    R.layout.dt_w_level_m -> R.layout.dt_w_level_m_sys
    R.layout.dt_w_level_m1 -> R.layout.dt_w_level_m1_sys
    R.layout.dt_w_level_s -> R.layout.dt_w_level_s_sys
    R.layout.dt_w_lock -> R.layout.dt_w_lock_sys
    R.layout.dt_w_msg -> R.layout.dt_w_msg_sys
    R.layout.dt_w_msg_s -> R.layout.dt_w_msg_s_sys
    R.layout.dt_w_next_m -> R.layout.dt_w_next_m_sys
    R.layout.dt_w_next_s -> R.layout.dt_w_next_s_sys
    R.layout.dt_w_short_m -> R.layout.dt_w_short_m_sys
    R.layout.dt_w_short_s -> R.layout.dt_w_short_s_sys
    R.layout.dt_w_today_m -> R.layout.dt_w_today_m_sys
    R.layout.dt_w_today_s -> R.layout.dt_w_today_s_sys
    R.layout.dt_w_vial_m -> R.layout.dt_w_vial_m_sys
    R.layout.dt_w_vial_s -> R.layout.dt_w_vial_s_sys
    else -> layout
  })

  // A light and a dark picture stacked: the phone's mode picks one ('system', the layouts' own alpha), or the forced
  // theme does: both pictures are then drawn in the forced palette, so whichever the layout shows is the right one.
  // (View.setAlpha is not a remotable method below API 31: a launcher would print "Problem loading widget".)
  fun pair(which: Int): Int = if (forced == 0) which else forced

  // The Frasco bar: one progress bar per palette (system / light / dark), one visible.
  fun bar(rv: RemoteViews, sys: Int, l: Int, d: Int, permille: Int) {
    rv.setViewVisibility(sys, if (forced == 0) View.VISIBLE else View.GONE)
    rv.setViewVisibility(l, if (forced == 1) View.VISIBLE else View.GONE)
    rv.setViewVisibility(d, if (forced == 2) View.VISIBLE else View.GONE)
    for (i in intArrayOf(sys, l, d)) rv.setProgressBar(i, 1000, permille, false)
  }

  // The base of every layout: the card and the label.
  fun base(rv: RemoteViews) {
    tint(rv, "raised", R.id.bg)
    tint(rv, "ink2", R.id.lbl_icon)
    text(rv, "ink2", R.id.lbl)
  }
}

internal object Curves {
  private fun parse(color: String?, fallback: Int): Int = try { Color.parseColor(color) } catch (e: Exception) { fallback }

  fun protocolColor(hex: String?, look: Look): Int = parse(hex, look.color("data", 1))

  // The app's own curve (<= 60 numbers) as a picture: the past solid (with a soft band when big), the future dashed, the
  // "now" line and its dot. `which` 1 = the light palette, 2 = the dark one.
  fun draw(c: Context, look: Look, curve: DoubleArray, nowX: Double, wDp: Float, hDp: Float, line: Int, which: Int, big: Boolean): Bitmap {
    val d = c.resources.displayMetrics.density
    val w = (wDp * d).toInt().coerceAtLeast(8)
    val h = (hDp * d).toInt().coerceAtLeast(8)
    val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    if (curve.size < 2) return bmp
    val cv = Canvas(bmp)
    val ink = look.color("ink", which)
    val raised = look.color("raised", which)
    val padX = 3f * d
    val top = (if (big) 6f else 3f) * d
    val bottom = h - (if (big) 4f else 3f) * d
    var max = 0.0
    for (v in curve) if (v > max) max = v
    if (max <= 0.0) max = 1.0
    val n = curve.size
    fun x(i: Double) = (padX + i / (n - 1) * (w - 2 * padX)).toFloat()
    fun y(v: Double) = (bottom - v / (max * 1.1) * (bottom - top)).toFloat()
    val nowI = (nowX.coerceIn(0.0, 1.0)) * (n - 1)
    fun at(i: Double): Double { val a = i.toInt().coerceIn(0, n - 1); val b = (a + 1).coerceAtMost(n - 1); val f = i - a; return curve[a] + (curve[b] - curve[a]) * f }
    val past = Path(); val future = Path(); val band = Path()
    var i = 0.0
    past.moveTo(x(0.0), y(curve[0]))
    while (i < nowI) { i = minOf(i + 0.25, nowI); past.lineTo(x(i), y(at(i))) }
    future.moveTo(x(nowI), y(at(nowI)))
    i = nowI
    while (i < n - 1) { i = minOf(i + 0.25, (n - 1).toDouble()); future.lineTo(x(i), y(at(i))) }
    val p = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }
    if (big) {
      band.addPath(past); band.lineTo(x(nowI), bottom); band.lineTo(x(0.0), bottom); band.close()
      p.style = Paint.Style.FILL; p.color = (line and 0x00FFFFFF) or (((if (which == 2) 0.22f else 0.16f) * 255).toInt() shl 24); cv.drawPath(band, p)
    }
    p.style = Paint.Style.STROKE
    p.color = line; p.strokeWidth = (if (big) 2.2f else 2f) * d; cv.drawPath(past, p)
    p.strokeWidth = (if (big) 2f else 1.6f) * d; p.pathEffect = DashPathEffect(floatArrayOf(3f * d, 4f * d), 0f); p.alpha = 200; cv.drawPath(future, p)
    p.pathEffect = null; p.alpha = 255
    p.color = ink; p.strokeWidth = 1.1f * d; cv.drawLine(x(nowI), top, x(nowI), bottom, p)
    p.style = Paint.Style.FILL; p.color = raised; cv.drawCircle(x(nowI), y(at(nowI)), (if (big) 5.6f else 4.2f) * d, p)
    p.color = line; cv.drawCircle(x(nowI), y(at(nowI)), (if (big) 4f else 3f) * d, p)
    return bmp
  }
}
