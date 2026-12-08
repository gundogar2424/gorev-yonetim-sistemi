package com.aktuelbrosur.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.aktuelbrosur.app.Nav
import com.aktuelbrosur.app.data.DateLabels
import com.aktuelbrosur.app.data.Deal
import com.aktuelbrosur.app.data.Item
import com.aktuelbrosur.app.data.Market
import com.aktuelbrosur.app.data.validity
import java.time.LocalDate
import java.util.Locale

private val TR = Locale("tr", "TR")
fun money(v: Double): String = String.format(TR, "%,.2f ₺", v)
private val GREEN = Color(0xFF16A34A)

/** Kampanyanın ne zaman geçerli olduğu, kısa: "Şu an geçerli", "Perşembe 11 Aralık", "01-31 Aralık". */
fun validityText(d: Deal, today: LocalDate): String {
    val s = d.start
    val e = d.end
    return when {
        s == null -> if (d.market == Market.SOK || d.market == Market.MIGROS) "Şu an geçerli" else d.dateLabel
        e != null -> d.dateLabel.ifBlank { "${DateLabels.pretty(s)} – ${DateLabels.pretty(e)}" }
        else -> DateLabels.pretty(s) + if (s.isBefore(today)) " · stoklarla sınırlı" else ""
    }
}

