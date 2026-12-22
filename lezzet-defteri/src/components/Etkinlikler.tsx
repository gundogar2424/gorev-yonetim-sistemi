import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { lzDb } from '../db'
import type { LzBilet } from '../types'
import { aiSakaryaBuHafta, apiAnahtari, saglayici } from '../lib/ai'
import { disariAc } from '../lib/disariAc'
import { fotoOku } from '../lib/image'
import { bildirimIzniIste } from '../lib/kampanya'
import {
  ARAMA_GUN,
  ETKINLIK_TURLERI,
  biletDurumu,
  etkinlikOnbellek,
  etkinlikAnahtar,
  etkinlikYukle,
  isimAra,
  haftaSuz,
  hatirlatSenkron,
  kalanYazi,
  kumOrani,
  tarihYaz,
  type Etkinlik,
  type EtkinlikTur
} from '../lib/etkinlik'
import { IskeletKartlar, Sheet, T_BASLIK, T_GOVDE, T_SOLUK, Toast, useToast } from './ui'

// ETKINLIK LISTESI: Bu Hafta (ilk 7 gun) ve Kültürel yerler (30 gun) ayni aramayi, ayni kartlari ve ayni bilet formunu kullanir.

type Cip = 'Hepsi' | EtkinlikTur
const CIPLER: Cip[] = ['Hepsi', ...ETKINLIK_TURLERI]
const YOK = 'Belirtilmemiş'

// Kalan gun her gun kendiliginden guncellensin diye dakikada bir yeniden cizilir
export function useDakika(): void {
  const [, setN] = useState(0)
  useEffect(() => {
    const t = window.setInterval(() => setN((n) => n + 1), 60000)
    return () => window.clearInterval(t)
  }, [])
}

// Kum saati: ust haznede kalan kum (oran 1 = dolu, 0 = bos), altta biriken kum
export function KumSaati({ oran, className = 'w-9 h-12' }: { oran: number; className?: string }) {
  const o = Math.max(0, Math.min(1, oran))
  const ustY = 4 + 18 * (1 - o) // ust haznedeki kumun ust kenari (4..22)
  const altY = 44 - 18 * (1 - o) // alt haznede biriken kumun ust kenari (44..26)
  return (
    <svg viewBox="0 0 36 48" className={className} role="img" aria-label={`Kum saati: kumun yüzde ${Math.round(o * 100)}’i duruyor`} data-kum={o.toFixed(2)}>
      <defs>
        <clipPath id="lz-kum-ust">
          <path d="M7 4h22v3c0 7-8 11-11 15C15 18 7 14 7 7z" />
        </clipPath>
        <clipPath id="lz-kum-alt">
          <path d="M18 26c3 4 11 8 11 15v3H7v-3c0-7 8-11 11-15z" />
        </clipPath>
      </defs>
      <rect x="7" y={ustY} width="22" height={22 - ustY} fill="#C98A2B" clipPath="url(#lz-kum-ust)" />
      <rect x="7" y={altY} width="22" height={44 - altY} fill="#C98A2B" clipPath="url(#lz-kum-alt)" />
      {o > 0 && o < 1 && <rect x="17.4" y="22" width="1.2" height="22" fill="#C98A2B" />}
      <path d="M7 4h22v3c0 7-8 11-11 17 3 6 11 10 11 17v3H7v-3c0-7 8-11 11-17C15 18 7 14 7 7z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M5 3.5h26M5 44.5h26" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  )
}

export interface BiletForm {
  id?: number
  ad: string
  tur: string
  tarih: string
  saat: string
  yer: string
  link: string
  fiyat: string
  koltuk: string
  not: string
  foto: string
  iptal?: boolean
}
export const etkinliktenForm = (e: Etkinlik, saat = e.saat): BiletForm => ({
  ad: e.ad,
  tur: e.tur,
  tarih: e.tarih,
  saat,
  yer: e.yer,
  link: e.biletLink || e.link,
  fiyat: e.fiyat === 'Ücretsiz' ? '' : e.fiyat,
  koltuk: '',
  not: '',
  foto: ''
})

