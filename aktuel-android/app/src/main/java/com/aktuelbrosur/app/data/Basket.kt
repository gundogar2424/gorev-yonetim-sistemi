package com.aktuelbrosur.app.data

import java.time.LocalDate

/** Sepetteki bir ürünün bir marketteki seçeneği (aynısı). */
data class Option(val deal: Deal, val price: Double)

/** Akıllı sepetin bir satırı. */
data class BasketRow(
    val item: ListItem,
    /** Eklenen ürünün fiyatı (yoksa null: toplama girmez) */
    val addedPrice: Double?,
    /** Market başına en ucuz aynısı (eklenen dahil) */
    val perMarket: Map<Market, Option>,
    /** Sepette seçilen: kilitliyse eklenen, değilse en ucuz aynısı */
    val chosen: Option?,
    /** Daha ucuz benzeri ürün önerisi (yerine geçmez, yalnızca öneri) */
    val similarTip: Option?
) {
    val cheapest: Option? get() = perMarket.values.minByOrNull { it.price }
    /** Eklenen fiyat ile en ucuz arasındaki fark */
    val diff: Double get() = (addedPrice ?: 0.0) - (cheapest?.price ?: addedPrice ?: 0.0)
    val addedIsCheapest: Boolean get() = addedPrice != null && cheapest != null && addedPrice <= cheapest!!.price + 0.001
    /** Adet */
    val qty: Int get() = item.qty.coerceAtLeast(1)
}

data class MarketTotal(val market: Market, val total: Double, val covered: Int, val of: Int) {
    val complete: Boolean get() = covered == of
}

/**
 * Akıllı sepet: listedeki (alınmamış) ürünleri her markette AYNISI ile karşılaştırır.
 * - Tek marketten al: bütün ürünlerin bulunduğu en ucuz tek market (hiçbiri hepsini tutmuyorsa en çok ürünü bulunan).
 * - Karışık en ucuz: her ürün en ucuz marketinden (kilitliler eklendiği marketten).
 * Yalnızca aynı anda geçerli kampanyalar karşılaştırılır; benzeri ürün asla yerine geçmez.
 */
data class Basket(val rows: List<BasketRow>, val single: MarketTotal?, val mixedTotal: Double, val mixedMarkets: Int, val unpriced: Int) {
    /** Toplam adet (alınmamış) */
    val pieces: Int get() = rows.sumOf { it.qty }
    /** Tek market bütün ürünleri tutuyorsa karışık sepetin kazancı */
    val saving: Double? get() = single?.takeIf { it.complete }?.let { it.total - mixedTotal }

    companion object {
        fun build(list: List<ListItem>, comparer: Comparer, today: LocalDate): Basket {
            val rows = list.filter { !it.bought }.map { item ->
                val d = item.deal
                val added = d.priceValue
                val per = HashMap<Market, Option>()
                if (added != null) per[d.market] = Option(d, added)
                val res = comparer.compare(d, today)
                for (s in res.same) {
                    val p = s.price ?: continue
                    val cur = per[s.deal.market]
                    if (cur == null || p < cur.price) per[s.deal.market] = Option(s.deal, p)
                }
                val chosen = if (item.locked) added?.let { Option(d, it) } else per.values.minByOrNull { it.price }
                // Benzeri öneri: birim fiyatı eklenenden en az %5 ucuz olan ilk benzeri
                val me = comparer.item(d)
                val tip = res.similar.firstOrNull { o ->
                    val p = o.price ?: return@firstOrNull false
                    val mu = me.unitPrice
                    val ou = o.unitPrice
                    if (mu != null && ou != null) ou < mu * 0.95 && p < (chosen?.price ?: Double.MAX_VALUE) * 1.5
                    else p < (chosen?.price ?: 0.0) * 0.95
                }?.let { Option(it.deal, it.price!!) }
                BasketRow(item, added, per, chosen, tip)
            }
            val priced = rows.filter { it.chosen != null }
            val markets = priced.flatMap { it.perMarket.keys }.toSet()
            val totals = markets.map { m ->
                val inM = priced.mapNotNull { r ->
                    // Başka markete kilitli ürün bu markette alınamaz
                    if (r.item.locked && r.item.deal.market != m) null else r.perMarket[m]?.let { r to it }
                }
                MarketTotal(m, inM.sumOf { it.second.price * it.first.qty }, inM.size, priced.size)
            }
            val single = totals.sortedWith(compareByDescending<MarketTotal> { it.covered }.thenBy { it.total }).firstOrNull()
            val mixed = priced.sumOf { it.chosen!!.price * it.qty }
            val mixedMarkets = priced.map { it.chosen!!.deal.market }.toSet().size
            return Basket(rows, single, mixed, mixedMarkets, rows.size - priced.size)
        }
    }
}
