// SAKARYA'DA BU HAFTA + BILETLERIM
// Etkinlikler gunde 1 kez aranir, 24 saat saklanir. Biletler telefonda (Dexie: biletler) durur.
import { Capacitor, registerPlugin } from '@capacitor/core'
import { lzDb } from '../db'
import type { LzBilet } from '../types'
import { tutarOku } from './harcama'

export const ETKINLIK_TURLERI = ['Tiyatro', 'Stand-up', 'Konser', 'Festival', 'Sergi'] as const // Sinema kaldirildi
export type EtkinlikTur = (typeof ETKINLIK_TURLERI)[number]

export interface Etkinlik {
  ad: string
  tur: EtkinlikTur
  tarih: string // YYYY-AA-GG
  saat: string // SS:DD ya da '' (bilinmiyor)
  yer: string
  fiyat: string // "250 TL", "Ücretsiz" ya da '' (bilinmiyor)
  link: string
  satisYeri?: string // bilet satis yeri adi (aramadan geldiyse)
  biletLink?: string // gercek bilet linki (aramadan geldiyse; uydurulmaz)
  belediye?: boolean // belediyenin kultur / etkinlik sayfasinda duyurulmus
  adres?: string
  aciklama?: string
  sure?: string // ör. "120 dk"
  seanslar?: string[] // sinema: o gunun seans saatleri (SS:DD), tekrarsiz
  il?: string // adres satirindaki il (sehir, sayfadaki etiketten degil adresten bakilir)
}

const KEY = 'lz-etkinlik-hafta' // { [sehir]: { zaman, liste } } : her sehir ayri, 24 saat
const KEY_ESKI = 'lz-sakarya-hafta' // onceki surum (yalnizca Sakarya)
const KEY_SEHIR = 'lz-etkinlik-sehir'
const SAAT24 = 24 * 3600 * 1000
const iki = (n: number) => String(n).padStart(2, '0')
export const gunYaz = (d: Date) => `${d.getFullYear()}-${iki(d.getMonth() + 1)}-${iki(d.getDate())}`

export const VARSAYILAN_SEHIR = 'Sakarya'
export const ILLER = [
  'Adana', 'Adıyaman', 'Afyonkarahisar', 'Ağrı', 'Aksaray', 'Amasya', 'Ankara', 'Antalya', 'Ardahan', 'Artvin', 'Aydın', 'Balıkesir', 'Bartın', 'Batman', 'Bayburt', 'Bilecik',
  'Bingöl', 'Bitlis', 'Bolu', 'Burdur', 'Bursa', 'Çanakkale', 'Çankırı', 'Çorum', 'Denizli', 'Diyarbakır', 'Düzce', 'Edirne', 'Elazığ', 'Erzincan', 'Erzurum', 'Eskişehir',
  'Gaziantep', 'Giresun', 'Gümüşhane', 'Hakkari', 'Hatay', 'Iğdır', 'Isparta', 'İstanbul Avrupa Yakası', 'İstanbul Anadolu Yakası', 'İzmir', 'Kahramanmaraş', 'Karabük', 'Karaman', 'Kars', 'Kastamonu', 'Kayseri',
  'Kilis', 'Kırıkkale', 'Kırklareli', 'Kırşehir', 'Kocaeli', 'Konya', 'Kütahya', 'Malatya', 'Manisa', 'Mardin', 'Mersin', 'Muğla', 'Muş', 'Nevşehir', 'Niğde', 'Ordu', 'Osmaniye',
  'Rize', 'Sakarya', 'Samsun', 'Şanlıurfa', 'Siirt', 'Sinop', 'Şırnak', 'Sivas', 'Tekirdağ', 'Tokat', 'Trabzon', 'Tunceli', 'Uşak', 'Van', 'Yalova', 'Yozgat', 'Zonguldak'
]
export function etkinlikSehri(): string {
  try {
    const v = localStorage.getItem(KEY_SEHIR) ?? ''
    if (v === 'İstanbul') return 'İstanbul Avrupa Yakası' // onceki surumde tek İstanbul vardi
    return ILLER.includes(v) ? v : VARSAYILAN_SEHIR
  } catch {
    return VARSAYILAN_SEHIR
  }
}
export function etkinlikSehriYaz(sehir: string): void {
  try {
    localStorage.setItem(KEY_SEHIR, sehir)
  } catch {
    /* yok */
  }
}
// "Sakarya’da", "İstanbul’da", "İzmir’de", "Sinop’ta", "Gaziantep’te"
// Secilen yerin ili: "İstanbul Avrupa Yakası" -> "İstanbul" (kayitli mekanlarin sehriyle karsilastirmak icin)
export const sehrinIli = (sehir: string) => (sehir.startsWith('İstanbul') ? 'İstanbul' : sehir)
export function bulunmaEki(sehir: string): string {
  if (/Yakası$/.test(sehir)) return `${sehir}’nda` // İstanbul Avrupa Yakası’nda
  const k = sehir.toLocaleLowerCase('tr')
  const unlu = [...k].reverse().find((h) => 'aıoueiöü'.includes(h)) ?? 'a'
  const sert = 'fstkçşhp'.includes(k.slice(-1))
  return `${sehir}’${sert ? 't' : 'd'}${'aıou'.includes(unlu) ? 'a' : 'e'}`
}
export const buHaftaBaslik = (sehir: string) => `${bulunmaEki(sehir)} Bu Hafta`

