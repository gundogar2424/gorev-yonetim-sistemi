// SABIT YERLER: Kültürel yerler sekmesinde Etkinlikler'in yaninda. Programa gomulu sabit veritabani; gunluk arama yok.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { lzDb } from '../db'
import type { LzSabitIsaret } from '../types'
import { esles } from '../lib/arama'
import { mesafeKm, mesafeYaz } from '../lib/mekan'
import { useMerkez } from '../lib/merkez'
import { MESAFE_KM, MesafeCipleri } from './DahaFazla'
import { SABIT_EK, SABIT_KISISEL, SABIT_TURLER, YOK, acikMi, durumYazi, ucretTuru, useKapak, useSabitYerler, type SabitCip, type SabitYer } from '../lib/sabit'
import { T_BASLIK, T_GOVDE, T_SOLUK } from './ui'

// Varsayilan kulturel kapak: fotograf yoksa ya da yuklenemezse ayni boyda, bosluk kalmaz
export function KulturelKapak({ className }: { className: string }) {
  return (
    <div
      className={`${className} bg-gradient-to-br from-[#F3EADB] to-[#E4D6BD] dark:from-[#2C261F] dark:to-[#3A3228] flex items-center justify-center flex-shrink-0 text-[#8A7654] dark:text-[#B3A998]`}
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
      <div className={`text-[12px] font-semibold ${T_GOVDE}`}>{[km !== undefined ? mesafeYaz(km) : 'Mesafe: Belirtilmemiş', ucretTuru(y)].join(' · ')}</div>
      {(isr?.gittim || isr?.istek || isr?.favori) && (
        <div className="text-[12px] font-semibold text-lz-600">{[isr.favori && '★ Favori', isr.gittim ? 'Gittim' : isr.istek && 'Gitmek istiyorum'].filter(Boolean).join(' · ')}</div>
      )}
    </Link>
  )
}

