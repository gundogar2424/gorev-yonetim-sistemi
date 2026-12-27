package com.videoindir.app

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.view.View
import android.widget.Button

/** Ortadaki büyük düğme: boşken indirme oku, çalışırken yüzde gösterir. */
class RingView(context: Context) : View(context) {
    var state = DownloadService.State(false, -1, "")
        set(value) {
            field = value
            contentDescription =
                if (value.busy) "İptal et" else "Kopyalanan bağlantıyı indir"
            invalidate()
        }

    private val dp = resources.displayMetrics.density
    private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
    }
    private val label = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.WHITE
        textAlign = Paint.Align.CENTER
        textSize = 44 * dp
    }

    init {
        isClickable = true
        isFocusable = true
        contentDescription = "Kopyalanan bağlantıyı indir"
    }

    override fun getAccessibilityClassName(): CharSequence = Button::class.java.name

    override fun onDraw(canvas: Canvas) {
        val cx = width / 2f
        val cy = height / 2f
        val r = minOf(width, height) / 2f - 6 * dp
        line.strokeWidth = 5 * dp
        line.color = Color.rgb(58, 58, 60)
        canvas.drawCircle(cx, cy, r, line)
        line.color = ACCENT
        if (state.busy) {
            val p = state.percent
            if (p >= 0) {
                canvas.drawArc(cx - r, cy - r, cx + r, cy + r, -90f, 3.6f * p, false, line)
                canvas.drawText("%$p", cx, cy + 16 * dp, label)
            } else {
                val angle = (System.currentTimeMillis() % 1500) * 360f / 1500
                canvas.drawArc(cx - r, cy - r, cx + r, cy + r, angle, 80f, false, line)
                postInvalidateOnAnimation()
            }
        } else {
            line.color = Color.WHITE
            val s = 26 * dp
            canvas.drawLine(cx, cy - s, cx, cy + s, line)
            canvas.drawLine(cx - s * .7f, cy + s * .3f, cx, cy + s, line)
            canvas.drawLine(cx + s * .7f, cy + s * .3f, cx, cy + s, line)
        }
    }

    companion object {
        val ACCENT = Color.rgb(46, 196, 182)
    }
}
