// 1.0.309 - "Listeye ekle": herhangi bir koleksiyondaki öğe kendi listelerinden birine eklenir (ya da yeni liste kurulur)
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { lzDb } from '../db'
import type { LzListeOge } from '../types'
import { listeOlustur, listeyeEkle } from '../lib/koleksiyon'
import { Sheet, T_SOLUK } from './ui'

export function ListeyeEkle({ oge }: { oge: LzListeOge }) {
  const [ac, setAc] = useState(false)
  const [yeni, setYeni] = useState('')
  const [mesaj, setMesaj] = useState('')
  const listeler = useLiveQuery(() => lzDb.listeler.orderBy('createdAt').reverse().toArray(), []) ?? []
  const ekle = async (id: number, ad: string) => {
    setMesaj((await listeyeEkle(id, oge)) ? `"${ad}" listesine eklendi.` : `Zaten "${ad}" listesinde.`)
  }
  return (
    <>
      <button className="lz-btn-soft w-full !min-h-[48px] text-[13.5px]" onClick={() => { setMesaj(''); setAc(true) }} data-listeye-ekle>
        ＋ Listeye ekle
      </button>
      <Sheet open={ac} onClose={() => setAc(false)} title="Listeye ekle">
        <div className="space-y-2">
          {listeler.map((l) => (
            <button key={l.id} className="lz-btn-soft w-full !min-h-[48px] !justify-between text-[14px]" onClick={() => void ekle(l.id!, l.ad)}>
              <span className="truncate">{l.ad}</span>
              <span className={T_SOLUK}>{l.ogeler.length}</span>
            </button>
          ))}
          {!listeler.length && <p className={`text-[13px] ${T_SOLUK}`}>Henüz listen yok. Aşağıdan ilkini kur.</p>}
          <div className="flex gap-2 pt-1">
            <input className="lz-input flex-1" placeholder="Yeni liste adı, örn. Hafta sonu izlenecekler" value={yeni} onChange={(e) => setYeni(e.target.value)} data-yeni-liste />
            <button
              className="lz-btn-primary !min-h-[48px] px-4"
              disabled={!yeni.trim()}
              onClick={async () => {
                const ad = yeni.trim()
                const id = await listeOlustur(ad)
                setYeni('')
                await ekle(id, ad)
              }}
            >
              Kur
            </button>
          </div>
          {mesaj && <p className="text-[13.5px] font-semibold text-emerald-700">{mesaj}</p>}
        </div>
      </Sheet>
    </>
  )
}