// Biletim var formu: fiyat, koltuk, not, bilet fotografi; tarih ve saat duzeltilebilir. Duzenlerken "İptal oldu" isaretlenebilir.
export function BiletFormu({ form, setForm, bildir }: { form: BiletForm | null; setForm: (f: BiletForm | null) => void; bildir: (s: string) => void }) {
  const [fotoYukleniyor, setFotoYukleniyor] = useState(false)
  const fotoSec = async (dosya: File | undefined) => {
    if (!dosya || !form) return
    setFotoYukleniyor(true)
    try {
      const foto = await fotoOku(dosya, 1600, 0.85)
      setForm({ ...form, foto })
    } catch {
      bildir('Fotoğraf okunamadı')
    }
    setFotoYukleniyor(false)
  }
  const kaydet = async () => {
    if (!form || !form.tarih) return
    const alanlar = {
      ad: form.ad,
      tur: form.tur,
      tarih: form.tarih,
      saat: form.saat,
      yer: form.yer,
      link: form.link,
      fiyat: form.fiyat.trim(),
      koltuk: form.koltuk.trim(),
      not: form.not.trim(),
      foto: form.foto
    }
    if (form.id) {
      const eski = await lzDb.biletler.get(form.id)
      // Iptal isaretlenince kum saati o anda durur; isaret kaldirilinca yeniden calisir
      await lzDb.biletler.update(form.id, { ...alanlar, iptal: !!form.iptal, iptalZaman: form.iptal ? (eski?.iptal && eski.iptalZaman ? eski.iptalZaman : Date.now()) : undefined })
    } else await lzDb.biletler.add({ ...alanlar, createdAt: Date.now() })
    setForm(null)
    bildir(form.id ? '✓ Bilet güncellendi' : '✓ Biletlerim’e “Gideceğim” olarak eklendi')
    void bildirimIzniIste()
    void hatirlatSenkron() // tarih degistiyse hatirlatmalar yeni tarihe gore; iptalse kaldirilir
  }
  return (
    <Sheet open={!!form} onClose={() => setForm(null)} title={form?.id ? 'Bileti düzenle' : 'Bilet aldım, gideceğim'}>
      {form && (
        <div className="space-y-3" data-bilet-form>
          <p className={`text-[14px] font-semibold ${T_BASLIK}`}>{form.ad}</p>
          <div className="grid grid-cols-2 gap-2">
            <label className={`text-[12.5px] ${T_SOLUK}`}>
              Tarih
              <input type="date" className="lz-input mt-1" value={form.tarih} onChange={(e) => setForm({ ...form, tarih: e.target.value })} data-bilet-tarih />
            </label>
            <label className={`text-[12.5px] ${T_SOLUK}`}>
              Saat
              <input type="time" className="lz-input mt-1" value={form.saat} onChange={(e) => setForm({ ...form, saat: e.target.value })} data-bilet-saat />
            </label>
          </div>
          {!form.tarih && <p className={`text-[12px] ${T_SOLUK}`}>Tarih belirtilmemiş; kaydetmek için tarihi yaz.</p>}
          {!form.saat && <p className={`text-[12px] ${T_SOLUK}`}>Saat yazılmazsa “Yola çık” hatırlatması gelmez.</p>}
          <label className={`block text-[12.5px] ${T_SOLUK}`}>
            Fiyat
            <input className="lz-input mt-1" inputMode="decimal" placeholder="örnek: 250 TL" value={form.fiyat} onChange={(e) => setForm({ ...form, fiyat: e.target.value })} data-bilet-fiyat />
          </label>
          <label className={`block text-[12.5px] ${T_SOLUK}`}>
            Koltuk
            <input className="lz-input mt-1" placeholder="örnek: C sırası 12" value={form.koltuk} onChange={(e) => setForm({ ...form, koltuk: e.target.value })} data-bilet-koltuk />
          </label>
          <label className={`block text-[12.5px] ${T_SOLUK}`}>
            Not
            <textarea className="lz-input mt-1" rows={2} value={form.not} onChange={(e) => setForm({ ...form, not: e.target.value })} data-bilet-not />
          </label>
          <div>
            <div className={`text-[12.5px] mb-1 ${T_SOLUK}`}>Bilet fotoğrafı</div>
            {form.foto && <img src={form.foto} alt="Bilet fotoğrafı" className="w-full max-h-48 object-contain rounded-[10px] bg-[#F1EEE6] dark:bg-[#2C261F] mb-2" />}
            <div className="grid grid-cols-2 gap-2">
              <label className="lz-btn-soft !min-h-[48px] text-[13.5px] cursor-pointer">
                {fotoYukleniyor ? 'Yükleniyor…' : form.foto ? 'Fotoğrafı değiştir' : 'Fotoğraf yükle'}
                <input type="file" accept="image/*" className="hidden" onChange={(e) => void fotoSec(e.target.files?.[0])} data-bilet-foto />
              </label>
              {form.foto && (
                <button className="lz-btn-soft !min-h-[48px] text-[13.5px]" onClick={() => setForm({ ...form, foto: '' })}>
                  Fotoğrafı kaldır
                </button>
              )}
            </div>
          </div>
          {form.id !== undefined && (
            <label className={`flex items-center gap-3 min-h-[48px] text-[14px] font-semibold ${T_BASLIK}`} data-bilet-iptal>
              <input type="checkbox" className="w-6 h-6" checked={!!form.iptal} onChange={(e) => setForm({ ...form, iptal: e.target.checked })} />
              İptal oldu
            </label>
          )}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button className="lz-btn-soft !min-h-[48px]" onClick={() => setForm(null)}>
              Vazgeç
            </button>
            <button className="lz-btn-primary !min-h-[48px]" disabled={!form.tarih || fotoYukleniyor} onClick={() => void kaydet()} data-bilet-kaydet>
              Kaydet
            </button>
          </div>
        </div>
      )}
    </Sheet>
  )
}

