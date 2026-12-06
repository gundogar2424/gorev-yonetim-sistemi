package com.aktuelbrosur.app.data

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.time.LocalDate

/** Son çekilen aktüelleri telefonda saklar; uygulama açılınca hemen görünsün. */
class Cache(context: Context) {
    private val file = File(context.filesDir, "aktuel-cache.json")

    data class Snapshot(val fetchedAt: Long, val deals: List<Deal>)

    fun load(): Snapshot? = runCatching {
        if (!file.exists()) return null
        val root = JSONObject(file.readText())
        val arr = root.getJSONArray("deals")
        val list = (0 until arr.length()).mapNotNull { i ->
            val o = arr.getJSONObject(i)
            val market = runCatching { Market.valueOf(o.getString("m")) }.getOrNull() ?: return@mapNotNull null
            Deal(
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
                discount = o.optString("dc")
            )
        }
        Snapshot(root.optLong("at"), list)
    }.getOrNull()

    fun save(deals: List<Deal>, at: Long) {
        val arr = JSONArray()
        for (d in deals) {
            arr.put(JSONObject().apply {
                put("m", d.market.name); put("t", d.title); put("b", d.brand); put("s", d.size)
                put("p", d.price); put("i", d.image); put("l", d.link); put("d", d.dateLabel)
                put("st", d.start?.toString() ?: ""); put("en", d.end?.toString() ?: "")
                put("po", d.posterOnly); put("op", d.oldPrice); put("dc", d.discount)
            })
        }
        val tmp = File(file.parentFile, file.name + ".tmp")
        tmp.writeText(JSONObject().put("at", at).put("deals", arr).toString())
        tmp.renameTo(file)
    }
}
