<#
  Baut auf dem Ziel-Laptop einen bootfähigen macOS-Installer-Stick mit OpenCore.
  Windows 10/11 x64, PowerShell 5.1 oder neuer.

  -MacOS 15        macOS-Version (13, 14 oder 15)
  -NurEfi          nur EFI bauen und prüfen, kein Stick wird angefasst
#>
param(
    [ValidateSet('13', '14', '15')][string]$MacOS = '15',
    [switch]$NurEfi,
    [string]$Arbeitsordner = "$env:SystemDrive\HackintoshStick"
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'   # macht Downloads in PowerShell 5.1 viel schneller

# Feste Versionen. Kexts holt OpCore Simplify selbst in der neuesten Version.
$OcsCommit = 'c499b563791720c739ab9f2a04e762116320f2e9'
$OcCommit = '5a5b1c948ce4aea29d4f0c5c2e1ba1ce0da26047'
$MacRecoverySha = '3023a9b4ca79a5255d93c00f25ab5df37e6f938b729b797d9ecea56184b17aff'
$PythonVersion = '3.12.10'
$PythonSha = '0eb85c2dfccccf1b17352de4c397f69194035b7d37149eacc16f1147d93de3b8'
$Versionen = @{
    '13' = @{ Darwin = 22; Board = 'Mac-B4831CEBD52A0C4C' }
    '14' = @{ Darwin = 23; Board = 'Mac-827FAC58A8FDFA22' }
    '15' = @{ Darwin = 24; Board = 'Mac-7BA5B2D9E42DDD94' }
}

function Schritt($Text) { Write-Host "`n>> $Text" -ForegroundColor Cyan }

function Hole-Datei($Url, $Ziel, $Sha) {
    if ($Sha -and (Test-Path $Ziel) -and (Get-FileHash $Ziel -Algorithm SHA256).Hash -eq $Sha) { return }
    Invoke-WebRequest -Uri $Url -OutFile $Ziel -UseBasicParsing
    if ($Sha -and (Get-FileHash $Ziel -Algorithm SHA256).Hash -ne $Sha) {
        Remove-Item $Ziel
        throw "Prüfsumme falsch: $Url"
    }
}

function Test-Voraussetzungen {
    if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') {
        throw 'Das ist ein ARM-Prozessor (z.B. Snapdragon). OpenCore geht nur auf Intel und AMD.'
    }
    if (Get-Command Get-BitLockerVolume -ErrorAction SilentlyContinue) {
        $bl = Get-BitLockerVolume -MountPoint $env:SystemDrive -ErrorAction SilentlyContinue
        if ($bl -and "$($bl.VolumeStatus)" -ne 'FullyDecrypted') {
            Write-Warning 'BitLocker ist aktiv. Sichere deinen Wiederherstellungsschlüssel, BEVOR du Secure Boot ausschaltest:'
            Write-Host '  https://account.microsoft.com/devices/recoverykey'
        }
    }
}

function Hole-Werkzeuge($Ordner) {
    New-Item -ItemType Directory -Force $Ordner | Out-Null
    $py = Join-Path $Ordner 'python\tools\python.exe'
    if (-not (Test-Path $py)) {
        Schritt "Lade portables Python $PythonVersion"
        $zip = Join-Path $Ordner 'python.zip'
        Hole-Datei "https://api.nuget.org/v3-flatcontainer/python/$PythonVersion/python.$PythonVersion.nupkg" $zip $PythonSha
        Expand-Archive $zip (Join-Path $Ordner 'python') -Force
    }
    $ocs = Join-Path $Ordner "OpCore-Simplify-$OcsCommit"
    if (-not (Test-Path (Join-Path $ocs 'OpCore-Simplify.py'))) {
        Schritt 'Lade OpCore Simplify'
        $zip = Join-Path $Ordner 'ocs.zip'
        Hole-Datei "https://codeload.github.com/lzhoang2801/OpCore-Simplify/zip/$OcsCommit" $zip
        Expand-Archive $zip $Ordner -Force
    }
    $rec = Join-Path $Ordner 'macrecovery.py'
    Hole-Datei "https://raw.githubusercontent.com/acidanthera/OpenCorePkg/$OcCommit/Utilities/macrecovery/macrecovery.py" $rec $MacRecoverySha
    return @{ Python = $py; Ocs = $ocs; Recovery = $rec }
}

