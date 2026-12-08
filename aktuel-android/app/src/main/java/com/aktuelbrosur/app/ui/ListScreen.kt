package com.aktuelbrosur.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.outlined.AddShoppingCart
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.material3.FilterChip
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.NotificationsActive
import androidx.compose.material.icons.outlined.NotificationsOff
import androidx.compose.material.icons.outlined.LockOpen
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import com.aktuelbrosur.app.data.Basket
import com.aktuelbrosur.app.data.BasketRow
import com.aktuelbrosur.app.data.DateLabels
import com.aktuelbrosur.app.data.ListItem
import com.aktuelbrosur.app.data.Market
import java.time.LocalDate
import java.util.Locale

/** Ürün kartlarındaki "＋ Listeme ekle / ✓ Listemde" tuşu. */
@Composable
fun ListButton(inList: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Row(
        modifier
            .clip(RoundedCornerShape(8.dp))
            .background(if (inList) Color(0xFF16A34A) else Color(0xFFFEE2E2))
            .clickable(onClick = onClick)
            .padding(horizontal = 8.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center
    ) {
        Icon(
            if (inList) Icons.Filled.CheckCircle else Icons.Outlined.AddShoppingCart, null,
            tint = if (inList) Color.White else Color(0xFFB91C1C), modifier = Modifier.size(16.dp)
        )
        Spacer(Modifier.width(4.dp))
        Text(
            if (inList) "Listemde" else "Listeme ekle",
            color = if (inList) Color.White else Color(0xFFB91C1C), fontSize = 12.sp, fontWeight = FontWeight.Bold
        )
    }
}


/** Listem: seçilen ürünler gün ve markete göre. */
@Composable
fun ListScreen(state: UiState, vm: AppViewModel, nav: com.aktuelbrosur.app.Nav) {
    val ctx = LocalContext.current
    var mode by rememberSaveable { mutableIntStateOf(0) }
    val today = DateLabels.today()
    // Gün+market grupları: önce yaklaşanlar, sonra tarihsizler, en sonda geçmişler
    val groups = state.list.groupBy { it.deal.market to it.deal.start }
        .toList()
        .sortedWith(
            compareBy<Pair<Pair<Market, LocalDate?>, List<ListItem>>>(
                { p -> p.first.second?.let { if (it.isBefore(today)) 2 else 0 } ?: 1 },
                { p -> p.first.second?.toEpochDay() ?: 0L }
            )
        )

    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        item {
            ScreenHeader(
                "Listem",
                if (state.list.isEmpty()) "Kataloglardan alacağın ürünleri seç"
                else "${state.list.count { !it.bought }} ürün alınacak · ${state.list.count { it.bought }} alındı"
            )
        }

        if (state.list.any { !it.bought }) {
            item { BasketSummary(state.basket) }
            item {
                Row(Modifier.padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(selected = mode == 0, onClick = { mode = 0 }, label = { Text("Marketlere göre") })
                    FilterChip(selected = mode == 1, onClick = { mode = 1 }, label = { Text("En ucuz sepete göre") })
                }
            }
        }

        if (mode == 1 && state.list.any { !it.bought }) {
            val b = state.basket
            val byMarket = b.rows.groupBy { it.chosen?.deal?.market }
                .toList().sortedWith(compareBy({ it.first == null }, { it.first?.label ?: "" }))
            byMarket.forEach { (m, rows) ->
                item(key = "sepet|${m?.name}") { CheapCard(m, rows, vm, nav) }
            }
        }

        item { RemindSettings(state, vm) }
        // Kurulu hatırlatmaların listesi
        item { RemindersCard(state, vm) }

        if (state.list.isEmpty()) {
            item {
                Column(Modifier.padding(24.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Listen boş.", fontWeight = FontWeight.Bold, fontSize = 17.sp)
                    Text(
                        "\"Bu Hafta\" sekmesinde ya da bir aktüel gününün içinde ürünlerin altındaki " +
                            "\"Listeme ekle\" tuşuna bas.",
                        color = Color(0xFF6B7280)
                    )
                    Text(
                        "O gün gelince sana tek bildirimle \"Bugün BİM'de alacakların…\" diye hatırlatırım.",
                        color = Color(0xFF6B7280)
                    )
                }
            }
        }

        if (mode == 0) groups.forEach { (k, items) ->
            val (market, day) = k
            item(key = "${market.name}|$day") { DayCard(market, day, items, today, vm, nav, onShare = { shareText(ctx, listShareText(market, day, items)) }) }
        }

        if (state.list.any { it.bought }) {
            item {
                TextButton(onClick = vm::clearBought, modifier = Modifier.padding(horizontal = 16.dp)) {
                    Text("Alınanları listeden temizle")
                }
            }
        }
    }
}

@Composable
private fun RemindSettings(state: UiState, vm: AppViewModel) {
    Card(Modifier.fillMaxWidth().padding(horizontal = 16.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
        Column(Modifier.padding(horizontal = 12.dp, vertical = 6.dp)) {
            Text("🔔 Listem için otomatik hatırlatma", fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 6.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Bir gün önce akşam 20:00", Modifier.weight(1f))
                Switch(checked = state.remindEvening, onCheckedChange = { vm.setRemindPrefs(it, state.remindMorning) })
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("O gün sabah 08:30", Modifier.weight(1f))
                Switch(checked = state.remindMorning, onCheckedChange = { vm.setRemindPrefs(state.remindEvening, it) })
            }
        }
    }
}

@Composable
private fun DayCard(
    market: Market,
    day: LocalDate?,
    items: List<ListItem>,
    today: LocalDate,
    vm: AppViewModel,
    nav: com.aktuelbrosur.app.Nav,
    onShare: () -> Unit
) {
    val left = items.filter { !it.bought }
    val total = left.sumOf { (it.deal.priceValue ?: 0.0) * it.qty }
    Card(Modifier.fillMaxWidth().padding(horizontal = 16.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
        Column(Modifier.padding(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    RowSpaced {
                        MarketBadge(market)
                        if (day != null) {
                            val passed = day.isBefore(today)
                            Pill(
                                DateLabels.relative(day, today),
                                if (passed) Color(0xFFF3F4F6) else Color(0xFFFEE2E2),
                                if (passed) Color(0xFF4B5563) else Color(0xFFB91C1C)
                            )
                        }
                    }
                    Text(
                        day?.let { DateLabels.pretty(it) } ?: (items.first().deal.dateLabel.ifBlank { "Tarihsiz" }),
                        fontSize = 17.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 4.dp)
                    )
                    Text(
                        "${left.size} ürün (${left.sumOf { it.qty }} adet) alınacak" + if (total > 0) " · toplam ${money(total)}" else "",
                        fontSize = 13.sp, color = Color(0xFF6B7280)
                    )
                    if (day == null) {
                        Text(
                            if (market == Market.SOK) "Bu ürünler şu an mağazada geçerli (stoklarla sınırlı)."
                            else "Bu ürünlerin tarihi yok, hatırlatma kurulamaz.",
                            fontSize = 12.sp, color = Color(0xFF166534)
                        )
                    }
                }
                IconButton(onClick = onShare) { Icon(Icons.Outlined.Share, "Listeyi paylaş", tint = Color(0xFF6B7280)) }
            }
            items.sortedBy { it.bought }.forEach { item ->
                val d = item.deal
                Row(
                    Modifier.fillMaxWidth().padding(top = 6.dp).clickable { nav.product(d) },
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Checkbox(checked = item.bought, onCheckedChange = { vm.setBought(item.key, it) })
                    Box(Modifier.size(48.dp).clip(RoundedCornerShape(8.dp)).background(Color.White)) {
                        DealImage(d.image, Modifier.fillMaxSize())
                    }
                    Column(Modifier.weight(1f).padding(horizontal = 8.dp)) {
                        Text(
                            listOf(d.brand, d.title).filter { it.isNotBlank() }.joinToString(" "),
                            fontSize = 14.sp, maxLines = 2, overflow = TextOverflow.Ellipsis,
                            textDecoration = if (item.bought) TextDecoration.LineThrough else null,
                            color = if (item.bought) Color(0xFF9CA3AF) else Color.Unspecified
                        )
                        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 2.dp)) {
                            CategoryTag(d.category)
                            if (d.size.isNotBlank()) Text("  ${d.size}", fontSize = 12.sp, color = Color(0xFF6B7280), maxLines = 1)
                        }
                        Text(dateRangeText(d), fontSize = 11.sp, color = Color(0xFF166534))
                        // Adet: − 2 +
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            QtyButton("−", item.qty > 1) { vm.setQty(item.key, item.qty - 1) }
                            Text("${item.qty} adet", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(horizontal = 6.dp))
                            QtyButton("+", item.qty < 99) { vm.setQty(item.key, item.qty + 1) }
                            if (d.start != null && !d.start.isBefore(today)) {
                                IconButton(onClick = { vm.setItemRemind(d, !item.remind) }) {
                                    Icon(
                                        if (item.remind) Icons.Outlined.NotificationsActive else Icons.Outlined.NotificationsOff,
                                        if (item.remind) "Hatırlatmayı kapat" else "Hatırlatmayı aç",
                                        tint = if (item.remind) Color(0xFFDC2626) else Color(0xFF9CA3AF), modifier = Modifier.size(18.dp)
                                    )
                                }
                            }
                        }
                    }
                    Column(horizontalAlignment = Alignment.End) {
                        if (d.price.isNotBlank()) Text(d.price, fontWeight = FontWeight.Bold, color = Color(0xFFDC2626), fontSize = 14.sp)
                        val p = d.priceValue
                        if (p != null && item.qty > 1) Text("= ${money(p * item.qty)}", fontSize = 11.sp, color = Color(0xFF6B7280))
                    }
                    IconButton(onClick = { vm.removeFromList(item.key) }) {
                        Icon(Icons.Outlined.Close, "Listeden çıkar", tint = Color(0xFF9CA3AF), modifier = Modifier.size(18.dp))
                    }
                }
            }
        }
    }
}