/** Ürün sayfası + Fiyat Karşılaştır: aynısı diğer marketlerde, benzeri birim fiyata göre. */
@Composable
fun CompareScreen(state: UiState, vm: AppViewModel, deal: Deal, nav: Nav, onBack: () -> Unit) {
    val today = DateLabels.today()
    val res = remember(deal.key, state.deals) { state.comparer.compare(deal, today) }
    val me = remember(deal.key, state.deals) { state.comparer.item(deal) }
    val listItem = state.list.firstOrNull { it.key == deal.key }
    // Resim görüntüleyicide kaydırılacak ürünler: aynı aktüeldeki ürünler
    val siblings = remember(deal.key, state.deals) { state.visible.filter { it.market == deal.market && it.dateLabel == deal.dateLabel && !it.posterOnly } }
    val myPrice = deal.priceValue
    // Aynısı tablosu: bu ürün + diğer marketlerdeki aynısı, ucuzdan pahalıya
    val sameRows = (listOf(me) + res.same).filter { it.price != null }.sortedBy { it.price }
    val cheapest = sameRows.firstOrNull()?.price

    Column(Modifier.fillMaxSize()) {
        Row(
            Modifier.fillMaxWidth().background(Color(0xFFDC2626)).statusBarsPadding().padding(horizontal = 4.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Geri", tint = Color.White) }
            Text("Ürün Detay", color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            if (deal.link.isNotEmpty()) {
                IconButton(onClick = { nav.web(deal.title, deal.link) }) {
                    Icon(Icons.AutoMirrored.Outlined.OpenInNew, "Sitede aç", tint = Color.White)
                }
            }
        }
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            item {
                Card(
                    colors = CardDefaults.cardColors(containerColor = Color.White),
                    border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFFE5E7EB))
                ) {
                    // Büyük resim: dokununca tam ekran (iki parmakla büyütme, kaydırarak diğer ürünler)
                    Box(
                        Modifier.fillMaxWidth().height(260.dp).background(Color.White)
                            .clickable(enabled = deal.image.isNotBlank()) { nav.images(siblings, deal) }
                            .padding(8.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        DealImage(deal.image, Modifier.fillMaxSize())
                        if (deal.discount.isNotBlank()) Text(
                            deal.discount, color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp,
                            modifier = Modifier.align(Alignment.TopEnd).clip(RoundedCornerShape(6.dp)).background(GREEN).padding(horizontal = 8.dp, vertical = 3.dp)
                        )
                        if (deal.image.isBlank()) Text(
                            "Bu kaynak ürün resmi yayınlamıyor", fontSize = 11.sp, color = Color(0xFF9CA3AF),
                            modifier = Modifier.align(Alignment.BottomCenter)
                        )
                    }
                    Column(Modifier.padding(horizontal = 12.dp, vertical = 8.dp)) {
                        RowSpaced { MarketBadge(deal.market); CategoryTag(deal.category) }
                        if (deal.brand.isNotBlank()) Text(deal.brand, fontSize = 12.sp, color = Color(0xFF6B7280), modifier = Modifier.padding(top = 4.dp))
                        Text(deal.title, fontWeight = FontWeight.SemiBold, fontSize = 17.sp)
                        if (deal.size.isNotBlank()) Text("Gramaj: ${deal.size}", fontSize = 13.sp, color = Color(0xFF4B5563))
                        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 4.dp)) {
                            if (deal.price.isNotBlank()) Text(deal.price, fontWeight = FontWeight.ExtraBold, color = Color(0xFFDC2626), fontSize = 22.sp)
                            else Text("Fiyat kaynakta yazmıyor", color = Color(0xFF9CA3AF))
                            if (deal.oldPrice.isNotBlank()) Text(
                                "  ${deal.oldPrice}", fontSize = 13.sp, color = Color(0xFF9CA3AF), textDecoration = TextDecoration.LineThrough
                            )
                            if (deal.discount.isNotBlank()) Text("  ${deal.discount} indirim", fontSize = 13.sp, color = GREEN, fontWeight = FontWeight.Bold)
                        }
                        me.unitPrice?.let { Text("${me.qty!!.perLabel} fiyatı: ${money(it)}", fontSize = 13.sp, color = Color(0xFF4B5563)) }
                        Text(
                            "Kampanya: " + dateRangeText(deal) + (deal.end?.let { e -> " (bitiş ${DateLabels.pretty(e)})" } ?: ""),
                            fontSize = 13.sp, color = Color(0xFF166534), modifier = Modifier.padding(top = 2.dp)
                        )
                        if (deal.note.isNotBlank()) Text(deal.note, fontSize = 12.sp, color = Color(0xFF6B7280))
                        Text(sourceText(deal), fontSize = 11.sp, color = Color(0xFF9CA3AF))
                    }
                    ListButton(state.inList(deal), Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, bottom = 8.dp)) { vm.toggleInList(deal) }
                    // Ürün başına hatırlatma
                    val start = deal.start
                    Row(Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text("🔔 Hatırlat", fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                            Text(
                                when {
                                    start == null -> "Başlangıç tarihi yok (şu an geçerli); hatırlatma gerekmez"
                                    start.isBefore(today) -> "Kampanya başladı; hatırlatma zamanı geçti"
                                    !state.notifications -> "Bildirimler Ayarlar'dan kapalı"
                                    else -> "${DateLabels.pretty(start.minusDays(1))} 20:00 ve ${DateLabels.pretty(start)} 08:30"
                                },
                                fontSize = 11.sp, color = Color(0xFF6B7280)
                            )
                        }
                        androidx.compose.material3.Switch(
                            checked = listItem?.remind == true && start != null,
                            enabled = start != null && !start.isBefore(today),
                            onCheckedChange = { vm.setItemRemind(deal, it) }
                        )
                    }
                }
            }

            item {
                Column(Modifier.padding(top = 8.dp)) {
                    SectionTitle("Fiyat Karşılaştırma · Aynı Ürün")
                    Text("Aynı marka, aynı ad ve gramaj; diğer marketlerde aynı günlerde kampanyada.", fontSize = 12.sp, color = Color(0xFF6B7280))
                }
            }
            if (res.same.isEmpty()) {
                item { EmptyNote("Bu ürün sadece ${deal.market.label}'de kampanyada." + if (res.similar.isNotEmpty()) " Benzer ürünler aşağıda." else "") }
            } else {
                items(sameRows, key = { "s|" + it.deal.key }) { it ->
                    CompareRow(
                        it.deal, it.price!!, diff = it.price - (myPrice ?: it.price), isCheapest = it.price <= (cheapest ?: 0.0) + 0.001,
                        isThis = it.deal.key == deal.key, unit = it.unitPrice?.let { u -> "${it.qty!!.perLabel}: ${money(u)}" }, inList = state.inList(it.deal),
                        onToggle = { vm.toggleInList(it.deal) }, onOpen = { if (it.deal.key != deal.key) nav.product(it.deal) }
                    )
                }
            }

            item {
                Column(Modifier.padding(top = 8.dp)) {
                    SectionTitle("Benzer (başka markalar)")
                    Text("Aynı türde, aynı anda kampanyada olan ürünler; ${me.qty?.perLabel ?: "birim"} fiyatına göre ucuzdan pahalıya.",
                        fontSize = 12.sp, color = Color(0xFF6B7280))
                }
            }
            if (res.similar.isEmpty()) {
                item { EmptyNote("Bu kategoride başka kampanyalı ürün yok.") }
            } else {
                val minUnit = res.similar.mapNotNull { it.unitPrice }.minOrNull()
                items(res.similar, key = { "b|" + it.deal.key }) { it ->
                    CompareRow(
                        it.deal, it.price!!, diff = null,
                        isCheapest = it.unitPrice != null && minUnit != null && it.unitPrice <= minUnit + 0.001,
                        isThis = false, unit = it.unitPrice?.let { u -> "${it.qty!!.perLabel}: ${money(u)}" },
                        inList = state.inList(it.deal), onToggle = { vm.toggleInList(it.deal) }, onOpen = { nav.product(it.deal) }
                    )
                }
            }
            item {
                Text(
                    "Yalnızca aynı günlerde geçerli kampanyalar karşılaştırılır. Aynısı: aynı marka, aynı ad, gramaj farkı %5'ten az.",
                    fontSize = 11.sp, color = Color(0xFF9CA3AF), modifier = Modifier.padding(top = 8.dp)
                )
            }
        }
    }
}

