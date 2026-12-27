package com.aktuelbrosur.app.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import com.aktuelbrosur.app.data.Pool
import com.aktuelbrosur.app.data.ProductImages
import com.aktuelbrosur.app.data.Categorizer
import com.aktuelbrosur.app.data.CatalogResult
import com.aktuelbrosur.app.data.Cache
import com.aktuelbrosur.app.data.DateLabels
import com.aktuelbrosur.app.data.Deal
import com.aktuelbrosur.app.data.DealGroup
import com.aktuelbrosur.app.data.ListItem
import com.aktuelbrosur.app.data.ShoppingList
import com.aktuelbrosur.app.data.Market
import com.aktuelbrosur.app.data.Comparer
import com.aktuelbrosur.app.data.Basket
import com.aktuelbrosur.app.data.SearchEngine
import com.aktuelbrosur.app.data.fold
import com.aktuelbrosur.app.data.Store
import com.aktuelbrosur.app.data.StoreFinder
import com.aktuelbrosur.app.notif.Reminder
import com.aktuelbrosur.app.notif.Reminders
import kotlinx.coroutines.async
import kotlinx.coroutines.withContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.time.LocalDate

data class UiState(
    val deals: List<Deal> = emptyList(),
    val fetchedAt: Long = 0,
    val loading: Boolean = false,
    /** Market -> hata mesajı (o market çekilemediyse) */
    val errors: Map<Market, String> = emptyMap(),
    /** Grup anahtarı -> sitedeki ürün sayısı (sayım kanıtı) */
    val counts: Map<String, Int> = emptyMap(),
    /** Çekim sürerken: "Katalog eksik geldi, tekrar deneniyor: BİM 64 / 91 ürün" */
    val progress: String? = null,
    /** İnternet yok: son tam katalog gösteriliyor */
    val offline: Boolean = false,
    val locating: Boolean = false,
    val locationError: String? = null,
    val myLat: Double? = null,
    val myLon: Double? = null,
    val stores: List<Store> = emptyList(),
    /** Kurulu hatırlatmalar */
    val reminders: List<Reminder> = emptyList(),
    /** Listem: seçilen ürünler */
    val list: List<ListItem> = emptyList(),
    val remindEvening: Boolean = true,
    val remindMorning: Boolean = true,
    /** Arama geçmişi (telefonda), en yenisi başta */
    val searchHistory: List<String> = emptyList(),
    /** Market -> kaynak zinciri açıklaması ("Resmi site: tamam · Aktuelim: tamam") */
    val sourceNotes: Map<Market, String> = emptyMap(),
    // ---- Ayarlar
    val notifications: Boolean = true,
    val showSource: Boolean = true,
    val hiddenMarkets: Set<Market> = emptySet()
) {
    /** Gösterilen ürünler (Ayarlar'da kapatılan marketler hariç) */
    val visible: List<Deal> by lazy { if (hiddenMarkets.isEmpty()) deals else deals.filter { it.market !in hiddenMarkets } }
    private val listKeys: Set<String> by lazy { list.map { it.key }.toSet() }
    fun inList(d: Deal): Boolean = d.key in listKeys

    /** Aktüel grupları: önce gelecek/yakın tarihli olanlar, en sonda tarihsiz kampanyalar. */
    val groups: List<DealGroup>
        get() {
            val today = DateLabels.today()
            return visible.groupBy { it.market to it.dateLabel }.map { (k, items) ->
                DealGroup(k.first, k.second, items.first().start, items.first().end, items)
            }.sortedWith(
                compareBy<DealGroup>(
                    // Tarihsiz (şu an geçerli) olanlar ve uzun süreliler (ör. "01-31 Aralık") sona
                    { g -> if (g.start == null) 2 else if (g.end != null && g.end.toEpochDay() - g.start.toEpochDay() > 16) 1 else 0 },
                    // Haftalık/günlük aktüeller: önce bugün geçerli ya da yaklaşan, sonra başlamış olanlar
                    { g -> g.start?.let { if (it.isBefore(today)) 1 else 0 } ?: 0 },
                    { g -> g.start?.let { if (it.isBefore(today)) -it.toEpochDay() else it.toEpochDay() } ?: 0L },
                    { it.market.ordinal }
                )
            )
        }

    /** Grubun sitedeki ürün sayısı (bilinmiyorsa kart sayısı). */
    fun expected(g: DealGroup): Int = counts[g.key] ?: g.products.size

    fun nearest(market: Market): Store? = stores.firstOrNull { it.market == market }

    /** Fiyat karşılaştırma indeksi (katalog değişince yeniden kurulur) */
    val comparer: Comparer get() = Indexes.of(visible).first
    /** Arama indeksi */
    val search: SearchEngine get() = Indexes.of(visible).second
    /** Akıllı sepet hesabı */
    val basket: Basket by lazy { Basket.build(list, comparer, DateLabels.today()) }
}

