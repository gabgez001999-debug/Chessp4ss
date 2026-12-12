// Bot search worker: negamax + alpha-beta over chess.js, kept off the main
// thread so board animations stay smooth on phones.
import { Chess } from "./vendor/chess.js";

const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const MATE = 100000;

// Piece-square tables from white's view, a8..h1 order (index = rank8 first).
const PST = {
  p: [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5,
      0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
  n: [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30,
      -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
  b: [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10,
      -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
  r: [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5,
      -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
  q: [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5,
      0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
  k: [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30,
      -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20],
};

let nodes = 0;
const FILES = "abcdefgh";
const sqName = (i) => FILES[i & 15] + (8 - (i >> 4));
// chess.js move flag bits
const CAPTURE = 2, EP = 8, PROMO = 16;

// Static eval from white's perspective, read straight off chess.js's 0x88
// board (index 0 = a8). In endgames the side ahead is rewarded for driving the
// enemy king to the edge and closing in with its own king, which is what lets
// a shallow search actually deliver mate.
function evaluate(game) {
  const b = game._board;
  let score = 0, nonPawn = 0, wk = 0, bk = 0;
  for (let i = 0; i < 120; i++) {
    if (i & 0x88) { i += 7; continue; }
    const p = b[i];
    if (!p) continue;
    const r = i >> 4, f = i & 15;
    const idx = p.color === "w" ? r * 8 + f : (7 - r) * 8 + f;
    const v = VAL[p.type] + PST[p.type][idx];
    score += p.color === "w" ? v : -v;
    if (p.type !== "p" && p.type !== "k") nonPawn += VAL[p.type];
    if (p.type === "k") (p.color === "w" ? (wk = i) : (bk = i));
  }
  if (nonPawn < 1600 && Math.abs(score) > 250) {
    const loser = score > 0 ? bk : wk;
    const lr = loser >> 4, lf = loser & 15;
    const centerDist = Math.max(3 - lr, lr - 4) + Math.max(3 - lf, lf - 4);
    const kingDist = Math.abs((wk >> 4) - (bk >> 4)) + Math.abs((wk & 15) - (bk & 15));
    const mopUp = centerDist * 14 + (14 - kingDist) * 7;
    score += score > 0 ? mopUp : -mopUp;
  }
  return score;
}

function moveScore(m) {
  let s = 0;
  if (m.captured) s += 10 * VAL[m.captured] - VAL[m.piece];
  if (m.flags & PROMO) s += VAL[m.promotion];
  return s;
}
const orderMoves = (moves) => moves.sort((a, b) => moveScore(b) - moveScore(a));

function negamax(game, depth, alpha, beta, ply) {
  nodes++;
  const moves = game._moves({ legal: true });
  if (moves.length === 0) return game.inCheck() ? -MATE + ply : 0;
  if (game.isInsufficientMaterial() || game.isThreefoldRepetition()) return 0;
  if (depth === 0) return quiesce(game, alpha, beta, 4);
  let best = -Infinity;
  for (const m of orderMoves(moves)) {
    game._makeMove(m);
    const score = -negamax(game, depth - 1, -beta, -alpha, ply + 1);
    game._undoMove();
    if (score > best) best = score;
    if (score > alpha) alpha = score;
    if (alpha >= beta) break;
  }
  return best;
}

// Captures-only extension so the bots don't hang pieces at the horizon.
function quiesce(game, alpha, beta, left) {
  nodes++;
  const e = evaluate(game);
  const stand = game.turn() === "w" ? e : -e;
  if (left === 0 || stand >= beta) return stand;
  if (stand > alpha) alpha = stand;
  const caps = orderMoves(game._moves({ legal: true }).filter((m) => m.flags & (CAPTURE | EP)));
  for (const m of caps) {
    game._makeMove(m);
    const score = -quiesce(game, -beta, -alpha, left - 1);
    game._undoMove();
    if (score >= beta) return score;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

function pickMove(game, depth, noise) {
  const moves = orderMoves(game._moves({ legal: true }));
  // Fewer pieces means fewer moves per node: search deeper there.
  const pieceCount = game.board().flat().filter(Boolean).length;
  if (pieceCount <= 10) depth += 1;
  if (pieceCount <= 5) depth += 1;

  let best = null, bestScore = -Infinity, alpha = -Infinity;
  for (const m of moves) {
    game._makeMove(m);
    // Noisy bots need exact scores for every root move, so no window cut there.
    let score = -negamax(game, depth - 1, -Infinity, noise ? Infinity : -alpha, 1);
    game._undoMove();
    if (noise && Math.abs(score) < MATE - 1000) score += (Math.random() - 0.5) * noise;
    if (score > bestScore) { bestScore = score; best = m; }
    if (!noise && score > alpha) alpha = score;
  }
  return best;
}

self.onmessage = (e) => {
  const { id, history, depth, noise } = e.data;
  const game = new Chess();
  for (const mv of history) game.move(mv);
  nodes = 0;
  const m = pickMove(game, depth, noise);
  self.postMessage({ id, move: { from: sqName(m.from), to: sqName(m.to), promotion: m.promotion }, nodes });
};
