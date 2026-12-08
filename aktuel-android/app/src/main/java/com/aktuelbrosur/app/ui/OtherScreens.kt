package com.aktuelbrosur.app.ui

import android.Manifest
import android.annotation.SuppressLint
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.ListAlt
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Directions
import androidx.compose.material.icons.outlined.MyLocation
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import com.aktuelbrosur.app.Nav
import com.aktuelbrosur.app.data.DateLabels
import com.aktuelbrosur.app.data.Category
import com.aktuelbrosur.app.data.SearchEngine
import com.aktuelbrosur.app.data.SearchFilter
import com.aktuelbrosur.app.data.SearchSort
import com.aktuelbrosur.app.data.validity
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.material3.AssistChip
import androidx.compose.material3.FilterChip
import androidx.compose.material3.InputChip
import androidx.compose.material3.TextButton
import androidx.compose.runtime.LaunchedEffect
import com.aktuelbrosur.app.data.Deal
import com.aktuelbrosur.app.data.Market
import com.aktuelbrosur.app.data.Store
import com.aktuelbrosur.app.data.StoreFinder
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener
import java.time.LocalDate
import kotlin.coroutines.resume
import java.util.Locale

private val TR = Locale("tr", "TR")

// ---------------------------------------------------------------- Arama

@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
fun SearchScreen(state: UiState, vm: AppViewModel, nav: Nav) {
    var query by rememberSaveable { mutableStateOf("") }
    var cat by rememberSaveable { mutableStateOf<Category?>(null) }
    var markets by rememberSaveable { mutableStateOf(setOf<String>()) }
    var sort by rememberSaveable { mutableStateOf(SearchSort.PRICE) }
    var onlyDiscounted by rememberSaveable { mutableStateOf(false) }
    var onlyInList by rememberSaveable { mutableStateOf(false) }
    var minText by rememberSaveable { mutableStateOf("") }
    var maxText by rememberSaveable { mutableStateOf("") }
    var minQtyText by rememberSaveable { mutableStateOf("") }
    var maxQtyText by rememberSaveable { mutableStateOf("") }
    var showFilters by rememberSaveable { mutableStateOf(false) }
    val today = DateLabels.today()
    val listKeys = remember(state.list) { state.list.map { it.key }.toSet() }
    val baseFilter = SearchFilter(
        markets = markets.mapNotNull { n -> Market.entries.firstOrNull { it.name == n } }.toSet(),
        minPrice = minText.replace(',', '.').toDoubleOrNull(),
        maxPrice = maxText.replace(',', '.').toDoubleOrNull(),
        onlyDiscounted = onlyDiscounted,
        onlyInList = onlyInList,
        // Gramaj kutuları gram/ml cinsinden yazılır
        minQty = minQtyText.replace(',', '.').toDoubleOrNull()?.div(1000),
        maxQty = maxQtyText.replace(',', '.').toDoubleOrNull()?.div(1000)
    )
    val active = query.isNotBlank() || cat != null || baseFilter != SearchFilter()
    // Her tuşta: önce kategori hariç ara (çip sayıları), sonra kategoriyle süz
    val res = remember(query, baseFilter, sort, state.deals, state.hiddenMarkets, listKeys, active) {
        if (active || query.isNotBlank()) state.search.search(query, baseFilter, sort, today, listKeys) else null
    }
    val results = res?.hits?.map { it.deal }?.inCategory(cat).orEmpty()

    // Yazmayı bırakınca aramayı geçmişe kaydet
    LaunchedEffect(query) {
        if (query.trim().length >= 2) { delay(1500); vm.addSearchHistory(query.trim()) }
    }

    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        item { ScreenHeader("Ürün ara", "Ad, marka, kategori, market, gramaj: \"50 ile 100 TL arası peynir\", \"1 kg üstü\"") }
        item {
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                placeholder = { Text("Ne arıyorsunuz?") },
                leadingIcon = { Icon(Icons.Outlined.Search, null) },
                trailingIcon = {
                    if (query.isNotEmpty()) IconButton(onClick = { query = "" }) { Icon(Icons.Outlined.Close, "Temizle") }
                },
                singleLine = true,
                shape = RoundedCornerShape(14.dp),
                colors = OutlinedTextFieldDefaults.colors(focusedContainerColor = Color.White, unfocusedContainerColor = Color.White),
                modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 12.dp)
            )
        }
        if (query.isBlank()) {
            item {
                Column(Modifier.padding(horizontal = 16.dp)) {
                    if (state.searchHistory.isNotEmpty()) {
                        Text("Son aramalar", fontSize = 12.sp, color = Color(0xFF6B7280), fontWeight = FontWeight.SemiBold)
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            state.searchHistory.forEach { h ->
                                InputChip(
                                    selected = false, onClick = { query = h }, label = { Text(h, fontSize = 12.sp) },
                                    trailingIcon = {
                                        Icon(Icons.Outlined.Close, "Sil", Modifier.size(16.dp).clickable { vm.removeSearchHistory(h) })
                                    }
                                )
                            }
                        }
                    }
                    Text("Popüler aramalar", fontSize = 12.sp, color = Color(0xFF6B7280), fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 4.dp))
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        SearchEngine.POPULAR.forEach { p -> AssistChip(onClick = { query = p }, label = { Text(p) }) }
                    }
                }
            }
        }
        // Süzgeçler
        item {
            Column {
                LazyRow(contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(Market.entries.filter { m -> m.productMarket && state.visible.any { it.market == m } }) { m ->
                        FilterChip(
                            selected = m.name in markets,
                            onClick = { markets = if (m.name in markets) markets - m.name else markets + m.name },
                            label = { Text(m.label, fontSize = 12.sp) }
                        )
                    }
                    item { FilterChip(selected = onlyDiscounted, onClick = { onlyDiscounted = !onlyDiscounted }, label = { Text("Sadece indirimli", fontSize = 12.sp) }) }
                    item { FilterChip(selected = onlyInList, onClick = { onlyInList = !onlyInList }, label = { Text("Sadece Listem", fontSize = 12.sp) }) }
                    item { FilterChip(selected = showFilters, onClick = { showFilters = !showFilters }, label = { Text("Fiyat / gramaj aralığı", fontSize = 12.sp) }) }
                }
                if (showFilters) {
                    Row(Modifier.padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
                        PriceField(minText, "En az ₺", Modifier.weight(1f)) { minText = it }
                        Text("  –  ")
                        PriceField(maxText, "En çok ₺", Modifier.weight(1f)) { maxText = it }
                    }
                    Row(Modifier.padding(horizontal = 16.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                        PriceField(minQtyText, "En az g / ml", Modifier.weight(1f)) { minQtyText = it }
                        Text("  –  ")
                        PriceField(maxQtyText, "En çok g / ml", Modifier.weight(1f)) { maxQtyText = it }
                    }
                }
                CategoryChips(res?.hits?.map { it.deal }.orEmpty(), cat, { cat = it }, Modifier.padding(top = 2.dp))
                LazyRow(contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    item { Text("Sırala:", fontSize = 12.sp, color = Color(0xFF6B7280), modifier = Modifier.padding(top = 14.dp)) }
                    items(SearchSort.entries) { s ->
                        FilterChip(selected = sort == s, onClick = { sort = s }, label = { Text(s.label, fontSize = 12.sp) })
                    }
                }
            }
        }
        if (res != null) {
            item {
                val p = res.parsed
                fun q(v: Double) = if (v < 1) "${(v * 1000).toInt()} g/ml" else "${if (v % 1.0 == 0.0) v.toInt() else v} kg/L"
                val extra = listOfNotNull(
                    p.minPrice?.let { "en az ${money(it)}" }, p.maxPrice?.let { "en çok ${money(it)}" },
                    p.minQty?.let { "gramaj ≥ ${q(it)}" }, p.maxQty?.let { "gramaj ≤ ${q(it)}" },
                    p.qty?.let { q -> "miktar ≈ ${if (q.amount % 1.0 == 0.0) q.amount.toInt() else q.amount} ${q.unit}" }
                )
                Text(
                    "${results.size} sonuç" + if (extra.isNotEmpty()) " · " + extra.joinToString(", ") else "",
                    color = Color(0xFF6B7280), fontSize = 13.sp, modifier = Modifier.padding(horizontal = 16.dp)
                )
            }
            if (results.isEmpty()) {
                item {
                    Column(Modifier.padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("Sonuç bulunamadı", fontWeight = FontWeight.Bold, fontSize = 16.sp)
                        // 1) Bunu mu demek istedin
                        Text("1. Bunu mu demek istedin?", fontSize = 13.sp, color = Color(0xFF374151), fontWeight = FontWeight.SemiBold)
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            res.suggestions.ifEmpty { SearchEngine.POPULAR }.take(4).forEach { sg -> AssistChip(onClick = { query = sg }, label = { Text(sg) }) }
                        }
                        // 2) Benzer ürünler: kelimelerden yalnızca biri tutanlar
                        val similar = remember(query, state.deals) { state.search.similarTo(query, today) }
                        Text("2. Benzer ürünler", fontSize = 13.sp, color = Color(0xFF374151), fontWeight = FontWeight.SemiBold)
                        if (similar.isEmpty()) Text("Benzer kampanyalı ürün yok.", fontSize = 12.sp, color = Color(0xFF6B7280))
                        similar.take(3).forEach { d ->
                            Text(
                                "• ${d.market.label}: " + listOf(d.brand, d.title, d.size).filter { it.isNotBlank() }.joinToString(" ") + " ${d.price}",
                                fontSize = 13.sp, color = Color(0xFF2563EB), modifier = Modifier.clickable { nav.product(d) }.padding(vertical = 2.dp)
                            )
                        }
                        // 3) Kategoriye göz at
                        val guess = remember(query) { com.aktuelbrosur.app.data.Categorizer.byKeyword(query) }
                        Text("3. Kategoriye göz at", fontSize = 13.sp, color = Color(0xFF374151), fontWeight = FontWeight.SemiBold)
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            (listOfNotNull(guess) + Category.entries.filter { it != guess }).take(4).forEach { c ->
                                AssistChip(onClick = { query = ""; cat = c; markets = emptySet(); minText = ""; maxText = "" }, label = { Text(c.short) })
                            }
                        }
                        if (baseFilter != SearchFilter() || cat != null) {
                            TextButton(onClick = {
                                markets = emptySet(); onlyDiscounted = false; onlyInList = false; minText = ""; maxText = ""; cat = null
                                minQtyText = ""; maxQtyText = ""
                            }) { Text("Süzgeçleri kaldır") }
                        }
                    }
                }
            }
            items(results.take(300), key = { it.key }) { d ->
                SearchRow(
                    d, today, state.inList(d), onToggle = { vm.toggleInList(d) }, onCompare = { nav.product(d) }
                )
            }
            if (results.size > 300) {
                item { Text("İlk 300 sonuç gösteriliyor; aramayı daraltın.", fontSize = 12.sp, color = Color(0xFF9CA3AF), modifier = Modifier.padding(horizontal = 16.dp)) }
            }
        }
    }
}

