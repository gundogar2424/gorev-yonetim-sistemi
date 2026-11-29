// SABIT KULTUREL YERLER: muze, oren yeri, tarihi yer, milli park… Programa bir kez gomulur (public/sabit-yerler.json,
// APK derlenirken Wikidata'dan uretilir). Gunluk arama yok, Gemini / Google kullanilmaz. Bilinmeyen alan "Belirtilmemiş".
import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { lzDb } from '../db'
import type { LzSabitIsaret } from '../types'
import { geziOku, geziYaz, BOS_GEZI, type GeziDurak, type GeziMod } from './geziPlan'

export interface SabitSaat {
  ac: string // SS:DD
  kapa: string // SS:DD
  kapaliGunler: number[] // 0 = Pazar … 6 = Cumartesi
}
export interface SabitYer {
  id: string
  ad: string
  tur: string // Müze, Ören Yeri, Tarihi Yer, Milli Park, Kale, Cami, Kilise, Kültür Merkezi, Galeri, Antik Kent, Anıt
  il: string
  sehir: string // İstanbul icin yaka
  ilce?: string
  adres?: string
  lat: number
  lon: number
  saat?: SabitSaat
  saatYaz?: SabitSaat // yaz / kis saati farki varsa ikisi de
  saatKis?: SabitSaat
  saatYazi?: string
  ucret?: string // "Ücretsiz" ya da tutar
  ucretTam?: string
  ucretOgrenci?: string
  mk?: boolean // MüzeKart geçerli: true Evet, false Hayır, yoksa Belirtilmemiş (yalnizca kaynakta yaziyorsa)
  mkUcretsiz?: boolean // MüzeKart ile ücretsiz mi
  ucretsizGunler?: string
  sahibi?: 'Devlet' | 'Belediye' | 'Vakıf'
  olanaklar?: Partial<Record<Olanak, boolean>>
  acik?: string // kisa aciklama
  foto?: string // kapak fotografi URL (APK icine gomulmez)
  fotolar?: string[] // galeri: en fazla 3
  tel?: string
  web?: string
  restorasyon?: boolean // Kapalı / Restorasyonda
  kaynak?: string // 'osm' = OpenStreetMap (yoksa Wikidata)
  elle?: boolean // "Senin eklediğin sabit yer" (gomulu listeye karismaz, yedege girer)
}
export const OLANAKLAR = ['Otopark', 'WC', 'Kafe', 'Hediyelik Dükkanı', 'Engelli Girişi', 'Bebek Arabası Uygun', 'Rehber', 'Çocuk Uygun'] as const
export type Olanak = (typeof OLANAKLAR)[number]
export const YOK = 'Belirtilmemiş'
// Filtre cipleri: tur cipleri tek (birine basinca oteki soner); MüzeKart Geçerli / Ücretsiz / Şu An Açık turle birlikte secilebilir;
// Gitmek İstediklerim / Gittiklerim / Favoriler tek
export const SABIT_TURLER = ['Müze', 'Ören Yeri', 'Tarihi Yer', 'Milli Park', 'Tabiat Parkı', 'Mesire Alanı', 'Piknik Alanı', 'Rekreasyon Alanı', 'Kale', 'Cami', 'Kilise', 'Kültür Merkezi', 'Galeri', 'Antik Kent', 'Anıt'] as const
// Kategori basliklari (her biri ayri; sayisi o sehirde kac yer oldugu)
export const TUR_BASLIK: Record<string, string> = {
  Müze: 'Müzeler', 'Ören Yeri': 'Ören Yerleri', 'Tarihi Yer': 'Tarihi Yerler', 'Milli Park': 'Milli Parklar', 'Tabiat Parkı': 'Tabiat Parkları', 'Mesire Alanı': 'Mesire Alanları',
  'Piknik Alanı': 'Piknik Alanları', 'Rekreasyon Alanı': 'Rekreasyon Alanları', Kale: 'Kaleler', Cami: 'Camiler', Kilise: 'Kiliseler', 'Kültür Merkezi': 'Kültür Merkezleri',
  Galeri: 'Galeriler', 'Antik Kent': 'Antik Kentler', Anıt: 'Anıtlar'
}
export const SABIT_EK = ['MüzeKart Geçerli', 'Ücretsiz', 'Şu An Açık'] as const
export const SABIT_KISISEL = ['Gitmek İstediklerim', 'Gittiklerim', 'Favoriler'] as const
export const SABIT_CIPLER = ['Tümü', ...SABIT_TURLER, ...SABIT_EK, ...SABIT_KISISEL] as const
export type SabitCip = (typeof SABIT_CIPLER)[number]

