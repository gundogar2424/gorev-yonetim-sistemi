package com.aktuelbrosur.app.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.jsoup.Jsoup
import org.jsoup.nodes.Document
import java.time.LocalDate

/**
 * Tarım Kredi Kooperatif (KOOP Market) haftalık kampanyaları.
 * Kaynaklar SIRAYLA denenir; biri liste vermezse bir sonrakine geçilir (tek kaynakta vazgeçilmez):
 *  1. Resmi site: tkkoop.com.tr/haftalik-kampanyalar
 *  2. Aktuelim: her kataloğun ürünleri metin olarak + "N ürün" sayısı + başlangıç/bitiş tarihi
 *  3. Haber sitesi (TGRT Haber): son "aktüel broşürü" haberindeki ürün satırları (sayı kanıtı yok)
 *  4. Cimri
 *  5. Market Fiyatı
 * Kullanılan kaynak her kartta "Kaynak: …" olarak yazar.
 */
object TarimKrediSource {
    private const val OFFICIAL = "https://www.tkkoop.com.tr/haftalik-kampanyalar"
    private const val AKTUELIM = "https://www.aktuelim.com/tarim-kredi-kooperatifi-aktuel/"
    private const val TGRT = "https://www.tgrthaber.com/tarim-kredi-kooperatif"
    private const val CIMRI = "https://www.cimri.com/market/tarim-kredi"
    private const val DESKTOP_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"

    private val MONTHS = listOf("ocak", "subat", "mart", "nisan", "mayis", "haziran", "temmuz", "agustos", "eylul", "ekim", "kasim", "aralik")

    suspend fun fetch(progress: CatalogProgress): CatalogResult = fetchComplete(Market.TARIM_KREDI, progress) { chain() }

    /** Kaynak zinciri: ilk TAM sonucu döner; hiçbiri tam değilse en çok ürün okunanı, bütün nedenlerle. */
    suspend fun chain(today: LocalDate = DateLabels.today()): CatalogResult = withContext(Dispatchers.IO) {
        val notes = mutableListOf<String>()
        var best: CatalogResult? = null
        var allNetwork = true
        val steps: List<Pair<String, () -> CatalogResult>> = listOf(
            "Resmi site" to { official(today) },
            "Aktuelim" to { aktuelim(today) },
            "Haber sitesi" to { news(today) },
            "Cimri" to { cimri() },
            "Market Fiyatı" to { marketFiyati() }
        )
        for ((name, step) in steps) {
            val r = try {
                step()
            } catch (e: java.io.IOException) {
                notes += "$name: bağlanılamadı"
                continue
            } catch (e: Exception) {
                allNetwork = false
                notes += "$name: ${e.message ?: "okunamadı"}"
                continue
            }
            allNetwork = false
            if (r.complete) return@withContext r.copy(note = (notes + "$name: tamam").joinToString(" · "))
            notes += "$name: " + r.note.ifBlank { if (r.deals.isEmpty()) "ürün yok" else "eksik (${r.got} / ${r.expected})" }
            if (best == null || r.got > best.got) best = r
        }
        (best ?: CatalogResult(Market.TARIM_KREDI, emptyList(), emptyList(), networkError = allNetwork))
            .copy(note = notes.joinToString(" · "))
    }

    // ---------------------------------------------------------------- 1. Resmi site

    private fun official(today: LocalDate): CatalogResult {
        val doc = Http.get(OFFICIAL)
        val text = doc.body().text()
        // Sitenin kendi ürün kartları (fiyatı olan) yoksa liste yayınlanmamıştır
        val cards = doc.select("[class*=product], [class*=urun], [class*=kampanya]").filter { el ->
            el.children().size in 1..12 && PRICE.containsMatchIn(el.text()) && el.select("[class*=product], [class*=urun], [class*=kampanya]").size <= 1
        }
        if (cards.isEmpty()) {
            return empty(if (text.contains("Güncelleniyor", true)) "kampanya listesi yok (\"Kampanyalar Güncelleniyor\")" else "kampanya listesi yok")
        }
        val (start, end) = dateRange(text, today) ?: return empty("kampanya tarihi bulunamadı")
        val label = rangeLabel(start, end)
        val deals = cards.mapNotNull { el ->
            val m = PRICE.findAll(el.text()).lastOrNull() ?: return@mapNotNull null
            val name = el.text().substring(0, m.range.first).trim().ifEmpty { return@mapNotNull null }
            deal(name, m.groupValues[1], start, end, label, OFFICIAL, "tkkoop.com.tr", el.selectFirst("img")?.absUrl("src").orEmpty())
        }.distinctBy { it.key }
        // Sayı kanıtı: sayfadaki fiyatlı kart sayısı
        return CatalogResult(Market.TARIM_KREDI, deals, listOf(GroupCount(label, deals.size, cards.size)))
    }

