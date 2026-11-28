import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { lzDb } from '../db'
import type { LzBilet } from '../types'
import { disariAc } from '../lib/disariAc'
import { tlYaz, tutarOku } from '../lib/harcama'
import { ILLER, biletDurumu, biletTutari, etkinlikSehri, etkinlikSehriYaz, gectiMi, hatirlatSenkron, kalanYazi, kumOrani, tarihYaz } from '../lib/etkinlik'
import { BiletFormu, EtkinlikListesi, KumSaati, useDakika, type BiletForm } from '../components/Etkinlikler'
import { Header, T_BASLIK, T_GOVDE, T_SOLUK, Toast, useToast } from '../components/ui'

// [SECILI SEHIR]'DE BU HAFTA: secili sehir ve cevresinin 30 gunluk etkinlik aramasinin ilk 7 gunu (Sinema, Tiyatro, Konser, Festival).
// Gunde 1 kez aranir, 24 saat saklanir. "Bilet aldım, gideceğim" denen etkinlikler Biletlerim'de durur.
export { KumSaati }

export default function SakaryaBuHafta() {
  useDakika()
  const [sp, setSp] = useSearchParams()
  const sekme: 'hafta' | 'bilet' = sp.get('sekme') === 'bilet' ? 'bilet' : 'hafta'
  const sekmeSec = (s: 'hafta' | 'bilet') => setSp(s === 'bilet' ? { sekme: 'bilet' } : {}, { replace: true })
  const biletler = useLiveQuery(() => lzDb.biletler.toArray(), [], [] as LzBilet[]) ?? []
  const [sehir, setSehir] = useState(etkinlikSehri)
  const [form, setForm] = useState<BiletForm | null>(null)
  const [tamEkran, setTamEkran] = useState('')
  const [toast, goster] = useToast()

  // Biletlerim: en yakin etkinlik en ustte; gecmis etkinlikler altta, en son gecen once
  const sirali = [...biletler].sort((a, b) => {
    const ga = gectiMi(a)
    const gb = gectiMi(b)
    if (ga !== gb) return ga ? 1 : -1
    return ga ? b.tarih.localeCompare(a.tarih) : (a.tarih + a.saat).localeCompare(b.tarih + b.saat)
  })

  return (
    <div>
      <Header title="Etkinlikler" subtitle={`Önümüzdeki 7 gün · ${sehir} ve çevresi`} back />
      <div className="px-4 pt-3 space-y-3">
        {/* Sehir sec: varsayilan Sakarya; her sehrin listesi ayri saklanir */}
        <label className={`flex items-center gap-2 text-[13.5px] font-semibold ${T_BASLIK}`} data-etk-sehir>
          <span className="flex-shrink-0">Şehir seç</span>
          <select
            className="lz-input !min-h-[48px] flex-1 min-w-0"
            value={sehir}
            onChange={(e) => {
              etkinlikSehriYaz(e.target.value)
              setSehir(e.target.value)
            }}
          >
            {ILLER.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-2" data-etk-sekmeler>
          <button className={`lz-chip !min-h-[48px] justify-center text-[14px] ${sekme === 'hafta' ? 'lz-chip-on' : ''}`} onClick={() => sekmeSec('hafta')}>
            Etkinlikler
          </button>
          <button className={`lz-chip !min-h-[48px] justify-center text-[14px] ${sekme === 'bilet' ? 'lz-chip-on' : ''}`} onClick={() => sekmeSec('bilet')} data-biletlerim>
            Biletlerim{biletler.length ? ` · ${biletler.length}` : ''}
          </button>
        </div>

        {/* Etkinlikler: 30 gunluk listenin ilk 7 gunu */}
        {sekme === 'hafta' && <EtkinlikListesi sehir={sehir} gun={7} biletlerimAc={() => sekmeSec('bilet')} />}

        {sekme === 'bilet' && (
          <>
            {!sirali.length && (
              <div className={`lz-card p-6 text-center text-sm ${T_GOVDE}`} data-bilet-bos>
                Henüz biletin yok. Etkinlikler’de bir etkinlikte <b>Bilet aldım, gideceğim</b>’e dokun; burada toplanır.
              </div>
            )}
            {sirali.map((b) => (
              <BiletKarti
                key={b.id}
                b={b}
                fotoAc={() => setTamEkran(b.foto)}
                duzenle={() => setForm({ id: b.id, ad: b.ad, tur: b.tur, tarih: b.tarih, saat: b.saat, yer: b.yer, link: b.link, fiyat: b.fiyat, koltuk: b.koltuk, not: b.not, foto: b.foto, iptal: !!b.iptal })}
                bildir={goster}
              />
            ))}
          </>
        )}
      </div>

      <BiletFormu form={form} setForm={setForm} bildir={goster} />

      {/* Bilet fotografi tam ekran */}
      {tamEkran && (
        <div className="fixed inset-0 z-50 bg-black flex items-center justify-center" onClick={() => setTamEkran('')} role="dialog" aria-modal data-bilet-tam-ekran>
          <img src={tamEkran} alt="Bilet fotoğrafı" className="max-w-full max-h-full object-contain" />
          <button className="absolute top-3 right-3 w-12 h-12 rounded-full bg-white/15 text-white text-[22px]" aria-label="Kapat" style={{ marginTop: 'env(safe-area-inset-top)' }}>
            ✕
          </button>
        </div>
      )}
      <Toast text={toast} />
    </div>
  )
}

function BiletKarti({ b, fotoAc, duzenle, bildir }: { b: LzBilet; fotoAc: () => void; duzenle: () => void; bildir: (s: string) => void }) {
  const gecti = gectiMi(b) && !b.iptal
  const drm = biletDurumu(b)
  const [nasil, setNasil] = useState(b.nasilGecti ?? '')
  const [kimler, setKimler] = useState(b.kimlerle ?? '')
  const sayiYaz = (n: number | undefined) => (n ? String(n).replace('.', ',') : '')
  const biletTl = biletTutari(b) // bilet fiyati Bilet aldım formundan gelir
  const [yol, setYol] = useState(sayiYaz(b.harcama?.yol))
  const [yemek, setYemek] = useState(sayiYaz(b.harcama?.yemek))
  const [silSor, setSilSor] = useState(false)
  const toplam = biletTl + (tutarOku(yol) ?? 0) + (tutarOku(yemek) ?? 0)

  const sonrasiKaydet = async () => {
    await lzDb.biletler.update(b.id!, {
      nasilGecti: nasil.trim().slice(0, 600),
      kimlerle: kimler.trim().slice(0, 200),
      harcama: { bilet: biletTl || undefined, yol: tutarOku(yol), yemek: tutarOku(yemek) }
    })
    bildir(toplam > 0 ? `✓ Kaydedildi · ${tlYaz(toplam)} Harcamalarım’a eklendi` : '✓ Kaydedildi')
  }
  const sil = async () => {
    await lzDb.biletler.delete(b.id!)
    void hatirlatSenkron()
    bildir('Bilet silindi')
  }

  return (
    <div className="lz-card p-3.5 space-y-2.5" data-bilet>
      <div className="flex items-center gap-3">
        <div className={`flex flex-col items-center flex-shrink-0 ${T_BASLIK}`}>
          <KumSaati oran={kumOrani(b)} />
        </div>
        <div className="flex-1 min-w-0">
          {/* Durum: Gideceğim / Bugün / Geçti / İptal oldu; yaninda buyuk yaziyla "X gün kaldı" */}
          <div className="text-[13.5px] font-bold text-lz-600" data-durum>
            {drm}
          </div>
          {drm === 'Gideceğim' && (
            <div className="text-[20px] font-bold leading-tight text-lz-600" data-kalan>
              {kalanYazi(b)}
            </div>
          )}
          <div className={`lz-baslik font-semibold text-[16px] leading-snug ${T_BASLIK}`}>{b.ad}</div>
          <div className={`text-[12.5px] ${T_SOLUK}`}>
            {b.tur} · {tarihYaz(b.tarih, b.saat)}
          </div>
        </div>
      </div>
      <div className={`text-[13.5px] space-y-0.5 ${T_GOVDE}`}>
        {b.yer && (
          <div>
            <b>Yer:</b> {b.yer}
          </div>
        )}
        {b.fiyat && (
          <div>
            <b>Fiyat:</b> {b.fiyat}
          </div>
        )}
        {b.koltuk && (
          <div>
            <b>Koltuk:</b> {b.koltuk}
          </div>
        )}
        {b.not && <div className="lz-not">{b.not}</div>}
      </div>
      {b.foto && (
        <button className="block w-full" onClick={fotoAc} aria-label="Bilet fotoğrafını tam ekran aç" data-bilet-foto-ac>
          <img src={b.foto} alt="Bilet fotoğrafı" className="w-full max-h-40 object-cover rounded-[10px]" />
          <span className={`block text-[12px] mt-1 ${T_SOLUK}`}>Tam ekran için dokun</span>
        </button>
      )}

      {/* Etkinlik gecince: Nasil gecti, Kimlerle gittim, Yol ucreti, Yemek ucreti; bilet fiyati formdan, toplam kendiliginden */}
      {gecti && (
        <div className="lz-kenar space-y-2 pt-1" data-bilet-sonrasi>
          <label className={`block text-[13px] font-semibold ${T_BASLIK}`}>
            Nasıl geçti?
            <textarea className="lz-input mt-1 font-normal" rows={2} value={nasil} onChange={(e) => setNasil(e.target.value)} data-nasil />
          </label>
          <label className={`block text-[13px] font-semibold ${T_BASLIK}`}>
            Kimlerle gittim
            <input className="lz-input mt-1 font-normal" placeholder="İsimleri yaz" value={kimler} onChange={(e) => setKimler(e.target.value)} data-kimlerle />
          </label>
          <div className={`text-[13px] font-semibold ${T_BASLIK}`}>Toplam harcama</div>
          <div className={`flex items-center justify-between text-[13.5px] ${T_GOVDE}`} data-harcama-bilet>
            <span>Bilet (Bilet aldım formundan)</span>
            <span className="tabular-nums">{biletTl ? tlYaz(biletTl) : 'Belirtilmemiş'}</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['Yol ücreti', yol, setYol, 'yol'],
                ['Yemek ücreti', yemek, setYemek, 'yemek']
              ] as const
            ).map(([ad, deger, yaz, anahtar]) => (
              <label key={ad} className={`text-[12.5px] ${T_SOLUK}`}>
                {ad}
                <input className="lz-input mt-1" inputMode="decimal" placeholder="TL" value={deger} onChange={(e) => yaz(e.target.value)} data-harcama={anahtar} />
              </label>
            ))}
          </div>
          <div className={`flex items-center justify-between text-[14px] ${T_GOVDE}`}>
            <span>Toplam</span>
            <b className={`tabular-nums text-[16px] ${T_BASLIK}`} data-toplam>
              {tlYaz(toplam)}
            </b>
          </div>
          <button className="lz-btn-primary w-full !min-h-[48px] text-[14px]" onClick={() => void sonrasiKaydet()} data-sonrasi-kaydet>
            Kaydet
          </button>
        </div>
      )}

      <div className="grid grid-cols-3 gap-2">
        {b.link ? (
          <button className="lz-btn-soft !min-h-[48px] text-[13px]" onClick={() => void disariAc(b.link)}>
            Linki aç
          </button>
        ) : (
          <span />
        )}
        <button className="lz-btn-soft !min-h-[48px] text-[13px]" onClick={duzenle} data-bilet-duzenle>
          Düzenle
        </button>
        <button className="lz-btn-soft !min-h-[48px] text-[13px]" onClick={() => setSilSor(true)} data-bilet-sil>
          Sil
        </button>
      </div>
      {silSor && (
        <div className="rounded-xl bg-amber-50 dark:bg-[#33270f] px-3 py-2 space-y-2">
          <p className="text-[13.5px] text-amber-900 dark:text-amber-200">Bu bilet silinsin mi? Notlar ve fotoğraf da silinir.</p>
          <div className="grid grid-cols-2 gap-2">
            <button className="lz-btn-soft !min-h-[48px] text-[13.5px]" onClick={() => setSilSor(false)}>
              Vazgeç
            </button>
            <button className="lz-btn-primary !min-h-[48px] text-[13.5px]" onClick={() => void sil()}>
              Sil
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