let bellek: SabitYer[] | null = null
let yukleniyor: Promise<SabitYer[]> | null = null
// Gomulu liste (yalnizca programla gelen)
export function gomuluYukle(): Promise<SabitYer[]> {
  if (bellek) return Promise.resolve(bellek)
  yukleniyor ??= fetch('./sabit-yerler.json')
    .then((r) => (r.ok ? r.json() : { yerler: [] }))
    .then((j: { yerler?: SabitYer[] }) => (bellek = Array.isArray(j.yerler) ? j.yerler : []))
    .catch(() => (bellek = []))
  return yukleniyor
}
// Gomulu + senin ekledigin sabit yerler
export async function sabitYukle(): Promise<SabitYer[]> {
  const g = await gomuluYukle()
  const e = await lzDb.sabitEklenen.toArray()
  return e.length ? [...g, ...e.map((x) => ({ ...x, elle: true }))] : g
}
export function useGomuluSayisi(): number {
  const [n, setN] = useState(bellek?.length ?? 0)
  useEffect(() => {
    void gomuluYukle().then((l) => setN(l.length))
  }, [])
  return n
}
export function useSabitYerler(): SabitYer[] | null {
  const [l, setL] = useState<SabitYer[] | null>(bellek)
  useEffect(() => {
    if (!bellek) void gomuluYukle().then(setL)
  }, [])
  const e = useLiveQuery(() => lzDb.sabitEklenen.toArray(), [], [] as SabitYer[]) ?? []
  return useMemo(() => (l === null ? null : e.length ? [...l, ...e.map((x) => ({ ...x, elle: true }))] : l), [l, e])
}

// EKSIK SABIT YERI EKLE: ayni ad + ayni sehir ya da 300 m icinde kayit varsa ikinci kez eklenmez
export async function sabitYerEkle(y: Omit<SabitYer, 'id' | 'elle'>): Promise<{ ok: boolean; mesaj: string; id?: string }> {
  const hepsi = await sabitYukle()
  const s = (x: string) => x.toLocaleLowerCase('tr').replace(/[^\p{L}\p{N}]+/gu, '')
  const yakin = (a: SabitYer) => {
    const dy = (a.lat - y.lat) * 111000
    const dx = (a.lon - y.lon) * 111000 * Math.cos((y.lat * Math.PI) / 180)
    return Math.hypot(dx, dy) <= 300
  }
  const ayni = hepsi.find((a) => (s(a.ad) === s(y.ad) && (a.sehir === y.sehir || a.il === y.il)) || yakin(a))
  if (ayni) return { ok: false, mesaj: `Zaten var: ${ayni.ad} (${ayni.sehir}). İkinci kez eklenmedi.`, id: ayni.id }
  const id = `U${Date.now()}`
  await lzDb.sabitEklenen.put({ ...y, id })
  return { ok: true, mesaj: 'Senin eklediğin sabit yer olarak kaydedildi.', id }
}

