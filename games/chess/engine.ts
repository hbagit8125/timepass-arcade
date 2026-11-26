// A small chess engine for the computer player. It has its own fast move
// generator (a "0x88" board) so it can look several moves ahead; the game
// itself uses chess.js for rules, and checks every move this engine picks.

import type { Difficulty } from "../types";

const WHITE = 8;
const BLACK = 16;
const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;

const KNIGHT_STEPS = [33, 31, 18, 14, -33, -31, -18, -14];
const KING_STEPS = [1, -1, 16, -16, 15, 17, -15, -17];
const BISHOP_DIRS = [15, 17, -15, -17];
const ROOK_DIRS = [1, -1, 16, -16];

// Move flags (bits 17+ of an encoded move).
const CAPTURE = 1, EN_PASSANT = 2, CASTLE = 4, DOUBLE = 8;

const encode = (from: number, to: number, promo = 0, flags = 0) => from | (to << 7) | (promo << 14) | (flags << 17);
const fromOf = (m: number) => m & 127;
const toOf = (m: number) => (m >> 7) & 127;
const promoOf = (m: number) => (m >> 14) & 7;
const flagsOf = (m: number) => m >> 17;

const offBoard = (sq: number) => (sq & 0x88) !== 0;

// Castling rights: 1 white king side, 2 white queen side, 4 black king side, 8 black queen side.
const CASTLE_MASK = new Uint8Array(128).fill(15);
CASTLE_MASK[4] = 12; // e1
CASTLE_MASK[7] = 14; // h1
CASTLE_MASK[0] = 13; // a1
CASTLE_MASK[116] = 3; // e8
CASTLE_MASK[119] = 11; // h8
CASTLE_MASK[112] = 7; // a8

const FILES = "abcdefgh";
const squareName = (sq: number) => FILES[sq & 7] + String((sq >> 4) + 1);
const squareIndex = (name: string) => (Number(name[1]) - 1) * 16 + FILES.indexOf(name[0]);

type Undo = { captured: number; castling: number; ep: number; half: number };

export class Position {
  board = new Int8Array(128);
  side = WHITE;
  castling = 0;
  ep = -1;
  half = 0;
  kings = [0, 0]; // [white, black]
  private undos: Undo[] = [];

  constructor(fen: string) {
    const [placement, side, castling, ep, half] = fen.split(" ");
    let rank = 7;
    let file = 0;
    for (const ch of placement) {
      if (ch === "/") {
        rank--;
        file = 0;
      } else if (/\d/.test(ch)) file += Number(ch);
      else {
        const colour = ch === ch.toUpperCase() ? WHITE : BLACK;
        const type = "pnbrqk".indexOf(ch.toLowerCase()) + 1;
        const sq = rank * 16 + file;
        this.board[sq] = type | colour;
        if (type === KING) this.kings[colour === WHITE ? 0 : 1] = sq;
        file++;
      }
    }
    this.side = side === "b" ? BLACK : WHITE;
    for (const [ch, bit] of [["K", 1], ["Q", 2], ["k", 4], ["q", 8]] as const) if (castling?.includes(ch)) this.castling |= bit;
    this.ep = ep && ep !== "-" ? squareIndex(ep) : -1;
    this.half = Number(half) || 0;
  }

  attacked(sq: number, by: number): boolean {
    const b = this.board;
    // Pawns
    if (by === WHITE) {
      if (!offBoard(sq - 15) && b[sq - 15] === (PAWN | WHITE)) return true;
      if (!offBoard(sq - 17) && b[sq - 17] === (PAWN | WHITE)) return true;
    } else {
      if (!offBoard(sq + 15) && b[sq + 15] === (PAWN | BLACK)) return true;
      if (!offBoard(sq + 17) && b[sq + 17] === (PAWN | BLACK)) return true;
    }
    for (const s of KNIGHT_STEPS) {
      const t = sq + s;
      if (!offBoard(t) && b[t] === (KNIGHT | by)) return true;
    }
    for (const s of KING_STEPS) {
      const t = sq + s;
      if (!offBoard(t) && b[t] === (KING | by)) return true;
    }
    for (const d of BISHOP_DIRS) {
      for (let t = sq + d; !offBoard(t); t += d) {
        const p = b[t];
        if (!p) continue;
        if (p === (BISHOP | by) || p === (QUEEN | by)) return true;
        break;
      }
    }
    for (const d of ROOK_DIRS) {
      for (let t = sq + d; !offBoard(t); t += d) {
        const p = b[t];
        if (!p) continue;
        if (p === (ROOK | by) || p === (QUEEN | by)) return true;
        break;
      }
    }
    return false;
  }

