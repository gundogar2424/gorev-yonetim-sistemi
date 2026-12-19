import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Header, Icon, Logo, T_BASLIK, T_GOVDE, T_SOLUK } from '../components/ui'
import {
  VARSAYILAN_MODEL,
  anahtarKaydet,
  anahtarSorunu,
  anahtarOku,
  anahtarTest,
  genelProfil,
  genelProfilKaydet,
  modelOku,
  modelYaz,
  saglayici,
  saglayiciKaydet,
  type Saglayici
} from '../lib/ai'
import { sesleIlerleIzinli, sesleIlerleKaydet } from '../lib/sesKomut'
import { MESAFE_SECENEK, SES_SECENEK, yakinSes, yakinSesKaydet, type YakinSes, yakinBildirimAcik, yakinBildirimKaydet, yakinIzinDurumu, yakinIzinIste, yakinMesafe, yakinMesafeKaydet } from '../lib/yakinBildirim'
import { bildirimIzniIste } from '../lib/kampanya'
import { PP_CIHAZLAR, PP_KILAVUZ, ppCihaz, ppCihazKaydet } from '../lib/pisirici'
import { downloadBackup, otomatikYedek, restoreBackup, sonOtomatikYedek } from '../lib/backup'
import { getThemePref, setThemePref, type ThemePref } from '../lib/theme'
import { YAZI_BOYUTLARI, yaziBoyutu, yaziBoyutuYaz, yaziDinle } from '../lib/yazi'
import { haritaModu, haritaModuKaydet, type HaritaModu } from '../lib/haritaAyar'
import { lzDb } from '../db'
import { SES_MODELLERI, sesModeli, sesModeliKaydet, type SesModeli } from '../lib/video'
import { placesAnahtari, placesAnahtariKaydet, placesTest } from '../lib/places'
import { VARSAYILAN_DEPO, anahtarOlusturUrl, githubAnahtari, githubAnahtariKaydet, siteyeGonder, tarifDeposu, tarifDeposuKaydet } from '../lib/cookidoo'
import { gunlukSinir, gunlukSinirAyarla, kullanimOku, tahminiTl, tasarrufModu, tasarrufModuAyarla } from '../lib/ai'

