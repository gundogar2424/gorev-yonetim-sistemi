# 🛒 Aktüel Takip

Bu klasör depodaki diğer uygulamalardan **tamamen ayrı** bir Android uygulamasıdır. Marketlerin haftalık indirimli ürünlerini **uygulamanın kendi listesine** çeker. Kullanıcı istediği ürünleri seçer, o gün geldiğinde uygulama hatırlatır.

## Hangi marketler?

| Market | Kaynak | Durum |
|---|---|---|
| **BİM** | `bim.com.tr/Categories/100/aktuel-urunler.aspx` | ✅ Aktüel günleri (gelecek günler dahil) ürün, gramaj, fiyat, eski fiyat ve indirim % ile gelir |
| **ŞOK** | `sokmarket.com.tr/haftanin-firsatlari-market-sgrp-146401` | ✅ Haftanın Fırsatları: yaklaşık 300+ ürün, fiyat ve indirimli fiyatla gelir. Tarih yoktur, "şu an geçerli" kabul edilir |
| **A101** | — | ❌ Site otomatik okumayı engelliyor |
| **CarrefourSA** | — | ❌ Site otomatik okumayı engelliyor (yalnızca en yakın mağaza gösterilir) |

## Sekmeler

| Sekme | Açıklama |
|---|---|
| 📅 **Bu Hafta** | "Güncelle" ile BİM ve ŞOK ürünleri çekilir. Ürünler gün gün listelenir ("Yarın · Salı"). Her ürünün altında "Listeme ekle" tuşu vardır. |
| ✅ **Listem** | Seçilen ürünler gün ve markete göre dizilir. Aldıkların işaretlenir, toplam tutar ve paylaşma vardır. O gün için **tek bildirim** gelir: "Bugün BİM'de alacakların (3): …". Bildirim bir gün önce 20:00 ve/veya o gün 08:30'da gelir. |
| 🔍 **Ara** | Tüm ürünlerde arama yapar ("yağ", "deterjan"…). |
| 📍 **Yakınımda** | En yakın BİM, A101, ŞOK ve CarrefourSA şubelerini gösterir (OpenStreetMap). Yol tarifi Google Haritalar'da açılır. |

## Nasıl çalışır?

Sunucu yoktur. "Güncelle"ye basınca **telefonun kendisi** BİM ve ŞOK sayfalarını okur. Okuyucu kodu `app/src/main/java/com/aktuelbrosur/app/data/Sources.kt` dosyasındadır.

> Marketler sitelerini değiştirirse okuma bozulabilir. Uygulama bu durumda uyarı gösterir ve son veriyi saklar.

## Kurulum

GitHub → Releases → `aktuel-latest` → `aktuel-brosur.apk`
