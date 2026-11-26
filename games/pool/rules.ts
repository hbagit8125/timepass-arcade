// 8-ball and 9-ball, in a simplified casual form: no called pockets and no
// "rail after contact" rule. Fouls give the other player ball in hand.

import { shuffle } from "@/lib/random";
import { R, spotFree, LENGTH, WIDTH, type Ball, type ShotEvents } from "./physics";

export type Variant = "8-ball" | "9-ball";
export type Group = "solids" | "stripes" | null;

export const HEAD_STRING = LENGTH / 4; // the break is played from behind this line
export const FOOT_SPOT = { x: (LENGTH * 3) / 4, y: WIDTH / 2 };

export type Table = {
  variant: Variant;
  balls: Ball[];
  turn: number; // 0 or 1
  groups: [Group, Group];
  /** Object balls each player has pocketed (8-ball: own group only; 9-ball: any). */
  potted: [number[], number[]];
  ballInHand: boolean;
  /** The opening break: cue ball goes behind the head string. */
  breakShot: boolean;
};

const ball = (n: number, x: number, y: number): Ball => ({ n, x, y, vx: 0, vy: 0, on: true });

/** Balls racked in a triangle (8-ball) or diamond (9-ball), apex on the foot spot. */
export function rack(variant: Variant): Ball[] {
  const dx = R * Math.sqrt(3) + 0.05;
  const dy = 2 * R + 0.05;
  const rows = variant === "8-ball" ? [1, 2, 3, 4, 5] : [1, 2, 3, 2, 1];
  const spots: { x: number; y: number }[] = [];
  rows.forEach((count, r) => {
    for (let i = 0; i < count; i++) spots.push({ x: FOOT_SPOT.x + r * dx, y: FOOT_SPOT.y + (i - (count - 1) / 2) * dy });
  });

  let order: number[];
  if (variant === "8-ball") {
    // 8 in the middle of row 3; a solid at the apex; one of each in the back corners.
    const solids = shuffle([2, 3, 4, 5, 6, 7]);
    const stripes = shuffle([9, 10, 11, 12, 13, 14, 15]);
    const backLeft = solids.pop()!;
    const backRight = stripes.pop()!;
    const rest = shuffle([...solids, ...stripes]);
    order = [];
    for (let i = 0; i < 15; i++) {
      if (i === 0) order.push(1);
      else if (i === 4) order.push(8);
      else if (i === 10) order.push(backLeft);
      else if (i === 14) order.push(backRight);
      else order.push(rest.pop()!);
    }
  } else {
    const rest = shuffle([2, 3, 4, 5, 6, 7, 8]);
    order = spots.map((_, i) => (i === 0 ? 1 : i === 4 ? 9 : rest.pop()!));
  }
  return [ball(0, HEAD_STRING, WIDTH / 2), ...spots.map((s, i) => ball(order[i], s.x, s.y))];
}

export function newTable(variant: Variant): Table {
  return { variant, balls: rack(variant), turn: 0, groups: [null, null], potted: [[], []], ballInHand: true, breakShot: true };
}

export const isSolid = (n: number) => n >= 1 && n <= 7;
export const isStripe = (n: number) => n >= 9 && n <= 15;
const inGroup = (n: number, g: Group) => (g === "solids" ? isSolid(n) : g === "stripes" ? isStripe(n) : false);

export const onTable = (t: Table) => t.balls.filter((b) => b.on && b.n !== 0).map((b) => b.n);

/** Balls the player may legally hit first. */
export function legalTargets(t: Table, player = t.turn): number[] {
  const left = onTable(t);
  if (t.variant === "9-ball") return [Math.min(...left)];
  if (t.breakShot) return left;
  const g = t.groups[player];
  if (!g) return left.filter((n) => n !== 8);
  const own = left.filter((n) => inGroup(n, g));
  return own.length ? own : [8];
}

/** The free spot nearest (x, y), searching outwards. */
export function freeSpot(balls: Ball[], x: number, y: number): { x: number; y: number } {
  for (let r = 0; r < 120; r += 1)
    for (let a = 0; a < 16; a++) {
      const px = x + Math.cos((a / 16) * Math.PI * 2) * r;
      const py = y + Math.sin((a / 16) * Math.PI * 2) * r;
      if (spotFree(balls, px, py, 0)) return { x: px, y: py };
    }
  return { x, y };
}

/** Puts a ball back on the foot spot, or the nearest free place behind it. */
function respot(balls: Ball[], n: number) {
  const b = balls.find((x) => x.n === n)!;
  for (let x = FOOT_SPOT.x; x < LENGTH - R; x += 0.5) {
    if (spotFree(balls, x, FOOT_SPOT.y, n)) {
      Object.assign(b, { x, y: FOOT_SPOT.y, vx: 0, vy: 0, on: true });
      return;
    }
  }
}