private const val LIST_PREFIX = "L|"

/** Katalog aynı kaldıkça indeksler bir kez kurulur. */
private object Indexes {
    private var key: List<Deal>? = null
    private var value: Pair<Comparer, SearchEngine>? = null
    @Synchronized fun of(deals: List<Deal>): Pair<Comparer, SearchEngine> {
        val v = value
        if (v != null && key === deals) return v
        return (Comparer(deals) to SearchEngine(deals)).also { key = deals; value = it }
    }
}

class AppViewModel(app: Application) : AndroidViewModel(app) {
    private val cache = Cache(app)
    private val shopping = ShoppingList(app)
    private val searchPrefs = app.getSharedPreferences("arama", android.content.Context.MODE_PRIVATE)
    private val _state = MutableStateFlow(UiState())
    val state: StateFlow<UiState> = _state

    init {
        Reminders.rescheduleAll(app)
        _state.update {
            it.copy(
                reminders = Reminders.list(app),
                list = shopping.load(),
                remindEvening = shopping.remindEvening,
                remindMorning = shopping.remindMorning,
                notifications = shopping.notifications,
                showSource = shopping.showSource,
                hiddenMarkets = shopping.hiddenMarkets.mapNotNull { n -> Market.entries.firstOrNull { m -> m.name == n } }.toSet(),
                searchHistory = searchPrefs.getString("h", "").orEmpty().split("\n").filter { s -> s.isNotBlank() }
            )
        }
        cache.load()?.let { snap ->
            _state.update { it.copy(deals = snap.deals, fetchedAt = snap.fetchedAt, counts = snap.counts) }
        }
        // KURAL 0: her açılışta kataloğun TAMAMI yeniden çekilir
        refresh()
    }

    /** Uygulamaya geri dönülünce: son tam katalog 3 saatten eskiyse yeniden çek. */
    fun refreshIfStale() {
        if (System.currentTimeMillis() - _state.value.fetchedAt > 3 * 3600_000L) refresh()
    }

    private fun online(): Boolean {
        val cm = getApplication<Application>().getSystemService(ConnectivityManager::class.java) ?: return true
        val caps = cm.getNetworkCapabilities(cm.activeNetwork) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }

