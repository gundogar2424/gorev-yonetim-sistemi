import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { lzDb } from '../db'
import type { LzMekan } from '../types'
import { Header, Icon, T_BASLIK, T_SOLUK } from '../components/ui'
import { MesafeCipleri } from '../components/DahaFazla'
import { mesafeKm, type Konum } from '../lib/mekan'
import { acikMi, useSabitYerler, type SabitYer } from '../lib/sabit'
import { KategoriBasliklari, SabitKart } from '../components/SabitYerler'
import { HARITA_EN_FAZLA_PIN, haritaModu } from '../lib/haritaAyar'
import { yeriKaydet, type YakinYer } from '../lib/burada'
import { YARICAPLAR, akilliKonum, cevreGetir, onceYaz, sonKonum, yurumeYaz } from '../lib/cevre'
import { OnbellekliKaro, evCevresiniSakla } from '../lib/karoOnbellek'

// HARITA: iki katman.
//  1) Kayitli mekanlar telefondan aninda (ag beklenmez)
//  2) Cevredeki yeni mekanlar arka planda dolar (1 km ile baslar, 24 saat onbellek, Google 4 sn sonra OpenStreetMap)
// Harita ustte, liste altta suruklenen panelde. Pin -> panelde o mekanin karti. Kaydirinca "Bu bolgede ara".

type Suzgec = 'hepsi' | 'istek' | 'favori' | 'gittim' | 'kampanya' | 'sabit'
const SUZGEC: [Suzgec, string][] = [
  ['hepsi', 'Hepsi'],
  ['istek', 'Gitmek istediklerim'],
  ['favori', 'Favoriler'],
  ['gittim', 'Gittiklerim'],
  ['kampanya', 'Kampanyalı'],
  ['sabit', 'Sabit Yerler']
]
// Sabit kulturel yerler: turuncu pin, kayitli mekanlarla karismaz (Hepsi'de ve Sabit Yerler suzgecinde)
const SABIT_RENK = '#F28C28'
const TUMU = '*' // Şehir seç: Tümü (Mekanlarım ile ayni: Tümü + kayitli sehirler); '' = Yakınında
const EN_FAZLA_SABIT = 300
// Nokta rengi: gittim yesil, kampanya mor, gitmek istiyorum/favori kirmizi, kayitli diger gri, cevredeki yeni turuncu-kahve
function renk(m: LzMekan): string {
  if (m.gidildi) return '#16a34a'
  if (m.kampanya && Date.now() - m.kampanya.zaman < 7 * 864e5) return '#7c3aed'
  if (m.gitmekIstiyorum || m.favori) return '#d93d20'
  return '#6A5F51'
}
const sade = (x: string) => x.toLocaleLowerCase('tr').replace(/[^\p{L}\p{N}]+/gu, '')

// Pin: renkli nokta + acik/kapali rozeti (biliniyorsa)
function pinIkonu(dolgu: string, acik: boolean | undefined, secili: boolean, yeni: boolean): L.DivIcon {
  const boy = secili ? 22 : 16
  const rozet =
    acik === undefined
      ? ''
      : `<span style="position:absolute;left:${boy - 4}px;top:-8px;font:700 9px/1 Inter,sans-serif;padding:2px 4px;border-radius:5px;color:#fff;background:${acik ? '#16a34a' : '#4A4239'};white-space:nowrap">${acik ? 'Açık' : 'Kapalı'}</span>`
  return L.divIcon({
    className: '',
    iconSize: [boy, boy],
    iconAnchor: [boy / 2, boy / 2],
    html: `<span style="position:relative;display:block;width:${boy}px;height:${boy}px;border-radius:50%;background:${dolgu};border:${yeni ? '2px dashed #fff' : '2.5px solid #fff'};box-shadow:0 1px 4px rgba(0,0,0,.35)">${rozet}</span>`
  })
}

interface Satir {
  anahtar: string
  ad: string
  tur: string
  km: number
  lat: number
  lon: number
  acik?: boolean
  kayitli?: LzMekan
  yer?: YakinYer
  sabit?: SabitYer
}

