package com.aktuelbrosur.app.data

import java.time.LocalDate

/** Arama sonuçlarının sırası. */
enum class SearchSort(val label: String) {
    PRICE("En ucuz"), DISCOUNT("En çok indirimli"), END("Kampanya bitişi"), DATE("En yakın tarihli"), MARKET("Market adı")
}

/** Aramanın süzgeçleri (hepsi birlikte uygulanır). */
data class SearchFilter(
    val markets: Set<Market> = emptySet(),
    val category: Category? = null,
    val minPrice: Double? = null,
    val maxPrice: Double? = null,
    val onlyDiscounted: Boolean = false,
    val onlyInList: Boolean = false,
    /** Gramaj aralığı (kg ya da litre cinsinden) */
    val minQty: Double? = null,
    val maxQty: Double? = null
)

/** Yazılan sorgudan çıkan parçalar: kelimeler, fiyat aralığı, miktar. */
data class ParsedQuery(
    val words: List<String>, val minPrice: Double?, val maxPrice: Double?, val qty: Qty?,
    /** "1 kg üstü" / "500 g altı": gramaj aralığı (kg ya da L) */
    val minQty: Double? = null, val maxQty: Double? = null
)

data class SearchHit(val deal: Deal, val matched: Int, val score: Int, val typeMatch: Boolean = false)

data class SearchResult(
    val hits: List<SearchHit>,
    val parsed: ParsedQuery,
    /** Sonuç yoksa: "Bunu mu demek istediniz?" önerileri */
    val suggestions: List<String>
)

/**
 * Çevrimdışı arama: ad, marka, kategori, market ve gramajda arar.
 * Türkçe harf farkı yok sayılır, bir harf hata tolere edilir ("kasear" -> kaşar),
 * eş anlamlılar genişletilir ("yağ" -> zeytinyağı, tereyağı).
 */
class SearchEngine(deals: List<Deal>) {
    private class Doc(val deal: Deal, val tokens: Set<String>, val qty: Qty?, val type: String?)

    private val docs: List<Doc> = deals.filter { !it.posterOnly }.map { d ->
        val t = words("${d.brand} ${d.title} ${d.size} ${d.market.label} ${d.category.label} ${d.note}")
        Doc(d, (t + t.map(Item::stem)).toSet(), Quantity.parse(d.size, d.title), Item.typeOf(d.title))
    }

    /** Kelime -> kaç üründe geçtiği (öneriler için) */
    private val vocab: Map<String, Int> = docs.flatMap { it.tokens }.groupingBy { it }.eachCount()

