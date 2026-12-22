// Lezzet Defteri veri tipleri.
import type { TmSurum } from './lib/tm7'
import type { PpSurum } from './lib/pisirici'
// Diger programlarla (CRM, Diyet Kocu, Termomiks...) HICBIR tip/tablo paylasmaz.

// Tarifin geldigi yer. Listede kucuk rozet olarak gosterilir.
export type LzPlatform = 'instagram' | 'tiktok' | 'youtube' | 'pinterest' | 'facebook' | 'web' | 'manual'

export interface LzRecipe {
  id?: number
  etkilesim?: LzEtkilesim // paylasimin begeni / yorum / izlenme sayilari ve 1-10 puan
  title: string
  photo: string // data URI (cihazda saklanir). Bos olabilir.
  sourceUrl: string // Tarifin alindigi paylasim/sayfa adresi. Bos olabilir.
  platform: LzPlatform
  author: string // Paylasan hesap / site adi (bos olabilir)
  servings: number // Kac kisilik (0 = belirtilmemis)
  minutes: number // Toplam sure, dakika (0 = belirtilmemis)
  ingredients: string[] // "2 su bardağı un" gibi serbest satirlar
  steps: string[]
  notes: string
  tags: string[] // Akşam Yemeği, Tatlı, Pratik...
  tableIds: number[] // Hangi sofralara ait (Kocam, Çocuklar...)
  tm?: TmSurum // Thermomix TM7 uyarlamasi (varsa)
  pp?: PpSurum // Pilav pisirici (Instant Pot MRRC2001WE) uyarlamasi (varsa)
  besin?: LzBesin // 1 porsiyonun tahmini besin degeri (yapay zeka, onbellek)
  kontrol?: string // Siradan otomatik eklendiyse: kullaniciya gosterilecek "kontrol et" notu
  favorite: 0 | 1 // Dexie boolean indeksleyemez
  cookCount: number
  lastCookedAt: number
  // Pisirme gunlugu: her pisirmede tarih, kacinci kez ve istege bagli kayit (yalnizca bu ozellikten sonraki pisirmeler; eskiler icin uydurulmaz)
  pisirmeler?: PisirmeKaydi[]
  normalDegisti?: number // Pisirme Gunlugu'nden tarife uygulanan son degisiklik (TM7/Pilav uyarlamasi bundan eskiyse uyari)
  createdAt: number
  updatedAt: number
}

// "Sofra": tarifleri kisilere / ortamlara gore toplayan grup
// (orn. "Kocam", "Canım Kızım", "Misafir sofrası").
export interface LzTable {
  id?: number
  name: string
  emoji: string
  notes?: string // Sevmedikleri, alerjileri, beslenme bicimi (yapay zeka dikkate alir)
  createdAt: number
}

export type LzMeal = 'kahvalti' | 'ogle' | 'aksam'

// Haftalik plan satiri: bir gune bir ogun icin bir tarif.
export interface LzPlan {
  id?: number
  date: string // YYYY-MM-DD (yerel)
  meal: LzMeal
  recipeId: number
  createdAt: number
}

export interface LzShopItem {
  id?: number
  text: string
  done: 0 | 1
  recipeId: number // 0 = elle eklendi
  recipeTitle: string
  createdAt: number
}

// Linkten / metinden cikarilan, henuz kaydedilmemis tarif taslagi.
export interface LzDraft {
  title: string
  photo: string
  sourceUrl: string
  platform: LzPlatform
  author: string
  servings: number
  minutes: number
  ingredients: string[]
  steps: string[]
  notes: string
  tags: string[]
  besin?: LzBesin // 1 porsiyon tahmini (diyete gore uretilen tariflerde)
}

// Besin degeri (1 porsiyon ya da bir ogun hedefi). Yapay zeka tahminidir.
export interface LzBesin {
  kalori: number // kcal
  protein: number // g
  karb: number // g
  yag: number // g
  hesap?: number // Ne zaman hesaplandi
}

// Diyetisyenin verdigi plandaki bir ogun
export interface LzDiyetOgun {
  ad: string // Kahvaltı, Ara öğün 1, Öğle, Akşam...
  icerik: string // Diyetisyenin yazdigi hali ("1 yumurta, 2 dilim tam buğday ekmeği...")
  hedef: LzBesin // Ogun hedefi (plan yazmiyorsa tahmin)
  tahmini: boolean // Hedef plandan mi alindi, tahmin mi edildi
}

export interface LzDiyet {
  id?: number // Her zaman 1
  ogunler: LzDiyetOgun[]
  notlar: string // Genel kurallar (su, yasaklar...)
  gunlukKalori: number
  guncelleme: number
  // Her ogun icin defterdeki tariflerin uyum sonucu (ogun sirasi -> sonuc)
  eslesme?: Record<number, LzOgunEslesme>
}

