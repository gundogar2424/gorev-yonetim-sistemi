// YAPAY ZEKA ILE TARIF AYIKLAMA (istege bagli).
//
// Sosyal medya aciklamalari daginik olur (emoji, hashtag, "tarif yorumlarda"...).
// API anahtari girildiyse metin secili yapay zekaya (Claude ya da Gemini) gonderilir ve duzenli bir tarif
// (baslik, malzemeler, adimlar, sure, porsiyon, etiketler) olarak geri alinir.
// Anahtar YALNIZCA bu cihazda (localStorage) saklanir, yedege yazilmaz.
import type { LzDraft } from '../types'

// Iki saglayici: Claude (ucretli, kullandikca) ve Google Gemini (gunluk
// ucretsiz kullanim hakki var; ayrica videoyu dogrudan izleyip dinleyebilir).
export type Saglayici = 'claude' | 'gemini'
const KEY_SAGLAYICI = 'lz-saglayici'
const KEY_ANAHTAR: Record<Saglayici, string> = { claude: 'lz-api-key', gemini: 'lz-gemini-key' }
const KEY_MODEL: Record<Saglayici, string> = { claude: 'lz-model', gemini: 'lz-gemini-model' }
export const VARSAYILAN_MODEL: Record<Saglayici, string> = { claude: 'claude-sonnet-5', gemini: 'gemini-flash-latest' }

function oku(k: string): string {
  try {
    return localStorage.getItem(k) ?? ''
  } catch {
    return ''
  }
}
function yaz(k: string, v: string): void {
  try {
    if (v) localStorage.setItem(k, v)
    else localStorage.removeItem(k)
  } catch {
    /* yok say */
  }
}

export function saglayici(): Saglayici {
  const v = oku(KEY_SAGLAYICI)
  if (v === 'claude' || v === 'gemini') return v
  // Eski kurulumda Claude anahtari varsa Claude, yoksa ucretsiz Gemini
  return oku(KEY_ANAHTAR.claude) ? 'claude' : 'gemini'
}
export function saglayiciKaydet(v: Saglayici): void {
  yaz(KEY_SAGLAYICI, v)
}
export function anahtarOku(s: Saglayici): string {
  return oku(KEY_ANAHTAR[s])
}
// Kopyalarken gelen gorunmez karakterleri, bosluklari ve tirnaklari temizler
export function anahtarTemizle(v: string): string {
  return v.replace(/[\s\u200B-\u200D\uFEFF"'`]/g, '')
}
// Anahtar yarim kopyalanmis mi? (Google ekraninda anahtar "…" ile kisaltilarak gosterilir)
export function anahtarSorunu(s: Saglayici, v: string): string {
  const k = anahtarTemizle(v)
  if (!k) return ''
  if (/…|\.\.\./.test(k)) return 'Anahtar yarım kopyalanmış (sonunda “…” var). Google sayfasında anahtarın yanındaki KOPYALA simgesine basıp tekrar yapıştır.'
  if (s === 'gemini' && k.length < 35) return `Anahtar çok kısa (${k.length} karakter); eksik kopyalanmış olabilir. Google sayfasındaki kopyala simgesiyle tekrar kopyala.`
  if (s === 'claude' && !k.startsWith('sk-ant-')) return 'Claude anahtarı “sk-ant-” ile başlar; yanlış anahtar yapıştırılmış olabilir.'
  return ''
}
export function anahtarKaydet(s: Saglayici, v: string): void {
  yaz(KEY_ANAHTAR[s], anahtarTemizle(v))
}
export function modelOku(s: Saglayici): string {
  return oku(KEY_MODEL[s]) || VARSAYILAN_MODEL[s]
}
export function modelYaz(s: Saglayici, v: string): void {
  yaz(KEY_MODEL[s], v.trim() && v.trim() !== VARSAYILAN_MODEL[s] ? v.trim() : '')
}

// Secili saglayicinin anahtari (bos = yapay zeka kapali)
export function apiAnahtari(): string {
  return anahtarOku(saglayici())
}
export function modelAdi(): string {
  return modelOku(saglayici())
}
export function aiAdi(): string {
  return saglayici() === 'gemini' ? 'Gemini' : 'Claude'
}

export const ETIKETLER = [
  'Kahvaltılık',
  'Çorba',
  'Ana Yemek',
  'Akşam Yemeği',
  'Zeytinyağlı',
  'Salata',
  'Hamur İşi',
  'Tatlı',
  'Aperatif',
  'İçecek',
  'Pratik',
  'Sağlıklı'
]

const SEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['is_recipe', 'title', 'servings', 'minutes', 'ingredients', 'steps', 'notes', 'tags'],
  properties: {
    is_recipe: { type: 'boolean', description: 'İçerikte EVDE YAPILIŞI anlatılan bir yemek tarifi var mı? Restoran/kafe/mekan tanıtımı, mekan önerisi ya da dışarıda yemek yeme videosuysa false' },
    title: { type: 'string', description: 'Kısa, doğal Türkçe tarif adı (emoji/hashtag yok)' },
    servings: { type: 'integer', description: 'Kaç kişilik; belirtilmemişse 0' },
    minutes: { type: 'integer', description: 'Toplam hazırlık+pişirme süresi (dk); belirtilmemişse makul tahmin, bilinmiyorsa 0' },
    ingredients: {
      type: 'array',
      items: { type: 'string' },
      description: 'Her malzeme ayrı satır, miktar başta: "2 su bardağı un". Tarif bölümlüyse (alt katman, hamur, sos, krema…) bölüm adını başa yaz: "Alt katman: 1 su bardağı yulaf"'
    },
    steps: { type: 'array', items: { type: 'string' }, description: 'Yapılış adımları, her biri tek kısa paragraf. "Alt katman malzemelerini karıştırın" gibi toplu ifade yerine o adımda kullanılan malzemeleri adıyla yaz (ör. "Yulaf, süt ve hurmayı karıştırın")' },
    notes: { type: 'string', description: 'Püf noktaları / servis önerisi; yoksa boş' },
    tags: { type: 'array', items: { type: 'string', enum: ETIKETLER }, description: 'En fazla 3 uygun etiket' }
  }
}

// Tek paylasimda birden cok tarif (ör. "5 proteinli tatli" kaydirmali gonderi): ilki ana alanlarda, digerleri burada
const SEMA_COKLU = {
  ...SEMA,
  required: [...SEMA.required, 'diger_tarifler'],
  properties: {
    ...SEMA.properties,
    diger_tarifler: {
      type: 'array',
      description: 'Paylaşımda BİRDEN ÇOK AYRI tarif varsa ana alanlara yazdığın dışındakiler (en fazla 9); tek tarifse boş liste',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'servings', 'minutes', 'ingredients', 'steps', 'notes'],
        properties: {
          title: { type: 'string' },
          servings: { type: 'integer' },
          minutes: { type: 'integer' },
          ingredients: { type: 'array', items: { type: 'string' } },
          steps: { type: 'array', items: { type: 'string' } },
          notes: { type: 'string' }
        }
      }
    }
  }
}

// Icerik parcalari saglayicidan bagimsiz tutulur, gonderirken cevrilir.
export type Parca =
  | { type: 'text'; text: string }
  | { type: 'image'; mime: string; data: string } // base64
  | { type: 'video'; mime: string; data: string; dusuk?: boolean } // yalnizca Gemini; dusuk: dusuk cozunurluk (≈3 kat ucuz)
  | { type: 'audio'; mime: string; data: string } // yalnizca Gemini
  | { type: 'youtube'; url: string; dusuk?: boolean } // yalnizca Gemini

function hataMetni(status: number, govde: string): string {
  const ad = aiAdi()
  if (status === 400 && /API key|API_KEY/i.test(govde)) return `${ad} API anahtarı geçersiz. Ayarlar’dan kontrol et.`
  if (status === 401)
    return `${ad} anahtarı geçersiz bulundu. Anahtar eksik kopyalanmış olabilir: Google sayfasında anahtarın yanındaki KOPYALA simgesine basıp yeniden yapıştır; olmazsa yeni anahtar oluştur.`
  if (status === 403) return `${ad} anahtarının bu modele erişimi yok ya da bakiye yetersiz.`
  if (status === 402 || /prepayment credits|credits are depleted|insufficient.*(credit|balance)/i.test(govde))
    return saglayici() === 'gemini'
      ? 'Gemini ön ödemeli kredin bitti. Uygulamada sorun yok; kredi yükleyince devam eder: ai.studio/projects → projen → Faturalandırma (Billing) → kredi ekle. İstersen otomatik yüklemeyi aç.'
      : 'Claude hesabındaki bakiye bitti; console.anthropic.com → Billing’den bakiye yükle.'
  if (status === 404) return `Model bulunamadı (${modelAdi()}). Ayarlar’dan modeli değiştir.`
  if (status === 429) {
    // Google'in kendi aciklamasi da gosterilir (hangi sinir: dakikalik, gunluk, harcama limiti…)
    let ham = ''
    try {
      ham = ((JSON.parse(govde) as { error?: { message?: string } }).error?.message ?? '').split('\n')[0].slice(0, 220)
    } catch {
      /* duz metin */
    }
    if (/spend|spending cap|budget/i.test(ham)) return `Google projendeki harcama sınırına ulaşıldı; aistudio.google.com → projen → Faturalandırma’dan sınırı artır. (Google: ${ham})`
    return (saglayici() === 'gemini'
      ? /PerDay|per day|daily/i.test(govde)
        ? 'Google’ın bugünkü Gemini sınırı doldu (tüm modellerde denendi). Yarın kendiliğinden açılır; beklemek istemezsen aistudio.google.com’da projene faturalandırma (ücretli katman) ekle.'
        : 'Gemini şu an çok sık istek aldı (dakikalık sınır). Bir dakika sonra “Tekrar dene”ye bas.'
      : 'Şu an istek sınırındasın; birazdan tekrar dene.') + (ham ? ` (Google: ${ham})` : '')
  }
  if (status === 529 || status >= 500) return `${ad} şu an yoğun; birazdan tekrar dene.`
  return `İstek reddedildi (${status}). ${govde.slice(0, 160)}`
}

async function gonder(url: string, headers: Record<string, string>, body: unknown): Promise<{ status: number; ok: boolean; govde: string }> {
  let r: Response | null = null
  const govdeMetni = JSON.stringify(body)
  // Baglanti koparsa (mobil veri, uzun yukleme) bir kez daha dene
  for (let i = 0; i < 2 && !r; i++) {
    try {
      r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: govdeMetni })
    } catch {
      if (i === 0) await new Promise((res) => setTimeout(res, 1500))
    }
  }
  if (!r) {
    const mb = govdeMetni.length / 1024 / 1024
    throw new Error(
      mb > 15
        ? `Gönderilen veri çok büyük (${mb.toFixed(0)} MB) olduğu için bağlantı koptu.`
        : 'Yapay zekaya bağlanılamadı. İnternet bağlantını kontrol et.'
    )
  }
  return { status: r.status, ok: r.ok, govde: await r.text() }
}

function jsonCoz<T>(text: string, kesildi: boolean): T {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '')
  try {
    return JSON.parse(t) as T
  } catch {
    // Arama sonucu gibi metinle karisik cevapta JSON nesnesini ayikla
    const a = t.indexOf('{')
    const b = t.lastIndexOf('}')
    if (a >= 0 && b > a) {
      try {
        return JSON.parse(t.slice(a, b + 1)) as T
      } catch {
        /* asagida */
      }
    }
    throw new Error(kesildi ? 'Yanıt çok uzun, yarıda kesildi.' : 'Yapay zeka yanıtı okunamadı.')
  }
}

