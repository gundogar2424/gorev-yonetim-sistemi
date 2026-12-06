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
    /** Uygulama içinde açılabilen broşür/kampanya sayfaları (başlık -> adres) */
    val links: List<Pair<String, String>>,
    /** Bu marketin aktüelleri uygulama tarafından otomatik okunabiliyor mu */
    val autoRead: Boolean,
    /** Kullanıcıya gösterilecek kısa not: aktüel hangi gün çıkar */
    val schedule: String
) {
    BIM(
        "BİM", 0xFFE30613, 0xFFFFFFFF, "BİM",
        listOf(
            "BİM Aktüel Ürünler (resmi site)" to "https://www.bim.com.tr/Categories/100/aktuel-urunler.aspx",
            "BİM broşürleri (Akakçe)" to "https://www.akakce.com/brosurler/bim"
        ),
        autoRead = true,
        schedule = "Salı ve Cuma aktüel, Çarşamba/Pazar ek ürünler"
    ),
    A101(
        "A101", 0xFF00A0DF, 0xFFFFFFFF, "A101",
        listOf(
            "A101 resmi site (Aldın Aldın aktüel)" to "https://www.a101.com.tr/",
            "A101 broşürleri (Akakçe)" to "https://www.akakce.com/brosurler/a101"
        ),
        autoRead = false,
        schedule = "Perşembe \"Aldın Aldın\" aktüel, hafta sonu indirimleri"
    ),
    SOK(
        "ŞOK", 0xFFFFD100, 0xFF1F2937, "Şok",
        listOf(
            "ŞOK kampanyaları (resmi site)" to "https://www.sokmarket.com.tr/kampanyalar"
        ),
        autoRead = true,
        schedule = "Çarşamba aktüel, hafta sonu fırsatları"
    ),
    MIGROS(
        "Migros", 0xFFFF7F00, 0xFFFFFFFF, "Migros",
        listOf(
            "Migros broşürleri (resmi site)" to "https://www.migros.com.tr/brosurler",
            "Migros kampanyaları (resmi site)" to "https://www.migros.com.tr/kampanyalar"
        ),
        autoRead = false,
        schedule = "Perşembe yeni broşür (Money kart indirimleri)"
    ),
    CARREFOUR(
        "CarrefourSA", 0xFF1E4FA0, 0xFFFFFFFF, "CarrefourSA",
        listOf(
            "CarrefourSA broşürleri (Akakçe)" to "https://www.akakce.com/brosurler/carrefoursa",
            "CarrefourSA broşürleri (Cimri)" to "https://www.cimri.com/brosur/carrefoursa",
            "CarrefourSA resmi site" to "https://www.carrefoursa.com/"
        ),
        autoRead = false,
        schedule = "Haftalık broşür"
    )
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
    val discount: String = ""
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
