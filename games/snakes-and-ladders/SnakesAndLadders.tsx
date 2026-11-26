"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { SEAT_COLORS, seatColorIndex } from "@/components/GameSetup";
import { readSave, writeSave } from "@/lib/savedGame";
import { sfx } from "@/lib/sound";
import { useKey } from "@/lib/useKey";
import { Die, ROLL_MS, rollDie } from "../shared/Dice";
import { isScored, type GameProps, type Seat } from "../types";

const SLUG = "snakes-and-ladders";
const SAVE_VERSION = 1;
const NAMES = ["Red", "Green", "Yellow", "Blue"];

// Our own board. Key: where you land, value: where you end up.
const LADDERS: Record<number, number> = { 3: 22, 8: 30, 20: 41, 28: 55, 36: 57, 51: 72, 63: 81, 71: 92, 80: 99 };
const SNAKES: Record<number, number> = { 17: 4, 32: 10, 48: 26, 54: 34, 62: 18, 66: 45, 88: 67, 94: 75, 97: 78 };

/** Centre of a square in board units (the board is 100 × 100; row 1 is at the bottom). */
function centre(square: number) {
  const row = Math.floor((square - 1) / 10);
  const inRow = (square - 1) % 10;
  const col = row % 2 === 0 ? inRow : 9 - inRow;
  return { x: col * 10 + 5, y: (9 - row) * 10 + 5 };
}

/** Where a token is drawn: square 0 is the start strip under the board. */
function tokenPoint(square: number, seat: number) {
  if (square === 0) return { x: 20 + seat * 9, y: 106 };
  return centre(square);
}

type Saved = { seats: Seat[]; pos: number[]; turn: number; rolls: number[] };

const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

const isInt = (v: unknown, min: number, max: number) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

/** Only a well-formed save for these players is used; anything else starts fresh. */
function validSave(s: Saved | null, seats: Seat[]): s is Saved {
  if (!s || !Array.isArray(s.seats) || s.seats.join() !== seats.join()) return false;
  if (!isInt(s.turn, 0, seats.length - 1)) return false;
  // 99 at most: a player on 100 would already have won.
  if (!Array.isArray(s.pos) || s.pos.length !== seats.length || !s.pos.every((p) => isInt(p, 0, 99))) return false;
  return Array.isArray(s.rolls) && s.rolls.length === seats.length && s.rolls.every((r) => isInt(r, 0, 99999));
}

function Ladder({ from, to }: { from: number; to: number }) {
  const a = centre(from);
  const b = centre(to);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  const nx = (-dy / len) * 1.7;
  const ny = (dx / len) * 1.7;
  const rungs = Math.max(2, Math.floor(len / 4));
  return (
    <g stroke="var(--puzzle)" strokeLinecap="round" opacity={0.9}>
      <line x1={a.x + nx} y1={a.y + ny} x2={b.x + nx} y2={b.y + ny} strokeWidth={0.9} />
      <line x1={a.x - nx} y1={a.y - ny} x2={b.x - nx} y2={b.y - ny} strokeWidth={0.9} />
      {Array.from({ length: rungs }, (_, i) => {
        const t = (i + 0.5) / rungs;
        const x = a.x + dx * t;
        const y = a.y + dy * t;
        return <line key={i} x1={x + nx} y1={y + ny} x2={x - nx} y2={y - ny} strokeWidth={0.7} />;
      })}
    </g>
  );
}

function Snake({ head, tail }: { head: number; tail: number }) {
  const a = centre(head);
  const b = centre(tail);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  const nx = -dy / len;
  const ny = dx / len;
  const waves = Math.max(1.5, len / 14);
  const points = Array.from({ length: 41 }, (_, i) => {
    const t = i / 40;
    const swing = Math.sin(t * Math.PI * 2 * waves) * 2.4 * Math.sin(t * Math.PI);
    return `${(a.x + dx * t + nx * swing).toFixed(2)},${(a.y + dy * t + ny * swing).toFixed(2)}`;
  });
  return (
    <g>
      <polyline points={points.join(" ")} fill="none" stroke="var(--arcade)" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" opacity={0.9} />
      <circle cx={a.x} cy={a.y} r={2.3} fill="var(--arcade)" />
      <circle cx={a.x - 0.8} cy={a.y - 0.6} r={0.45} fill="#17132f" />
      <circle cx={a.x + 0.8} cy={a.y - 0.6} r={0.45} fill="#17132f" />
    </g>
  );
}

