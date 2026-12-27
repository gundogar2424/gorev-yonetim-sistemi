#!/usr/bin/env python3
"""
Aktüel Takip - broşürden ürün resmi kesme aracı.

Bu dal (aktuel-resimler) uygulamanın indirdiği resim listesini (index.json) ve resimleri (img/) tutar.
Broşür sayfaları hiçbir yerde yayınlanmaz; yalnızca tek tek kesilmiş ürün resimleri yayınlanır.

Adımlar (görev her sabah bunları sırayla yapar):
  1) python3 tools/resim.py bekleyen  WORK
       aktuel-urunler.com'daki geçerli A101/BİM/ŞOK kataloglarından işlenmemiş olanları bulur,
       sayfa resimlerini WORK/<katalog>/sayfa-N.png (750 px genişlik) olarak indirir,
       ürün listesini WORK/bekleyen.json'a yazar.
  2) Sayfalara bakılır, WORK/kutular.json yazılır:
       [{"katalog": "<url>", "sayfa": N, "urun": "<tablodaki ad, birebir>", "kutu": [x0,y0,x1,y1]}, ...]
       Koordinatlar 750 px genişlikteki sayfa resmine göredir. Kutu ürünü biraz boşlukla çevreler.
  3) python3 tools/resim.py kes WORK
       Her kutuyu kenarından keser (rembg ile arka plan silinir, ortadaki parça alınır),
       WORK/kesim/<no>.jpg ve kontrol için WORK/kontrol-N.png sayfaları üretir.
  4) Kontrol sayfalarına bakılır, kabul edilmeyen numaralar WORK/red.json'a yazılır: [3, 17, ...]
  5) python3 tools/resim.py yayinla WORK
       Kabul edilen resimleri img/ altına koyar, index.json'u günceller, biten kampanyaları siler.
"""
import hashlib, html, json, os, re, sys, unicodedata, urllib.request
from datetime import date, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INDEX = os.path.join(ROOT, "index.json")
BASE = "https://aktuel-urunler.com"
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) Chrome/131.0"}
# BİM ve ŞOK ürünlerinin resmi çoğunlukla kendi sitelerinden geliyor; resimsizlerin çoğu A101.
MARKETS = {"A101": ("a101", "/a101-aktuel-urunler/")}
AYLAR = ["ocak", "subat", "mart", "nisan", "mayis", "haziran", "temmuz", "agustos", "eylul", "ekim", "kasim", "aralik"]
W = 750


def get(url, binary=False):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=60) as r:
        b = r.read()
    return b if binary else b.decode("utf-8", "replace")


def load_index():
    if os.path.exists(INDEX):
        return json.load(open(INDEX, encoding="utf-8"))
    return {"surum": 1, "urunler": [], "denenen": [], "bakilan": {}}


def katalog_adi(url):
    return url.rstrip("/").split("/")[-1].replace("-aktuel-urunler-katalogu", "")


def tablo(s):
    tb = s[s.find("<tbody"):s.find("</table>")]
    out = []
    for r in re.findall(r"<tr[^>]*>(.*?)</tr>", tb, re.S):
        td = [html.unescape(re.sub(r"<[^>]+>", "", c)).strip() for c in re.findall(r"<td[^>]*>(.*?)</td>", r, re.S)]
        if td and td[0] and not td[0].startswith("Kaynak:") and len(td) > 1 and re.search(r"\d", td[1]):
            out.append(td[0])
    return out


def izgara(im):
    """Yer vermeyi kolaylaştırmak için 50 px'lik numaralı ızgara (yalnız bakmak için, yayınlanmaz)."""
    from PIL import ImageDraw
    g = im.copy()
    d = ImageDraw.Draw(g)
    for x in range(0, g.width, 50):
        d.line([(x, 0), (x, g.height)], fill=(0, 120, 255) if x % 100 == 0 else (150, 200, 255), width=1)
        if x % 100 == 0:
            for y in range(0, g.height, 200):
                d.text((x + 2, y + 2), str(x), fill=(0, 0, 255))
    for y in range(0, g.height, 50):
        d.line([(0, y), (g.width, y)], fill=(255, 60, 0) if y % 100 == 0 else (255, 180, 150), width=1)
        if y % 100 == 0:
            for x in range(0, g.width, 200):
                d.text((x + 2, y + 2), str(y), fill=(220, 0, 0))
    return g


