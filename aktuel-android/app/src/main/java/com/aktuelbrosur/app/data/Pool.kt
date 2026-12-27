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
            val au = if (market in AktuelUrunlerSource.SLUGS) async(Dispatchers.IO) { fetchComplete(market, progress) { AktuelUrunlerSource.read(market) } } else null
            merge(market, listOfNotNull(
                official?.let { o -> "Resmi site" to o.await() },
                AktuelimSource.NAME to pool.await(),
                au?.let { a -> AktuelUrunlerSource.NAME to a.await() }
            ))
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

    /**
     * Kaynakları sırayla birleştirir: ürünü olan ilk kaynak temel alınır, sonrakilerden yalnızca
     * daha önce gösterilmeyen ürünler eklenir. Her kaynağın kendi sayımı ayrı doğrulanır.
     */
    internal fun merge(market: Market, sources: List<Pair<String, CatalogResult>>): CatalogResult {
        fun describe(name: String, r: CatalogResult) = when {
            r.complete -> "$name: tamam (${r.got} ürün)" + if (r.note.isNotEmpty()) " (${r.note})" else ""
            r.got > 0 -> "$name: eksik ${r.got}/${r.expected}" + if (r.note.isNotEmpty()) " (${r.note})" else ""
            r.networkError -> "$name: bağlanılamadı"
            else -> "$name: " + r.note.ifEmpty { "ürün yok" }
        }
        val notes = sources.map { (n, r) -> describe(n, r) }.toMutableList()
        val withData = sources.filter { it.second.got > 0 }
        if (withData.isEmpty()) {
            val last = sources.last().second
            return last.copy(
                networkError = sources.all { it.second.networkError },
                note = "Havuzdaki tüm kaynaklar denendi · " + notes.joinToString(" · ")
            )
        }
        val deals = withData.first().second.deals.toMutableList()
        val groups = withData.first().second.groups.toMutableList()
        for ((name, r) in withData.drop(1)) {
            val matcher = DupMatcher(deals)
            val isDup = r.deals.associateWith { matcher.has(it) }
            val extra = r.deals.filter { !isDup.getValue(it) }
            val dropped = r.deals.groupBy { it.dateLabel }.mapValues { (_, l) -> l.count { isDup.getValue(it) } }
            val labels = groups.map { it.label }.toSet()
            // Aynı etiket iki kaynakta varsa sonrakine kaynak adı eklenir
            fun fix(l: String) = if (l in labels) "$l · $name" else l
            // Bu kaynağın sayısı: diğer kaynakta zaten gösterilen ürünler beklenenden düşülür
            groups += r.groups.mapNotNull { g ->
                val d = dropped[g.label] ?: 0
                val got = g.got - d
                if (got <= 0) null else GroupCount(fix(g.label), got, if (g.expected < 0) -1 else g.expected - d)
            }
            deals += extra.map { it.copy(dateLabel = fix(it.dateLabel)) }
            if (extra.isNotEmpty()) notes += "${extra.size} ürün $name kaynağından eklendi"
        }
        return CatalogResult(market, deals, groups, networkError = false, note = notes.joinToString(" · "))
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
