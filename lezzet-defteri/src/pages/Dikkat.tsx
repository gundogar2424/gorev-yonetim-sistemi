import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { addToShopping, lzDb } from '../db'
import type { LzDikkat, LzHesap } from '../types'
import { apiAnahtari, saglayici } from '../lib/ai'
import { ALAKA, GUVEN, alakaYazi, guvenYazi, DIKKAT_CIPLER, YOK, dikkatHarita, dikkatKaydet, dikkatKonum, dikkatTamamla, dikkatYol, whatsappLinki, yurtDisi, dikkatAdi, dikkatLinki, fikirdenFirmaAra } from '../lib/dikkat'
import type { DikkatBilgi } from '../lib/ai'
import { disariAc } from '../lib/disariAc'
import { fotoOku } from '../lib/image'
import { ListeyeEkle } from '../components/ListeyeEkle'
import { dikkatHtml, dosyaPaylas } from '../lib/paylas'
import { mesafeKm, mesafeYaz } from '../lib/mekan'
import { merkezAl, useMerkez } from '../lib/merkez'
import { MESAFE_KM, MesafeCipleri } from '../components/DahaFazla'
import { Header, Icon, Sheet, T_BASLIK, T_GOVDE, T_SOLUK, Thumb, Toast, useToast } from '../components/ui'

// DIKKATIMI CEKEN YERLER: Mekanlarım'dan ayri liste; yeme-icme mekanlarina karismaz.
// Ustte 3 cip: Tümü, Kültürel, Ürün / Mağaza. Liste yakindan uzaga siralanir ve etiketle suzulur.

// Iki satir tek dokunusluk secim (zorunlu degil). Ayni secime yeniden dokununca kalkar.
function SecimSatirlari({ alaka, guven, degis }: { alaka?: LzDikkat['alaka']; guven?: LzDikkat['guven']; degis: (a: LzDikkat['alaka'], g: LzDikkat['guven']) => void }) {
  return (
    <div className="space-y-2" data-secim-satirlari>
      <div className={`text-[13px] font-semibold ${T_BASLIK}`}>İşimizle alakalı mı?</div>
      <div className="grid grid-cols-3 gap-1.5" data-alaka>
        {ALAKA.map(([k, ad]) => (
          <button key={k} className={`lz-chip !min-h-[48px] justify-center !px-1 text-[12.5px] !whitespace-normal leading-tight ${alaka === k ? 'lz-chip-on' : ''}`} onClick={() => degis(alaka === k ? undefined : k, guven)}>
            {ad}
          </button>
        ))}
      </div>
      <div className={`text-[13px] font-semibold ${T_BASLIK}`}>Güven?</div>
      <div className="grid grid-cols-3 gap-1.5" data-guven>
        {GUVEN.map(([k, ad]) => (
          <button key={k} className={`lz-chip !min-h-[48px] justify-center !px-1 text-[12.5px] !whitespace-normal leading-tight ${(guven ?? 'bilinmiyor') === k ? 'lz-chip-on' : ''}`} onClick={() => degis(alaka, k)}>
            {ad}
          </button>
        ))}
      </div>
    </div>
  )
}
// Kartta kucuk etiket: "İşimizle alakalı · Güvenilir"; Şüpheli - Kötü ise kucuk kirmizi uyari
function SecimEtiketi({ x }: { x: LzDikkat }) {
  const yazi = [alakaYazi(x), x.guven && x.guven !== 'bilinmiyor' && x.guven !== 'supheli' ? guvenYazi(x) : ''].filter(Boolean).join(' · ')
  return (
    <>
      {yazi && <div className={`text-[11.5px] font-semibold ${T_SOLUK}`} data-secim-etiket>{yazi}</div>}
      {x.guven === 'supheli' && <div className="text-[11.5px] font-bold text-rose-700 dark:text-rose-300" data-supheli>⚠ Şüpheli - Kötü</div>}
    </>
  )
}
// Detayda Genel bolumu satirlari + Düzenle (iki satir ve "Neden?")
// KAPAK: diger kartlardaki gibi kapak fotografi, ortada 48 px yari saydam siyah oynat isareti.
// Dokununca video disarida acilir. Kapak yoksa ayni boyda varsayilan kapak (bosluk kalmaz).
function KapakOynat({ x, className }: { x: LzDikkat; className: string }) {
  const link = dikkatLinki(x)
  return (
    <button
      type="button"
      className={`relative block w-full overflow-hidden ${className}`}
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        if (link) void disariAc(link)
      }}
      aria-label="Videoyu aç"
      data-kapak-oynat
    >
      <Thumb src={x.foto} className="w-full h-full" />
      {link && (
        <span className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <span className="w-12 h-12 rounded-full bg-black/45 flex items-center justify-center text-white">
            <Icon name="play" className="w-6 h-6" />
          </span>
        </span>
      )}
    </button>
  )
}

