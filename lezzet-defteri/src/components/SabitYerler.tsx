// SABIT YERLER: Kültürel yerler sekmesinde Etkinlikler'in yaninda. Programa gomulu sabit veritabani; gunluk arama yok.
import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { lzDb } from '../db'
import type { LzSabitIsaret } from '../types'
import { esles } from '../lib/arama'
import { mesafeKm, mesafeYaz } from '../lib/mekan'
import { useMerkez } from '../lib/merkez'
import { MESAFE_KM, MesafeCipleri } from './DahaFazla'
import { SABIT_TURLER, TUR_BASLIK, sabitYerEkle, useGomuluSayisi, YOK, acikMi, durumYazi, ucretTuru, useKapak, useSabitYerler, type SabitYer } from '../lib/sabit'
import { Sheet, T_BASLIK, T_GOVDE, T_SOLUK } from './ui'
import { ILLER, sehrinIli } from '../lib/etkinlik'

// Varsayilan kulturel kapak: fotograf yoksa ya da yuklenemezse ayni boyda, bosluk kalmaz
export function KulturelKapak({ className }: { className: string }) {
  return (
    <div
      className={`${className} bg-gradient-to-br from-[#F3EADB] to-[#E4D6BD] dark:from-[#2C261F] dark:to-[#1A1712] flex items-center justify-center flex-shrink-0 text-[#8A7654] dark:text-[#B3A998]`}
      data-kulturel-kapak
    >
      <svg viewBox="0 0 48 48" className="w-1/4 h-1/2 max-w-[56px] max-h-[56px]" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round">
        <path d="M6 18 24 8l18 10H6Z" />
        <path d="M10 22v14M19 22v14M29 22v14M38 22v14" />
        <path d="M6 40h36" />
      </svg>
    </div>
  )
}

export function SabitFoto({ url, className }: { url?: string; className: string }) {
  // Ilk acilista indirilir ve onbellege alinir; internet yoksa onbellekten, o da yoksa varsayilan kulturel kapak
  const src = useKapak(url)
  const [hata, setHata] = useState('')
  if (!src || hata === src) return <KulturelKapak className={className} />
  return <img src={src} alt="" loading="lazy" decoding="async" onError={() => setHata(src)} className={`${className} object-cover flex-shrink-0`} />
}
export function SabitKapak({ y, className }: { y: SabitYer; className: string }) {
  return <SabitFoto url={y.foto} className={className} />
}

export const DURUM_RENK = {
  yesil: 'text-emerald-700 dark:text-emerald-300',
  kirmizi: 'text-red-600 dark:text-red-400',
  sari: 'text-amber-700 dark:text-amber-300',
  soluk: T_SOLUK
}
const ROZET_RENK = { yesil: 'bg-emerald-700 text-white', kirmizi: 'bg-red-700 text-white', sari: 'bg-amber-300 text-[#3A2A00]', soluk: '' }

// Kapak ustundeki rozetler: tur, MüzeKart, Şu An Açık / Kapalı / Bugün Kapalı ya da sari Kapalı / Restorasyonda
export function KapakRozetleri({ y, buyuk = false }: { y: SabitYer; buyuk?: boolean }) {
  const d = durumYazi(y)
  const r = `font-bold rounded-md ${buyuk ? 'text-[12px] px-2 py-0.5' : 'text-[11px] px-1.5 py-0.5'}`
  return (
    <>
      <span className={`absolute left-1.5 top-1.5 bg-black/60 text-white ${r}`}>{y.tur}</span>
      {y.mk && <span className={`absolute right-1.5 top-1.5 bg-lz-600 text-white ${r}`}>MüzeKart</span>}
      {d.renk !== 'soluk' && (
        <span className={`absolute left-1.5 bottom-1.5 ${ROZET_RENK[d.renk]} ${r}`} data-durum-rozet>
          {d.yazi}
        </span>
      )}
    </>
  )
}

