// VIDEODAN TARIF.
//
// Cogu Instagram/TikTok tarifinde malzemeler aciklamada yazmaz: ya videoda
// SOYLENIR ya da ekranda YAZI olarak gecer. Bu modul videonun kendisinden
// bilgi toplar:
//  - YouTube: altyazi (otomatik altyazi dahil) + tam aciklama
//  - Instagram / TikTok / Facebook: video dosyasi telefona indirilir,
//      * belirli anlardan kareler alinir (ekrandaki yazilar yapay zekaya gider)
//      * ses, telefonun ICINDE calisan Whisper modeliyle yaziya cevrilir
//        (model ilk kullanimda bir kez indirilir, sonra internetsiz calisir)
// Toplanan her sey Claude'a verilir; o da duzenli tarife cevirir.
import type { LzPlatform } from '../types'

export type SesModeli = 'kapali' | 'base' | 'small'
const KEY_SES = 'lz-ses-model'
// Indirilen model her zaman ~80 MB'lik 'base' (eski 'small' ~250 MB'ti; artik indirilmez)
const MODEL_DOSYASI = 'base'

export const SES_MODELLERI: { id: SesModeli; ad: string; aciklama: string }[] = [
  { id: 'base', ad: 'Hızlı', aciklama: 'Bir kez ~80 MB indirilir; çoğu tarif videosu için yeterli.' },
  { id: 'small', ad: 'Daha doğru', aciklama: '80 MB sınırı içinde, daha uzun ses parçası kullanılır, indirme boyutu 80 MB’ı geçmez.' },
  { id: 'kapali', ad: 'Kapalı', aciklama: 'Videodaki konuşma dinlenmez; yalnızca açıklama ve ekrandaki yazılar okunur.' }
]

export function sesModeli(): SesModeli {
  try {
    const v = localStorage.getItem(KEY_SES)
    if (v === 'kapali' || v === 'base' || v === 'small') return v
  } catch {
    /* yok say */
  }
  return 'base'
}
export function sesModeliKaydet(v: SesModeli): void {
  try {
    localStorage.setItem(KEY_SES, v)
  } catch {
    /* yok say */
  }
}

// --- Sayfadan video adresi -------------------------------------------------

