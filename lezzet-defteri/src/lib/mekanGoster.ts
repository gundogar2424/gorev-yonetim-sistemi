// MEKAN GOSTERIMI: kayitli veri degismez, yalnizca ekranda nasil yazilacagi.
// Fiyat etiketi "₺ / ₺₺ / ₺₺₺" bazi telefonlarda bozuk gorunuyor: duz yaziyla gosterilir.
import type { LzMekan } from '../types'

const FIYAT: Record<string, string> = { '₺': 'Uygun', '₺₺': 'Orta', '₺₺₺': 'Pahalı', '₺₺₺₺': 'Pahalı' }

export function etiketAdi(e: string): string {
  return FIYAT[e.trim()] ?? e
}

// Serbest fiyat metnindeki tek basina duran ₺ isaretlerini yaziya cevirir ("₺₺ · kisi basi 300 TL" -> "Orta · kisi basi 300 TL").
// Rakamin yanindaki ₺ (ör. "250 ₺") para birimi oldugu icin "TL" olur.
export function fiyatYazi(s: string): string {
  return (s || '')
    .replace(/(\d)\s*₺/g, '$1 TL')
    .replace(/₺\s*(\d)/g, '$1 TL')
    .replace(/₺{3,}/g, 'Pahalı')
    .replace(/₺₺/g, 'Orta')
    .replace(/₺/g, 'Uygun')
}

// Mekanin fiyat seviyesi: once etiketten, yoksa fiyat metninden
export function fiyatSeviyesi(m: Pick<LzMekan, 'etiketler' | 'fiyat'>): string {
  const e = m.etiketler.find((x) => /^₺+$/.test(x.trim()))
  if (e) return FIYAT[e.trim()] ?? ''
  const f = (m.fiyat || '').match(/(?:^|[^\d\s])\s*(₺{1,4})(?!\s*\d)/)
  return f ? (FIYAT[f[1]] ?? '') : ''
}

// KULTUREL YERLER: muze, tarihi yer, oren yeri, cami, kilise, kultur merkezi, sergi, galeri, tiyatro binasi…
// Mekanin turune, etiketlerine ve adina bakilir; yapay zeka kullanilmaz, bir sey uydurulmaz.
const KULTUR_TUR = /müze|ören|antik|tarihi (yer|eser|yapı|alan|mekan)|cami|kilise|katedral|sinagog|türbe|külliye|medrese|kervansaray|kale(si)?\b|saray|anıt|kültür|sergi|galeri|tiyatro|opera|sanat merkezi|kütüphane|arkeoloji/i
const KULTUR_AD = /müze|ören yeri|antik kent|camii|kilisesi|katedral|sinagog|türbesi|külliyesi|medresesi|kervansaray|kalesi|sarayı|kültür merkezi|sanat galerisi|galeri|tiyatrosu|opera|kütüphanesi/i
const KULTUR_ETIKET = ['müze', 'kültür', 'sergi']
const YEMEK_TUR = /restoran|lokanta|kafe|cafe|kahve|pastane|tatlı|kebap|döner|pide|köfte|balık|burger|pizza|fırın|börek|meyhane|bar\b|dondurma|kahvaltı|büfe|çay bahçesi|ocakbaşı|mantı|çiğ köfte/i
export function kulturelMi(m: { ad: string; tur?: string; etiketler?: string[] }): boolean {
  const tur = m.tur ?? ''
  const etiketler = (m.etiketler ?? []).map((e) => e.toLocaleLowerCase('tr'))
  if (KULTUR_TUR.test(tur)) return true
  if (etiketler.some((e) => KULTUR_ETIKET.includes(e))) return true
  const yemekYeri = YEMEK_TUR.test(tur)
  // "Tarihi" etiketi tarihi lokanta icin de kullanilir: yeme-icme yeri degilse kulturel sayilir
  if (etiketler.includes('tarihi') && !yemekYeri) return true
  return !yemekYeri && KULTUR_AD.test(m.ad)
}
