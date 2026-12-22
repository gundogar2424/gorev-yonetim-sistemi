// 1.0.309 - Güzellik, Antrenman, Film / Dizi, Kokteyl: liste, detay, Antrenman takip ekranı.
// Ayni defterin sayfalari: kart, arama, favori, paylasim ve yedek diger koleksiyonlarla ayni.
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { lzDb } from '../db'
import type { LzKolTur, LzKoleksiyon } from '../types'
import { DIGER_KATEGORILER, IS_KATEGORI, KOL_TURLER, kapaklariTamamla, videoKapagi, sonKapakHatasi, haritaLinki, yeriHaritaLinkinden, afisleriTamamla, elleKoleksiyon, filmAfisi, kolAd, kolTurMu, sonAfisHatasi } from '../lib/koleksiyon'
import { esles } from '../lib/arama'
import { disariAc } from '../lib/disariAc'
import { olcekle } from '../lib/qty'
import { fotoOku } from '../lib/image'
import { sesliOku, sesiDurdur } from '../lib/ses'
import { dosyaPaylas, koleksiyonHtml } from '../lib/paylas'
import { Header, Sheet, T_BASLIK, T_GOVDE, T_SOLUK, Thumb, Toast, useToast } from '../components/ui'
import { etiketLinki } from './EtiketSonuc'

const YOK = 'Belirtilmemiş'