type Kayit = { zaman: number; liste: Etkinlik[] }
function tumOnbellek(): Record<string, Kayit> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}') as Record<string, Kayit>
    const temiz: Record<string, Kayit> = {}
    for (const [k, x] of Object.entries(v ?? {})) if (x && Array.isArray(x.liste) && Date.now() - x.zaman < SAAT24) temiz[k] = x
    // Onceki surumun Sakarya aramasi (24 saat dolmadiysa) yeniden aranmasin
    if (!temiz[VARSAYILAN_SEHIR]) {
      const e = JSON.parse(localStorage.getItem(KEY_ESKI) || 'null') as Kayit | null
      if (e && Array.isArray(e.liste) && Date.now() - e.zaman < SAAT24) temiz[VARSAYILAN_SEHIR] = e
    }
    return temiz
  } catch {
    return {}
  }
}
export function etkinlikOnbellek(sehir: string): Kayit | undefined {
  return tumOnbellek()[sehir]
}
// Ayni gunluk aramanin 30 gunluk sonucu (ör. Kültürel yerler de bunu kullanir; ikinci arama yapilmaz)
export function etkinlikler30(sehir: string): Etkinlik[] {
  return haftaSuz(etkinlikOnbellek(sehir)?.liste ?? [], new Date(), ARAMA_GUN)
}
export function etkinlikOnbellegeYaz(sehir: string, liste: Etkinlik[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...tumOnbellek(), [sehir]: { zaman: Date.now(), liste } }))
  } catch {
    /* yok */
  }
}

