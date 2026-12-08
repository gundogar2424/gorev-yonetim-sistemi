package com.aktuelbrosur.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculatePan
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChanged
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.aktuelbrosur.app.data.Deal
import com.aktuelbrosur.app.data.Pool

// ---------------------------------------------------------------- Ayarlar

@Composable
fun SettingsScreen(state: UiState, vm: AppViewModel) {
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item { ScreenHeader("Ayarlar", "Hesap yok, sunucu yok: her şey bu telefonda") }
        item {
            SettingsCard("Bildirimler") {
                SwitchRow("Bildirimler açık", "Kapalıyken hiçbir hatırlatma gösterilmez", state.notifications, vm::setNotifications)
                SwitchRow("Bir gün önce akşam 20:00", "Kampanya başlamadan önceki akşam", state.remindEvening) { vm.setRemindPrefs(it, state.remindMorning) }
                SwitchRow("Başladığı gün sabah 08:30", "Günlük tekrar yok; yalnızca bu iki zaman", state.remindMorning) { vm.setRemindPrefs(state.remindEvening, it) }
                Text("Ürün başına hatırlatmayı ürün sayfasından ya da Listem'den kapatabilirsiniz.", fontSize = 12.sp, color = Color(0xFF6B7280))
            }
        }
        item {
            SettingsCard("Kartlar") {
                SwitchRow("Kaynak etiketini göster", "Kartın altında küçük \"Kaynak: Aktuelim\" yazısı", state.showSource, vm::setShowSource)
            }
        }
        item {
            SettingsCard("Marketler") {
                Text("Kapatılan market çekilmez ve gösterilmez.", fontSize = 12.sp, color = Color(0xFF6B7280))
                Pool.MARKETS.forEach { m ->
                    val n = state.deals.count { it.market == m && !it.posterOnly }
                    SwitchRow(m.label, if (n > 0) "$n ürün" else "ürün yok", m !in state.hiddenMarkets) { vm.setMarketVisible(m, it) }
                    state.sourceNotes[m]?.takeIf { it.isNotBlank() }?.let { note ->
                        Text(note, fontSize = 11.sp, color = Color(0xFF9CA3AF), modifier = Modifier.padding(bottom = 4.dp))
                    }
                }
                Text("Hakmar: yalnızca Yakınımda'da en yakın mağaza olarak gösterilir.", fontSize = 12.sp, color = Color(0xFF6B7280))
            }
        }
        item {
            SettingsCard("Kaynak havuzu") {
                Text(
                    "Sıra: marketin resmi sitesi (doğruluk) → Aktuelim (tamlık, başlangıç-bitiş tarihi) → haber siteleri (yedek). " +
                        "Aynı ürün (ad + gramaj) iki kaynakta varsa bir kez gösterilir. Her kaynağın ürün sayısı ayrı doğrulanır; " +
                        "sayı tutmazsa 3 kez yeniden denenir. Broşür (PDF) hiçbir yerde gösterilmez.",
                    fontSize = 12.sp, color = Color(0xFF4B5563)
                )
                Text(
                    "Cimri ve Akakçe uygulamanın okumasını bot korumasıyla engelliyor; bu koruma aşılmaz. Market Fiyatı yalnızca raf fiyatı verir, kampanya listesi vermez.",
                    fontSize = 12.sp, color = Color(0xFF6B7280), modifier = Modifier.padding(top = 4.dp)
                )
            }
        }
        item {
            Text("Aktüel Takip ${com.aktuelbrosur.app.BuildConfig.VERSION_NAME}", fontSize = 12.sp, color = Color(0xFF9CA3AF), modifier = Modifier.padding(horizontal = 16.dp))
        }
    }
}

@Composable
private fun SettingsCard(title: String, content: @Composable () -> Unit) {
    Card(Modifier.fillMaxWidth().padding(horizontal = 16.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(title, fontWeight = FontWeight.Bold, fontSize = 16.sp)
            content()
        }
    }
}

@Composable
private fun SwitchRow(title: String, sub: String?, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(title, fontSize = 14.sp)
            if (sub != null) Text(sub, fontSize = 11.sp, color = Color(0xFF6B7280))
        }
        Switch(checked = checked, onCheckedChange = onChange)
    }
}

// ---------------------------------------------------------------- Tam ekran resim

/**
 * Tam ekran resim: iki parmakla büyütme, çift dokunuşla 2,5x, sağa-sola kaydırarak diğer ürünlerin resimleri.
 * Kapatınca (geri) açıldığı yere döner.
 */
@Composable
fun ImageViewer(deals: List<Deal>, start: Int, onBack: () -> Unit) {
    val pager = rememberPagerState(initialPage = start.coerceIn(0, (deals.size - 1).coerceAtLeast(0))) { deals.size }
    Box(Modifier.fillMaxSize().background(Color.Black)) {
        HorizontalPager(pager, Modifier.fillMaxSize(), beyondViewportPageCount = 1) { page ->
            ZoomableImage(deals[page].image)
        }
        val d = deals.getOrNull(pager.currentPage)
        Row(
            Modifier.fillMaxWidth().background(Color(0x99000000)).statusBarsPadding().padding(4.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onBack) { Icon(Icons.Outlined.Close, "Kapat", tint = Color.White) }
            Column(Modifier.weight(1f)) {
                if (d != null) {
                    Text(listOf(d.brand, d.title, d.size).filter { it.isNotBlank() }.joinToString(" "), color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text("${d.market.label} · ${d.price} · ${pager.currentPage + 1} / ${deals.size}", color = Color(0xFFD1D5DB), fontSize = 12.sp)
                }
            }
        }
        Text(
            "İki parmakla büyütün · çift dokunun · kaydırın",
            color = Color(0xFFD1D5DB), fontSize = 12.sp,
            modifier = Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(12.dp)
        )
    }
}

@Composable
private fun ZoomableImage(url: String) {
    var scale by remember { mutableFloatStateOf(1f) }
    var offset by remember { mutableStateOf(Offset.Zero) }
    Box(
        Modifier.fillMaxSize()
            .pointerInput(Unit) {
                detectTapGestures(onDoubleTap = { scale = if (scale > 1.5f) 1f else 2.5f; offset = Offset.Zero })
            }
            .pointerInput(Unit) {
                awaitEachGesture {
                    awaitFirstDown(requireUnconsumed = false)
                    do {
                        val event = awaitPointerEvent()
                        val multi = event.changes.count { it.pressed } > 1
                        // Büyütülmüşken ya da iki parmakla: resim hareket eder; normalde kaydırma sayfa değiştirir
                        if (multi || scale > 1.01f) {
                            scale = (scale * event.calculateZoom()).coerceIn(1f, 5f)
                            offset = if (scale <= 1.01f) Offset.Zero else offset + event.calculatePan()
                            event.changes.forEach { if (it.positionChanged()) it.consume() }
                        }
                    } while (event.changes.any { it.pressed })
                }
            },
        contentAlignment = Alignment.Center
    ) {
        DealImage(
            url,
            Modifier.fillMaxWidth().graphicsLayer {
                scaleX = scale; scaleY = scale; translationX = offset.x; translationY = offset.y
            }
        )
    }
}
