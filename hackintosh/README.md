# macOS 15 Hackintosh-Stick

Baut einen bootfähigen Stick mit OpenCore und dem originalen macOS-Installer von Apple.
Die Hardware erkennt [OpCore Simplify](https://github.com/lzhoang2801/OpCore-Simplify) (BSD-3-Clause).
Es geht also jeder x86-Laptop, den OpCore Simplify für die gewählte macOS-Version unterstützt.

**Geht nicht:** macOS 27 (nur Apple Silicon) und Laptops mit ARM-Prozessor.

## Benutzung

Alles direkt auf dem Laptop, der macOS bekommen soll:

1. **Backup machen.** Der Stick wird gelöscht, bei der Installation später auch das Ziellaufwerk.
2. `Stick-Erstellen.bat` doppelklicken. Zum Löschen musst du `LOESCHEN` eintippen.
3. BIOS: Secure Boot aus, SATA-Modus auf AHCI (nicht RAID/RST/VMD). Vorher den BitLocker-Schlüssel sichern.
4. Vom Stick booten und macOS installieren. Dafür braucht der Laptop Internet.
5. In macOS auf dem Stick `Nach-Installation.command` starten. Danach bootet er ohne Stick.

Nur testen, ob die Hardware passt, ohne einen Stick anzufassen:

    powershell -ExecutionPolicy Bypass -File Stick-Erstellen.ps1 -NurEfi

Ältere Laptops: `-MacOS 14` oder `-MacOS 13`.

## Dateien

| Datei | Aufgabe |
|---|---|
| `Stick-Erstellen.bat` / `.ps1` | Downloads, Stick formatieren und beschreiben |
| `efi_bauen.py` | steuert OpCore Simplify ohne Menü und prüft die EFI |
| `Nach-Installation.command` | OpenCore auf die interne SSD, Treiber-Check, iCloud- und Xcode-Hinweise |

## Gut zu wissen

- Treiber lädt OpenCore bei jedem Boot, auch schon im Installer.
- Realtek-WLAN (RTL8852BE und Verwandte, z.B. HP 255 G10): `AirPort_RTW89` und der alte WLAN-Stack kommen
  automatisch in die EFI, ein Root-Patch ist nicht nötig. Der Treiber ist eine Vorabversion. Für die
  Installation selbst besser ein LAN-Kabel nehmen.
- **Startton:** kommt aus OpenCore, ist also bei jedem Start vor dem Menü zu hören. Bleibt es still, in der
  `config.plist` unter `UEFI > Audio` für `AudioOutMask` nacheinander 1, 2, 4 und 8 testen. Hängt der Start
  dort, `AudioSupport` auf `false` setzen.
- **Externer Monitor:** Das erste Apple-Logo erscheint auf dem Bildschirm, den das BIOS beim Einschalten
  benutzt. Monitor vorher anstecken, am besten per HDMI, und testweise mit zugeklapptem Deckel am Netzteil
  starten. Zeigt schon das HP-Logo nur intern, kann OpenCore das nicht ändern. Sobald macOS seinen
  Grafiktreiber geladen hat, übernimmt es den externen Monitor selbst.
- Vom Stick aus siehst du Text statt Logo (`-v`, zur Fehlersuche). Nach `Nach-Installation.command` kommt das Logo.
- Eigene Kexts in den Ordner `extra-kexts` neben dem Script legen, dann baut es sie mit ein. Beispiel:
  `RealtekBluetoothFirmware.kext` für Realtek-Bluetooth. Kexts laufen mit vollen Kernel-Rechten, also nur
  aus Quellen, denen du vertraust.
- iCloud, iMessage und FaceTime brauchen eine eigene Seriennummer. Sie wird pro Stick erzeugt. Den Stick
  deshalb nicht für mehrere Geräte benutzen und nicht weitergeben. Apple kann die Anmeldung trotzdem ablehnen.
- Bei `itlwm` steht dein WLAN-Passwort im Klartext auf dem Stick und nach dem Bootpatch auf der EFI-Partition.
- Rückgängig: Ordner `EFI-Backup-…` aus deinem Home-Ordner zurück auf die EFI-Partition kopieren.