@Composable
private fun EmptyNote(text: String) {
    Text(
        text, fontSize = 14.sp, color = Color(0xFF4B5563),
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(Color(0xFFF3F4F6)).padding(12.dp)
    )
}

@Composable
private fun CompareRow(
    d: Deal, price: Double, diff: Double?, isCheapest: Boolean, isThis: Boolean, unit: String?,
    inList: Boolean, onToggle: () -> Unit, onOpen: () -> Unit
) {
    val today = DateLabels.today()
    Card(
        Modifier.fillMaxWidth().clickable(onClick = onOpen),
        colors = CardDefaults.cardColors(containerColor = if (isCheapest) Color(0xFFF0FDF4) else Color.White)
    ) {
        Row(Modifier.padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(52.dp)) { DealImage(d.image, Modifier.fillMaxSize()) }
            Column(Modifier.weight(1f).padding(horizontal = 8.dp)) {
                RowSpaced {
                    MarketBadge(d.market)
                    if (isCheapest) Pill("En Ucuz", GREEN, Color.White)
                    if (isThis) Text("bu ürün", fontSize = 11.sp, color = Color(0xFF6B7280))
                }
                Text(
                    listOf(d.brand, d.title, d.size).filter { it.isNotBlank() }.joinToString(" "),
                    fontSize = 13.sp, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 3.dp)
                )
                if (d.size.isNotBlank()) Text("Gramaj: ${d.size}", fontSize = 11.sp, color = Color(0xFF6B7280))
                Text(dateRangeText(d) + (d.end?.let { e -> " · bitiş ${DateLabels.pretty(e)}" } ?: ""), fontSize = 11.sp, color = Color(0xFF166534))
                if (d.note.isNotBlank()) Text(d.note, fontSize = 10.sp, color = Color(0xFF9CA3AF))
                if (unit != null) Text(unit, fontSize = 11.sp, color = Color(0xFF6B7280))
            }
            Column(horizontalAlignment = Alignment.End) {
                Text(money(price), fontWeight = FontWeight.ExtraBold, color = Color(0xFFDC2626), fontSize = 15.sp)
                if (diff != null && !isThis) {
                    Text(
                        when {
                            diff < -0.004 -> "${money(-diff)} ucuz"
                            diff > 0.004 -> "${money(diff)} pahalı"
                            else -> "aynı fiyat"
                        },
                        fontSize = 11.sp, color = if (diff < -0.004) GREEN else Color(0xFF6B7280), fontWeight = FontWeight.SemiBold
                    )
                }
                ListButton(inList, Modifier.padding(top = 4.dp), onClick = onToggle)
            }
        }
    }
}
