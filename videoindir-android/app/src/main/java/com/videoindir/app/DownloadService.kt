package com.videoindir.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.MediaStore
import android.util.Log
import android.webkit.MimeTypeMap
import com.yausername.ffmpeg.FFmpeg
import com.yausername.youtubedl_android.YoutubeDL
import com.yausername.youtubedl_android.YoutubeDLRequest
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.zip.ZipFile

/** Bağlantıları sırayla indirir; ekran kapansa da bildirimle çalışmayı sürdürür. */
class DownloadService : Service() {

    data class State(val busy: Boolean, val percent: Int, val text: String)

    private val worker = Executors.newSingleThreadExecutor()
    private val ui = Handler(Looper.getMainLooper())
    private val notifications by lazy { getSystemService(NotificationManager::class.java) }
    private var waiting = 0 // yalnızca ana iş parçacığında değişir

    @Volatile private var cancelled = false

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        notifications.createNotificationChannel(
            NotificationChannel(CHANNEL, "İndirmeler", NotificationManager.IMPORTANCE_LOW)
        )
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == CANCEL) {
            cancelled = true
            Thread { YoutubeDL.destroyProcessById(PROCESS) }.start()
            if (waiting == 0) stopSelf()
            return START_NOT_STICKY
        }
        startForeground(
            ONGOING, progressNotification("Hazırlanıyor", -1),
            ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
        )
        val link = intent?.getStringExtra(LINK)
        if (link == null) {
            if (waiting == 0) stopSelf()
            return START_NOT_STICKY
        }
        // Boştayken gelen yeni istek, önceki iptalin etkisini siler.
        if (waiting++ == 0) cancelled = false
        report(State(true, -1, "Hazırlanıyor"))
        worker.execute {
            val result = runCatching { download(link) }
            ui.post { finished(result) }
        }
        return START_NOT_STICKY
    }

    private fun finished(result: Result<List<Uri>>) {
        waiting--
        val error = result.exceptionOrNull()
        val text = when {
            error == null -> "İndirildi. Galeri'de Video İndir albümünde"
            cancelled -> "İptal edildi"
            else -> explain(error)
        }
        if (error != null && !cancelled) Log.w(TAG, "indirilemedi", error)
        detail = if (error == null || cancelled) "" else error.message.orEmpty()
        report(State(waiting > 0, -1, text))
        if (!cancelled) {
            val open = result.getOrNull()?.firstOrNull()?.let(::viewIntent)
                ?: Intent(this, MainActivity::class.java)
            notifications.notify(
                (System.currentTimeMillis() % 1_000_000).toInt() + 10,
                Notification.Builder(this, CHANNEL)
                    .setSmallIcon(R.drawable.ic_indir)
                    .setContentTitle(if (error == null) "Video indirildi" else "Video indirilemedi")
                    .setContentText(text)
                    .setStyle(Notification.BigTextStyle().bigText(text))
                    .setAutoCancel(true)
                    .setContentIntent(
                        PendingIntent.getActivity(
                            this, System.nanoTime().toInt(), open, PendingIntent.FLAG_IMMUTABLE
                        )
                    )
                    .build()
            )
        }
        if (waiting == 0) {
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
        }
    }

    private fun download(link: String): List<Uri> {
        checkCancelled()
        val dir = File(cacheDir, "indirme")
        val code = InstagramPage.codeOf(link)
        val pageFirst = code != null && InstagramPage.isSingleVideo(link)
        try {
            if (code == null || !pageFirst || !fetchFromPage(code, dir)) {
                checkCancelled()
                try {
                    fetchWithTool(link, dir)
                } catch (e: Exception) {
                    if (cancelled || code == null || pageFirst || !fetchFromPage(code, dir)) throw e
                }
            }
            checkCancelled()
            val files = dir.listFiles().orEmpty().filter { mimeOf(it).startsWith("video/") }
            if (files.isEmpty()) throw IOException("no video")
            return files.sortedBy { it.name }.map(::saveToGallery)
        } finally {
            dir.deleteRecursively()
        }
    }

    private fun fetchWithTool(link: String, dir: File) {
        YoutubeDL.init(applicationContext)
        FFmpeg.getInstance().init(applicationContext)
        // Siteler sık değişir: indirici üç günde bir ve her başarısızlıkta güncellenir.
        val last = getSharedPreferences("ayar", MODE_PRIVATE).getLong("gecelikGuncelleme", 0)
        val fresh = System.currentTimeMillis() - last > 3 * 24 * 3600_000L && updateTool()
        checkCancelled()
        try {
            fetch(link, dir)
        } catch (e: Exception) {
            if (cancelled || fresh || !updateTool()) throw e
            checkCancelled()
            fetch(link, dir)
        }
    }

    /** Videoyu Instagram'ın herkese açık sayfasından alır; olmazsa false döner. */
    private fun fetchFromPage(code: String, dir: File): Boolean {
        progress("Video aranıyor", -1)
        return try {
            val page = InstagramPage(applicationContext)
            val url = page.findVideo(code) { cancelled }
            if (url == null) {
                Log.i(TAG, "sayfada video yok")
                return false
            }
            dir.deleteRecursively()
            dir.mkdirs()
            val connection = URL(url).openConnection() as HttpURLConnection
            connection.connectTimeout = 10_000
            connection.readTimeout = 20_000
            connection.setRequestProperty("User-Agent", page.userAgent)
            val total = connection.contentLengthLong
            var got = 0L
            var shown = -1
            connection.inputStream.use { input ->
                File(dir, "Instagram [$code].mp4").outputStream().use { output ->
                    val buffer = ByteArray(64 * 1024)
                    while (true) {
                        checkCancelled()
                        val n = input.read(buffer)
                        if (n < 0) break
                        output.write(buffer, 0, n)
                        got += n
                        val percent = if (total > 0) (got * 100 / total).toInt() else -1
                        if (percent != shown) {
                            shown = percent
                            progress("İndiriliyor", percent)
                        }
                    }
                }
            }
            if (got == 0L || (total > 0 && got != total)) throw IOException("yarım indi")
            Log.i(TAG, "sayfadan indirildi")
            true
        } catch (e: Exception) {
            if (cancelled) throw e
            Log.w(TAG, "sayfadan alınamadı", e)
            dir.deleteRecursively()
            false
        }
    }

    private fun checkCancelled() {
        if (cancelled) throw IOException("cancelled")
    }

    private fun updateTool(): Boolean {
        progress("İndirici güncelleniyor", -1)
        return runCatching {
            // Gecelik sürüm site değişikliklerine günler önce uyum sağlar.
            runCatching { replaceTool(NIGHTLY_URL) }.getOrElse { replaceTool(STABLE_URL) }
            getSharedPreferences("ayar", MODE_PRIVATE).edit()
                .putLong("gecelikGuncelleme", System.currentTimeMillis()).apply()
        }.onFailure { Log.w(TAG, "güncellenemedi", it) }.isSuccess
    }

    /**
     * Kütüphanenin kendi güncelleyicisi GitHub API'sine sorar; o da ortak ağlarda sık sık
     * sınıra takılır. Son sürümün dosyası doğrudan indirilir.
     */
    private fun replaceTool(url: String) {
        val target = File(
            noBackupFilesDir, "${YoutubeDL.baseName}/${YoutubeDL.ytdlpDirName}/${YoutubeDL.ytdlpBin}"
        )
        val temp = File(target.path + ".yeni")
        try {
            val connection = URL(url).openConnection() as HttpURLConnection
            connection.connectTimeout = 10_000
            connection.readTimeout = 20_000
            connection.inputStream.use { input -> temp.outputStream().use { input.copyTo(it) } }
            // Yarım inen veya hata sayfası olan dosya çalışan sürümün yerine geçmesin.
            ZipFile(temp).use { zip ->
                if (zip.getEntry("yt_dlp/version.py") == null) throw IOException("bad tool")
            }
            if (!temp.renameTo(target)) throw IOException("rename")
            Log.i(TAG, "indirici güncellendi")
        } finally {
            temp.delete()
        }
    }

    private fun fetch(link: String, dir: File) {
        dir.deleteRecursively()
        dir.mkdirs()
        progress("Video aranıyor", -1)
        val request = YoutubeDLRequest(link)
            .addOption("--no-playlist")
            .addOption("--playlist-end", 10) // birden çok videolu gönderiler
            .addOption("--no-mtime")
            .addOption("-f", "bv*+ba/b")
            .addOption("-S", "vcodec:h264,res,acodec:m4a") // her telefonda açılan biçim
            .addOption("--merge-output-format", "mp4")
            .addOption("-o", "${dir.absolutePath}/%(title).60B [%(id).40B].%(ext)s")
        var last = -1
        YoutubeDL.execute(request, PROCESS) { value, _, _ ->
            val percent = value.toInt()
            if (percent in 0..100 && percent != last) {
                last = percent
                progress("İndiriliyor", percent)
            }
        }
    }

    private fun saveToGallery(file: File): Uri {
        val videos = MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
        val values = ContentValues().apply {
            put(MediaStore.Video.Media.DISPLAY_NAME, file.name)
            put(MediaStore.Video.Media.MIME_TYPE, mimeOf(file))
            put(MediaStore.Video.Media.RELATIVE_PATH, "Movies/Video İndir")
            put(MediaStore.Video.Media.IS_PENDING, 1)
        }
        val uri = contentResolver.insert(videos, values) ?: throw IOException("insert")
        try {
            val out = contentResolver.openOutputStream(uri) ?: throw IOException("open")
            out.use { target -> file.inputStream().use { it.copyTo(target) } }
            contentResolver.update(
                uri, ContentValues().apply { put(MediaStore.Video.Media.IS_PENDING, 0) }, null, null
            )
        } catch (e: Exception) {
            contentResolver.delete(uri, null, null)
            throw e
        }
        return uri
    }

    private fun mimeOf(file: File) =
        MimeTypeMap.getSingleton().getMimeTypeFromExtension(file.extension.lowercase()).orEmpty()

    private fun progress(text: String, percent: Int) {
        notifications.notify(ONGOING, progressNotification(text, percent))
        ui.post { report(State(true, percent, text)) }
    }

    private fun progressNotification(text: String, percent: Int): Notification {
        val cancel = PendingIntent.getService(
            this, 1, Intent(this, DownloadService::class.java).setAction(CANCEL),
            PendingIntent.FLAG_IMMUTABLE
        )
        val open = PendingIntent.getActivity(
            this, 2, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE
        )
        return Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_indir)
            .setContentTitle(text)
            .setProgress(100, percent.coerceAtLeast(0), percent < 0)
            .setOngoing(true)
            .setContentIntent(open)
            .addAction(Notification.Action.Builder(null, "İptal", cancel).build())
            .build()
    }

    private fun explain(error: Throwable): String {
        val m = error.message.orEmpty().lowercase()
        return when {
            "unsupported url" in m || "no video" in m -> "Bu bağlantıda video bulunamadı"
            "login" in m || "log in" in m || "sign in" in m || "private" in m || "cookies" in m ->
                "Site bu videoyu giriş yapmadan vermedi"
            "no space" in m || "enospc" in m -> "Telefonda yer kalmadı"
            "resolve" in m || "timed out" in m || "unreachable" in m ->
                "İnternete bağlanılamadı"
            else -> "İndirilemedi. Biraz sonra yeniden dene"
        }
    }

    companion object {
        private const val TAG = "VideoIndir"
        private const val NIGHTLY_URL =
            "https://github.com/yt-dlp/yt-dlp-nightly-builds/releases/latest/download/yt-dlp"
        private const val STABLE_URL =
            "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp"
        private const val CHANNEL = "indirme"
        private const val ONGOING = 1
        private const val PROCESS = "indirme"
        private const val LINK = "link"
        private const val CANCEL = "iptal"

        var state = State(false, -1, "")
            private set

        /** Son hatanın teknik metni; ekrandaki yazıya dokununca kopyalanır. */
        var detail = ""
            private set
        var listener: ((State) -> Unit)? = null

        private fun report(new: State) {
            state = new
            listener?.invoke(new)
        }

        fun start(context: Context, link: String) {
            context.startForegroundService(
                Intent(context, DownloadService::class.java).putExtra(LINK, link)
            )
        }

        fun cancel(context: Context) {
            context.startService(Intent(context, DownloadService::class.java).setAction(CANCEL))
        }

        fun viewIntent(uri: Uri): Intent = Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, "video/*")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
}
