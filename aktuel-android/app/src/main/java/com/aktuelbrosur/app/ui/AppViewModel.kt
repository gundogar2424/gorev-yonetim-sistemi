package com.aktuelbrosur.app.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.aktuelbrosur.app.data.BimSource
import com.aktuelbrosur.app.data.Cache
import com.aktuelbrosur.app.data.DateLabels
import com.aktuelbrosur.app.data.Deal
import com.aktuelbrosur.app.data.DealGroup
import com.aktuelbrosur.app.data.ListItem
import com.aktuelbrosur.app.data.ShoppingList
import com.aktuelbrosur.app.data.Market
import com.aktuelbrosur.app.data.SokSource
import com.aktuelbrosur.app.data.Store
import com.aktuelbrosur.app.data.StoreFinder
import com.aktuelbrosur.app.notif.Reminder
import com.aktuelbrosur.app.notif.Reminders
import kotlinx.coroutines.async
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
    val remindMorning: Boolean = true
) {
    private val listKeys: Set<String> by lazy { list.map { it.key }.toSet() }
    fun inList(d: Deal): Boolean = d.key in listKeys

    /** Aktüel grupları: önce gelecek/yakın tarihli olanlar, en sonda tarihsiz kampanyalar. */
    val groups: List<DealGroup>
        get() {
            val today = DateLabels.today()
            return deals.groupBy { it.market to it.dateLabel }.map { (k, items) ->
                DealGroup(k.first, k.second, items.first().start, items.first().end, items)
            }.sortedWith(
                compareBy<DealGroup>(
                    // Uzun süreli (ör. "01-31 Aralık") ve tarihsiz olanlar sona
                    { if (it.start == null) 2 else if (it.end != null) 1 else 0 },
                    // Tek günlük aktüeller: önce yaklaşan/bugün, sonra geçmiş
                    { g -> g.start?.let { if (it.isBefore(today)) 1 else 0 } ?: 0 },
                    { g -> g.start?.let { if (it.isBefore(today)) -it.toEpochDay() else it.toEpochDay() } ?: 0L }
                )
            )
        }

    fun nearest(market: Market): Store? = stores.firstOrNull { it.market == market }
}

private const val LIST_PREFIX = "L|"

class AppViewModel(app: Application) : AndroidViewModel(app) {
    private val cache = Cache(app)
    private val shopping = ShoppingList(app)
    private val _state = MutableStateFlow(UiState())
    val state: StateFlow<UiState> = _state

    init {
        Reminders.rescheduleAll(app)
        _state.update {
            it.copy(
                reminders = Reminders.list(app),
                list = shopping.load(),
                remindEvening = shopping.remindEvening,
                remindMorning = shopping.remindMorning
            )
        }
        cache.load()?.let { snap ->
            // Sayfadan okunmuş eski (10 günden eski) A101/Migros/CarrefourSA ürünlerini at
            val limit = DateLabels.today().minusDays(10)
            val fresh = snap.deals.filter { d ->
                if (d.market.autoRead) return@filter true
                val day = d.end ?: d.start ?: DateLabels.parse(d.dateLabel.removePrefix("Okundu:")).first
                day == null || !day.isBefore(limit)
            }
            _state.update { it.copy(deals = fresh, fetchedAt = snap.fetchedAt) }
        }
        // Önbellek yoksa ya da 3 saatten eskiyse kendiliğinden güncelle
        if (System.currentTimeMillis() - _state.value.fetchedAt > 3 * 3600_000L) refresh()
    }

    fun refresh() {
        if (_state.value.loading) return
        _state.update { it.copy(loading = true, errors = emptyMap()) }
        viewModelScope.launch {
            val bim = async { runCatching { BimSource.fetch() } }
            val sok = async { runCatching { SokSource.fetch() } }
            val results = mapOf(Market.BIM to bim.await(), Market.SOK to sok.await())

            val old = _state.value.deals
            // Sayfadan okunan (A101, Migros, CarrefourSA) ürünler güncellemede korunur
            val merged = old.filter { it.market !in results.keys }.toMutableList()
            val errors = mutableMapOf<Market, String>()
            for ((market, r) in results) {
                val fresh = r.getOrNull()
                if (fresh != null && fresh.isNotEmpty()) {
                    merged += fresh
                } else {
                    // Çekilemediyse eski veriyi koru
                    merged += old.filter { it.market == market }
                    errors[market] = r.exceptionOrNull()?.let { "Bağlanılamadı (${it.javaClass.simpleName})" }
                        ?: "Sayfada ürün bulunamadı (site değişmiş olabilir)"
                }
            }
            val now = System.currentTimeMillis()
            val anyFresh = results.values.any { (it.getOrNull()?.size ?: 0) > 0 }
            if (anyFresh) runCatching { cache.save(merged, now) }
            _state.update {
                it.copy(
                    deals = merged,
                    fetchedAt = if (anyFresh) now else it.fetchedAt,
                    loading = false,
                    errors = errors
                )
            }
        }
    }

    // ------------------------------------------------------------ Listem

    fun toggleInList(d: Deal) {
        val cur = _state.value.list
        val next = if (cur.any { it.key == d.key }) cur.filterNot { it.key == d.key } else cur + ListItem(d)
        saveList(next)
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
        val byDay = s.list.filter { !it.bought && it.deal.start != null }
            .groupBy { it.deal.market to it.deal.start!! }
        for ((k, items) in byDay) {
            val (market, day) = k
            val names = items.joinToString(", ") { i ->
                i.deal.title + if (i.deal.price.isNotBlank()) " ${i.deal.price}" else ""
            }
            val total = items.mapNotNull { it.deal.priceValue }.sum()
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

    // ------------------------------------------------------------ Sayfadan okunan ürünler

    /** Uygulama içi tarayıcıda açılan sayfadan okunan ürünleri kaydeder; grubun anahtarını döner. */
    fun addPageDeals(market: Market, label: String, deals: List<Deal>): String {
        val others = _state.value.deals.filterNot { it.market == market && it.dateLabel == label }
        val merged = others + deals
        _state.update { it.copy(deals = merged) }
        runCatching { cache.save(merged, _state.value.fetchedAt.takeIf { it > 0 } ?: System.currentTimeMillis()) }
        return "${market.name}|$label"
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
