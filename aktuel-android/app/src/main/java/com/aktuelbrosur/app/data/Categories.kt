package com.aktuelbrosur.app.data

import java.util.Locale

/** Her ürün bu 10 kategoriden TAM OLARAK BİRİNE girer. "Diğer" yoktur. */
enum class Category(val label: String, val short: String) {
    GIDA("Gıda ve Kahvaltılık", "Gıda"),
    ICECEK("İçecek", "İçecek"),
    TEMIZLIK("Temizlik", "Temizlik"),
    BAKIM("Kişisel Bakım", "Kişisel Bakım"),
    EV("Ev Mutfak ve Banyo", "Ev Mutfak"),
    ELEKTRONIK("Elektronik ve Beyaz Eşya", "Elektronik"),
    GIYIM("Giyim ve Tekstil", "Giyim"),
    OYUNCAK("Oyuncak Kırtasiye ve Hobi", "Oyuncak"),
    SPOR("Spor Bahçe ve Oto", "Spor"),
    BEBEK("Bebek ve Evcil", "Bebek"),
}

/**
 * Kategori ayırıcı.
 * 1) Marketin sitesi ürünün kategorisini veriyorsa (ŞOK) o kullanılır: [fromSite].
 * 2) Yoksa (BİM) ürün adındaki kelimelere bakılır: [fromName].
 * 3) Hiçbir kelime tutmazsa en yakın kategori: gram/litre yazan ürün Gıda, yazmayan Ev Mutfak ve Banyo.
 */
object Categorizer {
    private val TR = Locale("tr", "TR")