export function SabitKart({ y, km, isr }: { y: SabitYer; km?: number; isr?: LzSabitIsaret }) {
  return (
    <Link to={`/sabit/${y.id}`} className="lz-card p-2.5 flex flex-col gap-1.5 min-w-0" data-sabit-kart>
      <div className="relative">
        <SabitKapak y={y} className="w-full aspect-[16/9] rounded-[10px]" />
        <KapakRozetleri y={y} />
      </div>
      <div className={`lz-baslik font-semibold text-[14.5px] leading-snug line-clamp-2 ${T_BASLIK}`}>{y.ad}</div>
      <div className={`text-[12px] ${T_SOLUK}`}>{[y.tur, y.ilce || YOK].join(' · ')}</div>
      {y.elle && <div className="text-[12px] font-semibold text-lz-600">Senin eklediğin sabit yer</div>}
      <div className={`text-[12px] font-semibold ${T_GOVDE}`}>{[km !== undefined ? mesafeYaz(km) : 'Mesafe: Belirtilmemiş', ucretTuru(y)].join(' · ')}</div>
      {(isr?.gittim || isr?.istek || isr?.favori) && (
        <div className="text-[12px] font-semibold text-lz-600">{[isr.favori && '★ Favori', isr.gittim ? 'Gittim' : isr.istek && 'Gitmek istiyorum'].filter(Boolean).join(' · ')}</div>
      )}
    </Link>
  )
}

// KATEGORI BASLIKLARI: her tur ayri baslik, alt alta; o listede kac yer oldugu yazar (0 olan da gorunur).
// Basliga dokununca yalnizca o kategorinin listesi acilir; tekrar dokununca kapanir. Harita panelinde de ayni basliklar.
export function KategoriBasliklari({ yerler, kart, ilkAcik = '' }: { yerler: SabitYer[]; kart: (y: SabitYer) => ReactNode; ilkAcik?: string }) {
  const [acik, setAcik] = useState(ilkAcik)
  return (
    <div className="space-y-2" data-kategori-basliklar>
      {SABIT_TURLER.map((t) => {
        const l = yerler.filter((y) => y.tur === t)
        const ac = acik === t
        return (
          <div key={t} className="space-y-2">
            <button
              className={`w-full lz-card !min-h-[48px] px-3.5 py-2.5 flex items-center gap-2 text-left ${ac ? 'ring-2 ring-lz-500' : ''}`}
              onClick={() => setAcik(ac ? '' : t)}
              aria-expanded={ac}
              data-kategori={t}
            >
              <span className={`flex-1 font-semibold text-[15px] ${l.length ? T_BASLIK : T_SOLUK}`}>
                {TUR_BASLIK[t] ?? t} ({l.length})
              </span>
              <span className={`text-[13px] ${T_SOLUK}`}>{ac ? '▲' : '▼'}</span>
            </button>
            {ac && l.length > 0 && <div className="grid grid-cols-2 gap-3">{l.slice(0, 200).map(kart)}</div>}
            {ac && l.length > 200 && <p className={`text-[12px] text-center ${T_SOLUK}`}>İlk 200 yer gösteriliyor; arama ya da süzgeçle daralt.</p>}
            {ac && !l.length && <p className={`text-[12.5px] px-1 ${T_SOLUK}`}>Bu kategoride yer yok.</p>}
          </div>
        )
      })}
    </div>
  )
}

const EK_SUZGEC = ['MüzeKart Geçerli', 'Ücretsiz', 'Şu An Açık', 'Gitmek İstediklerim', 'Gittiklerim', 'Favoriler'] as const
const KEY_BILGI = 'lz-sabit-bilgi-sayac'