async function claudeCagri<T>(system: string, parcalar: Parca[], schema: object, maxTokens: number): Promise<T> {
  const content = parcalar
    .map((p) =>
      p.type === 'text'
        ? { type: 'text', text: p.text }
        : p.type === 'image'
          ? { type: 'image', source: { type: 'base64', media_type: p.mime, data: p.data } }
          : null
    )
    .filter(Boolean)
  const r = await gonder(
    'https://api.anthropic.com/v1/messages',
    { 'x-api-key': apiAnahtari(), 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
    {
      model: modelAdi(),
      max_tokens: maxTokens,
      thinking: { type: 'disabled' },
      output_config: { format: { type: 'json_schema', schema } },
      system,
      messages: [{ role: 'user', content }]
    }
  )
  if (!r.ok) throw new Error(hataMetni(r.status, r.govde))
  let json: { content?: { type: string; text?: string }[]; stop_reason?: string }
  try {
    json = JSON.parse(r.govde)
  } catch {
    throw new Error('Yapay zekadan anlaşılmayan bir yanıt geldi.')
  }
  return jsonCoz<T>(json.content?.find((c) => c.type === 'text')?.text ?? '', json.stop_reason === 'max_tokens')
}

const GEMINI_KOK = 'https://generativelanguage.googleapis.com/v1beta'
const KEY_GEMINI_OTO = 'lz-gemini-model-oto'

function anahtarHatasi(r: { status: number; govde: string }): boolean {
  return (r.status === 400 || r.status === 401 || r.status === 403) && /API key|API_KEY|UNAUTHENTICATED|PERMISSION_DENIED|credential/i.test(r.govde)
}

// Anahtar once basliktan (x-goog-api-key) gonderilir; reddedilirse adresin
// sonunda (?key=) denenir. Google'in yeni "AQ." bicimli anahtarlari ile eski
// "AIza" anahtarlari ikisinden birinde mutlaka kabul edilir.
async function geminiGonder(yol: string, body: unknown): Promise<{ status: number; ok: boolean; govde: string }> {
  const anahtar = apiAnahtari()
  let r = await gonder(`${GEMINI_KOK}/${yol}`, { 'x-goog-api-key': anahtar }, body)
  if (anahtarHatasi(r)) {
    const r2 = await gonder(`${GEMINI_KOK}/${yol}${yol.includes('?') ? '&' : '?'}key=${encodeURIComponent(anahtar)}`, {}, body)
    if (!anahtarHatasi(r2)) r = r2
  }
  return r
}

// Secilen model bu anahtarla yoksa (404) anahtarin erisebildigi modeller
// listelenir ve en yeni "flash" modeli kendiliginden secilir.
async function geminiModelBul(haric: string[] = [], liteDahil = false): Promise<string> {
  const anahtar = apiAnahtari()
  const dene = async (h: Record<string, string>, q: string) => {
    try {
      const r = await fetch(`${GEMINI_KOK}/models?pageSize=200${q}`, { headers: h })
      return r.ok ? ((await r.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] }) : null
    } catch {
      return null
    }
  }
  const j = (await dene({ 'x-goog-api-key': anahtar }, '')) ?? (await dene({}, `&key=${encodeURIComponent(anahtar)}`))
  const adlar = (j?.models ?? [])
    .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
    .map((m) => m.name.replace(/^models\//, ''))
    .filter((n) => /flash/.test(n) && !/image|tts|audio|live|embedding|thinking-exp/.test(n))
    .filter((n) => (liteDahil ? true : !/lite/.test(n)) && !haric.includes(n))
  const surum = (n: string) => Number(n.match(/(\d+(?:\.\d+)?)/)?.[1] ?? 0)
  adlar.sort((x, y) => surum(y) - surum(x) || Number(/preview|exp/.test(x)) - Number(/preview|exp/.test(y)))
  return adlar[0] ?? ''
}

// --- MALIYET KONTROLU ---------------------------------------------------------
const HAFIF_MODEL = 'gemini-flash-lite-latest'
const KEY_TASARRUF = 'lz-tasarruf'
const KEY_KULLANIM = 'lz-kullanim'
const KEY_SINIR = 'lz-gunluk-sinir'

export function tasarrufModu(): boolean {
  return oku(KEY_TASARRUF) !== '0'
}
export function tasarrufModuAyarla(v: boolean): void {
  yaz(KEY_TASARRUF, v ? '1' : '0')
}
export function gunlukSinir(): number {
  const n = Number(oku(KEY_SINIR))
  return Number.isFinite(n) && n > 0 ? n : 100
}
export function gunlukSinirAyarla(n: number): void {
  yaz(KEY_SINIR, String(Math.max(5, Math.round(n))))
}

type KullanimVerisi = { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number }
export interface Kullanim {
  gun: string
  ay: string
  bugun: { istek: number; girdi: number; cikti: number; arama: number; tl?: number }
  buAy: { istek: number; girdi: number; cikti: number; arama: number; tl?: number }
}
// Yaklasik tutar: Google'in 1 milyon birim (token) fiyatlari (USD, girdi/cikti) ve dolar kuru.
// Kesin tutar degil; Google aramasinin ayrica ucreti (ucretsiz kotayi asinca) dahil degil.
const DOLAR_TL = 42
// Google aramali (grounding) her istek ayrica ucretlidir (~35 $ / 1000 istek); Google'in fatura sayfasiyla karsilastirinca
// asil fark buradan geliyordu. Gecmis kayitlar da dogru ciksin diye tutara gosterirken eklenir.
const ARAMA_USD = 0.035
export function tahminiTl(b: { tl?: number; arama: number }): { toplam: number; arama: number } {
  const arama = b.arama * ARAMA_USD * DOLAR_TL
  return { toplam: (b.tl ?? 0) + arama, arama }
}
function birimFiyat(model: string): [number, number] {
  if (/lite/.test(model)) return [0.1, 0.4]
  if (/pro/.test(model)) return [2, 12]
  if (/2\.0/.test(model)) return [0.1, 0.4]
  if (/2\.5/.test(model)) return [0.3, 2.5]
  return [0.5, 3] // gemini-flash-latest / 3.x flash
}
function bugunAnahtari(): { gun: string; ay: string } {
  const d = new Date()
  const ay = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  return { gun: `${ay}-${String(d.getDate()).padStart(2, '0')}`, ay }
}
export function kullanimOku(): Kullanim {
  const { gun, ay } = bugunAnahtari()
  const bos = { istek: 0, girdi: 0, cikti: 0, arama: 0 }
  let k: Kullanim = { gun, ay, bugun: { ...bos }, buAy: { ...bos } }
  try {
    const v = JSON.parse(oku(KEY_KULLANIM) || 'null') as Kullanim | null
    if (v) k = v
  } catch {
    /* yok */
  }
  if (k.ay !== ay) k = { ...k, ay, buAy: { ...bos } }
  if (k.gun !== gun) k = { ...k, gun, bugun: { ...bos } }
  return k
}
function kullanimEkle(u: KullanimVerisi | undefined, arama: boolean, model: string): void {
  const k = kullanimOku()
  const girdi = u?.promptTokenCount ?? 0
  const cikti = (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0)
  const [fg, fc] = birimFiyat(model)
  const tl = ((girdi * fg + cikti * fc) / 1e6) * DOLAR_TL
  for (const b of [k.bugun, k.buAy]) {
    b.tl = (b.tl ?? 0) + tl
    b.istek++
    b.girdi += girdi
    b.cikti += cikti
    if (arama) b.arama++
  }
  yaz(KEY_KULLANIM, JSON.stringify(k))
}
function gunlukSinirKontrol(): void {
  if (kullanimOku().bugun.istek >= gunlukSinir())
    throw new Error(`Bugünkü yapay zeka sınırı (${gunlukSinir()} istek) doldu; yarın devam eder. Gerekirse Ayarlar → Harcama kontrolü’nden artır.`)
}

// Gemini 2.5: dusunme butcesi 0 (kapali); Gemini 3 ve "-latest" takma adlari: en dusuk seviye
function dusunmeAyari(model: string): Record<string, unknown> {
  return /2\.5|2\.0/.test(model) && !/pro/.test(model) ? { thinkingBudget: 0 } : { thinkingLevel: 'low' }
}

async function geminiCagri<T>(system: string, parcalar: Parca[], schema: object, maxTokens: number, arama = false): Promise<T> {
  const parts = parcalar.map((p) =>
    p.type === 'text'
      ? { text: p.text }
      : p.type === 'youtube'
        ? { file_data: { file_uri: p.url, mime_type: 'video/*' } }
        : { inline_data: { mime_type: p.mime, data: p.data } }
  )
  // arama: Google aramasiyla desteklenen cevap (mekan adresi bulmak gibi); bu
  // durumda JSON modu kullanilamaz, sema metinle tarif edilir.
  let dusunmeKis = true
  // Mekan bulmak icin videoyu dusuk cozunurlukte izlemek yeter (tabela/ad okunur, ≈3 kat az birim)
  let dusukCozunurluk = parcalar.some((p) => (p.type === 'video' || p.type === 'youtube') && p.dusuk)
  const govde = (semaIle0: boolean) => {
    const semaIle = semaIle0 && !arama
    return {
      system_instruction: { parts: [{ text: semaIle ? system : `${system}\n\nYanıtı YALNIZCA şu JSON şemasına uyan tek bir JSON nesnesi olarak ver:\n${JSON.stringify(schema)}` }] },
      contents: [{ role: 'user', parts }],
      ...(arama ? { tools: [{ google_search: {} }] } : {}),
      generationConfig: {
        // Yeni Gemini modelleri cevaptan once "dusunur" ve bu da bu tavandan yer;
        // dar tavan cevabi yarida keser. Bu yuzden genis tutulur.
        maxOutputTokens: Math.max(maxTokens * 4, 8192),
        // MALIYET: modelin cevaptan once "dusunmesi" en pahali kalemdir (cikti olarak ucretlenir);
        // bu isler (tarif ayiklama, eslestirme) icin dusunme kapatilir / en aza indirilir.
        ...(dusunmeKis ? { thinkingConfig: dusunmeAyari(model) } : {}),
        ...(dusukCozunurluk ? { mediaResolution: 'MEDIA_RESOLUTION_LOW' } : {}),
        ...(arama ? {} : { responseMimeType: 'application/json' }),
        ...(semaIle ? { responseJsonSchema: schema } : {})
      }
    }
  }

  const asilModel = oku(KEY_GEMINI_OTO) && !oku(KEY_MODEL.gemini) ? oku(KEY_GEMINI_OTO) : modelAdi()
  // TASARRUF: video/ses ve Google aramasi gerektirmeyen isler en ucuz modele (Flash-Lite) gider
  const hafif = tasarrufModu() && !arama && !parcalar.some((p) => p.type === 'video' || p.type === 'youtube' || p.type === 'audio') && /^(|gemini-flash-latest|gemini-[\d.]+-flash)$/.test(oku(KEY_MODEL.gemini).trim())
  let model = hafif ? HAFIF_MODEL : asilModel
  gunlukSinirKontrol()
  const cagir = (semaIle: boolean) => geminiGonder(`models/${encodeURIComponent(model)}:generateContent`, govde(semaIle))
  let r = await cagir(true)
  // Ucuz model bu anahtarda yoksa normal modelle devam
  if (hafif && r.status === 404) {
    model = asilModel
    r = await cagir(true)
  }
  // Model dusunme ayarini kabul etmezse ayarsiz tekrar dene
  if (r.status === 400 && /thinking/i.test(r.govde) && !anahtarHatasi(r)) {
    dusunmeKis = false
    r = await cagir(true)
  }
  if (r.status === 400 && /resolution/i.test(r.govde) && !anahtarHatasi(r)) {
    dusukCozunurluk = false
    r = await cagir(true)
  }
  // "Su an yogun" (503/500/429-kaynak tukendi): biraz bekleyip tekrar dene,
  // olmazsa baska bir flash modeline gec (yogunluk genelde tek modelde olur).
  const yogun = (x: { status: number; govde: string }) =>
    x.status === 503 || x.status === 500 || x.status === 529 || (x.status === 429 && /overload|high demand|RESOURCE_EXHAUSTED.*model/i.test(x.govde))
  for (let i = 0; i < 2 && yogun(r); i++) {
    await new Promise((res) => setTimeout(res, 2000 * (i + 1)))
    r = await cagir(true)
  }
  if (yogun(r)) {
    // Yogunluk genelde tek modelde olur: once anahtarin listesindeki diger
    // flash modelleri, sonra bilinen yedekler (lite modeller daha az yogundur).
    const liste = new Set<string>()
    for (let i = 0; i < 3; i++) {
      const b = await geminiModelBul([model, ...liste], true)
      if (!b) break
      liste.add(b)
    }
    for (const y of ['gemini-2.5-flash', 'gemini-flash-lite-latest', 'gemini-2.5-flash-lite', 'gemini-2.0-flash']) liste.add(y)
    liste.delete(model)
    const asil = model
    for (const aday of liste) {
      model = aday
      const r2 = await cagir(true)
      if (r2.status === 404) continue // bu anahtarla yok, siradakine gec
      r = r2
      if (!yogun(r)) break
      await new Promise((res) => setTimeout(res, 1500))
    }
    if (!r.ok) model = asil
    if (yogun(r)) {
      // Hepsi yogunsa son bir kez uzun bekleyip asil modeli dene
      await new Promise((res) => setTimeout(res, 8000))
      r = await cagir(true)
    }
  }
  // Kota (429, yogunluk degil): dakikalik sinir icin biraz bekleyip tekrar; olmazsa diger modeller
  // (Google'in sinirlari model basina: biri dolunca digeri genelde calisir)
  const kota = (x: { status: number; govde: string }) => x.status === 429 && !yogun(x)
  if (kota(r)) {
    if (!/PerDay|per day|daily/i.test(r.govde)) {
      await new Promise((res) => setTimeout(res, 25000))
      r = await cagir(true)
    }
    if (kota(r)) {
      const asil = model
      for (const aday of ['gemini-flash-lite-latest', 'gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.0-flash'].filter((x) => x !== model)) {
        model = aday
        const r2 = await cagir(true)
        if (r2.status === 404 || kota(r2)) continue
        r = r2
        break
      }
      if (!r.ok) model = asil
    }
  }
  if (r.status === 404) {
    const bulunan = await geminiModelBul()
    if (bulunan && bulunan !== model) {
      model = bulunan
      yaz(KEY_GEMINI_OTO, bulunan)
      r = await cagir(true)
    }
  }
  // Sema alanini desteklemeyen bir model secildiyse semayi metinle tarif edip tekrar dene
  if (r.status === 400 && /responseJsonSchema|response_json_schema|schema/i.test(r.govde) && !anahtarHatasi(r)) {
    r = await cagir(false)
  }
  if (r.ok) sonGeminiModeli = model
  if (!r.ok) {
    let ayrinti = ''
    try {
      ayrinti = (JSON.parse(r.govde) as { error?: { message?: string } }).error?.message ?? ''
    } catch {
      /* yok */
    }
    throw new Error(`${hataMetni(r.status, r.govde)}${ayrinti && r.status !== 429 && r.status !== 402 ? ` [Google: ${ayrinti.slice(0, 140)}]` : ''}`)
  }
  let json: { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[]; promptFeedback?: { blockReason?: string } }
  try {
    json = JSON.parse(r.govde)
  } catch {
    throw new Error('Yapay zekadan anlaşılmayan bir yanıt geldi.')
  }
  kullanimEkle((json as { usageMetadata?: KullanimVerisi }).usageMetadata, arama, model)
  const aday = json.candidates?.[0]
  if (!aday) throw new Error(json.promptFeedback?.blockReason ? 'Gemini bu içeriği işlemeyi reddetti.' : 'Gemini boş yanıt verdi.')
  const text = (aday.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('')
  return jsonCoz<T>(text, aday.finishReason === 'MAX_TOKENS')
}

let sonGeminiModeli = ''
// Hangi Gemini modelinin kullanildigi (Ayarlar'da gosterilir)
export function geminiEtkinModel(): string {
  if (sonGeminiModeli) return sonGeminiModeli
  return oku(KEY_GEMINI_OTO) && !oku(KEY_MODEL.gemini) ? oku(KEY_GEMINI_OTO) : modelOku('gemini')
}

// Yapilandirilmis cagri: secili saglayiciya gider, yanit JSON olarak cozulur.
async function jsonCagri<T>(system: string, content: string | Parca[], schema: object, maxTokens = 4000, arama = false): Promise<T> {
  if (!apiAnahtari()) throw new Error('Yapay zeka için Ayarlar’dan API anahtarı gir.')
  const parcalar: Parca[] = typeof content === 'string' ? [{ type: 'text', text: content }] : content
  if (saglayici() !== 'gemini') return claudeCagri<T>(system, parcalar, schema, maxTokens)
  if (arama) {
    // Google aramasi bu modelde/anahtarda calismazsa aramasiz dene
    try {
      return await geminiCagri<T>(system, parcalar, schema, maxTokens, true)
    } catch (e) {
      if (/anahtar|API key|kota|limit/i.test((e as Error).message)) throw e
    }
  }
  return geminiCagri<T>(system, parcalar, schema, maxTokens)
}

interface TarifJson {
  is_recipe: boolean
  title: string
  servings: number
  minutes: number
  ingredients: string[]
  steps: string[]
  notes: string
  tags: string[]
  diger_tarifler?: { title: string; servings: number; minutes: number; ingredients: string[]; steps: string[]; notes: string }[]
}

// Paylasimda tarif yoksa (ör. bir mekan tanitimi) bu hata atilir; cagiran mekan olarak dener.
export class TarifYokHatasi extends Error {
  // Toplanan video parcalari: mekan aranirken video yeniden indirilmesin
  parca?: VideoParcalari
  kapak?: string
  constructor() {
    super('Burada bir tarif bulunamadı.')
    this.name = 'TarifYokHatasi'
  }
}

// Ayni paylasimdaki diger tarifler (yalnizca malzemesi ve yapilisi olanlar)
export type EkTarif = Pick<LzDraft, 'title' | 'servings' | 'minutes' | 'ingredients' | 'steps' | 'notes'>
function tarifeCevir(v: TarifJson): Partial<LzDraft> & { ekler?: EkTarif[] } {
  // Tarif degil (ör. mekan tanitimi): yapilis adimi yoksa ya da malzeme yok denecek kadar azsa
  if (!v.is_recipe && (!v.ingredients?.length || !v.steps?.length)) throw new TarifYokHatasi()
  const ekler = (Array.isArray(v.diger_tarifler) ? v.diger_tarifler : [])
    .map((d) => ({
      title: String(d.title ?? '').trim(),
      servings: Number(d.servings) || 0,
      minutes: Number(d.minutes) || 0,
      ingredients: (d.ingredients ?? []).map((x) => String(x).trim()).filter(Boolean),
      steps: (d.steps ?? []).map((x) => String(x).trim()).filter(Boolean),
      notes: String(d.notes ?? '').trim()
    }))
    .filter((d) => d.title && d.ingredients.length && d.steps.length)
    .slice(0, 9)
  return {
    ...(ekler.length ? { ekler } : {}),
    title: v.title,
    servings: v.servings || 0,
    minutes: v.minutes || 0,
    ingredients: v.ingredients ?? [],
    steps: v.steps ?? [],
    notes: v.notes ?? '',
    tags: (v.tags ?? []).slice(0, 3)
  }
}

const MEKAN_KURALI =
  'Paylaşım bir restoran, kafe, pastane, kebapçı gibi bir yeme-içme MEKANININ tanıtımı ya da mekan önerisiyse (evde yapılış tarifi yoksa) ' +
  'is_recipe false döndür ve mekanın yemeğinden tarif UYDURMA. '

const AYIKLA_SISTEM =
  MEKAN_KURALI +
  'BİRDEN ÇOK TARİF: Paylaşımda (özellikle kaydırmalı gönderilerde her görselde ayrı bir tarif) birden çok AYRI tarif varsa ilkini ana alanlara, ' +
  'diğerlerini diger_tarifler’e kendi malzeme ve yapılışlarıyla yaz; tek tarifse diger_tarifler boş. ' +
  'Sen bir tarif editörüsün. Sosyal medya paylaşımı, web sayfası ya da fotoğraftan gelen dağınık içerikten ' +
  'yemek tarifini çıkarıp düzenli Türkçe tarif olarak döndürürsün. İçerikte olmayan malzeme UYDURMA ve ' +
  'yemeğin adından yola çıkarak "genelde konur" diye malzeme EKLEME; yalnızca içerikte geçenleri yaz. ' +
  'Etin türünü içerikte söylendiği/göründüğü gibi yaz (tavuk göğsü, tavuk kıyması, dana kıyma, kuzu…); ' +
  'tavuğu "kıyma", kıymayı "tavuk" yapma, emin değilsen türü tahmin etme. ' +
  'Miktar yazmıyorsa yalnızca malzeme adını yaz. Emoji, hashtag, "kaydet/beğen/takip et" gibi ' +
  'ifadeleri at. Adımlar yoksa ama malzemeler varsa, malzemelerden anlaşılan yapılışı kısa ' +
  've makul biçimde yaz. İçerik başka dildeyse Türkçeye çevir. ' +
  'ÖLÇÜLER: Yabancı ölçüleri Türk mutfağında kullanılan ölçülere çevir ve orijinalini parantezde bırak. ' +
  'Çeviri tablosu: 1 cup (240 ml) = 1 su bardağı + 2 yemek kaşığı (Türk su bardağı 200 ml; 1/2 cup ≈ yarım su bardağından biraz fazla); ' +
  '1 tablespoon/tbsp (15 ml) = 1 yemek kaşığı; 1 teaspoon/tsp (5 ml) = 1 TATLI kaşığı (Türk çay kaşığı ~2,5 ml, tsp ile karıştırma: 1/2 tsp = 1 çay kaşığı); ' +
  '1 oz = 28 gr; 1 lb = 450 gr; 1 fl oz = 30 ml; 1 stick tereyağı = 113 gr; 1 quart ≈ 950 ml; 1 inch = 2,5 cm; ' +
  'fırın °F → °C (325°F=160°C, 350°F=180°C, 375°F=190°C, 400°F=200°C, 425°F=220°C, 450°F=230°C). ' +
  'Unda, şekerde gibi kuru malzemelerde gram da verilmişse gramı kullan. Örnek: "1 su bardağı + 2 yemek kaşığı un (1 cup)", ' +
  '"1 tatlı kaşığı kabartma tozu (1 tsp)", "Fırını 180°C’ye ısıt (350°F)". Zaten Türk ölçüsüyse olduğu gibi bırak.'

export async function aiIleAyikla(metin: string, ipucuBaslik = ''): Promise<Partial<LzDraft>> {
  const v = await jsonCagri<TarifJson>(
    AYIKLA_SISTEM,
    `${ipucuBaslik ? `Paylaşım başlığı: ${ipucuBaslik}\n\n` : ''}Metin:\n"""\n${metin.slice(0, 12000)}\n"""`,
    SEMA_COKLU
  )
  return tarifeCevir(v)
}

// FOTOGRAFTAN TARIF: yemek kitabi sayfasi, el yazisi defter, ekran goruntusu.
export async function aiFotograftan(dataUri: string): Promise<Partial<LzDraft>> {
  const m = dataUri.match(/^data:(image\/[a-z+]+);base64,(.+)$/)
  if (!m) throw new Error('Fotoğraf okunamadı.')
  const v = await jsonCagri<TarifJson>(
    AYIKLA_SISTEM + ' Fotoğraf bir yemek kitabı sayfası, el yazısı tarif ya da ekran görüntüsü olabilir; yazıyı dikkatle oku.',
    [
      { type: 'image', mime: m[1], data: m[2] },
      { type: 'text', text: 'Bu fotoğraftaki tarifi çıkar. Fotoğrafta yalnızca bir yemek görünüyorsa (yazı yoksa), o yemeğin makul bir tarifini yaz.' }
    ],
    SEMA_COKLU
  )
  return tarifeCevir(v)
}

// VIDEODAN TARIF: aciklama + altyazi + konusma dokumu + ekrandan kareler birlikte.
export interface VideoParcalari {
  baslik: string
  aciklama: string
  altyazi: string // YouTube altyazisi
  konusma: string // Videodaki konusmanin yaziya dokumu (cihazda)
  kareler: string[] // data:image/jpeg;base64,...
  video?: { mime: string; data: string } // Videonun kendisi (yalnizca Gemini; sesi ve goruntuyu birlikte anlar)
  ses?: { mime: string; data: string } // Buyuk videolarda yalnizca ses (yalnizca Gemini dinler)
  youtube?: string // YouTube adresi (yalnizca Gemini videoyu dogrudan izleyebilir)
  galeri?: boolean // kareler kaydirmali gonderinin sayfalari (video karesi degil)
  yazar?: string // paylasan hesap (@ad), bulunabildiyse
  yazarFoto?: string // paylasanin profil fotografi adresi
}
export async function aiVideodan(p: VideoParcalari): Promise<Partial<LzDraft>> {
  const icerik: Parca[] = []
  const gemini = saglayici() === 'gemini'
  if (gemini && p.video) icerik.push({ type: 'video', mime: p.video.mime, data: p.video.data })
  if (gemini && p.youtube) icerik.push({ type: 'youtube', url: p.youtube })
  if (gemini && p.ses) icerik.push({ type: 'audio', mime: p.ses.mime, data: p.ses.data })
  for (const k of p.kareler.slice(0, 10)) {
    const m = k.match(/^data:(image\/[a-z+]+);base64,(.+)$/)
    if (m) icerik.push({ type: 'image', mime: m[1], data: m[2] })
  }
  const bolumler = [
    p.baslik && `Paylaşım başlığı: ${p.baslik}`,
    p.aciklama && `Paylaşımın açıklaması:\n"""\n${p.aciklama.slice(0, 8000)}\n"""`,
    p.altyazi && `Videonun altyazısı:\n"""\n${p.altyazi.slice(0, 15000)}\n"""`,
    p.konusma && `Videoda söylenenler (otomatik yazıya çevrildi, hatalı kelimeler olabilir):\n"""\n${p.konusma.slice(0, 15000)}\n"""`,
    gemini && (p.video || p.youtube) && 'Ekteki video tarif videosunun kendisidir: söylenenleri dinle, ekrandaki yazıları ve malzemeleri izle.',
    gemini && p.ses && 'Ekteki ses kaydı tarif videosunun sesidir: söylenen malzeme ve ölçüleri dikkatle dinle.',
    p.kareler.length &&
      (p.galeri
        ? `Yukarıdaki ${Math.min(10, p.kareler.length)} görsel kaydırmalı gönderinin sırasıyla sayfalarıdır; tarifler (malzeme, ölçü, yapılış) çoğunlukla bu görsellerin üzerinde YAZILIDIR, dikkatle oku.`
        : `Yukarıdaki ${Math.min(10, p.kareler.length)} görsel videodan eşit aralıklarla alınmış karelerdir; ekrandaki yazılar (malzeme listesi, ölçüler) ve görünen malzemeler için bunlara bak.`)
  ].filter(Boolean)
  icerik.push({
    type: 'text',
    text:
      bolumler.join('\n\n') +
      '\n\nBu kaynakları birleştirerek videodaki tarifi çıkar. Kaynaklar çelişirse videoda söylenen/yazan miktarı esas al. ' +
      'Otomatik yazıya çevirideki bozuk kelimeleri yemek bağlamına göre düzelt (ör. "su bar dağı" → "su bardağı"). ' +
      'ÇOK ÖNEMLİ: Malzemeleri YALNIZCA bu kaynaklarda gördüğün, duyduğun ya da okuduğun bilgilerden yaz. Yemeğin adından ' +
      'yola çıkarak malzeme TAHMİN ETME, benzer bir tarif UYDURMA (ör. başlık "köfte" diye kıyma ekleme). Kaynaklarda malzeme ' +
      'yoksa ingredients listesini boş bırak ve notes alanına "Videoda malzemeler anlaşılamadı." yaz.'
  })
  const v = await jsonCagri<TarifJson>(AYIKLA_SISTEM, icerik, SEMA_COKLU, 9000)
  return tarifeCevir(v)
}

// THERMOMIX (TM7) UYARLAMASI: normal tarifi TM7 adimlarina cevirir.
export async function aiThermomix(r: {
  title: string
  servings: number
  ingredients: string[]
  steps: string[]
  notes: string
}): Promise<import('./tm7').TmSurum> {
  return (await tmCagri(r)).tm
}

// THERMOMIX SURUMUNU DUZENLE: istek/konusma mevcut TM7 tarifine uygulanir
export async function aiTmDuzenle(
  r: { title: string; servings: number; ingredients: string[]; steps: string[]; notes: string },
  tm: import('./tm7').TmSurum,
  istek: string
): Promise<{ tm: import('./tm7').TmSurum; aciklama: string }> {
  return tmCagri(r, { tm, istek })
}

async function tmCagri(
  r: { title: string; servings: number; ingredients: string[]; steps: string[]; notes: string },
  duzenle?: { tm: import('./tm7').TmSurum; istek: string }
): Promise<{ tm: import('./tm7').TmSurum; aciklama: string }> {
  const { HIZLAR, MODLAR, SICAKLIKLAR, TM_KATEGORILER, adimTemizle, adimOzeti, tmSurumDenetle } = await import('./tm7')
  const schema = {
    type: 'object',
    additionalProperties: false,
    required: ['category', 'ingredients', 'steps', 'warnings', 'referans'],
    properties: {
      category: { type: 'string', enum: TM_KATEGORILER },
      referans: { type: 'string', description: 'Örnek alınan resmi Thermomix/Cookidoo tarifinin adı (ör. "Cookidoo: Muhallebi"); bulunamadıysa boş' },
      ingredients: { type: 'array', items: { type: 'string' }, description: 'Gramla malzemeler: "250 g un", "200 g su"' },
      steps: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['text', 'ingredients', 'seconds', 'speed', 'reverse', 'temp', 'mode', 'kelebek', 'tip'],
          properties: {
            text: { type: 'string', description: 'Kısa, emir kipinde adım' },
            ingredients: { type: 'string', description: 'Bu adımda kaba giren malzemeler gramla; yoksa boş' },
            seconds: { type: 'integer', description: 'Süre saniye; elle yapılan adımda 0' },
            speed: { type: 'string', enum: HIZLAR },
            reverse: { type: 'boolean' },
            temp: { type: 'string', enum: SICAKLIKLAR },
            mode: { type: 'string', enum: MODLAR },
            kelebek: { type: 'boolean', description: 'Kelebek (çırpma) aksesuarı takılı mı' },
            tip: { type: 'string', description: 'Kısa ipucu/dikkat; yoksa boş' }
          }
        }
      },
      warnings: { type: 'array', items: { type: 'string' } }
    }
  }
  const icerik = duzenle
    ? `Mevcut THERMOMIX TM7 tarifi: ${r.title}${r.servings ? ` (${r.servings} kişilik)` : ''}\nKategori: ${duzenle.tm.category}${duzenle.tm.referans ? `\nReferans: ${duzenle.tm.referans}` : ''}\n\nMalzemeler:\n${duzenle.tm.ingredients.join('\n')}` +
      `\n\nAdımlar:\n${duzenle.tm.steps
        .map((a, i) => `${i + 1}. ${a.text}${a.ingredients ? ` | kaba: ${a.ingredients}` : ''}${adimOzeti(a) ? ` | ayar: ${adimOzeti(a)}` : ''}${a.kelebek ? ' | kelebek takılı' : ''}${a.tip ? ` | ipucu: ${a.tip}` : ''}`)
        .join('\n')}${duzenle.tm.warnings.length ? `\n\nUyarılar:\n${duzenle.tm.warnings.join('\n')}` : ''}` +
      `\n\nKULLANICININ İSTEĞİ:\n${duzenle.istek}\n\nBu TM7 tarifini isteğe göre DÜZENLE: yalnızca gereken yerleri değiştir, geri kalan adım ve ayarları aynen koru; ` +
      'tarifin TAMAMINI döndür. aciklama alanına neyi değiştirdiğini 1-3 cümleyle yaz.'
    : `Tarif: ${r.title}${r.servings ? ` (${r.servings} kişilik)` : ''}\n\nMalzemeler:\n${r.ingredients.join('\n')}\n\nYapılışı:\n${r.steps
        .map((s, i) => `${i + 1}. ${s}`)
        .join('\n')}${r.notes ? `\n\nNotlar: ${r.notes}` : ''}`
  const cookidooAramasi = !duzenle && saglayici() === 'gemini'
  const v = await jsonCagri<{ category: string; ingredients: string[]; steps: Partial<import('./tm7').TmAdim>[]; warnings: string[]; referans?: string; aciklama?: string }>(
    [
      'Sen Thermomix TM7 konusunda uzman bir aşçısın. Normal (ocak/fırın) tarifini, Vorwerk’in kendi tarifleri (Cookidoo) nasıl yazıyorsa o biçimde TM7 adımlarına uyarlarsın.',
      '',
      // Cookidoo ornegi aramasi yalnizca Gemini'de (Google aramasi gerekir). Claude'da arama yapilmaz, ayarlar modelden gelir, referans yazilmaz.
      cookidooAramasi
        ? 'ÖNCE COOKIDOO’YA BAK: Google’da bu yemeğin (ya da en yakın benzerinin: muhallebi, krema, pastacı kreması, sote, çorba…) RESMİ Thermomix / Cookidoo tarifini ara ' +
          '(cookidoo.com.tr, cookidoo.international, "thermomix tarifi"). Bulursan süre, sıcaklık, devir, yön, aksesuar ve adım SIRASINI o tarife göre ver; miktar farkını orantıla ' +
          '(örneğin Cookidoo 500 g süte 7 dk veriyorsa 1000 g süte 12–14 dk). referans alanına "Cookidoo: <tarif adı>" yaz. Bulamazsan aşağıdaki Cookidoo kalıplarını kullan, referans boş kalsın. ' +
          'Kullanıcının MALZEMELERİNİ ve miktarlarını değiştirme; yalnızca cihaz ayarlarını ve sırayı Cookidoo’dan al.'
        : 'İnternette arama YAPMA (arama yok). Ayarları aşağıdaki Cookidoo biçimi ve kalıplarına göre kendi bilginle ver; referans alanını BOŞ bırak, hiçbir tarifi örnek aldığını yazma. ' +
          'Kullanıcının MALZEMELERİNİ ve miktarlarını değiştirme.',
      '',
      'COOKIDOO BİÇİMİ: Her adım "malzemeleri hazneye koy, X dk / Y °C / devir Z" şeklindedir. Doğramadan sonra "spatulayla kenarları sıyır" ayrı adım olur. Sıcakta ölçü kabı takılıdır. ' +
        'Krem şanti/beze kelebekle devir 3–4; çırpma süreleri kıvama göre "gözle" verilir. Pişen krema en sonda kaba aktarılıp soğutulur (ayrı adım). Yoğurma "hamur modu 2–3 dk". ' +
        'Çorba: sote 3 dk/120 °C/devir 1, pişirme 20–25 dk/100 °C/devir 1, ezme 1 dk/devir 5→10 kademeli. Pastacı kreması (500 g süt): 7 dk/90 °C/devir 4. Beşamel: 7 dk/90 °C/devir 4. ' +
        'Çikolata: 10 sn/devir 8 çek, 3 dk/50 °C/devir 2 erit. Mayonez: kelebek YOK, devir 4, yağ kapaktan ince akıtılır. Sebze buharda: 20–30 dk/Varoma/devir 1, haznede 500 g su.',
      '',
      'CİHAZ: Hazne 2,2 L; ısıtılan tarifte toplam 2 L’yi geçme, geçiyorsa iki partiye böl ve warnings’e yaz. Sıcaklık 37–160 °C. ' +
        '120 °C üstü YALNIZCA mode "sote" (Kavurma) ya da "karamel" ile. Sıcaklık verdiğin her adımda devir de ver (devirsiz ısıtmaz). ' +
        'Turbo yalnızca soğuk/kuru malzemede, 0,5–2 sn darbe. 60 °C üstü sıcak yemekte en fazla devir 6; sıcak çorbayı ezerken devir 10 yazabilirsin ama tip’e "hızı kademeli artır, ölçü kabı takılı" ekle.',
      '',
      'DEVİR VE YÖN: Isıtarak pişirme devir 1–2. Parçaların dağılmaması gereken her şeyde (et, tavuk, sebze parçası, bakliyat, pilav, makarna) ters bıçak (reverse true) + yumuşak/1. ' +
        'Doğrama/ezme/çırpma normal yön. Kelebek (kelebek true): krem şanti, beze, yumurta akı, mayonez, köpüren kremalar; kelebekle en fazla devir 4, turbo yok.',
      '',
      'MODLAR: sote = kavurma/soteleme/mühürleme (140–160 °C, ters, yumuşak/1; soğan 3–5 dk 120 °C devir 1 de olur). karamel = TM7 Karamelize (şekeri koy, modu çalıştır; sos için ardından krema/tereyağı 90–100 °C devir 2; ' +
        'tip’e "Karamelize modu yoksa Kavurma 160 °C, ters, yumuşak, gözle kontrol"). hamur = yoğurma 2–4 dk (speed ve temp BOŞ). buhar = Varoma (temp "varoma", haznede en az 500 g su, devir 1; 30 dk’dan uzunsa daha çok su). ' +
        'pirinc = pilav/pirinç. ferment = yoğurt/mayalama 37 °C. yavas = uzun ağır pişirme (12 saate kadar). sousvide = vakumlu poşet.',
      '',
      'TİPİK AYARLAR: soğan/sarımsak doğrama 5 sn devir 5; sebze iri doğrama 3–5 sn devir 4–5; maydanoz/dereotu 3–5 sn devir 7 (kuru hazne); ceviz/fındık 5–10 sn devir 7–10; pudra şekeri 10–15 sn devir 10; ' +
        'çikolata eritme 50 °C devir 2; tereyağı eritme 60–70 °C devir 2; çorba 20–25 dk 100 °C devir 1, ezme 30–60 sn devir 5→10 kademeli; kıyma kavurma 8–10 dk 120 °C ters devir 1 (önce soğanı kavur); ' +
        'reçel/marmelat Varoma sıcaklığı, ölçü kabı yerine sepet; şurup/şerbet 100 °C; krem şanti/beze kelebek devir 3–4 ısıtmadan, gözle kontrol (fazla çırpılırsa kesilir).',
      '',
      'KREMALAR (en çok hata burada): (1) Unlu/nişastalı pişen krema, muhallebi, puding: 90–95 °C, devir 4 (ya da ters devir 3–4). SÜRE SIVI MİKTARINA GÖRE — cihaz önce ısıtır: ' +
        '~500 g süt 8–10 dk, ~750 g 11–13 dk, ~1000 g 14–16 dk; kısa süre krema pişmez, sulu kalır. tip’e "Koyulaşmadıysa 1–2 dk daha pişir; koyulaşınca hemen durdur". ' +
        '(2) Labne / mascarpone / krem peynir / süzme yoğurt: ISITMADAN ve KISA — pişen krema tamamen soğuduktan sonra ters bıçak devir 3, 15–30 sn (kelebekle devir 3, en fazla 40 sn). ' +
        'Uzun ya da yüksek devirde karıştırılırsa sulanır/kesilir; bunu tip’e yaz. Sıcak kremaya peynir ekleme. (3) Soğutma adımını ayrı adım yaz: seconds 0, speed/temp boş, "tamamen soğut".',
      '',
      'ÖLÇÜLER: Malzemeleri GRAM yaz (su/süt/yağ dahil, 1 ml = 1 g). Su bardağı: su/süt 200 g, un ~110 g, şeker ~180 g. Silme yemek kaşığı: un ~10 g, buğday/mısır nişastası ~10 g, şeker ~12 g, kakao ~7 g, tuz ~15 g, yağ ~12 g; ' +
        'tatlı kaşığı yarısı, çay kaşığı üçte biri; TEPELEME kaşık silmenin ~1,5 katı. Asıl ölçüyü parantezde KORU: "32 g un (2 tepeleme yemek kaşığı)". ' +
        'Adetle sayılanlar (yumurta, soğan, diş sarımsak) adetle kalsın, gramı parantezde: "4 adet yumurta (~200 g)". Tutam kalabilir. Her adımın ingredients alanına o adımda kaba giren malzemeleri gramla yaz (tartı kaba tartar).',
      '',
      'ÖNCE TM7: TM7’de yapılabilen HER adımı TM7’de yap (tarif tava/tencere dese bile). TM7 DIŞINDA yalnızca: fırın, derin yağda kızartma, ızgara, geniş yüzey isteyen tava işleri (krep, pankek, omlet, büyük et/balık mühürleme), kalıba dökme ve soğutma. ' +
        'Bunlarda bile hamur/harç/sos hazırlığı TM7’de. Elle yapılan adımda seconds 0, speed/temp/mode boş, metinde nerede yapılacağını yaz. Kazıma gerekiyorsa ("spatulayla kenarları sıyır") ayrı adım ya da tip. ' +
        'Porsiyonu koru. Adımlar kısa, net, emir kipinde. warnings’e yalnızca gerçekten önemli olanı yaz: kapasite, sıcak sıvı/taşma, elle yapılacak adımlar.'
    ].join('\n'),
    icerik,
    duzenle ? { ...schema, required: [...schema.required, 'aciklama'], properties: { ...schema.properties, aciklama: { type: 'string' } } } : schema,
    6000,
    cookidooAramasi // yalnizca Gemini'de: yeni uyarlamada Google aramasiyla Cookidoo referansi bulunur
  )
  if (!cookidooAramasi && !duzenle) v.referans = '' // Claude'da ornek alinan tarif yazilmaz
  const steps = (v.steps ?? []).map(adimTemizle).filter((a) => a.text)
  if (!steps.length) throw new Error('Thermomix adımları çıkarılamadı.')
  // Kural denetimi: sicaklik/devir/mod/kelebek/kapasite — modelin hatasi kullaniciya ulasmasin
  const tm = tmSurumDenetle({
    category: TM_KATEGORILER.includes(v.category) ? v.category : 'Diğer',
    ingredients: (v.ingredients ?? []).map((x) => String(x).trim()).filter(Boolean),
    steps,
    warnings: (v.warnings ?? []).map((x) => String(x).trim()).filter(Boolean),
    createdAt: Date.now(),
    referans: String(v.referans ?? '').trim() || duzenle?.tm.referans || undefined
  })
  return { tm, aciklama: String(v.aciklama ?? '').trim() }
}

// --- DIYET PLANI ---------------------------------------------------------------

const BESIN_SEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['kalori', 'protein', 'karb', 'yag'],
  properties: {
    kalori: { type: 'integer', description: 'kcal' },
    protein: { type: 'integer', description: 'gram' },
    karb: { type: 'integer', description: 'gram' },
    yag: { type: 'integer', description: 'gram' }
  }
}

