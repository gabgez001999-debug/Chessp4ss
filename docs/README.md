# Chessp4ss

Static site: press **Start**, two bots play chess (with board sounds) while an
iOS 18 simulator session boots in the background. When the game ends in mate
(or on points) and the simulator is ready, the simulator takes over the screen.
Works in any modern browser: iPhone, iPad, Android, PC, Mac.

## How the simulator part works

Apple's iOS Simulator runtime only runs on macOS, so it can't execute inside a
browser. Chessp4ss streams it instead from [Appetize.io](https://appetize.io),
which runs Apple's real Xcode simulator runtimes on Mac hosts.

1. Make a free Appetize account.
2. Upload any iOS simulator build (`.app`, zipped).
3. Put its public key in `config.js` (`appetizePublicKey`), or open the site
   with `?key=YOUR_KEY`. Optional: `&device=ipadpro129&os=18`.

Without a key the chess loading screen still runs and ends on a setup card.
While the game is running, the simulator boots; if the game ends first, the bots
play a rematch until the stream is ready.

## Run locally

```sh
cd docs && python3 -m http.server 8000
# open http://localhost:8000
```

## Credits

- Chess rules: [chess.js](https://github.com/jhlywa/chess.js), BSD-2-Clause (`vendor/chess.js.LICENSE`)
- Pieces: cburnett set by Colin M.L. Burnett, CC BY-SA 3.0 / GPLv2+
- Sounds: synthesized with WebAudio in `sounds.js`