    fun refresh() {
        if (_state.value.loading) return
        if (!online()) {
            // İnternet yok: son tam kataloğu göster, boş ekran yok
            _state.update { it.copy(offline = true, progress = null, errors = emptyMap()) }
            return
        }
        _state.update { it.copy(loading = true, errors = emptyMap(), progress = null, offline = false) }
        viewModelScope.launch {
            val retrying = java.util.concurrent.ConcurrentHashMap<Market, String>()
            val onRetry = { m: Market, got: Int, expected: Int, _: Int ->
                retrying[m] = "${m.label} $got / ${if (expected > 0) expected else "?"} ürün"
                _state.update { it.copy(progress = "Eksik katalog, tekrar deneniyor: " + retrying.values.joinToString(", ")) }
            }
            // KURAL 2 + KURAL 6: 8 ürün marketi, her biri kaynak havuzundan (resmi site + Aktuelim + …)
            val markets = Pool.MARKETS.filter { it !in _state.value.hiddenMarkets }
            val results: List<CatalogResult> = markets.map { m -> async { Pool.fetch(m, onRetry) } }.map { it.await() }
            val old = _state.value.deals
            val oldCounts = _state.value.counts
            val merged = mutableListOf<Deal>()
            val counts = mutableMapOf<String, Int>()
            val errors = mutableMapOf<Market, String>()
            val notes = results.associate { it.market to it.note }
            var allComplete = true
            var allNetwork = true
            var partialShown = false
            for (r in results) {
                if (!r.networkError) allNetwork = false
                val oldOfMarket = old.filter { it.market == r.market }
                if (r.complete) {
                    merged += r.deals
                    r.groups.forEach { counts["${r.market.name}|${it.label}"] = it.expected }
                    continue
                }
                allComplete = false
                val missing = r.groups.filter { !it.complete }.joinToString(", ") {
                    "${it.label} ${it.got} / ${if (it.expected > 0) it.expected else "?"}"
                }
                if (oldOfMarket.isNotEmpty()) {
                    // Yarım listeyi tam gibi gösterme: son TAM katalog kalır
                    merged += oldOfMarket
                    oldCounts.filterKeys { it.startsWith("${r.market.name}|") }.forEach { (k, v) -> counts[k] = v }
                    errors[r.market] = if (r.networkError) "Bağlanılamadı, son tam katalog gösteriliyor."
                    else if (r.got == 0) "Havuzdaki tüm kaynaklar denendi, ürün alınamadı (${r.note}). Son tam katalog gösteriliyor."
                    else "Eksik katalog (3 kez tekrar denendi: $missing). Son tam katalog gösteriliyor."
                } else {
                    // Hiç tam katalog yok: okunanı göster ama başlıkta "x / y · eksik" yazar
                    partialShown = true
                    merged += r.deals
                    r.groups.forEach { counts["${r.market.name}|${it.label}"] = maxOf(it.expected, it.got) }
                    errors[r.market] = if (r.networkError) "Bağlanılamadı."
                    else if (r.got == 0) "Havuzdaki tüm kaynaklar denendi, ürün alınamadı. ${r.note}"
                    else "Eksik katalog (3 kez tekrar denendi: $missing). Güncelle'ye tekrar basın."
                }
            }
            // Kapatılmış marketlerin eski ürünleri de saklansın (ayar açılınca hemen görünsün)
            merged += old.filter { it.market !in markets }
            oldCounts.filterKeys { k -> markets.none { k.startsWith("${it.name}|") } }.forEach { (k, v) -> counts.putIfAbsent(k, v) }
            // KURAL 1 adım 3: anahtar kelimesi tutmayan ürünler benzerlerinin kategorisine
            val categorized = Categorizer.bySimilar(
                // Resmi olmayan ürünlere broşürden kesilmiş ürün resimleri (aktuel-resimler dalı)
                withContext(Dispatchers.IO) { ProductImages.apply(merged) }
            )
            merged.clear(); merged += categorized
            val now = System.currentTimeMillis()
            // Önbellekte yalnızca TAM kataloglar durur
            if (!partialShown) runCatching { cache.save(merged, if (allComplete) now else _state.value.fetchedAt, counts) }
            _state.update {
                it.copy(
                    deals = merged,
                    counts = counts,
                    fetchedAt = if (allComplete) now else it.fetchedAt,
                    loading = false,
                    progress = null,
                    errors = if (allNetwork) emptyMap() else errors,
                    offline = allNetwork,
                    sourceNotes = notes
                )
            }
        }
    }

    // ------------------------------------------------------------ Arama geçmişi

    fun addSearchHistory(q: String) {
        val next = (listOf(q) + _state.value.searchHistory.filterNot { fold(it) == fold(q) || fold(q).startsWith(fold(it)) }).take(10)
        saveHistory(next)
    }

    fun removeSearchHistory(q: String) = saveHistory(_state.value.searchHistory - q)

    private fun saveHistory(h: List<String>) {
        searchPrefs.edit().putString("h", h.joinToString("\n")).apply()
        _state.update { it.copy(searchHistory = h) }
    }

    // ------------------------------------------------------------ Listem

    fun toggleInList(d: Deal) {
        val cur = _state.value.list
        val next = if (cur.any { it.key == d.key }) cur.filterNot { it.key == d.key } else cur + ListItem(d)
        saveList(next)
    }

    /** Sepette bu ürünü seçilen marketten almaya kilitle (null = kilidi kaldır) */
    fun setLock(key: String, locked: Boolean) =
        saveList(_state.value.list.map { if (it.key == key) it.copy(locked = locked) else it })

    fun setQty(key: String, qty: Int) =
        saveList(_state.value.list.map { if (it.key == key) it.copy(qty = qty.coerceIn(1, 99)) else it })

    /** Ürün başına hatırlatma aç/kapa (listede yoksa açarken listeye eklenir) */
    fun setItemRemind(d: Deal, on: Boolean) {
        val cur = _state.value.list
        saveList(if (cur.none { it.key == d.key }) cur + ListItem(d, remind = on) else cur.map { if (it.key == d.key) it.copy(remind = on) else it })
    }

    // ------------------------------------------------------------ Ayarlar

    fun setNotifications(on: Boolean) {
        shopping.notifications = on
        _state.update { it.copy(notifications = on) }
        rebuildListReminders()
    }

    fun setShowSource(on: Boolean) {
        shopping.showSource = on
        _state.update { it.copy(showSource = on) }
    }

