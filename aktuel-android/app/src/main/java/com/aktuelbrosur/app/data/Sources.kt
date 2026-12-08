package com.aktuelbrosur.app.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withContext
import org.jsoup.Jsoup
import org.jsoup.nodes.Document
import org.jsoup.nodes.Element
import java.time.LocalDate

/** Market sitelerinden telefonun kendisi okur (sunucu yok). */
object Http {
    const val UA = "Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 " +
        "(KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36"

    fun get(url: String): Document = Jsoup.connect(url)
        .userAgent(UA)
        .header("Accept-Language", "tr-TR,tr;q=0.9")
        .timeout(25_000)
        .maxBodySize(0)
        .get()

    /** JSON adresi okur (metin olarak). */
    fun json(url: String): String = Jsoup.connect(url)
        .userAgent(UA)
        .header("Accept-Language", "tr-TR,tr;q=0.9")
        .header("Accept", "application/json")
        .ignoreContentType(true)
        .timeout(25_000)
        .maxBodySize(0)
        .execute()
        .body()
}

/** Bir katalog grubunun (ör. "11 Aralık Cuma") okunan / beklenen ürün sayısı. */
data class GroupCount(val label: String, val got: Int, val expected: Int) {
    /** Beklenen sayı bilinmiyorsa (sayfa hiç okunamadıysa) -1 */
    val complete: Boolean get() = expected >= 0 && got == expected
}

/** Bir marketin bir kez çekilmiş kataloğu ve sayım kanıtı. */
data class CatalogResult(
    val market: Market,
    val deals: List<Deal>,
    val groups: List<GroupCount>,
    /** İnternet / bağlantı hatası yüzünden hiç okunamadı */
    val networkError: Boolean = false,
    /** Kaynak zinciri açıklaması (ör. "Resmi site: liste yok · Aktuelim: tamam") */
    val note: String = ""
) {
    val got: Int get() = groups.sumOf { it.got }
    val expected: Int get() = groups.sumOf { maxOf(it.expected, it.got) }
    val complete: Boolean get() = !networkError && got > 0 && groups.all { it.complete }
}

/** Yeniden deneme sırasında ekrana bilgi vermek için: (market, okunan, beklenen, deneme no) */
typealias CatalogProgress = (Market, Int, Int, Int) -> Unit

/**
 * Kataloğu TAM gelene kadar çeker: ilk deneme + en fazla 3 tekrar.
 * Sayı tutmazsa her tekrarda [progress] çağrılır. Hiçbir deneme tam değilse
 * en çok ürün okunan sonuç döner (complete = false).
 */
suspend fun fetchComplete(
    market: Market,
    progress: CatalogProgress,
    once: suspend () -> CatalogResult
): CatalogResult {
    var best: CatalogResult? = null
    for (attempt in 0..3) {
        val r = runCatching { once() }.getOrElse { e ->
            CatalogResult(market, emptyList(), emptyList(), networkError = e is java.io.IOException, note = e.message.orEmpty())
        }
        if (r.complete) return r
        if (best == null || r.got > best.got) best = r
        if (attempt < 3) {
            progress(market, r.got, r.expected, attempt + 1)
            delay(1500L * (attempt + 1))
        }
    }
    return best!!
}

/**
 * BİM aktüel ürünleri: https://www.bim.com.tr/Categories/100/aktuel-urunler.aspx
 * Her aktüel günü bir sekmedir (Bim_AktuelTarihKey=…). Bir sekmenin TÜM ürünleri
 * (sayfada "daha fazla" ile gizlenenler dahil) HTML'de durur. Beklenen sayı =
 * sayfadaki ürün kartı sayısı; okunan = karttan çıkarılan ürün sayısı. Sayfa
 * okunamazsa o gün eksik sayılır (sessizce atlanmaz).
 */
object BimSource {
    private const val BASE = "https://www.bim.com.tr/Categories/100/aktuel-urunler.aspx"

    suspend fun fetch(progress: CatalogProgress): CatalogResult = fetchComplete(Market.BIM, progress) { fetchOnce() }

