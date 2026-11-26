import type { Difficulty } from "../types";

// Board: 15 × 15 cells. Colours: 0 red (top left), 1 green (top right),
// 2 yellow (bottom right), 3 blue (bottom left). Play runs clockwise.

type Cell = [number, number];

/** The shared 52-square loop, starting at red's start square. */
export const TRACK: Cell[] = [
  [1, 6], [2, 6], [3, 6], [4, 6], [5, 6], [6, 5], [6, 4], [6, 3], [6, 2], [6, 1], [6, 0], [7, 0], [8, 0],
  [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [9, 6], [10, 6], [11, 6], [12, 6], [13, 6], [14, 6], [14, 7], [14, 8],
  [13, 8], [12, 8], [11, 8], [10, 8], [9, 8], [8, 9], [8, 10], [8, 11], [8, 12], [8, 13], [8, 14], [7, 14], [6, 14],
  [6, 13], [6, 12], [6, 11], [6, 10], [6, 9], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8], [0, 7], [0, 6],
];

/** Each colour's own lane into the centre. */
export const LANES: Cell[][] = [
  [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
  [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
];

/** Where waiting tokens sit in each corner. */
export const YARDS: Cell[][] = [
  [[1.5, 1.5], [3.5, 1.5], [1.5, 3.5], [3.5, 3.5]],
  [[10.5, 1.5], [12.5, 1.5], [10.5, 3.5], [12.5, 3.5]],
  [[10.5, 10.5], [12.5, 10.5], [10.5, 12.5], [12.5, 12.5]],
  [[1.5, 10.5], [3.5, 10.5], [1.5, 12.5], [3.5, 12.5]],
];

/** Finished tokens gather in their colour's triangle in the centre. */
export const HOME_SPOT: Cell[] = [[6.15, 7], [7, 6.15], [7.85, 7], [7, 7.85]];

/** Start squares and starred squares (track indexes): no captures here. */
export const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

// A token's progress: -1 waiting in the yard, 0–50 on the loop (0 = own start square),
// 51–55 in its own lane, 56 home.
export const YARD = -1;
export const HOME = 56;
const LAST_ON_TRACK = 50;

export const trackIndex = (colour: number, progress: number) => (progress + 13 * colour) % 52;

/** Cell to draw a token in (fractional cells are fine). */
export function tokenCell(colour: number, progress: number, token: number): Cell {
  if (progress === YARD) return YARDS[colour][token];
  if (progress === HOME) return HOME_SPOT[colour];
  if (progress > LAST_ON_TRACK) return LANES[colour][progress - LAST_ON_TRACK - 1];
  return TRACK[trackIndex(colour, progress)];
}

export function canMove(progress: number, roll: number) {
  if (progress === YARD) return roll === 6;
  return progress !== HOME && progress + roll <= HOME;
}

export const target = (progress: number, roll: number) => (progress === YARD ? 0 : progress + roll);

export type Player = { colour: number; tokens: number[] };

/** Opponent tokens that a token would send home by landing on `progress`. */
export function victims(players: Player[], mover: number, progress: number): { player: number; token: number }[] {
  if (progress > LAST_ON_TRACK || progress < 0) return [];
  const square = trackIndex(players[mover].colour, progress);
  if (SAFE.has(square)) return [];
  const hits: { player: number; token: number }[] = [];
  players.forEach((p, pi) => {
    if (pi === mover) return;
    p.tokens.forEach((t, ti) => {
      if (t >= 0 && t <= LAST_ON_TRACK && trackIndex(p.colour, t) === square) hits.push({ player: pi, token: ti });
    });
  });
  return hits;
}

/** How many opponent tokens could land on this square with one roll. */
function threats(players: Player[], mover: number, progress: number): number {
  if (progress < 0 || progress > LAST_ON_TRACK) return 0;
  const square = trackIndex(players[mover].colour, progress);
  if (SAFE.has(square)) return 0;
  let count = 0;
  players.forEach((p, pi) => {
    if (pi === mover) return;
    for (const t of p.tokens) {
      if (t < 0 || t > LAST_ON_TRACK) continue;
      const behind = (square - trackIndex(p.colour, t) + 52) % 52;
      // Close behind, and not about to turn off into their own lane first.
      if (behind >= 1 && behind <= 6 && t + behind <= LAST_ON_TRACK) count++;
    }
  });
  return count;
}

/** The computer's pick among tokens that can move. */
export function chooseToken(players: Player[], mover: number, roll: number, movable: number[], difficulty: Difficulty): number {
  if (difficulty === "easy" && Math.random() < 0.6) return movable[Math.floor(Math.random() * movable.length)];
  const me = players[mover];
  let best = movable[0];
  let bestScore = -Infinity;
  for (const t of movable) {
    const from = me.tokens[t];
    const to = target(from, roll);
    let s = 0;
    if (to === HOME) s += 100;
    if (from === YARD) s += 60;
    for (const v of victims(players, mover, to)) s += 80 + players[v.player].tokens[v.token] * 0.6;
    if (to > LAST_ON_TRACK && from <= LAST_ON_TRACK) s += 25;
    if (to <= LAST_ON_TRACK && SAFE.has(trackIndex(me.colour, to))) s += 20;
    s -= 35 * threats(players, mover, to);
    s += 30 * threats(players, mover, from);
    s += roll * 0.5 + Math.max(0, from) * 0.05;
    if (difficulty === "normal") s += Math.random() * 18;
    if (s > bestScore) {
      bestScore = s;
      best = t;
    }
  }
  return best;
}
