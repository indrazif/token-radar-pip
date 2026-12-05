# token-radar-pip

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/indrazif/token-radar-pip/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/indrazif/token-radar-pip/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar for make.fun's `token-radar-01` bounty: pre-token DeFi protocols from a sealed
DefiLlama snapshot, ranked by an implied value, each with a concrete farm plan.

**Model `comparables-2`.** Two fitted models, both scored on protocols they were not fitted on:

- *Value.* The snapshot's protocols whose token trades are the comparables (104). `ln(mcap) = a + b·ln(TVL7)`,
  plus every candidate term (category family, 7-day growth, days with no token, chain count) that cuts
  leave-one-out RMSE by ≥0.5%, plus a category effect shrunk with a held-out-chosen k. Held-out R² 0.163
  against −0.131 for the starter's 0.25×TVL and 0.093 for TVL alone. Value band = the fit's own held-out
  error quantiles (P10/P25/P75/P90).
- *Token rate.* A logistic fit of "records a token" on TVL, days listed, unknown listing date, 7-day growth
  and chain count, with a shrunk category offset (507 protocols). 5-fold Brier 0.205 vs 0.248 for the base rate.
- *Verdict.* Expected drop = token rate × airdrop share × implied value × position / TVL, against the plan's
  gas: Farm / Small bet / Watch, with position, break-even and time per step.

No protocol is named in the model. The page runs the same `dashboard/model.js` and recomputes every row
against `board.json`; tokens that already trade and set-aside protocols get their own lanes.

```bash
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input path/to/snapshot.json
```

Outputs: `board.json`, `data.js`, `dashboard/`, `screenshots/`, `dossier.json`. Node 22, standard
library only, no network. Implied values are estimates, not prices, and not launch forecasts.

---

<sub>Entered on [make.fun](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
