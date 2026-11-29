// SABIT YER DETAYI: tek kaydirmali sayfa. Isaretler (Gitmek istiyorum, Gittim, Favori, not, ziyaretler) telefonda saklanir.
import { useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { lzDb } from '../db'
import { disariAc } from '../lib/disariAc'
import { mesafeKm, mesafeYaz } from '../lib/mekan'
import { useMerkez } from '../lib/merkez'
import { geziOku } from '../lib/geziPlan'
import { fotoOku } from '../lib/image'
import { tlYaz, tutarOku } from '../lib/harcama'
import { dosyaPaylas, sabitHtml } from '../lib/paylas'
import { OLANAKLAR, YOK, aktifSaat, durumYazi, evetHayir, isaretYaz, kapanmayaKalan, planaEkle, saatYazi, tekSaatYazi, useSabitYerler, yakindakiler } from '../lib/sabit'
import { DURUM_RENK, KapakRozetleri, SabitFoto, SabitKapak } from '../components/SabitYerler'
import { Header, Sheet, T_BASLIK, T_GOVDE, T_SOLUK, Toast, useToast } from '../components/ui'

const bugun = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const GUN_AD = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi']

export default function SabitDetay() {
  const { id = '' } = useParams()
  const liste = useSabitYerler()
  const y = liste?.find((x) => x.id === id)
  const isr = useLiveQuery(() => lzDb.sabitIsaret.get(id), [id])
  const mz = useMerkez()
  const [toast, goster] = useToast()
  const [planAc, setPlanAc] = useState(false)
  const [not, setNot] = useState<string | null>(null)
  const [gittimAc, setGittimAc] = useState(false)
  const [gForm, setGForm] = useState({ tarih: bugun(), not: '', foto: '', tutar: '' })
  const notRef = useRef<HTMLTextAreaElement>(null)

  if (liste === null) return <Header title="Yükleniyor…" back />
  if (!y)
    return (
      <div>
        <Header title="Sabit yer" back />
        <div className={`mx-4 lz-card p-5 text-sm ${T_GOVDE}`}>Bu yer bulunamadı.</div>
      </div>
    )
  const d = durumYazi(y)
  const s = aktifSaat(y)
  const k = mz.konum ? mesafeKm(mz.konum, { lat: y.lat, lon: y.lon }) : undefined
  const harita = `https://www.google.com/maps/search/?api=1&query=${y.lat},${y.lon}`
  const yol = `https://www.google.com/maps/dir/?api=1&destination=${y.lat},${y.lon}`
  const fotolar = (y.fotolar?.length ? y.fotolar : [y.foto ?? '']).slice(0, 3)
  const yakin = yakindakiler(y, liste)
  const ziyaretler = [...(isr?.ziyaretler ?? [])].sort((a, b) => b.tarih.localeCompare(a.tarih))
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
  const gittimKaydet = async () => {
    const tutar = tutarOku(gForm.tutar)
    const z = { tarih: gForm.tarih || bugun(), ...(gForm.not.trim() ? { not: gForm.not.trim() } : {}), ...(gForm.foto ? { foto: gForm.foto } : {}), ...(tutar ? { tutar } : {}) }
    const l = [...(isr?.ziyaretler ?? []), z]
    await isaretYaz(y.id, { gittim: true, istek: false, ziyaretler: l, gittimTarih: l.map((x) => x.tarih).sort().pop() })
    setGittimAc(false)
    goster('Gittim · Gittiklerim’e eklendi')
  }
  const btn = (aktif: boolean | undefined) => `${aktif ? 'lz-btn-primary' : 'lz-btn-soft'} !min-h-[52px] !px-2 text-[13px] leading-tight`

  return (
    <div>
      <Header title={y.ad} subtitle={[y.tur, y.sehir].join(' · ')} back />
      <div className="px-4 pb-10 space-y-3" data-sabit-detay>
        {/* Kapak + kaydirilabilir galeri (en az 1, en fazla 3 fotograf) */}
        <div className="flex gap-2 overflow-x-auto snap-x snap-mandatory no-scrollbar -mx-4 px-4" data-sabit-galeri>
          {fotolar.map((f, i) => (
            <div key={i} className={`relative snap-center flex-shrink-0 ${fotolar.length > 1 ? 'w-[88%]' : 'w-full'}`}>
              <SabitFoto url={f} className="w-full aspect-[16/9] rounded-2xl" />
              {i === 0 && <KapakRozetleri y={y} buyuk />}
            </div>
          ))}
        </div>
        <h1 className={`lz-baslik font-bold text-[21px] leading-tight ${T_BASLIK}`}>{y.ad}</h1>
        {y.elle && <div className="text-[13px] font-semibold text-lz-600">Senin eklediğin sabit yer</div>}
        {y.restorasyon ? (
          <div className="text-[13.5px] font-bold px-2 py-1 rounded-md bg-amber-300 text-[#3A2A00] inline-block">Kapalı / Restorasyonda</div>
        ) : (
          <div className={`text-[14px] font-semibold ${DURUM_RENK[d.renk]}`} data-sabit-durum>
            {[d.yazi, saatYazi(y), kapanmayaKalan(y)].filter(Boolean).join(' · ')}
          </div>
        )}
        <div className={`lz-card p-3.5 text-[13.5px] space-y-1 ${T_GOVDE}`} data-sabit-bilgi>
          {satir('Tür', y.tur)}
          {satir('Şehir', y.sehir)}
          {satir('İlçe', y.ilce)}
          {satir('Mesafe', k !== undefined ? mesafeYaz(k) : undefined)}
          {satir('Adres', y.adres)}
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
          {satir('Sahibi', y.sahibi)}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button className="lz-btn-soft !min-h-[48px]" onClick={() => void disariAc(harita)} data-sabit-harita>
            Haritada Aç
          </button>
          <button className="lz-btn-soft !min-h-[48px]" onClick={() => void disariAc(yol)} data-sabit-yol>
            Yol Tarifi
          </button>
          {y.tel && (
            <a className="lz-btn-soft !min-h-[48px] col-span-2" href={`tel:${y.tel.replace(/\s/g, '')}`}>
              Ara · {y.tel}
            </a>
          )}
        </div>
        <div className="grid grid-cols-3 gap-2" data-sabit-isaret>
          <button className={btn(isr?.istek)} onClick={() => void isaretYaz(y.id, { istek: !isr?.istek })} data-sabit-istek>
            Gitmek İstiyorum
          </button>
          <button className={btn(isr?.gittim)} onClick={() => setGittimAc(true)} data-sabit-gittim>
            Gittim
          </button>
          <button className={btn(false)} onClick={() => (y.restorasyon ? goster('Kapalı / Restorasyonda: plana eklenemez') : setPlanAc(true))} data-sabit-plan>
            Plana Ekle
          </button>
          <button className={btn(isr?.favori)} onClick={() => void isaretYaz(y.id, { favori: !isr?.favori })} data-sabit-favori>
            {isr?.favori ? '★ Favori' : '☆ Favori'}
          </button>
          <button className={btn(false)} onClick={() => void (async () => dosyaPaylas(y.ad, await sabitHtml(y, isr ?? undefined), '', 'Yeri paylaş'))()} data-sabit-paylas>
            Paylaş
          </button>
          <button
            className={btn(false)}
            onClick={() => {
              notRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
              notRef.current?.focus()
            }}
            data-sabit-not-ekle
          >
            Not Ekle
          </button>
        </div>
        <div className={`lz-card p-3.5 text-[13.5px] space-y-1 ${T_GOVDE}`} data-sabit-saat>
          <div className="lz-label mb-1">Açılış - Kapanış</div>
          {y.saatYaz && y.saatKis ? (
            <>
              {satir('Yaz saati', tekSaatYazi(y.saatYaz))}
              {satir('Kış saati', tekSaatYazi(y.saatKis))}
            </>
          ) : (
            <>
              {satir('Açılış saati', s?.ac)}
              {satir('Kapanış saati', s?.kapa)}
              {satir('Kapalı olduğu günler', s ? s.kapaliGunler.map((g) => GUN_AD[g]).join(', ') || 'Yok' : undefined)}
            </>
          )}
        </div>
        <div className={`lz-card p-3.5 text-[13.5px] space-y-1 ${T_GOVDE}`} data-sabit-giris>
          <div className="lz-label mb-1">Giriş</div>
          {satir('Tam', y.ucretTam ?? y.ucret)}
          {satir('Öğrenci', y.ucretOgrenci)}
          {satir('MüzeKart geçerli', evetHayir(y.mk))}
          {satir('MüzeKart ile ücretsiz', evetHayir(y.mkUcretsiz))}
          {y.ucretsizGunler && satir('Ücretsiz günler', y.ucretsizGunler)}
        </div>
        <div className="lz-card p-3.5 space-y-2" data-sabit-olanak>
          <div className="lz-label">Olanaklar</div>
          <div className="flex flex-wrap gap-1.5">
            {OLANAKLAR.map((o) => {
              const v = y.olanaklar?.[o]
              return (
                <span key={o} className={`lz-chip text-[12.5px] !min-h-[36px] ${v ? 'lz-chip-on' : ''}`}>
                  {o}: {evetHayir(v)}
                </span>
              )
            })}
          </div>
        </div>
        <div className={`lz-card p-3.5 text-[13.5px] ${T_GOVDE}`} data-sabit-aciklama>
          <div className="lz-label mb-1">Açıklama</div>
          {y.acik || YOK}
        </div>
        {ziyaretler.length > 0 && (
          <div className={`lz-card p-3.5 text-[13.5px] space-y-2 ${T_GOVDE}`} data-sabit-ziyaret>
            <div className="lz-label">Gittim</div>
            {ziyaretler.map((z, i) => (
              <div key={i} className="flex gap-2 items-start">
                {z.foto && <img src={z.foto} alt="" className="w-14 h-14 rounded-lg object-cover flex-shrink-0" />}
                <div>
                  <b>{z.tarih.split('-').reverse().join('.')}</b>
                  {z.tutar ? ` · ${tlYaz(z.tutar)}` : ''}
                  {z.not && <div>{z.not}</div>}
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="lz-card p-3.5 space-y-2">
          <div className="lz-label">Bu yer hakkında notum</div>
          <textarea
            ref={notRef}
            className="lz-input w-full min-h-[70px]"
            placeholder="Not yaz"
            value={not ?? isr?.not ?? ''}
            onChange={(e) => setNot(e.target.value)}
            onBlur={() => not !== null && void isaretYaz(y.id, { not: not.trim() || undefined })}
            data-sabit-not
          />
        </div>
        <div className="space-y-2" data-sabit-yakin>
          <div className={`lz-baslik font-semibold text-[17px] ${T_BASLIK}`}>Yakınındaki Diğer Sabit Yerler</div>
          {!yakin.length && <div className={`lz-card p-4 text-[13.5px] ${T_GOVDE}`}>10 km içinde başka sabit yer yok.</div>}
          {yakin.length > 0 && (
            <div className="lz-card p-2.5">
              {yakin.slice(0, 20).map((o) => (
                <Link key={o.y.id} to={`/sabit/${o.y.id}`} className="flex items-center gap-3 py-1.5">
                  <SabitKapak y={o.y} className="w-14 h-10 rounded-lg" />
                  <span className="flex-1 min-w-0">
                    <span className={`block font-semibold text-[14px] truncate ${T_BASLIK}`}>{o.y.ad}</span>
                    <span className={`block text-[12px] truncate ${T_SOLUK}`}>{[o.y.tur, o.y.ilce].filter(Boolean).join(' · ')}</span>
                  </span>
                  <span className={`text-[12.5px] font-semibold whitespace-nowrap ${T_GOVDE}`}>{mesafeYaz(o.km)}</span>
                </Link>
              ))}
            </div>
          )}
        </div>
        <p className={`text-[11.5px] ${T_SOLUK}`}>Kaynak: {y.elle ? 'senin eklediğin' : y.kaynak === 'osm' ? 'OpenStreetMap' : 'Wikidata / Wikimedia Commons'}. Bilinmeyen bilgiler “{YOK}” yazar.</p>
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
      <Sheet open={gittimAc} onClose={() => setGittimAc(false)} title="Gittim">
        <div className="space-y-2.5" data-sabit-gittim-form>
          <label className={`block text-[13px] font-semibold ${T_BASLIK}`}>
            Tarih
            <input type="date" className="lz-input w-full mt-1" value={gForm.tarih} onChange={(e) => setGForm({ ...gForm, tarih: e.target.value })} data-gittim-tarih />
          </label>
          <textarea className="lz-input w-full min-h-[60px]" placeholder="Not (isteğe bağlı)" value={gForm.not} onChange={(e) => setGForm({ ...gForm, not: e.target.value })} data-gittim-not />
          <label className="lz-btn-soft w-full !min-h-[48px] cursor-pointer">
            {gForm.foto ? 'Fotoğraf eklendi ✓' : 'Fotoğraf ekle (isteğe bağlı)'}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void fotoOku(f, 800, 0.8).then((foto) => setGForm((g) => ({ ...g, foto })))
              }}
              data-gittim-foto
            />
          </label>
          <input className="lz-input w-full" inputMode="decimal" placeholder="Harcama (isteğe bağlı, yazarsan eklenir)" value={gForm.tutar} onChange={(e) => setGForm({ ...gForm, tutar: e.target.value })} data-gittim-tutar />
          <button className="lz-btn-primary w-full !min-h-[48px]" onClick={() => void gittimKaydet()} data-gittim-kaydet>
            Kaydet
          </button>
          {isr?.gittim && (
            <button
              className="lz-btn-soft w-full !min-h-[48px]"
              onClick={() => {
                void isaretYaz(y.id, { gittim: false, ziyaretler: [], gittimTarih: undefined })
                setGittimAc(false)
              }}
            >
              Gittim işaretini kaldır
            </button>
          )}
        </div>
      </Sheet>
      <Toast text={toast} />
    </div>
  )
}
