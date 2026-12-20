// 1.0.325 - FUAR TAKVİMİ: Türkiye'deki fuarlar şehir şehir yapay zeka (Google araması) ile bulunur, telefonda saklanır.
// Takip ettiğin fuarlar güncellemede silinmez; bitmiş fuarlar listeden düşer (takip edilenler "Geçmiş"te kalır).
import { lzDb } from '../db'
import type { LzFuar } from '../types'
import { aiFuarlar } from './ai'

export const FUAR_SEHIRLERI = ['İstanbul', 'Ankara', 'İzmir', 'Konya', 'Bursa', 'Antalya', 'Gaziantep', 'Kayseri', 'Adana', 'Denizli']
const KEY_SON = 'lz-fuar-son-guncelleme'

export const bugunStr = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const tarihMi = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s)
const sade = (s: string) => s.toLocaleLowerCase('tr').replace(/[^0-9a-zçğıöşü]/g, '')

export function sonFuarGuncelleme(): number {
  return Number(localStorage.getItem(KEY_SON) || 0)
}

// Seçilen şehirlerin fuarlarını arar; aynı fuar (ad + başlangıç) ikinci kez eklenmez, var olanın bilgisi tamamlanır
export async function fuarlariGuncelle(sehirler: string[], durum: (s: string) => void = () => undefined): Promise<{ yeni: number; hata: string[] }> {
  const bugun = bugunStr()
  const mevcut = await lzDb.fuarlar.toArray()
  let yeni = 0
  const hata: string[] = []
  for (const [i, sehir] of sehirler.entries()) {
    durum(`${sehir} aranıyor… (${i + 1}/${sehirler.length})`)
    let l
    try {
      l = await aiFuarlar(sehir, bugun)
    } catch (e) {
      hata.push(`${sehir}: ${String((e as Error)?.message ?? e).slice(0, 60)}`)
      continue
    }
    for (const f of l) {
      const ad = String(f.ad ?? '').trim()
      const bas = String(f.baslangic ?? '').trim()
      const bit = tarihMi(String(f.bitis ?? '').trim()) ? String(f.bitis).trim() : bas
      if (!ad || !tarihMi(bas) || bit < bugun) continue
      const link = /^https?:\/\/\S+$/i.test(String(f.link ?? '').trim()) ? String(f.link).trim() : ''
      const eski = mevcut.find((x) => sade(x.ad) === sade(ad) && x.baslangic === bas)
      const bilgi = { yer: String(f.yer ?? '').trim(), konu: String(f.konu ?? '').trim(), organizator: String(f.organizator ?? '').trim(), link }
      if (eski) {
        // Boş alanlar tamamlanır; senin notun ve takibin değişmez
        const ek = Object.fromEntries(Object.entries(bilgi).filter(([k, v]) => v && !eski[k as keyof typeof bilgi]))
        if (Object.keys(ek).length) await lzDb.fuarlar.update(eski.id!, { ...ek, updatedAt: Date.now() })
        continue
      }
      const kayit: LzFuar = { ad, sehir: String(f.sehir ?? '').trim() || sehir, baslangic: bas, bitis: bit, ...bilgi, takip: false, createdAt: Date.now() }
      kayit.id = await lzDb.fuarlar.add(kayit)
      mevcut.push(kayit)
      yeni++
    }
  }
  if (hata.length < sehirler.length) localStorage.setItem(KEY_SON, String(Date.now()))
  durum('')
  return { yeni, hata }
}

export function tarihAraligi(f: LzFuar): string {
  const ay = (s: string) => new Date(s + 'T12:00:00').toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })
  const yil = f.baslangic.slice(0, 4)
  return f.bitis && f.bitis !== f.baslangic ? `${ay(f.baslangic)} – ${ay(f.bitis)} ${yil}` : `${ay(f.baslangic)} ${yil}`
}

export function kacGunKaldi(f: LzFuar): number {
  return Math.round((new Date(f.baslangic + 'T12:00:00').getTime() - new Date(bugunStr() + 'T12:00:00').getTime()) / 86400000)
}