// "Bilet nereden alınır" satiri: satis yeri + gercek bilet linki (etkinlik aramasindan; ayri arama yok, uydurulmaz)
function BiletKaynagi({ e }: { e: Etkinlik }) {
  return (
    <div data-bilet-kaynak>
      <b>Bilet nereden alınır:</b>{' '}
      {e.biletLink ? (
        <button
          className="text-lz-600 font-semibold underline min-h-[48px] text-left"
          onClick={(o) => {
            o.stopPropagation()
            void disariAc(e.biletLink!)
          }}
        >
          Bilet al: {e.satisYeri || 'Satış yeri'} - link ↗
        </button>
      ) : e.belediye ? (
        'Belediye sayfasında duyurulmuş, bilet linki belirtilmemiş'
      ) : (
        'Bilet linki belirtilmemiş'
      )}
    </div>
  )
}

// isimKutusu=false: Kültürel yerler'de arama kutusu olmaz (isim aramasi oradaki sohbet kutusundan calisir); Yenile kalir
export function EtkinlikListesi({ sehir, gun, biletlerimAc, isimKutusu = true }: { sehir: string; gun: number; biletlerimAc: () => void; isimKutusu?: boolean }) {
  useDakika()
  const biletler = useLiveQuery(() => lzDb.biletler.toArray(), [], [] as LzBilet[]) ?? []
  const sira = useRef(0)
  const [hepsi, setHepsi] = useState<Etkinlik[] | null>(null) // 30 gunluk liste
  const [zaman, setZaman] = useState(0)
  const [durum, setDurum] = useState('')
  const [hata, setHata] = useState('')
  // 1.0.333: Bölümlerim'deki Tiyatro / Etkinlikler kartından gelindiyse o süzgeçle açılır (bir kez)
  const [cip, setCip] = useState<Cip>(() => ((() => {
    try {
      const v = sessionStorage.getItem('lz-etkinlik-cip')
      sessionStorage.removeItem('lz-etkinlik-cip')
      return v
    } catch {
      return null
    }
  })() as Cip | null) || 'Hepsi')
  const [detay, setDetay] = useState<Etkinlik | null>(null)
  const [form, setForm] = useState<BiletForm | null>(null)
  const [toast, goster] = useToast()

  // Her sehir icin gunde 1 kez aranir; 24 saat icinde o sehrin onbelleginden gosterilir (Bu Hafta ve Kültürel yerler ayni arama)
  const [isim, setIsim] = useState('')
  const [isimSonuc, setIsimSonuc] = useState<{ isim: string; liste: Etkinlik[] } | null>(null)
  // zorla = Yenile: 24 saat onbellek beklenmez
  const yukle = async (il: string, zorla = false) => {
    const no = ++sira.current
    setHata('')
    setDurum('')
    const onbellekte = zorla ? undefined : etkinlikOnbellek(il)
    if (onbellekte) {
      setHepsi(haftaSuz(onbellekte.liste, new Date(), ARAMA_GUN))
      setZaman(onbellekte.zaman)
      return
    }
    setZaman(0)
    if (!apiAnahtari() || saglayici() !== 'gemini') {
      setHepsi([])
      setHata('Etkinlik araması Google araması gerektirir; yalnızca Gemini anahtarıyla çalışır (Ayarlar › Yapay zeka).')
      return
    }
    if (!zorla) setHepsi(null)
    setDurum(`${il}: etkinlikler aranıyor…`)
    try {
      const r = await etkinlikYukle(il, async (bas, son, s) => (await aiSakaryaBuHafta(bas, son, s)) as Etkinlik[], zorla)
      if (no !== sira.current) return
      setHepsi(r.liste)
      setZaman(r.zaman)
    } catch (e) {
      if (no !== sira.current) return
      setHata((e as Error).message)
      setHepsi((l) => l ?? [])
    }
    setDurum('')
  }
  useEffect(() => {
    void yukle(sehir)
  }, [sehir])

  // ISME GORE ARA: onbellek kullanilmaz, o isim icin hemen yeni arama; gunluk 1 arama hakkini yemez
  const isimleAra = async () => {
    const ad = isim.trim()
    if (ad.length < 3 || durum) return
    if (!apiAnahtari() || saglayici() !== 'gemini') {
      setHata('Etkinlik araması Google araması gerektirir; yalnızca Gemini anahtarıyla çalışır (Ayarlar › Yapay zeka).')
      return
    }
    setHata('')
    setDurum(`“${ad}” aranıyor…`)
    try {
      const l = await isimAra(ad, async (bas, son, x) => (await aiSakaryaBuHafta(bas, son, sehir, x)) as Etkinlik[])
      setIsimSonuc({ isim: ad, liste: l })
    } catch (e) {
      setHata((e as Error).message)
    }
    setDurum('')
  }
  const biletBul = (e: Etkinlik) => (e.tarih ? biletler.find((b) => etkinlikAnahtar(b) === etkinlikAnahtar(e)) : undefined)
  const liste = hepsi ? haftaSuz(hepsi, new Date(), gun) : null
  const gorunenListe = (liste ?? []).filter((e) => cip === 'Hepsi' || e.tur === cip)
  // Isim aramasi sonucu en ustte gosterilir (hangi sehirde ve hangi gunde olursa olsun)
  const gorunen = isimSonuc ? isimSonuc.liste : gorunenListe
  const fiyatYaz = (e: Etkinlik) => e.fiyat || YOK

  // Iki dugme: Bilet al (disarida tarayicida) ve Bilet aldım, gideceğim (form)
  const dugmeler = (e: Etkinlik, b: LzBilet | undefined) => (
    <div className="grid grid-cols-2 gap-2">
      <button
        className="lz-btn-soft !min-h-[48px] text-[13.5px]"
        disabled={!e.biletLink}
        onClick={(o) => {
          o.stopPropagation()
          if (e.biletLink) void disariAc(e.biletLink)
        }}
        data-bilet-al
      >
        Bilet al
      </button>
      {b ? (
        <button
          className="lz-btn-soft !min-h-[48px] text-[13.5px] !whitespace-normal leading-tight"
          onClick={(o) => {
            o.stopPropagation()
            setDetay(null)
            biletlerimAc()
          }}
          data-biletli
        >
          ✓ Bilet aldım, gideceğim
        </button>
      ) : (
        <button
          className="lz-btn-primary !min-h-[48px] text-[13.5px] !whitespace-normal leading-tight"
          onClick={(o) => {
            o.stopPropagation()
            setDetay(null)
            setForm(etkinliktenForm(e))
          }}
          data-biletim-var
        >
          Bilet aldım, gideceğim
        </button>
      )}
    </div>
  )

  const detayBilet = detay ? biletBul(detay) : undefined
  return (
    <>
      <div className="flex flex-wrap gap-1.5" data-etk-cipler>
        {CIPLER.map((c) => (
          <button key={c} className={`lz-chip !min-h-[48px] text-[13px] ${cip === c ? 'lz-chip-on' : ''}`} onClick={() => setCip(c)}>
            {c}
          </button>
        ))}
      </div>
      {/* YENILE: 24 saat onbellek beklenmez, o sehir icin hemen yeni arama. ISME GORE ARA: o isim icin hemen yeni arama */}
      <div className="flex items-stretch gap-2" data-etk-araclar>
        <button className="lz-btn-soft !min-h-[48px] !px-3 text-[13.5px] flex-shrink-0" disabled={!!durum} onClick={() => void yukle(sehir, true)} data-etk-yenile>
          ↻ Yenile
        </button>
        {isimKutusu && (
          <>
        <input
          className="lz-input !min-h-[48px] flex-1 min-w-0 text-[14px]"
          placeholder="İsme göre ara"
          value={isim}
          onChange={(e) => setIsim(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void isimleAra()}
          data-etk-isim
        />
        <button className="lz-btn-soft !min-h-[48px] !px-3 text-[13.5px] flex-shrink-0" disabled={isim.trim().length < 3 || !!durum} onClick={() => void isimleAra()} data-etk-isim-ara>
          Ara
        </button>
          </>
        )}
      </div>
      {isimSonuc && (
        <button
          className="lz-chip !bg-lz-600 !border-lz-600 !text-white"
          onClick={() => {
            setIsimSonuc(null)
            setIsim('')
          }}
          data-etk-isim-cip
        >
          “{isimSonuc.isim}” · {isimSonuc.liste.length} sonuç ✕
        </button>
      )}
      {durum && <p className={`text-[13.5px] ${T_SOLUK}`}>{durum}</p>}
      {hata && (
        <div className="rounded-xl bg-amber-50 dark:bg-[#33270f] px-3 py-2">
          <p className="text-[13.5px] text-amber-900 dark:text-amber-200">{hata}</p>
          {apiAnahtari() && saglayici() === 'gemini' && (
            <button className="text-[13px] font-semibold text-lz-600 underline min-h-[48px]" onClick={() => void yukle(sehir)}>
              ↻ Tekrar dene
            </button>
          )}
        </div>
      )}
      {zaman > 0 && !durum && (
        <p className={`text-[12px] ${T_SOLUK}`} data-etk-onbellek>
          Günde 1 kez aranır, 24 saat saklanır. Son arama: {new Date(zaman).toLocaleString('tr', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
        </p>
      )}
      {durum && !liste && <IskeletKartlar adet={4} />}
      {liste && !durum && !hata && gorunen.length === 0 && (
        <div className={`lz-card p-6 text-center text-sm ${T_GOVDE}`} data-etk-bos>
          {isimSonuc ? `“${isimSonuc.isim}” için 30 gün içinde etkinlik bulunamadı.` : cip === 'Hepsi' ? `Önümüzdeki ${gun} gün için etkinlik bulunamadı.` : `Önümüzdeki ${gun} gün için ${cip.toLocaleLowerCase('tr')} bulunamadı.`}
        </div>
      )}
      {gorunen.map((e, i) => {
        const b = biletBul(e)
        return (
          <div key={`${etkinlikAnahtar(e)}|${e.saat}|${e.yer}|${i}`} className="lz-card p-3.5 space-y-2 cursor-pointer" onClick={() => setDetay(e)} data-etkinlik>
            <div className="flex items-start gap-2">
              <div className="flex-1 min-w-0">
                <span className="inline-block text-[11.5px] font-bold px-2 py-0.5 rounded-md bg-[#F1EEE6] dark:bg-[#2C261F] text-[#1A1712] dark:text-[#DDD5C8]">{e.tur}</span>
                <div className={`lz-baslik font-semibold text-[16px] leading-snug mt-1 ${T_BASLIK}`}>{e.ad}</div>
              </div>
              {/* Biletli etkinlikte hemen kum saati; yaninda buyuk yaziyla "X gün kaldı" */}
              {b && (
                <div className="flex items-center gap-2 flex-shrink-0" data-etk-kum>
                  <KumSaati oran={kumOrani(b)} className={`w-7 h-10 ${T_BASLIK}`} />
                  <span className="text-[17px] font-bold text-lz-600 leading-tight">{biletDurumu(b) === 'Gideceğim' ? kalanYazi(b) : biletDurumu(b)}</span>
                </div>
              )}
            </div>
            <div className={`text-[13.5px] space-y-0.5 ${T_GOVDE}`}>
              <div>
                <b>Tarih:</b> {tarihYaz(e.tarih, e.saat)}
              </div>
              <div>
                <b>Yer:</b> {e.yer || YOK}
              </div>
              <div>
                <b>Fiyat:</b> {fiyatYaz(e)}
              </div>
              <BiletKaynagi e={e} />
              {b ? (
                <div className="font-semibold text-lz-600" data-etk-durum>
                  {biletDurumu(b) === 'İptal oldu' ? 'İptal oldu' : `Biletin var · ${biletDurumu(b) === 'Gideceğim' ? kalanYazi(b) : biletDurumu(b)}`}
                </div>
              ) : (
                <div className={T_SOLUK} data-etk-durum>
                  Henüz bilet almadın
                </div>
              )}
            </div>
            {dugmeler(e, b)}
          </div>
        )
      })}

      {/* ETKINLIK DETAYI: karta dokununca acilir. Bulunamayan bilgi uydurulmaz: "Belirtilmemiş" */}
      <Sheet open={!!detay} onClose={() => setDetay(null)} title={detay?.ad ?? ''}>
        {detay && (
          <div className="space-y-3" data-etk-detay>
            <div className={`text-[14px] space-y-1 ${T_GOVDE}`}>
              <div>
                <b>Tarih:</b> {tarihYaz(detay.tarih)}
              </div>
              <div>
                <b>Saat:</b> {detay.saat || YOK}
              </div>
              <div>
                <b>Yer:</b> {detay.yer || YOK}
              </div>
              <div>
                <b>Adres:</b> {detay.adres || YOK}
              </div>
              <div>
                <b>Fiyat:</b> {fiyatYaz(detay)}
              </div>
              <div>
                <b>Açıklama:</b> {detay.aciklama || YOK}
              </div>
              <div>
                <b>Süre:</b> {detay.sure || YOK}
              </div>
              {/* Sinema: seans secilince form o seansin tarih ve saatiyle acilir; seans yoksa kullanici elle yazar */}
              {(detay.tur as string) === 'Sinema' && (
                <div data-seanslar>
                  <b>Seanslar:</b> {detay.seanslar?.length ? '' : YOK}
                  {!!detay.seanslar?.length && (
                    <div className="flex flex-wrap gap-1.5 mt-1">
                      {detay.seanslar.map((s) => (
                        <button
                          key={s}
                          className="lz-chip !min-h-[48px] text-[13.5px]"
                          disabled={!!detayBilet}
                          onClick={() => {
                            const e = detay
                            setDetay(null)
                            setForm(etkinliktenForm(e, s))
                          }}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <BiletKaynagi e={detay} />
            </div>
            {dugmeler(detay, detayBilet)}
          </div>
        )}
      </Sheet>
      <BiletFormu form={form} setForm={setForm} bildir={goster} />
      <Toast text={toast} />
    </>
  )
}
