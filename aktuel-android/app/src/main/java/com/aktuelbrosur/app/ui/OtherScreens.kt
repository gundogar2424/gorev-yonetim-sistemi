package com.aktuelbrosur.app.ui

import android.Manifest
import android.annotation.SuppressLint
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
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
import com.aktuelbrosur.app.data.Deal
import com.aktuelbrosur.app.data.Market
import com.aktuelbrosur.app.data.Store
import com.aktuelbrosur.app.data.StoreFinder
import java.time.LocalDate
import java.util.Locale

private val TR = Locale("tr", "TR")

// ---------------------------------------------------------------- Arama

@Composable
fun SearchScreen(state: UiState, nav: Nav) {
    var query by rememberSaveable { mutableStateOf("") }
    val words = query.lowercase(TR).split(" ").filter { it.isNotBlank() }
    val results = if (words.isEmpty()) emptyList() else state.deals.filter { d ->
        if (d.posterOnly) return@filter false
        val text = "${d.brand} ${d.title} ${d.size} ${d.market.label}".lowercase(TR)
        words.all { text.contains(it) }
    }.sortedWith(compareBy<Deal>({ it.start?.isBefore(DateLabels.today()) ?: false }, { it.priceValue ?: Double.MAX_VALUE }))

    Column(Modifier.fillMaxSize()) {
        ScreenHeader("Ürün ara", "Bu haftaki aktüellerde ara: yağ, deterjan, süpürge…")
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
            modifier = Modifier.fillMaxWidth().padding(16.dp)
        )
        if (words.isNotEmpty()) {
            Text(
                "${results.size} sonuç", color = Color(0xFF6B7280), fontSize = 13.sp,
                modifier = Modifier.padding(horizontal = 16.dp)
            )
        }
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(results) { d -> SearchRow(d) { if (d.link.isNotEmpty()) nav.web(d.title, d.link) } }
        }
    }
}

@Composable
private fun SearchRow(d: Deal, onClick: () -> Unit) {
    Card(
        Modifier.fillMaxWidth().clickable(onClick = onClick),
        colors = CardDefaults.cardColors(containerColor = Color.White)
    ) {
        Row(Modifier.padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(72.dp)) { DealImage(d.image, Modifier.fillMaxSize()) }
            Column(Modifier.weight(1f).padding(horizontal = 10.dp)) {
                RowSpaced {
                    MarketBadge(d.market)
                    Text(
                        d.start?.let { DateLabels.pretty(it) } ?: d.dateLabel,
                        fontSize = 12.sp, color = Color(0xFF6B7280), maxLines = 1
                    )
                }
                Text(
                    listOf(d.brand, d.title).filter { it.isNotBlank() }.joinToString(" "),
                    fontWeight = FontWeight.Medium, maxLines = 2, overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(top = 4.dp)
                )
                if (d.size.isNotBlank()) Text(d.size, fontSize = 12.sp, color = Color(0xFF6B7280))
            }
            if (d.price.isNotBlank()) {
                Text(d.price, fontWeight = FontWeight.ExtraBold, color = Color(0xFFDC2626), fontSize = 16.sp)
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
        item { ScreenHeader("Yakınımdaki marketler", "Konumunuza en yakın BİM, A101, ŞOK, Migros, CarrefourSA") }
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

// ---------------------------------------------------------------- Broşürler

private val extraSites = listOf(
    "Akakçe — tüm market broşürleri" to "https://www.akakce.com/brosurler/",
    "Cimri — market broşürleri" to "https://www.cimri.com/brosur"
)

@Composable
fun BrochuresScreen(nav: Nav) {
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        item { ScreenHeader("Broşürler", "Marketlerin güncel broşür ve kampanya sayfaları") }
        items(Market.entries) { m ->
            Card(Modifier.fillMaxWidth().padding(horizontal = 16.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
                Column(Modifier.padding(12.dp)) {
                    RowSpaced {
                        MarketBadge(m)
                        Text(m.schedule, fontSize = 12.sp, color = Color(0xFF6B7280))
                    }
                    m.links.forEach { (title, url) -> LinkRow(title) { nav.web(title, url) } }
                }
            }
        }
        item { SectionTitle("Diğer indirim siteleri", Modifier.padding(start = 16.dp, end = 16.dp, top = 6.dp)) }
        item {
            Card(Modifier.fillMaxWidth().padding(horizontal = 16.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
                Column(Modifier.padding(12.dp)) {
                    extraSites.forEach { (title, url) -> LinkRow(title) { nav.web(title, url) } }
                }
            }
        }
    }
}

@Composable
private fun LinkRow(title: String, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(8.dp)).clickable(onClick = onClick).padding(vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(title, Modifier.weight(1f), fontWeight = FontWeight.Medium)
        Icon(Icons.Outlined.ChevronRight, null, tint = Color(0xFF9CA3AF))
    }
}

// ---------------------------------------------------------------- Uygulama içi sayfa görüntüleyici

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun WebScreen(title: String, url: String, onBack: () -> Unit) {
    val ctx = LocalContext.current
    var webView by remember { mutableStateOf<WebView?>(null) }
    var loading by remember { mutableStateOf(true) }
    var canGoBack by remember { mutableStateOf(false) }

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
                        }

                        override fun onPageFinished(view: WebView, u: String?) {
                            loading = false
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
