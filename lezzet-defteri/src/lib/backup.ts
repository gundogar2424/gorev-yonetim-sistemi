// Lezzet Defteri yedegi: tarifler, sofralar, haftalik plan ve alisveris listesi
// tek JSON dosyasina indirilir; istenince geri yuklenir. API anahtari YAZILMAZ.
import { lzDb } from '../db'
import type { LzBilet, LzDikkat, LzFuar, LzKoleksiyon, LzListe, LzSabitEklenen, LzSabitIsaret, LzDiyet, LzMekan, LzPlan, LzRecipe, LzShopItem, LzTable, LzKapak } from '../types'

interface LzBackup {
  app: 'lezzet-defteri'
  version: 1
  exportedAt: number
  recipes: LzRecipe[]
  tables: LzTable[]
  plans: LzPlan[]
  shopping: LzShopItem[]
  diyet?: LzDiyet[]
  mekanlar?: LzMekan[]
  biletler?: LzBilet[]
  sabitEklenen?: LzSabitEklenen[] // senin eklediğin sabit yerler
  sabitIsaret?: LzSabitIsaret[] // sabit kulturel yer isaretleri (veritabaninin kendisi girmez)
  dikkat?: LzDikkat[] // Dikkatimi Çeken Yerler: Firma Detayı bilgileri, iletisim ve etiketlerle
  koleksiyon?: LzKoleksiyon[] // 1.0.309: Güzellik, Antrenman, Film / Dizi, Kokteyl
  listeler?: LzListe[] // 1.0.309: Listeler
  fuarlar?: LzFuar[] // 1.0.325: Fuar takvimi (takip ettiklerin)
  kapaklar?: LzKapak[] // 1.0.334: Bölümlerim kart kapakları
  ayarlar?: Record<string, string> // takip edilen influencer'lar, fotograflari, kendi etiketlerim, profil… (API anahtari YOK)
}

// Yedege giren telefon ayarlari; anahtarlar ve gecici onbellekler girmez
const AYAR_ANAHTARLARI = ['lz-yemek-hesaplari', 'lz-hesap-cikan', 'lz-hesap-aday', 'lz-hesap-foto', 'lz-hesap-oto', 'lz-kendi-etiketler', 'lz-profil', 'lz-gezi', 'lz-gezi-plan', 'lz-kultur-plan', 'lz-theme', 'lz-shop-grup', 'lz-tasarruf', 'lz-gunluk-sinir']
function ayarlariOku(): Record<string, string> {
  const a: Record<string, string> = {}
  for (const k of AYAR_ANAHTARLARI) {
    try {
      const v = localStorage.getItem(k)
      if (v !== null) a[k] = v
    } catch {
      /* yok */
    }
  }
  return a
}
// Geri yuklerken: listeler birlestirilir, fotograflar eklenir, digerleri telefonda yoksa yazilir
function ayarlariYukle(a: Record<string, string> | undefined): void {
  if (!a) return
  for (const k of AYAR_ANAHTARLARI) {
    const yeni = a[k]
    if (yeni === undefined) continue
    try {
      const eski = localStorage.getItem(k)
      if (eski === null) {
        localStorage.setItem(k, yeni)
        continue
      }
      const e = JSON.parse(eski) as unknown
      const y = JSON.parse(yeni) as unknown
      if (Array.isArray(e) && Array.isArray(y)) localStorage.setItem(k, JSON.stringify([...new Set([...e, ...y])]))
      else if (e && y && typeof e === 'object' && typeof y === 'object') localStorage.setItem(k, JSON.stringify({ ...(y as object), ...(e as object) }))
    } catch {
      /* duz metin ayar: telefondaki kalir */
    }
  }
}

// 1.0.325: Buyuk yedek (film afisleri, fotograflar) tek seferde yazilinca telefon koprusu takiliyordu: 512 KB parcalarla yazilir
type FsDizin = import('@capacitor/filesystem').Directory
async function parcaliYaz(path: string, directory: FsDizin, metin: string): Promise<string> {
  const { Filesystem, Encoding } = await import('@capacitor/filesystem')
  const P = 512 * 1024
  const ilk = await Filesystem.writeFile({ path, data: metin.slice(0, P), directory, encoding: Encoding.UTF8, recursive: true })
  for (let i = P; i < metin.length; i += P) await Filesystem.appendFile({ path, data: metin.slice(i, i + P), directory, encoding: Encoding.UTF8 })
  return ilk.uri
}
export const yedekBoyutu = (metin: string) => `${(metin.length / 1024 / 1024).toFixed(1)} MB`