// Açık / Kapalı: calisma saatine gore. Bilinmiyorsa undefined ("Belirtilmemiş")
const dk = (s: string) => {
  const [h, m] = s.split(':').map(Number)
  return h * 60 + m
}
// Yaz (Nisan-Eylul) / kis saati farki varsa o gunun saati
type SaatAlan = Pick<SabitYer, 'saat' | 'saatYaz' | 'saatKis'>
export function aktifSaat(y: SaatAlan, an = new Date()): SabitSaat | undefined {
  const yaz = an.getMonth() >= 3 && an.getMonth() <= 8
  return (yaz ? y.saatYaz : y.saatKis) ?? y.saat ?? y.saatYaz ?? y.saatKis
}
export function acikMi(y: SaatAlan & Pick<SabitYer, 'restorasyon'>, an = new Date()): boolean | undefined {
  if (y.restorasyon) return false
  const s = aktifSaat(y, an)
  if (!s) return undefined
  if (s.kapaliGunler.includes(an.getDay())) return false
  const t = an.getHours() * 60 + an.getMinutes()
  return t >= dk(s.ac) && t < dk(s.kapa)
}
// "Kapanmaya 2 saat kaldı"
export function kapanmayaKalan(y: SabitYer, an = new Date()): string {
  const s = aktifSaat(y, an)
  if (!s || acikMi(y, an) !== true) return ''
  const k = dk(s.kapa) - (an.getHours() * 60 + an.getMinutes())
  const sa = Math.floor(k / 60)
  return `Kapanmaya ${sa ? `${sa} saat` : ''}${sa && k % 60 ? ' ' : ''}${k % 60 ? `${k % 60} dk` : ''} kaldı`
}
// Kartta: Ücretsiz / Ücretli / Belirtilmemiş
export function ucretTuru(y: SabitYer): 'Ücretsiz' | 'Ücretli' | 'Belirtilmemiş' {
  const u = (y.ucret ?? '').toLocaleLowerCase('tr')
  if (u.includes('ücretsiz')) return 'Ücretsiz'
  if (u || y.ucretTam || y.ucretOgrenci) return 'Ücretli'
  return 'Belirtilmemiş'
}
export const evetHayir = (b: boolean | undefined) => (b === undefined ? 'Belirtilmemiş' : b ? 'Evet' : 'Hayır')
const GUN_AD = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi']
export function tekSaatYazi(s: SabitSaat): string {
  const k = s.kapaliGunler.map((g) => GUN_AD[g]).join(', ')
  return `${s.ac} - ${s.kapa}${k ? ` · ${k} Kapalı` : ''}`
}
export function saatYazi(y: SaatAlan & Pick<SabitYer, 'saatYazi'>, an = new Date()): string {
  if (y.saatYazi) return y.saatYazi
  const s = aktifSaat(y, an)
  return s ? tekSaatYazi(s) : ''
}
export function durumYazi(y: SabitYer, an = new Date()): { yazi: string; renk: 'yesil' | 'kirmizi' | 'sari' | 'soluk' } {
  if (y.restorasyon) return { yazi: 'Kapalı / Restorasyonda', renk: 'sari' }
  const a = acikMi(y, an)
  if (a === undefined) return { yazi: 'Açık / Kapalı: Belirtilmemiş', renk: 'soluk' }
  if (aktifSaat(y, an)?.kapaliGunler.includes(an.getDay())) return { yazi: 'Bugün Kapalı', renk: 'kirmizi' }
  return a ? { yazi: 'Şu An Açık', renk: 'yesil' } : { yazi: 'Kapalı', renk: 'kirmizi' }
}

// Kullanicinin isaretleri (telefonda; yedege girer). Sabit veritabani yedege girmez.
export async function isaretYaz(id: string, p: Partial<LzSabitIsaret>): Promise<void> {
  const eski = await lzDb.sabitIsaret.get(id)
  await lzDb.sabitIsaret.put({ id, ...eski, ...p })
}

// KAPAK ONBELLEGI: ilk acilista indirilir, Cache Storage'da saklanir; internet yokken onbellekten gosterilir
const KAPAK_ONBELLEK = 'lz-sabit-kapak'
export function useKapak(url?: string): string {
  const [src, setSrc] = useState('')
  useEffect(() => {
    if (!url) return setSrc('')
    let iptal = false
    let blobUrl = ''
    void (async () => {
      try {
        const c = await caches.open(KAPAK_ONBELLEK)
        let r = await c.match(url)
        if (!r) {
          const yeni = await fetch(url, { mode: 'cors' })
          if (yeni.ok) {
            await c.put(url, yeni.clone())
            r = yeni
          }
        }
        if (r && !iptal) {
          blobUrl = URL.createObjectURL(await r.blob())
          setSrc(blobUrl)
          return
        }
      } catch {
        /* onbellek / CORS yoksa dogrudan adres */
      }
      if (!iptal) setSrc(url)
    })()
    return () => {
      iptal = true
      if (blobUrl) URL.revokeObjectURL(blobUrl)
    }
  }, [url])
  return src
}

