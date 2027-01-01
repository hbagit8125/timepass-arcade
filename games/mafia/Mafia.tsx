"use client";

import { Moon, Sun } from "lucide-react";
import { useState } from "react";
import { sfx } from "@/lib/sound";
import { cleanNames, usePlayers, useRemembered } from "../party/players";
import { Panel, PassPhone, PlayerEditor, PlayerPicker, Reveal, Stepper, Timer, Title, Toggle, primary, secondary } from "../party/ui";
import type { GameProps } from "../types";
import { assignRoles, kill, MAX_PLAYERS, maxMafia, MIN_PLAYERS, resolveNight, ROLE_NAME, suggestedMafia, winner, type Player, type Role } from "./logic";

type Stage =
  | { kind: "setup" }
  | { kind: "reveal"; i: number; shown: boolean }
  | { kind: "night"; order: number[]; pos: number; shown: boolean; pick: number | null; result: string | null }
  | { kind: "morning"; killed: number | null }
  | { kind: "discuss" }
  | { kind: "vote"; pick: number | null }
  | { kind: "voted"; out: number | null };

const ROLE_BLURB: Record<Role, string> = {
  mafia: "Each night, agree with the rest of the mafia on someone to take out. By day, blend in.",
  doctor: "Each night, pick one person to protect. If the mafia picks them, they survive.",
  detective: "Each night, check one person and find out whether they're in the mafia.",
  villager: "You have no night power. Listen closely by day and vote out the mafia.",
};

/** "in the mafia", "the Doctor", "a Villager": how to say what someone was. */
const wasA = (r: Role) => (r === "mafia" ? "in the mafia" : r === "villager" ? "a Villager" : `the ${ROLE_NAME[r]}`);

const ROLE_COLOUR: Record<Role, string> = { mafia: "var(--arcade)", doctor: "var(--classic)", detective: "var(--board)", villager: "var(--puzzle)" };