    // ---------------------------------------------------------------- 2. Aktuelim

    private fun aktuelim(today: LocalDate): CatalogResult = AktuelimSource.read(Market.TARIM_KREDI, "tarim-kredi-kooperatifi-aktuel", today)

    // ---------------------------------------------------------------- 3. Haber sitesi

    private fun news(today: LocalDate): CatalogResult {
        val tag = Jsoup.connect(TGRT).userAgent(DESKTOP_UA).timeout(25_000).maxBodySize(0).get()
        // En yeni "aktüel / broşür / indirim" haberi, tarih aralığı bugünü kapsayan ya da gelecekte olan
        val article = tag.select("a[href]").map { it.absUrl("href") }.distinct()
            .filter { Regex("tarim-kredi.*(aktuel|brosur|indirim|katalog)", RegexOption.IGNORE_CASE).containsMatchIn(it) }
            .firstNotNullOfOrNull { url ->
                val slug = fold(url.substringAfterLast('/').replace('-', ' '))
                val r = dateRange(slug, today) ?: return@firstNotNullOfOrNull null
                if (r.second.isBefore(today)) null else url to r
            } ?: return empty("bu haftanın haberi yok")
        val (url, range) = article
        val doc: Document = Jsoup.connect(url).userAgent(DESKTOP_UA).timeout(25_000).maxBodySize(0).get()
        val label = rangeLabel(range.first, range.second)
        // Ürün satırı: "Toz deterjan 7,5 kg 289,90 TL" — kısa, tek fiyatlı, cümle değil
        val lines = doc.select("article p, article li, .news-content p, .content p, p, li").map { it.text().trim() }.distinct()
        val deals = lines.mapNotNull { line ->
            if (line.length > 90 || line.count { it == ',' } > 2 && !Regex("\\d,\\d").containsMatchIn(line)) return@mapNotNull null
            val m = Regex("^(.{3,80}?)\\s+(\\d{1,3}(?:\\.\\d{3})*(?:,\\d{1,2})?)\\s*TL\\.?$").find(line) ?: return@mapNotNull null
            val name = m.groupValues[1].trim()
            if (Regex("\\b(fiyat|olarak|indirim|tarih|satış)", RegexOption.IGNORE_CASE).containsMatchIn(name)) return@mapNotNull null
            deal(name, m.groupValues[2], range.first, range.second, label, url, "TGRT Haber · sayı doğrulanamadı")
        }.distinctBy { it.key }
        if (deals.isEmpty()) return empty("haberde ürün satırı yok")
        // Haber sitesi ürün sayısı yayınlamaz: sayı kanıtı yok, bu yüzden kartta "sayı doğrulanamadı" yazar
        return CatalogResult(Market.TARIM_KREDI, deals, listOf(GroupCount(label, deals.size, deals.size)))
    }

    // ---------------------------------------------------------------- 4–5

    private fun cimri(): CatalogResult {
        val res = Jsoup.connect(CIMRI).userAgent(Http.UA).timeout(20_000).ignoreHttpErrors(true).execute()
        // Cimri otomatik okumayı engelliyor (403); koruma aşılmaz
        if (res.statusCode() != 200) return empty("erişim reddedildi (${res.statusCode()})")
        return empty("kampanya listesi yok")
    }

    /** Market Fiyatı yalnızca aranan ürünün raf fiyatını verir; haftalık kampanya listesi ve tarihi yoktur. */
    private fun marketFiyati(): CatalogResult = empty("haftalık kampanya listesi yayınlamıyor (yalnızca raf fiyatı)")

