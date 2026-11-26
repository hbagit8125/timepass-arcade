"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { SEAT_COLORS, seatColorIndex } from "@/components/GameSetup";
import { readSave, writeSave } from "@/lib/savedGame";
import { sfx } from "@/lib/sound";
import { useKey } from "@/lib/useKey";
import { Die, ROLL_MS, rollDie } from "../shared/Dice";
import { isScored, type GameProps, type Seat } from "../types";
import { canMove, chooseToken, HOME, LANES, SAFE, target, tokenCell, TRACK, victims, YARD, YARDS, type Player } from "./logic";

const SLUG = "ludo";
const SAVE_VERSION = 1;
const NAMES = ["Red", "Green", "Yellow", "Blue"];
const YARD_ORIGIN: [number, number][] = [[0, 0], [9, 0], [9, 9], [0, 9]];

type Saved = { seats: Seat[]; tokens: number[][]; turn: number; captures: number[] };
type Phase = "roll" | "rolling" | "choose" | "moving" | "over";

const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

const isInt = (v: unknown, min: number, max: number) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

/** Only a well-formed save for these players is used; anything else starts fresh. */
function validSave(s: Saved | null, seats: Seat[]): s is Saved {
  if (!s || !Array.isArray(s.seats) || s.seats.join() !== seats.join()) return false;
  if (!isInt(s.turn, 0, seats.length - 1)) return false;
  if (!Array.isArray(s.captures) || s.captures.length !== seats.length || !s.captures.every((c) => isInt(c, 0, 999))) return false;
  if (!Array.isArray(s.tokens) || s.tokens.length !== seats.length) return false;
  return s.tokens.every((t) => Array.isArray(t) && t.length === 4 && t.every((p) => isInt(p, -1, 56)) && !t.every((p) => p === 56));
}

function describe(progress: number) {
  if (progress === YARD) return "waiting to start";
  if (progress === HOME) return "home";
  if (progress > 50) return `${56 - progress} from home in its lane`;
  return progress === 0 ? "on its start square" : `${progress + 1} squares along`;
}

function Star({ x, y }: { x: number; y: number }) {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 ? 0.17 : 0.38;
    const a = (Math.PI / 5) * i - Math.PI / 2;
    return `${(x + 0.5 + r * Math.cos(a)).toFixed(3)},${(y + 0.5 + r * Math.sin(a)).toFixed(3)}`;
  });
  return <polygon points={pts.join(" ")} fill="var(--muted)" opacity={0.55} />;
}