export default function LzSettings() {
  const yazi = useSyncExternalStore(yaziDinle, yaziBoyutu)
  const [hMod, setHMod] = useState<HaritaModu>(haritaModu)
  const [sag, setSag] = useState<Saglayici>(saglayici())
  const [anahtar, setAnahtar] = useState(anahtarOku(saglayici()))
  const [model, setModel] = useState(modelOku(saglayici()))
  const [test, setTest] = useState('')
  const [goster, setGoster] = useState(false)
  const [tema, setTema] = useState<ThemePref>(getThemePref())
  const [mesaj, setMesaj] = useState('')
  const [profil, setProfil] = useState(genelProfil())
  const [profilKayit, setProfilKayit] = useState(false)
  const [ses, setSes] = useState<SesModeli>(sesModeli())
  const dosya = useRef<HTMLInputElement>(null)

  return (
    <div>
      <Header title="Ayarlar" />
      <div className="px-4 space-y-3 pb-8">
        <YedekOzeti />
        <section className="lz-card p-4 space-y-3">
          <div className={`font-semibold ${T_BASLIK}`}>Yapay zeka (isteğe bağlı)</div>
          <p className={`text-[13px] ${T_SOLUK}`}>
            Videodan ve fotoğraftan tarif çıkarma, “Ne pişirsem?” ve aileye göre menü yapay zekayla çalışır. Anahtar yalnızca bu telefonda saklanır,
            yedeğe yazılmaz.
          </p>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['gemini', 'Google Gemini', 'Ücretsiz kullanım hakkı var; videoyu kendisi izler'],
                ['claude', 'Claude', 'Ücretli, kullandıkça']
              ] as [Saglayici, string, string][]
            ).map(([id, ad, alt]) => (
              <button
                key={id}
                onClick={() => {
                  setSag(id)
                  setAnahtar(anahtarOku(id))
                  setModel(modelOku(id))
                  setTest('')
                }}
                className={`text-left rounded-2xl p-3 border transition ${
                  sag === id ? 'border-lz-500 bg-lz-50 dark:bg-[#3a1d16]' : 'border-[#E8DFCE] dark:border-[#342D25]'
                }`}
              >
                <span className={`block font-semibold text-[14px] ${T_BASLIK}`}>{ad}</span>
                <span className={`block text-[11.5px] leading-snug ${T_SOLUK}`}>{alt}</span>
              </button>
            ))}
          </div>
          {sag === 'gemini' ? (
            <p className={`text-[12.5px] ${T_GOVDE}`}>
              Ücretsiz anahtar: telefondan{' '}
              <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className="text-lz-600 font-semibold underline">
                aistudio.google.com/apikey
              </a>{' '}
              adresine Google hesabınla gir, “Create API key”e bas, çıkan anahtarı kopyalayıp aşağıya yapıştır. Ücretsiz kullanımın günlük bir sınırı
              vardır; aşılırsa ertesi gün yenilenir.
            </p>
          ) : (
            <p className={`text-[12.5px] ${T_GOVDE}`}>
              Anahtar:{' '}
              <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noreferrer" className="text-lz-600 font-semibold underline">
                console.anthropic.com
              </a>{' '}
              (bakiye yüklenir, kullandıkça düşer).
            </p>
          )}
          <div className="flex gap-2">
            <input
              className="lz-input font-mono text-sm"
              type={goster ? 'text' : 'password'}
              placeholder={sag === 'gemini' ? 'Anahtarı buraya yapıştır' : 'sk-ant-…'}
              value={anahtar}
              onChange={(e) => setAnahtar(e.target.value)}
              autoComplete="off"
            />
            <button className="lz-btn-soft px-3 flex-shrink-0 text-sm" onClick={() => setGoster(!goster)}>
              {goster ? 'Gizle' : 'Göster'}
            </button>
          </div>
          {anahtar.trim() && anahtarSorunu(sag, anahtar) && (
            <p className="text-[12.5px] text-rose-600 dark:text-rose-300 font-medium">{anahtarSorunu(sag, anahtar)}</p>
          )}
          <input className="lz-input font-mono text-sm" placeholder={VARSAYILAN_MODEL[sag]} value={model} onChange={(e) => setModel(e.target.value)} />
          <div className="flex gap-2">
            <button
              className="lz-btn-primary flex-1"
              onClick={() => {
                saglayiciKaydet(sag)
                anahtarKaydet(sag, anahtar)
                modelYaz(sag, model)
                setTest(anahtar.trim() ? 'Kaydedildi.' : 'Anahtar kaldırıldı.')
              }}
            >
              Kaydet
            </button>
            <button
              className="lz-btn-soft flex-1"
              disabled={!anahtar.trim()}
              onClick={async () => {
                saglayiciKaydet(sag)
                anahtarKaydet(sag, anahtar)
                modelYaz(sag, model)
                setTest('Deneniyor…')
                setTest(await anahtarTest())
              }}
            >
              Dene
            </button>
          </div>
          {test && <p className={`text-[13px] ${T_GOVDE}`}>{test}</p>}
        </section>

        <HarcamaKarti />

        <GoogleHaritalarKarti />

        <PisiriciKarti />
        <KolaylikKarti />
        <CookidooKarti />

        <section className="lz-card p-4 space-y-3">
          <div className={`font-semibold ${T_BASLIK}`}>Videodaki konuşma</div>
          <p className={`text-[13px] ${T_SOLUK}`}>
            Claude seçiliyken, tarif açıklamada yazmıyorsa videoda söylenenler telefonun içinde yazıya çevrilir (ses hiçbir yere gönderilmez). Model
            ilk kullanımda bir kez indirilir. Gemini seçiliyse bu gerekmez: Gemini videoyu kendisi dinler (13 MB’tan büyük videolarda yine bu kullanılır).
          </p>
          <div className="space-y-2">
            {SES_MODELLERI.map((m) => (
              <button
                key={m.id}
                onClick={() => {
                  setSes(m.id)
                  sesModeliKaydet(m.id)
                }}
                className={`w-full text-left rounded-2xl p-3 border transition ${
                  ses === m.id ? 'border-lz-500 bg-lz-50 dark:bg-[#3a1d16]' : 'border-[#E8DFCE] dark:border-[#342D25]'
                }`}
              >
                <span className={`block font-semibold text-[14px] ${T_BASLIK}`}>{m.ad}</span>
                <span className={`block text-[12px] ${T_SOLUK}`}>{m.aciklama}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="lz-card p-4 space-y-3">
          <div className={`font-semibold ${T_BASLIK}`}>Beslenme biçimi</div>
          <p className={`text-[13px] ${T_SOLUK}`}>
            Tüm evi ilgilendiren tercihler. “Ne pişirsem?” ve sihirli haftalık menü bunlara uyar.
          </p>
          <textarea
            className="lz-input min-h-[80px] text-[15px]"
            placeholder="Örn. az yağlı pişiririz, domuz ürünü yok, haftada bir balık"
            value={profil}
            onChange={(e) => {
              setProfil(e.target.value)
              setProfilKayit(false)
            }}
          />
          <button
            className="lz-btn-soft w-full"
            onClick={() => {
              genelProfilKaydet(profil)
              setProfilKayit(true)
            }}
          >
            {profilKayit ? '✓ Kaydedildi' : 'Kaydet'}
          </button>
        </section>

        <section className="lz-card p-4 space-y-3">
          <div className={`font-semibold ${T_BASLIK}`}>Görünüm</div>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ['auto', 'Otomatik'],
                ['light', 'Açık'],
                ['dark', 'Koyu']
              ] as [ThemePref, string][]
            ).map(([v, ad]) => (
              <button
                key={v}
                className={`lz-chip justify-center ${tema === v ? 'lz-chip-on' : ''}`}
                onClick={() => {
                  setTema(v)
                  setThemePref(v)
                }}
              >
                {ad}
              </button>
            ))}
          </div>
          {/* YAZI BOYUTU: Normal (su anki boyutlar) / Büyük (govde %25, baslik %20) / Çok Büyük (govde %40, baslik %30) */}
          <div className={`font-semibold pt-1 ${T_BASLIK}`}>Yazı Boyutu</div>
          <div className="grid grid-cols-3 gap-2" data-yazi-boyutu>
            {YAZI_BOYUTLARI.map(([v, ad]) => (
              <button key={v} className={`lz-chip justify-center ${yazi === v ? 'lz-chip-on' : ''}`} onClick={() => yaziBoyutuYaz(v)}>
                {ad}
              </button>
            ))}
          </div>
          {/* Harita: Hafif (varsayilan, harita kapali acilir) / Normal (eski gibi acik acilir) */}
          <div className={`font-semibold pt-1 ${T_BASLIK}`}>Harita</div>
          <div className="grid grid-cols-2 gap-2" data-harita-modu>
            {(
              [
                ['hafif', 'Hafif'],
                ['normal', 'Normal']
              ] as const
            ).map(([v, ad]) => (
              <button
                key={v}
                className={`lz-chip justify-center ${hMod === v ? 'lz-chip-on' : ''}`}
                onClick={() => {
                  haritaModuKaydet(v)
                  setHMod(v)
                }}
              >
                {ad}
              </button>
            ))}
          </div>
          <p className={`text-[12.5px] ${T_SOLUK}`}>{hMod === 'hafif' ? 'Harita kapalı açılır; “Haritayı Göster” ile yüklenir.' : 'Harita açık açılır.'} Pinler en fazla 20’şer yüklenir.</p>
        </section>

        <section className="lz-card p-4 space-y-3">
          <div className={`font-semibold ${T_BASLIK}`}>Yedekleme</div>
          <p className={`text-[13px] ${T_SOLUK}`}>
            Her şey yalnızca bu telefonda saklanır. “Yedeği al”a basınca paylaşım menüsü açılır: Google Drive’a ya da kendine e-postayla kaydet.
            Yeni telefonda “Geri yükle” ile o dosyayı seç. Yedekte tarifler, mekanlar (ziyaretler, harcamalar), diyet planı, sofralar, haftalık
            plan, alışveriş listesi, takip ettiğin influencer’lar, biletler, Dikkatimi Çeken Yerler (firma detayı, iletişim, etiketler, İşimizle alakalı / Güven
            seçimleri), Fikirler (nasıl yapılıyor, malzeme, iş yerinde yapılabilir) ve Sabit Yer işaretleri (Gitmek İstiyorum, Gittim, Favori, Not, ziyaret
            tarihi / fotoğrafı) var; API anahtarı yok.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              className="lz-btn-soft"
              onClick={async () => {
                try {
                  await downloadBackup()
                } catch (e) {
                  const t = String((e as Error)?.message ?? e)
                  if (!/cancel|abort|iptal/i.test(t)) setMesaj('Yedek alınamadı: ' + t.slice(0, 80))
                }
              }}
            >
              Yedeği al
            </button>
            <button className="lz-btn-soft" onClick={() => dosya.current?.click()}>
              Geri yükle
            </button>
          </div>
          <OtoYedekSatiri />
          <input
            ref={dosya}
            type="file"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (!f) return
              try {
                const s = await restoreBackup(f)
                setMesaj(`✓ ${s.eklendi} tarif, ${s.mekan} mekan eklendi${s.atlandi ? `; ${s.atlandi} tarif zaten vardı` : ''}.`)
              } catch (err) {
                setMesaj((err as Error).message)
              }
            }}
          />
          {mesaj && <p className={`text-[13px] ${T_GOVDE}`}>{mesaj}</p>}
          <button
            className="lz-btn-danger w-full text-sm"
            onClick={async () => {
              if (!confirm('Tarifler, sofralar, haftalık plan, alışveriş listesi ve diyet silinsin mi? Mekanların ve tarif sıran silinmeyecek. Geri alınamaz.')) return
              await Promise.all([lzDb.recipes.clear(), lzDb.sofralar.clear(), lzDb.plans.clear(), lzDb.shopping.clear(), lzDb.diyet.clear()])
              setMesaj('Tarif verileri silindi. Mekanların ve tarif sıran duruyor.')
            }}
          >
            Tarif verilerini sil
          </button>
        </section>

        <div className="flex flex-col items-center gap-1 pt-2">
          <Logo className="w-10 h-10" />
          <div className={`font-semibold ${T_BASLIK}`}>My Life</div>
          <div className={`text-[12px] ${T_SOLUK}`}>Sürüm 1.0.{__APP_BUILD__} · Hesap yok, veriler telefonda</div>
        </div>
      </div>
    </div>
  )
}

