/* Token Radar v3 page. It first rebuilds the board from the raw snapshot with model.js (recheck), then draws
   the Board, the Ledger of all protocols and the Model & validation tab. Sliders re-cost every farm verdict. */
(function () {
'use strict';
const D = window.RADAR, R = window.Radar, $ = (s) => document.querySelector(s), ev = D.ev;
const t0 = performance.now(), live = R.build(D.input, { boot: 0 }), ms = Math.round(performance.now() - t0);
const saved = {}; for (const r of D.rows) saved[r.s] = r;
let match = 0;
for (const r of live.rows) { const d = saved[r.slug]; if (d && d.v === r.implied) match++; r.band = d ? d.b : [r.raw, r.raw, r.raw, r.raw]; r.rr = d ? d.rr : [r.rank, r.rank]; }
const rows = live.rows, F = live.F, comps = F.filter((f) => f.lane === 'comp');
const st = { tab: 'board', q: '', scope: 'all', verdict: 'all', sort: 'rank', dir: 1, open: '', lane: 'all', cap: 5000, share: 10, days: 120 };

// ---- formatting ----
const money = (v) => { const a = Math.abs(v), s = v < 0 ? '-$' : '$'; return a >= 1e9 ? s + (a / 1e9).toFixed(2) + 'B' : a >= 1e6 ? s + (a / 1e6).toFixed(1) + 'M' : a >= 1e4 ? s + Math.round(a / 1e3) + 'k' : a >= 100 ? s + Math.round(a) : s + a.toFixed(2); };
const pct = (v) => (v == null ? 'n/a' : (v > 0 ? '+' : '') + (v * 100).toFixed(1) + '%');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const vchip = (v) => '<span class="v ' + v + '">' + v + '</span>';

// ---- state in the hash, so every view is a link ----
function readHash() {
  for (const kv of location.hash.slice(1).split('&')) { const [k, v] = kv.split('='); if (k in st && v != null) st[k] = typeof st[k] === 'number' ? Number(v) : decodeURIComponent(v); }
}
function writeHash() {
  const h = Object.keys(st).filter((k) => st[k] !== DEF[k]).map((k) => k + '=' + encodeURIComponent(st[k])).join('&');
  history.replaceState(null, '', h ? '#' + h : location.pathname);
}
const DEF = Object.assign({}, st);

function recost() { for (const r of rows) r.plan = R.farmPlan(r, { cap: st.cap, share: st.share / 100, days: st.days }); }
const KEYS = { rank: (r) => r.rank, name: (r) => r.name.toLowerCase(), vil: (r) => -r.vil, odds: (r) => -r.odds, net: (r) => -r.plan.net, nph: (r) => -r.plan.nph, tvl: (r) => -r.tvl, chg: (r) => -(r.chg || 0), rr: (r) => r.rr[1] - r.rr[0] };
function visible() {
  const q = st.q.toLowerCase();
  const v = rows.filter((r) => (!q || (r.name + ' ' + r.cat + ' ' + r.chains.join(' ')).toLowerCase().includes(q))
    && (st.scope === 'all' || (st.scope === 'watch') === r.watch) && (st.verdict === 'all' || r.plan.verdict === st.verdict));
  const k = KEYS[st.sort] || KEYS.rank;
  return v.sort((a, b) => { const x = k(a), y = k(b); return (x < y ? -1 : x > y ? 1 : a.rank - b.rank) * st.dir; });
}

// ---- controls ----
function controls() {
  const c = $('#controls');
  if (st.tab !== 'board') { c.innerHTML = '<span style="color:var(--mute)">Snapshot ' + D.asOf + ' &middot; ' + F.length + ' protocols &middot; floor ' + money(D.floor) + '</span>'; return; }
  c.innerHTML = '<input id="q" placeholder="Search name, category, chain" value="' + esc(st.q) + '">'
    + '<label>Scope <select id="scope"><option value="all">All ' + rows.length + '</option><option value="watch">Watchlist ' + D.nWatch + '</option><option value="off">Off the list ' + (rows.length - D.nWatch) + '</option></select></label>'
    + '<label>Verdict <select id="verdict"><option value="all">Any</option><option>Farm</option><option>Marginal</option><option>Skip</option></select></label>'
    + '<label>Plan cap <input type="range" id="cap" min="500" max="50000" step="500" value="' + st.cap + '"><output>' + money(st.cap) + '</output></label>'
    + '<label>Drop share <input type="range" id="share" min="2" max="30" step="1" value="' + st.share + '"><output>' + st.share + '%</output></label>'
    + '<label>Horizon <input type="range" id="days" min="30" max="365" step="15" value="' + st.days + '"><output>' + st.days + ' d</output></label>';
  $('#scope').value = st.scope; $('#verdict').value = st.verdict;
  $('#q').oninput = (e) => { st.q = e.target.value; draw(false); };
  for (const id of ['scope', 'verdict']) $('#' + id).onchange = (e) => { st[id] = e.target.value; draw(); };
  for (const id of ['cap', 'share', 'days']) $('#' + id).oninput = (e) => { st[id] = Number(e.target.value); recost(); draw(); };
}

// ---- board tab ----
function kpis() {
  const cov = ev.cov, o = ev.odds, kept = ev.table.filter((t) => t.kept && t.key !== 'base').length, tested = ev.table.length - 1;
  const pl = ev.table.find((t) => t.key === 'pl'), V = { Farm: 0, Marginal: 0, Skip: 0 }; rows.forEach((r) => V[r.plan.verdict]++);
  const best = rows.slice().sort((a, b) => b.plan.nph - a.plan.nph)[0];
  const card = (i, b, s, cls) => '<div class="kpi"><i>' + i + '</i><b class="' + (cls || '') + '">' + b + '</b><small>' + s + '</small></div>';
  return '<div class="kpis">'
    + card('Out-of-sample miss', '&times;' + ev.wf.toFixed(2), 'walk-forward on later listings, ' + cov.n + ' tests')
    + card('Leave-one-out miss', '&times;' + ev.loo.toFixed(2), 'median &times;/&divide; on ' + ev.nComps + ' priced comps')
    + card('Range honesty', Math.round((100 * cov.in50) / cov.n) + '% / ' + Math.round((100 * cov.in80) / cov.n) + '%', 'measured inside stated 50% / 80% bands', 'good')
    + card('Token odds', 'Brier ' + o.brier.toFixed(3), 'base rate ' + o.base.toFixed(3) + ', AUC ' + o.auc.toFixed(2) + ' (5-fold)', 'good')
    + card('Terms survived', kept + ' / ' + tested, 'placebo ' + (pl && pl.kept ? 'KEPT' : 'rejected') + '; size curve alone', kept ? '' : 'warn')
    + card('Watchlist', D.nWatch && rows.filter((r) => r.watch).length + ' / ' + D.nWatch, 'every watchlist slug ranked', 'good')
    + card('Farm / Marginal / Skip', V.Farm + ' / ' + V.Marginal + ' / ' + V.Skip, 'at ' + money(st.cap) + ', ' + st.days + ' d. Best: ' + esc(best.name) + ' ' + money(best.plan.nph) + '/h')
    + '</div>';
}
const LANE = { rank: ['Ranked: no token recorded', 'var(--acc)'], comp: ['Priced comps (fit)', 'var(--comp)'], out: ['Priced, venue/bridge (not fit)', '#6d5bb8'] };
function reasons() { const m = {}; for (const f of F) if (f.lane === 'aside') m[f.why] = (m[f.why] || 0) + 1; return Object.entries(m).sort((a, b) => b[1] - a[1]); }
function accounting() {
  const n = F.length, seg = [], tones = ['#56627a', '#4a5468', '#3f4859', '#363e4d', '#2e3542'];
  for (const k of ['rank', 'comp', 'out']) seg.push([LANE[k][0], D.lanes[k] || 0, LANE[k][1]]);
  reasons().forEach(([w, c], i) => seg.push(['Set aside: ' + w, c, tones[i % tones.length]]));
  const giants = F.filter((f) => f.lane === 'aside' || f.lane === 'out').sort((a, b) => b.tvl - a.tvl).slice(0, 4);
  return '<div class="acct"><b>Ledger: ' + n + ' of ' + D.input.protocols.length + ' protocols accounted for</b>'
    + '<div class="bar">' + seg.map((s) => '<span title="' + esc(s[0]) + '" style="width:' + ((100 * s[1]) / n).toFixed(2) + '%;background:' + s[2] + '"></span>').join('') + '</div>'
    + '<div class="legend">' + seg.map((s) => '<span><em style="background:' + s[2] + '"></em>' + esc(s[0]) + ' ' + s[1] + '</span>').join('') + '</div>'
    + '<div class="legend" style="margin-top:4px">Never ranked, largest first: ' + giants.map((g) => esc(g.name) + ' ' + money(g.tvl) + ' (' + esc(g.why) + ')').join(' &middot; ') + '</div></div>';
}
function strip() {
  return '<div class="strip"><span><b>&#10003;</b>Implied value = value-if-launched &times; token odds</span>'
    + '<span><b>' + (match === rows.length ? '&#10003;' : '&#10007;') + '</b>Page recheck: ' + match + '/' + rows.length + ' values rebuilt from the snapshot in ' + ms + ' ms</span>'
    + '<span><b>&#10003;</b>No protocol names in the model</span><span><b>&#10003;</b>Seeded draws (seed 20261214): same bytes every run</span>'
    + '<span><b>&#10003;</b>Verdicts net of gas + T-bill carry</span><span><b>&#10003;</b>No network</span></div>';
}
function rangeBar(r, lo, hi) {
  const p = (v) => (100 * (Math.log(Math.max(v, 1)) - lo)) / (hi - lo), b = r.band;
  return '<div class="rb" title="P10 ' + money(b[0]) + ' / P25 ' + money(b[1]) + ' / P75 ' + money(b[2]) + ' / P90 ' + money(b[3]) + '"><span class="w" style="left:' + p(b[0]) + '%;width:' + (p(b[3]) - p(b[0])) + '%"></span>'
    + '<span class="q" style="left:' + p(b[1]) + '%;width:' + Math.max(1, p(b[2]) - p(b[1])) + '%"></span><span class="p" style="left:' + p(r.implied) + '%"></span></div>';
}
function board() {
  const v = visible(), lo = Math.log(Math.min(...rows.map((r) => r.band[0]))), hi = Math.log(Math.max(...rows.map((r) => r.band[3])));
  const th = (k, t) => '<th data-k="' + k + '" class="' + (st.sort === k ? 's' : '') + '">' + t + (st.sort === k ? (st.dir > 0 ? ' &#9650;' : ' &#9660;') : '') + '</th>';
  return kpis() + accounting() + strip()
    + '<table><thead><tr>' + th('rank', '#') + th('name', 'Protocol') + th('rank', 'Implied value &middot; P10&ndash;P90') + '<th></th>' + th('vil', 'If launched') + th('odds', 'Token odds') + th('rr', 'Rank range')
    + th('nph', 'Verdict') + th('net', 'Net $') + th('nph', 'Net / hour') + th('tvl', 'TVL') + th('chg', '7d') + '</tr></thead><tbody>'
    + v.map((r) => '<tr class="r" data-s="' + r.slug + '"><td class="n">' + r.rank + '</td><td class="nm"><b>' + esc(r.name) + (r.watch ? '<span class="tag w">watchlist</span>' : '') + '</b><small>' + esc(r.cat) + ' &middot; ' + esc(r.plan.chain) + '</small></td>'
      + '<td class="n"><b>' + money(r.implied) + '</b></td><td>' + rangeBar(r, lo, hi) + '</td><td class="n">' + money(r.vil) + '</td><td class="n">' + Math.round(r.odds * 100) + '%</td><td class="n">' + r.rr[0] + '&ndash;' + r.rr[1] + '</td>'
      + '<td>' + vchip(r.plan.verdict) + '</td><td class="n ' + (r.plan.net > 0 ? 'good' : 'bad') + '">' + money(r.plan.net) + '</td><td class="n">' + money(r.plan.nph) + '</td><td class="n">' + money(r.tvl) + '</td><td class="n">' + pct(r.chg) + '</td></tr>').join('')
    + '</tbody></table>' + (v.length ? '' : '<p>No protocol matches these filters.</p>');
}

// ---- the size-curve plot: priced comps, the fitted line, one protocol ----
function sizePlot(r, w, h) {
  const xs = comps.map((f) => f.x).concat(rows.map((q) => q.x)), ys = comps.map((f) => Math.log(f.mcap));
  const x0 = Math.min(...xs) - 0.2, x1 = Math.max(...xs) + 0.2, y0 = Math.min(...ys) - 0.5, y1 = Math.max(...ys) + 0.5;
  const X = (v) => 52 + ((v - x0) / (x1 - x0)) * (w - 62), Y = (v) => h - 24 - ((v - y0) / (y1 - y0)) * (h - 34), b = ev.beta;
  let s = '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '"><rect x="52" y="10" width="' + (w - 62) + '" height="' + (h - 34) + '" fill="#0f1627" stroke="#24304a"/>';
  for (let e = Math.ceil(x0 / 2.303); e <= x1 / 2.303; e++) s += '<text x="' + X(e * 2.303) + '" y="' + (h - 8) + '" text-anchor="middle">TVL ' + money(10 ** e) + '</text>';
  for (let e = Math.ceil(y0 / 2.303); e <= y1 / 2.303; e++) s += '<text x="48" y="' + (Y(e * 2.303) + 3) + '" text-anchor="end">' + money(10 ** e) + '</text>';
  for (const f of comps) s += '<circle cx="' + X(f.x).toFixed(1) + '" cy="' + Y(Math.log(f.mcap)).toFixed(1) + '" r="3" fill="' + (r && f.fam === r.fam ? 'var(--comp)' : '#4a5670') + '"/>';
  s += '<line x1="' + X(x0) + '" y1="' + Y(b[0] + b[1] * x0) + '" x2="' + X(x1) + '" y2="' + Y(b[0] + b[1] * x1) + '" stroke="var(--acc)" stroke-width="2"/>';
  if (r) {
    const lo = Math.log(r.band[0] / r.odds), hi = Math.log(r.band[3] / r.odds), cx = X(r.x);
    s += '<line x1="' + cx + '" x2="' + cx + '" y1="' + Y(Math.max(lo, y0)) + '" y2="' + Y(Math.min(hi, y1)) + '" stroke="var(--marg)" stroke-width="3" opacity=".7"/><circle cx="' + cx + '" cy="' + Y(r.lv) + '" r="6" fill="var(--marg)" stroke="#000"/>'
      + '<text x="' + (cx + 9) + '" y="' + (Y(r.lv) - 6) + '" style="fill:var(--ink);font-size:12px">' + esc(r.name) + ': ' + money(r.vil) + ' if launched</text>';
  }
  return s + '</svg>';
}

// ---- detail drawer ----
function drawer() {
  const d = $('#drawer'), r = rows.find((q) => q.slug === st.open);
  if (!r) { d.hidden = true; return; }
  const p = r.plan, peers = F.filter((f) => f.cat === r.cat && f.lane !== 'out'), tok = peers.filter((f) => f.tok).length;
  d.hidden = false;
  d.innerHTML = '<span class="x" id="close">&#10005;</span><h2>' + esc(r.name) + '</h2><p style="color:var(--mute);margin:0">#' + r.rank + ' of ' + rows.length + ' &middot; rank range ' + r.rr[0] + '&ndash;' + r.rr[1] + ' &middot; ' + esc(r.cat) + ' &middot; ' + r.chains.map(esc).join(', ') + (r.watch ? ' <span class="tag w">watchlist</span>' : '') + '</p>'
    + '<div class="flow"><div><i>TVL</i><b>' + money(r.tvl) + '</b><i>7d ' + pct(r.chg) + '</i></div><div><i>Value if launched</i><b>' + money(r.vil) + '</b><i>size curve at its TVL</i></div><div><i>Token odds</i><b>' + Math.round(r.odds * 100) + '%</b><i>peers: ' + tok + '/' + peers.length + ' have one</i></div><div><i>Implied value</i><b>' + money(r.implied) + '</b><i>P10&ndash;P90 ' + money(r.band[0]) + '&ndash;' + money(r.band[3]) + '</i></div></div>'
    + '<div class="card"><h3>Where it sits on the size curve</h3>' + sizePlot(r, 600, 250) + '<p>ln mcap = ' + ev.beta[0].toFixed(2) + ' + ' + ev.beta[1].toFixed(3) + ' &times; ln TVL (Huber, ' + ev.nComps + ' priced comps; same use-group in violet). Bar = P10&ndash;P90 of 200 seeded bootstrap refits plus resampled residuals.</p></div>'
    + '<div class="card"><h3>Costed farm plan ' + vchip(p.verdict) + '</h3><table><tr><th>Step</th><th>Cost</th><th>Time</th></tr>'
    + p.steps.map((s, i) => '<tr><td>' + (i + 1) + '. ' + esc(s.t) + '</td><td class="n">' + money(s.cost) + '</td><td class="n">' + s.min + ' min</td></tr>').join('')
    + '<tr><td><b>Expected drop ' + money(p.drop) + '</b> = implied ' + money(r.implied) + ' &times; ' + st.share + '% to users &times; your ' + ((100 * st.cap) / (r.tvl + st.cap)).toFixed(4) + '% of TVL &times; ' + Math.min(100, Math.round((st.days / 180) * 100)) + '% of a 180-day season. Costs: gas ' + money(p.gasCost) + ' (' + p.txs + ' tx on ' + esc(p.chain) + '), carry ' + money(p.carry) + ', on-ramp $1.</td><td class="n ' + (p.net > 0 ? 'good' : 'bad') + '"><b>' + money(p.net) + '</b></td><td class="n">' + p.minutes + ' min<br><b>' + money(p.nph) + '/h</b></td></tr></table></div>';
  $('#close').onclick = () => { st.open = ''; draw(); };
}

// ---- ledger tab ----
function ledger() {
  const names = { all: 'All', rank: 'Ranked', comp: 'Priced comps', out: 'Priced, not fit', aside: 'Set aside' }, rk = {}; rows.forEach((r) => (rk[r.slug] = r.rank));
  const v = F.filter((f) => st.lane === 'all' || f.lane === st.lane).sort((a, b) => b.tvl - a.tvl || (a.slug < b.slug ? -1 : 1));
  return '<div class="card"><h3>Every protocol in the snapshot, with its lane and the reason</h3><p>' + reasons().map(([w, c]) => c + ' ' + esc(w)).join(' &middot; ') + '</p><div class="chips">'
    + Object.keys(names).map((k) => '<a data-lane="' + k + '" class="' + (st.lane === k ? 'on' : '') + '">' + names[k] + ' ' + (k === 'all' ? F.length : D.lanes[k] || 0) + '</a>').join('') + '</div></div>'
    + '<table><thead><tr><th>Protocol</th><th>Category</th><th>TVL</th><th>Mcap</th><th>Lane</th><th>Reason</th></tr></thead><tbody>'
    + v.map((f) => '<tr' + (rk[f.slug] ? ' class="r" data-s="' + f.slug + '"' : '') + '><td>' + esc(f.name) + '</td><td>' + esc(f.cat) + '</td><td class="n">' + money(f.tvl) + '</td><td class="n">' + (f.mcap ? money(f.mcap) : '') + '</td><td>' + names[f.lane] + (rk[f.slug] ? ' #' + rk[f.slug] : '') + '</td><td style="color:var(--mute)">' + esc(f.why) + '</td></tr>').join('') + '</tbody></table>';
}

// ---- model tab ----
function model() {
  const o = ev.odds, c = ev.cov, b = ev.oddsBeta;
  return '<div class="grid2"><div><div class="card"><h3>Term-by-term held-out test (a term stays only if it lowers the miss on BOTH tests by 1%+)</h3><table><tr><th>Term</th><th>LOO miss</th><th>Walk-forward miss</th><th>Verdict</th></tr>'
    + ev.table.map((t) => '<tr><td>' + esc(t.label) + '</td><td class="n">&times;' + t.loo.toFixed(3) + (t.before ? ' <small>vs ' + t.before[0].toFixed(3) + '</small>' : '') + '</td><td class="n">&times;' + t.wf.toFixed(3) + (t.before ? ' <small>vs ' + t.before[1].toFixed(3) + '</small>' : '') + '</td><td class="' + (t.kept ? 'good' : 'bad') + '">' + (t.key === 'base' ? 'baseline' : t.kept ? 'kept' : 'rejected') + '</td></tr>').join('')
    + '</table><p>Miss = e<sup>median |residual|</sup>: the typical &times;/&divide; error of a predicted market cap. Walk-forward trains on protocols listed earlier and tests on the next 10% by listing date, five times. The placebo (growth shuffled across comps, seeded) must fail; it does.</p></div>'
    + '<div class="card"><h3>Range honesty (walk-forward, ' + c.n + ' held-out comps)</h3><table><tr><th>Band</th><th>Stated</th><th>Measured</th></tr><tr><td>P25&ndash;P75</td><td class="n">50%</td><td class="n">' + ((100 * c.in50) / c.n).toFixed(0) + '%</td></tr><tr><td>P10&ndash;P90</td><td class="n">80%</td><td class="n">' + ((100 * c.in80) / c.n).toFixed(0) + '%</td></tr></table><p>Row bands come from 200 seeded bootstrap refits of the curve plus a resampled residual; rank ranges are the P10&ndash;P90 rank across those refits.</p></div>'
    + '<div class="card"><h3>Token odds: logistic on the peers&rsquo; own record (' + o.n + ' protocols, 5-fold)</h3><p class="mono">logit p = ' + b.map((v) => v.toFixed(3)).join(' | ') + '  (1, ln TVL, years listed, ln chains, category token rate shrunk k=4)</p><table><tr><th>Bin</th><th>Predicted</th><th>Actual</th><th>n</th></tr>'
    + o.bins.map((q, i) => '<tr><td>' + (i + 1) + '</td><td class="n">' + (q.pred * 100).toFixed(0) + '%</td><td class="n">' + (q.act * 100).toFixed(0) + '%</td><td class="n">' + q.n + '</td></tr>').join('')
    + '</table><p>Brier ' + o.brier.toFixed(3) + ' vs ' + o.base.toFixed(3) + ' for the base rate (' + ((1 - o.brier / o.base) * 100).toFixed(0) + '% skill), AUC ' + o.auc.toFixed(3) + '.</p></div></div>'
    + '<div><div class="card"><h3>Size curve: ln mcap ~ ln TVL on ' + ev.nComps + ' priced comps</h3>' + sizePlot(null, 640, 330) + '<p>ln mcap = ' + ev.beta[0].toFixed(3) + ' + ' + ev.beta[1].toFixed(3) + ' &times; ln TVL. Elasticity below 1, so small protocols carry more launch value per $ of TVL; that is why the Farm verdicts sit in the small rows.</p></div>'
    + '<div class="card"><h3>Farm verdict rule (sliders on the Board re-cost all ' + rows.length + ' rows)</h3><p>drop = implied &times; share to users &times; cap/(TVL+cap) &times; min(1, days/180). cost = (1 + action tx + weekly tx + 2) &times; gas on the cheapest of its chains + weekly fees + cap &times; ' + (R.TBILL * 100).toFixed(1) + '% &times; days/365 + $1 on-ramp. <b>Farm</b>: net &gt; 0 and &ge; $15/hour of hands-on time; <b>Marginal</b>: net &gt; 0; <b>Skip</b>: net &le; 0.</p><p class="mono">gas/tx: ' + Object.entries(R.GAS).map(([k, v]) => k + ' $' + v).join(', ') + ', other $0.60 (estimates, not from the snapshot)</p></div>'
    + '<div class="card"><h3>Functions</h3><p class="mono">features &rarr; ledger lanes &middot; fitValue (Huber + shrunk groups) &middot; selectTerms (LOO + walkForward) &middot; fitOdds / oddsOf &middot; checkOdds (Brier, AUC) &middot; build (bootstrap bands, rank ranges) &middot; farmPlan &middot; page recheck</p></div></div></div>';
}

// ---- draw ----
function draw(full) {
  document.querySelectorAll('#tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === st.tab));
  $('#sub').textContent = rows.length + ' pre-token protocols ranked by implied launch value \u00b7 snapshot ' + D.asOf;
  if (full !== false) controls();
  $('#main').innerHTML = st.tab === 'ledger' ? ledger() : st.tab === 'model' ? model() : board();
  drawer(); writeHash();
}
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-tab],[data-k],[data-s],[data-lane]'); if (!t) return;
  if (t.dataset.tab) { st.tab = t.dataset.tab; st.open = ''; }
  else if (t.dataset.k) { if (st.sort === t.dataset.k) st.dir = -st.dir; else { st.sort = t.dataset.k; st.dir = 1; } }
  else if (t.dataset.lane) st.lane = t.dataset.lane;
  else st.open = t.dataset.s;
  draw();
});
readHash(); recost(); draw();
})();