export interface LzOgunEslesme {
  sonuc: import('./lib/ai').OgunUyum[]
  bakilan: number[] // degerlendirilmis tarif id'leri (yeni eklenenler sonradan taranir)
  zaman: number
}

// Arka arkaya paylasilan linklerin islenme sirasi
export interface LzSira {
  id?: number
  girdi: string // Paylasilan link ya da metin
  durum: 'bekliyor' | 'isleniyor' | 'bitti' | 'hata'
  mesaj: string // Ilerleme / hata / sonuc notu
  recipeId: number // Bittiyse eklenen tarif (0 = yok)
  baslik: string
  createdAt: number
  updatedAt: number
  zorla?: boolean // defterde olsa da yeniden cikar
  mekanId?: number // paylasim bir mekansa kaydedilen mekan
  tur?: 'tarif' | 'mekan' // kullanici acikca sectiyse (Paylas menusundeki ayri secenek)
  basladi?: number // islemeye baslama zamani (yuzde ve kalan sure icin)
  asamaZamani?: number // o anki asamanin basladigi zaman
  kolTur?: LzKolTur // 1.0.309: Güzellik / Antrenman / Film / Kokteyl'e kaydedildiyse
  kolId?: number
  kolAdet?: number // aynı paylaşımdan çıkan kayıt sayısı
  dikkatId?: number // tek My Life: Kaydet - Dikkatimi Çeken Yerler'e kaydedildiyse
  dikkatSor?: boolean // "Bu fikir mi, firma mı?" sorusu Dikkatimi Çeken ekranında sorulacak
}

// Internette gorulen yeme-icme mekanlari (restoran, kafe, pastane…)
export interface LzMekan {
  id?: number
  ad: string
  tur: string // Restoran, Kafe, Pastane, Kebapçı…
  adres: string
  ilce: string
  sehir: string
  lat?: number
  lon?: number
  konumKaynak: 'google' | 'harita' | 'arama' | 'adres' | 'elle' | ''
  oneriler: string[] // Ne yenir / denenecekler
  fiyat: string
  notlar: string
  etiketler: string[]
  foto: string
  sourceUrl: string
  platform: LzPlatform
  gidildi: boolean
  favori?: boolean
  createdAt: number
  puan?: number // Google puani (1-5), arastirmadan
  yorumSayisi?: number
  yorumOzeti?: string // Yorumlarda one cikanlar (artı/eksi)
  puanZamani?: number
  instagram?: string // mekanin resmi Instagram kullanici adi
  reklam?: boolean // paylasim reklam / is birligi olarak isaretli
  gitmekIstiyorum?: boolean // "Gitmek istediğim yerler" listesinde (ziyaret eklenince duser)
  paylasanYorumu?: { yedi: string; begendi: string; begenmedi: string; karar: string } // paylasan (influencer) ne dedi
  paylasimlar?: LzPaylasim[] // ayni mekani paylasan diger influencer'lar (ilk paylasan paylasan alaninda)
  ekLinkler?: { url: string; platform: LzPlatform }[] // ilk paylasanin ayni paylasimi baska platformlarda
  hype?: { var: boolean; not: string; zaman: number } // son "sosyal medyada konusuluyor mu" kontrolu
  googleId?: string // Google Haritalar kaydi (Places)
  paylasan?: string // Paylasimi yapan hesap (@…)
  kampanya?: { ozet: string; gecerlilik: string; kaynak: string; zaman: number } // son kontrolde bulunan kampanya
  kampanyaBakildi?: number
  ziyaretler?: LzZiyaret[] // gittigim tarihler, puanim, ne yedim, notlarim
  unluler?: { liste: { kisi: string; ozet: string; link: string; yedigi?: string; tarih?: string }[]; zaman: number }
  fiyatlar?: { kalemler: { ad: string; fiyat: string }[]; kaynak: string; tarih: string; zaman: number } // guncel menu fiyatlari
  haritaUrl?: string // Google Haritalar'daki sayfasi (yorumlar)
}

export interface LzZiyaret {
  tarih: string // YYYY-AA-GG
  puan: number // 1-5 (0 = puan verilmedi)
  yedim: string // ne yedim / ne ictim
  not: string
  tekrar: string // bir daha gelirsem bunu yerim
  tutar?: number // hesabi ben odediysem kac TL
}

// Paylasimin sosyal medyadaki ilgisi (sayfadan okunur, yapay zeka kullanilmaz)
export interface LzEtkilesim {
  begeni: number
  yorum: number
  izlenme: number
  puan: number // 1-10; 0 = okunamadi
  zaman: number
}

// Ayni mekanin baska bir paylasimi (baska influencer / platform)
export interface LzPaylasim {
  paylasan: string
  url: string
  platform: LzPlatform
  yorum?: { yedi: string; begendi: string; begenmedi: string; karar: string }
  reklam?: boolean
  zaman: number
  ekLinkler?: { url: string; platform: LzPlatform }[] // ayni kisinin ayni paylasimi baska platformlarda
}

