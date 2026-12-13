#!/usr/bin/env python3
"""SABIT KULTUREL YERLER: APK derlenirken (GitHub Actions) bir kez calisir, public/sabit-yerler.json uretir.

Kaynak: Wikidata (acik, telifsiz veri; fotograflar Wikimedia Commons). Yer uydurulmaz: yalnizca
Wikidata'da Turkiye'de, koordinati olan ve turu asagidaki siniflardan biri olan kayitlar alinir.
Bilinmeyen alan bos birakilir (uygulamada "Belirtilmemiş" yazar).
Ag yoksa ya da sorgu basarisizsa o tur atlanir; dosya yine yazilir (derleme durmaz).
"""
import json
import os
import sys
import time
import urllib.parse
import urllib.request

UA = 'MyLifeApp/1.0 (kisisel uygulama derlemesi; https://github.com)'
ENDPOINT = 'https://query.wikidata.org/sparql'

# Tur -> Wikidata siniflari (alt siniflariyla). Sira onemli: bir yer birden cok turdeyse ilk tur gecerli.
TURLER = [
    ('Müze', ['Q33506'], False),
    ('Antik Kent', ['Q15661340'], False),  # Ören Yeri'nden once: antik kentler kendi turunde kalsin
    ('Ören Yeri', ['Q839954'], False),
    ('Milli Park', ['Q46169'], False),
    ('Kale', ['Q23413', 'Q57821'], False),
    ('Tarihi Yer', ['Q16560', 'Q1081138'], False),
    ('Anıt', ['Q4989906'], True),
    ('Kültür Merkezi', ['Q1329623'], False),
    ('Galeri', ['Q1007870'], False),
    # Cami ve kilise: yalnizca hakkinda en az bir Vikipedi maddesi olanlar (Turkiye'de 90 binden fazla cami var)
    ('Cami', ['Q32815'], True),
    ('Kilise', ['Q16970'], True),
    # Park ve korunan alanlar: turu adindan belirlenir (Milli Park / Tabiat Parkı / Mesire Alanı); adinda bunlar yoksa alinmaz
    ('PARK', ['Q22698', 'Q473972'], False),
]
import re
PARK_TURU = [(re.compile(r'Milli Park', re.I), 'Milli Park'), (re.compile(r'Tabiat Park', re.I), 'Tabiat Parkı'), (re.compile(r'Mesire', re.I), 'Mesire Alanı'),
             (re.compile(r'Piknik', re.I), 'Piknik Alanı'), (re.compile(r'Rekreasyon', re.I), 'Rekreasyon Alanı')]


def sahibi(metin):
    # Wikidata'daki isleten / sahip adindan; bulunamazsa bos (uygulamada Belirtilmemiş)
    if 'Vakıf' in metin:
        return 'Vakıf'
    if 'Belediye' in metin:
        return 'Belediye'
    if any(x in metin for x in ('Bakanlığı', 'Genel Müdürlüğü', 'Valiliği', 'Türkiye Cumhuriyeti', 'Diyanet')):
        return 'Devlet'
    return ''

ILLER = ['Adana', 'Adıyaman', 'Afyonkarahisar', 'Ağrı', 'Aksaray', 'Amasya', 'Ankara', 'Antalya', 'Ardahan', 'Artvin', 'Aydın', 'Balıkesir', 'Bartın', 'Batman',
         'Bayburt', 'Bilecik', 'Bingöl', 'Bitlis', 'Bolu', 'Burdur', 'Bursa', 'Çanakkale', 'Çankırı', 'Çorum', 'Denizli', 'Diyarbakır', 'Düzce', 'Edirne', 'Elazığ',
         'Erzincan', 'Erzurum', 'Eskişehir', 'Gaziantep', 'Giresun', 'Gümüşhane', 'Hakkâri', 'Hakkari', 'Hatay', 'Iğdır', 'Isparta', 'İstanbul', 'İzmir', 'Kahramanmaraş',
         'Karabük', 'Karaman', 'Kars', 'Kastamonu', 'Kayseri', 'Kilis', 'Kırıkkale', 'Kırklareli', 'Kırşehir', 'Kocaeli', 'Konya', 'Kütahya', 'Malatya', 'Manisa',
         'Mardin', 'Mersin', 'Muğla', 'Muş', 'Nevşehir', 'Niğde', 'Ordu', 'Osmaniye', 'Rize', 'Sakarya', 'Samsun', 'Şanlıurfa', 'Siirt', 'Sinop', 'Şırnak', 'Sivas',
         'Tekirdağ', 'Tokat', 'Trabzon', 'Tunceli', 'Uşak', 'Van', 'Yalova', 'Yozgat', 'Zonguldak']
