package expo.modules.dtwidget

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import org.json.JSONObject

// A Concluir / Desfazer tap on the widget (R7). Not exported: only the widget's own PendingIntents reach it. Order:
// (1) the tap goes to the native queue on disk, (2) one unique expedited work item is scheduled for it, (3) the widget is
// marked "working" until the tap time + 90 s and redrawn. The receiver never starts an activity and never writes a dose:
// the app's own JS does, in the background (lib/widgetRuntime.js), with the tap time, and then calls done().
class WidgetActionReceiver : BroadcastReceiver() {
  companion object {
    const val ACTION_TAP = "expo.modules.dtwidget.TAP"
    const val BUSY_MS = 90_000L
  }

  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != ACTION_TAP) return
    val name = intent.getStringExtra("action") ?: return
    if (name != "conclude" && name != "undo") return
    val tapMs = System.currentTimeMillis()
    val pid = intent.getStringExtra("pid") ?: ""
    val day = intent.getStringExtra("day") ?: ""
    val ti = intent.getIntExtra("ti", 0)
    val undoGen = intent.getIntExtra("undoGen", 0)
    val rec = intent.getStringExtra("rec") ?: ""
    // The same dose and action is the same item (a double tap, two widgets): one id.
    val id = "dtw|$name|$pid|$day|$ti|$undoGen|$rec"
    val item = JSONObject()
      .put("id", id).put("action", name).put("pid", pid).put("day", day).put("ti", ti)
      .put("slot", intent.getLongExtra("slot", 0L)).put("undoGen", undoGen).put("rec", rec)
      .put("tapMs", tapMs).put("owner", intent.getStringExtra("owner") ?: "").put("secret", intent.getStringExtra("secret") ?: "").put("url", intent.getStringExtra("url") ?: "")
    if (WidgetStore.enqueue(context, item)) WidgetStore.setBusy(context, id, tapMs + BUSY_MS)
    // The work item is (re)scheduled even for a repeat tap: KEEP makes a second one a no-op while the first is alive.
    WidgetActionWorker.enqueue(context, id)
    DtWidgetProvider.updateAll(context)
  }
}
