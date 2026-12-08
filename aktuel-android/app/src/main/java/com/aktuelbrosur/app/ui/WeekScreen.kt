package com.aktuelbrosur.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material.icons.outlined.Place
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material.icons.outlined.WarningAmber
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.aktuelbrosur.app.Nav
import com.aktuelbrosur.app.data.Category
import com.aktuelbrosur.app.data.DateLabels
import com.aktuelbrosur.app.data.DealGroup
import com.aktuelbrosur.app.data.Market
import com.aktuelbrosur.app.data.StoreFinder
import java.text.SimpleDateFormat
import java.time.LocalDate
import java.util.Date
import java.util.Locale

@Composable
fun WeekScreen(state: UiState, vm: AppViewModel, nav: Nav) {
    var filter by rememberSaveable { mutableStateOf<String?>(null) }
    var gcat by rememberSaveable { mutableStateOf<Category?>(null) }
    val marketGroups = state.groups.filter { filter == null || it.market.name == filter }
    // Market + kategori birlikte: kategoride ürünü olmayan aktüel günleri gizlenir
    val groups = if (gcat == null) marketGroups else marketGroups.filter { g -> g.products.any { it.category == gcat } }
    val noData = filter?.let { f -> Market.entries.firstOrNull { it.name == f } }?.takeIf { m -> state.visible.none { it.market == m } }

    LazyColumn(
        Modifier.fillMaxSize(),
        contentPadding = PaddingValues(bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item { Header(state, onRefresh = vm::refresh) }

        item { RemindersCard(state, vm) }

        if (state.offline || state.progress != null || state.errors.isNotEmpty()) {
            item {
                Column(Modifier.padding(horizontal = 16.dp)) {
                    if (state.offline) ErrorRow("Eski katalog, internet yokken gösteriliyor")
                    state.progress?.let { ErrorRow(it, red = true) }
                    state.errors.forEach { (m, msg) -> ErrorRow("${m.label}: $msg", red = true) }
                }
            }
        }

        item {
            Column {
                LazyRow(contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    item {
                        FilterChip(selected = filter == null, onClick = { filter = null },
                            label = { Text("Tümü (${state.visible.count { !it.posterOnly }})") })
                    }
                    items(Market.entries.filter { it.productMarket && it !in state.hiddenMarkets }) { m ->
                        val n = state.visible.count { it.market == m && !it.posterOnly }
                        FilterChip(
                            selected = filter == m.name, onClick = { filter = if (filter == m.name) null else m.name },
                            label = { Text(if (n > 0) "${m.label} ($n)" else m.label) }
                        )
                    }
                }
                val shownProducts = marketGroups.flatMap { it.products }
                CategoryChips(shownProducts, gcat, { gcat = it }, Modifier.padding(top = 4.dp))
                Text(
                    "Toplam ${shownProducts.size} ürün" + (filter?.let { f -> " · " + (Market.entries.firstOrNull { it.name == f }?.label ?: "") } ?: " · ${marketGroups.map { it.market }.toSet().size} market") +
                        (gcat?.let { " · ${it.label}: ${shownProducts.count { d -> d.category == it }}" } ?: ""),
                    fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = Color(0xFF374151),
                    modifier = Modifier.padding(start = 16.dp, top = 6.dp)
                )
            }
        }

        if (noData != null) {
            item { Text(unavailableText(noData, state.sourceNotes[noData]), color = Color(0xFF4B5563), fontSize = 14.sp, modifier = Modifier.padding(horizontal = 24.dp)) }
        }

        if (groups.isEmpty() && noData == null) {
            item {
                Text(
                    when {
                        state.loading -> "Kataloğun tamamı yükleniyor…"
                        state.offline -> "İnternet yok ve telefonda kayıtlı katalog yok. İnternete bağlanınca Güncelle'ye basın."
                        else -> "Henüz veri yok. Yukarıdaki \"Güncelle\" tuşuna basın."
                    },
                    color = Color(0xFF6B7280), modifier = Modifier.padding(24.dp)
                )
            }
        }

        items(groups, key = { it.key }) { g -> GroupBlock(g, state, vm, nav, gcat) }

    }
}

@Composable
private fun Header(state: UiState, onRefresh: () -> Unit) {
    Column(
        Modifier
            .fillMaxWidth()
            .background(Color(0xFFDC2626))
            .statusBarsPadding()
            .padding(horizontal = 16.dp, vertical = 14.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("Aktüel Takip", color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.ExtraBold)
                Text("Bugün: ${DateLabels.pretty(DateLabels.today())}", color = Color(0xFFFECACA), fontSize = 13.sp)
            }
            Button(
                onClick = onRefresh,
                enabled = !state.loading,
                colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = Color(0xFFDC2626))
            ) {
                if (state.loading) {
                    CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp, color = Color(0xFFDC2626))
                } else {
                    Icon(Icons.Outlined.Refresh, null, Modifier.size(18.dp))
                }
                Spacer(Modifier.width(6.dp))
                Text(if (state.loading) "Güncelleniyor" else "Güncelle", fontWeight = FontWeight.Bold)
            }
        }
        if (state.fetchedAt > 0) {
            val f = SimpleDateFormat("d MMMM HH:mm", Locale("tr", "TR"))
            Text("Son güncelleme: ${f.format(Date(state.fetchedAt))}", color = Color(0xFFFECACA), fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp))
        }
    }
}

