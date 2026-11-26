"use client";

import { Bot, Play, RotateCcw, User } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { GameMeta } from "@/games/registry";
import { isScored, type Difficulty, type GameOptions, type Seat } from "@/games/types";

export const SEAT_COLORS = ["#f2546b", "#22c389", "#f5b82e", "#4a9dff"];

type Choice<T extends string> = { value: T; label: string; icon?: ReactNode };

function Segmented<T extends string>({
  label,
  value,
  choices,
  onChange,
}: {
  label: string;
  value: T | undefined;
  choices: Choice<T>[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1 rounded-full bg-surface-strong p-1">
      {choices.map((c) => {
        const on = c.value === value;
        return (
          <button
            key={c.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(c.value)}
            className={`inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full px-3 text-sm font-medium transition-colors ${
              on ? "bg-ink text-bg" : "text-muted hover:text-ink"
            }`}
          >
            {c.icon}
            {c.label}
          </button>
        );
      })}
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-2">
      <span className="text-sm font-medium text-muted">{label}</span>
      {children}
    </div>
  );
}

const DIFFICULTIES: Choice<Difficulty>[] = [
  { value: "easy", label: "Easy" },
  { value: "normal", label: "Normal" },
  { value: "hard", label: "Hard" },
];

/** Who plays and how, chosen before the game starts. */
export function GameSetup({
  game,
  initial,
  canContinue,
  onStart,
}: {
  game: GameMeta;
  initial: GameOptions;
  canContinue: boolean;
  onStart: (options: GameOptions, resume: boolean) => void;
}) {
  const spec = game.setup!;
  const [o, setO] = useState<GameOptions>(initial);
  // Every colour's last choice, including colours hidden by a smaller player count.
  const [byColour, setByColour] = useState<Record<number, Seat>>(() =>
    Object.fromEntries((initial.seats ?? []).map((kind, i) => [seatColorIndex(initial.seats!.length, i), kind])),
  );
  const update = (patch: Partial<GameOptions>) => setO((prev) => ({ ...prev, ...patch }));

  const seats = o.seats ?? [];
  const humans = seats.filter((s) => s === "human").length;
  const hasComputer = spec.seats ? seats.includes("computer") : o.opponent !== "friend";
  const valid = !spec.seats || humans >= 1;

  // Keep each colour's choice when the number of players changes (colours move
  // between seats, e.g. Yellow is seat 2 of 2 but seat 3 of 4).
  function setPlayers(n: number) {
    const next: Seat[] = Array.from({ length: n }, (_, i) => byColour[seatColorIndex(n, i)] ?? "computer");
    if (!next.includes("human")) next[0] = "human";
    update({ seats: next });
  }

  function setSeat(i: number, kind: Seat) {
    setByColour((m) => ({ ...m, [seatColorIndex(seats.length, i)]: kind }));
    update({ seats: seats.map((s, k) => (k === i ? kind : s)) });
  }

  const seatChoices: Choice<Seat>[] = [
    { value: "human", label: "Person", icon: <User className="size-4" aria-hidden /> },
    { value: "computer", label: "Computer", icon: <Bot className="size-4" aria-hidden /> },
  ];

  return (
    <div className="glass w-full max-w-md rounded-3xl p-5 shadow-lift sm:p-6">
      <h2 className="font-display text-2xl font-bold tracking-tight">Who&apos;s playing?</h2>

      <div className="mt-5 grid gap-5">
        {spec.opponent && (
          <Row label="Play against">
            <Segmented
              label="Play against"
              value={o.opponent}
              onChange={(opponent) => update({ opponent })}
              choices={[
                { value: "computer", label: "Computer", icon: <Bot className="size-4" aria-hidden /> },
                { value: "friend", label: "A friend", icon: <User className="size-4" aria-hidden /> },
              ]}
            />
          </Row>
        )}

        {spec.seats && (
          <>
            <Row label="Players">
              <Segmented
                label="Number of players"
                value={String(seats.length)}
                onChange={(n) => setPlayers(Number(n))}
                choices={Array.from({ length: spec.seats.max - spec.seats.min + 1 }, (_, i) => {
                  const n = String(spec.seats!.min + i);
                  return { value: n, label: n };
                })}
              />
            </Row>
            <div className="grid gap-2.5">
              {seats.map((seat, i) => (
                <div key={i} className="flex items-center gap-3">
                  <span className="flex w-20 shrink-0 items-center gap-2 text-sm font-semibold">
                    <i className="size-4 rounded-full" style={{ background: SEAT_COLORS[seatColorIndex(seats.length, i)] }} />
                    {spec.seats!.names[seatColorIndex(seats.length, i)]}
                  </span>
                  <div className="flex-1">
                    <Segmented
                      label={`${spec.seats!.names[seatColorIndex(seats.length, i)]} player`}
                      value={seat}
                      onChange={(kind) => setSeat(i, kind)}
                      choices={seatChoices}
                    />
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {spec.side && o.opponent !== "friend" && (
          <Row label="You play">
            <Segmented
              label="You play"
              value={o.side}
              onChange={(side) => update({ side })}
              choices={[
                { value: "white", label: "White" },
                { value: "black", label: "Black" },
              ]}
            />
          </Row>
        )}

        {spec.difficulty && hasComputer && (
          <Row label="Computer">
            <Segmented label="Computer difficulty" value={o.difficulty} onChange={(difficulty) => update({ difficulty })} choices={DIFFICULTIES} />
          </Row>
        )}

        {spec.variants && (
          <Row label="Rules">
            <Segmented
              label="Rules"
              value={o.variant}
              onChange={(variant) => update({ variant })}
              choices={spec.variants.map((v) => ({ value: v.id, label: v.label }))}
            />
          </Row>
        )}
      </div>

      <p className="mt-5 text-sm text-muted" aria-live="polite">
        {!valid
          ? "At least one player needs to be a person."
          : isScored(o)
            ? "This game counts towards your best score."
            : "A game between friends. It shows who won and doesn't change your best score."}
      </p>

      <div className="mt-4 grid gap-2">
        {canContinue && (
          <p className="text-sm text-muted">You have a game in progress. Continuing keeps its own players and settings.</p>
        )}
        {canContinue && (
          <button
            type="button"
            onClick={() => onStart(o, true)}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-linear-to-r from-puzzle to-arcade font-semibold text-on-accent transition-transform hover:scale-[1.02] active:scale-[0.98]"
          >
            <Play className="size-4" aria-hidden />
            Continue saved game
          </button>
        )}
        <button
          type="button"
          onClick={() => onStart(o, false)}
          disabled={!valid}
          className={`inline-flex h-12 items-center justify-center gap-2 rounded-full font-semibold transition-transform hover:scale-[1.02] active:scale-[0.98] disabled:opacity-40 disabled:hover:scale-100 ${
            canContinue ? "glass" : "bg-linear-to-r from-puzzle to-arcade text-on-accent"
          }`}
        >
          {canContinue ? <RotateCcw className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
          {canContinue ? "Start a new game" : "Start game"}
        </button>
      </div>
    </div>
  );
}

/**
 * Which colour a seat gets. Two players sit opposite each other (Red and Yellow),
 * as on a real Ludo board; three use Red, Green, Yellow.
 */
export function seatColorIndex(players: number, seat: number): number {
  if (players === 2) return seat === 0 ? 0 : 2;
  return seat;
}
