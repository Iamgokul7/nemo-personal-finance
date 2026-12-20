package com.gokulp.nemo

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import org.json.JSONObject

/**
 * Displays Nemo financial reminder notifications even when the app is closed,
 * and re-arms enabled alarms automatically after a device reboot (BOOT_COMPLETED).
 * Tapping a notification opens the corresponding nemo:// deep-link screen.
 */
class NemoReminderReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action == Intent.ACTION_BOOT_COMPLETED || intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) {
      reschedulePersistedReminders(context)
      return
    }
    val id = intent.getIntExtra(EXTRA_ID, 1001)
    val title = intent.getStringExtra(EXTRA_TITLE) ?: "Nemo reminder"
    val body = intent.getStringExtra(EXTRA_BODY) ?: "Check in on your monthly finances."
    val route = intent.getStringExtra(EXTRA_ROUTE)?.trimStart('/') ?: "home"
    showNotification(context, id, title, body, route)
  }

  private fun reschedulePersistedReminders(context: Context) {
    try {
      val prefs = context.getSharedPreferences("nemo_scheduled_reminders", Context.MODE_PRIVATE)
      val ids = prefs.getStringSet("ids", emptySet()) ?: return
      val manager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
      ensureChannel(context)
      for (rawId in ids) {
        val id = rawId.toIntOrNull() ?: continue
        val rawSpec = prefs.getString("spec_$id", null) ?: continue
        val spec = JSONObject(rawSpec)
        val title = spec.optString("title", "Nemo reminder")
        val body = spec.optString("body", "Check in on your monthly finances.")
        val route = spec.optString("route", "home")
        val delayMs = spec.optLong("delayMs", 86_400_000L).coerceAtLeast(60_000L)
        val repeatIntervalMs = spec.optLong("repeatIntervalMs", 0L)

        val alarmIntent = Intent(context, NemoReminderReceiver::class.java).apply {
          putExtra(EXTRA_ID, id)
          putExtra(EXTRA_TITLE, title)
          putExtra(EXTRA_BODY, body)
          putExtra(EXTRA_ROUTE, route)
        }
        val pending = PendingIntent.getBroadcast(
          context,
          id,
          alarmIntent,
          PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val triggerAt = System.currentTimeMillis() + delayMs
        manager.cancel(pending)
        if (repeatIntervalMs > 0L) {
          manager.setInexactRepeating(AlarmManager.RTC_WAKEUP, triggerAt, repeatIntervalMs, pending)
        } else {
          manager.set(AlarmManager.RTC_WAKEUP, triggerAt, pending)
        }
      }
    } catch (_: Exception) {
      // Safe guard if SharedPreferences or AlarmManager is unavailable during early boot.
    }
  }

  companion object {
    const val CHANNEL_ID = "nemo_reminders"
    const val EXTRA_ID = "nemo_notification_id"
    const val EXTRA_TITLE = "nemo_notification_title"
    const val EXTRA_BODY = "nemo_notification_body"
    const val EXTRA_ROUTE = "nemo_notification_route"

    fun ensureChannel(context: Context) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
          ?: return
        if (manager.getNotificationChannel(CHANNEL_ID) == null) {
          val channel = NotificationChannel(
            CHANNEL_ID,
            "Nemo Financial Reminders",
            NotificationManager.IMPORTANCE_DEFAULT,
          ).apply {
            description = "Budget reminders, savings goal check-ins, spending alerts, and monthly summaries."
          }
          manager.createNotificationChannel(channel)
        }
      }
    }

    fun showNotification(context: Context, id: Int, title: String, body: String, route: String) {
      ensureChannel(context)
      val safeRoute = if (route.isBlank()) "home" else route.trimStart('/')
      val launchIntent = Intent(Intent.ACTION_VIEW, Uri.parse("nemo://$safeRoute")).apply {
        setPackage(context.packageName)
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
      }
      val pendingIntent = PendingIntent.getActivity(
        context,
        id,
        launchIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
      val smallIcon = context.applicationInfo.icon
      val notification = NotificationCompat.Builder(context, CHANNEL_ID)
        .setSmallIcon(smallIcon)
        .setContentTitle(title)
        .setContentText(body)
        .setStyle(NotificationCompat.BigTextStyle().bigText(body))
        .setPriority(NotificationCompat.PRIORITY_DEFAULT)
        .setAutoCancel(true)
        .setContentIntent(pendingIntent)
        .build()

      try {
        NotificationManagerCompat.from(context).notify(id, notification)
      } catch (_: SecurityException) {
        // Notification permission not granted on Android 13+.
      }
    }
  }
}