// Yalnizca onumuzdeki 7 gun (bugun dahil), bilinen 4 turden, tarihe gore sirali
// Her sehir icin 30 gunluk liste aranip saklanir; Bu Hafta bunun onumuzdeki 7 gununu gosterir (ikinci arama yapilmaz)
export const ARAMA_GUN = 30
const saatTemiz = (x: unknown): string => (/^\d{1,2}:\d{2}$/.test(String(x ?? '').trim()) ? String(x).trim().padStart(5, '0') : '')
// Etkinlik listesi: gecmis gorunmez; tarih sirasina gore (en yakin tarih, ayni gunde en erken saat ustte);
// tarihi bilinmeyen en alta (tarih uydurulmaz). Sinemada ayni film + salon + gun tek satirda, seanslar birlesir (ayni saat iki kez yazilmaz).
export function haftaSuz(liste: Etkinlik[], simdi = new Date(), gun = 7): Etkinlik[] {
  const bas = gunYaz(simdi)
  const son = gunYaz(new Date(simdi.getFullYear(), simdi.getMonth(), simdi.getDate() + gun))
  const tarihli = (e: Etkinlik) => /^\d{4}-\d{2}-\d{2}$/.test(e.tarih ?? '')
  const birlesik = new Map<string, Etkinlik>()
  for (const ham of liste) {
    if (!ham?.ad || !(ETKINLIK_TURLERI as readonly string[]).includes(ham.tur)) continue
    const e: Etkinlik = { ...ham, tarih: tarihli(ham) ? ham.tarih : '', saat: saatTemiz(ham.saat) }
    if (e.tarih && (e.tarih < bas || e.tarih > son)) continue
    const seanslar = [...new Set([...(Array.isArray(ham.seanslar) ? ham.seanslar : []).map(saatTemiz), e.saat].filter(Boolean))].sort()
    if ((e.tur as string) === 'Sinema') {
      e.seanslar = seanslar
      e.saat = seanslar[0] ?? ''
      const k = `${sade(e.ad)}|${sade(e.yer ?? '')}|${e.tarih}`
      const onceki = birlesik.get(k)
      if (onceki) {
        const hepsi = [...new Set([...(onceki.seanslar ?? []), ...seanslar])].sort()
        birlesik.set(k, {
          ...onceki,
          seanslar: hepsi,
          saat: hepsi[0] ?? '',
          fiyat: onceki.fiyat || e.fiyat,
          link: onceki.link || e.link,
          biletLink: onceki.biletLink || e.biletLink,
          satisYeri: onceki.biletLink ? onceki.satisYeri : e.satisYeri || onceki.satisYeri,
          adres: onceki.adres || e.adres,
          aciklama: onceki.aciklama || e.aciklama,
          sure: onceki.sure || e.sure
        })
        continue
      }
      birlesik.set(k, e)
    } else birlesik.set(`${sade(e.ad)}|${sade(e.yer ?? '')}|${e.tarih}|${e.saat}|${birlesik.size}`, e)
  }
  const anahtar = (e: Etkinlik) => (e.tarih ? e.tarih + (e.saat || '99:99') : '9999')
  return [...birlesik.values()].sort((a, b) => anahtar(a).localeCompare(anahtar(b)))
}

function sade(x: string): string {
  return x.toLocaleLowerCase('tr').replace(/[^\p{L}\p{N}]+/gu, '')
}
export const etkinlikAnahtar = (e: { ad: string; tarih: string }) => `${sade(e.ad)}|${e.tarih}`

const GUNLER = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt']
const AYLAR = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara']
// "29 Kas Cmt · 20:30"
export function tarihYaz(tarih: string, saat = ''): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tarih)) return `Belirtilmemiş${saat ? ` · ${saat}` : ''}` // tarih uydurulmaz
  const [y, a, g] = tarih.split('-').map(Number)
  const d = new Date(y, a - 1, g)
  return `${g} ${AYLAR[a - 1]} ${GUNLER[d.getDay()]}${saat ? ` · ${saat}` : ''}`
}

