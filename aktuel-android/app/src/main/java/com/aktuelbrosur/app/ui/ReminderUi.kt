package com.aktuelbrosur.app.ui

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.NotificationsActive
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.NotificationAdd
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import com.aktuelbrosur.app.data.DateLabels
import com.aktuelbrosur.app.data.Deal
import com.aktuelbrosur.app.data.DealGroup
import com.aktuelbrosur.app.notif.Reminder
import java.text.SimpleDateFormat
import java.time.LocalDate
import java.time.ZoneId
import java.util.Date
import java.util.Locale

/** Hatırlatma zamanı seçenekleri. */
enum class RemindWhen(val label: String) {
    EVENING("Bir gün önce akşam 20:00"),
    MORNING("O gün sabah 08:30");

    fun at(start: LocalDate): Long {
        val t = when (this) {
            EVENING -> start.minusDays(1).atTime(20, 0)
            MORNING -> start.atTime(8, 30)
        }
        return t.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
    }
}

/** Hatırlatma konusu: bir aktüel günü ya da tek bir ürün. */
sealed interface RemindTarget {
    val start: LocalDate
    fun id(w: RemindWhen): String
    fun build(w: RemindWhen): Reminder

    data class Day(val g: DealGroup) : RemindTarget {
        override val start: LocalDate get() = g.start!!
        override fun id(w: RemindWhen) = "G|${g.key}|${w.name}"
        override fun build(w: RemindWhen): Reminder {
            val when_ = if (w == RemindWhen.EVENING) "Yarın" else "Bugün"
            val sample = g.products.take(4).joinToString(", ") { d -> listOfNotNull(d.title, d.price.ifBlank { null }).joinToString(" ") }
            return Reminder(
                id(w),
                "$when_ ${g.market.label} aktüeli: ${DateLabels.pretty(start)}",
                "${g.products.size} ürün geliyor. $sample…",
                w.at(start)
            )
        }
    }

    data class Product(val d: Deal) : RemindTarget {
        override val start: LocalDate get() = d.start!!
        override fun id(w: RemindWhen) = "D|${d.market.name}|${d.dateLabel}|${d.brand}|${d.title}|${d.size}|${w.name}"
        override fun build(w: RemindWhen): Reminder {
            val when_ = if (w == RemindWhen.EVENING) "Yarın" else "Bugün"
            val name = listOf(d.brand, d.title, d.size).filter { it.isNotBlank() }.joinToString(" ")
            return Reminder(
                id(w),
                "$when_ ${d.market.label}'de: ${d.title}",
                "$name — ${d.price.ifBlank { "fiyat sitede" }} (${DateLabels.pretty(start)})",
                w.at(start)
            )
        }
    }
}

fun RemindTarget.isSet(reminders: List<Reminder>): Boolean =
    RemindWhen.entries.any { w -> reminders.any { it.id == id(w) } }

/** Zil simgesi: kuruluysa dolu/kırmızı. */
@Composable
fun BellButton(target: RemindTarget, state: UiState, tint: Color = Color(0xFFDC2626), onClick: () -> Unit) {
    val set = target.isSet(state.reminders)
    IconButton(onClick = onClick) {
        Icon(
            if (set) Icons.Filled.NotificationsActive else Icons.Outlined.NotificationAdd,
            if (set) "Hatırlatma kurulu" else "Hatırlatma kur",
            tint = tint
        )
    }
}

