package com.aktuelbrosur.app.data

import java.time.LocalDate

/**
 * aktuel-urunler.com: BİM, A101 ve ŞOK aktüel kataloglarını ÜRÜN TABLOSU (ad + fiyat) olarak da yayınlar.
 * Her katalog sayfasında "N sayfa · N ürün" sayısı ve tablo var. Tablo bu sayıdan az satır içerirse katalog eksik sayılır
 * (site sayıyı ilk yayında yazıp tabloya ürün eklemeye devam ettiği için tablo sayıdan fazla olabilir).
 * Başlangıç tarihi sayfa adresinden, bitiş "N Gün Kaldı" yazısından; yazmıyorsa 7 günlük kampanya sayılır.
 */
object AktuelUrunlerSource {
    const val NAME = "aktuel-urunler.com"
    private const val BASE = "https://aktuel-urunler.com"

    /** Market -> adreslerdeki ön ek ve katalog listesi sayfası */
    val SLUGS: Map<Market, Pair<String, String>> = mapOf(
        Market.BIM to ("bim" to "/bim-aktuel/"),
        Market.A101 to ("a101" to "/a101-aktuel-urunler/"),
        Market.SOK to ("sok" to "/sok/"),
    )

    private val AYLAR = listOf("ocak", "subat", "mart", "nisan", "mayis", "haziran", "temmuz", "agustos", "eylul", "ekim", "kasim", "aralik")

    fun read(market: Market, today: LocalDate = DateLabels.today()): CatalogResult {
        val (prefix, listPath) = SLUGS.getValue(market)
        val re = Regex("$BASE/$prefix-(\\d{1,2})-([a-z]+)-(\\d{4})-aktuel-urunler-katalogu/")
        val links = linkedSetOf<String>()
        for (page in listOf("/", listPath)) {
            runCatching { Http.get(BASE + page).html() }.getOrNull()?.let { h -> re.findAll(h).forEach { links += it.value } }
        }
        if (links.isEmpty()) return CatalogResult(market, emptyList(), emptyList(), note = "katalog bağlantısı yok")
        val deals = mutableListOf<Deal>()
        val groups = mutableListOf<GroupCount>()
        for (url in links) {
            val m = re.find(url) ?: continue
            val month = AYLAR.indexOf(m.groupValues[2]) + 1
            if (month == 0) continue
            val start = runCatching { LocalDate.of(m.groupValues[3].toInt(), month, m.groupValues[1].toInt()) }.getOrNull() ?: continue
            // Çok eski kataloğu açma
            if (start.isBefore(today.minusDays(14))) continue
            val doc = Http.get(url)
            val text = doc.text()
            val left = Regex("(\\d+)\\s*Gün Kaldı").find(text)?.groupValues?.get(1)?.toLongOrNull()
            val end = when {
                Regex("Sona Erdi|Süresi Doldu", RegexOption.IGNORE_CASE).containsMatchIn(text) -> start.minusDays(1)
                left != null -> today.plusDays(left)
                Regex("Bugün Son Gün|Son Gün!").containsMatchIn(text) && !start.isAfter(today) -> today
                else -> start.plusDays(6)
            }
            if (end.isBefore(today)) continue
            val expected = Regex("(\\d+)\\s*sayfa\\s*·\\s*(\\d+)\\s*ürün").find(text)?.groupValues?.get(2)?.toIntOrNull() ?: -1
            val label = TarimKrediSource.rangeLabel(start, end) + " · $NAME"
            val rows = doc.select("table tbody tr").mapNotNull { tr ->
                val td = tr.select("td")
                if (td.isEmpty()) return@mapNotNull null
                val name = td[0].text().trim()
                val price = td.getOrNull(1)?.text().orEmpty().let { Regex("(\\d+(?:\\.\\d{3})*(?:,\\d{1,2})?)").find(it)?.groupValues?.get(1) }
                // "Kaynak: aktuel-urunler.com" gibi ürün olmayan, fiyatsız satırlar atlanır
                if (name.isEmpty() || name.startsWith("Kaynak:") || price == null) null
                else TarimKrediSource.deal(name, price, start, end, label, url, NAME, market = market)
            }
            if (rows.isEmpty()) continue
            deals += rows
            // Tablo sayıdan fazlaysa tablo esas alınır; azsa eksik görünür
            groups += GroupCount(label, rows.size, if (expected < 0) -1 else maxOf(expected, rows.size).let { if (rows.size >= expected) rows.size else expected })
        }
        if (groups.isEmpty()) return CatalogResult(market, emptyList(), emptyList(), note = "bu hafta geçerli katalog yok")
        return CatalogResult(market, deals, groups)
    }
}