export function SabitYerListesi({ sehir }: { sehir: string }) {
  const hepsi = useSabitYerler()
  const mz = useMerkez()
  const isaretler = useLiveQuery(() => lzDb.sabitIsaret.toArray(), [], []) ?? []
  const [tur, setTur] = useState('') // '' = Tümü
  const [ek, setEk] = useState<string[]>([])
  const [kisi, setKisi] = useState('')
  const [dkm, setDkm] = useState<number>(MESAFE_KM[0]) // Mekanlarım ile ayni set, baslangic 1 km; secili cipe yeniden basinca kapanir
  const secili = (c: SabitCip) => (c === 'Tümü' ? !tur && !ek.length && !kisi : tur === c || ek.includes(c) || kisi === c)
  const cipBas = (c: SabitCip) => {
    if (c === 'Tümü') {
      setTur('')
      setEk([])
      setKisi('')
    } else if ((SABIT_TURLER as readonly string[]).includes(c)) setTur(tur === c ? '' : c)
    else if ((SABIT_EK as readonly string[]).includes(c)) setEk(ek.includes(c) ? ek.filter((x) => x !== c) : [...ek, c])
    else if ((SABIT_KISISEL as readonly string[]).includes(c)) setKisi(kisi === c ? '' : c)
  }
  const [ara, setAra] = useState('')
  const [sira, setSira] = useState<'yakin' | 'ad'>('yakin')
  const km = (y: SabitYer) => (mz.konum ? mesafeKm(mz.konum, { lat: y.lat, lon: y.lon }) : undefined)
  const sehirdeki = useMemo(() => (hepsi ?? []).filter((y) => y.sehir === sehir || y.il === sehir), [hepsi, sehir])
  const isr = (id: string) => isaretler.find((x) => x.id === id)
  const an = new Date()
  const gorunen = sehirdeki
    .filter((y) => !tur || y.tur === tur)
    .filter((y) => (!ek.includes('MüzeKart Geçerli') || y.mk === true) && (!ek.includes('Ücretsiz') || ucretTuru(y) === 'Ücretsiz') && (!ek.includes('Şu An Açık') || acikMi(y, an) === true))
    .filter((y) => !kisi || (kisi === 'Gitmek İstediklerim' ? !!isr(y.id)?.istek : kisi === 'Gittiklerim' ? !!isr(y.id)?.gittim : !!isr(y.id)?.favori))
    // Mesafe: konum varsa yalnizca o mesafe icindekiler
    .filter((y) => !dkm || !mz.konum || (km(y) ?? 1e9) <= dkm)
    // Yazim hatasini affeden arama: ad, ilce, tur
    .filter((y) => !ara.trim() || esles(ara, `${y.ad} ${y.ilce ?? ''} ${y.tur}`))
    .sort((a, b) => (sira === 'yakin' ? (km(a) ?? 1e9) - (km(b) ?? 1e9) : 0) || a.ad.localeCompare(b.ad, 'tr'))

  return (
    <div className="space-y-3" data-sabit-liste>
      {hepsi !== null && hepsi.length > 0 && (
        <p className={`text-[12px] ${T_SOLUK}`} data-sabit-gomulu>
          81 ilde {hepsi.length.toLocaleString('tr')} sabit yer gömülü
        </p>
      )}
      {/* Tür çipleri yatay kaydirilan tek satir; ek suzgecler ve kisisel listeler ayri satirlarda */}
      <div data-sabit-cipler className="space-y-1.5">
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar -mx-4 px-4" data-sabit-tur-satir>
          {(['Tümü', ...SABIT_TURLER] as SabitCip[]).map((c) => (
          <button key={c} className={`lz-chip flex-shrink-0 whitespace-nowrap !min-h-[48px] text-[13px] ${secili(c) ? 'lz-chip-on' : ''}`} onClick={() => cipBas(c)}>
            {c}
          </button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-1.5 [&>button]:justify-center [&>button]:!px-1 [&>button]:!whitespace-normal [&>button]:leading-tight [&>button]:text-center" data-sabit-ek-satir>
          {(SABIT_EK as readonly SabitCip[]).map((c) => (
          <button key={c} className={`lz-chip flex-shrink-0 whitespace-nowrap !min-h-[48px] text-[13px] ${secili(c) ? 'lz-chip-on' : ''}`} onClick={() => cipBas(c)}>
            {c}
          </button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-1.5 [&>button]:justify-center [&>button]:!px-1 [&>button]:!whitespace-normal [&>button]:leading-tight [&>button]:text-center" data-sabit-kisi-satir>
          {(SABIT_KISISEL as readonly SabitCip[]).map((c) => (
          <button key={c} className={`lz-chip flex-shrink-0 whitespace-nowrap !min-h-[48px] text-[13px] ${secili(c) ? 'lz-chip-on' : ''}`} onClick={() => cipBas(c)}>
            {c}
          </button>
          ))}
        </div>
      </div>
      <MesafeCipleri km={dkm} sec={(k) => setDkm(dkm === k ? 0 : k)} />
      <input className="lz-input w-full" placeholder="Ara: ad, ilçe, tür" value={ara} onChange={(e) => setAra(e.target.value)} data-sabit-ara />
      <div className="grid grid-cols-2 gap-1.5" data-sabit-sira>
        {(
          [
            ['yakin', 'Yakından Uzağa'],
            ['ad', 'Ada Göre']
          ] as const
        ).map(([k, ad]) => (
          <button key={k} className={`lz-chip !min-h-[48px] text-[13px] justify-center ${sira === k ? 'lz-chip-on' : ''}`} onClick={() => setSira(k)}>
            {ad}
          </button>
        ))}
      </div>
      {hepsi === null && <div className={`lz-card p-5 text-center text-sm ${T_GOVDE}`}>Yükleniyor…</div>}
      {hepsi !== null && !sehirdeki.length && <div className={`lz-card p-5 text-center text-sm ${T_GOVDE}`}>{sehir} için kayıtlı sabit yer yok.</div>}
      {sehirdeki.length > 0 && !gorunen.length && <div className={`lz-card p-5 text-center text-sm ${T_GOVDE}`}>Bu seçime uyan yer yok.</div>}
      {gorunen.length > 0 && (
        <p className={`text-[12px] ${T_SOLUK}`}>
          {gorunen.length} yer{dkm && mz.konum ? ` · ${dkm} km içinde` : ''} · {sira === 'ad' ? 'Ada göre sıralı' : mz.konum ? 'Yakından uzağa sıralı' : 'Konum alınınca yakından uzağa sıralanır'}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        {gorunen.slice(0, 200).map((y) => (
          <SabitKart key={y.id} y={y} km={km(y)} isr={isr(y.id)} />
        ))}
      </div>
      {gorunen.length > 200 && <p className={`text-[12px] text-center ${T_SOLUK}`}>İlk 200 yer gösteriliyor; arama ya da süzgeçle daralt.</p>}
    </div>
  )
}