    // ---------------------------------------------------------------- yardımcılar

    private val PRICE = Regex("(\\d{1,3}(?:\\.\\d{3})*(?:,\\d{1,2})?)\\s*(?:TL|₺)")

    private fun empty(why: String) = CatalogResult(Market.TARIM_KREDI, emptyList(), emptyList(), note = why)

    private fun money(raw: String): String? {
        val v = raw.replace(".", "").replace(',', '.').toDoubleOrNull() ?: return null
        return String.format(java.util.Locale("tr", "TR"), "%,.2f ₺", v)
    }

    /** "24 Kasım - 30 Kasım" / "24-30 Kasım" / "28 Kasım 4 Aralık" -> tarihler */
    fun dateRange(text: String, today: LocalDate): Pair<LocalDate, LocalDate>? {
        val f = fold(text)
        val mon = MONTHS.joinToString("|")
        val m = Regex("(\\d{1,2})\\s*(?:($mon)\\s*)?(?:-|–|ile|ve|\\s)\\s*(\\d{1,2})\\s+($mon)").find(f) ?: return null
        val m2 = MONTHS.indexOf(m.groupValues[4]) + 1
        val m1 = if (m.groupValues[2].isEmpty()) m2 else MONTHS.indexOf(m.groupValues[2]) + 1
        val year = Regex("(20\\d\\d)").find(f)?.value?.toIntOrNull() ?: today.year
        val d1 = m.groupValues[1].toInt()
        val d2 = m.groupValues[3].toInt()
        return runCatching {
            val e = LocalDate.of(year, m2, d2)
            val s = LocalDate.of(if (m1 > m2) year - 1 else year, m1, d1)
            if (s.isAfter(e)) null else s to e
        }.getOrNull()
    }

    private val AY = listOf("Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık")

    fun rangeLabel(s: LocalDate, e: LocalDate): String =
        if (s.month == e.month) "${s.dayOfMonth}-${e.dayOfMonth} ${AY[e.monthValue - 1]}"
        else "${s.dayOfMonth} ${AY[s.monthValue - 1]} - ${e.dayOfMonth} ${AY[e.monthValue - 1]}"

    /** Ad olduğu gibi kalır (yalnızca TAMAMI büyük harfse düzeltilir); "TK" kısaltması silinmez, büyük kalır. */
    fun tkTitle(name: String): String {
        val t = name.replace(Regex("\\s+"), " ").trim().toTitle()
        return t.split(" ").joinToString(" ") { w -> if (fold(w) == "tk") "TK" else w }
    }

    internal fun deal(
        rawName: String, rawPrice: String?, start: LocalDate, end: LocalDate, label: String,
        link: String, source: String, image: String = "", rawOld: String? = null, market: Market = Market.TARIM_KREDI
    ): Deal? {
        val price = rawPrice?.let(::money).orEmpty()
        val name = tkTitle(rawName)
        val size = Regex("(\\d+\\s*[xX×]\\s*)?\\d+(?:[.,]\\d+)?\\s*(?:Kg|G|Gr|Ml|L|Lt|Cl|kg|g|gr|ml|l|lt|cl|KG|ML|LT|GR)\\b|\\d+\\s*'?\\s*(?:lı|li|lu|lü|Lı|Li|Lu|Lü)\\b")
            .findAll(name).lastOrNull()?.value.orEmpty()
        val title = if (size.isNotEmpty() && name.endsWith(size)) name.dropLast(size.length).trim().ifEmpty { name } else name
        val old = rawOld?.let(::money).orEmpty()
        return Deal(
            market, title, "", size, price = price, image = image, link = link, dateLabel = label,
            start = start, end = end, oldPrice = old, source = source
        ).let { d ->
            val o = d.oldPrice.replace("₺", "").replace(".", "").replace(",", ".").trim().toDoubleOrNull()
            val n = d.priceValue
            if (o != null && n != null && o > n) d.copy(discount = "%" + Math.round((o - n) / o * 100)) else d
        }
    }
}
