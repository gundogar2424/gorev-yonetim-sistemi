// 1.0.331 - BÖLÜMLERİM: ana sayfadaki küçük kutuların yerine büyük bölüm kartları (kayıt sayısı + son kaydın fotoğrafı).
// Diğer'in sabit kategorileri (Yemek & Market, Sağlık…) kayıt varsa kendi kartı olur. Liste / 2'li ızgara görünümü seçilir.
import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { lzDb } from '../db'
import type { LzFuar, LzKapak, LzKoleksiyon, LzMekan, LzRecipe } from '../types'
import { Icon, type IconName, T_SOLUK } from './ui'
import { DIGER_KATEGORILER } from '../lib/koleksiyon'
import { bugunStr } from '../lib/fuar'
import { fotoOku } from '../lib/image'
import { SiraRozeti } from '../pages/Sira'
import { useSabitYerler, type SabitYer } from '../lib/sabit'
import { etkinlikSehri, etkinlikler30 } from '../lib/etkinlik'

// 1.0.333: Kültür & sanat kartları (seçili şehrin sabit yerleri + etkinlikleri). Basınca Kültürel yerler sekmesi o bölümle açılır.
export type KulturHedef = { alt: 'etkinlik'; cip: string } | { alt: 'sabit'; turler: string[] }
const KULTUR_GRUPLAR: { anahtar: string; ad: string; turler: string[]; ikon: IconName }[] = [
  { anahtar: 'muze', ad: 'Müzeler', turler: ['Müze'], ikon: 'book' },
  { anahtar: 'tarihi', ad: 'Tarihi yerler', turler: ['Tarihi Yer', 'Ören Yeri', 'Antik Kent', 'Kale', 'Anıt'], ikon: 'star' },
  { anahtar: 'kulturmerkezi', ad: 'Kültür merkezleri & galeriler', turler: ['Kültür Merkezi', 'Galeri'], ikon: 'sparkle' },
  { anahtar: 'doga', ad: 'Parklar & mesire', turler: ['Milli Park', 'Tabiat Parkı', 'Mesire Alanı', 'Piknik Alanı', 'Rekreasyon Alanı'], ikon: 'leaf' },
  { anahtar: 'ibadet', ad: 'Camiler & kiliseler', turler: ['Cami', 'Kilise'], ikon: 'pin' }
]

type Kart = { anahtar: string; ad: string; sayi: number; birim: string; foto: string; ikon: IconName; renk: string; to?: string; tikla?: () => void }

// Kart renkleri: açık temada yumuşak zemin, koyu temada koyu zemin; simge dairesi bölümün rengi
const RENK: Record<string, string> = {
  tarif: 'bg-[#FBE7E1] dark:bg-[#3A211A] [--vurgu:#C2410C]',
  mekan: 'bg-[#FDF1D6] dark:bg-[#3A2E16] [--vurgu:#B7791F]',
  is: 'bg-[#E4EEF9] dark:bg-[#172A3D] [--vurgu:#2B6CB0]',
  guzellik: 'bg-[#FBE4EE] dark:bg-[#3A1A2A] [--vurgu:#B83280]',
  antrenman: 'bg-[#E3F2E1] dark:bg-[#18301C] [--vurgu:#2F855A]',
  film: 'bg-[#ECE6F8] dark:bg-[#271F3D] [--vurgu:#6B46C1]',
  kultur: 'bg-[#E2F1F0] dark:bg-[#15302E] [--vurgu:#2C7A7B]',
  fuar: 'bg-[#FCEBDC] dark:bg-[#3A2516] [--vurgu:#C05621]',
  kategori: 'bg-[#EFEAE0] dark:bg-[#2C261F] [--vurgu:#5C5245]'
}
const KATEGORI_IKON: Record<string, IconName> = {
  'Yemek & Market': 'cart',
  'Ev & Dekorasyon': 'book',
  Sağlık: 'heart',
  'Kişisel Gelişim': 'sparkle',
  'Finans & Para': 'list',
  Teknoloji: 'play',
  Seyahat: 'pin',
  'Bahçe & Bitki': 'leaf',
  'Evcil Hayvan': 'heart',
  'Din & Maneviyat': 'star',
  Eğitim: 'book',
  'Hayat Tüyosu': 'sparkle',
  Diğer: 'file'
}
const KEY_GORUNUM = 'lz-bolum-gorunum'

// Bölümdeki fotoğraflı en son kaydın resmi
const sonFoto = (l: { foto?: string; photo?: string; createdAt: number }[]) => {
  const x = [...l].sort((a, b) => b.createdAt - a.createdAt).find((y) => y.foto || y.photo)
  return x?.foto || x?.photo || ''
}

