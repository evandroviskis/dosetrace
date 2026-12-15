package expo.modules.dtwidget

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

// The widget's private storage (docs/specs/widget-snapshot.md): the snapshot the app wrote, the queue of Concluir /
// Desfazer taps the app has not written yet (R7) and the "working" flags of those taps. App-private SharedPreferences
// (the app's backup is disabled, plugins/withAndroidBackupDisabled). Every write is synchronous (commit), so a tap is on
// disk before anything else happens. No dose rule lives here.
object WidgetStore {
  private const val PREFS = "dt_widget_store"
  private const val SNAPSHOT = "snapshot"
  private const val QUEUE = "queue"
  private const val BUSY = "busy"
  const val QUEUE_MAX = 50
  private val lock = Any()

  private fun prefs(c: Context) = c.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  // The look each widget was last drawn with (0 system, 1 light, 2 dark): kept apart from the store, clear() must not forget it
  // (a widget painted in a forced theme still has to be refreshed after a sign-out that resets the theme to system).
  private fun lookPrefs(c: Context) = c.applicationContext.getSharedPreferences("dt_widget_look", Context.MODE_PRIVATE)
  fun lastLook(c: Context, id: Int): Int = lookPrefs(c).getInt("w$id", 0)
  fun setLastLook(c: Context, id: Int, look: Int) { lookPrefs(c).edit().putInt("w$id", look).apply() }

  // Counts the snapshots written in this process: the action worker waits for the next one after a tap (the app refreshes
  // the widget after it wrote the dose, and React Native stops the JS timers once the headless task ends).
  @Volatile var snapshotWrites = 0L

  fun writeSnapshot(c: Context, json: String): Boolean = synchronized(lock) {
    val ok = prefs(c).edit().putString(SNAPSHOT, json).commit()
    snapshotWrites++
    ok
  }

  fun snapshot(c: Context): String? = synchronized(lock) { prefs(c).getString(SNAPSHOT, null) }

  // Sign-out / delete / account switch / replaced phone: no snapshot, no queued tap, no flag survives (WG-26, WG-28).
  fun clear(c: Context): Boolean = synchronized(lock) { prefs(c).edit().clear().commit() }

  private fun readArray(c: Context): JSONArray = try { JSONArray(prefs(c).getString(QUEUE, "[]") ?: "[]") } catch (e: Exception) { JSONArray() }

  fun queue(c: Context): JSONArray = synchronized(lock) { readArray(c) }

  // The tap first, to disk; a second tap with the same id (the same dose and action) is the same item. → true when new.
  fun enqueue(c: Context, item: JSONObject): Boolean = synchronized(lock) {
    val q = readArray(c)
    for (i in 0 until q.length()) if (q.optJSONObject(i)?.optString("id") == item.optString("id")) return@synchronized false
    val out = JSONArray()
    val keep = maxOf(0, q.length() - (QUEUE_MAX - 1))
    for (i in keep until q.length()) out.put(q.get(i))
    out.put(item)
    prefs(c).edit().putString(QUEUE, out.toString()).commit()
  }

  // The item is finished (written, or refused for good): out of the queue, its flag gone.
  fun done(c: Context, id: String): Boolean = synchronized(lock) {
    val q = readArray(c)
    val out = JSONArray()
    for (i in 0 until q.length()) { val o = q.optJSONObject(i); if (o != null && o.optString("id") != id) out.put(o) }
    val b = busyMap(c); b.remove(id)
    prefs(c).edit().putString(QUEUE, out.toString()).putString(BUSY, b.toString()).commit()
  }

  private fun busyMap(c: Context): JSONObject = try { JSONObject(prefs(c).getString(BUSY, "{}") ?: "{}") } catch (e: Exception) { JSONObject() }

  fun setBusy(c: Context, id: String, untilMs: Long): Boolean = synchronized(lock) {
    val b = busyMap(c)
    if (id.isEmpty()) return@synchronized false
    b.put(id, untilMs)
    prefs(c).edit().putString(BUSY, b.toString()).commit()
  }

  // 0 = nothing waiting, 1 = a tap is waiting for the app (until its time), 2 = a tap waited past its time: "open the app".
  // earliest = the next moment this changes (for the one-shot redraw), 0 when none.
  class Busy(val state: Int, val earliest: Long)

  fun busy(c: Context, now: Long): Busy = synchronized(lock) {
    val q = readArray(c)
    val ids = HashSet<String>()
    for (i in 0 until q.length()) q.optJSONObject(i)?.let { ids.add(it.optString("id")) }
    val b = busyMap(c)
    var state = 0
    var earliest = 0L
    val keys = b.keys()
    while (keys.hasNext()) {
      val k = keys.next()
      if (!ids.contains(k)) continue
      val until = b.optLong(k, 0L)
      if (until > now) { if (state == 0) state = 1; if (earliest == 0L || until < earliest) earliest = until } else state = 2
    }
    Busy(state, earliest)
  }
}
