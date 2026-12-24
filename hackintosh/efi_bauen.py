#!/usr/bin/env python3
"""Steuert OpCore Simplify ohne Menue und baut eine OpenCore-EFI fuer diesen PC.

Standardantworten werden automatisch gegeben. Nur echte Entscheidungen
(z.B. welche von zwei Grafikkarten) landen beim Benutzer.
"""
import argparse
import importlib.util
import json
import os
import plistlib
import re
import shutil
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET


class Abbruch(Exception):
    pass


def lade_ocs(ordner):
    sys.path.insert(0, ordner)
    spec = importlib.util.spec_from_file_location("ocs", os.path.join(ordner, "OpCore-Simplify.py"))
    modul = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modul)
    return modul


AUDIO_LAYOUT = {"id": None}


def waehle_audio_layout(codec_layouts, bericht):
    """OpCore Simplify wuerfelt das Standard-Layout. Besser: eins vom selben Hersteller."""
    marke = bericht["Motherboard"]["Name"].split()[0].lower()
    for geraet in bericht.get("Sound", {}).values():
        layouts = codec_layouts.data.get(geraet.get("Device ID"))
        if layouts:
            passend = [l for l in layouts if re.search(r"\b{}\b".format(re.escape(marke)), l.comment.lower())]
            return (passend or layouts)[0].id
    return None


def antworte(self, prompt="Press Enter to continue..."):
    text = prompt.strip()
    if text.startswith("Enter the ID of the codec layout") and AUDIO_LAYOUT["id"] is not None:
        print("Audio-Layout: {} [automatisch]".format(AUDIO_LAYOUT["id"]))
        return str(AUDIO_LAYOUT["id"])
    if text.startswith("Press Enter") or "(default:" in text:
        print(text + " [automatisch]")
        return ""
    if text.startswith("Build EFI for UEFI?"):
        print(text + " [automatisch: yes]")
        return "yes"
    if text.startswith("Select a GPU combination"):
        print("Tipp: Bei Laptops fast immer nur die eingebaute Intel/AMD-Grafik nehmen, nicht NVIDIA.")
    try:
        return input(prompt)
    except EOFError:
        raise Abbruch("Eingabe noetig, aber keine Konsole da: " + text)


def kopf(self, text=None, width=68, resize=True):
    # Kein Bildschirm-Loeschen: Meldungen sollen lesbar bleiben.
    print("\n=== {} ===".format(text or self.script_name))


def beenden(self):
    raise Abbruch("OpCore Simplify hat abgebrochen. Der Grund steht direkt darueber.")