export function SabitYerListesi({ sehir }: { sehir: string }) {
  const hepsi = useSabitYerler()
  const gomuluSayi = useGomuluSayisi()
  const mz = useMerkez()
  const isaretler = useLiveQuery(() => lzDb.sabitIsaret.toArray(), [], []) ?? []
  // 1.0.333: Bölümlerim'deki Müzeler / Tarihi yerler… kartından gelindiyse o başlık açık gelir (bir kez)
  const [ilkAcik] = useState(() => (() => {
    try {
      const v = sessionStorage.getItem('lz-sabit-kat')
      sessionStorage.removeItem('lz-sabit-kat')
      return v
    } catch {
      return null
    }
  })() ?? '')
  const [ek, setEk] = useState<string[]>([]) // ek suzgecler birlikte secilebilir; biri digerini silmez
  const [yakinda, setYakinda] = useState(false) // GPS / Yakınında modu: mesafe cipleri yalnizca burada
  const [dkm, setDkm] = useState<number>(MESAFE_KM[0])
  const [ara, setAra] = useState('')
  const [sira, setSira] = useState<'yakin' | 'ad'>('yakin')
  const [ekleAc, setEkleAc] = useState(false)
  // Ilk 3 giriste: "Burası gömülü listedir…"
  const [bilgi] = useState(() => {
    try {
      const n = Number(localStorage.getItem(KEY_BILGI) || 0) + 1
      localStorage.setItem(KEY_BILGI, String(n))
      return n <= 3
    } catch {
      return true
    }
  })
  const km = (y: SabitYer) => (mz.konum ? mesafeKm(mz.konum, { lat: y.lat, lon: y.lon }) : undefined)
  const isr = (id: string) => isaretler.find((x) => x.id === id)
  const an = new Date()
  // Şehir seçiliyken o sehrin tamami (mesafe ile suzulmez); Yakınında modunda GPS'e gore secili mesafe icinde
  const kaynak = useMemo(
    () => (hepsi ?? []).filter((y) => (yakinda ? !!mz.konum && mesafeKm(mz.konum, { lat: y.lat, lon: y.lon }) <= dkm : y.sehir === sehir || y.il === sehir)),
    [hepsi, sehir, yakinda, dkm, mz.konum?.lat, mz.konum?.lon]
  )
  const gorunen = kaynak
    .filter((y) => (!ek.includes('MüzeKart Geçerli') || y.mk === true) && (!ek.includes('Ücretsiz') || ucretTuru(y) === 'Ücretsiz') && (!ek.includes('Şu An Açık') || acikMi(y, an) === true))
    .filter((y) => (!ek.includes('Gitmek İstediklerim') || !!isr(y.id)?.istek) && (!ek.includes('Gittiklerim') || !!isr(y.id)?.gittim) && (!ek.includes('Favoriler') || !!isr(y.id)?.favori))
    // Yazim hatasini affeden arama: ad, ilce, tur
    .filter((y) => !ara.trim() || esles(ara, `${y.ad} ${y.ilce ?? ''} ${y.tur}`))
    .sort((a, b) => (sira === 'yakin' ? (km(a) ?? 1e9) - (km(b) ?? 1e9) : 0) || a.ad.localeCompare(b.ad, 'tr'))
  const mesireSayi = (hepsi ?? []).filter((y) => !y.elle && y.tur === 'Mesire Alanı').length

  return (
    <div className="space-y-3" data-sabit-liste>
      {gomuluSayi > 0 && (
        <p className={`text-[12px] ${T_SOLUK}`} data-sabit-gomulu>
          81 ilde {gomuluSayi.toLocaleString('tr')} sabit yer gömülü · {mesireSayi.toLocaleString('tr')} tanesi Mesire Alanı
        </p>
      )}
      {bilgi && (
        <p className={`text-[12px] ${T_SOLUK}`} data-sabit-bilgi-yazi>
          Burası gömülü listedir, senin kaydettiğin kültürel mekanlar Kayıtlı kültürel mekanlarım düğmesindedir.
        </p>
      )}
      <input className="lz-input w-full" placeholder="Ara: ad, ilçe, tür" value={ara} onChange={(e) => setAra(e.target.value)} data-sabit-ara />
      {/* Ek suzgecler basliklarin ustunde ayri satirda; hepsi birlikte secilebilir */}
      <div className="grid grid-cols-3 gap-1.5 [&>button]:justify-center [&>button]:!px-1 [&>button]:!whitespace-normal [&>button]:leading-tight [&>button]:text-center" data-sabit-ek-satir>
        {EK_SUZGEC.map((c) => (
          <button key={c} className={`lz-chip !min-h-[48px] text-[12.5px] ${ek.includes(c) ? 'lz-chip-on' : ''}`} onClick={() => setEk(ek.includes(c) ? ek.filter((x) => x !== c) : [...ek, c])}>
            {c}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-1.5" data-sabit-sira>
        <button className={`lz-chip !min-h-[48px] text-[12.5px] justify-center ${yakinda ? 'lz-chip-on' : ''}`} onClick={() => setYakinda(!yakinda)} data-sabit-yakinda>
          Yakınında
        </button>
        {(
          [
            ['yakin', 'Yakından Uzağa'],
            ['ad', 'Ada Göre']
          ] as const
        ).map(([k, ad]) => (
          <button key={k} className={`lz-chip !min-h-[48px] text-[12.5px] justify-center !px-1 !whitespace-normal leading-tight ${sira === k ? 'lz-chip-on' : ''}`} onClick={() => setSira(k)}>
            {ad}
          </button>
        ))}
      </div>
      {/* Mesafe cipleri yalnizca Yakınında / GPS modunda; Şehir seçiliyken liste o sehrin tamami */}
      {yakinda && <MesafeCipleri km={dkm} sec={setDkm} />}
      {yakinda && !mz.konum && <div className={`lz-card p-4 text-center text-sm ${T_GOVDE}`}>Konum alınamadı; Yakınında için konum gerekir.</div>}
      {hepsi === null && <div className={`lz-card p-5 text-center text-sm ${T_GOVDE}`}>Yükleniyor…</div>}
      {hepsi !== null && (
        <p className={`text-[12px] ${T_SOLUK}`}>
          {gorunen.length} yer · {yakinda ? `${dkm} km içinde` : sehir} · {sira === 'ad' ? 'Ada göre sıralı' : mz.konum ? 'Yakından uzağa sıralı' : 'Konum alınınca yakından uzağa sıralanır'}
        </p>
      )}
      {hepsi !== null && <KategoriBasliklari ilkAcik={ilkAcik} yerler={gorunen} kart={(y) => <SabitKart key={y.id} y={y} km={km(y)} isr={isr(y.id)} />} />}
      <button className="lz-btn-soft w-full !min-h-[48px] text-[14px]" onClick={() => setEkleAc(true)} data-sabit-eksik-ekle>
        + Eksik sabit yeri ekle
      </button>
      <EksikSabitYer ac={ekleAc} kapat={() => setEkleAc(false)} sehir={sehir} />
    </div>
  )
}

// EKSIK SABIT YERI EKLE: ad, sehir, ilce, tur (Mesire Alanı dahil), adres ve konum. "Senin eklediğin sabit yer" olarak kaydedilir.
function EksikSabitYer({ ac, kapat, sehir }: { ac: boolean; kapat: () => void; sehir: string }) {
  const mz = useMerkez()
  const [f, setF] = useState({ ad: '', sehir, ilce: '', tur: 'Mesire Alanı', adres: '', konum: '' })
  const [mesaj, setMesaj] = useState('')
  const kutu = (ad: string, k: 'ad' | 'ilce' | 'adres' | 'konum', ipucu = '') => (
    <label className={`block text-[13px] font-semibold ${T_BASLIK}`}>
      {ad}
      <input className="lz-input w-full mt-1 font-normal" placeholder={ipucu} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} data-eksik={k} />
    </label>
  )
  const kaydet = async () => {
    const m = f.konum.match(/(-?\d+(?:[.,]\d+)?)\s*[,;\s]\s*(-?\d+(?:[.,]\d+)?)/)
    const lat = m ? Number(m[1].replace(',', '.')) : NaN
    const lon = m ? Number(m[2].replace(',', '.')) : NaN
    if (!f.ad.trim()) return setMesaj('Ad yaz.')
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return setMesaj('Konum yaz (enlem, boylam) ya da “Bulunduğum konum”a bas.')
    const r = await sabitYerEkle({ ad: f.ad.trim(), tur: f.tur, il: sehrinIli(f.sehir), sehir: f.sehir, ilce: f.ilce.trim() || undefined, adres: f.adres.trim() || undefined, lat, lon })
    setMesaj(r.mesaj)
    if (r.ok) {
      setF({ ad: '', sehir, ilce: '', tur: 'Mesire Alanı', adres: '', konum: '' })
      setTimeout(() => {
        setMesaj('')
        kapat()
      }, 1200)
    }
  }
  return (
    <Sheet open={ac} onClose={kapat} title="Eksik sabit yeri ekle">
      <div className="space-y-2.5" data-eksik-form>
        {kutu('Ad', 'ad', 'örnek: Çark Deresi Mesire Alanı')}
        <label className={`block text-[13px] font-semibold ${T_BASLIK}`}>
          Şehir
          <select className="lz-input w-full mt-1 font-normal" value={f.sehir} onChange={(e) => setF({ ...f, sehir: e.target.value })} data-eksik="sehir">
            {ILLER.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        {kutu('İlçe', 'ilce')}
        <label className={`block text-[13px] font-semibold ${T_BASLIK}`}>
          Tür
          <select className="lz-input w-full mt-1 font-normal" value={f.tur} onChange={(e) => setF({ ...f, tur: e.target.value })} data-eksik="tur">
            {SABIT_TURLER.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        {kutu('Adres', 'adres')}
        {kutu('Konum (enlem, boylam)', 'konum', 'örnek: 40.7569, 30.3783')}
        {mz.konum && (
          <button className="lz-btn-soft w-full !min-h-[48px] text-[13.5px]" onClick={() => setF({ ...f, konum: `${mz.konum!.lat.toFixed(6)}, ${mz.konum!.lon.toFixed(6)}` })} data-eksik-konumum>
            Bulunduğum konum
          </button>
        )}
        {mesaj && <p className={`text-[13px] font-semibold ${T_GOVDE}`}>{mesaj}</p>}
        <button className="lz-btn-primary w-full !min-h-[48px]" onClick={() => void kaydet()} data-eksik-kaydet>
          Kaydet
        </button>
      </div>
    </Sheet>
  )
}
