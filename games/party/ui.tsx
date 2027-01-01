"use client";

import { Minus, Pause, Play, Plus, UserPlus, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { sfx } from "@/lib/sound";
import { MAX_NAME } from "./players";

// Shared building blocks for the pass-the-phone party games.

export const primary =
  "inline-flex h-13 w-full items-center justify-center gap-2 whitespace-nowrap rounded-full bg-(--cat) px-6 font-semibold text-on-accent transition-transform hover:scale-[1.02] active:scale-[0.98] disabled:opacity-40 disabled:hover:scale-100";
export const secondary =
  "glass inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-full px-5 text-sm font-medium transition-colors hover:bg-surface-strong disabled:opacity-40";

export function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`glass w-full max-w-md rounded-3xl p-5 shadow-lift sm:p-6 ${className}`}>{children}</div>;
}

export function Title({ children }: { children: ReactNode }) {
  return <h2 className="font-display text-2xl font-bold tracking-tight text-balance">{children}</h2>;
}

/** Editable list of player names. */
export function PlayerEditor({ names, onChange, min, max }: { names: string[]; onChange: (n: string[]) => void; min: number; max: number }) {
  const added = useRef(false);
  const last = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (added.current) last.current?.focus();
    added.current = false;
  }, [names.length]);

  return (
    // grid-cols-1 lets the rows shrink below the inputs' natural width on narrow phones.
    <div className="grid grid-cols-1 gap-2">
      <ol className="grid grid-cols-1 gap-2">
        {names.map((name, i) => (
          <li key={i} className="flex min-w-0 items-center gap-2">
            <span className="w-6 shrink-0 text-right text-sm font-semibold tabular-nums text-muted" aria-hidden>
              {i + 1}
            </span>
            <label className="sr-only" htmlFor={`player-${i}`}>
              Player {i + 1} name
            </label>
            <input
              id={`player-${i}`}
              ref={i === names.length - 1 ? last : undefined}
              value={name}
              maxLength={MAX_NAME}
              autoComplete="off"
              enterKeyHint="next"
              onChange={(e) => onChange(names.map((n, k) => (k === i ? e.target.value : n)))}
              size={1}
              className="h-12 w-full min-w-0 flex-1 rounded-2xl border-2 border-transparent bg-surface-strong px-4 text-base outline-none transition-colors focus:border-(--cat)"
            />
            <button
              type="button"
              onClick={() => onChange(names.filter((_, k) => k !== i))}
              disabled={names.length <= min}
              aria-label={`Remove ${name.trim() || `player ${i + 1}`}`}
              className="grid size-12 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-surface-strong hover:text-ink disabled:opacity-30"
            >
              <X className="size-5" aria-hidden />
            </button>
          </li>
        ))}
      </ol>
      <button
        type="button"
        onClick={() => {
          added.current = true;
          onChange([...names, `Player ${names.length + 1}`]);
        }}
        disabled={names.length >= max}
        className={`${secondary} mt-1 w-full`}
      >
        <UserPlus className="size-4" aria-hidden />
        {names.length >= max ? `${max} players is the most` : "Add a player"}
      </button>
    </div>
  );
}

/** A number with − and + buttons. */
export function Stepper({ label, value, min, max, onChange, unit = "" }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void; unit?: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm font-medium">{label}</span>
      <div className="flex items-center gap-1 rounded-full bg-surface-strong p-1">
        <button type="button" onClick={() => onChange(value - 1)} disabled={value <= min} aria-label={`Fewer: ${label}`} className="grid size-11 place-items-center rounded-full transition-colors hover:bg-surface disabled:opacity-30">
          <Minus className="size-4" aria-hidden />
        </button>
        <output aria-live="polite" aria-label={label} className="min-w-14 text-center font-display text-lg font-bold tabular-nums">
          {value}
          {unit}
        </output>
        <button type="button" onClick={() => onChange(value + 1)} disabled={value >= max} aria-label={`More: ${label}`} className="grid size-11 place-items-center rounded-full transition-colors hover:bg-surface disabled:opacity-30">
          <Plus className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}