@Composable
private fun PriceField(value: String, label: String, modifier: Modifier, onChange: (String) -> Unit) {
    OutlinedTextField(
        value = value, onValueChange = { v -> onChange(v.filter { it.isDigit() || it == ',' || it == '.' }) },
        placeholder = { Text(label, fontSize = 12.sp) }, singleLine = true, modifier = modifier,
        keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(keyboardType = androidx.compose.ui.text.input.KeyboardType.Decimal),
        colors = OutlinedTextFieldDefaults.colors(focusedContainerColor = Color.White, unfocusedContainerColor = Color.White)
    )
}

@Composable
private fun SearchRow(d: Deal, today: LocalDate, inList: Boolean, onToggle: () -> Unit, onCompare: () -> Unit) {
    val expired = validity(d, today).second.isBefore(today)
    Card(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp).clickable(onClick = onCompare),
        colors = CardDefaults.cardColors(containerColor = if (expired) Color(0xFFF9FAFB) else Color.White)
    ) {
        Row(Modifier.padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(72.dp)) { DealImage(d.image, Modifier.fillMaxSize()) }
            Column(Modifier.weight(1f).padding(horizontal = 10.dp)) {
                RowSpaced {
                    MarketBadge(d.market)
                    CategoryTag(d.category)
                }
                Text(
                    (if (expired) "Süresi geçti · " else "") + validityText(d, today),
                    fontSize = 12.sp, color = if (expired) Color(0xFF9CA3AF) else Color(0xFF166534), maxLines = 1,
                    modifier = Modifier.padding(top = 2.dp)
                )
                Text(
                    listOf(d.brand, d.title).filter { it.isNotBlank() }.joinToString(" "),
                    fontWeight = FontWeight.Medium, maxLines = 2, overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(top = 2.dp)
                )
                if (d.size.isNotBlank()) Text(d.size, fontSize = 12.sp, color = Color(0xFF6B7280))
                if (d.note.isNotBlank()) Text(d.note, fontSize = 10.sp, color = Color(0xFF9CA3AF))
                Text(
                    "Fiyat Karşılaştır ›", fontSize = 12.sp, color = Color(0xFF2563EB), fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.padding(top = 4.dp).clickable(onClick = onCompare)
                )
            }
            Column(horizontalAlignment = Alignment.End) {
                if (d.discount.isNotBlank()) {
                    Text(
                        d.discount, color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 11.sp,
                        modifier = Modifier.clip(RoundedCornerShape(6.dp)).background(Color(0xFF16A34A)).padding(horizontal = 5.dp, vertical = 1.dp)
                    )
                }
                if (d.oldPrice.isNotBlank()) {
                    Text(d.oldPrice, fontSize = 11.sp, color = Color(0xFF9CA3AF), textDecoration = androidx.compose.ui.text.style.TextDecoration.LineThrough)
                }
                if (d.price.isNotBlank()) {
                    Text(d.price, fontWeight = FontWeight.ExtraBold, color = Color(0xFFDC2626), fontSize = 16.sp)
                }
                ListButton(inList, Modifier.padding(top = 6.dp), onClick = onToggle)
            }
        }
    }
}

