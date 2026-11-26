// A game in progress, kept in this browser so a long game (Ludo, Chess)
// can be continued later. Games write it after each move; the shell
// clears it when a game ends or a new one starts.

const key = (slug: string) => `timepass-save-${slug}`;

import type { GameOptions } from "@/games/types";

type Envelope<T> = { v: number; data: T; options?: GameOptions };

export function readSave<T>(slug: string, version: number): T | null {
  try {
    const raw = localStorage.getItem(key(slug));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Envelope<T>;
    return parsed && parsed.v === version ? parsed.data : null;
  } catch {
    return null;
  }
}

export function writeSave<T>(slug: string, version: number, data: T, options?: GameOptions) {
  try {
    localStorage.setItem(key(slug), JSON.stringify({ v: version, data, options } satisfies Envelope<T>));
  } catch {
    // Storage full or blocked: the game just won't be resumable.
  }
}

/** The setup a saved game was played with, so "Continue" restores it as it was. */
export function savedOptions(slug: string): GameOptions | null {
  try {
    const raw = localStorage.getItem(key(slug));
    const parsed = raw ? (JSON.parse(raw) as Envelope<unknown>) : null;
    return parsed?.options && typeof parsed.options === "object" ? parsed.options : null;
  } catch {
    return null;
  }
}

export function clearSave(slug: string) {
  try {
    localStorage.removeItem(key(slug));
  } catch {}
}

export function hasSave(slug: string): boolean {
  try {
    return localStorage.getItem(key(slug)) !== null;
  } catch {
    return false;
  }
}
