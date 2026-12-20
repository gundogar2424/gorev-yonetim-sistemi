// 1.0.327 - FAVORİLER: tarif, mekan, iş & alışveriş, film, güzellik, antrenman, diğer… bütün favoriler tek sayfada;
// üstte favorilerin etiketleri, dokununca o etiketteki favoriler
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Header, T_BASLIK, T_SOLUK, Thumb } from '../components/ui'
import { KOL_TURLER, kolAd } from '../lib/koleksiyon'
import { etiketAdi } from '../lib/mekanGoster'
import { esles } from '../lib/arama'
import { tumEtiketler, useTumKayitlar } from './EtiketSonuc'

type Oge = { anahtar: string; to: string; foto: string; ad: string; alt: string; bolum: string; etiketler: string[] }
const kucuk = (s: string) => s.trim().toLocaleLowerCase('tr')

export default function Favoriler() {
  const { tarifler, mekanlar, kol } = useTumKayitlar()
  const [etiket, setEtiket] = useState('')
  const [q, setQ] = useState('')
  const favTarif = tarifler.filter((r) => r.favorite === 1)
  const favMekan = mekanlar.filter((m) => m.favori)
  const favKol = kol.filter((x) => x.favori)
  const ogeler: Oge[] = [
    ...favTarif.map((r) => ({ anahtar: `t${r.id}`, to: `/tarif/${r.id}`, foto: r.photo, ad: r.title, alt: r.author, bolum: 'Tarifler', etiketler: r.tags })),
    ...favMekan.map((m) => ({ anahtar: `m${m.id}`, to: `/mekan/${m.id}`, foto: m.foto, ad: m.ad, alt: [m.ilce, m.sehir].filter(Boolean).join(', '), bolum: 'Mekanlar', etiketler: m.etiketler })),
    ...favKol.map((x) => ({ anahtar: `k${x.id}`, to: `/koleksiyon/${x.tur}/${x.id}`, foto: x.foto, ad: x.ad, alt: [x.kategori, x.marka, x.platform].filter(Boolean).join(' · '), bolum: kolAd(x.tur), etiketler: x.etiketler ?? [] }))
  ]
  const etiketler = tumEtiketler(favTarif, favMekan, favKol)
  const gorunen = ogeler
    .filter((o) => !etiket || o.etiketler.some((e) => kucuk(e) === kucuk(etiket)))
    .filter((o) => !q.trim() || esles(q, `${o.ad} ${o.alt} ${o.bolum} ${o.etiketler.join(' ')}`))
  const sira = ['Tarifler', 'Mekanlar', ...KOL_TURLER.map((k) => k.ad)]
  const bolumler = sira.map((b) => ({ b, l: gorunen.filter((o) => o.bolum === b) })).filter((g) => g.l.length)

  return (
    <div>
      <Header title="Favoriler" subtitle={`${ogeler.length} favori`} back>
        <input className="lz-arama !pl-4" placeholder="Favorilerde ara…" value={q} onChange={(e) => setQ(e.target.value)} data-fav-ara />
      </Header>
      <div className="px-4 pt-1 space-y-3 pb-8">
        {etiketler.length > 0 && (
          <div className="flex flex-wrap gap-1.5" data-fav-etiketler>
            <button className={`lz-chip !min-h-[44px] text-[13.5px] ${!etiket ? 'lz-chip-on' : ''}`} onClick={() => setEtiket('')}>
              Hepsi <span className="ml-1 opacity-70">{ogeler.length}</span>
            </button>
            {etiketler.map((e) => (
              <button key={e.ad} className={`lz-chip !min-h-[44px] text-[13.5px] ${kucuk(etiket) === kucuk(e.ad) ? 'lz-chip-on' : ''}`} onClick={() => setEtiket(kucuk(etiket) === kucuk(e.ad) ? '' : e.ad)}>
                {etiketAdi(e.ad)} <span className="ml-1 opacity-70">{e.n}</span>
              </button>
            ))}
          </div>
        )}
        {!ogeler.length && (
          <div className={`lz-card text-center text-sm ${T_SOLUK}`}>Henüz favori yok. Bir kaydın sayfasında ★ Favori’ye dokununca burada görünür.</div>
        )}
        {ogeler.length > 0 && !gorunen.length && <div className={`lz-card text-center text-sm ${T_SOLUK}`}>Bu seçime uyan favori yok.</div>}
        {bolumler.map((g) => (
          <div key={g.b} className="lz-card space-y-1.5">
            <div className={`font-semibold ${T_BASLIK}`}>
              {g.b} <span className={`text-[13px] font-medium ${T_SOLUK}`}>{g.l.length}</span>
            </div>
            {g.l.map((o) => (
              <Link key={o.anahtar} to={o.to} className="flex items-center gap-3 min-h-[52px]">
                <Thumb src={o.foto} className="w-12 h-12 rounded-xl shrink-0" />
                <span className="min-w-0">
                  <span className={`block text-[14.5px] font-semibold truncate ${T_BASLIK}`}>{o.ad}</span>
                  {o.alt && <span className={`block text-[12px] truncate ${T_SOLUK}`}>{o.alt}</span>}
                </span>
              </Link>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
