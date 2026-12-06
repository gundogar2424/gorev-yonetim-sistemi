package com.aktuelbrosur.app.data

import android.annotation.SuppressLint
import android.content.Context
import android.location.Location
import android.location.LocationManager
import android.os.CancellationSignal
import androidx.core.content.ContextCompat
import androidx.core.location.LocationManagerCompat
import androidx.core.util.Consumer
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONArray
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import kotlin.coroutines.resume
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Konumu alır ve OpenStreetMap (Nominatim) üzerinden çevredeki BİM, A101, ŞOK,
 * Migros ve CarrefourSA mağazalarını bulur. Ücretsizdir, anahtar gerektirmez.
 */
object StoreFinder {

    @SuppressLint("MissingPermission")
    suspend fun currentLocation(context: Context): Location? = withContext(Dispatchers.Main) {
        val lm = context.getSystemService(LocationManager::class.java) ?: return@withContext null
        val enabled = listOf(LocationManager.NETWORK_PROVIDER, LocationManager.GPS_PROVIDER)
            .filter { runCatching { lm.isProviderEnabled(it) }.getOrDefault(false) }
        val last = (enabled + LocationManager.PASSIVE_PROVIDER)
            .mapNotNull { runCatching { lm.getLastKnownLocation(it) }.getOrNull() }
            .maxByOrNull { it.time }
        if (last != null && System.currentTimeMillis() - last.time < 10 * 60_000) return@withContext last

        for (provider in enabled) {
            val fresh = withTimeoutOrNull(20_000) {
                suspendCancellableCoroutine<Location?> { cont ->
                    val signal = CancellationSignal()
                    cont.invokeOnCancellation { signal.cancel() }
                    LocationManagerCompat.getCurrentLocation(
                        lm, provider, signal, ContextCompat.getMainExecutor(context),
                        Consumer<Location?> { loc -> if (cont.isActive) cont.resume(loc) }
                    )
                }
            }
            if (fresh != null) return@withContext fresh
        }
        last
    }

    /** Her market için çevredeki mağazalar (yakından uzağa). */
    suspend fun nearby(lat: Double, lon: Double): List<Store> = withContext(Dispatchers.IO) {
        val out = mutableListOf<Store>()
        for ((i, market) in Market.entries.withIndex()) {
            // Nominatim kullanım kuralı: saniyede en fazla 1 istek
            if (i > 0) delay(1100)
            var found = runCatching { search(market, lat, lon, 0.03) }.getOrDefault(emptyList())
            if (found.isEmpty()) {
                delay(1100)
                found = runCatching { search(market, lat, lon, 0.12) }.getOrDefault(emptyList())
            }
            out += found
        }
        out.sortedBy { it.distance }
    }

    private fun search(market: Market, lat: Double, lon: Double, d: Double): List<Store> {
        val q = URLEncoder.encode(market.osmQuery, "UTF-8")
        val box = "${lon - d},${lat + d},${lon + d},${lat - d}"
        val url = URL(
            "https://nominatim.openstreetmap.org/search?q=$q&format=jsonv2&limit=40" +
                "&bounded=1&viewbox=$box&accept-language=tr"
        )
        val conn = (url.openConnection() as HttpURLConnection).apply {
            connectTimeout = 20_000
            readTimeout = 20_000
            setRequestProperty("User-Agent", "AktuelBrosurApp/1.0 (Android)")
        }
        val text = conn.inputStream.bufferedReader().use { it.readText() }
        val arr = JSONArray(text)
        val seen = HashSet<String>()
        return (0 until arr.length()).mapNotNull { i ->
            val o = arr.getJSONObject(i)
            if (o.optString("category") != "shop") return@mapNotNull null
            val name = o.optString("name").ifEmpty { market.label }
            // Adın marketle gerçekten eşleştiğinden emin ol ("Şokella Pastanesi" vb. eleme)
            val n = name.lowercase(java.util.Locale("tr", "TR"))
            val key = market.osmQuery.lowercase(java.util.Locale("tr", "TR"))
            if (!n.startsWith(key) && !n.contains(" $key")) return@mapNotNull null
            val sLat = o.optString("lat").toDoubleOrNull() ?: return@mapNotNull null
            val sLon = o.optString("lon").toDoubleOrNull() ?: return@mapNotNull null
            if (!seen.add("%.4f,%.4f".format(sLat, sLon))) return@mapNotNull null
            val parts = o.optString("display_name").split(",").map { it.trim() }
            val address = parts.drop(1).take(3).joinToString(", ")
            Store(market, name, address, sLat, sLon, distance(lat, lon, sLat, sLon))
        }
    }

    fun distance(lat1: Double, lon1: Double, lat2: Double, lon2: Double): Double {
        val r = 6_371_000.0
        val dLat = Math.toRadians(lat2 - lat1)
        val dLon = Math.toRadians(lon2 - lon1)
        val a = sin(dLat / 2) * sin(dLat / 2) +
            cos(Math.toRadians(lat1)) * cos(Math.toRadians(lat2)) * sin(dLon / 2) * sin(dLon / 2)
        return 2 * r * atan2(sqrt(a), sqrt(1 - a))
    }

    fun formatDistance(m: Double): String =
        if (m < 1000) "${(m / 10).toInt() * 10} m" else String.format(java.util.Locale("tr", "TR"), "%.1f km", m / 1000)
}
