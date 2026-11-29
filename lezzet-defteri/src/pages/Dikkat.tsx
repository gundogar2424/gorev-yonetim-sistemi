import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { lzDb } from '../db'
import type { LzDikkat, LzHesap } from '../types'
import { apiAnahtari, saglayici } from '../lib/ai'
import { DIKKAT_CIPLER, YOK, dikkatHarita, dikkatKaydet, dikkatKonum, dikkatYol, whatsappLinki } from '../lib/dikkat'
import { disariAc } from '../lib/disariAc'
import { mesafeKm, mesafeYaz } from '../lib/mekan'
import { merkezAl, useMerkez } from '../lib/merkez'
import { Header, Sheet, T_BASLIK, T_GOVDE, T_SOLUK, Thumb, Toast, useToast } from '../components/ui'

// DIKKATIMI CEKEN YERLER: Mekanlarım'dan ayri liste; yeme-icme mekanlarina karismaz.
// Ustte 3 cip: Tümü, Kültürel, Ürün / Mağaza. Liste yakindan uzaga siralanir ve etiketle suzulur.

const gemini = () => !!apiAnahtari() && saglayici() === 'gemini'

export default function Dikkat() {
  const navigate = useNavigate()
  const [sp, setSp] = useSearchParams()
  const liste = useLiveQuery(() => lzDb.dikkat.toArray(), [], [] as LzDikkat[]) ?? []
  const mz = useMerkez()
  const [cip, setCip] = useState<'' | 'kulturel' | 'urun'>('')
  const etiket = sp.get('etiket') ?? ''
  const [girdi, setGirdi] = useState('')
  const [neIcinAc, setNeIcinAc] = useState(false)
  const [neIcin, setNeIcin] = useState('')
  const [durum, setDurum] = useState('')
  const [hata, setHata] = useState('')
  const [toast, goster] = useToast()

  useEffect(() => {
    void merkezAl()
  }, [])
  // Paylas menusunden ("My Life: Dikkatimi Çeken Yer") ya da Mekan ekle'deki secimden gelindiyse: kutu dolu, "Ne için" sorulur
  useEffect(() => {
    const e = sp.get('ekle')
    if (!e) return
    setGirdi(e)
    setNeIcin('')
    setNeIcinAc(true)
    const p = new URLSearchParams(sp)
    p.delete('ekle')
    setSp(p, { replace: true })
  }, [sp])

  const kaydet = async () => {
    setNeIcinAc(false)
    setHata('')
    try {
      const { id, yeni } = await dikkatKaydet(girdi, neIcin, setDurum)
      setGirdi('')
      setNeIcin('')
      setDurum('')
      if (!yeni) goster('Bu yer zaten kayıtlı')
      navigate(`/dikkat/${id}`)
    } catch (e) {
      setHata((e as Error).message)
    }
    setDurum('')
  }

  const km = (x: LzDikkat) => {
    const k = dikkatKonum(x)
    return mz.konum && k ? mesafeKm(mz.konum, k) : undefined
  }
  const gorunen = liste
    .filter((x) => (!cip || x.kategori === cip) && (!etiket || x.etiketler.includes(etiket)))
    .sort((a, b) => (km(a) ?? 1e9) - (km(b) ?? 1e9) || b.createdAt - a.createdAt) // yakindan uzaga

  return (
    <div>
      <Header title="Dikkatimi Çeken Yerler" subtitle={liste.length ? `${liste.length} kayıt` : 'Kültürel yerler, mağazalar, atölyeler'} back />
      <div className="px-4 pt-3 space-y-3">
        <div className="flex flex-wrap gap-1.5" data-dikkat-cipler>
          {DIKKAT_CIPLER.map(([k, ad]) => (
            <button key={k} className={`lz-chip !min-h-[48px] text-[13.5px] ${cip === k ? 'lz-chip-on' : ''}`} onClick={() => setCip(k)}>
              {ad}
            </button>
          ))}
        </div>
        {etiket && (
          <button className="lz-chip !bg-lz-600 !border-lz-600 !text-white" onClick={() => setSp({}, { replace: true })} data-dikkat-etiket>
            Etiket: {etiket} ✕
          </button>
        )}

        {/* KAYDET: link ya da ad + semt */}
        <div className="lz-card p-4 space-y-2.5" data-dikkat-ekle>
          <textarea className="lz-input min-h-[64px] text-[14px] w-full" placeholder="Link yapıştır ya da ad + semt yaz" value={girdi} onChange={(e) => setGirdi(e.target.value)} data-dikkat-girdi />
          <button
            className="lz-btn-primary w-full !min-h-[48px]"
            disabled={!girdi.trim() || !!durum || !gemini()}
            onClick={() => {
              setNeIcin('')
              setNeIcinAc(true)
            }}
            data-dikkat-kaydet
          >
            {durum || 'Kaydet'}
          </button>
          {!gemini() && <p className="text-[12.5px] text-rose-600 dark:text-rose-300">Kaydetmek Google araması gerektirir; yalnızca Gemini anahtarıyla çalışır (Ayarlar › Yapay zeka).</p>}
          {hata && <p className="rounded-xl bg-amber-50 dark:bg-[#33270f] text-amber-900 dark:text-amber-200 text-[13.5px] px-3 py-2">{hata}</p>}
        </div>

        {!liste.length && <div className={`lz-card p-5 text-center text-sm ${T_GOVDE}`}>Henüz kayıt yok. Yukarıdaki kutudan ya da Paylaş → My Life: Dikkatimi Çeken Yer ile ekle.</div>}
        {liste.length > 0 && !gorunen.length && <div className={`lz-card p-5 text-center text-sm ${T_GOVDE}`}>Bu seçime uyan kayıt yok.</div>}
        {gorunen.length > 0 && <p className={`text-[12px] ${T_SOLUK}`}>{mz.konum ? 'Yakından uzağa sıralı' : 'Konum alınınca yakından uzağa sıralanır'}</p>}
        <div className="grid grid-cols-2 gap-3">
          {gorunen.map((x) => (
            <Link key={x.id} to={`/dikkat/${x.id}`} className="lz-card p-2.5 flex flex-col gap-1.5 min-w-0" data-dikkat-kart>
              <Thumb src={x.foto} className="w-full aspect-[4/3] rounded-[10px]" />
              <div className={`lz-baslik font-semibold text-[14.5px] leading-snug line-clamp-2 ${T_BASLIK}`}>{x.ad}</div>
              <div className={`text-[12px] ${T_SOLUK}`}>
                {[x.sehir || YOK, km(x) !== undefined ? mesafeYaz(km(x)!) : ''].filter(Boolean).join(' · ')}
              </div>
              {x.neIcin && <div className="lz-not text-[15px] leading-tight line-clamp-2">{x.neIcin}</div>}
            </Link>
          ))}
        </div>
      </div>

      {/* Kaydederken: Ne için dikkatini çekti? (zorunlu degil) */}
      <Sheet open={neIcinAc} onClose={() => setNeIcinAc(false)} title="Ne için dikkatini çekti?">
        <div className="space-y-3" data-neicin>
          <input className="lz-input w-full" placeholder="örnek: Villa duvarı için vazo" value={neIcin} onChange={(e) => setNeIcin(e.target.value)} data-neicin-yazi />
          <p className={`text-[12.5px] ${T_SOLUK}`}>Zorunlu değil; yazarsan kartta görünür.</p>
          <div className="grid grid-cols-2 gap-2">
            <button className="lz-btn-soft !min-h-[48px]" onClick={() => setNeIcinAc(false)}>
              Vazgeç
            </button>
            <button className="lz-btn-primary !min-h-[48px]" onClick={() => void kaydet()} data-neicin-kaydet>
              Kaydet
            </button>
          </div>
        </div>
      </Sheet>
      <Toast text={toast} />
    </div>
  )
}