export function KoleksiyonListe() {
  const { tur = '' } = useParams()
  const t = (kolTurMu(tur) ? tur : 'guzellik') as LzKolTur
  const liste = useLiveQuery(() => lzDb.koleksiyon.where('tur').equals(t).toArray(), [t]) ?? []
  const [q, setQ] = useState('')
  const [fav, setFav] = useState(false)
  const [arg] = useSearchParams()
  const [tasinan, setTasinan] = useState<LzKoleksiyon | null>(null)
  const [kat, setKat] = useState(() => arg.get('kat') ?? '') // Diğer: kategori süzgeci (1.0.331: bölüm kartından gelir)
  // "Diğer" süzgeci: sabit listede olmayan (eski) kategoriler de buraya düşer
  const katUyar = (x: LzKoleksiyon, k: string) => (k === 'Diğer' && t === 'diger' ? !DIGER_KATEGORILER.filter((d) => d !== 'Diğer').includes(x.kategori ?? '') : x.kategori === k)
  const katlar = [...new Set(liste.map((x) => (x.kategori ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'))
  const [girdi, setGirdi] = useState('')
  const [durum, setDurum] = useState('')
  const [hata, setHata] = useState('')
  const navigate = useNavigate()
  // Film / Dizi: afişi olmayan kayıtlara arka planda afiş aranır (her biri bir kez)
  useEffect(() => {
    if (t === 'film') void afisleriTamamla().then(() => kapaklariTamamla())
    else void kapaklariTamamla() // 1.0.328: resmi olmayan kayıtlara video kapağı
  }, [t])
  const gorunen = liste
    .filter((x) => !fav || x.favori)
    .filter((x) => !kat || katUyar(x, kat))
    .filter((x) => !q.trim() || esles(q, [x.ad, x.kategori, x.ozet, x.yerAd, x.yerAdres, x.yerSehir, x.instagram, x.marka, x.neIsYarar, x.platform, x.filmTuru, x.not, ...(x.etiketler ?? []), ...(x.malzemeler ?? []), ...(x.hareketler ?? []).map((h) => h.ad)].filter(Boolean).join(' ')))
    // Film / Dizi: izlenecekler en üstte, izlenenler altta; diğerlerinde en yeni en üstte
    .sort((a, b) => (t === 'film' ? Number(a.durum === 'izlendi') - Number(b.durum === 'izlendi') : 0) || b.createdAt - a.createdAt)
  const kaydet = async () => {
    setHata('')
    try {
      const s = await elleKoleksiyon(t, girdi, setDurum)
      setGirdi('')
      if (s.ids.length === 1) navigate(`/koleksiyon/${t}/${s.ids[0]}`)
      else if (!s.yeni) setHata('Bu kayıt zaten var.')
    } catch (e) {
      setHata((e as Error).message)
    }
    setDurum('')
  }
  return (
    <div>
      <Header title={kat && t === 'diger' ? kat : kolAd(t)} subtitle={`${kat && t === 'diger' ? liste.filter((x) => katUyar(x, kat)).length : liste.length} kayıt`} back>
        <input className="lz-arama !pl-4" placeholder={`${kolAd(t)} içinde ara…`} value={q} onChange={(e) => setQ(e.target.value)} data-kol-ara />
      </Header>
      <div className="px-4 pt-1 space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <button className={`lz-chip !min-h-[48px] justify-center ${!fav ? 'lz-chip-on' : ''}`} onClick={() => setFav(false)}>
            Hepsi
          </button>
          <button className={`lz-chip !min-h-[48px] justify-center ${fav ? 'lz-chip-on' : ''}`} onClick={() => setFav(true)}>
            ★ Favoriler
          </button>
        </div>
        {t === 'is' && <IseTasi />}
        {(t === 'diger' || t === 'is') && katlar.length > 0 && (
          <div className="flex flex-wrap gap-1.5" data-kategoriler>
            {katlar.map((k) => (
              <button key={k} className={`lz-chip !min-h-[48px] text-[13.5px] ${kat === k ? 'lz-chip-on' : ''}`} onClick={() => setKat(kat === k ? '' : k)}>
                {k} <span className="ml-1 opacity-70">{liste.filter((x) => x.kategori === k).length}</span>
              </button>
            ))}
          </div>
        )}
        <div className="lz-card space-y-2">
          <textarea className="lz-input" rows={2} placeholder="Link yapıştır ya da adını yaz" value={girdi} onChange={(e) => setGirdi(e.target.value)} data-kol-girdi />
          <button className="lz-btn-primary w-full !min-h-[48px]" disabled={!girdi.trim() || !!durum} onClick={() => void kaydet()} data-kol-kaydet>
            {durum || 'Kaydet'}
          </button>
          <p className={`text-[12.5px] ${T_SOLUK}`}>Paylaş → My Life: Kaydet ile gelen {kolAd(t).toLocaleLowerCase('tr')} paylaşımları da buraya kendiliğinden düşer.</p>
          {hata && <p className="rounded-xl bg-amber-50 text-amber-900 text-[13.5px] px-3 py-2">{hata}</p>}
        </div>
        {!liste.length && <div className={`lz-card text-center text-sm ${T_GOVDE}`}>Henüz kayıt yok.</div>}
        {liste.length > 0 && !gorunen.length && <div className={`lz-card text-center text-sm ${T_GOVDE}`}>Bu seçime uyan kayıt yok.</div>}
        <div className="grid grid-cols-2 gap-3">
          {gorunen.map((x) => (
            <div key={x.id} className="lz-card !p-0 overflow-hidden flex flex-col min-w-0" data-kol-kart>
              <Link to={`/koleksiyon/${t}/${x.id}`} className="block">
                <div className="relative">
                  <Thumb src={x.foto} className="w-full aspect-[4/3]" />
                  {x.favori && <span className="absolute top-2 right-2 w-8 h-8 rounded-full bg-white/90 flex items-center justify-center text-lz-600">★</span>}
                </div>
                <div className="p-2.5 pb-1 space-y-0.5">
                  <div className={`lz-baslik font-semibold text-[14.5px] leading-snug line-clamp-2 ${T_BASLIK}`}>{x.ad}</div>
                  <div className={`text-[12px] ${T_SOLUK} line-clamp-2`}>{kartAlt(x)}</div>
                </div>
              </Link>
              {/* 1.0.332: kartta etiketler (basınca o etiketin bütün kayıtları) + yanlış bölümdeyse Taşı */}
              <div className="px-2.5 pb-2.5 mt-auto space-y-1.5">
                {(x.etiketler ?? []).length > 0 && (
                  <div className="flex flex-wrap gap-1" data-kart-etiket>
                    {(x.etiketler ?? []).slice(0, 4).map((e) => (
                      <Link key={e} to={etiketLinki(e)} className="px-2 py-1 rounded-full bg-[#F1EEE6] dark:bg-[#2C261F] text-[11.5px] font-semibold text-[#1A1712] dark:text-[#F5EEDD] max-w-full truncate">
                        #{e}
                      </Link>
                    ))}
                    {(x.etiketler ?? []).length > 4 && <span className={`px-1 py-1 text-[11.5px] ${T_SOLUK}`}>+{(x.etiketler ?? []).length - 4}</span>}
                  </div>
                )}
                <button className="lz-chip !min-h-[40px] w-full justify-center text-[12.5px]" onClick={() => setTasinan(x)} data-kart-tasi>
                  ⇄ Taşı
                </button>
              </div>
            </div>
          ))}
        </div>
        <div className="h-28" />
      </div>
      <TasiSheet x={tasinan} kapat={() => setTasinan(null)} />
    </div>
  )
}

// 1.0.332: kaydı başka bölüme / Diğer kategorisine taşı (alanlar korunur)
function TasiSheet({ x, kapat }: { x: LzKoleksiyon | null; kapat: () => void }) {
  const [toast, goster] = useToast()
  const yerler: { ad: string; tur: LzKolTur; kategori?: string }[] = [
    ...KOL_TURLER.filter((k) => !k.gizli && k.tur !== 'diger').map((k) => ({ ad: k.ad, tur: k.tur })),
    ...DIGER_KATEGORILER.map((k) => ({ ad: k === 'Diğer' ? 'Diğer (genel)' : `Diğer › ${k}`, tur: 'diger' as LzKolTur, kategori: k }))
  ]
  const burada = (y: (typeof yerler)[number]) => !!x && y.tur === x.tur && (y.tur !== 'diger' || y.kategori === x.kategori)
  const tasi = async (y: (typeof yerler)[number]) => {
    if (!x) return
    const kategori = y.tur === 'diger' ? y.kategori : y.tur === 'is' ? (x.tur === 'is' ? x.kategori : 'Firma') : x.kategori
    await lzDb.koleksiyon.update(x.id!, { tur: y.tur, kategori, updatedAt: Date.now() })
    goster(`"${x.ad}" → ${y.ad}`)
    kapat()
  }
  return (
    <>
      <Sheet open={!!x} onClose={kapat} title="Nereye taşınsın?">
        {x && (
          <div className="space-y-2" data-tasi-liste>
            <p className={`text-[13px] ${T_SOLUK}`}>{x.ad}</p>
            {yerler.map((y) => (
              <button key={y.ad} disabled={burada(y)} className={`lz-chip !min-h-[48px] w-full justify-start text-[14.5px] ${burada(y) ? 'lz-chip-on' : ''}`} onClick={() => void tasi(y)}>
                {y.ad} {burada(y) && <span className="ml-auto text-[12px]">şu an burada</span>}
              </button>
            ))}
          </div>
        )}
      </Sheet>
      <Toast text={toast} />
    </>
  )
}

// 1.0.325: Diğer'de duran ve iş / alışverişe benzeyen kayıtlar: tek dokunuşla İş & Alışveriş'e taşınır (sormadan taşınmaz)
function IseTasi() {
  const adaylar = useLiveQuery(() => lzDb.koleksiyon.where('tur').equals('diger').toArray(), [], [] as LzKoleksiyon[])?.filter((x) => IS_KATEGORI.test(`${x.kategori ?? ''} ${x.ad} ${x.ozet ?? ''}`)) ?? []
  const [acik, setAcik] = useState(false)
  if (!adaylar.length) return null
  const tasi = (l: LzKoleksiyon[]) => Promise.all(l.map((x) => lzDb.koleksiyon.update(x.id!, { tur: 'is', updatedAt: Date.now() })))
  return (
    <div className="lz-card space-y-2" data-ise-tasi>
      <div className={`text-[14px] font-semibold ${T_BASLIK}`}>Diğer'de {adaylar.length} kayıt iş / alışverişle ilgili görünüyor</div>
      <div className="grid grid-cols-2 gap-2">
        <button className="lz-btn-soft !min-h-[48px] text-[14px]" onClick={() => setAcik(!acik)}>{acik ? 'Gizle' : 'Tek tek bak'}</button>
        <button className="lz-btn-primary !min-h-[48px] text-[14px]" onClick={() => void tasi(adaylar)}>Hepsini buraya taşı</button>
      </div>
      {acik &&
        adaylar.map((x) => (
          <div key={x.id} className="flex items-center gap-2 min-h-[48px]">
            <span className={`flex-1 min-w-0 text-[14px] ${T_GOVDE}`}>
              <b className="block truncate">{x.ad}</b>
              <span className={`text-[12px] ${T_SOLUK}`}>{x.kategori}</span>
            </span>
            <button className="lz-chip !min-h-[44px] text-[13px]" onClick={() => void tasi([x])}>Taşı</button>
          </div>
        ))}
    </div>
  )
}

function kartAlt(x: LzKoleksiyon): string {
  if (x.tur === 'is') return [x.kategori || YOK, x.yerSehir, x.ozet].filter(Boolean).join(' · ')
  if (x.tur === 'diger') return [x.kategori || YOK, x.ozet].filter(Boolean).join(' · ')
  if (x.tur === 'guzellik') return [x.marka || YOK, x.fiyat, x.neIcin].filter(Boolean).join(' · ')
  if (x.tur === 'antrenman') return `${(x.hareketler ?? []).length} hareket` + (x.yapmaSayisi ? ` · ${x.yapmaSayisi} kez yaptın` : '')
  if (x.tur === 'film') return [x.filmTuru, x.platform || YOK, x.durum === 'izlendi' ? 'İzlendi' : 'İzlenecek', x.puan ? `${x.puan}/10` : ''].filter(Boolean).join(' · ')
  return [x.alkollu ? 'Alkollü' : 'Alkolsüz', x.bardak, x.kisi ? `${x.kisi} kişilik` : ''].filter(Boolean).join(' · ')
}

const Satir = ({ ad, deger, link }: { ad: string; deger?: string; link?: string }) => (
  <div className="flex items-start gap-2 text-[14px]">
    <b className={`w-[104px] flex-shrink-0 ${T_BASLIK}`}>{ad}</b>
    {deger && link ? (
      <button className="flex-1 min-w-0 text-left text-lz-600 font-semibold underline [overflow-wrap:anywhere]" onClick={() => void disariAc(link)}>
        {deger} ↗
      </button>
    ) : (
      <span className={`flex-1 min-w-0 [overflow-wrap:anywhere] ${deger ? T_GOVDE : T_SOLUK}`}>{deger || YOK}</span>
    )}
  </div>
)
const Liste = ({ baslik, l, sirali }: { baslik: string; l?: string[]; sirali?: boolean }) => (
  <section className="lz-card space-y-2">
    <h2 className={`font-bold text-[17px] ${T_BASLIK}`}>{baslik}</h2>
    {l?.length ? (
      sirali ? (
        <ol className={`list-decimal pl-5 text-[14.5px] space-y-1 ${T_GOVDE}`}>{l.map((a, i) => <li key={i}>{a}</li>)}</ol>
      ) : (
        <ul className={`list-disc pl-5 text-[14.5px] space-y-1 ${T_GOVDE}`}>{l.map((a, i) => <li key={i}>{a}</li>)}</ul>
      )
    ) : (
      <p className={`text-[14px] ${T_SOLUK}`}>{YOK}</p>
    )}
  </section>
)

// 1.0.320 - Paylaşımda geçen yer (ürünün yapıldığı / satıldığı mağaza, atölye, bar, salon): adres, Yol tarifi, Haritada aç.
// Yer kaydedilmemişse "Yerini bul" tek Google aramasıyla arar; bulunamazsa uydurulmaz.
function YerBolumu({ x }: { x: LzKoleksiyon }) {
  const [durum, setDurum] = useState('')
  const hedef = x.yerLat || x.yerLon ? `${x.yerLat},${x.yerLon}` : [x.yerAd, x.yerAdres, x.yerSehir].filter(Boolean).join(', ')
  const [link, setLink] = useState('')
  if (x.yerAd) {
    return (
      <div className="space-y-2" data-yer>
        <Satir ad="Yer" deger={x.yerAd} />
        <Satir ad="Adres" deger={[x.yerAdres, x.yerSehir].filter(Boolean).join(', ')} />
        <div className="grid grid-cols-2 gap-2">
          <button className="lz-btn-primary !min-h-[48px] text-[13.5px]" onClick={() => void disariAc(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(hedef)}`)} data-yer-yol>
            Yol tarifi
          </button>
          <button className="lz-btn-soft !min-h-[48px] text-[13.5px]" onClick={() => void disariAc(x.yerLink || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(hedef)}`)}>
            Haritada aç
          </button>
        </div>
      </div>
    )
  }
  const linktenBul = async () => {
    const l = haritaLinki(link)
    if (!l) return setDurum('Bu bir Google Haritalar linki değil. Haritalar’da yerde Paylaş → Bağlantıyı kopyala de, buraya yapıştır.')
    setDurum('Yer aranıyor…')
    const s = await yeriHaritaLinkinden(x.id!, l, x.ad)
    setLink('')
    setDurum(s.cozuldu ? '' : 'Linkteki yerin adı okunamadı ama link kaydedildi: Yol tarifi ve Haritada aç bu linkle açılır.')
  }
  return (
    <div className="space-y-1">
      <div className="flex gap-2" data-yer-link>
        <input className="lz-input flex-1 !min-h-[48px] text-[14px]" placeholder="Google Haritalar linkini yapıştır" value={link} onChange={(e) => setLink(e.target.value)} />
        <button className="lz-btn-primary !min-h-[48px] px-4 text-[14px]" disabled={!link.trim() || durum === 'Yer aranıyor…'} onClick={() => void linktenBul()}>
          Ekle
        </button>
      </div>
      <button
        className="lz-btn-soft w-full !min-h-[48px] text-[13.5px]"
        disabled={durum === 'Yer aranıyor…'}
        onClick={async () => {
          setDurum('Yer aranıyor…')
          try {
            const { aiYerBul } = await import('../lib/ai')
            const y = await aiYerBul([`Kayıt: ${x.ad}`, x.marka && `Marka: ${x.marka}`, x.neIsYarar && `Açıklama: ${x.neIsYarar}`, x.ozet && `Özet: ${x.ozet}`, x.kaynak && `Paylaşım linki: ${x.kaynak}`].filter(Boolean).join('\n'))
            if (y.ad) {
              await lzDb.koleksiyon.update(x.id!, { yerAd: y.ad, yerAdres: y.adres, yerSehir: y.sehir, yerArandi: true })
              setDurum('')
            } else {
              await lzDb.koleksiyon.update(x.id!, { yerArandi: true })
              setDurum('Yer bulunamadı. Biliyorsan Düzenle\'den kendin yazabilirsin.')
            }
          } catch (e) {
            setDurum((e as Error).message || 'Aranamadı.')
          }
        }}
        data-yer-bul
      >
        {durum === 'Yer aranıyor…' ? durum : '📍 Yapıldığı / satıldığı yeri bul'}
      </button>
      {durum && durum !== 'Yer aranıyor…' && <p className={`text-[12.5px] ${T_SOLUK}`}>{durum}</p>}
    </div>
  )
}

// 1.0.329 - Kaydın resmi: video kapağını bul (olmazsa nedeni yazar) ya da telefondan fotoğraf seç
function KapakBolumu({ x }: { x: LzKoleksiyon }) {
  const [durum, setDurum] = useState('')
  const dosya = useRef<HTMLInputElement>(null)
  const link = x.kaynak || x.videoLinki || ''
  const bul = async () => {
    setDurum('Kapak aranıyor…')
    const f = await videoKapagi(link).catch(() => '')
    if (f) {
      await lzDb.koleksiyon.update(x.id!, { foto: f })
      setDurum('')
    } else setDurum(`Kapak bulunamadı${sonKapakHatasi ? ` (${sonKapakHatasi})` : ''}. Telefondan fotoğraf seçebilirsin.`)
  }
  return (
    <div className="space-y-1" data-kapak>
      <div className="grid grid-cols-2 gap-2">
        {/^https?:/.test(link) && x.tur !== 'film' && (
          <button className="lz-btn-soft !min-h-[48px] text-[13.5px]" disabled={durum === 'Kapak aranıyor…'} onClick={() => void bul()} data-kapak-bul>
            {durum === 'Kapak aranıyor…' ? durum : x.foto ? '🖼 Kapağı yeniden bul' : '🖼 Video kapağını bul'}
          </button>
        )}
        <button className="lz-btn-soft !min-h-[48px] text-[13.5px]" onClick={() => dosya.current?.click()}>
          📷 {x.foto ? 'Fotoğrafı değiştir' : 'Fotoğraf seç'}
        </button>
      </div>
      <input
        ref={dosya}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          await lzDb.koleksiyon.update(x.id!, { foto: await fotoOku(f) })
          setDurum('')
        }}
      />
      {durum && durum !== 'Kapak aranıyor…' && <p className={`text-[12.5px] ${T_SOLUK}`}>{durum}</p>}
    </div>
  )
}

// Aynı paylaşımdan (aynı video) çıkan diğer kayıtlar, ör. bir videoda önerilen 10 filmin diğerleri
function AyniPaylasim({ x }: { x: LzKoleksiyon }) {
  const digerleri = useLiveQuery(async () => (x.kaynak ? (await lzDb.koleksiyon.where('tur').equals(x.tur).toArray()).filter((y) => y.kaynak === x.kaynak && y.id !== x.id) : []), [x.id, x.kaynak]) ?? []
  if (!digerleri.length) return null
  return (
    <div className="space-y-1.5" data-ayni-paylasim>
      <div className={`text-[13px] font-semibold ${T_BASLIK}`}>Aynı videodaki diğerleri ({digerleri.length})</div>
      <div className="flex flex-wrap gap-1.5">
        {digerleri.map((y) => (
          <Link key={y.id} to={`/koleksiyon/${y.tur}/${y.id}`} className="lz-chip !min-h-[48px] text-[13px]">
            {y.ad}
          </Link>
        ))}
      </div>
    </div>
  )
}

function AfisAra({ x }: { x: LzKoleksiyon }) {
  const [durum, setDurum] = useState('')
  return (
    <button
      className="lz-btn-soft w-full !min-h-[48px] text-[13.5px]"
      disabled={durum === 'Afiş aranıyor…'}
      onClick={async () => {
        setDurum('Afiş aranıyor…')
        const foto = await filmAfisi(x.ad, x.yil ?? '').catch(() => '')
        if (foto) await lzDb.koleksiyon.update(x.id!, { foto, afisDenendi: true })
        setDurum(foto ? '' : `Afiş bulunamadı${sonAfisHatasi ? ` (${sonAfisHatasi})` : ''}. Tekrar dene.`)
      }}
      data-afis-ara
    >
      {durum || (x.foto ? '🖼 Afişi yeniden bul (yanlışsa)' : '🖼 Afişi bul')}
    </button>
  )
}

export function KoleksiyonDetay() {
  const { tur = '', id } = useParams()
  const x = useLiveQuery(() => lzDb.koleksiyon.get(Number(id)), [id])
  const navigate = useNavigate()
  const [kisi, setKisi] = useState(0)
  const [takip, setTakip] = useState(false)
  const [duzenle, setDuzenle] = useState(false)
  const [silSor, setSilSor] = useState(false)
  const [toast, goster] = useToast()
  if (!x) return <Header title={kolTurMu(tur) ? kolAd(tur) : 'Kayıt'} back />
  if (takip && x.tur === 'antrenman') return <AntrenmanTakip x={x} kapat={() => setTakip(false)} />
  const g = (p: Partial<LzKoleksiyon>) => void lzDb.koleksiyon.update(x.id!, { ...p, updatedAt: Date.now() })
  const k0 = x.kisi || 1
  const kisiSay = kisi || k0
  return (
    <div>
      <Header title={x.ad} subtitle={kolAd(x.tur)} back />
      <div className="px-4 pt-3 space-y-3">
        <section className="lz-card space-y-2.5">
          <div className="relative">
            <Thumb src={x.foto} className="w-full aspect-[16/10] rounded-[10px]" />
            {/^https?:/.test(x.kaynak) && (
              <button className="absolute inset-0 m-auto w-12 h-12 rounded-full bg-black/50 text-white text-[20px]" aria-label="Videoyu aç" onClick={() => void disariAc(x.kaynak)}>
                ▶
              </button>
            )}
          </div>
          <div className="grid grid-cols-3 gap-2">
            <button className={`lz-btn-soft !min-h-[48px] text-[13.5px] ${x.favori ? '!text-lz-600' : ''}`} onClick={() => g({ favori: !x.favori })} data-kol-favori>
              {x.favori ? '★ Favori' : '☆ Favori'}
            </button>
            <button className="lz-btn-soft !min-h-[48px] text-[13.5px]" onClick={() => void (async () => dosyaPaylas(x.ad, await koleksiyonHtml(x), '', 'Paylaş'))()}>
              Paylaş
            </button>
            <button className="lz-btn-soft !min-h-[48px] text-[13.5px]" onClick={() => setDuzenle(true)}>
              Düzenle
            </button>
          </div>
          <KapakBolumu x={x} />
          <AyniPaylasim x={x} />
          <YerBolumu x={x} />
          {x.tur === 'guzellik' && (
            <>
              <Satir ad="Ürün" deger={x.ad} />
              <Satir ad="Marka" deger={x.marka} />
              <Satir ad="Ne işe yarar" deger={x.neIsYarar} />
              <Satir ad="Ne için" deger={x.neIcin} />
              <Satir ad="Fiyat" deger={x.fiyat} />
              <Satir ad="Ürün linki" deger={x.urunLinki ? 'Aç' : ''} link={x.urunLinki} />
              <Satir ad="Alternatif" deger={x.alternatifLinki ? 'Aç' : ''} link={x.alternatifLinki} />
            </>
          )}
          {x.tur === 'film' && (
            <>
              <AfisAra x={x} />
              <Satir ad="Tür" deger={x.filmTuru} />
              <Satir ad="Yıl" deger={x.yil} />
              <Satir ad="Platform" deger={x.platform} />
              <Satir ad="Durum" deger={x.durum === 'izlendi' ? `İzlendi${x.izlemeTarihi ? ` · ${new Date(x.izlemeTarihi).toLocaleDateString('tr-TR')}` : ''}` : 'İzlenecek'} />
              <div className={`text-[13px] font-semibold ${T_BASLIK}`}>Puanın</div>
              <div className="grid grid-cols-5 gap-1.5" data-film-puan>
                {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                  <button key={n} className={`lz-chip !min-h-[48px] justify-center !px-0 ${x.puan === n ? 'lz-chip-on' : ''}`} onClick={() => g({ puan: x.puan === n ? undefined : n })}>
                    {n}
                  </button>
                ))}
              </div>
              <button className="lz-btn-primary w-full !min-h-[48px]" onClick={() => g(x.durum === 'izlendi' ? { durum: 'izlenecek', izlemeTarihi: undefined } : { durum: 'izlendi', izlemeTarihi: Date.now() })} data-film-izlendi>
                {x.durum === 'izlendi' ? 'İzlenecek olarak geri al' : 'İzlendi olarak işaretle'}
              </button>
            </>
          )}
          {x.tur === 'kokteyl' && (
            <>
              <Satir ad="Bardak" deger={x.bardak} />
              <Satir ad="Alkol" deger={x.alkollu ? 'Alkollü' : 'Alkolsüz'} />
              <div className="flex items-center gap-2" data-kokteyl-kisi>
                <b className={`w-[104px] flex-shrink-0 text-[14px] ${T_BASLIK}`}>Kaç kişilik</b>
                <button className="lz-btn-soft !min-h-[48px] w-12" onClick={() => setKisi(Math.max(1, kisiSay - 1))} aria-label="Azalt">−</button>
                <span className={`text-[16px] font-bold w-10 text-center ${T_BASLIK}`}>{kisiSay}</span>
                <button className="lz-btn-soft !min-h-[48px] w-12" onClick={() => setKisi(kisiSay + 1)} aria-label="Artır">+</button>
              </div>
            </>
          )}
          {x.tur === 'is' && (
            <>
              <Satir ad="Kategori" deger={x.kategori} />
              <Satir ad="Ne yapıyor" deger={x.ozet} />
              <Satir ad="Telefon" deger={x.telefon} link={x.telefon ? `tel:${x.telefon.replace(/[^\d+]/g, '')}` : undefined} />
              <Satir ad="Web sitesi" deger={x.web ? 'Aç' : ''} link={x.web} />
              <Satir ad="Instagram" deger={x.instagram ? `@${x.instagram}` : ''} link={x.instagram ? `https://www.instagram.com/${x.instagram}/` : undefined} />
              <Satir ad="Kaynak" deger={/^https?:/.test(x.kaynak) ? 'Aç' : ''} link={x.kaynak} />
            </>
          )}
          {x.tur === 'diger' && (
            <>
              <Satir ad="Kategori" deger={x.kategori} />
              <Satir ad="Özet" deger={x.ozet} />
              <Satir ad="Kaynak" deger={/^https?:/.test(x.kaynak) ? 'Aç' : ''} link={x.kaynak} />
            </>
          )}
          {x.tur === 'antrenman' && (
            <>
              <Satir ad="Hareket" deger={`${(x.hareketler ?? []).length} hareket`} />
              <Satir ad="Video" deger={x.videoLinki ? 'Aç' : ''} link={x.videoLinki} />
              <Satir ad="Yapma" deger={x.yapmaSayisi ? `${x.yapmaSayisi} kez · Son: ${new Date(x.sonYapma ?? 0).toLocaleDateString('tr-TR')}` : ''} />
              <button className="lz-btn-primary w-full !min-h-[56px] text-[16px]" disabled={!(x.hareketler ?? []).length} onClick={() => setTakip(true)} data-antrenman-basla>
                ▶ Takibe başla
              </button>
            </>
          )}
          <Satir ad="Not" deger={x.not} />
        </section>
        {x.tur === 'guzellik' && (
          <>
            <Liste baslik="Nasıl uygulanır" l={x.adimlar} sirali />
            <Liste baslik="İpuçları" l={x.ipuclari} />
          </>
        )}
        {x.tur === 'kokteyl' && (
          <>
            <Liste baslik="Malzemeler" l={(x.malzemeler ?? []).map((m) => olcekle(m, kisiSay / k0))} />
            <Liste baslik="Hazırlanışı" l={x.adimlar} sirali />
          </>
        )}
        {x.tur === 'antrenman' && (
          <Liste baslik="Hareketler" l={(x.hareketler ?? []).map((h) => [h.ad, h.kas, h.set && `${h.set} set`, h.tekrar && `${h.tekrar} tekrar`, h.sure, h.dinlenme && `dinlenme ${h.dinlenme}`].filter(Boolean).join(' · '))} sirali />
        )}
        {x.etiketler.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {x.etiketler.map((e) => (
              <Link key={e} to={etiketLinki(e)} className="lz-chip !min-h-[40px] text-[13px]">
                {e} ›
              </Link>
            ))}
          </div>
        )}
        {!silSor ? (
          <button className="lz-btn-soft w-full !min-h-[48px] text-[14px]" onClick={() => setSilSor(true)}>
            Sil
          </button>
        ) : (
          <div className="rounded-xl bg-amber-50 px-3 py-2 space-y-2">
            <p className="text-[13.5px] text-amber-900">Bu kayıt silinsin mi?</p>
            <div className="grid grid-cols-2 gap-2">
              <button className="lz-btn-soft !min-h-[48px]" onClick={() => setSilSor(false)}>Vazgeç</button>
              <button
                className="lz-btn-primary !min-h-[48px]"
                onClick={async () => {
                  await lzDb.koleksiyon.delete(x.id!)
                  navigate(`/koleksiyon/${x.tur}`, { replace: true })
                }}
              >
                Sil
              </button>
            </div>
          </div>
        )}
        <div className="h-28" />
      </div>
      <Duzenle x={x} ac={duzenle} kapat={() => setDuzenle(false)} kaydedildi={() => goster('Kaydedildi')} />
      <Toast text={toast} />
    </div>
  )
}

