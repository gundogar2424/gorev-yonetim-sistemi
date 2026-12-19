import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { lzDb } from '../db'
import type { LzKoleksiyon, LzMekan, LzRecipe } from '../types'
import { Header, T_BASLIK, T_SOLUK, Thumb } from '../components/ui'
import { KOL_TURLER, kolAd } from '../lib/koleksiyon'
import { etiketAdi } from '../lib/mekanGoster'
import { esles } from '../lib/arama'

// 1.0.324: bir etikete dokununca o etiketi tasiyan BUTUN kayitlar (tarif, mekan, film, guzellik, kokteyl, antrenman, diger)
const kucuk = (s: string) => s.trim().toLocaleLowerCase('tr')

export function etiketLinki(e: string): string {
  return `/etiket/${encodeURIComponent(e.trim())}`
}

// Tum bolumlerdeki etiketler ve kac kayitta gectikleri (ayni etiket buyuk/kucuk harf farkiyla tek sayilir)
export function tumEtiketler(tarifler: LzRecipe[], mekanlar: LzMekan[], kol: LzKoleksiyon[]): { ad: string; n: number }[] {
  const say = new Map<string, { ad: string; n: number }>()
  const ekle = (l: string[] | undefined) => {
    for (const e of new Set((l ?? []).map((x) => x.trim()).filter(Boolean))) {
      const k = kucuk(e)
      const v = say.get(k)
      say.set(k, { ad: v?.ad ?? e, n: (v?.n ?? 0) + 1 })
    }
  }
  tarifler.forEach((r) => ekle(r.tags))
  mekanlar.forEach((m) => ekle(m.etiketler))
  kol.forEach((x) => ekle(x.etiketler))
  return [...say.values()].sort((a, b) => b.n - a.n || a.ad.localeCompare(b.ad, 'tr'))
}

export function useTumKayitlar() {
  const tarifler = useLiveQuery(() => lzDb.recipes.toArray(), [], [] as LzRecipe[]) ?? []
  const mekanlar = useLiveQuery(() => lzDb.mekanlar.toArray(), [], [] as LzMekan[]) ?? []
  const kol = useLiveQuery(() => lzDb.koleksiyon.toArray(), [], [] as LzKoleksiyon[]) ?? []
  return { tarifler, mekanlar, kol }
}

// Ana sayfa aramasi: yazilana uyan etiketler + diger bolumlerdeki kayitlar (film, guzellik, kokteyl...)
export function AramaEtiketleri({ q }: { q: string }) {
  const { tarifler, mekanlar, kol } = useTumKayitlar()
  if (!q.trim()) return null
  const etiketler = tumEtiketler(tarifler, mekanlar, kol).filter((e) => esles(q, etiketAdi(e.ad)))
  const kayitlar = kol
    .filter((x) => esles(q, [x.ad, x.kategori, x.ozet, x.marka, x.platform, x.filmTuru, x.not, ...(x.etiketler ?? [])].filter(Boolean).join(' ')))
    .slice(0, 12)
  if (!etiketler.length && !kayitlar.length) return null
  return (
    <div className="lz-card space-y-2.5" data-arama-etiket>
      {etiketler.length > 0 && (
        <>
          <div className={`font-semibold text-[14px] ${T_BASLIK}`}>Etiketler</div>
          <div className="flex flex-wrap gap-1.5">
            {etiketler.slice(0, 20).map((e) => (
              <Link key={e.ad} to={etiketLinki(e.ad)} className="lz-chip text-[13.5px]">
                {etiketAdi(e.ad)} <span className={`text-[11px] ${T_SOLUK}`}>{e.n}</span>
              </Link>
            ))}
          </div>
        </>
      )}
      {kayitlar.length > 0 && (
        <>
          <div className={`font-semibold text-[14px] ${T_BASLIK}`}>Diğer bölümlerde</div>
          <div className="space-y-1.5">
            {kayitlar.map((x) => (
              <Link key={x.id} to={`/koleksiyon/${x.tur}/${x.id}`} className="flex items-center gap-3 min-h-[48px]">
                <Thumb src={x.foto} className="w-11 h-11 rounded-xl shrink-0" />
                <span className="min-w-0">
                  <span className={`block text-[14px] font-semibold truncate ${T_BASLIK}`}>{x.ad}</span>
                  <span className={`block text-[12px] ${T_SOLUK}`}>{kolAd(x.tur)}</span>
                </span>
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

export default function EtiketSonuc() {
  const ad = decodeURIComponent(useParams().ad ?? '')
  const k = kucuk(ad)
  const { tarifler, mekanlar, kol } = useTumKayitlar()
  const var_ = (l: string[] | undefined) => (l ?? []).some((e) => kucuk(e) === k)
  const t = tarifler.filter((r) => var_(r.tags))
  const m = mekanlar.filter((x) => var_(x.etiketler))
  const gruplar = KOL_TURLER.map((tur) => ({ tur, l: kol.filter((x) => x.tur === tur.tur && var_(x.etiketler)) })).filter((g) => g.l.length)
  const toplam = t.length + m.length + gruplar.reduce((s, g) => s + g.l.length, 0)
  const Satir = ({ to, foto, baslik, alt }: { to: string; foto: string; baslik: string; alt: string }) => (
    <Link to={to} className="flex items-center gap-3 min-h-[52px]">
      <Thumb src={foto} className="w-12 h-12 rounded-xl shrink-0" />
      <span className="min-w-0">
        <span className={`block text-[14.5px] font-semibold truncate ${T_BASLIK}`}>{baslik}</span>
        {alt && <span className={`block text-[12px] truncate ${T_SOLUK}`}>{alt}</span>}
      </span>
    </Link>
  )
  const Bolum = ({ baslik, children, n }: { baslik: string; n: number; children: ReactNode }) => (
    <div className="lz-card space-y-1.5">
      <div className={`font-semibold ${T_BASLIK}`}>
        {baslik} <span className={`text-[13px] font-medium ${T_SOLUK}`}>{n}</span>
      </div>
      {children}
    </div>
  )
  return (
    <div>
      <Header title={`#${etiketAdi(ad)}`} subtitle={`${toplam} kayıt`} back />
      <div className="px-4 space-y-3 pb-8">
        {!toplam && <div className={`lz-card text-center text-sm ${T_SOLUK}`}>Bu etiketle kayıt yok.</div>}
        {t.length > 0 && (
          <Bolum baslik="Tarifler" n={t.length}>
            {t.map((r) => <Satir key={r.id} to={`/tarif/${r.id}`} foto={r.photo} baslik={r.title} alt={r.author} />)}
          </Bolum>
        )}
        {m.length > 0 && (
          <Bolum baslik="Mekanlar" n={m.length}>
            {m.map((x) => <Satir key={x.id} to={`/mekan/${x.id}`} foto={x.foto} baslik={x.ad} alt={[x.ilce, x.sehir].filter(Boolean).join(', ')} />)}
          </Bolum>
        )}
        {gruplar.map((g) => (
          <Bolum key={g.tur.tur} baslik={g.tur.ad} n={g.l.length}>
            {g.l.map((x) => <Satir key={x.id} to={`/koleksiyon/${x.tur}/${x.id}`} foto={x.foto} baslik={x.ad} alt={[x.kategori, x.marka, x.platform].filter(Boolean).join(' · ')} />)}
          </Bolum>
        ))}
      </div>
    </div>
  )
}
