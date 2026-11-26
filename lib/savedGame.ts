// A game in progress, kept in this browser so a long game (Ludo, Chess)
// can be continued later. Games write it after each move; the shell
// clears it when a game ends or a new one starts.

const key = (slug: string) => `timepass-save-${slug}`;

type Envelope<T> = { v: number; data: T };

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

export function writeSave<T>(slug: string, version: number, data: T) {
  try {
    localStorage.setItem(key(slug), JSON.stringify({ v: version, data } satisfies Envelope<T>));
  } catch {
    // Storage full or blocked: the game just won't be resumable.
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