    /**
     * Sıralı kurallar: İLK eşleşen kazanır, bu yüzden özel ifadeler genellerden önce gelir.
     * Terim kelime başında aranır ("soba" -> "sobası" tutar, "pil" -> "pilavlık" tutmaz çünkü "=" ile tam kelime).
     * "=xx" tam kelime demektir.
     */
    private val RULES: List<Pair<String, Category>> = buildList {
        fun r(c: Category, vararg terms: String) = terms.forEach { add(it to c) }

        // --- Çakışan özel durumlar (önce bunlar)
        r(Category.EV, "ışık zinciri", "masa lamba", "kar küre", "fırın tepsi", "fırın kab", "su kova", "temizlik seti", "çöp kova", "kek fanus", "kek kalıb", "sabunluk", "mutfak eldiven", "mutfak önlü",
            "kurulama bezi", "pişirme kağıd", "rendeli", "servis kaşığ", "kesme tahta", "amerikan servis", "kahve yanı")
        r(Category.EV, "tabağ", "meyve bıçağ", "kaşıklık")
        r(Category.GIDA, "margarin", "rende domates", "peynir", "böreğ", "börek")
        r(Category.TEMIZLIK, "bulaşık", "çamaşır", "deterjan", "yumuşatıcı", "temizleyici", "yüzey temizlik", "wc blok",
            "asperox", "arap sabun", "tuvalet kağıd", "kağıt havlu", "peçete")
        r(Category.ELEKTRONIK, "zemin temizleme makine")
        r(Category.OYUNCAK, "dikiş", "sandıklı meyve")  // "dikiş makinesi iğnesi" hobi, makine değil
        r(Category.ELEKTRONIK, "=tv", "televizyon", "inç", "soundbar", "oyun konsol", "süpürge", "espresso", "blender",
            "doğrayıcı", "tost makine", "çay makine", "popcorn makine", "kahve makine", "ısıtıcı", "soba", "boru seti",
            "ankastre", "indüksiyon", "=ocak", "saç düzleştirici", "=maşa", "şarj", "uzatma kablo", "=pil", "ampul",
            "speaker", "bluetooth", "yazıcı", "gravür cihaz", "sebil", "masaj koltu", "sauna", "telefon tutucu",
            "buzdolab", "ankastre fırın", "mini fırın", "elektrikli fırın", "mikrodalga", "airfryer", "fritöz", "ütü", "kulaklık", "powerbank")

        // --- İçecek (gıdadan önce: "çay", "kahve", "ayran")
        r(Category.ICECEK, "ayran", "kefir", "gazlı içecek", "gazoz", "=kola", "soğuk çay", "meyve suyu", "nektar",
            "içecek", "içeceği", "kaynak suyu", "içme suyu", "maden suyu", "=soda", "=çay", "siyah çay", "yeşil çay", "kahve", "salep", "latte", "limonata")
        // --- Kişisel bakım
        r(Category.BAKIM, "deodorant", "şampuan", "duş jel", "bakım krem", "nemlendirici", "parfüm", "diş fırça",
            "diş macun", "tıraş", "ağda", "hijyenik ped", "külot ped", "hidrofil pamuk", "pamuk çubu", "saç protein", "cımbız", "vitamin",
            "kolajen", "omega", "magnezyum", "bromelain", "multivitamin", "ester - c", "ester-c", "makyaj malzeme", "hasta bezi",
            "ıslak havlu", "ıslak mendil", "katı sabun", "sıvı sabun", "=sabun", "kolonya", "ruj", "oje", "jilet")
        // --- Bebek ve evcil
        r(Category.BEBEK, "bebek bezi", "devam sütü", "biberon", "mama", "kedi kum", "köpek", "evcil")

        // --- Oyuncak, kırtasiye, hobi (bebek "oyuncak bebek" demek; bebek bezi yukarıda)
        r(Category.OYUNCAK, "oyuncak", "oyun hamur", "kutu oyun", "oyun seti", "oyunu", "puzzle", "scrabble",
            "=uno", "kızma birader", "araba seti", "metal araba", "çek bırak", "hot wheels", "hotwheels", "barbie",
            "lahana bebek", "=bebek", "bebekli", "robot", "manyetik küp", "blok oyuncak", "pelüş", "araba",
            "kalem", "defter", "ajanda", "planlayıcı", "silgi", "sticker", "kırtasiye", "kitap", "fotokopi",
            "koli band", "bant kesici", "yapıştırıcı", "yazı tahtas", "not set", "yapışkanlı not", "dosya",
            "makas", "iğne", "tığ", "=şiş", "şiş ", "misinalı şiş", "yumak", "örgü", "punch", "çıtçıt", "çıt çıt",
            "mezura", "perde düğme", "cırt bant", "kesim bıçağ", "eğlenceli gözlük", "etkinlik çanta", "aktivite",
            "sulu dekoratif", "ilmek", "anahtarlık", "boya", "kağıt ")

        // --- Giyim ve tekstil
        r(Category.GIYIM, "çorap", "terlik", "patik", "=bere", "eldiven", "atlet", "boxer", "külot", "sütyen",
            "pijama", "gömlek", "tshirt", "t-shirt", "mont", "polar", "yelek", "kadife takım", "şapka", "boyunluk",
            "toka", "havlu", "battaniye", "yorgan", "yastık", "masa örtü", "=runner", "valiz", "çanta", "nevresim",
            "çarşaf", "pantolon", "etek", "elbise", "kazak", "hırka", "ayakkabı", "bot ", "eşofman", "tayt")

        // --- Spor ve sporcu besinleri, bahçe, oto
        r(Category.SPOR, "kreatin", "pre-workout", "bcaa", "glutamine", "arginine", "citrulline", "mass gainer",
            "l-carnitine", "thermo burner", "electrolyte", "whey protein", "high protein", "bahçe", "=oto", "araç şarj",
            "dambıl", "pilates", "yoga", "kamp", "çadır", "termos", "hortum", "saksı ")
        // --- Ev, mutfak, banyo, dekor, mobilya
        r(Category.EV, "tabak", "kase", "bardak", "kupa", "tencere", "tava ", "çaydanlık", "çatal", "kaşık", "bıçak",
            "tepsi", "saklama", "erzak", "fanus", "kalıb", "süzgeç", "çırpıcı", "badya", "kova", "organizer", "=raf",
            "askı", "mumluk", "=mum", "led mum", "lamba", "abajur", "lambader", "ışık", "ışığı", "led ", "ledli", "kar küre",
            "biblo", "dekoratif", "çerçeve", "ayna", "=puf", "oda koku", "mandal", "fırça", "baharatlık", "çerezlik",
            "lokumluk", "sufle", "fırın kab", "fırın tepsi", "kokina", "müzik kutu", "takı kutu", "fener", "dönme dolap",
            "yatak", "gardırop", "koltuk", "masa", "manken", "kar spreyi", "kartpostal", "ışıklı", "=ev", "evler",
            "kurşun asker", "küre", "çiçeği", "konsept", "duvar aksesuar")

        // --- Gıda (gram/litre yazmayan gıdalar da tutulsun)
        r(Category.GIDA, "yağ", "peynir", "sucuk", "salam", "sosis", "zeytin", "yoğurt", "süt", "labne", "kaşar",
            "tereyağ", "=bal", "balı", "reçel", "pekmez", "tahin", "helva", "çikolata", "gofret", "bisküvi", "=kek",
            "kurabiye", "cips", "şeker", "sakız", "makarna", "noodle", "pirinç", "bulgur", "mercimek", "nohut", "=un",
            "irmik", "erişte", "mantı", "salça", "ketçap", "mayonez", "=sos", "sos çeşit", "turşu", "konserve",
            "bezelye", "köfte", "piliç", "tavuk", "dana", "kuzu", "çipura", "somon", "yumurta", "börek", "ekmek",
            "lavaş", "pizza", "pasta", "ekler", "trileçe", "puding", "kakao", "karbonat", "krem şanti", "kuruyemiş",
            "fıstık", "fındık", "ceviz", "çekirdek", "kayısı", "üzüm", "meyve", "enginar", "sarma", "dolma", "patlıcan",
            "biber", "domates", "mısır", "granola", "=bar", "protein", "quark", "garnitür", "hindistan cevizi", "tuz",
            "karabiber", "baharat", "pişmaniye", "marshmallow", "şekerleme", "tofita", "napoliten", "metro", "bounty",
            "tortilla", "grissini", "kraker", "gevrek", "kokoreç", "döner", "nugget", "füme", "kavurma", "crispy",
            "kahke", "bomba", "krema", "lor", "ricotta", "et ", "balık", "un ", "nar ekşi", "limon suyu", "surprise",
            "cupcake", "kabartma")
    }