    private suspend fun fetchOnce(today: LocalDate = DateLabels.today()): CatalogResult = withContext(Dispatchers.IO) {
        val first = Http.get(BASE) // bağlantı hatası burada fırlar -> networkError
        val tabs = linkedMapOf<String, String>()
        for (a in first.select("a[href*=Bim_AktuelTarihKey]")) {
            val href = a.attr("href")
            if (href.contains("top=1")) continue
            val key = Regex("Bim_AktuelTarihKey=(\\d+)").find(href)?.groupValues?.get(1) ?: continue
            val text = a.text().trim()
            if (text.isNotEmpty() && key !in tabs) tabs[key] = text
        }
        // Güncel ve yaklaşan aktüeller (geçmiş haftalar katalog değil)
        val wanted = tabs.filter { (_, label) ->
            val (s, e) = DateLabels.parse(label, today)
            when {
                e != null -> !e.isBefore(today)
                s != null -> !s.isBefore(today.minusDays(7))
                else -> true
            }
        }
        val gate = Semaphore(4)
        val parts = wanted.map { (key, label) ->
            async {
                gate.withPermit {
                    runCatching { parsePage(Http.get("$BASE?Bim_AktuelTarihKey=$key"), label, today) }
                        .getOrElse { Triple(emptyList<Deal>(), 0, -1) to label }
                }
            }
        }.awaitAll()
        CatalogResult(
            Market.BIM,
            parts.flatMap { it.first.first },
            parts.map { (t, label) -> GroupCount(label, t.second, t.third) }
        )
    }

    /** -> (ürünler + afişler, okunan ürün sayısı, beklenen ürün sayısı) ve etiket */
    private fun parsePage(doc: Document, label: String, today: LocalDate): Pair<Triple<List<Deal>, Int, Int>, String> {
        val (start, end) = DateLabels.parse(label, today)
        val out = mutableListOf<Deal>()
        val posters = HashSet<String>()
        var expected = 0
        var got = 0
        for (p in doc.select("div.product")) {
            if (p.hasClass("justImage")) {
                val img = p.selectFirst("img") ?: continue
                val src = img.absUrl("src").ifEmpty { img.absUrl("data-src") }
                if (src.isNotEmpty() && posters.add(src)) {
                    out += Deal(Market.BIM, "Afiş", image = src, dateLabel = label, start = start, end = end, posterOnly = true)
                }
                continue
            }
            // Her ürün kartı sayılır: başlığı olmayan kart da beklenen sayıya girer
            expected++
            val title = p.selectFirst(".title")?.text()?.trim().orEmpty()
            if (title.isEmpty()) continue
            val brand = p.selectFirst(".subTitle")?.text()?.trim().orEmpty()
            val size = p.selectFirst(".gramajadet")?.text()?.trim()?.trimStart('•', ' ').orEmpty()
            val priceBox = p.selectFirst(".gButton") ?: p
            val whole = priceBox.selectFirst(".quantify")?.text()?.trim()?.trimEnd(',')?.trim().orEmpty()
            val kurus = priceBox.selectFirst(".kusurArea .number")?.text()?.trim().orEmpty()
            val price = when {
                whole.isEmpty() -> ""
                whole.contains(',') -> "$whole ₺"
                else -> "$whole,${kurus.ifEmpty { "00" }} ₺"
            }
            val oldPrice = p.selectFirst(".strikethrough .quantify")?.text()?.trim()?.let { "$it ₺" }.orEmpty()
            val discount = p.selectFirst(".DiscountButton")?.text()?.replace(" ", "")?.trim().orEmpty()
            val img = p.selectFirst(".imageArea img") ?: p.selectFirst("img")
            val image = img?.let { i ->
                i.absUrl("src").ifEmpty { i.absUrl("xsrc") }.ifEmpty { i.absUrl("data-src") }
            }.orEmpty()
            val link = p.selectFirst(".imageArea a[href]")?.absUrl("href").orEmpty()
            got++
            out += Deal(
                Market.BIM, title.toTitle(), brand.toTitle(), size, price, image, link, label, start, end,
                oldPrice = oldPrice, discount = discount
            )
        }
        return Triple(out.toList(), got, expected) to label
    }
}

/**
 * ŞOK "Haftanın Fırsatları": https://www.sokmarket.com.tr/haftanin-firsatlari-market-sgrp-146401
 * Sayfa başına 20 ürün. Beklenen sayı sayfanın kendi bildirdiği "totalElements".
 * Sayfalar ?page=2,3… diye, ÜRÜNSÜZ SAYFA GELENE KADAR dolaşılır.
 */
object SokSource {
    private const val URL = "https://www.sokmarket.com.tr/haftanin-firsatlari-market-sgrp-146401"
    const val LABEL = "Haftanın Fırsatları"

    suspend fun fetch(progress: CatalogProgress): CatalogResult = fetchComplete(Market.SOK, progress) { fetchOnce() }

