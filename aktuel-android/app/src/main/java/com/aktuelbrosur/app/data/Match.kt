package com.aktuelbrosur.app.data

import java.time.LocalDate
import java.util.Locale
import kotlin.math.abs

private val TR = Locale("tr", "TR")

/** Türkçe karakterleri ve büyük/küçük harfi yok sayar: "AYÇİÇEK Yağı" -> "aycicek yagi". */
fun fold(s: String): String {
    val sb = StringBuilder(s.length)
    for (ch in s.lowercase(TR)) {
        sb.append(
            when (ch) {
                'ç' -> 'c'; 'ğ' -> 'g'; 'ı' -> 'i'; 'ö' -> 'o'; 'ş' -> 's'; 'ü' -> 'u'
                'â' -> 'a'; 'î' -> 'i'; 'û' -> 'u'; '’', '`' -> '\''
                else -> ch
            }
        )
    }
    return sb.toString()
}

/** Kelimelere ayırır (katlanmış metin). */
fun words(s: String): List<String> = fold(s).split(Regex("[^a-z0-9%]+")).filter { it.isNotBlank() }

/** Gramaj / hacim: kilo ya da litre cinsinden toplam miktar. */
data class Qty(val amount: Double, val unit: String) {
    /** "1 kg" / "1 L" fiyatı için birim adı */
    val perLabel: String get() = if (unit == "L") "1 L" else if (unit == "kg") "1 kg" else "1 adet"
    fun close(o: Qty, tol: Double): Boolean =
        unit == o.unit && abs(amount - o.amount) <= tol * maxOf(amount, o.amount)
}

object Quantity {
    private val re = Regex(
        "(?:(\\d+)\\s*[x×]\\s*)?(\\d+(?:[.,]\\d+)?)\\s*(kg|kilo|gr|g|lt|litre|l|ml|cl)(?![a-z])"
    )

    /** "4x250 g" -> 1.0 kg, "1,5 L" -> 1.5 L, "450 g" -> 0.45 kg. Bulunamazsa null. */
    fun parse(vararg texts: String): Qty? {
        for (t in texts) {
            val f = fold(t).replace("'", " ")
            val m = re.findAll(f).lastOrNull() ?: continue
            val mult = m.groupValues[1].toDoubleOrNull() ?: 1.0
            val n = m.groupValues[2].replace(',', '.').toDoubleOrNull() ?: continue
            if (n <= 0) continue
            return when (m.groupValues[3]) {
                "kg", "kilo" -> Qty(mult * n, "kg")
                "gr", "g" -> Qty(mult * n / 1000, "kg")
                "lt", "litre", "l" -> Qty(mult * n, "L")
                "ml" -> Qty(mult * n / 1000, "L")
                "cl" -> Qty(mult * n / 100, "L")
                else -> null
            }
        }
        return null
    }
}

/** Bir ürünün eşleştirme için hazır hali. */
class Item(val deal: Deal, brands: Set<String> = emptySet()) {
    /** Marka: kaynak vermediyse (Aktuelim, Tarım Kredi) adın başındaki bilinen markadan çıkarılır. */
    val brand = fold(deal.brand).trim().ifEmpty { inferBrand(deal.title, brands) }
    val qty: Qty? = Quantity.parse(deal.size, deal.title)
    /** Ad kelimeleri (marka ve miktar hariç) */
    val nameWords: Set<String> = run {
        val b = words(deal.brand).toSet() + words(brand)
        words(deal.title).filter { w -> w !in b && !w[0].isDigit() && w !in STOP && w.length > 1 }.map(::stem).toSet()
    }
    /** Ürünün türü: "yag", "peynir", "deterjan"… */
    val type: String? = typeOf(deal.title)
    /** Paket adedi: "3'lü", "20'li", "6x" (yoksa 1) */
    val pack: Int = run {
        val f = fold("${deal.title} ${deal.size}").replace('’', '\'')
        Regex("(\\d+)\\s*'?\\s*(?:li|lu|lı|lü|adet)\\b").findAll(f).mapNotNull { it.groupValues[1].toIntOrNull() }.firstOrNull { it in 2..500 }
            ?: Regex("(\\d+)\\s*[x×*]\\s*\\d").find(f)?.groupValues?.get(1)?.toIntOrNull()?.takeIf { it in 2..500 }
            ?: 1
    }
    /** Model numaraları ("KPM-7413", "65VQ90"): farklıysa aynı ürün değildir */
    val models: Set<String> = run {
        val f = fold(deal.title).replace(Regex("(\\d+(?:[.,]\\d+)?)\\s*(kg|gr|g|ml|lt|l|cl|cc|cm|mm|w|adet)\\b"), " ")
        Regex("[a-z]*\\d{3,}[a-z0-9]*").findAll(f).map { it.value }.toSet()
    }
    val price: Double? = deal.priceValue
    val unitPrice: Double? = if (price != null && qty != null && qty.amount > 0) price / qty.amount else null

