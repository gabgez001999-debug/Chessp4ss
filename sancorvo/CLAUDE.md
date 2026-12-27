# San Corvo

Regel vom Besitzer, gilt immer und überall (Spiel, Cutscenes, Effekte):

**Dinge gehen nie durch andere Dinge.** Bei jedem Kontakt reagiert die Haut (Delle, Wackeln, Ausweichen) oder das Auto (Beule, Scherben), oder das Ding wird weggeschoben. Besonders auf Hände und Finger achten.

- `node tools/dev/t_pen.mjs` misst Durchdringungen im laufenden Spiel (Hände, Füße, Waffen, Körper, Autos, Kamera). Nach Änderungen an Figuren, Autos, Waffen oder Szenen laufen lassen; Grenze sind 2 cm.
- Körperoberflächen kommen aus `src/char/flesh.js` (aus dem Mesh gemessen), nicht aus geschätzten Abständen.
- Keine Markennamen, die Stadt heißt San Corvo. Alles muss auf einem iPhone 16 flüssig laufen.
- `lite/` ist die leichte Fassung für Browser ohne 3D (Nintendo Switch): nur Canvas 2D, klassische Skripte ohne Module, Sprachstand Safari 12, kein WebGL, kein WebAssembly, kein `<video>`. Die Regel gilt dort genauso: `node tools/lite/t_rule.mjs` und `node tools/lite/t_story.mjs` nach Änderungen laufen lassen. Bilder und Karten baut `tools/lite/` aus dem echten Spiel.
- Vor jedem Commit, der `src/`, `vendor/`, `css/` oder `lite/` ändert: `node tools/stamp.mjs` (schreibt die Fingerabdrücke der Module in `index.html`, damit nach einem Neuladen nie alte und neue Dateien gemischt laufen). Jeder Push geht sofort auf die Website.
- Ändert sich etwas an den Online-Paketen (`src/net/snap.js`, Ereignisse in `src/net/net.js`), `PROTO` in `src/net/net.js` erhöhen.
