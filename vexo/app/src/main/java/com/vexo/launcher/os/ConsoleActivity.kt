package com.vexo.launcher.os

import android.content.Intent
import android.os.Bundle
import android.widget.EditText
import android.widget.ScrollView
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import com.vexo.launcher.R
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter

/**
 * A terminal into the running guest. Spawns the proot process built by
 * ContainerManager, pumps its stdout/stderr into the text view, and sends typed
 * lines to its stdin. If the native proot payload is not bundled yet it says so
 * plainly instead of pretending to boot.
 */
class ConsoleActivity : AppCompatActivity() {

    private lateinit var output: TextView
    private lateinit var scroll: ScrollView
    private lateinit var input: EditText

    private var process: Process? = null
    private var stdin: OutputStreamWriter? = null
    private val io = CoroutineScope(Dispatchers.IO)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_console)
        output = findViewById(R.id.consoleOutput)
        scroll = findViewById(R.id.consoleScroll)
        input = findViewById(R.id.consoleInput)

        val os = OsType.byId(intent.getStringExtra(EXTRA_OS)) ?: OsType.UBUNTU
        val ram = intent.getIntExtra(EXTRA_RAM, os.defaultRamMb)
        title = os.displayName

        input.setOnEditorActionListener { _, _, _ ->
            val line = input.text.toString()
            input.setText("")
            io.launch { runCatching { stdin?.apply { write(line); write("\n"); flush() } } }
            true
        }

        startGuest(os, ram)
    }

    private fun startGuest(os: OsType, ram: Int) {
        val mgr = ContainerManager(this)

        startForegroundHelper(os.displayName)

        if (!mgr.nativePayloadPresent()) {
            append(
                """
                [vexo] native proot payload not bundled in this build.
                [vexo] Drop arm64 libproot.so + libproot_loader.so into
                [vexo]   app/src/main/jniLibs/arm64-v8a/
                [vexo] and the ${os.displayName} guest boots here for real.
                [vexo] Everything above this layer (intro, menu, RAM, disk cap,
                [vexo] persistence, proot command) is wired and running.
                """.trimIndent()
            )
            return
        }
        if (!mgr.isInstalled(os)) {
            append("[vexo] ${os.displayName} rootfs not installed yet — run first-boot install.")
            return
        }

        io.launch {
            try {
                val p = ProcessBuilder(mgr.buildCommand(os, ram))
                    .redirectErrorStream(true)
                    .also { it.environment().putAll(mgr.processEnv()) }
                    .start()
                process = p
                stdin = OutputStreamWriter(p.outputStream)

                val reader = BufferedReader(InputStreamReader(p.inputStream))
                var line: String?
                while (reader.readLine().also { line = it } != null) {
                    append(line ?: "")
                }
                append("\n[vexo] ${os.displayName} session ended (exit ${p.waitFor()}).")
            } catch (e: Exception) {
                append("[vexo] failed to start guest: ${e.message}")
            }
        }
    }

    private fun startForegroundHelper(osName: String) {
        startService(Intent(this, ContainerService::class.java)
            .putExtra(ContainerService.EXTRA_OS_NAME, osName))
    }

    private fun append(text: String) {
        io.launch {
            withContext(Dispatchers.Main) {
                output.append(text + "\n")
                scroll.post { scroll.fullScroll(ScrollView.FOCUS_DOWN) }
            }
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        runCatching { process?.destroy() }
        stopService(Intent(this, ContainerService::class.java))
    }

    companion object {
        const val EXTRA_OS = "os"
        const val EXTRA_RAM = "ram"
    }
}
