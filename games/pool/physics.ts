// Pool table physics. Table units: the playing surface is 200 long × 100 wide.
// Balls roll without spin; collisions are elastic with a little energy loss.

export const LENGTH = 200;
export const WIDTH = 100;
export const R = 2.4; // ball radius
export const STEP = 1 / 240; // fixed physics step, so the computer's simulations match real shots

export type Ball = { n: number; x: number; y: number; vx: number; vy: number; on: boolean };

/** Where pockets are, and how close a ball's centre must get to drop. */
export const POCKETS = [
  { x: -1.2, y: -1.2, r: 6 },
  { x: LENGTH / 2, y: -2.6, r: 5 },
  { x: LENGTH + 1.2, y: -1.2, r: 6 },
  { x: -1.2, y: WIDTH + 1.2, r: 6 },
  { x: LENGTH / 2, y: WIDTH + 2.6, r: 5 },
  { x: LENGTH + 1.2, y: WIDTH + 1.2, r: 6 },
];

/** Points to aim object balls at: a little inside each pocket's opening. */
export const POCKET_TARGETS = [
  { x: 1.6, y: 1.6 },
  { x: LENGTH / 2, y: 0.6 },
  { x: LENGTH - 1.6, y: 1.6 },
  { x: 1.6, y: WIDTH - 1.6 },
  { x: LENGTH / 2, y: WIDTH - 0.6 },
  { x: LENGTH - 1.6, y: WIDTH - 1.6 },
];

const CUSHION_BOUNCE = 0.78;
const BALL_BOUNCE = 0.95;
const ROLLING = 42; // constant slowing, units/s²
const DRAG = 0.32; // extra slowing proportional to speed
const REST = 1.5; // below this speed a ball stops

export const MAX_SPEED = 400;
export const shotSpeed = (power: number) => 40 + Math.max(0, Math.min(1, power)) * (MAX_SPEED - 40);

/** What happened during a shot, for the rules. */
export type ShotEvents = {
  firstHit: number | null;
  pocketed: number[];
  cushionsAfterHit: number;
  /** Ball-on-ball knocks hard enough to hear. */
  knocks: number;
};

export const newEvents = (): ShotEvents => ({ firstHit: null, pocketed: [], cushionsAfterHit: 0, knocks: 0 });

/** Near a pocket the cushion is cut away, so balls can reach the pocket. */
function inMouth(x: number, y: number, along: "x" | "y") {
  const nearCornerX = x < 8 || x > LENGTH - 8;
  const nearCornerY = y < 8 || y > WIDTH - 8;
  if (along === "x") return nearCornerY; // left/right cushions
  return nearCornerX || Math.abs(x - LENGTH / 2) < 5.5; // top/bottom cushions
}

/** Advances all balls by one fixed step, recording events. */
export function step(balls: Ball[], ev: ShotEvents) {
  const dt = STEP;
  for (const b of balls) {
    if (!b.on) continue;
    const speed = Math.hypot(b.vx, b.vy);
    if (speed === 0) continue;
    const slow = (ROLLING + DRAG * speed) * dt;
    if (speed <= slow || speed < REST) {
      b.vx = 0;
      b.vy = 0;
      continue;
    }
    const k = (speed - slow) / speed;
    b.vx *= k;
    b.vy *= k;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
  }

  // Ball against ball
  for (let i = 0; i < balls.length; i++) {
    const a = balls[i];
    if (!a.on) continue;
    for (let j = i + 1; j < balls.length; j++) {
      const b = balls[j];
      if (!b.on) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= 4 * R * R || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      const approach = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (approach > 0) {
        const impulse = (approach * (1 + BALL_BOUNCE)) / 2;
        a.vx -= impulse * nx;
        a.vy -= impulse * ny;
        b.vx += impulse * nx;
        b.vy += impulse * ny;
        if (approach > 25) ev.knocks++;
        if (ev.firstHit === null) {
          if (a.n === 0) ev.firstHit = b.n;
          else if (b.n === 0) ev.firstHit = a.n;
        }
      }
      const push = (2 * R - d) / 2;
      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;
    }
  }

  for (const b of balls) {
    if (!b.on) continue;
    // Pockets
    for (const p of POCKETS) {
      if (Math.hypot(b.x - p.x, b.y - p.y) < p.r) {
        b.on = false;
        b.vx = 0;
        b.vy = 0;
        ev.pocketed.push(b.n);
        break;
      }
    }
    if (!b.on) continue;
    // Cushions (pushed back where the cushion is cut away for a pocket)
    const minX = inMouth(b.x, b.y, "x") ? R - 4 : R;
    const maxX = LENGTH - minX;
    const minY = inMouth(b.x, b.y, "y") ? R - 4 : R;
    const maxY = WIDTH - minY;
    let hit = false;
    if (b.x < minX) {
      b.x = minX;
      b.vx = Math.abs(b.vx) * CUSHION_BOUNCE;
      hit = true;
    } else if (b.x > maxX) {
      b.x = maxX;
      b.vx = -Math.abs(b.vx) * CUSHION_BOUNCE;
      hit = true;
    }
    if (b.y < minY) {
      b.y = minY;
      b.vy = Math.abs(b.vy) * CUSHION_BOUNCE;
      hit = true;
    } else if (b.y > maxY) {
      b.y = maxY;
      b.vy = -Math.abs(b.vy) * CUSHION_BOUNCE;
      hit = true;
    }
    if (hit && ev.firstHit !== null) ev.cushionsAfterHit++;
  }
}

export const moving = (balls: Ball[]) => balls.some((b) => b.on && (b.vx !== 0 || b.vy !== 0));

/** Strikes the cue ball. */
export function strike(balls: Ball[], angle: number, power: number) {
  const cue = balls.find((b) => b.n === 0)!;
  const v = shotSpeed(power);
  cue.vx = Math.cos(angle) * v;
  cue.vy = Math.sin(angle) * v;
}

/** Plays a whole shot on a copy of the balls, for the computer to judge. */
export function simulate(balls: Ball[], angle: number, power: number): { balls: Ball[]; ev: ShotEvents } {
  const copy = balls.map((b) => ({ ...b }));
  const ev = newEvents();
  strike(copy, angle, power);
  for (let i = 0; i < 240 * 20 && moving(copy); i++) step(copy, ev);
  return { balls: copy, ev };
}

/** True if a ball of radius R could sit at (x, y) without touching another or a cushion. */
export function spotFree(balls: Ball[], x: number, y: number, ignore = -1) {
  if (x < R || x > LENGTH - R || y < R || y > WIDTH - R) return false;
  return balls.every((b) => !b.on || b.n === ignore || Math.hypot(b.x - x, b.y - y) >= 2 * R + 0.05);
}
