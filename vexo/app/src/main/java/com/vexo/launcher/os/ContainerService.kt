package com.vexo.launcher.os

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import com.vexo.launcher.R

/**
 * Keeps the app alive (foreground) while a guest runs, so Android does not kill the
 * proot process when Vexo is backgrounded. The actual process is owned by
 * ConsoleActivity; this just holds the lifeline + the ongoing notification.
 */
class ContainerService : Service() {

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val osName = intent?.getStringExtra(EXTRA_OS_NAME) ?: "guest"
        startForeground(NOTIF_ID, buildNotification(osName))
        return START_STICKY
    }

    private fun buildNotification(osName: String): Notification {
        val nm = getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            nm.createNotificationChannel(
                NotificationChannel(CHANNEL, "Vexo guest", NotificationManager.IMPORTANCE_LOW)
            )
        }
        return NotificationCompat.Builder(this, CHANNEL)
            .setContentTitle("Laptop on Tab")
            .setContentText("$osName is running")
            .setSmallIcon(R.mipmap.ic_launcher)
            .setOngoing(true)
            .build()
    }

    companion object {
        const val EXTRA_OS_NAME = "os_name"
        private const val CHANNEL = "vexo_guest"
        private const val NOTIF_ID = 42
    }
}
