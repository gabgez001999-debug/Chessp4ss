#!/bin/bash
# In macOS doppelklicken, nachdem die Installation fertig ist.
# Kopiert OpenCore auf die interne SSD (danach geht es ohne Stick) und prueft den Rest.
set -u

STICK="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
INFO="$STICK/hackintosh-info.json"
PB="${PLISTBUDDY:-/usr/libexec/PlistBuddy}"
ESP_NEU=""

fehler() { echo; echo "ABBRUCH: $1"; exit 1; }
frage() { local a; read -r -p "$1 [j/N] " a; [ "$a" = "j" ] || [ "$a" = "J" ]; }
plist_wert() { /usr/bin/plutil -extract "$2" raw -o - - <<<"$1" 2>/dev/null; }

aufraeumen() { [ -n "$ESP_NEU" ] && sudo diskutil unmount "$ESP_NEU" >/dev/null 2>&1; }
trap aufraeumen EXIT

# Sucht die EFI-Partition der Platte, auf der das laufende macOS liegt.
finde_esp() {
    local root store platte liste i=0 inhalt
    root="$(diskutil info -plist /)" || return 1
    store="$(plist_wert "$root" APFSPhysicalStores.0.APFSPhysicalStore)" || return 1
    [ -n "$store" ] || return 1
    platte="$(plist_wert "$(diskutil info -plist "$store")" ParentWholeDisk)" || return 1
    liste="$(diskutil list -plist "$platte")" || return 1
    while inhalt="$(plist_wert "$liste" "AllDisksAndPartitions.0.Partitions.$i.Content")"; do
        if [ "$inhalt" = "EFI" ]; then
            plist_wert "$liste" "AllDisksAndPartitions.0.Partitions.$i.DeviceIdentifier"
            return 0
        fi
        i=$((i + 1))
    done
    return 1
}

bootpatch() {
    local quelle="$STICK/EFI" esp stickplatte espplatte mnt frei braucht sicher cfg args neu
    [ -f "$quelle/OC/OpenCore.efi" ] && [ -f "$quelle/BOOT/BOOTx64.efi" ] || fehler "Keine OpenCore-EFI neben diesem Script."
    esp="$(finde_esp)" || fehler "Keine EFI-Partition auf der macOS-Platte gefunden."
    stickplatte="$(plist_wert "$(diskutil info -plist "$STICK")" ParentWholeDisk)"
    espplatte="$(plist_wert "$(diskutil info -plist "$esp")" ParentWholeDisk)"
    [ -n "$espplatte" ] && [ "$espplatte" != "$stickplatte" ] || fehler "Quelle und Ziel sind dieselbe Platte."

    echo "OpenCore kommt auf $esp (Platte $espplatte)."
    frage "Weiter?" || { echo "Uebersprungen."; return 0; }

    mnt="$(plist_wert "$(diskutil info -plist "$esp")" MountPoint)"
    if [ -z "$mnt" ]; then
        sudo diskutil mount "$esp" >/dev/null || fehler "EFI-Partition laesst sich nicht mounten."
        ESP_NEU="$esp"
        mnt="$(plist_wert "$(diskutil info -plist "$esp")" MountPoint)"
    fi
    [ -d "$mnt" ] || fehler "Kein Mountpunkt fuer $esp."

    sicher="$HOME/EFI-Backup-$(date +%Y%m%d-%H%M%S)"
    mkdir -p "$sicher" || fehler "Backup-Ordner laesst sich nicht anlegen."
    if sudo test -d "$mnt/EFI"; then
        sudo cp -R "$mnt/EFI" "$sicher/" && sudo chown -R "$(id -u)" "$sicher" || fehler "Backup fehlgeschlagen, nichts wurde geaendert."
        echo "Backup: $sicher"
    fi

    sudo rm -rf "$mnt/EFI/OC.neu"
    braucht="$(du -sk "$quelle/OC" | cut -f1)"
    frei="$(df -k "$mnt" | tail -1 | awk '{print $4}')"
    [ "$frei" -gt $((braucht + 2048)) ] || fehler "Zu wenig Platz auf der EFI-Partition ($frei KB frei, $braucht KB noetig)."

    # Erst vollstaendig daneben kopieren und pruefen, dann umschalten.
    sudo mkdir -p "$mnt/EFI/BOOT" || fehler "EFI-Partition ist nicht beschreibbar."
    neu="$mnt/EFI/OC.neu"
    sudo cp -R "$quelle/OC" "$neu" || { sudo rm -rf "$neu"; fehler "Kopieren fehlgeschlagen, alte EFI ist unveraendert."; }
    sudo diff -r -x '._*' "$quelle/OC" "$neu" >/dev/null || { sudo rm -rf "$neu"; fehler "Pruefung fehlgeschlagen, alte EFI ist unveraendert."; }

    cfg="$neu/config.plist"
    # Eigener Eintrag im BIOS-Bootmenue, damit Windows ihn nicht verdraengt.
    sudo "$PB" -c "Set :Misc:Boot:LauncherOption Full" "$cfg" || { sudo rm -rf "$neu"; fehler "config.plist nicht aenderbar."; }
    local key=":NVRAM:Add:7C436110-AB2A-4BBB-A880-FE41995C9F82:boot-args"
    args="$(sudo "$PB" -c "Print $key" "$cfg")"
    # Ohne -v kein Textgewitter beim Booten. Auf dem Stick bleibt es zur Fehlersuche an.
    args="$(printf '%s' " $args " | sed -e 's/ -v / /' -e 's/^ *//' -e 's/ *$//')"
    sudo "$PB" -c "Set $key $args" "$cfg" || { sudo rm -rf "$neu"; fehler "boot-args nicht aenderbar."; }

    sudo rm -rf "$mnt/EFI/OC" && sudo mv "$neu" "$mnt/EFI/OC" || fehler "Umschalten fehlgeschlagen. Backup: $sicher"
    sudo cp "$quelle/BOOT/BOOTx64.efi" "$mnt/EFI/BOOT/BOOTx64.efi" || fehler "BOOTx64.efi fehlt. Backup: $sicher"
    sudo cmp -s "$quelle/BOOT/BOOTx64.efi" "$mnt/EFI/BOOT/BOOTx64.efi" || fehler "BOOTx64.efi fehlerhaft. Backup: $sicher"
    sync
    echo "OK: OpenCore ist auf der internen SSD."
    echo "Stick abziehen und neu starten. Startet Windows, einmal im Bootmenue die interne"
    echo "SSD bzw. \\EFI\\OC\\OpenCore.efi waehlen, danach traegt OpenCore sich selbst ein."
}