function Hole-Recovery($Werkzeuge, $Ordner, $Version) {
    $ziel = Join-Path $Ordner "recovery-$Version"
    $fertig = Join-Path $ziel 'geprueft.txt'
    if (-not (Test-Path $fertig)) {
        Schritt "Lade macOS $Version direkt von Apple (ca. 700-900 MB)"
        if (Test-Path $ziel) { Remove-Item $ziel -Recurse -Force }
        # macrecovery prüft den Download gegen Apples Signatur.
        & $Werkzeuge.Python $Werkzeuge.Recovery -b $Versionen[$Version].Board -m 00000000000000000 -n BaseSystem -o $ziel download | Out-Host
        if ($LASTEXITCODE -ne 0) { throw 'macOS-Download fehlgeschlagen oder Signatur ungültig.' }
        Set-Content $fertig 'ok'
    }
    return $ziel
}

function Get-StickListe {
    @(Get-Disk | Where-Object {
            "$($_.BusType)" -eq 'USB' -and -not $_.IsBoot -and -not $_.IsSystem -and $_.Size -ge 3.5GB
        })
}

function Select-Stick {
    $sticks = Get-StickListe
    if ($sticks.Count -eq 0) { throw 'Kein passender USB-Stick gefunden (mindestens 4 GB).' }
    Write-Host ''
    foreach ($d in $sticks) {
        $lw = @(Get-Partition -DiskNumber $d.Number -ErrorAction SilentlyContinue |
                Where-Object { $_.DriveLetter } | ForEach-Object { "$($_.DriveLetter):" }) -join ' '
        Write-Host ("  [{0}] {1}  {2:N1} GB  {3}" -f $d.Number, $d.FriendlyName, ($d.Size / 1GB), $lw)
        if ($d.Size -gt 256GB) { Write-Warning "Datenträger $($d.Number) ist groß, das könnte eine externe Festplatte sein!" }
    }
    $nr = Read-Host "`nNummer des Sticks"
    $wahl = @($sticks | Where-Object { "$($_.Number)" -eq $nr.Trim() })
    if ($wahl.Count -ne 1) { throw 'Ungültige Nummer. Nichts wurde gelöscht.' }
    $wahl = $wahl[0]
    Write-Host "`nALLES auf '$($wahl.FriendlyName)' ($([math]::Round($wahl.Size / 1GB, 1)) GB) wird gelöscht." -ForegroundColor Red
    if ((Read-Host 'Zum Bestätigen LOESCHEN eintippen') -cne 'LOESCHEN') { throw 'Abgebrochen. Nichts wurde gelöscht.' }

    # Direkt vor dem Löschen prüfen, dass unter der Nummer noch derselbe Stick steckt.
    $jetzt = @(Get-StickListe | Where-Object { $_.Number -eq $wahl.Number })
    if ($jetzt.Count -ne 1 -or $jetzt[0].UniqueId -ne $wahl.UniqueId -or $jetzt[0].Size -ne $wahl.Size) {
        throw 'Der Datenträger hat sich geändert. Nichts wurde gelöscht.'
    }
    return $wahl
}

