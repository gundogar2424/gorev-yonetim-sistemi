import { useEffect, useRef, useState } from 'react'
import { aiGeziDegistir, aiGeziPlan, aiSakaryaBuHafta, apiAnahtari, saglayici } from '../lib/ai'
import {
  BOS_GEZI,
  GEZI_ACILIS,
  bilgiSorusuMu,
  cevapsizMi,
  planIstegiMi,
  soruCoz,
  varsayilanlaDevam,
  KULTUR_ACILIS,
  acikYazi,
  baslangicYazi,
  cocukYazi,
  gunHaritaLinkleri,
  kapaliDuraklar,
  yolYazi,
  degisiklikUygula,
  durakCikar,
  durakKalsin,
  geziMesajIsle,
  geziOku,
  geziYaz,
  planKur,
  planOzeti,
  type GeziDurum,
  type GeziMod
} from '../lib/geziPlan'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useNavigate } from 'react-router-dom'
import { lzDb } from '../db'
import type { LzMekan } from '../types'
import { kulturelMi } from '../lib/mekanGoster'
import { bulunmaEki, ILLER, etkinlikAdAyni, etkinlikSehri, etkinlikSehriYaz, etkinlikOnbellek, etkinlikYukle, gunYaz, isimAra, metindeIsim, yalnizIsimMi, gunlerinEtkinlikleri, metindeSehir, sehrinIli, tarihYaz, type Etkinlik } from '../lib/etkinlik'
import { SabitYerListesi } from '../components/SabitYerler'
import { planHavuzu, restorasyonuCikar, sabitAcikUygula, sabitYukle } from '../lib/sabit'
import { BiletFormu, EtkinlikListesi, etkinliktenForm, type BiletForm } from '../components/Etkinlikler'
import { dosyaPaylas, geziHtml } from '../lib/paylas'
import { disariAc } from '../lib/disariAc'
import { Header, T_BASLIK, T_GOVDE, T_SOLUK, Toast, useToast } from '../components/ui'

