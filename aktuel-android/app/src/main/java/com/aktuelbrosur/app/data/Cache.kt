package com.aktuelbrosur.app.data

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.time.LocalDate

/** Son çekilen aktüelleri telefonda saklar; uygulama açılınca hemen görünsün. */
class Cache(context: Context) {
    private val file = File(context.filesDir, "aktuel-cache.json")

    data class Snapshot(val fetchedAt: Long, val deals: List<Deal>, val counts: Map<String, Int> = emptyMap())

    fun load(): Snapshot? = runCatching {
        if (!file.exists()) return null
        val root = JSONObject(file.readText())
        val arr = root.getJSONArray("deals")
        val list = (0 until arr.length()).mapNotNull { i -> dealFromJson(arr.getJSONObject(i)) }
        val c = root.optJSONObject("counts")
        val counts = c?.keys()?.asSequence()?.associateWith { c.getInt(it) } ?: emptyMap()
        Snapshot(root.optLong("at"), list, counts)
    }.getOrNull()

    fun save(deals: List<Deal>, at: Long, counts: Map<String, Int> = emptyMap()) {
        val arr = JSONArray()
        for (d in deals) arr.put(dealToJson(d))
        val tmp = File(file.parentFile, file.name + ".tmp")
        tmp.writeText(JSONObject().put("at", at).put("deals", arr).put("counts", JSONObject(counts as Map<*, *>)).toString())
        tmp.renameTo(file)
    }
}

/** Ürünü JSON'a yazar (önbellek ve alışveriş listesi ortak kullanır). */
fun dealToJson(d: Deal): JSONObject = JSONObject().apply {
    put("m", d.market.name); put("t", d.title); put("b", d.brand); put("s", d.size)
    put("p", d.price); put("i", d.image); put("l", d.link); put("d", d.dateLabel)
    put("st", d.start?.toString() ?: ""); put("en", d.end?.toString() ?: "")
    put("po", d.posterOnly); put("op", d.oldPrice); put("dc", d.discount); put("c2", d.category.name); put("cg", d.catGuess); put("nt", d.note); put("src", d.source); put("is", d.imageSource)
}

fun dealFromJson(o: JSONObject): Deal? {
    val market = runCatching { Market.valueOf(o.getString("m")) }.getOrNull() ?: return null
    return Deal(
        market = market,
        title = o.optString("t"),
        brand = o.optString("b"),
        size = o.optString("s"),
        price = o.optString("p"),
        image = o.optString("i"),
        link = o.optString("l"),
        dateLabel = o.optString("d"),
        start = o.optString("st").takeIf { it.isNotEmpty() }?.let(LocalDate::parse),
        end = o.optString("en").takeIf { it.isNotEmpty() }?.let(LocalDate::parse),
        posterOnly = o.optBoolean("po"),
        oldPrice = o.optString("op"),
        discount = o.optString("dc"),
        category = runCatching { Category.valueOf(o.getString("c2")) }.getOrNull()
            ?: Categorizer.fromName(o.optString("t"), o.optString("b"), o.optString("s")),
        note = o.optString("nt"),
        source = o.optString("src"),
        imageSource = o.optString("is"),
        catGuess = o.optBoolean("cg", false)
    )
}
