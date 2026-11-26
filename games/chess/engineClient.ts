"use client";

import type { Difficulty } from "../types";
import type { EngineMove } from "./engine";

let worker: Worker | null = null;
let failed = false;
let nextId = 0;
const pending = new Map<number, { fen: string; difficulty: Difficulty; resolve: (m: EngineMove | null) => void }>();
const fileRequests = new Map<number, (files: string[]) => void>();

/** Runs the engine on the main thread, if the worker can't be used. */
async function fallback(fen: string, difficulty: Difficulty) {
  const { bestMove } = await import("./engine");
  return bestMove(fen, difficulty);
}

function getWorker(): Worker | null {
  if (worker || failed || typeof Worker === "undefined") return worker;
  try {
    worker = new Worker(new URL("./engine.worker.ts", import.meta.url));
    worker.onmessage = (e: MessageEvent<{ id: number; move?: EngineMove | null; files?: string[] }>) => {
      const { id, move, files } = e.data;
      if (files) {
        fileRequests.get(id)?.(files);
        fileRequests.delete(id);
        return;
      }
      pending.get(id)?.resolve(move ?? null);
      pending.delete(id);
    };
    worker.onerror = () => {
      // E.g. the worker file couldn't load offline: finish any requests here instead.
      failed = true;
      worker?.terminate();
      worker = null;
      for (const [id, p] of pending) {
        pending.delete(id);
        void fallback(p.fen, p.difficulty).then(p.resolve);
      }
    };
  } catch {
    failed = true;
    worker = null;
  }
  return worker;
}

/** The computer's move for this position. */
export function askEngine(fen: string, difficulty: Difficulty): Promise<EngineMove | null> {
  const w = getWorker();
  if (!w) return fallback(fen, difficulty);
  return new Promise((resolve) => {
    const id = ++nextId;
    pending.set(id, { fen, difficulty, resolve });
    w.postMessage({ id, fen, difficulty });
  });
}

/**
 * Downloads everything the chess computer needs, through the page, so the
 * offline cache keeps it: the backup engine and the worker's own files.
 */
export async function warmEngine() {
  await import("./engine");
  const w = getWorker();
  if (!w) return;
  const files = await new Promise<string[]>((resolve) => {
    const id = ++nextId;
    fileRequests.set(id, resolve);
    w.postMessage({ id, files: true });
    window.setTimeout(() => resolve([]), 5000);
  });
  const sameSite = files.filter((url) => url.startsWith(location.origin));
  await Promise.allSettled(sameSite.map((url) => fetch(url)));
}