// Etkinlik ani: saat bilinmiyorsa gun sonu
export function etkinlikZamani(b: Pick<LzBilet, 'tarih' | 'saat'>): number {
  const [y, a, g] = b.tarih.split('-').map(Number)
  const [s, d] = b.saat ? b.saat.split(':').map(Number) : [23, 59]
  return new Date(y, a - 1, g, s, d).getTime()
}
export function gectiMi(b: Pick<LzBilet, 'tarih' | 'saat'>, simdi = Date.now()): boolean {
  return simdi > etkinlikZamani(b)
}
// Takvim gunu farki (bugun = 0)
export function gunKaldi(tarih: string, simdi = new Date()): number {
  const [y, a, g] = tarih.split('-').map(Number)
  const bugun = new Date(simdi.getFullYear(), simdi.getMonth(), simdi.getDate()).getTime()
  return Math.round((new Date(y, a - 1, g).getTime() - bugun) / 864e5)
}
// Biletlerim durum yazisi: Gideceğim / Bugün / Geçti
export function biletDurumu(b: Pick<LzBilet, 'tarih' | 'saat' | 'iptal'>, simdi = new Date()): 'Gideceğim' | 'Bugün' | 'Geçti' | 'İptal oldu' {
  if (b.iptal) return 'İptal oldu'
  const g = gunKaldi(b.tarih, simdi)
  if (g < 0 || gectiMi(b, simdi.getTime())) return 'Geçti'
  return g === 0 ? 'Bugün' : 'Gideceğim'
}
export function kalanYazi(b: Pick<LzBilet, 'tarih' | 'saat'>, simdi = new Date()): string {
  const g = gunKaldi(b.tarih, simdi)
  if (g < 0 || gectiMi(b, simdi.getTime())) return 'Geçti'
  if (g === 0) return 'Bugün'
  return `${g} gün kaldı`
}
// Kum saati: bilet alindigi gun dolu (1), etkinlik gunu bos (0); gun azaldikca azalir
export function kumOrani(b: Pick<LzBilet, 'tarih' | 'createdAt' | 'iptal' | 'iptalZaman'>, simdiHam = new Date()): number {
  // Iptal olduysa kum saati durur: iptal anindaki haliyle kalir
  const simdi = b.iptal && b.iptalZaman ? new Date(b.iptalZaman) : simdiHam
  const kalan = gunKaldi(b.tarih, simdi)
  if (kalan <= 0) return 0
  const toplam = Math.max(kalan, gunKaldi(b.tarih, new Date(b.createdAt)), 1)
  return Math.max(0, Math.min(1, kalan / toplam))
}

// --- Harcama -------------------------------------------------------------
// Bilet fiyati Bilet aldım formunda yazilir (eski kayitlarda etkinlik sonrasi yazilan bilet tutari gecerli kalir)
export function biletTutari(b: Pick<LzBilet, 'fiyat' | 'harcama'>): number {
  return tutarOku(b.fiyat ?? '') ?? b.harcama?.bilet ?? 0
}
// Toplam = bilet + yol + yemek; etkinlik gecip kaydedilince Harcamalarim'a girer
export function biletToplam(b: Pick<LzBilet, 'fiyat' | 'harcama'>): number {
  const h = b.harcama
  return h ? biletTutari(b) + (h.yol || 0) + (h.yemek || 0) : 0
}
export interface EtkinlikOdeme {
  tarih: string
  tutar: number
  ad: string
}
// Harcamalarim'a giren etkinlik harcamalari (bilet + yol + yemek)
export function etkinlikOdemeleri(biletler: LzBilet[]): EtkinlikOdeme[] {
  return biletler
    .map((b) => ({ tarih: b.tarih, tutar: biletToplam(b), ad: b.ad }))
    .filter((o) => o.tutar > 0)
    .sort((a, b) => b.tarih.localeCompare(a.tarih))
}

// --- Hatirlatmalar -------------------------------------------------------
export interface Hatirlatma {
  no: number
  zaman: number
  baslik: string
  metin: string
  yol: string
}
// 7 gun kala, 3 gun kala, 1 gun kala (10:00), etkinlik gunu sabah (09:00), 2 saat once "Yola cik" (saat biliniyorsa)
export function hatirlatmalar(b: LzBilet, simdi = Date.now()): Hatirlatma[] {
  if (b.iptal) return [] // iptal olan etkinlige hatirlatma gelmez
  const [y, a, g] = b.tarih.split('-').map(Number)
  const gun = (once: number, saat: number) => new Date(y, a - 1, g - once, saat, 0).getTime()
  const nerede = `${tarihYaz(b.tarih, b.saat)}${b.yer ? ` · ${b.yer}` : ''}`
  const taban = 700000 + (b.id ?? 0) * 10
  const l: Hatirlatma[] = [
    { no: taban + 1, zaman: gun(7, 10), baslik: `7 gün kaldı: ${b.ad}`, metin: nerede, yol: '/sakarya-bu-hafta?sekme=bilet' },
    { no: taban + 2, zaman: gun(3, 10), baslik: `3 gün kaldı: ${b.ad}`, metin: nerede, yol: '/sakarya-bu-hafta?sekme=bilet' },
    { no: taban + 3, zaman: gun(1, 10), baslik: `Yarın: ${b.ad}`, metin: nerede, yol: '/sakarya-bu-hafta?sekme=bilet' },
    { no: taban + 4, zaman: gun(0, 9), baslik: `Bugün: ${b.ad}`, metin: nerede, yol: '/sakarya-bu-hafta?sekme=bilet' }
  ]
  if (b.saat) l.push({ no: taban + 5, zaman: etkinlikZamani(b) - 2 * 3600 * 1000, baslik: `Yola çık: ${b.ad}`, metin: `2 saat kaldı · ${nerede}`, yol: '/sakarya-bu-hafta?sekme=bilet' })
  return l.filter((h) => h.zaman > simdi)
}