    private suspend fun fetchOnce(): CatalogResult = withContext(Dispatchers.IO) {
        val first = Http.get(URL)
        val html = first.html()
        val total = Regex("totalElements\\\\?\"\\s*:\\s*(\\d+)").find(html)?.groupValues?.get(1)?.toIntOrNull()
        val pages = Regex("totalPages\\\\?\"\\s*:\\s*(\\d+)").find(html)?.groupValues?.get(1)?.toIntOrNull()?.coerceIn(1, 60) ?: 1
        val firstDeals = parse(first)
        var failed = false

        // Bilinen sayfalar paralel
        val gate = Semaphore(4)
        val known = (2..pages).map { p ->
            async {
                gate.withPermit {
                    runCatching { parse(Http.get("$URL?page=$p")) }.getOrElse { failed = true; emptyList() }
                }
            }
        }.awaitAll()
        val all = (firstDeals + known.flatten()).toMutableList()

        // Durma koşulu: ürünsüz sayfa. Bildirilen sayfa sayısından sonra da ürün varsa devam et.
        var p = pages + 1
        while (p <= 60) {
            val more = runCatching { parse(Http.get("$URL?page=$p")) }.getOrElse { failed = true; emptyList() }
            if (more.isEmpty()) break
            all += more
            p++
        }
        val expected = when {
            total != null -> total
            !failed -> all.size // toplam yazmıyorsa: hatasız, ürünsüz sayfaya kadar okunan
            else -> -1
        }
        CatalogResult(Market.SOK, all, listOf(GroupCount(LABEL, all.size, expected)))
    }

    /** Sayfanın içindeki ürün verisinden: ürün no -> sitenin kategori yolu (ör. Market > İçecek > Kola) */
    private fun siteCategories(doc: Document): Map<String, List<String>> {
        val html = doc.html()
        val out = HashMap<String, List<String>>()
        val re = Regex("breadCrumbs\\\\?\"\\s*:\\s*\\[(.*?)\\]\\s*,.*?\\\\?\"product\\\\?\"\\s*:\\s*\\{\\s*\\\\?\"id\\\\?\"\\s*:\\s*\\\\?\"(\\d+)")
        for (m in re.findAll(html)) {
            val labels = Regex("label\\\\?\"\\s*:\\s*\\\\?\"(.*?)\\\\?\"").findAll(m.groupValues[1]).map { it.groupValues[1] }.toList()
            out.putIfAbsent(m.groupValues[2], labels)
        }
        return out
    }

    /** Ürün no -> marka adı */
    private fun siteBrands(doc: Document): Map<String, String> {
        val out = HashMap<String, String>()
        val re = Regex("\\\\?\"product\\\\?\"\\s*:\\s*\\{\\s*\\\\?\"id\\\\?\"\\s*:\\s*\\\\?\"(\\d+)\\\\?\"(.*?)\\\\?\"brand\\\\?\"\\s*:\\s*\\{[^}]*?\\\\?\"name\\\\?\"\\s*:\\s*\\\\?\"(.*?)\\\\?\"")
        for (m in re.findAll(doc.html())) {
            // Başka bir ürüne taşmasın
            if (Regex("product\\\\?\"\\s*:\\s*\\{").containsMatchIn(m.groupValues[2])) continue
            out.putIfAbsent(m.groupValues[1], m.groupValues[3])
        }
        return out
    }

    private fun parse(doc: Document): List<Deal> {
        val cats = siteCategories(doc)
        val brands = siteBrands(doc)
        val out = mutableListOf<Deal>()
        for (a in doc.select("a[href*=-p-]")) {
            val title = a.selectFirst("h2")?.text()?.trim().orEmpty()
            if (title.isEmpty()) continue
            val normal = a.selectFirst("[data-testid=price]")?.text()?.trim().orEmpty()
            val discounted = a.selectFirst("[data-testid=discountedPrice]")?.text()?.trim().orEmpty()
            val price = fixPrice(discounted.ifEmpty { normal })
            val old = if (discounted.isNotEmpty() && normal.isNotEmpty() && normal != discounted) fixPrice(normal) else ""
            val image = a.selectFirst("img")?.absUrl("src").orEmpty()
                .replace(Regex("width=\\d+,height=\\d+"), "width=400,height=400")
            val pid = Regex("-p-(\\d+)").find(a.attr("href"))?.groupValues?.get(1)
            // KURAL 1 sırası: ad kelimesi -> sitenin kategorisi -> (benzerler) -> en yakın
            val siteCat = pid?.let { cats[it] }?.let { Categorizer.fromSite(it) }
            val category = Categorizer.byKeyword(title) ?: siteCat ?: Categorizer.nearest(title)
            // ŞOK markasız ürünlere "Diğer" yazıyor; marka yok say
            val brand = pid?.let { brands[it] }?.toTitle().orEmpty().let { if (fold(it).trim() == "diger") "" else it }
            // Ad markayla başlıyorsa markayı addan ayır ("Coca-Cola Zero 330 ml" -> marka + "Zero 330 ml")
            val bw = words(brand)
            val tw = title.split(" ")
            val cut = if (bw.isNotEmpty() && tw.size > bw.size && words(tw.take(bw.size).joinToString(" ")) == bw) bw.size else 0
            val shownTitle = if (cut > 0) tw.drop(cut).joinToString(" ") else title
            // Fiyatı okunamayan ürün de sayılır ve gösterilir (katalogdan ürün düşmesin)
            out += Deal(
                Market.SOK, shownTitle,
                brand = brand,
                price = price,
                oldPrice = old,
                discount = percent(old, price),
                image = image,
                link = a.absUrl("href"),
                dateLabel = LABEL,
                category = category,
                catGuess = Categorizer.byKeyword(title) == null && siteCat == null
            )
        }
        return out
    }

