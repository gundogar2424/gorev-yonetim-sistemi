// DIKKATIMI CEKEN YERLER: kaydetme, tekrar kontrolu, baglanti yardimcilari.
import { lzDb } from '../db'
import type { LzDikkat, LzHesap } from '../types'
import { aiDikkatBul, type DikkatBilgi } from './ai'
import { uzaktanFotoIndir } from './image'
import { linktenTarif } from './importer'
import type { IgProfil } from './video'

export const DIKKAT_CIPLER: ['' | 'kulturel' | 'urun' | 'fikir', string][] = [
  ['', 'Tümü'],
  ['kulturel', 'Kültürel'],
  ['urun', 'Ürün / Mağaza'],
  ['fikir', 'Fikir']
]
const turkiyeMi = (u: string | undefined) => !u || /^t[uü]rk/i.test(u.trim())
export const yurtDisi = (x: Pick<LzDikkat, 'ulke'>) => !turkiyeMi(x.ulke)
export const FIRMA_TURLERI = ['Üretici', 'Atölye', 'İthalatçı', 'Satıcı'] as const
export const YOK = 'Belirtilmemiş'

// Ayni link ikinci kez eklenmez (Mekanlarım ile ayni kural): izleme parametreleri ve sondaki / atilir
export function kaynakTemiz(x: string): string {
  const t = x.trim()
  const m = t.match(/https?:\/\/\S+/)
  if (!m) return t.toLocaleLowerCase('tr').replace(/\s+/g, ' ')
  try {
    const u = new URL(m[0])
    return `${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}`.toLowerCase()
  } catch {
    return m[0].toLowerCase()
  }
}
export async function dikkatVarMi(girdi: string): Promise<LzDikkat | undefined> {
  const k = kaynakTemiz(girdi)
  return (await lzDb.dikkat.toArray()).find((x) => kaynakTemiz(x.kaynak) === k)
}

function hesap(ham: string, taban: string, onEk = ''): LzHesap | undefined {
  const t = String(ham ?? '').trim()
  if (!t) return undefined
  if (/^https?:\/\//i.test(t)) {
    const ad = t.replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').pop() ?? ''
    return { ad: ad.replace(/^@/, ''), link: t }
  }
  const ad = t.replace(/^@/, '')
  return { ad, link: `${taban}${onEk}${ad}` }
}