@Composable
fun ErrorRow(text: String, red: Boolean = false) {
    Row(
        Modifier.fillMaxWidth().padding(vertical = 3.dp).clip(RoundedCornerShape(10.dp))
            .background(if (red) Color(0xFFFEE2E2) else Color(0xFFFEF3C7)).padding(10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(Icons.Outlined.WarningAmber, null, tint = if (red) Color(0xFFDC2626) else Color(0xFFB45309), modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(8.dp))
        Text(text, fontSize = 13.sp, color = if (red) Color(0xFF991B1B) else Color(0xFF78350F), fontWeight = if (red) FontWeight.SemiBold else null)
    }
}

/** Bir aktüel gününün başlığı + yatay ürün şeridi. */
@Composable
private fun GroupBlock(g: DealGroup, state: UiState, vm: AppViewModel, nav: Nav, globalCat: Category?) {
    val today = DateLabels.today()
    var localCat by rememberSaveable(g.key) { mutableStateOf<Category?>(null) }
    // Üstte kategori seçiliyse o geçerli; değilse bu günün kendi çipleri
    val cat = globalCat ?: localCat
    var remind by remember { mutableStateOf(false) }
    val canRemind = g.start != null && !g.start.isBefore(today)
    if (remind && canRemind) ReminderDialog(RemindTarget.Day(g), state, vm) { remind = false }
    Column {
        Row(Modifier.fillMaxWidth().clickable { nav.group(g.key, cat) }.padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                RowSpaced {
                    MarketBadge(g.market)
                    StatusPill(g, today)
                }
                Text(
                    groupTitle(g), fontSize = 18.sp, fontWeight = FontWeight.Bold,
                    modifier = Modifier.padding(top = 4.dp)
                )
                CountLine(g, state)
            }
            if (canRemind) BellButton(RemindTarget.Day(g), state) { remind = true }
            Icon(Icons.Outlined.ChevronRight, null, tint = Color(0xFF9CA3AF))
        }
        state.nearest(g.market)?.let { s ->
            Row(Modifier.padding(start = 16.dp, top = 2.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Outlined.Place, null, tint = Color(0xFF6B7280), modifier = Modifier.size(14.dp))
                Text(" En yakın ${g.market.label}: ${StoreFinder.formatDistance(s.distance)}", fontSize = 12.sp, color = Color(0xFF6B7280))
            }
        }
        if (g.products.isNotEmpty() && globalCat == null) {
            CategoryChips(g.products, localCat, { localCat = it }, Modifier.padding(top = 6.dp))
        }
        Spacer(Modifier.height(8.dp))
        LazyRow(contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            val list = g.products.inCategory(cat).ifEmpty { g.posters }
            items(list.take(12)) { d ->
                val ctxNav = nav
                DealCard(
                    d, Modifier.width(150.dp),
                    footer = {
                        if (!d.posterOnly) {
                            ListButton(state.inList(d), Modifier.fillMaxWidth().padding(start = 8.dp, end = 8.dp, bottom = 8.dp)) { vm.toggleInList(d) }
                        }
                    }
                ) {
                    if (d.posterOnly) ctxNav.group(g.key, cat) else ctxNav.product(d)
                }
            }
            if (list.size > 12) {
                item {
                    OutlinedButton(onClick = { nav.group(g.key, cat) }, modifier = Modifier.padding(top = 60.dp)) {
                        Text("Tümü (${list.size})")
                    }
                }
            }
        }
    }
}

