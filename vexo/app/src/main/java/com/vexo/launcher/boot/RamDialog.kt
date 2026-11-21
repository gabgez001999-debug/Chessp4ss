package com.vexo.launcher.boot

import android.app.Activity
import android.app.ActivityManager
import android.content.Context
import android.view.LayoutInflater
import android.widget.SeekBar
import android.widget.TextView
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.vexo.launcher.R
import com.vexo.launcher.os.OsType
import com.vexo.launcher.util.Prefs

/**
 * The RAM popup after a guest is chosen. The slider is clamped to the device's real
 * memory: minimum 512 MB, maximum ~75% of total RAM (leaving headroom for Android),
 * stepped to 256 MB. The last value per OS is remembered.
 */
object RamDialog {

    fun show(activity: Activity, os: OsType, onConfirm: (Int) -> Unit) {
        val totalMb = totalRamMb(activity)
        val minMb = 512
        val maxMb = (totalMb * 0.75f).toInt().coerceAtLeast(minMb + 256)
        val step = 256

        val start = Prefs.ramFor(os.id, os.defaultRamMb).coerceIn(minMb, maxMb)

        val view = LayoutInflater.from(activity).inflate(R.layout.dialog_ram, null)
        val label = view.findViewById<TextView>(R.id.ramValue)
        val range = view.findViewById<TextView>(R.id.ramRange)
        val seek = view.findViewById<SeekBar>(R.id.ramSeek)

        range.text = "device RAM: ${fmt(totalMb)} · leaving headroom for Android"
        seek.max = (maxMb - minMb) / step
        seek.progress = (start - minMb) / step
        label.text = fmt(start)

        seek.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(sb: SeekBar?, p: Int, fromUser: Boolean) {
                label.text = fmt(minMb + p * step)
            }
            override fun onStartTrackingTouch(sb: SeekBar?) {}
            override fun onStopTrackingTouch(sb: SeekBar?) {}
        })

        MaterialAlertDialogBuilder(activity)
            .setTitle("Allocate RAM for ${os.displayName}")
            .setView(view)
            .setPositiveButton("Boot") { _, _ ->
                onConfirm(minMb + seek.progress * step)
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun totalRamMb(ctx: Context): Int {
        val am = ctx.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val mi = ActivityManager.MemoryInfo()
        am.getMemoryInfo(mi)
        return (mi.totalMem / (1024 * 1024)).toInt()
    }

    private fun fmt(mb: Int): String =
        if (mb >= 1024) String.format("%.1f GB", mb / 1024f) else "$mb MB"
}