export default function SnakesAndLadders({ onScore, onEnd, options, resume }: GameProps) {
  const seats = useMemo<Seat[]>(() => options.seats ?? ["human", "computer"], [options.seats]);
  const scored = isScored(options);
  const colour = (seat: number) => seatColorIndex(seats.length, seat);
  const name = (seat: number) => (scored && seats[seat] === "human" ? "You" : NAMES[colour(seat)]);

  const [saved] = useState<Saved | null>(() => {
    if (!resume) return null;
    const s = readSave<Saved>(SLUG, SAVE_VERSION);
    return validSave(s, seats) ? s : null;
  });
  const [pos, setPos] = useState<number[]>(() => saved?.pos ?? seats.map(() => 0));
  const [turn, setTurn] = useState(saved?.turn ?? 0);
  const [rolls, setRolls] = useState<number[]>(() => saved?.rolls ?? seats.map(() => 0));
  const [die, setDie] = useState<number | null>(null);
  const [busy, setBusy] = useState(false); // rolling or moving
  const [rolling, setRolling] = useState(false);
  const [winner, setWinner] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const posRef = useRef(pos);
  useEffect(() => {
    posRef.current = pos;
  }, [pos]);

  async function play() {
    if (busy || winner !== null) return;
    setBusy(true);
    setRolling(true);
    sfx.click();
    await wait(ROLL_MS);
    if (!alive.current) return;
    const roll = rollDie();
    setRolling(false);
    setDie(roll);
    const nextRolls = rolls.map((r, i) => (i === turn ? r + 1 : r));
    setRolls(nextRolls);

    const start = posRef.current[turn];
    let at = start;
    if (start + roll > 100) {
      setNote(`${name(turn)} rolled ${roll} and needs exactly ${100 - start} to finish.`);
      await wait(500);
    } else {
      for (let step = 0; step < roll; step++) {
        await wait(150);
        if (!alive.current) return;
        at += 1;
        setPos((p) => p.map((v, i) => (i === turn ? at : v)));
        sfx.move();
      }
      const jump = LADDERS[at] ?? SNAKES[at];
      if (jump) {
        await wait(260);
        if (!alive.current) return;
        const up = jump > at;
        setNote(`${name(turn)} ${up ? "climbed a ladder" : "was bitten by a snake"}: ${at} to ${jump}.`);
        at = jump;
        setPos((p) => p.map((v, i) => (i === turn ? at : v)));
        if (up) sfx.merge(8);
        else sfx.lose();
        await wait(520);
      } else {
        setNote(`${name(turn)} rolled ${roll}.`);
      }
    }
    if (!alive.current) return;

    if (at === 100) {
      setWinner(turn);
      setBusy(false);
      const humanWon = seats[turn] === "human";
      const computers = seats.filter((s) => s === "computer").length;
      if (scored) {
        const score = humanWon ? 100 * computers : 0;
        if (humanWon) onScore(score);
        onEnd({
          score,
          won: humanWon,
          title: humanWon ? "You win" : `${NAMES[colour(turn)]} wins`,
          message: humanWon ? `You reached 100 in ${nextRolls[turn]} rolls.` : "The computer reached 100 first.",
        });
      } else {
        onEnd({ score: 0, won: true, title: `${NAMES[colour(turn)]} wins`, message: `${NAMES[colour(turn)]} reached 100 in ${nextRolls[turn]} rolls.` });
      }
      return;
    }

    // A 6 rolls again.
    const next = roll === 6 ? turn : (turn + 1) % seats.length;
    if (roll === 6) setNote((n) => `${n} A 6, so ${name(turn) === "You" ? "you roll" : `${name(turn)} rolls`} again.`);
    setTurn(next);
    setBusy(false);
    writeSave<Saved>(SLUG, SAVE_VERSION, {
      seats,
      pos: posRef.current.map((v, i) => (i === turn ? at : v)),
      turn: next,
      rolls: nextRolls,
    }, options);
  }

  // The computer rolls by itself.
  const playRef = useRef(play);
  useEffect(() => {
    playRef.current = play;
  });
  useEffect(() => {
    if (busy || winner !== null || seats[turn] !== "computer") return;
    const id = window.setTimeout(() => playRef.current(), 650);
    return () => window.clearTimeout(id);
  }, [busy, winner, turn, seats]);

  const humanTurn = seats[turn] === "human" && winner === null;

  useKey((key) => {
    if (key === " " || key === "Enter" || key.toLowerCase() === "r") {
      if (humanTurn) void play();
      return true;
    }
  });

  // Tokens sharing a square sit side by side.
  const offsets = (seat: number) => {
    const square = pos[seat];
    if (square === 0) return { dx: 0, dy: 0 };
    const here = pos.map((p, i) => (p === square ? i : -1)).filter((i) => i >= 0);
    if (here.length === 1) return { dx: 0, dy: 0 };
    const k = here.indexOf(seat);
    return { dx: (k % 2 ? 1 : -1) * 2.1, dy: (k < 2 ? -1 : 1) * (here.length > 2 ? 2.1 : 0) };
  };

  return (
    <div className="flex w-full flex-col items-center">
      <ol className="mb-3 flex w-full max-w-xl flex-wrap justify-center gap-1.5" aria-label="Players">
        {seats.map((seat, i) => (
          <li
            key={i}
            aria-current={i === turn && winner === null ? "true" : undefined}
            className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm transition-colors ${
              i === turn && winner === null ? "bg-ink font-semibold text-bg" : "glass text-muted"
            }`}
          >
            <i className="size-3 rounded-full" style={{ background: SEAT_COLORS[colour(i)] }} />
            {name(i)}
            {seat === "computer" && <span className="sr-only">, computer</span>}
            <span className="tabular-nums">{pos[i] || "start"}</span>
          </li>
        ))}
      </ol>

      <svg
        viewBox="0 0 100 112"
        className="glass w-full max-w-[min(34rem,max(14rem,calc((100dvh-24rem)*0.89)))] select-none rounded-3xl p-[2.5%] shadow-lift"
        role="img"
        aria-label={`Snakes and Ladders board. ${seats.map((_, i) => `${name(i)} on ${pos[i] || "start"}`).join(", ")}.`}
      >
        {Array.from({ length: 100 }, (_, i) => {
          const sq = i + 1;
          const { x, y } = centre(sq);
          const row = Math.floor(i / 10);
          return (
            <g key={sq}>
              <rect
                x={x - 5}
                y={y - 5}
                width={10}
                height={10}
                fill={sq === 100 ? "color-mix(in oklab, var(--board) 45%, transparent)" : (row + (i % 10)) % 2 ? "var(--surface-strong)" : "color-mix(in oklab, var(--board) 16%, transparent)"}
              />
              <text x={x - 4.2} y={y - 2.6} fontSize={2.5} fill="var(--muted)" fontWeight={600}>
                {sq}
              </text>
            </g>
          );
        })}
        <rect x={0} y={0} width={100} height={100} fill="none" stroke="var(--line)" strokeWidth={0.4} />
        {/* Square 100, the goal, is top left. */}
        <rect x={0.4} y={0.4} width={9.2} height={9.2} rx={1} fill="none" stroke="var(--board)" strokeWidth={0.8} />

        {Object.entries(LADDERS).map(([a, b]) => (
          <Ladder key={a} from={Number(a)} to={b} />
        ))}
        {Object.entries(SNAKES).map(([a, b]) => (
          <Snake key={a} head={Number(a)} tail={b} />
        ))}

        <text x={3} y={107} fontSize={3} fill="var(--muted)" dominantBaseline="middle" fontWeight={600}>
          Start
        </text>

        {seats.map((_, i) => {
          const p = tokenPoint(pos[i], i);
          const o = offsets(i);
          return (
            <g
              key={i}
              style={{
                transform: `translate(${p.x + o.dx}px, ${p.y + o.dy}px)`,
                transition: "transform 140ms ease-out",
              }}
            >
              {i === turn && winner === null && <circle r={4.4} fill="none" stroke="var(--ink)" strokeWidth={0.6} className="motion-safe:animate-pulse" />}
              <circle r={3.1} fill={SEAT_COLORS[colour(i)]} stroke="#17132f" strokeWidth={0.6} />
              <circle r={1.1} cx={-0.9} cy={-0.9} fill="#fff" opacity={0.55} />
            </g>
          );
        })}
      </svg>

      <div className="mt-3 flex w-full max-w-[min(34rem,max(14rem,calc((100dvh-24rem)*0.89)))] items-center gap-3">
        <Die value={die} rolling={rolling} color={SEAT_COLORS[colour(turn)]} />
        <div className="min-w-0 flex-1">
          <p className="text-sm text-muted" aria-live="polite">
            {winner !== null ? `${name(winner)} reached 100.` : note}
          </p>
          {winner === null && !busy && (
            <p className="text-sm font-semibold">
              {humanTurn ? (name(turn) === "You" ? "Your turn. Roll the dice." : `${name(turn)}'s turn. Roll the dice.`) : `${name(turn)} is rolling.`}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => void play()}
          disabled={!humanTurn || busy}
          className="h-13 shrink-0 rounded-full bg-ink px-6 font-semibold text-bg transition-[opacity,scale] active:scale-95 disabled:opacity-35"
        >
          Roll
        </button>
      </div>
    </div>
  );
}
