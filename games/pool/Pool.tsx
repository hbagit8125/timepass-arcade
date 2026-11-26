"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { canvasClass, canvasStyle, useCanvas, useLoop } from "@/lib/canvas";
import { sfx } from "@/lib/sound";
import { useKey } from "@/lib/useKey";
import { isScored, type GameProps } from "../types";
import { chooseShot } from "./ai";
import { LENGTH, moving, newEvents, POCKETS, R, spotFree, step, STEP, strike, WIDTH, type Ball, type ShotEvents } from "./physics";
import { FOOT_SPOT, HEAD_STRING, isSolid, isStripe, judge, legalTargets, newTable, onTable, type Table, type Variant } from "./rules";

const M = 9; // rail width in table units
const S = 4; // canvas pixels per table unit
const LONG = (LENGTH + 2 * M) * S;
const SHORT = (WIDTH + 2 * M) * S;
const POINTS = { easy: 150, normal: 300, hard: 500 } as const;

const COLOURS: Record<number, string> = {
  1: "#f5c518", 2: "#2b62d9", 3: "#e03131", 4: "#7b3fc4", 5: "#f08c00", 6: "#2f9e44", 7: "#8f2d2d", 8: "#17132f",
};
const colourOf = (n: number) => COLOURS[n > 8 ? n - 8 : n];

const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

/** What the panels around the table show, copied out after each change. */
type View = {
  turn: number;
  groups: Table["groups"];
  potted: [number, number];
  left: number[];
  ballInHand: boolean;
  power: number;
  target: number | null;
};

const snapshot = (t: Table, power: number): View => ({
  turn: t.turn,
  groups: [...t.groups] as Table["groups"],
  potted: [t.potted[0].length, t.potted[1].length],
  left: onTable(t),
  ballInHand: t.ballInHand,
  power,
  target: legalTargets(t)[0] ?? null,
});

/** Where the cue ball's path first meets a ball or a cushion. */
function aimPath(balls: Ball[], cue: Ball, angle: number) {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  let best = Infinity;
  let target: Ball | null = null;
  for (const b of balls) {
    if (!b.on || b.n === 0) continue;
    // Ray against a circle of radius 2R round the object ball.
    const ox = cue.x - b.x;
    const oy = cue.y - b.y;
    const along = ox * dx + oy * dy;
    const c = ox * ox + oy * oy - 4 * R * R;
    const disc = along * along - c;
    if (disc < 0) continue;
    const t = -along - Math.sqrt(disc);
    if (t > 0 && t < best) {
      best = t;
      target = b;
    }
  }
  // Cushions
  const tx = dx > 0 ? (LENGTH - R - cue.x) / dx : dx < 0 ? (R - cue.x) / dx : Infinity;
  const ty = dy > 0 ? (WIDTH - R - cue.y) / dy : dy < 0 ? (R - cue.y) / dy : Infinity;
  const wall = Math.min(tx, ty);
  if (wall < best) return { x: cue.x + dx * wall, y: cue.y + dy * wall, target: null };
  return { x: cue.x + dx * best, y: cue.y + dy * best, target };
}

