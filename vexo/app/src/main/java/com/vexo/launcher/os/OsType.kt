package com.vexo.launcher.os

import androidx.annotation.ColorInt
import android.graphics.Color

/**
 * The guests Vexo can boot. Windows was dropped on purpose: emulated x86 Windows
 * on an arm64 tablet never runs smooth. These two run near-native under proot.
 *
 * rootfsUrl points at a minimal arm64 rootfs tarball that is downloaded + extracted
 * on first boot of that guest (see ContainerManager.install).
 */
enum class OsType(
    val id: String,
    val displayName: String,
    @ColorInt val accent: Int,
    val defaultRamMb: Int,
    val rootfsUrl: String,
) {
    UBUNTU(
        id = "ubuntu",
        displayName = "Ubuntu",
        accent = Color.parseColor("#E95420"),
        defaultRamMb = 2048,
        // Canonical publishes arm64 base rootfs tarballs for each release.
        rootfsUrl = "https://cdimage.ubuntu.com/ubuntu-base/releases/24.04/release/ubuntu-base-24.04-base-arm64.tar.gz",
    ),
    ARCH(
        id = "arch",
        displayName = "Arch Linux",
        accent = Color.parseColor("#1793D1"),
        defaultRamMb = 2048,
        // Arch Linux ARM aarch64 generic rootfs.
        rootfsUrl = "http://os.archlinuxarm.org/os/ArchLinuxARM-aarch64-latest.tar.gz",
    );

    companion object {
        fun byId(id: String?): OsType? = entries.firstOrNull { it.id == id }
    }
}
