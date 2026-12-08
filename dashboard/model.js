/* Token Radar v5 model "evidence-5". The same file runs in the build (main.ts) and in the page (recheck).
   It reads only the snapshot's own figures: no protocol names, no network, every random draw seeded.
   v4: flat-multiple baseline, size curve must earn its place like every other term, odds terms tested
   one by one too, liquid (re)staking set aside, deposits earn a stated yield before the T-bill carry.
   v5: farm plans name the protocol, its chain and its own exit level; break-even deposit, drop share and
   launch value are solved from the same cost function; build returns the fitted models for what-if. */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.Radar = make(); })(this, function () {
'use strict';
const SEED = 20261214, BOOT = 200, K_CAT = 4, MIN_GAIN = 0.01, TBILL = 0.043, HURDLE = 25;
const GAS = { Solana: 0.25, Sui: 0.2, Aptos: 0.2, Polygon: 0.3, Sonic: 0.3, Hyperliquid: 0.3, 'Hyperliquid L1': 0.3, BSC: 0.35, Base: 0.4, Arbitrum: 0.45, Optimism: 0.5, Avalanche: 0.5, Ethereum: 3 };
const GAS_OTHER = 0.6;
const NO_FARM = /^(CEX|Bridge|Canonical Bridge|Cross Chain Bridge)$/;
const LST = /^(Liquid Staking|Liquid Restaking|Restaked BTC)$/;
// stated assumption: what a parked deposit earns in each kind of product (LP and chain deposits: nothing net)
const YIELD = { vault: 0.04, lend: 0.035, stake: 0.03, trade: 0, chain: 0 };
const DEFAULTS = { cap: 10000, share: 0.075, days: 84 };
const TERMS = [
  { key: 'size', label: '+ size curve (Huber slope on ln TVL)' },
  { key: 'fam', label: '+ family (5 use-groups)' },
  { key: 'cat', label: '+ category (shrunk k=4)' },
  { key: 'g', label: '+ 7-day TVL growth' },
  { key: 'age', label: '+ years listed' },
  { key: 'ch', label: '+ chain count' },
  { key: 'pl', label: '+ placebo: shuffled growth' },
];

// ---- small numeric helpers ----
function rng(seed) { let s = seed >>> 0; return function () { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function quant(a, p) { if (!a.length) return NaN; const s = a.slice().sort((x, y) => x - y), i = (s.length - 1) * p, lo = Math.floor(i); return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo); }
const med = (a) => quant(a, 0.5);
const dot = (b, x) => { let s = 0; for (let i = 0; i < b.length; i++) s += b[i] * x[i]; return s; };
const miss = (res) => Math.exp(med(res.map(Math.abs)));
function solve(A, b) {
  const n = b.length, M = A.map((r, i) => r.concat([b[i]]));
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    const t = M[c]; M[c] = M[p]; M[p] = t; const d = M[c][c] || 1e-12;
    for (let r = 0; r < n; r++) { if (r === c) continue; const f = M[r][c] / d; if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / (r[i] || 1e-12));
}
function wls(X, y, w, ridge) {
  const k = X[0].length, A = [], b = new Array(k).fill(0);
  for (let a = 0; a < k; a++) A.push(new Array(k).fill(0));
  for (let i = 0; i < X.length; i++) { const x = X[i], wi = w[i]; for (let a = 0; a < k; a++) { b[a] += wi * x[a] * y[i]; for (let c = 0; c < k; c++) A[a][c] += wi * x[a] * x[c]; } }
  for (let a = 1; a < k; a++) A[a][a] += ridge;
  return solve(A, b);
}
// Huber regression by reweighting (fixed 30 passes, so two runs give the same bytes)
function huber(X, y) {
  let w = y.map(() => 1), beta = null;
  for (let it = 0; it < 30; it++) {
    beta = wls(X, y, w, 1e-6);
    const r = y.map((v, i) => v - dot(beta, X[i])), s = 1.4826 * med(r.map(Math.abs)) || 1, d = 1.345 * s;
    w = r.map((v) => (Math.abs(v) <= d ? 1 : d / Math.abs(v)));
  }
  return beta;
}

// ---- the ledger: every protocol gets a lane and a reason ----
function features(snap) {
  const asOf = Date.parse(snap.as_of), watch = new Set(snap.watchlist);
  const tok = (p) => !!(p.mcap_usd > 0 || p.gecko_id || p.symbol);
  const parents = new Set();
  for (const p of snap.protocols) if (tok(p)) { const w = p.name.toLowerCase().split(/[\s.\-_]+/)[0]; if (w.length >= 3) parents.add(w); }
  const ages = snap.protocols.filter((p) => p.listed_at).map((p) => (asOf - Date.parse(p.listed_at)) / 31557600000);
  const ageMed = med(ages);
  return snap.protocols.map((p) => {
    const words = p.name.toLowerCase().split(/[\s.\-_]+/), known = !!p.listed_at;
    const f = {
      slug: p.slug, name: p.name, cat: p.category || 'Other', fam: family(p.category || 'Other'), chains: p.chains || [], tvl: p.tvl_usd, mcap: p.mcap_usd || 0,
      x: Math.log(p.tvl_usd), g: Math.max(-0.4, Math.min(0.6, p.change_7d == null ? 0 : p.change_7d / 100)), chg: p.change_7d == null ? null : p.change_7d / 100,
      age: known ? (asOf - Date.parse(p.listed_at)) / 31557600000 : ageMed, ageKnown: known, listed: p.listed_at || '',
      ch: Math.log(Math.max(1, (p.chains || []).length)), tok: tok(p), watch: watch.has(p.slug), lane: '', why: '',
    };
    f.pl = f.g;
    if (f.mcap > 0) { f.lane = NO_FARM.test(f.cat) ? 'out' : 'comp'; f.why = f.lane === 'comp' ? 'token trades: priced comparable' : 'token trades, but a venue/bridge: kept out of the fit'; }
    else if (f.tok) { f.lane = 'aside'; f.why = 'token recorded, no market price'; }
    else if (f.watch) { f.lane = 'rank'; f.why = 'watchlist: no token recorded'; }
    else if (NO_FARM.test(f.cat)) { f.lane = 'aside'; f.why = 'exchange or bridge: no user drop to farm'; }
    else if (LST.test(f.cat)) { f.lane = 'aside'; f.why = 'liquid (re)staking: a staked form of a traded token'; }
    else if (/\bv\d+\b/.test(p.name.toLowerCase())) { f.lane = 'aside'; f.why = 'versioned deployment of a listed protocol'; }
    else if (/\b(wrapped|staked|bridged|staking|lst)\b/.test(p.name.toLowerCase())) { f.lane = 'aside'; f.why = 'wrapped/staked product of an existing token'; }
    else if (words.length > 1 && parents.has(words[0])) { f.lane = 'aside'; f.why = 'product line of a token-trading protocol'; }
    else { f.lane = 'rank'; f.why = f.tvl >= snap.floor_usd ? 'no token recorded, above floor' : 'no token recorded, below floor (early)'; }
    return f;
  });
}

// ---- value-if-launched: robust size curve + terms that must earn their place ----
const GROUP = { cat: 1, fam: 1 };
// without the 'size' term the line is a flat multiple: ln mcap = c + ln TVL (slope fixed at 1)
const off = (terms, f) => (terms.includes('size') ? 0 : f.x);
function design(f, terms) { const x = terms.includes('size') ? [1, f.x] : [1]; for (const t of terms) if (!GROUP[t] && t !== 'size') x.push(f[t]); return x; }
const groupFx = (m, f) => m.terms.reduce((s, t) => s + (GROUP[t] ? m.ce[t][f[t]] || 0 : 0), 0);
// group effects (category, family) are shrunk residual means, fitted in turn after the line
function fitValue(data, terms) {
  const X = data.map((f) => design(f, terms)), y = data.map((f) => Math.log(f.mcap) - off(terms, f)), beta = huber(X, y);
  let res = y.map((v, i) => v - dot(beta, X[i])); const ce = {};
  for (const t of terms) {
    if (!GROUP[t]) continue;
    const sum = {}, n = {}, e = (ce[t] = {});
    data.forEach((f, i) => { sum[f[t]] = (sum[f[t]] || 0) + res[i]; n[f[t]] = (n[f[t]] || 0) + 1; });
    for (const c in sum) e[c] = sum[c] / (n[c] + K_CAT);
    res = res.map((r, i) => r - e[data[i][t]]);
  }
  return { terms, beta, ce, res };
}
const predict = (m, f) => dot(m.beta, design(f, m.terms)) + off(m.terms, f) + groupFx(m, f);
function looRes(data, terms) { return data.map((f, i) => Math.log(f.mcap) - predict(fitValue(data.filter((_, j) => j !== i), terms), f)); }
function walkForward(data, terms) {
  const s = data.slice().sort((a, b) => (a.listed < b.listed ? -1 : a.listed > b.listed ? 1 : a.slug < b.slug ? -1 : 1));
  const res = [], cov = { in50: 0, in80: 0, n: 0 }, n = s.length;
  for (const cut of [0.5, 0.6, 0.7, 0.8, 0.9]) {
    const a = Math.floor(n * cut), b = Math.min(n, Math.floor(n * (cut + 0.1)));
    const m = fitValue(s.slice(0, a), terms), q = [0.1, 0.25, 0.75, 0.9].map((p) => quant(m.res, p));
    for (const f of s.slice(a, b)) {
      const r = Math.log(f.mcap) - predict(m, f); res.push(r); cov.n++;
      if (r >= q[1] && r <= q[2]) cov.in50++; if (r >= q[0] && r <= q[3]) cov.in80++;
    }
  }
  return { res, cov };
}
function selectTerms(comps) {
  let terms = [], loo = miss(looRes(comps, [])), wf = miss(walkForward(comps, []).res);
  const table = [{ key: 'base', label: 'Flat cap/TVL multiple', loo, wf, kept: true }];
  for (const t of TERMS) {
    const cand = terms.concat([t.key]), L = miss(looRes(comps, cand)), W = miss(walkForward(comps, cand).res);
    const kept = L < loo * (1 - MIN_GAIN) && W < wf * (1 - MIN_GAIN);
    table.push({ key: t.key, label: t.label, loo: L, wf: W, before: [loo, wf], kept });
    if (kept) { terms = cand; loo = L; wf = W; }
  }
  return { terms, table, loo, wf };
}

// ---- token odds: logistic on the peers' own record, each term earning its place on two tests ----
const OTERMS = [
  { key: 'age', label: '+ years listed (no-token clock)' },
  { key: 'x', label: '+ size, ln TVL' },
  { key: 'g', label: '+ 7-day TVL growth' },
  { key: 'cr', label: '+ category token share (shrunk k=4)' },
  { key: 'ch', label: '+ chain count, ln' },
  { key: 'op', label: '+ placebo: another peer\u2019s growth' },
];
function oddsDesign(f, rate, terms) { const x = [1]; for (const t of terms) x.push(t === 'cr' ? rate(f.cat) : f[t]); return x; }
function catRates(data) {
  const base = data.filter((f) => f.tok).length / data.length, a = {}, n = {};
  for (const f of data) { n[f.cat] = (n[f.cat] || 0) + 1; a[f.cat] = (a[f.cat] || 0) + (f.tok ? 1 : 0); }
  return (c) => ((a[c] || 0) + K_CAT * base) / ((n[c] || 0) + K_CAT);
}
function fitOdds(data, terms) {
  const rate = catRates(data), X = data.map((f) => oddsDesign(f, rate, terms)), y = data.map((f) => (f.tok ? 1 : 0));
  let beta = X[0].map(() => 0);
  for (let it = 0; it < 25; it++) {
    const w = [], z = [];
    X.forEach((x, i) => { const e = dot(beta, x), p = 1 / (1 + Math.exp(-e)), v = Math.max(p * (1 - p), 1e-6); w.push(v); z.push(e + (y[i] - p) / v); });
    beta = wls(X, z, w, 1);
  }
  return { beta, rate, terms };
}
const oddsOf = (m, f) => Math.min(0.98, Math.max(0.02, 1 / (1 + Math.exp(-dot(m.beta, oddsDesign(f, m.rate, m.terms))))));
function auc(p, y) {
  const idx = p.map((v, i) => i).sort((a, b) => p[a] - p[b]); let r = 0, pos = 0;
  idx.forEach((i, k) => { if (y[i]) { r += k + 1; pos++; } });
  const neg = y.length - pos; return pos && neg ? (r - (pos * (pos + 1)) / 2) / (pos * neg) : 0.5;
}
const brierOf = (p, y) => p.reduce((s, v, i) => s + (v - y[i]) ** 2, 0) / y.length;
// test 1: 5-fold (seeded folds); test 2: walk-forward, fit on peers listed earlier, score the next 10%
function cvOdds(data, terms) {
  const R = rng(SEED + 1), fold = data.map(() => Math.floor(R() * 5)), p = [], y = [], bp = [];
  for (let k = 0; k < 5; k++) {
    const tr = data.filter((_, i) => fold[i] !== k), m = fitOdds(tr, terms), base = tr.filter((f) => f.tok).length / tr.length;
    data.forEach((f, i) => { if (fold[i] === k) { p.push(oddsOf(m, f)); y.push(f.tok ? 1 : 0); bp.push(base); } });
  }
  return { p, y, bp, brier: brierOf(p, y), base: brierOf(bp, y) };
}
function wfOdds(data, terms) {
  const s = data.filter((f) => f.ageKnown).sort((a, b) => (a.listed < b.listed ? -1 : a.listed > b.listed ? 1 : a.slug < b.slug ? -1 : 1));
  const p = [], y = [], n = s.length;
  for (const cut of [0.5, 0.6, 0.7, 0.8, 0.9]) {
    const m = fitOdds(s.slice(0, Math.floor(n * cut)), terms);
    for (const f of s.slice(Math.floor(n * cut), Math.min(n, Math.floor(n * (cut + 0.1))))) { p.push(oddsOf(m, f)); y.push(f.tok ? 1 : 0); }
  }
  return brierOf(p, y);
}
function selectOdds(data) {
  let terms = [], cv = cvOdds(data, []).brier, wf = wfOdds(data, []);
  const table = [{ key: 'base', label: 'Base rate of peers', cv, wf, kept: true }];
  for (const t of OTERMS) {
    const cand = terms.concat([t.key]), C = cvOdds(data, cand), W = wfOdds(data, cand);
    const kept = C.brier < cv - 0.001 && W < wf - 0.001;
    table.push({ key: t.key, label: t.label, cv: C.brier, wf: W, auc: auc(C.p, C.y), kept });
    if (kept) { terms = cand; cv = C.brier; wf = W; }
  }
  return { terms, table };
}
function checkOdds(data, terms) {
  const c = cvOdds(data, terms), p = c.p, y = c.y;
  const order = p.map((v, i) => i).sort((a, b) => p[a] - p[b]), bins = [];
  for (let b = 0; b < 5; b++) { const ids = order.slice(Math.floor((b * order.length) / 5), Math.floor(((b + 1) * order.length) / 5)); bins.push({ pred: ids.reduce((s, i) => s + p[i], 0) / ids.length, act: ids.reduce((s, i) => s + y[i], 0) / ids.length, n: ids.length }); }
  return { n: y.length, brier: c.brier, base: c.base, auc: auc(p, y), wf: wfOdds(data, terms), bins };
}

// ---- costed farm plan: expected drop minus gas minus capital carry ----
function family(c) {
  if (/Curator|Allocator|Yield|Basis|RWA|Wrapper|CeDeFi|Leveraged|Liquidity Manager|Index|Farm|Vault|Insurance|Governance/.test(c)) return 'vault';
  if (/Lend|CDP|Collateral|Stable|Algo|Reserve/.test(c)) return 'lend';
  if (/Dex|Deriv|Option|Prediction|Synth|Launch|OTC|NFT|AI/.test(c)) return 'trade';
  if (/Stak|BTC/.test(c)) return 'stake';
  return 'chain';
}
const usd = (v) => (v >= 100 ? '$' + Math.round(v).toLocaleString('en-US') : '$' + v.toFixed(2));
function farmPlan(r, o) {
  o = Object.assign({}, DEFAULTS, o || {});
  const opts = (r.chains.length ? r.chains : ['Ethereum']).map((c) => [c, c in GAS ? GAS[c] : GAS_OTHER]).sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1));
  const chain = opts[0][0], gas = opts[0][1], fam = family(r.cat), weeks = Math.max(1, Math.round(o.days / 7));
  const wk = fam === 'trade' ? { tx: weeks, fee: weeks * 0.6, min: 5 } : fam === 'lend' ? { tx: Math.ceil(weeks / 4), fee: 0, min: 4 } : { tx: 0, fee: 0, min: 2 };
  const n = r.name, act = {
    vault: ['Deposit ' + usd(o.cap) + ' USDC into ' + n + '\u2019s largest stable vault on ' + chain + ' (approve + deposit, 2 tx).', 2, 10],
    lend: ['Supply ' + usd(o.cap * 0.7) + ' on ' + n + ' and borrow 30% of it back into the same market, a points loop at a safe 30% LTV (3 tx).', 3, 15],
    trade: ['Add ' + usd(o.cap) + ' as two-sided liquidity in ' + n + '\u2019s deepest pool on ' + chain + ', or keep it there as margin (2 tx).', 2, 12],
    stake: ['Stake ' + usd(o.cap) + ' through ' + n + '\u2019s own app and keep the receipt in the same wallet (2 tx).', 2, 10],
    chain: ['Bridge ' + usd(o.cap) + ' to ' + n + ' through its official bridge and use one native app there (3 tx).', 3, 20],
  }[fam];
  const weekly = { vault: 'Hold the ' + n + ' position; once a week open its points page and log the balance (' + weeks + ' checks, no tx).', lend: 'Once a month re-check the ' + n + ' health factor and top up if it falls under 1.6 (' + wk.tx + ' tx).', trade: 'One $200 trade a week on ' + n + ' so the wallet stays active (' + weeks + ' tx, ~0.3% fee each).', stake: 'Hold the ' + n + ' receipt; once a week confirm points accrue (' + weeks + ' checks, no tx).', chain: 'Once a week one small native action on ' + n + ' (' + weeks + ' checks).' }[fam];
  const yld = YIELD[fam], rate = Math.max(0, TBILL - yld) * (o.days / 365), txs = 1 + act[1] + wk.tx + 2, gasCost = txs * gas + wk.fee;
  const minutes = 10 + 5 + act[2] + weeks * wk.min + 5 + 10;
  // everything below is a function of the deposit c, so the break-even deposits are solved, not guessed
  const dropAt = (c) => r.implied * o.share * (r.tvl > 0 ? c / (r.tvl + c) : 0), netAt = (c) => dropAt(c) - gasCost - c * rate - 1;
  const drop = dropAt(o.cap), carry = o.cap * rate, cost = gasCost + carry + 1, net = drop - cost, nph = net / (minutes / 60);
  const verdict = net > 0 && nph >= HURDLE ? 'Farm' : net > 0 ? 'Thin' : 'Skip';
  const first = (ok) => { for (let c = 100; c <= 1e6; c *= 1.05) if (ok(netAt(c))) return Math.round(c); return null; };
  const be = { dep: first((v) => v > 0), farm: first((v) => v / (minutes / 60) >= HURDLE), share: drop > 0 ? (o.share * cost) / drop : null, vil: r.odds > 0 && drop > 0 ? (r.vil * cost) / drop : null };
  const exitTvl = r.tvl * (1 - Math.max(0.2, Math.min(0.5, 2 * Math.abs(r.chg || 0.1))));
  const steps = [
    ['Day 1', 'New wallet on ' + chain + ', the cheapest of ' + n + '\u2019s ' + r.chains.length + ' chain' + (r.chains.length === 1 ? '' : 's') + ' (~' + usd(gas) + '/tx); fund ' + usd(o.cap) + ' USDC by exchange withdrawal.', 1 + gas, 10, 1],
    ['Day 1', 'Reach ' + n + ' from its DefiLlama page (slug ' + r.slug + '), bookmark it, find its points or rewards page. The snapshot records no token; check its own site says the same.', 0, 5, 0],
    ['Day 1', act[0], act[1] * gas, act[2], act[1]],
    ['Weekly \u00d7' + weeks, weekly, wk.tx * gas + wk.fee, weeks * wk.min, wk.tx],
    ['Any week', 'Exit trigger: withdraw if ' + n + ' TVL falls under ' + usd(exitTvl) + ' (today ' + usd(r.tvl) + ', 7d ' + (r.chg == null ? 'n/a' : (r.chg * 100).toFixed(1) + '%') + '), or a token launches with no drop to depositors (1 tx).', gas, 5, 1],
    ['Week ' + weeks, 'Withdraw and claim only from the bookmark (1 tx). Expected drop ' + usd(drop) + ' vs ' + usd(cost) + ' all-in (gas ' + usd(gasCost) + ', carry ' + usd(carry) + ' = T-bill ' + (TBILL * 100).toFixed(1) + '% minus the ' + (yld * 100).toFixed(1) + '% it earns, $1 on-ramp): net ' + usd(net) + ', ' + verdict + '.', gas, 10, 1],
  ].map(([w, t, c, m, x]) => ({ w, t, cost: c, min: m, tx: x }));
  return { chain, gas, fam, txs, drop, gasCost, carry, yld, cost, net, minutes, nph, verdict, steps, be, exitTvl, o };
}
const stepText = (s) => s.w + ': ' + s.t + ' Cost ~' + usd(s.cost) + ', hands-on ~' + s.min + ' min, ' + s.tx + ' tx.';

// ---- the board ----
function build(snap, opt) {
  opt = opt || {};
  const boot = opt.boot == null ? BOOT : opt.boot, F = features(snap);
  const comps = F.filter((f) => f.lane === 'comp'), R = rng(SEED);
  const perm = comps.map((f, i) => i);
  for (let i = perm.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); const t = perm[i]; perm[i] = perm[j]; perm[j] = t; }
  comps.forEach((f, i) => { f.pl = comps[perm[i]].g; });
  const sel = selectTerms(comps), m = fitValue(comps, sel.terms);
  const U = F.filter((f) => f.lane !== 'out' && !/^(exchange|versioned|wrapped|product|liquid)/.test(f.why) && !NO_FARM.test(f.cat));
  const P = U.map((f, i) => i);
  for (let i = P.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); const t = P[i]; P[i] = P[j]; P[j] = t; }
  U.forEach((f, i) => { f.op = U[P[i]].g; });
  const os = boot ? selectOdds(U) : { terms: opt.oddsTerms || [], table: [] }, om = fitOdds(U, os.terms), rows = F.filter((f) => f.lane === 'rank');
  for (const r of rows) { r.lv = predict(m, r); r.vil = Math.exp(r.lv); r.odds = oddsOf(om, r); r.raw = r.vil * r.odds; }
  if (boot) {
    const A = rows.map(() => []), B = rows.map(() => []), ranks = rows.map(() => []);
    for (let b = 0; b < boot; b++) {
      const s = comps.map(() => comps[Math.floor(R() * comps.length)]), mb = fitValue(s, sel.terms);
      const v = rows.map((r, i) => { const l = predict(mb, r); A[i].push(l); B[i].push(Math.exp(l + mb.res[Math.floor(R() * mb.res.length)]) * r.odds); return Math.exp(l) * r.odds; });
      const order = v.map((x, i) => i).sort((a, c) => v[c] - v[a]); order.forEach((i, k) => ranks[i].push(k + 1));
    }
    rows.forEach((r, i) => { r.band = [0.1, 0.25, 0.75, 0.9].map((p) => quant(B[i], p)); r.rr = [Math.round(quant(ranks[i], 0.1)), Math.round(quant(ranks[i], 0.9))]; });
  }
  rows.sort((a, b) => b.raw - a.raw || (a.slug < b.slug ? -1 : 1));
  rows.forEach((r, i) => { r.rank = i + 1; r.implied = Math.max(1, Math.round(r.raw)); r.plan = farmPlan(r); });
  const ev = { terms: sel.terms, table: sel.table, beta: m.beta, ce: m.ce, loo: sel.loo, wf: sel.wf, flat: sel.table[0], nComps: comps.length, oddsTerms: os.terms, oddsTable: os.table };
  if (boot) { ev.cov = walkForward(comps, sel.terms).cov; ev.odds = checkOdds(U, os.terms); ev.oddsBeta = om.beta; ev.nPeers = U.length; }
  const lanes = {}; for (const f of F) lanes[f.lane] = (lanes[f.lane] || 0) + 1;
  return { asOf: snap.as_of, floor: snap.floor_usd, rows, F, ev, lanes, m, om, watch: rows.filter((r) => r.watch).length, nWatch: snap.watchlist.length };
}
// the seal: FNV-1a over "slug:value|" for every row in rank order, plus the implied total
function seal(rows) {
  let h = 0x811c9dc5, total = 0;
  for (const r of rows) { total += r.implied; const s = r.slug + ':' + r.implied + '|'; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } }
  return { fp: h.toString(16).padStart(8, '0'), total, n: rows.length };
}
return { build, seal, farmPlan, stepText, features, fitValue, predict, oddsOf, family, usd, DEFAULTS, TERMS, OTERMS, GAS, TBILL, YIELD, HURDLE };
});