// Pisirme Gunlugu satiri (1.0.219'daki kayitlarda yalnizca zaman, no ve not vardir)
export interface PisirmeKaydi {
  zaman: number
  no: number // kacinci pisirme
  not?: string // 1.0.219 "Nasil oldu?" notu
  degisiklik?: string // Ne degistirdim?
  deneyim?: string // Nasil oldu? / Deneyimim
  sonuc?: 'iyi' | 'ayni' | 'kotu'
  uygulandi?: boolean // degisiklik tarife uygulandi
  cihaz?: 'normal' | 'tm' | 'pp' // hangi sekmeden / pisirme modundan kaydedildi
}

// Biletim var dedigim etkinlik (Sakarya'da Bu Hafta > Biletlerim)
export interface LzBilet {
  id?: number
  ad: string
  tur: string // Sinema, Tiyatro, Konser, Festival
  tarih: string // YYYY-AA-GG
  saat: string // SS:DD ya da ''
  yer: string
  link: string
  fiyat: string // bilet fiyati (yazildigi gibi)
  koltuk: string
  not: string
  foto: string // bilet fotografi (data URL) ya da ''
  createdAt: number
  // Etkinlik gecince
  nasilGecti?: string
  kimlerle?: string
  harcama?: { bilet?: number; yol?: number; yemek?: number } // toplami Harcamalarim'a girer
  iptal?: boolean // Etkinlik iptal oldu: kum saati durur, hatirlatma gelmez
  iptalZaman?: number
}

// DIKKATIMI CEKEN YERLER: Mekanlarım'dan ayri liste (kulturel yer ya da urun satan magaza / atolye). Yeme-icme mekanlarina karismaz.
export interface LzHesap {
  ad: string // hesap adi
  link: string
}
export interface LzDikkat {
  id?: number
  ad: string
  kategori: 'kulturel' | 'urun' | 'fikir' | 'alisveris' // Kültürel / Ürün-Mağaza / Fikir / Alışveriş
  ulke?: string // firmanin ya da fikrin ulkesi (Türkiye degilse "Yurt dışı")
  adimlar?: string[] // Fikir: Nasıl yapılıyor (kisa adimlar)
  malzemeler?: string[] // Fikir: Malzeme listesi
  aletler?: string[] // Fikir: Makine / Alet (ör. CNC, testere, matkap)
  magaza?: string // Alışveriş: videodaki mağaza (ör. Metro)
  haul?: { ad: string; fiyat?: string; not?: string }[] // Alışveriş: videodaki her ürün ayrı satır (fiyat yoksa Belirtilmemiş; not: adet, kullanım vb.)
  isYerinde?: boolean // Fikir: İş yerinde yapılabilir mi (undefined = belirtilmemiş)
  alaka?: 'is' | 'alisveris' | 'kisisel' // İşimizle alakalı mı? Yalnizca kullanicinin dokunusuyla (undefined = belirtilmemiş)
  guven?: 'bilinmiyor' | 'guvenilir' | 'supheli' // Güven? Yalnizca kullanicinin dokunusuyla
  guvenNot?: string // Şüpheli - Kötü ise "Neden?"
  hesapIpucu?: string // videoyu paylasan hesap (ad bulunamazsa ipucu olarak gosterilir)
  elle?: boolean // kullanici duzenledi: tur, ad, ulke, kategori yapay zekaca tekrar uzerine yazilmaz
  neIcin: string // "Ne için dikkatini çekti?" (zorunlu degil)
  foto: string // data URL ya da ''
  kaynak: string // kaydedilen link ya da yazilan "ad + semt"
  sehir: string
  ilce: string
  adres: string
  lat?: number
  lon?: number
  fiyat: string
  firmaTuru: '' | 'Üretici' | 'Atölye' | 'İthalatçı' | 'Satıcı' // '' = Belirtilmemiş (uydurulmaz)
  kargo: string
  toptan: string
  instagram?: LzHesap
  tiktok?: LzHesap
  youtube?: LzHesap
  facebook?: LzHesap
  web: string
  mail: string
  telefon: string
  yalnizInstagram?: boolean // yalnizca Instagram'dan satiyor: "Mail yok, DM'den yaz"
  urunler: string[]
  etiketler: string[] // en fazla 10; firmanin kendi urunlerinden
  createdAt: number
}

// Sabit kulturel yer isaretleri (sabit veritabani yedege girmez; yalnizca bunlar)
export interface LzSabitIsaret {
  id: string // sabit yerin kimligi
  istek?: boolean // Gitmek istiyorum
  gittim?: boolean
  gittimTarih?: string // YYYY-AA-GG (son ziyaret)
  not?: string // Bu yer hakkında notum
  favori?: boolean
  ziyaretler?: { tarih: string; not?: string; foto?: string; tutar?: number }[] // Gittim: tarih + not + fotograf (+ yazilirsa harcama)
}

