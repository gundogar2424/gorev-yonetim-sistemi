package com.aktuelbrosur.app.data

import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.util.Locale

/**
 * "08 Aralık Salı", "05-11 Aralık", "30 Kasım - 06 Aralık" gibi Türkçe tarih
 * başlıklarını başlangıç/bitiş tarihine çevirir. Yıl yazılmadığı için bugüne
 * en yakın yıl seçilir (Aralık'ta "02 Ocak" gelecek yılın 2 Ocak'ıdır).
 */
object DateLabels {
    private val months = listOf(
        "ocak", "şubat", "mart", "nisan", "mayıs", "haziran",
        "temmuz", "ağustos", "eylül", "ekim", "kasım", "aralık"
    )
    private val tr = Locale("tr", "TR")

    fun parse(label: String, today: LocalDate = LocalDate.now()): Pair<LocalDate?, LocalDate?> {
        // Sırayla sayıları ve ay adlarını topla
        val tokens = Regex("\\d{1,2}|[A-Za-zÇĞİÖŞÜçğıöşü]+").findAll(label).map { it.value }.toList()
        val numbers = mutableListOf<Pair<Int, Int?>>() // gün, ay (sonradan doldurulur)
        for (t in tokens) {
            val n = t.toIntOrNull()
            if (n != null) {
                numbers += n to null
            } else {
                val m = months.indexOf(t.lowercase(tr))
                if (m >= 0) {
                    // Ayı henüz ayı olmayan önceki tüm günlere uygula
                    for (i in numbers.indices) if (numbers[i].second == null) numbers[i] = numbers[i].first to (m + 1)
                }
            }
        }
        val dated = numbers.filter { it.second != null && it.first in 1..31 }
        if (dated.isEmpty()) return null to null
        val start = toDate(dated.first().first, dated.first().second!!, today)
        val end = if (dated.size > 1) toDate(dated.last().first, dated.last().second!!, today) else null
        val fixedEnd = if (start != null && end != null && end.isBefore(start)) end.plusYears(1) else end
        return start to fixedEnd
    }

    private fun toDate(day: Int, month: Int, today: LocalDate): LocalDate? {
        val candidates = listOf(today.year - 1, today.year, today.year + 1).mapNotNull { y ->
            runCatching { LocalDate.of(y, month, day) }.getOrNull()
        }
        return candidates.minByOrNull { kotlin.math.abs(ChronoUnit.DAYS.between(today, it)) }
    }

    private val dayNames = listOf("Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar")
    private val monthNames = listOf(
        "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
        "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"
    )

    /** "8 Aralık Salı" */
    fun pretty(d: LocalDate): String = "${d.dayOfMonth} ${monthNames[d.monthValue - 1]} ${dayNames[d.dayOfWeek.value - 1]}"

    fun dayName(d: LocalDate): String = dayNames[d.dayOfWeek.value - 1]

    /** "Bugün", "Yarın", "3 gün sonra", "Dün başladı", "5 gün önce başladı" */
    fun relative(start: LocalDate, today: LocalDate = LocalDate.now()): String {
        val diff = ChronoUnit.DAYS.between(today, start)
        return when {
            diff == 0L -> "Bugün başlıyor"
            diff == 1L -> "Yarın"
            diff > 1 -> "$diff gün sonra"
            diff == -1L -> "Dün başladı"
            else -> "${-diff} gün önce başladı"
        }
    }
}
