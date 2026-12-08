/* Token Radar v3 model "evidence-3". The same file runs in the build (main.ts) and in the page (recheck).
   It reads only the snapshot's own figures: no protocol names, no network, every random draw seeded. */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.Radar = make(); })(this, function () {
'use strict';
const SEED = 20261214, BOOT = 200, K_CAT = 4, MIN_GAIN = 0.01, TBILL = 0.043;
const GAS = { Solana: 0.25, Sui: 0.2, Aptos: 0.2, Polygon: 0.3, Sonic: 0.3, Hyperliquid: 0.3, 'Hyperliquid L1': 0.3, BSC: 0.35, Base: 0.4, Arbitrum: 0.45, Optimism: 0.5, Avalanche: 0.5, Ethereum: 3 };
const GAS_OTHER = 0.6;
const NO_FARM = /^(CEX|Bridge|Canonical Bridge|Cross Chain Bridge)$/;
const DEFAULTS = { cap: 5000, share: 0.1, days: 120 };
const TERMS = [
  { key: 'fam', label: 'Family effect (5 use-groups, shrunk k=4)' },
  { key: 'cat', label: 'Category effect (shrunk k=4)' },
  { key: 'g', label: '7-day TVL growth (clipped -40..+60%)' },
  { key: 'age', label: 'Years listed (no-token age for rows)' },
  { key: 'ch', label: 'Chain count (log)' },
  { key: 'pl', label: 'Placebo: growth shuffled across comps' },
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
    else if (/\bv\d+\b/.test(p.name.toLowerCase())) { f.lane = 'aside'; f.why = 'versioned deployment of a listed protocol'; }
    else if (/\b(wrapped|staked|bridged|staking|lst)\b/.test(p.name.toLowerCase())) { f.lane = 'aside'; f.why = 'wrapped/staked product of an existing token'; }
    else if (words.length > 1 && parents.has(words[0])) { f.lane = 'aside'; f.why = 'product line of a token-trading protocol'; }
    else { f.lane = 'rank'; f.why = f.tvl >= snap.floor_usd ? 'no token recorded, above floor' : 'no token recorded, below floor (early)'; }
    return f;
  });
}

// ---- value-if-launched: robust size curve + terms that must earn their place ----
const GROUP = { cat: 1, fam: 1 };
function design(f, terms) { const x = [1, f.x]; for (const t of terms) if (!GROUP[t]) x.push(f[t]); return x; }
const groupFx = (m, f) => m.terms.reduce((s, t) => s + (GROUP[t] ? m.ce[t][f[t]] || 0 : 0), 0);
// group effects (category, family) are shrunk residual means, fitted in turn after the line
function fitValue(data, terms) {
  const X = data.map((f) => design(f, terms)), y = data.map((f) => Math.log(f.mcap)), beta = huber(X, y);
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
const predict = (m, f) => dot(m.beta, design(f, m.terms)) + groupFx(m, f);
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
  const table = [{ key: 'base', label: 'Size curve only: ln mcap ~ ln TVL (Huber)', loo, wf, kept: true }];
  for (const t of TERMS) {
    const cand = terms.concat([t.key]), L = miss(looRes(comps, cand)), W = miss(walkForward(comps, cand).res);
    const kept = L < loo * (1 - MIN_GAIN) && W < wf * (1 - MIN_GAIN);
    table.push({ key: t.key, label: t.label, loo: L, wf: W, before: [loo, wf], kept });
    if (kept) { terms = cand; loo = L; wf = W; }
  }
  return { terms, table, loo, wf };
}