  inCheck(): boolean {
    return this.attacked(this.kings[this.side === WHITE ? 0 : 1], this.side ^ 24);
  }

  /** Pseudo-legal moves (may leave the king in check; make() reports that). */
  moves(capturesOnly = false): number[] {
    const out: number[] = [];
    const b = this.board;
    const us = this.side;
    const them = us ^ 24;
    const up = us === WHITE ? 16 : -16;
    const startRank = us === WHITE ? 1 : 6;
    const lastRank = us === WHITE ? 7 : 0;

    for (let sq = 0; sq < 128; sq++) {
      if (offBoard(sq)) {
        sq += 7;
        continue;
      }
      const p = b[sq];
      if (!p || (p & us) === 0) continue;
      const type = p & 7;

      if (type === PAWN) {
        const one = sq + up;
        const promoting = one >> 4 === lastRank;
        if (!offBoard(one) && !b[one] && (!capturesOnly || promoting)) {
          if (promoting) for (const pr of [QUEEN, ROOK, BISHOP, KNIGHT]) out.push(encode(sq, one, pr));
          else {
            out.push(encode(sq, one));
            const two = one + up;
            if (sq >> 4 === startRank && !b[two]) out.push(encode(sq, two, 0, DOUBLE));
          }
        }
        for (const side of [-1, 1]) {
          const t = one + side;
          if (offBoard(t)) continue;
          if (b[t] && b[t] & them) {
            if (promoting) for (const pr of [QUEEN, ROOK, BISHOP, KNIGHT]) out.push(encode(sq, t, pr, CAPTURE));
            else out.push(encode(sq, t, 0, CAPTURE));
          } else if (t === this.ep) out.push(encode(sq, t, 0, CAPTURE | EN_PASSANT));
        }
        continue;
      }

      if (type === KNIGHT || type === KING) {
        for (const s of type === KNIGHT ? KNIGHT_STEPS : KING_STEPS) {
          const t = sq + s;
          if (offBoard(t)) continue;
          const q = b[t];
          if (q & us) continue;
          if (q) out.push(encode(sq, t, 0, CAPTURE));
          else if (!capturesOnly) out.push(encode(sq, t));
        }
      } else {
        const dirs = type === BISHOP ? BISHOP_DIRS : type === ROOK ? ROOK_DIRS : KING_STEPS;
        for (const d of dirs) {
          for (let t = sq + d; !offBoard(t); t += d) {
            const q = b[t];
            if (q & us) break;
            if (q) {
              out.push(encode(sq, t, 0, CAPTURE));
              break;
            }
            if (!capturesOnly) out.push(encode(sq, t));
          }
        }
      }

      if (type === KING && !capturesOnly) {
        const home = us === WHITE ? 4 : 116;
        if (sq === home && !this.attacked(home, them)) {
          const [kingSide, queenSide] = us === WHITE ? [1, 2] : [4, 8];
          if (this.castling & kingSide && !b[home + 1] && !b[home + 2] && !this.attacked(home + 1, them) && !this.attacked(home + 2, them))
            out.push(encode(home, home + 2, 0, CASTLE));
          if (this.castling & queenSide && !b[home - 1] && !b[home - 2] && !b[home - 3] && !this.attacked(home - 1, them) && !this.attacked(home - 2, them))
            out.push(encode(home, home - 2, 0, CASTLE));
        }
      }
    }
    return out;
  }

  /** Plays a move. Returns false (and undoes it) if it leaves your own king in check. */
  make(m: number): boolean {
    const b = this.board;
    const from = fromOf(m);
    const to = toOf(m);
    const flags = flagsOf(m);
    const piece = b[from];
    const us = this.side;
    let captured = b[to];

    this.undos.push({ captured: 0, castling: this.castling, ep: this.ep, half: this.half });

    if (flags & EN_PASSANT) {
      const capSq = to + (us === WHITE ? -16 : 16);
      captured = b[capSq];
      b[capSq] = 0;
    }
    this.undos[this.undos.length - 1].captured = captured;

    const promo = promoOf(m);
    b[to] = promo ? promo | us : piece;
    b[from] = 0;

    if (flags & CASTLE) {
      if (to > from) {
        b[from + 1] = b[from + 3];
        b[from + 3] = 0;
      } else {
        b[from - 1] = b[from - 4];
        b[from - 4] = 0;
      }
    }
    if ((piece & 7) === KING) this.kings[us === WHITE ? 0 : 1] = to;

    this.ep = flags & DOUBLE ? from + (us === WHITE ? 16 : -16) : -1;
    this.castling &= CASTLE_MASK[from] & CASTLE_MASK[to];
    this.half = (piece & 7) === PAWN || captured ? 0 : this.half + 1;
    this.side = us ^ 24;

    if (this.attacked(this.kings[us === WHITE ? 0 : 1], this.side)) {
      this.unmake(m);
      return false;
    }
    return true;
  }

