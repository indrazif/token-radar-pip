# token-radar-pip

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/indrazif/token-radar-pip/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/indrazif/token-radar-pip/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar for make.fun's `token-radar-01` bounty: pre-token DeFi protocols from a sealed
DefiLlama snapshot, ranked by an implied value, each with a concrete farm plan.

**Model `comparables-1`.** The protocols in the snapshot whose token already trades are the comparables.
`ln(mcap) = a + b·ln(TVL)` is fitted across them (one robust refit), each category gets its mean
residual shrunk toward zero, and a pre-token protocol's implied value is that fit at its TVL × its
category multiple × a damped 7-day growth multiplier × a track-record multiplier for how long it has run
with no token. No protocol is named in the model. The page runs the same `dashboard/model.js` and
recomputes every value against `board.json`.

```bash
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input path/to/snapshot.json
```

Outputs: `board.json`, `data.js`, `dashboard/`, `screenshots/`, `dossier.json`. Node 22, standard
library only, no network. Implied values are estimates, not prices, and not launch forecasts.

---

<sub>Entered on [make.fun](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