/** An on/off switch with a label. Tapping the words also flips it. */
export function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex w-full cursor-pointer items-center justify-between gap-3 py-1">
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span className="block text-sm text-muted">{hint}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-11 w-14 shrink-0 rounded-full transition-colors before:absolute before:inset-x-1 before:inset-y-2 before:rounded-full before:transition-colors ${
          checked ? "before:bg-(--cat)" : "before:bg-surface-strong"
        }`}
      >
        <span className={`absolute left-1 top-3 size-5 rounded-full bg-ink transition-transform ${checked ? "translate-x-7" : "translate-x-1"}`} />
      </button>
    </label>
  );
}

/** "Pass the phone to …": only that player should look past this screen. */
export function PassPhone({ name, note, onReady, step }: { name: string; note?: string; onReady: () => void; step?: string }) {
  return (
    <Panel className="text-center">
      {step && <p className="text-sm font-medium text-muted">{step}</p>}
      <p className="mt-2 text-muted">Pass the phone to</p>
      <p className="mt-1 break-words font-display text-4xl font-extrabold tracking-tight text-(--cat-ink)">{name}</p>
      <p className="mx-auto mt-3 max-w-xs text-sm text-muted">{note ?? `Only ${name} should look at the screen now.`}</p>
      <button type="button" onClick={onReady} className={`${primary} mt-6`}>
        <span className="truncate">I&apos;m {name}</span>
      </button>
    </Panel>
  );
}

/** A card that turns over when it appears. */
export function Reveal({ children }: { children: ReactNode }) {
  return <div className="motion-safe:animate-[card-turn_320ms_ease-out]">{children}</div>;
}

/** Tappable list of players; the chosen one is filled in. */
export function PlayerPicker({
  names,
  choices,
  picked,
  onPick,
  label,
}: {
  names: string[];
  choices: number[];
  picked: number | null;
  onPick: (i: number) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-2">
      {choices.map((i) => {
        const on = picked === i;
        return (
          <button
            key={i}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onPick(i)}
            className={`flex h-12 min-w-0 items-center justify-center rounded-2xl px-3 text-sm font-semibold transition-colors ${
              on ? "bg-(--cat) text-on-accent" : "bg-surface-strong hover:bg-[color-mix(in_oklab,var(--cat)_22%,var(--surface-strong))]"
            }`}
          >
            <span className="truncate">{names[i]}</span>
          </button>
        );
      })}
    </div>
  );
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Discussion timer. Says the time in words and ends with a sound. */
export function Timer({ seconds, onDone, doneLabel }: { seconds: number; onDone: () => void; doneLabel: string }) {
  const [left, setLeft] = useState(seconds);
  const [running, setRunning] = useState(true);
  const deadline = useRef(0);

  useEffect(() => {
    if (!running || left <= 0) return;
    deadline.current = Date.now() + left * 1000;
    const id = window.setInterval(() => {
      const next = Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000));
      setLeft(next);
      if (next === 0) {
        window.clearInterval(id);
        sfx.win();
      } else if (next <= 5) sfx.click();
    }, 250);
    return () => window.clearInterval(id);
    // Restart only when paused/resumed or time is added, not every tick.
  }, [running]); // eslint-disable-line react-hooks/exhaustive-deps

  const over = left === 0;
  return (
    <div className="grid gap-4 text-center">
      <p className={`font-display text-6xl font-extrabold tabular-nums tracking-tight ${over ? "text-(--cat-ink)" : left <= 10 ? "text-arcade" : ""}`} aria-hidden>
        {clock(left)}
      </p>
      <p className="-mt-2 text-sm font-medium text-muted" aria-live="polite">
        {over ? "Time's up." : left <= 10 ? `Only ${left} seconds left.` : running ? `${clock(left)} left to talk it over.` : "Timer paused."}
      </p>
      <div className="flex justify-center gap-2">
        <button
          type="button"
          onClick={() => setRunning((r) => !r)}
          disabled={over}
          className={secondary}
        >
          {running ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
          {running ? "Pause" : "Resume"}
        </button>
        <button
          type="button"
          onClick={() => {
            setRunning(false);
            setLeft((l) => l + 30);
            window.setTimeout(() => setRunning(true), 0);
          }}
          className={secondary}
        >
          <Plus className="size-4" aria-hidden />
          30 seconds
        </button>
      </div>
      <button type="button" onClick={onDone} className={primary}>
        {doneLabel}
      </button>
    </div>
  );
}
