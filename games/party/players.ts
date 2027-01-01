"use client";

import { useState } from "react";

// Player names for party games, kept in this browser so a group can play
// Mafia and Imposter without typing their names again.

const KEY = "timepass-party-players";
export const MAX_NAME = 16;

const defaults = (n: number) => Array.from({ length: n }, (_, i) => `Player ${i + 1}`);

function load(min: number): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (Array.isArray(raw) && raw.length && raw.every((x) => typeof x === "string")) {
      const names = raw.map((x: string) => x.slice(0, MAX_NAME)).slice(0, 15);
      while (names.length < min) names.push(`Player ${names.length + 1}`);
      return names;
    }
  } catch {}
  return defaults(Math.max(min, 5));
}

/** The saved names (at least `min` of them), and a setter that saves. */
export function usePlayers(min: number) {
  // Party games only render in the browser, so saved names can be read straight away.
  const [names, setNames] = useState<string[]>(() => load(min));
  const save = (next: string[]) => {
    setNames(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {}
  };
  return [names, save] as const;
}

/** Names as they'll be shown in the game: trimmed, never blank, never repeated. */
export function cleanNames(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((raw, i) => {
    const base = raw.trim() || `Player ${i + 1}`;
    const key = base.toLowerCase();
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    return n === 1 ? base : `${base} ${n}`;
  });
}

/** A setting remembered in this browser; falls back to `initial` if the saved value looks wrong. */
export function useRemembered<T>(key: string, initial: T, valid: (v: unknown) => boolean = (v) => typeof v === typeof initial) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(`timepass-party-${key}`);
      if (raw !== null) {
        const parsed = JSON.parse(raw) as unknown;
        if (valid(parsed)) return parsed as T;
      }
    } catch {}
    return initial;
  });
  const save = (next: T) => {
    setValue(next);
    try {
      localStorage.setItem(`timepass-party-${key}`, JSON.stringify(next));
    } catch {}
  };
  return [value, save] as const;
}