// Cookidoo'ya linkle aktarma icin kullanicinin GitHub deposu (ucretsiz GitHub Pages)
function CookidooKarti() {
  const [depo, setDepo] = useState(tarifDeposu())
  const [nasil, setNasil] = useState(false)
  const [anahtar, setAnahtar] = useState(githubAnahtari())
  const [anahtarNasil, setAnahtarNasil] = useState(false)
  const [sahip, ad] = depo.split('/')
  const site = `https://${sahip}.github.io/${ad}/`
  return (
    <section className="lz-card p-4 space-y-3">
      <div className={`font-semibold ${T_BASLIK}`}>Tarif sitem (Cookidoo’ya aktarma)</div>
      <p className={`text-[13px] ${T_SOLUK}`}>
        “Siteye koy” dediğin tarifler GitHub deponda herkese açık bir sayfa olur: Google’da bulunur, linki Cookidoo’da “Mevcut bir tarifi içe aktar”
        ile tek seferde alınır. Hesap ya da anahtar girmen gerekmez; telefonun tarayıcısında GitHub’a girmiş olman yeter.
      </p>
      <a href={site} target="_blank" rel="noreferrer" className="lz-card p-3 flex items-center gap-3">
        <Icon name="link" className="w-5 h-5 text-lz-600 flex-shrink-0" />
        <span className="flex-1 min-w-0">
          <span className={`block font-semibold text-[14px] ${T_BASLIK}`}>Siteyi aç</span>
          <span className={`block text-[12px] break-all ${T_SOLUK}`}>{site}</span>
        </span>
      </a>
      <label className="block">
        <span className="lz-label">GitHub anahtarı (tek dokunuşla siteye koymak için)</span>
        <input
          className="lz-input mt-1 font-mono text-[14px]"
          type="password"
          value={anahtar}
          placeholder="github_pat_…"
          onChange={(e) => {
            setAnahtar(e.target.value)
            githubAnahtariKaydet(e.target.value)
          }}
        />
        <span className={`block text-[12px] mt-1 ${T_SOLUK}`}>
          {anahtar ? '✓ Kayıtlı. Yalnızca bu telefonda durur, yedeğe girmez.' : 'Yoksa “Siteye koy” GitHub ekranını açar, Commit’e sen basarsın.'}
        </span>
      </label>
      {anahtar && <TopluGonder />}
      <button className="text-[13px] text-lz-600 font-semibold underline" onClick={() => setAnahtarNasil(!anahtarNasil)}>
        {anahtarNasil ? 'Gizle' : 'Anahtar nasıl alınır? (1 dakika)'}
      </button>
      {anahtarNasil && (
        <ol className={`text-[13px] space-y-1.5 list-decimal pl-5 ${T_GOVDE}`}>
          <li>
            <a href={anahtarOlusturUrl()} target="_blank" rel="noreferrer" className="text-lz-600 font-semibold underline">
              GitHub’da yeni anahtar sayfasını aç
            </a>
          </li>
          <li>Ad: <b>lezzet</b>. Süre (Expiration): <b>1 yıl</b> ya da “No expiration”.</li>
          <li>
            Repository access: <b>Only select repositories</b> → <b>{ad || 'lezzet-tarifler'}</b>
          </li>
          <li>
            Permissions → Repository permissions → <b>Contents</b>: <b>Read and write</b>
          </li>
          <li>En alttaki yeşil “Generate token” → çıkan <b>github_pat_…</b> yazısını kopyala, yukarıdaki kutuya yapıştır.</li>
        </ol>
      )}
      <label className="block">
        <span className="lz-label">GitHub deposu (kullanıcı/depo)</span>
        <input
          className="lz-input mt-1 font-mono text-[14px]"
          value={depo}
          placeholder={VARSAYILAN_DEPO}
          onChange={(e) => {
            setDepo(e.target.value)
            tarifDeposuKaydet(e.target.value)
          }}
        />
      </label>
      <button className="text-[13px] text-lz-600 font-semibold underline" onClick={() => setNasil(!nasil)}>
        {nasil ? 'Gizle' : 'Başka bir depo kurmak istersen'}
      </button>
      {nasil && (
        <ol className={`text-[13px] space-y-1.5 list-decimal pl-5 ${T_GOVDE}`}>
          <li>
            <a href={`https://github.com/new?name=${encodeURIComponent(ad || 'lezzet-tarifler')}&description=Lezzet+Rotas%C4%B1+tarif+sayfalar%C4%B1`} target="_blank" rel="noreferrer" className="text-lz-600 font-semibold underline">
              GitHub’da yeni depo aç
            </a>
            : <b>Public</b>, “Add a README file” işaretli → Create repository.
          </li>
          <li>
            <a href={`https://github.com/${sahip}/${ad}/settings/pages`} target="_blank" rel="noreferrer" className="text-lz-600 font-semibold underline">
              Deponun Pages ayarını aç
            </a>
            : Branch <b>main</b> / (root) → Save. Ana sayfa, arama ve site haritası için <a href="https://github.com/gundogar2424/lezzet-tarifler" target="_blank" rel="noreferrer" className="underline">lezzet-tarifler</a> deposundaki dosyaları kopyala.
          </li>
        </ol>
      )}
    </section>
  )
}