type Yerel = { kur(o: { liste: Hatirlatma[] }): Promise<void> }
const yerel = registerPlugin<Yerel>('LzHatirlat')
// Telefonun alarm sistemine yazilir: uygulama kapaliyken de gelir, telefon yeniden baslayinca yeniden kurulur
export async function hatirlatSenkron(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  try {
    const biletler = await lzDb.biletler.toArray()
    await yerel.kur({ liste: biletler.flatMap((b) => hatirlatmalar(b)).slice(0, 200) })
  } catch {
    /* yok */
  }
}

// ORTAK ARAMA: Bu Hafta ve Kültürel yerler ayni gunluk aramayi kullanir (sehir basina gunde 1 kez, 24 saat; ikinci arama yapilmaz).
// Ayni anda iki ekran isterse tek istek paylasilir.
const suren = new Map<string, Promise<{ liste: Etkinlik[]; zaman: number }>>()
// zorla = Yenile: 24 saat onbellek beklenmez, o sehir icin hemen yeni arama yapilir
export function etkinlikYukle(sehir: string, ara: (bas: string, son: string, sehir: string) => Promise<Etkinlik[]>, zorla = false): Promise<{ liste: Etkinlik[]; zaman: number }> {
  const eski = etkinlikOnbellek(sehir)
  if (eski && !zorla) return Promise.resolve({ liste: haftaSuz(eski.liste, new Date(), ARAMA_GUN), zaman: eski.zaman })
  const bekleyen = suren.get(sehir)
  if (bekleyen) return bekleyen
  const is = (async () => {
    const simdi = new Date()
    const ham = await ara(gunYaz(simdi), gunYaz(new Date(simdi.getFullYear(), simdi.getMonth(), simdi.getDate() + ARAMA_GUN)), sehir)
    const temiz = haftaSuz(ham, simdi, ARAMA_GUN)
    etkinlikOnbellegeYaz(sehir, temiz)
    return { liste: temiz, zaman: Date.now() }
  })().finally(() => suren.delete(sehir))
  suren.set(sehir, is)
  return is
}

// Sohbette gecen sehir (ör. "İstanbul'a gideceğim"): etkinlik listesi o sehirden gelir. Bulunamazsa undefined.
// İstanbul'da yaka yazilmadiysa: secili sehir bir İstanbul yakasiysa o, degilse Avrupa Yakası.
export function metindeSehir(metin: string, secili = ''): string | undefined {
  const k = metin.toLocaleLowerCase('tr')
  if (k.includes('istanbul')) {
    if (k.includes('anadolu')) return 'İstanbul Anadolu Yakası'
    if (k.includes('avrupa')) return 'İstanbul Avrupa Yakası'
    return secili.startsWith('İstanbul') ? secili : 'İstanbul Avrupa Yakası'
  }
  return ILLER.find((il) => !il.startsWith('İstanbul') && new RegExp(`(^|[^\\p{L}])${il.toLocaleLowerCase('tr')}`, 'u').test(k))
}
// Plan gunlerine dusen etkinlikler (bas: YYYY-AA-GG, gun: kac gun)
export function gunlerinEtkinlikleri(liste: Etkinlik[], bas: string, gun: number): Etkinlik[] {
  const [y, a, g] = bas.split('-').map(Number)
  const son = gunYaz(new Date(y, a - 1, g + Math.max(1, gun) - 1))
  return liste.filter((e) => e.tarih && e.tarih >= bas && e.tarih <= son)
}
export const etkinlikAdAyni = (x: string, y: string) => sade(x) === sade(y)