ANADOLU = {'Adalar', 'Ataşehir', 'Beykoz', 'Çekmeköy', 'Kadıköy', 'Kartal', 'Maltepe', 'Pendik', 'Sancaktepe', 'Sultanbeyli', 'Şile', 'Tuzla', 'Ümraniye', 'Üsküdar'}


def sorgu(siniflar, vikili, hafif=False):
    deger = ' '.join(f'wd:{q}' for q in siniflar)
    filtre = '?item wikibase:sitelinks ?sl . FILTER(?sl > 0)' if vikili else ''
    return f"""
SELECT ?item ?itemLabel ?itemDescription (SAMPLE(?c) AS ?coord) (GROUP_CONCAT(DISTINCT ?img; separator="|") AS ?image) (SAMPLE(?web) AS ?website) (SAMPLE(?tel) AS ?phone)
  (SAMPLE(?adr) AS ?adres) (SAMPLE(?dLabel) AS ?direkt) (GROUP_CONCAT(DISTINCT ?uLabel; separator="|") AS ?ustler) (GROUP_CONCAT(DISTINCT ?oLabel; separator="|") AS ?op)
WHERE {{
  VALUES ?sinif {{ {deger} }}
  ?item {'wdt:P31' if hafif else 'wdt:P31/wdt:P279*'} ?sinif ; wdt:P17 wd:Q43 ; wdt:P625 ?c .
  {filtre}
  OPTIONAL {{ ?item wdt:P18|wdt:P5775|wdt:P8592 ?img }}
  OPTIONAL {{ ?item wdt:P6375 ?adr . FILTER(LANG(?adr) = "tr") }}
  OPTIONAL {{ ?item wdt:P856 ?web }}
  OPTIONAL {{ ?item wdt:P1329 ?tel }}
  OPTIONAL {{ ?item wdt:P131 ?d . ?d rdfs:label ?dLabel . FILTER(LANG(?dLabel) = "tr") }}
  OPTIONAL {{ ?item wdt:P131+ ?u . ?u rdfs:label ?uLabel . FILTER(LANG(?uLabel) = "tr") }}
  OPTIONAL {{ ?item wdt:P137|wdt:P127 ?o . ?o rdfs:label ?oLabel . FILTER(LANG(?oLabel) = "tr") }}
  SERVICE wikibase:label {{ bd:serviceParam wikibase:language "tr,en". }}
}}
GROUP BY ?item ?itemLabel ?itemDescription
"""


def calistir(q):
    url = ENDPOINT + '?' + urllib.parse.urlencode({'query': q, 'format': 'json'})
    for deneme in range(3):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': 'application/sparql-results+json'})
            with urllib.request.urlopen(req, timeout=120) as r:
                return json.load(r)['results']['bindings']
        except Exception as e:  # noqa: BLE001
            print(f'  sorgu hatasi ({deneme + 1}/3): {e}', file=sys.stderr)
            time.sleep(10 * (deneme + 1))
    return None


def deger(b, k):
    return b.get(k, {}).get('value', '').strip()