// Tarifin 1 porsiyonunun tahmini kalori ve makrolari (yalnizca yazi; Tasarruf modunda en ucuz model)
export async function aiTarifBesin(r: { title: string; servings: number; ingredients: string[] }): Promise<import('../types').LzBesin> {
  const v = await jsonCagri<import('../types').LzBesin>(
    'Sen bir diyetisyensin. Verilen tarifin malzeme miktarlarından TOPLAM kalori ve makroları standart besin değerleriyle hesapla, ' +
      'porsiyon sayısına bölerek 1 PORSİYONUN değerlerini ver. Miktarı yazmayan malzeme için olağan ev ölçüsü kullan. Yalnızca sayılar.',
    `Tarif: ${r.title}\nPorsiyon: ${r.servings || 'belirtilmemiş (malzemeye göre makul tahmin et)'}\nMalzemeler:\n${r.ingredients.join('\n')}`,
    BESIN_SEMA,
    300
  )
  const s = (x: unknown) => Math.max(0, Math.round(Number(x) || 0))
  return { kalori: s(v.kalori), protein: s(v.protein), karb: s(v.karb), yag: s(v.yag), hesap: Date.now() }
}

// Diyetisyenin planini (yazi ya da fotograf) ogunlere ayirir; her ogunun
// kalori/makro hedefini plandan alir, yazmiyorsa icerikten tahmin eder.
export async function aiDiyetOku(girdi: { metin?: string; foto?: string }): Promise<{
  ogunler: import('../types').LzDiyetOgun[]
  notlar: string
  gunlukKalori: number
}> {
  const schema = {
    type: 'object',
    additionalProperties: false,
    required: ['ogunler', 'notlar', 'gunluk_kalori'],
    properties: {
      ogunler: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['ad', 'icerik', 'hedef', 'plandan'],
          properties: {
            ad: { type: 'string', description: 'Kahvaltı, Ara öğün 1, Öğle, Ara öğün 2, Akşam, Gece…' },
            icerik: { type: 'string', description: 'Plandaki içerik aynen (değişimler/porsiyonlar dahil)' },
            hedef: BESIN_SEMA,
            plandan: { type: 'boolean', description: 'Kalori/makro planda yazıyorsa true, tahmin ettiysen false' }
          }
        }
      },
      notlar: { type: 'string', description: 'Genel kurallar: su, yasak/serbest besinler, değişim listesi özeti' },
      gunluk_kalori: { type: 'integer' }
    }
  }
  const parcalar: Parca[] = []
  const m = girdi.foto?.match(/^data:(image\/[a-z+]+);base64,(.+)$/)
  if (m) parcalar.push({ type: 'image', mime: m[1], data: m[2] })
  parcalar.push({
    type: 'text',
    text: (girdi.metin ? `Diyet planı:\n"""\n${girdi.metin.slice(0, 12000)}\n"""\n\n` : '') + 'Bu diyet planını öğünlere ayır.'
  })
  const v = await jsonCagri<{
    ogunler: { ad: string; icerik: string; hedef: import('../types').LzBesin; plandan: boolean }[]
    notlar: string
    gunluk_kalori: number
  }>(
    'Sen bir diyetisyen asistanısın. Diyetisyenin verdiği beslenme planını (yazı ya da fotoğraf) öğünlere ayırırsın. ' +
      'Her öğünün içeriğini plandaki gibi, eksiksiz yaz. Planda öğünün kalorisi/makroları yazıyorsa onları kullan (plandan=true); ' +
      'yazmıyorsa içerikteki besinler ve porsiyonlardan (Türkiye besin değerleri, değişim sistemi) gerçekçi tahmin et (plandan=false). ' +
      'Planda birden fazla gün/seçenek varsa her öğün için tipik bir günü esas al ve seçenekleri içerikte "ya da" ile yaz. ' +
      'Plan dışında bilgi uydurma.',
    parcalar,
    schema,
    6000
  )
  const ogunler = (v.ogunler ?? [])
    .filter((o) => o.ad && o.icerik)
    .map((o) => ({ ad: o.ad.trim(), icerik: o.icerik.trim(), hedef: o.hedef, tahmini: !o.plandan }))
  if (!ogunler.length) throw new Error('Planda öğün bulunamadı. Daha net bir fotoğraf ya da yazı dene.')
  return {
    ogunler,
    notlar: v.notlar ?? '',
    gunlukKalori: v.gunluk_kalori || ogunler.reduce((t, o) => t + (o.hedef?.kalori ?? 0), 0)
  }
}

export interface OgunUyum {
  tarifId: number
  porsiyonBesin: import('../types').LzBesin // 1 porsiyon
  carpan: number // Onerilen porsiyon (1 = tam, 0.5 = yarim)
  durum: 'uygun' | 'ayarla' | 'uygun_degil'
  aciklama: string
}

// Defterdeki tarifleri bir ogunun hedefiyle karsilastirir.
export async function aiOgunEslestir(
  ogun: import('../types').LzDiyetOgun,
  genelNot: string,
  tarifler: { id: number; baslik: string; porsiyon: number; malzemeler: string[]; bilinen?: import('../types').LzBesin; etiketler?: string[] }[]
): Promise<OgunUyum[]> {
  const schema = {
    type: 'object',
    additionalProperties: false,
    required: ['sonuclar'],
    properties: {
      sonuclar: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['tarif_id', 'porsiyon_besin', 'carpan', 'durum', 'aciklama'],
          properties: {
            tarif_id: { type: 'integer' },
            porsiyon_besin: BESIN_SEMA,
            carpan: { type: 'number', description: 'Önerilen porsiyon katsayısı: 1, 0.75, 0.5, 0.33, 1.5…' },
            durum: { type: 'string', enum: ['uygun', 'ayarla', 'uygun_degil'] },
            aciklama: { type: 'string', description: 'Tek kısa cümle: neden uygun/uygun değil, ne değiştirilmeli' }
          }
        }
      }
    }
  }
  const liste = tarifler
    .map(
      (t) =>
        `#${t.id} ${t.baslik} (${t.porsiyon || '?'} kişilik)${t.etiketler?.length ? ` {${t.etiketler.join(', ')}}` : ''}${
          t.bilinen ? ` [1 porsiyon ≈ ${t.bilinen.kalori} kcal, P${t.bilinen.protein} K${t.bilinen.karb} Y${t.bilinen.yag}]` : ''
        }: ${t.malzemeler.join(', ').slice(0, 350)}`
    )
    .join('\n')
  const v = await jsonCagri<{
    sonuclar: { tarif_id: number; porsiyon_besin: import('../types').LzBesin; carpan: number; durum: OgunUyum['durum']; aciklama: string }[]
  }>(
    'Sen bir diyetisyen asistanısın. Kullanıcının diyetisyeninin verdiği öğün hedefine, tarif defterindeki hangi tariflerin uyduğunu ' +
      'değerlendirirsin. Her tarif için 1 porsiyonun (tarifteki kişi sayısına bölünmüş) kalori ve makrolarını gerçekçi tahmin et ' +
      '(köşeli parantezde bilinen değer verildiyse onu kullan). Sonra öğün hedefine göre önerilen porsiyon katsayısını (carpan) belirle: ' +
      'hedefe ±%15 içinde kalıyorsa durum "uygun"; porsiyonu değiştirerek (0.5–1.5) hedefe yaklaşıyor ve öğünün türüne uyuyorsa "ayarla"; ' +
      'öğünün türüne uymuyorsa (ör. kahvaltıya ağır tatlı), makro dengesi çok farklıysa ya da planın kurallarına aykırıysa "uygun_degil". ' +
      'ÖĞÜN TÜRÜ KALORİDEN ÖNCE GELİR: Ara öğüne YALNIZCA hafif atıştırmalıklar uygundur (yoğurtlu kase, smoothie, meyve, kuruyemişli bar/top, ' +
      'hafif tatlı, puding, kraker vb.); tavuk/et yemeği, börek, makarna, pilav, taco, pizza, çorba gibi ANA YEMEKLER ara öğüne kalorisi tutsa ' +
      'ya da porsiyon küçültülse bile "uygun_degil". Kahvaltıya kahvaltılık; öğle/akşama ana yemek, salata, çorba uygundur, tatlı uygun değildir. ' +
      'Kalabalık bir tarifi (ör. 15 kişilik) küçücük porsiyona bölerek uydurma; porsiyon makul olmalı. Süslü parantezde tarifin etiketleri var. ' +
      'Açıklama Türkçe, tek kısa cümle. Listede verilen her tarifi değerlendir.',
    `Öğün: ${ogun.ad}\nPlandaki içerik: ${ogun.icerik}\nHedef: ${ogun.hedef.kalori} kcal, protein ${ogun.hedef.protein} g, karbonhidrat ${
      ogun.hedef.karb
    } g, yağ ${ogun.hedef.yag} g${genelNot ? `\nPlanın genel kuralları: ${genelNot.slice(0, 1500)}` : ''}\n\nTarifler:\n${liste}`,
    schema,
    8000
  )
  const gecerli = new Set(tarifler.map((t) => t.id))
  return (v.sonuclar ?? [])
    .filter((x) => gecerli.has(x.tarif_id) && x.porsiyon_besin)
    .map((x) => ({
      tarifId: x.tarif_id,
      porsiyonBesin: { ...x.porsiyon_besin, hesap: Date.now() },
      carpan: Math.min(3, Math.max(0.25, Number(x.carpan) || 1)),
      durum: x.durum,
      aciklama: x.aciklama
    }))
}

// TARIFI DEGISTIR: kullanicinin istegine gore (ikame, diyet, porsiyon…) tarifi
// yeniden yazar; neyin neden degistigini aciklar.
export interface TarifDegisikligi {
  tarif: Partial<LzDraft>
  degisiklikler: string[]
  aciklama: string
}
export async function aiTarifDegistir(
  r: { title: string; servings: number; minutes: number; ingredients: string[]; steps: string[]; notes: string; tags: string[] },
  istek: string,
  profil: string
): Promise<TarifDegisikligi> {
  const sema = {
    ...SEMA,
    required: [...SEMA.required, 'degisiklikler', 'aciklama'],
    properties: {
      ...SEMA.properties,
      degisiklikler: { type: 'array', items: { type: 'string' }, description: 'Yapılan her değişiklik tek satır: "1 su bardağı şeker → 1 tatlı kaşığı toz stevia"' },
      aciklama: { type: 'string', description: 'Kullanıcının sorusunun kısa, net cevabı ve dikkat edilecekler (2-4 cümle)' }
    }
  }
  const v = await jsonCagri<TarifJson & { degisiklikler: string[]; aciklama: string }>(
    'Sen deneyimli bir pasta/yemek şefi ve diyetisyensin. Kullanıcı mevcut bir tarifte değişiklik istiyor (malzeme ikamesi, ' +
      'tatlandırıcı, glutensiz/laktozsuz/vegan, daha az kalori/yağ, porsiyon…). Tarifi bu isteğe göre YENİDEN yaz: yalnızca gereken ' +
      'yerleri değiştir, geri kalanını aynen koru. Miktarları Türk mutfağı ölçüleriyle ve gerekirse gramla net ver. ' +
      'TATLANDIRICI kuralları: stevianın türü tatlılığı çok değiştirir — saf stevia özü (toz) şekerden ~200-300 kat tatlıdır ' +
      '(1 su bardağı şeker ≈ 1 tatlı kaşığı/ ~1 g saf özü), sıvı stevia damla (1 su bardağı şeker ≈ 1 tatlı kaşığı damla / ürününe göre), ' +
      'şekerle ya da eritritolle karışık "1:1" ya da "granül" stevia ürünleri şekerle birebir ya da ürün oranında kullanılır; ' +
      'kullanıcı marka/tür yazdıysa ona göre hesapla ve "ambalajdaki orana bak" diye hatırlat, yazmadıysa varsayımını açıkça söyle. ' +
      'Şeker kekte/kurabiyede hacim, nem, kızarma ve yapı da sağlar: şeker azaldıysa gerekirse yoğurt, elma püresi, yumurta beyazı gibi ' +
      'telafi ekle ve pişirme süresi/ısısı değişecekse adımlarda belirt. Glutensiz/laktozsuz vb. değişimlerde uygun ikame ve oranı ver. ' +
      'Başlığı gerekirse değişikliği yansıtacak şekilde güncelle (ör. "Stevialı Brownie"). degisiklikler listesine her değişikliği, ' +
      'aciklama alanına kullanıcının sorusunun doğrudan cevabını yaz. Aile tercihleri verildiyse alerjen/sevilmeyenleri kullanma. is_recipe true olsun.',
    `Mevcut tarif: ${r.title}${r.servings ? ` (${r.servings} kişilik)` : ''}${r.minutes ? `, ${r.minutes} dk` : ''}\n\nMalzemeler:\n${r.ingredients.join('\n')}` +
      `\n\nYapılışı:\n${r.steps.map((x, i) => `${i + 1}. ${x}`).join('\n')}${r.notes ? `\n\nNotlar: ${r.notes}` : ''}` +
      `${profil ? `\n\nAile tercihleri:\n${profil}` : ''}\n\nKULLANICININ İSTEĞİ: ${istek}`,
    sema,
    6000
  )
  const t = tarifeCevir({ ...v, is_recipe: true })
  return { tarif: { ...t, tags: t.tags?.length ? t.tags : r.tags }, degisiklikler: v.degisiklikler ?? [], aciklama: v.aciklama ?? '' }
}

