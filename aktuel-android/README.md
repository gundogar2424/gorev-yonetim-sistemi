# 🛒 Aktüel Broşür

Bu klasör depodaki diğer uygulamalardan **tamamen ayrı** bir Android uygulamasıdır. Uygulama BİM, A101, ŞOK, Migros ve CarrefourSA'nın aktüel ürünlerini ve broşürlerini tek yerde gösterir.

## Ne yapar?

| Sekme | Açıklama |
|---|---|
| 📅 **Bu Hafta** | "Güncelle" tuşuyla BİM'in aktüel günlerini çeker. Henüz başlamamış olanlar da dahildir ("Yarın", "3 gün sonra"). Her ürünün resmi, markası, gramajı ve fiyatı gösterilir. İndirimli ürünlerde eski fiyat ve indirim yüzdesi de görünür. ŞOK'un güncel kampanyaları da bu sekmededir. |
| 🔍 **Ara** | Bu haftaki tüm aktüellerde ürün arar ("yağ", "süpürge"…). |
| 📍 **Yakınımda** | Konuma göre her marketin en yakın şubesini ve uzaklığını gösterir. Dokununca Google Haritalar yol tarifi açılır. Konumlar OpenStreetMap'ten alınır. |
| ✅ **Listem** | Kataloglardaki ürünlerin altındaki "Listeme ekle" ile seçilir. Liste gün ve markete göre dizilir, aldıkların işaretlenir. O gün için **tek bildirimle** hatırlatılır: "Bugün BİM'de alacakların (3): …". Bildirim bir gün önce 20:00 ve/veya o gün 08:30'da gelir. |
| 📋 **Ürünleri listele** | A101, Migros veya CarrefourSA sitesi uygulama içinde açılır. Aktüel sayfasında bu tuşa basınca sayfada görünen ürünler ve fiyatları okunup listelenir; bu ürünler de Listem'e eklenebilir. Okuyucu `app/src/main/assets/extract.js` dosyasındadır. |
| 🔔 **Hatırlatma** | Aktüel gününe ya da tek bir ürüne zil ile hatırlatma kurulur: "bir gün önce 20:00" veya "o gün 08:30". Telefon yeniden başlasa da silinmez. |
| 📤 **Paylaş** | Aktüel listesi ya da tek ürün WhatsApp vb. ile paylaşılır. Bağlantı marketin kendi sitesine gider. |
| 📖 **Broşürler** | A101, Migros ve CarrefourSA broşürlerini uygulama içinde açar. Kaynaklar marketlerin kendi siteleri, Akakçe ve Cimri'dir. |

## Nasıl çalışır?

Sunucu yoktur. "Güncelle"ye basınca **telefonun kendisi** market sitelerini okur:
- BİM: `bim.com.tr/Categories/100/aktuel-urunler.aspx` (her aktüel günü bir sekme)
- ŞOK: `sokmarket.com.tr/kampanyalar`

A101 ve CarrefourSA siteleri otomatik okumaya karşı korumalı olduğu için bu marketlerin broşürleri sayfa olarak açılır.

> Marketler sitelerini değiştirirse o marketin otomatik okuması bozulabilir. Uygulama bu durumda uyarı gösterir ve eski veriyi saklar. Okuyucu kodu `app/src/main/java/com/aktuelbrosur/app/data/Sources.kt` dosyasındadır.

## Kurulum

GitHub → Releases → **Aktüel Broşür APK** (`aktuel-latest`) → `aktuel-brosur.apk` dosyasını indirip kurun.
