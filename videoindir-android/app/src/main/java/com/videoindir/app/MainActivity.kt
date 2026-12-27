package com.videoindir.app

import android.Manifest
import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentUris
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import android.util.Size
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.BaseAdapter
import android.widget.Button
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ListView
import android.widget.TextView
import android.widget.Toast
import java.util.concurrent.Executors

class MainActivity : Activity() {
    private class Item(val uri: Uri, val name: String)

    private lateinit var ring: RingView
    private lateinit var status: TextView
    private lateinit var heading: TextView
    private var items = listOf<Item>()
    private val loader = Executors.newSingleThreadExecutor()

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        ring = RingView(this)
        ring.setOnClickListener {
            if (DownloadService.state.busy) DownloadService.cancel(this) else pasteAndDownload()
        }
        status = text(17f, Color.WHITE).apply { gravity = Gravity.CENTER }
        status.setOnClickListener {
            if (!DownloadService.state.busy && DownloadService.detail.isNotEmpty()) {
                getSystemService(ClipboardManager::class.java)
                    .setPrimaryClip(ClipData.newPlainText("hata", DownloadService.detail))
                Toast.makeText(this, "Hata ayrıntısı kopyalandı", Toast.LENGTH_SHORT).show()
            }
        }
        heading = text(20f, Color.WHITE).apply { setPadding(0, dp(36), 0, dp(8)) }

        val header = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            addView(text(26f, Color.WHITE).apply {
                text = getString(R.string.app_name)
                setPadding(0, dp(28), 0, dp(36))
            })
            addView(ring, LinearLayout.LayoutParams(dp(200), dp(200)))
            addView(status, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(24) })
            addView(heading, LinearLayout.LayoutParams(-1, -2))
        }
        setContentView(ListView(this).apply {
            setPadding(dp(20), 0, dp(20), dp(20))
            clipToPadding = false
            divider = null
            addHeaderView(header, null, false)
            adapter = videos
            setOnItemClickListener { _, _, position, _ ->
                items.getOrNull(position - 1)?.let {
                    open(DownloadService.viewIntent(it.uri))
                }
            }
        })

        if (Build.VERSION.SDK_INT >= 33) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
        }
    }

    override fun onStart() {
        super.onStart()
        DownloadService.listener = ::show
        show(DownloadService.state)
        loadVideos()
    }

    override fun onStop() {
        DownloadService.listener = null
        super.onStop()
    }

    override fun onDestroy() {
        loader.shutdownNow()
        super.onDestroy()
    }

    private fun show(state: DownloadService.State) {
        val finished = ring.state.busy && !state.busy
        ring.state = state
        status.text = when {
            state.busy -> "${state.text}\nDurdurmak için daireye dokun"
            DownloadService.detail.isNotEmpty() ->
                "${state.text}\nAyrıntıyı kopyalamak için buraya dokun"
            state.text.isNotEmpty() -> state.text
            else -> "Videoda Paylaş'a bas, Video İndir'i seç.\n" +
                "Ya da bağlantıyı kopyalayıp daireye dokun."
        }
        if (finished) loadVideos()
    }

    private fun pasteAndDownload() {
        val clip = getSystemService(ClipboardManager::class.java).primaryClip
        val link = findLink(clip?.getItemAt(0)?.coerceToText(this)?.toString())
        if (link == null) {
            Toast.makeText(this, "Önce videonun bağlantısını kopyala", Toast.LENGTH_LONG).show()
        } else {
            DownloadService.start(this, link)
        }
    }

    /** Android, uygulamanın kendi kaydettiği videoları izin istemeden listeler. */
    private fun loadVideos() {
        val found = mutableListOf<Item>()
        val base = MediaStore.Video.Media.EXTERNAL_CONTENT_URI
        contentResolver.query(
            base,
            arrayOf(MediaStore.Video.Media._ID, MediaStore.Video.Media.DISPLAY_NAME),
            "${MediaStore.Video.Media.OWNER_PACKAGE_NAME} = ?", arrayOf(packageName),
            "${MediaStore.Video.Media._ID} DESC"
        )?.use {
            while (it.moveToNext()) {
                found += Item(
                    ContentUris.withAppendedId(base, it.getLong(0)),
                    it.getString(1).orEmpty().substringBeforeLast(" [").substringBeforeLast(".mp4")
                )
            }
        }
        items = found
        heading.text = if (found.isEmpty()) "" else "Videolar"
        videos.notifyDataSetChanged()
    }

    private val videos = object : BaseAdapter() {
        override fun getCount() = items.size
        override fun getItem(position: Int): Any = items[position]
        override fun getItemId(position: Int) = ContentUris.parseId(items[position].uri)

        override fun getView(position: Int, old: View?, parent: ViewGroup): View {
            val row = old as? LinearLayout ?: newRow()
            val item = items[position]
            val image = row.getChildAt(0) as ImageView
            (row.getChildAt(1) as TextView).text = item.name
            row.getChildAt(2).setOnClickListener {
                val send = Intent(Intent.ACTION_SEND).setType("video/*")
                    .putExtra(Intent.EXTRA_STREAM, item.uri)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                open(Intent.createChooser(send, null))
            }
            if (image.tag != item.uri) {
                image.tag = item.uri
                image.setImageDrawable(null)
                loader.execute {
                    val bitmap = runCatching {
                        contentResolver.loadThumbnail(item.uri, Size(256, 256), null)
                    }.getOrNull()
                    runOnUiThread { if (image.tag == item.uri) image.setImageBitmap(bitmap) }
                }
            }
            return row
        }
    }

    private fun newRow() = LinearLayout(this).apply {
        gravity = Gravity.CENTER_VERTICAL
        // Satıra dokununca video açılsın; düğme kendi dokunuşunu alır.
        descendantFocusability = ViewGroup.FOCUS_BLOCK_DESCENDANTS
        setPadding(0, dp(8), 0, dp(8))
        addView(ImageView(this@MainActivity).apply {
            scaleType = ImageView.ScaleType.CENTER_CROP
            setBackgroundColor(Color.rgb(28, 28, 30))
        }, LinearLayout.LayoutParams(dp(64), dp(64)))
        addView(text(16f, Color.WHITE).apply {
            maxLines = 2
            setPadding(dp(14), 0, dp(8), 0)
        }, LinearLayout.LayoutParams(0, -2, 1f))
        addView(Button(this@MainActivity, null, android.R.attr.borderlessButtonStyle).apply {
            text = "Paylaş"
            isAllCaps = false
            setTextColor(RingView.ACCENT)
        })
    }

    private fun text(size: Float, color: Int) = TextView(this).apply {
        textSize = size
        setTextColor(color)
    }

    private fun open(intent: Intent) {
        runCatching { startActivity(intent) }.onFailure {
            Toast.makeText(this, "Bunu açacak uygulama bulunamadı", Toast.LENGTH_LONG).show()
        }
    }
}