// ISIM ARAMASI (ör. "Ali Congun"): onbellek kullanilmaz, o isim icin hemen yeni arama yapilir.
// Gunluk 1 arama hakkini yemez: sehrin onbellek zamani degismez; bulunanlar yalnizca o sehrin listesine eklenir.
export async function isimAra(isim: string, ara: (bas: string, son: string, isim: string) => Promise<Etkinlik[]>): Promise<Etkinlik[]> {
  const simdi = new Date()
  const ham = await ara(gunYaz(simdi), gunYaz(new Date(simdi.getFullYear(), simdi.getMonth(), simdi.getDate() + ARAMA_GUN)), isim)
  const temiz = haftaSuz(ham, simdi, ARAMA_GUN)
  try {
    const hepsi = JSON.parse(localStorage.getItem(KEY) || '{}') as Record<string, { zaman: number; liste: Etkinlik[] }>
    let degisti = false
    for (const [sehir, kayit] of Object.entries(hepsi)) {
      const il = sehrinIli(sehir).toLocaleLowerCase('tr')
      const yeni = temiz.filter((e) => (e.il ?? '').toLocaleLowerCase('tr') === il && !kayit.liste.some((x) => etkinlikAnahtar(x) === etkinlikAnahtar(e)))
      if (yeni.length) {
        kayit.liste = [...kayit.liste, ...yeni]
        degisti = true
      }
    }
    if (degisti) localStorage.setItem(KEY, JSON.stringify(hepsi))
  } catch {
    /* yok */
  }
  return temiz
}
// Mesajdan isim: sehir, zaman, tur ve soru sozcukleri atilir; geriye kalan (ör. "Ali Congun") isimdir. Kalmazsa ''.
const ISIM_DISI = new Set(
  ('da de ta te nda nde dan den a e ya ye var mı mi mu mü yok ne neler hangi içinde gün günü ay hafta bu bugün yarın boyunca için bana bize listele listesini listesi çıkar nerede zaman kaç ' +
    'gösterisi gösteri gösterileri etkinlik etkinlikler etkinliği etkinlikleri konser konseri konserleri tiyatro tiyatrosu oyun oyunu oyunları festival festivali sergi sergisi stand up standup standap standart ' +
    'anadolu avrupa yakası bilet bileti biletleri sonu ilgili hakkında araştır ara bak bul lütfen acaba şu şuna ile ve veya ya da mı? ' +
    'pazartesi salı çarşamba perşembe cuma cumartesi pazar bir iki üç otuz yedi tüm hepsi önümüzdeki gelecek sonraki').split(' ')
)
// Sohbete yalnizca bir isim yazildi mi (ör. "Ali Congun"): 1-4 kelime, hepsi buyuk harfle baslar, sehir / gun / soru kelimesi yok
export function yalnizIsimMi(metin: string): boolean {
  const k = metin.trim().replace(/[?.!]+$/, '').split(/\s+/).filter(Boolean)
  if (!k.length || k.length > 4) return false
  if (!k.every((w) => /^\p{Lu}/u.test(w))) return false
  // Yaygin sozcukler isim sayilmaz ("Müze", "Merhaba", "Kahvaltı"…)
  const yaygin = /^(müze|müzeler|müzesi|cami|kale|kilise|park|saray|köprü|plan|program|gezi|kahvaltı|yemek|merhaba|selam|teşekkürler|tamam|evet|hayır)$/
  if (k.some((w) => yaygin.test(w.toLocaleLowerCase('tr')))) return false
  const isim = metindeIsim(metin)
  return !!isim && isim.split(' ').length === k.length
}
export function metindeIsim(metin: string): string {
  const iller = new Set(ILLER.flatMap((x) => x.toLocaleLowerCase('tr').split(' ')))
  const kalan = metin
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .filter((w) => {
      const k = w.toLocaleLowerCase('tr')
      return !ISIM_DISI.has(k) && !iller.has(k) && !/^\d+$/.test(k)
    })
  const isim = kalan.join(' ').trim()
  return isim.length >= 3 ? isim : ''
}
