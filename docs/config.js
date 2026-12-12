// Chessp4ss configuration.
//
// The iOS 18 simulator is streamed from Appetize.io, which runs Apple's real
// Xcode simulator runtimes on macOS hosts and streams them to any browser.
// Create a free account, upload any iOS .app build (zipped simulator build),
// and paste its public key here, or pass ?key=YOUR_KEY in the URL.
window.CHESSP4SS_CONFIG = {
  appetizePublicKey: "",
  device: "iphone16pro",
  osVersion: "18",
  // Minimum milliseconds between bot moves while the simulator is still booting.
  moveDelayMs: 650,
  // Move delay once the simulator is ready, so the game finishes quickly.
  fastMoveDelayMs: 140,
};
