package com.videoindir.app

import android.annotation.SuppressLint
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import org.json.JSONTokener
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * Herkese açık bir Instagram gönderisini tarayıcı gibi, giriş yapmadan açar ve sayfadaki
 * videonun adresini okur. yt-dlp'nin isteği bazı ağlarda "giriş yap" cevabı alıyor.
 */
class InstagramPage(private val context: Context) {
    private val ui = Handler(Looper.getMainLooper())

    val userAgent: String = WebSettings.getDefaultUserAgent(context)
        .replace("; wv", "").replace(Regex("Version/\\S+ "), "")

    /** Arka plan iş parçacığından çağrılır; video bulunamazsa null döner. */
    fun findVideo(code: String, cancelled: () -> Boolean): String? =
        load("https://www.instagram.com/reel/$code/embed/captioned/", userAgent, code, cancelled)
            ?: load("https://www.instagram.com/reel/$code/", DESKTOP, code, cancelled)

    @SuppressLint("SetJavaScriptEnabled")
    private fun load(url: String, agent: String, code: String, cancelled: () -> Boolean): String? {
        val done = CountDownLatch(1)
        var found: String? = null
        var web: WebView? = null
        val poll = object : Runnable {
            override fun run() {
                val view = web ?: return
                view.evaluateJavascript(script(code)) { json ->
                    val value = runCatching { JSONTokener(json).nextValue() as? String }.getOrNull()
                    if (value != null && value.startsWith("https://")) {
                        found = value
                        done.countDown()
                    } else if (web != null) {
                        ui.postDelayed(this, 700)
                    }
                }
            }
        }
        ui.post {
            runCatching {
                web = WebView(context).apply {
                    settings.javaScriptEnabled = true
                    settings.domStorageEnabled = true
                    settings.userAgentString = agent
                    webViewClient = object : WebViewClient() {
                        // Instagram uygulamasına yönlendirmeleri açma.
                        override fun shouldOverrideUrlLoading(
                            view: WebView, request: WebResourceRequest
                        ) = request.url.scheme != "https"
                    }
                    layout(0, 0, 1080, 1920)
                    loadUrl(url)
                }
                ui.postDelayed(poll, 1500)
            }.onFailure { done.countDown() } // telefonda WebView yoksa
        }
        try {
            var left = 25
            while (left-- > 0 && !cancelled() && !done.await(1, TimeUnit.SECONDS)) Unit
        } finally {
            ui.post {
                ui.removeCallbacks(poll)
                web?.destroy()
                web = null
            }
        }
        return found
    }

    /** Gömme sayfasında video etiketi, tam sayfada ise gönderinin kendi JSON kaydı okunur. */
    private fun script(code: String) = """
        (function () {
          if (location.pathname.indexOf('/embed') > 0) {
            var v = document.querySelector('video');
            var s = v ? (v.currentSrc || v.src) : '';
            return s.indexOf('https://') === 0 ? s : '';
          }
          var found = '';
          function walk(o) {
            if (found || !o || typeof o !== 'object') return;
            if (o.code === '$code' && o.video_versions && o.video_versions[0]) {
              found = o.video_versions[0].url; return;
            }
            for (var k in o) walk(o[k]);
          }
          document.querySelectorAll('script[type="application/json"]').forEach(function (e) {
            if (!found && e.textContent.indexOf('video_versions') > 0) {
              try { walk(JSON.parse(e.textContent)); } catch (x) {}
            }
          });
          return found;
        })()
    """

    companion object {
        private const val DESKTOP = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 " +
            "(KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36"

        private val LINK =
            Regex("instagram\\.com/(?:[^/?#]+/)?(p|reel|reels|tv)/([A-Za-z0-9_-]+)")

        fun codeOf(link: String): String? = LINK.find(link)?.groupValues?.get(2)

        /** "p" gönderilerinde birden çok video olabilir; onları önce yt-dlp dener. */
        fun isSingleVideo(link: String) = LINK.find(link)?.groupValues?.get(1).let {
            it != null && it != "p"
        }
    }
}
