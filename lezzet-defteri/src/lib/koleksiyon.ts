// 1.0.309 - Güzellik, Antrenman, Film / Dizi, Kokteyl koleksiyonları ve Listeler.
// Ayni defterin sayfalari: kart, arama, favori, yedek ve paylasim diger koleksiyonlarla ayni.
import { lzDb } from '../db'
import type { LzKolTur, LzKoleksiyon, LzListe, LzListeOge } from '../types'
import { aiKoleksiyon, type KolJson, type VideoParcalari } from './ai'
import { uzaktanFotoIndir } from './image'

// gizli: ana sayfada kutusu yok, yeni kayıt almaz (eski kayıtlar ve yedek aynen kalır)
export const KOL_TURLER: { tur: LzKolTur; ad: string; tekil: string; ikon: string; gizli?: boolean }[] = [
  { tur: 'is', ad: 'İş & Alışveriş', tekil: 'İş / alışveriş yeri', ikon: 'pin' },
  { tur: 'guzellik', ad: 'Güzellik', tekil: 'Güzellik ürünü', ikon: 'sparkle' },
  { tur: 'antrenman', ad: 'Antrenman', tekil: 'Antrenman', ikon: 'leaf' },
  { tur: 'film', ad: 'Film / Dizi', tekil: 'Film / Dizi', ikon: 'star' },
  { tur: 'diger', ad: 'Diğer', tekil: 'Diğer', ikon: 'file' },
  { tur: 'kokteyl', ad: 'Kokteyl', tekil: 'Kokteyl', ikon: 'sparkle', gizli: true }
]
// 1.0.325: Diğer'deki kayıtlardan İş & Alışveriş'e uygun görünenler (taşımak kullanıcıya sorulur)
export const IS_KATEGORI = /firma|mağaza|magaza|toptan|tedarik|alışveriş|alisveris|ticaret|üretici|uretici|atölye|atolye|showroom|ihracat|ithalat|dükkan|market|satıcı|perakende|e-ticaret|fuar|b2b|işletme|iş yeri|ürün/i
export const kolAd = (t: LzKolTur) => KOL_TURLER.find((x) => x.tur === t)?.ad ?? t
export const kolTurMu = (t: string): t is LzKolTur => KOL_TURLER.some((x) => x.tur === t)

const linkTemiz = (u: string) => {
  const v = String(u ?? '').trim()
  return /^https?:\/\/\S+$/i.test(v) ? v : ''
}
const temiz = (l: unknown, n: number) => [...new Set((Array.isArray(l) ? l : []).map((x) => String(x).trim()).filter(Boolean))].slice(0, n)

// Ayni link (ve ayni ad) ikinci kez eklenmez
async function varMi(tur: LzKolTur, kaynak: string, ad: string): Promise<LzKoleksiyon | undefined> {
  const s = (x: string) => x.trim().toLocaleLowerCase('tr')
  return (await lzDb.koleksiyon.where('tur').equals(tur).toArray()).find((x) => (kaynak && x.kaynak === kaynak && s(x.ad) === s(ad)) || (!kaynak && s(x.ad) === s(ad)))
}

// Diğer: daha önce açılmış kategoriler (yapay zeka uygun olanı aynen kullanır, yoksa yenisini açar)
// 1.0.330: Diğer'in kategorileri SABİT liste; yapay zeka yalnızca bunlardan seçer (eski kayıtların kategorisi aynen kalır)
export const DIGER_KATEGORILER = ['Yemek & Market', 'Ev & Dekorasyon', 'Sağlık', 'Kişisel Gelişim', 'Finans & Para', 'Teknoloji', 'Seyahat', 'Bahçe & Bitki', 'Evcil Hayvan', 'Din & Maneviyat', 'Eğitim', 'Hayat Tüyosu', 'Diğer']
export async function kategoriler(): Promise<string[]> {
  return DIGER_KATEGORILER
}
function digerKategori(k: string): string {
  const s = (x: string) => x.toLocaleLowerCase('tr').replace(/[^a-zçğıöşü]/g, '')
  return DIGER_KATEGORILER.find((x) => s(x) === s(k)) ?? DIGER_KATEGORILER.find((x) => s(k) && s(x).startsWith(s(k).slice(0, 5))) ?? 'Diğer'
}
// Var olan etiketler (en çok kullanılan önce): yapay zeka aynı konuya aynı etiketi verir, ikiz etiket oluşmaz
export async function etiketHavuzu(): Promise<string[]> {
  const say = new Map<string, { ad: string; n: number }>()
  const ekle = (l?: string[]) => (l ?? []).forEach((e) => {
    const k = e.trim().toLocaleLowerCase('tr')
    if (k) say.set(k, { ad: say.get(k)?.ad ?? e.trim(), n: (say.get(k)?.n ?? 0) + 1 })
  })
  ;(await lzDb.koleksiyon.toArray()).forEach((x) => ekle(x.etiketler))
  ;(await lzDb.recipes.toArray()).forEach((x) => ekle(x.tags))
  return [...say.values()].sort((a, b) => b.n - a.n).slice(0, 120).map((x) => x.ad)
}