// Genel bolumundeki iki satir + DUZENLE: her sey duzenlenir (sen kategorize edersin). Senin duzenlemen yapay zekaca uzerine yazilmaz.
function SecimDetay({ x }: { x: LzDikkat }) {
  const satir = (ad: string, deger: string, kirmizi = false) => (
    <div className="flex items-start gap-2 text-[14px]">
      <b className={`w-[104px] flex-shrink-0 ${T_BASLIK}`}>{ad}</b>
      <span className={`flex-1 min-w-0 [overflow-wrap:anywhere] ${kirmizi ? 'text-rose-700 dark:text-rose-300 font-semibold' : deger ? T_GOVDE : T_SOLUK}`}>{deger || YOK}</span>
    </div>
  )
  return (
    <>
      {satir('İşimizle alakalı mı?', alakaYazi(x))}
      {satir('Güven?', x.guven ? guvenYazi(x) : '', x.guven === 'supheli')}
      {x.guven === 'supheli' && satir('Neden?', x.guvenNot ?? '')}
      <TamDuzenle x={x} />
      <ListeyeEkle oge={{ tablo: 'dikkat', id: x.id!, ad: x.ad }} />
    </>
  )
}

const satirlar = (t: string) => t.split('\n').map((x) => x.trim()).filter(Boolean)
const virgul = (t: string) => [...new Set(t.split(',').map((x) => x.trim()).filter(Boolean))]
const hesapYaz = (h?: LzHesap) => h?.link ?? ''
function hesapOku(t: string, taban: string): LzHesap | undefined {
  const v = t.trim()
  if (!v) return undefined
  if (/^https?:\/\//i.test(v)) return { ad: v.replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').pop()!.replace(/^@/, ''), link: v }
  const ad = v.replace(/^@/, '')
  return { ad, link: taban + ad }
}
function TamDuzenle({ x }: { x: LzDikkat }) {
  const [ac, setAc] = useState(false)
  const [f, setF] = useState<Record<string, string>>({})
  const [kategori, setKategori] = useState<LzDikkat['kategori']>(x.kategori)
  const [isYerinde, setIsYerinde] = useState<'' | 'evet' | 'hayir'>('')
  const [alaka, setAlaka] = useState(x.alaka)
  const [guven, setGuven] = useState(x.guven)
  const [foto, setFoto] = useState(x.foto) // Düzenle: fotoğraf da degisir
  const fikir = kategori === 'fikir'
  const alisveris = kategori === 'alisveris'
  const baslat = () => {
    setF({
      ad: x.ad,
      ulke: x.ulke ?? '',
      neIcin: x.neIcin,
      kaynak: x.kaynak,
      adimlar: (x.adimlar ?? []).join('\n'),
      malzemeler: (x.malzemeler ?? []).join('\n'),
      aletler: (x.aletler ?? []).join('\n'),
      magaza: x.magaza ?? '',
      haul: (x.haul ?? []).map((u) => [u.ad, u.fiyat || (u.not ? YOK : ''), u.not].filter(Boolean).join(' — ')).join('\n'),
      urunler: x.urunler.join('\n'),
      etiketler: x.etiketler.join(', '),
      neden: x.guvenNot ?? '',
      sehir: x.sehir,
      ilce: x.ilce,
      adres: x.adres,
      instagram: hesapYaz(x.instagram),
      tiktok: hesapYaz(x.tiktok),
      youtube: hesapYaz(x.youtube),
      facebook: hesapYaz(x.facebook),
      web: x.web,
      mail: x.mail,
      telefon: x.telefon
    })
    setKategori(x.kategori)
    setFoto(x.foto)
    setIsYerinde(x.isYerinde === undefined ? '' : x.isYerinde ? 'evet' : 'hayir')
    setAlaka(x.alaka)
    setGuven(x.guven)
    setAc(true)
  }
  const kutu = (ad: string, k: string, cok = false, ipucu = '') => (
    <label className={`block text-[13px] font-semibold ${T_BASLIK}`}>
      {ad}
      {cok ? (
        <textarea className="lz-input mt-1 font-normal" rows={3} placeholder={ipucu} value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} data-duzenle={k} />
      ) : (
        <input className="lz-input mt-1 font-normal" placeholder={ipucu} value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} data-duzenle={k} />
      )}
    </label>
  )
  const kaydet = async () => {
    const ortak: Partial<LzDikkat> = {
      ad: (f.ad ?? '').trim(),
      kategori,
      ulke: (f.ulke ?? '').trim(),
      neIcin: (f.neIcin ?? '').trim().slice(0, 200),
      kaynak: (f.kaynak ?? '').trim() || x.kaynak,
      foto,
      etiketler: virgul(f.etiketler ?? '').slice(0, 10),
      alaka,
      guven,
      guvenNot: guven === 'supheli' ? (f.neden ?? '').trim().slice(0, 300) : '',
      elle: true // senin secimin gecerli kalir; yapay zeka tekrar uzerine yazmaz
    }
    const ozel: Partial<LzDikkat> = alisveris
      ? {
          magaza: (f.magaza ?? '').trim(),
          // Her satir bir urun; fiyat varsa " — " ile ayrilir
          // "Ürün — fiyat — not"; fiyat Belirtilmemiş ise bos tutulur (uydurulmaz)
          haul: satirlar(f.haul ?? '').map((t) => {
            const [ad, fy = '', ...nt] = t.split(/\s+—\s+/)
            const fiyat = fy.trim() === YOK ? '' : fy.trim()
            const not = nt.join(' — ').trim()
            return { ad: ad.trim(), ...(fiyat ? { fiyat } : {}), ...(not ? { not } : {}) }
          })
        }
      : fikir
      ? { adimlar: satirlar(f.adimlar ?? ''), malzemeler: satirlar(f.malzemeler ?? ''), aletler: satirlar(f.aletler ?? ''), isYerinde: isYerinde === '' ? undefined : isYerinde === 'evet' }
      : {
          urunler: satirlar(f.urunler ?? ''),
          sehir: (f.sehir ?? '').trim(),
          ilce: (f.ilce ?? '').trim(),
          adres: (f.adres ?? '').trim(),
          instagram: hesapOku(f.instagram ?? '', 'https://www.instagram.com/'),
          tiktok: hesapOku(f.tiktok ?? '', 'https://www.tiktok.com/@'),
          youtube: hesapOku(f.youtube ?? '', 'https://www.youtube.com/@'),
          facebook: hesapOku(f.facebook ?? '', 'https://www.facebook.com/'),
          web: (f.web ?? '').trim() && !/^https?:\/\//i.test(f.web.trim()) ? `https://${f.web.trim()}` : (f.web ?? '').trim(),
          mail: (f.mail ?? '').trim(),
          telefon: (f.telefon ?? '').trim()
        }
    await lzDb.dikkat.update(x.id!, { ...ortak, ...ozel })
    setAc(false)
  }
  const turCip = (k: LzDikkat['kategori'], ad: string) => (
    <button key={k} className={`lz-chip !min-h-[48px] justify-center !px-1 text-[12.5px] !whitespace-normal leading-tight ${kategori === k ? 'lz-chip-on' : ''}`} onClick={() => setKategori(k)}>
      {ad}
    </button>
  )
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <button className="lz-btn-soft w-full !min-h-[48px] text-[13.5px]" onClick={baslat} data-secim-duzenle>
          Düzenle
        </button>
        {/* Paylaş: mekan paylasimi gibi tek HTML dosyasi */}
        <button className="lz-btn-soft w-full !min-h-[48px] text-[13.5px]" onClick={() => void (async () => dosyaPaylas(dikkatAdi(x), await dikkatHtml(x), '', x.kategori === 'fikir' ? 'Fikri paylaş' : x.kategori === 'alisveris' ? 'Alışverişi paylaş' : 'Firmayı paylaş'))()} data-dikkat-paylas>
          Paylaş
        </button>
      </div>
      <Sheet open={ac} onClose={() => setAc(false)} title="Düzenle">
        <div className="space-y-3" data-tam-duzenle>
          {kutu(alisveris ? 'Alışveriş adı' : fikir ? 'Fikir adı' : 'Firma adı', 'ad', false, x.hesapIpucu ? `İpucu: @${x.hesapIpucu}` : 'Adını yaz')}
          <div className={`text-[13px] font-semibold ${T_BASLIK}`}>Tür</div>
          <div className="grid grid-cols-3 gap-1.5" data-duzenle-tur>
            {turCip('kulturel', 'Kültürel')}
            {turCip('urun', 'Ürün / Mağaza')}
            {turCip('fikir', 'Fikir')}
            {turCip('alisveris', 'Alışveriş')}
          </div>
          {kutu('Ülke', 'ulke', false, 'örnek: Türkiye, Hindistan')}
          {kutu('Video linki', 'kaynak', false, 'https://…')}
          <div className={`text-[13px] font-semibold ${T_BASLIK}`}>Fotoğraf</div>
          <div className="flex items-center gap-2" data-duzenle-foto>
            <Thumb src={foto} className="w-16 h-12 rounded-lg" />
            <label className="lz-btn-soft flex-1 !min-h-[48px] text-[13px] cursor-pointer">
              Fotoğraf seç
              <input type="file" accept="image/*" className="hidden" onChange={(e) => { const fl = e.target.files?.[0]; if (fl) void fotoOku(fl).then(setFoto) }} />
            </label>
            {foto && (
              <button className="lz-btn-soft !min-h-[48px] !px-3 text-[13px]" onClick={() => setFoto('')}>
                Kaldır
              </button>
            )}
          </div>
          {fikir && (
            <>
              <div className={`text-[13px] font-semibold ${T_BASLIK}`}>İş yerinde yapılabilir</div>
              <div className="grid grid-cols-3 gap-1.5" data-duzenle-isyeri>
                {(
                  [
                    ['evet', 'Evet'],
                    ['hayir', 'Hayır'],
                    ['', 'Belirtilmemiş']
                  ] as const
                ).map(([k, ad]) => (
                  <button key={ad} className={`lz-chip !min-h-[48px] justify-center !px-1 text-[12.5px] !whitespace-normal leading-tight ${isYerinde === k ? 'lz-chip-on' : ''}`} onClick={() => setIsYerinde(k)}>
                    {ad}
                  </button>
                ))}
              </div>
            </>
          )}
          {kutu('Ne için', 'neIcin')}
          {alisveris ? (
            <>
              {kutu('Mağaza', 'magaza', false, 'örnek: Metro')}
              {kutu('Ürünler (her satıra bir ürün: Ürün — fiyat — not)', 'haul', true, 'Metro Chef Churros — 285 TL — 32 adet')}
            </>
          ) : fikir ? (
            <>
              {kutu('Nasıl yapılıyor (her satıra bir adım)', 'adimlar', true)}
              {kutu('Malzeme (her satıra bir malzeme)', 'malzemeler', true)}
              {kutu('Makine / Alet (her satıra bir tane)', 'aletler', true)}
            </>
          ) : (
            <>
              {kutu('Şehir', 'sehir')}
              {kutu('İlçe', 'ilce')}
              {kutu('Adres', 'adres')}
              {kutu('Instagram', 'instagram', false, 'hesap adı ya da link')}
              {kutu('TikTok', 'tiktok', false, 'hesap adı ya da link')}
              {kutu('YouTube', 'youtube', false, 'hesap adı ya da link')}
              {kutu('Facebook', 'facebook', false, 'hesap adı ya da link')}
              {kutu('Web sitesi', 'web')}
              {kutu('Mail adresi', 'mail')}
              {kutu('Telefon / WhatsApp', 'telefon')}
              {kutu('Ürünler (her satıra bir ürün)', 'urunler', true)}
            </>
          )}
          <SecimSatirlari
            alaka={alaka}
            guven={guven}
            degis={(a, g) => {
              setAlaka(a)
              setGuven(g)
            }}
          />
          {guven === 'supheli' && kutu('Neden?', 'neden', true)}
          {kutu('Etiketler (virgülle ayır, en fazla 10)', 'etiketler')}
          <div className="grid grid-cols-2 gap-2">
            <button className="lz-btn-soft !min-h-[48px]" onClick={() => setAc(false)}>
              Vazgeç
            </button>
            <button className="lz-btn-primary !min-h-[48px]" onClick={() => void kaydet()} data-secim-kaydet>
              Kaydet
            </button>
          </div>
        </div>
      </Sheet>
    </>
  )
}

