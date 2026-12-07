package com.aktuelbrosur.app.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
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
}

/**
 * BİM aktüel ürünleri: https://www.bim.com.tr/Categories/100/aktuel-urunler.aspx
 * Sayfada her aktüel günü bir sekme (Bim_AktuelTarihKey=…) olarak durur; her
 * sekmede ürünün markası, adı, gramajı, fiyatı ve resmi vardır. Henüz
 * başlamamış (gelecek) aktüeller de bu sekmelerde yayınlanır.
 */
object BimSource {
    private const val BASE = "https://www.bim.com.tr/Categories/100/aktuel-urunler.aspx"

    suspend fun fetch(today: LocalDate = DateLabels.today()): List<Deal> = withContext(Dispatchers.IO) {
        val first = Http.get(BASE)
        // Sekmeleri topla: anahtar -> başlık
        val tabs = linkedMapOf<String, String>()
        for (a in first.select("a[href*=Bim_AktuelTarihKey]")) {
            val href = a.attr("href")
            if (href.contains("top=1")) continue
            val key = Regex("Bim_AktuelTarihKey=(\\d+)").find(href)?.groupValues?.get(1) ?: continue
            val text = a.text().trim()
            if (text.isNotEmpty() && key !in tabs) tabs[key] = text
        }
        // Yalnızca güncel / yakın zamanlı aktüeller (eski haftalar gereksiz)
        val wanted = tabs.filter { (_, label) ->
            val (s, e) = DateLabels.parse(label, today)
            when {
                e != null -> !e.isBefore(today)
                s != null -> !s.isBefore(today.minusDays(7))
                else -> true
            }
        }
        val gate = Semaphore(4)
        wanted.map { (key, label) ->
            async {
                gate.withPermit {
                    runCatching { parsePage(Http.get("$BASE?Bim_AktuelTarihKey=$key"), label, today) }
                        .getOrDefault(emptyList())
                }
            }
        }.awaitAll().flatten()
    }

    private fun parsePage(doc: Document, label: String, today: LocalDate): List<Deal> {
        val (start, end) = DateLabels.parse(label, today)
        val out = mutableListOf<Deal>()
        val seen = HashSet<String>()
        for (p in doc.select("div.product")) {
            if (p.hasClass("justImage")) {
                // Afiş görseli (ürün değil)
                val img = p.selectFirst("img") ?: continue
                val src = img.absUrl("src").ifEmpty { img.absUrl("data-src") }
                if (src.isNotEmpty() && seen.add(src)) {
                    out += Deal(BIM_MARKET, "Afiş", image = src, dateLabel = label, start = start, end = end, posterOnly = true)
                }
                continue
            }
            val title = p.selectFirst(".title")?.text()?.trim().orEmpty()
            if (title.isEmpty()) continue
            val brand = p.selectFirst(".subTitle")?.text()?.trim().orEmpty()
            val size = p.selectFirst(".gramajadet")?.text()?.trim()?.trimStart('•', ' ').orEmpty()
            // Güncel fiyat "gButton" içinde: "165," + "00"
            val priceBox = p.selectFirst(".gButton") ?: p
            val whole = priceBox.selectFirst(".quantify")?.text()?.trim()?.trimEnd(',')?.trim().orEmpty()
            val kurus = priceBox.selectFirst(".kusurArea .number")?.text()?.trim().orEmpty()
            val price = when {
                whole.isEmpty() -> ""
                whole.contains(',') -> "$whole ₺"
                else -> "$whole,${kurus.ifEmpty { "00" }} ₺"
            }
            // İndirimli ürünlerde üstü çizili eski fiyat ve indirim yüzdesi
            val oldPrice = p.selectFirst(".strikethrough .quantify")?.text()?.trim()?.let { "$it ₺" }.orEmpty()
            val discount = p.selectFirst(".DiscountButton")?.text()?.replace(" ", "")?.trim().orEmpty()
            val img = p.selectFirst(".imageArea img") ?: p.selectFirst("img")
            val image = img?.let { it.absUrl("src").ifEmpty { it.absUrl("data-src") } }.orEmpty()
            val link = p.selectFirst(".imageArea a[href]")?.absUrl("href").orEmpty()
            val id = "$brand|$title|$size"
            if (!seen.add(id)) continue
            out += Deal(
                BIM_MARKET, title.toTitle(), brand.toTitle(), size, price, image, link, label, start, end,
                oldPrice = oldPrice, discount = discount
            )
        }
        return out
    }

    private val BIM_MARKET = Market.BIM
}

/**
 * ŞOK "Haftanın Fırsatları": https://www.sokmarket.com.tr/haftanin-firsatlari-market-sgrp-146401
 * Her sayfada 20 ürün (ad, resim, fiyat, varsa indirimli fiyat); toplam sayfa sayısı
 * sayfanın içindeki "totalPages" bilgisinden okunur.
 */
object SokSource {
    private const val URL = "https://www.sokmarket.com.tr/haftanin-firsatlari-market-sgrp-146401"
    const val LABEL = "Haftanın Fırsatları"

    suspend fun fetch(): List<Deal> = withContext(Dispatchers.IO) {
        val first = Http.get(URL)
        val pages = Regex("totalPages\\\\?\"\\s*:\\s*(\\d+)").find(first.html())?.groupValues?.get(1)?.toIntOrNull()
            ?.coerceIn(1, 40) ?: 1
        val gate = Semaphore(4)
        val rest = (2..pages).map { p ->
            async {
                gate.withPermit {
                    runCatching { parse(Http.get("$URL?page=$p")) }.getOrDefault(emptyList())
                }
            }
        }
        val all = parse(first) + rest.awaitAll().flatten()
        all.distinctBy { it.link.ifEmpty { it.title } }
    }

    private fun parse(doc: Document): List<Deal> {
        val out = mutableListOf<Deal>()
        for (a in doc.select("a[href*=-p-]")) {
            val title = a.selectFirst("h2")?.text()?.trim().orEmpty()
            if (title.isEmpty()) continue
            val normal = a.selectFirst("[data-testid=price]")?.text()?.trim().orEmpty()
            val discounted = a.selectFirst("[data-testid=discountedPrice]")?.text()?.trim().orEmpty()
            val price = fixPrice(discounted.ifEmpty { normal })
            if (price.isEmpty()) continue
            val old = if (discounted.isNotEmpty() && normal.isNotEmpty() && normal != discounted) fixPrice(normal) else ""
            val image = a.selectFirst("img")?.absUrl("src").orEmpty()
                .replace(Regex("width=\\d+,height=\\d+"), "width=400,height=400")
            out += Deal(
                Market.SOK, title,
                price = price,
                oldPrice = old,
                discount = percent(old, price),
                image = image,
                link = a.absUrl("href"),
                dateLabel = LABEL
            )
        }
        return out
    }

    /** "95,00₺" -> "95,00 ₺" */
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
