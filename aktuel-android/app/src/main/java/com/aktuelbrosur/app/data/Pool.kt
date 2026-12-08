package com.aktuelbrosur.app.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withContext

/**
 * KURAL 6 kaynak havuzu: bir market için birden çok kaynağı dener ve BİRLEŞTİRİR.
 * - Önce resmi site (doğruluk: görsel, kesin fiyat), sonra Aktuelim (tamlık: bütün kataloglar, başlangıç-bitiş tarihi).
 * - Aynı ürün (ad + gramaj) iki kaynakta varsa resmi sitedeki kalır; yalnızca diğer kaynakta olan ürün eklenir.
 * - Her kaynak kendi sayısıyla doğrulanır; en az biri tam ise katalog tam sayılır.
 * - Bütün kaynaklar boş dönerse not: "havuzdaki tüm kaynaklar denendi".
 */
object Pool {
    /** Market -> resmi kaynak okuyucu (yoksa yalnızca havuz) */
    private val OFFICIAL: Map<Market, suspend (CatalogProgress) -> CatalogResult> = mapOf(
        Market.BIM to { p -> BimSource.fetch(p) },
        Market.SOK to { p -> SokSource.fetch(p) },
        Market.MIGROS to { p -> MigrosSource.fetch(p) },
    )

    /** Ürün marketleri (KURAL 2): hepsi havuzdan okunur. */
    val MARKETS: List<Market> = Market.entries.filter { it.productMarket }

    suspend fun fetch(market: Market, progress: CatalogProgress): CatalogResult {
        // Tarım Kredi'nin kendi zinciri var (Resmi site -> Aktuelim -> haber -> Cimri -> Market Fiyatı)
        if (market == Market.TARIM_KREDI) return TarimKrediSource.fetch(progress)
        return coroutineScope {
            val official = OFFICIAL[market]?.let { f -> async { f(progress) } }
            val pool = async(Dispatchers.IO) { fetchComplete(market, progress) { AktuelimSource.read(market) } }
            merge(market, official?.await(), pool.await())
        }
    }

    /** Ürün kimliği: katlanmış ad kelimeleri (sırasız) + gramaj. */
    fun identity(d: Deal): String {
        val q = Quantity.parse(d.size, d.title)
        val w = words("${d.brand} ${d.title}")
            .filter { !it[0].isDigit() && it !in setOf("kg", "g", "gr", "ml", "l", "lt", "cl", "adet") }
            .toSortedSet().joinToString(" ")
        return "$w|${q?.let { "%.3f%s".format(java.util.Locale.ROOT, it.amount, it.unit) }.orEmpty()}"
    }

    internal fun merge(market: Market, official: CatalogResult?, pool: CatalogResult): CatalogResult {
        val notes = mutableListOf<String>()
        fun describe(name: String, r: CatalogResult) = when {
            r.complete -> "$name: tamam (${r.got} ürün)"
            r.got > 0 -> "$name: eksik ${r.got}/${r.expected}" + if (r.note.isNotEmpty()) " (${r.note})" else ""
            r.networkError -> "$name: bağlanılamadı"
            else -> "$name: " + r.note.ifEmpty { "ürün yok" }
        }
        official?.let { notes += describe("Resmi site", it) }
        notes += describe(AktuelimSource.NAME, pool)
        if (pool.complete && pool.note.isNotEmpty()) notes += pool.note

        val base = official?.takeIf { it.got > 0 }
        if (base == null) {
            val all = (official?.got ?: 0) == 0 && pool.got == 0
            return pool.copy(
                networkError = (official?.networkError ?: true) && pool.networkError,
                note = (if (all) "Havuzdaki tüm kaynaklar denendi · " else "") + notes.joinToString(" · ")
            )
        }
        // Resmi sitedeki ürünler + yalnızca havuzda olanlar
        val matcher = DupMatcher(base.deals)
        val isDup = pool.deals.associateWith { matcher.has(it) }
        val extra = pool.deals.filter { !isDup.getValue(it) }
        val dropped = pool.deals.groupBy { it.dateLabel }.mapValues { (_, l) -> l.count { isDup.getValue(it) } }
        // Havuz gruplarının sayısı: diğer kaynakta zaten gösterilen ürünler beklenenden düşülür
        val poolGroups = pool.groups.mapNotNull { g ->
            val d = dropped[g.label] ?: 0
            val got = g.got - d
            if (got <= 0) null else GroupCount(g.label, got, if (g.expected < 0) -1 else g.expected - d)
        }
        val labels = base.groups.map { it.label }.toSet()
        // Aynı etiket iki kaynakta varsa havuzunkine ek yapılır
        val extraFixed = extra.map { if (it.dateLabel in labels) it.copy(dateLabel = it.dateLabel + " · ${AktuelimSource.NAME}") else it }
        val fixedGroups = poolGroups.map { if (it.label in labels) it.copy(label = it.label + " · ${AktuelimSource.NAME}") else it }
        // Her kaynağın sayımı ayrı ayrı doğrulanır (eksik kaynak gizlenmez)
        val groups = base.groups + fixedGroups
        return CatalogResult(
            market, base.deals + extraFixed, groups,
            networkError = false,
            note = notes.joinToString(" · ") + if (extra.isNotEmpty()) " · ${extra.size} ürün ${AktuelimSource.NAME}'den eklendi" else ""
        )
    }

    /**
     * Aynı ürün mü (kaynaklar adı farklı yazar: "Simbat Kırık Ceviz İçi" / "Simbat Ekonomik Kırık Ceviz İçi"):
     * - gramajlar aynı (ya da birinde yok) VE
     * - fiyat aynıysa kelimelerin en az %60'ı, fiyatı olmayan varsa kısa adın bütün kelimeleri öbüründe geçer.
     */
    class DupMatcher(deals: List<Deal>) {
        private class E(val words: Set<String>, val qty: Qty?, val price: Double?)
        private val ids = deals.map(::identity).toHashSet()
        private val es = deals.map { E(nameWords(it), Quantity.parse(it.size, it.title), it.priceValue) }
        private val byPrice = es.filter { it.price != null }.groupBy { Math.round(it.price!! * 100) }

        fun has(d: Deal): Boolean {
            if (identity(d) in ids) return true
            val w = nameWords(d)
            if (w.isEmpty()) return false
            val q = Quantity.parse(d.size, d.title)
            val p = d.priceValue
            fun qOk(o: Qty?) = q == null || o == null || q.close(o, 0.02)
            fun overlap(o: Set<String>) = w.intersect(o).size.toDouble() / minOf(w.size, o.size).coerceAtLeast(1)
            if (p != null) {
                if (byPrice[Math.round(p * 100)].orEmpty().any { qOk(it.qty) && overlap(it.words) >= 0.6 }) return true
            }
            return es.any { (p == null || it.price == null) && q != null && it.qty != null && q.close(it.qty, 0.02) && overlap(it.words) >= 1.0 }
        }

        private fun nameWords(d: Deal): Set<String> = words("${d.brand} ${d.title}")
            .filter { !it[0].isDigit() && it.length > 1 && it !in setOf("kg", "gr", "ml", "lt", "cl", "adet", "li", "lu", "ve") }
            .toSet()
    }
}
