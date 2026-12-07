package com.aktuelbrosur.app

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.ContextCompat
import androidx.activity.ComponentActivity
import androidx.activity.viewModels
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Checklist
import androidx.compose.material.icons.outlined.NearMe
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.sp
import com.aktuelbrosur.app.ui.AppViewModel
import com.aktuelbrosur.app.ui.GroupScreen
import com.aktuelbrosur.app.ui.ListScreen
import com.aktuelbrosur.app.ui.NearbyScreen
import com.aktuelbrosur.app.ui.SearchScreen
import com.aktuelbrosur.app.ui.WebScreen
import com.aktuelbrosur.app.ui.WeekScreen

/** Ekranlar arası geçiş (sekmelerin üstüne açılan sayfalar). */
sealed interface Route {
    data class Group(val key: String, val category: com.aktuelbrosur.app.data.Category? = null) : Route
    data class Web(val title: String, val url: String) : Route
    data class Product(val deal: com.aktuelbrosur.app.data.Deal) : Route
}

/** Alt sekmeden açılan sayfaları açmak için ortak işlevler. */
class Nav(val open: (Route) -> Unit) {
    fun web(title: String, url: String) = open(Route.Web(title, url))
    fun group(key: String, category: com.aktuelbrosur.app.data.Category? = null) = open(Route.Group(key, category))
    /** Ürüne dokununca: Fiyat Karşılaştır */
    fun product(deal: com.aktuelbrosur.app.data.Deal) = open(Route.Product(deal))
}

private val Colors = lightColorScheme(
    primary = Color(0xFFDC2626),
    onPrimary = Color.White,
    primaryContainer = Color(0xFFFEE2E2),
    onPrimaryContainer = Color(0xFF7F1D1D),
    secondary = Color(0xFF1F2937),
    background = Color(0xFFFFF7ED),
    surface = Color(0xFFFFF7ED),
    surfaceVariant = Color(0xFFFFEDD5),
    surfaceContainer = Color.White
)

class MainActivity : ComponentActivity() {
    private val vm: AppViewModel by viewModels()

    override fun onResume() {
        super.onResume()
        // 3 saatten eski katalog, uygulamaya dönülünce kendiliğinden TAMAMEN yeniden çekilir
        vm.refreshIfStale()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        // Kırmızı başlık durum çubuğunun altına uzansın, simgeler beyaz olsun
        enableEdgeToEdge(statusBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT))
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme(colorScheme = Colors) { App(vm) }
        }
    }
}

private data class Tab(val title: String, val icon: ImageVector)

private val tabs = listOf(
    Tab("Bu Hafta", Icons.Outlined.CalendarMonth),
    Tab("Listem", Icons.Outlined.Checklist),
    Tab("Ara", Icons.Outlined.Search),
    Tab("Yakınımda", Icons.Outlined.NearMe)
)

@Composable
private fun App(vm: AppViewModel) {
    val state by vm.state.collectAsState()
    var tab by rememberSaveable { mutableIntStateOf(0) }
    val stack = remember { mutableStateListOf<Route>() }
    val nav = remember { Nav { stack.add(it) } }

    // Listeye ilk ürün eklenince bildirim izni iste (hatırlatmalar için, Android 13+)
    val ctx = LocalContext.current
    val notifPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { }
    var askedNotif by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(state.list.isNotEmpty()) {
        if (state.list.isNotEmpty() && !askedNotif && Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            askedNotif = true
            notifPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    BackHandler(enabled = stack.isNotEmpty()) { stack.removeAt(stack.lastIndex) }

    when (val top = stack.lastOrNull()) {
        is Route.Group -> {
            GroupScreen(state, vm, top.key, nav, top.category, onBack = { stack.removeAt(stack.lastIndex) })
            return
        }
        is Route.Web -> {
            WebScreen(top.title, top.url, vm, nav, onBack = { stack.removeAt(stack.lastIndex) })
            return
        }
        is Route.Product -> {
            com.aktuelbrosur.app.ui.CompareScreen(state, vm, top.deal, nav, onBack = { stack.removeAt(stack.lastIndex) })
            return
        }
        null -> Unit
    }

    Scaffold(
        // Üst boşluğu her ekranın kırmızı başlığı kendisi bırakır
        contentWindowInsets = WindowInsets(0),
        bottomBar = {
            NavigationBar(containerColor = Color.White) {
                tabs.forEachIndexed { i, t ->
                    NavigationBarItem(
                        selected = tab == i,
                        onClick = { tab = i },
                        icon = { Icon(t.icon, null) },
                        label = { Text(t.title, maxLines = 1, fontSize = 11.sp) },
                        colors = NavigationBarItemDefaults.colors(indicatorColor = Color(0xFFFEE2E2))
                    )
                }
            }
        }
    ) { pad ->
        Box(Modifier.padding(pad)) {
            when (tab) {
                0 -> WeekScreen(state, vm, nav)
                1 -> ListScreen(state, vm, nav)
                2 -> SearchScreen(state, vm, nav)
                else -> NearbyScreen(state, vm)
            }
        }
    }
}
