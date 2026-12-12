import { Chess } from "./vendor/chess.js";
import { unlockAudio, play } from "./sounds.js";

const cfg = window.CHESSP4SS_CONFIG;
const $ = (id) => document.getElementById(id);
const FILES = "abcdefgh";
const MAX_PLIES = 240;

// ---------- screens ----------
function show(id) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === id));
}

// ---------- board rendering ----------
const boardEl = $("board");
let pieceEls = {}; // square -> element

function sqXY(sq) {
  return [FILES.indexOf(sq[0]), 8 - Number(sq[1])];
}
function placeEl(el, sq) {
  const [x, y] = sqXY(sq);
  el.style.transform = `translate(${x * 100}%, ${y * 100}%)`;
}
function pieceImg(color, type) {
  return `url(pieces/${color}${type.toUpperCase()}.svg)`;
}

function buildBoard(game) {
  boardEl.innerHTML = "";
  pieceEls = {};
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const sq = document.createElement("div");
      sq.className = "sq " + ((x + y) % 2 ? "d" : "l");
      sq.dataset.sq = FILES[x] + (8 - y);
      if (y === 7) sq.insertAdjacentHTML("beforeend", `<span class="coord f">${FILES[x]}</span>`);
      if (x === 0) sq.insertAdjacentHTML("beforeend", `<span class="coord r">${8 - y}</span>`);
      boardEl.appendChild(sq);
    }
  }
  for (const row of game.board()) {
    for (const p of row) {
      if (!p) continue;
      const el = document.createElement("div");
      el.className = "piece";
      el.style.backgroundImage = pieceImg(p.color, p.type);
      el.style.transition = "none";
      placeEl(el, p.square);
      boardEl.appendChild(el);
      pieceEls[p.square] = el;
    }
  }
  requestAnimationFrame(() => Object.values(pieceEls).forEach((el) => (el.style.transition = "")));
}

function movePiece(from, to) {
  const el = pieceEls[from];
  delete pieceEls[from];
  if (pieceEls[to]) pieceEls[to].remove();
  pieceEls[to] = el;
  el.style.zIndex = 2;
  placeEl(el, to);
  setTimeout(() => (el.style.zIndex = ""), 200);
}

function applyVisual(m, game) {
  if (m.flags.includes("e")) {
    const capSq = m.to[0] + m.from[1];
    pieceEls[capSq]?.remove();
    delete pieceEls[capSq];
  }
  movePiece(m.from, m.to);
  if (m.flags.includes("k") || m.flags.includes("q")) {
    const rank = m.from[1];
    const [rf, rt] = m.flags.includes("k") ? ["h", "f"] : ["a", "d"];
    movePiece(rf + rank, rt + rank);
  }
  if (m.promotion) pieceEls[m.to].style.backgroundImage = pieceImg(m.color, m.promotion);

  document.querySelectorAll(".sq.hl, .sq.check").forEach((s) => s.classList.remove("hl", "check"));
  boardEl.querySelector(`[data-sq="${m.from}"]`).classList.add("hl");
  boardEl.querySelector(`[data-sq="${m.to}"]`).classList.add("hl");
  if (game.inCheck()) {
    const kingSq = game.board().flat().find((p) => p && p.type === "k" && p.color === game.turn()).square;
    boardEl.querySelector(`[data-sq="${kingSq}"]`).classList.add("check");
  }

  if (game.isCheckmate() || game.inCheck()) play("check");
  else if (m.promotion) play("promote");
  else if (m.flags.includes("k") || m.flags.includes("q")) play("castle");
  else if (m.captured) play("capture");
  else play("move");
}

// ---------- bots ----------
const worker = new Worker(new URL("./bot-worker.js", import.meta.url), { type: "module" });
let reqId = 0;
function askBot(history, depth, noise) {
  const id = ++reqId;
  return new Promise((resolve) => {
    const onMsg = (e) => {
      if (e.data.id !== id) return;
      worker.removeEventListener("message", onMsg);
      resolve(e.data.move);
    };
    worker.addEventListener("message", onMsg);
    worker.postMessage({ id, history, depth, noise });
  });
}

const BOTS = [
  { name: "Turm.exe", depth: 3, noise: 0 },
  { name: "Springer.bin", depth: 2, noise: 60 },
  { name: "Stockfisch", depth: 3, noise: 15 },
  { name: "Bauernopfer", depth: 2, noise: 140 },
];