// FIRMA DETAYI: tek kaydirilan sayfa, 3 bolum: Genel, İletişim, Ürünler & Etiketler. Bulunamayan bilgi uydurulmaz: "Belirtilmemiş"
export function DikkatDetay() {
  const { id } = useParams()
  const navigate = useNavigate()
  const x = useLiveQuery(() => lzDb.dikkat.get(Number(id)), [id])
  const mz = useMerkez()
  const [silSor, setSilSor] = useState(false)
  useEffect(() => {
    void merkezAl()
  }, [])
  if (!x) return <Header title="Firma Detayı" back />
  const k = dikkatKonum(x)
  const uzak = mz.konum && k ? mesafeYaz(mesafeKm(mz.konum, k)) : YOK
  const ac = (u: string) => void disariAc(u) // linkler disarida acilir, uygulama icinde acilmaz
  const Satir = ({ ad, deger, link }: { ad: string; deger: string; link?: string }) => (
    <div className="flex items-start gap-2 text-[14px]">
      <b className={`w-[104px] flex-shrink-0 ${T_BASLIK}`}>{ad}</b>
      {deger && link ? (
        <button className="flex-1 min-w-0 text-left text-lz-600 font-semibold underline min-h-[48px] -my-3 [overflow-wrap:anywhere]" onClick={() => ac(link)}>
          {deger} ↗
        </button>
      ) : (
        <span className={`flex-1 min-w-0 [overflow-wrap:anywhere] ${deger ? T_GOVDE : T_SOLUK}`}>{deger || YOK}</span>
      )}
    </div>
  )
  const hesapSatiri = (ad: string, h: LzHesap | undefined) => <Satir ad={ad} deger={h ? `@${h.ad}` : ''} link={h?.link} />
  const kargoToptan = [x.kargo, x.toptan].filter(Boolean).join(' · ')

  return (
    <div>
      <Header title="Firma Detayı" subtitle={x.kategori === 'kulturel' ? 'Kültürel' : 'Ürün / Mağaza'} back />
      <div className="px-4 pt-3 space-y-3">
        {/* 1) GENEL */}
        <section className="lz-card p-4 space-y-2.5" data-bolum="genel">
          <h2 className={`font-bold text-[17px] ${T_BASLIK}`}>Genel</h2>
          <div className={`lz-baslik font-semibold text-[19px] leading-snug ${T_BASLIK}`}>{x.ad}</div>
          {x.foto && <img src={x.foto} alt={x.ad} className="w-full max-h-56 object-cover rounded-[10px]" />}
          <Satir ad="Şehir" deger={[x.ilce, x.sehir].filter(Boolean).join(', ')} />
          <Satir ad="Mesafe" deger={uzak === YOK ? '' : uzak} />
          <div className="flex items-start gap-2 text-[14px]">
            <b className={`w-[104px] flex-shrink-0 ${T_BASLIK}`}>Ne için</b>
            {x.neIcin ? <span className="lz-not text-[17px] leading-tight flex-1">{x.neIcin}</span> : <span className={`flex-1 ${T_SOLUK}`}>{YOK}</span>}
          </div>
          <Satir ad="Fiyat" deger={x.fiyat} />
          <Satir ad="Firma türü" deger={x.firmaTuru} />
          <Satir ad="Kargo / Toptan" deger={kargoToptan} />
        </section>

        {/* 2) ILETISIM */}
        <section className="lz-card p-4 space-y-2.5" data-bolum="iletisim">
          <h2 className={`font-bold text-[17px] ${T_BASLIK}`}>İletişim</h2>
          {hesapSatiri('Instagram', x.instagram)}
          {hesapSatiri('TikTok', x.tiktok)}
          {hesapSatiri('YouTube', x.youtube)}
          {hesapSatiri('Facebook', x.facebook)}
          <Satir ad="Web sitesi" deger={x.web.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')} link={x.web || undefined} />
          {/* Yalnizca Instagram'dan satiyorsa mail aranmaz */}
          <Satir ad="Mail adresi" deger={x.mail || (x.yalnizInstagram ? 'Mail yok, DM’den yaz' : '')} link={x.mail ? `mailto:${x.mail}` : undefined} />
          <Satir ad="Telefon / WhatsApp" deger={x.telefon} link={x.telefon ? whatsappLinki(x.telefon) : undefined} />
          <Satir ad="Adres" deger={x.adres} />
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button className="lz-btn-soft !min-h-[48px] text-[14px]" onClick={() => ac(dikkatHarita(x))} data-harita>
              Haritada aç
            </button>
            <button className="lz-btn-soft !min-h-[48px] text-[14px]" onClick={() => ac(dikkatYol(x))} data-yol>
              Yol tarifi
            </button>
          </div>
          {/^https?:\/\//i.test(x.kaynak) && (
            <button className="lz-btn-soft w-full !min-h-[48px] text-[14px]" onClick={() => ac(x.kaynak.match(/https?:\/\/\S+/)![0])}>
              Kaydettiğim linki aç ↗
            </button>
          )}
        </section>

        {/* 3) URUNLER & ETIKETLER */}
        <section className="lz-card p-4 space-y-2.5" data-bolum="urunler">
          <h2 className={`font-bold text-[17px] ${T_BASLIK}`}>Ürünler &amp; Etiketler</h2>
          {x.urunler.length ? (
            <ul className={`list-disc pl-5 text-[14px] space-y-0.5 ${T_GOVDE}`}>
              {x.urunler.map((u) => (
                <li key={u}>{u}</li>
              ))}
            </ul>
          ) : (
            <p className={`text-[14px] ${T_SOLUK}`}>{YOK}</p>
          )}
          {/* Etikete dokununca Dikkatimi Çeken Yerler o etiketle suzulur, yakindan uzaga siralanir */}
          <div className="flex flex-wrap gap-1.5" data-etiketler>
            {x.etiketler.map((e) => (
              <button key={e} className="lz-chip !min-h-[48px] text-[13.5px]" onClick={() => navigate(`/dikkat?etiket=${encodeURIComponent(e)}`)}>
                {e}
              </button>
            ))}
            {!x.etiketler.length && <span className={`text-[14px] ${T_SOLUK}`}>Etiket: {YOK}</span>}
          </div>
        </section>

        {!silSor ? (
          <button className="lz-btn-soft w-full !min-h-[48px] text-[14px]" onClick={() => setSilSor(true)} data-dikkat-sil>
            Sil
          </button>
        ) : (
          <div className="rounded-xl bg-amber-50 dark:bg-[#33270f] px-3 py-2 space-y-2">
            <p className="text-[13.5px] text-amber-900 dark:text-amber-200">Bu kayıt silinsin mi?</p>
            <div className="grid grid-cols-2 gap-2">
              <button className="lz-btn-soft !min-h-[48px] text-[13.5px]" onClick={() => setSilSor(false)}>
                Vazgeç
              </button>
              <button
                className="lz-btn-primary !min-h-[48px] text-[13.5px]"
                onClick={async () => {
                  await lzDb.dikkat.delete(x.id!)
                  navigate('/dikkat', { replace: true })
                }}
              >
                Sil
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
