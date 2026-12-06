package com.aktuelbrosur.app.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.aktuelbrosur.app.data.BimSource
import com.aktuelbrosur.app.data.Cache
import com.aktuelbrosur.app.data.DateLabels
import com.aktuelbrosur.app.data.Deal
import com.aktuelbrosur.app.data.DealGroup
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
    val reminders: List<Reminder> = emptyList()
) {
    /** Aktüel grupları: önce gelecek/yakın tarihli olanlar, en sonda tarihsiz kampanyalar. */
    val groups: List<DealGroup>
        get() {
            val today = DateLabels.today()
            return deals.groupBy { it.market to it.dateLabel }.map { (k, list) ->
                DealGroup(k.first, k.second, list.first().start, list.first().end, list)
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

class AppViewModel(app: Application) : AndroidViewModel(app) {
    private val cache = Cache(app)
    private val _state = MutableStateFlow(UiState())
    val state: StateFlow<UiState> = _state

    init {
        Reminders.rescheduleAll(app)
        _state.update { it.copy(reminders = Reminders.list(app)) }
        cache.load()?.let { snap -> _state.update { it.copy(deals = snap.deals, fetchedAt = snap.fetchedAt) } }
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
            val merged = mutableListOf<Deal>()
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