// Kaydet: tek Gemini aramasi ile firma adi, sehir, iletisim, urunler ve etiketler. Ayni link varsa yeniden eklenmez.
// Tur emin degilse kayit yapilmaz; arama sonucu (bilgi) ile "Bu fikir mi, firma mı?" sorulur, secimle dikkatTamamla cagrilir (ikinci arama yok)
export type KaydetSonuc = { id: number; yeni: boolean; belirsiz?: undefined } | { belirsiz: DikkatBilgi; kaynak: string; neIcin: string }
// Paylasan hesabin sayfasi: Instagram reel'inin sahibi (ya da dogrudan profil linki) bulunur, profilindeki
// adres / telefon / mail / site alinir. Yalnizca Instagram ve yalnizca telefonda; olmazsa bos (kayit yine yapilir).
async function hesapSayfasi(kaynak: string): Promise<IgProfil | undefined> {
  try {
    const link = kaynak.match(/https?:\/\/\S+/)?.[0] ?? ''
    if (!/instagram\.com\//i.test(link)) return undefined
    const { instagramProfilBilgi, instagramVeri } = await import('./video')
    const kod = link.match(/instagram\.com\/(?:[^/]+\/)?(?:reel|reels|p|tv)\/([\w-]+)/)?.[1]
    const kullanici = kod ? (await instagramVeri(kod)).yazar : (link.match(/instagram\.com\/([\w.]+)\/?(?:[?#]|$)/)?.[1] ?? '')
    return kullanici ? await instagramProfilBilgi(kullanici) : undefined
  } catch {
    return undefined
  }
}
// Hesap sayfasinda web sitesi varsa siteye de gidilir: telefon, mail, adres oradan alinir
async function siteyeBak(p: IgProfil | undefined, durum: (s: string) => void): Promise<void> {
  if (!p?.web || /instagram\.com/i.test(p.web)) return
  try {
    durum('Web sitesine bakılıyor…')
    const { siteIletisim } = await import('./video')
    const s = await siteIletisim(p.web)
    if (!s) return
    if (!p.telefon && s.telefonlar[0]) p.telefon = s.telefonlar[0]
    if (!p.mail && s.mailler[0]) p.mail = s.mailler[0]
    if (!p.adres && s.adresSatirlari[0]) p.adres = s.adresSatirlari[0]
    if (s.metin) p.site = s.metin
  } catch {
    /* site acilmazsa hesap sayfasi yeter */
  }
}
const profilYazi = (p?: IgProfil) =>
  !p
    ? ''
    : [`@${p.kullanici}`, p.ad && `Ad: ${p.ad}`, p.kategori && `Kategori: ${p.kategori}`, p.bio && `Biyografi: ${p.bio}`, p.adres && `Adres: ${p.adres}`, p.telefon && `Telefon: ${p.telefon}`, p.mail && `Mail: ${p.mail}`, p.web && `Site: ${p.web}`, p.site && `Web sitesindeki iletişim bilgileri: ${p.site}`]
        .filter(Boolean)
        .join(' · ')
// Hesap sayfasinda yazan gercek bilgi, yapay zekanin bos biraktigi alanlari doldurur (uzerine yazmaz)
function profildenDoldur(b: DikkatBilgi, p?: IgProfil): void {
  if (!p) return
  if (p.adres && !String(b.adres ?? '').trim()) {
    b.adres = p.adres
    if (p.lat && p.lon && !(b.enlem && b.boylam)) {
      b.enlem = p.lat
      b.boylam = p.lon
    }
  }
  if (p.sehir && !String(b.sehir ?? '').trim()) b.sehir = p.sehir
  if (p.telefon && !String(b.telefon ?? '').trim()) b.telefon = p.telefon
  if (p.mail && !String(b.mail ?? '').trim()) b.mail = p.mail
  if (p.web && !String(b.web ?? '').trim() && !/instagram\.com/i.test(p.web)) b.web = p.web
  if (!String(b.instagram ?? '').trim()) b.instagram = p.kullanici
}

export async function dikkatKaydet(girdi: string, neIcin: string, durum: (s: string) => void = () => undefined): Promise<KaydetSonuc> {
  const kaynak = girdi.trim()
  if (!kaynak) throw new Error('Link yapıştır ya da ad + semt yaz.')
  const eski = await dikkatVarMi(kaynak)
  if (eski) return { id: eski.id!, yeni: false }
  durum('Hesap sayfasına bakılıyor…')
  const prof = await hesapSayfasi(kaynak)
  await siteyeBak(prof, durum)
  durum('Araştırılıyor…')
  const b = (await aiDikkatBul(kaynak, neIcin.trim(), false, profilYazi(prof))) ?? ({} as DikkatBilgi)
  // Hesap sayfasinda adres / iletisim yaziyorsa ve video yapilis degilse: firma (sayfadaki bilgiler eklenir)
  if (b.kategori !== 'fikir' || !(Array.isArray(b.adimlar) && b.adimlar.some((x) => String(x).trim()))) {
    if (prof?.adres && b.kategori === 'fikir') b.kategori = 'urun'
    if (b.kategori !== 'fikir') profildenDoldur(b, prof)
  }
  // Firma / yer bulunamazsa hata verilmez, kayit atilmaz: Fikir olarak kaydedilir (ad bulunamadiysa yer tutucu ad)
  // Ad bulunamazsa bos kalir ("İsimsiz fikir" diye kilitlenmez); hesap adi ipucu olarak gosterilir, sen duzenlersin
  b.ad = String(b.ad ?? '').trim()
  // Firma bulunamazsa ya da Türkiye adresi yoksa: Fikir (adres, semt, telefon, site aranmaz, uydurulmaz)
  const adresVar = (x: DikkatBilgi) => turkiyeMi(x.ulke) && !!(String(x.adres ?? '').trim() || String(x.sehir ?? '').trim())
  let turkiyeAdresi = adresVar(b)
  // Hesap sayfasinda telefon ya da mail varsa adres tam olmasa da firmadir (iletisim bilgisi gercek, uydurulmadi)
  const profilIletisim = turkiyeMi(b.ulke) && !!(prof?.telefon || prof?.mail)
  // Firma videosu (fikir degil) ama ilk aramada adres cikmadiysa: mekanlardaki gibi firmanin adresi bir kez daha, ozel olarak aranir.
  // Bulunursa Firma olarak kaydedilir; bulunamazsa eskisi gibi Fikir (adres uydurulmaz).
  // Fikir sayildi ama yapilis adimi hic yoksa (video bir yapilis degil, buyuk olasilikla firma tanitimi) o da firma olarak aranir
  const adimsizFikir = b.kategori === 'fikir' && !(Array.isArray(b.adimlar) && b.adimlar.some((x) => String(x).trim()))
  if ((adimsizFikir || (b.kategori !== 'fikir' && b.kategori !== 'emin_degil')) && !turkiyeAdresi && turkiyeMi(b.ulke)) {
    durum('Firma adresi aranıyor…')
    try {
      const b2 = await aiDikkatBul(kaynak, neIcin.trim(), true, profilYazi(prof))
      if (b2 && adresVar(b2)) {
        const ad = b.ad
        for (const [k, v] of Object.entries(b2)) {
          if (k === 'kategori' || k === 'ad') continue
          const dolu = Array.isArray(v) ? v.length > 0 : typeof v === 'string' ? v.trim() !== '' : typeof v === 'number' ? v !== 0 : !!v
          if (dolu) (b as unknown as Record<string, unknown>)[k] = v
        }
        // Fikirden firmaya donduyse fikir adi yerine firmanin adi (bulunduysa)
        b.ad = b.kategori === 'fikir' ? String(b2.ad ?? '').trim() || ad : ad || String(b2.ad ?? '').trim()
        turkiyeAdresi = true
        if (b.kategori === 'fikir') b.kategori = b2.kategori === 'kulturel' ? 'kulturel' : 'urun'
      }
    } catch {
      /* ikinci arama olmazsa eskisi gibi Fikir */
    }
  }
  if (!turkiyeAdresi && profilIletisim && (adimsizFikir || b.kategori !== 'fikir')) {
    if (b.kategori === 'fikir' || b.kategori === 'emin_degil') b.kategori = 'urun'
    profildenDoldur(b, prof)
    turkiyeAdresi = true
  }
  if (b.kategori !== 'fikir' && !turkiyeAdresi) return dikkatTamamla(b, kaynak, neIcin, 'fikir', durum)
  if (b.kategori === 'emin_degil') return { belirsiz: b, kaynak, neIcin }
  return dikkatTamamla(b, kaynak, neIcin, b.kategori, durum)
}
// Kaydi tamamlar. tur: arama sonucu ya da kullanicinin tek dokunusla secimi (kayitta saklanir, bir daha sorulmaz)
export async function dikkatTamamla(b: DikkatBilgi, kaynak: string, neIcin: string, secilenTur: string, durum: (s: string) => void = () => undefined): Promise<{ id: number; yeni: boolean }> {
  const kategori: LzDikkat['kategori'] = secilenTur === 'fikir' ? 'fikir' : secilenTur === 'kulturel' ? 'kulturel' : 'urun'
  const fikir = kategori === 'fikir'
  // Ayni ad + sehir (baska linkten) de yeniden eklenmez
  const ayni = !b.ad.trim() ? undefined : (await lzDb.dikkat.toArray()).find(
    // Fikirde sehir yok: ayni ad yeterli
    (x) => (fikir && !!b.ad.trim() ? x.kategori === 'fikir' && x.ad.toLocaleLowerCase('tr') === b.ad.trim().toLocaleLowerCase('tr') : false)
  ) ?? (await lzDb.dikkat.toArray()).find((x) => x.ad.toLocaleLowerCase('tr') === b.ad.trim().toLocaleLowerCase('tr') && x.sehir.toLocaleLowerCase('tr') === String(b.sehir ?? '').trim().toLocaleLowerCase('tr'))
  if (ayni) return { id: ayni.id!, yeni: false }
  // KAPAK: diger kartlardaki gibi linkin kendi kapagi (oEmbed / og:image / Instagram), yoksa yapay zekanin buldugu gorsel
  let foto = ''
  let hesapIpucu = ''
  const link = kaynak.match(/https?:\/\/\S+/)?.[0]
  if (link) {
    durum('Kapak alınıyor…')
    try {
      const l = await linktenTarif(link)
      hesapIpucu = (l.draft.author ?? '').trim()
      let kapakUrl = l.draft.photo ?? ''
      const kod = link.match(/instagram\.com\/(?:[^/]+\/)?(?:reel|reels|p|tv)\/([\w-]+)/)?.[1]
      if (kod && (!kapakUrl || !hesapIpucu)) {
        const { instagramVeri } = await import('./video')
        const v = await instagramVeri(kod)
        kapakUrl ||= v.kapak
        hesapIpucu ||= v.yazar
      }
      if (/^https:\/\//i.test(kapakUrl)) foto = await uzaktanFotoIndir(kapakUrl)
    } catch {
      /* kapak alinamazsa yapay zekanin gorseli denenir */
    }
  }
  if (!foto && /^https:\/\//i.test(b.foto_url ?? '')) {
    try {
      foto = await uzaktanFotoIndir(b.foto_url)
    } catch {
      foto = ''
    }
  }
  if (!hesapIpucu) hesapIpucu = String(b.instagram || b.tiktok || b.youtube || '').replace(/^https?:\/\/[^/]+\//, '').replace(/[/?#].*$/, '').replace(/^@/, '').trim()
  const tur = (['Üretici', 'Atölye', 'İthalatçı', 'Satıcı'] as const).find((x) => x === String(b.firma_turu ?? '').trim()) ?? ''
  const temiz = (l: unknown, n: number) => [...new Set((Array.isArray(l) ? l : []).map((x) => String(x).trim()).filter(Boolean))].slice(0, n)
  const kayit: LzDikkat = {
    ad: b.ad.trim(),
    kategori,
    ulke: String(b.ulke ?? '').trim(),
    ...(fikir
      ? {
          adimlar: temiz(b.adimlar, 12),
          malzemeler: temiz(b.malzemeler, 15),
          ...(b.is_yerinde === 'evet' ? { isYerinde: true } : b.is_yerinde === 'hayir' ? { isYerinde: false } : {})
        }
      : {}),
    neIcin: neIcin.trim().slice(0, 200),
    ...(hesapIpucu ? { hesapIpucu } : {}),
    foto,
    kaynak,
    sehir: String(b.sehir ?? '').trim(),
    ilce: String(b.ilce ?? '').trim(),
    adres: String(b.adres ?? '').trim(),
    ...(b.enlem && b.boylam ? { lat: Number(b.enlem), lon: Number(b.boylam) } : {}),
    fiyat: String(b.fiyat ?? '').trim(),
    firmaTuru: tur,
    kargo: String(b.kargo ?? '').trim(),
    toptan: String(b.toptan ?? '').trim(),
    instagram: hesap(b.instagram, 'https://www.instagram.com/'),
    tiktok: hesap(b.tiktok, 'https://www.tiktok.com/', '@'),
    youtube: hesap(b.youtube, 'https://www.youtube.com/', '@'),
    facebook: hesap(b.facebook, 'https://www.facebook.com/'),
    web: /^https?:\/\//i.test(String(b.web ?? '').trim()) ? String(b.web).trim() : String(b.web ?? '').trim() ? `https://${String(b.web).trim()}` : '',
    mail: String(b.mail ?? '').trim(),
    telefon: String(b.telefon ?? '').trim(),
    yalnizInstagram: b.yalniz_instagram === true,
    urunler: temiz(b.urunler, 12),
    etiketler: temiz(b.etiketler, 10),
    createdAt: Date.now()
  }
  if (fikir) {
    Object.assign(kayit, { sehir: '', ilce: '', adres: '', lat: undefined, lon: undefined, fiyat: '', firmaTuru: '', kargo: '', toptan: '', web: '', mail: '', telefon: '', yalnizInstagram: false, instagram: undefined, tiktok: undefined, youtube: undefined, facebook: undefined, urunler: [] })
  }
  return { id: await lzDb.dikkat.add(kayit), yeni: true }
}

// Fikir Detayı > "Firmanın adresini ara": kullanicinin istegiyle tek Gemini aramasi.
// Türkiye adresi bulunursa kayit Firma olur (adres, iletisim, urunler eklenir); ad, fotograf, Ne için, İşimizle alakalı, Güven aynen kalir.
// Bulunamazsa hicbir sey degismez, uydurulmaz.
export async function fikirdenFirmaAra(x: LzDikkat): Promise<boolean> {
  const prof = await hesapSayfasi(x.kaynak)
  await siteyeBak(prof, () => undefined)
  const b = (await aiDikkatBul(x.kaynak, x.neIcin, true, profilYazi(prof))) ?? ({} as DikkatBilgi)
  profildenDoldur(b, prof)
  const adres = String(b.adres ?? '').trim()
  const sehir = String(b.sehir ?? '').trim()
  if (!turkiyeMi(b.ulke || 'Türkiye') || !(adres || sehir || String(b.telefon ?? '').trim() || String(b.mail ?? '').trim())) return false
  const tur = (['Üretici', 'Atölye', 'İthalatçı', 'Satıcı'] as const).find((t) => t === String(b.firma_turu ?? '').trim()) ?? ''
  const temiz = (l: unknown, n: number) => [...new Set((Array.isArray(l) ? l : []).map((t) => String(t).trim()).filter(Boolean))].slice(0, n)
  const etiketler = temiz(b.etiketler, 10)
  await lzDb.dikkat.update(x.id!, {
    kategori: b.kategori === 'kulturel' ? 'kulturel' : 'urun',
    ad: x.ad.trim() || String(b.ad ?? '').trim(),
    ulke: String(b.ulke ?? '').trim() || x.ulke || 'Türkiye',
    sehir,
    ilce: String(b.ilce ?? '').trim(),
    adres,
    ...(b.enlem && b.boylam ? { lat: Number(b.enlem), lon: Number(b.boylam) } : {}),
    fiyat: String(b.fiyat ?? '').trim(),
    firmaTuru: tur,
    kargo: String(b.kargo ?? '').trim(),
    toptan: String(b.toptan ?? '').trim(),
    instagram: hesap(b.instagram, 'https://www.instagram.com/'),
    tiktok: hesap(b.tiktok, 'https://www.tiktok.com/', '@'),
    youtube: hesap(b.youtube, 'https://www.youtube.com/', '@'),
    facebook: hesap(b.facebook, 'https://www.facebook.com/'),
    web: /^https?:\/\//i.test(String(b.web ?? '').trim()) ? String(b.web).trim() : String(b.web ?? '').trim() ? `https://${String(b.web).trim()}` : '',
    mail: String(b.mail ?? '').trim(),
    telefon: String(b.telefon ?? '').trim(),
    yalnizInstagram: b.yalniz_instagram === true,
    urunler: temiz(b.urunler, 12),
    ...(etiketler.length ? { etiketler } : {})
  })
  return true
}

export const dikkatKonum = (x: LzDikkat) => (x.lat !== undefined && x.lon !== undefined ? { lat: x.lat, lon: x.lon } : undefined)
export function dikkatHarita(x: LzDikkat): string {
  const q = [x.ad, x.adres || x.ilce, x.sehir].filter(Boolean).join(' ')
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`
}
export function dikkatYol(x: LzDikkat): string {
  const k = dikkatKonum(x)
  const hedef = k ? `${k.lat},${k.lon}` : [x.ad, x.adres, x.ilce, x.sehir].filter(Boolean).join(', ')
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(hedef)}`
}
export const whatsappLinki = (tel: string) => `https://wa.me/${tel.replace(/\D/g, '').replace(/^0/, '90')}`

// İşimizle alakalı mı? / Güven? : uygulama kendisi karar vermez; yalnizca kullanicinin dokunusu
export const ALAKA: [NonNullable<LzDikkat['alaka']>, string][] = [
  ['is', 'İşimizle alakalı'],
  ['alisveris', 'Alışveriş'],
  ['kisisel', 'Kişisel']
]
export const GUVEN: [NonNullable<LzDikkat['guven']>, string][] = [
  ['bilinmiyor', 'Bilinmiyor'],
  ['guvenilir', 'Güvenilir'],
  ['supheli', 'Şüpheli - Kötü']
]
export const alakaYazi = (x: Pick<LzDikkat, 'alaka'>) => ALAKA.find(([k]) => k === x.alaka)?.[1] ?? ''
export const guvenYazi = (x: Pick<LzDikkat, 'guven'>) => GUVEN.find(([k]) => k === x.guven)?.[1] ?? ''

// Kayit linki (video): kapaga dokununca disarida acilir
export const dikkatLinki = (x: Pick<LzDikkat, 'kaynak'>) => x.kaynak.match(/https?:\/\/\S+/)?.[0] ?? ''
// Gosterilen ad: bossa hesap ipucu (sen duzenleyene kadar)
export const dikkatAdi = (x: Pick<LzDikkat, 'ad' | 'hesapIpucu'>) => x.ad || (x.hesapIpucu ? `Ad yok · @${x.hesapIpucu}` : 'Ad yok')
