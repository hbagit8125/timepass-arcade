"use client";

import { MessageCircle } from "lucide-react";
import { useState } from "react";
import { sfx } from "@/lib/sound";
import { cleanNames, usePlayers, useRemembered } from "../party/players";
import { Panel, PassPhone, PlayerEditor, PlayerPicker, Reveal, Stepper, Timer, Title, Toggle, primary } from "../party/ui";
import type { GameProps } from "../types";
import { clueOrder, guessChoices, MAX_PLAYERS, maxImposters, MIN_PLAYERS, MIXED, newRound, outcome, type Round } from "./logic";
import { CATEGORY_NAMES } from "./words";

const RECENT_KEY = "timepass-imposter-recent";

type Stage =
  | { kind: "setup" }
  | { kind: "reveal"; i: number; shown: boolean }
  | { kind: "clues" }
  | { kind: "discuss" }
  | { kind: "vote"; pick: number | null }
  | { kind: "guess"; out: number; pick: string | null; choices: string[] };

function readRecent(): string[] {
  try {
    const r = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(r) ? r.filter((x) => typeof x === "string").slice(-40) : [];
  } catch {
    return [];
  }
}

export default function Imposter({ onEnd }: GameProps) {
  const [names, setNames] = usePlayers(MIN_PLAYERS);
  const intIn = (lo: number, hi: number) => (v: unknown) => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
  const [imposterCount, setImposterCount] = useRemembered("imposter-count", 1, intIn(1, 3));
  const [category, setCategory] = useRemembered("imposter-category", MIXED, (v) => v === MIXED || CATEGORY_NAMES.includes(v as string));
  const [hint, setHint] = useRemembered("imposter-hint", true);
  const [minutes, setMinutes] = useRemembered("imposter-minutes", 2, intIn(1, 10));

  const [players, setPlayers] = useState<string[]>([]);
  const [round, setRound] = useState<Round | null>(null);
  const [stage, setStage] = useState<Stage>({ kind: "setup" });

  const maxI = maxImposters(names.length);
  const imposters = Math.min(imposterCount, maxI);
  const many = imposters > 1;

  function start() {
    const list = cleanNames(names);
    const r = newRound(list.length, imposters, category, readRecent());
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify([...readRecent(), r.secret.word].slice(-40)));
    } catch {}
    setPlayers(list);
    setRound(r);
    setStage({ kind: "reveal", i: 0, shown: false });
    sfx.click();
  }

  function end(votedOut: number, guess: string | null) {
    const r = round!;
    const o = outcome(r, votedOut, guess, (i) => players[i]);
    if (o.imposterWins) sfx.lose();
    else sfx.win();
    const who = r.imposters.length > 1 ? "The imposters win" : "The imposter wins";
    onEnd({ score: 0, won: true, title: o.imposterWins ? who : "The group wins", message: `${o.reason} The category was ${r.category}.` });
  }

  // ---- Screens ------------------------------------------------------------

  if (stage.kind === "setup") {
    return (
      <Panel>
        <Title>Who&apos;s playing?</Title>
        <p className="mt-1 text-sm text-muted">{names.length} players. Everyone gets the same secret word, except the imposter.</p>
        <div className="mt-4">
          <PlayerEditor names={names} onChange={setNames} min={MIN_PLAYERS} max={MAX_PLAYERS} />
        </div>
        <div className="mt-5 grid gap-3 border-t border-line pt-4">
          <Stepper label="Imposters" value={imposters} min={1} max={maxI} onChange={setImposterCount} />
          <div className="grid gap-2">
            <span className="text-sm font-medium">Word category</span>
            <div role="radiogroup" aria-label="Word category" className="flex flex-wrap gap-1.5">
              {[MIXED, ...CATEGORY_NAMES].map((c) => {
                const on = c === category;
                return (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setCategory(c)}
                    className={`h-11 whitespace-nowrap rounded-full px-4 text-sm font-medium transition-colors ${on ? "bg-(--cat) text-on-accent" : "bg-surface-strong hover:text-ink"}`}
                  >
                    {c}
                  </button>
                );
              })}
            </div>
          </div>
          <Toggle label="Give the imposter a hint" hint="A related word, to help them bluff." checked={hint} onChange={setHint} />
          <Stepper label="Talk time" value={minutes} min={1} max={10} onChange={setMinutes} unit=" min" />
        </div>
        <button type="button" onClick={start} className={`${primary} mt-5`}>
          Deal the words
        </button>
      </Panel>
    );
  }

  const r = round!;

  if (stage.kind === "reveal") {
    const name = players[stage.i];
    const isImposter = r.imposters.includes(stage.i);
    const next = () => (stage.i + 1 < players.length ? setStage({ kind: "reveal", i: stage.i + 1, shown: false }) : setStage({ kind: "clues" }));
    if (!stage.shown) return <PassPhone name={name} step={`Secret word ${stage.i + 1} of ${players.length}`} onReady={() => setStage({ ...stage, shown: true })} />;
    return (
      <Reveal>
        <Panel className="text-center">
          {isImposter ? (
            <>
              <p className="text-muted">{name}, you are</p>
              <p className="mt-1 font-display text-5xl font-extrabold tracking-tight text-arcade">{many ? "an imposter" : "the imposter"}</p>
              <p className="mt-4 text-sm text-muted">The category is</p>
              <p className="font-display text-2xl font-bold">{r.category}</p>
              {hint && (
                <>
                  <p className="mt-3 text-sm text-muted">Your hint</p>
                  <p className="font-display text-2xl font-bold text-(--cat-ink)">{r.secret.hint}</p>
                </>
              )}
              <p className="mx-auto mt-4 max-w-xs text-sm text-muted">Listen to the others&apos; clues and blend in. If you&apos;re caught, you get one guess at the word.</p>
            </>
          ) : (
            <>
              <p className="text-muted">{name}, the secret word is</p>
              <p className="mt-1 break-words font-display text-5xl font-extrabold tracking-tight text-(--cat-ink)">{r.secret.word}</p>
              <p className="mt-2 text-sm text-muted">Category: {r.category}</p>
              <p className="mx-auto mt-4 max-w-xs text-sm text-muted">Give clues that show you know it, without making it easy for the imposter.</p>
            </>
          )}
          <button type="button" onClick={next} className={`${primary} mt-6`}>
            Hide and pass it on
          </button>
        </Panel>
      </Reveal>
    );
  }

  if (stage.kind === "clues") {
    const order = clueOrder(players.length, r.starter);
    return (
      <Reveal>
        <Panel>
          <p className="flex items-center gap-2 text-sm font-medium text-muted">
            <MessageCircle className="size-4" aria-hidden />
            Everyone can look now.
          </p>
          <Title>Clue round</Title>
          <p className="mt-1 text-sm text-muted">
            Going round in this order, each person says one word about the secret word. Category: {r.category}.
          </p>
          <ol className="mt-4 grid gap-1.5">
            {order.map((i, k) => (
              <li
                key={i}
                aria-current={k === 0 ? "step" : undefined}
                className={`flex items-center gap-3 rounded-2xl px-4 py-2.5 ${k === 0 ? "bg-(--cat) font-semibold text-on-accent" : "bg-surface-strong"}`}
              >
                <span className="w-5 text-right text-sm font-semibold tabular-nums">{k + 1}</span>
                <span className="truncate">{players[i]}</span>
                {k === 0 && <span className="ml-auto whitespace-nowrap text-sm">Starts</span>}
              </li>
            ))}
          </ol>
          <button type="button" onClick={() => setStage({ kind: "discuss" })} className={`${primary} mt-5`}>
            Clues done, start the talk
          </button>
        </Panel>
      </Reveal>
    );
  }

  if (stage.kind === "discuss") {
    return (
      <Panel>
        <Title>
          <span className="block text-center">Who&apos;s the imposter?</span>
        </Title>
        <p className="mb-5 mt-1 text-center text-sm text-muted">Whose clue didn&apos;t quite fit? Talk it over, then vote.</p>
        <Timer seconds={minutes * 60} doneLabel="Go to the vote" onDone={() => setStage({ kind: "vote", pick: null })} />
      </Panel>
    );
  }

  if (stage.kind === "vote") {
    const pick = stage.pick;
    return (
      <Panel>
        <Title>Who does the group vote out?</Title>
        <p className="mt-1 text-sm text-muted">Agree out loud, then pick them here.</p>
        <div className="mt-4">
          <PlayerPicker label="Vote out" names={players} choices={[...players.keys()]} picked={pick} onPick={(i) => setStage({ kind: "vote", pick: i })} />
        </div>
        <button
          type="button"
          disabled={pick === null}
          onClick={() => {
            if (pick === null) return;
            if (r.imposters.includes(pick)) {
              sfx.merge(6);
              setStage({ kind: "guess", out: pick, pick: null, choices: guessChoices(r) });
            } else end(pick, null);
          }}
          className={`${primary} mt-5`}
        >
          <span className="truncate">{pick === null ? "Pick someone first" : `Vote out ${players[pick]}`}</span>
        </button>
      </Panel>
    );
  }

  // stage.kind === "guess": the caught imposter gets one try at the word.
  const out = stage.out;
  return (
    <Reveal>
      <Panel>
        <p className="text-sm font-medium text-muted">Caught. {players[out]} was {many ? "an imposter" : "the imposter"}.</p>
        <Title>{players[out]}, guess the word to steal the win</Title>
        <p className="mt-1 text-sm text-muted">One guess. Category: {r.category}.</p>
        <div role="radiogroup" aria-label="Guess the word" className="mt-4 grid grid-cols-2 gap-2">
          {stage.choices.map((w) => {
            const on = stage.pick === w;
            return (
              <button
                key={w}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setStage({ ...stage, pick: w })}
                className={`h-12 min-w-0 truncate rounded-2xl px-3 text-sm font-semibold transition-colors ${on ? "bg-(--cat) text-on-accent" : "bg-surface-strong"}`}
              >
                {w}
              </button>
            );
          })}
        </div>
        <button type="button" disabled={stage.pick === null} onClick={() => end(out, stage.pick)} className={`${primary} mt-5`}>
          <span className="truncate">{stage.pick === null ? "Pick a word" : `Guess ${stage.pick}`}</span>
        </button>
      </Panel>
    </Reveal>
  );
}
