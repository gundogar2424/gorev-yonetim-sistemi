// SABIT YER DETAYI: tek kaydirmali sayfa. Isaretler (Gitmek istiyorum, Gittim, not) telefonda saklanir; harcama yok.
import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { lzDb } from '../db'
import { disariAc } from '../lib/disariAc'
import { mesafeKm, mesafeYaz } from '../lib/mekan'
import { useMerkez } from '../lib/merkez'
import { geziOku } from '../lib/geziPlan'
import { YOK, durumYazi, isaretYaz, planaEkle, saatYazi, useSabitYerler, type SabitYer } from '../lib/sabit'
import { DURUM_RENK, SabitKapak } from '../components/SabitYerler'
import { Header, Sheet, T_BASLIK, T_GOVDE, T_SOLUK, Toast, useToast } from '../components/ui'

const bugun = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default function SabitDetay() {
  const { id = '' } = useParams()
  const liste = useSabitYerler()
  const y = liste?.find((x) => x.id === id)
  const isr = useLiveQuery(() => lzDb.sabitIsaret.get(id), [id])
  const mz = useMerkez()
  const [toast, goster] = useToast()
  const [planAc, setPlanAc] = useState(false)
  const [not, setNot] = useState<string | null>(null)

  if (liste === null) return <Header title="Yükleniyor…" back />
  if (!y)
    return (
      <div>
        <Header title="Sabit yer" back />
        <div className={`mx-4 lz-card p-5 text-sm ${T_GOVDE}`}>Bu yer bulunamadı.</div>
      </div>
    )
  const d = durumYazi(y)
  const k = mz.konum ? mesafeKm(mz.konum, { lat: y.lat, lon: y.lon }) : undefined
  const harita = `https://www.google.com/maps/search/?api=1&query=${y.lat},${y.lon}`
  const yol = `https://www.google.com/maps/dir/?api=1&destination=${y.lat},${y.lon}`
  const satir = (ad: string, deger: string | undefined) => (
    <div>
      <b>{ad}:</b> {deger || YOK}
    </div>
  )
  const ekle = (mod: 'kultur' | 'gezi') => {
    const r = planaEkle(y, mod)
    setPlanAc(false)
    goster(`${mod === 'kultur' ? 'Kültürel yerler' : 'Gezimi Planla'} planına eklendi · ${r.saat}${r.durum === 'kapali' ? ' · O saatte kapalı' : ''}`)
  }
  const planVar = (m: 'kultur' | 'gezi') => !!geziOku(m).plan

  return (
    <div>
      <Header title={y.ad} subtitle={[y.tur, y.sehir].join(' · ')} back />
      <div className="px-4 pb-10 space-y-3" data-sabit-detay>
        <div className="relative">
          <SabitKapak y={y} className="w-full aspect-[16/9] rounded-2xl" />
          <span className="absolute left-2 top-2 text-[12px] font-bold px-2 py-0.5 rounded-md bg-black/60 text-white">{y.tur}</span>
          {y.mk && <span className="absolute right-2 top-2 text-[12px] font-bold px-2 py-0.5 rounded-md bg-lz-600 text-white">MüzeKart</span>}
        </div>
        <h1 className={`lz-baslik font-bold text-[21px] leading-tight ${T_BASLIK}`}>{y.ad}</h1>
        {y.restorasyon ? (
          <div className="text-[13.5px] font-bold px-2 py-1 rounded-md bg-amber-300 text-[#3A2A00] inline-block">Kapalı / Restorasyonda</div>
        ) : (
          <div className={`text-[14px] font-semibold ${DURUM_RENK[d.renk]}`} data-sabit-durum>
            {d.yazi}
          </div>
        )}
        <div className={`lz-card p-3.5 text-[13.5px] space-y-1 ${T_GOVDE}`} data-sabit-bilgi>
          {satir('Tür', y.tur)}
          {satir('Şehir', y.sehir)}
          {satir('İlçe', y.ilce)}
          {satir('Mesafe', k !== undefined ? mesafeYaz(k) : undefined)}
          {satir('Adres', y.adres)}
          {satir('Çalışma saatleri', saatYazi(y))}
          {satir('Giriş ücreti', y.ucret)}
          {satir('MüzeKart', y.mk ? 'Geçerli' : undefined)}
          {satir('Açıklama', y.acik)}
          {satir('Telefon', y.tel)}
          <div>
            <b>Web sitesi:</b>{' '}
            {y.web ? (
              <button className="text-lz-600 underline break-all text-left" onClick={() => void disariAc(y.web!)}>
                {y.web.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
              </button>
            ) : (
              YOK
            )}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button className="lz-btn-soft !min-h-[48px]" onClick={() => void disariAc(harita)} data-sabit-harita>
            Haritada aç
          </button>
          <button className="lz-btn-soft !min-h-[48px]" onClick={() => void disariAc(yol)} data-sabit-yol>
            Yol tarifi
          </button>
          {y.tel && (
            <a className="lz-btn-soft !min-h-[48px] col-span-2" href={`tel:${y.tel.replace(/\s/g, '')}`}>
              Ara · {y.tel}
            </a>
          )}
        </div>
        <div className="grid grid-cols-3 gap-2" data-sabit-isaret>
          <button
            className={`${isr?.istek ? 'lz-btn-primary' : 'lz-btn-soft'} !min-h-[52px] !px-2 text-[13px] leading-tight`}
            onClick={() => void isaretYaz(y.id, { istek: !isr?.istek })}
            data-sabit-istek
          >
            Gitmek istiyorum
          </button>
          <button
            className={`${isr?.gittim ? 'lz-btn-primary' : 'lz-btn-soft'} !min-h-[52px] !px-2 text-[13px] leading-tight`}
            onClick={() => void isaretYaz(y.id, isr?.gittim ? { gittim: false } : { gittim: true, gittimTarih: bugun(), istek: false })}
            data-sabit-gittim
          >
            Gittim
          </button>
          <button
            className="lz-btn-soft !min-h-[52px] !px-2 text-[13px] leading-tight"
            onClick={() => (y.restorasyon ? goster('Kapalı / Restorasyonda: plana eklenemez') : setPlanAc(true))}
            data-sabit-plan
          >
            Plana ekle
          </button>
        </div>
        <div className="lz-card p-3.5 space-y-2">
          <div className="lz-label">Notum</div>
          <textarea
            className="lz-input w-full min-h-[70px]"
            placeholder="Not ekle"
            value={not ?? isr?.not ?? ''}
            onChange={(e) => setNot(e.target.value)}
            onBlur={() => not !== null && void isaretYaz(y.id, { not: not.trim() || undefined })}
            data-sabit-not
          />
        </div>
        <p className={`text-[11.5px] ${T_SOLUK}`}>Kaynak: Wikidata / Wikimedia Commons. Bilinmeyen bilgiler “{YOK}” yazar.</p>
      </div>
      <Sheet open={planAc} onClose={() => setPlanAc(false)} title="Hangi plana eklensin?">
        <div className="space-y-2" data-sabit-plan-sec>
          {d.renk === 'kirmizi' && <p className="text-[13px] font-semibold text-red-600 dark:text-red-400">Uyarı: {d.yazi}. Plan saatinde açık mı diye bakılacak.</p>}
          <button className="lz-btn-primary w-full !min-h-[48px]" onClick={() => ekle('kultur')} data-sabit-plan-kultur>
            Kültürel yerler planı{planVar('kultur') ? '' : ' (yeni)'}
          </button>
          <button className="lz-btn-soft w-full !min-h-[48px]" onClick={() => ekle('gezi')} data-sabit-plan-gezi>
            Gezimi Planla{planVar('gezi') ? '' : ' (yeni)'}
          </button>
        </div>
      </Sheet>
      <Toast text={toast} />
    </div>
  )
}

export type { SabitYer }
