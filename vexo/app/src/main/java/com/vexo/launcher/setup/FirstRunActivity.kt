package com.vexo.launcher.setup

import android.content.Intent
import android.os.Bundle
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import com.vexo.launcher.R
import com.vexo.launcher.boot.BootMenuActivity
import com.vexo.launcher.util.Prefs
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * First-ever launch. Per spec: right after the intro the app "freezes" on a loading
 * screen, checks how much storage the device has, then sets things so 20 GB always
 * stays free — the guests are capped at (free - 20 GB) and will report "disk full"
 * once they reach it. Runs once; afterwards boots go straight to the menu.
 */
class FirstRunActivity : AppCompatActivity() {

    private lateinit var status: TextView
    private lateinit var detail: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_first_run)
        status = findViewById(R.id.setupStatus)
        detail = findViewById(R.id.setupDetail)

        runSetup()
    }

    private fun runSetup() = lifecycleScope.launch {
        step("Initializing Vexo", "")
        delay(900)

        step("Scanning storage", "reading device capacity…")
        val report = withContext(Dispatchers.IO) {
            delay(700)                     // the deliberate "freeze" beat
            StorageManager.inspect(this@FirstRunActivity)
        }

        val total = StorageManager.humanBytes(report.totalBytes)
        val free = StorageManager.humanBytes(report.freeBytes)
        val reserve = StorageManager.humanBytes(report.reserveBytes)
        val cap = StorageManager.humanBytes(report.capBytes)

        step("Allocating space", "found $free free of $total")
        delay(800)

        detail.text = buildString {
            appendLine("Total:       $total")
            appendLine("Free:        $free")
            appendLine("Reserved:    $reserve (always kept for the device)")
            appendLine("Guest limit: $cap")
        }
        delay(1100)

        step("Finalizing", "guests will report \"disk full\" at the $cap limit")
        withContext(Dispatchers.IO) { StorageManager.commit(report) }
        Prefs.firstRunDone = true
        delay(900)

        startActivity(Intent(this@FirstRunActivity, BootMenuActivity::class.java))
        overridePendingTransition(android.R.anim.fade_in, android.R.anim.fade_out)
        finish()
    }

    private fun step(main: String, sub: String) {
        status.text = main
        if (sub.isNotEmpty()) detail.text = sub
    }
}