def wlan_profile_windows():
    """Liest gespeicherte WLANs als XML, das klappt in jeder Windows-Sprache."""
    ns = {"w": "http://www.microsoft.com/networking/WLAN/profile/v1"}
    profile = []
    with tempfile.TemporaryDirectory(prefix="ocs_") as tmp:
        subprocess.run(["netsh", "wlan", "export", "profile", "key=clear", "folder=" + tmp],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for name in sorted(os.listdir(tmp)):
            if name.lower().endswith(".xml"):
                eintrag = lies_wlan_xml(os.path.join(tmp, name), ns)
                if eintrag:
                    profile.append(eintrag)
    return profile


def lies_wlan_xml(pfad, ns=None):
    ns = ns or {"w": "http://www.microsoft.com/networking/WLAN/profile/v1"}
    wurzel = ET.parse(pfad).getroot()
    ssid = wurzel.findtext("w:SSIDConfig/w:SSID/w:name", namespaces=ns)
    key = wurzel.findtext(".//w:sharedKey/w:keyMaterial", namespaces=ns)
    return (ssid, key) if ssid and key else None


def waehle_wlan(self):
    profile = wlan_profile_windows() if os.name == "nt" else []
    if not profile:
        print("Keine gespeicherten WLANs gefunden.")
        return []
    print("\nDein WLAN laeuft ueber itlwm. Der Installer braucht Internet, deshalb kommt")
    print("EIN Netz samt Passwort im Klartext auf den Stick. Welches?")
    for i, (ssid, _) in enumerate(profile, 1):
        print("  {}. {}".format(i, ssid))
    print("  0. keins (dann LAN-Kabel oder USB-Adapter benutzen)")
    while True:
        wahl = input("Nummer: ").strip()
        if wahl.isdigit() and int(wahl) <= len(profile):
            return [profile[int(wahl) - 1]] if int(wahl) else []


def waehle_version(ocs, util, darwin, nativ, oclp):
    ziel = "{}.99.99".format(darwin)
    v = util.parse_darwin_version
    if v(nativ[0]) <= v(ziel) <= v(nativ[-1]):
        return ziel
    if oclp and v(oclp[-1]) <= v(ziel) <= v(oclp[0]):
        return ziel
    name = ocs.os_data.get_macos_name_by_darwin
    bereiche = ["{} bis {}".format(name(nativ[0]), name(nativ[-1]))]
    if oclp:
        bereiche.append("mit OCLP: {} bis {}".format(name(oclp[-1]), name(oclp[0])))
    raise Abbruch("{} laeuft auf dieser Hardware nicht. Moeglich: {}".format(name(ziel), "; ".join(bereiche)))


def oclp_nur_fuer_rtw89(hw, rtw89_ids):
    """Realtek-rtw89-WLAN laeuft allein ueber OpenCore-Kexts, ganz ohne Root-Patch."""
    noetig = [g for typ in ("GPU", "Network", "Sound", "Bluetooth")
              for g in hw.get(typ, {}).values() if g.get("OCLP Compatibility")]
    return bool(noetig) and all(g.get("Device ID") in rtw89_ids for g in noetig)


def lade_config(ordner):
    pfad = os.path.join(ordner, "EFI", "OC", "config.plist")
    with open(pfad, "rb") as f:
        return pfad, plistlib.load(f)


def richte_rtw89_ein(ordner):
    """Entfernt das Broadcom-Plugin und prueft den WLAN-Stapel laut README des Treibers."""
    pfad, cfg = lade_config(ordner)
    kexts = os.path.join(ordner, "EFI", "OC", "Kexts")
    brcm = "IO80211FamilyLegacy.kext/Contents/PlugIns/AirPortBrcmNIC.kext"
    cfg["Kernel"]["Add"] = [k for k in cfg["Kernel"]["Add"] if k["BundlePath"] != brcm]
    # OpCore Simplify laedt den Treiber vor dem WLAN-Stack, die README verlangt danach.
    treiber = [k for k in cfg["Kernel"]["Add"] if k["BundlePath"].startswith("AirPort_RTW89.kext")]
    treiber.sort(key=lambda k: len(k["BundlePath"]))
    rest = [k for k in cfg["Kernel"]["Add"] if k not in treiber]
    stelle = [k["BundlePath"] for k in rest].index("IO80211FamilyLegacy.kext") + 1 if any(
        k["BundlePath"] == "IO80211FamilyLegacy.kext" for k in rest) else len(rest)
    cfg["Kernel"]["Add"] = rest[:stelle] + treiber + rest[stelle:]
    shutil.rmtree(os.path.join(kexts, *brcm.split("/")), ignore_errors=True)
    with open(pfad, "wb") as f:
        plistlib.dump(cfg, f)

    folge = [k["BundlePath"] for k in cfg["Kernel"]["Add"] if k["Enabled"]]
    soll = ["Lilu.kext", "IOSkywalkFamily.kext", "IO80211FamilyLegacy.kext", "AirPort_RTW89.kext",
            "AirPort_RTW89.kext/Contents/PlugIns/AirPortRTW89Front.kext"]
    fehlt = [k for k in soll + ["AMFIPass.kext"] if k not in folge]
    if fehlt:
        raise Abbruch("WLAN-Treiber unvollstaendig, es fehlt: " + ", ".join(fehlt))
    if [folge.index(k) for k in soll] != sorted(folge.index(k) for k in soll):
        raise Abbruch("WLAN-Kexts stehen in falscher Reihenfolge.")
    if not any(b["Enabled"] and b["Identifier"] == "com.apple.iokit.IOSkywalkFamily" and b["Strategy"] == "Exclude"
               for b in cfg["Kernel"]["Block"]):
        raise Abbruch("Die Sperre fuer Apples IOSkywalkFamily fehlt.")
    if cfg["Misc"]["Security"]["SecureBootModel"] != "Disabled":
        raise Abbruch("SecureBootModel muss fuer dieses WLAN auf Disabled stehen.")


def audio_pfad(hw):
    """PCI-Pfad des Controllers mit den Lautsprechern (nicht HDMI-Audio)."""
    for codec in hw.get("Sound", {}).values():
        controller = codec.get("Controller Device ID")
        if not controller or not codec.get("Audio Endpoints"):
            continue
        for geraet in hw.get("System Devices", {}).values():
            if geraet.get("Device ID") == controller and geraet.get("PCI Path"):
                return geraet["PCI Path"]
    return ""


def richte_chime_ein(ordner, oc_quelle, hw):
    """Startton. OpCore Simplify raeumt Treiber und Sounddatei weg, also neu kopieren."""
    oc = os.path.join(ordner, "EFI", "OC")
    treiber = os.path.join(oc_quelle, "Drivers", "AudioDxe.efi")
    sounds = os.path.join(oc_quelle, "Resources", "Audio")
    ton = [f for f in (os.listdir(sounds) if os.path.isdir(sounds) else [])
           if f.startswith("OCEFIAudio_VoiceOver_Boot.")]
    if not os.path.isfile(treiber) or not ton:
        print("HINWEIS: Startton-Dateien fehlen im OpenCore-Paket, der Chime bleibt aus.")
        return False
    shutil.copy(treiber, os.path.join(oc, "Drivers"))
    os.makedirs(os.path.join(oc, "Resources", "Audio"), exist_ok=True)
    for f in ton:
        shutil.copy(os.path.join(sounds, f), os.path.join(oc, "Resources", "Audio"))

    pfad, cfg = lade_config(ordner)
    cfg["UEFI"]["ConnectDrivers"] = True
    cfg["UEFI"]["Drivers"].append({"Arguments": "", "Comment": "Startton", "Enabled": True,
                                   "HideVerbose": False, "LoadEarly": False, "Path": "AudioDxe.efi"})
    # Leerer Pfad = erster Controller; -1 = alle Ausgaenge, da der Lautsprecher-Pin unbekannt ist.
    cfg["UEFI"]["Audio"].update({"AudioSupport": True, "AudioDevice": audio_pfad(hw), "AudioCodec": 0,
                                 "AudioOutMask": -1, "PlayChime": "Enabled"})
    with open(pfad, "wb") as f:
        plistlib.dump(cfg, f)
    return True


def richte_anzeige_ein(ordner):
    """Logo auf dem Bildschirm, den das BIOS als Konsole anbietet, in dessen voller Aufloesung."""
    pfad, cfg = lade_config(ordner)
    cfg["UEFI"]["Output"].update({"ProvideConsoleGop": True, "Resolution": "Max", "UIScale": 0})
    with open(pfad, "wb") as f:
        plistlib.dump(cfg, f)


def extra_kexts(ordner, quelle, darwin):
    """Nimmt Kexts auf, die der Benutzer selbst in extra-kexts gelegt hat."""
    if not os.path.isdir(quelle):
        return []
    pfad, cfg = lade_config(ordner)
    vorhanden = {k["BundlePath"] for k in cfg["Kernel"]["Add"]}
    neu = []
    for name in sorted(os.listdir(quelle)):
        plist = os.path.join(quelle, name, "Contents", "Info.plist")
        if not name.endswith(".kext") or not os.path.isfile(plist) or name in vorhanden:
            continue
        with open(plist, "rb") as f:
            exe = plistlib.load(f).get("CFBundleExecutable", "")
        exe = "Contents/MacOS/" + exe if exe else ""
        if exe and not os.path.isfile(os.path.join(quelle, name, exe)):
            exe = ""
        shutil.copytree(os.path.join(quelle, name), os.path.join(ordner, "EFI", "OC", "Kexts", name))
        cfg["Kernel"]["Add"].append({
            "Arch": "x86_64", "BundlePath": name, "Comment": "extra-kexts", "Enabled": True,
            "ExecutablePath": exe, "MaxKernel": "{}.99.99".format(darwin), "MinKernel": "{}.0.0".format(darwin),
            "PlistPath": "Contents/Info.plist"})
        neu.append(name)
    if neu:
        with open(pfad, "wb") as f:
            plistlib.dump(cfg, f)
        print("Eigene Kexts aufgenommen: " + ", ".join(neu))
    return neu


def pruefe_efi(ordner):
    """Alles, was die config.plist laden will, muss auch wirklich da sein."""
    oc = os.path.join(ordner, "EFI", "OC")
    with open(os.path.join(oc, "config.plist"), "rb") as f:
        cfg = plistlib.load(f)
    soll = [os.path.join(ordner, "EFI", "BOOT", "BOOTx64.efi"), os.path.join(oc, "OpenCore.efi")]
    soll += [os.path.join(oc, "Drivers", d["Path"]) for d in cfg["UEFI"]["Drivers"] if d["Enabled"]]
    soll += [os.path.join(oc, "ACPI", a["Path"]) for a in cfg["ACPI"]["Add"] if a["Enabled"]]
    for k in cfg["Kernel"]["Add"]:
        if k["Enabled"]:
            basis = os.path.join(oc, "Kexts", k["BundlePath"])
            soll.append(os.path.join(basis, k["PlistPath"]))
            if k["ExecutablePath"]:
                soll.append(os.path.join(basis, k["ExecutablePath"]))
    fehlt = [p for p in soll if not os.path.isfile(p)]
    if fehlt:
        raise Abbruch("Unvollstaendige EFI, es fehlen:\n  " + "\n  ".join(fehlt))
    kexte = {k["BundlePath"].split("/")[0] for k in cfg["Kernel"]["Add"]}
    if not {"Lilu.kext", "VirtualSMC.kext"} <= kexte:
        raise Abbruch("Lilu oder VirtualSMC fehlt, damit bootet macOS nicht.")
    if cfg["PlatformInfo"]["Generic"]["SystemSerialNumber"].startswith("A0000"):
        print("WARNUNG: keine Seriennummer erzeugt, iCloud/iMessage/FaceTime werden so nicht gehen.")
    return cfg, sorted(kexte)


def baue(ocs, args):
    from Scripts.datasets import codec_layouts, kext_data, pci_data
    o = ocs.OCPE()
    if args.bericht:
        ok, fehler, _, bericht = o.v.validate_report(args.bericht)
        if not ok:
            raise Abbruch("Hardware-Bericht ungueltig: " + "; ".join(fehler))
        if args.acpi:
            o.ac.read_acpi_tables(args.acpi)
    else:
        sniffer = o.o.gather_hardware_sniffer()
        if not sniffer:
            raise Abbruch("Hardware-Erkennung geht nur unter Windows.")
        ziel = os.path.join(args.ocs, "SysReport")
        print("Lese Hardware aus, das dauert einen Moment...")
        ausgabe = o.r.run({"args": [sniffer, "-e", "-o", ziel]})
        if ausgabe[-1] != 0:
            raise Abbruch("Hardware Sniffer meldet Fehler {}: {}".format(ausgabe[-1], ausgabe[1]))
        ok, fehler, _, bericht = o.v.validate_report(os.path.join(ziel, "Report.json"))
        if not ok:
            raise Abbruch("Hardware-Bericht ungueltig: " + "; ".join(fehler))
        o.ac.read_acpi_tables(os.path.join(ziel, "ACPI"))
    if not o.ac.ensure_dsdt():
        raise Abbruch("Keine ACPI-Tabellen (DSDT) gelesen. Script als Administrator starten.")

    bericht, nativ, oclp_bereich, _ = o.c.check_compatibility(bericht)
    AUDIO_LAYOUT["id"] = waehle_audio_layout(codec_layouts, bericht)
    version = waehle_version(ocs, o.u, args.darwin, nativ, oclp_bereich)
    hw, deaktiviert, oclp = o.h.hardware_customization(bericht, version)
    modell = o.s.select_smbios_model(hw, version)
    o.ac.select_acpi_patches(hw, deaktiviert)
    oclp = o.k.select_required_kexts(hw, version, oclp, o.ac.patches)
    o.s.smbios_specific_options(hw, modell, version, o.ac.patches, o.k)
    rtw89 = o.k.kexts[kext_data.kext_index_by_name["AirPort_RTW89"]].checked
    root_patch = bool(oclp) and not (rtw89 and oclp_nur_fuer_rtw89(hw, pci_data.rtw89WiFiIDs))
    eigene = os.path.join(os.path.dirname(os.path.abspath(__file__)), "extra-kexts")
    if os.path.isdir(os.path.join(eigene, "RealtekBluetoothFirmware.kext")):
        o.k.check_kext(kext_data.kext_index_by_name["BlueToolFixup"], version, False)
    if root_patch and not o.show_oclp_warning(version):
        raise Abbruch("Ohne OpenCore Legacy Patcher geht {} hier nicht.".format(
            ocs.os_data.get_macos_name_by_darwin(version)))

    # Fehlende AMD-Kernelpatches wuerde OpCore Simplify still ignorieren.
    original = o.co.g.get_kernel_patches

    def patches_oder_abbruch(name, url):
        ergebnis = original(name, url)
        if not ergebnis:
            raise Abbruch("Kernel-Patches '{}' konnten nicht geladen werden. Internet pruefen.".format(name))
        return ergebnis
    o.co.g.get_kernel_patches = patches_oder_abbruch

    o.o.gather_bootloader_kexts(o.k.kexts, version)
    o.build_opencore_efi(hw, deaktiviert, modell, version, oclp)
    if rtw89:
        richte_rtw89_ein(o.result_dir)
    extra_kexts(o.result_dir, eigene, args.darwin)
    chime = richte_chime_ein(o.result_dir, os.path.join(o.k.ock_files_dir, "OpenCorePkg", "EFI", "OC"), hw)
    richte_anzeige_ein(o.result_dir)
    cfg, kexte = pruefe_efi(o.result_dir)

    if hw["Motherboard"]["Platform"] == "Laptop" and not any(k.startswith("Voodoo") for k in kexte):
        print("WARNUNG: kein Treiber fuer Tastatur/Touchpad erkannt. Halte USB-Tastatur und -Maus bereit.")

    info = {
        "geraet": hw["Motherboard"]["Name"],
        "macos": ocs.os_data.get_macos_name_by_darwin(version),
        "smbios": modell,
        "oclp_noetig": root_patch,
        "wlan_rtw89": rtw89,
        "chime": chime,
        "deaktiviert": sorted(deaktiviert),
        "bios": o.check_bios_requirements(bericht, hw),
        "kexts": kexte,
        "boot_args": cfg["NVRAM"]["Add"]["7C436110-AB2A-4BBB-A880-FE41995C9F82"]["boot-args"],
    }
    with open(os.path.join(o.result_dir, "hackintosh-info.json"), "w", encoding="utf-8") as f:
        json.dump(info, f, indent=2, ensure_ascii=False)
    print("\nEFI fertig fuer {geraet}: {macos}, {smbios}".format(**info))
    if rtw89:
        print("WLAN: Realtek-Treiber samt altem WLAN-Stack ist drin, kein Root-Patch noetig.")
        print("      Ob er schon im Installer laeuft, ist unklar: LAN-Kabel oder USB-Tethering bereithalten.")
    if deaktiviert:
        print("Unter macOS NICHT nutzbar:\n  - " + "\n  - ".join(info["deaktiviert"]))
    return info


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--ocs", required=True, help="Ordner von OpCore Simplify")
    p.add_argument("--darwin", type=int, default=24, help="24 = macOS 15")
    p.add_argument("--bericht", help="vorhandene Report.json statt eigener Erkennung")
    p.add_argument("--acpi", help="Ordner mit ACPI-Tabellen zu --bericht")
    args = p.parse_args()
    args.ocs = os.path.abspath(args.ocs)

    ocs = lade_ocs(args.ocs)
    from Scripts import utils, wifi_profile_extractor
    utils.Utils.request_input = antworte
    utils.Utils.head = kopf
    utils.Utils.exit_program = beenden
    utils.Utils.adjust_window_size = lambda self, content="": None
    wifi_profile_extractor.WifiProfileExtractor.get_profiles = waehle_wlan
    try:
        baue(ocs, args)
    except Abbruch as e:
        print("\nABBRUCH: {}".format(e))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
