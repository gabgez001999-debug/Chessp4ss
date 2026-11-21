package com.vexo.launcher.intro

import android.content.Intent
import android.opengl.GLSurfaceView
import android.os.Bundle
import android.view.WindowManager
import androidx.appcompat.app.AppCompatActivity
import com.vexo.launcher.boot.BootMenuActivity
import com.vexo.launcher.setup.FirstRunActivity
import com.vexo.launcher.util.Prefs

/**
 * Launcher entry point. Plays the Vexo 3D intro every single start (per spec),
 * then hands off: first ever start -> first-run setup; afterwards -> boot menu.
 */
class IntroActivity : AppCompatActivity() {

    private lateinit var glView: GLSurfaceView
    private var routed = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        glView = GLSurfaceView(this).apply {
            setEGLContextClientVersion(2)
            setEGLConfigChooser(8, 8, 8, 8, 16, 0)
            setRenderer(IntroRenderer(resources.displayMetrics.density) { onIntroDone() })
            renderMode = GLSurfaceView.RENDERMODE_CONTINUOUSLY
        }
        setContentView(glView)
    }

    private fun onIntroDone() {
        if (routed) return
        routed = true
        runOnUiThread {
            val next = if (!Prefs.firstRunDone)
                Intent(this, FirstRunActivity::class.java)
            else
                Intent(this, BootMenuActivity::class.java)
            startActivity(next)
            overridePendingTransition(android.R.anim.fade_in, android.R.anim.fade_out)
            finish()
        }
    }

    override fun onResume() { super.onResume(); glView.onResume() }
    override fun onPause() { super.onPause(); glView.onPause() }
}