// Senin eklediğin sabit yer (Eksik sabit yeri ekle): gomulu listeye karismaz, yedege girer
export interface LzSabitEklenen {
  id: string // U + zaman
  ad: string
  tur: string
  il: string
  sehir: string
  ilce?: string
  adres?: string
  lat: number
  lon: number
}

// 1.0.309 - Yeni koleksiyonlar: Güzellik, Antrenman, Film / Dizi, Kokteyl (ayni defterin sayfalari)
export type LzKolTur = 'guzellik' | 'antrenman' | 'film' | 'kokteyl' | 'diger' | 'is' // 1.0.325: is = İş & Alışveriş (kokteyl artık yeni kayıt almaz)
export interface LzHareket {
  ad: string
  kas?: string // kas grubu
  set?: string
  tekrar?: string
  sure?: string
  dinlenme?: string
}
export interface LzKoleksiyon {
  id?: number
  tur: LzKolTur
  ad: string
  foto: string // data URL ya da ''
  kaynak: string // paylasilan link
  etiketler: string[]
  favori?: boolean
  not?: string
  createdAt: number
  updatedAt?: number
  // Güzellik
  marka?: string
  neIsYarar?: string
  adimlar?: string[] // Güzellik: nasıl uygulanır; Kokteyl: adımlar
  ipuclari?: string[]
  urunLinki?: string
  alternatifLinki?: string
  fiyat?: string // TL, yoksa ''
  neIcin?: string
  // Antrenman
  hareketler?: LzHareket[]
  videoLinki?: string
  yapmaSayisi?: number
  sonYapma?: number
  // Film / Dizi
  filmTuru?: string
  platform?: string
  durum?: 'izlenecek' | 'izlendi'
  puan?: number // kendi puanın 1-10
  izlemeTarihi?: number
  yil?: string // çıkış yılı (afiş doğru filmden gelsin diye)
  afisDenendi?: boolean // afiş bir kez arandı (bulunamadıysa tekrar tekrar aranmaz)
  afisDeneme?: number // son afiş arama zamanı (bulunamazsa 6 saat sonra yeniden)
  afisSurum?: number // hangi arama yöntemiyle denendi (yöntem değişince yeniden aranır)
  // 1.0.320: paylaşımda geçen yer (ürünün yapıldığı / satıldığı mağaza, atölye, bar, salon…): yol tarifi için
  yerAd?: string
  yerAdres?: string
  yerSehir?: string
  yerArandi?: boolean
  kapakSurum?: number // 1.0.328: video kapağı arandı (bulunamazsa yöntem değişince yeniden)
  yerLink?: string // 1.0.326: yapıştırılan Google Haritalar linki (Haritada aç / Yol tarifi bununla)
  yerLat?: number
  yerLon?: number
  // Diğer: yapay zekanın içeriğe göre koyduğu kategori (ör. Finans, Teknoloji, Bahçe) ve kısa özet
  kategori?: string
  ozet?: string
  // 1.0.325 İş & Alışveriş: firmanın iletişim bilgileri (bulunamazsa boş)
  telefon?: string
  web?: string
  instagram?: string
  // Kokteyl
  malzemeler?: string[] // oranlı
  bardak?: string
  alkollu?: boolean
  kisi?: number
}
// Listeler: herhangi bir koleksiyondaki öğe; ad yedekten geri yüklemede eşleştirmek için saklanır
export interface LzListeOge {
  tablo: 'koleksiyon' | 'recipes' | 'mekanlar' | 'dikkat'
  id: number
  ad: string
}
export interface LzListe {
  id?: number
  ad: string
  aciklama?: string
  ogeler: LzListeOge[]
  createdAt: number
}

// 1.0.325 - Fuar takvimi (İstanbul, Ankara, Konya… seçilen şehirler); yapay zeka Google'da arar, takip ettiklerin saklanır
export interface LzFuar {
  id?: number
  ad: string
  sehir: string
  yer: string // fuar alanı (ör. TÜYAP, CNR Expo, ATO Congresium, KTO Tüyap Konya)
  baslangic: string // YYYY-MM-DD
  bitis: string // YYYY-MM-DD
  konu: string // sektör / ne fuarı
  organizator: string
  link: string // resmi sayfa; bulunamazsa ''
  takip: boolean
  not?: string
  createdAt: number
  updatedAt?: number
}

// 1.0.334: Bölümlerim kartına senin seçtiğin kapak fotoğrafı (id = kartın anahtarı, ör. 'tiyatro', 'kat-Sağlık')
export interface LzKapak {
  id: string
  foto: string // data URL
  updatedAt: number
}
