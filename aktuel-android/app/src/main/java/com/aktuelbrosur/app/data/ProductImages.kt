package com.aktuelbrosur.app.data

import org.json.JSONObject

/**
 * Broşür sayfasından tek tek kesilmiş ürün resimleri (her sabah çalışan görev üretir, deponun aktuel-resimler dalında durur).
 * Yalnızca resmi OLMAYAN ürünlere, aynı marketteki aynı adlı ürünün resmi konur. Kartta "Resim: broşürden" yazar.
 */
object ProductImages {
    private const val BASE = "https://raw.githubusercontent.com/gundogar2424/gorev-yonetim-sistemi/aktuel-resimler/"
    const val LABEL = "broşürden"

    private class Entry(val market: Market, val words: Set<String>, val qty: Qty?, val url: String)

    private val MARKET = mapOf("A101" to Market.A101, "BIM" to Market.BIM, "SOK" to Market.SOK)

    private fun nameSet(s: String): Set<String> = words(s).filter { !it[0].isDigit() && it !in UNITS }.toSet()
    private val UNITS = setOf("kg", "g", "gr", "ml", "l", "lt", "cl", "cc", "cm", "adet", "x")

    fun apply(deals: List<Deal>): List<Deal> {
        if (deals.none { it.image.isBlank() && !it.posterOnly }) return deals
        val entries = runCatching {
            val arr = JSONObject(Http.json(BASE + "index.json")).getJSONArray("urunler")
            (0 until arr.length()).mapNotNull { i ->
                val o = arr.getJSONObject(i)
                val m = MARKET[o.optString("m")] ?: return@mapNotNull null
                val ad = o.optString("ad")
                Entry(m, nameSet(ad), Quantity.parse("", ad), BASE + o.optString("resim"))
            }
        }.getOrElse { return deals }
        if (entries.isEmpty()) return deals
        val byMarket = entries.groupBy { it.market }
        return deals.map { d ->
            if (d.image.isNotBlank() || d.posterOnly) return@map d
            val list = byMarket[d.market] ?: return@map d
            val w = nameSet("${d.title} ${d.size}")
            val q = Quantity.parse(d.size, d.title)
            val hit = list.firstOrNull { e ->
                val common = e.words.intersect(w).size
                val small = minOf(e.words.size, w.size)
                // aynı ad, ya da kısa ad (en az 3 kelime) uzun adın içinde ve gramaj aynı
                val same = e.words == w || common.toDouble() / maxOf(e.words.size, w.size) >= 0.85 ||
                    (small >= 3 && common == small && e.qty != null && q != null)
                same && (e.qty == null || q == null || e.qty.close(q, 0.02))
            }
            if (hit == null) d else d.copy(image = hit.url, imageSource = LABEL)
        }
    }
}
