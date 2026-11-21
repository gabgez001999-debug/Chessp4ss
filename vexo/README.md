# Laptop on Tab

App name: **Laptop on Tab**. Developer credit shown in the intro: *Vexo Made ts*.

A boot-launcher for the Xiaomi Pad 7 (arm64). Plays a 3D intro, shows a boot menu,
asks how much RAM to give the guest, shows the Xiaomi boot logo, then boots a Linux
guest that runs **directly on the device** (no VM) via a `proot` container.

## What is real and what is not

The original idea included "boot Windows 10 directly, with your PC's GPU/USB/sound
drivers, not a VM." That part is not physically possible on this hardware and was
dropped on purpose:

- The Pad 7 is **arm64**. Windows 10 is x86 — running it means *emulation* (QEMU),
  which is never smooth. So Windows is out.
- You cannot transplant a PC's drivers to an ARM tablet. The guest uses the device's
  own graphics/audio/network through Android.
- "Directly, not a VM" on Android means a **container** (`proot`/chroot) that shares
  the Android kernel. That is what Vexo does — and it runs Ubuntu/Arch near-native.

So the shipping menu is **Ubuntu** and **Arch**, which genuinely run fast.

## The flow (matches the spec)

1. **3D intro** — `Vexo Made ts` as an extruded, orbiting 3D word (GLES 2.0). Plays
   on *every* launch.
2. **First launch only** — the app "freezes" on a loading screen, reads real storage
   with `StatFs`, then caps the guests at `free − 20 GB`. The 20 GB stays reserved for
   the device, and guests report **disk full** once they hit the cap.
3. **Boot menu** — Ubuntu / Arch tiles. Each guest's files persist under
   `filesDir/guests/<id>`, so it returns exactly as left.
4. **RAM dialog** — slider clamped to the device's real RAM, remembered per OS.
5. **Xiaomi boot splash** — the Xiaomi mark with a boot animation.
6. **Console** — a terminal into the running guest. Network comes free (the container
   shares Android's connection; DNS is set on startup).

## Build

Needs the Android SDK (API 34). From `vexo/`:

```bash
./gradlew :app:assembleDebug
# -> app/build/outputs/apk/debug/app-debug.apk
```

Install on the Pad 7 with `adb install -r app-debug.apk`.

## The one native piece

Everything above the container — intro, menu, RAM, disk cap, persistence, the exact
`proot` command, I/O streaming — is implemented. To make the guest actually boot on
the device you drop two prebuilt **arm64** binaries into:

```
app/src/main/jniLibs/arm64-v8a/
    libproot.so           # proot, renamed to .so so Android lets us exec it
    libproot_loader.so    # proot's loader
```

(`filesDir` is mounted `noexec` on modern Android; shipping the binaries under
`jniLibs` is the standard way around that — it is how Termux-style apps do it.)
On first boot of a guest, `ContainerManager.install()` downloads the arm64 rootfs
(Ubuntu Base / Arch Linux ARM) and extracts it under the disk cap. Until those two
`.so` files are present the console says so plainly instead of faking a boot.

For running Windows *apps* later (not Windows itself): add `box64` + Wine inside the
Ubuntu/Arch guest — that is the fast path, and it layers on top of this with no
launcher changes.

## Layout

```
app/src/main/java/com/vexo/launcher/
  intro/    IntroActivity, IntroRenderer      — the 3D "Vexo Made ts"
  setup/    FirstRunActivity, StorageManager  — freeze + 20 GB reserve
  boot/     BootMenuActivity, RamDialog, BootSplashActivity
  os/       OsType, ContainerManager, ContainerService, ConsoleActivity
  util/     Prefs                             — persistence
```
