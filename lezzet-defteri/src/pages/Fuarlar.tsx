// 1.0.325 - FUARLAR: Türkiye fuar takvimi (İstanbul, Ankara, İzmir, Konya…); takip ettiklerin üstte, gün sayacıyla
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { lzDb } from '../db'
import type { LzFuar } from '../types'
import { Header, T_BASLIK, T_GOVDE, T_SOLUK } from '../components/ui'
import { apiAnahtari } from '../lib/ai'
import { esles } from '../lib/arama'
import { disariAc } from '../lib/disariAc'
import { FUAR_SEHIRLERI, bugunStr, fuarlariGuncelle, kacGunKaldi, sonFuarGuncelleme, tarihAraligi } from '../lib/fuar'

const HAFTA = 7 * 86400000

function gunYazi(n: number, f: LzFuar): string {
  if (n > 1) return `${n} gün kaldı`
  if (n === 1) return 'Yarın başlıyor'
  if (f.bitis >= bugunStr()) return 'Şu an açık'
  return 'Bitti'
}

function FuarKart({ f }: { f: LzFuar }) {
  const n = kacGunKaldi(f)
  const yol = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent([f.yer, f.sehir].filter(Boolean).join(', '))}`
  return (
    <div className="lz-card space-y-2" data-fuar>
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <div className={`text-[15.5px] font-bold leading-snug ${T_BASLIK}`}>{f.ad}</div>
          <div className={`text-[13.5px] ${T_GOVDE}`}>{tarihAraligi(f)}</div>
          <div className={`text-[13px] ${T_SOLUK}`}>{[f.yer || 'Yer belirtilmemiş', f.sehir].filter(Boolean).join(' · ')}</div>
          {(f.konu || f.organizator) && <div className={`text-[12.5px] ${T_SOLUK}`}>{[f.konu, f.organizator].filter(Boolean).join(' · ')}</div>}
        </div>
        <span className={`lz-chip !min-h-[32px] text-[12px] flex-shrink-0 ${n <= 14 && f.bitis >= bugunStr() ? 'lz-chip-on' : ''}`}>{gunYazi(n, f)}</span>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <button className={`!min-h-[48px] text-[13.5px] ${f.takip ? 'lz-btn-primary' : 'lz-btn-soft'}`} onClick={() => void lzDb.fuarlar.update(f.id!, { takip: !f.takip, updatedAt: Date.now() })} data-fuar-takip>
          {f.takip ? '★ Takipte' : '☆ Takip et'}
        </button>
        <button className="lz-btn-soft !min-h-[48px] text-[13.5px]" disabled={!f.link} onClick={() => void disariAc(f.link)}>
          {f.link ? 'Fuar sitesi' : 'Site yok'}
        </button>
        <button className="lz-btn-soft !min-h-[48px] text-[13.5px]" onClick={() => void disariAc(yol)}>
          Yol tarifi
        </button>
      </div>
    </div>
  )
}

export default function Fuarlar() {
  const hepsi = useLiveQuery(() => lzDb.fuarlar.toArray(), [], [] as LzFuar[]) ?? []
  const [q, setQ] = useState('')
  const [sehir, setSehir] = useState('')
  const [takip, setTakip] = useState(false)
  const [gecmis, setGecmis] = useState(false)
  const [durum, setDurum] = useState('')
  const [mesaj, setMesaj] = useState('')
  const bugun = bugunStr()

  const guncelle = async () => {
    if (!apiAnahtari()) return setMesaj('Fuarları bulmak için Ayarlar’da yapay zeka anahtarı gerekli.')
    setMesaj('')
    const s = await fuarlariGuncelle(FUAR_SEHIRLERI, setDurum)
    setMesaj(`${s.yeni ? `${s.yeni} yeni fuar eklendi.` : 'Yeni fuar yok.'}${s.hata.length ? ` Aranamayan: ${s.hata.join('; ')}` : ''}`)
  }
  // Haftada bir kendiliğinden yenilenir (sayfa açılınca); takip ettiklerin ve notların korunur
  useEffect(() => {
    if (apiAnahtari() && Date.now() - sonFuarGuncelleme() > HAFTA) void guncelle()
  }, [])

  const sehirler = [...new Set(hepsi.map((f) => f.sehir).filter(Boolean))].sort((a, b) => FUAR_SEHIRLERI.indexOf(a) - FUAR_SEHIRLERI.indexOf(b) || a.localeCompare(b, 'tr'))
  const uyan = hepsi
    .filter((f) => !sehir || f.sehir === sehir)
    .filter((f) => !takip || f.takip)
    .filter((f) => !q.trim() || esles(q, `${f.ad} ${f.konu} ${f.yer} ${f.sehir} ${f.organizator}`))
  const gelecek = uyan.filter((f) => f.bitis >= bugun).sort((a, b) => a.baslangic.localeCompare(b.baslangic))
  const biten = uyan.filter((f) => f.bitis < bugun && f.takip).sort((a, b) => b.baslangic.localeCompare(a.baslangic))
  // Aylara göre
  const aylar = new Map<string, LzFuar[]>()
  for (const f of gelecek) {
    const k = new Date(f.baslangic + 'T12:00:00').toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' })
    aylar.set(k, [...(aylar.get(k) ?? []), f])
  }
  const son = sonFuarGuncelleme()

  return (
    <div>
      <Header title="Fuarlar" subtitle={`${hepsi.filter((f) => f.bitis >= bugun).length} yaklaşan fuar`} back>
        <input className="lz-arama !pl-4" placeholder="Ara: mobilya, ev tekstili, gıda…" value={q} onChange={(e) => setQ(e.target.value)} data-fuar-ara />
      </Header>
      <div className="px-4 pt-1 space-y-3 pb-8">
        <div className="grid grid-cols-2 gap-2">
          <button className={`lz-chip !min-h-[48px] justify-center ${!takip ? 'lz-chip-on' : ''}`} onClick={() => setTakip(false)}>
            Hepsi
          </button>
          <button className={`lz-chip !min-h-[48px] justify-center ${takip ? 'lz-chip-on' : ''}`} onClick={() => setTakip(true)}>
            ★ Takip ettiklerim {hepsi.filter((f) => f.takip && f.bitis >= bugun).length || ''}
          </button>
        </div>
        {sehirler.length > 0 && (
          <div className="flex flex-wrap gap-1.5" data-fuar-sehir>
            {sehirler.map((s) => (
              <button key={s} className={`lz-chip !min-h-[44px] text-[13.5px] ${sehir === s ? 'lz-chip-on' : ''}`} onClick={() => setSehir(sehir === s ? '' : s)}>
                {s} <span className="ml-1 opacity-70">{hepsi.filter((f) => f.sehir === s && f.bitis >= bugun).length}</span>
              </button>
            ))}
          </div>
        )}
        <div className="lz-card space-y-2">
          <button className="lz-btn-primary w-full !min-h-[48px]" disabled={!!durum} onClick={() => void guncelle()} data-fuar-guncelle>
            {durum || 'Fuar takvimini güncelle'}
          </button>
          <p className={`text-[12px] ${T_SOLUK}`}>
            {FUAR_SEHIRLERI.join(', ')} fuarları internetten bulunur, haftada bir kendiliğinden yenilenir.
            {son ? ` Son güncelleme: ${new Date(son).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })}.` : ''} Tarihler değişebilir; gitmeden fuarın sitesinden kontrol et.
          </p>
          {mesaj && <p className={`text-[13px] ${T_GOVDE}`}>{mesaj}</p>}
        </div>
        {!gelecek.length && !durum && <div className={`lz-card text-center text-sm ${T_SOLUK}`}>{hepsi.length ? 'Bu seçime uyan fuar yok.' : 'Henüz fuar yok. “Fuar takvimini güncelle”ye dokun.'}</div>}
        {[...aylar.entries()].map(([ay, l]) => (
          <div key={ay} className="space-y-2">
            <div className={`text-[13px] font-bold uppercase tracking-wide pt-1 ${T_SOLUK}`}>{ay}</div>
            {l.map((f) => (
              <FuarKart key={f.id} f={f} />
            ))}
          </div>
        ))}
        {biten.length > 0 && (
          <>
            <button className="lz-btn-soft w-full !min-h-[48px] text-[14px]" onClick={() => setGecmis(!gecmis)}>
              {gecmis ? 'Geçmişi gizle' : `Takip ettiğin geçmiş fuarlar (${biten.length})`}
            </button>
            {gecmis && biten.map((f) => <FuarKart key={f.id} f={f} />)}
          </>
        )}
      </div>
    </div>
  )
}

// Ana sayfa: takip ettiğin ve 14 gün içinde başlayan / şu an açık fuarlar
export function YaklasanFuarlar() {
  const bugun = bugunStr()
  const l = (useLiveQuery(() => lzDb.fuarlar.toArray(), [], [] as LzFuar[]) ?? []).filter((f) => f.takip && f.bitis >= bugun && kacGunKaldi(f) <= 14).sort((a, b) => a.baslangic.localeCompare(b.baslangic))
  if (!l.length) return null
  return (
    <Link to="/fuarlar" className="lz-card block space-y-1" data-yaklasan-fuar>
      <div className={`text-[14px] font-semibold ${T_BASLIK}`}>Yaklaşan fuarların</div>
      {l.slice(0, 3).map((f) => (
        <div key={f.id} className={`text-[13.5px] ${T_GOVDE}`}>
          <b>{f.ad}</b> · {gunYazi(kacGunKaldi(f), f)} · {f.sehir}
        </div>
      ))}
    </Link>
  )
}
