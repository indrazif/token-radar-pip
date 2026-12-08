# Token Radar v3: pre-token protocols ranked by implied launch value

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/indrazif/token-radar-pip/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/indrazif/token-radar-pip/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A program plus the dashboard it writes. It reads the sealed snapshot, accounts for every protocol in it, and ranks the ones with no token recorded by **implied value = value-if-launched × token odds**, each with a costed farm plan and a Farm / Marginal / Skip verdict.

## What v3 does
- **Ledger of all 758 protocols.** Each one lands in a lane with a stated reason: ranked (no token recorded), priced comparable, priced but kept out of the fit (venue/bridge), or set aside (token recorded without a price, exchange/bridge, versioned deployment, wrapped/staked product, product line of a token-trading protocol).
- **Value-if-launched.** A robust (Huber) size curve, ln mcap ~ ln TVL, fitted on the priced comparables. Six candidate terms (family, category, 7-day growth, years listed, chain count and a seeded placebo) are each tested against **leave-one-out and walk-forward** (train on earlier listings, test on later ones). A term stays only if it lowers the miss on both by 1% or more. Error is reported as a multiplicative miss, e^median|residual|.
- **Token odds.** A logistic model on the peers' own record (ln TVL, years listed, chains, shrunk category rate), with Brier, AUC and calibration bins from 5-fold cross-validation against the base rate.
- **Ranges.** 200 seeded bootstrap refits plus resampled residuals give P10/P25/P75/P90 per row and a rank range. Band coverage is measured walk-forward against the stated 50% and 80%.
- **Costed verdicts.** Expected drop = implied × share to users × your share of TVL × season length. Costs are gas on the cheapest chain × tx count, weekly fees, T-bill carry on the plan cap and a $1 on-ramp. Net $, hands-on minutes and net/hour give the verdict. Sliders (cap, drop share, horizon) re-cost every row in the page.
- **Integrity.** No protocol names in the model. Every random draw is seeded, so two runs write identical bytes. The page rebuilds every value from the raw snapshot with the same `model.js` and shows the match count. No network.

## Layout
- `main.ts`: Node 22, stdlib only. Reads `/input/snapshot.json`, self-checks the board, writes `/output/board.json`, `data.js`, `dashboard/`, `screenshots/` and `dossier.json` (vendored `buildDossier`).
- `dashboard/model.js`: the model (features, fitValue, selectTerms, fitOdds/oddsOf, checkOdds, build, farmPlan).
- `dashboard/app.js`, `app.css`, `index.html`: Board, Ledger, and Model & validation tabs, plus a detail drawer.
- `vendor/makefun-board.ts`: the kit's library, byte for byte.

The snapshot records no token for a ranked protocol. That is DefiLlama's record, not proof that none exists, so verify on the protocol's own site before depositing. Not financial advice.

<sub>Entered on [make.fun](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
