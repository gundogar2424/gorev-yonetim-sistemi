package com.videoindir.app

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.widget.Toast

class ShareActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val link = findLink(intent.getStringExtra(Intent.EXTRA_TEXT))
        if (link == null) {
            Toast.makeText(this, "Paylaşılan metinde bağlantı yok", Toast.LENGTH_LONG).show()
        } else {
            DownloadService.start(this, link)
            Toast.makeText(this, "Video indiriliyor", Toast.LENGTH_SHORT).show()
        }
        finish()
    }
}

/** Uygulamalar bağlantıyı çoğu zaman bir cümlenin içinde paylaşır. */
fun findLink(text: String?): String? =
    text?.let { Regex("https?://\\S+").find(it)?.value?.trimEnd('.', ',', ')', '"', '\'') }