    companion object {
        /** "Sütaş Kefir" -> "sutas" (bilinen markalar içinden; "TK" Tarım Kredi'nin kendi markası) */
        fun inferBrand(title: String, brands: Set<String>): String {
            val w = words(title)
            if (w.isEmpty()) return ""
            if (w[0] == "tk") return "tk"
            for (n in 3 downTo 1) {
                if (w.size <= n) continue
                val cand = w.take(n).joinToString(" ")
                if (cand in brands) return cand
            }
            return ""
        }

        private val STOP = setOf(
            "ve", "ile", "cesitleri", "cesit", "paket", "adet", "li", "lu", "lik", "the", "set", "seti", "x", "kg", "g", "gr",
            "ml", "l", "lt", "ultra", "yeni", "super", "ekstra", "klasik", "mega", "eko", "ekonomik", "buyuk", "kucuk", "boy"
        )
        private val SUFFIXES = listOf("leri", "lari", "ler", "lar", "si", "su", "su", "i", "u", "u", "s")

        /** Basit kök: yağı -> yag, peyniri -> peynir, deterjanı -> deterjan */
        fun stem(w: String): String {
            if (w.length <= 4) return w
            for (s in SUFFIXES) if (w.length - s.length >= 3 && w.endsWith(s)) return w.dropLast(s.length)
            return w
        }

        /** Tür kelimeleri: ürün adında geçen ilk tür (en sondaki kelime öncelikli). */
        private val TYPES = listOf(
            "zeytinyag" to "yag", "tereyag" to "tereyag", "aycicek yag" to "yag", "misirozu yag" to "yag", "yag" to "yag",
            "kasar" to "peynir", "peynir" to "peynir", "labne" to "peynir", "lor" to "peynir",
            "bulasik makine" to "bulasik deterjan", "bulasik" to "bulasik deterjan", "camasir suyu" to "camasir suyu",
            "yumusatici" to "yumusatici", "deterjan" to "deterjan", "kahve makine" to "kahve makinesi",
            "espresso makine" to "kahve makinesi", "turk kahve" to "turk kahvesi", "filtre kahve" to "filtre kahve", "kahve" to "kahve",
            "1 arada" to "hazir kahve", "granul kahve" to "hazir kahve", "cappuccino" to "hazir kahve",
            "cay makine" to "cay makinesi", "cay" to "cay", "ayran" to "ayran", "kefir" to "kefir", "sut" to "sut",
            "yogurt" to "yogurt", "sucuk" to "sucuk", "salam" to "salam", "sosis" to "sosis", "zeytin" to "zeytin",
            "makarna" to "makarna", "pirinc" to "pirinc", "bulgur" to "bulgur", "mercimek" to "mercimek", "nohut" to "nohut",
            "un" to "un", "seker" to "seker", "cikolata" to "cikolata", "gofret" to "gofret", "biskuvi" to "biskuvi",
            "kek" to "kek", "cips" to "cips", "salca" to "salca", "ketcap" to "ketcap", "mayonez" to "mayonez",
            "recel" to "recel", "bal" to "bal", "tahin" to "tahin", "pekmez" to "pekmez", "helva" to "helva",
            "yumurta" to "yumurta", "tavuk" to "tavuk", "pilic" to "tavuk", "kiyma" to "kiyma", "kofte" to "kofte",
            "su" to "su", "maden suyu" to "maden suyu", "kola" to "kola", "gazoz" to "gazoz", "meyve suyu" to "meyve suyu",
            "sampuan" to "sampuan", "dus jel" to "dus jeli", "sabun" to "sabun", "dis macun" to "dis macunu",
            "deodorant" to "deodorant", "tuvalet kagid" to "tuvalet kagidi", "kagit havlu" to "kagit havlu",
            "pecete" to "pecete", "islak mendil" to "islak mendil", "bebek bez" to "bebek bezi", "mama" to "mama",
            "televizyon" to "tv", " tv" to "tv", "supurge" to "supurge", "isitici" to "isitici", "tencere" to "tencere",
            "tava" to "tava", "bardak" to "bardak", "bardag" to "bardak", "firca" to "firca", "sunger" to "sunger", "tabak" to "tabak", "terlik" to "terlik", "corap" to "corap",
            "havlu" to "havlu", "yorgan" to "yorgan", "nevresim" to "nevresim", "battaniye" to "battaniye"
        )

        /** Tür kelimesinin ardından gelebilecek ekler ("yağı", "kahvesi"); "peynirli" gibi -li ekleri tür sayılmaz. */
        private val TYPE_SUFFIX = listOf("", "i", "u", "si", "su", "yi", "yu", "leri", "lari", "ler", "lar")

        /** Aromalı atıştırmalıklar ("Peynirli Çerez", "Sinema Peynir & Soğan") peynir/yağ türü sayılmaz. */
        private val SNACK = setOf("cips", "cerez", "cerezi", "kraker", "krakeri", "aromali", "sinema", "patlamis")

        private val CLEANER = setOf("sokucu", "cozucu", "temizleyici", "temizleyicisi", "sprey", "parlatici", "parlaticisi")

        fun typeOf(title: String): String? {
            val ws = words(title)
            if (ws.any { it in SNACK }) return "cerez"
            // "Yağ Sökücü", "Kireç Çözücü Sprey": yağ değil temizlik ürünü
            if (ws.any { it in CLEANER }) return "temizleyici"
            val t = " " + ws.joinToString(" ") + " "
            // Sondaki kelimeye en yakın türü bul (aynı yerde biterse uzun olan: "filtre kahve" > "kahve")
            var best: Pair<Int, String>? = null
            var bestLen = 0
            for ((k, v) in TYPES) {
                val key = " " + k.trim()
                var from = t.length
                while (true) {
                    val i = t.lastIndexOf(key, from)
                    if (i < 0) break
                    val after = t.substring(i + key.length)
                    if (TYPE_SUFFIX.any { after.startsWith("$it ") }) {
                        val end = i + key.length
                        if (best == null || end > best.first || (end == best.first && key.length > bestLen)) {
                            best = end to v; bestLen = key.length
                        }
                        break
                    }
                    from = i - 1
                    if (from < 0) break
                }
            }
            return best?.second
        }
    }
}