// TARIF UZERINE SOHBET: tarifi degistirmeden soru-cevap. Karar verilince
// konusma aiTarifDegistir'e istek olarak verilir.
export type SohbetMesaji = { rol: 'sen' | 'ai'; metin: string }

export async function aiTarifSohbet(
  r: { title: string; servings: number; minutes: number; ingredients: string[]; steps: string[]; notes: string },
  gecmis: SohbetMesaji[],
  profil: string,
  baglam = ''
): Promise<string> {
  const v = await jsonCagri<{ cevap: string }>(
    'Sen deneyimli bir pasta/yemek şefi ve diyetisyensin. Kullanıcıyla aşağıdaki tarif ÜZERİNE sohbet ediyorsun: sorularını ' +
      'Türkiye’de yaşayan biri için net, pratik ve kısa (2-6 cümle) cevapla. Malzemenin Türkiye’deki karşılığını (ör. Grek yoğurdu ≈ ' +
      'süzme yoğurt), markette nasıl bulunacağını, ikame seçeneklerini, miktarları ve sonuca etkisini söyle. Birden fazla yol varsa ' +
      'artı/eksileriyle seçenek sun ve hangisini önerdiğini belirt. Tarifi burada YENİDEN YAZMA; kullanıcı karar verince uygulama ' +
      '"Tarifi değiştir" ile uygulayacak. Uygun olduğunda cevabın sonunda "İstersen tarife şöyle uygulayayım: …" diye kısa öneri ver. ' +
      'Aile tercihleri verildiyse onlara dikkat et.' +
      (baglam ? ` ${baglam}` : ''),
    `Tarif: ${r.title}${r.servings ? ` (${r.servings} kişilik)` : ''}${r.minutes ? `, ${r.minutes} dk` : ''}\n\nMalzemeler:\n${r.ingredients.join('\n')}` +
      `\n\nYapılışı:\n${r.steps.map((x, i) => `${i + 1}. ${x}`).join('\n')}${r.notes ? `\n\nNotlar: ${r.notes}` : ''}` +
      `${profil ? `\n\nAile tercihleri:\n${profil}` : ''}\n\nKONUŞMA:\n${gecmis
        .map((m) => `${m.rol === 'sen' ? 'KULLANICI' : 'ŞEF'}: ${m.metin}`)
        .join('\n\n')}\n\nŞimdi ŞEF olarak kullanıcının son mesajını cevapla.`,
    { type: 'object', additionalProperties: false, properties: { cevap: { type: 'string' } }, required: ['cevap'] },
    3000
  )
  return (v.cevap || '').trim()
}

// NE PISIRSEM: istege / dolaptaki malzemelere gore aileye uygun yeni tarif uretir.
export async function aiTarifUret(
  istekMetni: string,
  profil: string,
  diyet?: { ogun: import('../types').LzDiyetOgun; kurallar: string }
): Promise<Partial<LzDraft>> {
  if (!diyet) {
    const v = await jsonCagri<TarifJson>(
      'Sen deneyimli, pratik bir Türk ev aşçısısın. Kullanıcının isteğine ya da elindeki malzemelere göre ' +
        'evde kolayca yapılabilecek, lezzetli TEK bir tarif yazarsın. Türkiye marketlerinde bulunan malzemeler ' +
        've Türk mutfağı ölçüleri (su bardağı, yemek kaşığı, gr) kullan. Aile tercihleri verildiyse KESİNLİKLE uy: ' +
        'alerjen ve sevilmeyen malzemeyi kullanma. Notlar kısmına varsa hangi tercihe göre uyarladığını ve püf noktasını yaz. ' +
        'is_recipe her zaman true olsun.',
      `${profil ? `Aile tercihleri:\n${profil}\n\n` : ''}İstek: ${istekMetni}`,
      SEMA
    )
    return tarifeCevir({ ...v, is_recipe: true })
  }
  // DIYETE GORE: ogun hedefine (kalori/makro) uyan, TEK porsiyonluk tarif + tahmini besin degeri
  const { ogun, kurallar } = diyet
  const sema = {
    ...SEMA,
    required: [...SEMA.required, 'besin'],
    properties: { ...SEMA.properties, besin: BESIN_SEMA }
  }
  const v = await jsonCagri<TarifJson & { besin: import('../types').LzBesin }>(
    'Sen hem diyetisyen hem pratik bir Türk ev aşçısısın. Kullanıcının diyetisyeninin verdiği öğün hedefine uyan, ' +
      'TEK PORSİYONLUK (servings = 1) bir tarif yazarsın. Kullanıcının elindeki malzemeleri esas al; tuz, baharat, su gibi ' +
      'temel mutfak malzemeleri dışında malzeme eklemen gerekiyorsa en fazla 1-2 tane ekle ve notlarda belirt. ' +
      'Ölçüleri gram ve Türk mutfağı ölçüleriyle (yemek kaşığı, çay kaşığı) net ver ki kalori tutsun. Kalori ve makrolar öğün ' +
      'hedefine ±%10 yakın olsun; planın kurallarına (yasak/serbest besinler, pişirme şekli) kesinlikle uy; kızartma yerine fırın/haşlama/ızgara tercih et. ' +
      'besin alanına bu 1 porsiyonun gerçekçi tahmini kalori ve makrolarını yaz. Notlarda hedefle karşılaştırmayı ve varsa ' +
      'diyetisyenin planındaki hangi değişime karşılık geldiğini kısaca yaz. Aile tercihleri verildiyse alerjen ve sevilmeyenleri kullanma. is_recipe true olsun.',
    `Öğün: ${ogun.ad}\nDiyetisyenin plandaki içeriği: ${ogun.icerik}\nHedef: ${ogun.hedef.kalori} kcal, protein ${ogun.hedef.protein} g, ` +
      `karbonhidrat ${ogun.hedef.karb} g, yağ ${ogun.hedef.yag} g${kurallar ? `\nPlanın genel kuralları: ${kurallar.slice(0, 1500)}` : ''}` +
      `${profil ? `\n\nAile tercihleri:\n${profil}` : ''}\n\nElimdekiler / isteğim: ${istekMetni}`,
    sema,
    5000
  )
  return { ...tarifeCevir({ ...v, is_recipe: true }), servings: 1, besin: v.besin ? { ...v.besin, hesap: Date.now() } : undefined }
}

// SIHIRLI HAFTALIK MENU: kayitli tarifler arasindan aileye uygun, cesitli bir hafta secer.
export interface MenuSecimi {
  gun: number // 0 = pazartesi
  ogun: 'kahvalti' | 'ogle' | 'aksam'
  tarifId: number
}
export async function aiHaftalikMenu(
  tarifler: { id: number; baslik: string; etiketler: string[]; malzemeler: string }[],
  profil: string,
  ogunler: ('kahvalti' | 'ogle' | 'aksam')[],
  gunler: number[]
): Promise<MenuSecimi[]> {
  const schema = {
    type: 'object',
    additionalProperties: false,
    required: ['plan'],
    properties: {
      plan: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['gun', 'ogun', 'tarif_id'],
          properties: {
            gun: { type: 'integer', description: '0=Pazartesi … 6=Pazar' },
            ogun: { type: 'string', enum: ['kahvalti', 'ogle', 'aksam'] },
            tarif_id: { type: 'integer' }
          }
        }
      }
    }
  }
  const liste = tarifler.map((t) => `#${t.id} ${t.baslik}${t.etiketler.length ? ` [${t.etiketler.join(', ')}]` : ''} — ${t.malzemeler}`).join('\n')
  const v = await jsonCagri<{ plan: { gun: number; ogun: MenuSecimi['ogun']; tarif_id: number }[] }>(
    'Sen bir aile menü planlayıcısısın. YALNIZCA verilen listedeki tarif kimliklerini kullanarak dengeli ve çeşitli ' +
      'bir haftalık menü kurarsın: aynı tarifi art arda koyma, mümkünse haftada bir kereden fazla kullanma, ana malzemeleri ' +
      '(tavuk, kırmızı et, sebze, bakliyat, balık) günlere dağıt. Kahvaltıya kahvaltılık, akşama doyurucu yemek koy. ' +
      'Aile tercihlerine (alerji, sevmedikleri, beslenme biçimi) aykırı tarifi seçme. Uygun tarif yoksa o öğünü boş bırak.',
    `${profil ? `Aile tercihleri:\n${profil}\n\n` : ''}Planlanacak günler: ${gunler.join(', ')}\nÖğünler: ${ogunler.join(', ')}\n\nTarifler:\n${liste}`,
    schema,
    3000
  )
  const gecerli = new Set(tarifler.map((t) => t.id))
  return (v.plan ?? [])
    .filter((p) => gecerli.has(p.tarif_id) && gunler.includes(p.gun) && ogunler.includes(p.ogun))
    .map((p) => ({ gun: p.gun, ogun: p.ogun, tarifId: p.tarif_id }))
}

export async function anahtarTest(): Promise<string> {
  const k = apiAnahtari()
  const sorun = anahtarSorunu(saglayici(), k)
  if (sorun) return '✗ ' + sorun
  const bilgi = ` (anahtar ${k.length} karakter, “${k.slice(0, 4)}…${k.slice(-4)}”)`
  try {
    const v = await jsonCagri<{ ok: boolean }>(
      'Test isteği.',
      'ok alanı true olan JSON döndür.',
      { type: 'object', additionalProperties: false, required: ['ok'], properties: { ok: { type: 'boolean' } } },
      50
    )
    return v.ok !== undefined
      ? `✓ ${aiAdi()} anahtarı çalışıyor (${saglayici() === 'gemini' ? geminiEtkinModel() : modelAdi()}).`
      : '✗ Beklenmeyen yanıt.'
  } catch (e) {
    return '✗ ' + ((e as Error).message || 'Bağlanılamadı.') + bilgi
  }
}

// --- Aile profili ------------------------------------------------------------
// Genel beslenme tercihi (Ayarlar) + her sofranin notu (sevmedikleri, alerjileri).
const KEY_PROFIL = 'lz-profil'
export function genelProfil(): string {
  try {
    return localStorage.getItem(KEY_PROFIL) ?? ''
  } catch {
    return ''
  }
}
export function genelProfilKaydet(v: string): void {
  try {
    if (v.trim()) localStorage.setItem(KEY_PROFIL, v.trim())
    else localStorage.removeItem(KEY_PROFIL)
  } catch {
    /* yok say */
  }
}
export function profilMetni(sofralar: { name: string; notes?: string }[]): string {
  const satirlar: string[] = []
  const g = genelProfil()
  if (g) satirlar.push(`Genel: ${g}`)
  for (const s of sofralar) if (s.notes?.trim()) satirlar.push(`${s.name}: ${s.notes.trim()}`)
  return satirlar.join('\n')
}

// --- MEKANLAR ------------------------------------------------------------------

// Mekan etiketleri (yapay zeka bunlardan secer; liste ekraninda suzgec olur)
export const MEKAN_ETIKETLERI = [
  'Kahvaltı', 'Brunch', 'Esnaf lokantası', 'Ev yemekleri', 'Kebap & Et', 'Döner', 'Pide & Lahmacun', 'Köfte', 'Balık & Deniz ürünleri',
  'Meyhane', 'Sokak lezzeti', 'Burger', 'Pizza', 'Makarna & İtalyan', 'Uzak Doğu', 'Dünya mutfağı', 'Vegan & Vejetaryen', 'Sağlıklı',
  'Tatlı', 'Baklava', 'Pastane', 'Fırın & Börek', 'Dondurma', 'Kahve', 'Çay bahçesi', 'Bar',
  'Manzaralı', 'Deniz kenarı', 'Bahçeli', 'Romantik', 'Aile & Çocuk dostu', 'Tarihi', 'Müze', 'Kültür', 'Sergi', 'Gizli kalmış', 'Popüler',
  'Rezervasyon gerekir', 'Paket servis', 'Geç saate kadar açık', '₺', '₺₺', '₺₺₺'
]

export interface MekanBilgisi {
  mekan_mi: boolean
  ad: string
  tur: string
  sehir: string
  ilce: string
  adres: string
  enlem: number
  boylam: number
  oneriler: string[]
  fiyat: string
  notlar: string
  etiketler: string[]
  google_puan: number
  yorum_sayisi: number
  yorum_ozeti: string
  bulunamadi_neden: string
  diger_mekanlar: DigerMekan[]
  paylasan_yorumu: PaylasanYorumu
  instagram: string
  paylasan_hesap: string
  reklam: boolean
}
// Paylasimi yapan kisinin (influencer) mekan hakkindaki kendi sozleri
export interface PaylasanYorumu {
  yedi: string
  begendi: string
  begenmedi: string
  karar: string
}
// Ayni paylasimda gezilen diger mekanlar (ör. "bir gunde 6 mekan" videolari)
export interface DigerMekan {
  ad: string
  tur: string
  sehir: string
  ilce: string
  adres: string
  enlem: number
  boylam: number
  oneriler: string[]
  fiyat: string
  google_puan: number
  yorum_sayisi: number
  yorum: string // paylasanin bu mekan icin dedigi, 1 cumle
}

const PUAN_SEMA = {
  google_puan: { type: 'number', description: 'Google Haritalar puanı (1-5, ör. 4.6); bulamazsan 0' },
  yorum_sayisi: { type: 'integer', description: 'Google yorum sayısı; bulamazsan 0' },
  yorum_ozeti: { type: 'string', description: 'Yorumlarda öne çıkan artılar/eksiler, 1-2 cümle; bulamazsan boş' }
}
const PUAN_KURALI =
  'Google’da mekanın Google Haritalar PUANINI, YORUM SAYISINI ve yorumlarda öne çıkanları (beğenilen yemek, servis, fiyat, kalabalık gibi artı/eksi) ara. ' +
  'Bulamadığın puanı UYDURMA, 0 bırak. '

// Kayitli mekanin Google puanini/yorum ozetini yeniden arastirir
export async function aiMekanPuan(m: { ad: string; ilce: string; sehir: string; adres: string }): Promise<{ puan: number; yorumSayisi: number; yorumOzeti: string }> {
  const v = await jsonCagri<{ google_puan: number; yorum_sayisi: number; yorum_ozeti: string }>(
    'Sen bir yeme-içme mekanı rehberisin. ' + PUAN_KURALI + 'Türkçe yaz.',
    `Mekan: ${m.ad}\nYer: ${[m.adres, m.ilce, m.sehir].filter(Boolean).join(', ')}`,
    { type: 'object', additionalProperties: false, required: ['google_puan', 'yorum_sayisi', 'yorum_ozeti'], properties: PUAN_SEMA },
    1200,
    true
  )
  return { puan: puanTemizle(v.google_puan), yorumSayisi: Math.max(0, Math.round(Number(v.yorum_sayisi) || 0)), yorumOzeti: String(v.yorum_ozeti ?? '').trim() }
}

export function puanTemizle(x: unknown): number {
  const n = Number(String(x ?? '').replace(',', '.'))
  return n >= 1 && n <= 5 ? Math.round(n * 10) / 10 : 0
}

// Paylasimdaki yeme-icme mekanini cikarir; Gemini'de Google aramasiyla
// mekanin acik adresini de arastirir (paylasimda konum olmasa bile).
export async function aiMekanAyikla(metin: string, foto = '', video?: VideoParcalari): Promise<MekanBilgisi> {
  const schema = {
    type: 'object',
    additionalProperties: false,
    required: ['mekan_mi', 'ad', 'tur', 'sehir', 'ilce', 'adres', 'enlem', 'boylam', 'oneriler', 'fiyat', 'notlar', 'etiketler', 'google_puan', 'yorum_sayisi', 'yorum_ozeti', 'bulunamadi_neden', 'diger_mekanlar', 'paylasan_yorumu', 'instagram', 'paylasan_hesap', 'reklam'],
    properties: {
      mekan_mi: { type: 'boolean', description: 'Paylaşımda belirli bir yeme-içme mekanı tanıtılıyor/öneriliyor mu' },
      diger_mekanlar: {
        type: 'array',
        description: 'Paylaşımda BİRDEN ÇOK mekan geziliyorsa ana alanlara yazdığın dışındaki diğerleri (en fazla 9); tek mekansa boş liste',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['ad', 'tur', 'sehir', 'ilce', 'adres', 'enlem', 'boylam', 'oneriler', 'fiyat', 'google_puan', 'yorum_sayisi', 'yorum'],
          properties: {
            ad: { type: 'string' },
            tur: { type: 'string' },
            sehir: { type: 'string' },
            ilce: { type: 'string' },
            adres: { type: 'string' },
            enlem: { type: 'number' },
            boylam: { type: 'number' },
            oneriler: { type: 'array', items: { type: 'string' } },
            fiyat: { type: 'string' },
            google_puan: { type: 'number' },
            yorum_sayisi: { type: 'integer' },
            yorum: { type: 'string', description: 'Paylaşanın bu mekan için dediği, 1 cümle (ne yedi, beğendi mi); yoksa boş' }
          }
        }
      },
      instagram: { type: 'string', description: 'Mekanın RESMİ Instagram kullanıcı adı (@ olmadan); emin değilsen boş' },
      reklam: { type: 'boolean', description: 'Paylaşım reklam/iş birliği/sponsorlu/davet olarak işaretliyse true; emin değilsen false' },
      paylasan_hesap: { type: 'string', description: 'Paylaşımı YAPAN kişinin/hesabın adı ya da @kullanıcı adı (mekanın değil); paylaşımda görünmüyorsa boş' },
      paylasan_yorumu: {
        type: 'object',
        additionalProperties: false,
        description: 'Paylaşımı yapan kişinin (ör. yemek yazarı/influencer) ANA mekan hakkındaki KENDİ sözleri; altyazıdan, konuşmadan, açıklamadan',
        required: ['yedi', 'begendi', 'begenmedi', 'karar'],
        properties: {
          yedi: { type: 'string', description: 'Ne yedi/içti (ör. "Kuzu tandır, künefe")' },
          begendi: { type: 'string', description: 'Neyi beğendi, 1-2 cümle' },
          begenmedi: { type: 'string', description: 'Neyi beğenmedi/eleştirdi; yoksa boş' },
          karar: { type: 'string', description: 'Genel kararı/puanı (ör. "Kesinlikle gidilmeli", "10 üzerinden 8")' }
        }
      },
      bulunamadi_neden: { type: 'string', description: 'Mekanın adını ya da yerini bulamadıysan kısa sebebi (ör. "videoda ve açıklamada mekan adı geçmiyor"); bulduysan boş' },
      ad: { type: 'string', description: 'Mekanın tam adı' },
      tur: { type: 'string', description: 'Restoran, Kafe, Pastane, Kebapçı, Balıkçı, Fırın, Dondurmacı, Bar…' },
      sehir: { type: 'string' },
      ilce: { type: 'string', description: 'İlçe/semt' },
      adres: { type: 'string', description: 'Açık adres (cadde, sokak, no); bulamazsan boş' },
      enlem: { type: 'number', description: 'Emin olduğun enlem; değilse 0' },
      boylam: { type: 'number', description: 'Emin olduğun boylam; değilse 0' },
      oneriler: { type: 'array', items: { type: 'string' }, description: 'Denenmesi önerilen yemek/içecekler' },
      fiyat: { type: 'string', description: 'Paylaşımda geçen fiyat bilgisi; yoksa boş' },
      notlar: { type: 'string', description: 'Çalışma saatleri, rezervasyon, şube bilgisi gibi kısa notlar' },
      etiketler: { type: 'array', items: { type: 'string' }, description: 'Mekanın özelliklerine göre 3-7 kısa etiket (listeden seç, gerekirse ekle)' },
      ...PUAN_SEMA
    }
  }
  const parcalar: Parca[] = []
  const gemini = saglayici() === 'gemini'
  // Videodaki tabela, ekrandaki yazi, soylenen ad ve konum etiketi icin video da verilir
  if (gemini && video?.video) parcalar.push({ type: 'video', mime: video.video.mime, data: video.video.data, dusuk: true })
  if (gemini && video?.youtube) parcalar.push({ type: 'youtube', url: video.youtube, dusuk: true })
  if (gemini && video?.ses) parcalar.push({ type: 'audio', mime: video.ses.mime, data: video.ses.data })
  for (const k of [foto, ...(video?.kareler ?? []).slice(0, 8)]) {
    const m = k.match(/^data:(image\/[a-z+]+);base64,(.+)$/)
    if (m) parcalar.push({ type: 'image', mime: m[1], data: m[2] })
  }
  const ek = [
    video?.konusma && `Videoda söylenenler:\n"""\n${video.konusma.slice(0, 8000)}\n"""`,
    video?.altyazi && `Videonun altyazısı:\n"""\n${video.altyazi.slice(0, 8000)}\n"""`,
    gemini && (video?.video || video?.youtube || video?.ses) &&
      'Ekteki video/ses paylaşımın kendisidir: tabelaya, ekrandaki yazılara, konum etiketine ve söylenen mekan adına dikkat et.'
  ].filter(Boolean)
  parcalar.push({ type: 'text', text: `Paylaşım:\n"""\n${metin.slice(0, 8000)}\n"""${ek.length ? `\n\n${ek.join('\n\n')}` : ''}` })
  const v = await jsonCagri<MekanBilgisi>(
    'Sen bir yeme-içme mekanı rehberisin. Sosyal medya paylaşımında tanıtılan restoran/kafe/pastane gibi MEKANI belirlersin. ' +
      'Paylaşımda mekanın adı, kullanıcı adı (@…), semti ya da ipucu geçer; gerekirse Google’da ARAŞTIRARAK mekanın tam adını, ' +
      'ilçesini, şehrini ve açık adresini bul. Birden çok şubesi varsa paylaşımda geçen semte uyanı seç; belirsizse ana şubeyi yaz ve ' +
      'notlara "birden çok şubesi var" ekle. Adresi ya da koordinatı bulamazsan boş/0 bırak, UYDURMA. Önerilen yemekleri paylaşımdan yaz. ' +
      'Mekanın adı açıklamada yoksa videodaki tabeladan, menüden, ekrandaki yazıdan, söylenenden ya da etiketlenen hesaptan (@…) bul. ' +
      PUAN_KURALI +
      'ETİKETLER: mekanın özelliğine göre 3-7 etiket seç; mümkünse şu listeden: ' + MEKAN_ETIKETLERI.join(', ') + '. ' +
      'Fiyat seviyesini paylaşımdan ya da araştırmandan çıkar (₺ uygun, ₺₺ orta, ₺₺₺ pahalı); emin değilsen fiyat etiketi koyma. ' +
      'BİRDEN ÇOK MEKAN: Paylaşımda (ör. "bir günde 6 mekan", "Kadıköy’de gezilecek 5 yer") birden çok mekan geziliyorsa İLK/en çok ' +
      'öne çıkanı ana alanlara, diğerlerini sırayla diger_mekanlar’a yaz; her birinin adını, semtini, orada yenenleri ve bulabildiğin ' +
      'adres/puanı ekle. Tek mekansa diger_mekanlar boş. ' +
      'PAYLAŞAN NE DEDİ: paylaşımı yapan kişinin mekan hakkındaki KENDİ yorumlarını (altyazı, videoda söylenenler, açıklama) ' +
      'paylasan_yorumu alanına özetle; diğer mekanlar için yorum alanına 1 cümle yaz. Söylemediği şeyi UYDURMA; yoksa boş bırak. ' +
      'Paylaşımda bir yeme-içme yeri gösteriliyor ya da öneriliyorsa mekan_mi true; yalnızca evde yapılan tarifse ya da hiç mekan yoksa false. Türkçe yaz.',
    parcalar,
    schema,
    5000,
    true
  )
  return {
    ...v,
    diger_mekanlar: (Array.isArray(v.diger_mekanlar) ? v.diger_mekanlar : [])
      .map((d) => ({
        ...d,
        ad: String(d.ad ?? '').trim(),
        tur: String(d.tur ?? '').trim(),
        sehir: String(d.sehir ?? '').trim(),
        ilce: String(d.ilce ?? '').trim(),
        adres: String(d.adres ?? '').trim(),
        enlem: Number(d.enlem) || 0,
        boylam: Number(d.boylam) || 0,
        fiyat: String(d.fiyat ?? '').trim(),
        yorum: String(d.yorum ?? '').trim(),
        oneriler: (d.oneriler ?? []).map((x) => String(x).trim()).filter(Boolean)
      }))
      .filter((d) => d.ad)
      .slice(0, 9),
    ad: String(v.ad ?? '').trim(),
    oneriler: (v.oneriler ?? []).map((x) => String(x).trim()).filter(Boolean),
    etiketler: (v.etiketler ?? []).map((x) => String(x).trim()).filter(Boolean)
  }
}

