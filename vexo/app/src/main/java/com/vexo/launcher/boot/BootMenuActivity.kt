package com.vexo.launcher.boot

import android.content.Intent
import android.os.Bundle
import android.view.View
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import com.vexo.launcher.R
import com.vexo.launcher.os.OsType
import com.vexo.launcher.setup.StorageManager
import com.vexo.launcher.util.Prefs

/**
 * The boot menu shown after the intro on every normal start. Two guests: Ubuntu and
 * Arch. Pick one -> RAM dialog -> Xiaomi boot splash -> console. Files for each guest
 * persist under filesDir/guests/<id>, so a guest comes back exactly as it was left.
 */
class BootMenuActivity : AppCompatActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_boot_menu)

        bindTile(R.id.tileUbuntu, OsType.UBUNTU)
        bindTile(R.id.tileArch, OsType.ARCH)

        val cap = StorageManager.humanBytes(Prefs.diskCapBytes)
        findViewById<TextView>(R.id.menuFootnote).text =
            "Guest storage limit: $cap  ·  20 GB reserved for the device"
    }

    private fun bindTile(viewId: Int, os: OsType) {
        val tile = findViewById<View>(viewId)
        tile.findViewById<TextView>(R.id.tileName).text = os.displayName
        tile.findViewById<View>(R.id.tileAccent).setBackgroundColor(os.accent)
        tile.findViewById<TextView>(R.id.tileState).text =
            if (Prefs.installed(os.id)) "installed" else "installs on first boot"
        tile.setOnClickListener { onPick(os) }
    }

    private fun onPick(os: OsType) {
        RamDialog.show(this, os) { ramMb ->
            Prefs.setRamFor(os.id, ramMb)
            startActivity(
                Intent(this, BootSplashActivity::class.java)
                    .putExtra(BootSplashActivity.EXTRA_OS, os.id)
                    .putExtra(BootSplashActivity.EXTRA_RAM, ramMb)
            )
            overridePendingTransition(android.R.anim.fade_in, android.R.anim.fade_out)
        }
    }
}