export default function Pool({ onScore, onEnd, options }: GameProps) {
  const variant = (options.variant === "9-ball" ? "9-ball" : "8-ball") as Variant;
  const vsComputer = options.opponent !== "friend";
  const difficulty = options.difficulty ?? "normal";
  const scored = isScored(options);
  const names = vsComputer ? ["You", "Computer"] : ["Player 1", "Player 2"];
  const name = (p: number) => names[p];

  // Phones get the table upright; wider screens get it sideways.
  const [portrait, setPortrait] = useState(false);
  useEffect(() => {
    const check = () => setPortrait(window.innerWidth < 700 && window.innerHeight > window.innerWidth);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);
  const cw = portrait ? SHORT : LONG;
  const ch = portrait ? LONG : SHORT;
  const canvas = useCanvas(cw, ch);

  const [initial] = useState(() => newTable(variant));
  const table = useRef<Table>(initial);
  const shot = useRef<{ ev: ShotEvents; before: number[]; clock: number } | null>(null);
  const aim = useRef({ angle: 0, power: 0.55, dragging: false, placing: false });
  const [view, setView] = useState<View>(() => snapshot(initial, 0.55));
  const refresh = () => setView(snapshot(table.current, aim.current.power));
  const [note, setNote] = useState(
    variant === "8-ball" ? "Break the rack. You can move the cue ball behind the line first." : "Break the rack: hit the 1 first. You can move the cue ball behind the line first.",
  );
  const [over, setOver] = useState(false);
  const [rolling, setRolling] = useState(false); // balls are moving
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const toScreen = (x: number, y: number) => (portrait ? { x: (y + M) * S, y: (x + M) * S } : { x: (x + M) * S, y: (y + M) * S });
  const fromScreen = (sx: number, sy: number) =>
    portrait ? { x: sy / S - M, y: sx / S - M } : { x: sx / S - M, y: sy / S - M };

  const computerTurn = vsComputer && view.turn === 1 && !over;
  const humanTurn = !over && !rolling && !computerTurn;

  // Aim at the first legal ball at the start of each turn.
  function aimAtTarget() {
    const tb = table.current;
    const c = tb.balls.find((b) => b.n === 0)!;
    const target = tb.balls.find((b) => b.n === legalTargets(tb)[0]);
    if (target) aim.current.angle = Math.atan2(target.y - c.y, target.x - c.x);
  }

  function shoot(angle: number, power: number) {
    const tb = table.current;
    shot.current = { ev: newEvents(), before: onTable(tb), clock: 0 };
    strike(tb.balls, angle, power);
    sfx.bounce();
    aim.current.dragging = false;
    aim.current.placing = false;
    setRolling(true);
  }

  function scoreFor(won: boolean) {
    const tb = table.current;
    const mine = tb.potted[0].length * 15;
    return won ? POINTS[difficulty] + mine : mine;
  }

  function settle() {
    const tb = table.current;
    const s = shot.current!;
    shot.current = null;
    const verdict = judge(tb, s.before, s.ev, name);
    if (scored) onScore(scoreFor(false));
    setNote(verdict.note);
    if (verdict.winner !== null) {
      setOver(true);
      setRolling(false);
      refresh();
      if (scored) {
        const won = verdict.winner === 0;
        const score = scoreFor(won);
        onScore(score);
        onEnd({ score, won, title: won ? "You win" : "Computer wins", message: verdict.note });
      } else onEnd({ score: 0, won: true, title: `${name(verdict.winner)} wins`, message: verdict.note });
      return;
    }
    aimAtTarget();
    aim.current.power = Math.min(aim.current.power, 0.7);
    setRolling(false);
    refresh();
  }

  // The computer's turn.
  useEffect(() => {
    if (!computerTurn || rolling) return;
    let cancelled = false;
    void (async () => {
      await wait(650);
      if (cancelled || !alive.current) return;
      const tb = table.current;
      const plan = chooseShot(tb, difficulty);
      if (plan.place) Object.assign(tb.balls.find((b) => b.n === 0)!, plan.place);
      // Show the aim briefly before striking.
      aim.current.angle = plan.angle;
      aim.current.power = plan.power;
      refresh();
      await wait(700);
      if (cancelled || !alive.current) return;
      shoot(plan.angle, plan.power);
    })();
    return () => {
      cancelled = true;
    };
  }, [computerTurn, rolling, difficulty]);

  function draw() {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const tb = table.current;
    const c = tb.balls.find((b) => b.n === 0)!;
    ctx.clearRect(0, 0, cw, ch);

    // Rails and cloth
    ctx.fillStyle = "#4a2e20";
    ctx.beginPath();
    ctx.roundRect(0, 0, cw, ch, 26);
    ctx.fill();
    const a = toScreen(0, 0);
    const b = toScreen(LENGTH, WIDTH);
    const fx = Math.min(a.x, b.x);
    const fy = Math.min(a.y, b.y);
    const fw = Math.abs(b.x - a.x);
    const fh = Math.abs(b.y - a.y);
    const felt = ctx.createRadialGradient(fx + fw / 2, fy + fh / 2, 20, fx + fw / 2, fy + fh / 2, Math.max(fw, fh) * 0.7);
    felt.addColorStop(0, "#23925f");
    felt.addColorStop(1, "#18704a");
    ctx.fillStyle = felt;
    ctx.fillRect(fx, fy, fw, fh);

    // Head string and foot spot
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 2;
    const h1 = toScreen(HEAD_STRING, 0);
    const h2 = toScreen(HEAD_STRING, WIDTH);
    ctx.beginPath();
    ctx.moveTo(h1.x, h1.y);
    ctx.lineTo(h2.x, h2.y);
    ctx.stroke();
    const fs = toScreen(FOOT_SPOT.x, FOOT_SPOT.y);
    ctx.fillStyle = "rgba(255,255,255,0.25)";
    ctx.beginPath();
    ctx.arc(fs.x, fs.y, 3, 0, Math.PI * 2);
    ctx.fill();

    // Diamonds on the rails
    ctx.fillStyle = "#e8d9b5";
    for (let i = 1; i < 8; i++) {
      if (i === 4) continue;
      for (const y of [-M / 2, WIDTH + M / 2]) {
        const p = toScreen((LENGTH / 8) * i, y);
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (let i = 1; i < 4; i++)
      for (const x of [-M / 2, LENGTH + M / 2]) {
        const p = toScreen(x, (WIDTH / 4) * i);
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }

    // Pockets
    ctx.fillStyle = "#0c0a14";
    for (const p of POCKETS) {
      const sp = toScreen(p.x, p.y);
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, (p.r + 0.6) * S, 0, Math.PI * 2);
      ctx.fill();
    }

    // Aim guide and cue
    const showAim = !over && !shot.current && c.on;
    if (showAim) {
      const { angle, power } = aim.current;
      const hit = aimPath(tb.balls, c, angle);
      const start = toScreen(c.x, c.y);
      const end = toScreen(hit.x, hit.y);
      ctx.strokeStyle = "rgba(255,255,255,0.6)";
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(end.x, end.y);
      ctx.stroke();
      ctx.setLineDash([]);
      if (hit.target) {
        ctx.strokeStyle = "rgba(255,255,255,0.75)";
        ctx.beginPath();
        ctx.arc(end.x, end.y, R * S, 0, Math.PI * 2);
        ctx.stroke();
        // Where the object ball will go
        const ox = hit.target.x - hit.x;
        const oy = hit.target.y - hit.y;
        const len = Math.hypot(ox, oy) || 1;
        const o1 = toScreen(hit.target.x, hit.target.y);
        const o2 = toScreen(hit.target.x + (ox / len) * 22, hit.target.y + (oy / len) * 22);
        ctx.strokeStyle = "rgba(255,255,255,0.45)";
        ctx.beginPath();
        ctx.moveTo(o1.x, o1.y);
        ctx.lineTo(o2.x, o2.y);
        ctx.stroke();
      }
      // Cue stick, pulled back by the power
      const back = R + 2 + power * 18;
      const s1 = toScreen(c.x - Math.cos(angle) * back, c.y - Math.sin(angle) * back);
      const s2 = toScreen(c.x - Math.cos(angle) * (back + 95), c.y - Math.sin(angle) * (back + 95));
      const grad = ctx.createLinearGradient(s1.x, s1.y, s2.x, s2.y);
      grad.addColorStop(0, "#f3ead8");
      grad.addColorStop(0.03, "#2b6cb0");
      grad.addColorStop(0.06, "#d9b98a");
      grad.addColorStop(1, "#5a3520");
      ctx.strokeStyle = grad;
      ctx.lineCap = "round";
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(s1.x, s1.y);
      ctx.lineTo(s2.x, s2.y);
      ctx.stroke();
      ctx.lineCap = "butt";
    }

    // Balls
    for (const ball of tb.balls) {
      if (!ball.on) continue;
      const p = toScreen(ball.x, ball.y);
      const r = R * S;
      ctx.save();
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.clip();
      if (ball.n === 0 || isStripe(ball.n)) {
        ctx.fillStyle = "#f8f5ec";
        ctx.fillRect(p.x - r, p.y - r, 2 * r, 2 * r);
        if (isStripe(ball.n)) {
          ctx.fillStyle = colourOf(ball.n);
          ctx.fillRect(p.x - r, p.y - r * 0.55, 2 * r, r * 1.1);
        }
      } else {
        ctx.fillStyle = colourOf(ball.n);
        ctx.fillRect(p.x - r, p.y - r, 2 * r, 2 * r);
      }
      // Shine
      const shine = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.4, 0, p.x, p.y, r * 1.1);
      shine.addColorStop(0, "rgba(255,255,255,0.55)");
      shine.addColorStop(0.35, "rgba(255,255,255,0)");
      shine.addColorStop(1, "rgba(0,0,0,0.28)");
      ctx.fillStyle = shine;
      ctx.fillRect(p.x - r, p.y - r, 2 * r, 2 * r);
      ctx.restore();
      if (ball.n !== 0) {
        ctx.fillStyle = "#f8f5ec";
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#17132f";
        ctx.font = `700 ${Math.round(r * 0.62)}px sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(ball.n), p.x, p.y + 0.5);
      }
    }

    // Ball in hand: ring round the cue ball
    if (tb.ballInHand && !shot.current && !over && (!vsComputer || tb.turn === 0)) {
      const p = toScreen(c.x, c.y);
      ctx.strokeStyle = "#ffffff";
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, R * S + 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  useLoop((dt) => {
    const tb = table.current;
    const s = shot.current;
    if (s) {
      s.clock += dt;
      const potsBefore = s.ev.pocketed.length;
      const knocksBefore = s.ev.knocks;
      while (s.clock >= STEP) {
        s.clock -= STEP;
        step(tb.balls, s.ev);
      }
      if (s.ev.knocks > knocksBefore) sfx.bounce();
      if (s.ev.pocketed.length > potsBefore) sfx.merge(6);
      if (!moving(tb.balls)) settle();
    }
    draw();
  });

  // ---- Input -------------------------------------------------------------

  function pointerTable(e: PointerEvent<HTMLCanvasElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    return fromScreen(((e.clientX - box.left) * cw) / box.width, ((e.clientY - box.top) * ch) / box.height);
  }

  function placeCue(x: number, y: number) {
    const tb = table.current;
    const maxX = tb.breakShot ? HEAD_STRING : LENGTH - R;
    const px = Math.max(R, Math.min(maxX, x));
    const py = Math.max(R, Math.min(WIDTH - R, y));
    if (spotFree(tb.balls, px, py, 0)) Object.assign(tb.balls.find((b) => b.n === 0)!, { x: px, y: py });
  }

  function updateAim(p: { x: number; y: number }) {
    const c = table.current.balls.find((b) => b.n === 0)!;
    const dx = c.x - p.x;
    const dy = c.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d > 0.5) aim.current.angle = Math.atan2(dy, dx);
    aim.current.power = Math.max(0, Math.min(1, (d - 5) / 60));
  }

  function onDown(e: PointerEvent<HTMLCanvasElement>) {
    if (!humanTurn) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = pointerTable(e);
    const c = table.current.balls.find((b) => b.n === 0)!;
    if (table.current.ballInHand && Math.hypot(p.x - c.x, p.y - c.y) < 9) {
      aim.current.placing = true;
      placeCue(p.x, p.y);
    } else {
      aim.current.dragging = true;
      updateAim(p);
    }
    refresh();
  }

  function onMove(e: PointerEvent<HTMLCanvasElement>) {
    if (!humanTurn) return;
    const p = pointerTable(e);
    if (aim.current.placing) placeCue(p.x, p.y);
    else if (aim.current.dragging) updateAim(p);
    else return;
    refresh();
  }

  function onUp() {
    if (aim.current.placing) {
      aim.current.placing = false;
      aimAtTarget();
      refresh();
      return;
    }
    if (!aim.current.dragging) return;
    aim.current.dragging = false;
    // Let go close to the ball to cancel.
    if (aim.current.power >= 0.05 && humanTurn) shoot(aim.current.angle, aim.current.power);
    else refresh();
  }

  useKey((key, e) => {
    if (!humanTurn) return key === " " || key.startsWith("Arrow");
    // With ball in hand, W A S D move the cue ball.
    const nudge = { w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0] }[key.toLowerCase()];
    if (nudge && table.current.ballInHand) {
      const c = table.current.balls.find((b) => b.n === 0)!;
      const step = e.shiftKey ? 0.5 : 2.5;
      const [dx, dy] = portrait ? [nudge[1], nudge[0]] : nudge;
      placeCue(c.x + dx * step, c.y + dy * step);
      refresh();
      return true;
    }
    const fine = e.shiftKey ? 0.002 : 0.012;
    if (key === "ArrowLeft") aim.current.angle -= fine;
    else if (key === "ArrowRight") aim.current.angle += fine;
    else if (key === "ArrowUp") aim.current.power = Math.min(1, aim.current.power + 0.05);
    else if (key === "ArrowDown") aim.current.power = Math.max(0.05, aim.current.power - 0.05);
    else if (key === " " || key === "Enter") {
      shoot(aim.current.angle, Math.max(0.05, aim.current.power));
      return true;
    } else return;
    refresh();
    return true;
  });

  // ---- Side panels ------------------------------------------------------

  const remaining = (p: number) => {
    const g = view.groups[p];
    if (!g) return [];
    return view.left.filter((n) => (g === "solids" ? isSolid(n) : isStripe(n)));
  };
  const label = (p: number) => {
    if (variant === "9-ball") return `${view.potted[p]} potted`;
    const g = view.groups[p];
    return g ? (g === "solids" ? "Solids" : "Stripes") : "Open table";
  };
  const size = canvasStyle(cw, ch, portrait ? 26 : 50, portrait ? 23.5 : 19);

  return (
    <div className="flex w-full flex-col items-center">
      <ol className="mb-2 flex w-full max-w-xl flex-wrap justify-center gap-1.5" aria-label="Players">
        {[0, 1].map((p) => (
          <li
            key={p}
            aria-current={p === view.turn && !over ? "true" : undefined}
            className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-sm transition-colors ${
              p === view.turn && !over ? "bg-ink font-semibold text-bg" : "glass text-muted"
            }`}
          >
            {name(p)}
            <span className="font-normal opacity-80">{label(p)}</span>
            {variant === "8-ball" && view.groups[p] && (
              <span className="flex gap-0.5" aria-label={`${remaining(p).length} left`}>
                {remaining(p).map((n) => (
                  <i
                    key={n}
                    className="size-2.5 rounded-full border border-black/20"
                    style={{ background: isStripe(n) ? `linear-gradient(#fff 25%, ${colourOf(n)} 25% 75%, #fff 75%)` : colourOf(n) }}
                  />
                ))}
              </span>
            )}
          </li>
        ))}
      </ol>

      <canvas
        ref={canvas}
        className={`${canvasClass} cursor-crosshair`}
        style={size}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        role="img"
        aria-label={`Pool table, ${variant}. ${view.left.length} balls left.`}
      />

      <div className="mt-2 flex w-full max-w-xl flex-col items-center gap-1.5">
        <p className="min-h-5 text-center text-sm text-muted" aria-live="polite">
          {note}
        </p>
        {humanTurn && (
          <div className="flex w-full max-w-sm items-center gap-3 text-sm">
            <span className="shrink-0 font-semibold">
              {view.ballInHand ? "Ball in hand: drag the cue ball to move it, or drag elsewhere to aim." : `${name(view.turn) === "You" ? "Your" : `${name(view.turn)}'s`} shot.`}
            </span>
            <span className="text-muted">{variant === "9-ball" && view.target !== null ? `Hit the ${view.target} first.` : ""}</span>
            <div className="ml-auto flex h-2.5 w-24 overflow-hidden rounded-full bg-surface-strong" role="meter" aria-label="Power" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(view.power * 100)}>
              <i className="h-full bg-linear-to-r from-classic via-puzzle to-arcade" style={{ width: `${view.power * 100}%` }} />
            </div>
          </div>
        )}
        {computerTurn && !rolling && <p className="text-sm font-semibold">The computer is lining up a shot.</p>}
      </div>
    </div>
  );
}