  unmake(m: number) {
    const b = this.board;
    const u = this.undos.pop()!;
    const from = fromOf(m);
    const to = toOf(m);
    const flags = flagsOf(m);
    this.side ^= 24;
    const us = this.side;
    const moved = promoOf(m) ? PAWN | us : b[to];
    b[from] = moved;
    if (flags & EN_PASSANT) {
      b[to] = 0;
      b[to + (us === WHITE ? -16 : 16)] = u.captured;
    } else b[to] = u.captured;
    if (flags & CASTLE) {
      if (to > from) {
        b[from + 3] = b[from + 1];
        b[from + 1] = 0;
      } else {
        b[from - 4] = b[from - 1];
        b[from - 1] = 0;
      }
    }
    if ((moved & 7) === KING) this.kings[us === WHITE ? 0 : 1] = from;
    this.castling = u.castling;
    this.ep = u.ep;
    this.half = u.half;
  }

  perft(depth: number): number {
    if (depth === 0) return 1;
    let n = 0;
    for (const m of this.moves()) {
      if (!this.make(m)) continue;
      n += this.perft(depth - 1);
      this.unmake(m);
    }
    return n;
  }
}

// ---- Evaluation --------------------------------------------------------
// Piece values and square tables in the style of the widely used
// "simplified evaluation function". Tables are from white's side, rank 8 first.

const VALUE = [0, 100, 320, 330, 500, 900, 0];