// Mekanin bu haftaki / hafta sonundaki kampanya, indirim ve etkinlik duyurularini arastirir
export async function aiMekanKampanya(
  m: { ad: string; ilce: string; sehir: string; paylasan?: string },
  aralik: { bas: string; son: string }
): Promise<{ var: boolean; ozet: string; gecerlilik: string; kaynak: string }> {
  const v = await jsonCagri<{ kampanya_var: boolean; ozet: string; gecerlilik: string; kaynak: string }>(
    'Sen bir yeme-içme mekanı kampanya takipçisisin. Google’da mekanın resmi Instagram/web sitesi, Google Haritalar, yemek siparişi ' +
      'uygulamaları ve haber/duyuru sayfalarında GÜNCEL kampanya, indirim, happy hour, set menü, 1 alana 1 bedava, özel gün menüsü, canlı müzik ' +
      'gibi etkinlik duyurularını ara. Verilen tarih aralığında geçerli duyuruları kabul et. SÜREKLİ TEKLİFLER de kampanyadır: sınırsız/limitsiz ' +
      'menü, sınırsız çay/kahve, serpme ya da açık büfe kahvaltı, her gün geçerli happy hour, öğrenci/öğle menüsü gibi bitiş tarihi olmayan ve ' +
      'şu an hâlâ sunulduğu anlaşılan teklifler; bunlarda gecerlilik "Sürekli" ya da günleri yaz. Bitmiş ya da eski (geçen yıl) duyuruları sayma. ' +
      'Emin değilsen kampanya_var false. UYDURMA. Türkçe, kısa yaz.',
    `Mekan: ${m.ad}\nYer: ${[m.ilce, m.sehir].filter(Boolean).join(', ')}${m.paylasan ? `\nİlgili hesap: ${m.paylasan}` : ''}\n` +
      `Tarih aralığı: ${aralik.bas} – ${aralik.son} (özellikle hafta sonu)`,
    {
      type: 'object',
      additionalProperties: false,
      required: ['kampanya_var', 'ozet', 'gecerlilik', 'kaynak'],
      properties: {
        kampanya_var: { type: 'boolean' },
        ozet: { type: 'string', description: 'Kampanya/etkinlik 1-2 cümle (ör. "Cumartesi kahvaltıda %20 indirim")' },
        gecerlilik: { type: 'string', description: 'Geçerli olduğu gün/saat' },
        kaynak: { type: 'string', description: 'Bilginin bulunduğu yer (ör. "resmi Instagram hesabı", site adresi)' }
      }
    },
    1200,
    true
  )
  return { var: !!v.kampanya_var && !!String(v.ozet ?? '').trim(), ozet: String(v.ozet ?? '').trim(), gecerlilik: String(v.gecerlilik ?? '').trim(), kaynak: String(v.kaynak ?? '').trim() }
}

// Kayitli mekanlardan hangileri su an sosyal medyada cok konusuluyor (tek Google aramali cagri)
export async function aiMekanHype(liste: { ad: string; yer: string }[]): Promise<{ ad: string; hype: boolean; not: string }[]> {
  const v = await jsonCagri<{ mekanlar: { ad: string; hype: boolean; not: string }[] }>(
    'Sen bir yeme-içme trend takipçisisin. Verilen her mekan için Google’da son 3 ayda Instagram, TikTok ve YouTube’da ne kadar ' +
      'paylaşıldığını/konuşulduğunu araştır. hype: son dönemde çok paylaşılıyor, viral oldu ya da ünlü yemek hesapları yeni tanıttıysa true; ' +
      'az konuşuluyorsa ya da emin değilsen false. not: kısa sebep (ör. "Eylülde TikTok’ta viral oldu", "@hesap yeni tanıttı"); false ise boş. ' +
      'Her mekanı listede verilen adıyla aynen döndür. UYDURMA. Türkçe.',
    liste.map((m, i) => `${i + 1}. ${m.ad} — ${m.yer}`).join('\n'),
    {
      type: 'object',
      additionalProperties: false,
      required: ['mekanlar'],
      properties: {
        mekanlar: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['ad', 'hype', 'not'],
            properties: { ad: { type: 'string' }, hype: { type: 'boolean' }, not: { type: 'string' } }
          }
        }
      }
    },
    2500,
    true
  )
  return (v.mekanlar ?? []).map((x) => ({ ad: String(x.ad ?? '').trim(), hype: !!x.hype, not: String(x.not ?? '').trim() }))
}

// Mekanin guncel menu fiyatlari: resmi site, menu sayfasi, siparis uygulamalari (Google aramasiyla)
export async function aiMekanFiyatlari(m: { ad: string; ilce: string; sehir: string; adres: string }): Promise<{
  kalemler: { ad: string; fiyat: string }[]
  kaynak: string
  tarih: string
}> {
  const v = await jsonCagri<{ kalemler: { ad: string; fiyat: string }[]; kaynak: string; tarih: string }>(
    'Sen bir yeme-içme mekanı fiyat araştırmacısısın. Google’da mekanın RESMİ web sitesindeki menüyü, QR/online menüsünü, ' +
      'Yemeksepeti/Getir/Trendyol Yemek gibi sipariş uygulamalarındaki sayfasını ve güncel menü fotoğraflarını ara. ' +
      'En GÜNCEL kaynağı kullan; bulduğun ürünleri ve fiyatlarını TL olarak yaz (en fazla 25 kalem; önce mekanın bilinen/öne çıkan ürünleri). ' +
      'Fiyatı bulamadığın ürünü YAZMA, fiyat UYDURMA. kaynak alanına bilginin geldiği yeri (site adı/adresi), tarih alanına ' +
      'kaynağın tarihini ya da "bilinmiyor" yaz. Hiç fiyat bulamazsan kalemler boş liste. Türkçe.',
    `Mekan: ${m.ad}\nYer: ${[m.adres, m.ilce, m.sehir].filter(Boolean).join(', ')}`,
    {
      type: 'object',
      additionalProperties: false,
      required: ['kalemler', 'kaynak', 'tarih'],
      properties: {
        kalemler: {
          type: 'array',
          items: { type: 'object', additionalProperties: false, required: ['ad', 'fiyat'], properties: { ad: { type: 'string' }, fiyat: { type: 'string', description: 'ör. "350 TL"' } } }
        },
        kaynak: { type: 'string' },
        tarih: { type: 'string' }
      }
    },
    2500,
    true
  )
  return {
    kalemler: (v.kalemler ?? []).map((k) => ({ ad: String(k.ad ?? '').trim(), fiyat: String(k.fiyat ?? '').trim() })).filter((k) => k.ad && /\d/.test(k.fiyat)),
    kaynak: String(v.kaynak ?? '').trim(),
    tarih: String(v.tarih ?? '').trim()
  }
}

// CEVREMDEKI HYPE: bulunulan yerin cevresinde (km) son zamanlarda cok konusulan, yuksek puanli yerler.
// Tek cagri, en fazla 25 mekan; Google aramasi gerektirir (yalnizca Gemini). Bulamazsa bos liste (uydurmaz).
export const CEVRE_HYPE_EN_FAZLA = 25
export async function aiCevreHype(yer: string, konum: { lat: number; lon: number }, km: number, kayitliAdlar: string[]): Promise<MekanOnerisi[]> {
  if (saglayici() !== 'gemini') throw new Error('Çevremdeki Hype Google araması gerektirir; yalnızca Gemini anahtarıyla çalışır.')
  const v = await jsonCagri<{ mekanlar: MekanOnerisi[] }>(
    'Sen bir yeme-içme trend takipçisisin. Google’da güncel bilgilerle araştır: verilen KOORDİNATIN çevresinde, belirtilen mesafe İÇİNDE, ' +
      'SON ZAMANLARDA (son birkaç ay) çok konuşulan ve yüksek puanlı yeme-içme mekanlarını (restoran, kafe, tatlıcı, fırın, sokak lezzeti…) bul. ' +
      'Ölçütler: Google puanı, yorum sayısı ve sosyal medyada (Instagram, TikTok, YouTube) bahsedilme. Yalnızca gerçekten çok konuşulanları yaz; ' +
      `en fazla ${CEVRE_HYPE_EN_FAZLA} mekan. Mesafe dışındakileri, kapanmış yerleri ve zincirlerin sıradan şubelerini yazma. Böyle bir yer bulamazsan BOŞ liste döndür, UYDURMA. ` +
      'Puanı/yorum sayısını bulamazsan 0 yaz, UYDURMA. enlem/boylamı doğru yaz (bulamazsan 0). ' +
      'neden: mekanın NEDEN hype olduğu, tek kısa cümle (ör. "TikTok’ta künefesi viral oldu"). populerlik: sosyal medyadaki durum, kısa. ' +
      'fiyat: ₺ (uygun), ₺₺ (orta), ₺₺₺ (pahalı). ne_yenir: en çok konuşulan 1-3 şey. instagram: RESMİ kullanıcı adı (@ olmadan); emin değilsen boş. ' +
      'reklam: konuşulmasının kaynağı #işbirliği, #reklam, #sponsorlu, “ücretli ortaklık/paid partnership”, “davetliydim” gibi işaretli tanıtımlarsa true; emin değilsen false. ' +
      'yemek_fiyati, yemek_yorumu, paylasan, paylasim alanlarını boş bırak. Türkçe yaz.',
    `Bulunduğum yer: ${yer || 'bilinmiyor'}\nKoordinat: ${konum.lat.toFixed(5)}, ${konum.lon.toFixed(5)}\nMesafe: en fazla ${km} km` +
      `${kayitliAdlar.length ? `\nBunlar zaten kayıtlı, LİSTEYE KOYMA: ${kayitliAdlar.slice(0, 60).join(', ')}` : ''}`,
    {
      type: 'object',
      additionalProperties: false,
      required: ['mekanlar'],
      properties: {
        mekanlar: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['ad', 'tur', 'ilce', 'sehir', 'adres', 'enlem', 'boylam', 'neden', 'puan', 'yorumSayisi', 'fiyat', 'populerlik', 'ne_yenir', 'instagram', 'reklam'],
            properties: {
              ad: { type: 'string' },
              tur: { type: 'string' },
              ilce: { type: 'string' },
              sehir: { type: 'string' },
              adres: { type: 'string' },
              enlem: { type: 'number' },
              boylam: { type: 'number' },
              neden: { type: 'string' },
              puan: { type: 'number' },
              yorumSayisi: { type: 'integer' },
              fiyat: { type: 'string' },
              populerlik: { type: 'string' },
              ne_yenir: { type: 'array', items: { type: 'string' } },
              instagram: { type: 'string' },
              reklam: { type: 'boolean' }
            }
          }
        }
      }
    },
    7000,
    true
  )
  return (v.mekanlar ?? [])
    .filter((o) => o?.ad)
    .slice(0, CEVRE_HYPE_EN_FAZLA)
    .map((o) => ({
      ...o,
      neden: String(o.neden ?? '').trim(),
      populerlik: String(o.populerlik ?? '').trim(),
      ne_yenir: Array.isArray(o.ne_yenir) ? o.ne_yenir : [],
      puan: Number(o.puan) || 0,
      yorumSayisi: Number(o.yorumSayisi) || 0,
      yemek_fiyati: '',
      yemek_yorumu: '',
      link: '',
      instagram: instagramAdi(o.instagram),
      reklam: o.reklam === true
    }))
}

export interface MekanOnerisi {
  ad: string
  tur: string
  ilce: string
  sehir: string
  adres: string
  enlem: number
  boylam: number
  neden: string
  puan: number
  yorumSayisi: number
  fiyat: string // ₺ / ₺₺ / ₺₺₺ ya da kisi basi tahmini
  populerlik: string // sosyal medyadaki son durum
  ne_yenir: string[]
  link: string // (artik kullanilmiyor; yapay zeka alakasiz link uydurabiliyordu)
  instagram: string // mekanin resmi Instagram kullanici adi (@ olmadan); bilinmiyorsa bos
  yemek_fiyati: string // aranan yemegin bu mekandaki fiyati
  yemek_yorumu: string // aranan yemek hakkinda yorumlarda ne deniyor
  reklam: boolean // tanitim reklam / is birligi olarak isaretli
  paylasan?: string // (fenomen aramasi) mekani paylasan hesap
  paylasim?: string // (fenomen aramasi) o paylasimin linki; dogrulanamayan link bos
}

// Yalnizca gercek bir paylasim adresi bicimindeki linkler (YouTube video/shorts, Instagram gonderi/reel, TikTok video)
export function paylasimLinki(u: string): string {
  const x = String(u ?? '').trim()
  return /^https:\/\/(www\.|m\.)?(youtube\.com\/(watch\?v=|shorts\/)[\w-]{6,}|youtu\.be\/[\w-]{6,}|instagram\.com\/(p|reel|reels)\/[\w-]{5,}|tiktok\.com\/@[\w.]+\/video\/\d+)/i.test(x) ? x : ''
}

// MALZEME BOLUMLERI: bolumlu tarifte (alt katman, hamur, sos…) her malzemenin basina bolum adini ekler.
// Malzemelerin sirasi ve metni degismez; dogrulanamazsa bos liste.
export async function aiMalzemeBolumle(baslik: string, malzemeler: string[], adimlar: string[]): Promise<string[]> {
  const v = await jsonCagri<{ bolumler: string[] }>(
    'Bir tarifin malzeme listesi ve yapılış adımları verilecek. Adımlarda geçen bölümlere (ör. alt katman, orta katman, üst katman, hamur, ' +
      'iç harç, sos, krema) bakarak HER malzemenin hangi bölüme ait olduğunu bul. bolumler dizisine malzemelerle AYNI SIRADA ve AYNI SAYIDA, ' +
      'her malzeme için bölüm adını yaz (adımlarda geçtiği gibi, küçük harf, ör. "alt katman"). Malzeme listesi genelde bölüm sırasıyla yazılır; ' +
      'aynı malzeme iki kez geçiyorsa iki ayrı bölüme aittir. Bölüm yoksa boş yaz.',
    `Tarif: ${baslik}\n\nMalzemeler:\n${malzemeler.map((m, i) => `${i + 1}. ${m}`).join('\n')}\n\nAdımlar:\n${adimlar.map((m, i) => `${i + 1}. ${m}`).join('\n')}`,
    { type: 'object', additionalProperties: false, required: ['bolumler'], properties: { bolumler: { type: 'array', items: { type: 'string' } } } },
    600
  )
  const b = v.bolumler ?? []
  if (b.length !== malzemeler.length) return []
  return malzemeler.map((m, i) => {
    const ad = String(b[i] ?? '').trim().replace(/:$/, '')
    const sade = m.replace(/^[^:]{2,30}:\s*/, '')
    return ad ? `${ad.charAt(0).toLocaleUpperCase('tr')}${ad.slice(1)}: ${sade}` : sade
  })
}

// HESAP FISI: fotograftaki odenecek toplam tutar (TL); okunamazsa 0
export async function aiFisTutar(foto: string): Promise<number> {
  const m = foto.match(/^data:(image\/[a-z+]+);base64,(.+)$/)
  if (!m) return 0
  const v = await jsonCagri<{ toplam: number }>(
    'Restoran/kafe hesap fişi ya da adisyon fotoğrafından ÖDENECEK GENEL TOPLAMI (KDV ve servis dahil, indirim düşülmüş) TL olarak oku. ' +
      'Ara toplamı ya da tek kalemi değil, en sondaki genel toplamı yaz. Okuyamıyorsan 0.',
    [
      { type: 'image', mime: m[1], data: m[2] },
      { type: 'text', text: 'Bu fişin genel toplamı kaç TL?' }
    ],
    { type: 'object', additionalProperties: false, required: ['toplam'], properties: { toplam: { type: 'number' } } },
    300
  )
  const n = Number(v.toplam)
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0
}