@Composable
private fun QtyButton(text: String, enabled: Boolean, onClick: () -> Unit) {
    Box(
        Modifier.size(28.dp).clip(RoundedCornerShape(8.dp))
            .background(if (enabled) Color(0xFFFEE2E2) else Color(0xFFF3F4F6))
            .clickable(enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Text(text, fontWeight = FontWeight.Bold, color = if (enabled) Color(0xFFB91C1C) else Color(0xFF9CA3AF))
    }
}

private fun listShareText(market: Market, day: LocalDate?, items: List<ListItem>): String {
    val head = "${market.label} alışveriş listem" + (day?.let { " · ${DateLabels.pretty(it)}" } ?: "")
    val lines = items.filter { !it.bought }.joinToString("\n") { i ->
        val d = i.deal
        "• " + (if (i.qty > 1) "${i.qty} × " else "") + listOf(d.brand, d.title, d.size).filter { it.isNotBlank() }.joinToString(" ") +
            (if (d.price.isNotBlank()) " — ${d.price}" else "")
    }
    val total = items.filter { !it.bought }.sumOf { (it.deal.priceValue ?: 0.0) * it.qty }
    return "$head\n\n$lines" + (if (total > 0) "\n\nToplam: ${money(total)}" else "")
}


private val GREEN = Color(0xFF16A34A)

/** Akıllı sepet özeti: "Tek marketten al" ve "Karışık en ucuz". */
@Composable
private fun BasketSummary(b: Basket) {
    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Card(Modifier.weight(1f), colors = CardDefaults.cardColors(containerColor = Color.White)) {
            Column(Modifier.padding(12.dp)) {
                Text("Tek Market En Ucuz Toplam", fontSize = 12.sp, color = Color(0xFF6B7280), fontWeight = FontWeight.SemiBold)
                val s = b.single
                if (s == null) {
                    Text("Fiyatlı ürün yok", fontSize = 14.sp)
                } else {
                    MarketBadge(s.market, Modifier.padding(top = 4.dp))
                    Text(money(s.total), fontSize = 20.sp, fontWeight = FontWeight.ExtraBold, modifier = Modifier.padding(top = 2.dp))
                    Text(
                        if (s.complete) "Bütün ürünler bu markette" else "${s.covered} / ${s.of} ürün bu markette; hepsini tutan market yok",
                        fontSize = 11.sp, color = if (s.complete) Color(0xFF6B7280) else Color(0xFFB45309)
                    )
                }
            }
        }
        Card(Modifier.weight(1f), colors = CardDefaults.cardColors(containerColor = Color(0xFFF0FDF4))) {
            Column(Modifier.padding(12.dp)) {
                Text("Karışık En Ucuz Toplam", fontSize = 12.sp, color = Color(0xFF166534), fontWeight = FontWeight.SemiBold)
                Text(money(b.mixedTotal), fontSize = 20.sp, fontWeight = FontWeight.ExtraBold, color = Color(0xFF166534), modifier = Modifier.padding(top = 4.dp))
                Text("${b.mixedMarkets} market · ${b.rows.size} ürün · ${b.pieces} adet", fontSize = 12.sp, color = Color(0xFF166534))
                val save = b.saving
                Text(
                    when {
                        save == null -> "Tek market kıyası yok"
                        save > 0.004 -> "Tek markete göre ${money(save)} tasarruf"
                        else -> "Tek market zaten en ucuz"
                    },
                    fontSize = 11.sp, color = Color(0xFF166534), fontWeight = FontWeight.Bold
                )
            }
        }
    }
    if (b.unpriced > 0) {
        Text("${b.unpriced} ürünün fiyatı yok, toplama girmedi.", fontSize = 11.sp, color = Color(0xFF9CA3AF), modifier = Modifier.padding(horizontal = 16.dp, vertical = 2.dp))
    }
}

