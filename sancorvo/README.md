# San Corvo

Eine offene Stadt am Meer: laufen, fahren, schwimmen, schießen, telefonieren, allein oder online mit bis zu 8 Leuten. Läuft im Browser auf dem iPhone, auf Mac und PC, und als eigenes Programm unter Windows.

**Spielen:** https://gabgez001999-debug.github.io/Chessp4ss/sancorvo/

Auf dem iPhone: Seite in Safari öffnen, „Teilen“, „Zum Home-Bildschirm“. Dann startet das Spiel im Vollbild wie eine App.

## Was es gibt

- **Geschichte** mit Intro und drei Missionen, vertonten Dialogen und Zwischenszenen
- **Freie Fahrt**: Verkehr, Passanten, Polizei mit Fahndungssternen, Tag, Nacht und Regen
- **Online**: Räume mit Code oder Link, bis zu 8 Spieler, Handy und Gesten sieht jeder, Mikrofon mit Raumklang
- **Online-Aufträge**: Rennen (3 Strecken), Geldtransporter, Hafenwache, Paketjagd. Gehen auch allein
- **Waffen Walter**: Waffen, Munition und Weste kaufen. Auf der Karte das „W“
- **Deine Figur**: Aussehen und Name ändern
- **Dashcam**, die Bild und Ton aufnimmt, und ein **Handy** mit Kamera, Galerie, Nachrichten und Taxi

## Steuerung

| | Tastatur und Maus | Gamepad |
|---|---|---|
| Laufen, fahren | W A S D | linker Stick, im Auto RT und LT |
| Umsehen | Maus | rechter Stick |
| Rennen | Umschalt | linken Stick drücken |
| Springen, klettern, auftauchen | Leertaste | A |
| Ein- und aussteigen, benutzen | F oder E | Y |
| Schlagen, schießen | linke Maustaste | RT oder B |
| Zielen | rechte Maustaste | LT |
| Nachladen | R | X |
| Waffe wechseln | Mausrad, 1–8 | LB |
| Handbremse | Leertaste | RB |
| Hupe, Sirene | H | Steuerkreuz rechts |
| Radio | T | Steuerkreuz links |
| Licht | L | Steuerkreuz unten |
| Karte | M | Steuerkreuz oben |
| Kamera, Dashcam-Ansicht | V | Ansicht-Taste |
| Nach hinten sehen | C | rechten Stick drücken |
| Dashcam-Aufnahme an, aus | K | |
| Handy | N, dann Pfeile, Enter, Rücktaste | |
| Abtauchen | X | |
| Online: Worte und Gesten | B | |
| Online: Mikrofon | J | |
| Online: beim Auftrag mitmachen | Enter | LB |
| Pause | Esc oder P | Menü-Taste |
| Vollbild (Windows-Version) | F11 oder Alt+Enter | |

**Auf dem Handy:** Links laufen, rechts umsehen. Den Stick ganz durchdrücken heißt rennen. Im Auto links lenken, rechts Gas und Bremse. Tippe auf das Radar für die Karte und auf die Waffe zum Wechseln.

## Zusammen spielen

1. Im Menü auf **Online**, Raum erstellen, Link oder Code an die anderen schicken.
2. Der Gastgeber stellt Uhrzeit, Wetter, Verkehr und Polizei ein und ob Spieler sich gegenseitig treffen können.
3. Unter **Aufträge** kann jeder einen Auftrag starten, die anderen bekommen eine Einladung.

Gut zu wissen:

- **Alle brauchen dieselbe Version.** Nach einem Update einmal die Seite neu laden. Das Spiel sagt Bescheid, wenn jemand eine alte hat.
- **Das Mikrofon ist am Anfang immer aus.** Beim ersten Einschalten fragt der Browser um Erlaubnis. Nah klingt normal, weit weg wie Funk. Es geht nur bei direkter Verbindung und landet nie in Aufnahmen. Einzelne Leute lassen sich unter „Raum und Mitspieler“ stumm schalten.
- Die Geräte reden direkt miteinander. **Mitspieler können deshalb technisch deine IP-Adresse sehen.** Gib Codes nur Leuten, die du kennst.

## Windows-Version

`SanCorvo.exe` (Windows 10 und 11) enthält das ganze Spiel in einer Datei, ohne Installation. Sie ist nicht signiert, deshalb warnt Windows beim ersten Start: **„Weitere Informationen“**, dann **„Trotzdem ausführen“**.

Spielstände liegen in `%AppData%\San Corvo`. Online spielt die EXE mit der Website zusammen, wenn beide dieselbe Version haben.

Auf dem Mac läuft die EXE nicht, dort einfach die Website nehmen.

## Selbst bauen

Das Spiel braucht keinen Build-Schritt: reine ES-Module, jeder Webserver reicht.

```bash
cd sancorvo && python3 -m http.server 8000     # http://localhost:8000
node tools/stamp.mjs                           # vor jedem Commit: Fingerabdrücke der Module in index.html
bash pc/build.sh                               # Windows-EXE, braucht nur Go
```

Figuren, Autos, Töne und Stimmen entstehen aus den Skripten in `tools/`:

| Skript | macht |
|---|---|
| `one.sh <figur>` | eine Figur samt Stufen für die Ferne und glatter Kleidung an den Gelenken |
| `car1.sh <auto>` | ein Auto |
| `build_anims.py` | Bewegungen aus Motion Capture |
| `build_grips.mjs` | Finger an Waffen, Handy, Lenkrad, ausgerechnet auf der echten Haut |
| `board_fit.mjs` | Ein- und Aussteigen, bis kein Körperteil mehr Blech berührt |
| `build_voices.py`, `build_sfx.py`, `build_music.py` | Stimmen, Geräusche, Musik |

### Dinge gehen nie durch andere Dinge

Das ist die oberste Regel im Spiel. Gemessen wird sie auf der echten Oberfläche der Figuren, Grenze sind 2 cm:

```bash
node tools/dev/t_pen.mjs       # Hände, Füße, Waffen, Körper, Autos, Kamera im laufenden Spiel
node tools/dev/t_board.mjs     # Ein- und Aussteigen, jedes Auto, beide Seiten
node tools/dev/t_tel.mjs       # Handy in der Hand
node tools/dev/t_grip.mjs      # Finger an allem, was man hält
node tools/dev/t_bot.mjs m1    # ein Bot spielt eine Mission durch
```

## Mitwirkende

San Corvo ist erfunden. Alle Figuren, Firmen und Autos auch.

- **Figuren:** MakeHuman (CC0)
- **Bewegungen:** The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217. BVH-Fassung von Bruce Hahne
- **3D:** [three.js](https://threejs.org) (MIT) · **Physik:** [Rapier](https://rapier.rs) (Apache 2.0), Lizenztexte in `vendor/`
- **Stimmen:** vom Computer gesprochen mit Supertonic (Supertone Inc.) über sherpa-onnx (Apache 2.0)
- **Instrumente:** FluidR3 GM (MIT)
- **Schriften:** Bungee, Barlow Condensed (SIL Open Font License)
- **Windows-Fenster:** go-webview2 (MIT)