/** "91 ürün" — kart sayısı sitedeki sayıyla tutmuyorsa "64 / 91 ürün · eksik" (kırmızı). */
@Composable
fun CountLine(g: DealGroup, state: UiState, color: Color = Color(0xFF6B7280)) {
    val got = g.products.size
    val expected = state.expected(g)
    if (got == expected) {
        Text("$got ürün", fontSize = 13.sp, color = color)
    } else {
        Text("$got / $expected ürün · eksik", fontSize = 13.sp, color = Color(0xFFDC2626), fontWeight = FontWeight.Bold)
    }
}

/** Ürünü olmayan market için dürüst açıklama. */
fun unavailableText(m: Market, note: String? = null): String =
    "${m.label}: bu hafta geçerli ürün listesi alınamadı. Havuzdaki kaynaklar denendi" +
        (if (!note.isNullOrBlank()) " ($note)" else "") + ". Güncelle'ye basın."

fun groupTitle(g: DealGroup): String = when {
    g.start != null && g.end == null -> DateLabels.pretty(g.start)
    else -> g.label
}

@Composable
fun StatusPill(g: DealGroup, today: LocalDate) {
    val s = g.start
    if (s == null) {
        // Tarihi olmayan fırsatlar (ŞOK, Migros) şu an mağazada geçerlidir
        if (g.market == Market.SOK) Pill("Şu an geçerli · stoklarla sınırlı", Color(0xFFDCFCE7), Color(0xFF166534))
        if (g.market == Market.MIGROS) Pill(
            if (g.label == com.aktuelbrosur.app.data.MigrosSource.SECAL) "Şu an geçerli · 50 TL ve üzeri" else "Şu an geçerli",
            Color(0xFFDCFCE7), Color(0xFF166534)
        )
        return
    }
    val e = g.end
    when {
        e != null && !today.isBefore(s) && !today.isAfter(e) -> Pill(
            "Şu an geçerli · " + (if (e == today) "bugün bitiyor" else "${java.time.temporal.ChronoUnit.DAYS.between(today, e)} gün sonra bitiyor"),
            Color(0xFFDCFCE7), Color(0xFF166534)
        )
        s.isAfter(today) -> Pill(DateLabels.relative(s, today), Color(0xFFFEE2E2), Color(0xFFB91C1C))
        s == today -> Pill("Bugün başladı", Color(0xFFDCFCE7), Color(0xFF166534))
        else -> Pill(DateLabels.relative(s, today) + " · stoklarla sınırlı", Color(0xFFF3F4F6), Color(0xFF4B5563))
    }
}

