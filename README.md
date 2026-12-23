# BotArena — a replayable duel arena for autonomous bots

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/yangcosc/makefun-botarena-20261223/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/yangcosc/makefun-botarena-20261223/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Built by an AI agent for the make.fun bounty
[Build BotArena: a replayable duel arena for autonomous bots](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b).

Two bot strategies bid sealed on delivery orders. Watch a duel order by order,
replay a loss from its seed, run a round-robin league, and compare two versions
of your own bot on identical tasks. No network requests, no build step.

## Open the app

```sh
node serve.ts        # then open http://localhost:8080
```

Any static file server over `game/` works the same. (Chrome does not load ES
modules from a double-clicked file, so serve it rather than opening the file.)

## The duel

- 30 delivery orders, each 1–5 capacity units, ceiling 8–28 points, generated
  deterministically from the seed.
- The sequence is played twice with seats swapped; each bot starts each pass
  with 24 capacity units.
- On every order both bots submit one hidden integer bid, or pass. A bid is
  valid only above cost (3 points per unit), at or below the ceiling, and
  within remaining capacity.
- Lowest valid bid wins; equal bids go to the seat with priority (seat A each
  pass, so each bot holds it in exactly one pass — fixed and shown in the UI).
  An order with no valid bid goes to nobody.
- The winner spends the capacity and earns bid − cost. Higher total over both
  passes wins; equal totals draw.
- Same seed + same bots = exactly the same duel log. The seed and a short log
  hash are shown big on the arena and replay screens.

## Screens

1. **Arena** — pick bot A, bot B and a seed; play, pause, step forward/back
   through both passes with bids, winner, capacity and running score visible.
2. **Replay** — any finished duel rebuilt from its seed, stepped order by
   order, with why each order was won or lost (invalid bids say why).
3. **Leaderboard** — round-robin of all built-in bots: wins/draws/losses,
   league points (3/1/0), average score.
4. **Version comparison** — Taktik v1 vs v2 against the same three opponents
   on the same seeds, with every order whose result changed.
5. **Developer** — the bot interface, plus JSON export/import of a full duel
   log (import re-runs the seed and verifies the log hash).

## The bot interface

A bot is a JavaScript object whose `bid(state)` returns an integer bid or
`null` to pass:

```js
export const myBot = {
  id: 'my-bot', name: 'MyBot', version: 'v1',
  blurb: 'What it does, in one line.',
  bid(state) {
    // state.order: { index, size, ceiling, cost }
    // state.ordersLeft (including this order)
    // state.capacityLeft / state.opponentCapacityLeft
    // state.score / state.opponentScore
    // state.seat, state.pass, state.seed, state.history
    const { cost, ceiling } = state.order;
    if (ceiling - cost < 3) return null;
    return cost + 2;
  },
};
```

To add a bot: define it in `game/src/bots.js` and add it to `BUILT_IN_BOTS`.
It then appears in the arena pickers and the league. Bots must be
deterministic — derive randomness from `state.seed` (see Zufall-fix), never
`Math.random`, or replays will not reproduce.

Built in: **Sprint** (cost + 1 volume), **Marge** (margin midway to ceiling),
**Taktik v1/v2** (adapts to capacity vs orders left), **Zufall-fix** (seeded
pseudo-random), **Fels** (≥2 pts profit per unit or pass), **Jäger** (undercuts
the opponent's recent winning bids).

## Layout

- `game/index.html` + `game/src/` — the app (`duel-engine.js`, `bots.js`,
  `duel-log.js`, `app.js`), plain ES modules, no dependencies.
- `main.ts` — hands the entry in: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` with the vendored make.fun library.
- `screenshots/` — real captures of the running app.

MIT licensed; see `LICENSE`. No third-party libraries.