pruefungen() {
    echo; echo "== Treiber (laedt OpenCore bei jedem Boot) =="
    if kmutil showloaded 2>/dev/null | grep -q "as.vit9696.Lilu"; then echo "OK   OpenCore-Kexts aktiv"; else echo "FEHLT  Lilu ist nicht geladen"; fi
    networksetup -listallhardwareports 2>/dev/null | grep -q "Wi-Fi" && echo "OK   WLAN erkannt" || echo "INFO Kein natives WLAN"
    system_profiler SPBluetoothDataType 2>/dev/null | grep -q "Address:" && echo "OK   Bluetooth" || echo "FEHLT  Bluetooth"
    system_profiler SPCameraDataType 2>/dev/null | grep -q "Model ID" && echo "OK   Webcam" || echo "FEHLT  Webcam"
    system_profiler SPAudioDataType 2>/dev/null | grep -q "Output Channels" && echo "OK   Audio" || echo "FEHLT  Audio (anderes alcid testen)"
    system_profiler SPDisplaysDataType 2>/dev/null | grep -q "Metal" && echo "OK   Grafik mit Metal" || echo "FEHLT  Grafikbeschleunigung"

    if [ -d "$STICK/EFI/OC/Kexts/itlwm.kext" ]; then
        echo "WLAN laeuft hier ueber itlwm: HeliPort installieren"
        echo "  https://github.com/OpenIntelWireless/HeliPort/releases"
    fi
    if grep -q '"wlan_rtw89": true' "$INFO" 2>/dev/null; then
        echo "WLAN laeuft ueber AirPort_RTW89. Es taucht erst ca. 30 Sekunden nach dem Start auf."
        echo "  Macht WPA3 Probleme: boot-arg -rtw89nowpa3 ergaenzen."
    fi
    if grep -q '"oclp_noetig": true' "$INFO" 2>/dev/null; then
        echo "WICHTIG: Fuer Grafik/WLAN noch Root-Patches mit OpenCore Legacy Patcher einspielen."
        echo "  https://github.com/dortania/OpenCore-Legacy-Patcher/releases"
    fi

    if [ -d "$STICK/EFI/OC/Kexts/WhateverXe.kext" ]; then
        echo "WICHTIG: Intel-Grafik ab 11. Gen ist experimentell und braucht noch den Xe-Root-Patch:"
        echo "  https://github.com/b00t0x/WhateverXe-Graphics"
    fi

    echo; echo "== iCloud, iMessage, FaceTime, iPhone-Anrufe =="
    if ioreg -n en0 -r 2>/dev/null | grep -q '"IOBuiltin" = Yes'; then echo "OK   en0 ist 'built-in'"; else echo "FEHLT  en0 ist nicht 'built-in', Anmeldung kann scheitern"; fi
    echo "Seriennummer wurde pro Stick zufaellig erzeugt. Vor dem Anmelden pruefen auf"
    echo "  https://checkcoverage.apple.com  -> sie sollte dort UNGUELTIG sein."
    echo "Danach: Systemeinstellungen > Apple Account. iPhone-Anrufe am iPhone unter"
    echo "  Einstellungen > Apps > Telefon > Auf anderen Geraeten einschalten."

    echo; echo "== Xcode =="
    if xcode-select -p >/dev/null 2>&1; then
        echo "OK   Entwicklerwerkzeuge vorhanden"
    elif frage "Apples Command Line Tools installieren?"; then
        xcode-select --install
    fi
    echo "Verweigert der App Store Xcode, ist die neueste Version fuer macOS $(sw_vers -productVersion) zu neu."
    echo "  Passende aeltere Version: https://developer.apple.com/download/all/"
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then
    [ "$(uname)" = "Darwin" ] || fehler "Dieses Script laeuft nur in macOS."
    echo "== Bootpatch: ohne USB-Stick starten =="
    bootpatch
    pruefungen
    echo; read -r -p "Enter zum Schliessen"
fi