// ---------------------------------------------------------------- Yakınımdaki mağazalar

@Composable
fun NearbyScreen(state: UiState, vm: AppViewModel) {
    val ctx = LocalContext.current
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { res ->
        if (res.values.any { it }) vm.locate() else vm.locationDenied()
    }
    val ask = {
        val granted = ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        if (granted) vm.locate()
        else launcher.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION))
    }
    var showAll by remember { mutableIntStateOf(15) }

    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        item { ScreenHeader("Yakınımdaki marketler", "En yakın BİM, A101, ŞOK, Migros, CarrefourSA, Anpa Gross, Essen, Hakmar, Tarım Kredi") }
        item {
            Column(Modifier.padding(horizontal = 16.dp)) {
                Button(onClick = ask, enabled = !state.locating, modifier = Modifier.fillMaxWidth()) {
                    if (state.locating) {
                        CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp, color = Color.White)
                        Spacer(Modifier.width(8.dp))
                        Text("Mağazalar aranıyor…")
                    } else {
                        Icon(Icons.Outlined.MyLocation, null, Modifier.size(18.dp))
                        Spacer(Modifier.width(8.dp))
                        Text(if (state.stores.isEmpty()) "Konumumu bul" else "Konumu yenile")
                    }
                }
                state.locationError?.let { ErrorRow(it) }
                if (state.locating) {
                    Text(
                        "Harita servisi her market için ayrı aranıyor, birkaç saniye sürebilir.",
                        fontSize = 12.sp, color = Color(0xFF6B7280), modifier = Modifier.padding(top = 6.dp)
                    )
                }
            }
        }
        if (state.stores.isNotEmpty()) {
            item { SectionTitle("Her marketin en yakını", Modifier.padding(horizontal = 16.dp)) }
            items(Market.entries.mapNotNull { state.nearest(it) }.sortedBy { it.distance }) { s -> StoreRow(s, highlight = true) }
            item { SectionTitle("Tüm yakın mağazalar", Modifier.padding(start = 16.dp, end = 16.dp, top = 8.dp)) }
            items(state.stores.take(showAll)) { s -> StoreRow(s, highlight = false) }
            if (state.stores.size > showAll) {
                item {
                    OutlinedButton(onClick = { showAll += 30 }, modifier = Modifier.padding(horizontal = 16.dp)) {
                        Text("Daha fazla göster")
                    }
                }
            }
            item {
                Text(
                    "Mağaza konumları OpenStreetMap haritasından alınır; nadiren eksik ya da kapanmış mağaza olabilir.",
                    fontSize = 11.sp, color = Color(0xFF9CA3AF), modifier = Modifier.padding(horizontal = 16.dp)
                )
            }
        }
    }
}

