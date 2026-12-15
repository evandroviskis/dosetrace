package expo.modules.dtwidget

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Bundle

// The ONE DoseTrace widget (home screen and lock screen): every kind, both sizes, drawn from the stored snapshot.
// It redraws when the system asks (APPWIDGET_UPDATE, every 30 min at most), when the phone's time zone or clock changes
// (R12: a snapshot built in another zone shows the neutral state) and at the next moment its content changes by itself
// (the next snapshot entry, the end of a "working" flag): one inexact alarm (a 60 s window), re-armed on every draw.
class DtWidgetProvider : AppWidgetProvider() {
  companion object {
    const val ACTION_REDRAW = "expo.modules.dtwidget.REDRAW"

    private fun ids(c: Context): IntArray = AppWidgetManager.getInstance(c).getAppWidgetIds(ComponentName(c, DtWidgetProvider::class.java))

    fun updateAll(c: Context) {
      val ctx = c.applicationContext
      val mgr = AppWidgetManager.getInstance(ctx)
      val all = ids(ctx)
      if (all.isEmpty()) { cancelRedraw(ctx); return }
      for (id in all) WidgetRenderer.update(ctx, mgr, id)
      scheduleRedraw(ctx)
    }

    private fun redrawIntent(c: Context): PendingIntent =
      PendingIntent.getBroadcast(c, 7, Intent(c, DtWidgetProvider::class.java).setAction(ACTION_REDRAW), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    fun cancelRedraw(c: Context) {
      try { (c.getSystemService(Context.ALARM_SERVICE) as AlarmManager).cancel(redrawIntent(c)) } catch (e: Throwable) { /* none armed */ }
    }

    private fun scheduleRedraw(c: Context) {
      val at = WidgetRenderer.nextChange(c, System.currentTimeMillis())
      val am = c.getSystemService(Context.ALARM_SERVICE) as AlarmManager
      if (at <= 0L) { cancelRedraw(c); return }
      try { am.setWindow(AlarmManager.RTC, at, 60_000L, redrawIntent(c)) } catch (e: Throwable) { /* the 30 minute update remains */ }
    }
  }

  override fun onUpdate(context: Context, manager: AppWidgetManager, appWidgetIds: IntArray) {
    for (id in appWidgetIds) WidgetRenderer.update(context, manager, id)
    scheduleRedraw(context)
  }

  // Resized (a launcher, the Fold opening or closing): small <-> medium.
  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, appWidgetId: Int, newOptions: Bundle) {
    WidgetRenderer.update(context, manager, appWidgetId)
  }

  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      ACTION_REDRAW, Intent.ACTION_TIMEZONE_CHANGED, Intent.ACTION_TIME_CHANGED, Intent.ACTION_LOCALE_CHANGED -> updateAll(context)
      else -> super.onReceive(context, intent)
    }
  }

  override fun onDisabled(context: Context) { cancelRedraw(context) }
}
