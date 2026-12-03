/* Token Radar model "comparables-1".
 *
 * One file, plain JavaScript, shared by the build (main.ts loads it with require) and by this page
 * (index.html loads it as a script). The page recomputes every implied value with these same functions
 * and shows whether it matches board.json, so the numbers on screen and the numbers handed in are one.
 *
 * The idea: a pre-token protocol's implied value is what the market already pays for protocols like it.
 *   1. fitComparables   every protocol in the snapshot whose token trades (it records an mcap) is a
 *                       comparable. Fit ln(mcap) = a + b ln(TVL) across all of them (robust: one refit
 *                       with outliers clipped at 2.5 sd), then a category effect: the mean residual of
 *                       the category's comparables, shrunk toward 0 by SHRINK pseudo-observations.
 *   2. valueOf          base = exp(a + b ln TVL + category effect), times a growth multiplier from the
 *                       7-day TVL change and a track-record multiplier from how long the protocol has
 *                       run with no token. Nothing is keyed on a protocol's name.
 *   3. farmPlan         concrete steps on the cheapest chain it lists, each with a cost and a time.
 */
(function (root) {
  'use strict';

  var MODEL = {
    name: 'comparables-1',
    shrink: 3,            // pseudo-observations pulling a category's effect toward the market-wide fit
    clip_sd: 2.5,         // comparables further than this from the first fit are clipped before the refit
    growth_floor: -40,    // 7-day TVL change is clamped to [floor, cap] per cent
    growth_cap: 60,
    growth_power: 0.5,    // multiplier = (1 + g/100) ^ power: momentum counts, but damped
    track_floor: 0.75,    // multiplier for a protocol listed today
    track_range: 0.35,    // added linearly up to track_days: TVL that stayed is less likely mercenary
    track_days: 1460,
    unknown_age_days: 365,
    drop_share: 0.05,     // share of the implied value assumed to go to depositors in a first drop
    band_z: 0.674         // the shown range is the interquartile band of the category's residuals
  };

  // Categories the board leaves out: exchanges, and products whose value is another protocol's token.
  var EXCLUDED = ['CEX', 'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC'];
  var VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
  var WRAPPED = /\b(wrapped|staked|staking)\b/i;
  var EXCHANGE = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;
  var DAY = 86400000;

  // Typical cost of one transaction, in dollars, by chain. Unlisted chains use DEFAULT_GAS.
  var GAS = {
    Ethereum: 3.5, Bitcoin: 2.5, Tron: 1.2, Binance: 0.08, BSC: 0.08, Avalanche: 0.06, Polygon: 0.02,
    Arbitrum: 0.04, Base: 0.03, Optimism: 0.03, Linea: 0.05, Scroll: 0.05, 'zkSync Era': 0.05, Blast: 0.03,
    Mode: 0.03, Mantle: 0.03, Ink: 0.02, Unichain: 0.02, Katana: 0.02, Sonic: 0.02, Berachain: 0.03,
    Hyperliquid: 0.01, 'Hyperliquid L1': 0.01, Solana: 0.01, Sui: 0.01, Aptos: 0.01, TON: 0.03, Near: 0.01,
    Starknet: 0.03, Plasma: 0.01, Monad: 0.01, Stellar: 0.01, Cardano: 0.2, Algorand: 0.01, Bittensor: 0.01
  };
  var DEFAULT_GAS = 0.15;

  function finite(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function bySlug(a, b) { return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0; }

  function ageDays(asOf, listedAt) {
    if (!listedAt) return null;
    var a = Date.parse(asOf + 'T00:00:00Z'), b = Date.parse(listedAt + 'T00:00:00Z');
    if (!isFinite(a) || !isFinite(b)) return null;
    return Math.max(0, Math.floor((a - b) / DAY));
  }

  function isPreToken(p) { return p.gecko_id === null && p.symbol === null && p.mcap_usd === null; }
  function isLive(p) { return finite(p.mcap_usd, 0) > 0 && p.tvl_usd > 0; }
  // A comparable is a trading token whose market cap prices this protocol's own TVL: not an exchange or
  // a bridge (their token prices an exchange or a chain) and not one versioned deployment of a protocol
  // whose token covers all its versions.
  var NOT_COMPARABLE = ['CEX', 'Bridge', 'Canonical Bridge'];
  function isComparable(p) { return isLive(p) && NOT_COMPARABLE.indexOf(p.category) < 0 && !VERSIONED.test(p.name); }
  function isRankable(p) {
    return isPreToken(p) && EXCLUDED.indexOf(p.category) < 0 && !VERSIONED.test(p.name) &&
      !WRAPPED.test(p.name) && !EXCHANGE.test(p.name);
  }

  // Ordinary least squares of y on x.
  function ols(xs, ys) {
    var n = xs.length, mx = 0, my = 0, sxx = 0, sxy = 0, i;
    for (i = 0; i < n; i++) { mx += xs[i]; my += ys[i]; }
    mx /= n; my /= n;
    for (i = 0; i < n; i++) { sxx += (xs[i] - mx) * (xs[i] - mx); sxy += (xs[i] - mx) * (ys[i] - my); }
    var b = sxy / sxx;
    return { a: my - b * mx, b: b };
  }

  function fitComparables(live) {
    var xs = live.map(function (p) { return Math.log(p.tvl_usd); });
    var ys = live.map(function (p) { return Math.log(p.mcap_usd); });
    var f0 = ols(xs, ys), n = xs.length, i, ss = 0;
    for (i = 0; i < n; i++) ss += Math.pow(ys[i] - f0.a - f0.b * xs[i], 2);
    var s0 = Math.sqrt(ss / (n - 2));
    var yc = ys.map(function (y, k) { var f = f0.a + f0.b * xs[k]; return clamp(y, f - MODEL.clip_sd * s0, f + MODEL.clip_sd * s0); });
    var f = ols(xs, yc), my = 0, sst = 0, sse = 0, res = [];
    for (i = 0; i < n; i++) my += yc[i];
    my /= n;
    for (i = 0; i < n; i++) {
      var r = yc[i] - f.a - f.b * xs[i];
      res.push(r); sse += r * r; sst += (yc[i] - my) * (yc[i] - my);
    }
    var s = Math.sqrt(sse / (n - 2));
    var cats = {};
    live.forEach(function (p, k) {
      var c = p.category || 'Uncategorised';
      var e = cats[c] || (cats[c] = { n: 0, sum: 0, sq: 0 });
      e.n += 1; e.sum += res[k]; e.sq += res[k] * res[k];
    });
    Object.keys(cats).forEach(function (c) {
      var e = cats[c], k = MODEL.shrink;
      e.effect = e.sum / (e.n + k);
      e.sd = Math.sqrt((e.sq + k * s * s) / (e.n + k));
    });
    return { a: f.a, b: f.b, s: s, r2: 1 - sse / sst, n: n, categories: cats };
  }

  function categoryFit(fit, category) {
    var e = fit.categories[category || 'Uncategorised'];
    return e ? { n: e.n, effect: e.effect, sd: e.sd } : { n: 0, effect: 0, sd: fit.s };
  }

  function valueOf(p, fit, asOf) {
    var age = ageDays(asOf, p.listed_at);
    var cat = categoryFit(fit, p.category);
    var lnBase = fit.a + fit.b * Math.log(p.tvl_usd);
    var market = Math.exp(lnBase);
    var base = Math.exp(lnBase + cat.effect);
    var g = clamp(finite(p.change_7d, 0), MODEL.growth_floor, MODEL.growth_cap);
    var growthMult = Math.pow(1 + g / 100, MODEL.growth_power);
    var t = Math.min(age === null ? MODEL.unknown_age_days : age, MODEL.track_days) / MODEL.track_days;
    var trackMult = MODEL.track_floor + MODEL.track_range * t;
    var implied = Math.max(1, Math.round(base * growthMult * trackMult));
    var band = Math.exp(MODEL.band_z * cat.sd);
    return {
      age_days: age, market_fit_usd: Math.round(market), category_n: cat.n,
      category_mult: round4(Math.exp(cat.effect)), base_usd: Math.round(base),
      growth_pct: round4(g), growth_mult: round4(growthMult), track_mult: round4(trackMult),
      implied_value_usd: implied, low_usd: Math.round(implied / band), high_usd: Math.round(implied * band),
      value_to_tvl: round4(implied / p.tvl_usd),
      drop_per_1k_usd: Math.round(100 * implied * MODEL.drop_share * 1000 / p.tvl_usd) / 100
    };
  }

  function round4(n) { return Math.round(n * 1e4) / 1e4; }

  function gasOf(chain) { return Object.prototype.hasOwnProperty.call(GAS, chain) ? GAS[chain] : DEFAULT_GAS; }

  // Of the first two chains DefiLlama lists (its order puts the larger deployments first), the one
  // where a transaction costs least; a small side deployment is never the place to farm.
  function farmChain(p) {
    var chains = p.chains && p.chains.length ? p.chains.slice(0, 2) : ['Ethereum'];
    return gasOf(chains[1]) < gasOf(chains[0]) ? chains[1] : chains[0];
  }

  var FAMILY = {
    vault: ['Risk Curators', 'Onchain Capital Allocator', 'Yield', 'Yield Aggregator', 'Liquidity Manager',
      'Leveraged Farming', 'Farm', 'Options Vault', 'Basis Trading', 'Staking Pool', 'Restaking', 'Indexes',
      'Governance Incentives', 'Insurance'],
    lend: ['Lending', 'CDP', 'CDP Manager', 'Uncollateralized Lending'],
    trade: ['Dexs', 'Derivatives', 'Interest Rate Derivatives', 'Prediction Market', 'OTC Marketplace', 'Options'],
    stable: ['Dual-Token Stablecoin', 'Stablecoin Wrapper', 'CeDeFi', 'RWA', 'Payments', 'Crypto Card Issuer'],
    btc: ['Anchor BTC', 'Decentralized BTC']
  };
  function familyOf(category) {
    for (var k in FAMILY) if (FAMILY[k].indexOf(category) >= 0) return k;
    return 'other';
  }

  function usd(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e4) return '$' + Math.round(n / 1e3) + 'K';
    if (n >= 100) return '$' + Math.round(n);
    return '$' + n.toFixed(2);
  }

  // The position: sized so the whole plan's gas stays a small share of it; never under $250.
  function depositFor(gas) { return gas >= 1 ? 2000 : gas >= 0.1 ? 500 : 250; }

  function holdDaysFor(age) {
    if (age === null) return 60;
    return age < 180 ? 90 : age < 730 ? 60 : 45;
  }

  function actionStep(p, fam, dep, chain, gas) {
    var g2 = usd(gas * 2), n = p.name;
    if (fam === 'vault') return { do: 'Deposit ' + usd(dep) + ' of USDC (or the vault\'s base asset) into the ' + n + ' vault with the most TVL on ' + chain + ', and keep the receipt token in the same wallet.', cost: usd(dep) + ' capital plus about ' + g2 + ' gas for approve and deposit', time: '10 minutes' };
    if (fam === 'lend') return { do: 'Supply ' + usd(dep) + ' of USDC to ' + n + ' on ' + chain + ', then borrow 25% of it in a different asset and keep the loan open, so both sides of the market count.', cost: usd(dep) + ' capital, about ' + usd(gas * 3) + ' gas, and the borrow rate on ' + usd(dep * 0.25), time: '15 minutes' };
    if (fam === 'trade') return { do: 'Deposit ' + usd(dep) + ' on ' + n + ' (' + chain + ') and either add it to a stable or major-pair liquidity pool or trade about ' + usd(dep * 5) + ' of volume a week at 1-2x, never more.', cost: usd(dep) + ' capital, about ' + g2 + ' gas and roughly ' + usd(dep * 5 * 0.0006) + ' a week in fees on that volume', time: '15 minutes, then 5 minutes a week' };
    if (fam === 'stable') return { do: 'Mint or buy ' + usd(dep) + ' of ' + n + '\'s own asset on ' + chain + ' and hold it in its savings or yield module if it offers one; otherwise hold it in the wallet.', cost: usd(dep) + ' capital, about ' + g2 + ' gas and any mint or swap spread (check it is under 0.3%)', time: '10 minutes' };
    if (fam === 'btc') return { do: 'Deposit ' + usd(dep) + ' of BTC (or the wrapped BTC ' + n + ' accepts) on ' + chain + ' and keep the receipt token; do not loop it.', cost: usd(dep) + ' capital and about ' + g2 + ' gas; a BTC bridge, if needed, adds its own fee', time: '20 minutes' };
    return { do: 'Use ' + n + '\'s main product on ' + chain + ' with ' + usd(dep) + ': the deposit, stake or mint its app puts first, and keep the position open.', cost: usd(dep) + ' capital and about ' + g2 + ' gas', time: '10 minutes' };
  }

  function farmPlan(p, v) {
    var chain = farmChain(p), gas = gasOf(chain), dep = depositFor(gas), fam = familyOf(p.category);
    var hold = holdDaysFor(v.age_days), weeks = Math.ceil(hold / 7);
    var est = v.implied_value_usd * MODEL.drop_share * dep / p.tvl_usd;
    var gasTotal = gas * (2 + 3 + weeks + 2);
    var steps = [
      { do: 'Make a fresh wallet for this farm only and fund it on ' + chain + ' with ' + usd(dep) + ' plus ' + usd(Math.max(1, gas * (weeks + 8))) + ' for gas' + (p.chains.length > 1 && chain !== p.chains[0] ? ' (cheaper gas than ' + p.chains[0] + ', its other main chain)' : '') + '.', cost: 'one exchange withdrawal or bridge, usually under ' + usd(Math.max(1, gas * 2)), time: '15 minutes' },
      { do: 'Find ' + p.name + ' on DefiLlama (slug ' + p.slug + '), open its own app from there, and check whether it runs a points or rewards page. No page means you farm only a possible retroactive drop.', cost: 'free', time: '5 minutes' },
      actionStep(p, fam, dep, chain, gas),
      { do: 'Make one more qualifying action every 7 days for ' + hold + ' days (a top-up, a claim, a rebalance or a trade): about ' + weeks + ' transactions in all.', cost: 'about ' + usd(gas * weeks) + ' gas in total', time: '5 minutes a week' },
      { do: 'Keep at least ' + usd(dep) + ' in the position for the full ' + hold + ' days' + (v.age_days !== null && v.age_days < 180 ? '; it is young, so early time in position should weigh more' : '') + '. Snapshots usually weight balance by time held.', cost: 'the capital stays deployed; you still earn its normal yield', time: hold + ' days' },
      { do: 'Exit early if TVL falls under ' + usd(p.tvl_usd * 0.7) + ' (30% below today\'s ' + usd(p.tvl_usd) + ') or the 7-day change stays under -20% two weeks running: the record this value rests on is gone.', cost: 'about ' + usd(gas * 2) + ' gas to withdraw', time: '10 minutes' },
      { do: 'Claim only through the link on the protocol\'s own app and never sign an unlimited approval to claim. Budget for the whole plan: about ' + usd(gasTotal) + ' of gas against a model estimate of ' + usd(est) + ' if ' + Math.round(MODEL.drop_share * 100) + '% of the implied value goes to depositors.', cost: 'no fee to check or claim', time: '5 minutes at the claim' }
    ];
    return { chain: chain, gas_per_tx_usd: gas, deposit_usd: dep, hold_days: hold, family: fam, gas_total_usd: Math.round(gasTotal * 100) / 100, est_drop_usd: Math.round(est * 100) / 100, steps: steps };
  }

  function stepText(s) { return s.do + ' Cost: ' + s.cost + '. Time: ' + s.time + '.'; }

  function buildRadar(snapshot) {
    var protocols = snapshot.protocols.slice().sort(bySlug);
    var trading = protocols.filter(isLive);
    var live = trading.filter(isComparable);
    var fit = fitComparables(live);
    var watch = {};
    snapshot.watchlist.forEach(function (s) { watch[s] = true; });
    var chosen = protocols.filter(function (p) { return watch[p.slug] || isRankable(p); });
    var scored = chosen.map(function (p) { return { p: p, v: valueOf(p, fit, snapshot.as_of) }; });
    scored.sort(function (x, y) { return y.v.implied_value_usd - x.v.implied_value_usd || bySlug(x.p, y.p); });
    var rows = scored.map(function (s, i) {
      var plan = farmPlan(s.p, s.v);
      return {
        rank: i + 1, slug: s.p.slug, name: s.p.name, category: s.p.category, chains: s.p.chains,
        tvl_usd: s.p.tvl_usd, change_7d: s.p.change_7d, listed_at: s.p.listed_at,
        token_status: 'pre-token', on_watchlist: !!watch[s.p.slug],
        implied_value_usd: s.v.implied_value_usd, model: s.v, plan: plan,
        farm_steps: plan.steps.map(stepText)
      };
    });
    var liveRows = trading.map(function (p) {
      var predicted = Math.exp(fit.a + fit.b * Math.log(p.tvl_usd) + categoryFit(fit, p.category).effect);
      return { slug: p.slug, name: p.name, category: p.category, symbol: p.symbol, tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, mcap_to_tvl: round4(p.mcap_usd / p.tvl_usd), fitted_usd: Math.round(predicted), in_fit: isComparable(p) };
    }).sort(function (x, y) { return y.mcap_usd - x.mcap_usd || bySlug(x, y); });
    return {
      as_of: snapshot.as_of, source: snapshot.source, floor_usd: snapshot.floor_usd,
      model: MODEL, fit: { a: fit.a, b: fit.b, s: fit.s, r2: fit.r2, n: fit.n, categories: fit.categories },
      counts: { protocols: protocols.length, watchlist: snapshot.watchlist.length, rows: rows.length, live: live.length, trading: trading.length, below_floor: rows.filter(function (r) { return !r.on_watchlist; }).length },
      rows: rows, live: liveRows
    };
  }

  var api = { MODEL: MODEL, GAS: GAS, ageDays: ageDays, isPreToken: isPreToken, isLive: isLive, isComparable: isComparable, isRankable: isRankable, fitComparables: fitComparables, valueOf: valueOf, farmPlan: farmPlan, stepText: stepText, buildRadar: buildRadar, usd: usd, familyOf: familyOf };
  root.RadarModel = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
