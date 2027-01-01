import { shuffle } from "@/lib/random";

export type Role = "mafia" | "doctor" | "detective" | "villager";
export type Player = { name: string; role: Role; alive: boolean };
export type RoleCounts = { mafia: number; doctor: boolean; detective: boolean };

export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 15;

export const ROLE_NAME: Record<Role, string> = { mafia: "Mafia", doctor: "Doctor", detective: "Detective", villager: "Villager" };

/** Roughly one mafia for every three or four players. */
export const suggestedMafia = (players: number) => (players <= 6 ? 1 : players <= 10 ? 2 : 3);

/** The mafia must start clearly outnumbered, or the game is over before it begins. */
export const maxMafia = (players: number) => Math.max(1, Math.floor((players - 1) / 2) - (players <= 5 ? 1 : 0));

export function assignRoles(names: string[], counts: RoleCounts): Player[] {
  const roles: Role[] = [];
  for (let i = 0; i < counts.mafia; i++) roles.push("mafia");
  if (counts.doctor) roles.push("doctor");
  if (counts.detective) roles.push("detective");
  while (roles.length < names.length) roles.push("villager");
  const dealt = shuffle(roles);
  return names.map((name, i) => ({ name, role: dealt[i], alive: true }));
}

export type NightChoices = {
  /** Each living mafia member's pick, by player index. */
  mafiaVotes: number[];
  /** The doctor's pick, or null if there's no living doctor. */
  save: number | null;
};

/** Who dies in the night. Mafia picks: most votes wins, a tie is settled at random. */
export function resolveNight(players: Player[], night: NightChoices, random = Math.random): { target: number | null; killed: number | null } {
  const valid = night.mafiaVotes.filter((i) => players[i]?.alive && players[i].role !== "mafia");
  if (valid.length === 0) return { target: null, killed: null };
  const tally = new Map<number, number>();
  for (const v of valid) tally.set(v, (tally.get(v) ?? 0) + 1);
  const top = Math.max(...tally.values());
  const tied = [...tally.entries()].filter(([, n]) => n === top).map(([i]) => i);
  const target = tied[Math.floor(random() * tied.length)];
  return { target, killed: night.save === target ? null : target };
}

export type Winner = "village" | "mafia" | null;

/** The town wins when the mafia is gone; the mafia wins once it's as big as everyone else. */
export function winner(players: Player[]): Winner {
  const alive = players.filter((p) => p.alive);
  const mafia = alive.filter((p) => p.role === "mafia").length;
  if (mafia === 0) return "village";
  if (mafia >= alive.length - mafia) return "mafia";
  return null;
}

export const kill = (players: Player[], i: number | null): Player[] =>
  i === null ? players : players.map((p, k) => (k === i ? { ...p, alive: false } : p));