export async function downloadBackup(): Promise<void> {
  const data: LzBackup = {
    app: 'lezzet-defteri',
    version: 1,
    exportedAt: Date.now(),
    recipes: await lzDb.recipes.toArray(),
    tables: await lzDb.sofralar.toArray(),
    plans: await lzDb.plans.toArray(),
    shopping: await lzDb.shopping.toArray(),
    diyet: await lzDb.diyet.toArray(),
    mekanlar: await lzDb.mekanlar.toArray(),
    biletler: await lzDb.biletler.toArray(),
    dikkat: await lzDb.dikkat.toArray(),
    koleksiyon: await lzDb.koleksiyon.toArray(),
    listeler: await lzDb.listeler.toArray(),
    fuarlar: await lzDb.fuarlar.toArray(),
    kapaklar: await lzDb.kapaklar.toArray(),
    sabitIsaret: await lzDb.sabitIsaret.toArray(),
    sabitEklenen: await lzDb.sabitEklenen.toArray(),
    ayarlar: ayarlariOku()
  }
  const metin = JSON.stringify(data)
  const d = new Date()
  const ad = `my-life-yedek-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`
  // Telefonda (APK) indirme baglantisi calismaz: dosya yazilip paylasim menusu acilir (Drive, e-posta, WhatsApp, Dosyalar…)
  const { Capacitor } = await import('@capacitor/core')
  if (Capacitor.isNativePlatform()) {
    const { Directory } = await import('@capacitor/filesystem')
    const { Share } = await import('@capacitor/share')
    const uri = await parcaliYaz(ad, Directory.Cache, metin)
    await Share.share({ title: 'My Life yedeği', dialogTitle: 'Yedeği kaydet (Drive, e-posta…)', files: [uri] })
    return
  }
  const blob = new Blob([metin], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = ad
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// Geri yukleme mevcut veriyi SILMEZ; yedektekiler eklenir. Ayni baslikli tarif
// ve ayni adli sofra atlanir. Kimlikler yeniden verildigi icin tarif-sofra ve
// plan-tarif baglari eski->yeni kimlik eslemesiyle kurulur.
export async function restoreBackup(file: File): Promise<{ eklendi: number; atlandi: number; mekan: number }> {
  let data: LzBackup
  try {
    data = JSON.parse(await file.text()) as LzBackup
  } catch {
    throw new Error('Dosya okunamadı. Geçerli bir yedek dosyası seç.')
  }
  if (data?.app !== 'lezzet-defteri' || !Array.isArray(data.recipes)) {
    throw new Error('Bu dosya My Life yedeği değil.')
  }

  let eklendi = 0
  let atlandi = 0
  let mekan = 0
  await lzDb.transaction('rw', [lzDb.recipes, lzDb.sofralar, lzDb.plans, lzDb.shopping, lzDb.diyet, lzDb.mekanlar, lzDb.biletler, lzDb.dikkat, lzDb.sabitIsaret, lzDb.sabitEklenen, lzDb.koleksiyon, lzDb.listeler, lzDb.fuarlar, lzDb.kapaklar], async () => {
    // Senin eklediğin sabit yerler: ayni kimlik bir kez
    for (const x of data.sabitEklenen ?? []) if (x?.id && !(await lzDb.sabitEklenen.get(x.id))) await lzDb.sabitEklenen.put(x)
    // Sabit yer isaretleri: uzerine yazilmaz, birlestirilir; eski isaret silinmez (Gitmek istiyorum / Gittim / Favori acik kalir,
    // not telefonda varsa o kalir, ziyaretler tarih + not ile birlestirilir)
    for (const x of data.sabitIsaret ?? []) {
      if (!x?.id) continue
      const e = await lzDb.sabitIsaret.get(x.id)
      if (!e) {
        await lzDb.sabitIsaret.put(x)
        continue
      }
      const zl = [...(e.ziyaretler ?? [])]
      for (const z of x.ziyaretler ?? []) if (!zl.some((o) => o.tarih === z.tarih && (o.not ?? '') === (z.not ?? ''))) zl.push(z)
      const tarihler = [e.gittimTarih, x.gittimTarih, ...zl.map((z) => z.tarih)].filter(Boolean).sort() as string[]
      await lzDb.sabitIsaret.put({
        ...x,
        ...e,
        istek: !!(e.istek || x.istek) || undefined,
        gittim: !!(e.gittim || x.gittim) || undefined,
        favori: !!(e.favori || x.favori) || undefined,
        not: e.not || x.not,
        ziyaretler: zl.length ? zl : undefined,
        gittimTarih: tarihler.pop()
      })
    }
    // Dikkatimi Çeken Yerler: ayni kaynak (link) ya da ayni ad + sehir atlanir
    const mevcutDikkat = await lzDb.dikkat.toArray()
    for (const x of data.dikkat ?? []) {
      if (!x?.ad || mevcutDikkat.some((y) => (x.kaynak && y.kaynak === x.kaynak) || (y.ad === x.ad && y.sehir === x.sehir))) continue
      const { id: _did, ...kalan } = x
      await lzDb.dikkat.add(kalan)
    }
    // 1.0.309 Koleksiyonlar: ayni tur + ayni ad (+ ayni link) atlanir; eski kimlik -> yeni kimlik (listeler icin)
    const kolEsle = new Map<number, number>()
    const mevcutKol = await lzDb.koleksiyon.toArray()
    const ks = (x: LzKoleksiyon) => `${x.tur}|${x.ad}|${x.kaynak}`.toLocaleLowerCase('tr')
    for (const x of data.koleksiyon ?? []) {
      if (!x?.ad || !x.tur) continue
      const ayni = mevcutKol.find((y) => ks(y) === ks(x))
      if (ayni) {
        if (x.id) kolEsle.set(x.id, ayni.id!)
        continue
      }
      const { id: eskiId, ...kalan } = x
      const yeniId = await lzDb.koleksiyon.add(kalan)
      if (eskiId) kolEsle.set(eskiId, yeniId)
    }
    // Biletler: ayni adli ve ayni tarihli bilet atlanir
    const mevcutBilet = await lzDb.biletler.toArray()
    for (const b of data.biletler ?? []) {
      if (!b?.ad || !b.tarih || mevcutBilet.some((x) => x.ad === b.ad && x.tarih === b.tarih)) continue
      const { id: _bid, ...kalan } = b
      await lzDb.biletler.add(kalan)
    }
    // Mekanlar: ayni adli ve ayni sehirdeki mekan atlanir
    const mevcutMekan = await lzDb.mekanlar.toArray()
    const mk = (m: LzMekan) => `${m.ad}|${m.sehir}`.toLocaleLowerCase('tr')
    for (const m of data.mekanlar ?? []) {
      if (mevcutMekan.some((x) => mk(x) === mk(m))) continue
      const { id: _id, ...rest } = m
      await lzDb.mekanlar.add(rest)
      mekan++
    }
    // Diyet plani: telefonda plan yoksa yedektekini al (varsa uzerine yazma)
    ayarlariYukle(data.ayarlar)
    if (data.diyet?.[0] && !(await lzDb.diyet.get(1))) await lzDb.diyet.put({ ...data.diyet[0], id: 1, eslesme: undefined })
    const sofraEsle = new Map<number, number>()
    const mevcutSofra = await lzDb.sofralar.toArray()
    for (const t of data.tables ?? []) {
      const ayni = mevcutSofra.find((m) => m.name.toLocaleLowerCase('tr') === t.name.toLocaleLowerCase('tr'))
      if (ayni) sofraEsle.set(t.id!, ayni.id!)
      else {
        const { id, ...rest } = t
        sofraEsle.set(id!, await lzDb.sofralar.add(rest))
      }
    }

    const tarifEsle = new Map<number, number>()
    const mevcut = await lzDb.recipes.toArray()
    const baslik = (s: string) => s.trim().toLocaleLowerCase('tr')
    for (const r of data.recipes) {
      const ayni = mevcut.find((m) => baslik(m.title) === baslik(r.title ?? ''))
      if (ayni) {
        tarifEsle.set(r.id!, ayni.id!)
        atlandi++
        continue
      }
      const { id, ...rest } = r
      const now = Date.now()
      const yeni = await lzDb.recipes.add({
        ...rest,
        title: rest.title || 'Adsız tarif',
        photo: rest.photo ?? '',
        sourceUrl: rest.sourceUrl ?? '',
        platform: rest.platform ?? 'manual',
        author: rest.author ?? '',
        servings: rest.servings ?? 0,
        minutes: rest.minutes ?? 0,
        ingredients: rest.ingredients ?? [],
        steps: rest.steps ?? [],
        notes: rest.notes ?? '',
        tags: rest.tags ?? [],
        tableIds: (rest.tableIds ?? []).map((t) => sofraEsle.get(t)).filter((t): t is number => !!t),
        favorite: rest.favorite ? 1 : 0,
        cookCount: rest.cookCount ?? 0,
        lastCookedAt: rest.lastCookedAt ?? 0,
        // Pisirme Gecmisi yedekten aynen geri gelir (eski yedeklerde yoktur)
        pisirmeler: Array.isArray(rest.pisirmeler) ? rest.pisirmeler : undefined,
        createdAt: rest.createdAt ?? now,
        updatedAt: rest.updatedAt ?? now
      })
      tarifEsle.set(id!, yeni)
      eklendi++
    }

    for (const p of data.plans ?? []) {
      const rid = tarifEsle.get(p.recipeId)
      if (!rid) continue
      const var_ = await lzDb.plans.where('date').equals(p.date).filter((x) => x.meal === p.meal && x.recipeId === rid).count()
      if (!var_) await lzDb.plans.add({ date: p.date, meal: p.meal, recipeId: rid, createdAt: p.createdAt ?? Date.now() })
    }

    const acik = new Set((await lzDb.shopping.toArray()).map((i) => i.text.toLocaleLowerCase('tr')))
    for (const i of data.shopping ?? []) {
      if (acik.has(i.text.toLocaleLowerCase('tr'))) continue
      const { id: _id, ...rest } = i
      await lzDb.shopping.add({ ...rest, recipeId: tarifEsle.get(rest.recipeId) ?? 0 })
    }
    // 1.0.309 Listeler: ayni adli liste atlanir; ogeler yeni kimliklere baglanir (koleksiyon eslemesi, digerleri ada gore)
    const mevcutListe = await lzDb.listeler.toArray()
    const s2 = (x: string) => x.trim().toLocaleLowerCase('tr')
    for (const l of data.listeler ?? []) {
      if (!l?.ad || mevcutListe.some((y) => s2(y.ad) === s2(l.ad))) continue
      const ogeler = []
      for (const o of l.ogeler ?? []) {
        let id: number | undefined
        if (o.tablo === 'koleksiyon') id = kolEsle.get(o.id)
        else if (o.tablo === 'recipes') id = (await lzDb.recipes.toArray()).find((r) => s2(r.title) === s2(o.ad))?.id
        else if (o.tablo === 'mekanlar') id = (await lzDb.mekanlar.toArray()).find((m) => s2(m.ad) === s2(o.ad))?.id
        else id = (await lzDb.dikkat.toArray()).find((d) => s2(d.ad) === s2(o.ad))?.id
        if (id) ogeler.push({ ...o, id })
      }
      const { id: _lid, ...kalan } = l
      await lzDb.listeler.add({ ...kalan, ogeler })
    }
    // 1.0.325 Fuarlar: ayni ad + ayni baslangic atlanir; yedekte takip edilen, telefondakinde edilmiyorsa takip acilir
    const mevcutFuar = await lzDb.fuarlar.toArray()
    for (const f of data.fuarlar ?? []) {
      if (!f?.ad || !f.baslangic) continue
      const var_ = mevcutFuar.find((y) => s2(y.ad) === s2(f.ad) && y.baslangic === f.baslangic)
      if (var_) {
        if (f.takip && !var_.takip) await lzDb.fuarlar.update(var_.id!, { takip: true })
        continue
      }
      const { id: _fid, ...fk } = f
      await lzDb.fuarlar.add(fk)
    }
    // 1.0.334 Kart kapakları: telefonda o kartın kapağı yoksa yedektekinden gelir (var olan değişmez)
    for (const k of data.kapaklar ?? []) {
      if (!k?.id || !k.foto) continue
      if (!(await lzDb.kapaklar.get(k.id))) await lzDb.kapaklar.put(k)
    }
  })
  return { eklendi, atlandi, mekan }
}

// OTOMATIK YEDEK: gunde bir kez telefonun Belgeler/MyLife klasorune yazilir (1.0.324 oncesi: Belgeler/LezzetRotasi; eskiler orada kalir, silinmez).
// Bu klasor uygulamaya ait degildir: uygulama silinse ya da verileri temizlense bile dosyalar kalir;
// geri yuklerken "Yedekten geri yukle" ile secilir. Bos veri yedeklenmez (iyi yedegin yerine gecmesin).
const KEY_OTO = 'lz-oto-yedek-son'
const OTO_KLASOR = 'MyLife'
const SAKLANAN = 10

export function sonOtomatikYedek(): { zaman: number; tarif: number; mekan: number } | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY_OTO) || 'null') as { zaman: number; tarif: number; mekan: number } | null
    return v && v.zaman ? v : null
  } catch {
    return null
  }
}