// Kolayliklar: sesle ilerleme dugmesi ve yakindaki sevdigin mekan bildirimi (ikisi de kapatilabilir)
function KolaylikKarti() {
  const [ses, setSes] = useState(sesleIlerleIzinli())
  const [yakin, setYakin] = useState(yakinBildirimAcik())
  const [mesafe, setMesafe] = useState(yakinMesafe())
  const [sesSecim, setSesSecim] = useState<YakinSes>(yakinSes())
  const [izin, setIzin] = useState<boolean | null>(null)
  // Konum izni: uygulamaya donulunce (izin ekranindan) yeniden bakilir
  useEffect(() => {
    const bak = () => void yakinIzinDurumu().then(setIzin)
    bak()
    document.addEventListener('visibilitychange', bak)
    return () => document.removeEventListener('visibilitychange', bak)
  }, [])
  const Satir = ({ id, acik, degis, baslik, alt }: { id: string; acik: boolean; degis: (v: boolean) => void; baslik: string; alt: string }) => (
    <label htmlFor={id} className="flex items-start gap-3 min-h-[48px] cursor-pointer">
      <input id={id} type="checkbox" className="mt-1 w-5 h-5 accent-[#D0381B] flex-shrink-0" checked={acik} onChange={(e) => degis(e.target.checked)} />
      <span className="min-w-0">
        <span className={`block font-semibold text-[14.5px] ${T_BASLIK}`}>{baslik}</span>
        <span className={`block text-[12.5px] ${T_SOLUK}`}>{alt}</span>
      </span>
    </label>
  )
  return (
    <section className="lz-card p-4 space-y-3">
      <div className={`font-semibold ${T_BASLIK}`}>Kolaylıklar</div>
      <Satir
        id="ayar-sesle"
        acik={ses}
        degis={(v) => {
          setSes(v)
          sesleIlerleKaydet(v)
        }}
        baslik="Pişirirken “Sesle ilerle” düğmesi"
        alt="Pişirme ekranında 🎙 düğmesi; açınca “Sonraki”, “Geri”, “Tekrar” dersin. Düğme her pişirmede kapalı başlar."
      />
      <Satir
        id="ayar-yakin"
        acik={yakin}
        degis={(v) => {
          setYakin(v)
          yakinBildirimKaydet(v)
          if (v) void bildirimIzniIste()
        }}
        baslik="Yakında sevdiğin mekan bildirimi"
        alt={`Gitmek istediğin ya da favori bir mekana yaklaşırken özel bildirim: yürürken ${mesafe} m, arabada ${mesafe * 2} m. Uzaklaşırken gelmez. Günde en fazla 2, aynı mekan günde 1 kez, 22.00–09.00 arası yok.`}
      />
      {yakin && (
        <div className="pl-8 space-y-2" data-yakin-ayar>
          <div className={`text-[13px] font-semibold ${T_BASLIK}`}>Mesafe</div>
          <div className="grid grid-cols-3 gap-2">
            {MESAFE_SECENEK.map((m) => (
              <button
                key={m}
                className={`lz-chip justify-center min-h-[48px] ${mesafe === m ? 'lz-chip-on' : ''}`}
                onClick={() => {
                  setMesafe(m)
                  yakinMesafeKaydet(m)
                }}
              >
                {m} m
              </button>
            ))}
          </div>
          <div className={`text-[13px] font-semibold pt-1 ${T_BASLIK}`}>Bildirim sesi</div>
          <div className="grid grid-cols-3 gap-2" data-yakin-ses>
            {SES_SECENEK.map((x) => (
              <button
                key={x.id}
                className={`lz-chip justify-center min-h-[48px] !px-2 text-center !whitespace-normal leading-tight ${sesSecim === x.id ? 'lz-chip-on' : ''}`}
                onClick={() => {
                  setSesSecim(x.id)
                  yakinSesKaydet(x.id)
                }}
              >
                {x.ad}
              </button>
            ))}
          </div>
          <p className={`text-[12px] ${T_SOLUK}`}>
            {sesSecim === 'guclu'
              ? 'Yüksek öncelik, ayırt edici yüksek ton, 2 uzun titreşim; kilit ekranında tam görünür, telefon sessizdeyken de titrer.'
              : sesSecim === 'sesli'
                ? 'Telefon Türkçe söyler: “Favori mekanın yakınında, X var”. 2 uzun titreşim; gece söylemez.'
                : 'Hafif titreşim ve kısa yumuşak ton.'}
          </p>
          <p className={`text-[12px] ${T_SOLUK}`}>Konum sürekli izlenmez; telefonun bölge (geofence) özelliği kullanılır, pil yemez.</p>
          {izin === false && (
            <div className="rounded-xl bg-amber-50 dark:bg-[#33270f] p-3 space-y-2">
              <p className="text-[12.5px] text-amber-900 dark:text-amber-200">Konum izni yok; bu bildirim çalışmaz. Uygulama kapalıyken de çalışsın diye “Her zaman izin ver”i seç.</p>
              <button
                className="lz-btn-primary w-full text-[14px]"
                onClick={async () => {
                  await yakinIzinIste()
                  setIzin(await yakinIzinDurumu())
                }}
              >
                Konum izni ver
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

// Pilav pisirici secimi: secili cihaza gore tariflere "Pilav Pisiricide" uyarlamasi yapilir
function PisiriciKarti() {
  const [cihaz, setCihaz] = useState(ppCihaz())
  const [kilavuz, setKilavuz] = useState(false)
  return (
    <section className="lz-card p-4 space-y-3">
      <div className={`font-semibold ${T_BASLIK}`}>Pilav Pişiricim</div>
      <select
        className="lz-input text-[14px]"
        value={cihaz}
        onChange={(e) => {
          setCihaz(e.target.value)
          ppCihazKaydet(e.target.value)
        }}
      >
        {PP_CIHAZLAR.map((c) => (
          <option key={c.id} value={c.id}>
            {c.ad}
          </option>
        ))}
        <option value="yok">Kullanmıyorum</option>
      </select>
      <p className={`text-[12.5px] ${T_SOLUK}`}>
        {cihaz === 'yok'
          ? 'Kapalı: tariflere pilav pişirici uyarlaması yapılmaz.'
          : 'Yeni kaydedilen her tarifin “Pilav Pişiricide” sekmesi yapay zekayla kendiliğinden hazırlanır. Eski tarifleri sekmeden tek tek uyarlayabilirsin.'}
      </p>
      {cihaz !== 'yok' && (
        <>
          <button className="text-[13px] text-lz-600 font-semibold underline" onClick={() => setKilavuz(!kilavuz)}>
            {kilavuz ? 'Gizle' : 'Cihazın modları'}
          </button>
          {kilavuz && (
            <ul className={`text-[12.5px] space-y-1 ${T_GOVDE}`}>
              {PP_KILAVUZ.map((x) => (
                <li key={x}>• {x}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )
}

// Ayarlar'in en ustunde her zaman: son yedek saati, kac tarif, kac mekan
function YedekOzeti() {
  const son = sonOtomatikYedek()
  const iyi = son && Date.now() - son.zaman < 36 * 3600 * 1000
  return (
    <div className={`rounded-2xl p-3.5 flex items-center gap-3 ${iyi ? 'bg-emerald-50 dark:bg-[#10261e]' : 'bg-amber-50 dark:bg-[#33270f]'}`}>
      <span className="text-[22px]" aria-hidden="true">{iyi ? '✓' : '!'}</span>
      <div className={`text-[13.5px] ${iyi ? 'text-emerald-900 dark:text-emerald-200' : 'text-amber-900 dark:text-amber-200'}`}>
        <b>Son yedek:</b>{' '}
        {son
          ? `${new Date(son.zaman).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${son.tarif} tarif · ${son.mekan} mekan`
          : 'henüz alınmadı'}
        <div className="text-[12px] opacity-80">Belgeler → MyLife klasöründe (eski yedekler Belgeler → LezzetRotasi'de durur). Aşağıdaki Yedekleme bölümünden “Şimdi yedekle”.</div>
      </div>
    </div>
  )
}

// Gunluk otomatik yedegin durumu + elle "simdi yedekle"
function OtoYedekSatiri() {
  const [son, setSon] = useState(sonOtomatikYedek())
  const [mesaj, setMesaj] = useState('')
  return (
    <div className={`text-[12.5px] space-y-1 ${T_SOLUK}`}>
      <p>
        Otomatik yedek: her gün telefonun <b>Belgeler → MyLife</b> klasörüne (son 10 gün). Uygulama silinse de kalır; geri yüklerken oradan seç. 1.0.324'ten önceki yedekler <b>Belgeler → LezzetRotasi</b> klasöründe durur, silinmez; onlar da aynı şekilde geri yüklenir.
        {son ? ` Son: ${new Date(son.zaman).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${son.tarif} tarif, ${son.mekan} mekan.` : ' Henüz alınmadı.'}
      </p>
      <button
        className="text-lz-600 font-semibold underline"
        onClick={async () => {
          try {
            setMesaj(await otomatikYedek(true))
          } catch (e) {
            setMesaj('Yedeklenemedi: ' + String((e as Error)?.message ?? e).slice(0, 80))
          }
          setSon(sonOtomatikYedek())
        }}
      >
        Şimdi yedekle
      </button>
      {mesaj && <p className={T_GOVDE}>{mesaj}</p>}
    </div>
  )
}

// Uygulamadaki tarifleri tek seferde siteye gonderir (Thermomix olanlar ya da hepsi)
function TopluGonder() {
  const [durum, setDurum] = useState('')
  const [calisiyor, setCalisiyor] = useState(false)
  const gonder = async (sadeceTm: boolean) => {
    const hepsi = (await lzDb.recipes.toArray()).filter((r) => (sadeceTm ? !!r.tm : true))
    if (!hepsi.length) return setDurum(sadeceTm ? 'Thermomix uyarlaması olan tarif yok.' : 'Tarif yok.')
    setCalisiyor(true)
    let tamam = 0
    const hatalar: string[] = []
    for (const r of hepsi) {
      setDurum(`Gönderiliyor ${tamam + hatalar.length + 1}/${hepsi.length}: ${r.title}`)
      try {
        await siteyeGonder(r)
        tamam++
      } catch (e) {
        hatalar.push(`${r.title}: ${e instanceof Error ? e.message : String(e)}`)
        if (/anahtar|izni/i.test(hatalar[hatalar.length - 1])) break
      }
    }
    setCalisiyor(false)
    setDurum(`✓ ${tamam} tarif siteye gönderildi. 2–3 dk sonra sitede görünür.${hatalar.length ? `\nGönderilemeyen: ${hatalar.slice(0, 3).join(' · ')}` : ''}`)
  }
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <button className="lz-btn-primary flex-1 text-[13px]" disabled={calisiyor} onClick={() => void gonder(true)}>
          Thermomix tariflerini siteye koy
        </button>
        <button className="lz-btn-soft flex-1 text-[13px]" disabled={calisiyor} onClick={() => void gonder(false)}>
          Tüm tarifleri koy
        </button>
      </div>
      {durum && <p className={`text-[12.5px] whitespace-pre-line ${T_GOVDE}`}>{durum}</p>}
    </div>
  )
}

// Mekanlar icin Google Places anahtari (puan, yorum, kesin konum)
function GoogleHaritalarKarti() {
  const [anahtar, setAnahtar] = useState(placesAnahtari())
  const [goster, setGoster] = useState(false)
  const [durum, setDurum] = useState('')
  const [nasil, setNasil] = useState(false)
  return (
    <section className="lz-card p-4 space-y-3">
      <div className={`font-semibold ${T_BASLIK}`}>Google Haritalar (mekanlar için)</div>
      <p className={`text-[13px] ${T_SOLUK}`}>
        Girersen kaydettiğin mekanların adresi, haritadaki yeri, Google puanı ve yorum sayısı doğrudan Google Haritalar’dan alınır. Girmezsen yapay
        zeka araştırır (daha az kesin).
      </p>
      <button className="text-[13px] text-lz-600 font-semibold underline" onClick={() => setNasil(!nasil)}>
        {nasil ? 'Gizle' : 'Anahtarı nasıl alırım?'}
      </button>
      {nasil && (
        <ol className={`text-[13px] space-y-1.5 list-decimal pl-5 ${T_GOVDE}`}>
          <li>
            <a href="https://console.cloud.google.com/apis/library/places.googleapis.com" target="_blank" rel="noreferrer" className="text-lz-600 font-semibold underline">
              Places API (New) sayfasını aç
            </a>
            , Gemini anahtarını aldığın Google hesabıyla gir.
          </li>
          <li>Üstten projeni seç (Gemini’nin projesi olabilir; faturalandırması zaten açık).</li>
          <li>
            <b>Etkinleştir</b>’e bas.
          </li>
          <li>
            <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer" className="text-lz-600 font-semibold underline">
              Kimlik bilgileri
            </a>{' '}
            → <b>Kimlik bilgisi oluştur</b> → <b>API anahtarı</b>.
          </li>
          <li>
            Anahtarı düzenle → <b>API kısıtlamaları</b> → yalnızca <b>Places API (New)</b>’u seç → Kaydet (anahtar başka işte kullanılamasın).
          </li>
          <li>Anahtarı kopyala, aşağıya yapıştır, “Dene”ye bas.</li>
        </ol>
      )}
      <div className="flex gap-2">
        <input
          className="lz-input font-mono text-sm"
          type={goster ? 'text' : 'password'}
          placeholder="Google Haritalar anahtarı (AIza…)"
          value={anahtar}
          onChange={(e) => setAnahtar(e.target.value)}
          autoComplete="off"
        />
        <button className="lz-btn-soft px-3 flex-shrink-0 text-sm" onClick={() => setGoster(!goster)}>
          {goster ? 'Gizle' : 'Göster'}
        </button>
      </div>
      <div className="flex gap-2">
        <button
          className="lz-btn-primary flex-1"
          onClick={() => {
            placesAnahtariKaydet(anahtar)
            setDurum(anahtar.trim() ? 'Kaydedildi.' : 'Anahtar kaldırıldı.')
          }}
        >
          Kaydet
        </button>
        <button
          className="lz-btn-soft flex-1"
          disabled={!anahtar.trim()}
          onClick={async () => {
            placesAnahtariKaydet(anahtar)
            setDurum('Deneniyor…')
            try {
              setDurum(await placesTest())
            } catch (e) {
              setDurum(`${(e as Error).message}`)
            }
          }}
        >
          Dene
        </button>
      </div>
      {durum && <p className={`text-[13px] ${T_GOVDE}`}>{durum}</p>}
    </section>
  )
}

// Yapay zeka harcamasini kontrol altinda tutar: ucuz model, gunluk sinir, kullanim sayaci
function HarcamaKarti() {
  const [tasarruf, setTasarruf] = useState(tasarrufModu())
  const [sinir, setSinir] = useState(String(gunlukSinir()))
  const [kayit, setKayit] = useState(false)
  const k = kullanimOku()
  const bin = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} milyon` : n >= 1000 ? `${Math.round(n / 1000)} bin` : String(n))
  const satir = (ad: string, b: typeof k.bugun) => (
    <div className={`text-[13px] ${T_GOVDE}`}>
      <b>{ad}:</b> {b.istek} istek · ≈ {tahminiTl(b).toplam < 1 && b.istek ? '1 TL’den az' : `${Math.round(tahminiTl(b).toplam)} TL`}
      <span className={`block text-[11.5px] ${T_SOLUK}`}>
        {bin(b.girdi)} girdi + {bin(b.cikti)} çıktı birimi ≈ {Math.round(b.tl ?? 0)} TL
        {b.arama ? ` · ${b.arama} Google araması ≈ ${Math.round(tahminiTl(b).arama)} TL` : ''}
      </span>
    </div>
  )
  return (
    <section className="lz-card p-4 space-y-3">
      <div className={`font-semibold ${T_BASLIK}`}>Harcama kontrolü</div>
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          className="w-5 h-5 mt-0.5 accent-[#D0381B]"
          checked={tasarruf}
          onChange={(e) => {
            tasarrufModuAyarla(e.target.checked)
            setTasarruf(e.target.checked)
          }}
        />
        <span className={`text-[13.5px] ${T_GOVDE}`}>
          <b>Tasarruf modu (önerilen)</b>
          <br />
          Video ve Google araması gerektirmeyen işler (yazıdan tarif, diyet karşılaştırma, sohbet, Thermomix) en ucuz modelle yapılır.
        </span>
      </label>
      <div className="flex items-center gap-2">
        <span className={`text-[13.5px] flex-1 ${T_GOVDE}`}>Günde en fazla istek</span>
        <input className="lz-input w-24 text-center" inputMode="numeric" value={sinir} onChange={(e) => setSinir(e.target.value.replace(/\D/g, ''))} />
        <button
          className="lz-btn-soft px-3 text-sm"
          onClick={() => {
            gunlukSinirAyarla(Number(sinir) || 100)
            setSinir(String(gunlukSinir()))
            setKayit(true)
            setTimeout(() => setKayit(false), 1500)
          }}
        >
          {kayit ? '✓' : 'Kaydet'}
        </button>
      </div>
      <p className={`text-[12px] ${T_SOLUK}`}>Sınır dolunca o gün yapay zeka durur; bir şey kontrolden çıkıp kredi eritemez.</p>
      <div className="rounded-2xl bg-[#F1EEE6] dark:bg-[#2C261F] p-3 space-y-1">
        {satir('Bugün', k.bugun)}
        {satir('Bu ay', k.buAy)}
      </div>
      <p className={`text-[12px] ${T_SOLUK}`}>
        TL tutarı yaklaşıktır (1 $ ≈ 42 TL; Google’ın günlük ücretsiz arama indirimleri düşülmeden). Harcama önce ücretsiz krediden düşer. En çok
        harcayan Google aramalı işler (mekan önerisi, puan, kampanya, hype, influencer), sonra videolu tarifler. Google projendeki aylık harcama
        sınırı dolarsa yapay zeka durur. Kesin tutar ve sınır için{' '}
        <a href="https://ai.studio/spend" target="_blank" rel="noreferrer" className="text-lz-600 font-semibold underline">
          AI Studio harcama sayfası
        </a>
        .
      </p>
    </section>
  )
}