export default function Harita() {
  const navigate = useNavigate()
  const mekanHam = useLiveQuery(() => lzDb.mekanlar.toArray(), [])
  const mekanlar = mekanHam ?? []
  const sabitHepsi = useSabitYerler() ?? []
  const [sehir, setSehir] = useState('')
  const [suzgec, setSuzgec] = useState<Suzgec>('hepsi')
  const ilk = sonKonum()
  const [konum, setKonum] = useState<Konum | undefined>(ilk ? { lat: ilk.lat, lon: ilk.lon } : undefined)
  const [merkez, setMerkez] = useState<Konum | undefined>(ilk ? { lat: ilk.lat, lon: ilk.lon } : undefined) // aramanin merkezi
  const [konumMesaj, setKonumMesaj] = useState('')
  const [adim, setAdim] = useState(0) // YARICAPLAR[adim]
  const [cevre, setCevre] = useState<YakinYer[]>([])
  const [guncel, setGuncel] = useState(0)
  const [yukleniyor, setYukleniyor] = useState(false)
  const [yavas, setYavas] = useState(false) // 3 sn'yi gecti
  const [uyari, setUyari] = useState('')
  const [buBolge, setBuBolge] = useState(false) // harita kaydirildi: "Bu bolgede ara"
  const [secili, setSecili] = useState('')
  const [panel, setPanel] = useState<'kucuk' | 'orta' | 'buyuk'>('orta')
  const [ekleniyor, setEkleniyor] = useState('')
  // HAFIF MOD: harita kapali acilir; "Haritayı Göster"e basilmadan karo, pin, cevre servisi calismaz (Normal'de acik acilir)
  // "Haritada göster" (?ac=1) ile gelindiyse harita acik acilir; kisayol kartlarindan gelindiyse Hafif'te kapali
  const [params] = useSearchParams()
  // Once secim: Yemek mekanları mı, Kültürel yerler mi? Secilmeden hicbir sey listelenmez.
  // Mekanlarım'daki "Haritada göster" (?ac=1) ile gelindiyse Yemek mekanları secili gelir.
  const [ne, setNe] = useState<'' | 'yemek' | 'kultur'>(() => (params.get('ac') === '1' ? 'yemek' : ''))
  const [haritaAcik, setHaritaAcik] = useState(() => params.get('ac') === '1')
  const neSec = (x: 'yemek' | 'kultur') => {
    setNe(x)
    setSecili('')
    setSuzgec(x === 'kultur' ? 'sabit' : 'hepsi')
    if (haritaModu() === 'normal') setHaritaAcik(true)
  }
  const [alanNo, setAlanNo] = useState(0) // harita her durdugunda artar: gorunen alandaki pinler yeniden secilir
  const uyariOldu = useRef(false) // "Harita servisine ulaşılamadı" yalnizca bir kez
  const kutu = useRef<HTMLDivElement>(null)
  const panelKutu = useRef<HTMLDivElement>(null)
  const ustKutu = useRef<HTMLDivElement>(null)
  const sonPinler = useRef('')
  const harita = useRef<L.Map>()
  const kume = useRef<L.LayerGroup>() // kumeleme kapali: tek tek pin
  const ust = useRef<L.LayerGroup>()
  const elleHareket = useRef(false)
  const istekNo = useRef(0)
  const yaricap = YARICAPLAR[adim]

  // Cevreyi getir (onbellek 24 saat; yenile = sifirdan). Kayitli mekanlar bu sirada ekranda kalir.
  const cevreYukle = async (k: Konum, r: number, yenile = false) => {
    const no = ++istekNo.current
    setYukleniyor(true)
    setUyari('')
    setYavas(false)
    const yavasT = setTimeout(() => no === istekNo.current && setYavas(true), 3000)
    try {
      const c = await cevreGetir(k, r, yenile)
      if (no !== istekNo.current) return
      setCevre(c.yerler)
      setGuncel(c.zaman)
    } catch {
      if (no !== istekNo.current) return
      // Uyari yalnizca bir kez; kendiliginden yeniden denenmez
      if (!uyariOldu.current) {
        uyariOldu.current = true
        setUyari('Harita servisine ulaşılamadı.')
      }
    }
    clearTimeout(yavasT)
    if (no === istekNo.current) {
      setYukleniyor(false)
      setYavas(false)
    }
  }

  // Konum: 100 m'den az hareket edildiyse ayni konum (onbellek gecerli kalir)
  useEffect(() => {
    void (async () => {
      try {
        const { konum: k, eski } = await akilliKonum(10000)
        setKonum(k)
        setMerkez((m) => m ?? k)
        if (eski) setKonumMesaj('Konum alınamadı; son bilinen konum kullanılıyor.')
        if (!ilk || mesafeKm(ilk, k) * 1000 >= 100) setMerkez(k)
      } catch {
        setKonumMesaj('Konum alınamadı; haritayı kaydırıp “Bu bölgede ara”ya dokunabilirsin.')
      }
    })()
  }, [])
  // Merkez ya da yaricap degisince cevre (arka planda). Harita kapaliyken cevre servisi hic calismaz.
  useEffect(() => {
    if (merkez && haritaAcik) void cevreYukle(merkez, Math.min(yaricap, 10000))
  }, [merkez?.lat, merkez?.lon, yaricap, haritaAcik])

  // Harita yalnizca acilinca kurulur (Hafif modda "Haritayı Göster" ile). Animasyonlar kapali, duz harita.
  useEffect(() => {
    if (!haritaAcik || !kutu.current || harita.current) return
    const baslangic: L.LatLngExpression = ilk ? [ilk.lat, ilk.lon] : [39.0, 35.0]
    const h = L.map(kutu.current, { zoomControl: false, attributionControl: true, zoomAnimation: false, fadeAnimation: false, markerZoomAnimation: false, inertia: false }).setView(
      baslangic,
      ilk ? 15 : 6
    )
    L.control.zoom({ position: 'topright' }).addTo(h)
    const altliklar: [string, L.TileLayerOptions][] = [
      ['https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }],
      ['https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png', { maxZoom: 19, subdomains: 'abc', attribution: '© OpenStreetMap France' }],
      ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: '© Esri · OpenStreetMap' }]
    ]
    let sira = 0
    let hata = 0
    let yuklendi = false
    const kur = (): L.TileLayer => {
      const [url, ayar] = altliklar[sira]
      // Ilk altlik telefondaki karo onbellegiyle (internet yokken de sokaklar gorunur)
      const t = sira === 0 ? new OnbellekliKaro(url, ayar) : L.tileLayer(url, ayar)
      t.on('tileload', () => (yuklendi = true))
      t.on('tileerror', () => {
        // Internet yokken baska altliga gecilmez (onbellekteki karolar kalsin)
        if (!navigator.onLine || yuklendi || ++hata < 4 || sira >= altliklar.length - 1) return
        sira++
        hata = 0
        h.removeLayer(t)
        kur()
      })
      return t.addTo(h)
    }
    kur()
    setTimeout(() => h.invalidateSize(), 300)
    // Ev cevresinin karolari haftada bir arka planda saklanir
    setTimeout(() => void evCevresiniSakla().catch(() => undefined), 5000)
    // Kumeleme kapali: tek tek pin (ekranda gorunenlerden en fazla 20)
    kume.current = L.layerGroup().addTo(h)
    ust.current = L.layerGroup().addTo(h)
    // Kullanici kaydirinca/yakinlasinca "Bu bolgede ara" (otomatik arama yok)
    // Yalnizca parmakla kaydirma ya da yakinlastirma sayilir (programin setView/fitBounds'u degil)
    let birak = 0
    const elle = () => {
      elleHareket.current = true
      window.clearTimeout(birak)
      birak = window.setTimeout(() => (elleHareket.current = false), 1500)
    }
    h.on('dragstart', elle)
    kutu.current.addEventListener('wheel', elle, { passive: true })
    kutu.current.addEventListener('touchmove', elle, { passive: true })
    h.on('moveend', () => {
      if (elleHareket.current) setBuBolge(true)
      setAlanNo((n) => n + 1) // kaydirildikca yeni pinler gelir
    })
    // Program fitBounds/setView yaparken bayrak dusurulur
    harita.current = h
    return () => {
      h.remove()
      harita.current = undefined
      kume.current = undefined
      ust.current = undefined
    }
  }, [haritaAcik])

  // Gorunen kayitli mekanlar (sehir ve suzgec)
  const sehirler = [...new Set(mekanlar.map((m) => m.sehir.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'))
  const s2 = (x: string) => x.toLocaleLowerCase('tr').trim()
  const gorunen = mekanlar.filter(
    (m) =>
      m.lat !== undefined &&
      m.lon !== undefined &&
      (!sehir || sehir === TUMU || s2(m.sehir) === s2(sehir) || s2(m.ilce) === s2(sehir)) &&
      (suzgec === 'hepsi' ||
        (suzgec === 'istek' && m.gitmekIstiyorum) ||
        (suzgec === 'favori' && m.favori) ||
        (suzgec === 'gittim' && m.gidildi) ||
        (suzgec === 'kampanya' && m.kampanya && Date.now() - m.kampanya.zaman < 7 * 864e5))
  )
  const yersiz = mekanlar.filter((m) => m.lat === undefined || m.lon === undefined).length

  // Liste satirlari: aramanin merkezinden yaricap icindeki kayitlilar + cevredeki yeniler (ayni ad bir kez)
  const satirlar: Satir[] = useMemo(() => {
    const m0 = merkez ?? konum
    const l: Satir[] = []
    for (const m of suzgec === 'sabit' ? [] : gorunen) {
      const km = m0 ? mesafeKm(m0, { lat: m.lat!, lon: m.lon! }) : 0
      if (m0 && !sehir && km * 1000 > yaricap) continue
      l.push({ anahtar: `k${m.id}`, ad: m.ad, tur: m.tur, km, lat: m.lat!, lon: m.lon!, kayitli: m })
    }
    // Yakininda: listede ve haritada YALNIZCA kayitli mekanlar. Cevredeki yerler eklenmez
    // (servis takilinca alakasiz yerler karismasin); yalnizca kayitlilarin acik/kapali bilgisi tamamlanir.
    if (!sehir) {
      for (const y of cevre) {
        const ayni = l.find((x) => sade(x.ad) === sade(y.ad) && mesafeKm(x, y) < 0.3)
        if (ayni && ayni.acik === undefined) ayni.acik = y.acik
      }
    }
    // Sabit yerler: Yakınında'da secili mesafe icinde, sehir secilince o sehirde (en yakin 300)
    // Yalnizca Kültürel yerler seciliyken (yemek mekanlariyla karismaz)
    if (suzgec === 'sabit') {
      const sl: Satir[] = []
      for (const y of sabitHepsi) {
        if (sehir && sehir !== TUMU) {
          if (![y.il, y.sehir, y.ilce ?? ''].some((x) => s2(x) === s2(sehir))) continue
        } else if (!m0) continue
        const km = m0 ? mesafeKm(m0, { lat: y.lat, lon: y.lon }) : 0
        if (m0 && !sehir && km * 1000 > yaricap) continue
        // Açık / Kapalı rozeti gomulu veriden (cevre servisi beklenmez)
        sl.push({ anahtar: `s${y.id}`, ad: y.ad, tur: y.tur, km, lat: y.lat, lon: y.lon, sabit: y, acik: acikMi(y) })
      }
      l.push(...sl.sort((a, b) => a.km - b.km).slice(0, EN_FAZLA_SABIT))
    }
    return l.sort((a, b) => a.km - b.km)
  }, [JSON.stringify(gorunen.map((m) => [m.id, m.gitmekIstiyorum, m.favori, m.gidildi])), cevre, merkez?.lat, merkez?.lon, konum?.lat, yaricap, sehir, suzgec, sabitHepsi.length])

  // Pinleri ciz (kayitlilar hemen; cevre gelince eklenir)
  useEffect(() => {
    const h = harita.current
    const g = kume.current
    const u = ust.current
    if (!h || !g || !u) return
    g.clearLayers()
    u.clearLayers()
    const sinir: L.LatLngExpression[] = []
    // Ekranda gorunen alandaki satirlardan merkeze en yakin en fazla 20 pin; harita kaydirildikca yenileri gelir
    const alan = h.getBounds()
    const o = h.getCenter()
    const gorunenPin = satirlar
      .filter((x) => alan.contains([x.lat, x.lon]))
      .sort((a, b) => o.distanceTo([a.lat, a.lon]) - o.distanceTo([b.lat, b.lon]))
      .slice(0, HARITA_EN_FAZLA_PIN)
    const sec0 = satirlar.find((x) => x.anahtar === secili)
    if (sec0 && !gorunenPin.includes(sec0)) gorunenPin.push(sec0)
    for (const sat of gorunenPin) {
      const dolgu = sat.kayitli ? renk(sat.kayitli) : sat.sabit ? SABIT_RENK : '#A0603F'
      const mk = L.marker([sat.lat, sat.lon], { icon: pinIkonu(dolgu, sat.acik, secili === sat.anahtar, !sat.kayitli && !sat.sabit), title: sat.ad })
      // Sabit yer pini -> Sabit Yer Detayı; kayitli mekan pini -> Mekan Sayfası; cevredeki yeni yer -> paneldeki karti
      mk.on('click', () => (sat.sabit ? navigate(`/sabit/${sat.sabit.id}`) : sat.kayitli ? navigate(`/mekan/${sat.kayitli.id}`) : sec(sat.anahtar)))
      g.addLayer(mk)
      sinir.push([sat.lat, sat.lon])
    }
    const m0 = merkez ?? konum
    if (konum) {
      L.circleMarker([konum.lat, konum.lon], { radius: 9, color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }).bindTooltip('Buradasın').addTo(u)
    }
    if (m0 && !sehir) {
      // Sehir secilince Yakininda kapanir: cember gizlenir, o sehrin tamami listelenir
      // Secili mesafe cemberi (1, 3, 10 ya da 30 km) ince kesik cizgiyle
      L.circle([m0.lat, m0.lon], { radius: yaricap, color: '#2563eb', weight: 1, opacity: 0.6, fill: false, dashArray: '4 4', interactive: false }).addTo(u)
    }
  }, [satirlar, secili, konum?.lat, sehir, yaricap, alanNo, haritaAcik])

  // Liste degisince (arama, suzgec, sehir, mesafe) listedeki tum pinler ekrana sigar; panelin altinda kalmaz
  const pinAnahtari = satirlar.map((x) => x.anahtar).join('|')
  useEffect(() => {
    const h = harita.current
    if (!h || !satirlar.length) return
    // Kullanici haritayi kendisi kaydirdiysa uyari cikinca harita oynamaz
    const yeniListe = sonPinler.current !== pinAnahtari
    sonPinler.current = pinAnahtari
    if (buBolge && !yeniListe) return
    const altBosluk = Math.min((panelKutu.current?.offsetHeight ?? 0) + 24, h.getSize().y - 120)
    // Ustteki yazi ve sari uyarinin altinda pin kalmasin
    const ustBosluk = Math.min((ustKutu.current?.offsetHeight ?? 0) + 24, h.getSize().y - altBosluk - 60)
    elleHareket.current = false
    if (satirlar.length === 1) {
      const t = satirlar[0]
      h.setView([t.lat, t.lon], Math.max(h.getZoom(), 15))
      h.panBy([0, (altBosluk - ustBosluk) / 2], { animate: false })
    } else {
      // Liste degisince harita gorunur alandaki pinleri (en yakin 20) gosterecek sekilde ayarlanir; digerleri kaydirdikca gelir
      h.fitBounds(L.latLngBounds(satirlar.slice(0, HARITA_EN_FAZLA_PIN).map((x) => [x.lat, x.lon] as L.LatLngTuple)), {
        paddingTopLeft: [36, Math.max(64, ustBosluk)],
        paddingBottomRight: [56, Math.max(30, altBosluk)],
        maxZoom: 16
      })
    }
  }, [pinAnahtari, uyari, yukleniyor && yavas, haritaAcik])

  // Merkez ilk kez belli olunca harita oraya
  useEffect(() => {
    const h = harita.current
    if (!h || !merkez || sehir || satirlar.length) return
    elleHareket.current = false
    h.setView([merkez.lat, merkez.lon], Math.max(h.getZoom(), 15))
  }, [merkez?.lat, merkez?.lon, haritaAcik])

  // Kaydirma cakismasi: panel orta / buyukken harita parmagi cekmez (kilitli); panel yalnizca tutma cubugundan buyuyup kuculur.
  // Panel kucukken harita kaydirilip yakinlastirilabilir. Yakinlastirma dugmeleri her zaman calisir.
  useEffect(() => {
    const h = harita.current
    if (!h) return
    const serbest = panel === 'kucuk'
    for (const x of [h.dragging, h.touchZoom, h.doubleClickZoom, h.scrollWheelZoom, h.boxZoom]) {
      if (serbest) x.enable()
      else x.disable()
    }
  }, [panel, haritaAcik])

  const sec = (anahtar: string) => {
    setSecili(anahtar)
    setPanel((p) => (p === 'kucuk' ? 'orta' : p))
    setTimeout(() => document.getElementById(`satir-${anahtar}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 60)
  }
  const buBolgedeAra = () => {
    const h = harita.current
    if (!h) return
    const c = h.getCenter()
    setBuBolge(false)
    setAdim(0)
    setMerkez({ lat: c.lat, lon: c.lng })
  }
  const gitmekIstiyorum = async (sat: Satir) => {
    if (!sat.yer) return
    setEkleniyor(sat.anahtar)
    const id = await yeriKaydet(sat.yer, konum)
    await lzDb.mekanlar.update(id, { gitmekIstiyorum: true })
    setEkleniyor('')
    setSecili(`k${id}`)
  }

  // Panel surukleme: tutma cubugunu yukari/asagi cek
  const surukle = useRef<{ y: number; p: typeof panel } | null>(null)
  const PANEL_H = { kucuk: '26%', orta: '46%', buyuk: '100%' } as const
  const seciliSatir = satirlar.find((x) => x.anahtar === secili)
  const liste = seciliSatir ? [seciliSatir, ...satirlar.filter((x) => x !== seciliSatir)] : satirlar
  const sonraki = YARICAPLAR[adim + 1]
  // Ust baslik ve panel ayni toplami yazar: "3 mekan · 28 sabit yer · Sakarya"
  const sabitSayi = satirlar.filter((x) => x.sabit).length
  const sayiYazi = !ne ? 'Ne arıyorsun? Önce seç' : [suzgec === 'sabit' ? '' : `${satirlar.length - sabitSayi} mekan`, sabitSayi || suzgec === 'sabit' ? `${sabitSayi} sabit yer` : '', sehir === TUMU ? 'Tümü' : sehir || `${yaricap / 1000} km içinde`]
    .filter(Boolean)
    .join(' · ')
  const adimSec = (km: number) => setAdim(Math.max(0, YARICAPLAR.indexOf(km * 1000)))

  return (
    // Sayfa ekrana sabit: belge kaymaz. Alt menu (z-20) ve + dugmesi panelin ustunde; liste sonu onlarin ustunde biter.
    <div className="fixed inset-x-0 top-0 bottom-0 max-w-xl mx-auto z-10 flex flex-col bg-[#FAF6EC] dark:bg-[#16130F]">
      <Header title="Harita" subtitle={sayiYazi} back />
      <div className="relative flex-1 min-h-0">
        {/* Harita ustte tam genislik (yalnizca acikken) */}
        {haritaAcik && <div ref={kutu} className="absolute inset-0 z-0" />}
        {/* Harita acilirken bos ekran yerine iskelet pinler */}
        {haritaAcik && mekanHam === undefined && (
          <div className="absolute inset-0 z-[400] pointer-events-none" aria-hidden="true">
            {[
              [30, 30],
              [55, 42],
              [42, 60],
              [68, 25],
              [22, 52]
            ].map(([x, y], i) => (
              <span key={i} className="lz-iskelet absolute w-4 h-4 !rounded-full" style={{ left: `${x}%`, top: `${y}%` }} />
            ))}
          </div>
        )}
        {/* Ust bilgi: yukleniyor / son guncelleme / uyari */}
        {haritaAcik && (
        <div ref={ustKutu} className="absolute top-2 left-2 right-14 z-[500] flex flex-col items-start gap-1.5 pointer-events-none">
          {yukleniyor && (
            <span className="pointer-events-auto inline-flex items-center gap-1.5 text-[12px] font-semibold rounded-full bg-white/95 dark:bg-[#231E18]/95 px-3 py-1.5 shadow">
              <span className="w-3.5 h-3.5 rounded-full border-2 border-lz-600 border-t-transparent animate-spin" /> Çevre yükleniyor…
            </span>
          )}
          {yukleniyor && yavas && (
            <div className="pointer-events-auto rounded-xl bg-amber-50 dark:bg-[#33270f] px-3 py-2 shadow max-w-full">
              <p className="text-[13px] font-semibold text-amber-900 dark:text-amber-200">Çevre yavaş geliyor.</p>
              <p className={`text-[11.5px] ${T_SOLUK}`}>Kayıtlı mekanların ekranda; harita kullanılabilir.</p>
              {merkez && (
                <button className="text-[12.5px] font-semibold text-lz-600 underline mt-0.5" onClick={() => void cevreYukle(merkez, Math.min(yaricap, 10000), true)}>
                  ↻ Tekrar dene
                </button>
              )}
            </div>
          )}
          {!yukleniyor && guncel > 0 && merkez && (
            <span className={`pointer-events-auto text-[12px] rounded-full bg-white/95 dark:bg-[#231E18]/95 px-3 py-1 shadow ${T_SOLUK}`}>
              Son güncelleme {onceYaz(guncel)} ·{' '}
              <button className="text-lz-600 font-semibold underline" onClick={() => void cevreYukle(merkez, Math.min(yaricap, 10000), true)}>
                Yenile
              </button>
            </span>
          )}
          {uyari && (
            <div className="pointer-events-auto rounded-xl bg-amber-50 dark:bg-[#33270f] px-3 py-2 shadow max-w-full">
              <p className="text-[13px] font-semibold text-amber-900 dark:text-amber-200">{uyari}</p>
              <p className={`text-[11.5px] ${T_SOLUK}`}>Kayıtlı mekanların ve gömülü sabit yerlerin görünmeye devam ediyor.</p>
              {merkez && (
                <button className="text-[12.5px] font-semibold text-lz-600 underline mt-0.5" onClick={() => void cevreYukle(merkez, Math.min(yaricap, 10000), true)}>
                  ↻ Tekrar dene
                </button>
              )}
            </div>
          )}
        </div>
        )}
        {/* Kaydirinca ortada "Bu bolgede ara" */}
        {haritaAcik && buBolge && panel !== 'buyuk' && (
          <button
            className="absolute z-[500] left-1/2 -translate-x-1/2 lz-btn-primary !min-h-[48px] !py-2 !px-4 text-[14px] shadow-lg whitespace-nowrap"
            style={{ bottom: `calc(${PANEL_H[panel]} + 4rem + env(safe-area-inset-bottom) + 12px)` }}
            onClick={buBolgedeAra}
            data-bu-bolge
          >
            <Icon name="search" className="w-4 h-4" /> Bu bölgede ara
          </button>
        )}

        {/* Liste: alttan surüklenen panel */}
        <div
          ref={panelKutu}
          className="absolute inset-x-0 bottom-0 z-[600] bg-[#FAF6EC] dark:bg-[#1A1712] rounded-t-[22px] shadow-[0_-6px_24px_rgba(0,0,0,0.18)] flex flex-col transition-[height] duration-200"
          style={{ height: !haritaAcik || panel === 'buyuk' ? '100%' : `calc(${PANEL_H[panel]} + 4rem + env(safe-area-inset-bottom))` }}
          data-panel={haritaAcik ? panel : 'tam'}
        >
          {haritaAcik && (
          <div
            className="pt-2 pb-1 flex justify-center cursor-grab touch-none select-none"
            onPointerDown={(e) => {
              surukle.current = { y: e.clientY, p: panel }
              ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
            }}
            onPointerUp={(e) => {
              const s = surukle.current
              surukle.current = null
              if (!s) return
              const dy = e.clientY - s.y
              const sira = ['kucuk', 'orta', 'buyuk'] as const
              const i = sira.indexOf(s.p)
              if (Math.abs(dy) < 8) setPanel(sira[(i + 1) % 3])
              else setPanel(sira[Math.max(0, Math.min(2, i + (dy < 0 ? 1 : -1)))])
            }}
            role="button"
            aria-label="Listeyi büyüt / küçült"
          >
            <span className="w-11 h-1.5 rounded-full bg-[#c4c4c8] dark:bg-[#554A3D]" />
          </div>
          )}
          {/* En ustte secim: Yemek mekanları / Kültürel yerler */}
          <div className={`px-4 ${haritaAcik ? 'pt-1' : 'pt-3'} pb-1`}>
            {!ne && <p className={`text-[14px] font-semibold mb-2 ${T_BASLIK}`}>Ne arıyorsun?</p>}
            <div className="grid grid-cols-2 gap-2" data-ne-sec>
              {([['yemek', '🍽 Yemek mekanları'], ['kultur', '🏛 Kültürel yerler']] as const).map(([k, ad]) => (
                <button key={k} className={`lz-chip w-full justify-center !min-h-[48px] text-[14px] ${ne === k ? 'lz-chip-on' : ''}`} onClick={() => neSec(k)} data-ne={k}>
                  {ad}
                </button>
              ))}
            </div>
          </div>
          {/* Harita kapaliyken panel yok: liste tam ekran; ustte tek dugme "Haritayı Göster" */}
          {ne && !haritaAcik && (
            <div className="px-4 pt-3 pb-1 grid grid-cols-2 gap-2">
              <button
                className="lz-btn-primary w-full !min-h-[48px] text-[14px]"
                onClick={() => {
                  setPanel('orta')
                  setHaritaAcik(true)
                }}
                data-harita-goster
              >
                Haritayı Göster
              </button>
              <button className="lz-btn-soft w-full !min-h-[48px] text-[14px]" onClick={() => navigate('/cevre-hype')} data-cevre-hype-ust>
                ★ Çevremdeki Hype
              </button>
            </div>
          )}
          {/* Suzgecler ve liste birlikte kayar: panel ortadayken de liste sonuna kadar inilir */}
          {ne && (
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain" data-panel-kaydir>
          <div className="px-4 pb-2 space-y-2">
            <div className="flex items-center gap-2">
              <span className={`flex-1 text-[13px] font-semibold ${T_BASLIK}`}>
                {sayiYazi}
              </span>
              <select className="lz-input !py-1.5 !min-h-[48px] text-[13px] w-auto max-w-[45%]" value={sehir} onChange={(e) => setSehir(e.target.value)}>
                <option value="">Yakınında</option>
                <option value={TUMU}>Tümü</option>
                {sehirler.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            {/* Mesafe cipleri: 1, 3, 10, 30 km her zaman gorunur. Yakınında seciliyken liste o mesafeyle suzulur; sehir secilince Yakınında kapanir (hicbir cip secili degil), cember gizlenir, o sehrin tamami listelenir */}
            {/* Mesafe cipleri yalnizca Yakınında / GPS modunda; sehir secilince gizlenir, liste o sehrin tamamidir */}
            {!sehir && <MesafeCipleri km={yaricap / 1000} sec={adimSec} />}
            <div className="flex flex-wrap gap-1.5">
              {ne === 'yemek' && SUZGEC.filter(([k]) => k !== 'sabit').map(([k, ad]) => (
                <button key={k} className={`lz-chip !min-h-[48px] text-[12.5px] ${suzgec === k ? 'lz-chip-on' : ''}`} onClick={() => setSuzgec(k)}>
                  {ad}
                </button>
              ))}
            </div>
            {(konumMesaj || yersiz > 0) && (
              <p className={`text-[11.5px] ${T_SOLUK}`}>
                {konumMesaj}
                {yersiz > 0 ? ` ${yersiz} mekanın haritadaki yeri bilinmiyor; mekan sayfasındaki “düzelt” ile eklenebilir.` : ''}
              </p>
            )}
          </div>
          <div className="px-4 space-y-2" style={{ paddingBottom: 'calc(4rem + 68px + 24px + env(safe-area-inset-bottom))' }}>
            {/* Sabit Yerler suzgecinde panelde de ayni ayri kategori basliklari */}
            {suzgec === 'sabit' ? (
              <KategoriBasliklari yerler={satirlar.map((x) => x.sabit!).filter(Boolean)} kart={(y) => <SabitKart key={y.id} y={y} km={satirlar.find((x) => x.sabit === y)?.km} />} />
            ) : (
              <>
            {liste.map((s) => (
              <div
                key={s.anahtar}
                id={`satir-${s.anahtar}`}
                className={`lz-card p-3 flex items-center gap-3 ${s.anahtar === secili ? 'ring-2 ring-lz-500' : ''}`}
                onClick={() => {
                  setSecili(s.anahtar)
                  harita.current?.setView([s.lat, s.lon], Math.max(harita.current.getZoom(), 16))
                }}
              >
                <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ background: s.kayitli ? renk(s.kayitli) : s.sabit ? SABIT_RENK : '#A0603F' }} />
                <div className="flex-1 min-w-0">
                  <div className={`font-semibold text-[14px] leading-snug line-clamp-2 ${T_BASLIK}`}>{s.ad}</div>
                  <div className={`text-[12px] truncate ${T_SOLUK}`}>
                    {[s.tur, s.kayitli ? 'Kayıtlı' : s.sabit ? 'Sabit yer' : 'Yeni'].filter(Boolean).join(' · ')}
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span className="text-[12px] font-semibold text-lz-600">{yurumeYaz(s.km)}</span>
                    {s.acik !== undefined && (
                      <span className={`text-[10.5px] font-bold px-1.5 rounded text-white ${s.acik ? 'bg-emerald-600' : 'bg-[#4A4239]'}`}>{s.acik ? 'Açık' : 'Kapalı'}</span>
                    )}
                  </div>
                </div>
                {s.kayitli ? (
                  <Link
                    to={`/mekan/${s.kayitli.id}`}
                    className="lz-btn-soft !min-h-[48px] !px-3 text-[13px] flex-shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    Aç ›
                  </Link>
                ) : s.sabit ? (
                  <Link to={`/sabit/${s.sabit.id}`} className="lz-btn-soft !min-h-[48px] !px-3 text-[13px] flex-shrink-0" onClick={(e) => e.stopPropagation()}>
                    Aç ›
                  </Link>
                ) : (
                  <button
                    className="lz-btn-primary !min-h-[48px] !px-3 text-[12.5px] flex-shrink-0"
                    disabled={ekleniyor === s.anahtar}
                    onClick={(e) => {
                      e.stopPropagation()
                      void gitmekIstiyorum(s)
                    }}
                  >
                    {ekleniyor === s.anahtar ? 'Ekleniyor…' : '+ Gitmek istiyorum'}
                  </button>
                )}
              </div>
            ))}
              </>
            )}
            {!liste.length && !yukleniyor && (
              <p className={`text-[13px] text-center py-4 ${T_SOLUK}`}>Bu alanda mekan yok. {sonraki ? 'Üstteki mesafe çiplerinden daha genişini seç.' : ''}</p>
            )}
            {/* Cevremdeki Hype: yakinda cok konusulan, henuz kayitli olmayan yerler (ayri ekran) */}
            {haritaAcik && (
              <button className="lz-btn-soft w-full text-[14px]" onClick={() => navigate('/cevre-hype')} data-cevre-hype>
                ★ Çevremdeki Hype
              </button>
            )}
            {!merkez && (
              <button className="lz-btn-soft w-full text-[14px]" onClick={() => navigate('/mekanlar')}>
                Mekanlarım’a dön
              </button>
            )}
          </div>
          </div>
          )}
        </div>
      </div>
    </div>
  )
}

