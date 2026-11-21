package com.vexo.launcher.setup

import android.content.Context
import android.os.Environment
import android.os.StatFs
import com.vexo.launcher.util.Prefs

/**
 * Works out how much room the guests are allowed to use.
 *
 * Rule from the spec: always leave 20 GB free for the device. We read the real
 * free space with StatFs, subtract the reserve, and that remainder is the cap the
 * guests share. When a guest's filesystem fills to the cap it is told "disk full",
 * even though Android still has the reserved 20 GB untouched.
 */
object StorageManager {

    const val RESERVE_BYTES = 20L * 1024 * 1024 * 1024 // 20 GB

    data class Report(
        val totalBytes: Long,
        val freeBytes: Long,
        val reserveBytes: Long,
        val capBytes: Long,          // what guests may use, >= 0
    )

    /** Inspect the filesystem that backs the app's private storage. */
    fun inspect(ctx: Context): Report {
        val path = ctx.filesDir // internal storage; falls on the data partition
        val stat = StatFs(path.absolutePath)
        val block = stat.blockSizeLong
        val total = block * stat.blockCountLong
        val free = block * stat.availableBlocksLong

        val reserve = RESERVE_BYTES
        val cap = (free - reserve).coerceAtLeast(0L)

        return Report(
            totalBytes = total,
            freeBytes = free,
            reserveBytes = reserve,
            capBytes = cap,
        )
    }

    /** Persist the computed cap so every later boot honours it. */
    fun commit(report: Report) {
        Prefs.diskCapBytes = report.capBytes
        Prefs.reserveBytes = report.reserveBytes
    }

    /** How many bytes the guests currently occupy on disk. */
    fun usedByGuests(ctx: Context): Long =
        dirSize(ctx.filesDir.resolve("guests"))

    /** True once the guests have eaten their whole cap. */
    fun capReached(ctx: Context): Boolean {
        val cap = Prefs.diskCapBytes
        if (cap <= 0L) return false
        return usedByGuests(ctx) >= cap
    }

    private fun dirSize(f: java.io.File): Long {
        if (!f.exists()) return 0L
        if (f.isFile) return f.length()
        return f.listFiles()?.sumOf { dirSize(it) } ?: 0L
    }

    fun humanBytes(b: Long): String {
        if (b < 1024) return "$b B"
        val units = arrayOf("KB", "MB", "GB", "TB")
        var v = b.toDouble() / 1024
        var i = 0
        while (v >= 1024 && i < units.size - 1) { v /= 1024; i++ }
        return String.format("%.1f %s", v, units[i])
    }
}
