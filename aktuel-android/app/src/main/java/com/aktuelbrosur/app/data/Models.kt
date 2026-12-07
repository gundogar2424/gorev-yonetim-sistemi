package com.aktuelbrosur.app.data

import java.time.LocalDate

/** Uygulamanın bildiği marketler. */
enum class Market(
    val label: String,
    /** Marka rengi (rozet arka planı) */
    val color: Long,
    /** Rozet yazı rengi */
    val onColor: Long,
    /** OpenStreetMap'te mağaza ararken kullanılan ad */
    val osmQuery: String,
    /** Marketin kendi sitesi (paylaşımlarda) */
    val site: String,
    /** Bu marketin ürünleri uygulama tarafından otomatik okunuyor mu */
    val autoRead: Boolean,
    /** Ürün marketi mi (false: yalnızca Yakınımda'da en yakın mağaza) */
    val productMarket: Boolean = true
) {
    BIM("BİM", 0xFFE30613, 0xFFFFFFFF, "BİM", "https://www.bim.com.tr/Categories/100/aktuel-urunler.aspx", autoRead = true),
    SOK("ŞOK", 0xFFFFD100, 0xFF1F2937, "Şok", "https://www.sokmarket.com.tr/haftanin-firsatlari-market-sgrp-146401", autoRead = true),
    MIGROS("Migros", 0xFFF28B00, 0xFFFFFFFF, "Migros", "https://www.migros.com.tr/migroskop-urunleri-dt-3", autoRead = true),
    CARREFOUR("CarrefourSA", 0xFF1E4FA0, 0xFFFFFFFF, "CarrefourSA", "https://www.carrefoursa.com/", autoRead = false),
    ANPA("Anpa Gross", 0xFF0F766E, 0xFFFFFFFF, "Anpa", "", autoRead = false),
    ESSEN("Essen Market", 0xFF7C3AED, 0xFFFFFFFF, "Essen", "", autoRead = false),
    A101("A101", 0xFF00A0DF, 0xFFFFFFFF, "A101", "https://www.a101.com.tr/", autoRead = false, productMarket = false),
    HAKMAR("Hakmar", 0xFFB91C1C, 0xFFFFFFFF, "Hakmar", "", autoRead = false, productMarket = false),
    TARIM_KREDI("Tarım Kredi", 0xFF15803D, 0xFFFFFFFF, "Tarım Kredi", "", autoRead = false, productMarket = false),
}

/** Bir aktüel ürün ya da kampanya kartı. */
data class Deal(
    val market: Market,
    val title: String,
    val brand: String = "",
    val size: String = "",
    /** Gösterim için fiyat metni, ör. "115,00 ₺"; kampanyalarda boş olabilir */
    val price: String = "",
    val image: String = "",
    val link: String = "",
    /** Aktüelin başlığı, ör. "08 Aralık Salı" */
    val dateLabel: String = "",
    val start: LocalDate? = null,
    val end: LocalDate? = null,
    /** Yalnızca afiş görseli (ürün değil) */
    val posterOnly: Boolean = false,
    /** İndirimden önceki fiyat (varsa), ör. "179,00 ₺" */
    val oldPrice: String = "",
    /** İndirim oranı (varsa), ör. "%7" */
    val discount: String = "",
    /** Tek kategori: sitede varsa sitenin kategorisi, yoksa ürün adından */
    val category: Category = Categorizer.fromName(title, brand, size),
    /** Kampanya şartı, ör. "50 TL ve üzeri alışverişte" (Migros Seç-Al) */
    val note: String = ""
) {
    /** Ürünün kalıcı kimliği (listede tutmak için) */
    val key: String get() = "${market.name}|$dateLabel|$brand|$title|$size"

    /** Fiyatın sayı karşılığı (sıralama için); yoksa null */
    val priceValue: Double?
        get() = price.replace("₺", "").replace(".", "").replace(",", ".").trim().toDoubleOrNull()
}

/** Ekranda bir başlık altında toplanan aktüel (ör. "BİM · 08 Aralık Salı"). */
data class DealGroup(
    val market: Market,
    val label: String,
    val start: LocalDate?,
    val end: LocalDate?,
    val deals: List<Deal>
) {
    val key: String get() = "${market.name}|$label"
    val products: List<Deal> get() = deals.filter { !it.posterOnly }
    val posters: List<Deal> get() = deals.filter { it.posterOnly }
}

/** Haritadaki bir mağaza. */
data class Store(
    val market: Market,
    val name: String,
    val address: String,
    val lat: Double,
    val lon: Double,
    /** Kullanıcıya uzaklık (metre) */
    val distance: Double
)
