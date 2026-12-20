package com.gokulp.nemo

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import org.json.JSONObject
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager

/**
 * Zero-dependency Android AlarmManager + NotificationCompat bridge for Nemo reminders.
 * Uses set / setInexactRepeating so no SCHEDULE_EXACT_ALARM special permission is needed on Android 14/15.
 */
class NemoNotificationsPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
    listOf(NemoNotificationsModule(context))

  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}

class NemoNotificationsModule(private val context: ReactApplicationContext) :
  ReactContextBaseJavaModule(context) {

  private val prefs: SharedPreferences by lazy {
    context.getSharedPreferences("nemo_scheduled_reminders", Context.MODE_PRIVATE)
  }

  override fun getName() = "NemoNotifications"

  private fun alarmManager(): AlarmManager? =
    context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager

  private fun buildPendingIntent(
    id: Int,
    title: String,
    body: String,
    route: String,
  ): PendingIntent {
    val intent = Intent(context, NemoReminderReceiver::class.java).apply {
      putExtra(NemoReminderReceiver.EXTRA_ID, id)
      putExtra(NemoReminderReceiver.EXTRA_TITLE, title)
      putExtra(NemoReminderReceiver.EXTRA_BODY, body)
      putExtra(NemoReminderReceiver.EXTRA_ROUTE, route)
    }
    return PendingIntent.getBroadcast(
      context,
      id,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  @ReactMethod
  fun scheduleReminder(
    id: Int,
    title: String,
    body: String,
    route: String,
    delayMs: Double,
    repeatIntervalMs: Double,
    promise: Promise,
  ) {
    try {
      NemoReminderReceiver.ensureChannel(context)
      val manager = alarmManager()
      if (manager == null) {
        promise.resolve(false)
        return
      }
      val triggerAt = System.currentTimeMillis() + delayMs.toLong().coerceAtLeast(1000L)
      val pending = buildPendingIntent(id, title, body, route)
      manager.cancel(pending)
      val interval = repeatIntervalMs.toLong()
      if (interval > 0L) {
        manager.setInexactRepeating(AlarmManager.RTC_WAKEUP, triggerAt, interval, pending)
      } else {
        manager.set(AlarmManager.RTC_WAKEUP, triggerAt, pending)
      }
      val ids = prefs.getStringSet("ids", emptySet())?.toMutableSet() ?: mutableSetOf()
      ids.add(id.toString())
      val spec = JSONObject().apply {
        put("id", id)
        put("title", title)
        put("body", body)
        put("route", route)
        put("delayMs", delayMs.toLong().coerceAtLeast(1000L))
        put("repeatIntervalMs", interval)
      }
      prefs.edit()
        .putStringSet("ids", ids)
        .putString("spec_$id", spec.toString())
        .apply()
      promise.resolve(true)
    } catch (_: Exception) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun notifyNow(id: Int, title: String, body: String, route: String, promise: Promise) {
    try {
      NemoReminderReceiver.showNotification(context, id, title, body, route)
      promise.resolve(true)
    } catch (_: Exception) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun cancelReminder(id: Int, promise: Promise) {
    try {
      val manager = alarmManager()
      val pending = buildPendingIntent(id, "", "", "home")
      manager?.cancel(pending)
      val ids = prefs.getStringSet("ids", emptySet())?.toMutableSet() ?: mutableSetOf()
      ids.remove(id.toString())
      prefs.edit().putStringSet("ids", ids).remove("spec_$id").apply()
      promise.resolve(true)
    } catch (_: Exception) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun cancelAll(promise: Promise) {
    try {
      val manager = alarmManager()
      val ids = prefs.getStringSet("ids", emptySet()) ?: emptySet()
      val editor = prefs.edit().remove("ids")
      for (rawId in ids) {
        val id = rawId.toIntOrNull() ?: continue
        manager?.cancel(buildPendingIntent(id, "", "", "home"))
        editor.remove("spec_$id")
      }
      editor.apply()
      promise.resolve(true)
    } catch (_: Exception) {
      promise.resolve(false)
    }
  }
}
