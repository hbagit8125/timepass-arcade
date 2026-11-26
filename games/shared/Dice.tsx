"use client";

import { useEffect, useState } from "react";

// Pip positions on a 3 × 3 grid (0 = top left, 8 = bottom right).
const PIPS: Record<number, number[]> = {
  1: [4],
  2: [2, 6],
  3: [2, 4, 6],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

export const ROLL_MS = 520;

export const rollDie = () => 1 + Math.floor(Math.random() * 6);

/** A die face. While `rolling`, it tumbles through random faces. */
export function Die({ value, rolling, color }: { value: number | null; rolling: boolean; color: string }) {
  const [face, setFace] = useState(value ?? 1);

  useEffect(() => {
    if (!rolling) return;
    const id = window.setInterval(() => setFace(rollDie()), 70);
    return () => window.clearInterval(id);
  }, [rolling]);

  const shown = rolling ? face : (value ?? 1);

  return (
    <div
      role="img"
      aria-label={rolling ? "Rolling" : value ? `Rolled ${value}` : "Not rolled yet"}
      className={`grid size-14 shrink-0 grid-cols-3 grid-rows-3 gap-0.5 rounded-2xl p-2 shadow-lift transition-opacity ${
        rolling ? "motion-safe:animate-[die-tumble_260ms_ease-in-out_infinite]" : ""
      } ${value === null && !rolling ? "opacity-50" : ""}`}
      style={{ background: color }}
    >
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} className="grid place-items-center">
          {PIPS[shown].includes(i) && <i className="size-2.5 rounded-full bg-[#17132f]" />}
        </span>
      ))}
    </div>
  );
}
