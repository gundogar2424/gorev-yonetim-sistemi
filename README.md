# aktuel-resimler

Aktüel Takip uygulamasının ürün resimleri. Uygulama `index.json`'u indirir, resmi olmayan ürün kartlarına
buradaki resmi koyar (kartta "Resim: broşürden" yazar).

- Resimler broşür sayfasından TEK TEK ürün olarak kesilir (kenarından, arka planı silinerek). Broşür sayfası yayınlanmaz.
- Kaynak: aktuel-urunler.com'un ürün tablosu ve sayfa resimleri. Şimdilik yalnız A101.
- Her sabah çalışan görev `tools/resim.py` ile yeni sayfaları işler; biten kampanyaların resimleri silinir.