    fun search(query: String, filter: SearchFilter, sort: SearchSort, today: LocalDate, listKeys: Set<String> = emptySet()): SearchResult {
        val pq = parse(query)
        val minP = listOfNotNull(pq.minPrice, filter.minPrice).maxOrNull()
        val maxP = listOfNotNull(pq.maxPrice, filter.maxPrice).minOrNull()
        // Her sorgu kelimesi için eşleşen sözlük kelimeleri ve puanı (bir kez hesaplanır)
        val perWord: List<Map<String, Int>> = pq.words.map { matchesFor(it) }
        // Sorgunun ürün türü: "yağ" -> yağ/tereyağ; "kahve" -> Türk/filtre/hazır kahve. Bu türdekiler önce gelir.
        val qTypes: Set<String> = pq.words.flatMap { w ->
            val st = Item.stem(w)
            listOf(w) + (SYNONYMS[w] ?: SYNONYMS[st] ?: emptyList())
        }.mapNotNull { Item.typeOf(it) }.toSet()
        val need = when {
            pq.words.size <= 2 -> pq.words.size
            else -> pq.words.size - 1
        }
        val hits = ArrayList<SearchHit>()
        for (doc in docs) {
            val d = doc.deal
            if (filter.markets.isNotEmpty() && d.market !in filter.markets) continue
            if (filter.category != null && d.category != filter.category) continue
            if (filter.onlyDiscounted && d.oldPrice.isBlank() && d.discount.isBlank()) continue
            if (filter.onlyInList && d.key !in listKeys) continue
            val p = d.priceValue
            if ((minP != null || maxP != null) && p == null) continue
            if (minP != null && p!! < minP) continue
            if (maxP != null && p!! > maxP) continue
            if (pq.qty != null && (doc.qty == null || !doc.qty.close(pq.qty, 0.1))) continue
            val minQ = listOfNotNull(pq.minQty, filter.minQty).maxOrNull()
            val maxQ = listOfNotNull(pq.maxQty, filter.maxQty).minOrNull()
            if ((minQ != null || maxQ != null) && doc.qty == null) continue
            if (minQ != null && doc.qty!!.amount < minQ - 1e-9) continue
            if (maxQ != null && doc.qty!!.amount > maxQ + 1e-9) continue
            var matched = 0
            var score = 0
            for (m in perWord) {
                var best = 0
                for (t in doc.tokens) { val s = m[t]; if (s != null && s > best) best = s }
                if (best > 0) { matched++; score += best }
            }
            if (matched < need) continue
            hits += SearchHit(d, matched, if (matched == 0) 0 else score / matched, doc.type != null && doc.type in qTypes)
        }
        val expired = { d: Deal -> validity(d, today).second.isBefore(today) }
        // Süresi geçenler en sonda; önce bütün kelimeleri tutanlar, sonra eşleşme kalitesi, sonra seçilen sıra
        val cmp = compareBy<SearchHit>({ expired(it.deal) }, { -it.matched }, { !it.typeMatch }, { -it.score }).then(
            when (sort) {
                SearchSort.PRICE -> compareBy { it.deal.priceValue ?: Double.MAX_VALUE }
                SearchSort.DISCOUNT -> compareByDescending { discountOf(it.deal) }
                SearchSort.DATE -> compareBy { validity(it.deal, today).first.toEpochDay() }
                SearchSort.END -> compareBy<SearchHit> { validity(it.deal, today).second.toEpochDay() }.thenBy { it.deal.priceValue ?: Double.MAX_VALUE }
                SearchSort.MARKET -> compareBy<SearchHit> { it.deal.market.label }.thenBy { it.deal.priceValue ?: Double.MAX_VALUE }
            }
        )
        val sorted = hits.sortedWith(cmp)
        val sugg = if (sorted.isEmpty() && pq.words.isNotEmpty()) suggest(pq.words) else emptyList()
        return SearchResult(sorted, pq, sugg)
    }

    /** Sonuç yokken "benzer ürünler": sorgunun herhangi bir kelimesini (ya da türünü) tutan, ucuzdan pahalıya. */
    fun similarTo(query: String, today: LocalDate): List<Deal> {
        val pq = parse(query)
        if (pq.words.isEmpty()) return emptyList()
        val per = pq.words.map { matchesFor(it) }
        val types = pq.words.mapNotNull { Item.typeOf(it) }.toSet()
        return docs.asSequence().filter { doc ->
            !validity(doc.deal, today).second.isBefore(today) &&
                ((doc.type != null && doc.type in types) || per.any { m -> doc.tokens.any { t -> (m[t] ?: 0) >= 3 } })
        }.map { it.deal }.sortedBy { it.priceValue ?: Double.MAX_VALUE }.take(10).toList()
    }

    /**
     * Bir sorgu kelimesine uyan sözlük kelimeleri ve puanı:
     * 5 aynı kelime ("yağı" = "yağ"), 4 eş anlamlı ("kaşar" ~ peynir), 3 başı ya da içi tutuyor ("peynirli", "zeytinyağı"),
     * 1 tek harf hatası ("kasear" -> kaşar; yalnızca doğrudan eşleşme yoksa).
     */
    private fun matchesFor(w: String): Map<String, Int> {
        val out = HashMap<String, Int>()
        val stemmed = Item.stem(w)
        val syn = SYNONYMS[w] ?: SYNONYMS[stemmed] ?: emptyList()
        for (t in vocab.keys) {
            val s = when {
                t == w || Item.stem(t) == stemmed || WORD_END.any { t == w + it } -> 5
                syn.any { t.startsWith(it) } -> 4
                t.startsWith(w) || (stemmed.length >= 3 && t.startsWith(stemmed)) -> 3
                w.length >= 3 && t.contains(w) -> 3
                else -> 0
            }
            if (s > 0) out[t] = s
        }
        if (out.isEmpty() && w.length >= 4) for (t in vocab.keys) if (fuzzy(w, t)) out[t] = 1
        return out
    }