export type Verdict = {
  foul: string | null;
  /** The player who shot keeps the table. */
  again: boolean;
  /** Set when the game is over: the winning player. */
  winner: number | null;
  /** A sentence about what happened. */
  note: string;
};

const groupName = (g: Group) => (g === "solids" ? "solids" : "stripes");

/**
 * Applies the rules to a finished shot. Mutates the table: groups, potted
 * balls, respotted balls, whose turn it is, and ball in hand.
 */
export function judge(t: Table, before: number[], ev: ShotEvents, name: (p: number) => string): Verdict {
  const me = t.turn;
  const other = 1 - me;
  const pottedBalls = ev.pocketed.filter((n) => n !== 0);
  const scratch = ev.pocketed.includes(0);
  const wasBreak = t.breakShot;
  t.breakShot = false;

  let foul: string | null = null;
  if (scratch) foul = "The cue ball went in a pocket";
  else if (ev.firstHit === null) foul = "The cue ball didn't hit anything";

  let winner: number | null = null;
  let again = false;
  let note = "";

  if (t.variant === "9-ball") {
    const lowest = Math.min(...before);
    if (!foul && ev.firstHit !== lowest) foul = `The ${lowest} had to be hit first`;
    t.potted[me].push(...pottedBalls.filter((n) => n !== 9 || !foul));
    if (pottedBalls.includes(9)) {
      if (foul) {
        respot(t.balls, 9);
        t.potted[me] = t.potted[me].filter((n) => n !== 9);
        note = "The 9 went in on a foul, so it goes back on the spot.";
      } else {
        winner = me;
        note = `${name(me)} potted the 9.`;
      }
    }
    if (!foul && winner === null) {
      again = pottedBalls.length > 0;
      note ||= again ? `${name(me)} potted ${pottedBalls.join(", ")} and ${name(me) === "You" ? "shoot" : "shoots"} again.` : "";
    }
  } else {
    const myGroup = t.groups[me];
    const ownLeftBefore = myGroup ? before.filter((n) => inGroup(n, myGroup)).length : -1;

    if (!foul && !wasBreak) {
      if (myGroup) {
        const shouldHit = ownLeftBefore > 0 ? myGroup : "8";
        if (shouldHit === "8" ? ev.firstHit !== 8 : !inGroup(ev.firstHit!, myGroup))
          foul = shouldHit === "8" ? "The 8 had to be hit first" : `One of your ${groupName(myGroup)} had to be hit first`;
      } else if (ev.firstHit === 8) foul = "The 8 can't be hit first until you have a group";
    }

    if (pottedBalls.includes(8)) {
      if (wasBreak) {
        respot(t.balls, 8);
        note = "The 8 went in on the break, so it goes back on the spot.";
      } else if (myGroup && ownLeftBefore === 0 && !foul) {
        winner = me;
        note = `${name(me)} potted the 8.`;
      } else {
        winner = other;
        const loses = name(me) === "You" ? "you lose" : `${name(me)} loses`;
        note = foul ? `The 8 went in on a foul, so ${loses}.` : `The 8 went in too early, so ${loses}.`;
      }
    }

    if (winner === null) {
      const objects = pottedBalls.filter((n) => n !== 8);
      // The first ball potted after the break, without a foul, decides the groups.
      if (!t.groups[me] && !wasBreak && !foul && objects.length) {
        const g: Group = isSolid(objects[0]) ? "solids" : "stripes";
        t.groups[me] = g;
        t.groups[other] = g === "solids" ? "stripes" : "solids";
        note = `${name(me)} ${name(me) === "You" ? "take" : "takes"} ${groupName(g)}.`;
      }
      for (const p of [0, 1]) t.potted[p].push(...objects.filter((n) => inGroup(n, t.groups[p])));
      const mine = t.groups[me] ? objects.filter((n) => inGroup(n, t.groups[me])) : objects;
      again = !foul && (wasBreak ? objects.length > 0 : mine.length > 0);
      if (again && !note) note = `${name(me)} potted ${mine.join(", ")} and ${name(me) === "You" ? "shoot" : "shoots"} again.`;
    }
  }

  if (winner === null) {
    if (scratch) {
      // The cue ball comes back for the next player's ball in hand.
      const cue = t.balls.find((b) => b.n === 0)!;
      const spot = freeSpot(t.balls, HEAD_STRING, WIDTH / 2);
      Object.assign(cue, { on: true, vx: 0, vy: 0, x: spot.x, y: spot.y });
    }
    if (foul) {
      note = `Foul: ${foul.charAt(0).toLowerCase()}${foul.slice(1)}. ${name(other)} ${name(other) === "You" ? "have" : "has"} ball in hand.`;
      t.turn = other;
      t.ballInHand = true;
    } else {
      t.ballInHand = false;
      if (!again) {
        t.turn = other;
        if (!note) note = `${name(me)} didn't pot anything. ${name(other) === "You" ? "Your" : `${name(other)}'s`} turn.`;
      }
    }
  }
  return { foul, again, winner, note };
}