// GEZIMI PLANLA: ustte sohbet kutusu, altinda plan karti (gun sekmeleri; her durakta Kalsin ve Cikar).
// Eksik bilgi sorulari telefonda sorulur (yapay zeka harcanmaz). Plan 1 kez olusturulur ve saklanir;
// sohbetten "sunu degistir" yazilinca yalnizca o duraklar degisir, plan yeniden yazilmaz.
export default function GezimiPlanla({ mod = 'gezi', gomulu = false }: { mod?: GeziMod; gomulu?: boolean }) {
  const kultur = mod === 'kultur'
  const navigate = useNavigate()
  // Kültürel yerler: yer yazilmadiysa Etkinlikler icin Şehir seç'te secili sehir esas alinir (GPS kullanilmaz)
  const [seciliSehir, setSeciliSehir] = useState(etkinlikSehri)
  // Etkinlikler | Sabit Yerler alt sekmesi: varsayilan Etkinlikler; detaydan geri donulunce secim korunur (oturum boyunca)
  const [altSekme, setAltSekme] = useState<'etkinlik' | 'sabit'>(() => {
    try {
      return sessionStorage.getItem('lz-kultur-alt') === 'sabit' ? 'sabit' : 'etkinlik'
    } catch {
      return 'etkinlik'
    }
  })
  const altSekmeSec = (t: 'etkinlik' | 'sabit') => {
    setAltSekme(t)
    try {
      sessionStorage.setItem('lz-kultur-alt', t)
    } catch {
      /* yok */
    }
  }
  const sehirAyni = (x: string) => x.trim().toLocaleLowerCase('tr') === sehrinIli(seciliSehir).toLocaleLowerCase('tr')
  const mekanlar = useLiveQuery(() => lzDb.mekanlar.toArray(), [], [] as LzMekan[]) ?? []
  const kulturelKayitli = kultur ? mekanlar.filter((m) => kulturelMi(m)) : []
  const sehirdeKulturel = kulturelKayitli.filter((m) => sehirAyni(m.sehir ?? '')).length
  const [d, setD] = useState<GeziDurum>(() => geziOku(mod))
  const [yazi, setYazi] = useState('')
  const [mesgul, setMesgul] = useState('')
  const [hata, setHata] = useState('')
  const [gun, setGun] = useState(0)
  const [yeniSor, setYeniSor] = useState(false)
  const [toast, goster] = useToast()
  const [biletForm, setBiletForm] = useState<BiletForm | null>(null)
  const son = useRef<HTMLDivElement>(null)
  const kaydet = (y: GeziDurum) => {
    setD(y)
    geziYaz(y, mod)
  }
  useEffect(() => {
    son.current?.scrollIntoView({ block: 'nearest' })
  }, [d.sohbet.length, mesgul])

  const planOlustur = async (y: GeziDurum) => {
    if (!apiAnahtari()) throw new Error('Plan için Ayarlar’dan yapay zeka anahtarı gir.')
    setHata('')
    // SOHBETTEN PROGRAM VE ETKINLIK: cumledeki sehir ve gun icin etkinlik listesi (ayni gunluk arama; onbellekteyse yeniden aranmaz)
    const etkSehri = metindeSehir(y.anlatim, seciliSehir) ?? (kultur ? seciliSehir : undefined)
    let gunEtk: Etkinlik[] = []
    let etkArandi = false
    if (etkSehri && y.baslangic && apiAnahtari() && saglayici() === 'gemini') {
      setMesgul(`${etkSehri}: o günün etkinliklerine bakılıyor…`)
      try {
        const r = await etkinlikYukle(etkSehri, async (bas, son, il) => (await aiSakaryaBuHafta(bas, son, il)) as Etkinlik[])
        gunEtk = gunlerinEtkinlikleri(r.liste, y.baslangic, y.gun ?? 1)
        etkArandi = true
      } catch {
        /* etkinlik listesi alinamadi: plan etkinliksiz yapilir */
      }
    }
    // Durak havuzu: o sehrin gomulu sabit yerleri (Kültürel yerler'de secili sehir; Gezimi Planla'da anlatilan sehir)
    const havuzSehri = etkSehri ?? ''
    const sabitHavuz = havuzSehri ? planHavuzu(await sabitYukle(), havuzSehri, sehrinIli(havuzSehri), new Set((await lzDb.sabitIsaret.toArray()).filter((x) => x.istek || x.favori).map((x) => x.id))) : []
    setMesgul('Plan hazırlanıyor…')
    try {
      const p = await aiGeziPlan({ anlatim: y.anlatim, gun: y.gun ?? 1, kimlerle: y.kimlerle ?? '', cikis: y.cikis ?? '', cocuk: y.cocuk, cocukYas: y.cocukYas, baslangic: baslangicYazi(y.baslangic),
        etkinlikler: gunEtk.map((e) => `${e.ad} | ${e.tarih} ${e.saat || 'saat belirtilmemiş'} | ${e.yer || 'yer belirtilmemiş'}`),
        sabit: sabitHavuz.map((h) => `${h.ad} (${[h.tur, h.ilce].filter(Boolean).join(', ')})`),
        ...(kultur ? { kultur: { saat: y.sure ?? 3, yer: seciliSehir, kayitli: kulturelKayitli.filter((m) => sehirAyni(m.sehir ?? '')).map((m) => [m.ad, m.ilce, m.sehir].filter(Boolean).join(', ')) } } : {})
      })
      if (!p.gunler.some((g) => g.length)) throw new Error(kultur ? 'Kültürel mekan yok' : 'Plan çıkarılamadı. Nereye gideceğini biraz daha açık yaz.')
      // Gomulu sabit yerlerin Açık / Kapalı bilgisi kendi verisinden (Google aramasi harcanmaz)
      // Restorasyondaki sabit yer plana girmez; sohbette "Restorasyonda, plana eklenmedi"
      const rc = restorasyonuCikar(planKur({ ...y, aiCagri: y.aiCagri + 1, etkinlikler: gunEtk }, p), await sabitYukle())
      const k = sabitAcikUygula(rc.durum, sabitHavuz)
      const restMesaj = rc.cikan.map((ad) => ({ kim: 'ai' as const, metin: `${ad}: Restorasyonda, plana eklenmedi.` }))
      // O saatte kapali kalan durak varsa sohbette yazilir
      const kapali = kapaliDuraklar(k).map((metin) => ({ kim: 'ai' as const, metin }))
      // Sohbette once kahvalti mekani, sonra muze / kulturel mekan listesi, sonra o gunun etkinlik listesi; hepsi asagidaki tek planda
      const duraklar = (k.plan?.gunler ?? []).flat()
      const listeler: { kim: 'ai'; metin: string }[] = []
      const kahvalti = duraklar.filter((x) => /kahvaltı/i.test(x.tur))
      if (kahvalti.length) listeler.push({ kim: 'ai', metin: `Kahvaltı: ${kahvalti.map((x) => x.ad).join(', ')}` })
      const kulturelDuraklar = duraklar.filter((x) => !x.etkinlik && kulturelMi({ ad: x.ad, tur: x.tur }))
      if (kulturelDuraklar.length) listeler.push({ kim: 'ai', metin: `Müze / kültürel mekanlar: ${kulturelDuraklar.map((x) => x.ad).join(', ')}` })
      if (etkArandi && etkSehri && y.baslangic)
        listeler.push({
          kim: 'ai',
          metin: gunEtk.length
            ? `${etkSehri} · ${tarihYaz(y.baslangic)} etkinlikleri: ${gunEtk.slice(0, 12).map((e) => `${e.ad}${e.saat ? ` (${e.saat})` : ''}`).join('; ')}`
            : `${etkSehri} · ${tarihYaz(y.baslangic)} için etkinlik bulunamadı.`
        })
      kaydet({ ...k, sohbet: [...k.sohbet, ...listeler, { kim: 'ai', metin: 'Planın hazır, aşağıda. Değiştirmek istediğin yeri yaz; yalnızca orası değişir.' }, ...kapali, ...restMesaj] })
      setGun(0)
    } catch (e) {
      setMesgul('')
      throw e
    }
    setMesgul('')
  }

  // Cevap gelmezse "Yanıtlıyor" bari donup kalmaz: sure dolunca hata + Tekrar dene
  const SURE_MS = 90000
  const sureli = <T,>(is: Promise<T>): Promise<T> =>
    Promise.race([is, new Promise<never>((_, red) => window.setTimeout(() => red(new Error('Cevap gelmedi.')), SURE_MS))])
  const sonIs = useRef<(() => Promise<void>) | null>(null)
  const calistir = async (is: () => Promise<void>) => {
    sonIs.current = is
    setHata('')
    try {
      await sureli(is())
      sonIs.current = null
    } catch (e) {
      setHata((e as Error).message || 'Cevap gelmedi.')
    }
    setMesgul('')
  }

  // BILGI SORUSU ("var mı, yok mu, ne var"): plan modu acilmaz, soru sorulmaz; dogrudan liste verilir, yoksa net soylenir
  const bilgiCevapla = async (y: GeziDurum, metin: string) => {
    // ISIM (ör. "Ali Congun"): onbellek kullanilmaz, o isim icin hemen yeni arama; gunluk arama hakkini yemez
    const ad = metindeIsim(metin)
    if (ad) {
      if (!apiAnahtari() || saglayici() !== 'gemini') {
        kaydet({ ...y, sohbet: [...y.sohbet, { kim: 'ai', metin: 'Etkinlik araması Google araması gerektirir; yalnızca Gemini anahtarıyla çalışır (Ayarlar › Yapay zeka).' }] })
        return
      }
      setMesgul(`“${ad}” aranıyor…`)
      const l = await isimAra(ad, async (b, s2, x) => (await aiSakaryaBuHafta(b, s2, seciliSehir, x)) as Etkinlik[])
      const cevap2 = l.length
        ? `“${ad}” için 30 gün içinde ${l.length} etkinlik:\n` + l.slice(0, 15).map((e) => `• ${e.ad} — ${tarihYaz(e.tarih, e.saat)}${e.yer ? `, ${e.yer}` : ''}${e.il ? ` (${e.il})` : ''}`).join('\n')
        : `“${ad}” için 30 gün içinde etkinlik yok.`
      kaydet({ ...y, sohbet: [...y.sohbet, { kim: 'ai', metin: cevap2 }] })
      return
    }
    const sehir = metindeSehir(metin, seciliSehir) ?? seciliSehir
    const { tur, bas, gun: kacGun, etiket } = soruCoz(metin)
    if (!etkinlikOnbellek(sehir) && (!apiAnahtari() || saglayici() !== 'gemini')) {
      kaydet({ ...y, sohbet: [...y.sohbet, { kim: 'ai', metin: 'Etkinlik araması Google araması gerektirir; yalnızca Gemini anahtarıyla çalışır (Ayarlar › Yapay zeka).' }] })
      return
    }
    setMesgul(`${sehir}: etkinliklere bakılıyor…`)
    const r = await etkinlikYukle(sehir, async (b, s, il) => (await aiSakaryaBuHafta(b, s, il)) as Etkinlik[])
    const l = gunlerinEtkinlikleri(r.liste, bas, kacGun).filter((e) => !tur || e.tur === tur)
    const ne = tur ? tur.toLocaleLowerCase('tr') : 'etkinlik'
    const baslik = `${bulunmaEki(sehir)} ${etiket} ${ne}`
    const cevap = l.length
      ? `${baslik}: ${l.length} tane\n` +
        l.slice(0, 15).map((e) => `• ${e.ad} — ${tarihYaz(e.tarih, e.saat)}${e.yer ? `, ${e.yer}` : ''}`).join('\n') +
        (l.length > 15 ? `\n+${l.length - 15} tane daha (Etkinlikler listesinde)` : '')
      : `${baslik} yok.`
    kaydet({ ...y, sohbet: [...y.sohbet, { kim: 'ai', metin: cevap }] })
  }

  const gonder = async () => {
    const metin = yazi.trim()
    if (!metin || mesgul) return
    setYazi('')
    setHata('')
    // Yalnizca isim yazildiysa (ör. "Ali Congun"): plan sorulari sorulmaz, dogrudan o ismin etkinlikleri (onbelleksiz)
    const soru = (bilgiSorusuMu(metin) || yalnizIsimMi(metin)) && !planIstegiMi(metin)
    // 1) Bilgi sorusu: her durumda (plan varken ya da soru beklenirken de) dogrudan cevap; plan ve bekleyen soru aynen kalir
    if (soru) {
      const y: GeziDurum = { ...d, sohbet: [...d.sohbet, { kim: 'ben', metin }] }
      kaydet(y)
      await calistir(() => bilgiCevapla(y, metin))
      return
    }
    if (!d.plan) {
      // 2) Soruya cevap verilmedi ("geç", "bilmiyorum"…): kilitlenmez, varsayilanla devam (Yalnız, saat belirtilmemiş)
      if (d.bekleyen && cevapsizMi(metin)) {
        const y = varsayilanlaDevam({ ...d, sohbet: [...d.sohbet, { kim: 'ben', metin }] }, mod)
        kaydet(y)
        await calistir(() => planOlustur(y))
        return
      }
      // 3) Plan modu yalnizca "plan yap, program yap, gideceğim, gezi yap" denirse (ya da plan sorusu cevaplanirken) acilir
      if (d.bekleyen || planIstegiMi(metin)) {
        const { durum, sonraki } = geziMesajIsle(d, metin, mod)
        kaydet(durum)
        if (sonraki === 'plan') await calistir(() => planOlustur(durum))
        return
      }
      // 4) Plan istegi degil: bilgi olarak cevaplanir (soru sorulmaz)
      const y: GeziDurum = { ...d, sohbet: [...d.sohbet, { kim: 'ben', metin }] }
      kaydet(y)
      await calistir(() => bilgiCevapla(y, metin))
      return
    }
    // Plan var: yalnizca istenen kisim degisir
    const y: GeziDurum = { ...d, sohbet: [...d.sohbet, { kim: 'ben', metin }] }
    kaydet(y)
    if (!apiAnahtari()) {
      setHata('Değişiklik için Ayarlar’dan yapay zeka anahtarı gir.')
      return
    }
    await calistir(async () => {
      setMesgul('Yalnızca istediğin kısım değiştiriliyor…')
      const r = await aiGeziDegistir(planOzeti(y), metin, `${kultur ? `YALNIZCA KÜLTÜREL MEKANLAR (müze, tarihi yer, ören yeri, cami, kilise, kültür merkezi, sergi, galeri); tek gün, ${y.sure ?? 3} saat · ` : ''}${y.anlatim} · ${y.gun ?? 1} gün · ${y.kimlerle ?? ''} · İlk gün: ${baslangicYazi(y.baslangic) || 'belirtilmedi (yalnızca saate göre kontrol et)'}`)
      const du = degisiklikUygula({ ...y, aiCagri: y.aiCagri + 1 }, r.degisiklikler)
      const { sayi, kapali } = du
      // Sohbetle eklenen durak: restorasyondaysa plana girmez; sabit yerin Açık / Kapalı bilgisi gomulu veriden
      const hepsiSabit = await sabitYukle()
      const rc = restorasyonuCikar(du.durum, hepsiSabit)
      const durum = sabitAcikUygula(rc.durum, hepsiSabit.filter((h) => !h.restorasyon && (h.sehir === (etkinlikSehri() || seciliSehir) || h.il === sehrinIli(seciliSehir))))
      kapali.push(...rc.cikan.map((ad) => `${ad}: Restorasyonda, plana eklenmedi.`))
      kaydet({ ...durum, sohbet: [...durum.sohbet, { kim: 'ai', metin: sayi ? `${r.cevap || 'Değiştirdim.'} (${sayi} durak değişti, diğerleri aynı kaldı.)` : r.cevap || 'Değiştirilecek bir şey bulamadım; hangi durağı kastettiğini yazar mısın?' }, ...kapali.map((metin) => ({ kim: 'ai' as const, metin }))] })
    })
  }
  // Soru beklenirken "Geç": varsayilanla devam
  const gec = async () => {
    if (mesgul || !d.bekleyen) return
    const y = varsayilanlaDevam(d, mod)
    kaydet(y)
    await calistir(() => planOlustur(y))
  }

  const gunler = d.plan?.gunler ?? []
  // Etkinlik duragindan bilet formu: etkinlik listesindeki kayittan; yoksa planin gunu + duragin saati. Eksik bilgi varsa dugme cikmaz
  const etkinlikFormu = (x: { etkinlik?: string; saat: string; ad: string; semt?: string }, gunNo: number): BiletForm | null => {
    if (!x.etkinlik?.trim()) return null
    const ev = (d.etkinlikler ?? []).find((e) => etkinlikAdAyni(e.ad, x.etkinlik!))
    if (ev) return ev.tarih && (x.saat || ev.saat) ? etkinliktenForm(ev, x.saat || ev.saat) : null
    if (!d.baslangic || !x.saat) return null
    const [y, a, g] = d.baslangic.split('-').map(Number)
    return { ad: x.etkinlik.trim(), tur: 'Etkinlik', tarih: gunYaz(new Date(y, a - 1, g + gunNo)), saat: x.saat, yer: [x.ad, x.semt].filter(Boolean).join(', '), link: '', fiyat: '', koltuk: '', not: '', foto: '' }
  }
  const seciliGun = Math.min(gun, Math.max(0, gunler.length - 1))

  return (
    <div>
      {!gomulu && <Header title={kultur ? 'Kültürel yerler' : 'Gezimi Planla'} subtitle={d.plan ? d.plan.baslik || 'Planın hazır' : kultur ? 'Anlat, kültür gezisi planı çıksın' : 'Anlat, gün gün plan çıksın'} back />}
      <div className={gomulu ? 'space-y-3' : 'px-4 pt-3 space-y-3'}>
        {/* Kültürel yerler: Şehir seç (Etkinlikler ekranindaki ile ayni secim). Plan, etkinlik listesi ve kayitli kulturel mekanlar bu sehre gore */}
        {kultur && (
          <label className={`flex items-center gap-2 text-[13.5px] font-semibold ${T_BASLIK}`} data-kultur-sehir>
            <span className="flex-shrink-0">Şehir seç</span>
            <select
              className="lz-input !min-h-[48px] flex-1 min-w-0"
              value={seciliSehir}
              onChange={(e) => {
                etkinlikSehriYaz(e.target.value)
                setSeciliSehir(e.target.value)
              }}
            >
              {ILLER.map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </select>
          </label>
        )}
        {/* Biletlerim: [Şehir]'de Bu Hafta ekranindaki ile ayni liste */}
        {kultur && (
          <button className="lz-btn-soft w-full !min-h-[48px] text-[14px]" onClick={() => navigate('/sakarya-bu-hafta?sekme=bilet')} data-kultur-biletlerim>
            Biletlerim
          </button>
        )}
        {/* SOHBET KUTUSU */}
        <div className="lz-card p-3 space-y-2" data-gezi-sohbet>
          <div className="space-y-1.5 max-h-56 overflow-y-auto overscroll-contain">
            <p className={`text-[14px] rounded-[10px] px-3 py-2 bg-[#EFE7D8] dark:bg-[#2C261F] ${T_BASLIK}`}>{kultur ? KULTUR_ACILIS : GEZI_ACILIS}</p>
            {d.sohbet.map((m, i) => (
              <p
                key={i}
                data-mesaj={m.kim}
                className={`text-[14px] rounded-[10px] px-3 py-2 whitespace-pre-line ${m.kim === 'ben' ? `ml-8 bg-[#221C15] text-white dark:bg-[#F4EFE6] dark:text-[#221C15]` : `mr-8 bg-[#EFE7D8] dark:bg-[#2C261F] ${T_BASLIK}`}`}
              >
                {m.metin}
              </p>
            ))}
            {mesgul && <p className={`text-[13px] ${T_SOLUK}`}>{mesgul}</p>}
            <div ref={son} />
          </div>
          {hata && (
            <div className="rounded-xl bg-amber-50 dark:bg-[#33270f] px-3 py-2">
              <p className="text-[13.5px] text-amber-900 dark:text-amber-200">{hata}</p>
              {sonIs.current && (
                <button className="text-[13px] font-semibold text-lz-600 underline min-h-[48px]" disabled={!!mesgul} onClick={() => sonIs.current && void calistir(sonIs.current)} data-gezi-tekrar>
                  ↻ Tekrar dene
                </button>
              )}
            </div>
          )}
          <div className="flex items-end gap-2">
            <textarea
              className="lz-input flex-1 min-w-0"
              rows={2}
              placeholder={d.plan ? 'Şunu değiştir: …' : d.bekleyen ? 'Cevabını yaz' : 'Cümleyle anlat'}
              value={yazi}
              onChange={(e) => setYazi(e.target.value)}
              data-gezi-yazi
            />
            <button className="lz-btn-primary !min-h-[48px] !px-4 flex-shrink-0" disabled={!yazi.trim() || !!mesgul} onClick={() => void gonder()} data-gezi-gonder>
              Gönder
            </button>
          </div>
          {/* Soruya cevap vermek zorunlu degil: Geç ile varsayilanla (Yalnız, saat belirtilmemiş) devam edilir */}
          {!d.plan && d.bekleyen && (
            <button className="lz-btn-soft w-full !min-h-[48px] text-[13.5px]" disabled={!!mesgul} onClick={() => void gec()} data-gezi-gec>
              Geç, varsayılanla devam et
            </button>
          )}
        </div>

        {/* PLAN KARTI: sohbetin disinda, kaybolmaz */}
        {d.plan && (
          <div className="lz-card p-3.5 space-y-3" data-gezi-plan>
            <div className={`lz-baslik font-semibold text-[17px] ${T_BASLIK}`}>{d.plan.baslik || (kultur ? 'Kültür gezim' : 'Gezi planım')}</div>
            {(d.kimlerle || d.cocuk) && (
              <div className={`text-[13px] ${T_GOVDE}`} data-gezi-kimlerle>
                {d.kimlerle ? `Kimlerle: ${d.kimlerle}` : ''}
                {d.kimlerle && d.cocuk ? ' · ' : ''}
                {cocukYazi(d)}
              </div>
            )}
            <div className="flex flex-wrap gap-1.5" data-gezi-gunler>
              {gunler.map((_, i) => (
                <button key={i} className={`lz-chip !min-h-[48px] text-[13.5px] ${seciliGun === i ? 'lz-chip-on' : ''}`} onClick={() => setGun(i)}>
                  {i + 1}. Gün
                </button>
              ))}
            </div>
            {(gunler[seciliGun] ?? []).map((x, sira) => (
              <div key={x.id} className="space-y-2">
              {sira > 0 && yolYazi(x) && (
                <div className={`text-[12.5px] font-semibold pl-3 ${T_SOLUK}`} data-yol>
                  ↓ {yolYazi(x)}
                </div>
              )}
              <div className={`rounded-[10px] border p-3 space-y-2 ${x.kalsin ? 'border-emerald-600 bg-emerald-50 dark:bg-[#12261b]' : 'border-[#DDD2BF] dark:border-[#2C261F]'}`} data-durak={x.id}>
                <div className="flex items-start gap-2.5">
                  <span className="text-[14px] font-bold tabular-nums text-lz-600 w-12 flex-shrink-0 pt-0.5">{x.saat || '—'}</span>
                  <div className="flex-1 min-w-0">
                    <div className={`font-semibold text-[15px] leading-snug ${T_BASLIK}`}>{x.ad}</div>
                    <div className={`text-[12.5px] ${T_SOLUK}`}>{[x.tur, x.semt].filter(Boolean).join(' · ')}</div>
                    {x.aciklama && <div className={`text-[13.5px] mt-0.5 ${T_GOVDE}`}>{x.aciklama}</div>}
                    <div className={`text-[12.5px] mt-0.5 font-semibold ${x.acik === 'acik' ? 'text-emerald-700 dark:text-emerald-400' : x.acik === 'kapali' ? 'text-amber-800 dark:text-amber-300' : T_SOLUK}`} data-acik={x.acik ?? 'bilinmiyor'}>
                      {acikYazi(x)}
                    </div>
                  </div>
                </div>
                {/* Etkinlik duragi: tarih + saat + yer + etkinlik adi belliyse Bilet aldım, gideceğim (kullanici basmadan Biletlerim'e eklenmez) */}
                {(() => {
                  const f = etkinlikFormu(x, seciliGun)
                  return f ? (
                    <button className="lz-btn-primary w-full !min-h-[48px] text-[13.5px]" onClick={() => setBiletForm(f)} data-durak-bilet>
                      Bilet aldım, gideceğim
                    </button>
                  ) : null
                })()}
                <div className="grid grid-cols-2 gap-2">
                  <button className={`lz-chip !min-h-[48px] justify-center text-[13.5px] ${x.kalsin ? 'lz-chip-on' : ''}`} onClick={() => kaydet(durakKalsin(d, x.id))} data-kalsin>
                    {x.kalsin ? '✓ Kalsın' : 'Kalsın'}
                  </button>
                  <button className="lz-btn-soft !min-h-[48px] text-[13.5px]" onClick={() => kaydet(durakCikar(d, x.id))} data-cikar>
                    Çıkar
                  </button>
                </div>
              </div>
              </div>
            ))}
            {!(gunler[seciliGun] ?? []).length && <p className={`text-[13.5px] ${T_SOLUK}`}>Bu günde durak kalmadı. Sohbetten “{seciliGun + 1}. güne … ekle” yazabilirsin.</p>}
            {/* HARITADA AC: o gunun duraklari Google Haritalar'da sirayla */}
            {(() => {
              const linkler = gunHaritaLinkleri(gunler[seciliGun] ?? [])
              return linkler.map((u, i) => (
                <button key={u} className="lz-btn-soft w-full !min-h-[48px] text-[14px]" onClick={() => void disariAc(u)} data-gezi-harita={u}>
                  Haritada aç{linkler.length > 1 ? ` · ${i + 1}. bölüm` : ''}
                </button>
              ))
            })()}
            <p className={`text-[12px] ${T_SOLUK}`} data-gezi-not>
              Plan 1 kez oluşturuldu ve telefonda saklanıyor. Kalsın dediğin durak sohbetle değişmez. Çıkar yapay zeka harcamaz.
            </p>
            <button
              className="lz-btn-primary w-full !min-h-[48px] text-[14px]"
              onClick={() =>
                void dosyaPaylas(d.plan?.baslik || 'Gezi planım', geziHtml(d), '', 'Planı paylaş')
                  .then(() => goster('✓ Plan paylaşıma hazır'))
                  .catch(() => goster('Paylaşılamadı'))
              }
              data-gezi-paylas
            >
              Paylaş
            </button>
            {!yeniSor ? (
              <button className="lz-btn-soft w-full !min-h-[48px] text-[13.5px]" onClick={() => setYeniSor(true)} data-gezi-yeni>
                Yeni plan
              </button>
            ) : (
              <div className="rounded-xl bg-amber-50 dark:bg-[#33270f] px-3 py-2 space-y-2">
                <p className="text-[13.5px] text-amber-900 dark:text-amber-200">Bu plan ve sohbet silinsin mi?</p>
                <div className="grid grid-cols-2 gap-2">
                  <button className="lz-btn-soft !min-h-[48px] text-[13.5px]" onClick={() => setYeniSor(false)}>
                    Vazgeç
                  </button>
                  <button
                    className="lz-btn-primary !min-h-[48px] text-[13.5px]"
                    onClick={() => {
                      kaydet({ ...BOS_GEZI })
                      setYeniSor(false)
                      setGun(0)
                    }}
                  >
                    Sil, yeni plan
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
        {/* TEK SIRA: 1. Şehir seç, (Biletlerim), 2. sohbet, 3. plan karti, 4. Kayıtlı kültürel mekanlarım, 5. Etkinlikler / Sabit Yerler, 6. liste */}
        {/* Kayitli kulturel mekanlar: Mekanlarim listesinde (yakindan uzaga; Sehir sec ve Yakininda ile) */}
        {kultur && (
          <Link
            to="/?sekme=mekanlar"
            onClick={() => {
              // Mekanlarım yalnizca kulturel mekanlarla acilsin (bir kez)
              try {
                sessionStorage.setItem('lz-kulturel-ac', '1')
                sessionStorage.setItem('lz-kulturel-sehir', sehrinIli(seciliSehir)) // liste secili sehrin mekanlariyla acilsin
              } catch {
                /* yok */
              }
            }}
            className="lz-btn-soft w-full !min-h-[48px] text-[14px]"
            data-kulturel-liste
          >
            {`Kayıtlı kültürel mekanlarım · ${sehrinIli(seciliSehir)}${sehirdeKulturel ? ` · ${sehirdeKulturel}` : ''}`}
          </Link>
        )}
        {/* Planin altinda: secili sehrin tarih sirasina gore etkinlik listesi (Bu Hafta ile ayni 30 gunluk arama, ayni kartlar) */}
        {kultur && (
          <div className="space-y-3 pt-1" data-kultur-etkinlikler>
            {/* Iki sekme: Etkinlikler | Sabit Yerler (varsayilan Etkinlikler). Ikisi de ustteki Şehir seç'i kullanir */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-[#EFE7D8] dark:bg-[#2C261F]" role="tablist" data-kultur-sekme>
              {(['etkinlik', 'sabit'] as const).map((t) => (
                <button
                  key={t}
                  role="tab"
                  aria-selected={altSekme === t}
                  className={`min-h-[44px] rounded-xl text-[14px] font-semibold ${altSekme === t ? 'bg-white dark:bg-[#16130F] shadow-sm ' + T_BASLIK : T_SOLUK}`}
                  onClick={() => altSekmeSec(t)}
                >
                  {t === 'etkinlik' ? 'Etkinlikler' : 'Sabit Yerler'}
                </button>
              ))}
            </div>
            {altSekme === 'etkinlik' ? (
              <>
                <div className={`lz-baslik font-semibold text-[17px] ${T_BASLIK}`}>{seciliSehir} etkinlikleri</div>
                <EtkinlikListesi sehir={seciliSehir} gun={30} biletlerimAc={() => navigate('/sakarya-bu-hafta?sekme=bilet')} isimKutusu={false} />
              </>
            ) : (
              <>
                <div className={`lz-baslik font-semibold text-[17px] ${T_BASLIK}`}>{seciliSehir} sabit yerleri</div>
                <SabitYerListesi sehir={seciliSehir} />
              </>
            )}
          </div>
        )}
      </div>
      <BiletFormu form={biletForm} setForm={setBiletForm} bildir={goster} />
      <Toast text={toast} />
    </div>
  )
}