export async function otomatikYedek(zorla = false): Promise<string> {
  const { Capacitor } = await import('@capacitor/core')
  if (!Capacitor.isNativePlatform()) return 'Otomatik yedek yalnızca telefonda çalışır'
  const son = sonOtomatikYedek()
  if (!zorla && son && Date.now() - son.zaman < 20 * 3600 * 1000) return ''
  const recipes = await lzDb.recipes.toArray()
  const mekanlar = await lzDb.mekanlar.toArray()
  if (!recipes.length && !mekanlar.length) return 'Yedeklenecek veri yok'
  const data: LzBackup = {
    app: 'lezzet-defteri',
    version: 1,
    exportedAt: Date.now(),
    recipes,
    tables: await lzDb.sofralar.toArray(),
    plans: await lzDb.plans.toArray(),
    shopping: await lzDb.shopping.toArray(),
    diyet: await lzDb.diyet.toArray(),
    mekanlar,
    biletler: await lzDb.biletler.toArray(),
    dikkat: await lzDb.dikkat.toArray(),
    koleksiyon: await lzDb.koleksiyon.toArray(),
    listeler: await lzDb.listeler.toArray(),
    fuarlar: await lzDb.fuarlar.toArray(),
    kapaklar: await lzDb.kapaklar.toArray(),
    sabitIsaret: await lzDb.sabitIsaret.toArray(),
    sabitEklenen: await lzDb.sabitEklenen.toArray(),
    ayarlar: ayarlariOku()
  }
  const d = new Date()
  const iki = (n: number) => String(n).padStart(2, '0')
  const ad = `my-life-oto-${d.getFullYear()}-${iki(d.getMonth() + 1)}-${iki(d.getDate())}-${iki(d.getHours())}${iki(d.getMinutes())}.json`
  const { Filesystem, Directory } = await import('@capacitor/filesystem')
  const metin = JSON.stringify(data)
  await parcaliYaz(`${OTO_KLASOR}/${ad}`, Directory.Documents, metin)
  localStorage.setItem(KEY_OTO, JSON.stringify({ zaman: Date.now(), tarif: recipes.length, mekan: mekanlar.length }))
  // Eskileri temizle (son 10 gun kalir)
  try {
    const l = await Filesystem.readdir({ path: OTO_KLASOR, directory: Directory.Documents })
    const eski = l.files.map((f) => f.name).filter((n) => /^my-life-oto-.*\.json$/.test(n)).sort().slice(0, -SAKLANAN)
    for (const n of eski) await Filesystem.deleteFile({ path: `${OTO_KLASOR}/${n}`, directory: Directory.Documents })
  } catch {
    /* temizlenemezse sorun degil */
  }
  return `✓ Yedeklendi: ${recipes.length} tarif, ${mekanlar.length} mekan, ${data.koleksiyon?.length ?? 0} diğer kayıt · ${yedekBoyutu(metin)} (Belgeler/${OTO_KLASOR}/${ad})`
}

