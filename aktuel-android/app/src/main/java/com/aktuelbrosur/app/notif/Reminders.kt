package com.aktuelbrosur.app.notif

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.aktuelbrosur.app.MainActivity
import com.aktuelbrosur.app.R
import org.json.JSONArray
import org.json.JSONObject

/** Kurulmuş bir hatırlatma. */
data class Reminder(
    /** Aynı şeye iki kez kurulmasın diye sabit anahtar (ör. "BIM|08 Aralık Salı|sabah") */
    val id: String,
    val title: String,
    val text: String,
    /** Çalacağı an (epoch ms) */
    val at: Long
)

/**
 * Hatırlatmaları telefonda saklar ve AlarmManager ile kurar.
 * Telefon yeniden başlarsa BootReceiver hepsini yeniden kurar.
 */
object Reminders {
    private const val PREFS = "reminders"
    private const val KEY = "list"
    const val CHANNEL = "aktuel_hatirlatma"

    fun list(context: Context): List<Reminder> {
        val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null) ?: return emptyList()
        return runCatching {
            val arr = JSONArray(raw)
            (0 until arr.length()).map { i ->
                val o = arr.getJSONObject(i)
                Reminder(o.getString("id"), o.getString("t"), o.getString("x"), o.getLong("at"))
            }
        }.getOrDefault(emptyList())
    }

    private fun save(context: Context, list: List<Reminder>) {
        val arr = JSONArray()
        list.forEach { arr.put(JSONObject().put("id", it.id).put("t", it.title).put("x", it.text).put("at", it.at)) }
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, arr.toString()).apply()
    }

    fun add(context: Context, r: Reminder) {
        save(context, list(context).filter { it.id != r.id } + r)
        schedule(context, r)
    }

    fun remove(context: Context, id: String) {
        val list = list(context)
        list.firstOrNull { it.id == id }?.let { cancel(context, it) }
        save(context, list.filter { it.id != id })
    }

    /** Kimliği bu önekle başlayan tüm hatırlatmaları kaldır (ör. listenin otomatik hatırlatmaları). */
    fun removeByPrefix(context: Context, prefix: String) {
        val list = list(context)
        list.filter { it.id.startsWith(prefix) }.forEach { cancel(context, it) }
        save(context, list.filterNot { it.id.startsWith(prefix) })
    }

    /** Zamanı geçenleri temizle, kalanları yeniden kur (açılışta ve telefon yeniden başlayınca). */
    fun rescheduleAll(context: Context) {
        val now = System.currentTimeMillis()
        val (future, past) = list(context).partition { it.at > now - 60_000 }
        if (past.isNotEmpty()) save(context, future)
        future.forEach { schedule(context, it) }
    }

    private fun pending(context: Context, r: Reminder): PendingIntent {
        val i = Intent(context, ReminderReceiver::class.java).putExtra("id", r.id)
        return PendingIntent.getBroadcast(
            context, r.id.hashCode(), i,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun schedule(context: Context, r: Reminder) {
        val am = context.getSystemService(AlarmManager::class.java) ?: return
        // Tam dakika gerekmez; uyku modunda da çalışan (birkaç dakika sapabilen) alarm yeterli
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, r.at, pending(context, r))
    }

    private fun cancel(context: Context, r: Reminder) {
        context.getSystemService(AlarmManager::class.java)?.cancel(pending(context, r))
    }

    fun ensureChannel(context: Context) {
        val nm = context.getSystemService(NotificationManager::class.java) ?: return
        if (nm.getNotificationChannel(CHANNEL) == null) {
            nm.createNotificationChannel(
                NotificationChannel(CHANNEL, "Aktüel hatırlatmaları", NotificationManager.IMPORTANCE_HIGH).apply {
                    description = "Kurduğunuz aktüel/ürün hatırlatmaları"
                }
            )
        }
    }

    fun show(context: Context, r: Reminder) {
        ensureChannel(context)
        val open = PendingIntent.getActivity(
            context, 0,
            Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val n = NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(r.title)
            .setContentText(r.text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(r.text))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(open)
            .build()
        runCatching { NotificationManagerCompat.from(context).notify(r.id.hashCode(), n) }
    }
}

/** Alarm çalınca bildirimi gösterir. */
class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val id = intent.getStringExtra("id") ?: return
        val r = Reminders.list(context).firstOrNull { it.id == id } ?: return
        // Ayarlar'da bildirimler kapalıysa gösterme
        val on = context.getSharedPreferences("listem", Context.MODE_PRIVATE).getBoolean("notif", true)
        if (on) Reminders.show(context, r)
        Reminders.remove(context, id)
    }
}

/** Telefon yeniden başlayınca hatırlatmaları yeniden kurar. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED) Reminders.rescheduleAll(context)
    }
}
