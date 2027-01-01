import { pick, shuffle } from "@/lib/random";
import { CATEGORIES, CATEGORY_NAMES, type Word } from "./words";

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 15;
export const MIXED = "Mixed";

/** At most a third of the group can be imposters, and never more than 3. */
export const maxImposters = (players: number) => Math.max(1, Math.min(3, Math.floor(players / 3)));

export type Round = {
  category: string;
  secret: Word;
  /** Player indexes of the imposters. */
  imposters: number[];
  /** Who gives the first clue; clues then go round in seat order. */
  starter: number;
};

/** Picks a word (avoiding recent ones where possible), the imposters and who starts. */
export function newRound(players: number, imposterCount: number, category: string, recent: string[] = [], random = Math.random): Round {
  const cat = category === MIXED || !CATEGORIES[category] ? CATEGORY_NAMES[Math.floor(random() * CATEGORY_NAMES.length)] : category;
  const all = CATEGORIES[cat];
  const fresh = all.filter((w) => !recent.includes(w.word));
  const pool = fresh.length ? fresh : all;
  const secret = pool[Math.floor(random() * pool.length)];
  const count = Math.min(Math.max(1, imposterCount), maxImposters(players));
  const imposters = shuffle([...Array(players).keys()]).slice(0, count).sort((a, b) => a - b);
  // An imposter never has to give the very first clue.
  const starters = [...Array(players).keys()].filter((i) => !imposters.includes(i));
  return { category: cat, secret, imposters, starter: pick(starters) };
}

/** Clue order: the starter, then round the circle. */
export const clueOrder = (players: number, starter: number) => Array.from({ length: players }, (_, k) => (starter + k) % players);

/** Words for the imposter's last-chance guess: the secret plus others from the same category. */
export function guessChoices(round: Round, count = 8): string[] {
  const others = shuffle(CATEGORIES[round.category].filter((w) => w.word !== round.secret.word)).slice(0, count - 1);
  return shuffle([round.secret.word, ...others.map((w) => w.word)]);
}

export type Outcome = { imposterWins: boolean; reason: string };

/** The result once the group has voted, and (if an imposter was caught) they guessed. */
export function outcome(round: Round, votedOut: number, guess: string | null, name: (i: number) => string): Outcome {
  const many = round.imposters.length > 1;
  const who = round.imposters.map(name).join(" and ");
  if (!round.imposters.includes(votedOut)) {
    return { imposterWins: true, reason: `${name(votedOut)} wasn't ${many ? "an imposter" : "the imposter"}. ${many ? "The imposters were" : "The imposter was"} ${who}.` };
  }
  if (guess !== null && guess.trim().toLowerCase() === round.secret.word.toLowerCase()) {
    return { imposterWins: true, reason: `${name(votedOut)} was caught but guessed the word, ${round.secret.word}.` };
  }
  return { imposterWins: false, reason: `${name(votedOut)} was caught and didn't guess the word, ${round.secret.word}.${many ? ` The imposters were ${who}.` : ""}` };
}
