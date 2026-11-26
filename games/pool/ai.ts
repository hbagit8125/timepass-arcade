// The computer's shot: find pots with the "ghost ball" method, try the most
// promising ones in the physics simulation, and play the best. Lower
// difficulties aim less precisely.

import type { Difficulty } from "../types";
import { LENGTH, POCKET_TARGETS, R, simulate, spotFree, WIDTH, type Ball } from "./physics";
import { HEAD_STRING, judge, legalTargets, onTable, type Table } from "./rules";

export type Shot = { angle: number; power: number; place?: { x: number; y: number } };

const NOISE: Record<Difficulty, { angle: number; power: number }> = {
  easy: { angle: 0.045, power: 0.12 },
  normal: { angle: 0.016, power: 0.06 },
  hard: { angle: 0.004, power: 0.02 },
};

const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;

/** Distance from point P to the segment A–B. */
function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

const clearPath = (balls: Ball[], ax: number, ay: number, bx: number, by: number, skip: number[]) =>
  balls.every((b) => !b.on || skip.includes(b.n) || segDist(b.x, b.y, ax, ay, bx, by) >= 2 * R - 0.2);

type Candidate = { angle: number; ease: number; distance: number };

/** Straight pots that look possible from the cue ball's position. */
function candidates(t: Table, cueX: number, cueY: number): Candidate[] {
  const out: Candidate[] = [];
  for (const n of legalTargets(t)) {
    const ball = t.balls.find((b) => b.n === n)!;
    for (const p of POCKET_TARGETS) {
      const tx = p.x - ball.x;
      const ty = p.y - ball.y;
      const toPocket = Math.hypot(tx, ty);
      const ux = tx / toPocket;
      const uy = ty / toPocket;
      const gx = ball.x - ux * 2 * R;
      const gy = ball.y - uy * 2 * R;
      const cx = gx - cueX;
      const cy = gy - cueY;
      const toGhost = Math.hypot(cx, cy);
      if (toGhost < 0.5) continue;
      const cut = (cx * ux + cy * uy) / toGhost; // 1 = straight, 0 = 90° cut
      if (cut < 0.3) continue;
      if (!clearPath(t.balls, cueX, cueY, gx, gy, [0, n])) continue;
      if (!clearPath(t.balls, ball.x, ball.y, p.x, p.y, [0, n])) continue;
      out.push({ angle: Math.atan2(cy, cx), ease: cut * 2 - (toGhost + toPocket) / 220, distance: toGhost + toPocket / Math.max(cut, 0.3) });
    }
  }
  return out.sort((a, b) => b.ease - a.ease);
}

/** How good a simulated outcome is for the player to move. */
function value(t: Table, balls: Ball[], angle: number, power: number): number {
  const before = onTable(t);
  const { balls: after, ev } = simulate(balls, angle, power);
  const copy: Table = { ...t, balls: after, groups: [...t.groups], potted: [[...t.potted[0]], [...t.potted[1]]] };
  const verdict = judge(copy, before, ev, () => "");
  if (verdict.winner !== null) return verdict.winner === t.turn ? 10000 : -10000;
  if (verdict.foul) return -500;
  let v = verdict.again ? 300 : 0;
  v += ev.pocketed.length * 40;
  // Prefer leaving the cue ball away from the cushions.
  const cue = after.find((b) => b.n === 0)!;
  v -= (Math.min(cue.x, LENGTH - cue.x, cue.y, WIDTH - cue.y) < 6 ? 30 : 0);
  return v;
}

function pickShot(t: Table, difficulty: Difficulty, cueX: number, cueY: number): { shot: Shot; score: number } | null {
  const balls = t.balls.map((b) => (b.n === 0 ? { ...b, x: cueX, y: cueY } : { ...b }));
  const options = candidates({ ...t, balls }, cueX, cueY).slice(0, difficulty === "easy" ? 3 : 7);
  let best: { shot: Shot; score: number } | null = null;
  const tried: { shot: Shot; score: number }[] = [];
  for (const c of options) {
    const base = Math.min(0.95, 0.2 + c.distance / 260);
    for (const power of [base, Math.min(1, base + 0.18)]) {
      const score = value({ ...t, balls }, balls, c.angle, power);
      const s = { shot: { angle: c.angle, power }, score };
      tried.push(s);
      if (!best || score > best.score) best = s;
    }
  }
  // Easy doesn't always find its best option.
  if (difficulty === "easy" && tried.length > 1 && Math.random() < 0.4) return tried[Math.floor(Math.random() * tried.length)];
  return best;
}

/** A safe shot when nothing pots: touch a legal ball without fouling. */
function safety(t: Table): Shot {
  const cue = t.balls.find((b) => b.n === 0)!;
  let best: Shot = { angle: Math.random() * Math.PI * 2, power: 0.4 };
  let bestScore = -Infinity;
  const targets = legalTargets(t).map((n) => t.balls.find((b) => b.n === n)!);
  const angles: number[] = targets.map((b) => Math.atan2(b.y - cue.y, b.x - cue.x));
  for (let i = 0; i < 24; i++) angles.push((i / 24) * Math.PI * 2);
  for (const angle of angles)
    for (const power of [0.3, 0.5]) {
      const score = value(t, t.balls, angle, power);
      if (score > bestScore) {
        bestScore = score;
        best = { angle, power };
      }
    }
  return best;
}

/** Where to put the cue ball with ball in hand: a spot that lines up a pot. */
function placement(t: Table, difficulty: Difficulty): { x: number; y: number } {
  const cue = t.balls.find((b) => b.n === 0)!;
  const spots: { x: number; y: number }[] = [];
  for (const n of legalTargets(t)) {
    const ball = t.balls.find((b) => b.n === n)!;
    for (const p of POCKET_TARGETS) {
      const d = Math.hypot(p.x - ball.x, p.y - ball.y);
      for (const back of [18, 30]) {
        const x = ball.x - ((p.x - ball.x) / d) * (2 * R + back);
        const y = ball.y - ((p.y - ball.y) / d) * (2 * R + back);
        if ((!t.breakShot || x <= HEAD_STRING) && spotFree(t.balls, x, y, 0)) spots.push({ x, y });
      }
    }
  }
  let best = { x: cue.x, y: cue.y };
  let bestScore = -Infinity;
  for (const s of spots.slice(0, difficulty === "hard" ? 24 : 10)) {
    const found = pickShot(t, difficulty, s.x, s.y);
    if (found && found.score > bestScore) {
      bestScore = found.score;
      best = s;
    }
  }
  return best;
}

export function chooseShot(t: Table, difficulty: Difficulty): Shot {
  const noise = NOISE[difficulty];
  if (t.breakShot) {
    const apex = t.balls.find((b) => b.n === 1)!;
    const cue = t.balls.find((b) => b.n === 0)!;
    return { angle: Math.atan2(apex.y - cue.y, apex.x - cue.x) + gauss() * 0.01, power: 1 };
  }
  const place = t.ballInHand ? placement(t, difficulty) : undefined;
  const cue = place ?? t.balls.find((b) => b.n === 0)!;
  const found = pickShot(t, difficulty, cue.x, cue.y);
  const shot = found && found.score > 0 ? found.shot : safety(place ? { ...t, balls: t.balls.map((b) => (b.n === 0 ? { ...b, ...place } : b)) } : t);
  return {
    angle: shot.angle + gauss() * noise.angle,
    power: Math.max(0.15, Math.min(1, shot.power * (1 + gauss() * noise.power))),
    place,
  };
}
