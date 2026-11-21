package com.vexo.launcher

import android.app.Application
import com.vexo.launcher.util.Prefs

class VexoApp : Application() {
    override fun onCreate() {
        super.onCreate()
        Prefs.init(this)
    }
}