    /** Bir harf eksik/fazla/yanlış ya da yer değiştirmiş mi (kelimenin tamamı ya da başı). */
    private fun fuzzy(w: String, t: String): Boolean {
        if (t.length < 3) return false
        if (kotlin.math.abs(t.length - w.length) <= 1 && dist(w, t) <= 1) return true
        // Yazarken: "kasea" -> "kasar…" (kelimenin başıyla karşılaştır)
        if (t.length > w.length) {
            for (len in (w.length - 1)..(w.length + 1)) {
                if (len in 3..t.length && dist(w, t.substring(0, len)) <= 1) return true
            }
        }
        return false
    }

    private fun suggest(qw: List<String>): List<String> {
        val out = LinkedHashSet<String>()
        for (w in qw) {
            if (w.length < 3) continue
            vocab.entries.filter { (t, _) -> t.length >= 3 && t != w && kotlin.math.abs(t.length - w.length) <= 2 && dist(w, t) <= 2 }
                .sortedByDescending { it.value }.take(3).forEach { out += it.key }
        }
        return out.take(4).toList()
    }

    companion object {
        val POPULAR = listOf("yağ", "peynir", "deterjan", "kahve")

        /** "yağ" -> "yağı", "kahve" -> "kahvesi": aynı kelimenin ekli halleri */
        private val WORD_END = listOf("i", "u", "si", "su", "yi", "yu", "ler", "lar", "leri", "lari", "in", "un", "nin", "nun")

        /** Tür genişletmesi: "yağ" yazınca zeytinyağı ve tereyağı da gelir. */
        private val SYNONYMS: Map<String, List<String>> = mapOf(
            "yag" to listOf("zeytinyag", "tereyag", "aycicek", "misirozu", "findik yag"),
            "peynir" to listOf("kasar", "lor", "labne", "tulum", "cheddar", "mozzarella", "hellim", "krem peynir", "beyaz peynir"),
            "deterjan" to listOf("bulasik", "camasir", "yumusatici"),
            "kahve" to listOf("nescafe", "espresso", "cappuccino", "latte", "granul", "turk kahve", "filtre kahve", "1 arada"),
            "cay" to listOf("demlik", "bergamot"),
            "sut" to listOf("laktozsuz"),
            "et" to listOf("kiyma", "kusbasi", "biftek", "antrikot", "pirzola"),
            "tavuk" to listOf("pilic", "but", "baget", "kanat", "gogus"),
            "su" to listOf("maden suyu", "soda"),
            "bez" to listOf("bebek bezi", "kulot bez")
        )

        /** Sorgudan fiyat ve miktarı ayıklar: "100 TL altı yağ", "200 ile 300 arası", "5 litre yağ". */
        fun parse(q: String): ParsedQuery {
            var s = " " + fold(q).replace(Regex("[^a-z0-9%,.\\s-]"), " ") + " "
            var min: Double? = null
            var max: Double? = null
            fun num(x: String) = x.replace(".", "").replace(',', '.').toDoubleOrNull()
            // Gramaj aralığı: "1 kg üstü", "500 g altı", "1 ile 2 litre arası"
            var minQ: Double? = null
            var maxQ: Double? = null
            fun toBase(n: Double, u: String) = when (u) { "gr", "gram", "g", "ml" -> n / 1000; "cl" -> n / 100; else -> n }
            val U = "(kg|kilo|gr|gram|g|lt|litre|l|ml|cl)"
            Regex("\\s(\\d+(?:[.,]\\d+)?)\\s*$U?\\s*(?:ile|-)\\s*(\\d+(?:[.,]\\d+)?)\\s*$U\\s*(?:arasi|arasinda)?\\s").find(s)?.let { m ->
                val a = num(m.groupValues[1]); val b = num(m.groupValues[3]); val ub = m.groupValues[4]
                val ua = m.groupValues[2].ifEmpty { ub }
                if (a != null && b != null) { minQ = toBase(a, ua); maxQ = toBase(b, ub); s = s.replace(m.value, " ") }
            }
            Regex("\\s(\\d+(?:[.,]\\d+)?)\\s*$U\\s*(ustu|uzeri|ustunde|uzerinde|ve ustu|ve uzeri|alti|altinda|ve alti|kadar)\\s").find(s)?.let { m ->
                val n = num(m.groupValues[1])
                if (n != null) {
                    val v = toBase(n, m.groupValues[2])
                    if (m.groupValues[3].startsWith("u")) minQ = v else maxQ = v
                    s = s.replace(m.value, " ")
                }
            }
            Regex("\\s(\\d+(?:[.,]\\d+)?)\\s*(?:tl)?\\s*(?:ile|-|ve)\\s*(\\d+(?:[.,]\\d+)?)\\s*(?:tl)?\\s*(?:arasi|arasinda)?\\s").find(s)?.let { m ->
                val a = num(m.groupValues[1]); val b = num(m.groupValues[2])
                if (a != null && b != null) { min = minOf(a, b); max = maxOf(a, b); s = s.replace(m.value, " ") }
            }
            Regex("\\s(\\d+(?:[.,]\\d+)?)\\s*(?:tl|lira)?\\s*(?:alti|altinda|altindaki|den ucuz|dan ucuz|ve alti|kadar)\\s").find(s)?.let { m ->
                max = num(m.groupValues[1]); s = s.replace(m.value, " ")
            }
            Regex("\\s(\\d+(?:[.,]\\d+)?)\\s*(?:tl|lira)?\\s*(?:ustu|uzeri|ustunde|uzerinde|ve ustu|den pahali|dan pahali)\\s").find(s)?.let { m ->
                min = num(m.groupValues[1]); s = s.replace(m.value, " ")
            }
            Regex("\\s(\\d+(?:[.,]\\d+)?)\\s*(?:tl|lira)\\s").find(s)?.let { m ->
                // "100 tl yağ": tek fiyat = en çok bu kadar
                if (max == null) max = num(m.groupValues[1]); s = s.replace(m.value, " ")
            }
            var qty: Qty? = null
            Regex("\\s(?:(\\d+)\\s*x\\s*)?(\\d+(?:[.,]\\d+)?)\\s*(kg|kilo|gr|gram|g|lt|litre|l|ml|cl)\\s").find(s)?.let { m ->
                val mult = m.groupValues[1].toDoubleOrNull() ?: 1.0
                val n = m.groupValues[2].replace(',', '.').toDoubleOrNull()
                if (n != null) {
                    qty = when (m.groupValues[3]) {
                        "kg", "kilo" -> Qty(mult * n, "kg")
                        "gr", "gram", "g" -> Qty(mult * n / 1000, "kg")
                        "ml" -> Qty(mult * n / 1000, "L")
                        "cl" -> Qty(mult * n / 100, "L")
                        else -> Qty(mult * n, "L")
                    }
                    s = s.replace(m.value, " ")
                }
            }
            val ws = s.split(Regex("[^a-z0-9%]+")).filter { it.isNotBlank() && it !in FILLER }
            return ParsedQuery(ws, min, max, qty, minQ, maxQ)
        }

        private val FILLER = setOf("ve", "ile", "tl", "lira", "arasi", "en", "ucuz")

        fun discountOf(d: Deal): Double {
            d.discount.filter { it.isDigit() }.toDoubleOrNull()?.let { return it }
            val old = d.oldPrice.replace("₺", "").replace(".", "").replace(",", ".").trim().toDoubleOrNull()
            val now = d.priceValue
            return if (old != null && now != null && old > now) (old - now) / old * 100 else 0.0
        }

        /** Damerau-Levenshtein (yer değiştirme dahil) uzaklığı */
        fun dist(a: String, b: String): Int {
            val n = a.length; val m = b.length
            if (kotlin.math.abs(n - m) > 2) return 3
            val d = Array(n + 1) { IntArray(m + 1) }
            for (i in 0..n) d[i][0] = i
            for (j in 0..m) d[0][j] = j
            for (i in 1..n) for (j in 1..m) {
                val c = if (a[i - 1] == b[j - 1]) 0 else 1
                var v = minOf(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c)
                if (i > 1 && j > 1 && a[i - 1] == b[j - 2] && a[i - 2] == b[j - 1]) v = minOf(v, d[i - 2][j - 2] + 1)
                d[i][j] = v
            }
            return d[n][m]
        }
    }
}