// PLANA EKLE: Kültürel yerler ya da Gezimi Planla planina durak olarak. Plan saatine gore Açık / Kapalı kontrolu:
// kapaliysa saat acilis saatine cekilir, cekilemezse durakta "O saatte kapalı". Restorasyondaysa eklenmez (once kontrol edilir).
export function planaEkle(y: SabitYer, mod: GeziMod, gunNo = 0, saatIstek?: string): { saat: string; durum: GeziDurak['acik']; not: string } {
  const d = geziOku(mod)
  const gunler = d.plan ? d.plan.gunler.map((g) => [...g]) : [[]]
  const gi = Math.max(0, Math.min(gunler.length - 1, gunNo))
  const son = gunler[gi].filter((x) => /^\d{1,2}:\d{2}$/.test(x.saat)).map((x) => dk(x.saat)).sort((a, b) => a - b).pop()
  let saat = saatIstek || (son !== undefined ? `${String(Math.min(23, Math.floor((son + 60) / 60))).padStart(2, '0')}:${String((son + 60) % 60).padStart(2, '0')}` : '10:00')
  let durum: GeziDurak['acik'] = 'bilinmiyor'
  let not = ''
  // Plan gununun haftanin gunu: baslangic biliniyorsa ona gore
  let gunIndeks: number | undefined
  if (d.baslangic) {
    const [yy, aa, gg] = d.baslangic.split('-').map(Number)
    gunIndeks = new Date(yy, aa - 1, gg + gi).getDay()
  }
  const plDate = gunIndeks !== undefined && d.baslangic ? new Date(d.baslangic) : new Date()
  const ys = aktifSaat(y, plDate)
  if (ys) {
    if (gunIndeks !== undefined && ys.kapaliGunler.includes(gunIndeks)) {
      durum = 'kapali'
      not = `${GUN_AD[gunIndeks]} kapalı`
    } else if (dk(saat) < dk(ys.ac)) {
      saat = ys.ac
      durum = 'acik'
    } else if (dk(saat) >= dk(ys.kapa)) {
      durum = 'kapali'
      not = `O saatte kapalı · ${ys.ac} - ${ys.kapa}`
    } else durum = 'acik'
    if (!not) not = tekSaatYazi(ys)
  }
  const no = (d.sonNo ?? 0) + 1
  const durak: GeziDurak = { id: no, saat, ad: y.ad, tur: y.tur, aciklama: y.acik ?? '', acik: durum, acikNot: not, yurumeDk: 0, aracDk: 0, semt: [y.ilce, y.sehir].filter(Boolean).join(', ') }
  gunler[gi] = [...gunler[gi], durak].sort((a, b) => (a.saat || '99').localeCompare(b.saat || '99'))
  const yeni = d.plan
    ? { ...d, plan: { ...d.plan, gunler }, sonNo: no }
    : { ...BOS_GEZI, gun: 1, plan: { baslik: mod === 'kultur' ? 'Kültür gezim' : 'Gezi planım', gunler, zaman: Date.now() }, sonNo: no, sohbet: [] }
  geziYaz(yeni, mod)
  return { saat, durum, not }
}

