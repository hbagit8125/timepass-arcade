# Timepass Arcade

Quick browser games for short breaks. Next.js (App Router), TypeScript, Tailwind CSS. Scores, favourites and settings are saved in the browser, so there is no backend.

## Run it

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # production build
```

## Deploy

Import this repo in Vercel and accept the defaults. Every push to `main` deploys.

## How it is organised

```
app/
  page.tsx                home: hero + game grid
  games/[slug]/page.tsx   one page per game
games/
  registry.ts             the list of all games (name, category, how to play)
  loaders.ts              maps a game to its lazy-loaded component
  types.ts                the contract every game implements
  party/                  shared screens and player names for the party games
  2048/                   one folder per game
components/               header, hero, cards, game shell, confetti
lib/                      saved-score store, sound effects, canvas and game-loop helpers
```

## Add a game

1. Create `games/<slug>/` with a component that takes `GameProps` (`paused`, `onScore`, `onEnd`).
2. Add it to `games/loaders.ts`.
3. Set `playable: true` and fill in `howTo` for its entry in `games/registry.ts`.

The shell handles score, best score, restart, pause, full screen and the end screen.

For a game with players or options, add a `setup` entry in the registry (opponent, difficulty, 2 to 4 seats, side, or rule variants). The shell then shows a "Who's playing?" screen first, remembers the choices and passes them to the game as `options`. A game with exactly one person against the computer counts towards the best score; games between friends only show who won. Long games can save progress with `lib/savedGame.ts`; the shell offers "Continue saved game" and clears the save when a game ends.

## Offline and install

`public/sw.js` is a small service worker. Pages are fetched fresh when online and served from the saved copy when not; hashed files under `/_next/static/` are served from the saved copy first. After the first visit, `components/OfflineReady.tsx` downloads every game in the background, so the whole arcade works without a connection. Browsers that support it show an "Install app" button in the header.

The service worker only registers in production builds. If you change caching behaviour in a way that needs old copies thrown away, bump `CACHE` in `public/sw.js`.

## Status

All 26 games are playable: the original 20, plus Chess, Ludo and Snakes and Ladders in the Board category, Pool in Arcade, and Mafia and Imposter in the Party category.

### Party games: Mafia and Imposter

Both are played by a group passing one phone round; the app is the narrator. Each private step starts with a "Pass the phone to …" screen, so only the right person sees their role or word. They are never scored: the shell hides Score and Best and only shows who won. Player names and settings are remembered on the device.

- **Mafia** (4 to 15 players). Roles: Mafia, Villagers, and optionally a Doctor and a Detective. Every night each living player takes the phone in turn (villagers make a pretend pick, so nobody can tell roles from how long someone holds the phone). The mafia picks a target (a split vote is settled at random), the Doctor picks someone to save, and the Detective learns whether one person is in the mafia. Each day the town talks with a timer, then votes someone out or nobody. The town wins when every mafia member is out; the mafia wins when it matches everyone else. Roles are shown when someone is out, unless you turn that off.
- **Imposter** (3 to 15 players, 1 to 3 imposters). Everyone sees the secret word except the imposters, who only see the category (and a hint, if turned on). Players take turns giving a one-word clue, talk, then vote. If the group catches an imposter, that imposter gets one last chance to guess the word from 8 choices. 107 words in 7 categories (`games/imposter/words.ts`); recent words are not repeated.

Game rules are plain functions in `games/mafia/logic.ts` and `games/imposter/logic.ts`; the screens are in `Mafia.tsx` and `Imposter.tsx`. Screenshots are in `docs/screenshots/party-games/`, and the UI checks in `docs/ui-benchmarks.md`.

### Pool

`games/pool/physics.ts` is a small fixed-step physics model (no spin) on a 200 × 100 table; `rules.ts` has simplified 8-ball and 9-ball rules (no called pockets); `ai.ts` finds pots with the ghost-ball method and tries the best few in the same physics before shooting. On phones the table is drawn upright.

### Chess

Rules come from [chess.js](https://github.com/jhlywa/chess.js) (BSD-2). The computer is our own engine in `games/chess/engine.ts`: a fast move generator, piece-square evaluation and alpha-beta search with a time limit (Easy looks one move ahead and is sometimes careless, Normal two, Hard up to seven within about 1.3 seconds). It runs in a Web Worker so the board stays smooth while it thinks, with a main-thread backup. The move generator is checked against the standard published move counts for six test positions.

Checks at the end of Phase 4, on a production build:

- Lighthouse (mobile): performance 92 on the home page and 97 to 99 on game pages; accessibility, best practices and SEO 100.
- axe accessibility scan: no issues on the home page or any of the 20 game pages, in both themes.
- Offline: every game page loads and plays with the network switched off, after one online visit.
