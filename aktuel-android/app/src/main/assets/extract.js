// Sayfada GÖRÜNEN ürün kartlarını okur (genel kural: fiyatın etrafındaki
// resim + en uzun metin = ürün). Belirli bir sitenin yapısına bağlı değildir.
// Sonuç: JSON metni {label, items:[{title, price, oldPrice, discount, image, link}]}
(function () {
  var MONTHS = 'Ocak|Şubat|Mart|Nisan|Mayıs|Haziran|Temmuz|Ağustos|Eylül|Ekim|Kasım|Aralık';
  var DAYS = 'Pazartesi|Salı|Çarşamba|Perşembe|Cuma|Cumartesi|Pazar';
  // Boşluksuz metinde fiyat: "₺1.299,00" | "1.299,00₺" | "429,90TL"
  var PRICE = /₺\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?(?:₺|TL)/g;

  // Öğenin yazıları satır satır (gizli "daha fazla" içerikleri dahil)
  function txt(el) {
    var out = [], w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null), n;
    while ((n = w.nextNode())) {
      var p = n.parentNode && n.parentNode.nodeName;
      if (p === 'SCRIPT' || p === 'STYLE' || p === 'NOSCRIPT') continue;
      var t = n.nodeValue.replace(/\s+/g, ' ').trim();
      if (t) out.push(t);
    }
    return out.join('\n');
  }

  function norm(t) { return (t || '').replace(/\s+/g, ''); }

  function prices(text) {
    var s = norm(text), out = [], m;
    PRICE.lastIndex = 0;
    while ((m = PRICE.exec(s)) !== null) {
      var after = s.charAt(m.index + m[0].length), before = s.charAt(m.index - 1);
      // Birim fiyatları ("(₺45,00/kg)") atla
      if (after === '/' || before === '(') continue;
      var v = parseFloat(m[0].replace(/[^\d,\.]/g, '').replace(/\./g, '').replace(',', '.'));
      if (v > 0 && v < 1000000) out.push(v);
    }
    return out;
  }

  function fmt(v) {
    var parts = v.toFixed(2).split('.');
    return parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + parts[1] + ' ₺';
  }

  var BAD_IMG = /\.svg(\?|$)|logo|icon|taksit|badge|rozet|sticker/i;
  var junk = /sepete|ekle|incele|detay|favori|stok|kargo|teslim|kapıda|ücretsiz|satın al|hemen al|paylaş|karşılaştır|tükendi|taksit|^yeni$|^indirim|^%|^\d/i;

  // Tembel yüklenen resimlerde gerçek adres data-src vb. özelliklerde durur
  function imgSrc(im) {
    var c = [im.getAttribute('data-src'), im.getAttribute('xsrc'), im.getAttribute('data-original'), im.getAttribute('data-lazy-src'),
             im.currentSrc, im.src, (im.getAttribute('srcset') || im.getAttribute('data-srcset') || '').split(' ')[0]];
    for (var i = 0; i < c.length; i++) {
      var v = c[i];
      if (v && v.indexOf('data:') !== 0 && v.length > 8) {
        try { return new URL(v, location.href).href; } catch (e) { return v; }
      }
    }
    return '';
  }
  function goodImgs(c) {
    var out = [], imgs = c.getElementsByTagName('img');
    for (var k = 0; k < imgs.length; k++) {
      var src = imgSrc(imgs[k]);
      if (src && src.indexOf('data:') !== 0 && !BAD_IMG.test(src)) out.push(imgs[k]);
    }
    return out;
  }
  function titleLines(text) {
    return (text || '').split('\n').map(function (s) { return s.trim(); }).filter(function (l) {
      return l.length >= 4 && l.charAt(0) !== '•' && !junk.test(l) && prices(l).length === 0 &&
        /[A-Za-zÇĞİÖŞÜçğıöşü]{3}/.test(l);
    });
  }
  function score(l) { return l.replace(/[^A-Za-zÇĞİÖŞÜçğıöşü]/g, '').length - 2 * l.replace(/\D/g, '').length; }

  // 1) Fiyat yazan küçük öğeleri bul
  var all = document.body.getElementsByTagName('*'), leaves = [];
  for (var i = 0; i < all.length; i++) {
    var el = all[i];
    if (el.children.length > 4) continue;
    var t = norm(txt(el));
    if (t.length > 0 && t.length < 30 && /\d/.test(t) && (t.indexOf('₺') >= 0 || t.indexOf('TL') >= 0) && prices(t).length) {
      leaves.push(el);
    }
  }

  // 2) Her fiyattan yukarı çıkıp resim içeren en küçük kutuyu (ürün kartı) bul
  var cards = [];
  leaves.forEach(function (el) {
    var c = el;
    for (var d = 0; d < 10; d++) {
      c = c.parentElement;
      if (!c || c === document.body) return;
      var len = txt(c).length;
      if (len > 700) return;
      if (goodImgs(c).length > 0 && titleLines(txt(c)).length > 0) {
        if (cards.indexOf(c) < 0) cards.push(c);
        return;
      }
    }
  });
  // Başka kartı içine alan dış kutuları at
  cards = cards.filter(function (c) {
    return !cards.some(function (o) { return o !== c && c.contains(o); });
  });

  // 3) Kartlardan ürün bilgisi çıkar
  var items = [], seen = {};
  cards.forEach(function (c) {
    var title = titleLines(txt(c)).sort(function (a, b) { return score(b) - score(a); })[0] || '';
    if (!title) return;

    var ps = prices(txt(c)).filter(function (v, idx, arr) { return arr.indexOf(v) === idx; });
    if (!ps.length) return;
    var now = Math.min.apply(null, ps), old = Math.max.apply(null, ps);
    var hasOld = ps.length >= 2 && old / now < 4;

    var disc = '';
    var dm = norm(txt(c)).match(/%(\d{1,2})|(\d{1,2})%/);
    if (dm) disc = '%' + (dm[1] || dm[2]);

    var best = null, bestArea = -1, imgs = goodImgs(c);
    for (var k = 0; k < imgs.length; k++) {
      var im = imgs[k], src = imgSrc(im);
      var area = (im.naturalWidth || im.width || 1) * (im.naturalHeight || im.height || 1);
      if (area > bestArea) { bestArea = area; best = src; }
    }

    var a = c.querySelector('a[href]') || (c.closest && c.closest('a[href]'));
    var link = a ? a.href : '';

    var key = title + '|' + now;
    if (seen[key]) return;
    seen[key] = 1;
    items.push({
      title: title.slice(0, 160),
      price: fmt(now),
      oldPrice: hasOld ? fmt(old) : '',
      discount: disc,
      image: best || '',
      link: link
    });
  });

  // 4) Sayfadaki aktüel tarihi ("11 Aralık Perşembe", "11-17 Aralık").
  // Önce başlıklara ve seçili sekmeye bakılır (menüdeki diğer tarihler yanıltmasın).
  var reDay = new RegExp('\\d{1,2}\\s*(?:(?:' + MONTHS + ')\\s*)?(?:-\\s*\\d{1,2}\\s*)?(?:' + MONTHS + ')\\s*(?:' + DAYS + ')?', 'i');
  var places = [document.title];
  ['h1', 'h2', '[class*=active]', '[aria-selected=true]', '[class*=selected]', '[class*=current]', 'h3'].forEach(function (sel) {
    var els = document.querySelectorAll(sel);
    for (var q = 0; q < els.length && q < 20; q++) places.push(els[q].innerText || '');
  });
  places.push((document.body.innerText || '').slice(0, 6000));
  var label = '';
  for (var pi = 0; pi < places.length && !label; pi++) {
    var txt = places[pi] || '';
    var many = txt.match(new RegExp('\\d{1,2}\\s*(?:' + MONTHS + ')', 'gi')) || [];
    // Birden çok tarih içeren yer (ör. tarih menüsü) belirsizdir; son çare hariç atla
    if (many.length > 2 && pi < places.length - 1) continue;
    var mm = txt.match(reDay);
    if (mm) label = mm[0].replace(/\s+/g, ' ').trim();
  }

  return JSON.stringify({ label: label, items: items.slice(0, 400) });
})();