/** Hatırlatma kurma / kaldırma penceresi. */
@Composable
fun ReminderDialog(target: RemindTarget, state: UiState, vm: AppViewModel, onDismiss: () -> Unit) {
    val ctx = LocalContext.current
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { }
    val now = System.currentTimeMillis()
    val title = when (target) {
        is RemindTarget.Day -> "${target.g.market.label} · ${DateLabels.pretty(target.start)}"
        is RemindTarget.Product -> target.d.title
    }
    AlertDialog(
        onDismissRequest = onDismiss,
        icon = { Icon(Icons.Filled.NotificationsActive, null, tint = Color(0xFFDC2626)) },
        title = { Text("Hatırlatma kur", fontWeight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(title, fontWeight = FontWeight.SemiBold)
                Text(DateLabels.relative(target.start), fontSize = 13.sp, color = Color(0xFF6B7280))
                RemindWhen.entries.forEach { w ->
                    val set = state.reminders.any { it.id == target.id(w) }
                    val at = w.at(target.start)
                    val passed = at <= now
                    if (set) {
                        Button(
                            onClick = { vm.removeReminder(target.id(w)) },
                            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF16A34A)),
                            modifier = Modifier.fillMaxWidth()
                        ) { Text("✓ ${w.label} (kaldırmak için dokun)") }
                    } else {
                        OutlinedButton(
                            enabled = !passed,
                            onClick = {
                                askNotificationPermission(ctx) { permission.launch(it) }
                                vm.addReminder(target.build(w))
                            },
                            modifier = Modifier.fillMaxWidth()
                        ) { Text(if (passed) "${w.label} (geçti)" else w.label) }
                    }
                }
            }
        },
        confirmButton = { TextButton(onClick = onDismiss) { Text("Tamam") } }
    )
}

private fun askNotificationPermission(ctx: Context, launch: (String) -> Unit) {
    if (Build.VERSION.SDK_INT >= 33 &&
        ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
    ) launch(Manifest.permission.POST_NOTIFICATIONS)
}

/** "Bu Hafta" ekranının üstündeki kurulu hatırlatmalar listesi. */
@Composable
fun RemindersCard(state: UiState, vm: AppViewModel) {
    if (state.reminders.isEmpty()) return
    val f = SimpleDateFormat("d MMMM EEEE HH:mm", Locale("tr", "TR"))
    Card(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp),
        colors = CardDefaults.cardColors(containerColor = Color(0xFFFEF2F2))
    ) {
        Column(Modifier.padding(12.dp)) {
            Text("🔔 Kurulu hatırlatmalar (${state.reminders.size})", fontWeight = FontWeight.Bold)
            state.reminders.sortedBy { it.at }.forEach { r ->
                Row(
                    Modifier.fillMaxWidth().padding(top = 6.dp).clip(RoundedCornerShape(8.dp)).background(Color.White)
                        .padding(start = 10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(Modifier.weight(1f).padding(vertical = 6.dp)) {
                        Text(r.title, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                        Text("Çalacak: ${f.format(Date(r.at))}", fontSize = 12.sp, color = Color(0xFF6B7280))
                    }
                    IconButton(onClick = { vm.removeReminder(r.id) }) {
                        Icon(Icons.Outlined.Close, "Kaldır", tint = Color(0xFF9CA3AF), modifier = Modifier.size(18.dp))
                    }
                }
            }
        }
    }
}

/** Telefonun paylaş menüsünü açar (WhatsApp vb.). */
fun shareText(context: Context, text: String) {
    val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text)
    runCatching { context.startActivity(Intent.createChooser(send, "Paylaş")) }
}

/** Bir aktüel gününün paylaşım metni; bağlantı marketin kendi sitesine gider. */
fun groupShareText(g: DealGroup): String {
    val head = "${g.market.label} aktüel · ${groupTitle(g)}"
    val lines = g.products.take(40).joinToString("\n") { d ->
        "• " + listOf(d.brand, d.title, d.size).filter { it.isNotBlank() }.joinToString(" ") +
            (if (d.price.isNotBlank()) " — ${d.price}" else "")
    }
    val more = if (g.products.size > 40) "\n…ve ${g.products.size - 40} ürün daha" else ""
    return "$head\n\n$lines$more\n\n${g.market.links.first().second}"
}

/** Tek ürünün paylaşım metni; bağlantı marketin kendi ürün sayfasıdır. */
fun dealShareText(d: Deal): String {
    val name = listOf(d.brand, d.title, d.size).filter { it.isNotBlank() }.joinToString(" ")
    val day = d.start?.let { DateLabels.pretty(it) } ?: d.dateLabel
    val price = if (d.oldPrice.isNotBlank()) "${d.oldPrice} yerine ${d.price}" else d.price
    return "${d.market.label} · $day\n$name${if (price.isNotBlank()) " — $price" else ""}\n${d.link.ifBlank { d.market.links.first().second }}"
}