// Telefonda hic tarif yoksa (veri kaybi / yeni kurulum) tarif sitesindeki yedek kendiliginden yuklenir.
// Bir kez denenir; kullanici sonradan tarifleri silerse tekrar yuklenmez.
const KEY_SITE_GERI = 'lz-site-geri-yuklendi'
export async function sitedenGeriYukle(): Promise<number> {
  try {
    if (localStorage.getItem(KEY_SITE_GERI)) return 0
    if ((await lzDb.recipes.count()) > 0) return 0
    const { tarifDeposu } = await import('./cookidoo')
    const [sahip, depo] = tarifDeposu().split('/')
    const url = `https://${sahip}.github.io/${depo}/yedek/tarifler-yedek.json?t=${Date.now()}`
    let metin = ''
    const { Capacitor, CapacitorHttp } = await import('@capacitor/core')
    if (Capacitor.isNativePlatform()) {
      const r = await CapacitorHttp.get({ url, responseType: 'text' })
      if (r.status !== 200) return 0
      metin = typeof r.data === 'string' ? r.data : JSON.stringify(r.data)
    } else {
      const r = await fetch(url)
      if (!r.ok) return 0
      metin = await r.text()
    }
    const s = await restoreBackup(new File([metin], 'tarifler-yedek.json', { type: 'application/json' }))
    localStorage.setItem(KEY_SITE_GERI, String(Date.now()))
    return s.eklendi
  } catch {
    return 0
  }
}
