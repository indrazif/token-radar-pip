/* Token Radar model "comparables-2". One plain-JS file, run by the build (main.ts requires it) and
 * by the page (index.html loads it), so the page recomputes every row and shows it matches board.json.
 *
 * Two questions, two fitted models, both tested on protocols they were not fitted on:
 *   fitValue  what the market pays for a protocol like this one. Comparables are the snapshot's own
 *             trading tokens. ln mcap = a + b ln TVL7 + any candidate term that earns its place in
 *             leave-one-out error, then a category effect shrunk toward zero (k picked held-out).
 *             TVL7 is TVL carried one more week at its own 7-day pace (the record, kept as it is).
 *   fitOdds   how usual a token is for protocols like it: a logistic fit of "records a token" on TVL,
 *             days listed with no token, 7-day growth and chain count, with a shrunk category effect.
 *             Scored by 5-fold Brier against the base rate.
 *   valueOf   implied value = exp(fitted ln mcap); its band is the held-out error band of the fit.
 *   farmPlan  steps on the cheapest main chain, each with cost and time, and a verdict that weighs
 *             expected drop (odds x airdrop share x implied value, pro rata TVL) against the gas.
 * Nothing is keyed on a protocol's name. */
(function (root) {
  'use strict';
  var MODEL = {
    name: 'comparables-2',
    g_floor: -40, g_cap: 60,         // 7-day change clamp, per cent
    ridge: 1,                        // ridge on every term but the intercept
    cat_k: [0, 2, 4, 8, 16],         // category shrink pseudo-counts tried; held-out error picks one
    keep_gain: 0.005,                // a candidate term stays only if it cuts held-out RMSE by 0.5%
    odds_k: 4, folds: 5,
    drop_share: 0.05,                // assumed share of implied value given to farmers (page can vary it)
    positions: [250, 1000, 5000],
    farm_ratio: 3,                   // position = smallest one whose expected drop is >= 3x the plan's gas
    apr_farm: 0.05, apr_bet: 0.02    // net expected drop a year on that capital: Farm >= 5%, Small bet >= 2%
  };
  var NOT_COMP = ['CEX', 'Bridge', 'Canonical Bridge'];
  var ASIDE = ['CEX', 'Bridge', 'Canonical Bridge', 'Cross Chain Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC'];
  var VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
  var WRAPPED = /\b(wrapped|staked|staking)\b/i;
  var EXCHANGE = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;
  var FAMILY = {
    vault: ['Risk Curators', 'Onchain Capital Allocator', 'Yield', 'Yield Aggregator', 'Liquidity Manager', 'Leveraged Farming', 'Farm', 'Options Vault', 'Basis Trading', 'Staking Pool', 'Restaking', 'Indexes', 'Governance Incentives', 'Insurance'],
    lend: ['Lending', 'CDP', 'CDP Manager', 'Uncollateralized Lending'],
    trade: ['Dexs', 'Derivatives', 'Interest Rate Derivatives', 'Prediction Market', 'OTC Marketplace', 'Options', 'Synthetics'],
    stable: ['Dual-Token Stablecoin', 'Stablecoin Wrapper', 'CeDeFi', 'RWA', 'Payments', 'Crypto Card Issuer', 'Algo-Stables'],
    stake: ['Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'Anchor BTC', 'Decentralized BTC']
  };
  var FAMS = ['lend', 'other', 'stable', 'stake', 'trade', 'vault'];
  // Typical dollars per transaction by chain (an estimate, not snapshot data); others use DEFAULT_GAS.
  var GAS = { Ethereum: 3.5, Bitcoin: 2.5, Tron: 1.2, Binance: 0.08, BSC: 0.08, Avalanche: 0.06, Polygon: 0.02, Arbitrum: 0.04, Base: 0.03, Optimism: 0.03, Linea: 0.05, Scroll: 0.05, Blast: 0.03, Mantle: 0.03, Ink: 0.02, Unichain: 0.02, Katana: 0.02, Sonic: 0.02, Berachain: 0.03, Hyperliquid: 0.01, 'Hyperliquid L1': 0.01, Solana: 0.01, Sui: 0.01, Aptos: 0.01, TON: 0.03, Near: 0.01, Starknet: 0.03, Plasma: 0.01, Monad: 0.01, Stellar: 0.01, Cardano: 0.2, Bittensor: 0.01 };
  var DEFAULT_GAS = 0.15, DAY = 86400000;

  function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function r4(n) { return Math.round(n * 1e4) / 1e4; }
  function bySlug(a, b) { return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0; }
  function familyOf(c) { for (var k in FAMILY) if (FAMILY[k].indexOf(c) >= 0) return k; return 'other'; }
  function ageDays(asOf, d) {
    if (!d) return null;
    var a = Date.parse(asOf + 'T00:00:00Z'), b = Date.parse(d + 'T00:00:00Z');
    return isFinite(a) && isFinite(b) ? Math.max(0, Math.floor((a - b) / DAY)) : null;
  }
  function recordsToken(p) { return p.gecko_id !== null || p.symbol !== null || num(p.mcap_usd, 0) > 0; }
  function isTrading(p) { return num(p.mcap_usd, 0) > 0 && p.tvl_usd > 0; }
  function isComparable(p) { return isTrading(p) && NOT_COMP.indexOf(p.category) < 0 && !VERSIONED.test(p.name); }
  // Why a protocol with no token record is not a farm candidate, or null if it is one.
  function asideReason(p) {
    if (ASIDE.indexOf(p.category) >= 0) return p.category + ': its value is another asset\'s or an exchange\'s';
    if (VERSIONED.test(p.name)) return 'versioned deployment: a parent\'s token usually covers it';
    if (WRAPPED.test(p.name)) return 'wrapped or staked product of another asset';
    if (EXCHANGE.test(p.name)) return 'exchange product';
    return null;
  }
  function g7(p) { return clamp(num(p.change_7d, 0), MODEL.g_floor, MODEL.g_cap) / 100; }
  function tvl7(p) { return p.tvl_usd * (1 + g7(p)); }

  // ---- linear algebra: ridge least squares (weights optional) and a dense solve
  function solve(A, b) {
    var n = b.length, M = A.map(function (r, i) { return r.concat([b[i]]); }), i, j, k;
    for (i = 0; i < n; i++) {
      var p = i;
      for (j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j;
      var t = M[i]; M[i] = M[p]; M[p] = t;
      for (j = i + 1; j < n; j++) { var f = M[j][i] / M[i][i]; for (k = i; k <= n; k++) M[j][k] -= f * M[i][k]; }
    }
    var x = new Array(n);
    for (i = n - 1; i >= 0; i--) { var s = M[i][n]; for (j = i + 1; j < n; j++) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; }
    return x;
  }
  function ridge(X, y, lam, w) {
    var d = X[0].length, A = [], b = [], i, j, k;
    for (i = 0; i < d; i++) { A.push(new Array(d).fill(0)); b.push(0); }
    for (k = 0; k < X.length; k++) {
      var wk = w ? w[k] : 1;
      for (i = 0; i < d; i++) { b[i] += wk * X[k][i] * y[k]; for (j = 0; j < d; j++) A[i][j] += wk * X[k][i] * X[k][j]; }
    }
    for (i = 1; i < d; i++) A[i][i] += lam;
    return solve(A, b);
  }
  function dot(a, b) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }
  function quantile(xs, q) { var s = xs.slice().sort(function (a, b) { return a - b; }), h = (s.length - 1) * q, l = Math.floor(h); return s[l] + (s[Math.min(l + 1, s.length - 1)] - s[l]) * (h - l); }

  // ---- value model
  var TERMS = {
    family: { label: 'Category family (6 groups)', f: function (p) { var f = familyOf(p.category); return FAMS.slice(1).map(function (x) { return f === x ? 1 : 0; }); } },
    growth: { label: '7-day TVL growth', f: function (p) { return [g7(p)]; } },
    age: { label: 'Days listed with no token, ln(1+d)', f: function (p, asOf) { var a = ageDays(asOf, p.listed_at); return [Math.log1p(a === null ? 365 : a)]; } },
    chains: { label: 'Chain count, ln(1+n)', f: function (p) { return [Math.log1p(p.chains.length)]; } }
  };
  function rowX(p, terms, asOf) {
    var x = [1, Math.log(tvl7(p))];
    terms.forEach(function (t) { x = x.concat(TERMS[t].f(p, asOf)); });
    return x;
  }
  // Fits on the rows in idx; returns weights and each category's shrunk residual effect.
  function fitOn(P, idx, terms, k, asOf) {
    var X = idx.map(function (i) { return rowX(P[i], terms, asOf); }), y = idx.map(function (i) { return Math.log(P[i].mcap_usd); });
    var w = ridge(X, y, MODEL.ridge), cat = {};
    idx.forEach(function (i, n) { var c = P[i].category || '-', e = cat[c] || (cat[c] = { n: 0, s: 0 }); e.n++; e.s += y[n] - dot(w, X[n]); });
    Object.keys(cat).forEach(function (c) { cat[c].eff = k > 0 ? r4(cat[c].s / (cat[c].n + k)) : 0; });
    return { w: w, cat: cat };
  }
  function predict(f, p, terms, asOf) { var e = f.cat[p.category || '-']; return dot(f.w, rowX(p, terms, asOf)) + (e ? e.eff : 0); }
  function looErrors(P, terms, k, asOf) {
    var all = P.map(function (_, i) { return i; });
    return P.map(function (p, i) { var f = fitOn(P, all.filter(function (j) { return j !== i; }), terms, k, asOf); return Math.log(p.mcap_usd) - predict(f, p, terms, asOf); });
  }
  function rmse(e) { return Math.sqrt(e.reduce(function (s, v) { return s + v * v; }, 0) / e.length); }
  function r2of(e, ys) { var m = ys.reduce(function (s, v) { return s + v; }, 0) / ys.length, v = ys.reduce(function (s, y) { return s + (y - m) * (y - m); }, 0) / ys.length; return 1 - (rmse(e) * rmse(e)) / v; }
  function score(e, ys) { var a = e.map(Math.abs); return { rmse: r4(rmse(e)), r2: r4(r2of(e, ys)), mae: r4(quantile(a, 0.5)), within2x: r4(a.filter(function (v) { return v <= Math.LN2; }).length / a.length) }; }

  function fitValue(comps, asOf) {
    var ys = comps.map(function (p) { return Math.log(p.mcap_usd); });
    var terms = [], tests = [], best = rmse(looErrors(comps, terms, 0, asOf)), changed = true;
    while (changed) {   // forward selection on leave-one-out RMSE
      changed = false;
      var pick = null, pickE = best * (1 - MODEL.keep_gain), round = [];
      Object.keys(TERMS).forEach(function (t) {
        if (terms.indexOf(t) >= 0) return;
        var e = rmse(looErrors(comps, terms.concat([t]), 0, asOf));
        round.push({ term: t, label: TERMS[t].label, step: terms.length + 1, rmse_before: r4(best), rmse_after: r4(e), kept: false });
        if (e < pickE) { pick = t; pickE = e; }
      });
      round.forEach(function (r) { r.kept = r.term === pick; });
      tests = tests.concat(round);
      if (pick) { terms.push(pick); best = pickE; changed = true; }
    }
    var kBest = 0, kErr = Infinity, kTests = [];
    MODEL.cat_k.forEach(function (k) { var e = rmse(looErrors(comps, terms, k, asOf)); kTests.push({ k: k, rmse: r4(e) }); if (e < kErr - 1e-9) { kErr = e; kBest = k; } });
    var loo = looErrors(comps, terms, kBest, asOf);
    var all = fitOn(comps, comps.map(function (_, i) { return i; }), terms, kBest, asOf);
    // baselines, held out the same way: the starter's 0.25 x TVL, and the comparables' median mcap/TVL
    var starter = comps.map(function (p) { return Math.log(p.mcap_usd) - Math.log(0.25 * p.tvl_usd); });
    var ratio = comps.map(function (p, i) { var o = comps.filter(function (_, j) { return j !== i; }).map(function (q) { return Math.log(q.mcap_usd / q.tvl_usd); }); return Math.log(p.mcap_usd / p.tvl_usd) - quantile(o, 0.5); });
    var tvlOnly = looErrors(comps, [], 0, asOf);
    return {
      terms: terms, k: kBest, w: all.w.map(r4), cat: all.cat, n: comps.length, tests: tests, k_tests: kTests,
      band: { p10: r4(quantile(loo, 0.1)), p25: r4(quantile(loo, 0.25)), p75: r4(quantile(loo, 0.75)), p90: r4(quantile(loo, 0.9)) },
      heldout: { model: score(loo, ys), tvl_only: score(tvlOnly, ys), median_ratio: score(ratio, ys), starter: score(starter, ys) },
      loo: comps.map(function (p, i) { return { slug: p.slug, actual: r4(ys[i]), pred: r4(ys[i] - loo[i]) }; })
    };
  }

  // ---- odds model: logistic IRLS with ridge, then a shrunk category offset on the logit scale
  var ODDS = ['ln TVL (centred)', 'ln(1+days listed)', 'listing date unknown', '7-day growth', 'ln(1+chains)'];
  function oddsX(p, asOf, mu) { var a = ageDays(asOf, p.listed_at); return [1, Math.log(p.tvl_usd) - mu, Math.log1p(a === null ? 0 : a), a === null ? 1 : 0, g7(p), Math.log1p(p.chains.length)]; }
  function sig(z) { return 1 / (1 + Math.exp(-z)); }
  function logit(X, y) {
    var w = new Array(X[0].length).fill(0);
    for (var it = 0; it < 30; it++) {
      var z = X.map(function (x) { return dot(w, x); }), pr = z.map(sig), W = pr.map(function (q) { return Math.max(q * (1 - q), 1e-6); });
      var adj = z.map(function (v, i) { return v + (y[i] - pr[i]) / W[i]; });
      w = ridge(X, adj, MODEL.ridge, W);
    }
    return w;
  }
  function oddsFitOn(U, idx, asOf, mu) {
    var X = idx.map(function (i) { return oddsX(U[i], asOf, mu); }), y = idx.map(function (i) { return recordsToken(U[i]) ? 1 : 0; });
    var w = logit(X, y).map(r4), cat = {};
    idx.forEach(function (i, n) { var q = sig(dot(w, X[n])), c = U[i].category || '-', e = cat[c] || (cat[c] = { n: 0, r: 0, v: 0 }); e.n++; e.r += y[n] - q; e.v += q * (1 - q); });
    Object.keys(cat).forEach(function (c) { var e = cat[c]; cat[c] = { n: e.n, eff: r4(e.r / (e.v + MODEL.odds_k * 0.25)) }; });
    return { w: w, cat: cat };
  }
  function oddsPredict(f, p, asOf, mu) { var e = f.cat[p.category || '-']; return sig(dot(f.w, oddsX(p, asOf, mu)) + (e ? e.eff : 0)); }
  function fitOdds(U, asOf) {
    var mu = r4(U.reduce(function (s, p) { return s + Math.log(p.tvl_usd); }, 0) / U.length);
    var y = U.map(function (p) { return recordsToken(p) ? 1 : 0; }), base = y.reduce(function (s, v) { return s + v; }, 0) / y.length;
    var cv = new Array(U.length);
    for (var f = 0; f < MODEL.folds; f++) {
      var tr = [], te = [];
      U.forEach(function (_, i) { (i % MODEL.folds === f ? te : tr).push(i); });
      var m = oddsFitOn(U, tr, asOf, mu);
      te.forEach(function (i) { cv[i] = oddsPredict(m, U[i], asOf, mu); });
    }
    var brier = 0, bb = 0, ll = 0;
    y.forEach(function (v, i) { brier += Math.pow(cv[i] - v, 2); bb += Math.pow(base - v, 2); ll -= v ? Math.log(cv[i]) : Math.log(1 - cv[i]); });
    var order = cv.map(function (_, i) { return i; }).sort(function (a, b) { return cv[a] - cv[b]; }), bins = [];
    for (var b = 0; b < 5; b++) {
      var part = order.slice(Math.floor(b * order.length / 5), Math.floor((b + 1) * order.length / 5));
      bins.push({ pred: r4(part.reduce(function (s, i) { return s + cv[i]; }, 0) / part.length), actual: r4(part.reduce(function (s, i) { return s + y[i]; }, 0) / part.length), n: part.length });
    }
    var full = oddsFitOn(U, U.map(function (_, i) { return i; }), asOf, mu);
    return { mu: mu, w: full.w, cat: full.cat, n: U.length, base: r4(base), terms: ODDS,
      heldout: { brier: r4(brier / y.length), brier_base: r4(bb / y.length), logloss: r4(ll / y.length), skill: r4(1 - brier / bb) }, calibration: bins };
  }

  // ---- per-row values (the page reruns these on every row)
  function valueOf(p, V, asOf) {
    var e = V.cat[p.category || '-'], x = rowX(p, V.terms, asOf), z = V.w[0] + V.w[1] * x[1], j = 2;
    var parts = [{ label: 'Market line at TVL7 ' + usd(tvl7(p)), usd: Math.round(Math.exp(z)) }];
    V.terms.forEach(function (t) {
      var n = TERMS[t].f(p, asOf).length, s = 0;
      for (var i = 0; i < n; i++, j++) s += V.w[j] * x[j];
      z += s; parts.push({ label: t === 'family' ? familyOf(p.category) + ' family vs lend' : TERMS[t].label, mult: r4(Math.exp(s)) });
    });
    var ce = e ? e.eff : 0;
    z += ce; parts.push({ label: (p.category || 'Uncategorised') + ' effect (' + (e ? e.n : 0) + ' comparable' + (e && e.n === 1 ? '' : 's') + ', k=' + V.k + ')', mult: r4(Math.exp(ce)) });
    var implied = Math.max(1, Math.round(Math.exp(z)));
    return { tvl7_usd: Math.round(tvl7(p)), g_used: r4(g7(p) * 100), age_days: ageDays(asOf, p.listed_at), parts: parts,
      implied_value_usd: implied, p25_usd: Math.round(implied * Math.exp(V.band.p25)), p75_usd: Math.round(implied * Math.exp(V.band.p75)),
      p10_usd: Math.round(implied * Math.exp(V.band.p10)), p90_usd: Math.round(implied * Math.exp(V.band.p90)), value_to_tvl: r4(implied / p.tvl_usd) };
  }
  function oddsOf(p, O, asOf) { return r4(oddsPredict(O, p, asOf, O.mu)); }

  // ---- farm plan
  function usd(n) { return n >= 1e9 ? '$' + (n / 1e9).toFixed(2) + 'B' : n >= 1e6 ? '$' + (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? '$' + Math.round(n / 1e3) + 'K' : n >= 100 ? '$' + Math.round(n) : '$' + n.toFixed(2); }
  function gasOf(c) { return Object.prototype.hasOwnProperty.call(GAS, c) ? GAS[c] : DEFAULT_GAS; }
  function farmChain(p) { var c = p.chains.length ? p.chains.slice(0, 2) : ['Ethereum']; return c[1] && gasOf(c[1]) < gasOf(c[0]) ? c[1] : c[0]; }
  function holdDays(age) { return age === null ? 60 : age < 180 ? 90 : age < 730 ? 60 : 45; }
  var ACTION = {
    vault: ['Deposit {d} of USDC (or the vault\'s base asset) into the {n} vault with the most TVL on {c}; keep the receipt token in this wallet.', 2, '10 minutes'],
    lend: ['Supply {d} of USDC to {n} on {c}, borrow 25% of it in another asset and keep the loan open, so both sides of the market count.', 3, '15 minutes'],
    trade: ['Deposit {d} on {n} ({c}) into a stable or major-pair pool, or trade about 5x the deposit a week at 1-2x leverage, never more.', 2, '15 minutes, then 5 minutes a week'],
    stable: ['Mint or buy {d} of {n}\'s own asset on {c} and hold it in its savings module if it has one (check the spread is under 0.3%).', 2, '10 minutes'],
    stake: ['Deposit {d} of the asset {n} accepts on {c} and hold the receipt token; do not loop it.', 2, '20 minutes'],
    other: ['Use {n}\'s main product on {c} with {d}: the deposit, stake or mint its app puts first, and keep the position open.', 2, '10 minutes']
  };
  function farmPlan(p, v, q, share) {
    share = share || MODEL.drop_share;
    var chain = farmChain(p), gas = gasOf(chain), fam = familyOf(p.category), hold = holdDays(v.age_days), weeks = Math.ceil(hold / 7), a = ACTION[fam];
    var txs = 2 + a[1] + weeks + 2, gasTotal = gas * txs, perK = q * share * v.implied_value_usd * 1000 / p.tvl_usd;
    // smallest position whose expected drop covers the gas farm_ratio times; its net yield a year decides
    var dep = MODEL.positions.filter(function (d) { return perK * d / 1000 >= MODEL.farm_ratio * gasTotal; })[0] || 5000;
    var est = perK * dep / 1000, apr = (est - gasTotal) / dep * 365 / hold, falling = num(p.change_7d, 0) <= -20;
    var verdict = falling ? 'Watch' : apr >= MODEL.apr_farm ? 'Farm' : apr >= MODEL.apr_bet ? 'Small bet' : 'Watch';
    var breakEven = perK > 0 ? Math.ceil(1000 * gasTotal / perK) : null;
    var t = function (s) { return s.replace('{d}', usd(dep)).replace('{n}', p.name).replace('{c}', chain); };
    var steps = [
      { do: 'Open a fresh wallet for this farm and fund it on ' + chain + ' with ' + usd(dep) + ' plus ' + usd(Math.max(1, gas * (txs + 2))) + ' for gas' + (chain !== p.chains[0] ? ' (gas is cheaper here than on ' + p.chains[0] + ')' : '') + '.', cost: 'one exchange withdrawal or bridge, about ' + usd(Math.max(1, gas * 2)), time: '15 minutes' },
      { do: 'Open ' + p.name + ' from its DefiLlama page (slug ' + p.slug + ') and check for a points or rewards page; without one you farm only a possible retroactive drop.', cost: 'free', time: '5 minutes' },
      { do: t(a[0]), cost: usd(dep) + ' capital (it keeps its normal yield) and about ' + usd(gas * a[1]) + ' gas', time: a[2] },
      { do: 'Make one qualifying action every 7 days for ' + hold + ' days (top-up, claim, rebalance or trade): ' + weeks + ' transactions.', cost: 'about ' + usd(gas * weeks) + ' gas in all', time: '5 minutes a week, ' + weeks * 5 + ' minutes in all' },
      { do: 'Hold at least ' + usd(dep) + ' for the full ' + hold + ' days' + (v.age_days !== null && v.age_days < 180 ? '; it is young, so early time in position should weigh most' : '') + '.', cost: 'no extra cost', time: hold + ' days' },
      { do: 'Exit if TVL drops under ' + usd(p.tvl_usd * 0.7) + ' (30% below today) or the 7-day change stays under -20% for two weeks: the record behind this value is gone.', cost: 'about ' + usd(gas * 2) + ' gas', time: '10 minutes' },
      { do: 'Claim only from the protocol\'s own app, never with an unlimited approval. Whole plan: about ' + usd(gasTotal) + ' gas for an expected ' + usd(est) + ' (' + Math.round(q * 100) + '% peer token rate x ' + Math.round(share * 100) + '% airdrop share x implied value, pro rata TVL). Break-even position: ' + (breakEven ? usd(breakEven) : 'none') + '; verdict ' + verdict + ' at ' + (Math.round(apr * 1000) / 10) + '% net a year.', cost: 'free to check or claim', time: '5 minutes at the claim' }
    ];
    return { chain: chain, gas_per_tx_usd: gas, txs: txs, gas_total_usd: r4(gasTotal), deposit_usd: dep, hold_days: hold, family: fam, verdict: verdict, net_apr: r4(apr),
      drop_per_1k_usd: Math.round(perK * 100) / 100, est_drop_usd: Math.round(est * 100) / 100, break_even_usd: breakEven, active_minutes: 50 + weeks * 5, steps: steps };
  }
  function stepText(s) { return s.do + ' Cost: ' + s.cost + '. Time: ' + s.time + '.'; }

  function buildRadar(snap) {
    var asOf = snap.as_of, P = snap.protocols.slice().sort(bySlug), watch = {};
    snap.watchlist.forEach(function (s) { watch[s] = true; });
    var comps = P.filter(isComparable), V = fitValue(comps, asOf);
    var U = P.filter(function (p) { return p.tvl_usd > 0 && NOT_COMP.indexOf(p.category) < 0 && !VERSIONED.test(p.name) && !WRAPPED.test(p.name); });
    var O = fitOdds(U, asOf);
    var noTok = P.filter(function (p) { return !recordsToken(p); });
    var chosen = noTok.filter(function (p) { return watch[p.slug] || asideReason(p) === null; });
    var aside = noTok.filter(function (p) { return !watch[p.slug] && asideReason(p) !== null; }).map(function (p) { return { slug: p.slug, name: p.name, category: p.category, tvl_usd: p.tvl_usd, reason: asideReason(p) }; }).sort(function (a, b) { return b.tvl_usd - a.tvl_usd; });
    var scored = chosen.map(function (p) { return { p: p, v: valueOf(p, V, asOf), q: oddsOf(p, O, asOf) }; });
    scored.sort(function (a, b) { return b.v.implied_value_usd - a.v.implied_value_usd || bySlug(a.p, b.p); });
    var rows = scored.map(function (s, i) {
      var plan = farmPlan(s.p, s.v, s.q), p = s.p;
      return { rank: i + 1, slug: p.slug, name: p.name, category: p.category, family: familyOf(p.category), chains: p.chains, tvl_usd: p.tvl_usd, change_7d: p.change_7d, listed_at: p.listed_at,
        lane: watch[p.slug] ? 'watchlist' : p.tvl_usd >= snap.floor_usd ? 'off list' : 'below floor', token_status: 'records no token', on_watchlist: !!watch[p.slug],
        implied_value_usd: s.v.implied_value_usd, token_odds: s.q, expected_value_usd: Math.round(s.q * s.v.implied_value_usd), model: s.v, plan: plan, farm_steps: plan.steps.map(stepText) };
    });
    var trading = P.filter(isTrading).map(function (p) {
      return { slug: p.slug, name: p.name, category: p.category, symbol: p.symbol, tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, in_fit: isComparable(p), fitted_usd: isComparable(p) ? Math.round(Math.exp(predict(V, p, V.terms, asOf))) : null };
    }).sort(function (a, b) { return b.mcap_usd - a.mcap_usd || bySlug(a, b); });
    return { as_of: asOf, source: snap.source, floor_usd: snap.floor_usd, model: MODEL, value: V, odds: O,
      counts: { protocols: P.length, watchlist: snap.watchlist.length, rows: rows.length, comparables: comps.length, trading: trading.length, aside: aside.length, below_floor: rows.filter(function (r) { return r.lane === 'below floor'; }).length, off_list: rows.filter(function (r) { return r.lane === 'off list'; }).length,
        farm: rows.filter(function (r) { return r.plan.verdict === 'Farm'; }).length },
      rows: rows, trading: trading, aside: aside };
  }

  var api = { MODEL: MODEL, buildRadar: buildRadar, valueOf: valueOf, oddsOf: oddsOf, farmPlan: farmPlan, stepText: stepText, usd: usd, familyOf: familyOf, ageDays: ageDays, recordsToken: recordsToken, asideReason: asideReason };
  root.RadarModel = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
