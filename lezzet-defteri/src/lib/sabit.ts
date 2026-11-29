// SABIT KULTUREL YERLER: muze, oren yeri, tarihi yer, milli park… Programa bir kez gomulur (public/sabit-yerler.json,
// APK derlenirken Wikidata'dan uretilir). Gunluk arama yok, Gemini / Google kullanilmaz. Bilinmeyen alan "Belirtilmemiş".
import { useEffect, useState } from 'react'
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
  saatYazi?: string
  ucret?: string // "Ücretsiz" ya da tutar
  mk?: boolean // MüzeKart geçerli (yalnizca kaynakta yaziyorsa)
  acik?: string // kisa aciklama
  foto?: string // kapak fotografi URL (APK icine gomulmez)
  tel?: string
  web?: string
  restorasyon?: boolean // Kapalı / Restorasyonda
}
export const YOK = 'Belirtilmemiş'
export const SABIT_CIPLER = ['Tümü', 'Müze', 'Ören Yeri', 'Tarihi Yer', 'Milli Park', 'MüzeKart Geçerli', 'Ücretsiz', 'Şu An Açık'] as const
export type SabitCip = (typeof SABIT_CIPLER)[number]

let bellek: SabitYer[] | null = null
let yukleniyor: Promise<SabitYer[]> | null = null
export function sabitYukle(): Promise<SabitYer[]> {
  if (bellek) return Promise.resolve(bellek)
  yukleniyor ??= fetch('./sabit-yerler.json')
    .then((r) => (r.ok ? r.json() : { yerler: [] }))
    .then((j: { yerler?: SabitYer[] }) => (bellek = Array.isArray(j.yerler) ? j.yerler : []))
    .catch(() => (bellek = []))
  return yukleniyor
}
export function useSabitYerler(): SabitYer[] | null {
  const [l, setL] = useState<SabitYer[] | null>(bellek)
  useEffect(() => {
    if (!bellek) void sabitYukle().then(setL)
  }, [])
  return l
}

// Açık / Kapalı: calisma saatine gore. Bilinmiyorsa undefined ("Belirtilmemiş")
const dk = (s: string) => {
  const [h, m] = s.split(':').map(Number)
  return h * 60 + m
}
export function acikMi(y: Pick<SabitYer, 'saat' | 'restorasyon'>, an = new Date()): boolean | undefined {
  if (y.restorasyon) return false
  if (!y.saat) return undefined
  if (y.saat.kapaliGunler.includes(an.getDay())) return false
  const t = an.getHours() * 60 + an.getMinutes()
  return t >= dk(y.saat.ac) && t < dk(y.saat.kapa)
}
const GUN_AD = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi']
export function saatYazi(y: Pick<SabitYer, 'saat' | 'saatYazi'>): string {
  if (y.saatYazi) return y.saatYazi
  if (!y.saat) return ''
  const k = y.saat.kapaliGunler.map((g) => GUN_AD[g]).join(', ')
  return `${y.saat.ac} - ${y.saat.kapa}${k ? `, ${k} kapalı` : ''}`
}
export function durumYazi(y: SabitYer, an = new Date()): { yazi: string; renk: 'yesil' | 'kirmizi' | 'sari' | 'soluk' } {
  if (y.restorasyon) return { yazi: 'Kapalı / Restorasyonda', renk: 'sari' }
  const a = acikMi(y, an)
  if (a === undefined) return { yazi: 'Açık / Kapalı: Belirtilmemiş', renk: 'soluk' }
  if (y.saat?.kapaliGunler.includes(an.getDay())) return { yazi: 'Bugün Kapalı', renk: 'kirmizi' }
  return a ? { yazi: 'Şu an Açık', renk: 'yesil' } : { yazi: 'Şu an Kapalı', renk: 'kirmizi' }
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
  if (y.saat) {
    if (gunIndeks !== undefined && y.saat.kapaliGunler.includes(gunIndeks)) {
      durum = 'kapali'
      not = `${GUN_AD[gunIndeks]} kapalı`
    } else if (dk(saat) < dk(y.saat.ac)) {
      saat = y.saat.ac
      durum = 'acik'
    } else if (dk(saat) >= dk(y.saat.kapa)) {
      durum = 'kapali'
      not = `${y.saat.ac} - ${y.saat.kapa}`
    } else durum = 'acik'
    if (!not) not = saatYazi(y)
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