const satirlar = (t: string) => t.split('\n').map((x) => x.trim()).filter(Boolean)
function Duzenle({ x, ac, kapat, kaydedildi }: { x: LzKoleksiyon; ac: boolean; kapat: () => void; kaydedildi: () => void }) {
  const [f, setF] = useState<Record<string, string>>({})
  const [kayit, setKayit] = useState('')
  useEffect(() => {
    if (!ac) return
    setF({
      ad: x.ad,
      not: x.not ?? '',
      etiketler: x.etiketler.join(', '),
      marka: x.marka ?? '',
      neIsYarar: x.neIsYarar ?? '',
      neIcin: x.neIcin ?? '',
      fiyat: x.fiyat ?? '',
      urunLinki: x.urunLinki ?? '',
      alternatifLinki: x.alternatifLinki ?? '',
      adimlar: (x.adimlar ?? []).join('\n'),
      ipuclari: (x.ipuclari ?? []).join('\n'),
      malzemeler: (x.malzemeler ?? []).join('\n'),
      bardak: x.bardak ?? '',
      filmTuru: x.filmTuru ?? '',
      platform: x.platform ?? '',
      kategori: x.kategori ?? '',
      yerAd: x.yerAd ?? '',
      yerAdres: x.yerAdres ?? '',
      yerSehir: x.yerSehir ?? '',
      ozet: x.ozet ?? '',
      telefon: x.telefon ?? '',
      web: x.web ?? '',
      instagram: x.instagram ?? '',
      bolum: x.tur,
      hareketler: (x.hareketler ?? []).map((h) => [h.ad, h.kas, h.set, h.tekrar, h.sure, h.dinlenme].map((v) => v ?? '').join(' | ')).join('\n')
    })
  }, [ac])
  const kutu = (ad: string, k: string, cok = false, ipucu = '') => (
    <label className={`block text-[13px] font-semibold ${T_BASLIK}`}>
      {ad}
      {cok ? (
        <textarea className="lz-input mt-1 font-normal" rows={3} placeholder={ipucu} value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
      ) : (
        <input className="lz-input mt-1 font-normal" placeholder={ipucu} value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
      )}
    </label>
  )
  const kaydet = async () => {
    const ortak: Partial<LzKoleksiyon> = { yerAd: (f.yerAd ?? '').trim(), yerAdres: (f.yerAdres ?? '').trim(), yerSehir: (f.yerSehir ?? '').trim(), ad: (f.ad ?? '').trim() || x.ad, not: (f.not ?? '').trim(), etiketler: [...new Set((f.etiketler ?? '').split(',').map((e) => e.trim()).filter(Boolean))].slice(0, 10), updatedAt: Date.now() }
    const ozel: Partial<LzKoleksiyon> =
      x.tur === 'guzellik'
        ? { marka: f.marka.trim(), neIsYarar: f.neIsYarar.trim(), neIcin: f.neIcin.trim(), fiyat: f.fiyat.trim(), urunLinki: f.urunLinki.trim(), alternatifLinki: f.alternatifLinki.trim(), adimlar: satirlar(f.adimlar), ipuclari: satirlar(f.ipuclari) }
        : x.tur === 'kokteyl'
          ? { malzemeler: satirlar(f.malzemeler), adimlar: satirlar(f.adimlar), bardak: f.bardak.trim() }
          : x.tur === 'film'
            ? { filmTuru: f.filmTuru.trim(), platform: f.platform.trim() }
            : x.tur === 'diger'
              ? { kategori: f.kategori.trim() || 'Genel', ozet: f.ozet.trim() }
            : x.tur === 'is'
              ? { kategori: f.kategori.trim() || 'Firma', ozet: f.ozet.trim(), telefon: f.telefon.trim(), web: f.web.trim(), instagram: f.instagram.trim().replace(/^@/, '') }
            : {
                hareketler: satirlar(f.hareketler).map((t) => {
                  const [ad = '', kas = '', set = '', tekrar = '', sure = '', dinlenme = ''] = t.split('|').map((v) => v.trim())
                  return { ad, kas, set, tekrar, sure, dinlenme }
                }).filter((h) => h.ad)
              }
    // 1.0.325: Bölüm değiştirilebilir (ör. Diğer → İş & Alışveriş); alanlar korunur
    const bolum = (f.bolum || x.tur) as LzKolTur
    const tasima: Partial<LzKoleksiyon> = bolum !== x.tur ? { tur: bolum, ...((bolum === 'diger' || bolum === 'is') && !(ozel.kategori ?? x.kategori) ? { kategori: bolum === 'is' ? 'Firma' : 'Genel' } : {}) } : {}
    // 1.0.326: Yer kutularından birine Google Haritalar linki yapıştırıldıysa çözülür (ad, adres, şehir, konum)
    const hLink = haritaLinki(`${f.yerAd ?? ''} ${f.yerAdres ?? ''} ${f.yerSehir ?? ''}`)
    if (hLink) {
      const temizle = (v?: string) => (v ?? '').replace(hLink, '').trim()
      Object.assign(ortak, { yerAd: temizle(ortak.yerAd), yerAdres: temizle(ortak.yerAdres), yerSehir: temizle(ortak.yerSehir) })
    } else if ((ortak.yerAd ?? '') !== (x.yerAd ?? '') || (ortak.yerAdres ?? '') !== (x.yerAdres ?? '')) {
      // Yer elle değiştirildi: eski konum / link artık geçersiz
      Object.assign(ortak, { yerLink: undefined, yerLat: undefined, yerLon: undefined })
    }
    await lzDb.koleksiyon.update(x.id!, { ...ortak, ...ozel, ...tasima })
    if (hLink) {
      setKayit('Haritadaki yer okunuyor…')
      const s = await yeriHaritaLinkinden(x.id!, hLink, ortak.yerAd || x.ad)
      setKayit('')
      if (!s.cozuldu) alert('Linkteki yerin adı okunamadı ama link kaydedildi: Yol tarifi ve Haritada aç bu linkle açılır.')
    }
    kapat()
    kaydedildi()
  }
  return (
    <Sheet open={ac} onClose={kapat} title="Düzenle">
      <div className="space-y-3">
        <label className={`block text-[13px] font-semibold ${T_BASLIK}`}>
          Bölüm
          <select className="lz-input mt-1 font-normal" value={f.bolum ?? x.tur} onChange={(e) => setF({ ...f, bolum: e.target.value })} data-kol-bolum>
            {KOL_TURLER.filter((k) => !k.gizli || k.tur === x.tur).map((k) => (
              <option key={k.tur} value={k.tur}>{k.ad}</option>
            ))}
          </select>
        </label>
        {kutu('Ad', 'ad')}
        {x.tur === 'guzellik' && (
          <>
            {kutu('Marka', 'marka')}
            {kutu('Ne işe yarar', 'neIsYarar')}
            {kutu('Ne için', 'neIcin')}
            {kutu('Fiyat (TL)', 'fiyat')}
            {kutu('Ürün linki', 'urunLinki')}
            {kutu('Alternatif linki', 'alternatifLinki')}
            {kutu('Nasıl uygulanır (her satıra bir adım)', 'adimlar', true)}
            {kutu('İpuçları (her satıra bir tane)', 'ipuclari', true)}
          </>
        )}
        {x.tur === 'kokteyl' && (
          <>
            {kutu('Malzemeler (her satıra bir tane, oranıyla)', 'malzemeler', true)}
            {kutu('Hazırlanışı (her satıra bir adım)', 'adimlar', true)}
            {kutu('Bardak', 'bardak')}
          </>
        )}
        {x.tur === 'film' && (
          <>
            {kutu('Tür', 'filmTuru')}
            {kutu('Platform', 'platform')}
          </>
        )}
        {x.tur === 'is' && (
          <>
            {kutu('Kategori', 'kategori', false, 'örn. Toptancı, Mağaza, Tedarikçi')}
            {kutu('Ne yapıyor', 'ozet', true)}
            {kutu('Telefon', 'telefon')}
            {kutu('Web sitesi', 'web')}
            {kutu('Instagram', 'instagram', false, 'hesap adı')}
          </>
        )}
        {x.tur === 'diger' && (
          <>
            {kutu('Kategori', 'kategori', false, 'aşağıdan seç')}
            <div className="flex flex-wrap gap-1.5" data-kategori-sec>
              {DIGER_KATEGORILER.map((k) => (
                <button key={k} type="button" className={`lz-chip !min-h-[40px] text-[13px] ${f.kategori === k ? 'lz-chip-on' : ''}`} onClick={() => setF({ ...f, kategori: k })}>
                  {k}
                </button>
              ))}
            </div>
            {kutu('Özet', 'ozet', true)}
          </>
        )}
        {x.tur === 'antrenman' && kutu('Hareketler (her satıra: ad | kas | set | tekrar | süre | dinlenme)', 'hareketler', true)}
        {kutu('Yer (mağaza, atölye, bar… ya da Google Haritalar linki)', 'yerAd', false, 'ad yaz ya da Haritalar linkini yapıştır')}
        {kutu('Yer adresi', 'yerAdres')}
        {kutu('Yer şehri', 'yerSehir')}
        {kutu('Not', 'not', true)}
        {kutu('Etiketler (virgülle)', 'etiketler')}
        <button className="lz-btn-primary w-full !min-h-[48px]" disabled={!!kayit} onClick={() => void kaydet()}>
          {kayit || 'Kaydet'}
        </button>
      </div>
    </Sheet>
  )
}

