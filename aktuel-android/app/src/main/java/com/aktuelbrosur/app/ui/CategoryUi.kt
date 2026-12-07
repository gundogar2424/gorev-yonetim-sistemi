package com.aktuelbrosur.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.aktuelbrosur.app.data.Category
import com.aktuelbrosur.app.data.Deal

/** Kategori etiketinin renkleri (zemin, yazı). */
fun categoryColors(c: Category): Pair<Color, Color> = when (c) {
    Category.GIDA -> Color(0xFFFEF3C7) to Color(0xFF92400E)
    Category.ICECEK -> Color(0xFFE0F2FE) to Color(0xFF075985)
    Category.TEMIZLIK -> Color(0xFFDBEAFE) to Color(0xFF1E40AF)
    Category.BAKIM -> Color(0xFFFCE7F3) to Color(0xFF9D174D)
    Category.EV -> Color(0xFFEDE9FE) to Color(0xFF5B21B6)
    Category.ELEKTRONIK -> Color(0xFFE5E7EB) to Color(0xFF1F2937)
    Category.GIYIM -> Color(0xFFFFE4E6) to Color(0xFF9F1239)
    Category.OYUNCAK -> Color(0xFFFFEDD5) to Color(0xFF9A3412)
    Category.SPOR -> Color(0xFFDCFCE7) to Color(0xFF166534)
    Category.BEBEK -> Color(0xFFCCFBF1) to Color(0xFF115E59)
}

/** Ürün kartlarındaki küçük kategori etiketi ("Temizlik", "Gıda"…). */
@Composable
fun CategoryTag(c: Category, modifier: Modifier = Modifier) {
    val (bg, fg) = categoryColors(c)
    Text(
        c.short, color = fg, fontSize = 10.sp, fontWeight = FontWeight.Bold, maxLines = 1,
        modifier = modifier.clip(RoundedCornerShape(6.dp)).background(bg).padding(horizontal = 6.dp, vertical = 2.dp)
    )
}

/** Ürün listesinin kategori sayıları: her ürün tam bir kategoride sayılır, toplam = ürün sayısı. */
fun categoryCounts(deals: List<Deal>): List<Pair<Category, Int>> =
    deals.filter { !it.posterOnly }.groupingBy { it.category }.eachCount()
        .toList().sortedWith(compareByDescending<Pair<Category, Int>> { it.second }.thenBy { it.first.ordinal })

/**
 * "Tümü (91) · Gıda (23) · Temizlik (14) …" çipleri. Yalnızca ürünü olan kategoriler görünür.
 * Seçili kategori o listede yoksa (veri değişti) "Tümü" seçili sayılır.
 */
@Composable
fun CategoryChips(
    deals: List<Deal>,
    selected: Category?,
    onSelect: (Category?) -> Unit,
    modifier: Modifier = Modifier,
    contentPadding: PaddingValues = PaddingValues(horizontal = 16.dp)
) {
    val counts = categoryCounts(deals)
    val total = counts.sumOf { it.second }
    val sel = selected?.takeIf { s -> counts.any { it.first == s } }
    LazyRow(modifier, contentPadding = contentPadding, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        item {
            FilterChip(
                selected = sel == null, onClick = { onSelect(null) },
                label = { Text("Tümü ($total)", fontSize = 12.sp) },
                colors = FilterChipDefaults.filterChipColors(containerColor = Color.White)
            )
        }
        items(counts, key = { it.first.name }) { (c, n) ->
            val (bg, fg) = categoryColors(c)
            FilterChip(
                selected = sel == c, onClick = { onSelect(if (sel == c) null else c) },
                label = { Text("${c.short} ($n)", fontSize = 12.sp) },
                colors = FilterChipDefaults.filterChipColors(
                    containerColor = Color.White, selectedContainerColor = bg, selectedLabelColor = fg
                )
            )
        }
    }
}

/** Seçili kategoriye göre süz (seçim yoksa ya da listede o kategori yoksa hepsi). */
fun List<Deal>.inCategory(c: Category?): List<Deal> {
    if (c == null || none { it.category == c && !it.posterOnly }) return this
    return filter { it.category == c && !it.posterOnly }
}
