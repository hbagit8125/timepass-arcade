// Our own simple chess piece drawings, on a 100 × 100 grid.

import type { ReactNode } from "react";

type Kind = "p" | "n" | "b" | "r" | "q" | "k";

const BASE = <rect x={24} y={80} width={52} height={10} rx={4} />;

const SHAPES: Record<Kind, ReactNode> = {
  p: (
    <>
      <circle cx={50} cy={33} r={13} />
      <path d="M35 80c1-16 6-25 11-31h8c5 6 10 15 11 31z" />
      {BASE}
    </>
  ),
  r: (
    <>
      <path d="M29 20h10v8h6v-8h10v8h6v-8h10v20H29z" />
      <path d="M34 40h32l2 40H32z" />
      {BASE}
    </>
  ),
  b: (
    <>
      <circle cx={50} cy={12} r={5} />
      <path d="M50 18c11 10 15 23 10 36H40c-5-13-1-26 10-36z" />
      <rect x={39} y={54} width={22} height={7} rx={3} />
      <path d="M38 80c3-8 5-13 6-19h12c1 6 3 11 6 19z" />
      {BASE}
    </>
  ),
  n: (
    <>
      <path d="M32 80c-1-16 9-24 14-32-7 2-13 6-18 4-4-4-1-12 7-18 6-5 10-12 17-15l2-8 5 9c12 4 17 20 15 36-1 10-1 17-1 24z" />
      {BASE}
    </>
  ),
  q: (
    <>
      {[22, 36, 50, 64, 78].map((x, i) => (
        <circle key={x} cx={x} cy={[28, 20, 16, 20, 28][i]} r={5} />
      ))}
      <path d="M24 33l12 25 6-28 8 24 8-24 6 28 12-25-6 39H30z" />
      <rect x={29} y={70} width={42} height={8} rx={3} />
      {BASE}
    </>
  ),
  k: (
    <>
      <rect x={46.5} y={6} width={7} height={22} rx={2} />
      <rect x={40} y={12} width={20} height={7} rx={2} />
      <path d="M30 42c0-14 40-14 40 0l-6 30H36z" />
      <rect x={31} y={70} width={38} height={8} rx={3} />
      {BASE}
    </>
  ),
};

// Light pieces: pale with a dark outline. Dark pieces: dark with a light rim.
export function Piece({ kind, white }: { kind: Kind; white: boolean }) {
  return (
    <svg viewBox="0 0 100 100" className="size-full drop-shadow-[0_2px_1px_rgba(0,0,0,0.3)]" aria-hidden>
      <g
        fill={white ? "#fbf8f1" : "#26213d"}
        stroke={white ? "#26213d" : "#e9e4ff"}
        strokeWidth={white ? 4 : 2.5}
        strokeLinejoin="round"
        paintOrder="stroke"
      >
        {SHAPES[kind]}
      </g>
      {kind === "n" && <circle cx={50} cy={31} r={3} fill={white ? "#26213d" : "#e9e4ff"} />}
      {kind === "b" && <path d="M55 29l-10 13" stroke={white ? "#26213d" : "#e9e4ff"} strokeWidth={3} strokeLinecap="round" />}
    </svg>
  );
}

export const PIECE_NAMES: Record<Kind, string> = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
export type { Kind };
