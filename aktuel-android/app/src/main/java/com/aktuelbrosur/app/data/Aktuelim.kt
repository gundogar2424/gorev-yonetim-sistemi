package com.aktuelbrosur.app.data

import java.time.LocalDate

/**
 * Aktuelim (aktuelim.com): marketlerin aktüel kataloglarını ÜRÜN ÜRÜN metin olarak yayınlar.
 * Her katalog sayfasında: başlangıç/bitiş tarihi (data-start / data-end), "N ürün" sayısı ve ürün tablosu.
 * Okunan ürün sayısı sayfadaki "N ürün" ile tutmazsa katalog eksik sayılır.
 */
object AktuelimSource {
    const val NAME = "Aktuelim"

    /** Market -> Aktuelim'deki sayfa adı */
    val SLUGS: Map<Market, String> = mapOf(
        Market.A101 to "a101-aktuel",
        Market.CARREFOUR to "carrefoursa-aktuel",
        Market.ANPA to "anpa-gross-market-aktuel",
        Market.ESSEN to "essen-avm-aktuel",
        Market.MIGROS to "migros-aktuel",
        Market.SOK to "sok-aktuel",
        Market.BIM to "bim-aktuel",
        Market.TARIM_KREDI to "tarim-kredi-kooperatifi-aktuel"
    )

    private val PRICE = Regex("(\\d{1,3}(?:\\.\\d{3})*(?:,\\d{1,2})?)\\s*(?:TL|₺)")

    /** Marketin bugün ve sonrasında geçerli bütün katalogları. */
    fun read(market: Market, slug: String = SLUGS.getValue(market), today: LocalDate = DateLabels.today()): CatalogResult {
        val list = Http.get("https://www.aktuelim.com/$slug/")
        val re = Regex("https://www\\.aktuelim\\.com/$slug-\\d{1,2}-[a-z]+-\\d{4}[^\"#?]*")
        val links = re.findAll(list.html()).map { it.value.trimEnd('/') + "/" }.distinct().toList()
        if (links.isEmpty()) return CatalogResult(market, emptyList(), emptyList(), note = "katalog bağlantısı yok")
        val deals = mutableListOf<Deal>()
        val groups = mutableListOf<GroupCount>()
        val seenLabels = mutableSetOf<String>()
        val brochureOnly = mutableListOf<String>()
        for (url in links) {
            // Bağlantıdaki tarih çok eskiyse sayfayı açma (ör. 2025 katalogları)
            val y = Regex("-(\\d{4})(?:-|/|$)").find(url.removePrefix("https://www.aktuelim.com/$slug"))?.groupValues?.get(1)?.toIntOrNull()
            if (y != null && y < today.year - 1) continue
            val doc = Http.get(url)
            val badge = doc.selectFirst("[data-start][data-end]") ?: continue
            val start = runCatching { LocalDate.parse(badge.attr("data-start")) }.getOrNull() ?: continue
            val end = runCatching { LocalDate.parse(badge.attr("data-end")) }.getOrNull() ?: continue
            if (end.isBefore(today)) continue
            val h1 = doc.selectFirst("h1")?.text().orEmpty()
            val suffix = h1.substringAfterLast("Kataloğu", "").trim(' ', '–', '-').trim()
            var label = TarimKrediSource.rangeLabel(start, end) + if (suffix.isNotEmpty()) " · $suffix" else ""
            var n = 2
            while (label in seenLabels) label = TarimKrediSource.rangeLabel(start, end) + " · ${n++}"
            seenLabels += label
            val expected = doc.select(".chip").firstNotNullOfOrNull { c ->
                Regex("^(\\d+)\\s*ürün$").find(c.text().trim())?.groupValues?.get(1)?.toIntOrNull()
            } ?: -1
            // Her ürün adı bir satır: fiyatı boş olan ürün de katalogda sayılır (fiyatsız kart)
            val got = doc.select(".ptable__name").mapNotNull { nameEl ->
                val li = nameEl.parent() ?: return@mapNotNull null
                val name = nameEl.text().trim()
                val priceEl = li.selectFirst(".ptable__price")
                val now = priceEl?.selectFirst("strong")?.text() ?: priceEl?.ownText().orEmpty()
                val old = priceEl?.selectFirst("del, s")?.text().orEmpty()
                val p = PRICE.find(now)?.groupValues?.get(1)
                val img = li.selectFirst("img")?.let { it.absUrl("data-src").ifEmpty { it.absUrl("src") } }.orEmpty()
                if (name.isEmpty()) null
                else TarimKrediSource.deal(name, p, start, end, label, url, NAME, img, PRICE.find(old)?.groupValues?.get(1), market)
            }
            // Yalnızca broşür görseli yayınlanmış, ürün listesi ve sayısı olmayan katalog: kart çıkarılamaz
            if (got.isEmpty() && expected < 0) { brochureOnly += label; continue }
            deals += got
            groups += GroupCount(label, got.size, expected)
        }
        val bn = if (brochureOnly.isEmpty()) "" else "ürün listesi yayınlanmamış katalog: " + brochureOnly.joinToString(", ")
        if (groups.isEmpty()) return CatalogResult(market, emptyList(), emptyList(), note = bn.ifEmpty { "bu hafta geçerli katalog yok" })
        return CatalogResult(market, deals, groups, note = bn)
    }
}
