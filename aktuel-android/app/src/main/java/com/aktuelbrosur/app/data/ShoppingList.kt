package com.aktuelbrosur.app.data

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/** Kullanıcının seçtiği (alınacak) ürün. */
data class ListItem(
    val deal: Deal,
    val bought: Boolean = false,
    val addedAt: Long = System.currentTimeMillis(),
    /** Akıllı sepette "Bunu bu marketten al" kilidi */
    val locked: Boolean = false
) {
    val key: String get() = deal.key
}

/** "Listem": kataloglardan seçilen ürünler. Telefonda saklanır. */
class ShoppingList(context: Context) {
    private val prefs = context.getSharedPreferences("listem", Context.MODE_PRIVATE)

    fun load(): List<ListItem> = runCatching {
        val arr = JSONArray(prefs.getString("items", "[]"))
        (0 until arr.length()).mapNotNull { i ->
            val o = arr.getJSONObject(i)
            val d = dealFromJson(o.getJSONObject("d")) ?: return@mapNotNull null
            ListItem(d, o.optBoolean("b"), o.optLong("at"), o.optBoolean("lk"))
        }
    }.getOrDefault(emptyList())

    fun save(items: List<ListItem>) {
        val arr = JSONArray()
        items.forEach { arr.put(JSONObject().put("d", dealToJson(it.deal)).put("b", it.bought).put("at", it.addedAt).put("lk", it.locked)) }
        prefs.edit().putString("items", arr.toString()).apply()
    }

    /** Hatırlatma tercihleri */
    var remindEvening: Boolean
        get() = prefs.getBoolean("evening", true)
        set(v) { prefs.edit().putBoolean("evening", v).apply() }
    var remindMorning: Boolean
        get() = prefs.getBoolean("morning", true)
        set(v) { prefs.edit().putBoolean("morning", v).apply() }
}
