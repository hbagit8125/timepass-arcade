// Runs the chess engine off the main thread, so the board stays responsive
// while the computer thinks.
import type { Difficulty } from "../types";
import { bestMove } from "./engine";

type Request = { id: number; fen: string; difficulty: Difficulty } | { id: number; files: true };
const scope = self as unknown as {
  onmessage: ((e: MessageEvent<Request>) => void) | null;
  postMessage: (message: unknown) => void;
};

scope.onmessage = (e) => {
  const req = e.data;
  if ("files" in req) {
    // The files this worker loaded, so the page can save them for offline use
    // (a worker's own downloads don't pass through the offline cache).
    const loaded = performance.getEntriesByType("resource").map((r) => r.name);
    scope.postMessage({ id: req.id, files: [location.href.split("#")[0], ...loaded] });
    return;
  }
  scope.postMessage({ id: req.id, move: bestMove(req.fen, req.difficulty) });
};