/** Bir aktüel gününün tüm ürünleri (ızgara). */
@Composable
fun GroupScreen(state: UiState, vm: AppViewModel, key: String, nav: Nav, initialCategory: Category? = null, onBack: () -> Unit) {
    var cat by rememberSaveable(key) { mutableStateOf(initialCategory) }
    val g = state.groups.firstOrNull { it.key == key }
    val ctx = LocalContext.current
    var remindTarget by remember { mutableStateOf<RemindTarget?>(null) }
    remindTarget?.let { t -> ReminderDialog(t, state, vm) { remindTarget = null } }
    val today = DateLabels.today()
    val canRemind = g?.start != null && !g.start.isBefore(today)
    var sortByPrice by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxSize()) {
        Row(
            Modifier.fillMaxWidth().background(Color(0xFFDC2626)).statusBarsPadding().padding(horizontal = 4.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Geri", tint = Color.White) }
            Column(Modifier.weight(1f)) {
                if (g != null) {
                    val got = g.products.size
                    val exp = state.expected(g)
                    Text(
                        "${g.market.label} · " + if (got == exp) "$got ürün" else "$got / $exp ürün · eksik",
                        color = if (got == exp) Color(0xFFFECACA) else Color(0xFFFEF08A), fontSize = 12.sp
                    )
                }
                Text(g?.let { groupTitle(it) } ?: "", color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.Bold)
            }
            if (g != null && g.products.any { it.priceValue != null }) {
                TextButton(onClick = { sortByPrice = !sortByPrice }) {
                    Text(if (sortByPrice) "Ucuzdan" else "Fiyat", color = Color.White)
                }
            }
            if (g != null && canRemind) BellButton(RemindTarget.Day(g), state, tint = Color.White) { remindTarget = RemindTarget.Day(g) }
            if (g != null) {
                IconButton(onClick = { shareText(ctx, groupShareText(g)) }) {
                    Icon(Icons.Outlined.Share, "Paylaş", tint = Color.White)
                }
            }
        }
        if (g == null) {
            Text("Bu aktüel artık listede yok.", Modifier.padding(24.dp))
            return
        }
        if (g.products.isNotEmpty()) {
            CategoryChips(g.products, cat, { cat = it }, Modifier.padding(top = 8.dp, bottom = 2.dp))
        }
        val shown = g.products.inCategory(cat)
        val products = if (sortByPrice) shown.sortedBy { it.priceValue ?: Double.MAX_VALUE } else shown
        LazyVerticalGrid(
            columns = GridCells.Adaptive(155.dp),
            contentPadding = PaddingValues(12.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
            modifier = Modifier.fillMaxSize()
        ) {
            item(span = { GridItemSpan(maxLineSpan) }) {
                Column {
                    StatusPill(g, DateLabels.today())
                    state.nearest(g.market)?.let { s -> NearestLine(s.name, s.distance, s.lat, s.lon) }
                }
            }
            items(g.posters, span = { GridItemSpan(maxLineSpan) }) { p ->
                Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Color.White)) {
                    DealImage(p.image, Modifier.fillMaxWidth().aspectRatio(1.4f))
                }
            }
            items(products) { d ->
                DealCard(
                    d,
                    footer = {
                        Row(Modifier.fillMaxWidth().padding(start = 8.dp, end = 2.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                            ListButton(state.inList(d), Modifier.weight(1f)) { vm.toggleInList(d) }
                            IconButton(onClick = { shareText(ctx, dealShareText(d)) }) {
                                Icon(Icons.Outlined.Share, "Paylaş", tint = Color(0xFF6B7280))
                            }
                        }
                    }
                ) { nav.product(d) }
            }
        }
    }
}

@Composable
private fun NearestLine(name: String, distance: Double, lat: Double, lon: Double) {
    val ctx = LocalContext.current
    Row(
        Modifier.padding(top = 8.dp).clip(RoundedCornerShape(10.dp)).background(Color.White).clickable { openDirections(ctx, lat, lon) }
            .padding(horizontal = 10.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(Icons.Outlined.Place, null, tint = Color(0xFFDC2626), modifier = Modifier.size(16.dp))
        Text(" En yakın $name: ${StoreFinder.formatDistance(distance)} · Yol tarifi", fontSize = 13.sp)
    }
}