export default function Ludo({ onScore, onEnd, options, resume }: GameProps) {
  const seats = useMemo<Seat[]>(() => options.seats ?? ["human", "computer"], [options.seats]);
  const difficulty = options.difficulty ?? "normal";
  const scored = isScored(options);
  const human = seats.indexOf("human");
  const colours = seats.map((_, i) => seatColorIndex(seats.length, i));
  const name = (seat: number) => (scored && seats[seat] === "human" ? "You" : NAMES[colours[seat]]);

  const [saved] = useState<Saved | null>(() => {
    if (!resume) return null;
    const s = readSave<Saved>(SLUG, SAVE_VERSION);
    return validSave(s, seats) ? s : null;
  });

  const [players, setPlayers] = useState<Player[]>(() =>
    colours.map((colour, i) => ({ colour, tokens: saved?.tokens[i] ?? [YARD, YARD, YARD, YARD] })),
  );
  const [turn, setTurn] = useState(saved?.turn ?? 0);
  const [captures, setCaptures] = useState<number[]>(() => saved?.captures ?? seats.map(() => 0));
  const [phase, setPhase] = useState<Phase>("roll");
  const [die, setDie] = useState<number | null>(null);
  const [movable, setMovable] = useState<number[]>([]);
  const [note, setNote] = useState("");

  // Latest values for the turn sequence, which runs across several timers.
  const live = useRef({ players, captures, turn, sixes: 0, roll: 0 });
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  function commitPlayers(next: Player[]) {
    live.current.players = next;
    setPlayers(next);
  }

  function scoreFor(seat: number, caps: number[], ps: Player[], won: boolean) {
    const home = ps[seat].tokens.filter((t) => t === HOME).length;
    const computers = seats.filter((s) => s === "computer").length;
    return home * 25 + caps[seat] * 10 + (won ? 100 * computers : 0);
  }

  function save(nextTurn: number) {
    writeSave<Saved>(SLUG, SAVE_VERSION, {
      seats,
      tokens: live.current.players.map((p) => p.tokens),
      turn: nextTurn,
      captures: live.current.captures,
    }, options);
  }

  function endTurn(extra: boolean) {
    const current = live.current.turn;
    const next = extra ? current : (current + 1) % seats.length;
    if (!extra) live.current.sixes = 0;
    live.current.turn = next;
    setTurn(next);
    setMovable([]);
    setPhase("roll");
    save(next);
  }

  async function roll() {
    if (phase !== "roll") return;
    const seat = live.current.turn;
    setPhase("rolling");
    sfx.click();
    await wait(ROLL_MS);
    if (!alive.current) return;
    const r = rollDie();
    live.current.roll = r;
    setDie(r);

    live.current.sixes = r === 6 ? live.current.sixes + 1 : 0;
    if (live.current.sixes === 3) {
      setNote(`${name(seat)} rolled three 6s in a row, so the turn passes.`);
      live.current.sixes = 0;
      setPhase("moving");
      await wait(900);
      if (alive.current) endTurn(false);
      return;
    }

    const choices = live.current.players[seat].tokens.flatMap((t, i) => (canMove(t, r) ? [i] : []));
    if (choices.length === 0) {
      setNote(r === 6 ? `${name(seat)} rolled 6 but can't move. Roll again.` : `${name(seat)} rolled ${r}. No token can move.`);
      setPhase("moving");
      await wait(850);
      if (alive.current) endTurn(r === 6);
      return;
    }

    if (seats[seat] === "computer") {
      setPhase("moving");
      await wait(450);
      if (!alive.current) return;
      void move(chooseToken(live.current.players, seat, r, choices, difficulty));
    } else if (choices.length === 1) {
      setPhase("moving");
      await wait(300);
      if (alive.current) void move(choices[0]);
    } else {
      setNote(`${name(seat)} rolled ${r}. Pick a token to move.`);
      setMovable(choices);
      setPhase("choose");
    }
  }

  async function move(token: number) {
    const seat = live.current.turn;
    const r = live.current.roll;
    setMovable([]);
    setPhase("moving");
    const from = live.current.players[seat].tokens[token];
    const to = target(from, r);

    const setToken = (value: number) =>
      commitPlayers(live.current.players.map((p, pi) => (pi === seat ? { ...p, tokens: p.tokens.map((t, ti) => (ti === token ? value : t)) } : p)));

    if (from === YARD) {
      setToken(0);
      sfx.merge(3);
      await wait(260);
    } else {
      for (let at = from + 1; at <= to; at++) {
        await wait(120);
        if (!alive.current) return;
        setToken(at);
        sfx.move();
      }
    }
    if (!alive.current) return;

    const hits = victims(live.current.players, seat, to);
    if (hits.length) {
      commitPlayers(
        live.current.players.map((p, pi) => ({
          ...p,
          tokens: p.tokens.map((t, ti) => (hits.some((h) => h.player === pi && h.token === ti) ? YARD : t)),
        })),
      );
      const caps = live.current.captures.map((c, i) => (i === seat ? c + hits.length : c));
      live.current.captures = caps;
      setCaptures(caps);
      const victim = name(hits[0].player);
      setNote(`${name(seat)} sent ${victim === "You" ? "your" : `${victim}'s`} token back to the start.`);
      if (seats[seat] === "human") sfx.merge(9);
      else sfx.lose();
      await wait(350);
    } else if (to === HOME) {
      setNote(`${name(seat) === "You" ? "Your" : `${name(seat)}'s`} token reached home.`);
      sfx.merge(10);
    } else {
      setNote(`${name(seat)} moved ${r}.`);
    }

    const ps = live.current.players;
    if (scored && human >= 0) onScore(scoreFor(human, live.current.captures, ps, false));

    if (ps[seat].tokens.every((t) => t === HOME)) {
      setPhase("over");
      const caps = live.current.captures;
      if (scored) {
        const humanWon = seat === human;
        const score = scoreFor(human, caps, ps, humanWon);
        onScore(score);
        onEnd({
          score,
          won: humanWon,
          title: humanWon ? "You win" : `${NAMES[colours[seat]]} wins`,
          message: humanWon
            ? `All four tokens home, with ${caps[human]} ${caps[human] === 1 ? "capture" : "captures"}.`
            : `You got ${ps[human].tokens.filter((t) => t === HOME).length} of 4 tokens home.`,
        });
      } else {
        onEnd({ score: 0, won: true, title: `${NAMES[colours[seat]]} wins`, message: `${NAMES[colours[seat]]} got all four tokens home first.` });
      }
      return;
    }

    endTurn(r === 6 || hits.length > 0 || to === HOME);
  }

  // The computer rolls by itself.
  const rollRef = useRef(roll);
  useEffect(() => {
    rollRef.current = roll;
  });
  useEffect(() => {
    if (phase !== "roll" || seats[turn] !== "computer") return;
    const id = window.setTimeout(() => void rollRef.current(), 650);
    return () => window.clearTimeout(id);
  }, [phase, turn, seats]);

  const humanTurn = seats[turn] === "human";

  function pick(token: number) {
    if (phase === "choose" && movable.includes(token)) void move(token);
  }

  useKey((key) => {
    if (key === " " || key === "Enter" || key.toLowerCase() === "r") {
      if (humanTurn && phase === "roll") void roll();
      return true;
    }
    if (/^[1-4]$/.test(key) && humanTurn) {
      pick(Number(key) - 1);
      return true;
    }
  });

  // Tokens of different players that share a cell are drawn smaller, side by side.
  const placed = players.flatMap((p, pi) =>
    p.tokens.map((progress, ti) => {
      const [x, y] = tokenCell(p.colour, progress, ti);
      return { pi, ti, progress, x, y, key: `${x},${y}` };
    }),
  );
  const crowd = new Map<string, number[]>();
  placed.forEach((t, i) => {
    if (t.progress === YARD) return;
    crowd.set(t.key, [...(crowd.get(t.key) ?? []), i]);
  });

  const active = new Set(colours);
  const size = "max-w-[min(34rem,max(15rem,calc(100dvh-23.5rem)))]";

  return (
    <div className="flex w-full flex-col items-center">
      <ol className="mb-3 flex w-full max-w-xl flex-wrap justify-center gap-1.5" aria-label="Players">
        {seats.map((seat, i) => (
          <li
            key={i}
            aria-current={i === turn && phase !== "over" ? "true" : undefined}
            className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm transition-colors ${
              i === turn && phase !== "over" ? "bg-ink font-semibold text-bg" : "glass text-muted"
            }`}
          >
            <i className="size-3 rounded-full" style={{ background: SEAT_COLORS[colours[i]] }} />
            {name(i)}
            {seat === "computer" && <span className="sr-only">, computer</span>}
            <span className="tabular-nums" aria-label={`${players[i].tokens.filter((t) => t === HOME).length} of 4 home`}>
              {players[i].tokens.filter((t) => t === HOME).length}/4
            </span>
          </li>
        ))}
      </ol>

      <svg viewBox="0 0 15 15" className={`glass w-full ${size} select-none rounded-3xl p-[2%] shadow-lift`} role="group" aria-label="Ludo board">
        {/* Corner yards */}
        {YARD_ORIGIN.map(([ox, oy], c) => (
          <g key={c} opacity={active.has(c) ? 1 : 0.28}>
            <rect x={ox + 0.1} y={oy + 0.1} width={5.8} height={5.8} rx={0.6} fill={SEAT_COLORS[c]} />
            <rect x={ox + 0.9} y={oy + 0.9} width={4.2} height={4.2} rx={0.5} fill="var(--bg)" opacity={0.85} />
            {YARDS[c].map(([x, y], k) => (
              <circle key={k} cx={x + 0.5} cy={y + 0.5} r={0.52} fill="none" stroke={SEAT_COLORS[c]} strokeWidth={0.1} />
            ))}
          </g>
        ))}

        {/* Loop */}
        {TRACK.map(([x, y], i) => {
          const startOf = i % 13 === 0 ? i / 13 : -1;
          return (
            <g key={i}>
              <rect
                x={x + 0.04}
                y={y + 0.04}
                width={0.92}
                height={0.92}
                rx={0.14}
                fill={startOf >= 0 ? SEAT_COLORS[startOf] : "var(--surface-strong)"}
                opacity={startOf >= 0 && !active.has(startOf) ? 0.4 : 1}
              />
              {SAFE.has(i) && i % 13 !== 0 && <Star x={x} y={y} />}
            </g>
          );
        })}

        {/* Lanes */}
        {LANES.map((lane, c) =>
          lane.map(([x, y], k) => (
            <rect
              key={`${c}-${k}`}
              x={x + 0.04}
              y={y + 0.04}
              width={0.92}
              height={0.92}
              rx={0.14}
              fill={SEAT_COLORS[c]}
              opacity={active.has(c) ? 0.85 : 0.3}
            />
          )),
        )}

        {/* Centre */}
        {[
          "6,6 6,9 7.5,7.5",
          "6,6 9,6 7.5,7.5",
          "9,6 9,9 7.5,7.5",
          "6,9 9,9 7.5,7.5",
        ].map((pts, c) => (
          <polygon key={c} points={pts} fill={SEAT_COLORS[c]} opacity={active.has(c) ? 0.9 : 0.3} />
        ))}

        {/* Tokens */}
        {placed.map((t, i) => {
          const group = crowd.get(t.key);
          let dx = 0;
          let dy = 0;
          let r = 0.36;
          if (group && group.length > 1) {
            const k = group.indexOf(i);
            const spread = t.progress === HOME ? 0.2 : 0.22;
            dx = ((k % 2) * 2 - 1) * spread;
            dy = (Math.floor(k / 2) * 2 - (group.length > 2 ? 1 : 0)) * spread;
            r = 0.26;
          }
          const canPick = phase === "choose" && t.pi === turn && movable.includes(t.ti);
          const colour = SEAT_COLORS[players[t.pi].colour];
          const label = `${name(t.pi) === "You" ? "Your" : `${name(t.pi)}'s`} token ${t.ti + 1}, ${describe(t.progress)}`;
          return (
            <g
              key={`${t.pi}-${t.ti}`}
              style={{ transform: `translate(${t.x + 0.5 + dx}px, ${t.y + 0.5 + dy}px)`, transition: "transform 110ms ease-out" }}
              {...(canPick
                ? {
                    role: "button",
                    tabIndex: 0,
                    "aria-label": `Move ${label}`,
                    onClick: () => pick(t.ti),
                    onKeyDown: (e: KeyboardEvent) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        pick(t.ti);
                      }
                    },
                    className: "cursor-pointer outline-none [&:focus-visible>circle:first-child]:stroke-[0.16]",
                  }
                : { "aria-label": label, role: "img" })}
            >
              {canPick && <circle r={r + 0.18} fill="none" stroke="var(--ink)" strokeWidth={0.08} className="motion-safe:animate-pulse" />}
              <circle r={r} fill={colour} stroke="#17132f" strokeWidth={0.07} />
              <circle r={r * 0.45} fill="#fff" opacity={0.75} />
              {canPick && (
                <text fontSize={0.32} textAnchor="middle" dominantBaseline="central" fill="#17132f" fontWeight={800}>
                  {t.ti + 1}
                </text>
              )}
              {/* A bigger invisible target makes tokens easy to tap. */}
              {canPick && <circle r={0.75} fill="transparent" />}
            </g>
          );
        })}
      </svg>

      <div className={`mt-3 flex w-full ${size} items-center gap-3`}>
        <Die value={die} rolling={phase === "rolling"} color={SEAT_COLORS[colours[turn]]} />
        <div className="min-w-0 flex-1">
          <p className="text-sm text-muted" aria-live="polite">
            {note}
          </p>
          {phase === "roll" && (
            <p className="text-sm font-semibold">
              {humanTurn ? (name(turn) === "You" ? "Your turn. Roll the dice." : `${name(turn)}'s turn. Roll the dice.`) : `${name(turn)} is rolling.`}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => void roll()}
          disabled={!humanTurn || phase !== "roll"}
          className="h-13 shrink-0 rounded-full bg-ink px-6 font-semibold text-bg transition-[opacity,scale] active:scale-95 disabled:opacity-35"
        >
          Roll
        </button>
      </div>
      {scored && human >= 0 && (
        <p className="mt-2 text-xs text-muted">
          Captures {captures[human]}
        </p>
      )}
    </div>
  );
}