const gemini = () => !!apiAnahtari() && saglayici() === 'gemini'

export default function Dikkat() {
  const navigate = useNavigate()
  const [sp, setSp] = useSearchParams()
  const liste = useLiveQuery(() => lzDb.dikkat.toArray(), [], [] as LzDikkat[]) ?? []
  const mz = useMerkez()
  const [cip, setCip] = useState<'' | LzDikkat['kategori']>('')
  const [isYeri, setIsYeri] = useState(false) // Fikir: yalnizca İş yerinde yapılabilir = Evet
  // 3 suzgec: İşimizle Alakalı / Güvenilir / Şüpheli - Kötü (secili olana yeniden basinca kapanir)
  const [isaret, setIsaret] = useState<'' | 'is' | 'guvenilir' | 'supheli'>('')
  // Mesafe: Mekanlarım ile ayni set, baslangic 1 km. Yurt disi fikirler etkilenmez, hep en altta
  const [dkm, setDkm] = useState<number>(MESAFE_KM[0])
  const [belirsiz, setBelirsiz] = useState<{ bilgi: DikkatBilgi; kaynak: string; neIcin: string } | null>(null)
  const etiket = sp.get('etiket') ?? ''
  const [girdi, setGirdi] = useState('')
  const [neIcinAc, setNeIcinAc] = useState(false)
  const [neIcin, setNeIcin] = useState('')
  const [alaka, setAlaka] = useState<LzDikkat['alaka']>()
  const [guven, setGuven] = useState<LzDikkat['guven']>()
  // Yeni kayda formdaki iki secim yazilir (var olan kayit degismez)
  const secimYaz = async (id: number) => {
    if (alaka || guven) await lzDb.dikkat.update(id, { alaka, guven })
    setAlaka(undefined)
    setGuven(undefined)
  }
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
      const r = await dikkatKaydet(girdi, neIcin, setDurum)
      // Tur emin degilse tek soru: "Bu fikir mi, firma mı?" (ikinci arama yapilmaz)
      if (r.belirsiz) {
        setBelirsiz({ bilgi: r.belirsiz, kaynak: r.kaynak, neIcin: r.neIcin })
        setDurum('')
        return
      }
      const { id, yeni } = r
      if (yeni) await secimYaz(id)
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

  const turSec = async (tur: 'fikir' | 'urun') => {
    if (!belirsiz) return
    const b = belirsiz
    setBelirsiz(null)
    try {
      const { id, yeni } = await dikkatTamamla(b.bilgi, b.kaynak, b.neIcin, tur, setDurum)
      if (yeni) await secimYaz(id)
      setGirdi('')
      setNeIcin('')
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
    .filter((x) => (!cip || x.kategori === cip) && (!etiket || x.etiketler.includes(etiket)) && (!(cip === 'fikir' && isYeri) || x.isYerinde === true))
    .filter((x) => !isaret || (isaret === 'is' ? x.alaka === 'is' : x.guven === isaret))
    .filter((x) => {
      const k = km(x)
      return yurtDisi(x) || k === undefined || k <= dkm // konumu bilinmeyen uydurulmaz, elenmez; yurt disi hep gorunur
    })
    // Turkiye'dekiler yakindan uzaga; yurt disi en altta
    .sort((a, b) => Number(yurtDisi(a)) - Number(yurtDisi(b)) || (km(a) ?? 1e9) - (km(b) ?? 1e9) || b.createdAt - a.createdAt)

  return (
    <div>
      <Header title="Dikkatimi Çeken Yerler" subtitle={liste.length ? `${liste.length} kayıt` : 'Kültürel yerler, mağazalar, atölyeler'} back />
      <div className="px-4 pt-3 space-y-3">
        <div className="flex flex-wrap gap-1.5" data-dikkat-cipler>
          {DIKKAT_CIPLER.map(([k, ad]) => (
            <button key={k} className={`lz-chip !min-h-[48px] text-[13.5px] ${cip === k ? 'lz-chip-on' : ''}`} onClick={() => { setCip(k); if (k !== 'fikir') setIsYeri(false) }}>
              {ad}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5" data-dikkat-isaret>
          {(
            [
              ['is', 'İşimizle Alakalı'],
              ['guvenilir', 'Güvenilir'],
              ['supheli', 'Şüpheli - Kötü']
            ] as const
          ).map(([k, ad]) => (
            <button key={k} className={`lz-chip !min-h-[48px] text-[13.5px] ${isaret === k ? 'lz-chip-on' : ''}`} onClick={() => setIsaret(isaret === k ? '' : k)}>
              {ad}
            </button>
          ))}
          {/* İş yerinde yapılabilir: yalnizca Fikir cipi seciliyken (acilinca yalnizca Evet olanlar) */}
          {cip === 'fikir' && (
            <button className={`lz-chip !min-h-[48px] text-[13.5px] ${isYeri ? 'lz-chip-on' : ''}`} onClick={() => setIsYeri(!isYeri)} data-isyeri-suzgec>
              İş yerinde yapılabilir
            </button>
          )}
        </div>
        <MesafeCipleri km={dkm} sec={setDkm} />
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
              <KapakOynat x={x} className="aspect-[4/3] rounded-[10px]" />
              <div className={`lz-baslik font-semibold text-[14.5px] leading-snug line-clamp-2 ${x.ad ? T_BASLIK : T_SOLUK}`}>{dikkatAdi(x)}</div>
              {x.kategori === 'alisveris' ? (
                <div className={`text-[12px] ${T_SOLUK}`}>
                  Alışveriş · {x.magaza || YOK} · {(x.haul ?? []).length} ürün
                </div>
              ) : x.kategori === 'fikir' ? (
                <div className={`text-[12px] ${T_SOLUK}`}>
                  Fikir · {x.ulke || YOK} · İş yerinde yapılabilir: {x.isYerinde === undefined ? YOK : x.isYerinde ? 'Evet' : 'Hayır'}
                </div>
              ) : (
                <div className={`text-[12px] ${T_SOLUK}`}>
                  {[x.sehir || YOK, yurtDisi(x) ? 'Yurt dışı' : km(x) !== undefined ? mesafeYaz(km(x)!) : ''].filter(Boolean).join(' · ')}
                </div>
              )}
              {yurtDisi(x) && <div className="text-[12px] font-semibold text-lz-600">{x.kategori === 'fikir' ? 'Yurt dışı fikir' : 'Yurt dışı'}</div>}
              {x.neIcin && <div className="lz-not text-[15px] leading-tight line-clamp-2">{x.neIcin}</div>}
              <SecimEtiketi x={x} />
            </Link>
          ))}
        </div>
      </div>

      {/* Kaydederken: Ne için dikkatini çekti? (zorunlu degil) */}
      <Sheet open={neIcinAc} onClose={() => setNeIcinAc(false)} title="Ne için dikkatini çekti?">
        <div className="space-y-3" data-neicin>
          <input className="lz-input w-full" placeholder="örnek: Villa duvarı için vazo" value={neIcin} onChange={(e) => setNeIcin(e.target.value)} data-neicin-yazi />
          <p className={`text-[12.5px] ${T_SOLUK}`}>Zorunlu değil; yazarsan kartta görünür.</p>
          <SecimSatirlari
            alaka={alaka}
            guven={guven}
            degis={(a, g) => {
              setAlaka(a)
              setGuven(g)
            }}
          />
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
      {/* Tur emin degilse tek soru; secim kayitta saklanir, bir daha sorulmaz */}
      <Sheet open={!!belirsiz} onClose={() => setBelirsiz(null)} title="Bu fikir mi, firma mı?">
        <div className="grid grid-cols-2 gap-2" data-tur-soru>
          <button className="lz-btn-primary !min-h-[48px]" onClick={() => void turSec('fikir')}>
            Fikir
          </button>
          <button className="lz-btn-soft !min-h-[48px]" onClick={() => void turSec('urun')}>
            Firma
          </button>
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
  if (x.kategori === 'fikir') return <FikirDetay x={x} />
  if (x.kategori === 'alisveris') return <AlisverisDetay x={x} />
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
          <KapakOynat x={x} className="aspect-[16/10] rounded-[10px]" />
          <h2 className={`font-bold text-[17px] ${T_BASLIK}`}>Genel</h2>
          <div className={`lz-baslik font-semibold text-[19px] leading-snug ${x.ad ? T_BASLIK : T_SOLUK}`}>{dikkatAdi(x)}</div>
          <Satir ad="Şehir" deger={[x.ilce, x.sehir].filter(Boolean).join(', ')} />
          <Satir ad="Mesafe" deger={uzak === YOK ? '' : uzak} />
          <div className="flex items-start gap-2 text-[14px]">
            <b className={`w-[104px] flex-shrink-0 ${T_BASLIK}`}>Ne için</b>
            {x.neIcin ? <span className="lz-not text-[17px] leading-tight flex-1">{x.neIcin}</span> : <span className={`flex-1 ${T_SOLUK}`}>{YOK}</span>}
          </div>
          <Satir ad="Fiyat" deger={x.fiyat} />
          <Satir ad="Firma türü" deger={x.firmaTuru} />
          <Satir ad="Kargo / Toptan" deger={kargoToptan} />
          <SecimDetay x={x} />
          {yurtDisi(x) && <Satir ad="Ülke" deger={`${x.ulke} (yurt dışı)`} />}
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

// FIKIR DETAYI: Genel + Nasıl Yapılıyor + Malzeme (İletişim yok; adres, telefon, site aranmaz)
// ALIŞVERİŞ DETAYI: videodaki her urun ayri satir, yaninda +; ustte Tümünü Ekle. Alışveriş listesine eklenir
// (listede zaten olan ikinci kez eklenmez). Grup adi alisverisin adi olur.
function AlisverisDetay({ x }: { x: LzDikkat }) {
  const navigate = useNavigate()
  const [silSor, setSilSor] = useState(false)
  const [toast, goster] = useToast()
  const urunler = x.haul ?? []
  const listede = useLiveQuery(async () => new Set((await lzDb.shopping.where('done').equals(0).toArray()).map((i) => i.text.trim().toLocaleLowerCase('tr'))), []) ?? new Set<string>()
  const grup = dikkatAdi(x)
  const ekle = async (adlar: string[]) => {
    const n = await addToShopping(adlar, 0, grup)
    goster(n ? `${n} ürün Alışveriş listesine eklendi` : 'Hepsi zaten listede')
  }
  const eksik = urunler.filter((u) => !listede.has(u.ad.trim().toLocaleLowerCase('tr')))
  const Satir = ({ ad, deger }: { ad: string; deger: string }) => (
    <div className="flex items-start gap-2 text-[14px]">
      <b className={`w-[104px] flex-shrink-0 ${T_BASLIK}`}>{ad}</b>
      <span className={`flex-1 min-w-0 [overflow-wrap:anywhere] ${deger ? T_GOVDE : T_SOLUK}`}>{deger || YOK}</span>
    </div>
  )
  return (
    <div>
      <Header title="Alışveriş Detayı" subtitle="Alışveriş" back />
      <div className="px-4 pt-3 space-y-3">
        <section className="lz-card p-4 space-y-2.5" data-bolum="genel">
          <KapakOynat x={x} className="aspect-[16/10] rounded-[10px]" />
          <h2 className={`font-bold text-[17px] ${T_BASLIK}`}>Genel</h2>
          <div className={`lz-baslik font-semibold text-[19px] leading-snug ${x.ad ? T_BASLIK : T_SOLUK}`}>{dikkatAdi(x)}</div>
          <Satir ad="Mağaza" deger={x.magaza ?? ''} />
          <SecimDetay x={x} />
          <div className="flex items-start gap-2 text-[14px]">
            <b className={`w-[104px] flex-shrink-0 ${T_BASLIK}`}>Ne için</b>
            {x.neIcin ? <span className="lz-not text-[17px] leading-tight flex-1">{x.neIcin}</span> : <span className={`flex-1 ${T_SOLUK}`}>{YOK}</span>}
          </div>
        </section>
        <section className="lz-card p-4 space-y-2" data-bolum="urunler">
          <h2 className={`font-bold text-[17px] ${T_BASLIK}`}>Ürün Listesi ({urunler.length})</h2>
          {urunler.length > 0 && (
            <button className="lz-btn-primary w-full !min-h-[48px] text-[14px]" disabled={!eksik.length} onClick={() => void ekle(eksik.map((u) => u.ad))} data-tumunu-ekle>
              {eksik.length ? 'Tümünü Alışveriş Listesine Ekle' : '✓ Hepsi listede'}
            </button>
          )}
          {urunler.length ? (
            <ul className="divide-y divide-black/10 dark:divide-white/10" data-haul>
              {urunler.map((u, i) => {
                const var_ = listede.has(u.ad.trim().toLocaleLowerCase('tr'))
                return (
                  <li key={i} className="flex items-center gap-2 py-1.5">
                    <div className="flex-1 min-w-0">
                      <div className={`text-[14.5px] [overflow-wrap:anywhere] ${T_BASLIK}`}>{u.ad}</div>
                      <div className={`text-[12.5px] ${T_SOLUK}`}>{[u.fiyat || YOK, u.not].filter(Boolean).join(' · ')}</div>
                    </div>
                    <button
                      className={`flex-shrink-0 w-12 h-12 rounded-xl text-[22px] font-bold ${var_ ? 'lz-btn-soft' : 'lz-btn-primary'}`}
                      aria-label={var_ ? `${u.ad} listede` : `${u.ad} Alışveriş listesine ekle`}
                      disabled={var_}
                      onClick={() => void ekle([u.ad])}
                      data-urun-ekle
                    >
                      {var_ ? '✓' : '+'}
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className={`text-[14px] ${T_SOLUK}`}>{YOK}</p>
          )}
          {x.etiketler.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1" data-etiketler>
              {x.etiketler.map((e) => (
                <button key={e} className="lz-chip !min-h-[48px] text-[13.5px]" onClick={() => navigate(`/dikkat?etiket=${encodeURIComponent(e)}`)}>
                  {e}
                </button>
              ))}
            </div>
          )}
        </section>
        {!silSor ? (
          <button className="lz-btn-soft w-full !min-h-[48px] text-[14px]" onClick={() => setSilSor(true)}>
            Sil
          </button>
        ) : (
          <div className="rounded-xl bg-amber-50 dark:bg-[#33270f] px-3 py-2 space-y-2">
            <p className="text-[13.5px] text-amber-900 dark:text-amber-200">Bu alışveriş silinsin mi? Alışveriş listesine eklenenler silinmez.</p>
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
        <div className="h-28" />
      </div>
      <Toast text={toast} />
    </div>
  )
}

function FikirDetay({ x }: { x: LzDikkat }) {
  const navigate = useNavigate()
  const [silSor, setSilSor] = useState(false)
  // "Firmanın adresini ara": kullanicinin istegiyle tek arama; bulunursa kayit Firma Detayı'na doner
  const [firmaDurum, setFirmaDurum] = useState('')
  const firmaAra = async () => {
    setFirmaDurum('Firma aranıyor…')
    try {
      setFirmaDurum((await fikirdenFirmaAra(x)) ? '' : 'Firmanın Türkiye adresi bulunamadı. Fikir olarak kaldı, hiçbir bilgi değişmedi.')
    } catch (e) {
      setFirmaDurum(e instanceof Error ? e.message : 'Arama yapılamadı.')
    }
  }
  const Satir = ({ ad, deger }: { ad: string; deger: string }) => (
    <div className="flex items-start gap-2 text-[14px]">
      <b className={`w-[104px] flex-shrink-0 ${T_BASLIK}`}>{ad}</b>
      <span className={`flex-1 min-w-0 [overflow-wrap:anywhere] ${deger ? T_GOVDE : T_SOLUK}`}>{deger || YOK}</span>
    </div>
  )
  return (
    <div>
      <Header title="Fikir Detayı" subtitle="Fikir" back />
      <div className="px-4 pt-3 space-y-3">
        <section className="lz-card p-4 space-y-2.5" data-bolum="genel">
          <KapakOynat x={x} className="aspect-[16/10] rounded-[10px]" />
          <h2 className={`font-bold text-[17px] ${T_BASLIK}`}>Genel</h2>
          <div className={`lz-baslik font-semibold text-[19px] leading-snug ${x.ad ? T_BASLIK : T_SOLUK}`}>{dikkatAdi(x)}</div>
          <Satir ad="Ülke" deger={x.ulke ?? ''} />
          {yurtDisi(x) && <div className="text-[13.5px] font-semibold text-lz-600" data-yurtdisi>Yurt dışı fikir</div>}
          <Satir ad="İş yerinde yapılabilir" deger={x.isYerinde === undefined ? '' : x.isYerinde ? 'Evet' : 'Hayır'} />
          <SecimDetay x={x} />
          <div className="flex items-start gap-2 text-[14px]">
            <b className={`w-[104px] flex-shrink-0 ${T_BASLIK}`}>Ne için</b>
            {x.neIcin ? <span className="lz-not text-[17px] leading-tight flex-1">{x.neIcin}</span> : <span className={`flex-1 ${T_SOLUK}`}>{YOK}</span>}
          </div>
        </section>
        {!yurtDisi(x) && (
          <div className="space-y-1.5">
            <button className="lz-btn-soft w-full !min-h-[48px] text-[14px]" disabled={firmaDurum === 'Firma aranıyor…'} onClick={() => void firmaAra()} data-firma-ara>
              📍 Firmanın adresini ara
            </button>
            <p className={`text-[12.5px] ${firmaDurum ? T_GOVDE : T_SOLUK}`}>
              {firmaDurum || 'Videodaki bir firmaysa adresi ve iletişimi aranır; bulunursa Firma Detayı olur. Bulunamazsa hiçbir şey değişmez.'}
            </p>
          </div>
        )}
        <section className="lz-card p-4 space-y-2" data-bolum="nasil">
          <h2 className={`font-bold text-[17px] ${T_BASLIK}`}>Nasıl Yapılıyor</h2>
          {x.adimlar?.length ? (
            <ol className={`list-decimal pl-5 text-[14px] space-y-0.5 ${T_GOVDE}`}>
              {x.adimlar.map((a, i) => (
                <li key={i}>{a}</li>
              ))}
            </ol>
          ) : (
            <p className={`text-[14px] ${T_SOLUK}`}>{YOK}</p>
          )}
        </section>
        <section className="lz-card p-4 space-y-2" data-bolum="alet">
          <h2 className={`font-bold text-[17px] ${T_BASLIK}`}>Makine / Alet</h2>
          {x.aletler?.length ? (
            <ul className={`list-disc pl-5 text-[14px] space-y-0.5 ${T_GOVDE}`}>
              {x.aletler.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          ) : (
            <p className={`text-[14px] ${T_SOLUK}`}>{YOK}</p>
          )}
        </section>
        <section className="lz-card p-4 space-y-2" data-bolum="malzeme">
          <h2 className={`font-bold text-[17px] ${T_BASLIK}`}>Malzeme</h2>
          {x.malzemeler?.length ? (
            <ul className={`list-disc pl-5 text-[14px] space-y-0.5 ${T_GOVDE}`}>
              {x.malzemeler.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          ) : (
            <p className={`text-[14px] ${T_SOLUK}`}>{YOK}</p>
          )}
          {x.etiketler.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1" data-etiketler>
              {x.etiketler.map((e) => (
                <button key={e} className="lz-chip !min-h-[48px] text-[13.5px]" onClick={() => navigate(`/dikkat?etiket=${encodeURIComponent(e)}`)}>
                  {e}
                </button>
              ))}
            </div>
          )}
        </section>
        {!silSor ? (
          <button className="lz-btn-soft w-full !min-h-[48px] text-[14px]" onClick={() => setSilSor(true)}>
            Sil
          </button>
        ) : (
          <div className="rounded-xl bg-amber-50 dark:bg-[#33270f] px-3 py-2 space-y-2">
            <p className="text-[13.5px] text-amber-900 dark:text-amber-200">Bu fikir silinsin mi?</p>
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
