package expo.modules.dtwidget

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.work.WorkManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// The JS face of the Android widget (modules/dt-widget/index.js, docs/specs/widget-snapshot.md "Native module API").
// The app builds the snapshot (lib/widgetData.js); this only stores it, keeps the queue of widget taps and redraws.
class DtWidgetModule : Module() {
  private fun ctx(): Context? = appContext.reactContext?.applicationContext

  override fun definition() = ModuleDefinition {
    Name("DtWidget")

    // The snapshot (a JSON text), then every widget redraws from it. → true when stored.
    Function("writeSnapshot") { json: String ->
      val c = ctx() ?: return@Function false
      val ok = WidgetStore.writeSnapshot(c, json)
      if (ok) DtWidgetProvider.updateAll(c)
      ok
    }

    // Sign-out / delete / switch / replaced phone: snapshot, queue and flags gone, queued work cancelled, widgets neutral.
    Function("clear") {
      val c = ctx() ?: return@Function false
      val ok = WidgetStore.clear(c)
      try { WorkManager.getInstance(c).cancelAllWorkByTag(WidgetActionWorker.TAG) } catch (e: Throwable) { /* nothing queued */ }
      DtWidgetProvider.cancelRedraw(c)
      DtWidgetProvider.updateAll(c)
      ok
    }

    // A tap waiting for the app: "working" until untilMs, then "open the app" (R7).
    Function("setBusy") { untilMs: Double, key: String ->
      val c = ctx() ?: return@Function false
      val ok = WidgetStore.setBusy(c, key, untilMs.toLong())
      if (ok) DtWidgetProvider.updateAll(c)
      ok
    }

    // The taps the app has not written yet, oldest first, as a JSON array text. Items stay until done().
    Function("readQueue") {
      val c = ctx() ?: return@Function "[]"
      WidgetStore.queue(c).toString()
    }

    // The item is finished: written, or refused for good ('done' | 'refused'); out of the queue, the widget redraws.
    Function("done") { id: String, outcome: String ->
      val c = ctx() ?: return@Function false
      // An 'open' (the drain decided the app must ask or show: too early, shared time, injectable, insulin) wrote nothing: the
      // item leaves the queue FIRST (a second drain cannot open it again), then the app starts once at the tap's link.
      val url = if (outcome == "open") WidgetStore.urlOf(c, id) else null
      val ok = WidgetStore.done(c, id)
      DtWidgetProvider.updateAll(c)
      if (!url.isNullOrEmpty()) {
        try {
          val i = Intent(Intent.ACTION_VIEW, Uri.parse(url)).setPackage(c.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          c.startActivity(i)
        } catch (e: Throwable) { /* the busy flag is gone; the widget keeps its normal taps */ }
      }
      ok
    }
  }
}