// HYPE TARIFLER: son haftalarda sosyal medyada (Instagram, TikTok, YouTube) viral olan ev tarifleri (tek Google aramali istek)
export interface HypeTarif {
  ad: string
  neden: string // neden viral oldu / ne konusuluyor
  hesap: string // paylasan hesap ya da kanal
  platform: string
  link: string // paylasimin GERCEK linki; bulunamazsa bos
  malzemeler: string // kisa ana malzemeler
}
export async function aiHypeTarifler(filtre = ''): Promise<HypeTarif[]> {
  const v = await jsonCagri<{ tarifler: HypeTarif[] }>(
    'Sen bir yemek trendi takipçisisin. Google’da araştırarak Türkiye’de SON 2-4 HAFTADA Instagram, TikTok ve YouTube’da çok paylaşılan, ' +
      'viral/hype olan EV YEMEĞİ ve tatlı tariflerini bul (ör. "Dubai çikolatası", "TikTok makarnası" gibi). En fazla 8 tarif, en çok konuşulandan başla. ' +
      'neden: neden hype oldu, 1 cümle. hesap: tarifi yayan/bilinen hesap ya da kanal. link: o tarifin paylaşımının GERÇEK linki; ' +
      'emin değilsen boş bırak, UYDURMA. malzemeler: ana malzemeler kısaca. Restoran/mekan değil, evde yapılan tarifler. Türkçe.',
    `Bugün: ${new Date().toLocaleDateString('tr')}${filtre ? `\nİstenen tür: ${filtre}` : ''}`,
    {
      type: 'object',
      additionalProperties: false,
      required: ['tarifler'],
      properties: {
        tarifler: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['ad', 'neden', 'hesap', 'platform', 'link', 'malzemeler'],
            properties: {
              ad: { type: 'string' },
              neden: { type: 'string' },
              hesap: { type: 'string' },
              platform: { type: 'string' },
              link: { type: 'string' },
              malzemeler: { type: 'string' }
            }
          }
        }
      }
    },
    2500,
    true
  )
  const t = (x: unknown) => String(x ?? '').trim()
  return (v.tarifler ?? [])
    .map((x) => ({ ad: t(x.ad), neden: t(x.neden), hesap: t(x.hesap), platform: t(x.platform), link: /^https?:\/\//.test(t(x.link)) ? t(x.link) : '', malzemeler: t(x.malzemeler) }))
    .filter((x) => x.ad)
    .slice(0, 8)
}

// "@ad", "ad" ya da profil linki -> "ad"; gecersizse bos
// Aciklamada acik reklam isareti var mi? (yapay zekasiz kesin kontrol)
export function reklamMetni(metin: string): boolean {
  return /#(işbirliği|isbirligi|iş_birliği|reklam|sponsor|sponsorlu|ad|ads|sponsored|paidpartnership|ortaklık|gifted|davet)\b|ücretli ortaklık|paid partnership|reklam içerir|iş birliği ile|davetlisi olarak|davetli olarak/i.test(metin)
}

export function instagramAdi(x: unknown): string {
  const t = String(x ?? '').trim()
  const h = t.match(/instagram\.com\/([\w.]+)/i)?.[1] ?? t.replace(/^@/, '')
  return /^[\w.]{2,30}$/.test(h) ? h : ''
}

// Kullanicinin istegine ve bulundugu yere gore Google'da arastirip mekan onerir
export async function aiMekanOner(
  istek: string,
  yer: string,
  kayitliAdlar: string[],
  hesap = '',
  diyet = '',
  yemek?: { ad: string },
  km = 0 // 0: mesafe siniri yok
): Promise<MekanOnerisi[]> {
  const v = await jsonCagri<{ oneriler: MekanOnerisi[] }>(
    'Sen deneyimli bir yeme-içme rehberisin. Kullanıcının isteğine (canının çektiği yemek, mutfak türü, fiyat-performans, ortam…) ve ' +
      'BULUNDUĞU YERE göre Google’da güncel bilgilerle araştırıp en uygun 5 mekanı öner. Öncelik: isteğe uygunluk, yakınlık, ' +
      'Google puanı ve yorum sayısı, fiyat-performans ve son dönemde sosyal medyada (Instagram, TikTok, YouTube) ne kadar konuşulduğu. ' +
      'Kapanmış mekanları önerme. Puanı/yorum sayısını bulamazsan 0 yaz, UYDURMA. populerlik alanına sosyal medyadaki güncel durumu kısaca ' +
      'yaz (ör. "Son aylarda TikTok’ta çok paylaşılıyor", "Yerel favori, sosyal medyada az"). neden: neden önerdiğin, 1 cümle. ' +
      'fiyat: ₺ (uygun), ₺₺ (orta), ₺₺₺ (pahalı) ve biliniyorsa kişi başı tahmini. instagram: mekanın RESMİ Instagram kullanıcı adı (@ olmadan, ör. "mielcoffee"); emin değilsen boş, UYDURMA. ' +
      'reklam: paylaşım #işbirliği, #reklam, #sponsorlu, “ücretli ortaklık/paid partnership”, “davetliydim”, “hediye edildi” gibi işaretliyse ya da açıkça ücretli tanıtımsa true; emin değilsen false. ' +
      '(bulamazsan boş, UYDURMA). Türkçe yaz.' +
      (km
        ? ` MESAFE: YALNIZCA bulunduğum yerden en fazla ${km} km uzaktaki mekanları öner; daha uzaktakileri listeye koyma. enlem/boylamı doğru yaz.`
        : ' MESAFE: Sınır yok; yakındakilerden başla ama uzaktaki çok iyi/çok konuşulan yerleri de önerebilirsin.') +
      (hesap
        ? ` ÖNEMLİ: YALNIZCA şu hesap(lar)ın (Instagram/TikTok/YouTube) paylaşımlarında tanıttığı ya da önerdiği mekanlardan, bulunduğum yere ` +
          `${km ? `en fazla ${km} km uzaklıkta` : 'mesafe gözetmeksizin, yakından uzağa'} olanları öner: ${hesap}. En fazla 8 mekan. populerlik alanına HANGİ hesabın ` +
          'mekan hakkında ne dediğini yaz (ör. "@hesap: …"). paylasan alanına o hesabın adını, paylasim alanına mekanı anlattığı paylaşımın GERÇEK linkini yaz ' +
          '(YouTube videosu varsa onu, yoksa Instagram gönderisi/reels; arama sonucunda görmediğin linki UYDURMA, bilmiyorsan boş). Bu hesapların tanıttığı mekanı bulamazsan boş liste döndür; başka mekan ekleme.'
        : '') +
      (diyet
        ? ' DİYET: Kullanıcı diyetisyeninin planına uyuyor; bilgisi aşağıda. YALNIZCA menüsünde bu öğün hedefine uyan yemek olan ' +
          '(ızgara, haşlama, buharda, salata, çorba, yoğurtlu, tam tahıllı vb.) restoranları öner; en yakından başla. ne_yenir alanına bu ' +
          'hedefe uyacak SOMUT sipariş önerisini yaz (yemek + porsiyon + değişiklik, ör. "Izgara tavuk, pilav yerine salata, sos ayrı"). ' +
          'neden alanına o siparişin tahmini kalori ve proteinini yaz (ör. "~520 kcal, 40 g protein — öğle hedefine uygun").'
        : '') +
      (yemek
        ? ` YEMEK ARAMASI: Kullanıcı "${yemek.ad}" yemek istiyor. YALNIZCA bu yemeği yapan ve bu yemeği iyi yorum almış mekanları, ` +
          `mesafe sınırına uyanlardan öner (en iyi yorumlanandan başla, en fazla 8). yemek_fiyati alanına bu yemeğin ` +
          'o mekandaki GÜNCEL fiyatını yaz (menü/sipariş uygulaması; bulamazsan boş, UYDURMA). yemek_yorumu alanına yorumlarda bu yemek ' +
          'hakkında ne denildiğini kısa yaz (ör. "Çıtır, porsiyonu büyük, patatesi taze").'
        : ''),
    `İstek: ${istek}\nBulunduğum yer: ${yer}${diyet ? `\nDiyet bilgisi:\n${diyet}` : ''}${kayitliAdlar.length ? `\nZaten kayıtlı mekanlarım (uygunsa önerebilirsin): ${kayitliAdlar.slice(0, 40).join(', ')}` : ''}`,
    {
      type: 'object',
      additionalProperties: false,
      required: ['oneriler'],
      properties: {
        oneriler: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['ad', 'tur', 'ilce', 'sehir', 'adres', 'enlem', 'boylam', 'neden', 'puan', 'yorumSayisi', 'fiyat', 'populerlik', 'ne_yenir', 'instagram', 'yemek_fiyati', 'yemek_yorumu', 'reklam', 'paylasan', 'paylasim'],
            properties: {
              ad: { type: 'string' },
              tur: { type: 'string' },
              ilce: { type: 'string' },
              sehir: { type: 'string' },
              adres: { type: 'string' },
              enlem: { type: 'number' },
              boylam: { type: 'number' },
              neden: { type: 'string' },
              puan: { type: 'number' },
              yorumSayisi: { type: 'integer' },
              fiyat: { type: 'string' },
              populerlik: { type: 'string' },
              ne_yenir: { type: 'array', items: { type: 'string' } },
              instagram: { type: 'string' },
              reklam: { type: 'boolean' },
              yemek_fiyati: { type: 'string' },
              yemek_yorumu: { type: 'string' },
              paylasan: { type: 'string' },
              paylasim: { type: 'string' }
            }
          }
        }
      }
    },
    3000,
    true
  )
  return (v.oneriler ?? [])
    .filter((o) => o?.ad)
    .slice(0, 8)
    .map((o) => ({ ...o, yemek_fiyati: String(o.yemek_fiyati ?? '').trim(), yemek_yorumu: String(o.yemek_yorumu ?? '').trim(), link: '', instagram: instagramAdi(o.instagram), reklam: o.reklam === true, paylasan: String(o.paylasan ?? '').trim(), paylasim: paylasimLinki(o.paylasim ?? ''), puan: puanTemizle(o.puan), yorumSayisi: Math.max(0, Math.round(Number(o.yorumSayisi) || 0)), ne_yenir: (o.ne_yenir ?? []).filter(Boolean) }))
}

// Mekana giden unluler: kim, ne dedi, paylasiminin linki (Google aramasiyla)
export async function aiMekanUnluler(m: { ad: string; ilce: string; sehir: string }): Promise<{ kisi: string; ozet: string; link: string; yedigi: string; tarih: string }[]> {
  const v = await jsonCagri<{ liste: { kisi: string; ozet: string; link: string; yedigi: string; tarih: string }[] }>(
    'Sen bir yeme-içme mekanı araştırmacısısın. Google’da bu mekana giden ünlüleri (sanatçı, sporcu, tanınmış yemek fenomeni, şef, ' +
      'gezi/yemek YouTuber’ı) ara: Instagram/TikTok/YouTube paylaşımları, haberler, röportajlar. Her biri için kişinin adını, mekan hakkında ' +
      'ne dediğini/yorumunu (1-2 cümle), orada ne yediğini (biliniyorsa), ne zaman gittiğini (paylaşım tarihi; ay-yıl yeterli, bilinmiyorsa boş) ' +
      've paylaşımın/videonun GERÇEK linkini yaz. Linki bulamadıysan boş bırak; LİNK ya da ' +
      'ünlü ziyareti UYDURMA. Emin olmadığın kişiyi yazma. Bulamazsan boş liste. En fazla 8 kişi. Türkçe.',
    `Mekan: ${m.ad}\nYer: ${[m.ilce, m.sehir].filter(Boolean).join(', ')}`,
    {
      type: 'object',
      additionalProperties: false,
      required: ['liste'],
      properties: {
        liste: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['kisi', 'ozet', 'link', 'yedigi', 'tarih'],
            properties: { kisi: { type: 'string' }, ozet: { type: 'string' }, link: { type: 'string' }, yedigi: { type: 'string' }, tarih: { type: 'string' } }
          }
        }
      }
    },
    2000,
    true
  )
  return (v.liste ?? [])
    .map((x) => ({ kisi: String(x.kisi ?? '').trim(), ozet: String(x.ozet ?? '').trim(), yedigi: String(x.yedigi ?? '').trim(), tarih: String(x.tarih ?? '').trim(), link: /^https?:\/\//.test(String(x.link ?? '').trim()) ? String(x.link).trim() : '' }))
    .filter((x) => x.kisi)
    .slice(0, 8)
}

// PILAV PISIRICI UYARLAMASI (Instant Pot MRRC2001WE). Sonuc her zaman kural denetiminden gecer.
export async function aiPilavPisirici(r: {
  title: string
  servings: number
  ingredients: string[]
  steps: string[]
  notes: string
  tags?: string[]
}): Promise<import('./pisirici').PpSurum> {
  const { PP_KILAVUZ, PP_CIHAZLAR, ppAdimTemizle, ppDenetle, ppCihaz } = await import('./pisirici')
  const cihaz = PP_CIHAZLAR.find((c) => c.id === ppCihaz())?.ad ?? PP_CIHAZLAR[0].ad
  const schema = {
    type: 'object',
    additionalProperties: false,
    required: ['ingredients', 'steps', 'warnings', 'uygun'],
    properties: {
      uygun: { type: 'boolean', description: 'Bu tarif bu cihazda yapılabiliyor mu (derin kızartma ise false)' },
      ingredients: { type: 'array', items: { type: 'string' }, description: 'Malzemeler; ölçüler korunur, mümkünse gram/bardak' },
      warnings: { type: 'array', items: { type: 'string' } },
      steps: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['text', 'ingredients', 'mod', 'dakika', 'kapak', 'sepet', 'su', 'keepWarm', 'butonlar', 'tip'],
          properties: {
            text: { type: 'string' },
            ingredients: { type: 'string', description: 'Bu adımda hazneye giren malzemeler; yoksa boş' },
            mod: { type: 'string', enum: ['', 'whiteRice', 'brownRice', 'carbReduce', 'mixedGrains', 'quinoa', 'steam', 'slowCook', 'saute', 'keepWarm'], description: 'Cihaz dışı adımda boş' },
            dakika: { type: 'number', description: 'Süre dakika; pirinç modlarında 0' },
            kapak: { type: 'string', enum: ['', 'acik', 'kapali'] },
            sepet: { type: 'boolean' },
            su: { type: 'string', description: 'Steam adımında hazneye konan su (ör. "1 bardak"); diğerlerinde boş' },
            keepWarm: { type: 'string', enum: ['', 'acik', 'kapali', 'low', 'high'] },
            butonlar: { type: 'string', description: 'Düğme sırası: "Menu Select ile Slow Cook seç, + / - ile 6 sa yap, Start’a bas"' },
            tip: { type: 'string' }
          }
        }
      }
    }
  }
  const system = [
    `Sen bir pilav pişirici (rice cooker) uzmanısın. Cihaz: ${cihaz}. Verilen tarifi BU cihazda adım adım yapılacak hale getir. Türkçe yaz.`,
    'CİHAZIN MODLARI (yalnızca bunlar var, aynen kullan):',
    ...PP_KILAVUZ.map((x) => `- ${x}`),
    'DÖNÜŞÜM KURALLARI:',
    '- Eritme (çikolata, tereyağı): Sauté, kapak açık, 2-3 dakika, sürekli karıştır, sonra Cancel. White Rice ile eritme yapma.',
    '- Kavurma, soğan, kıyma: Sauté, kapak açık.',
    '- Beyaz pilav: White Rice, su oranına uy. Şehriyeli pilavda önce Sauté ile şehriyeyi kavur, sonra pirinç + su ekleyip White Rice’a al.',
    '- Buharda sebze, balık: Steam, sepet + su (su miktarını yaz).',
    '- Güveç, kuru fasulye, et haşlama: Slow Cook.',
    '- Kek, brownie, fırın tatlısı: White Rice KULLANMA (hamur susuz, makine erken Keep Warm’e geçer, altı yanar). Slow Cook, 1 saat 30 dakika; 1 saatte kürdanla kontrol et, hafif nemli kırıntı kalıyorsa tamam. (Uygulama ayrıca kalıpla Steam 35–40 dk seçeneğini kendisi ekler.)',
    '- Fırın dönüşümü: fırın 180 °C 25-30 dk kek = Slow Cook 1 sa 30 dk; fırın 200 °C sebze = Steam 10-15 dk.',
    '- Sauté kendi durmaz (30 dk varsayılan): adımın sonunda Cancel’a basılır. Slow Cook ve White Rice bitince hemen Cancel; pilavda END yazınca kapağı 10 dakika açma, sonra Cancel.',
    '- Isıtma: Keep Warm Low veya High.',
    '- Derin kızartma isteyen tarif: uygun=false, uyarıya "Bu pişiricide olmaz" yaz, zorlama.',
    '- Fırında çıtır isteyen tarif: "Aynı çıtırlık olmaz, nemli olur" uyarısı ekle.',
    '- Sauté adımında kapak kapalı yazma. Steam adımında sepet ve su miktarını mutlaka yaz. MAX çizgisini aşma.',
    '- Her cihaz adımında butonlar alanına düğme sırasını yaz: "Menu Select ile Slow Cook seç, + / - ile 1 sa 30 dk yap, Start’a bas". Bu makinede Time düğmesi YOK, asla yazma.',
    '- MAX çizgisi hacimle ölçülür (yaklaşık 2,8 litre): toplam hacim buna yaklaşıyorsa yarıya indir ya da iki seferde pişir. Keep Warm pişirme modu değildir; yalnızca bilerek sıcak tutmak için seçilir. Kek hamuru 1 kg’dan azsa: "Hazneye göre az, 2 katına çıkar ya da kalıpla Steam’de pişir".',
    '- Malzeme hazırlama, kalıba dökme, soğutma gibi cihaz dışı adımlarda mod boş kalsın.',
    '- Cancel, Start, Menu Select, Keep Warm kapatma, kapak kapatma ayrı ADIM OLMAZ; bunları ait olduğu adımın butonlar alanına yaz. Adımlar yalnızca gerçek pişirme ve hazırlık işleri.',
    '- "Aynı çıtırlık olmaz" uyarısını yalnızca fırında çıtır, kızartma, airfryer, çıtır, pane, kızarmış istenen tariflerde yaz; tavada, haşlama, soslu, güveç, buharda tariflerde yazma.'
  ].join('\n')
  const icerik = `TARİF: ${r.title}\nPorsiyon: ${r.servings || '-'}\nMALZEMELER:\n${r.ingredients.join('\n')}\nYAPILIŞI:\n${r.steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}${r.notes ? `\nNOT: ${r.notes}` : ''}`
  const v = await jsonCagri<{ ingredients: string[]; steps: Record<string, unknown>[]; warnings: string[]; uygun: boolean }>(system, icerik, schema, 5000)
  const temiz = (v.steps ?? []).map((x) => ppAdimTemizle(x as Parameters<typeof ppAdimTemizle>[0]))
  const pp = {
    ingredients: (v.ingredients ?? []).map(String).filter(Boolean),
    steps: temiz.map(({ hamMod: _h, ...a }) => a),
    warnings: (v.warnings ?? []).map(String).filter(Boolean),
    uygun: v.uygun !== false,
    cihaz: ppCihaz(),
    createdAt: Date.now()
  }
  return ppDenetle(pp, { title: r.title, tags: r.tags, steps: r.steps }, temiz.map((a) => a.hamMod))
}

// Etkinlik aramasinda tek gunluk aramada bakilan bilet platformlari (her biri icin ayri arama yapilmaz)
export const BILET_PLATFORMLARI = [
  // Buyuk / ana
  'Biletix', 'Passo', 'Biletinial', 'Bubilet', 'Mobilet', 'Biletino', 'iTicket', 'Biletiva', 'Biletwise', 'Biletall',
  // Tiyatroya ozel + kurum gisesi
  'Tiyatrolar.com.tr', 'Tiyatro.co', 'Sanatcepte', 'Devlet Tiyatroları gişesi', 'Devlet Opera ve Balesi gişesi', 'Zorlu PSM kendi gişesi',
  // Festival / gece / genclik
  'Bugece', 'BiletimGO', 'Biletevo', 'Biletono', 'EventPal', 'Etkinlik.io', 'Biletway', 'Etko', 'KonserBilet',
  // Kucuk / yeni / ikinci el
  'Mybilet', 'Biletalsat', 'Yesbilet', 'Bilet Dükkanı', 'Stubhub Türkiye', 'Viagogo Türkiye',
  // Muze
  'MüzeKart', 'muze.gov.tr bilet sayfası'
]
// [SECILI SEHIR]'DE BU HAFTA: secili sehir ve cevresinin 30 gunluk etkinlikleri (Tiyatro, Stand-up, Konser, Festival, Sergi).
// Google aramasi gerektirir (yalnizca Gemini). Bulamazsa bos liste (uydurmaz).
export async function aiSakaryaBuHafta(bas: string, son: string, sehir = 'Sakarya', isim = ''): Promise<{ ad: string; tur: string; tarih: string; saat: string; yer: string; fiyat: string; link: string; satis_yeri?: string; bilet_link?: string; satisYeri?: string; biletLink?: string; belediye?: boolean; adres?: string; aciklama?: string; sure?: string; seanslar?: string[]; il?: string }[]> {
  if (saglayici() !== 'gemini') throw new Error('Etkinlik araması Google araması gerektirir; yalnızca Gemini anahtarıyla çalışır (Ayarlar › Yapay zeka).')
  // İstanbul iki yaka olarak aranir: yalnizca secilen yakadaki ilceler
  const il = sehir.startsWith('İstanbul') ? 'İstanbul' : sehir
  const yaka = sehir.includes('Avrupa') ? 'Avrupa Yakası' : sehir.includes('Anadolu') ? 'Anadolu Yakası' : ''
  // Belediye sayfalari: yalnizca Kocaeli ve Sakarya Büyükşehir (İBB ve digerleri bakilmaz)
  const belediyeli = il === 'Sakarya' || il === 'Kocaeli'
  const nerede = yaka ? `İstanbul’un ${yaka}’ndaki ilçelerinde (YALNIZCA bu yaka; diğer yakadaki etkinlikleri YAZMA)` : `${sehir} ilinde (merkez ve ilçeleri) ve yakın çevresinde`
  const v = await jsonCagri<{ etkinlikler: { ad: string; tur: string; tarih: string; saat: string; yer: string; fiyat: string; link: string; satis_yeri?: string; bilet_link?: string; satisYeri?: string; biletLink?: string; belediye?: boolean; adres?: string; aciklama?: string; sure?: string; seanslar?: string[]; il?: string }[] }>(
    'Sen bir etkinlik takipçisisin. Google’da güncel bilgilerle araştır: ' +
      // ISIM ARAMASI: yalnizca o isim (sanatci, oyun, gosteri); sehirle sinirli degil
      (isim
        ? `YALNIZCA şu isimle ilgili etkinlikleri ara: "${isim}" (sanatçı, oyun, gösteri ya da etkinlik adı). Türkiye genelinde, hangi şehirde olursa olsun; başka etkinlik YAZMA. `
        : `${nerede}, `) +
      'verilen tarih aralığında yapılacak etkinlikleri bul. Yalnızca şu 5 tür: Tiyatro, Stand-up (stand-up ve tek kişilik komedi gösterileri; bunları Tiyatro diye yazma), Konser, Festival, Sergi (müze, galeri ve kültür merkezlerindeki sergiler). Sinema ve film seansı YAZMA. ' +
      'KAYNAKLAR (hepsine BU TEK arama içinde bak): Google araması ve şu bilet satış platformlarının hepsi: ' +
      `${BILET_PLATFORMLARI.join(', ')}. Büyük küçük ayırma, hiçbirini atlama. Listede olmayan ama Türkiye’de geçerli yeni / küçük bir bilet platformunda bulursan onu da yaz (gerçek linkiyle; UYDURMA). ` +
      (belediyeli
        ? 'Ayrıca yalnızca şu iki belediyenin kültür / etkinlik sayfaları: Kocaeli Büyükşehir Belediyesi ve Sakarya Büyükşehir Belediyesi; özellikle ücretsiz konser, tiyatro, stand-up ve festival için kontrol et. Başka belediye sayfasına bakma. '
        : 'Belediye sayfalarına bakma. ') +
      'Konser, tiyatro, stand-up ve festival için bu platformlardaki satış sayfasına bak. ' +
      'adres: mekanın açık adresi; aciklama: etkinliği anlatan tek kısa cümle; sure: süre (ör. "120 dk"). Üçünü de bulamazsan boş bırak, UYDURMA. Tarihi bulamazsan tarih boş kalsın, UYDURMA. seanslar: boş liste. ' +
      'belediye: etkinlik Kocaeli ya da Sakarya Büyükşehir Belediyesi’nin kültür / etkinlik sayfasında duyurulmuşsa true, değilse false. En fazla 60 etkinlik; yakın tarihlilere öncelik ver. ' +
      'tur: tam olarak "Tiyatro", "Stand-up", "Konser", "Festival" ya da "Sergi". tarih: YYYY-AA-GG; aralığın DIŞINDAKİ etkinliği yazma. ' +
      'saat: SS:DD; bilinmiyorsa boş bırak, UYDURMA. yer: salon / mekan adı ve ilçe. fiyat: bilet fiyatı (ör. "250 TL"); ücretsizse tam olarak "Ücretsiz"; bulamazsan boş bırak, UYDURMA. ' +
      'link: etkinliğin gerçek sayfası; bulamazsan boş bırak, UYDURMA. ' +
      'satis_yeri: biletin satıldığı platformun adı (yukarıdaki listeden; gişe ise "Gişe"); bulamazsan boş. bilet_link: biletin satın alındığı GERÇEK sayfanın linki (aramada bulduğun); bulamazsan boş bırak, UYDURMA. ' +
      'ŞEHİR ADRESTEN: etkinliğin şehrine sayfadaki şehir etiketinden DEĞİL, mekanın ADRES satırından bak. Örnek: adres "… Adapazarı / Sakarya" ise şehir Sakarya’dır; sayfadaki şehir etiketi başka yazsa bile ona bakma. il: adres satırındaki il adı (bulamazsan boş). ' +
      'Bubilet ve Biletinial’in şehir / etkinlik sayfalarına MUTLAKA bak: tarihi aralık içinde olan ve bu ikisinden birinde bilet linki bulunan etkinlik varsa onu listeye yaz, listeyi BOŞ bırakma. ' +
      'Etkinlik bulamazsan BOŞ liste döndür. Türkçe yaz.',
    `Tarih aralığı: ${bas} ile ${son} arası (ikisi de dahil)\n${isim ? `İsim: ${isim}` : `Yer: ${sehir} ve çevresi`}`,
    {
      type: 'object',
      additionalProperties: false,
      required: ['etkinlikler'],
      properties: {
        etkinlikler: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['ad', 'tur', 'tarih', 'saat', 'yer', 'fiyat', 'link', 'satis_yeri', 'bilet_link', 'belediye', 'adres', 'aciklama', 'sure', 'seanslar', 'il'],
            properties: {
              ad: { type: 'string' },
              tur: { type: 'string' },
              tarih: { type: 'string' },
              saat: { type: 'string' },
              yer: { type: 'string' },
              fiyat: { type: 'string' },
              link: { type: 'string' },
              satis_yeri: { type: 'string' },
              bilet_link: { type: 'string' },
              belediye: { type: 'boolean' },
              adres: { type: 'string' },
              aciklama: { type: 'string' },
              sure: { type: 'string' },
              seanslar: { type: 'array', items: { type: 'string' } },
              il: { type: 'string' }
            }
          }
        }
      }
    },
    12000,
    true
  )
  return (v.etkinlikler ?? []).filter((e) => e?.ad).map((e) => ({
    ad: String(e.ad).trim(),
    tur: String(e.tur ?? '').trim(),
    tarih: String(e.tarih ?? '').trim(),
    saat: String(e.saat ?? '').trim(),
    yer: String(e.yer ?? '').trim(),
    fiyat: String(e.fiyat ?? '').trim(),
    link: /^https?:\/\//.test(String(e.link ?? '')) ? String(e.link).trim() : '',
    satisYeri: String(e.satis_yeri ?? '').trim(),
    biletLink: /^https?:\/\//.test(String(e.bilet_link ?? '')) ? String(e.bilet_link).trim() : '',
    belediye: e.belediye === true,
    adres: String(e.adres ?? '').trim(),
    aciklama: String(e.aciklama ?? '').trim(),
    sure: String(e.sure ?? '').trim(),
    seanslar: Array.isArray(e.seanslar) ? e.seanslar.map((x) => String(x).trim()) : [],
    il: String(e.il ?? '').trim()
  }))
}

