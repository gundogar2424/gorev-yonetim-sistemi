package com.aktuelbrosur.app.ui

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ShoppingBag
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.SubcomposeAsyncImage
import com.aktuelbrosur.app.data.Deal
import com.aktuelbrosur.app.data.Market

/** Ayarlar: kartlarda "Kaynak: X" yazsın mı */
val LocalShowSource = androidx.compose.runtime.staticCompositionLocalOf { true }

/** Kartın kaynak etiketi: marketin kendi sitesi ya da havuzdaki kaynak (Aktuelim, TGRT Haber…). */
fun sourceText(d: Deal): String = "Kaynak: " + d.source.ifBlank { "${d.market.label} sitesi" } +
    if (d.imageSource.isNotBlank()) " · Resim: ${d.imageSource}" else ""

/** Başlangıç–bitiş: "3-9 Aralık", "28 Kasım - 4 Aralık"; tek gün: "8 Aralık Salı'dan itibaren"; yoksa "Şu an geçerli". */
fun dateRangeText(d: Deal): String {
    val s = d.start
    val e = d.end
    return when {
        s != null && e != null -> com.aktuelbrosur.app.data.TarimKrediSource.rangeLabel(s, e)
        s != null -> com.aktuelbrosur.app.data.DateLabels.pretty(s) + "'dan itibaren"
        else -> "Şu an geçerli"
    }
}

val Market.bg: Color get() = Color(color)
val Market.fg: Color get() = Color(onColor)

@Composable
fun MarketBadge(market: Market, modifier: Modifier = Modifier) {
    Text(
        market.label,
        color = market.fg,
        fontWeight = FontWeight.Bold,
        fontSize = 12.sp,
        modifier = modifier
            .clip(RoundedCornerShape(6.dp))
            .background(market.bg)
            .padding(horizontal = 8.dp, vertical = 3.dp)
    )
}

@Composable
fun DealImage(url: String, modifier: Modifier = Modifier, contentScale: ContentScale = ContentScale.Fit) {
    SubcomposeAsyncImage(
        model = url,
        contentDescription = null,
        contentScale = contentScale,
        modifier = modifier,
        loading = { ImagePlaceholder() },
        error = { ImagePlaceholder() }
    )
}

@Composable
private fun ImagePlaceholder() {
    Box(Modifier.fillMaxWidth().aspectRatio(1.2f).background(Color(0xFFF3F4F6)), contentAlignment = Alignment.Center) {
        Icon(Icons.Outlined.ShoppingBag, null, tint = Color(0xFFD1D5DB), modifier = Modifier.size(32.dp))
    }
}

/** Ürün kartı: resim, marka, ad, gramaj, fiyat. */
@Composable
fun DealCard(
    deal: Deal,
    modifier: Modifier = Modifier,
    showMarket: Boolean = false,
    footer: (@Composable () -> Unit)? = null,
    onClick: () -> Unit = {}
) {
    Card(
        modifier = modifier.clickable(onClick = onClick),
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        // Çerçeveli kart
        border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFFE5E7EB)),
        elevation = CardDefaults.cardElevation(defaultElevation = 1.dp)
    ) {
        Column {
            Box(Modifier.fillMaxWidth().aspectRatio(1.15f).background(Color.White).padding(6.dp)) {
                DealImage(deal.image, Modifier.fillMaxWidth())
                Column(Modifier.align(Alignment.TopStart), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    if (showMarket) MarketBadge(deal.market)
                    if (!deal.posterOnly) CategoryTag(deal.category)
                }
                if (deal.discount.isNotBlank()) {
                    Text(
                        deal.discount, color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 12.sp,
                        modifier = Modifier.align(Alignment.TopEnd).clip(RoundedCornerShape(6.dp))
                            .background(Color(0xFF16A34A)).padding(horizontal = 6.dp, vertical = 2.dp)
                    )
                }
            }
            Column(Modifier.padding(horizontal = 10.dp, vertical = 8.dp)) {
                if (deal.brand.isNotBlank()) {
                    Text(deal.brand, fontSize = 11.sp, color = Color(0xFF6B7280), maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                Text(
                    deal.title, fontSize = 13.sp, fontWeight = FontWeight.Medium, lineHeight = 16.sp,
                    maxLines = 2, overflow = TextOverflow.Ellipsis
                )
                if (deal.size.isNotBlank()) {
                    Text(deal.size, fontSize = 11.sp, color = Color(0xFF6B7280), maxLines = 1)
                }
                if (deal.oldPrice.isNotBlank()) {
                    Text(
                        deal.oldPrice, fontSize = 12.sp, color = Color(0xFF9CA3AF),
                        textDecoration = TextDecoration.LineThrough, modifier = Modifier.padding(top = 2.dp)
                    )
                }
                if (deal.note.isNotBlank()) {
                    Text(deal.note, fontSize = 10.sp, color = Color(0xFF6B7280), lineHeight = 12.sp, maxLines = 2)
                }
                if (deal.price.isNotBlank()) {
                    Text(
                        deal.price, fontSize = 17.sp, fontWeight = FontWeight.ExtraBold,
                        color = Color(0xFFDC2626), modifier = Modifier.padding(top = 2.dp)
                    )
                } else if (!deal.posterOnly) {
                    Text("Fiyat kaynakta yazmıyor", fontSize = 11.sp, color = Color(0xFF9CA3AF), modifier = Modifier.padding(top = 2.dp))
                }
                if (!deal.posterOnly) {
                    Text(dateRangeText(deal), fontSize = 11.sp, color = Color(0xFF166534), maxLines = 1, modifier = Modifier.padding(top = 2.dp))
                    if (LocalShowSource.current) {
                        Text(sourceText(deal), fontSize = 9.sp, color = Color(0xFF9CA3AF), maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
            if (footer != null) footer()
        }
    }
}

@Composable
fun SectionTitle(text: String, modifier: Modifier = Modifier) {
    Text(text, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, modifier = modifier)
}

@Composable
fun Pill(text: String, bg: Color, fg: Color) {
    Text(
        text, color = fg, fontSize = 12.sp, fontWeight = FontWeight.SemiBold,
        modifier = Modifier.clip(RoundedCornerShape(50)).background(bg).padding(horizontal = 10.dp, vertical = 3.dp)
    )
}

@Composable
fun RowSpaced(content: @Composable () -> Unit) {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) { content() }
}

/** Google Haritalar'da yol tarifi aç. */
fun openDirections(context: Context, lat: Double, lon: Double) {
    val uri = Uri.parse("https://www.google.com/maps/dir/?api=1&destination=$lat,$lon&travelmode=walking")
    runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, uri)) }
}

fun openInBrowser(context: Context, url: String) {
    runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
}

/** Her ekranın üstündeki kırmızı başlık (durum çubuğunun altına uzanır). */
@Composable
fun ScreenHeader(title: String, subtitle: String? = null) {
    Column(
        Modifier
            .fillMaxWidth()
            .background(Color(0xFFDC2626))
            .statusBarsPadding()
            .padding(horizontal = 16.dp, vertical = 14.dp)
    ) {
        Text(title, color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.ExtraBold)
        if (subtitle != null) Text(subtitle, color = Color(0xFFFECACA), fontSize = 13.sp)
    }
}