/** Kampanyanın geçerlilik aralığı (tarih yoksa bugün geçerli sayılır). */
fun validity(d: Deal, today: LocalDate): Pair<LocalDate, LocalDate> {
    val s = d.start
    val e = d.end
    return when {
        s != null && e != null -> s to e
        // Tek günlük aktüel: o gün başlar, stoklarla sınırlı bir hafta sürer
        s != null -> s to s.plusDays(6)
        else -> today to today.plusDays(6)
    }
}

/** İki kampanya aynı anda geçerli mi, ve ikisi de bitmemiş mi. */
fun overlapNow(a: Deal, b: Deal, today: LocalDate): Boolean {
    val (as_, ae) = validity(a, today)
    val (bs, be) = validity(b, today)
    if (ae.isBefore(today) || be.isBefore(today)) return false
    return !as_.isAfter(be) && !bs.isAfter(ae)
}

data class CompareResult(val same: List<Item>, val similar: List<Item>)

/** Fiyat karşılaştırma indeksi (Bu Hafta'daki tüm ürünler). */
class Comparer(deals: List<Deal>) {
    /** Kaynağın verdiği markalar (markasız ürünlerde marka çıkarmak için) */
    val brands: Set<String> = deals.mapNotNull { fold(it.brand).trim().takeIf { b -> b.length > 1 && b != "diger" } }.toHashSet()
    private val items: List<Item> = deals.filter { !it.posterOnly && it.priceValue != null }.map { Item(it, brands) }
    private val byType: Map<String, List<Item>> = items.filter { it.type != null }.groupBy { it.type!! }
    private val byBrand: Map<String, List<Item>> = items.filter { it.brand.isNotEmpty() }.groupBy { it.brand }

    /** Aynısı: aynı marka, ad kelimeleri büyük ölçüde aynı, gramaj farkı %5'ten az. */
    fun isSame(a: Item, b: Item): Boolean {
        if (a.brand.isEmpty() || a.brand != b.brand) return false
        val qa = a.qty
        val qb = b.qty
        if (qa != null && qb != null) { if (!qa.close(qb, 0.05)) return false } else if (qa != qb) return false
        if (a.pack != b.pack) return false
        if (a.models.isNotEmpty() && b.models.isNotEmpty() && a.models.intersect(b.models).isEmpty()) return false
        if (a.nameWords.isEmpty() || b.nameWords.isEmpty()) return false
        val inter = a.nameWords.intersect(b.nameWords).size
        val small = minOf(a.nameWords.size, b.nameWords.size)
        // Kısa addaki kelimelerin hepsi uzun adda geçmeli (ör. "Ayçiçek Yağı" ~ "Ayçiçek Yağı Pet Şişe")
        return inter >= small && (a.type == null || b.type == null || a.type == b.type)
    }

    fun compare(d: Deal, today: LocalDate): CompareResult {
        val me = item(d)
        val sameCandidates = if (me.brand.isNotEmpty()) byBrand[me.brand].orEmpty() else emptyList()
        // Aynı ürün: DİĞER marketlerde (aynı marketin başka haftası sayılmaz)
        val same = sameCandidates.filter { it.deal.market != d.market && isSame(me, it) && overlapNow(d, it.deal, today) }
            .distinctBy { it.deal.market to it.deal.key }
            .sortedBy { it.price ?: Double.MAX_VALUE }
        val sameKeys = same.map { it.deal.key }.toSet()
        val type = me.type
        val similar = if (type == null) emptyList() else byType[type].orEmpty().filter { o ->
            o.deal.key != d.key && o.deal.key !in sameKeys && o.deal.category == d.category &&
                overlapNow(d, o.deal, today) && qtyNear(me.qty, o.qty)
        }.sortedBy { it.unitPrice ?: it.price ?: Double.MAX_VALUE }.take(40)
        return CompareResult(same, similar)
    }

    fun item(d: Deal) = Item(d, brands)

    private fun qtyNear(a: Qty?, b: Qty?): Boolean {
        if (a == null || b == null) return true
        if (a.unit != b.unit) return false
        val r = a.amount / b.amount
        return r in 0.25..4.0
    }
}