export function Bolumler({ tarifeGit, mekanaGit, kultureGit }: { tarifeGit: () => void; mekanaGit: () => void; kultureGit: (h: KulturHedef) => void }) {
  const sabitler = useSabitYerler()
  const sehir = etkinlikSehri()
  const tarifler = useLiveQuery(() => lzDb.recipes.toArray(), [], [] as LzRecipe[]) ?? []
  const mekanlar = useLiveQuery(() => lzDb.mekanlar.toArray(), [], [] as LzMekan[]) ?? []
  const kol = useLiveQuery(() => lzDb.koleksiyon.toArray(), [], [] as LzKoleksiyon[]) ?? []
  const kapaklar = useLiveQuery(() => lzDb.kapaklar.toArray(), [], [] as LzKapak[]) ?? []
  const kapakMap = new Map(kapaklar.map((k) => [k.id, k.foto]))
  const [duzen, setDuzen] = useState(false)
  const fuarlar = useLiveQuery(() => lzDb.fuarlar.toArray(), [], [] as LzFuar[]) ?? []
  const [izgara, setIzgara] = useState(() => {
    try {
      return localStorage.getItem(KEY_GORUNUM) !== 'liste'
    } catch {
      return true
    }
  })
  const degistir = () => {
    setIzgara(!izgara)
    try {
      localStorage.setItem(KEY_GORUNUM, izgara ? 'liste' : 'izgara')
    } catch {
      /* tercih saklanamazsa sorun degil */
    }
  }
  const tur = (t: string) => kol.filter((x) => x.tur === t)
  const digerler = tur('diger')
  const sabit = DIGER_KATEGORILER.filter((k) => k !== 'Diğer')
  const kategoriKartlari: Kart[] = DIGER_KATEGORILER.map((k) => {
    // "Diğer" kartı: listede olmayan (eski) kategoriler + Diğer
    const l = k === 'Diğer' ? digerler.filter((x) => !sabit.includes(x.kategori ?? '')) : digerler.filter((x) => x.kategori === k)
    return { anahtar: `kat-${k}`, ad: k, sayi: l.length, birim: 'kayıt', foto: sonFoto(l), ikon: KATEGORI_IKON[k] ?? 'file', renk: RENK.kategori, to: `/koleksiyon/diger?kat=${encodeURIComponent(k)}` }
  }).filter((x) => x.sayi > 0)
  const bugun = bugunStr()
  const kartlar: Kart[] = [
    { anahtar: 'tarif', ad: 'Tarifler', sayi: tarifler.length, birim: 'tarif', foto: sonFoto(tarifler), ikon: 'book', renk: RENK.tarif, tikla: tarifeGit },
    { anahtar: 'mekan', ad: 'Mekanlar', sayi: mekanlar.length, birim: 'mekan', foto: sonFoto(mekanlar), ikon: 'pin', renk: RENK.mekan, tikla: mekanaGit },
    { anahtar: 'is', ad: 'İş & Alışveriş', sayi: tur('is').length, birim: 'yer', foto: sonFoto(tur('is')), ikon: 'cart', renk: RENK.is, to: '/koleksiyon/is' },
    { anahtar: 'guzellik', ad: 'Güzellik', sayi: tur('guzellik').length, birim: 'ürün', foto: sonFoto(tur('guzellik')), ikon: 'heart', renk: RENK.guzellik, to: '/koleksiyon/guzellik' },
    { anahtar: 'antrenman', ad: 'Antrenman', sayi: tur('antrenman').length, birim: 'antrenman', foto: sonFoto(tur('antrenman')), ikon: 'clock', renk: RENK.antrenman, to: '/koleksiyon/antrenman' },
    { anahtar: 'film', ad: 'Film / Dizi', sayi: tur('film').length, birim: 'film', foto: sonFoto(tur('film')), ikon: 'play', renk: RENK.film, to: '/koleksiyon/film' },
    { anahtar: 'fuar', ad: 'Fuarlar', sayi: fuarlar.filter((f) => f.bitis >= bugun).length, birim: 'yaklaşan fuar', foto: '', ikon: 'calendar', renk: RENK.fuar, to: '/fuarlar' },
    ...kategoriKartlari
  ]
  // Kültür & sanat: Mekanlar kartının hemen ardından
  const etk = etkinlikler30(sehir)
  const tiyatro = etk.filter((e) => e.tur === 'Tiyatro')
  const sehirdekiler = (sabitler ?? []).filter((y: SabitYer) => y.sehir === sehir || y.il === sehir)
  const kulturKartlari: Kart[] = [
    { anahtar: 'etkinlik', ad: 'Etkinlikler', sayi: etk.length, birim: etk.length ? 'etkinlik · 30 gün' : 'konser, sergi, festival', foto: '', ikon: 'calendar', renk: RENK.kultur, tikla: () => kultureGit({ alt: 'etkinlik', cip: 'Hepsi' }) },
    { anahtar: 'tiyatro', ad: 'Tiyatro', sayi: tiyatro.length, birim: tiyatro.length ? 'oyun · 30 gün' : 'oyunlara bak', foto: '', ikon: 'users', renk: RENK.kultur, tikla: () => kultureGit({ alt: 'etkinlik', cip: 'Tiyatro' }) },
    ...KULTUR_GRUPLAR.map((g) => {
      const l = sehirdekiler.filter((y) => g.turler.includes(y.tur))
      return { anahtar: g.anahtar, ad: g.ad, sayi: l.length, birim: 'yer', foto: l.find((y) => y.foto)?.foto ?? '', ikon: g.ikon, renk: RENK.kultur, tikla: () => kultureGit({ alt: 'sabit', turler: g.turler.filter((t) => l.some((y) => y.tur === t)) }) }
    }).filter((k) => k.sayi > 0)
  ]
  kartlar.splice(2, 0, ...kulturKartlari)
  // 1.0.334: fotoğrafı olmayan karta yakın bir resim: kültür kartları şehirdeki (yoksa Türkiye'deki) bir yerin fotoğrafı,
  // Fuarlar İş & Alışveriş'teki son fotoğraf. Senin seçtiğin kapak her şeyin önüne geçer.
  const turFoto = (turler: string[]) => sehirdekiler.find((y) => turler.includes(y.tur) && y.foto)?.foto || (sabitler ?? []).find((y) => turler.includes(y.tur) && y.foto)?.foto || ''
  const yedek: Record<string, () => string> = {
    etkinlik: () => turFoto(['Kültür Merkezi', 'Galeri']),
    tiyatro: () => turFoto(['Kültür Merkezi']) || turFoto(['Galeri']),
    fuar: () => sonFoto(tur('is')),
    ...Object.fromEntries(KULTUR_GRUPLAR.map((g) => [g.anahtar, () => turFoto(g.turler)]))
  }
  for (const k of kartlar) k.foto = kapakMap.get(k.anahtar) || k.foto || yedek[k.anahtar]?.() || ''
  // Eski kokteyl kayıtları varsa kartı görünür (yeni kayıt almaz)
  if (tur('kokteyl').length) kartlar.push({ anahtar: 'kokteyl', ad: 'Kokteyl', sayi: tur('kokteyl').length, birim: 'kayıt', foto: sonFoto(tur('kokteyl')), ikon: 'sparkle', renk: RENK.kategori, to: '/koleksiyon/kokteyl' })

  const icerik = (k: Kart) =>
    izgara ? (
      <>
        <div className="relative aspect-[4/3] w-full rounded-xl overflow-hidden flex items-center justify-center bg-white/55 dark:bg-black/20">
          <Icon name={k.ikon} className="w-10 h-10 text-[var(--vurgu)]" />
          {k.foto && <img src={k.foto} alt="" className="absolute inset-0 w-full h-full object-cover" onError={(e) => (e.currentTarget.style.display = 'none')} />}
        </div>
        <div className="pt-2 min-w-0">
          <div className="text-[16px] font-extrabold leading-tight text-[#1A1712] dark:text-white">{k.ad}</div>
          <div className="text-[12px] font-bold uppercase tracking-wide text-[var(--vurgu)] dark:opacity-90">
            {k.sayi || !/^(oyunlara|konser)/.test(k.birim) ? `${k.sayi} ` : ''}{k.birim}
          </div>
        </div>
      </>
    ) : (
      <>
        <div className="flex-1 min-w-0">
          <div className="text-[19px] font-extrabold leading-tight text-[#1A1712] dark:text-white">{k.ad}</div>
          <div className="text-[12.5px] font-bold uppercase tracking-wide mt-1 text-[var(--vurgu)] dark:opacity-90">
            {k.sayi || !/^(oyunlara|konser)/.test(k.birim) ? `${k.sayi} ` : ''}{k.birim}
          </div>
        </div>
        <div className="relative w-[76px] h-[76px] rounded-2xl overflow-hidden flex-shrink-0 flex items-center justify-center bg-white/55 dark:bg-black/20">
          <Icon name={k.ikon} className="w-9 h-9 text-[var(--vurgu)]" />
          {k.foto && <img src={k.foto} alt="" className="absolute inset-0 w-full h-full object-cover" onError={(e) => (e.currentTarget.style.display = 'none')} />}
        </div>
      </>
    )
  const secilecek = useRef('')
  const dosya = useRef<HTMLInputElement>(null)
  const fotoSec = (anahtar: string) => {
    secilecek.current = anahtar
    dosya.current?.click()
  }
  const fotoGeldi = async (f?: File) => {
    if (!f || !secilecek.current) return
    try {
      await lzDb.kapaklar.put({ id: secilecek.current, foto: await fotoOku(f, 700, 0.8), updatedAt: Date.now() })
    } catch (e) {
      alert((e as Error).message)
    }
  }
  const sinif = (k: Kart) => `${k.renk} block rounded-[20px] p-3 active:scale-[0.98] transition text-left ${izgara ? '' : 'flex items-center gap-3 min-h-[100px] px-4'}`

  return (
    <div className="space-y-3" data-bolumler>
      <div className="flex items-center justify-between">
        <h2 className="text-[19px] font-extrabold text-[#1A1712] dark:text-white">Bölümlerim</h2>
        <div className="flex gap-2">
          <button className={`lz-chip !min-h-[44px] text-[13px] ${duzen ? 'lz-chip-on' : ''}`} onClick={() => setDuzen(!duzen)} data-kapak-duzen>
            {duzen ? 'Bitti' : '📷 Kapaklar'}
          </button>
          <button className="lz-chip !min-h-[44px] text-[13px]" onClick={degistir} aria-label="Görünümü değiştir" data-bolum-gorunum>
            <Icon name={izgara ? 'list' : 'book'} className="w-[18px] h-[18px]" /> {izgara ? 'Liste' : 'Izgara'}
          </button>
        </div>
      </div>
      {duzen && <p className={`text-[13px] ${T_SOLUK}`}>Bir karta dokun, telefonundan fotoğraf seç. Seçtiğin kapak yedeğe de girer.</p>}
      <input ref={dosya} type="file" accept="image/*" className="hidden" onChange={(e) => { void fotoGeldi(e.target.files?.[0]); e.target.value = '' }} />
      <div className={izgara ? 'grid grid-cols-2 gap-3' : 'space-y-3'}>
        {kartlar.map((k) =>
          duzen ? (
            <div key={k.anahtar} className={`${sinif(k)} ring-2 ring-dashed ring-[var(--vurgu)] relative`} data-bolum={k.anahtar}>
              <button className="absolute inset-0 z-10" aria-label={`${k.ad} kapağını değiştir`} onClick={() => fotoSec(k.anahtar)} />
              {icerik(k)}
              <div className="flex gap-2 mt-2 relative z-20">
                <button className="lz-chip !min-h-[40px] flex-1 justify-center text-[12.5px]" onClick={() => fotoSec(k.anahtar)}>📷 Seç</button>
                {kapakMap.has(k.anahtar) && (
                  <button className="lz-chip !min-h-[40px] flex-1 justify-center text-[12.5px]" onClick={() => void lzDb.kapaklar.delete(k.anahtar)} data-kapak-kaldir>
                    Kaldır
                  </button>
                )}
              </div>
            </div>
          ) : k.to ? (
            <Link key={k.anahtar} to={k.to} className={sinif(k)} data-bolum={k.anahtar}>
              {icerik(k)}
            </Link>
          ) : (
            <button key={k.anahtar} onClick={k.tikla} className={`${sinif(k)} w-full`} data-bolum={k.anahtar}>
              {icerik(k)}
            </button>
          )
        )}
      </div>
    </div>
  )
}