def bekleyen(work):
    from PIL import Image
    import io
    idx = load_index()
    today = date.today()
    os.makedirs(work, exist_ok=True)
    result = []
    for market, (prefix, lst) in MARKETS.items():
        rx = re.compile(re.escape(BASE) + "/" + prefix + r"-(\d{1,2})-([a-z]+)-(\d{4})-aktuel-urunler-katalogu/")
        links = []
        for p in ["/", lst]:
            try:
                for m in rx.finditer(get(BASE + p)):
                    if m.group(0) not in links:
                        links.append(m.group(0))
            except Exception as e:
                print("liste okunamadı", p, e)
        for url in links:
            m = rx.match(url)
            if m.group(2) not in AYLAR:
                continue
            start = date(int(m.group(3)), AYLAR.index(m.group(2)) + 1, int(m.group(1)))
            if start < today - timedelta(days=8):
                continue
            s = get(url)
            tum = tablo(s)
            # resmi olan ya da daha önce denenmiş ürünler atlanır
            bitti = {u["ad"] for u in idx["urunler"] + idx["denenen"] if u["m"] == market}
            urunler = [u for u in tum if u not in bitti]
            if not urunler:
                continue
            pages = {}
            for pm in re.finditer(r"(https://aktuel-urunler\.com/wp-[a-z]+/uploads/[^\"' ]+?)-(\d{1,2})\.webp", s):
                pages.setdefault(int(pm.group(2)), pm.group(0))
            ad = katalog_adi(url)
            d = os.path.join(work, ad)
            os.makedirs(d, exist_ok=True)
            files = []
            bak = set(idx["bakilan"].get(url, []))
            for n in sorted(pages):
                if n in bak:
                    continue
                f = os.path.join(d, f"sayfa-{n}.png")
                if not os.path.exists(f):
                    im = Image.open(io.BytesIO(get(pages[n], True))).convert("RGB")
                    im = im.resize((W, round(im.height * W / im.width)))
                    im.save(f)
                    izgara(im).save(f.replace(".png", "-izgara.png"))
                files.append(f)
            if not files:
                continue
            result.append({"katalog": url, "market": market, "tum_sayfalar": sorted(pages), "bas": start.isoformat(), "bit": end.isoformat(),
                           "sayfalar": files, "urunler": urunler})
            print(f"{market} {ad}: {len(files)} sayfa, {len(urunler)} ürün")
    json.dump(result, open(os.path.join(work, "bekleyen.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("bekleyen katalog:", len(result))


def kutu(work, ad, sayfa, spec=""):
    """Bir sayfaya bakıldığını ve üründeki kutuları kaydeder. spec: "no:x0,y0,x1,y1;..." (no: bekleyen.json'daki sıra).
    Ürün olmayan ya da resmi alınamayacak sayfa için spec boş verilir."""
    b = [x for x in json.load(open(os.path.join(work, "bekleyen.json"), encoding="utf-8")) if katalog_adi(x["katalog"]) == ad][0]
    p = os.path.join(work, "kutular.json")
    k = json.load(open(p, encoding="utf-8")) if os.path.exists(p) else []
    sayfa = int(sayfa)
    k = [x for x in k if not (x["katalog"] == b["katalog"] and x["sayfa"] == sayfa)]
    k.append({"katalog": b["katalog"], "sayfa": sayfa, "urun": None, "kutu": None})
    for part in filter(None, spec.split(";")):
        n, c = part.split(":")
        k.append({"katalog": b["katalog"], "sayfa": sayfa, "urun": b["urunler"][int(n)], "kutu": [int(v) for v in c.split(",")]})
    json.dump(k, open(p, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print("kayıtlı kutu:", sum(1 for x in k if x["kutu"]))


def font():
    from PIL import ImageFont
    for f in ["/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/usr/share/fonts/dejavu/DejaVuSans.ttf"]:
        if os.path.exists(f):
            return ImageFont.truetype(f, 12)
    return None


def kes(work):
    import numpy as np
    from PIL import Image, ImageDraw
    from rembg import remove, new_session
    from scipy import ndimage
    sess = new_session("isnet-general-use")
    kutular = json.load(open(os.path.join(work, "kutular.json"), encoding="utf-8"))
    bek = {b["katalog"]: b for b in json.load(open(os.path.join(work, "bekleyen.json"), encoding="utf-8"))}
    os.makedirs(os.path.join(work, "kesim"), exist_ok=True)
    cache, thumbs = {}, []
    for i, k in enumerate(kutular):
        if not k["kutu"]:
            continue
        f = os.path.join(work, katalog_adi(k["katalog"]), f"sayfa-{k['sayfa']}.png")
        if f not in cache:
            cache[f] = Image.open(f).convert("RGB")
        im = cache[f]
        x0, y0, x1, y1 = k["kutu"]
        pad = 25
        X0, Y0, X1, Y1 = max(0, x0 - pad), max(0, y0 - pad), min(im.width, x1 + pad), min(im.height, y1 + pad)
        c = im.crop((X0, Y0, X1, Y1))
        big = c.resize((c.width * 2, c.height * 2), Image.LANCZOS)
        m = np.array(remove(big, session=sess, only_mask=True)) > 128
        lab, n = ndimage.label(m)
        if n == 0:
            continue
        cy, cx = ((y0 + y1) // 2 - Y0) * 2, ((x0 + x1) // 2 - X0) * 2
        sizes = ndimage.sum(m, lab, range(1, n + 1))
        center = lab[cy, cx]
        best = center if center and sizes[center - 1] > 0.05 * m.size else int(np.argmax(sizes)) + 1
        keep = lab == best
        # aynı ürünün ayrık parçaları (ör. iki paket) kutunun içinde kalıyorsa onları da al
        for j in range(1, n + 1):
            if j != best and sizes[j - 1] > 0.15 * sizes[best - 1]:
                keep |= lab == j
        ys, xs = np.where(keep)
        a = np.zeros(m.shape, np.uint8)
        a[keep] = 255
        rgba = big.convert("RGBA")
        rgba.putalpha(Image.fromarray(a))
        t = rgba.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
        side = int(max(t.size) * 1.08)
        bg = Image.new("RGB", (side, side), "white")
        bg.paste(t, ((side - t.width) // 2, (side - t.height) // 2), mask=t.split()[3])
        bg = bg.resize((400, 400), Image.LANCZOS)
        bg.save(os.path.join(work, "kesim", f"{i}.jpg"), quality=85)
        thumbs.append((i, bg))
    # kontrol sayfaları: 4x4 numaralı
    for p in range(0, len(thumbs), 16):
        sheet = Image.new("RGB", (4 * 210, 4 * 230), "white")
        dr = ImageDraw.Draw(sheet)
        for j, (i, t) in enumerate(thumbs[p:p + 16]):
            x, y = (j % 4) * 210, (j // 4) * 230
            sheet.paste(t.resize((200, 200)), (x + 5, y + 25))
            dr.text((x + 5, y + 5), f"#{i} {kutular[i]['urun'][:28]}", fill="black", font=font())
        sheet.save(os.path.join(work, f"kontrol-{p // 16 + 1}.png"))
    print("kesilen:", len(thumbs), "kontrol sayfası:", (len(thumbs) + 15) // 16)


def yayinla(work):
    import shutil
    idx = load_index()
    kutular = json.load(open(os.path.join(work, "kutular.json"), encoding="utf-8"))
    bek = {b["katalog"]: b for b in json.load(open(os.path.join(work, "bekleyen.json"), encoding="utf-8"))}
    redp = os.path.join(work, "red.json")
    red = set(json.load(open(redp))) if os.path.exists(redp) else set()
    eklenen = 0
    for i, k in enumerate(kutular):
        b = bek[k["katalog"]]
        bak = idx["bakilan"].setdefault(k["katalog"], [])
        if k["sayfa"] not in bak:
            bak.append(k["sayfa"])
        if not k["kutu"]:
            continue
        src = os.path.join(work, "kesim", f"{i}.jpg")
        if i in red or not os.path.exists(src):
            idx["denenen"].append({"m": b["market"], "ad": k["urun"], "bit": b["bit"]})
            continue
        h = hashlib.sha1((b["market"] + k["urun"]).encode()).hexdigest()[:12]
        rel = f"img/{b['market'].lower()}/{h}.jpg"
        os.makedirs(os.path.join(ROOT, os.path.dirname(rel)), exist_ok=True)
        shutil.copy(src, os.path.join(ROOT, rel))
        idx["urunler"] = [u for u in idx["urunler"] if not (u["m"] == b["market"] and u["ad"] == k["urun"])]
        idx["urunler"].append({"m": b["market"], "ad": k["urun"], "bas": b["bas"], "bit": b["bit"], "resim": rel})
        eklenen += 1
    # bütün sayfalarına bakılan katalogda bulunamayan ürünler bir daha aranmaz
    for url, b in bek.items():
        if set(b["tum_sayfalar"]) <= set(idx["bakilan"].get(url, [])):
            bitti = {u["ad"] for u in idx["urunler"] + idx["denenen"] if u["m"] == b["market"]}
            idx["denenen"] += [{"m": b["market"], "ad": u, "bit": b["bit"]} for u in b["urunler"] if u not in bitti]
    # biten kampanyalar silinir
    limit = (date.today() - timedelta(days=3)).isoformat()
    for u in idx["urunler"]:
        if u["bit"] < limit and not any(v["resim"] == u["resim"] for v in idx["urunler"] if v["bit"] >= limit):
            p = os.path.join(ROOT, u["resim"])
            if os.path.exists(p):
                os.remove(p)
    idx["urunler"] = [u for u in idx["urunler"] if u["bit"] >= limit]
    idx["denenen"] = [u for u in idx["denenen"] if u["bit"] >= limit]
    # 30 günden eski kataloglar unutulur (adresteki tarihe göre)
    def tarih(url):
        m = re.search(r"-(\d{1,2})-([a-z]+)-(\d{4})-aktuel", url)
        try:
            return date(int(m.group(3)), AYLAR.index(m.group(2)) + 1, int(m.group(1)))
        except Exception:
            return date.today()
    idx["bakilan"] = {k: v for k, v in idx["bakilan"].items() if tarih(k) >= date.today() - timedelta(days=30)}
    idx["guncelleme"] = date.today().isoformat()
    json.dump(idx, open(INDEX, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print("eklenen resim:", eklenen, "reddedilen:", len(red), "listedeki toplam resim:", len(idx["urunler"]))


if __name__ == "__main__":
    cmd = sys.argv[1]
    {"bekleyen": bekleyen, "kutu": kutu, "kes": kes, "yayinla": yayinla}[cmd](*sys.argv[2:])