    private fun fixPrice(t: String): String {
        val num = t.replace("₺", "").replace("TL", "").trim()
        return if (num.isEmpty()) "" else "$num ₺"
    }

    private fun percent(old: String, now: String): String {
        fun v(s: String) = s.replace("₺", "").replace(".", "").replace(",", ".").trim().toDoubleOrNull()
        val o = v(old) ?: return ""
        val n = v(now) ?: return ""
        if (o <= n) return ""
        return "%" + Math.round((o - n) / o * 100)
    }
}

/** "TURNA AYÇİÇEK YAĞI" -> "Turna Ayçiçek Yağı" (yalnızca tamamı büyük harfse) */
internal fun String.toTitle(): String {
    val letters = filter { it.isLetter() }
    if (letters.isEmpty() || letters.any { it.isLowerCase() }) return this
    val tr = java.util.Locale("tr", "TR")
    return lowercase(tr).split(" ").joinToString(" ") { w ->
        w.replaceFirstChar { if (it.isLowerCase()) it.titlecase(tr) else it.toString() }
    }
}


/**
 * Migros: sitenin kendi kampanya listeleri (JSON).
 * - Migroskop: "Migroskop Ürünleri ve Fırsatları" listesi (screen 3), son sayfaya kadar.
 * - Seç-Al: "Tüm İndirimli Ürünler" (screen 0) içinde "50 TL Sepette … TL" etiketli ürünler.
 * Liste sayfaları ürünsüz sayfa gelene kadar dolaşılır. Sitenin başlıktaki sayısı, sayfalarda hiç
 * gösterilmeyen (o mağazada satışta olmayan) ürünleri de saydığı için beklenen sayı, sayfaların
 * gösterdiği ürün sayısıdır; bir sayfa bile okunamazsa katalog eksik sayılır.
 */
object MigrosSource {
    private const val BASE = "https://www.migros.com.tr/rest/search/screens/"
    const val MIGROSKOP = "Migroskop"
    const val SECAL = "Seç-Al"
    const val SECAL_NOTE = "50 TL ve üzeri alışverişte geçerli"

    suspend fun fetch(progress: CatalogProgress): CatalogResult = fetchComplete(Market.MIGROS, progress) { fetchOnce() }

    private data class Page(val items: List<org.json.JSONObject>, val pageCount: Int, val hitCount: Int)

    private fun page(screen: String, p: Int): Page {
        val root = org.json.JSONObject(Http.json("$BASE$screen?page=$p"))
        val si = root.getJSONObject("data").getJSONObject("searchInfo")
        val arr = si.optJSONArray("storeProductInfos") ?: org.json.JSONArray()
        return Page((0 until arr.length()).map { arr.getJSONObject(it) }, si.optInt("pageCount"), si.optInt("hitCount"))
    }

    /** Bir listenin bütün sayfaları; null = bir sayfa okunamadı. */
    private suspend fun all(screen: String): List<org.json.JSONObject>? = coroutineScope {
        val first = page(screen, 1)
        val gate = Semaphore(6)
        var failed = false
        val rest = (2..first.pageCount.coerceAtMost(200)).map { p ->
            async(Dispatchers.IO) {
                gate.withPermit { runCatching { page(screen, p).items }.getOrElse { failed = true; emptyList() } }
            }
        }.awaitAll()
        val out = (first.items + rest.flatten()).toMutableList()
        // Durma koşulu: ürünsüz sayfa
        var p = first.pageCount + 1
        while (!failed && p <= 200) {
            val more = runCatching { page(screen, p).items }.getOrElse { failed = true; emptyList() }
            if (more.isEmpty()) break
            out += more
            p++
        }
        if (failed) null else out.distinctBy { it.optLong("id") }
    }