    fun setMarketVisible(m: Market, on: Boolean) {
        val next = if (on) _state.value.hiddenMarkets - m else _state.value.hiddenMarkets + m
        shopping.hiddenMarkets = next.map { it.name }.toSet()
        _state.update { it.copy(hiddenMarkets = next) }
        // Açılan marketin kataloğu yoksa hemen çek
        if (on && _state.value.deals.none { it.market == m }) refresh()
    }

    fun setBought(key: String, bought: Boolean) =
        saveList(_state.value.list.map { if (it.key == key) it.copy(bought = bought) else it })

    fun removeFromList(key: String) = saveList(_state.value.list.filterNot { it.key == key })

    fun clearBought() = saveList(_state.value.list.filterNot { it.bought })

    fun setRemindPrefs(evening: Boolean, morning: Boolean) {
        shopping.remindEvening = evening
        shopping.remindMorning = morning
        _state.update { it.copy(remindEvening = evening, remindMorning = morning) }
        rebuildListReminders()
    }

    private fun saveList(items: List<ListItem>) {
        shopping.save(items)
        _state.update { it.copy(list = items) }
        rebuildListReminders()
    }

    /**
     * Listedeki ürünler için gün+market başına TEK hatırlatma kurar:
     * "Bugün BİM'de alacakların (3): Ayçiçek Yağı 429 ₺, …".
     * Liste her değiştiğinde baştan kurulur.
     */
    private fun rebuildListReminders() {
        val app = getApplication<Application>()
        Reminders.removeByPrefix(app, LIST_PREFIX)
        val now = System.currentTimeMillis()
        val s = _state.value
        if (!s.notifications) { _state.update { it.copy(reminders = Reminders.list(app)) }; return }
        val byDay = s.list.filter { !it.bought && it.remind && it.deal.start != null }
            .groupBy { it.deal.market to it.deal.start!! }
        for ((k, items) in byDay) {
            val (market, day) = k
            val names = items.joinToString(", ") { i ->
                (if (i.qty > 1) "${i.qty} × " else "") + i.deal.title + if (i.deal.price.isNotBlank()) " ${i.deal.price}" else ""
            }
            val total = items.sumOf { (it.deal.priceValue ?: 0.0) * it.qty }
            val totalText = if (total > 0) " · toplam ${"%,.2f".format(java.util.Locale("tr", "TR"), total)} ₺" else ""
            val options = buildList {
                if (s.remindEvening) add(Triple("EVENING", day.minusDays(1).atTime(20, 0), "Yarın"))
                if (s.remindMorning) add(Triple("MORNING", day.atTime(8, 30), "Bugün"))
            }
            for ((tag, time, word) in options) {
                val at = time.atZone(java.time.ZoneId.systemDefault()).toInstant().toEpochMilli()
                if (at <= now) continue
                Reminders.add(
                    app,
                    Reminder(
                        "$LIST_PREFIX${market.name}|$day|$tag",
                        "$word ${market.label}'de alacakların (${items.size})",
                        "$names$totalText",
                        at
                    )
                )
            }
        }
        _state.update { it.copy(reminders = Reminders.list(app)) }
    }

    fun addReminder(r: Reminder) {
        Reminders.add(getApplication(), r)
        _state.update { it.copy(reminders = Reminders.list(getApplication())) }
    }

    fun removeReminder(id: String) {
        Reminders.remove(getApplication(), id)
        _state.update { it.copy(reminders = Reminders.list(getApplication())) }
    }

    fun locate() {
        if (_state.value.locating) return
        _state.update { it.copy(locating = true, locationError = null) }
        viewModelScope.launch {
            val loc = runCatching { StoreFinder.currentLocation(getApplication()) }.getOrNull()
            if (loc == null) {
                _state.update {
                    it.copy(locating = false, locationError = "Konum alınamadı. Telefonun konum (GPS) ayarı açık mı?")
                }
                return@launch
            }
            _state.update { it.copy(myLat = loc.latitude, myLon = loc.longitude) }
            val stores = runCatching { StoreFinder.nearby(loc.latitude, loc.longitude) }.getOrDefault(emptyList())
            _state.update {
                it.copy(
                    locating = false,
                    stores = stores,
                    locationError = if (stores.isEmpty()) "Yakında mağaza bulunamadı ya da harita servisine bağlanılamadı." else null
                )
            }
        }
    }

    fun locationDenied() {
        _state.update { it.copy(locationError = "Konum izni verilmedi. En yakın mağaza için izin gerekiyor.") }
    }
}