/** "En ucuz sepete göre": bir marketten alınacaklar. */
@Composable
private fun CheapCard(market: Market?, rows: List<BasketRow>, vm: AppViewModel, nav: com.aktuelbrosur.app.Nav) {
    val total = rows.sumOf { (it.chosen?.price ?: 0.0) * it.qty }
    Card(Modifier.fillMaxWidth().padding(horizontal = 16.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
        Column(Modifier.padding(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (market != null) MarketBadge(market) else Text("Fiyatsız ürünler", fontWeight = FontWeight.Bold)
                Spacer(Modifier.weight(1f))
                if (total > 0) Text(money(total), fontWeight = FontWeight.ExtraBold, fontSize = 16.sp)
            }
            rows.forEach { r -> BasketLine(r, vm, nav) }
        }
    }
}

@Composable
private fun BasketLine(r: BasketRow, vm: AppViewModel, nav: com.aktuelbrosur.app.Nav) {
    val d = r.item.deal
    val cheap = r.cheapest
    val good = r.addedIsCheapest
    Column(
        Modifier.fillMaxWidth().padding(top = 8.dp).clip(RoundedCornerShape(10.dp))
            .background(if (good) Color(0xFFF0FDF4) else Color(0xFFFFFBEB)).clickable { nav.product(d) }.padding(6.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Checkbox(checked = r.item.bought, onCheckedChange = { vm.setBought(r.item.key, it) })
            Column(Modifier.weight(1f)) {
                Text(
                    listOf(d.brand, d.title, d.size).filter { it.isNotBlank() }.joinToString(" "),
                    fontSize = 13.sp, fontWeight = FontWeight.Medium, maxLines = 2, overflow = TextOverflow.Ellipsis
                )
                Text(
                    (if (r.qty > 1) "${r.qty} adet · " else "") + "Eklenen: ${d.market.label} ${r.addedPrice?.let { money(it) } ?: "fiyat yok"}",
                    fontSize = 12.sp, color = Color(0xFF4B5563)
                )
                if (cheap != null) {
                    Text(
                        "En ucuz: ${cheap.deal.market.label} ${money(cheap.price)}" +
                            if (good) " ✓" else " · fark ${money(r.diff)}",
                        fontSize = 12.sp, color = if (good) GREEN else Color(0xFFB45309), fontWeight = FontWeight.SemiBold
                    )
                }
                if (r.item.locked) Text("Bu marketten alınacak (kilitli)", fontSize = 11.sp, color = Color(0xFF6B7280))
                r.similarTip?.let { t ->
                    Text(
                        "Öneri (benzeri): ${t.deal.market.label} ${listOf(t.deal.brand, t.deal.title, t.deal.size).filter { it.isNotBlank() }.joinToString(" ")} ${money(t.price)}",
                        fontSize = 11.sp, color = Color(0xFF6B7280), maxLines = 2, overflow = TextOverflow.Ellipsis
                    )
                }
            }
            Column(
                Modifier.width(64.dp).clip(RoundedCornerShape(8.dp)).clickable { vm.setLock(r.item.key, !r.item.locked) }.padding(4.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Icon(
                    if (r.item.locked) Icons.Outlined.Lock else Icons.Outlined.LockOpen, null,
                    tint = if (r.item.locked) Color(0xFFDC2626) else Color(0xFF9CA3AF), modifier = Modifier.size(20.dp)
                )
                Text(
                    if (r.item.locked) "Kilitli" else "Bunu bu marketten al", fontSize = 9.sp, lineHeight = 10.sp,
                    color = Color(0xFF6B7280), textAlign = androidx.compose.ui.text.style.TextAlign.Center
                )
            }
        }
    }
}