    private suspend fun fetchOnce(): CatalogResult = withContext(Dispatchers.IO) {
        val kop = all("migroskop-urunleri-dt-3")
        val indirim = all("tum-indirimli-urunler-dt-0")
        val kopDeals = kop?.map { toDeal(it, MIGROSKOP, null) }.orEmpty()
        val secal = indirim?.mapNotNull { o -> secAlPrice(o)?.let { toDeal(o, SECAL, it) } }.orEmpty()
        CatalogResult(
            Market.MIGROS,
            kopDeals + secal,
            listOf(
                GroupCount(MIGROSKOP, kopDeals.size, kop?.size ?: -1),
                GroupCount(SECAL, secal.size, indirim?.count { secAlPrice(it) != null } ?: -1)
            )
        )
    }

    /** "50 TL Sepette 179,9 TL" -> "179,90 ₺"; Seç-Al değilse null */
    private fun secAlPrice(o: org.json.JSONObject): String? {
        val tags = o.optJSONArray("crmDiscountTags") ?: return null
        for (i in 0 until tags.length()) {
            val t = tags.optJSONObject(i)?.optString("tag").orEmpty()
            val m = Regex("Sepette\\s+([\\d.,]+)\\s*TL", RegexOption.IGNORE_CASE).find(t) ?: continue
            val v = m.groupValues[1].replace(".", "").replace(',', '.').toDoubleOrNull() ?: continue
            return money(v)
        }
        return null
    }

    private fun money(v: Double) = String.format(java.util.Locale("tr", "TR"), "%,.2f ₺", v)

    private fun toDeal(o: org.json.JSONObject, label: String, secAl: String?): Deal {
        val name = o.optString("name").trim()
        val brand = o.optJSONObject("brand")?.optString("name").orEmpty().trim()
        val noBrand = if (brand.isNotEmpty() && name.startsWith(brand, ignoreCase = true)) name.substring(brand.length).trim() else name
        val size = Regex("(\\d+\\s*[xX]\\s*)?\\d+(?:[.,]\\d+)?\\s*(?:Kg|G|Gr|Ml|L|Lt|Cl|kg|g|gr|ml|l|lt|cl|KG|ML|LT)\\b|\\d+\\s*'?\\s*(?:lı|li|lu|lü|Lı|Li|Lu|Lü)\\b")
            .findAll(name).lastOrNull()?.value.orEmpty()
        // Miktar kartta ayrı satırda yazar; ad sonunda tekrar etmesin
        val title = if (size.isNotEmpty() && noBrand.endsWith(size)) noBrand.dropLast(size.length).trim().ifEmpty { noBrand } else noBrand
        val shown = o.optLong("shownPrice", 0) / 100.0
        val regular = o.optLong("regularPrice", 0) / 100.0
        val image = o.optJSONArray("images")?.optJSONObject(0)?.optJSONObject("urls")?.optString("PRODUCT_DETAIL").orEmpty()
        val link = "https://www.migros.com.tr/" + o.optString("prettyName")
        val crumbs = buildList {
            o.optJSONArray("categoryAscendants")?.let { a -> for (i in a.length() - 1 downTo 0) add(a.optJSONObject(i)?.optString("name").orEmpty()) }
            add(o.optJSONObject("category")?.optString("name").orEmpty())
        }
        // KURAL 1 sırası: ad kelimesi -> sitenin kategorisi -> (benzerler) -> en yakın
        val kw = Categorizer.byKeyword(title, brand)
        val siteCat = Categorizer.fromSite(crumbs)
        val category = kw ?: siteCat ?: Categorizer.nearest(title, size)
        val guess = kw == null && siteCat == null
        return if (secAl != null) {
            Deal(
                Market.MIGROS, title, brand, size, price = secAl, image = image, link = link, dateLabel = label,
                oldPrice = if (shown > 0) money(shown) else "", discount = "", category = category, note = SECAL_NOTE, catGuess = guess
            ).let { d -> d.copy(discount = pct(shown, d.priceValue)) }
        } else {
            Deal(
                Market.MIGROS, title, brand, size, price = money(shown), image = image, link = link, dateLabel = label,
                oldPrice = if (regular > shown + 0.001) money(regular) else "",
                discount = if (regular > shown + 0.001) "%" + o.optInt("discountRate").takeIf { it > 0 }?.toString().orEmpty()
                    .ifEmpty { Math.round((regular - shown) / regular * 100).toString() } else "",
                category = category, catGuess = guess
            )
        }
    }

    private fun pct(old: Double, now: Double?): String {
        if (now == null || old <= now) return ""
        return "%" + Math.round((old - now) / old * 100)
    }
}
