package expo.modules.dtwidget

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.ForegroundInfo
import androidx.work.OneTimeWorkRequest
import androidx.work.OutOfQuotaPolicy
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.facebook.react.ReactApplication
import com.facebook.react.ReactInstanceEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeoutOrNull

// One work item per widget tap (R7): starts the app's headless JS task 'DoseTraceWidgetAction' (registered in index.js),
// which drains the native queue (lib/widgetRuntime.js drainWidgetQueueNow) and answers every item with done(id). Same
// start-React-then-startTask pattern as dt-exact-alarm's HeadlessRefreshWorker (that module's notes explain why). The
// worker ends when its item is out of the queue, the task ended, or a cap; an item left in the queue is drained the next
// time the app is active, and its "working" flag turns into "open the app" at its time.
class WidgetActionWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
  companion object {
    private const val TAG_LOG = "DtWidgetAction"
    const val TAG = "dt_widget_action"
    const val TASK_KEY = "DoseTraceWidgetAction"
    private const val START_TIMEOUT_MS = 45_000L
    private const val TASK_TIMEOUT_MS = 60_000L
    private const val REFRESH_WAIT_MS = 15_000L
    private const val CHANNEL = "dt_widget_action"
    private const val NOTIF_ID = 7731

    // One unique item per tap id; a second request for the same id is dropped while the first is alive. Expedited, or a
    // normal item when the app's expedited quota is used up.
    fun enqueue(context: Context, id: String) {
      val request = OneTimeWorkRequest.Builder(WidgetActionWorker::class.java)
        .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
        .addTag(TAG)
        .setInputData(androidx.work.Data.Builder().putString("id", id).build())
        .build()
      WorkManager.getInstance(context.applicationContext).enqueueUniqueWork(id, ExistingWorkPolicy.KEEP, request)
    }
  }

  private val main = Handler(Looper.getMainLooper())

  // Android 11 and older run an expedited item as a foreground service and need this; 12+ never asks for it.
  override suspend fun getForegroundInfo(): ForegroundInfo {
    val nm = applicationContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      nm.createNotificationChannel(NotificationChannel(CHANNEL, "DoseTrace", NotificationManager.IMPORTANCE_MIN))
    }
    val n = (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(applicationContext, CHANNEL) else Notification.Builder(applicationContext))
      .setSmallIcon(android.R.drawable.stat_notify_sync).setOngoing(true).build()
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) ForegroundInfo(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC) else ForegroundInfo(NOTIF_ID, n)
  }

  private fun pending(id: String): Boolean {
    val q = WidgetStore.queue(applicationContext)
    for (i in 0 until q.length()) if (q.optJSONObject(i)?.optString("id") == id) return true
    return false
  }

  override suspend fun doWork(): Result {
    val id = inputData.getString("id") ?: return Result.failure()
    if (!pending(id)) return Result.success() // drained already (the app came to the front first)
    val app = applicationContext as? ReactApplication ?: return Result.failure()
    val host = app.reactHost ?: run { Log.w(TAG_LOG, "no ReactHost"); return Result.failure() }

    // A React context whose JS instance is up: the current one, or the one React finishes starting.
    val ready = CompletableDeferred<ReactContext>()
    val instanceListener = object : ReactInstanceEventListener {
      override fun onReactContextInitialized(context: ReactContext) { ready.complete(context) }
    }
    main.post {
      host.addReactInstanceEventListener(instanceListener)
      val c = host.currentReactContext
      if (c != null && c.hasActiveReactInstance()) ready.complete(c) else host.start()
    }
    val context = withTimeoutOrNull(START_TIMEOUT_MS) { ready.await() }
    main.post { host.removeReactInstanceEventListener(instanceListener) }
    if (context == null) { Log.w(TAG_LOG, "React did not start"); return if (runAttemptCount < 2) Result.retry() else Result.success() }

    val writesBefore = WidgetStore.snapshotWrites
    var taskId = -1
    var tasks: HeadlessJsTaskContext? = null
    main.post {
      try {
        val t = HeadlessJsTaskContext.getInstance(context)
        tasks = t
        // Allowed in the foreground too: the drain is idempotent and the JS side runs one drain at a time.
        taskId = t.startTask(HeadlessJsTaskConfig(TASK_KEY, Arguments.createMap(), TASK_TIMEOUT_MS, true))
        Log.i(TAG_LOG, "started headless task $taskId for $id")
      } catch (e: Throwable) {
        Log.w(TAG_LOG, "headless task not started: ${e.message}")
      }
    }
    // React Native's own "task finished" call does not reach native in this app (see HeadlessRefreshWorker), so the end
    // is the item leaving the queue (JS calls done(id)).
    var waited = 0L
    while (waited < TASK_TIMEOUT_MS && pending(id)) { delay(250); waited += 250 }
    val stillPending = pending(id)
    // The refresh that shows the result (Desfazer, the next dose) is scheduled by the JS side a moment after the write and
    // its timer stops with the task, so the task stays until that snapshot is written (or a short cap).
    if (!stillPending) {
      var settled = 0L
      while (settled < REFRESH_WAIT_MS && WidgetStore.snapshotWrites == writesBefore) { delay(250); settled += 250 }
    }
    main.post {
      tasks?.let { t -> if (taskId >= 0 && t.isTaskRunning(taskId)) t.finishTask(taskId) }
    }
    Log.i(TAG_LOG, "task $taskId ${if (stillPending) "left $id in the queue" else "finished $id"}")
    return if (stillPending && runAttemptCount < 2) Result.retry() else Result.success()
  }
}
