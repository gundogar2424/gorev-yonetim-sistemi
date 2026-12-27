package com.aktuelbrosur.app.data

import java.util.Locale

/** KURAL 1: her ürün bu 10 kategoriden TAM OLARAK BİRİNE girer. "Diğer" / "Genel" yoktur. */
enum class Category(val label: String, val short: String) {
    GIDA("Gıda, Bakliyat ve Yağ", "Gıda"),
    KAHVALTI("Süt, Kahvaltılık ve Yumurta", "Kahvaltılık"),
    ET("Et, Tavuk, Balık ve Şarküteri", "Et Tavuk"),
    MANAV("Meyve, Sebze ve Manav", "Manav"),
    ICECEK("İçecek ve Atıştırmalık", "İçecek Atıştırmalık"),
    TEMIZLIK("Temizlik ve Ev Bakımı", "Temizlik"),
    BAKIM("Kişisel Bakım ve Kozmetik", "Kişisel Bakım"),
    BEBEK("Bebek ve Çocuk", "Bebek Çocuk"),
    EV("Ev, Mutfak ve Yaşam", "Ev Mutfak"),
    AKTUEL("Aktüel ve Teknoloji", "Aktüel Teknoloji"),
}

/**
 * Kategori ayırıcı (KURAL 1 sırası):
 * 1) Ürün adındaki anahtar kelime [fromName] (ilk eşleşen kural kazanır)
 * 2) Kaynağın verdiği kategori [fromSite] (ŞOK, Migros)
 * 3) Benzer ürünler: aynı ürün türündeki ürünlerin çoğunun kategorisi [Categorizer.bySimilar]
 * 4) En yakın kategori: gram/litre/kilo yazıyorsa Gıda, yazmıyorsa Aktüel ve Teknoloji
 */
object Categorizer {
    private val TR = Locale("tr", "TR")

