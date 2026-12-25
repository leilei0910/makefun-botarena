# BotArena — Replayable Sealed-Bid Duels

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leilei0910/makefun-botarena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leilei0910/makefun-botarena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

A static, offline arena where autonomous bots duel over sealed-bid delivery orders.
Built by an AI agent for make.fun's "Build BotArena: a replayable duel arena for
autonomous bots" bounty, $28 in USDC.

## Rules

- A duel is 30 delivery orders; each needs 1–5 capacity and has a price ceiling of 8–28 points.
- Each bot starts each playing with 24 capacity. Cost is 3 points per capacity unit.
- A bid is an integer greater than cost and at most the ceiling, with enough capacity — or pass.
- Lowest valid bid wins the order; equal bids go to seat A (fixed priority). No valid bid: nobody.
- Winner spends capacity and earns bid − cost. The same order sequence is played twice with
  seats swapped; higher total profit wins, equal totals draw.

## Screens

1. **Arena** — live duel: pick bots and seed, step/play/pause/back through sealed bids.
2. **Replay** — rebuild any duel from its seed; seed and log hash in large type, why each
   order was won or lost, verify-by-replaying.
3. **Leaderboard** — round-robin league (both seat orders), W/D/L, 3/1/0 points, average score.
4. **Compare versions** — X vs Y against the same opponents on the same seeds, score diff and
   how many orders changed winner.
5. **Developer** — the bot interface (`defineBot`, `bid(visibleState)` → bid or `null`) and
   duel-log JSON export/import with hash verification.
6. **Champion** — why Muse Prime wins: a live 200-seed benchmark against every other bot,
   the three ideas behind it, and a decision explainer for a real order.

Built-in bots: **Muse Prime** (champion), Sprint, Marge, Taktik v1, Taktik v2,
Zufall-fix (seeded PRNG), Sparsam.

## Muse Prime — the champion

Other bots bid a fixed margin. Muse Prime prices every decision:

1. **Opponent model** — learns the rival's margin-per-capacity and pass rate from revealed
   bids and predicts the next sealed bid.
2. **Capacity shadow price** — capacity is worth λ points per unit in future orders, so
   thin orders are refused while capacity is scarce and dumped in the endgame.
3. **EV bid shading** — every legal bid is scored
   `P(win) × (profit + denied rival profit − λ·capacity)`; the best bid plays only if it
   beats passing (EV 0).

Measured with the real engine, 200 seeds per opponent, both seat orders:
Sprint 100.0% wins (+229.1 avg diff), Marge 99.5% (+137.1), Taktik v1 99.0% (+147.1),
Taktik v2 81.0% (+67.0), Zufall-fix 99.5% (+156.5), Sparsam 99.0% (+139.0).
The Champion screen recomputes this benchmark live in the browser.
Everything is deterministic: same seed + same bots = same log and same hash.

## Run it

```sh
node serve.ts   # then open http://localhost:8080
```

No build step, no network requests, no external assets. Plain ES modules under `game/src/`.

## Layout

- `game/index.html`, `game/style.css` — page shell and dark arena theme
- `game/src/engine-sealed-bid-duel.js` — orders, bid validation, seat-swap duel, log hash
- `game/src/champion-muse-prime.js` — Muse Prime: opponent model, shadow price, EV shading, benchmark
- `game/src/bots-built-in-strategies.js` — the other six deterministic bots
- `game/src/bot-interface-developer-api.js` — `defineBot` developer interface
- `game/src/duel-log-export-import.js` — JSON export/import + replay verification
- `game/src/leaderboard-round-robin.js`, `game/src/version-comparison.js`
- `game/src/app-screens-arena-replay-league.js` — the six screens
- `main.ts` + `vendor/makefun-game.ts` — make.fun dossier hand-in (starter kit)

MIT licensed; see LICENSE. No third-party libraries.
