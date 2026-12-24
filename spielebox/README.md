# Spielebox

Spieleseite für den Fernseher, gesteuert mit den Zifferntasten der Fernbedienung.
Statisch: `index.html` auf einem beliebigen Webserver öffnen (nicht per Doppelklick, sonst lädt der Browser keine Sounds).

| Taste | Im Auto | Zu Fuß |
|---|---|---|
| 2 / 8 | Gas / Rückwärts | Hoch / runter schauen |
| 4 / 6 | Links / Rechts | Links / rechts schauen |
| 5 | Bremse | Springen |
| 3 | Handbremse | Hand, Pistole, Hammer |
| 1 | – | Gegenstand fallen lassen |
| 7 / 9 | Hupe / Kamera | – |
| 0 | Aussteigen | Einsteigen |
| Pfeile | Umschauen | Gehen, auch seitlich |
| OK | Auto umdrehen | Auspacken, nehmen, benutzen, schießen, schlagen |
| Zurück | Pause | Pause |

## Bauen

    npm install
    npm run build     # src/ -> app.js
    npm start         # http://localhost:8080

## Aufbau

- `src/physics.js` Starrkörper, Kontakte, Hindernisraster
- `src/car.js` Federung, Reifen, Getriebe, Verformung, Verkehr
- `src/world.js` Gelände, Straßen, Stadt, Rampen, Teststrecke
- `src/hands.js` Hände, Werkzeuge, Animationen, Cockpit
- `src/drops.js` Fallschirmkisten, `src/main.js` Ablauf, Regeln, Anzeige

## Quellen

- Motor, Schaltung, Reifen, Crash: [TORCS](https://torcs.sourceforge.net), GPL-2+
- Waffe, Schritte, Metall, Explosion: [OpenArena](https://openarena.ws), GPL-2+
- [three.js](https://threejs.org), MIT · Schrift Barlow Condensed, SIL OFL 1.1

Die Sounds wurden gekürzt und umgewandelt. Durch sie gilt für die Weitergabe dieses Ordners die GPL (Version 2 oder neuer).

## Missionen

Menüpunkt 1. Fünf Kapitel, der Fortschritt liegt im Browser (`spielebox.kapitel`). In Zwischenszenen: OK springt zur nächsten Einstellung, 0 überspringt die Szene, Zurück pausiert.

- `src/story.js`: Kapitel, Dialoge, spielbare Abschnitte, Gegner. Ein Abschnitt hat `start`, `tick` (true = geschafft) und `aus` (Text = gescheitert).
- `src/cutscene.js`: Filmregie. Eine Einstellung hat `cam`, `sagt` oder `t` (Dauer), dazu wahlweise `tu`, `lauf`, `slow`, `titel`, `ab`.
- `src/people.js`: Figuren mit Posen, Gang, Mimik und Lippenbewegung.
- Musik und Klingeln erzeugt `src/audio.js` live. Die Stimmen kommen aus der Sprachausgabe des Geräts, ohne deutsche Stimme gibt es Gemurmel und Untertitel.