export default function Mafia({ onEnd }: GameProps) {
  const [names, setNames] = usePlayers(MIN_PLAYERS);
  const [mafiaCount, setMafiaCount] = useState(() => suggestedMafia(names.length));
  const [doctor, setDoctor] = useRemembered("mafia-doctor", true);
  const [detective, setDetective] = useRemembered("mafia-detective", true);
  const [revealRoles, setRevealRoles] = useRemembered("mafia-reveal", true);
  const minuteOk = (v: unknown) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 10;
  const [minutes, setMinutes] = useRemembered("mafia-minutes", 3, minuteOk);

  const [players, setPlayers] = useState<Player[]>([]);
  const [stage, setStage] = useState<Stage>({ kind: "setup" });
  const [round, setRound] = useState(1);
  const [night, setNight] = useState<{ mafiaVotes: number[]; save: number | null }>({ mafiaVotes: [], save: null });

  const maxM = maxMafia(names.length);
  const mafia = Math.min(mafiaCount, maxM);
  const shown = players.map((p) => p.name);
  const alive = players.flatMap((p, i) => (p.alive ? [i] : []));

  function setNamesKeepingMafia(next: string[]) {
    setNames(next);
    setMafiaCount(suggestedMafia(next.length));
  }

  function start() {
    const dealt = assignRoles(cleanNames(names), { mafia, doctor, detective });
    setPlayers(dealt);
    setRound(1);
    setStage({ kind: "reveal", i: 0, shown: false });
    sfx.click();
  }

  function finish(ps: Player[]) {
    const w = winner(ps);
    if (!w) return false;
    const list = (r: Role) => ps.filter((p) => p.role === r).map((p) => p.name);
    const parts = [`Mafia: ${list("mafia").join(", ")}.`];
    if (list("doctor").length) parts.push(`Doctor: ${list("doctor")[0]}.`);
    if (list("detective").length) parts.push(`Detective: ${list("detective")[0]}.`);
    onEnd({ score: 0, won: true, title: w === "village" ? "The town wins" : "The mafia wins", message: `${w === "village" ? "Every mafia member was found." : "The mafia now matches everyone else."} ${parts.join(" ")}` });
    return true;
  }

  function startNight() {
    setNight({ mafiaVotes: [], save: null });
    setStage({ kind: "night", order: alive, pos: 0, shown: false, pick: null, result: null });
  }

  function nightConfirm(s: Extract<Stage, { kind: "night" }>) {
    const who = s.order[s.pos];
    const role = players[who].role;
    if (s.pick === null) return;
    if (role === "detective" && s.result === null) {
      const found = players[s.pick].role === "mafia";
      setStage({ ...s, result: found ? `${players[s.pick].name} is in the mafia.` : `${players[s.pick].name} is not in the mafia.` });
      return;
    }
    const nextNight = {
      mafiaVotes: role === "mafia" ? [...night.mafiaVotes, s.pick] : night.mafiaVotes,
      save: role === "doctor" ? s.pick : night.save,
    };
    setNight(nextNight);
    if (s.pos + 1 < s.order.length) {
      setStage({ ...s, pos: s.pos + 1, shown: false, pick: null, result: null });
      sfx.click();
      return;
    }
    const { killed } = resolveNight(players, nextNight);
    const after = kill(players, killed);
    setPlayers(after);
    setStage({ kind: "morning", killed });
    if (killed === null) sfx.merge(6);
    else sfx.lose();
  }

  // ---- Screens ------------------------------------------------------------

  if (stage.kind === "setup") {
    const needed = mafia + (doctor ? 1 : 0) + (detective ? 1 : 0);
    return (
      <Panel>
        <Title>Who&apos;s playing?</Title>
        <p className="mt-1 text-sm text-muted">
          {names.length} players. Sit in a circle; the phone goes round. The app is the narrator.
        </p>
        <div className="mt-4">
          <PlayerEditor names={names} onChange={setNamesKeepingMafia} min={MIN_PLAYERS} max={MAX_PLAYERS} />
        </div>
        <div className="mt-5 grid gap-3 border-t border-line pt-4">
          <Stepper label="Mafia" value={mafia} min={1} max={maxM} onChange={setMafiaCount} />
          <Toggle label="Doctor" hint="Protects one person each night." checked={doctor} onChange={setDoctor} />
          <Toggle label="Detective" hint="Checks one person each night." checked={detective} onChange={setDetective} />
          <Toggle label="Show roles when someone is out" hint="Turn off for a harder game." checked={revealRoles} onChange={setRevealRoles} />
          <Stepper label="Talk time each day" value={minutes} min={1} max={10} onChange={setMinutes} unit=" min" />
        </div>
        <p className="mt-4 text-sm text-muted">
          {needed > names.length ? "Too many special roles for this many players." : `${names.length - needed} ${names.length - needed === 1 ? "villager" : "villagers"}.`}
        </p>
        <button type="button" onClick={start} disabled={needed > names.length} className={`${primary} mt-3`}>
          Deal the roles
        </button>
      </Panel>
    );
  }

  if (stage.kind === "reveal") {
    const p = players[stage.i];
    const next = () => {
      if (stage.i + 1 < players.length) setStage({ kind: "reveal", i: stage.i + 1, shown: false });
      else startNight();
    };
    if (!stage.shown)
      return <PassPhone name={p.name} step={`Secret role ${stage.i + 1} of ${players.length}`} onReady={() => setStage({ ...stage, shown: true })} />;
    const team = players.filter((x, k) => x.role === "mafia" && k !== stage.i).map((x) => x.name);
    return (
      <Reveal>
        <Panel className="text-center">
          <p className="text-muted">{p.name}, you are</p>
          <p className="mt-1 font-display text-5xl font-extrabold tracking-tight" style={{ color: ROLE_COLOUR[p.role] }}>
            {p.role === "mafia" ? "Mafia" : `a ${ROLE_NAME[p.role]}`}
          </p>
          <p className="mx-auto mt-3 max-w-xs text-sm text-muted">{ROLE_BLURB[p.role]}</p>
          {p.role === "mafia" && (
            <p className="mt-3 text-sm font-semibold">{team.length ? `Your team: ${team.join(", ")}.` : "You're the only mafia member."}</p>
          )}
          <button type="button" onClick={next} className={`${primary} mt-6`}>
            Hide and pass it on
          </button>
        </Panel>
      </Reveal>
    );
  }

  if (stage.kind === "night") {
    const who = stage.order[stage.pos];
    const p = players[who];
    if (!stage.shown)
      return (
        <PassPhone
          name={p.name}
          step={`Night ${round}: turn ${stage.pos + 1} of ${stage.order.length}`}
          note="Everyone takes a turn at night, so nobody can tell roles by who's holding the phone."
          onReady={() => setStage({ ...stage, shown: true })}
        />
      );
    const others = alive.filter((i) => i !== who);
    const choices = p.role === "mafia" ? alive.filter((i) => players[i].role !== "mafia") : p.role === "doctor" ? alive : others;
    const team = players.filter((x, k) => x.role === "mafia" && k !== who && x.alive).map((x) => x.name);
    const prompt = {
      mafia: "Who does the mafia take tonight?",
      doctor: "Who do you protect tonight? You can pick yourself.",
      detective: "Who do you want to check?",
      villager: "Who do you suspect most?",
    }[p.role];
    const sub = {
      mafia: team.length ? `Agree on one person with ${team.join(", ")}. If you pick different people, one of them is chosen at random.` : "You're the only mafia member left.",
      doctor: "If the mafia picks the person you protect, they survive.",
      detective: "Only you will see the answer.",
      villager: "Nobody sees this. It keeps every turn the same length.",
    }[p.role];
    return (
      <Reveal key={`${round}-${stage.pos}`}>
        <Panel>
          <p className="flex items-center gap-2 text-sm font-medium text-muted">
            <Moon className="size-4" aria-hidden />
            {p.name}, {p.role === "mafia" ? "mafia" : ROLE_NAME[p.role].toLowerCase()}
          </p>
          <Title>{prompt}</Title>
          <p className="mt-1 text-sm text-muted">{sub}</p>
          {stage.result ? (
            <p className="mt-5 rounded-2xl bg-surface-strong p-4 text-center font-display text-xl font-bold" aria-live="polite">
              {stage.result}
            </p>
          ) : (
            <div className="mt-4">
              <PlayerPicker label={prompt} names={shown} choices={choices} picked={stage.pick} onPick={(i) => setStage({ ...stage, pick: i })} />
            </div>
          )}
          <button type="button" onClick={() => nightConfirm(stage)} disabled={stage.pick === null} className={`${primary} mt-5`}>
            {p.role === "detective" && !stage.result ? "Check them" : "Done, pass it on"}
          </button>
        </Panel>
      </Reveal>
    );
  }

  if (stage.kind === "morning") {
    const k = stage.killed;
    return (
      <Reveal>
        <Panel className="text-center">
          <p className="flex items-center justify-center gap-2 text-sm font-medium text-muted">
            <Sun className="size-4" aria-hidden />
            Morning {round}. Everyone can look.
          </p>
          <p className="mt-3 font-display text-3xl font-extrabold tracking-tight text-balance">
            {k === null ? "Everyone survived the night." : `${players[k].name} was taken in the night.`}
          </p>
          {k !== null && revealRoles && <p className="mt-2 text-muted">They were {wasA(players[k].role)}.</p>}
          <p className="mt-4 text-sm text-muted">{alive.length} players left.</p>
          <button
            type="button"
            onClick={() => {
              if (!finish(players)) setStage({ kind: "discuss" });
            }}
            className={`${primary} mt-6`}
          >
            Start the talk
          </button>
        </Panel>
      </Reveal>
    );
  }

  if (stage.kind === "discuss") {
    return (
      <Panel>
        <p className="text-center text-sm font-medium text-muted">Day {round}</p>
        <Title>
          <span className="block text-center">Who&apos;s in the mafia?</span>
        </Title>
        <p className="mb-5 mt-1 text-center text-sm text-muted">Talk it over, then vote someone out.</p>
        <Timer seconds={minutes * 60} doneLabel="Go to the vote" onDone={() => setStage({ kind: "vote", pick: null })} />
      </Panel>
    );
  }

  if (stage.kind === "vote") {
    const pick = stage.pick;
    return (
      <Panel>
        <Title>Who does the town vote out?</Title>
        <p className="mt-1 text-sm text-muted">Agree out loud, then pick them here.</p>
        <div className="mt-4">
          <PlayerPicker label="Vote out" names={shown} choices={alive} picked={pick} onPick={(i) => setStage({ kind: "vote", pick: i })} />
        </div>
        <button type="button" onClick={() => setStage({ kind: "vote", pick: -1 })} aria-pressed={pick === -1} className={`${secondary} mt-2 w-full ${pick === -1 ? "!bg-ink !text-bg" : ""}`}>
          Nobody this time
        </button>
        <button
          type="button"
          disabled={pick === null}
          onClick={() => {
            const out = pick === -1 || pick === null ? null : pick;
            setPlayers(kill(players, out));
            setStage({ kind: "voted", out });
            sfx.merge(4);
          }}
          className={`${primary} mt-4`}
        >
          <span className="truncate">{pick === null ? "Pick someone first" : pick === -1 ? "Skip the vote" : `Vote out ${players[pick].name}`}</span>
        </button>
      </Panel>
    );
  }

  // stage.kind === "voted"
  const out = stage.out;
  return (
    <Reveal>
      <Panel className="text-center">
        <p className="font-display text-3xl font-extrabold tracking-tight text-balance">
          {out === null ? "Nobody was voted out." : `${players[out].name} is out.`}
        </p>
        {out !== null && revealRoles && (
          <p className="mt-2 text-muted">{players[out].role === "mafia" ? "They were in the mafia." : `They were ${wasA(players[out].role)}, not the mafia.`}</p>
        )}
        <button
          type="button"
          onClick={() => {
            if (finish(players)) return;
            setRound((r) => r + 1);
            startNight();
          }}
          className={`${primary} mt-6`}
        >
          {winner(players) ? "See who won" : `Start night ${round + 1}`}
        </button>
      </Panel>
    </Reveal>
  );
}