// Bölüm olmayan araçlar: küçük çipler (Favoriler, Etiketler, Ne pişirsem…)
export function Araclar({ influencerSayi }: { influencerSayi: number }) {
  const l: [string, IconName, string][] = [
    ['/favoriler', 'star', 'Favoriler'],
    ['/etiketler', 'list', 'Etiketler'],
    ['/ne-pisirsem', 'sparkle', 'Ne pişirsem'],
    ['/hype', 'star', 'Hype tarifler'],
    ['/takip', 'users', 'Influencer'],
    ['/diyet', 'leaf', 'Diyetim'],
    ['/sira', 'inbox', 'Sıra']
  ]
  return (
    <div className="flex flex-wrap gap-2" data-araclar>
      {l.map(([to, ikon, ad]) => (
        <Link key={to} to={to} className="lz-chip relative !min-h-[44px] text-[14px] font-bold !text-[#1A1712] dark:!text-white">
          <Icon name={ikon} className="w-[17px] h-[17px]" /> {ad}
          {to === '/sira' && <SiraRozeti />}
          {to === '/takip' && influencerSayi > 0 && (
            <span className={`absolute -top-2 -right-2 min-w-[22px] h-[22px] px-1.5 rounded-full bg-lz-600 text-white text-[12px] font-extrabold flex items-center justify-center ring-2 ring-white dark:ring-[#16130F] ${T_SOLUK}`}>{influencerSayi}</span>
          )}
        </Link>
      ))}
    </div>
  )
}