// GEZIMI PLANLA: sohbetten toplanan bilgiyle gun gun plan. TEK cagri; plan telefonda saklanir, her mesajda yeniden yazilmaz.
export interface GeziDurakAi {
  saat: string
  ad: string
  tur: string
  aciklama: string
  acik?: 'acik' | 'kapali' | 'bilinmiyor' // o gun ve o saatte acik mi
  acikNot?: string // calisma saati / kapali gun (biliniyorsa)
  yurumeDk?: number // bir onceki duraktan yuruyerek (0 = yurunmez / ilk durak)
  aracDk?: number // bir onceki duraktan aracla (0 = arac yok)
  etkinlik?: string // durak, verilen etkinlik listesinden biriyse o etkinligin adi
  semt?: string // duragin semti / ilcesi (haritada gruplama ve yol tarifi icin)
}
const GEZI_DURAK_SEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['saat', 'ad', 'tur', 'aciklama', 'acik', 'acikNot', 'yurumeDk', 'aracDk', 'semt', 'etkinlik'],
  properties: {
    semt: { type: 'string' },
    etkinlik: { type: 'string' },
    saat: { type: 'string' },
    ad: { type: 'string' },
    tur: { type: 'string' },
    aciklama: { type: 'string' },
    acik: { type: 'string', enum: ['acik', 'kapali', 'bilinmiyor'] },
    acikNot: { type: 'string' },
    yurumeDk: { type: 'integer' },
    aracDk: { type: 'integer' }
  }
}
export async function aiGeziPlan(b: {
  anlatim: string
  gun: number
  kimlerle: string
  cikis: string
  cocuk?: boolean
  cocukYas?: string // yazildigi gibi; bos = yas belirtilmedi
  baslangic?: string // "2026-12-05 Cumartesi" ya da bos (bilinmiyor)
  kultur?: { saat: number; yer: string; kayitli: string[] } // Kültürel yerler: yalnizca kulturel mekanlar, tek gun
  etkinlikler?: string[] // plan gunlerinde o sehirdeki etkinlikler: "ad | tarih saat | yer" (etkinlik aramasindan; uydurulmaz)
  sabit?: string[] // gomulu sabit kulturel yerler (o sehirde): "ad (tür, ilçe)"; acik / kapali uygulamada gomulu veriden bulunur
}): Promise<{ baslik: string; gunler: GeziDurakAi[][] }> {
  const kulturKural = b.kultur
    ? 'KÜLTÜREL PLAN: ağırlık müze, tarihi yer, ören yeri, cami, kilise, kültür merkezi, sergi, galeri, tiyatro binası gibi kültürel mekanlarda olsun. Alışveriş, eğlence yeri KOYMA. ' +
      'Kullanıcı açıkça kahvaltı / yemek mekanı istediyse onu da plana koy (tur: "Kahvaltı" ya da öğün adı); istemediyse yeme-içme yalnızca mola olarak girsin (tur: "Mola"). ' +
      `Plan TEK GÜN ve toplam ${b.kultur.saat} saat sürsün; bu süreye rahat sığacak kadar durak koy ("her günde 4-7 durak" kuralı burada geçerli değil). ` +
      'Kullanıcının anlattığı yerde uygun kültürel mekan bulamazsan gunler listesini BOŞ döndür, UYDURMA. '
    : ''
  const etkinlikKural = b.etkinlikler?.length
    ? 'ETKİNLİKLER: kullanıcı mesajının sonunda "O günkü etkinlikler" listesi var (gerçek etkinlik aramasından). Kullanıcı etkinlik istediyse ya da saatler uyuyorsa bu listeden uygun olanı plana durak olarak koy: saatini etkinliğin saatine göre yaz, tur: "Etkinlik". ' +
      'Listede OLMAYAN etkinlik UYDURMA. etkinlik: durak bu listeden biriyse o etkinliğin adını AYNEN yaz; değilse boş bırak. '
    : 'etkinlik: boş bırak. '
  const sabitKural = b.sabit?.length
    ? 'GÖMÜLÜ SABİT YERLER: kullanıcı mesajının sonunda "Gömülü sabit yerler" listesi var (müze, ören yeri, tarihi yer…). Kültürel durakları öncelikle bu listeden ve kayıtlı mekanlardan seç; adını listedeki gibi AYNEN yaz. ' +
      'Bu listedeki yerler için Google’da çalışma saati ARAMA: acik "bilinmiyor", acikNot boş bırak (uygulama kendi verisinden doldurur). '
    : ''
  const cocukKural = b.cocuk
    ? 'ÇOCUK VAR: yürüme kısa olsun (duraklar arası en fazla 10 dk yürüme), merdivensiz ve bebek arabasına uygun yerler seç, yemekleri erken saate koy (öğle en geç 12:30, akşam en geç 18:30), ' +
      'geç saate (19:00 sonrası) konser, tiyatro, gösteri KOYMA, her günün ortasına bir oyun molası (park, oyun alanı) koy. ' +
      (b.cocukYas ? `Çocukların yaşı: ${b.cocukYas}; yaşa uygun seç. ` : 'Çocukların yaşı BELİRTİLMEDİ: yaş UYDURMA, her yaşa uygun genel yerler seç. ')
    : ''
  const v = await jsonCagri<{ baslik: string; gunler: { duraklar: GeziDurakAi[] }[] }>(
    'Sen bir gezi planlayıcısısın. Kullanıcının anlattığına göre GÜN GÜN, saat sırasıyla gezi planı yaz. ' +
      `Tam olarak ${b.gun} gün planla; her günde 4-7 durak. Duraklar gerçek, bilinen yerler olsun (gezilecek yer, yemek molası, kahve, manzara…); emin olmadığın yeri YAZMA, UYDURMA. ` +
      'İlk günün ilk durağı çıkış saatine göre başlasın; duraklar arası yol süresi gerçekçi olsun. Kimlerle gidildiğine uygun seç (çocuk, yaşlı, arkadaş grubu…). ' +
      'saat: SS:DD. ad: yerin adı. tur: tek-iki kelime (ör. Kahvaltı, Müze, Manzara, Yürüyüş, Mola, Oyun molası, Akşam yemeği). aciklama: tek kısa cümle, neden / ne yapılır. ' +
      cocukKural +
      kulturKural +
      sabitKural +
      etkinlikKural +
      'AÇIK / KAPALI: her durağın o GÜN ve o SAATTE açık olup olmadığını Google’da çalışma saatlerine bakarak kontrol et. Kapalıysa o saate KOYMA: saatini açık olduğu bir saate çek. ' +
      'acik: "acik" (o saatte açık olduğunu doğruladın), "kapali" (o saatte kapalı ama saatini değiştiremedin), "bilinmiyor" (çalışma saatini bulamadın; UYDURMA). ' +
      'Park, sahil, meydan gibi her zaman açık yerler "acik". acikNot: bulduğun çalışma saati ya da kapalı günü (ör. "09:00-17:00, Pazartesi kapalı"); bulamadıysan boş. ' +
      'ROTA: durakları HARİTADAKİ KONUMUNA göre sırala. Birbirine yakın durakları aynı güne ve aynı saat dilimine koy; aynı semte iki kere gidip gelme. ' +
      'Günü semtlere göre grupla (ör. sabah bir semt, öğleden sonra başka semt) ve bu düzeni koru; grup içinde duraklar arası yürüme / araç süresi en kısa olacak şekilde sırala. ' +
      'Kullanıcı bir durağın ne zaman olacağını söylediyse (ör. "şurası sabah olsun") o durağı o saatte SABİT tut, diğerlerini ona göre sırala. ' +
      'semt: durağın bulunduğu semt / mahalle / ilçe (ör. "Kırkpınar, Sapanca"); bilmiyorsan boş bırak, UYDURMA. ' +
      'YÜRÜME: yurumeDk = bir önceki duraktan yürüyerek kaç dakika (yürünmüyorsa ya da günün ilk durağıysa 0); aracDk = araçla gidiliyorsa kaç dakika (yoksa 0). ' +
      'Üst üste 2 duraktan fazla yürüme olmasın: araya bir kafe / mola durağı (tur: "Mola") koy. ' +
      'baslik: planın kısa adı (ör. "2 gün Sapanca"). Türkçe yaz.',
    `Anlattıkları: ${b.anlatim}\nKaç gün: ${b.gun}\nKimlerle: ${b.kimlerle || 'belirtilmedi'}\nÇıkış saati: ${b.cikis || 'belirtilmedi'}` +
      `\nİlk gün: ${b.baslangic || 'belirtilmedi (haftanın günü bilinmiyor: yalnızca saate göre kontrol et, kapalı günü acikNot’a yaz)'}` +
      (b.cocuk ? `\nÇocuk: var${b.cocukYas ? `, yaş: ${b.cocukYas}` : ', yaş belirtilmedi'}` : '') +
      (b.kultur
        ? `\nSüre: ${b.kultur.saat} saat${b.kultur.yer ? `\nSeçili şehir (anlattıklarımda başka şehir / yer yoksa burası; başka şehir yazdıysam o şehri kullan): ${b.kultur.yer}` : ''}` +
          (b.kultur.kayitli.length ? `\nSeçili şehirdeki kayıtlı kültürel mekanlarım (yakınsa ve uygunsa kullan): ${b.kultur.kayitli.slice(0, 30).join(', ')}` : '')
        : '') +
      (b.sabit?.length ? `\nGömülü sabit yerler:\n${b.sabit.slice(0, 40).join('\n')}` : '') +
      (b.etkinlikler?.length ? `\nO günkü etkinlikler:\n${b.etkinlikler.slice(0, 25).join('\n')}` : ''),
    {
      type: 'object',
      additionalProperties: false,
      required: ['baslik', 'gunler'],
      properties: {
        baslik: { type: 'string' },
        gunler: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['duraklar'], properties: { duraklar: { type: 'array', items: GEZI_DURAK_SEMA } } } }
      }
    },
    6500,
    true
  )
  return { baslik: String(v.baslik ?? '').trim(), gunler: (v.gunler ?? []).map((g) => (g?.duraklar ?? []).filter((d) => d?.ad)) }
}

// "Sunu degistir": plan YENIDEN YAZILMAZ. Yalnizca degisen duraklar doner (kucuk, aramasiz, ucuz cagri).
export interface GeziDegisiklik {
  islem: 'degistir' | 'ekle' | 'cikar'
  id: number // degistir / cikar: durak no; ekle: 0
  gun: number // 1'den baslar (ekle icin)
  saat: string
  ad: string
  tur: string
  aciklama: string
  acik?: 'acik' | 'kapali' | 'bilinmiyor'
  acikNot?: string
  yurumeDk?: number
  aracDk?: number
  semt?: string
  sabit?: boolean // kullanici bu duragin zamanini sabitledi (ör. "sabah olsun")
}
export async function aiGeziDegistir(
  ozet: string,
  istek: string,
  baglam: string
): Promise<{ cevap: string; degisiklikler: GeziDegisiklik[] }> {
  const v = await jsonCagri<{ cevap: string; degisiklikler: GeziDegisiklik[] }>(
    'Bir gezi planında kullanıcının istediği KÜÇÜK değişikliği yap. Planı yeniden yazma: YALNIZCA değişen durakları döndür. ' +
      'Her satır: #no | gün | saat | ad | tür | semt. Başında [KALSIN] olan duraklara DOKUNMA: ne saati ne yeri değişir. ' +
      'ROTA: değişiklikten sonra da duraklar haritada mantıklı sırada kalsın: birbirine yakın duraklar art arda, aynı semte iki kere gidip gelinmesin, semt grupları korunsun. ' +
      'Kullanıcı bir durağın zamanını söylediyse (ör. "şu durak sabah olsun") o durağı o saate al ve sabit = true yaz; gerekiyorsa [KALSIN] OLMAYAN diğer durakların yalnızca saatini değiştirerek sırayı ona göre düzelt (onlar için de "degistir" döndür, sabit = false). ' +
      'semt: değişen / eklenen durağın semti; bilmiyorsan boş. ' +
      'islem: "degistir" (id = o durağın no’su; yeni saat/ad/tur/aciklama), "ekle" (id = 0; gun, saat, ad, tur, aciklama), "cikar" (id = no). ' +
      'AÇIK / KAPALI: değiştirdiğin ya da eklediğin her durağın o GÜN ve o SAATTE açık olup olmadığını Google’da çalışma saatlerine bakarak kontrol et. Kapalıysa o saate KOYMA: saatini açık olduğu bir saate çek. ' +
      'acik: "acik" (doğruladın), "kapali" (o saatte kapalı ama saatini değiştiremedin), "bilinmiyor" (çalışma saatini gerçekten bulamadın; UYDURMA). Park, sahil, meydan gibi her zaman açık yerler "acik". ' +
      'acikNot: bulduğun çalışma saati ya da kapalı günü; bulamadıysan boş. yurumeDk: bir önceki duraktan yürüyerek kaç dakika (yürünmüyorsa 0); aracDk: araçla kaç dakika (yoksa 0). "cikar" için bu alanları boş / 0 bırak. ' +
      'İstenmeyen hiçbir durağı değiştirme. Yerler gerçek olsun, UYDURMA. cevap: ne değiştirdiğini anlatan tek kısa cümle. İstek anlaşılmıyorsa boş liste döndür ve cevap’ta kısaca sor. Türkçe yaz.',
    `Gezi: ${baglam}\nPlan:\n${ozet}\n\nİstek: ${istek}`,
    {
      type: 'object',
      additionalProperties: false,
      required: ['cevap', 'degisiklikler'],
      properties: {
        cevap: { type: 'string' },
        degisiklikler: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['islem', 'id', 'gun', 'saat', 'ad', 'tur', 'aciklama', 'acik', 'acikNot', 'yurumeDk', 'aracDk', 'semt', 'sabit'],
            properties: {
              islem: { type: 'string', enum: ['degistir', 'ekle', 'cikar'] },
              id: { type: 'integer' },
              gun: { type: 'integer' },
              saat: { type: 'string' },
              ad: { type: 'string' },
              tur: { type: 'string' },
              aciklama: { type: 'string' },
              acik: { type: 'string', enum: ['acik', 'kapali', 'bilinmiyor'] },
              acikNot: { type: 'string' },
              yurumeDk: { type: 'integer' },
              aracDk: { type: 'integer' },
              semt: { type: 'string' },
              sabit: { type: 'boolean' }
            }
          }
        }
      }
    },
    1800,
    true // degisen / eklenen duragin calisma saati Google'da kontrol edilir
  )
  return { cevap: String(v.cevap ?? '').trim(), degisiklikler: Array.isArray(v.degisiklikler) ? v.degisiklikler : [] }
}