// Yapay zeka sonucunu kayda cevirir; eklenen kayitlarin kimlikleri doner (bos ise tur mekan / diger)
export async function kolSonucuKaydet(v: KolJson, kaynak: string, kapak = '', yedekKare = ''): Promise<{ tur: LzKolTur; ids: number[]; yeni: number } | undefined> {
  if (!kolTurMu(v.tur) || !v.kayitlar.length) return undefined
  const tur = v.tur
  let foto = ''
  if (/^data:image\//.test(kapak)) foto = kapak
  else if (/^https:\/\//i.test(kapak)) foto = await uzaktanFotoIndir(kapak).catch(() => '')
  // 1.0.328: kapak gelmediyse YouTube videosunun kendi kapak resmi
  if (!foto) foto = await videoKapagi(kaynak).catch(() => '')
  // 1.0.329: kapak inmezse videodan alınan kare (tariflerdeki gibi)
  if (!foto && /^data:image\//.test(yedekKare)) foto = yedekKare
  const ids: number[] = []
  let yeni = 0
  // Bir videoda birden çok film / ürün / kokteyl: her biri ayrı kayıt (en fazla 30)
  for (const k of v.kayitlar.slice(0, 30)) {
    const ad = String(k.ad ?? '').trim() || (tur === 'antrenman' ? 'Antrenman' : '')
    if (!ad) continue
    const eski = await varMi(tur, kaynak, ad)
    if (eski) {
      ids.push(eski.id!)
      continue
    }
    const kayit: LzKoleksiyon = {
      tur,
      ad,
      foto,
      kaynak,
      etiketler: temiz(k.etiketler, 8),
      createdAt: Date.now(),
      // Paylaşımda geçen yer (yol tarifi için); yoksa boş
      ...(String(k.yer_adi ?? '').trim() ? { yerAd: String(k.yer_adi).trim(), yerAdres: String(k.yer_adres ?? '').trim(), yerSehir: String(k.yer_sehir ?? '').trim(), yerArandi: true } : {}),
      ...(tur === 'guzellik'
        ? {
            marka: String(k.marka ?? '').trim(),
            neIsYarar: String(k.ne_ise_yarar ?? '').trim(),
            adimlar: temiz(k.adimlar, 12),
            ipuclari: temiz(k.ipuclari, 8),
            urunLinki: linkTemiz(k.urun_linki),
            alternatifLinki: linkTemiz(k.alternatif_linki),
            fiyat: String(k.fiyat ?? '').trim(),
            neIcin: String(k.ne_icin ?? '').trim()
          }
        : {}),
      ...(tur === 'antrenman'
        ? {
            hareketler: (Array.isArray(k.hareketler) ? k.hareketler : [])
              .map((h) => ({ ad: String(h?.ad ?? '').trim(), kas: String(h?.kas ?? '').trim(), set: String(h?.set ?? '').trim(), tekrar: String(h?.tekrar ?? '').trim(), sure: String(h?.sure ?? '').trim(), dinlenme: String(h?.dinlenme ?? '').trim() }))
              .filter((h) => h.ad)
              .slice(0, 30),
            videoLinki: linkTemiz(k.video_linki) || (/^https?:/.test(kaynak) ? kaynak : '')
          }
        : {}),
      ...(tur === 'film' ? { filmTuru: String(k.film_turu ?? '').trim(), platform: String(k.platform ?? '').trim(), yil: String(k.yil ?? '').trim(), durum: 'izlenecek' as const } : {}),
      ...(tur === 'diger' ? { kategori: digerKategori(String(k.kategori ?? '').trim()), ozet: String(k.ozet ?? '').trim() } : {}),
      ...(tur === 'is'
        ? {
            kategori: String(k.kategori ?? '').trim() || 'Firma',
            ozet: String(k.ozet ?? '').trim(),
            telefon: String(k.telefon ?? '').trim(),
            web: linkTemiz(k.web_sitesi),
            instagram: String(k.instagram ?? '').trim().replace(/^@/, '')
          }
        : {}),
      ...(tur === 'kokteyl'
        ? { malzemeler: temiz(k.malzemeler, 20), adimlar: temiz(k.adimlar, 12), bardak: String(k.bardak ?? '').trim(), alkollu: k.alkollu === true, kisi: Number(k.kisi) > 0 ? Math.round(Number(k.kisi)) : 1 }
        : {})
    }
    if (tur === 'film') {
      // Her filmin kendi afişi (videonun kapağı değil); bulunamazsa video kapağı kalır
      const afis = await filmAfisi(kayit.ad, kayit.yil ?? '').catch(() => '')
      if (afis) kayit.foto = afis
      kayit.afisDenendi = true
      kayit.afisDeneme = Date.now()
      kayit.afisSurum = AFIS_SURUM
    }
    ids.push(await lzDb.koleksiyon.add(kayit))
    yeni++
  }
  return ids.length ? { tur, ids, yeni } : undefined
}

// Paylaşımdan (tarif değil): tür bulunur; Güzellik / Antrenman / Film / Kokteyl ise kaydedilir
export async function paylasimdanKoleksiyon(girdi: string, parca?: VideoParcalari, kapak = ''): Promise<{ tur: LzKolTur; ids: number[]; yeni: number } | undefined> {
  const kaynak = girdi.match(/https?:\/\/\S+/)?.[0] ?? ''
  // Tarif yalnızca açıklamadan denendiyse video parçası yoktur: sayfanın başlığı, açıklaması ve kapağı alınır
  if (!parca && kaynak) {
    try {
      const { linktenTarif } = await import('./importer')
      const l = await linktenTarif(kaynak)
      kapak ||= l.draft.photo ?? ''
      parca = { baslik: l.draft.title, aciklama: l.hamMetin || l.draft.notes || '', altyazi: '', konusma: '', kareler: [], yazar: l.draft.author ? `@${l.draft.author}` : undefined }
    } catch {
      /* sayfa okunamazsa yalnizca link (YouTube'da video) ile denenir */
    }
  }
  const v = await aiKoleksiyon(girdi, parca, await kategoriler(), await etiketHavuzu())
  return kolSonucuKaydet(v, kaynak, kapak, parca?.kareler?.[0] ?? '')
}

// Koleksiyon ekranindaki "Link yapıştır → Kaydet": sayfanin aciklamasi ve kapagi alinir, tur o ekranin turu olur
export async function elleKoleksiyon(tur: LzKolTur, girdi: string, durum: (s: string) => void = () => undefined): Promise<{ ids: number[]; yeni: number }> {
  const metin = girdi.trim()
  if (!metin) throw new Error('Link yapıştır ya da adını yaz.')
  const kaynak = metin.match(/https?:\/\/\S+/)?.[0] ?? ''
  let parca: VideoParcalari | undefined
  let kapak = ''
  if (kaynak) {
    durum('Sayfa okunuyor…')
    try {
      const { linktenTarif } = await import('./importer')
      const l = await linktenTarif(kaynak)
      kapak = l.draft.photo ?? ''
      parca = { baslik: l.draft.title, aciklama: l.hamMetin || l.draft.notes || '', altyazi: '', konusma: '', kareler: [], yazar: l.draft.author ? `@${l.draft.author}` : undefined }
    } catch {
      /* sayfa okunamazsa yalnizca link ile denenir */
    }
  }
  durum('Araştırılıyor…')
  const v = await aiKoleksiyon(`${metin}\n(Kullanıcı bunu ${kolAd(tur)} olarak kaydediyor; tür "${tur}" olsun.)`, parca, await kategoriler(), await etiketHavuzu())
  const s = await kolSonucuKaydet({ tur, kayitlar: v.kayitlar }, kaynak, kapak)
  if (!s) throw new Error('Bu paylaşımdan kayıt çıkarılamadı. Linki ya da adı kontrol et.')
  return { ids: s.ids, yeni: s.yeni }
}

// --- Listeler ---------------------------------------------------------------

export async function listeyeEkle(listeId: number, oge: LzListeOge): Promise<boolean> {
  const l = await lzDb.listeler.get(listeId)
  if (!l) return false
  if (l.ogeler.some((o) => o.tablo === oge.tablo && o.id === oge.id)) return false
  await lzDb.listeler.update(listeId, { ogeler: [...l.ogeler, oge] })
  return true
}
export async function listeOlustur(ad: string, aciklama = ''): Promise<number> {
  const a = ad.trim()
  if (!a) throw new Error('Listeye bir ad ver.')
  return lzDb.listeler.add({ ad: a, aciklama: aciklama.trim(), ogeler: [], createdAt: Date.now() } as LzListe)
}

// Öğenin bağlantısı ve görünen bilgisi (liste ekranı ve paylaşım için)
export async function ogeBilgi(o: LzListeOge): Promise<{ ad: string; alt: string; foto: string; yol: string; link: string } | undefined> {
  if (o.tablo === 'koleksiyon') {
    const x = await lzDb.koleksiyon.get(o.id)
    if (!x) return undefined
    const alt = [kolAd(x.tur), x.marka, x.platform, x.filmTuru].filter(Boolean).join(' · ')
    return { ad: x.ad, alt, foto: x.foto, yol: `/koleksiyon/${x.tur}/${x.id}`, link: x.urunLinki || x.kaynak }
  }
  if (o.tablo === 'recipes') {
    const r = await lzDb.recipes.get(o.id)
    return r ? { ad: r.title, alt: 'Tarif', foto: r.photo, yol: `/tarif/${r.id}`, link: r.sourceUrl } : undefined
  }
  if (o.tablo === 'mekanlar') {
    const m = await lzDb.mekanlar.get(o.id)
    return m ? { ad: m.ad, alt: ['Mekan', m.ilce, m.sehir].filter(Boolean).join(' · '), foto: m.foto, yol: `/mekan/${m.id}`, link: m.sourceUrl ?? '' } : undefined
  }
  const d = await lzDb.dikkat.get(o.id)
  return d ? { ad: d.ad || 'Dikkatimi Çeken', alt: 'Dikkatimi Çeken', foto: d.foto, yol: '', link: d.kaynak } : undefined
}

// --- Film afişi -------------------------------------------------------------
// 1.0.317: Önce iTunes (film / dizi görseli), sonra Wikipedia (film / dizi sayfasının afişi). Wikipedia ve Wikimedia
// tanımlı bir User-Agent ister; yoksa görseli vermez (1.0.316'da afişlerin gelmemesinin sebebi buydu).
// Bir aday indirilemezse sıradaki denenir. Görsel bir kez indirilip telefonda saklanır. Bulunamazsa '' döner, uydurulmaz.
const UA = {
  'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36 MyLife/1.0',
  'Api-User-Agent': 'MyLife/1.0 (Android; https://github.com/gundogar2424)'
}
// Arama yöntemi değişince (sürüm artınca) afişi olmayan kayıtlar beklemeden yeniden aranır
const AFIS_SURUM = 3
export let sonAfisHatasi = ''
async function jsonGetir(url: string): Promise<unknown> {
  try {
    const { Capacitor, CapacitorHttp } = await import('@capacitor/core')
    if (Capacitor.isNativePlatform()) {
      const r = await CapacitorHttp.get({ url, headers: { Accept: 'application/json', ...UA } })
      if (r.status >= 400) throw new Error(`${new URL(url).hostname} ${r.status}`)
      return typeof r.data === 'string' ? JSON.parse(r.data) : r.data
    }
  } catch (e) {
    sonAfisHatasi = (e as Error).message
    const { Capacitor } = await import('@capacitor/core')
    if (Capacitor.isNativePlatform()) return undefined
  }
  const c = await fetch(url)
  return c.ok ? c.json() : undefined
}
const sade = (x: string) => x.toLocaleLowerCase('tr').replace(/[^0-9a-zçğıöşü]/g, '')
async function itunesAdaylari(a: string, yil: string): Promise<string[]> {
  const out: string[] = []
  for (const medya of ['movie', 'tvShow']) {
    for (const ulke of ['us', 'tr']) {
      try {
        const j = (await jsonGetir(`https://itunes.apple.com/search?term=${encodeURIComponent(a)}&media=${medya}&limit=10&country=${ulke}`)) as
          | { results?: { trackName?: string; collectionName?: string; artistName?: string; artworkUrl100?: string; releaseDate?: string }[] }
          | undefined
        const l = (j?.results ?? []).filter((x) => x.artworkUrl100)
        const adUyan = l.filter((x) => sade(x.trackName || x.collectionName || x.artistName || '') === sade(a) || sade(x.trackName || x.collectionName || x.artistName || '').startsWith(sade(a)))
        const sec = adUyan.find((x) => !yil || (x.releaseDate ?? '').startsWith(yil)) ?? adUyan[0]
        if (sec?.artworkUrl100) out.push(sec.artworkUrl100.replace(/\/\d+x\d+[a-z]*\.(jpg|png)$/i, '/600x600bb.jpg'))
      } catch {
        /* sıradaki */
      }
      if (out.length) return out
    }
  }
  return out
}
// 1.0.319: IMDb'nin öneri araması (anahtar istemez): film / dizi adı + yıl + afiş; Netflix filmleri de dahil
async function imdbAdaylari(a: string, yil: string): Promise<string[]> {
  try {
    const q = a.toLocaleLowerCase('en').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, '_').replace(/^_|_$/g, '')
    if (!q) return []
    const j = (await jsonGetir(`https://v2.sg.media-imdb.com/suggestion/${q[0]}/${encodeURIComponent(q)}.json`)) as
      | { d?: { l?: string; y?: number; q?: string; qid?: string; i?: { imageUrl?: string } }[] }
      | undefined
    const l = (j?.d ?? []).filter((x) => x.i?.imageUrl && /movie|series|feature|tv/i.test(`${x.q ?? ''} ${x.qid ?? ''}`))
    const adUyan = l.filter((x) => sade(x.l ?? '') === sade(a))
    const sec = adUyan.find((x) => !yil || String(x.y ?? '') === yil) ?? adUyan[0] ?? l.find((x) => sade(x.l ?? '').startsWith(sade(a)))
    const u = sec?.i?.imageUrl ?? ''
    // Küçük boy (telefonda saklanacak): ._V1_.jpg -> ._V1_SX500.jpg
    return u ? [u.replace(/\._V1_.*\.jpg$/i, '._V1_SX500.jpg')] : []
  } catch {
    return []
  }
}
async function wikiAdaylari(a: string, yil: string): Promise<string[]> {
  const out: string[] = []
  for (const dil of ['en', 'tr']) {
    try {
      const q = encodeURIComponent(`${a} ${yil} ${dil === 'tr' ? 'film' : 'film OR series'}`.replace(/\s+/g, ' ').trim())
      const j = (await jsonGetir(`https://${dil}.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrsearch=${q}&gsrlimit=8&prop=pageimages|description&piprop=thumbnail&pithumbsize=500&pilicense=any`)) as
        | { query?: { pages?: Record<string, { title: string; index: number; description?: string; thumbnail?: { source: string } }> } }
        | undefined
      const sayfalar = Object.values(j?.query?.pages ?? {}).sort((x, y) => x.index - y.index)
      // 1.0.318: yalnızca film / dizi sayfaları (açıklaması ya da başlığı film / dizi diyen); afişler Wikipedia'da
      // "serbest olmayan" görsel sayıldığı için pilicense=any gerekir (yoksa ilgisiz bir fotoğraf gelirdi)
      const filmMi = (p: { title: string; description?: string }) => /film|movie|series|miniseries|television|sitcom|dizi|sinema/i.test(`${p.title} ${p.description ?? ''}`)
      const yilUyar = (p: { title: string; description?: string }) => !yil || `${p.title} ${p.description ?? ''}`.includes(yil)
      const adUyar = (p: { title: string }) => sade(p.title.replace(/\s*\(.*\)\s*$/, '')) === sade(a)
      const uygun =
        sayfalar.find((p) => p.thumbnail && filmMi(p) && adUyar(p) && yilUyar(p)) ??
        sayfalar.find((p) => p.thumbnail && filmMi(p) && adUyar(p)) ??
        sayfalar.find((p) => p.thumbnail && filmMi(p) && sade(p.title).startsWith(sade(a)))
      if (uygun?.thumbnail?.source) out.push(uygun.thumbnail.source)
    } catch {
      /* sıradaki */
    }
    if (out.length) return out
  }
  return out
}
export async function filmAfisi(ad: string, yil = ''): Promise<string> {
  const a = ad.trim()
  if (!a) return ''
  sonAfisHatasi = ''
  for (const bul of [imdbAdaylari, itunesAdaylari, wikiAdaylari]) {
    for (const adres of await bul(a, yil)) {
      if (!/^https:\/\//i.test(adres)) continue
      try {
        return await uzaktanFotoIndir(adres, UA)
      } catch (e) {
        sonAfisHatasi = (e as Error).message
      }
    }
  }
  return ''
}

// Afişi olmayan film kayıtları: liste açılınca arka planda en fazla 10 tanesine afiş aranır.
// Bulunamayan 6 saatte bir yeniden denenir (önceki sürümde denenip bulunamayanlar da tekrar denenir).
export async function afisleriTamamla(): Promise<void> {
  const simdi = Date.now()
  const eksik = (await lzDb.koleksiyon.where('tur').equals('film').toArray()).filter((x) => !x.foto && ((x.afisSurum ?? 0) < AFIS_SURUM || (x.afisDeneme ?? 0) < simdi - 6 * 3600e3)).slice(0, 10)
  for (const x of eksik) {
    const foto = await filmAfisi(x.ad, x.yil ?? '').catch(() => '')
    await lzDb.koleksiyon.update(x.id!, { afisDenendi: true, afisDeneme: simdi, afisSurum: AFIS_SURUM, ...(foto ? { foto } : {}) })
  }
}

// 1.0.326 - Google Haritalar linki (maps.app.goo.gl, goo.gl/maps, google.com/maps…) yer kutusuna yapıştırılınca
// mekanlardaki gibi çözülür: ad, adres, şehir, konum. Çözülemese bile link saklanır; Yol tarifi / Haritada aç linkle çalışır.
export function haritaLinki(s: string): string {
  return s.match(/https?:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|(?:www\.)?google\.[a-z.]+\/maps|maps\.google\.[a-z.]+)\S*/i)?.[0] ?? ''
}
function adrestenSehir(adres: string): string {
  // "… 34000 Ümraniye/İstanbul, Türkiye" -> İstanbul
  const t = adres.replace(/,?\s*(Türkiye|Turkey)\s*$/i, '')
  const m = t.match(/\/\s*([^,/]+?)\s*$/)
  if (m) return m[1].trim()
  return (t.split(',').pop() ?? '').replace(/\d{5}/, '').trim()
}
export async function yeriHaritaLinkinden(id: number, link: string, eskiAd = ''): Promise<{ cozuldu: boolean; hata?: string }> {
  try {
    const { haritaLinkindenYer } = await import('./burada')
    const y = await haritaLinkindenYer(link)
    if (!y) throw new Error('Yer okunamadı')
    await lzDb.koleksiyon.update(id, {
      yerAd: y.ad || eskiAd,
      yerAdres: y.adres,
      yerSehir: adrestenSehir(y.adres),
      yerLink: link,
      ...(y.lat || y.lon ? { yerLat: y.lat, yerLon: y.lon } : {}),
      yerArandi: true
    })
    return { cozuldu: true }
  } catch (e) {
    await lzDb.koleksiyon.update(id, { yerAd: eskiAd || 'Haritadaki yer', yerLink: link, yerArandi: true })
    return { cozuldu: false, hata: (e as Error)?.message }
  }
}

// 1.0.327 - Listeler kaldırıldı: her listenin adı, içindeki kayıtlara ETİKET olarak eklenir (hiçbir şey kaybolmaz).
// Her açılışta çalışır, zaten varsa eklemez; liste tablosu ve yedekteki listeler silinmez.
export async function listeleriEtiketeCevir(): Promise<void> {
  const k = (x: string) => x.trim().toLocaleLowerCase('tr')
  const ekle = (l: string[] | undefined, ad: string) => (l ?? []).some((e) => k(e) === k(ad)) ? null : [...(l ?? []), ad.trim()]
  for (const liste of await lzDb.listeler.toArray()) {
    if (!liste.ad?.trim()) continue
    for (const o of liste.ogeler ?? []) {
      if (o.tablo === 'koleksiyon') {
        const x = await lzDb.koleksiyon.get(o.id)
        const y = x && ekle(x.etiketler, liste.ad)
        if (y) await lzDb.koleksiyon.update(o.id, { etiketler: y })
      } else if (o.tablo === 'recipes') {
        const x = await lzDb.recipes.get(o.id)
        const y = x && ekle(x.tags, liste.ad)
        if (y) await lzDb.recipes.update(o.id, { tags: y })
      } else if (o.tablo === 'mekanlar') {
        const x = await lzDb.mekanlar.get(o.id)
        const y = x && ekle(x.etiketler, liste.ad)
        if (y) await lzDb.mekanlar.update(o.id, { etiketler: y })
      } else if (o.tablo === 'dikkat') {
        const x = await lzDb.dikkat.get(o.id)
        const y = x && ekle(x.etiketler, liste.ad)
        if (y) await lzDb.dikkat.update(o.id, { etiketler: y })
      }
    }
  }
}

// 1.0.328 - VİDEO KAPAĞI: resmi olmayan kayıtlara paylaşılan videonun kapak resmi bulunur (antrenman, güzellik, diğer…).
// YouTube: videonun kendi kapağı; Instagram / TikTok / site: sayfanın paylaşım resmi. Aynı videodan çıkan kayıtlar aynı kapağı alır.
const KAPAK_SURUM = 2 // 1.0.329: Instagram için ek yollar; önceden bulunamayanlar bir kez daha denenir
export let sonKapakHatasi = ''
const UA_TEL = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36'
function youtubeKimligi(u: string): string {
  return u.match(/(?:youtube\.com\/(?:shorts\/|watch\?v=|embed\/|live\/)|youtu\.be\/)([\w-]{11})/)?.[1] ?? ''
}
export async function videoKapagi(link: string): Promise<string> {
  if (!/^https?:\/\//i.test(link)) return ''
  const yt = youtubeKimligi(link)
  if (yt) {
    for (const boy of ['maxresdefault', 'hqdefault']) {
      const f = await uzaktanFotoIndir(`https://i.ytimg.com/vi/${yt}/${boy}.jpg`).catch(() => '')
      if (f) return f
    }
    return ''
  }
  const hatalar: string[] = []
  // Instagram: paylaşımın kendi resim adresi (giriş istemezse doğrudan resme yönlenir)
  const ig = link.match(/instagram\.com\/(?:[\w.]+\/)?(?:p|reel|reels|tv)\/([\w-]+)/)?.[1]
  if (ig) {
    const f = await uzaktanFotoIndir(`https://www.instagram.com/p/${ig}/media/?size=l`, { 'User-Agent': UA_TEL }).catch((e: Error) => (hatalar.push(`instagram ${e.message}`), ''))
    if (f && /^data:image\//.test(f)) return f
  }
  try {
    const { linktenTarif } = await import('./importer')
    const p = (await linktenTarif(link)).draft.photo ?? ''
    if (/^data:image\//.test(p)) return p
    if (/^https:\/\//i.test(p)) {
      const resim = (x: string) => (/^data:image\//.test(x) ? x : '')
      const f = resim(await uzaktanFotoIndir(p).catch(() => '')) || resim(await uzaktanFotoIndir(p, { 'User-Agent': UA_TEL, Referer: 'https://www.instagram.com/' }).catch((e: Error) => (hatalar.push(`resim ${e.message}`), '')))
      if (f) return f
      hatalar.push('resim indirilemedi')
    } else hatalar.push('sayfada resim yok')
  } catch (e) {
    hatalar.push(`sayfa ${(e as Error).message}`)
  }
  sonKapakHatasi = hatalar.join(' · ').slice(0, 120)
  return ''
}
export async function kapaklariTamamla(): Promise<void> {
  const hepsi = await lzDb.koleksiyon.toArray()
  const eksik = hepsi.filter((x) => !x.foto && (x.kapakSurum ?? 0) < KAPAK_SURUM && (x.tur !== 'film' || x.afisDenendi) && /^https?:/.test(x.kaynak || x.videoLinki || '')).slice(0, 8)
  for (const x of eksik) {
    const link = x.kaynak || x.videoLinki || ''
    const kardes = hepsi.find((y) => y.foto && y.kaynak && y.kaynak === x.kaynak)
    const foto = kardes?.foto || (await videoKapagi(link).catch(() => ''))
    await lzDb.koleksiyon.update(x.id!, { kapakSurum: KAPAK_SURUM, ...(foto ? { foto } : {}) })
    if (foto) hepsi.filter((y) => !y.foto && y.kaynak === x.kaynak).forEach((y) => (y.foto = foto))
  }
}
