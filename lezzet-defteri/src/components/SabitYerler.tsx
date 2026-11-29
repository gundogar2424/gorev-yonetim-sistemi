// SABIT YERLER: Kültürel yerler sekmesinde Etkinlikler'in yaninda. Programa gomulu sabit veritabani; gunluk arama yok.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { lzDb } from '../db'
import { mesafeKm, mesafeYaz } from '../lib/mekan'
import { useMerkez } from '../lib/merkez'
import { SABIT_CIPLER, YOK, acikMi, durumYazi, useKapak, useSabitYerler, type SabitCip, type SabitYer } from '../lib/sabit'
import { T_BASLIK, T_GOVDE, T_SOLUK, Thumb } from './ui'

const kucuk = (s: string) => s.toLocaleLowerCase('tr')

export function SabitKapak({ y, className }: { y: SabitYer; className: string }) {
  // Ilk acilista indirilir ve onbellege alinir; internet yoksa onbellekten, o da yoksa ayni boyutta varsayilan kapak
  const src = useKapak(y.foto)
  return <Thumb src={src} className={className} />
}

export const DURUM_RENK = {
  yesil: 'text-emerald-700 dark:text-emerald-300',
  kirmizi: 'text-red-600 dark:text-red-400',
  sari: 'text-amber-700 dark:text-amber-300',
  soluk: T_SOLUK
}

export function SabitYerListesi({ sehir }: { sehir: string }) {
  const hepsi = useSabitYerler()
  const mz = useMerkez()
  const isaretler = useLiveQuery(() => lzDb.sabitIsaret.toArray(), [], []) ?? []
  const [cip, setCip] = useState<SabitCip>('Tümü')
  const [ara, setAra] = useState('')
  const km = (y: SabitYer) => (mz.konum ? mesafeKm(mz.konum, { lat: y.lat, lon: y.lon }) : undefined)
  const sehirdeki = useMemo(() => (hepsi ?? []).filter((y) => y.sehir === sehir || y.il === sehir), [hepsi, sehir])
  const an = new Date()
  const q = kucuk(ara.trim())
  const gorunen = sehirdeki
    .filter((y) => {
      if (cip === 'Tümü') return true
      if (cip === 'MüzeKart Geçerli') return y.mk === true
      if (cip === 'Ücretsiz') return !!y.ucret && kucuk(y.ucret).includes('ücretsiz')
      if (cip === 'Şu An Açık') return acikMi(y, an) === true
      if (cip === 'Ören Yeri') return y.tur === 'Ören Yeri' || y.tur === 'Antik Kent'
      return y.tur === cip
    })
    .filter((y) => !q || [y.ad, y.ilce ?? '', y.tur].some((x) => kucuk(x).includes(q)))
    .sort((a, b) => (km(a) ?? 1e9) - (km(b) ?? 1e9) || a.ad.localeCompare(b.ad, 'tr'))

  return (
    <div className="space-y-3" data-sabit-liste>
      <div className="flex flex-wrap gap-1.5" data-sabit-cipler>
        {SABIT_CIPLER.map((c) => (
          <button key={c} className={`lz-chip !min-h-[48px] text-[13px] ${cip === c ? 'lz-chip-on' : ''}`} onClick={() => setCip(c)}>
            {c}
          </button>
        ))}
      </div>
      <input className="lz-input w-full" placeholder="Ara: ad, ilçe, tür" value={ara} onChange={(e) => setAra(e.target.value)} data-sabit-ara />
      {hepsi === null && <div className={`lz-card p-5 text-center text-sm ${T_GOVDE}`}>Yükleniyor…</div>}
      {hepsi !== null && !sehirdeki.length && <div className={`lz-card p-5 text-center text-sm ${T_GOVDE}`}>{sehir} için kayıtlı sabit yer yok.</div>}
      {sehirdeki.length > 0 && !gorunen.length && <div className={`lz-card p-5 text-center text-sm ${T_GOVDE}`}>Bu seçime uyan yer yok.</div>}
      {gorunen.length > 0 && (
        <p className={`text-[12px] ${T_SOLUK}`}>
          {gorunen.length} yer · {mz.konum ? 'Yakından uzağa sıralı' : 'Konum alınınca yakından uzağa sıralanır'}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        {gorunen.slice(0, 200).map((y) => {
          const d = durumYazi(y, an)
          const k = km(y)
          const isr = isaretler.find((x) => x.id === y.id)
          return (
            <Link key={y.id} to={`/sabit/${y.id}`} className="lz-card p-2.5 flex flex-col gap-1.5 min-w-0" data-sabit-kart>
              <div className="relative">
                <SabitKapak y={y} className="w-full aspect-[16/9] rounded-[10px]" />
                <span className="absolute left-1.5 top-1.5 text-[11px] font-bold px-1.5 py-0.5 rounded-md bg-black/60 text-white">{y.tur}</span>
                {y.mk && <span className="absolute right-1.5 top-1.5 text-[11px] font-bold px-1.5 py-0.5 rounded-md bg-lz-600 text-white">MüzeKart</span>}
              </div>
              <div className={`lz-baslik font-semibold text-[14.5px] leading-snug line-clamp-2 ${T_BASLIK}`}>{y.ad}</div>
              <div className={`text-[12px] ${T_SOLUK}`}>{[y.tur, y.ilce || YOK, k !== undefined ? mesafeYaz(k) : ''].filter(Boolean).join(' · ')}</div>
              {y.restorasyon ? (
                <div className="text-[12px] font-bold px-1.5 py-0.5 rounded-md bg-amber-300 text-[#3A2A00] self-start">Kapalı / Restorasyonda</div>
              ) : (
                <div className={`text-[12px] font-semibold ${DURUM_RENK[d.renk]}`}>{d.yazi}</div>
              )}
              {(isr?.gittim || isr?.istek) && <div className="text-[12px] font-semibold text-lz-600">{isr.gittim ? 'Gittim' : 'Gitmek istiyorum'}</div>}
            </Link>
          )
        })}
      </div>
      {gorunen.length > 200 && <p className={`text-[12px] text-center ${T_SOLUK}`}>İlk 200 yer gösteriliyor; arama ya da süzgeçle daralt.</p>}
    </div>
  )
}