function materialScore(game) {
  const v = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  let s = 0;
  for (const p of game.board().flat()) if (p) s += p.color === "w" ? v[p.type] : -v[p.type];
  return s;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function playGame() {
  const game = new Chess();
  const shuffled = [...BOTS].sort(() => Math.random() - 0.5);
  // One bot always stronger than the other so games end decisively.
  const [a, b] = shuffled[0].depth >= shuffled[1].depth ? [shuffled[0], shuffled[1]] : [shuffled[1], shuffled[0]];
  const strongIsWhite = Math.random() < 0.5;
  const white = strongIsWhite ? a : { ...b, noise: Math.max(b.noise, 90) };
  const black = strongIsWhite ? { ...b, noise: Math.max(b.noise, 90) } : a;
  $("white-name").textContent = `${white.name} (Weiß)`;
  $("black-name").textContent = `${black.name} (Schwarz)`;
  $("result").classList.add("hidden");
  buildBoard(game);
  play("start");
  await sleep(600);

  const history = [];
  while (!game.isGameOver() && history.length < MAX_PLIES) {
    const bot = game.turn() === "w" ? white : black;
    const t0 = performance.now();
    const mv = await askBot(history, bot.depth, bot.noise);
    const wait = (sim.ready ? cfg.fastMoveDelayMs : cfg.moveDelayMs) - (performance.now() - t0);
    if (wait > 0) await sleep(wait);
    const m = game.move(mv);
    history.push(mv);
    applyVisual(m, game);
    $("move-count").textContent = `Zug ${Math.ceil(history.length / 2)}`;
  }

  let title, sub;
  if (game.isCheckmate()) {
    const winner = game.turn() === "w" ? black : white;
    title = "Schachmatt!";
    sub = `${winner.name} gewinnt`;
  } else {
    const mat = materialScore(game);
    const winner = mat > 0 ? white : mat < 0 ? black : a;
    title = `${winner.name} gewinnt`;
    sub = "nach Punkten";
  }
  await sleep(350);
  play("end");
  $("result-title").textContent = title;
  $("result-sub").textContent = sub;
  $("result").classList.remove("hidden");
}

// ---------- iOS 18 simulator (Appetize stream) ----------
const sim = { key: null, ready: false, iframe: null, onReady: null };

function setStatus(t) {
  $("status-text").textContent = t;
}
function markReady() {
  if (sim.ready) return;
  sim.ready = true;
  setStatus("iOS 18 Simulator bereit ✓");
  sim.onReady?.();
}

function startSim() {
  const params = new URLSearchParams(location.search);
  sim.key = params.get("key") || cfg.appetizePublicKey;
  if (!sim.key) {
    setStatus("Kein Simulator-Key (Demo)");
    return;
  }
  const device = params.get("device") || cfg.device;
  const os = params.get("os") || cfg.osVersion;
  const base = `https://appetize.io/embed/${encodeURIComponent(sim.key)}?device=${device}&osVersion=${os}&scale=auto&centered=both&toolbar=false`;

  const iframe = document.createElement("iframe");
  iframe.id = "appetize";
  iframe.className = "preload";
  iframe.allow = "autoplay; clipboard-read; clipboard-write";
  document.body.appendChild(iframe);
  sim.iframe = iframe;
  setStatus("Verbinde mit Simulator…");

  let sdkTimedOut = false;
  const fallback = () => {
    // Without the SDK: autoplay the embed and treat it as ready shortly after load.
    sdkTimedOut = true;
    iframe.onload = () => setTimeout(markReady, 4000);
    iframe.src = base + "&autoplay=true";
    setStatus("iOS 18 bootet…");
  };
  const timer = setTimeout(fallback, 12000);

  iframe.src = base;
  const s = document.createElement("script");
  s.src = "https://js.appetize.io/embed.js";
  s.onerror = () => { clearTimeout(timer); if (!sdkTimedOut) fallback(); };
  s.onload = async () => {
    try {
      const client = await window.appetize.getClient("#appetize");
      if (sdkTimedOut) return;
      clearTimeout(timer);
      client.on("queue", (q) => {
        if (q && q.type === "account") setStatus("Warte auf freien Simulator…");
        else if (q && q.position != null) setStatus(`Warteschlange: Platz ${q.position}`);
      });
      setStatus("iOS 18 bootet…");
      await client.startSession();
      markReady();
    } catch (err) {
      console.warn("Appetize SDK failed, falling back", err);
      clearTimeout(timer);
      if (!sdkTimedOut) fallback();
    }
  };
  document.head.appendChild(s);
}

function revealSim() {
  show("sim");
  if (sim.iframe) {
    sim.iframe.className = "";
    Object.assign(sim.iframe.style, { position: "fixed", inset: "0", width: "100%", height: "100%", border: "0", zIndex: 5 });
  } else {
    $("sim-missing").classList.remove("hidden");
  }
}

// ---------- flow ----------
async function run() {
  show("loading");
  for (;;) {
    await playGame();
    await sleep(2400);
    // Keep playing rematches until the simulator stream is up.
    if (!sim.key || sim.ready) break;
  }
  revealSim();
}

$("start").addEventListener("click", () => {
  unlockAudio();
  startSim();
  run();
});
$("again").addEventListener("click", () => {
  $("sim-missing").classList.add("hidden");
  run();
});
