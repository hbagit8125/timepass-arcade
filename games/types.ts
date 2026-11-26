// The contract every game implements. The shell (components/GameShell.tsx)
// owns the score display, best score, restart, pause, the setup screen and
// the end screen; a game only reports what happened.

export type Seat = "human" | "computer";
export type Difficulty = "easy" | "normal" | "hard";

/** Choices made on the setup screen. Only the parts a game asks for are set. */
export type GameOptions = {
  /** Two-player games: who you play against. */
  opponent?: "computer" | "friend";
  difficulty?: Difficulty;
  /** Games for 2 to 4 players: one entry per player, in seat order. */
  seats?: Seat[];
  /** Chess: which side you play when facing the computer. */
  side?: "white" | "black";
  /** A rule set, such as "8-ball" or "9-ball". */
  variant?: string;
};

export type GameResult = {
  score: number;
  won?: boolean;
  /** Replaces "You win" / "Game over", e.g. "Blue wins". */
  title?: string;
  /** Optional extra line for the end screen, e.g. "The word was PLANT." */
  message?: string;
};

export type GameProps = {
  /** True while the shell has the game paused or the round has ended. */
  paused: boolean;
  /** Call whenever the score changes. */
  onScore: (score: number) => void;
  /** Call once when the round is over. */
  onEnd: (result: GameResult) => void;
  /** Setup screen choices (empty for games without a setup screen). */
  options: GameOptions;
  /** True when the player chose to continue a saved game (see lib/savedGame.ts). */
  resume: boolean;
};

/**
 * A game counts towards your best score only with exactly one person playing
 * against the computer. Games between friends just show who won.
 */
export function isScored(options: GameOptions): boolean {
  if (options.opponent === "friend") return false;
  if (options.seats) return options.seats.filter((s) => s === "human").length === 1;
  return true;
}