@Composable
private fun StoreRow(s: Store, highlight: Boolean) {
    val ctx = LocalContext.current
    Card(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp).clickable { openDirections(ctx, s.lat, s.lon) },
        colors = CardDefaults.cardColors(containerColor = Color.White)
    ) {
        Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
            MarketBadge(s.market)
            Column(Modifier.weight(1f).padding(horizontal = 10.dp)) {
                Text(s.name, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (s.address.isNotBlank()) {
                    Text(s.address, fontSize = 12.sp, color = Color(0xFF6B7280), maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
            }
            Column(horizontalAlignment = Alignment.End) {
                Text(
                    StoreFinder.formatDistance(s.distance),
                    fontWeight = FontWeight.Bold, fontSize = if (highlight) 16.sp else 14.sp, color = Color(0xFFDC2626)
                )
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Outlined.Directions, null, tint = Color(0xFF2563EB), modifier = Modifier.size(14.dp))
                    Text(" Yol tarifi", fontSize = 12.sp, color = Color(0xFF2563EB))
                }
            }
        }
    }
}

// ---------------------------------------------------------------- Uygulama içi sayfa görüntüleyici

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun WebScreen(title: String, url: String, vm: AppViewModel, nav: Nav, onBack: () -> Unit) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var webView by remember { mutableStateOf<WebView?>(null) }
    var loading by remember { mutableStateOf(true) }
    var canGoBack by remember { mutableStateOf(false) }
    var currentUrl by remember { mutableStateOf(url) }

    BackHandler {
        val w = webView
        if (w != null && w.canGoBack()) w.goBack() else onBack()
    }

    Column(Modifier.fillMaxSize().background(Color.White)) {
        Row(
            Modifier.fillMaxWidth().background(Color(0xFFDC2626)).statusBarsPadding().padding(horizontal = 4.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = { val w = webView; if (canGoBack && w != null) w.goBack() else onBack() }) {
                Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Geri", tint = Color.White)
            }
            Text(
                title, color = Color.White, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f)
            )
            IconButton(onClick = { shareText(ctx, "$title\n${webView?.url ?: url}") }) {
                Icon(Icons.Outlined.Share, "Paylaş", tint = Color.White)
            }
            IconButton(onClick = { openInBrowser(ctx, webView?.url ?: url) }) {
                Icon(Icons.AutoMirrored.Outlined.OpenInNew, "Tarayıcıda aç", tint = Color.White)
            }
            IconButton(onClick = onBack) { Icon(Icons.Outlined.Close, "Kapat", tint = Color.White) }
        }
        if (loading) LinearProgressIndicator(Modifier.fillMaxWidth())
        Box(Modifier.fillMaxWidth().weight(1f)) {
            AndroidView(
                modifier = Modifier.fillMaxSize(),
                factory = { c ->
                    WebView(c).apply {
                        settings.javaScriptEnabled = true
                        settings.domStorageEnabled = true
                        settings.loadWithOverviewMode = true
                        settings.useWideViewPort = true
                        settings.builtInZoomControls = true
                        settings.displayZoomControls = false
                        webViewClient = object : WebViewClient() {
                            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                                val scheme = request.url.scheme ?: return false
                                if (scheme == "http" || scheme == "https") return false
                                // intent:, tel:, market: gibi bağlantıları telefona bırak
                                openInBrowser(c, request.url.toString())
                                return true
                            }

                            override fun onPageStarted(view: WebView, u: String?, favicon: Bitmap?) {
                                loading = true
                                if (u != null) currentUrl = u
                            }

                            override fun onPageFinished(view: WebView, u: String?) {
                                loading = false
                                canGoBack = view.canGoBack()
                                if (u != null) currentUrl = u
                            }

                            override fun doUpdateVisitedHistory(view: WebView, u: String?, isReload: Boolean) {
                                // Tek sayfalık sitelerde adres değişimi buradan gelir
                                if (u != null) currentUrl = u
                                canGoBack = view.canGoBack()
                            }
                        }
                        loadUrl(url)
                        webView = this
                    }
                }
            )
        }
    }
}