// DIKKATIMI CEKEN YER: kaydederken TEK Gemini aramasi (Claude kullanilmaz). Firma adi, sehir, iletisim, urunler ve etiketler.
// Bulunamayan bilgi bos doner (uydurulmaz).
export interface DikkatBilgi {
  ad: string
  kategori: 'kulturel' | 'urun' | 'fikir' | 'alisveris' | 'emin_degil'
  ulke: string
  adimlar: string[]
  malzemeler: string[]
  aletler: string[]
  magaza: string
  haul: { ad: string; fiyat: string; not: string }[]
  is_yerinde: '' | 'evet' | 'hayir'
  sehir: string
  ilce: string
  adres: string
  enlem: number
  boylam: number
  fiyat: string
  firma_turu: '' | 'Üretici' | 'Atölye' | 'İthalatçı' | 'Satıcı'
  kargo: string
  toptan: string
  instagram: string
  tiktok: string
  youtube: string
  facebook: string
  web: string
  mail: string
  telefon: string
  yalniz_instagram: boolean
  urunler: string[]
  etiketler: string[]
  foto_url: string
}
// firmaAra: Fikir Detayı'ndaki "Firmanın adresini ara" ile kullanici bunun bir firma oldugunu soyler; adres ve iletisim aranir (uydurulmaz)
// profil: paylasan hesabin sayfasindan (Instagram profili) alinan gercek bilgiler; adres / iletisim varsa once bunlar kullanilir
export async function aiDikkatBul(girdi: string, neIcin: string, firmaAra = false, profil = ''): Promise<DikkatBilgi> {
  if (saglayici() !== 'gemini') throw new Error('Dikkatimi Çeken Yer kaydı Google araması gerektirir; yalnızca Gemini anahtarıyla çalışır (Ayarlar › Yapay zeka).')
  const metin = { type: 'string' }
  const v = await jsonCagri<DikkatBilgi>(
    'Kullanıcı dikkatini çeken bir yeri kaydediyor: ya kültürel bir yer (etkinlik mekanı, sahne, müze…) ya da ürün satan bir mağaza / atölye / firma (vazo, duvar kağıdı, esnek taş, traverten panel…). ' +
      'Verilen link (Instagram Reel, TikTok, YouTube, web sitesi) ya da "ad + semt" için Google’da araştır ve firmanın / yerin HERKESE AÇIK bilgilerini bul. Reel’deki profil, açıklama ve web sitesini de kullan. ' +
      'ad: firma / yer adı ya da fikrin kısa adı. TÜR (kategori) - ÖNCE ALIŞVERİŞE BAK: market / mağaza içinde ürünler tek tek gösteriliyorsa, "her gittiğimde aldığım ürünler" gibi bir şey deniyorsa ya da ürün fiyatları söyleniyorsa tür "alisveris" olur, bunu fikir SANMA. Fikir ancak bir şeyin yapılışı, tekniği, kesimi, montajı varsa olur. ' +
      '"urun" (FİRMA): videoda / açıklamada / hesapta dükkan, tabela, fiyat, adres, satış linki, "sipariş için DM", "web sitemiz", "toptan", "kargo" varsa (ürün satan mağaza / atölye / firma). ' +
      '"kulturel": etkinlik mekanı, sahne, müze gibi kültürel yer. ' +
      '"alisveris": bir market / mağaza alışverişi ya da ürün tanıtım videosu (haul, ör. Metro, A101, IKEA alışverişi): videoda birden çok ürün tek tek gösteriliyor, adı ya da fiyatı söyleniyor / yazıyorsa. Alışverişte: haul: videodaki HER ürün ayrı satır (ad: ürünün adı, varsa markası ve gramajı, ör. "Metro Chef Churros"; fiyat: videoda söylenen ya da yazan fiyat, ör. "285 TL" ya da "619,90 TL / 1 kg", yoksa boş, fiyat UYDURMA; not: videoda söylenen kısa bilgi, ör. "32 adet", "her geldiğinde alıyor", "buzlukta sürekli", yoksa boş), videoda olmayan ürünü UYDURMA; magaza: videodaki mağaza adı (ör. "Metro"), anlaşılmıyorsa boş; ad: kısa başlık (ör. "Metro alışverişi"). Alışverişte adres, telefon, firma iletişim bilgisi ARAMA. Alışveriş değilse haul boş liste, magaza boş. ' +
      '"fikir": videoda bir şeyin YAPILIŞI, tekniği, el işi, duvar / mobilya / dekor yapımı, CNC, kesim, montaj, boya varsa ve dükkan / adres / satış YOKSA. Sağlık videoları da fikirdir: hareket, kür, egzersiz yapılışı varsa "fikir" (firma ARAMA). ' +
      'Fikirde ad: videodaki işin adı (ör. "CNC ile MDF Duvar Paneli"); ülke: videoyu paylaşan hesaptan anlaşılan ülke, anlaşılmıyorsa boş. ' +
      '"emin_degil": firma mı fikir mi gerçekten anlaşılmıyorsa. ' +
      'ulke: firmanın ya da fikrin (videonun) ülkesi, Türkçe adıyla (ör. "Türkiye", "Hindistan"); bulamazsan boş. ' +
      'FİKİR ise: adres, telefon, web sitesi, mail ve firma iletişim bilgisi ARAMA, hepsini boş bırak, UYDURMA. adimlar: nasıl yapıldığı, 3-6 kısa adım (ör. "MDF kes", "Duvara yapıştır", "Macun çek", "Rulo ile boya"); malzemeler: malzeme listesi (ör. "MDF", "Macun", "Zeytin yeşili boya"); aletler: videoda kullanılan makine / alet (ör. "CNC", "Testere", "Matkap"), görünmüyorsa boş. ' +
      'is_yerinde: MDF, ahşap, kesim, boya, montaj gibi iş yerinde yapılabilen bir işse "evet", değilse "hayir"; anlaşılmıyorsa boş, UYDURMA. Fikir değilse adimlar, malzemeler, aletler boş liste, is_yerinde boş. ' +
      'YURT DIŞI: ülke Türkiye değilse Türkiye’de adres ARAMA, Türkiye adresi UYDURMA; yurt dışı firmaysa adresi o ülkeden yaz. ' +
      'sehir, ilce, adres: adres satırından; bulamazsan boş. enlem / boylam: doğru koordinat; bulamazsan 0. fiyat: yazıyorsa ürün / bilet fiyatı; yoksa boş. ' +
      'firma_turu: videodaki üretim görüntüsünden ya da sitedeki açıklamadan ANLAŞILIYORSA "Üretici", "Atölye", "İthalatçı" ya da "Satıcı"; anlaşılmıyorsa boş bırak, UYDURMA. ' +
      'kargo: kargo / gönderim bilgisi (ör. "Türkiye geneli kargo var"); toptan: toptan satış bilgisi (ör. "Toptan satış var"); bulamazsan boş. ' +
      'instagram, tiktok, youtube, facebook: RESMİ hesap adı (@ olmadan) ya da tam link; emin değilsen boş. web: web sitesi; mail: e-posta; telefon: telefon / WhatsApp numarası; bulamazsan boş, UYDURMA. ' +
      'yalniz_instagram: yalnızca Instagram üzerinden satış yapıyorsa (site ve mail yok, "DM’den yazın") true. ' +
      'urunler: firmanın yaptığı iş ve sattığı ürünler (kısa maddeler, en fazla 12). etiketler: FİRMADA firmanın KENDİ ürünlerinden / işinden çıkarılmış en fazla 10 kısa etiket (ör. "Seramik Vazo", "El Yapımı", "Toptan", "Perakende", "Ev Dekorasyonu", "Üretici", "Atölye"); FİKİRDE videodaki işten çıkarılmış en fazla 10 kısa etiket (ör. "CNC", "MDF Kesim", "Lazer Kesim", "Ahşap", "Mobilya", "Duvar Paneli", "Dekor", "Boya", "Montaj", "Atölye İşi", "El İşi"); videoda / sitede geçmeyen etiketi UYDURMA. ' +
      'foto_url: firmaya / ürüne ait bir görselin doğrudan https linki; bulamazsan boş. Hiçbir bilgiyi UYDURMA. Türkçe yaz.',
    `Kaydedilen: ${girdi}${neIcin ? `\nNe için dikkatimi çekti: ${neIcin}` : ''}` +
      (profil ? `\nPAYLAŞAN HESABIN SAYFASI VE WEB SİTESİ (hesabın kendi sayfasından alındı, gerçek bilgi): ${profil}\nFirmanın adresi, telefonu, maili, sitesi burada yazıyorsa AYNEN kullan; hesap bir işletmeyse (mağaza, atölye, üretici) kategori "urun" olsun. Burada olmayan bilgiyi Google’da ara (yalnızca bu firma için), bulamazsan boş bırak; başka firmanın bilgisini yazma, tahmin etme, UYDURMA.` : '') +
      (firmaAra ? '\nKULLANICI BUNUN BİR FİRMA OLDUĞUNU SÖYLÜYOR: kategori "urun" (kültürel yerse "kulturel") olsun. Videoyu paylaşan hesabı, videodaki tabela / logo / ürünleri ve açıklamayı kullanarak firmanın Türkiye adresini, şehrini, ilçesini ve iletişim bilgilerini Google’da ARA. Bulamazsan adres, şehir, iletişim boş kalsın, UYDURMA.' : ''),
    {
      type: 'object',
      additionalProperties: false,
      required: ['ad', 'kategori', 'ulke', 'adimlar', 'malzemeler', 'aletler', 'magaza', 'haul', 'is_yerinde', 'sehir', 'ilce', 'adres', 'enlem', 'boylam', 'fiyat', 'firma_turu', 'kargo', 'toptan', 'instagram', 'tiktok', 'youtube', 'facebook', 'web', 'mail', 'telefon', 'yalniz_instagram', 'urunler', 'etiketler', 'foto_url'],
      properties: {
        ad: metin,
        kategori: { type: 'string', enum: ['kulturel', 'urun', 'fikir', 'alisveris', 'emin_degil'] },
        ulke: metin,
        adimlar: { type: 'array', items: metin },
        malzemeler: { type: 'array', items: metin },
        aletler: { type: 'array', items: metin },
        magaza: metin,
        haul: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['ad', 'fiyat', 'not'], properties: { ad: metin, fiyat: metin, not: metin } } },
        is_yerinde: { type: 'string', enum: ['', 'evet', 'hayir'] },
        sehir: metin,
        ilce: metin,
        adres: metin,
        enlem: { type: 'number' },
        boylam: { type: 'number' },
        fiyat: metin,
        firma_turu: metin,
        kargo: metin,
        toptan: metin,
        instagram: metin,
        tiktok: metin,
        youtube: metin,
        facebook: metin,
        web: metin,
        mail: metin,
        telefon: metin,
        yalniz_instagram: { type: 'boolean' },
        urunler: { type: 'array', items: metin },
        etiketler: { type: 'array', items: metin },
        foto_url: metin
      }
    },
    3000,
    true
  )
  return v
}

// 1.0.309 - YENİ KOLEKSİYONLAR: tarif olmayan paylaşım Güzellik / Antrenman / Film / Kokteyl mi?
// Tek çağrı: tür bulunur ve o türün alanları çıkarılır. Mekan ya da başka bir şeyse kayıt dönmez
// (eski akış aynen devam eder: mekan olarak kaydedilir). Bulunamayan bilgi boş döner, UYDURULMAZ.
export interface KolKayitJson {
  ad: string
  marka: string
  ne_ise_yarar: string
  adimlar: string[]
  ipuclari: string[]
  urun_linki: string
  alternatif_linki: string
  fiyat: string
  ne_icin: string
  hareketler: { ad: string; kas: string; set: string; tekrar: string; sure: string; dinlenme: string }[]
  video_linki: string
  film_turu: string
  platform: string
  yil: string
  malzemeler: string[]
  bardak: string
  alkollu: boolean
  kisi: number
  kategori: string
  ozet: string
  yer_adi: string
  yer_adres: string
  yer_sehir: string
  telefon: string
  web_sitesi: string
  instagram: string
  etiketler: string[]
}
export interface KolJson {
  tur: 'mekan' | 'guzellik' | 'antrenman' | 'film' | 'kokteyl' | 'diger' | 'is'
  kayitlar: KolKayitJson[]
}
export async function aiKoleksiyon(metin: string, p?: VideoParcalari, kategoriler: string[] = [], etiketHavuzu: string[] = []): Promise<KolJson> {
  const icerik: Parca[] = []
  // 1.0.314: Gemini videonun kendisini de izler (YouTube / Shorts linki, indirilen video ya da ses); film adları çoğu zaman
  // yalnızca videoda söylenir ya da ekranda yazar. Parça yoksa linkteki YouTube videosu doğrudan verilir.
  if (saglayici() === 'gemini') {
    const yt = p?.youtube || (metin.match(/https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:shorts\/|watch\?v=)|youtu\.be\/)[\w-]+/)?.[0] ?? '')
    if (p?.video) icerik.push({ type: 'video', mime: p.video.mime, data: p.video.data })
    else if (yt) icerik.push({ type: 'youtube', url: yt })
    if (p?.ses && !p.video) icerik.push({ type: 'audio', mime: p.ses.mime, data: p.ses.data })
  }
  for (const k of (p?.kareler ?? []).slice(0, 6)) {
    const m = k.match(/^data:(image\/[a-z+]+);base64,(.+)$/)
    if (m) icerik.push({ type: 'image', mime: m[1], data: m[2] })
  }
  const bolumler = [
    metin && `Paylaşılan: ${metin.slice(0, 2000)}`,
    p?.baslik && `Paylaşım başlığı: ${p.baslik}`,
    p?.aciklama && `Paylaşımın açıklaması:\n"""\n${p.aciklama.slice(0, 6000)}\n"""`,
    p?.altyazi && `Altyazı:\n"""\n${p.altyazi.slice(0, 6000)}\n"""`,
    p?.konusma && `Videoda söylenenler:\n"""\n${p.konusma.slice(0, 6000)}\n"""`,
    p?.yazar && `Paylaşan: ${p.yazar}`,
    icerik.some((x) => x.type === 'video' || x.type === 'youtube') && 'Ekteki video paylaşımın kendisidir: söylenenleri dinle, ekrandaki yazılara bak (film / dizi adı, platform logosu, ürün, hareket).',
    icerik.some((x) => x.type === 'image') && 'Ekteki görseller paylaşımdan alınmış karelerdir.'
  ].filter(Boolean)
  icerik.push({ type: 'text', text: bolumler.join('\n\n') })
  const metinA = { type: 'string' }
  const liste = { type: 'array', items: metinA }
  const v = await jsonCagri<KolJson>(
    'Kullanıcı bir paylaşım kaydediyor; bu bir yemek tarifi DEĞİL. Önce türünü bul: ' +
      '"guzellik": cilt bakımı, makyaj, saç, kozmetik ürünü tanıtımı ya da uygulaması. ' +
      '"antrenman": egzersiz, spor hareketi, antrenman programı. ' +
      '"film": film ya da dizi önerisi / tanıtımı. ' +
      '"mekan": restoran, kafe, yeme-içme ya da gezilecek mekan tanıtımı. ' +
      '"is": iş ve alışverişle ilgili yer ya da firma (yeme-içme DIŞI): mağaza, butik, toptancı, tedarikçi, üretici, fabrika, atölye, showroom, çarşı / pasaj, AVM, online mağaza, ürün satan Instagram hesabı, ithalatçı / ihracatçı, iş ortağı olabilecek firma, fuar. ' +

      '"diger": yukarıdakilerin hiçbiri (ör. bir şeyin yapılış fikri, kokteyl / içecek, market alışverişi listesi, finans, teknoloji, yazılım, makale, hayat tüyosu, kişisel gelişim, bahçe, evcil hayvan, seyahat bilgisi…). ' +
      'mekan ise kayitlar boş liste olsun. ' +
      'diger ise TEK kayıt: ad (kısa başlık), kategori (' +
      `kategori YALNIZCA şu listeden biri, AYNEN yaz: ${kategoriler.join(', ')}. Konunun ASIL ne olduğuna bak: bir ürün / yiyecek karşılaştırması ya da market ürünü "Yemek & Market"tir (içinde sağlık lafı geçse bile), yalnızca hastalık, tedavi, ilaç, doktor tavsiyesi "Sağlık"tır; hiçbirine uymuyorsa "Diğer"), ` +
      'ozet (2-3 cümle, içerikte ne anlatılıyor), etiketler. ' +
      'is ise her firma / mağaza AYRI kayıt: ad (firmanın / mağazanın adı), kategori (kısa: "Toptancı", "Mağaza", "Tedarikçi", "Üretici", "Online mağaza", "Atölye", "Showroom"…), ozet (ne satıyor / ne iş yapıyor, 1-2 cümle), ' +
      'yer_adi, yer_adres, yer_sehir (fiziksel adresi; Google\'da ara), telefon, web_sitesi, instagram (hesap adı, @ olmadan); bulamadığını boş bırak, UYDURMA. ' +
      'Diğer türlerde her ürün / film ayrı kayıt olur; videoda 10 film sayılıyorsa 10 ayrı kayıt yaz, hiçbirini atlama (antrenmanda tüm hareketler TEK kayıtta, hareketler listesinde sırayla). ' +
      'Güzellik: ad (ürün adı), marka, ne_ise_yarar, adimlar (nasıl uygulanır), ipuclari, urun_linki (ürünün gerçek satış / marka sayfası linki), alternatif_linki (yakın alternatif ürünün gerçek linki), fiyat (TL; videoda ya da linkte yazıyorsa), ne_icin (ör. "Kuru cilt"). ' +
      'Antrenman: ad (antrenmanın adı), hareketler (her biri: ad, kas grubu, set, tekrar, süre, dinlenme), video_linki. ' +
      'Film: ad (filmin / dizinin özgün adı), yil (çıkış yılı, bilmiyorsan boş), film_turu (ör. "Dram", "Gerilim"), platform (Netflix, Prime Video, Disney+, MUBI, BluTV, Exxen, TOD, Tabii, sinema… Türkiye\'de nerede izlendiği; Google\'da ara). ' +
      'Kokteyl: ad, malzemeler (oranlarıyla, ör. "50 ml cin", "25 ml limon suyu"), adimlar, bardak, alkollu (true/false), kisi (kaç kişilik, söylenmediyse 1). ' +
      'yer_adi, yer_adres, yer_sehir: paylaşımda bir yer geçiyorsa (ürünün yapıldığı ya da satıldığı mağaza / atölye / parfümeri, kokteylin yapıldığı bar, antrenmanın yapıldığı salon…) adı, açık adresi (sokak + ilçe) ve şehri; adresi Google\'da ara, bulamazsan boş bırak, UYDURMA. ' +
      'etiketler: her kayda 5-8 SOMUT etiket: konunun kendisi (ör. "Mayonez", "Diz ağrısı", "Masa ayağı"), içerik türü (ör. "Karşılaştırma", "Tarif", "Öneri", "İnceleme", "Nasıl yapılır", "Ürün tanıtımı"), varsa marka / platform / yer adı, ve ilgili 1-2 üst konu. "Sağlık", "Hayat", "Bilgi" gibi genel kelimeleri yalnızca içerik gerçekten o konudaysa kullan. Her etiket 1-3 kelime, Türkçe, baş harfi büyük. ' +
      (etiketHavuzu.length ? `Daha önce kullanılan etiketler: ${etiketHavuzu.join(', ')} — aynı anlama gelen varsa AYNEN onu yaz, yeni ikiz etiket açma. ` : '') +
      'Kullanılmayan alanları boş bırak (metin "", liste [], kisi 0, alkollu false). ' +
      'Linkleri UYDURMA: yalnızca gerçekten bulduğun linki yaz, bulamazsan boş bırak. Fiyatı, platformu, oranı bulamazsan boş bırak, UYDURMA. Türkçe yaz.',
    icerik,
    {
      type: 'object',
      additionalProperties: false,
      required: ['tur', 'kayitlar'],
      properties: {
        tur: { type: 'string', enum: ['mekan', 'is', 'guzellik', 'antrenman', 'film', 'diger'] },
        kayitlar: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['ad', 'marka', 'ne_ise_yarar', 'adimlar', 'ipuclari', 'urun_linki', 'alternatif_linki', 'fiyat', 'ne_icin', 'hareketler', 'video_linki', 'film_turu', 'platform', 'yil', 'malzemeler', 'bardak', 'alkollu', 'kisi', 'kategori', 'ozet', 'yer_adi', 'yer_adres', 'yer_sehir', 'telefon', 'web_sitesi', 'instagram', 'etiketler'],
            properties: {
              ad: metinA,
              marka: metinA,
              ne_ise_yarar: metinA,
              adimlar: liste,
              ipuclari: liste,
              urun_linki: metinA,
              alternatif_linki: metinA,
              fiyat: metinA,
              ne_icin: metinA,
              hareketler: {
                type: 'array',
                items: {
                  type: 'object',
                  additionalProperties: false,
                  required: ['ad', 'kas', 'set', 'tekrar', 'sure', 'dinlenme'],
                  properties: { ad: metinA, kas: metinA, set: metinA, tekrar: metinA, sure: metinA, dinlenme: metinA }
                }
              },
              video_linki: metinA,
              film_turu: metinA,
              platform: metinA,
              yil: metinA,
              malzemeler: liste,
              bardak: metinA,
              alkollu: { type: 'boolean' },
              kisi: { type: 'number' },
              kategori: metinA,
              ozet: metinA,
              yer_adi: metinA,
              yer_adres: metinA,
              yer_sehir: metinA,
              telefon: metinA,
              web_sitesi: metinA,
              instagram: metinA,
              etiketler: liste
            }
          }
        }
      }
    },
    12000,
    true
  )
  return { tur: v?.tur ?? 'diger', kayitlar: Array.isArray(v?.kayitlar) ? v.kayitlar : [] }
}

// 1.0.320 - Kayıttaki ürünün yapıldığı / satıldığı yeri bul (eski kayıtlar için "Yerini bul"): tek Google araması.
export async function aiYerBul(bilgi: string): Promise<{ ad: string; adres: string; sehir: string }> {
  const m = { type: 'string' }
  const v = await jsonCagri<{ ad: string; adres: string; sehir: string }>(
    'Kullanıcı kaydettiği bir paylaşımda geçen yere gitmek istiyor. Verilen bilgilerden (ürün, marka, paylaşım linki, açıklama) ' +
      'ürünün yapıldığı ya da satıldığı mağazayı / atölyeyi / yeri bul: ad, açık adres (sokak + ilçe), şehir. Google\'da ara. ' +
      'Markanın Türkiye\'deki mağazası / atölyesi varsa onu yaz. Bulamazsan hepsini boş bırak, UYDURMA. Türkçe yaz.',
    bilgi,
    { type: 'object', additionalProperties: false, required: ['ad', 'adres', 'sehir'], properties: { ad: m, adres: m, sehir: m } },
    800,
    true
  )
  return { ad: String(v?.ad ?? '').trim(), adres: String(v?.adres ?? '').trim(), sehir: String(v?.sehir ?? '').trim() }
}

// 1.0.325 - FUAR TAKVİMİ: bir şehirde önümüzdeki 12 ayda yapılacak fuarlar (Google araması ile; bulunamayan alan boş)
export interface FuarJson {
  ad: string
  sehir: string
  yer: string
  baslangic: string
  bitis: string
  konu: string
  organizator: string
  link: string
}
export async function aiFuarlar(sehir: string, bugun: string): Promise<FuarJson[]> {
  const m = { type: 'string' }
  const v = await jsonCagri<{ fuarlar: FuarJson[] }>(
    `Türkiye'deki fuar takvimini çıkarıyorsun. Bugün ${bugun}. ${sehir} şehrinde bugünden itibaren önümüzdeki 12 ay içinde yapılacak TİCARİ FUARLARI Google'da ara ` +
      '(fuar alanlarının ve organizatörlerin takvim sayfaları: TÜYAP, CNR Expo, İstanbul Fuar Merkezi, Ankara ATO Congresium, KTO Tüyap Konya, Fuar İzmir, Antalya Expo, Merinos AKKM, TOBB fuar takvimi, Ticaret Bakanlığı onaylı fuarlar vb.). ' +
      'Her fuar için: ad (resmi adı), sehir, yer (fuar alanı), baslangic ve bitis (YYYY-AA-GG; kaynağında yazmıyorsa o fuarı YAZMA), konu (sektör, kısa: "Mobilya", "Ev tekstili", "Gıda", "Ambalaj"…), organizator, link (fuarın kendi resmi sayfası; bulamazsan boş). ' +
      'Yalnızca kaynakta gerçekten gördüğün fuarları yaz; tarih, yer, link UYDURMA. Bitmiş fuarları yazma. En fazla 60 fuar, tarih sırasıyla. Türkçe yaz.',
    `${sehir} fuar takvimi ${bugun.slice(0, 4)}-${Number(bugun.slice(0, 4)) + 1}`,
    {
      type: 'object',
      additionalProperties: false,
      required: ['fuarlar'],
      properties: {
        fuarlar: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['ad', 'sehir', 'yer', 'baslangic', 'bitis', 'konu', 'organizator', 'link'],
            properties: { ad: m, sehir: m, yer: m, baslangic: m, bitis: m, konu: m, organizator: m, link: m }
          }
        }
      }
    },
    12000,
    true
  )
  return Array.isArray(v?.fuarlar) ? v.fuarlar : []
}