// ---- token odds: logistic on the peers' own record ----
function oddsDesign(f, rate) { return [1, f.x, f.age, f.ch, rate]; }
function catRates(data) {
  const base = data.filter((f) => f.tok).length / data.length, a = {}, n = {};
  for (const f of data) { n[f.cat] = (n[f.cat] || 0) + 1; a[f.cat] = (a[f.cat] || 0) + (f.tok ? 1 : 0); }
  return (c) => ((a[c] || 0) + K_CAT * base) / ((n[c] || 0) + K_CAT);
}
function fitOdds(data) {
  const rate = catRates(data), X = data.map((f) => oddsDesign(f, rate(f.cat))), y = data.map((f) => (f.tok ? 1 : 0));
  let beta = [0, 0, 0, 0, 0];
  for (let it = 0; it < 25; it++) {
    const w = [], z = [];
    X.forEach((x, i) => { const e = dot(beta, x), p = 1 / (1 + Math.exp(-e)), v = Math.max(p * (1 - p), 1e-6); w.push(v); z.push(e + (y[i] - p) / v); });
    beta = wls(X, z, w, 1);
  }
  return { beta, rate };
}
const oddsOf = (m, f) => Math.min(0.98, Math.max(0.02, 1 / (1 + Math.exp(-dot(m.beta, oddsDesign(f, m.rate(f.cat)))))));
function auc(p, y) {
  const idx = p.map((v, i) => i).sort((a, b) => p[a] - p[b]); let r = 0, pos = 0;
  idx.forEach((i, k) => { if (y[i]) { r += k + 1; pos++; } });
  const neg = y.length - pos; return pos && neg ? (r - (pos * (pos + 1)) / 2) / (pos * neg) : 0.5;
}
function checkOdds(data) {
  const R = rng(SEED + 1), fold = data.map(() => Math.floor(R() * 5)), p = [], y = [], bp = [];
  for (let k = 0; k < 5; k++) {
    const tr = data.filter((_, i) => fold[i] !== k), m = fitOdds(tr), base = tr.filter((f) => f.tok).length / tr.length;
    data.forEach((f, i) => { if (fold[i] === k) { p.push(oddsOf(m, f)); y.push(f.tok ? 1 : 0); bp.push(base); } });
  }
  const brier = (q) => q.reduce((s, v, i) => s + (v - y[i]) ** 2, 0) / y.length;
  const order = p.map((v, i) => i).sort((a, b) => p[a] - p[b]), bins = [];
  for (let b = 0; b < 5; b++) { const ids = order.slice(Math.floor((b * order.length) / 5), Math.floor(((b + 1) * order.length) / 5)); bins.push({ pred: ids.reduce((s, i) => s + p[i], 0) / ids.length, act: ids.reduce((s, i) => s + y[i], 0) / ids.length, n: ids.length }); }
  return { n: y.length, brier: brier(p), base: brier(bp), auc: auc(p, y), bins };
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
  const act = {
    vault: ['Deposit ' + usd(o.cap) + ' USDC into its largest stable vault (approve + deposit, 2 tx).', 2, 10],
    lend: ['Supply ' + usd(o.cap * 0.7) + ' and borrow 30% of it back into the same market, a points-earning loop at a safe 30% LTV (3 tx).', 3, 15],
    trade: ['Add ' + usd(o.cap) + ' as two-sided liquidity in its deepest pool, or keep it as margin (2 tx).', 2, 12],
    stake: ['Stake ' + usd(o.cap) + ' through its own app and keep the receipt token in the same wallet (2 tx).', 2, 10],
    chain: ['Bridge ' + usd(o.cap) + ' in through the official bridge and use one native app on it (3 tx).', 3, 20],
  }[fam];
  const weekly = { vault: 'Hold. Check the points page once a week (' + weeks + ' checks, no tx).', lend: 'Re-check health factor monthly and top up if it falls under 1.6 (' + wk.tx + ' tx).', trade: 'One $200 trade a week to stay active (' + weeks + ' tx, ~0.3% fee each).', stake: 'Hold. Confirm points accrue weekly (' + weeks + ' checks, no tx).', chain: 'Use the chain weekly with one small native action (' + weeks + ' checks).' }[fam];
  const share = r.tvl > 0 ? o.cap / (r.tvl + o.cap) : 0, span = Math.min(1, o.days / 180);
  const drop = r.implied * o.share * share * span, txs = 1 + act[1] + wk.tx + 2;
  const gasCost = txs * gas + wk.fee, carry = o.cap * TBILL * (o.days / 365), cost = gasCost + carry + 1;
  const net = drop - cost, minutes = 10 + 5 + act[2] + weeks * wk.min + 5 + 10, nph = net / (minutes / 60);
  const verdict = net > 0 && nph >= 15 ? 'Farm' : net > 0 ? 'Marginal' : 'Skip';
  const steps = [
    ['Fresh wallet on ' + chain + ' (cheapest of its ' + r.chains.length + ' chain' + (r.chains.length === 1 ? '' : 's') + ' at ~' + usd(gas) + '/tx); fund ' + usd(o.cap) + ' USDC by exchange withdrawal.', 1 + gas, 10],
    ['Open the official app, confirm a points or rewards page. The snapshot records no token for it; verify on its own site before depositing.', 0, 5],
    [act[0], act[1] * gas, act[2]],
    [weekly, wk.tx * gas + wk.fee, weeks * wk.min],
    ['Exit if TVL falls 30% below ' + usd(r.tvl) + ', if 7-day change is under -20% two weeks running, or a token launches with no drop to depositors (1 tx).', gas, 5],
    ['At launch claim only from the bookmarked official site (1 tx). Expected drop ' + usd(drop) + ' vs ' + usd(cost) + ' all-in cost incl. ' + usd(carry) + ' T-bill carry: net ' + usd(net) + ', ' + verdict + '.', gas, 10],
  ].map(([t, c, m]) => ({ t, cost: c, min: m }));
  return { chain, gas, fam, txs, drop, gasCost, carry, cost, net, minutes, nph, verdict, steps, o };
}
const stepText = (s) => s.t + ' Cost ~' + usd(s.cost) + ', time ~' + s.min + ' min.';

// ---- the board ----
function build(snap, opt) {
  opt = opt || {};
  const boot = opt.boot == null ? BOOT : opt.boot, F = features(snap);
  const comps = F.filter((f) => f.lane === 'comp'), R = rng(SEED);
  const perm = comps.map((f, i) => i);
  for (let i = perm.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); const t = perm[i]; perm[i] = perm[j]; perm[j] = t; }
  comps.forEach((f, i) => { f.pl = comps[perm[i]].g; });
  const sel = selectTerms(comps), m = fitValue(comps, sel.terms);
  const U = F.filter((f) => f.lane !== 'out' && !/^(exchange|versioned|wrapped|product)/.test(f.why) && !NO_FARM.test(f.cat));
  const om = fitOdds(U), rows = F.filter((f) => f.lane === 'rank');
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
  const ev = { terms: sel.terms, table: sel.table, beta: m.beta, ce: m.ce, loo: sel.loo, wf: sel.wf, nComps: comps.length };
  if (boot) { ev.cov = walkForward(comps, sel.terms).cov; ev.odds = checkOdds(U); ev.oddsBeta = om.beta; }
  const lanes = {}; for (const f of F) lanes[f.lane] = (lanes[f.lane] || 0) + 1;
  return { asOf: snap.as_of, floor: snap.floor_usd, rows, F, ev, lanes, watch: rows.filter((r) => r.watch).length, nWatch: snap.watchlist.length };
}
return { build, farmPlan, stepText, features, fitValue, predict, oddsOf, family, usd, DEFAULTS, TERMS, GAS, TBILL };
});