function jsonKacisCoz(s: string): string {
  try {
    return JSON.parse(`"${s}"`)
  } catch {
    return s.replace(/\\u0026/g, '&').replace(/\\\//g, '/')
  }
}

function htmlAmp(s: string): string {
  return s.replace(/&amp;/g, '&')
}

// Paylasim sayfasinin HTML'inde gecen dogrudan video dosyasi adresini bulur.
export function videoAdresiBul(html: string, platform: LzPlatform): string {
  if (!html) return ''
  const adaylar: string[] = []
  const meta = html.match(/<meta[^>]+property=["']og:video(?::secure_url|:url)?["'][^>]*content=["']([^"']+)["']/i)
  if (meta) adaylar.push(htmlAmp(meta[1]))
  const desenler =
    platform === 'tiktok'
      ? [/"playAddr":"([^"]+)"/, /"downloadAddr":"([^"]+)"/, /"play_addr":\{[^}]*"url_list":\["([^"]+)"/]
      : [/"video_url":"([^"]+)"/, /"playable_url_quality_hd":"([^"]+)"/, /"playable_url":"([^"]+)"/, /"contentUrl":"([^"]+\.mp4[^"]*)"/, /"video_versions":\[\{[^}]*"url":"([^"]+)"/]
  for (const d of desenler) {
    const m = html.match(d)
    if (m) adaylar.push(jsonKacisCoz(m[1]))
  }
  // Instagram gomme sayfasi veriyi bir JSON dizesinin ICINDE, iki kez kacisli
  // tutar: \"video_url\":\"https:\\/\\/...\". Once bir kat kacis cozulur.
  if (!adaylar.some((a) => /^https:\/\//.test(a)) && /\\"video_url\\"/.test(html)) {
    const m = html.match(/\\"video_url\\":\\"(.*?)\\"/)
    if (m) adaylar.push(jsonKacisCoz(jsonKacisCoz(m[1])))
  }
  return adaylar.find((a) => /^https:\/\//.test(a)) ?? ''
}

// --- Instagram herkese acik veri servisi ----------------------------------------
// Sayfa ve gomme sayfasi video adresini vermezse Instagram'in web sitesinin
// kendi kullandigi GraphQL sorgusu denenir (girissiz, herkese acik gonderiler).
export async function instagramVeri(kod: string): Promise<{ videoUrl: string; aciklama: string; kapak: string; galeri: string[]; yazar: string; yazarFoto: string }> {
  const bos = { videoUrl: '', aciklama: '', kapak: '', galeri: [] as string[], yazar: '', yazarFoto: '' }
  const { Capacitor, CapacitorHttp } = await import('@capacitor/core')
  if (!Capacitor.isNativePlatform()) return bos
  const lsd = 'AVqbxe3J_YA'
  const form = new URLSearchParams({
    av: '0',
    lsd,
    doc_id: '8845758582119845',
    variables: JSON.stringify({ shortcode: kod, fetch_tagged_user_count: null, hoisted_comment_id: null, hoisted_reply_id: null })
  }).toString()
  try {
    const r = await CapacitorHttp.post({
      url: 'https://www.instagram.com/graphql/query',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36',
        'X-IG-App-ID': '936619743392459',
        'X-FB-LSD': lsd,
        'X-ASBD-ID': '129477',
        'Sec-Fetch-Site': 'same-origin',
        Referer: `https://www.instagram.com/reel/${kod}/`
      },
      data: form
    })
    const j = (typeof r.data === 'string' ? JSON.parse(r.data) : r.data) as {
      data?: {
        xdt_shortcode_media?: {
          video_url?: string
          display_url?: string
          edge_media_to_caption?: { edges?: { node?: { text?: string } }[] }
          edge_sidecar_to_children?: { edges?: { node?: { display_url?: string; is_video?: boolean } }[] } // kaydirmali gonderi
          owner?: { username?: string; profile_pic_url?: string } // paylasan hesap
        }
      }
    }
    const m = j?.data?.xdt_shortcode_media
    if (!m) return bos
    return {
      videoUrl: m.video_url ?? '',
      aciklama: m.edge_media_to_caption?.edges?.[0]?.node?.text ?? '',
      kapak: m.display_url ?? '',
      galeri: (m.edge_sidecar_to_children?.edges ?? []).map((e) => e.node?.display_url ?? '').filter(Boolean),
      yazar: m.owner?.username ? `@${m.owner.username}` : '',
      yazarFoto: m.owner?.profile_pic_url ?? ''
    }
  } catch {
    return bos
  }
}

// Instagram profil fotografi (girissiz web_profile_info; yalnizca telefonda calisir)
export async function instagramProfilFoto(kullanici: string): Promise<string> {
  const { Capacitor, CapacitorHttp } = await import('@capacitor/core')
  if (!Capacitor.isNativePlatform()) return ''
  try {
    const r = await CapacitorHttp.get({
      url: `https://i.instagram.com/api/v1/users/web_profile_info/?username=${encodeURIComponent(kullanici)}`,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36',
        'X-IG-App-ID': '936619743392459'
      }
    })
    const j = (typeof r.data === 'string' ? JSON.parse(r.data) : r.data) as { data?: { user?: { profile_pic_url_hd?: string; profile_pic_url?: string } } }
    return j?.data?.user?.profile_pic_url_hd || j?.data?.user?.profile_pic_url || ''
  } catch {
    return ''
  }
}

// Instagram hesap sayfasi (profil): biyografi ve isletme iletisim bilgileri (adres, telefon, mail, site).
// Girissiz web_profile_info; yalnizca telefonda calisir. Hesapta yazmayan bilgi bos doner (uydurulmaz).
export interface IgProfil {
  kullanici: string
  ad: string
  bio: string
  kategori: string
  adres: string
  sehir: string
  lat?: number
  lon?: number
  telefon: string
  mail: string
  web: string
  site?: string // web sitesinden alinan iletisim satirlari (baglam)
  videoAciklama?: string // paylasilan videonun aciklamasi (tur sinyali)
  platform?: 'instagram' | 'diger'
}
export async function instagramProfilBilgi(kullanici: string): Promise<IgProfil | undefined> {
  const { Capacitor, CapacitorHttp } = await import('@capacitor/core')
  if (!Capacitor.isNativePlatform() || !kullanici.trim()) return undefined
  try {
    const r = await CapacitorHttp.get({
      url: `https://i.instagram.com/api/v1/users/web_profile_info/?username=${encodeURIComponent(kullanici.trim())}`,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36',
        'X-IG-App-ID': '936619743392459'
      }
    })
    const j = (typeof r.data === 'string' ? JSON.parse(r.data) : r.data) as { data?: { user?: Record<string, unknown> } }
    const u = j?.data?.user
    if (!u) return undefined
    const yazi = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
    let adr: Record<string, unknown> = {}
    try {
      adr = JSON.parse(yazi(u.business_address_json) || '{}') as Record<string, unknown>
    } catch {
      adr = {}
    }
    const sokak = yazi(adr.street_address)
    const sehir = yazi(adr.city_name)
    const lat = Number(adr.latitude)
    const lon = Number(adr.longitude)
    const tel = yazi(u.business_phone_number) || (yazi(u.public_phone_number) ? `+${yazi(u.public_phone_country_code)}${yazi(u.public_phone_number)}` : '')
    const bio = yazi(u.biography)
    // Biyografide yazan telefon / WhatsApp (ör. "WhatsApp: 0537 479 67 36") ve "Adres: ..." satiri
    const bioTel = bio.match(/(?:\+?90[\s.-]?)?\(?0?[2-5]\d{2}\)?[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}/)?.[0]?.trim() ?? ''
    const bioAdres = bio.match(/adres\s*[:：-]\s*([^\n]{3,120})/i)?.[1]?.trim() ?? ''
    return {
      kullanici: kullanici.trim(),
      ad: yazi(u.full_name),
      bio,
      kategori: yazi(u.business_category_name) || yazi(u.category_name),
      adres: [sokak, yazi(adr.zip_code), sehir].filter(Boolean).join(', ') || bioAdres,
      sehir: sehir.split(',').map((x) => x.trim()).filter(Boolean).pop() ?? (bioAdres.split('/').pop()?.trim() || ''),
      ...(lat && lon ? { lat, lon } : {}),
      telefon: tel || bioTel,
      mail: yazi(u.business_email) || yazi(u.public_email),
      web: yazi(u.external_url)
    }
  } catch {
    return undefined
  }
}

// Firmanin web sitesi: ana sayfa ve (varsa) iletisim sayfasindan telefon, mail ve adres satirlari.
// Yalnizca telefonda (tarayici CORS'a takilir); sitede yazmayan bilgi bos doner (uydurulmaz).
export interface SiteBilgi {
  telefonlar: string[]
  mailler: string[]
  adresSatirlari: string[]
  metin: string // yapay zekaya baglam (kisa)
}
export async function siteIletisim(adres: string): Promise<SiteBilgi | undefined> {
  const { Capacitor, CapacitorHttp } = await import('@capacitor/core')
  if (!Capacitor.isNativePlatform()) return undefined
  let kok: URL
  try {
    kok = new URL(/^https?:\/\//i.test(adres.trim()) ? adres.trim() : `https://${adres.trim()}`)
  } catch {
    return undefined
  }
  if (/instagram\.com|tiktok\.com|youtube\.com|facebook\.com|linktr\.ee|wa\.me/i.test(kok.hostname) && !/linktr\.ee/i.test(kok.hostname)) return undefined
  const getir = async (u: string) => {
    try {
      const r = await CapacitorHttp.get({ url: u, headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36' }, connectTimeout: 8000, readTimeout: 8000 })
      return typeof r.data === 'string' ? r.data.slice(0, 600000) : ''
    } catch {
      return ''
    }
  }
  const sayfalar: string[] = []
  const ana = await getir(kok.href)
  if (!ana) return undefined
  sayfalar.push(ana)
  // Iletisim sayfasi: ana sayfadaki "iletisim / contact" linki
  // Iletisim ve Hakkimizda sayfalari: ana sayfadaki linklerden
  const linkler = [...ana.matchAll(/href=["']([^"'#]+)["'][^>]*>([^<]{0,40})/gi)]
  for (const desen of [/ileti[sş]im|contact|bize ula[sş]/i, /hakk[ıi]m[ıi]zda|about|kurumsal/i]) {
    const il = linkler.find((m) => desen.test(m[1] + ' ' + m[2]))?.[1]
    if (!il) continue
    try {
      const h = await getir(new URL(il, kok).href)
      if (h) sayfalar.push(h)
    } catch {
      /* sayfa yoksa ana sayfa yeter */
    }
  }
  const html = sayfalar.join('\n')
  const coz = (x: string) => x.replace(/&amp;/g, '&').replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ')
  const telefonlar = [...new Set([...html.matchAll(/href=["']tel:([^"']+)["']/gi)].map((m) => decodeURIComponent(m[1]).replace(/\s+/g, ' ').trim()))].slice(0, 3)
  const wa = [...html.matchAll(/wa\.me\/(\d{10,15})/gi)].map((m) => `+${m[1]}`)
  const mailler = [...new Set([...html.matchAll(/mailto:([^"'?\s>]+)/gi)].map((m) => decodeURIComponent(m[1]).trim().toLowerCase()))].slice(0, 3)
  const duz = coz(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, '\n')).split('\n').map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean)
  // JSON-LD adresi (schema.org PostalAddress)
  const ld = [...html.matchAll(/"streetAddress"\s*:\s*"([^"]+)"[\s\S]{0,300}?"addressLocality"\s*:\s*"([^"]+)"/gi)].map((m) => `${coz(m[1])}, ${coz(m[2])}`)
  const adresSatirlari = [...new Set([...ld, ...duz.filter((x) => x.length < 200 && /(mah\.|mahallesi|cad\.|caddesi|sok\.|sokak|bulvar|no\s*:|osb|sanayi sitesi|\d{5}\s*\/?\s*[A-ZÇĞİÖŞÜ][a-zçğıöşü]+)/i.test(x))])].slice(0, 4)
  const metin = [...duz.filter((x) => /adres|telefon|tel|e-?posta|mail|ileti[sş]im|whatsapp/i.test(x)).slice(0, 12), ...adresSatirlari].join(' | ').slice(0, 1500)
  return { telefonlar: telefonlar.length ? telefonlar : [...new Set(wa)].slice(0, 2), mailler, adresSatirlari, metin }
}

// TikTok / YouTube: videoyu paylasan hesabin sayfasi (oEmbed'deki hesap linkinden).
// TikTok: biyografi ve biyografideki link. YouTube: kanalin Hakkinda bolumundeki aciklama ve linkler.
// Yalnizca telefonda; okunamazsa bos (uydurulmaz). Bilgi IgProfil bicimine cevrilir.
export async function digerHesapProfili(videoLinki: string): Promise<IgProfil | undefined> {
  const { Capacitor, CapacitorHttp } = await import('@capacitor/core')
  if (!Capacitor.isNativePlatform()) return undefined
  const UA = { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36', 'Accept-Language': 'tr-TR,tr;q=0.9' }
  const tiktok = /tiktok\.com/i.test(videoLinki)
  const youtube = /youtube\.com|youtu\.be/i.test(videoLinki)
  if (!tiktok && !youtube) return undefined
  const yazi = async (u: string) => {
    try {
      const r = await CapacitorHttp.get({ url: u, headers: UA, connectTimeout: 8000, readTimeout: 8000 })
      return typeof r.data === 'string' ? r.data : JSON.stringify(r.data ?? '')
    } catch {
      return ''
    }
  }
  try {
    const oe = tiktok ? `https://www.tiktok.com/oembed?url=${encodeURIComponent(videoLinki)}` : `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(videoLinki)}`
    const j = JSON.parse((await yazi(oe)) || '{}') as { author_url?: string; author_name?: string }
    const hesap = String(j.author_url ?? '').trim()
    if (!hesap) return undefined
    const kullanici = hesap.replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').pop()!.replace(/^@/, '')
    const coz = (x: string) => { try { return JSON.parse(`"${x}"`) as string } catch { return x } }
    let bio = ''
    let web = ''
    if (tiktok) {
      const h = await yazi(hesap)
      bio = coz(h.match(/"signature":"((?:[^"\\]|\\.)*)"/)?.[1] ?? '')
      web = coz(h.match(/"bioLink":\{"link":"((?:[^"\\]|\\.)*)"/)?.[1] ?? '')
    } else {
      const h = await yazi(`${hesap.replace(/\/+$/, '')}/about`)
      bio = coz(h.match(/"description":\{"simpleText":"((?:[^"\\]|\\.)*)"/)?.[1] ?? h.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? '')
      const linkler = [...h.matchAll(/"link":\{"content":"([^"]+)"/g)].map((m) => coz(m[1])).filter((x) => !/youtube\.com|youtu\.be/i.test(x))
      web = linkler.find((x) => !/instagram|tiktok|facebook|twitter|x\.com/i.test(x)) ?? ''
    }
    if (web && !/^https?:\/\//i.test(web)) web = `https://${web}`
    const tel = bio.match(/(?:\+?90[\s.-]?)?\(?0?[2-5]\d{2}\)?[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}/)?.[0]?.trim() ?? ''
    const mail = bio.match(/[\w.+-]+@[\w-]+\.[\w.]+/)?.[0] ?? ''
    const adres = bio.match(/adres\s*[:：-]\s*([^\n]{3,120})/i)?.[1]?.trim() ?? ''
    return { kullanici, ad: String(j.author_name ?? '').trim(), bio, kategori: '', adres, sehir: adres.split('/').pop()?.trim() ?? '', telefon: tel, mail, web, platform: 'diger' }
  } catch {
    return undefined
  }
}

// YouTube kanal fotografi: kanal aramasindaki ilk kanalin resmi (yalnizca telefonda; tarayici CORS'a takilir)
export async function youtubeKanalFoto(ad: string): Promise<string> {
  try {
    const { metinIndir } = await import('./importer')
    const html = await metinIndir(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(ad)}&sp=EgIQAg%253D%253D`,
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36'
    )
    const i = html.indexOf('"channelRenderer"')
    const m = (i >= 0 ? html.slice(i, i + 4000) : '').match(/"(?:https:)?(\/\/yt3\.(?:ggpht|googleusercontent)\.com\/[^"]+)"/)
    return m ? `https:${m[1].replace(/=s\d+[^"]*$/, '=s240-c-k-c0x00ffffff-no-rj')}` : ''
  } catch {
    return ''
  }
}

// --- YouTube ----------------------------------------------------------------

export interface YoutubeBilgi {
  aciklama: string
  altyazi: string
}

// Izleme sayfasindaki ytInitialPlayerResponse'tan tam aciklamayi ve altyazi
// adresini alir; altyaziyi (varsa Turkce, yoksa ilk dil) indirir.
export async function youtubeBilgi(html: string, indir: (url: string) => Promise<string>): Promise<YoutubeBilgi> {
  const sonuc: YoutubeBilgi = { aciklama: '', altyazi: '' }
  const acik = html.match(/"shortDescription":"((?:[^"\\]|\\.)*)"/)
  if (acik) sonuc.aciklama = jsonKacisCoz(acik[1])

  const izler = html.match(/"captionTracks":(\[.*?\])(?:,"audioTracks"|,"translationLanguages"|\})/)
  if (!izler) return sonuc
  let liste: { baseUrl: string; languageCode: string; kind?: string }[] = []
  try {
    liste = JSON.parse(izler[1])
  } catch {
    return sonuc
  }
  const iz = liste.find((t) => t.languageCode === 'tr' && t.kind !== 'asr') ?? liste.find((t) => t.languageCode === 'tr') ?? liste[0]
  if (!iz?.baseUrl) return sonuc
  try {
    const ham = await indir(jsonKacisCoz(iz.baseUrl) + '&fmt=json3')
    const j = JSON.parse(ham) as { events?: { segs?: { utf8?: string }[] }[] }
    sonuc.altyazi = (j.events ?? [])
      .map((e) => (e.segs ?? []).map((s) => s.utf8 ?? '').join(''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
  } catch {
    /* altyazi alinamadi — aciklama yine de kullanilir */
  }
  return sonuc
}

// --- Video indirme ------------------------------------------------------------

const EN_BUYUK_MB = 80

// Indirme toplamda bu kadar surerse vazgecilir; tarif gonderinin aciklamasindan cikarilir
const INDIRME_SN = 75
export async function videoIndir(url: string, sayfa: string): Promise<Blob> {
  let zaman = 0
  const sinir = new Promise<never>((_, rej) => {
    zaman = window.setTimeout(() => rej(new Error(`Video ${INDIRME_SN} sn içinde inmedi (Instagram yavaş ya da izin vermedi)`)), INDIRME_SN * 1000)
  })
  try {
    return await Promise.race([videoIndirAsil(url, sayfa), sinir])
  } finally {
    window.clearTimeout(zaman)
  }
}
// Indirmeden once boyuta bakilir (Content-Length): 80 MB'i gecen video hic indirilmez
const SINIR_BAYT = EN_BUYUK_MB * 1024 * 1024
const BUYUK_HATA = `Video ${EN_BUYUK_MB} MB’tan büyük; indirilmedi.`
async function boyutUygunMu(url: string, sayfa: string): Promise<boolean> {
  try {
    const { Capacitor, CapacitorHttp } = await import('@capacitor/core')
    let uzunluk = 0
    if (Capacitor.isNativePlatform()) {
      const r = await CapacitorHttp.request({ method: 'HEAD', url, connectTimeout: 10000, readTimeout: 10000, headers: { Referer: sayfa } })
      const h = Object.fromEntries(Object.entries(r.headers ?? {}).map(([k, v]) => [k.toLowerCase(), String(v)]))
      uzunluk = Number(h['content-length'] || 0)
    } else {
      const r = await fetch(url, { method: 'HEAD', referrer: sayfa, signal: AbortSignal.timeout(10000) })
      uzunluk = Number(r.headers.get('content-length') || 0)
    }
    return !(uzunluk > SINIR_BAYT)
  } catch {
    return true // boyut ogrenilemezse indirilir, sonra yine 80 MB'a bakilir
  }
}
export function boyutKontrol(bayt: number): void {
  if (bayt > SINIR_BAYT) throw new Error(BUYUK_HATA)
}
async function videoIndirAsil(url: string, sayfa: string): Promise<Blob> {
  const { Capacitor, CapacitorHttp } = await import('@capacitor/core')
  if (!(await boyutUygunMu(url, sayfa))) throw new Error(BUYUK_HATA)
  if (Capacitor.isNativePlatform()) {
    const r = await CapacitorHttp.get({
      url,
      responseType: 'blob',
      // Takilan indirme sirayi kilitlemesin
      connectTimeout: 20000,
      readTimeout: 90000,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36',
        Referer: sayfa,
        Accept: '*/*'
      }
    })
    if (r.status >= 400 || typeof r.data !== 'string' || !r.data) throw new Error('Video indirilemedi.')
    if (r.data.length > EN_BUYUK_MB * 1.37 * 1024 * 1024) throw new Error(BUYUK_HATA)
    const b = await (await fetch(`data:video/mp4;base64,${r.data}`)).blob()
    boyutKontrol(b.size)
    return b
  }
  const r = await fetch(url, { referrer: sayfa, signal: AbortSignal.timeout(120000) })
  if (!r.ok) throw new Error('Video indirilemedi.')
  if (Number(r.headers.get('content-length') || 0) > SINIR_BAYT) throw new Error(BUYUK_HATA)
  const b = await r.blob()
  boyutKontrol(b.size)
  return b
}

// --- Kareler ------------------------------------------------------------------

function bekle(el: HTMLVideoElement, olay: string, ms = 8000): Promise<void> {
  return new Promise((res, rej) => {
    const t = window.setTimeout(() => rej(new Error('Video açılamadı.')), ms)
    el.addEventListener(
      olay,
      () => {
        window.clearTimeout(t)
        res()
      },
      { once: true }
    )
    // Dosya bozuk / bicim desteklenmiyorsa zaman asimini beklemeden vazgec
    el.addEventListener(
      'error',
      () => {
        window.clearTimeout(t)
        rej(new Error('Video açılamadı.'))
      },
      { once: true }
    )
  })
}

// Videonun belirli anlarindan JPEG kareler alir (ekrandaki yazilar icin).
// Ilk kare ayrica kapak fotografi olarak kullanilabilir.
export async function kareler(video: Blob, adet = 8): Promise<{ kareler: string[]; sure: number }> {
  const url = URL.createObjectURL(video)
  const el = document.createElement('video')
  el.muted = true
  el.playsInline = true
  el.preload = 'auto'
  el.src = url
  try {
    await bekle(el, 'loadeddata', 15000)
    const sure = isFinite(el.duration) ? el.duration : 0
    const w = el.videoWidth || 720
    const h = el.videoHeight || 1280
    const oran = Math.min(1, 768 / Math.max(w, h))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(w * oran)
    canvas.height = Math.round(h * oran)
    const ctx = canvas.getContext('2d')
    if (!ctx || !sure) return { kareler: [], sure }
    const cikti: string[] = []
    for (let i = 0; i < adet; i++) {
      // Bas ve son kisimlarda da yazi olabilir; araliklari esit dagit
      el.currentTime = Math.min(sure - 0.1, (sure * (i + 0.5)) / adet)
      await bekle(el, 'seeked')
      ctx.drawImage(el, 0, 0, canvas.width, canvas.height)
      cikti.push(canvas.toDataURL('image/jpeg', 0.72))
    }
    return { kareler: cikti, sure }
  } finally {
    el.removeAttribute('src')
    el.load()
    URL.revokeObjectURL(url)
  }
}

// --- Konusmayi yaziya cevirme (cihaz icinde) ----------------------------------

const EN_UZUN_SN = 10 * 60

// Gemini'ye dogrudan (tek istekte) gonderilebilecek en buyuk video. Istek
// siniri 20 MB ve base64 dosyayi ~%33 buyuttugu icin ham 13 MB'ta tutulur.
export const GEMINI_DOGRUDAN_MAX = 13 * 1024 * 1024

// Videodaki sesi 16 kHz tek kanala cevirir (Whisper'in bekledigi bicim).
async function sesCoz(video: Blob): Promise<Float32Array> {
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  const ctx = new Ctx()
  try {
    const buf = await ctx.decodeAudioData(await video.arrayBuffer())
    const sure = Math.min(buf.duration, EN_UZUN_SN)
    const off = new OfflineAudioContext(1, Math.ceil(sure * 16000), 16000)
    const src = off.createBufferSource()
    src.buffer = buf
    src.connect(off.destination)
    src.start(0)
    const cikis = await off.startRendering()
    return cikis.getChannelData(0)
  } finally {
    void ctx.close()
  }
}

type Donusturucu = (ses: Float32Array, secenek: Record<string, unknown>) => Promise<{ text: string }>
let yuklu: { model: SesModeli; fn: Donusturucu } | null = null

export async function konusmayiYaziyaCevir(
  video: Blob,
  model: Exclude<SesModeli, 'kapali'>,
  ilerleme: (mesaj: string) => void
): Promise<string> {
  ilerleme('Videonun sesi hazırlanıyor…')
  let ses: Float32Array
  try {
    ses = await sesCoz(video)
  } catch {
    throw new Error('Videonun sesi okunamadı.')
  }
  // Neredeyse sessiz (yalnizca muzik yok sayilamaz ama tamamen sessizse bosuna calisma)
  let enYuksek = 0
  for (let i = 0; i < ses.length; i += 160) enYuksek = Math.max(enYuksek, Math.abs(ses[i]))
  if (enYuksek < 0.01) return ''

  if (!yuklu) {
    ilerleme('Ses modeli hazırlanıyor…')
    const { pipeline } = await import('@huggingface/transformers')
    // Her iki secenek de ayni ~80 MB modeli kullanir (80 MB'i gecen indirme yok); "Daha doğru" daha uzun ortusen ses parcasiyla calisir
    const fn = (await pipeline('automatic-speech-recognition', `onnx-community/whisper-${MODEL_DOSYASI}`, {
      dtype: 'q8',
      device: 'wasm',
      progress_callback: (p: { status: string; progress?: number }) => {
        if (p.status === 'progress_total' && typeof p.progress === 'number') {
          ilerleme(`Ses modeli indiriliyor (yalnızca ilk sefer) %${Math.round(p.progress)}`)
        }
      }
    }).catch(() => {
      throw new Error('ses modeli indirilemedi; internet bağlantını kontrol et')
    })) as unknown as Donusturucu
    yuklu = { model, fn }
  }
  ilerleme(`Konuşma yazıya çevriliyor (${Math.round(ses.length / 16000)} sn)…`)
  try {
    const r = await yuklu.fn(
      ses,
      model === 'small'
        ? { task: 'transcribe', language: 'turkish', chunk_length_s: 30, stride_length_s: 8 } // daha uzun ortusme: kelime kaybi azalir
        : { task: 'transcribe', chunk_length_s: 30, stride_length_s: 5 }
    )
    return (r.text ?? '').trim()
  } catch {
    throw new Error('konuşma çözümlenemedi')
  }
}

// Videonun sesini 16 kHz tek kanal WAV (base64) olarak verir. Buyuk videolarda
// Gemini'ye videonun yerine kareler + bu ses gonderilir (5 dk ~ 9,6 MB).
export async function sesWavBase64(video: Blob, enUzunSn = 5 * 60): Promise<string> {
  const tam = await sesCoz(video)
  const ses = tam.subarray(0, Math.min(tam.length, enUzunSn * 16000))
  const veri = new DataView(new ArrayBuffer(44 + ses.length * 2))
  const yazS = (o: number, t: string) => {
    for (let i = 0; i < t.length; i++) veri.setUint8(o + i, t.charCodeAt(i))
  }
  yazS(0, 'RIFF')
  veri.setUint32(4, 36 + ses.length * 2, true)
  yazS(8, 'WAVE')
  yazS(12, 'fmt ')
  veri.setUint32(16, 16, true)
  veri.setUint16(20, 1, true) // PCM
  veri.setUint16(22, 1, true) // tek kanal
  veri.setUint32(24, 16000, true)
  veri.setUint32(28, 32000, true)
  veri.setUint16(32, 2, true)
  veri.setUint16(34, 16, true)
  yazS(36, 'data')
  veri.setUint32(40, ses.length * 2, true)
  for (let i = 0; i < ses.length; i++) {
    const v = Math.max(-1, Math.min(1, ses[i]))
    veri.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true)
  }
  const blob = new Blob([veri.buffer], { type: 'audio/wav' })
  return new Promise<string>((res, rej) => {
    const fr = new FileReader()
    fr.onload = () => res(String(fr.result).split(',')[1] ?? '')
    fr.onerror = () => rej(new Error('Ses hazırlanamadı.'))
    fr.readAsDataURL(blob)
  })
}

// YouTube videosu gercekten var mi ve (verildiyse) bu kanalin mi: oEmbed ile, girissiz
export async function youtubeDogrula(url: string, kanal = ''): Promise<boolean> {
  const adres = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`
  try {
    const { Capacitor, CapacitorHttp } = await import('@capacitor/core')
    let v: { author_name?: string } | undefined
    if (Capacitor.isNativePlatform()) {
      const r = await CapacitorHttp.get({ url: adres })
      if (r.status !== 200) return false
      v = typeof r.data === 'string' ? JSON.parse(r.data) : r.data
    } else {
      const r = await fetch(adres)
      if (!r.ok) return false
      v = await r.json()
    }
    const sade = (x: string) => x.toLocaleLowerCase('tr').replace(/[^\p{L}\p{N}]+/gu, '')
    const k = sade(kanal.replace(/^@/, '').replace(/\s*\([^)]*\)$/, ''))
    const a = sade(v?.author_name ?? '')
    return !k || !a || a.includes(k) || k.includes(a)
  } catch {
    return false
  }
}

// Yapay zekanin verdigi paylasim linki gercekten o kisinin mi (uydurma link acilmasin):
// YouTube ve TikTok herkese acik oEmbed ile, Instagram onizleme sayfasindaki hesap adiyla kontrol edilir
export async function paylasimDogrula(url: string, kisi: string): Promise<boolean> {
  if (/youtu/.test(url)) return youtubeDogrula(url, kisi)
  const sade = (x: string) => x.toLocaleLowerCase('tr').replace(/^@/, '').replace(/\s*\([^)]*\)$/, '').replace(/[^\p{L}\p{N}]+/gu, '')
  const k = sade(kisi)
  try {
    const { metinIndir, UA_BOT } = await import('./importer')
    if (/tiktok\.com/.test(url)) {
      const j = JSON.parse(await metinIndir(`https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`, UA_BOT)) as { author_unique_id?: string; author_name?: string }
      const a = sade(`${j.author_unique_id ?? ''}`) || sade(j.author_name ?? '')
      return !!a && (!k || a.includes(k) || k.includes(a))
    }
    if (/instagram\.com/.test(url)) {
      const h = (await metinIndir(url, UA_BOT)).toLocaleLowerCase('tr')
      // Silinmis / uydurma gonderide onizleme bilgisi gelmez
      if (!/og:(title|description)/.test(h)) return false
      return !k || sade(h).includes(k)
    }
  } catch {
    return false
  }
  return false
}