def main():
    cikti = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', 'public', 'sabit-yerler.json')
    yerler = {}
    ozet = []
    for tur, siniflar, vikili in TURLER:
        print(f'{tur} aranıyor…')
        sonuc = calistir(sorgu(siniflar, vikili))
        if sonuc is None:
            # Zaman asimi: alt siniflar olmadan, yalnizca dogrudan o turdeki kayitlarla bir kez daha
            print('  hafif sorgu deneniyor…')
            sonuc = calistir(sorgu(siniflar, vikili, hafif=True))
        if sonuc is None:
            ozet.append(f'{tur}: alınamadı')
            continue
        n = 0
        for b in sonuc:
            qid = deger(b, 'item').rsplit('/', 1)[-1]
            ad = deger(b, 'itemLabel')
            if not qid or qid in yerler or not ad or ad == qid:
                continue
            bu_tur = tur
            if tur == 'PARK':
                bu_tur = next((t for r, t in PARK_TURU if r.search(ad)), '')
                if not bu_tur:
                    continue
            nokta = deger(b, 'coord')  # Point(lon lat)
            try:
                lon, lat = [float(x) for x in nokta.replace('Point(', '').replace(')', '').split()]
            except ValueError:
                continue
            ustler = [x for x in deger(b, 'ustler').split('|') if x]
            il = next((x for x in ILLER if x in ustler), '')
            if il == 'Hakkâri':
                il = 'Hakkari'
            if not il:
                continue  # il bulunamazsa (sinir disi ya da eksik kayit) eklenmez
            ilce = deger(b, 'direkt')
            if ilce == il or ilce.endswith('Mahallesi'):
                ilce = next((x for x in ustler if x not in ILLER and x != 'Türkiye' and not x.endswith('Mahallesi') and 'Bölgesi' not in x), '') if ilce.endswith('Mahallesi') else ''
            ilce = ilce.replace(' ilçesi', '').replace(' İlçesi', '').strip()
            sehir = il
            if il == 'İstanbul':
                sehir = 'İstanbul Anadolu Yakası' if ilce in ANADOLU or any(x in ANADOLU for x in ustler) else 'İstanbul Avrupa Yakası'
            dosyalar = [urllib.parse.unquote(g.rsplit('/', 1)[-1]) for g in deger(b, 'image').split('|') if g][:3]
            fotolar = [f'https://commons.wikimedia.org/wiki/Special:FilePath/{urllib.parse.quote(d)}?width=640' for d in dosyalar]
            op = deger(b, 'op')
            kayit = {
                'id': qid,
                'ad': ad,
                'tur': bu_tur,
                'il': il,
                'sehir': sehir,
                'ilce': ilce,
                'lat': round(lat, 6),
                'lon': round(lon, 6),
                'acik': deger(b, 'itemDescription'),
                'foto': fotolar[0] if fotolar else '',
                'fotolar': fotolar if len(fotolar) > 1 else '',
                'adres': deger(b, 'adres'),
                'sahibi': sahibi(op),
                'web': deger(b, 'website'),
                'tel': deger(b, 'phone'),
            }
            # MüzeKart: yalnizca Kültür ve Turizm Bakanlığı'na bagli oldugu Wikidata'da yaziyorsa "geçerli"; degilse belirtilmemiş (uydurulmaz)
            if 'Kültür ve Turizm Bakanlığı' in op or 'Kültür Varlıkları ve Müzeler Genel Müdürlüğü' in op:
                kayit['mk'] = True
            yerler[qid] = {k: v for k, v in kayit.items() if v not in ('', None)}
            n += 1
        ozet.append(f'{"Park/korunan alan" if tur == "PARK" else tur}: {n}')
        time.sleep(3)
    # OpenStreetMap: mesire / piknik / rekreasyon alanlari (hata olursa Wikidata verisi aynen kalir)
    try:
        n = osm_ekle(yerler)
        ozet.append(f'OpenStreetMap: {n}')
    except Exception as e:  # noqa: BLE001
        print(f'OpenStreetMap atlandi: {e}', file=sys.stderr)
        ozet.append('OpenStreetMap: alınamadı')
    liste = sorted(yerler.values(), key=lambda x: (x['sehir'], x['ad']))
    os.makedirs(os.path.dirname(os.path.abspath(cikti)), exist_ok=True)
    with open(cikti, 'w', encoding='utf-8') as f:
        json.dump({'surum': time.strftime('%Y-%m-%d'), 'kaynak': 'Wikidata / Wikimedia Commons', 'yerler': liste}, f, ensure_ascii=False, separators=(',', ':'))
    print(' · '.join(ozet), f'· toplam {len(liste)} yer, {os.path.getsize(cikti) // 1024} KB')


OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter']
OSM_ANAHTAR = 'Mesire|Piknik|Rekreasyon|Millet Bahçesi|Kent Ormanı|Tabiat Parkı|Milli Park'


def osm_sorgu(il):
    # Ilce dongusu yok (sunucuyu yoruyordu): il alani icinde tek hafif sorgu
    ad = '^(Hakkari|Hakkâri)$' if il == 'Hakkari' else f'^{il}$'
    return f"""[out:json][timeout:120];
area["boundary"="administrative"]["admin_level"="4"]["name"~"{ad}"]["ISO3166-2"~"^TR-"]->.il;
(
  nwr(area.il)["name"]["leisure"~"^(picnic_site|nature_reserve)$"];
  nwr(area.il)["name"]["leisure"="park"]["name"~"{OSM_ANAHTAR}",i];
);
out center tags qt;"""


OSM_SON = [0.0]  # OpenStreetMap adiminin bitmesi gereken an (toplam sure siniri)


def _getir(url, q, kutu):
    try:
        req = urllib.request.Request(url, data=urllib.parse.urlencode({'data': q}).encode(), headers={'User-Agent': UA})
        # Overpass cevabi sorgu bitince gelir: okuma beklemesi sorgu suresinden (180 sn) uzun olmali
        with urllib.request.urlopen(req, timeout=160) as r:
            kutu['el'] = json.load(r).get('elements', [])
    except Exception as e:  # noqa: BLE001
        kutu['hata'] = e


def osm_calistir(q):
    # Her istek en fazla 4 dakika surer (yavas akan cevap da kesilir); toplam sure dolunca hic denenmez
    import threading
    for deneme in range(2):
        kalan = OSM_SON[0] - time.time()
        if kalan < 30:
            return None
        kutu = {}
        t = threading.Thread(target=_getir, args=(OVERPASS[deneme % len(OVERPASS)], q, kutu), daemon=True)
        t.start()
        t.join(min(180, kalan))
        if 'el' in kutu:
            return kutu['el']
        print(f'  overpass hatasi ({deneme + 1}/2): {kutu.get("hata", "süre doldu")}', file=sys.stderr)
        time.sleep(10)
    return None


def sade(x):
    return re.sub(r'[^0-9a-zçğıöşü]', '', x.lower().replace('İ', 'i').replace('I', 'ı'))


def osm_tur(ad, leisure):
    for r, t in PARK_TURU:
        if r.search(ad):
            return t
    if leisure == 'picnic_site':
        return 'Piknik Alanı'
    return 'Rekreasyon Alanı'  # kent ormani, millet bahcesi, korunan alan, ortak alan


def mesafe_m(a, b):
    import math
    dy = (a[0] - b[0]) * 111000
    dx = (a[1] - b[1]) * 111000 * math.cos(math.radians(a[0]))
    return (dx * dx + dy * dy) ** 0.5