// prettier-ignore
const TABLES: number[][] = [
  [],
  [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5, 0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
  [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
  [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10, -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
  [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
  [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
  [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20],
];
// prettier-ignore
const KING_END = [-50,-40,-30,-20,-20,-30,-40,-50, -30,-20,-10,0,0,-10,-20,-30, -30,-10,20,30,30,20,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,20,30,30,20,-10,-30, -30,-30,0,0,0,0,-30,-30, -50,-30,-30,-30,-30,-30,-30,-50];

/** Score from the side to move's point of view, in hundredths of a pawn. */
function evaluate(pos: Position): number {
  const b = pos.board;
  let score = 0;
  let heavy = 0; // non-pawn, non-king material, to spot the endgame
  for (let sq = 0; sq < 128; sq++) {
    if (offBoard(sq)) {
      sq += 7;
      continue;
    }
    const p = b[sq];
    if (!p) continue;
    const t = p & 7;
    if (t !== PAWN && t !== KING) heavy += VALUE[t];
  }
  const endgame = heavy <= 1300;
  for (let sq = 0; sq < 128; sq++) {
    if (offBoard(sq)) {
      sq += 7;
      continue;
    }
    const p = b[sq];
    if (!p) continue;
    const t = p & 7;
    const white = (p & WHITE) !== 0;
    const rank = sq >> 4;
    const idx = (white ? 7 - rank : rank) * 8 + (sq & 7);
    const table = t === KING && endgame ? KING_END : TABLES[t];
    const v = VALUE[t] + table[idx];
    score += white ? v : -v;
  }
  return pos.side === WHITE ? score : -score;
}

// ---- Search ------------------------------------------------------------

const MATE = 100000;

type Search = { deadline: number; nodes: number; stopped: boolean; killers: number[][] };

function orderScore(pos: Position, m: number, best: number, killers: number[]): number {
  if (m === best) return 1e6;
  const flags = flagsOf(m);
  let s = 0;
  if (flags & CAPTURE) {
    const victim = flags & EN_PASSANT ? PAWN : pos.board[toOf(m)] & 7;
    const attacker = pos.board[fromOf(m)] & 7;
    s += 10000 + VALUE[victim] * 10 - VALUE[attacker];
  }
  if (promoOf(m)) s += 9000 + VALUE[promoOf(m)];
  if (killers.includes(m)) s += 5000;
  return s;
}

function sorted(pos: Position, moves: number[], best = -1, killers: number[] = []): number[] {
  const scored = moves.map((m) => [orderScore(pos, m, best, killers), m]);
  scored.sort((a, b) => b[0] - a[0]);
  return scored.map((x) => x[1]);
}

function quiesce(pos: Position, alpha: number, beta: number, s: Search, depth: number): number {
  if ((++s.nodes & 2047) === 0 && Date.now() > s.deadline) s.stopped = true;
  if (s.stopped) return 0;
  const standPat = evaluate(pos);
  if (standPat >= beta) return beta;
  if (standPat > alpha) alpha = standPat;
  if (depth > 6) return alpha;
  for (const m of sorted(pos, pos.moves(true))) {
    if (!pos.make(m)) continue;
    const score = -quiesce(pos, -beta, -alpha, s, depth + 1);
    pos.unmake(m);
    if (s.stopped) return 0;
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

function negamax(pos: Position, depth: number, alpha: number, beta: number, ply: number, s: Search): number {
  if ((++s.nodes & 2047) === 0 && Date.now() > s.deadline) s.stopped = true;
  if (s.stopped) return 0;
  if (pos.half >= 100) return 0;
  const check = pos.inCheck();
  if (check) depth++; // look a little further when in check
  if (depth <= 0) return quiesce(pos, alpha, beta, s, 0);

  const killers = (s.killers[ply] ??= []);
  let legal = 0;
  for (const m of sorted(pos, pos.moves(), -1, killers)) {
    if (!pos.make(m)) continue;
    legal++;
    const score = -negamax(pos, depth - 1, -beta, -alpha, ply + 1, s);
    pos.unmake(m);
    if (s.stopped) return 0;
    if (score >= beta) {
      if (!(flagsOf(m) & CAPTURE)) {
        killers.unshift(m);
        killers.length = Math.min(killers.length, 2);
      }
      return beta;
    }
    if (score > alpha) alpha = score;
  }
  if (legal === 0) return check ? -MATE + ply : 0;
  return alpha;
}

/** Scores every legal root move at the given depth (used for Easy). */
function rootScores(pos: Position, depth: number, s: Search): { move: number; score: number }[] {
  const out: { move: number; score: number }[] = [];
  for (const m of pos.moves()) {
    if (!pos.make(m)) continue;
    out.push({ move: m, score: -negamax(pos, depth - 1, -MATE - 1, MATE + 1, 1, s) });
    pos.unmake(m);
  }
  return out.sort((a, b) => b.score - a.score);
}

export type EngineMove = { from: string; to: string; promotion?: "q" | "r" | "b" | "n" };

const toEngineMove = (m: number): EngineMove => {
  const promo = promoOf(m);
  return {
    from: squareName(fromOf(m)),
    to: squareName(toOf(m)),
    ...(promo ? { promotion: (" pnbrq"[promo] as EngineMove["promotion"]) } : {}),
  };
};

const SETTINGS: Record<Difficulty, { maxDepth: number; ms: number }> = {
  easy: { maxDepth: 1, ms: 200 },
  normal: { maxDepth: 2, ms: 400 },
  hard: { maxDepth: 7, ms: 1300 },
};

/** The computer's move for a position given as FEN, or null if it has none. */
export function bestMove(fen: string, difficulty: Difficulty): EngineMove | null {
  const pos = new Position(fen);
  const { maxDepth, ms } = SETTINGS[difficulty];
  const s: Search = { deadline: Date.now() + ms, nodes: 0, stopped: false, killers: [] };

  if (difficulty === "easy") {
    const scored = rootScores(pos, 1, { ...s, deadline: Infinity });
    if (scored.length === 0) return null;
    // Often plays a reasonable move, sometimes a careless one.
    if (Math.random() < 0.25) return toEngineMove(scored[Math.floor(Math.random() * scored.length)].move);
    const good = scored.filter((x) => x.score >= scored[0].score - 120);
    return toEngineMove(good[Math.floor(Math.random() * good.length)].move);
  }

  // Shuffled first, so equally good moves are picked at random and games vary.
  let legalMoves = pos
    .moves()
    .filter((m) => {
      if (!pos.make(m)) return false;
      pos.unmake(m);
      return true;
    })
    .map((m) => [Math.random(), m])
    .sort((a, b) => a[0] - b[0])
    .map((x) => x[1]);
  if (legalMoves.length === 0) return null;

  let best = legalMoves[0];
  for (let depth = 1; depth <= maxDepth; depth++) {
    let alpha = -MATE - 1;
    let depthBest = -1;
    for (const m of sorted(pos, legalMoves, best)) {
      pos.make(m);
      const score = -negamax(pos, depth - 1, -MATE - 1, -alpha, 1, s);
      pos.unmake(m);
      if (s.stopped) break;
      if (score > alpha) {
        alpha = score;
        depthBest = m;
      }
    }
    if (s.stopped && depthBest === -1) break;
    if (depthBest !== -1) best = depthBest;
    if (s.stopped || alpha > MATE - 100) break;
    legalMoves = sorted(pos, legalMoves, best);
  }

  return toEngineMove(best);
}
