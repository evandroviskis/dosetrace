package expo.modules.dtexactalarm

import android.app.AlarmManager
import android.app.LocaleManager
import android.content.ComponentCallbacks
import android.content.Context
import android.content.res.Configuration
import android.content.res.Resources
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.os.Build
import android.os.Handler
import android.os.LocaleList
import android.os.Looper
import android.view.View
import android.view.WindowInsetsController
import android.view.WindowManager
import android.view.inspector.WindowInspector
import com.facebook.react.uimanager.DisplayMetricsHolder
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.Locale

// A-106: Android 12+ needs "Alarms & reminders" for exact alarms; without it expo-notifications
// falls back to inexact alarms (up to ~1 h late). Below Android 12 exact alarms need no permission.
class DtExactAlarmModule : Module() {
  // A-199: React Native sizes a new Modal from DisplayMetricsHolder's screen metrics, filled at start.
  // MainActivity handles fold changes itself (no restart), so after opening the Fold a Modal took the
  // closed-Fold width and its sheet sat shifted left. Refresh the metrics on every configuration change.
  private var foldCallbacks: ComponentCallbacks? = null
  // The app's resolved-theme navigation-bar icon style (true = pale icons), kept so it is applied again whenever a window or
  // the configuration changes (coming back from the background, rotation, fold, a sheet's window).
  @Volatile private var navIconsLight: Boolean? = null
  // Windows whose icon style a sheet fixed itself (the video player on its black surface): re-applies skip them. UI thread only;
  // weak keys, so a closed sheet's window drops out on its own.
  private val pinnedRoots = java.util.WeakHashMap<View, Boolean>()

  override fun definition() = ModuleDefinition {
    Name("DtExactAlarm")

    OnCreate {
      val ctx = appContext.reactContext?.applicationContext ?: return@OnCreate
      val cb = object : ComponentCallbacks {
        // B1 (Fold emulator 2026-12-02): the language is applied again here only below Android 13; the
        // per-app language of Android 13+ survives every configuration change on its own, and re-applying
        // it here looped (app locales flipping [] / [pt-BR] about 30 times a second).
        override fun onConfigurationChanged(newConfig: Configuration) { DisplayMetricsHolder.initDisplayMetrics(ctx); reapplyNavIcons(); if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) appLocaleTag?.let { applyLocale(it) } }
        @Deprecated("Deprecated in Java")
        override fun onLowMemory() {}
      }
      ctx.registerComponentCallbacks(cb)
      foldCallbacks = cb
      appContext.currentActivity?.let { ModalEscGuard.install(it) }
    }

    // A-195: a hardware Esc asks before a Modal closes (ModalEscGuard).
    OnActivityEntersForeground {
      appContext.currentActivity?.let { ModalEscGuard.install(it) }
      reapplyNavIcons()
    }

    OnDestroy {
      foldCallbacks?.let { appContext.reactContext?.applicationContext?.unregisterComponentCallbacks(it) }
      foldCallbacks = null
    }

