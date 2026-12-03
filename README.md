# token-radar-pip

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