function Format-Stick($Disk) {
    Schritt 'Formatiere Stick'
    # FAT32 geht unter Windows nur bis 32 GB, 16 GB reichen locker.
    $mb = [int][math]::Min([math]::Floor($Disk.Size / 1MB) - 16, 16000)
    $skript = Join-Path $env:TEMP 'hackintosh-diskpart.txt'
    @("select disk $($Disk.Number)", 'clean', 'convert mbr noerr',
        "create partition primary size=$mb", 'format fs=fat32 quick label=OPENCORE', 'assign') |
        Set-Content $skript -Encoding ASCII
    & diskpart.exe /s $skript | Out-Host
    $code = $LASTEXITCODE
    Remove-Item $skript
    if ($code -ne 0) { throw "diskpart meldet Fehler $code." }
    foreach ($i in 1..20) {
        $p = Get-Partition -DiskNumber $Disk.Number -ErrorAction SilentlyContinue | Where-Object { $_.DriveLetter } | Select-Object -First 1
        if ($p) { return "$($p.DriveLetter):\" }
        Start-Sleep -Seconds 1
    }
    throw 'Der Stick hat keinen Laufwerksbuchstaben bekommen.'
}

function Copy-Geprueft($Quelle, $Ziel) {
    New-Item -ItemType Directory -Force $Ziel | Out-Null
    $wurzel = (Resolve-Path $Quelle).Path.TrimEnd('\', '/')
    foreach ($f in Get-ChildItem $wurzel -Recurse -File -Force) {
        $neu = Join-Path $Ziel $f.FullName.Substring($wurzel.Length + 1)
        New-Item -ItemType Directory -Force (Split-Path $neu) | Out-Null
        Copy-Item -LiteralPath $f.FullName -Destination $neu -Force
        if ((Get-FileHash -LiteralPath $f.FullName).Hash -ne (Get-FileHash -LiteralPath $neu).Hash) {
            throw "Kopierfehler, der Stick ist vermutlich defekt: $neu"
        }
    }
}

function Write-Stick($Wurzel, $EfiErgebnis, $Recovery) {
    Schritt 'Kopiere und prüfe Dateien'
    Copy-Geprueft (Join-Path $EfiErgebnis 'EFI') (Join-Path $Wurzel 'EFI')
    Copy-Geprueft $Recovery (Join-Path $Wurzel 'com.apple.recovery.boot')
    Copy-Item (Join-Path $EfiErgebnis 'hackintosh-info.json') $Wurzel -Force
    Copy-Item (Join-Path $PSScriptRoot 'Nach-Installation.command') $Wurzel -Force
}

function Start-Hauptprogramm {
    $ich = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
    if (-not $ich.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
        $a = "-NoProfile -ExecutionPolicy Bypass -NoExit -File `"$PSCommandPath`" -MacOS $MacOS -Arbeitsordner `"$Arbeitsordner`""
        if ($NurEfi) { $a += ' -NurEfi' }
        Start-Process powershell.exe -Verb RunAs -ArgumentList $a
        return
    }
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    [Console]::OutputEncoding = [Text.Encoding]::UTF8
    $env:PYTHONUTF8 = '1'

    Test-Voraussetzungen
    $w = Hole-Werkzeuge $Arbeitsordner

    Schritt 'Erkenne Hardware und baue die EFI (OpCore Simplify)'
    & $w.Python (Join-Path $PSScriptRoot 'efi_bauen.py') --ocs $w.Ocs --darwin $Versionen[$MacOS].Darwin | Out-Host
    if ($LASTEXITCODE -ne 0) { throw 'EFI-Bau abgebrochen, Grund siehe oben. Es wurde kein Stick angefasst.' }
    $ergebnis = Join-Path $w.Ocs 'Results'
    $info = Get-Content (Join-Path $ergebnis 'hackintosh-info.json') -Raw -Encoding UTF8 | ConvertFrom-Json

    if ($NurEfi) {
        Write-Host "`nEFI liegt in $ergebnis" -ForegroundColor Green
        return
    }
    $rec = Hole-Recovery $w $Arbeitsordner $MacOS
    $laufwerk = Format-Stick (Select-Stick)
    Write-Stick $laufwerk $ergebnis $rec

    Write-Host "`nFertig! Stick: $laufwerk" -ForegroundColor Green
    foreach ($b in $info.bios) { Write-Host "  BIOS: $b" }
    Write-Host @'

  1. Neustart, vom Stick booten (HP: F9, Lenovo/Dell: F12, Asus/Acer: Esc oder F12)
  2. Im OpenCore-Menü den Installer (Recovery / "dmg") wählen
  3. Festplattendienstprogramm: Ziel als APFS mit GUID löschen, dann macOS installieren
  4. Zwischendurch startet er mehrmals neu: immer Stick, dann "macOS Installer"
  5. In macOS auf dem Stick "Nach-Installation.command" doppelklicken
'@
}

# Beim Dot-Sourcing (Tests) nur die Funktionen laden.
if ($MyInvocation.InvocationName -ne '.') { Start-Hauptprogramm }