    Function("canScheduleExactAlarms") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return@Function true
      val context = appContext.reactContext ?: return@Function true
      val am = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return@Function true
      am.canScheduleExactAlarms()
    }

    // A-110 RG-3: "Pause app activity if unused" (app hibernation, Android 11+). Exempt = Android will
    // not freeze DoseTrace after months without opening it. Android 10 and older have no hibernation.
    Function("isExemptFromHibernation") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return@Function true
      val context = appContext.reactContext ?: return@Function true
      context.packageManager.isAutoRevokeWhitelisted()
    }

    // A-197 fix 2: the reminder refresh as a React Native headless JS task (HeadlessRefreshWorker).
    Function("scheduleRefresh") { intervalMinutes: Int ->
      val context = appContext.reactContext ?: return@Function false
      HeadlessRefreshWorker.schedule(context, intervalMinutes.toLong())
      true
    }

    // The headless refresh task ended (lib/backgroundTasks): the worker stops waiting.
    Function("headlessRefreshDone") {
      HeadlessRefreshWorker.notifyDone()
    }

    // A-194: the Fold's taskbar area under the tab bar never followed the app theme (a light strip in
    // dark). The app passes its ground colour here: the window background takes it, the navigation bar
    // (Samsung's taskbar is one) is drawn for that colour (light icons on a dark ground), and the
    // system's contrast scrim, which lightened the bar, is off. Device check 2026-10-30: vsysui=0x10.
    // S25 2026-11-07: the date and time pickers follow the process locale, not the app's language
    // (datetimepicker has no locale on Android). The app language becomes the process locale and the
    // resources' locale (month names, "OK" / "Cancel"); a configuration change resets both to the
    // phone's, so the callback above applies it again.
    Function("setAppLocale") { tag: String? ->
      appLocaleTag = tag
      applyLocale(tag)
      true
    }

    // Navigation-bar icons (and the status-bar icons of every sheet window) follow the app's RESOLVED theme (not the phone's night mode, which picks @bool/dt_light_nav_bar_icons):
    // isLightIcons true = pale icons (dark app theme), false = dark icons (light app theme). Applied to the activity window and to
    // every other window of the process (React Native Modal dialogs), on the UI thread.
    Function("setNavigationIconsLight") { isLightIcons: Boolean ->
      navIconsLight = isLightIcons
      reapplyNavIcons()
      true
    }

    // A sheet that sits on its own fixed surface fixes ITS window's icon style (true = pale icons) and is skipped by every later
    // re-apply. Called from the sheet's onShow, so the newest window of our activity is the sheet's. Android 9 and older have no window
    // list (no hidden API is used): there the sheet's window keeps what React Native copies from the activity.
    Function("pinNavigationIconsLight") { isLightIcons: Boolean ->
      val activity = appContext.currentActivity ?: return@Function false
      activity.runOnUiThread {
        try {
          if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return@runOnUiThread
          val root = windowRoots().lastOrNull { it !== activity.window.decorView && isOurWindow(it, activity) }
          if (root != null) {
            pinnedRoots[root] = true
            applyBarIcons(root, !isLightIcons, true)
          }
        } catch (e: Throwable) { /* the theme style stays */ }
      }
      true
    }

    Function("setWindowBackground") { color: String ->
      val activity = appContext.currentActivity ?: return@Function false
      activity.runOnUiThread {
        val window = activity.window
        val c = Color.parseColor(color)
        window.setBackgroundDrawable(ColorDrawable(c))
        // Android 8-9 draw a transparent navigation bar light whatever the app theme (pale icons vanished on it in a dark theme): the ground colour.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) window.navigationBarColor = c
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) window.isNavigationBarContrastEnforced = false
      }
      true
    }

  }

  private var appLocaleTag: String? = null

  // The app language for the date and time pickers (tag "pt-BR"; null = follow the phone).
  // The same language as the phone changes nothing (the phone's own regional format stays).
  // Android 13+: the official per-app language — every resource follows it (month names, weekday
  // letters, OK / Cancel), it survives a restart, and MainActivity handles locale changes itself
  // (configChanges locale|layoutDirection), so nothing restarts. Older Android: the process locale and
  // the resources, applied again after each configuration change (fold / unfold resets them; Android
  // 13+ never re-applies on a configuration change, B1).
  // Always on the main thread, posted after any configuration change in progress.
  private var legacyApplied = false

  private fun applyLocale(tag: String?) {
    Handler(Looper.getMainLooper()).post {
      val want = tag?.let { Locale.forLanguageTag(it) }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        val ctx = appContext.reactContext?.applicationContext ?: return@post
        val lm = ctx.getSystemService(LocaleManager::class.java) ?: return@post
        // B1 (Fold emulator 2026-12-02): the phone's own language is LocaleManager.systemLocales.
        // Resources.getSystem() inside the app process already carries the per-app language, so with pt
        // applied it read pt, cleared it, read en, set pt again... a configuration loop.
        val sys = lm.systemLocales.get(0)
        val same = want == null || want.language == sys?.language
        val target = if (same) LocaleList.getEmptyLocaleList() else LocaleList(want!!)
        // Written only when it really changes: every write is a configuration change for the app.
        if (lm.applicationLocales.toLanguageTags() != target.toLanguageTags()) lm.applicationLocales = target
        return@post
      }
      val sys = Resources.getSystem().configuration.locales.get(0)
      val same = want == null || want.language == sys.language
      if (same && !legacyApplied) return@post
      legacyApplied = !same
      val locale = if (same) sys else want!!
      Locale.setDefault(locale)
      val update = { res: Resources ->
        val cfg = Configuration(res.configuration)
        cfg.setLocale(locale)
        @Suppress("DEPRECATION")
        res.updateConfiguration(cfg, res.displayMetrics)
      }
      appContext.reactContext?.applicationContext?.resources?.let(update)
      appContext.currentActivity?.let { update(it.resources) }
    }
  }

  // Activity window plus every other window of OUR activity (React Native Modal dialogs), on the UI thread. Android 10+: the
  // platform's WindowInspector. Android 9 and older have no public window list: the activity window only (React Native copies its
  // systemUiVisibility onto a new dialog on API 30 and below, ReactModalHostView). A pinned sheet window is left alone.
  private fun reapplyNavIcons() {
    val light = navIconsLight ?: return
    val activity = appContext.currentActivity ?: return
    activity.runOnUiThread {
      try { applyBarIcons(activity.window.decorView, !light, false) } catch (e: Throwable) { /* next window */ }
      for (root in windowRoots()) {
        try {
          if (root === activity.window.decorView || !isOurWindow(root, activity)) continue
          if (pinnedRoots.containsKey(root)) continue
          applyBarIcons(root, !light, true)
        } catch (e: Throwable) { /* one window failing never stops the others */ }
      }
    }
  }

  private fun windowRoots(): List<View> =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) WindowInspector.getGlobalWindowViews() else emptyList()

  // A dialog window of OUR activity shares the activity's window token (its decor context is a DecorContext, which never unwraps to the
  // Activity), so the token tells our sheets from any other window of the process.
  private fun isOurWindow(root: View, activity: android.app.Activity): Boolean {
    val token = (root.layoutParams as? WindowManager.LayoutParams)?.token ?: return false
    return token === (activity.window.decorView.layoutParams as? WindowManager.LayoutParams)?.token
  }

  // The icons of the system bars of one window follow the app's resolved theme, never the phone's night mode (darkIcons true = dark
  // icons, for a light theme). A sheet window (a Dialog) gets BOTH bars: since Android 12 a dialog no longer inherits the activity's
  // light-status flag and takes the phone's night mode (a white status bar clock on a white sheet, Android 13 emulator 2026-12-15).
  // The activity window's status bar stays with expo-status-bar (status false), which the app drives from the same theme.
  private fun applyBarIcons(root: View, darkIcons: Boolean, status: Boolean) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      val mask = WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS or (if (status) WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS else 0)
      root.windowInsetsController?.setSystemBarsAppearance(if (darkIcons) mask else 0, mask)
    } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      @Suppress("DEPRECATION")
      val flags = root.systemUiVisibility
      @Suppress("DEPRECATION")
      val mask = View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR or (if (status) View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR else 0)
      @Suppress("DEPRECATION")
      root.systemUiVisibility = if (darkIcons) flags or mask else flags and mask.inv()
    }
  }
}