    /** Küçük harf + "ı" -> "i" (büyük harfli İngilizce kelimeler "HIGH" -> "hıgh" olmasın diye). */
    private fun norm(s: String): String =
        " " + s.lowercase(TR).replace('ı', 'i').replace('’', '\'').replace(Regex("[^\\p{L}\\p{N}'%-]+"), " ").trim() + " "

    private val NRULES: List<Pair<String, Category>> by lazy {
        RULES.map { (t, c) -> (if (t.startsWith("=")) "=" else "") + t.removePrefix("=").lowercase(TR).replace('ı', 'i') to c }
    }

    private fun matches(text: String, term: String): Boolean =
        if (term.startsWith("=")) text.contains(" ${term.substring(1)} ")
        else text.contains(" " + term.trimEnd()) && (!term.endsWith(" ") || text.contains(" $term"))

    /** Ürün adından kategori. Her zaman bir kategori döner. */
    fun fromName(title: String, brand: String = "", size: String = ""): Category {
        val t = norm(title)
        NRULES.firstOrNull { (term, _) -> matches(t, term) }?.let { return it.second }
        // Marka bazen yeterli ipucu verir (ör. "ÖREN BAYAN" dikiş/örgü, "Protein Ocn" sporcu besini)
        val b = norm(brand)
        brandRule(b)?.let { return it }
        NRULES.firstOrNull { (term, _) -> matches(b, term) }?.let { return it.second }
        // En yakın kategori: ağırlık/hacim yazıyorsa yenilen-içilen bir şeydir
        val s = norm(size)
        return if (Regex(" \\d+[.,]?\\d* ?(g|gr|kg|ml|l|lt|cl) ").containsMatchIn(s) || Regex("\\d ?(g|kg|ml|l) ").containsMatchIn(s)) {
            Category.GIDA
        } else Category.EV
    }

    private fun brandRule(b: String): Category? = when {
        b.contains(" ören bayan") || b.contains(" oren bayan") -> Category.OYUNCAK
        b.contains(" protein ocn") -> Category.SPOR
        b.contains(" pilsan") || b.contains(" gokidy") || b.contains(" piccolo") || b.contains(" hot") -> Category.OYUNCAK
        b.contains(" articolo") || b.contains(" muikoo") -> Category.OYUNCAK
        b.contains(" decolove") || b.contains(" forever") -> Category.EV
        else -> null
    }

    /**
     * Sitenin verdiği kategori yolu, ör. ["Market", "İçecek", "Kola"]. Tanınmazsa null döner
     * (o zaman ürün adına bakılır).
     */
    fun fromSite(crumbs: List<String>): Category? {
        val path = crumbs.joinToString(" > ").lowercase(TR)
        fun has(s: String) = path.contains(s)
        return when {
            has("elektronik") || has("beyaz eşya") || has("küçük ev aletleri") -> Category.ELEKTRONIK
            has("oyuncak") || has("kırtasiye") || has("hobi") || has("kitap") -> Category.OYUNCAK
            has("evcil") || has("pet shop") || has("kedi") || has("köpek") -> Category.BEBEK
            has("anne-bebek") || has("anne bebek") || has("bebek") || has("mama") -> Category.BEBEK
            has("ev tekstil") || has("giyim") || has("ayakkabı") || has("çorap") || has("tekstil") -> Category.GIYIM
            has("kişisel bakım") || has("kozmetik") -> Category.BAKIM
            has("temizlik") || has("deterjan") || has("kağıt ürün") || has("kağıt,") || has("kağıt havlu") || has("islak mendil") -> Category.TEMIZLIK
            has("ev ve yaşam") || has("ev, yaşam") || has("mutfak") || has("banyo") || has("dekorasyon") || has("hırdavat") ||
                has("çiçek") || has("sofra") -> Category.EV
            has("spor") || has("bahçe") || has("otomotiv") || has(" oto") || has("> oto") || has("outdoor") || has("kamp") -> Category.SPOR
            has("kahvaltılık > çay") || has("kahvaltılık > kahve") -> Category.ICECEK
            has("içecek") || has("çay, kahve") || has("su, maden") -> Category.ICECEK
            has("atıştırmalık") || has("yemeklik") || has("kahvaltılık") || has("süt ve süt") || has("süt,") || has("meyve ve sebze") ||
                has("meyve, sebze") || has("et ve tavuk") || has("et, tavuk") || has("şarküteri") || has("ekmek") || has("pastane") ||
                has("fırın") || has("dondurulmuş") || has("donuk") || has("meze") || has("hazır yemek") || has("temel gıda") ||
                has("gıda") || has("dondurma") || has("unlu") || has("balık") -> Category.GIDA
            else -> null
        }
    }
}
