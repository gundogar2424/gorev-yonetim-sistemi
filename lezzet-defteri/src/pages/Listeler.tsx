// 1.0.309 - LİSTELER: kendi listeni kur, herhangi bir koleksiyondaki öğeyi ekle; liste tek HTML olarak paylaşılır.
// Liste silinince içindeki öğeler silinmez.
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { lzDb } from '../db'
import type { LzListe } from '../types'
import { listeOlustur, ogeBilgi } from '../lib/koleksiyon'
import { dosyaPaylas, listeHtml } from '../lib/paylas'
import { Header, T_BASLIK, T_GOVDE, T_SOLUK, Thumb } from '../components/ui'

export function Listeler() {
  const listeler = useLiveQuery(() => lzDb.listeler.orderBy('createdAt').reverse().toArray(), []) ?? []
  const [ad, setAd] = useState('')
  const [aciklama, setAciklama] = useState('')
  const navigate = useNavigate()
  return (
    <div>
      <Header title="Listeler" subtitle={`${listeler.length} liste`} back />
      <div className="px-4 pt-3 space-y-3">
        <div className="lz-card space-y-2">
          <input className="lz-input" placeholder="Liste adı, örn. Denenecek kokteyller" value={ad} onChange={(e) => setAd(e.target.value)} data-liste-ad />
          <input className="lz-input" placeholder="Açıklama (isteğe bağlı)" value={aciklama} onChange={(e) => setAciklama(e.target.value)} />
          <button
            className="lz-btn-primary w-full !min-h-[48px]"
            disabled={!ad.trim()}
            onClick={async () => {
              const id = await listeOlustur(ad, aciklama)
              setAd('')
              setAciklama('')
              navigate(`/listeler/${id}`)
            }}
            data-liste-kur
          >
            Liste kur
          </button>
          <p className={`text-[12.5px] ${T_SOLUK}`}>Öğeleri tarif, mekan, Dikkatimi Çeken, Güzellik, Antrenman, Film / Dizi ve Kokteyl sayfalarındaki "Listeye ekle" ile eklersin.</p>
        </div>
        {!listeler.length && <div className={`lz-card text-center text-sm ${T_GOVDE}`}>Henüz liste yok.</div>}
        {listeler.map((l) => (
          <Link key={l.id} to={`/listeler/${l.id}`} className="lz-card flex items-center gap-3" data-liste-kart>
            <div className="flex-1 min-w-0">
              <div className={`lz-baslik font-semibold text-[16px] truncate ${T_BASLIK}`}>{l.ad}</div>
              <div className={`text-[12.5px] ${T_SOLUK} truncate`}>{[`${l.ogeler.length} öğe`, l.aciklama].filter(Boolean).join(' · ')}</div>
            </div>
            <span className={T_SOLUK}>›</span>
          </Link>
        ))}
        <div className="h-28" />
      </div>
    </div>
  )
}

type Bilgi = { ad: string; alt: string; foto: string; yol: string; link: string }
export function ListeDetay() {
  const { id } = useParams()
  const l = useLiveQuery(() => lzDb.listeler.get(Number(id)), [id])
  const [bilgi, setBilgi] = useState<(Bilgi | undefined)[]>([])
  const [silSor, setSilSor] = useState(false)
  const navigate = useNavigate()
  useEffect(() => {
    if (!l) return
    void Promise.all(l.ogeler.map((o) => ogeBilgi(o))).then(setBilgi)
  }, [l])
  if (!l) return <Header title="Liste" back />
  const cikar = (i: number) => void lzDb.listeler.update(l.id!, { ogeler: l.ogeler.filter((_, j) => j !== i) } as Partial<LzListe>)
  return (
    <div>
      <Header title={l.ad} subtitle={`${l.ogeler.length} öğe`} back />
      <div className="px-4 pt-3 space-y-3">
        {l.aciklama && <p className={`text-[14px] ${T_GOVDE}`}>{l.aciklama}</p>}
        <button className="lz-btn-primary w-full !min-h-[48px]" onClick={() => void (async () => dosyaPaylas(l.ad, await listeHtml(l), '', 'Listeyi paylaş'))()} data-liste-paylas>
          Listeyi paylaş
        </button>
        {!l.ogeler.length && <div className={`lz-card text-center text-sm ${T_GOVDE}`}>Liste boş. Bir kaydın sayfasındaki "Listeye ekle" ile ekle.</div>}
        {l.ogeler.map((o, i) => {
          const b = bilgi[i]
          return (
            <div key={`${o.tablo}${o.id}`} className="lz-card flex items-center gap-3">
              <Thumb src={b?.foto ?? ''} className="w-14 h-14 rounded-xl" />
              {b ? (
                <Link to={b.yol} className="flex-1 min-w-0">
                  <div className={`font-semibold text-[15px] truncate ${T_BASLIK}`}>{b.ad}</div>
                  <div className={`text-[12.5px] truncate ${T_SOLUK}`}>{b.alt}</div>
                </Link>
              ) : (
                <div className="flex-1 min-w-0">
                  <div className={`font-semibold text-[15px] truncate ${T_BASLIK}`}>{o.ad}</div>
                  <div className={`text-[12.5px] ${T_SOLUK}`}>Kayıt silinmiş</div>
                </div>
              )}
              <button className="lz-btn-soft !min-h-[48px] px-3 text-[13px]" onClick={() => cikar(i)} aria-label="Listeden çıkar">
                Çıkar
              </button>
            </div>
          )
        })}
        {!silSor ? (
          <button className="lz-btn-soft w-full !min-h-[48px]" onClick={() => setSilSor(true)}>
            Listeyi sil
          </button>
        ) : (
          <div className="rounded-xl bg-amber-50 px-3 py-2 space-y-2">
            <p className="text-[13.5px] text-amber-900">Liste silinsin mi? İçindeki öğeler silinmez.</p>
            <div className="grid grid-cols-2 gap-2">
              <button className="lz-btn-soft !min-h-[48px]" onClick={() => setSilSor(false)}>Vazgeç</button>
              <button
                className="lz-btn-primary !min-h-[48px]"
                onClick={async () => {
                  await lzDb.listeler.delete(l.id!)
                  navigate('/listeler', { replace: true })
                }}
              >
                Sil
              </button>
            </div>
          </div>
        )}
        <div className="h-28" />
      </div>
    </div>
  )
}
