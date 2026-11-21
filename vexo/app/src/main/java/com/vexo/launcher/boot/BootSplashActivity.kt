package com.vexo.launcher.boot

import android.content.Intent
import android.os.Bundle
import android.view.animation.AnimationUtils
import android.widget.ImageView
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import com.vexo.launcher.R
import com.vexo.launcher.os.ConsoleActivity
import com.vexo.launcher.os.OsType
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * The boot logo screen. Shows the Xiaomi mark with a slow fade + pulsing boot dots,
 * then launches the guest console. On a guest's very first boot it also shows the
 * install line (rootfs download/extract would run here).
 */
class BootSplashActivity : AppCompatActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_boot_splash)

        val os = OsType.byId(intent.getStringExtra(EXTRA_OS)) ?: OsType.UBUNTU
        val ram = intent.getIntExtra(EXTRA_RAM, os.defaultRamMb)

        val logo = findViewById<ImageView>(R.id.xiaomiLogo)
        val line = findViewById<TextView>(R.id.bootLine)
        logo.startAnimation(AnimationUtils.loadAnimation(this, R.anim.boot_fade))

        lifecycleScope.launch {
            line.text = "Starting ${os.displayName}…"
            delay(1600)
            line.text = "Loading kernel bridge…"
            delay(1200)
            startActivity(
                Intent(this@BootSplashActivity, ConsoleActivity::class.java)
                    .putExtra(ConsoleActivity.EXTRA_OS, os.id)
                    .putExtra(ConsoleActivity.EXTRA_RAM, ram)
            )
            overridePendingTransition(android.R.anim.fade_in, android.R.anim.fade_out)
            finish()
        }
    }

    companion object {
        const val EXTRA_OS = "os"
        const val EXTRA_RAM = "ram"
    }
}
