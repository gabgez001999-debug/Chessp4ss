package com.vexo.launcher.util

import android.content.Context
import android.content.SharedPreferences

/**
 * Thin typed wrapper over SharedPreferences. Holds everything that must survive
 * app restarts: whether first-run setup is done, the disk cap we computed, and
 * the per-OS RAM the user last picked.
 */
object Prefs {
    private const val FILE = "vexo_prefs"

    private const val KEY_FIRST_RUN_DONE = "first_run_done"
    private const val KEY_DISK_CAP_BYTES = "disk_cap_bytes"
    private const val KEY_RESERVE_BYTES = "reserve_bytes"

    private lateinit var sp: SharedPreferences

    fun init(ctx: Context) {
        sp = ctx.applicationContext.getSharedPreferences(FILE, Context.MODE_PRIVATE)
    }

    var firstRunDone: Boolean
        get() = sp.getBoolean(KEY_FIRST_RUN_DONE, false)
        set(v) = sp.edit().putBoolean(KEY_FIRST_RUN_DONE, v).apply()

    /** Max bytes the guests together may ever occupy. 0 = not computed yet. */
    var diskCapBytes: Long
        get() = sp.getLong(KEY_DISK_CAP_BYTES, 0L)
        set(v) = sp.edit().putLong(KEY_DISK_CAP_BYTES, v).apply()

    /** Bytes we always keep free for Android itself. */
    var reserveBytes: Long
        get() = sp.getLong(KEY_RESERVE_BYTES, 20L * 1024 * 1024 * 1024)
        set(v) = sp.edit().putLong(KEY_RESERVE_BYTES, v).apply()

    /** Last RAM (MB) the user allocated to a given OS id. */
    fun ramFor(osId: String, default: Int): Int =
        sp.getInt("ram_$osId", default)

    fun setRamFor(osId: String, mb: Int) =
        sp.edit().putInt("ram_$osId", mb).apply()

    /** Whether a given OS has been installed (rootfs extracted) yet. */
    fun installed(osId: String): Boolean = sp.getBoolean("installed_$osId", false)
    fun setInstalled(osId: String, v: Boolean) =
        sp.edit().putBoolean("installed_$osId", v).apply()
}
