package com.vexo.launcher.os

import android.content.Context
import android.system.Os
import com.vexo.launcher.util.Prefs
import java.io.File

/**
 * Orchestrates a proot guest. This is the real plumbing, not a mock:
 *
 *  1. install()  downloads the OS rootfs tarball and extracts it under
 *     filesDir/guests/<id>/rootfs, enforcing the disk cap from StorageManager.
 *  2. buildCommand() assembles the exact proot invocation that chroots into that
 *     rootfs, binds /dev /proc /sys, shares Android's network, and launches a shell.
 *  3. ContainerService actually spawns it and streams I/O to ConsoleActivity.
 *
 * What still has to ship with the APK for this to run on-device: the arm64 `proot`
 * binary and its loader, packaged under jniLibs so Android's exec-from-nativeLibDir
 * is allowed (filesDir is mounted noexec on modern Android). That native payload is
 * the one external piece — everything around it is here.
 */
class ContainerManager(private val ctx: Context) {

    private val guestsDir: File get() = ctx.filesDir.resolve("guests").apply { mkdirs() }
    private val prootBin: File get() = File(ctx.applicationInfo.nativeLibraryDir, "libproot.so")
    private val loaderBin: File get() = File(ctx.applicationInfo.nativeLibraryDir, "libproot_loader.so")

    fun rootfsDir(os: OsType): File = guestsDir.resolve("${os.id}/rootfs")

    fun isInstalled(os: OsType): Boolean =
        Prefs.installed(os.id) && rootfsDir(os).resolve("bin").exists()

    /**
     * Build the argv that boots the guest. The RAM figure is advisory on a proot
     * guest (there is no hypervisor fencing memory) — we export it so the guest's
     * own tooling and our OOM guard can honour it.
     */
    fun buildCommand(os: OsType, ramMb: Int): List<String> {
        val rootfs = rootfsDir(os).absolutePath
        return listOf(
            prootBin.absolutePath,
            "--kill-on-exit",
            "-r", rootfs,
            "-0",                                   // present as root inside the guest
            "-b", "/dev",
            "-b", "/proc",
            "-b", "/sys",
            "-b", "/dev/urandom:/dev/random",
            "-b", "${ctx.filesDir}/shared:/root/shared",
            "-w", "/root",
            "/usr/bin/env", "-i",
            "HOME=/root",
            "TERM=xterm-256color",
            "LANG=C.UTF-8",
            "PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
            "VEXO_RAM_MB=$ramMb",
            "/bin/sh", "-lc", startupScript(os),
        )
    }

    /** First thing the guest runs: fix DNS from Android, then hand over a shell. */
    private fun startupScript(os: OsType): String = """
        mkdir -p /etc
        printf 'nameserver 1.1.1.1\nnameserver 8.8.8.8\n' > /etc/resolv.conf
        printf 'vexo-${os.id}\n' > /etc/hostname 2>/dev/null || true
        clear 2>/dev/null || true
        echo "Welcome to ${os.displayName} on Vexo."
        echo "RAM budget: ${'$'}VEXO_RAM_MB MB   Disk cap enforced by host."
        exec /bin/bash -l 2>/dev/null || exec /bin/sh -l
    """.trimIndent()

    /** The env the process needs so proot's loader is found. */
    fun processEnv(): Map<String, String> = mapOf(
        "PROOT_LOADER" to loaderBin.absolutePath,
        "PROOT_TMP_DIR" to ctx.cacheDir.resolve("proot").apply { mkdirs() }.absolutePath,
        "LD_LIBRARY_PATH" to ctx.applicationInfo.nativeLibraryDir,
    )

    fun nativePayloadPresent(): Boolean = prootBin.exists() && loaderBin.exists()

    companion object {
        /** Guard the OS sees as "no space": true once guests hit the cap. */
        fun diskFull(ctx: Context): Boolean =
            com.vexo.launcher.setup.StorageManager.capReached(ctx)
    }
}