// ANTRENMAN TAKİP: Pişirme modu gibi; tam ekran, ekran kararmaz, büyük yazı, Sonraki ile ilerler, Oku o anki hareketi okur
function AntrenmanTakip({ x, kapat }: { x: LzKoleksiyon; kapat: () => void }) {
  const h = x.hareketler ?? []
  const [i, setI] = useState(0)
  useEffect(() => {
    let kilit: { release: () => Promise<void> } | null = null
    const al = async () => {
      try {
        const wl = (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock
        if (wl) kilit = await wl.request('screen')
      } catch {
        /* desteklenmiyor */
      }
    }
    void al()
    const gorunur = () => document.visibilityState === 'visible' && void al()
    document.addEventListener('visibilitychange', gorunur)
    return () => {
      document.removeEventListener('visibilitychange', gorunur)
      void kilit?.release().catch(() => {})
      void sesiDurdur()
    }
  }, [])
  const a = h[i]
  const yazi = a ? [a.ad, a.set && `${a.set} set`, a.tekrar && `${a.tekrar} tekrar`, a.sure, a.dinlenme && `dinlenme ${a.dinlenme}`].filter(Boolean).join(', ') : ''
  const bitir = async () => {
    await lzDb.koleksiyon.update(x.id!, { yapmaSayisi: (x.yapmaSayisi ?? 0) + 1, sonYapma: Date.now() })
    kapat()
  }
  return (
    <div className="fixed inset-0 z-50 bg-[#FAF6EC] dark:bg-[#16130F] flex flex-col" data-antrenman-takip>
      <div className="px-4 py-3 flex items-center gap-3 bg-[#1A1712] text-white">
        <button className="w-10 h-10 rounded-xl bg-white/15" onClick={kapat} aria-label="Kapat">✕</button>
        <div className="flex-1 min-w-0 font-semibold truncate">{x.ad}</div>
        <div className="text-[14px]">
          {i + 1} / {h.length}
        </div>
      </div>
      <div className="h-1.5 bg-black/10">
        <div className="h-full bg-lz-600" style={{ width: `${((i + 1) / Math.max(1, h.length)) * 100}%` }} />
      </div>
      <div className="flex-1 overflow-y-auto px-5 py-6 space-y-4">
        <div className={`text-[28px] font-bold leading-tight ${T_BASLIK}`}>{a?.ad}</div>
        {a?.kas && <div className={`text-[18px] ${T_GOVDE}`}>Kas grubu: {a.kas}</div>}
        <div className="grid grid-cols-2 gap-3 text-[20px]">
          {[
            ['Set', a?.set],
            ['Tekrar', a?.tekrar],
            ['Süre', a?.sure],
            ['Dinlenme', a?.dinlenme]
          ].map(([b, d]) => (
            <div key={b} className="lz-card">
              <div className={`text-[13px] ${T_SOLUK}`}>{b}</div>
              <div className={`font-bold ${d ? T_BASLIK : T_SOLUK}`}>{d || YOK}</div>
            </div>
          ))}
        </div>
        {h[i + 1] && <div className={`text-[15px] ${T_SOLUK}`}>Sıradaki: {h[i + 1].ad}</div>}
      </div>
      <div className="px-4 pb-6 pt-2 space-y-2">
        {i < h.length - 1 ? (
          <button className="lz-btn-primary w-full !min-h-[64px] text-[20px]" onClick={() => setI(i + 1)} data-takip-sonraki>
            Sonraki
          </button>
        ) : (
          <button className="lz-btn-primary w-full !min-h-[64px] text-[20px]" onClick={() => void bitir()} data-takip-bitir>
            Bitirdim ✓
          </button>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button className="lz-btn-soft !min-h-[48px]" disabled={i === 0} onClick={() => setI(Math.max(0, i - 1))}>
            ‹ Geri
          </button>
          <button className="lz-btn-soft !min-h-[48px]" onClick={() => void sesliOku(yazi)}>
            🔊 Oku
          </button>
        </div>
      </div>
    </div>
  )
}

export { KOL_TURLER }
