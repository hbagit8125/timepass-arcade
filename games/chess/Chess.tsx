"use client";

import { Chess as Rules, type Move, type Square } from "chess.js";
import { ArrowUpDown, Undo2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { readSave, writeSave } from "@/lib/savedGame";
import { sfx } from "@/lib/sound";
import type { GameProps } from "../types";
import { askEngine } from "./engineClient";
import { Piece, PIECE_NAMES, type Kind } from "./Pieces";

const SLUG = "chess";
const SAVE_VERSION = 1;
const FILES = "abcdefgh";
const POINTS = { easy: 100, normal: 250, hard: 500 } as const;
const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };

type Saved = { pgn: string; opponent: string; side: string; difficulty: string };

const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

export default function ChessGame({ onScore, onEnd, options, resume }: GameProps) {
  const vsComputer = options.opponent !== "friend";
  const difficulty = options.difficulty ?? "normal";
  const you = vsComputer ? (options.side === "black" ? "b" : "w") : null;

  // chess.js holds the game; `version` re-renders after each change.
  const rules = useMemo(() => {
    const r = new Rules();
    if (resume) {
      const s = readSave<Saved>(SLUG, SAVE_VERSION);
      if (s && s.opponent === (options.opponent ?? "computer") && s.side === (options.side ?? "white") && s.difficulty === difficulty) {
        try {
          r.loadPgn(s.pgn);
        } catch {
          r.reset();
        }
      }
    }
    return r;
  }, [resume, options.opponent, options.side, difficulty]);
  const [, setVersion] = useState(0);
  const refresh = () => setVersion((v) => v + 1);

  const [selected, setSelected] = useState<Square | null>(null);
  const [cursor, setCursor] = useState<Square>(you === "b" ? "e7" : "e2");
  const [promotion, setPromotion] = useState<{ from: Square; to: Square } | null>(null);
  const [flipped, setFlipped] = useState(you === "b");
  const [over, setOver] = useState(false);
  const squareRefs = useRef(new Map<Square, HTMLButtonElement>());
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const history = rules.history({ verbose: true }) as Move[];
  const last = history.at(-1);
  const turn = rules.turn();
  const computerTurn = vsComputer && turn !== you && !over;
  const thinking = computerTurn;
  const yourTurn = !over && !computerTurn;
  const targets = selected ? (rules.moves({ square: selected, verbose: true }) as Move[]) : [];
  const colourName = (c: "w" | "b") => (c === "w" ? "White" : "Black");

  function finish() {
    if (!rules.isGameOver()) return false;
    setOver(true);
    setSelected(null);
    const moves = Math.ceil(rules.history().length / 2);
    if (rules.isCheckmate()) {
      const winner = rules.turn() === "w" ? "b" : "w";
      if (vsComputer) {
        const won = winner === you;
        const score = won ? POINTS[difficulty] : 0;
        if (won) onScore(score);
        onEnd({ score, won, title: won ? "Checkmate. You win" : "Checkmate", message: won ? `You won in ${moves} moves.` : "The computer won." });
      } else {
        onEnd({ score: 0, won: true, title: `${colourName(winner)} wins`, message: `Checkmate in ${moves} moves.` });
      }
      return true;
    }
    const why = rules.isStalemate()
      ? "Stalemate: no legal moves, but not in check."
      : rules.isInsufficientMaterial()
        ? "Neither side has enough pieces left to checkmate."
        : rules.isThreefoldRepetition()
          ? "The same position came up three times."
          : "Fifty moves without a capture or a pawn move.";
    const score = vsComputer ? Math.round(POINTS[difficulty] * 0.4) : 0;
    if (vsComputer) onScore(score);
    onEnd({ score, won: false, title: "Draw", message: why });
    return true;
  }

  function save() {
    writeSave<Saved>(SLUG, SAVE_VERSION, {
      pgn: rules.pgn(),
      opponent: options.opponent ?? "computer",
      side: options.side ?? "white",
      difficulty,
    }, options);
  }

  function play(move: { from: string; to: string; promotion?: string }) {
    let made: Move;
    try {
      made = rules.move(move);
    } catch {
      return false;
    }
    if (made.captured) sfx.merge(VALUE[made.captured] ?? 3);
    else sfx.move();
    if (rules.isCheck()) sfx.note(880, 0.12);
    setSelected(null);
    refresh();
    if (!finish()) save();
    return true;
  }

  // The computer's turn.
  useEffect(() => {
    if (!computerTurn) return;
    let cancelled = false;
    const fen = rules.fen();
    const started = performance.now();
    void askEngine(fen, difficulty).then(async (m) => {
      // A short pause so the reply doesn't feel instant.
      const elapsed = performance.now() - started;
      if (elapsed < 450) await wait(450 - elapsed);
      if (cancelled || !alive.current || rules.fen() !== fen) return;
      const legal = rules.moves({ verbose: true }) as Move[];
      if (!m || !play(m)) {
        // Safety net: should never happen, but never leave the game stuck.
        if (legal.length) play(legal[Math.floor(Math.random() * legal.length)]);
      }
    });
    return () => {
      cancelled = true;
    };
    // rules.fen() changes with every move; history.length tracks that here.
  }, [computerTurn, difficulty, rules, history.length]); // eslint-disable-line react-hooks/exhaustive-deps

  function choose(square: Square) {
    setCursor(square);
    if (!yourTurn || promotion) return;
    const move = targets.find((m) => m.to === square);
    if (selected && move) {
      if (move.promotion) setPromotion({ from: selected, to: square });
      else play({ from: selected, to: square });
      return;
    }
    const piece = rules.get(square);
    if (piece && piece.color === turn) {
      setSelected(selected === square ? null : square);
      sfx.click();
    } else setSelected(null);
  }

  const canUndo = !thinking && !over && (vsComputer ? history.some((m) => m.color === you) : history.length > 0);

  function undo() {
    if (!canUndo) return;
    // Against the computer, take back your move and its reply.
    rules.undo();
    if (vsComputer && rules.turn() !== you && rules.history().length) rules.undo();
    setSelected(null);
    setPromotion(null);
    refresh();
    save();
  }

  // Board layout: rank 8 at the top unless flipped.
  const ranks = flipped ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];
  const files = flipped ? [...FILES].reverse() : [...FILES];

  function onBoardKey(e: KeyboardEvent) {
    const steps: Record<string, [number, number]> = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    const step = steps[e.key];
    if (step) {
      e.preventDefault();
      const dir = flipped ? -1 : 1;
      const f = Math.min(7, Math.max(0, FILES.indexOf(cursor[0]) + step[0] * dir));
      const r = Math.min(8, Math.max(1, Number(cursor[1]) + step[1] * dir));
      const next = `${FILES[f]}${r}` as Square;
      setCursor(next);
      squareRefs.current.get(next)?.focus();
    } else if (e.key === "Escape") {
      setSelected(null);
      setPromotion(null);
    }
  }

  // Captured pieces, from the moves played.
  const taken = { w: [] as Kind[], b: [] as Kind[] };
  for (const m of history) if (m.captured) taken[m.color].push(m.captured as Kind);
  const material = (c: "w" | "b") => taken[c].reduce((s, k) => s + (VALUE[k] ?? 0), 0);
  const lead = material("w") - material("b");
  const topColour = flipped ? "w" : "b";
  const bottomColour = flipped ? "b" : "w";

  const checkSquare =
    rules.isCheck() &&
    rules
      .board()
      .flat()
      .find((p) => p && p.type === "k" && p.color === turn)?.square;

  const status = over
    ? "Game over."
    : thinking
      ? "The computer is thinking."
      : vsComputer
        ? rules.isCheck()
          ? "Check. Your move."
          : "Your move."
        : `${colourName(turn)} to move${rules.isCheck() ? ", in check" : ""}.`;

  const size = "max-w-[min(36rem,max(15rem,calc(100dvh-23.5rem)))]";
  const who = (c: "w" | "b") => (vsComputer ? (c === you ? "You" : "Computer") : colourName(c));

  return (
    <div className="flex w-full flex-col items-center">
      <TakenRow colour={topColour} taken={taken[topColour]} lead={topColour === "w" ? lead : -lead} label={who(topColour)} size={size} />

      <div className={`relative mt-1 w-full ${size}`}>
        <div
          role="group"
          aria-label="Chess board. Move between squares with the arrow keys, press Enter to pick a piece and again to move it."
          onKeyDown={onBoardKey}
          className="grid aspect-square w-full touch-manipulation select-none grid-cols-8 overflow-hidden rounded-2xl shadow-lift"
        >
          {ranks.map((rank) =>
            files.map((file) => {
              const sq = `${file}${rank}` as Square;
              const piece = rules.get(sq);
              const dark = (FILES.indexOf(file) + rank) % 2 === 0;
              const target = targets.find((m) => m.to === sq);
              const isLast = last && (last.from === sq || last.to === sq);
              return (
                <button
                  key={sq}
                  ref={(el) => {
                    if (el) squareRefs.current.set(sq, el);
                    else squareRefs.current.delete(sq);
                  }}
                  type="button"
                  tabIndex={sq === cursor ? 0 : -1}
                  onClick={() => choose(sq)}
                  aria-label={`${sq}${piece ? `, ${colourName(piece.color)} ${PIECE_NAMES[piece.type as Kind]}` : ""}${selected === sq ? ", selected" : ""}${
                    target ? ", can move here" : ""
                  }`}
                  className="relative grid aspect-square place-items-center outline-none focus-visible:z-10 focus-visible:shadow-[inset_0_0_0_3px_var(--ink)]"
                  style={{ background: dark ? "#6d8bbd" : "#dfe6f2" }}
                >
                  {isLast && <span className="absolute inset-0 bg-[#f5b82e]/45" />}
                  {selected === sq && <span className="absolute inset-0 bg-[#22c389]/55" />}
                  {checkSquare === sq && <span className="absolute inset-0 bg-[radial-gradient(circle,#f2546b_20%,transparent_75%)]" />}
                  {piece && (
                    <span className="relative size-[88%]">
                      <Piece kind={piece.type as Kind} white={piece.color === "w"} />
                    </span>
                  )}
                  {target &&
                    (piece ? (
                      <span className="absolute inset-[4%] rounded-full border-[5px] border-[#26213d]/35" />
                    ) : (
                      <span className="absolute size-[28%] rounded-full bg-[#26213d]/30" />
                    ))}
                </button>
              );
            }),
          )}
        </div>

        {/* Square names along the edges, drawn over the board so they aren't part of each square's label. */}
        <div aria-hidden className="pointer-events-none absolute inset-0 grid grid-cols-8 grid-rows-8 text-[0.6rem] font-bold leading-tight">
          {ranks.map((rank, r) =>
            files.map((file, f) => {
              const dark = (FILES.indexOf(file) + rank) % 2 === 0;
              const colour = dark ? "text-[#dfe6f2]" : "text-[#4f6a99]";
              return (
                <span key={`${file}${rank}`} className={`relative ${colour}`} style={{ gridRow: r + 1, gridColumn: f + 1 }}>
                  {f === 0 && <span className="absolute left-0.5 top-0">{rank}</span>}
                  {r === 7 && <span className="absolute bottom-0 right-1">{file}</span>}
                </span>
              );
            }),
          )}
        </div>

        {promotion && (
          <div
            className="absolute inset-0 grid place-items-center rounded-2xl bg-bg/75 backdrop-blur-sm"
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                setPromotion(null);
                setSelected(null);
                squareRefs.current.get(cursor)?.focus();
              }
            }}
          >
            <div role="group" aria-label="Promote pawn to" className="glass flex flex-wrap justify-center gap-2 rounded-2xl p-3 shadow-lift">
              {(["q", "r", "b", "n"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  autoFocus={k === "q"}
                  onClick={() => {
                    const p = promotion;
                    setPromotion(null);
                    play({ ...p, promotion: k });
                  }}
                  aria-label={`Promote to ${PIECE_NAMES[k]}`}
                  className="grid size-16 place-items-center rounded-xl bg-surface-strong transition-colors hover:bg-[#dfe6f2]"
                >
                  <span className="size-12">
                    <Piece kind={k} white={turn === "w"} />
                  </span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setPromotion(null);
                  setSelected(null);
                }}
                className="h-16 rounded-xl px-3 text-sm font-medium text-muted transition-colors hover:bg-surface-strong hover:text-ink"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      <TakenRow colour={bottomColour} taken={taken[bottomColour]} lead={bottomColour === "w" ? lead : -lead} label={who(bottomColour)} size={size} />

      <div className={`mt-2 flex w-full ${size} items-center gap-2`}>
        <p className="min-w-0 flex-1 text-sm font-semibold" aria-live="polite">
          {status}
          {last && <span className="ml-2 font-normal text-muted">Last: {last.san}</span>}
        </p>
        <button
          type="button"
          onClick={undo}
          disabled={!canUndo}
          className="glass inline-flex h-11 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium transition-colors hover:bg-surface-strong disabled:opacity-40"
        >
          <Undo2 className="size-4" aria-hidden />
          Undo
        </button>
        <button
          type="button"
          onClick={() => setFlipped((f) => !f)}
          aria-label="Flip board"
          className="glass grid size-11 place-items-center rounded-full transition-colors hover:bg-surface-strong"
        >
          <ArrowUpDown className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}

/** The pieces one side has captured, and its material lead. */
function TakenRow({ colour, taken, lead, label, size }: { colour: "w" | "b"; taken: Kind[]; lead: number; label: string; size: string }) {
  return (
    <div className={`flex h-7 w-full ${size} items-center gap-0.5`} aria-label={`${label}: ${taken.length} pieces captured`}>
      <span className="mr-2 text-sm font-medium text-muted">{label}</span>
      {taken
        .slice()
        .sort((a, b) => (VALUE[b] ?? 0) - (VALUE[a] ?? 0))
        .map((k, i) => (
          <span key={i} className="-ml-1.5 size-6 first-of-type:ml-0">
            <Piece kind={k} white={colour !== "w"} />
          </span>
        ))}
      {lead > 0 && <span className="ml-1.5 text-sm font-semibold text-muted">+{lead}</span>}
    </div>
  );
}