// Yakinindaki diger sabit yerler: ayni sehirde 10 km icinde
export function yakindakiler(y: SabitYer, hepsi: SabitYer[], km = 10): { y: SabitYer; km: number }[] {
  const r = 6371
  const uz = (a: SabitYer) => {
    const dLat = ((a.lat - y.lat) * Math.PI) / 180
    const dLon = ((a.lon - y.lon) * Math.PI) / 180
    const h = Math.sin(dLat / 2) ** 2 + Math.cos((y.lat * Math.PI) / 180) * Math.cos((a.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2
    return 2 * r * Math.asin(Math.sqrt(h))
  }
  return hepsi
    .filter((a) => a.id !== y.id && a.sehir === y.sehir)
    .map((a) => ({ y: a, km: uz(a) }))
    .filter((o) => o.km <= km)
    .sort((a, b) => a.km - b.km)
}

// PLAN DURAK HAVUZU: o sehrin gomulu sabit yerleri (isaretliler once, sonra muze / oren yeri / tarihi yer…; fotografli olanlar once)
const TUR_ONCELIK = ['Müze', 'Ören Yeri', 'Antik Kent', 'Tarihi Yer', 'Kale', 'Milli Park', 'Tabiat Parkı', 'Kültür Merkezi', 'Galeri', 'Anıt', 'Cami', 'Kilise', 'Mesire Alanı']
export function planHavuzu(hepsi: SabitYer[], sehir: string, il: string, isaretli: Set<string>, n = 40): SabitYer[] {
  const p = (y: SabitYer) => (isaretli.has(y.id) ? -100 : 0) + (TUR_ONCELIK.indexOf(y.tur) + 1 || 50) + (y.foto ? 0 : 20)
  return hepsi
    .filter((y) => !y.restorasyon && (y.sehir === sehir || y.il === il))
    .sort((a, b) => p(a) - p(b) || a.ad.localeCompare(b.ad, 'tr'))
    .slice(0, n)
}
const sadeAd = (x: string) => x.toLocaleLowerCase('tr').replace(/[^\p{L}\p{N}]+/gu, '')
// Plandaki sabit yer duraklari: Açık / Kapalı gomulu veriden (Google aramasi harcanmaz). Acilistan once ise saat acilisa cekilir.
export function sabitAcikUygula<T extends { baslangic?: string; plan?: { gunler: GeziDurak[][] } }>(d: T, havuz: SabitYer[]): T {
  if (!d.plan || !havuz.length) return d
  const gunler = d.plan.gunler.map((g, gi) =>
    g.map((x) => {
      const y = havuz.find((h) => sadeAd(h.ad) === sadeAd(x.ad))
      if (!y) return x
      let tarih = new Date()
      if (d.baslangic) {
        const [a, b, c] = d.baslangic.split('-').map(Number)
        tarih = new Date(a, b - 1, c + gi)
      }
      const s = aktifSaat(y, tarih)
      if (!s) return { ...x, acik: 'bilinmiyor' as const, acikNot: '' }
      if (d.baslangic && s.kapaliGunler.includes(tarih.getDay())) return { ...x, acik: 'kapali' as const, acikNot: tekSaatYazi(s) }
      let saat = x.saat
      if (/^\d{1,2}:\d{2}$/.test(saat) && dk(saat) < dk(s.ac)) saat = s.ac
      const acik = !/^\d{1,2}:\d{2}$/.test(saat) ? ('bilinmiyor' as const) : dk(saat) < dk(s.kapa) ? ('acik' as const) : ('kapali' as const)
      return { ...x, saat, acik, acikNot: tekSaatYazi(s) }
    })
  )
  return { ...d, plan: { ...d.plan, gunler } }
}
// Restorasyondaki sabit yer plana girmez: plandan cikarilir, adlari doner (sohbette "Restorasyonda, plana eklenmedi")
export function restorasyonuCikar<T extends { plan?: { gunler: GeziDurak[][] } }>(d: T, hepsi: SabitYer[]): { durum: T; cikan: string[] } {
  if (!d.plan) return { durum: d, cikan: [] }
  const rest = hepsi.filter((h) => h.restorasyon)
  if (!rest.length) return { durum: d, cikan: [] }
  const cikan: string[] = []
  const gunler = d.plan.gunler.map((g) =>
    g.filter((x) => {
      const r = rest.find((h) => sadeAd(h.ad) === sadeAd(x.ad))
      if (r) cikan.push(r.ad)
      return !r
    })
  )
  return { durum: cikan.length ? { ...d, plan: { ...d.plan, gunler } } : d, cikan }
}