def osm_ekle(yerler, iller=None, sure_dk=20, tamam=None):
    # Ayni yer iki kez girmez: ayni Wikidata kimligi, ya da ayni il icinde ayni ad ve 1 km'den yakin, ya da 50 m icinde
    il_index = {}
    for y in yerler.values():
        il_index.setdefault(y['il'], []).append((sade(y['ad']), (y['lat'], y['lon'])))
    eklenen = 0
    OSM_SON[0] = time.time() + sure_dk * 60  # toplam sure; dolarsa gelenlerle devam edilir
    for il in (iller if iller is not None else [x for x in ILLER if x != 'Hakkâri']):
        if time.time() > OSM_SON[0]:
            print(f'  OpenStreetMap süre sınırı doldu, {il} ve sonrası atlandı', file=sys.stderr)
            break
        el = osm_calistir(osm_sorgu(il))
        if el is None:
            print(f'  {il}: OpenStreetMap alınamadı', file=sys.stderr)
            continue
        for e in el:
            t = e.get('tags', {})
            ilce = t.get('addr:district', '').replace(' İlçesi', '').strip()  # yoksa bos (uygulamada Belirtilmemiş)
            ad = t.get('name:tr') or t.get('name', '')
            c = e.get('center') or ({'lat': e.get('lat'), 'lon': e.get('lon')} if e.get('lat') is not None else None)
            if not ad or not c:
                continue  # adi, koordinati olmayan eklenmez
            nokta = (round(c['lat'], 6), round(c['lon'], 6))
            qid = t.get('wikidata', '')
            if qid and qid in yerler:
                continue
            sa = sade(ad)
            if any((n == sa and mesafe_m(k, nokta) < 1000) or mesafe_m(k, nokta) < 50 for n, k in il_index.get(il, [])):
                continue
            sehir = il
            if il == 'İstanbul':
                if ilce:
                    sehir = 'İstanbul Anadolu Yakası' if ilce in ANADOLU else 'İstanbul Avrupa Yakası'
                else:  # ilce yoksa yaka en yakin kayitli Istanbul yerinden (bogazin hangi yaninda oldugu)
                    yakin = min((y for y in yerler.values() if y['il'] == 'İstanbul' and y.get('kaynak') != 'osm'), key=lambda y: mesafe_m((y['lat'], y['lon']), nokta), default=None)
                    sehir = yakin['sehir'] if yakin else 'İstanbul Avrupa Yakası'
            kimlik = f"O{e['type'][0]}{e['id']}"
            if kimlik in yerler:
                continue  # iki ilce sinirindaki ayni yer bir kez
            kayit = {'id': kimlik, 'ad': ad, 'tur': osm_tur(ad, t.get('leisure', '')), 'il': il, 'sehir': sehir, 'ilce': ilce, 'lat': nokta[0], 'lon': nokta[1],
                     'web': t.get('website', '') or t.get('contact:website', ''), 'tel': t.get('phone', '') or t.get('contact:phone', ''), 'kaynak': 'osm'}
            yerler[kimlik] = {k: v for k, v in kayit.items() if v not in ('', None)}
            il_index.setdefault(il, []).append((sa, nokta))
            eklenen += 1
        print(f'  {il}: OpenStreetMap tamam')
        if tamam is not None:
            tamam.append(il)
        time.sleep(2)
    return eklenen


def osm_tamamla(dosya, sure_dk=int(os.environ.get('OSM_DK', '35'))):
    # 1.0.321: SAKLANAN veriye yalnizca OpenStreetMap mesire / piknik / rekreasyon / tabiat parki alanlari eklenir.
    # Var olan yerlere dokunulmaz. Her derlemede kalan iller sure_dk dakika boyunca islenir, biten iller dosyada
    # "osmTamam" olarak saklanir; hepsi bitince bu adim hic calismaz (veri sabit kalir).
    # Cikis kodu: 0 = dosya degisti (yuklenmeli), 3 = degisiklik yok
    with open(dosya, encoding='utf-8') as f:
        veri = json.load(f)
    tamam = list(veri.get('osmTamam', []))
    tum = [x for x in ILLER if x != 'Hakkâri']
    kalan = [x for x in tum if x not in tamam]
    if not kalan:
        print('OpenStreetMap: tüm iller tamam, veri sabit')
        return 3
    yerler = {y['id']: y for y in veri.get('yerler', [])}
    once = len(yerler)
    bas = len(tamam)
    n = osm_ekle(yerler, kalan, sure_dk, tamam)
    print(f'OpenStreetMap: {len(tamam)}/{len(tum)} il tamam, {n} yer eklendi ({once} -> {len(yerler)})')
    if len(tamam) == bas:
        return 3
    veri['yerler'] = sorted(yerler.values(), key=lambda x: (x['sehir'], x['ad']))
    veri['osmTamam'] = tamam
    with open(dosya, 'w', encoding='utf-8') as f:
        json.dump(veri, f, ensure_ascii=False, separators=(',', ':'))
    return 0


if __name__ == '__main__':
    if len(sys.argv) > 2 and sys.argv[1] == '--osm-tamamla':
        sys.exit(osm_tamamla(sys.argv[2]))
    main()