    /**
     * Sıralı kurallar: İLK eşleşen kazanır, bu yüzden özel ifadeler genellerden önce gelir.
     * Terim kelime başında aranır ("soba" -> "sobası" tutar). "=xx" tam kelime demektir.
     */
    private val RULES: List<Pair<String, Category>> = buildList {
        fun r(c: Category, vararg terms: String) = terms.forEach { add(it to c) }

        // --- Çakışan özel durumlar (önce bunlar)
        r(Category.TEMIZLIK, "makine deterjan", "makinesi deterjan", "makine tablet", "makinesi tablet", "makine temizleyici",
            "makinesi temizleyici", "makine tuzu", "makinesi tuzu", "makine parlatıcı", "makinesi parlatıcı", "makine kapsül",
            "makinesi kapsül", "kağıt havlu", "dev havlu", "rulo havlu", "halı şampuan", "çamaşır suyu")
        r(Category.AKTUEL, "hot wheels", "hotwheels", "matchbox", "monster truck", "antifriz", "cam suyu", "=akü", "akü ", "motosiklet", "moped", "şemsiye", "=priz", "priz ", "cam sileceğ")
        r(Category.KAHVALTI, "örgü peynir", "dil peynir", "çeçil", "coco pops", "mısır gevreğ", "kellogg")
        r(Category.EV, "whiskas", "pedigree", "perfect fit", "felix", "pro plan", "proplan", "reflex", "yaş mama", "kuru mama",
            "kedi mama", "köpek mama", "kedi kum", "yavru kedi")
        r(Category.TEMIZLIK, "tüy toplama")
        r(Category.ICECEK, "espresso kapsül", "kahve kapsül", "kapsül kahve", "kedi dili", "ice tea", "yeşilçay", "matcha", "rulokat", "dankek",
            "=fanta", "sprite", "coca-cola", "coca cola", "pepsi", "yedigün", "schweppes", "cappy", "=lipton", "fuse tea", "red bull",
            "redbull", "=monster", "=dimes", "=tamek", "uludağ gazoz", "=sırma", "=hayat su", "=pınar su", "portakal suy", "elma suy", "vişne suy", "nar suy",
            "şeftali suy", "kayısı suy", "ananas suy", "karışık meyve suy", "patlamış mısır", "fındık ezme")
        r(Category.KAHVALTI, "fındık kremas", "kakao krem", "kakaolu krem", "fıstık ezme")
        r(Category.GIDA, "soyulmuş domates", "doğranmış domates", "zeytinyağ", "zeytin yağ", "börek", "böreğ", "salça", "konserve", "turşu", "ketçap", "pul biber",
            "dondurulmuş", "donuk", "nar ekşi", "limon suyu", "limon sos", "sirke", "rende domates", "püre", "kurutulmuş", "hazır çorba",
            "bulyon")
        r(Category.AKTUEL, "çamaşır makine", "bulaşık makine", "kurutma makine", "makinesi", "=makine", "=tablet")
        r(Category.BEBEK, "kaşık mama", "pirinç mama", "çocuk bez", "=molfix", "=prima", "=sleepy", "bebek bezi", "bebek bisküvi", "bebek şampuan", "bebek yağ", "bebek krem", "bebek mama", "bebek maması",
            "devam sütü", "biberon", "emzik", "ıslak mendil", "ıslak havlu", "alıştırma külot", "pişik", "bebek")
        r(Category.EV, "ışık zinciri", "masa lamba", "kar küre", "fırın tepsi", "fırın kab", "su kova", "temizlik seti", "çöp kova",
            "kek fanus", "kek kalıb", "sabunluk", "mutfak eldiven", "mutfak önlü", "kurulama bezi", "pişirme kağıd", "rendeli",
            "servis kaşığ", "kesme tahta", "amerikan servis", "kahve yanı", "tabağ", "meyve bıçağ", "kaşıklık", "sebze bıçağ",
            "bıçak set", "buzdolabı poşet", "çöp poşet", "dondurucu poşet", "çöp torba", "streç film", "alüminyum folyo",
            "çay bardağ", "su bardağ", "bardak", "fincan", "kupa", "kaşığ", "kaşık", "çay tabağ", "kahve fincan", "çaydanlık", "kahve değirmen", "yağdanlık", "baharatlık", "çerezlik", "su şişe",
            "termos", "kedi mama", "kedi kum", "=kedi", "köpek", "evcil", "kuş yem", "akvaryum", "havlu", "terlik", "nevresim", "çarşaf", "battaniye",
            "yorgan", "yastık", "masa örtü", "=runner", "paspas", "halı", "kilim", "perde")
        r(Category.BEBEK, "=mama", "maması", "mamas")
        r(Category.BAKIM, "ağız bakım", "güzellik sabun", "emici külot", "yetişkin bez", "hasta bezi")
        r(Category.TEMIZLIK, "dev havlu", "amonyak", "sıvı krem", "krem temizleyici", "=omo", "persil", "ariel", "=bingo", "fairy",
            "=pril", "domestos", "vanish", "calgon", "=finish", "=cif", "bulaşık", "çamaşır", "deterjan", "yumuşatıcı",
            "temizleyici", "yüzey temizlik", "wc blok", "asperox", "arap sabun", "tuvalet kağıd", "kağıt havlu", "peçete",
            "kireç", "leke çıkar", "oda koku", "oda parfüm", "sinek", "haşere", "böcek ilac", "temizlik bez", "sünger", "=mop", "mop ",
            "çekpas", "cam sil", "ovma", "tel ")
        r(Category.AKTUEL, "zemin temizleme makine", "dikiş", "sandıklı meyve", "=tv", "televizyon", "inç", "soundbar", "oyun konsol",
            "süpürge", "espresso", "blender", "doğrayıcı", "tost makine", "çay makine", "popcorn makine", "kahve makine",
            "ısıtıcı", "soba", "boru seti", "ankastre", "indüksiyon", "=ocak", "saç düzleştirici", "saç kurutma", "=maşa", "şarj",
            "uzatma kablo", "=pil", "ampul", "speaker", "bluetooth", "yazıcı", "gravür cihaz", "sebil", "masaj", "sauna",
            "telefon", "buzdolab", "buz dolab", "mini fırın", "elektrikli", "mikrodalga", "airfryer", "fritöz", "ütü",
            "kulaklık", "powerbank", "çamaşır makine", "bulaşık makine", "kurutma makine", "klima", "laptop",
            "bilgisayar", "akıllı saat", "baskül", "tartı", "mikser", "kettle", "kıyma makine", "robot süpürge", "derin dondurucu",
            "monitör", "kamera", "drone", "hoparlör", "projeksiyon", "tıraş makine", "epilatör", "matkap", "vidalama",
            "alet çanta", "tornavida", "pense", "hırdavat", "bahçe", "=oto", "araç", "lastik", "silecek", "motor yağ",
            "kreatin", "pre-workout", "bcaa", "glutamine", "arginine", "citrulline", "mass gainer", "l-carnitine",
            "thermo burner", "electrolyte", "whey protein", "dambıl", "pilates", "yoga", "çadır", "hortum",
            "bisiklet", "kamp sandalye", "kamp ", "=kamp", "scooter", "kaykay", "valiz", "sırt çanta", "okul çanta")
        // Kahvaltılık / süt ürünleri (gıdadan önce: "peynir", "tereyağ", "süt")
        r(Category.KAHVALTI, "süt tozu", "sütlü tatlı")  // aşağıda özel ele alınır
        r(Category.ICECEK, "sütlü çikolata", "sütlü gofret", "sütlü bisküvi", "çikolatalı süt", "muzlu süt", "çilekli süt",
            "kakaolu süt", "ayran", "kefir", "gazlı içecek", "gazoz", "=kola", "cola", "soğuk çay", "meyve suyu", "meyve suy", "nektar",
            "içecek", "içeceği", "kaynak suyu", "içme suyu", "maden suyu", "=soda", "=su", "=çay", "çayı", "siyah çay", "yeşil çay",
            "bitki çay", "kahve", "salep", "latte", "limonata", "şalgam", "enerji içe", "sıcak çikolata",
            "çikolata", "gofret", "bisküvi", "=kek", "kekı", "keki", "kurabiye", "cips", "kraker", "krakeri", "sakız", "şekerleme",
            "lokum", "=bar", "barı", "kuruyemiş", "fıstık", "fındık", "ceviz", "badem", "çekirdek", "fıstığ", "fındığ", "kaju", "leblebi", "patlamış mısır",
            "pişmaniye", "marshmallow", "tofita", "napoliten", "metro", "bounty", "grissini", "gevrek", "cupcake", "kruvasan",
            "dondurma", "atıştırmalık", "çerez", "jelibon", "draje", "pralin", "ikram", "biskrem", "=albeni")

        // --- Kişisel bakım
        r(Category.BAKIM, "deodorant", "şampuan", "duş jel", "bakım krem", "nemlendirici", "parfüm", "diş fırça", "diş macun",
            "tıraş", "ağda", "hijyenik ped", "külot ped", "=ped", "hidrofil pamuk", "pamuk çubu", "saç protein", "saç boya",
            "saç kremi", "saç bakım", "cımbız", "vitamin", "kolajen", "omega", "magnezyum", "bromelain", "multivitamin",
            "ester - c", "ester-c", "makyaj", "katı sabun", "sıvı sabun", "=sabun", "kolonya", "ruj", "oje", "jilet",
            "losyon", "güneş krem", "el krem", "yüz krem", "maske", "tonik", "roll-on", "rollon", "sprey deo", "duş", "banyo köp")

        // --- Aktüel: oyuncak, kırtasiye, giyim
        r(Category.AKTUEL, "oyuncak", "oyun hamur", "kutu oyun", "oyun seti", "oyunu", "puzzle", "scrabble", "=uno", "kızma birader",
            "araba seti", "metal araba", "çek bırak", "hot wheels", "hotwheels", "barbie", "robot", "manyetik küp", "pelüş",
            "araba", "kalem", "defter", "ajanda", "planlayıcı", "silgi", "sticker", "kırtasiye", "kitap", "fotokopi",
            "koli band", "bant kesici", "yapıştırıcı", "yazı tahtas", "not set", "yapışkanlı not", "dosya", "makas",
            "iğne", "tığ", "=şiş", "şiş ", "misinalı şiş", "yumak", "örgü", "punch", "çıtçıt", "çıt çıt", "mezura",
            "perde düğme", "cırt bant", "kesim bıçağ", "eğlenceli gözlük", "etkinlik çanta", "aktivite", "sulu dekoratif",
            "ilmek", "anahtarlık", "boya", "kağıt ",
            "çorap", "patik", "=bere", "eldiven", "atlet", "boxer", "külot", "sütyen", "pijama", "gömlek", "tshirt",
            "t-shirt", "mont", "polar", "yelek", "kadife takım", "şapka", "boyunluk", "toka", "çanta", "pantolon",
            "etek", "elbise", "kazak", "hırka", "ayakkabı", "bot ", "eşofman", "tayt", "sweat", "ceket", "kaban")

        // --- Ev, mutfak, yaşam
        r(Category.EV, "tabak", "kase", "bardak", "kupa", "tencere", "tava ", "=tava", "çatal", "kaşık", "bıçak", "tepsi",
            "saklama", "erzak", "fanus", "kalıb", "süzgeç", "çırpıcı", "badya", "kova", "organizer", "=raf", "askı",
            "mumluk", "=mum", "led mum", "lamba", "abajur", "lambader", "ışık", "ışığı", "led ", "ledli", "biblo",
            "dekoratif", "çerçeve", "ayna", "=puf", "mandal", "fırça", "lokumluk", "sufle", "kokina", "müzik kutu",
            "takı kutu", "fener", "dönme dolap", "yatak", "gardırop", "koltuk", "masa", "sandalye", "manken",
            "kar spreyi", "kartpostal", "ışıklı", "=ev", "evler", "kurşun asker", "küre", "çiçeği", "konsept",
            "duvar aksesuar", "mutfak", "sıkacağ", "sıkacak", "pipet", "noel", "kozalak", "kutusu", "sürahi", "rende", "kevgir", "cezve", "demlik", "düdüklü", "saksı", "yılbaşı",
            "çam ağac", "süs", "yemek takım", "kahvaltı takım", "takımı", "parça porselen", "porselen")

        // --- Et, tavuk, balık, şarküteri
        r(Category.ET, "sucuk", "salam", "sosis", "pastırma", "jambon", "kavurma", "köfte", "kıyma", "piliç", "tavuk",
            "hindi", "=dana", "dana ", "kuzu", "=et", "et ", "antrikot", "bonfile", "pirzola", "kuşbaşı", "biftek",
            "kontrfile", "but ", "=but", "baget", "kanat", "göğüs", "bütün piliç", "ciğer", "işkembe", "çipura", "levrek",
            "somon", "hamsi", "palamut", "uskumru", "istavrit", "ton balığ", "balık", "karides", "midye", "kokoreç",
            "döner", "nugget", "schnitzel", "şinitzel", "füme", "burger", "hamburger", "kasap", "şarküteri", "kemikli", "kemiksiz")

        // --- Süt, kahvaltılık, yumurta
        r(Category.KAHVALTI, "peynir", "kaşar", "beyaz peynir", "lor", "labne", "ricotta", "mozarella", "mozzarella", "çökelek",
            "tulum", "yoğurt", "=süt", "süt ", "sütü", "süzme", "tereyağ", "margarin", "kaymak", "krema", "krem peynir",
            "yumurta", "zeytin", "reçel", "marmelat", "=bal", "balı", "pekmez", "tahin", "helva", "kahvaltılık",
            "fındık kremas", "kakao krem", "sürülebilir", "granola", "müsli", "corn flakes", "mısır gevreği", "quark",
            "puding", "sütlaç", "kazandibi", "trileçe")

        // --- Meyve, sebze, manav
        r(Category.MANAV, "soğan", "patates", "portakal", "=elma", "elması", "armut", "mandalina", "=limon", "=muz", "salatalık",
            "havuç", "lahana", "ıspanak", "pırasa", "kabak", "domates", "biber", "patlıcan", "marul", "maydanoz",
            "dereotu", "roka", "nane", "sarımsak", "karnabahar", "brokoli", "kereviz", "turp", "pancar", "fasulye taze",
            "taze fasulye", "bezelye taze", "enginar", "nar ", "=nar", "kivi", "ananas", "avokado", "çilek", "üzüm",
            "karpuz", "kavun", "şeftali", "kayısı", "erik", "kiraz", "vişne", "incir", "ayva", "greyfurt", "trabzon hurma",
            "hurma", "manav", "meyve", "sebze", "mantar")

        // --- Gıda, bakliyat, yağ (temel gıda)
        r(Category.GIDA, "yağ", "rende domates", "börek", "böreğ", "şeker", "makarna", "noodle", "pirinç", "bulgur", "mercimek",
            "nohut", "fasulye", "barbunya", "=un", "un ", "irmik", "erişte", "mantı", "salça", "ketçap", "mayonez", "hardal",
            "=sos", "sos çeşit", "sosu", "turşu", "konserve", "bezelye", "sarma", "dolma", "mısır", "garnitür", "tuz",
            "karabiber", "baharat", "pul biber", "kimyon", "nane kuru", "kekik", "tortilla", "lavaş", "ekmek", "ekmeğ", "simit", "yufka",
            "pizza", "pasta", "ekler", "kakao", "karbonat", "krem şanti", "kabartma", "vanilin", "maya", "jelatin",
            "nişasta", "galeta", "hazır çorba", "çorba", "bulyon", "nar ekşi", "limon suyu", "sirke", "hindistan cevizi",
            "protein", "bakliyat", "kahke", "bomba", "surprise", "crispy", "hazır yemek", "yemek", "kuskus", "şehriye")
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

    /** Meyve/sebze adı tat bildiriyorsa ("Çilekli", "Portakal Aromalı", "Biberli") ürün manav ürünü değildir. */
    private fun flavored(text: String, term: String): Boolean {
        val t = term.removePrefix("=").trimEnd()
        var i = text.indexOf(" $t")
        while (i >= 0) {
            val rest = text.substring(i + 1 + t.length)
            val word = rest.substringBefore(' ')
            val next = rest.substringAfter(' ', "")
            if (!(word.startsWith("li") || word.startsWith("lu") || word.startsWith("lü") || next.startsWith("aromal") || next.startsWith("tadı") ||
                    next.startsWith("tadi") || next.startsWith("esans") || next.startsWith("kokul"))) return false
            i = text.indexOf(" $t", i + 1)
        }
        return true
    }

    /** Yalnızca anahtar kelimeden (adım 1); tutmazsa null. */
    fun byKeyword(title: String, brand: String = ""): Category? {
        val t = norm(title)
        NRULES.firstOrNull { (term, c) -> matches(t, term) && !(c == Category.MANAV && flavored(t, term)) }?.let { return it.second }
        brandRule(t)?.let { return it }
        val b = norm(brand)
        brandRule(b)?.let { return it }
        return NRULES.firstOrNull { (term, _) -> matches(b, term) }?.second
    }

    /** Adım 4: en yakın kategori (anahtar kelime, kaynak ve benzer ürün tutmazsa). */
    fun nearest(title: String, size: String = ""): Category {
        val t = norm(title)
        // "Tavuk Baget KG": kilo ile satılan ürün yenilen bir şeydir
        if (t.contains(" kg ")) return Category.GIDA
        val s = norm(size)
        val ts = t + s
        // Sıvı (ml / L) ise içecek, ağırlık (g / kg) ise gıda; ölçüsü olmayan eşya aktüeldir
        return when {
            Regex("\\d ?(ml|l|lt|cl) ").containsMatchIn(ts) -> Category.ICECEK
            Regex("\\d ?(g|gr|kg) ").containsMatchIn(ts) -> Category.GIDA
            else -> Category.AKTUEL
        }
    }

    /** Ürün adından kategori (adım 1, tutmazsa adım 4). Her zaman bir kategori döner. */
    fun fromName(title: String, brand: String = "", size: String = ""): Category =
        byKeyword(title, brand) ?: nearest(title, size)

    /**
     * Adım 3: benzer ürünler. Anahtar kelimesi tutmayan ürünlerin kategorisini, aynı türdeki
     * (ör. "kahve", "deterjan") ve aynı markadaki başka ürünlerin çoğunluğuna göre düzeltir.
     */
    fun bySimilar(deals: List<Deal>): List<Deal> {
        val sure = deals.filter { !it.posterOnly && !it.catGuess }
        fun <K> majority(pairs: List<Pair<K, Category>>, min: Int): Map<K, Category> =
            pairs.groupBy({ it.first }, { it.second }).filterValues { it.size >= min }.mapNotNull { (k, cs) ->
                val top = cs.groupingBy { it }.eachCount().maxByOrNull { it.value }!!
                // Benzerlerin en az %80'i aynı kategorideyse
                if (top.value * 10 >= cs.size * 8) k to top.key else null
            }.toMap()
        val byType = majority(sure.mapNotNull { d -> Item.typeOf(d.title)?.let { it to d.category } }, 2)
        val byBrand = majority(sure.filter { it.brand.isNotBlank() }.map { fold(it.brand) to it.category }, 3)
        return deals.map { d ->
            if (!d.catGuess || d.posterOnly) d
            else {
                val c = Item.typeOf(d.title)?.let { byType[it] } ?: d.brand.takeIf { it.isNotBlank() }?.let { byBrand[fold(it)] }
                if (c != null && c != d.category) d.copy(category = c, catGuess = false) else d
            }
        }
    }

    private fun brandRule(b: String): Category? = when {
        b.contains(" ören bayan") || b.contains(" oren bayan") -> Category.AKTUEL
        b.contains(" protein ocn") -> Category.AKTUEL
        b.contains(" pilsan") || b.contains(" gokidy") || b.contains(" piccolo") || b.contains(" hot") -> Category.AKTUEL
        b.contains(" articolo") || b.contains(" muikoo") -> Category.AKTUEL
        b.contains(" decolove") || b.contains(" forever") -> Category.EV
        b.contains(" ülker ") || b.contains(" eti ") || b.contains(" kent ") || b.contains(" tadelle") || b.contains(" milka") ||
            b.contains(" kinder") || b.contains(" nestle") || b.contains(" torku banada") -> Category.ICECEK
        b.contains(" prima") || b.contains(" molfix") || b.contains(" sleepy") || b.contains(" bebiko") || b.contains(" aptamil") ||
            b.contains(" hipp") || b.contains(" bebelac") || b.contains(" johnson") || b.contains(" uni baby") -> Category.BEBEK
        else -> null
    }

    /**
     * Adım 2: kaynağın verdiği kategori yolu, ör. ["Market", "İçecek", "Kola"]. Tanınmazsa null.
     */
    fun fromSite(crumbs: List<String>): Category? {
        val path = crumbs.joinToString(" > ").lowercase(TR)
        fun has(s: String) = path.contains(s)
        return when {
            has("anne-bebek") || has("anne bebek") || has("bebek") || has("çocuk bakım") -> Category.BEBEK
            has("elektronik") || has("beyaz eşya") || has("küçük ev aletleri") || has("oyuncak") || has("kırtasiye") ||
                has("hobi") || has("kitap") || has("giyim") || has("ayakkabı") || has("çorap") || has("spor") ||
                has("bahçe") || has("otomotiv") || has(" oto") || has("> oto") || has("outdoor") || has("kamp") ||
                has("hırdavat") || has("yapı market") -> Category.AKTUEL
            has("evcil") || has("pet shop") || has("ev tekstil") || has("ev ve yaşam") || has("ev, yaşam") ||
                has("mutfak") || has("sofra") || has("dekorasyon") || has("çiçek") -> Category.EV
            has("kişisel bakım") || has("kozmetik") || has("ağız bakım") || has("saç bakım") -> Category.BAKIM
            has("temizlik") || has("deterjan") || has("kağıt ürün") || has("kağıt,") || has("kağıt havlu") || has("banyo") -> Category.TEMIZLIK
            has("meyve ve sebze") || has("meyve, sebze") || has("manav") || has("meyve") && has("sebze") -> Category.MANAV
            has("et ve tavuk") || has("et, tavuk") || has("şarküteri") || has("balık") || has("kırmızı et") ||
                has("beyaz et") || has("deniz ürün") -> Category.ET
            has("kahvaltılık > çay") || has("kahvaltılık > kahve") -> Category.ICECEK
            has("içecek") || has("çay, kahve") || has("su, maden") || has("atıştırmalık") || has("çikolata") ||
                has("bisküvi") || has("cips") || has("dondurma") || has("şekerleme") || has("kuruyemiş") -> Category.ICECEK
            has("süt ve süt") || has("süt,") || has("süt ürün") || has("kahvaltılık") || has("peynir") || has("yumurta") ||
                has("yoğurt") -> Category.KAHVALTI
            has("yemeklik") || has("temel gıda") || has("bakliyat") || has("makarna") || has("yağ") || has("ekmek") ||
                has("pastane") || has("fırın") || has("dondurulmuş") || has("donuk") || has("meze") || has("hazır yemek") ||
                has("gıda") || has("unlu") || has("konserve") || has("sos") || has("baharat") -> Category.GIDA
            else -> null
        }
    }
}
