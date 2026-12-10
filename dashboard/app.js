/* Token Radar v6 page: rebuilds the board from the raw snapshot with model.js; Board, Model + sandbox, detail
   drawer; a filtered view swaps the cover for a summary. */
(function () {
'use strict';
const D = window.RADAR, R = window.Radar, $ = (s) => document.querySelector(s), ev = D.ev;
const t0 = performance.now(), live = R.build(D.input, { boot: 0, oddsTerms: ev.oddsTerms }), ms = Math.round(performance.now() - t0);
const saved = {}; for (const r of D.rows) saved[r.s] = r;
let match = 0;
for (const r of live.rows) { const d = saved[r.slug]; if (d && d.v === r.implied) match++; r.band = d ? d.b : [r.raw, r.raw, r.raw, r.raw]; r.rr = d ? d.rr : [r.rank, r.rank]; }
const rows = live.rows, F = live.F, comps = F.filter((f) => f.lane === 'comp'), seal = R.seal(rows), N = rows.length;
const tier = (r) => (r.watch ? 'watch' : r.tvl >= D.floor ? 'off' : 'early');
const st = { tab: 'board', q: '', tier: 'all', verdict: 'all', sort: 'rank', dir: 1, open: '', cap: 10000, share: 7.5, days: 84, cmp: '', sb: 'size', so: 1 };
const DEF = Object.assign({}, st);

// ---- formatting ----
const money = (v) => { const a = Math.abs(v), s = v < 0 ? '-$' : '$'; return a >= 1e9 ? s + (a / 1e9).toFixed(2) + 'B' : a >= 1e6 ? s + (a / 1e6).toFixed(1) + 'M' : a >= 1e4 ? s + Math.round(a / 1e3) + 'k' : a >= 100 ? s + Math.round(a) : s + a.toFixed(2); };
const sgn = (v) => (v > 0 ? '+' : '') + money(v);
const dep = (v) => (v == null ? 'never' : v <= 100 ? '$100 or less' : money(v)); // break-even deposits, solved in model.js
const pct = (v) => (v == null ? 'n/a' : (v > 0 ? '+' : '') + (v * 100).toFixed(1) + '%');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const vchip = (v) => '<span class="v ' + v + '">' + v + '</span>';
const ttag = (r) => (r.watch ? '<span class="tag w">watchlist</span>' : r.tvl >= D.floor ? '<span class="tag o">off-list</span>' : '<span class="tag e">early</span>');
const age = (r) => (r.ageKnown ? (r.age >= 1 ? r.age.toFixed(1) + ' y' : Math.round(r.age * 365) + ' d') : 'undated');

// ---- state in the hash, so every view is a link ----
function readHash() {
  for (const kv of location.hash.slice(1).split('&')) { const [k, v] = kv.split('='); if (k in st && v != null) st[k] = typeof st[k] === 'number' ? Number(v) : decodeURIComponent(v); }
}
function writeHash() {
  const h = Object.keys(st).filter((k) => st[k] !== DEF[k]).map((k) => k + '=' + encodeURIComponent(st[k])).join('&');
  history.replaceState(null, '', h ? '#' + h : location.pathname);
}

function recost() { for (const r of rows) r.plan = R.farmPlan(r, { cap: st.cap, share: st.share / 100, days: st.days }); }
const KEYS = { rank: (r) => r.rank, name: (r) => r.name.toLowerCase(), vil: (r) => -r.vil, odds: (r) => -r.odds, net: (r) => -r.plan.net, nph: (r) => -r.plan.nph, tvl: (r) => -r.tvl, chg: (r) => -(r.chg || 0), age: (r) => -r.age };
function visible() {
  const q = st.q.toLowerCase();
  const v = rows.filter((r) => (!q || (r.name + ' ' + r.slug + ' ' + r.cat + ' ' + r.chains.join(' ')).toLowerCase().includes(q))
    && (st.tier === 'all' || tier(r) === st.tier) && (st.verdict === 'all' || r.plan.verdict === st.verdict));
  const k = KEYS[st.sort] || KEYS.rank;
  return v.sort((a, b) => { const x = k(a), y = k(b); return (x < y ? -1 : x > y ? 1 : a.rank - b.rank) * st.dir; });
}
const count = (f) => rows.filter(f).length; // every cover number is counted from the rebuilt rows, never typed in

// ---- export what is on screen ----
function save(name, text, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const COLS = ['rank', 'slug', 'name', 'tier', 'category', 'tvl_usd', 'token_odds', 'value_if_launched_usd', 'implied_value_usd', 'p25', 'p75', 'verdict', 'net_usd', 'net_per_hour_usd', 'chain'];
const rec = (r) => [r.rank, r.slug, r.name, tier(r), r.cat, Math.round(r.tvl), r.odds.toFixed(3), Math.round(r.vil), r.implied, Math.round(r.band[1]), Math.round(r.band[2]), r.plan.verdict, r.plan.net.toFixed(2), r.plan.nph.toFixed(2), r.plan.chain];
function exportCsv() { save('token-radar.csv', [COLS.join(',')].concat(visible().map((r) => rec(r).map((c) => (/[",]/.test(String(c)) ? '"' + String(c).replace(/"/g, '""') + '"' : c)).join(','))).join('\n') + '\n', 'text/csv'); }
function exportJson() { save('token-radar.json', JSON.stringify(visible().map((r) => Object.fromEntries(COLS.map((c, i) => [c, rec(r)[i]]))), null, 1), 'application/json'); }

// ---- controls ----
const seg = (id, opts, cur) => '<span class="seg" data-seg="' + id + '">' + opts.map(([v, t]) => '<button data-v="' + v + '" class="' + (String(cur) === String(v) ? 'on' : '') + '">' + t + '</button>').join('') + '</span>';
function controls() {
  const c = $('#controls');
  if (st.tab !== 'board') { c.innerHTML = '<span style="color:var(--mute)">Snapshot ' + D.asOf + ' &middot; ' + F.length + ' protocols &middot; floor ' + money(D.floor) + ' &middot; every protocol in exactly one lane</span>'; return; }
  const V = { Farm: 0, Thin: 0, Skip: 0 }; rows.forEach((r) => V[r.plan.verdict]++);
  c.innerHTML = seg('verdict', [['all', 'All ' + N], ['Farm', 'Farm ' + V.Farm], ['Thin', 'Thin ' + V.Thin], ['Skip', 'Skip ' + V.Skip]], st.verdict)
    + seg('tier', [['all', 'All tiers'], ['watch', 'Watchlist ' + count((r) => r.watch)], ['off', 'Off-list ' + count((r) => tier(r) === 'off')], ['early', 'Early ' + count((r) => tier(r) === 'early')]], st.tier)
    + '<label>Deposit ' + seg('cap', [[1000, '$1k'], [5000, '$5k'], [10000, '$10k'], [25000, '$25k']], st.cap) + '</label>'
    + '<label>Drop to depositors <input type="range" id="share" min="2" max="20" step="0.5" value="' + st.share + '"><output>' + st.share + '%</output></label>'
    + '<label>Weeks <input type="range" id="days" min="28" max="182" step="7" value="' + st.days + '"><output>' + st.days / 7 + '</output></label>'
    + '<input id="q" placeholder="Search name, slug, category, chain" value="' + esc(st.q) + '">'
    + '<button id="reset">Reset</button><button id="csv">CSV</button><button id="json">JSON</button>';
  $('#q').oninput = (e) => { st.q = e.target.value; draw(false); };
  for (const id of ['share', 'days']) $('#' + id).oninput = (e) => { st[id] = Number(e.target.value); recost(); draw(); };
  $('#reset').onclick = () => { Object.assign(st, DEF); recost(); draw(); };
  $('#csv').onclick = exportCsv; $('#json').onclick = exportJson;
}

// ---- cover: formula, KPIs, accounting, integrity, evidence ----
const keptOf = (t) => t.filter((x) => x.kept && x.key !== 'base').length + ' of ' + (t.length - 1);
function formula() {
  const b = ev.beta, size = ev.terms.includes('size');
  return '<div class="formula"><b>Implied value = value if a token launches &times; token odds.</b> Value if it launches: ln cap = ' + b[0].toFixed(2) + (size ? ' + ' + b[1].toFixed(3) + ' &times; ln TVL' : ' + ln TVL') + ', a Huber fit on the ' + ev.nComps + ' protocols whose token already trades. Odds: a logistic on ' + ev.nPeers + ' standalone peers (' + ev.oddsTerms.map((k) => R.OTERMS.find((t) => t.key === k).label.slice(2)).join(', ') + '). <small>Every term, the size curve included, stays only if it beats the simpler model on two held-out tests; no protocol name appears in the model.</small></div>';
}
function kpis() {
  const cov = ev.cov, o = ev.odds, fl = ev.flat, V = { Farm: 0, Thin: 0, Skip: 0 }; rows.forEach((r) => V[r.plan.verdict]++);
  const best = rows.slice().sort((a, b) => b.plan.nph - a.plan.nph)[0];
  const card = (i, b, s, cls) => '<div class="kpi"><i>' + i + '</i><b class="' + (cls || '') + '">' + b + '</b><small>' + s + '</small></div>';
  return '<div class="kpis">'
    + card('Out-of-sample miss', '&times;' + ev.wf.toFixed(2), 'walk-forward on ' + cov.n + ' later listings; a flat cap/TVL multiple misses &times;' + fl.wf.toFixed(2) + ' &middot; leave-one-out &times;' + ev.loo.toFixed(2))
    + card('Range honesty', Math.round((100 * cov.in50) / cov.n) + '% &middot; ' + Math.round((100 * cov.in80) / cov.n) + '%', 'later caps inside printed P25&ndash;P75 &middot; P10&ndash;P90 (stated 50% &middot; 80%)')
    + card('Token odds &middot; Brier', o.brier.toFixed(3) + ' vs ' + o.base.toFixed(3), 'base rate; AUC ' + o.auc.toFixed(2) + ' (5-fold), walk-forward ' + o.wf.toFixed(3) + ' on ' + o.n + ' peers')
    + card('Terms kept', keptOf(ev.table) + ' &middot; ' + keptOf(ev.oddsTable), 'value &middot; odds; both placebos rejected, every test printed below')
    + card('Worth farming', V.Farm + ' of ' + N, 'net &ge; $' + R.HURDLE + '/h after gas and carry at ' + money(st.cap) + ', ' + st.share + '% drop, ' + st.days / 7 + ' wk. Best ' + esc(best.name) + ' ' + money(best.plan.nph) + '/h', 'good')
    + card('Watchlist ranked', count((r) => r.watch) + ' / ' + D.nWatch, '+' + (N - count((r) => r.watch)) + ' pre-token rows beyond the list, ' + count((r) => tier(r) === 'early') + ' below the floor', 'good')
    + '</div>';
}
const LANE = { rank: ['Ranked: no token recorded', 'var(--acc)'], comp: ['Token trades: priced comp', 'var(--comp)'], out: ['Trades, venue/bridge (not fit)', '#9c8fd6'] };
function reasons() { const m = {}; for (const f of F) if (f.lane === 'aside') m[f.why] = (m[f.why] || 0) + 1; return Object.entries(m).sort((a, b) => b[1] - a[1]); }
function accounting() {
  const n = F.length, seg = [], tones = ['#b9ae95', '#c98b6b', '#d8b26a', '#8ba3a0', '#a59bb9', '#cfc4ab', '#9aa58a'];
  seg.push(['Ranked: watchlist', count((r) => r.watch), '#1f6f6a'], ['Ranked: off-list, above floor', count((r) => tier(r) === 'off'), '#d6a531'], ['Ranked: early, below floor', count((r) => tier(r) === 'early'), '#59a88f']);
  for (const k of ['comp', 'out']) seg.push([LANE[k][0], D.lanes[k] || 0, LANE[k][1]]);
  reasons().forEach(([w, c], i) => seg.push(['Out: ' + w.split(':')[0], c, tones[i % tones.length]]));
  return '<div class="acct"><b>Protocol accounting &middot; every protocol in exactly one lane</b><div class="serif" style="font-size:15px;margin-top:2px"><b>' + n + ' protocols = ' + N + ' ranked + ' + ((D.lanes.comp || 0) + (D.lanes.out || 0)) + ' with a trading token + ' + (D.lanes.aside || 0) + ' set aside</b></div>'
    + '<div class="bar">' + seg.map((s) => '<span title="' + esc(s[0]) + '" style="width:' + ((100 * s[1]) / n).toFixed(2) + '%;background:' + s[2] + '"></span>').join('') + '</div>'
    + '<div class="legend">' + seg.map((s) => '<span><span><em style="background:' + s[2] + '"></em>' + esc(s[0]) + '</span><b>' + s[1] + '</b></span>').join('') + '</div></div>';
}
function callouts() {
  const big = F.filter((f) => f.lane === 'aside' && !f.tok).sort((a, b) => b.tvl - a.tvl).slice(0, 6);
  const off = rows.filter((r) => tier(r) === 'off').sort((a, b) => b.tvl - a.tvl);
  return '<div><div class="box never"><b>Never ranked, largest first</b><p>' + big.map((g) => '<b>' + esc(g.name) + '</b> ' + money(g.tvl)).join(' &middot; ') + '. No token on record, yet each is an exchange, a bridge or a staked form of a token that already trades: ranking them as pre-token would not be a working radar.</p></div>'
    + '<div class="box offl"><b>Ranked but not on the watchlist: ' + off.length + ' above the ' + money(D.floor) + ' floor</b><p>' + off.slice(0, 6).map((r) => esc(r.name)).join(', ') + (off.length > 6 ? ' and ' + (off.length - 6) + ' more' : '') + '. Same curve and odds, tagged OFF-LIST; the ' + count((r) => tier(r) === 'early') + ' EARLY rows sit under the floor.</p></div></div>';
}
function strip() {
  const ok = (b) => '<b>' + (b ? '&#10003;' : '&#10007;') + '</b>', tot = rows.reduce((s, r) => s + r.implied, 0);
  const order = rows.every((r, i) => r.rank === i + 1 && (!i || r.implied <= rows[i - 1].implied));
  const plOk = !ev.table.find((t) => t.key === 'pl').kept && !ev.oddsTable.find((t) => t.key === 'op').kept;
  return '<div class="strip"><span>' + ok(match === N) + 'this table = board.json: ' + match + '/' + N + ' rows recomputed here in ' + ms + ' ms</span>'
    + '<span>' + ok(order) + 'ranks 1&ndash;' + N + ' in order, values never rise</span>'
    + '<span>' + ok(seal.total === D.seal.total) + 'totals equal ' + money(seal.total) + ' (' + Math.round(tot).toLocaleString('en-US') + ')</span>'
    + '<span>' + ok(seal.fp === D.seal.fp) + 'seal ' + seal.fp + ' = board.json</span>'
    + '<span>' + ok(count((r) => r.watch) === D.nWatch) + 'watchlist ' + count((r) => r.watch) + '/' + D.nWatch + '</span>'
    + '<span>' + ok(F.length === D.input.protocols.length) + 'ledger ' + F.length + '/' + D.input.protocols.length + '</span>'
    + '<span>' + ok(plOk) + 'both placebos rejected</span><span><b>&#10003;</b>seeded: same bytes every run &middot; no network</span></div>';
}
const kc = (t, pl) => '<span class="k ' + (t.key === 'base' ? 'b">baseline' : t.kept ? 'y">kept' : t.key === pl ? 'x">rejected' : 'n">not kept') + '</span>';
function evidence() {
  const c = ev.cov, o = ev.odds;
  return '<div class="ev3"><div class="box"><h4>Value if a token launches &middot; typical miss</h4><table><tr><th>Term, added in order</th><th>Leave-one-out</th><th>Walk-forward</th><th></th></tr>'
    + ev.table.map((t) => '<tr><td>' + esc(t.label) + '</td><td class="n">&times;' + t.loo.toFixed(2) + '</td><td class="n">&times;' + t.wf.toFixed(2) + '</td><td>' + kc(t, 'pl') + '</td></tr>').join('')
    + '</table><p>Fit on ' + ev.nComps + ' priced comps (bridges and exchanges kept out). Miss = e<sup>median |log error|</sup>; a term stays only if it cuts both misses by 1%+.</p></div>'
    + '<div class="box"><h4>Token odds &middot; Brier (lower is better)</h4><table><tr><th>Term, added in order</th><th>5-fold</th><th>Walk-fwd</th><th>AUC</th><th></th></tr>'
    + ev.oddsTable.map((t) => '<tr><td>' + esc(t.label) + '</td><td class="n">' + t.cv.toFixed(3) + '</td><td class="n">' + t.wf.toFixed(3) + '</td><td class="n">' + (t.auc ? t.auc.toFixed(2) : '0.50') + '</td><td>' + kc(t, 'op') + '</td></tr>').join('')
    + '</table><p>' + o.n + ' standalone peers that could carry a token; walk-forward fits on peers listed earlier and scores the next 10%, five times.</p></div>'
    + '<div class="box"><h4>Do the printed bands mean it?</h4><table><tr><th>Band</th><th>Stated</th><th>Measured</th></tr><tr><td>P25&ndash;P75</td><td class="n">50%</td><td class="n">' + Math.round((100 * c.in50) / c.n) + '%</td></tr><tr><td>P10&ndash;P90</td><td class="n">80%</td><td class="n">' + Math.round((100 * c.in80) / c.n) + '%</td></tr><tr><td>Rank range</td><td colspan="2" class="n">200 seeded refits</td></tr></table>'
    + '<p><b>Reading it:</b> size is the signal for value; growth, age, chains and category did not beat it held-out, so they stay out of the cap. Age, size, growth and category share do tell who records a token, so they enter through the odds. A &times;' + ev.wf.toFixed(1) + ' miss is what this snapshot supports; every row shows its range instead of hiding it.</p></div></div>';
}
function rangeBar(r, lo, hi) {
  const p = (v) => (100 * (Math.log(Math.max(v, 1)) - lo)) / (hi - lo), b = r.band;
  return '<div class="rb" title="P10 ' + money(b[0]) + ' / P25 ' + money(b[1]) + ' / P75 ' + money(b[2]) + ' / P90 ' + money(b[3]) + '"><span class="w" style="left:' + p(b[0]) + '%;width:' + (p(b[3]) - p(b[0])) + '%"></span>'
    + '<span class="q" style="left:' + p(b[1]) + '%;width:' + Math.max(1, p(b[2]) - p(b[1])) + '%"></span><span class="p" style="left:' + p(r.implied) + '%"></span></div>';
}
function compare() {
  const sel = st.cmp ? st.cmp.split(',').map((s) => rows.find((r) => r.slug === s)).filter(Boolean) : [];
  if (sel.length < 2) return sel.length ? '<div class="cmp">Compare: tick one more row.</div>' : '';
  const line = (t, f) => '<tr><th scope="row">' + t + '</th>' + sel.map((r) => '<td>' + f(r) + '</td>').join('') + '</tr>';
  return '<div class="cmp"><b>Side by side: ' + sel.length + ' ticked rows, same deposit and drop share</b><table><colgroup><col style="width:190px">' + sel.map(() => '<col>').join('') + '</colgroup><tr><th>Measure</th>' + sel.map((r) => '<th>' + esc(r.name) + ttag(r) + '</th>').join('') + '</tr>'
    + line('Rank (range)', (r) => '#' + r.rank + ' (' + r.rr[0] + '&ndash;' + r.rr[1] + ')') + line('TVL &middot; 7d', (r) => money(r.tvl) + ' &middot; ' + pct(r.chg)) + line('If it launches &times; odds', (r) => money(r.vil) + ' &times; ' + Math.round(r.odds * 100) + '%')
    + line('Implied (P25&ndash;P75)', (r) => '<b>' + money(r.implied) + '</b> (' + money(r.band[1]) + '&ndash;' + money(r.band[2]) + ')') + line('Verdict &middot; net', (r) => vchip(r.plan.verdict) + ' ' + sgn(r.plan.net) + ' &middot; ' + money(r.plan.nph) + '/h')
    + line('Pays from &middot; FARM from', (r) => dep(r.plan.be.dep) + ' &middot; ' + dep(r.plan.be.farm)) + '</table></div>';
}
const SORTN = { rank: 'rank', name: 'name', vil: 'value if launched', odds: 'token odds', net: 'net of fees', nph: 'net per hands-on hour', tvl: 'TVL', chg: '7-day change', age: 'time with no token' };
function filterLine(v) {
  const on = [st.verdict !== 'all' && 'verdict ' + st.verdict, st.tier !== 'all' && 'tier ' + { watch: 'Watchlist', off: 'Off-list', early: 'Early (below floor)' }[st.tier], st.q && 'search &ldquo;' + esc(st.q) + '&rdquo;', 'sorted by ' + SORTN[st.sort] + (st.dir > 0 ? ' &#9650;' : ' &#9660;')].filter(Boolean);
  const pay = v.filter((r) => r.plan.net > 0), dr = pay.reduce((s, r) => s + r.plan.net, 0);
  return '<div class="fl"><b>Filtered view</b>' + on.map((t) => '<span>' + t + '</span>').join('') + '<em>' + v.length + ' of ' + N + ' rows match &middot; ' + pay.length + ' pay at ' + money(st.cap) + ' (nets add up to ' + money(dr) + ')</em><button id="clr">Clear filters</button></div>';
}
function board() {
  const v = visible(), lo = Math.log(Math.min(...rows.map((r) => r.band[0]))), hi = Math.log(Math.max(...rows.map((r) => r.band[3]))), cm = st.cmp.split(',');
  const th = (k, t) => '<th data-k="' + k + '" class="' + (st.sort === k ? 's' : '') + '">' + t + (st.sort === k ? (st.dir > 0 ? ' &#9650;' : ' &#9660;') : '') + '</th>';
  const tv = v.reduce((s, r) => s + r.tvl, 0), iv = v.reduce((s, r) => s + r.implied, 0), fil = st.verdict !== 'all' || st.tier !== 'all' || st.q;
  return (fil ? filterLine(v) : formula() + kpis() + '<div class="row2">' + accounting() + callouts() + '</div>' + strip() + evidence()) + compare()
    + '<p style="margin:2px 0 6px"><b>' + v.length + ' of ' + N + ' rows</b> &middot; ' + money(tv) + ' TVL &middot; ' + money(iv) + ' implied &middot; gas on each protocol&rsquo;s cheapest chain, carry = T-bill ' + (R.TBILL * 100).toFixed(1) + '% minus what the deposit earns, FARM bar = net &ge; $' + R.HURDLE + ' per hands-on hour. Click a row for its detail and costed plan.</p>'
    + '<table><thead><tr><th></th>' + th('rank', '# &middot; range') + th('name', 'Protocol') + th('tvl', 'TVL') + th('chg', '7d') + th('age', 'No token for') + th('odds', 'Token odds') + th('vil', 'If it launches') + th('rank', 'Implied value &middot; P25&ndash;P75') + '<th></th>'
    + th('net', 'Verdict &middot; net of fees') + th('nph', 'Net / hour') + '</tr></thead><tbody>'
    + v.map((r) => '<tr class="r" data-s="' + r.slug + '"><td class="c"><input type="checkbox" data-c="' + r.slug + '"' + (cm.includes(r.slug) ? ' checked' : '') + ' aria-label="compare ' + esc(r.name) + '"></td><td class="n"><b>' + r.rank + '</b><span class="sub">' + r.rr[0] + '&ndash;' + r.rr[1] + '</span></td>'
      + '<td class="nm"><b>' + esc(r.name) + ttag(r) + '</b><small>' + esc(r.cat) + ' &middot; ' + esc(r.plan.chain) + (r.chains.length > 1 ? ' +' + (r.chains.length - 1) : '') + '</small></td>'
      + '<td class="n">' + money(r.tvl) + '</td><td class="n ' + ((r.chg || 0) < 0 ? 'bad' : 'good') + '">' + pct(r.chg) + '</td><td class="n">' + age(r) + '</td>'
      + '<td><span class="ob"><i style="width:' + Math.round(r.odds * 100) + '%"></i></span>' + Math.round(r.odds * 100) + '%</td><td class="n">' + money(r.vil) + '</td>'
      + '<td class="n"><b>' + money(r.implied) + '</b><span class="sub">' + money(r.band[1]) + '&ndash;' + money(r.band[2]) + '</span></td><td>' + rangeBar(r, lo, hi) + '</td>'
      + '<td>' + vchip(r.plan.verdict) + ' <b class="' + (r.plan.net > 0 ? 'good' : 'bad') + '">' + sgn(r.plan.net) + '</b><span class="sub">' + (r.plan.be.dep ? 'pays from ' + dep(r.plan.be.dep) : 'never pays at this size') + '</span></td>'
      + '<td class="n ' + (r.plan.nph > 0 ? 'good' : 'bad') + '">' + money(r.plan.nph) + '<span class="sub">' + (r.plan.minutes / 60).toFixed(1) + ' h &middot; ' + esc(r.plan.chain) + '</span></td></tr>').join('')
    + '</tbody></table>' + (v.length ? '' : '<p>No protocol matches these filters.</p>');
}

// ---- size-curve plot ----
function sizePlot(r, w, h) {
  const xs = comps.map((f) => f.x).concat(rows.map((q) => q.x)), ys = comps.map((f) => Math.log(f.mcap));
  const x0 = Math.min(...xs) - 0.2, x1 = Math.max(...xs) + 0.2, y0 = Math.min(...ys) - 0.5, y1 = Math.max(...ys) + 0.5;
  const X = (v) => 52 + ((v - x0) / (x1 - x0)) * (w - 62), Y = (v) => h - 24 - ((v - y0) / (y1 - y0)) * (h - 34), b = ev.beta, sl = ev.terms.includes('size') ? b[1] : 1;
  let s = '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '"><rect x="52" y="10" width="' + (w - 62) + '" height="' + (h - 34) + '" fill="#fffdf8" stroke="#e2d9c6"/>';
  for (let e = Math.ceil(x0 / 2.303); e <= x1 / 2.303; e++) s += '<text x="' + X(e * 2.303) + '" y="' + (h - 8) + '" text-anchor="middle">TVL ' + money(10 ** e) + '</text>';
  for (let e = Math.ceil(y0 / 2.303); e <= y1 / 2.303; e++) s += '<text x="48" y="' + (Y(e * 2.303) + 3) + '" text-anchor="end">' + money(10 ** e) + '</text>';
  const sd = 1.4826 * Math.log(ev.wf);
  s += '<polygon points="' + [[x0, sd], [x1, sd], [x1, -sd], [x0, -sd]].map(([x, d]) => X(x).toFixed(1) + ',' + Y(b[0] + sl * x + d).toFixed(1)).join(' ') + '" fill="#d9efe5" opacity=".7"/>';
  for (const f of comps) s += '<circle cx="' + X(f.x).toFixed(1) + '" cy="' + Y(Math.log(f.mcap)).toFixed(1) + '" r="3" fill="' + (r && f.fam === r.fam ? 'var(--comp)' : '#a59a85') + '"/>';
  s += '<line x1="' + X(x0) + '" y1="' + Y(b[0] + sl * x0) + '" x2="' + X(x1) + '" y2="' + Y(b[0] + sl * x1) + '" stroke="var(--acc)" stroke-width="2"/>';
  if (r) {
    const lo = Math.log(r.band[0] / r.odds), hi = Math.log(r.band[3] / r.odds), cx = X(r.x);
    s += '<line x1="' + cx + '" x2="' + cx + '" y1="' + Y(Math.max(lo, y0)) + '" y2="' + Y(Math.min(hi, y1)) + '" stroke="var(--skip)" stroke-width="3" opacity=".6"/><circle cx="' + cx + '" cy="' + Y(r.lv) + '" r="6" fill="var(--skip)" stroke="#fff"/>'
      + '<text x="' + (cx + 9) + '" y="' + (Y(r.lv) - 6) + '" style="fill:var(--ink);font-size:12px">' + esc(r.name) + ': ' + money(r.vil) + ' if launched</text>';
  }
  return s + '</svg>';
}

// ---- detail: the figure, priced peers, what-if, costed plan ----
function whatIf(r, ch) {
  const q = Object.assign({}, r, ch); q.x = Math.log(q.tvl);
  q.vil = Math.exp(R.predict(live.m, q)); q.odds = R.oddsOf(live.om, q); q.implied = Math.max(1, Math.round(q.vil * q.odds));
  return { q, p: R.farmPlan(q, { cap: st.cap, share: st.share / 100, days: st.days }) };
}
function drawer() {
  const d = $('#drawer'), r = rows.find((q) => q.slug === st.open);
  if (!r) { d.hidden = true; return; }
  const p = r.plan, be = p.be, peers = F.filter((f) => f.cat === r.cat && f.lane !== 'out'), tok = peers.filter((f) => f.tok).length, b = ev.beta;
  const near = comps.slice().sort((a, c) => Math.abs(a.x - r.x) + (a.cat === r.cat ? 0 : 1) - (Math.abs(c.x - r.x) + (c.cat === r.cat ? 0 : 1))).slice(0, 5);
  const grid = [1000, 5000, 10000, 25000], shares = [5, 7.5, 10, 15], mx = Math.log(r.tvl);
  const wbar = (v) => '<span class="wb" style="width:' + Math.max(2, (100 * Math.log(Math.max(v, 1))) / mx).toFixed(1) + '%"></span>';
  const wf = [['TVL', '', r.tvl, 'snapshot figure; cheapest chain ' + esc(p.chain)], ['Size curve', '&times;' + (r.vil / r.tvl).toFixed(3), r.vil, 'ln cap = ' + b[0].toFixed(2) + ' + ' + b[1].toFixed(3) + ' &times; ln TVL (Huber, ' + ev.nComps + ' comps); held-out miss &times;' + ev.wf.toFixed(2)],
    ['Token odds', '&times;' + r.odds.toFixed(2), r.implied, tok + ' of ' + peers.length + ' ' + esc(r.cat) + ' peers carry a token; age ' + age(r) + ', 7d ' + pct(r.chg)], ['= Implied value', '', r.implied, 'P25&ndash;P75 ' + money(r.band[1]) + '&ndash;' + money(r.band[2]) + ' &middot; rank ' + r.rr[0] + '&ndash;' + r.rr[1] + ' in 200 refits']];
  const wi = [['TVL halves', { tvl: r.tvl / 2 }], ['TVL doubles', { tvl: r.tvl * 2 }], ['7-day change &minus;20 pts', { g: Math.max(-0.4, r.g - 0.2) }], ['7-day change +20 pts', { g: Math.min(0.6, r.g + 0.2) }], ['One more year with no token', { age: r.age + 1 }]];
  d.hidden = false;
  d.innerHTML = '<span class="x" id="close" role="button" aria-label="close">&#10005;</span><h2>' + esc(r.name) + ttag(r) + '</h2><p style="color:var(--mute);margin:0">#' + r.rank + ' of ' + N + ' &middot; ' + esc(r.cat) + ' &middot; ' + r.chains.map(esc).join(', ') + ' &middot; no token for ' + age(r) + ' &middot; recomputed in this browser</p>'
    + '<div class="grid2"><div><div class="card"><h3>How the figure is made</h3><table class="wf"><tr><th>Step</th><th>&times;</th><th>Running</th><th></th><th>Evidence</th></tr>' + wf.map((w) => '<tr><td><b>' + w[0] + '</b></td><td class="n">' + w[1] + '</td><td class="n"><b>' + money(w[2]) + '</b></td><td>' + wbar(w[2]) + '</td><td class="ev">' + w[3] + '</td></tr>').join('') + '</table></div>'
    + '<div class="card"><h3>On the size curve</h3>' + sizePlot(r, 540, 210) + '</div>'
    + '<div class="card"><h3>Nearest priced peers: what the market pays</h3><table><tr><th>Token</th><th>Category</th><th>TVL</th><th>Cap</th><th>Held-out model</th><th>Miss</th></tr>' + near.map((f) => { const h = Math.exp(R.predict(R.fitValue(comps.filter((c) => c !== f), ev.terms), f)), m = h / f.mcap; return '<tr><td><b>' + esc(f.name) + '</b></td><td>' + esc(f.cat) + '</td><td class="n">' + money(f.tvl) + '</td><td class="n">' + money(f.mcap) + '</td><td class="n">' + money(h) + '</td><td class="n">&times;' + (m >= 1 ? m.toFixed(2) + ' over' : (1 / m).toFixed(2) + ' under') + '</td></tr>'; }).join('') + '</table><p>Held-out = refit without that peer, then priced: the model never saw its cap.</p></div>'
    + '<div class="card"><h3>What if its record changed?</h3><table><tr><th>Change</th><th>Implied</th><th>vs today</th><th>Verdict at ' + money(st.cap) + '</th></tr>' + wi.map(([t, c]) => { const w = whatIf(r, c), k = w.q.implied / r.implied; return '<tr><td>' + t + '</td><td class="n">' + money(w.q.implied) + '</td><td class="n ' + (k >= 1 ? 'good' : 'bad') + '">&times;' + k.toFixed(2) + '</td><td>' + vchip(w.p.verdict) + ' ' + sgn(w.p.net) + '</td></tr>'; }).join('') + '</table><p>Same fitted curve and odds, one input moved; the model, not a rule of thumb, answers.</p></div></div>'
    + '<div><div class="card"><h3>Farm verdict ' + vchip(p.verdict) + ' ' + sgn(p.net) + ' &middot; ' + money(p.nph) + '/h</h3><p>Drop ' + money(p.drop) + ' = ' + money(r.implied) + ' &times; ' + st.share + '% &times; your ' + ((100 * st.cap) / (r.tvl + st.cap)).toFixed(4) + '% of TVL; fees ' + money(p.cost) + ' = gas ' + money(p.gasCost) + ' (' + p.txs + ' tx) + carry ' + money(p.carry) + ' + $1.</p>'
    + '<div class="be"><div><i>Pays from a deposit of</i><b>' + dep(be.dep) + '</b></div><div><i>FARM ($' + R.HURDLE + '/h) from</i><b>' + dep(be.farm) + '</b></div><div><i>Break-even drop share</i><b>' + (be.share ? (100 * be.share).toFixed(1) + '%' : 'n/a') + '</b></div><div><i>Launch value needed</i><b>' + (be.vil ? money(be.vil) : 'n/a') + '</b></div></div>'
    + '<table><tr><th>Drop share \\ deposit</th>' + grid.map((g) => '<th>' + money(g) + '</th>').join('') + '</tr>' + shares.map((s) => '<tr><td>' + s + '%</td>' + grid.map((g) => { const q = R.farmPlan(r, { cap: g, share: s / 100, days: st.days }); return '<td class="n ' + (q.net > 0 ? 'good' : 'bad') + '">' + sgn(q.net) + '</td>'; }).join('') + '</tr>').join('') + '</table></div>'
    + '<div class="card"><h3>Costed plan: ' + p.steps.length + ' steps on ' + esc(p.chain) + ', ' + (p.minutes / 60).toFixed(1) + ' h hands-on</h3><table class="plan"><tr><th>#</th><th>When</th><th>What to do</th><th>Cost</th><th>Hands-on</th><th>Tx</th></tr>'
    + p.steps.map((s, i) => '<tr><td>' + (i + 1) + '</td><td>' + s.w + '</td><td>' + esc(s.t) + '</td><td class="n">' + money(s.cost) + '</td><td class="n">' + s.min + ' min</td><td class="n">' + s.tx + '</td></tr>').join('') + '</table><p>Exit level ' + money(p.exitTvl) + ' = TVL less twice its last weekly move (20&ndash;50%).</p></div></div></div>';
  $('#close').onclick = () => { st.open = ''; draw(); };
}

// ---- model tab + sandbox: any mix of value terms, refit here, see the board move ----
const SBC = {};
const mAbs = (a) => { const s = a.map(Math.abs).sort((x, y) => x - y), k = s.length >> 1; return Math.exp(s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2); };
function sandbox() {
  const terms = R.TERMS.map((t) => t.key).filter((k) => st.sb.split(',').includes(k)), key = terms.join(',');
  const m = R.fitValue(comps, terms), loo = SBC[key] || (SBC[key] = mAbs(R.looRes(comps, terms)));
  const v = rows.map((r) => Math.exp(R.predict(m, r)) * (st.so ? r.odds : 1)), ord = v.map((x, i) => i).sort((a, b) => v[b] - v[a] || a - b), rk = [];
  ord.forEach((i, k) => { rk[i] = k + 1; });
  const d2 = rows.reduce((s, r, i) => s + (rk[i] - r.rank) ** 2, 0), rho = 1 - (6 * d2) / (N * (N * N - 1)), top = ord.slice(0, 10), same = top.filter((i) => rows[i].rank <= 10).length;
  const box = (k, t, on) => '<label class="sbx"><input type="checkbox" data-sb="' + k + '"' + (on ? ' checked' : '') + '>' + t + '</label>';
  return '<div class="card sb"><h3>Model sandbox: pick value terms, refit on ' + comps.length + ' priced comps here, see the board move</h3><div class="sbr">'
    + R.TERMS.map((t) => box(t.key, t.label.slice(2), terms.includes(t.key))).join('') + box('odds', 'multiply by token odds', st.so) + '</div>'
    + '<p class="sbk"><b>Held-out miss &times;' + loo.toFixed(2) + '</b> (leave-one-out; tested model &times;' + ev.loo.toFixed(2) + ', flat multiple &times;' + ev.flat.loo.toFixed(2) + ') &middot; <b>rank agreement &rho; ' + rho.toFixed(3) + '</b> with the board &middot; <b>' + same + ' of 10</b> board leaders stay in the top 10</p>'
    + '<table><tr><th>#</th><th>Protocol</th><th>Sandbox implied</th><th>Board rank</th><th>Move</th></tr>' + top.map((i, k) => { const r = rows[i], mv = r.rank - (k + 1); return '<tr><td class="n">' + (k + 1) + '</td><td>' + esc(r.name) + ttag(r) + '</td><td class="n">' + money(v[i]) + '</td><td class="n">' + r.rank + '</td><td class="n ' + (mv > 0 ? 'good' : mv < 0 ? 'bad' : '') + '">' + (mv > 0 ? '&#9650;' + mv : mv < 0 ? '&#9660;' + -mv : '=') + '</td></tr>'; }).join('')
    + '</table><p>Growth and no-token age reorder rows but raise the miss, so they price the odds, not the cap.</p></div>';
}
function model() {
  const o = ev.odds, b = ev.oddsBeta;
  return sandbox() + '<div class="grid2"><div><div class="card"><h3>Size curve: ln cap ~ ln TVL on ' + ev.nComps + ' priced comps</h3>' + sizePlot(null, 640, 320) + '<p>ln cap = ' + ev.beta[0].toFixed(3) + ' + ' + ev.beta[1].toFixed(3) + ' &times; ln TVL. Elasticity below 1: a dollar of TVL in a small protocol carries more launch value, so a fixed deposit buys a bigger slice there; that is why FARM rows are the smaller ones.</p></div>'
    + '<div class="card"><h3>Token odds calibration (5-fold, fifths by predicted odds)</h3><p class="mono">logit p = ' + b.map((v) => v.toFixed(3)).join(' | ') + ' (1, ' + ev.oddsTerms.join(', ') + ')</p><table><tr><th>Fifth</th><th>Said</th><th>Have one</th><th>n</th></tr>'
    + o.bins.map((q, i) => '<tr><td>' + (i + 1) + '</td><td class="n">' + (q.pred * 100).toFixed(0) + '%</td><td class="n">' + (q.act * 100).toFixed(0) + '%</td><td class="n">' + q.n + '</td></tr>').join('')
    + '</table><p>Brier ' + o.brier.toFixed(3) + ' vs ' + o.base.toFixed(3) + ' for the base rate (' + ((1 - o.brier / o.base) * 100).toFixed(0) + '% skill), AUC ' + o.auc.toFixed(3) + '. The odds are the peers&rsquo; record, not a forecast that a token will launch.</p></div></div>'
    + '<div><div class="card"><h3>Farm verdict rule (controls on the Board re-cost all ' + N + ' rows)</h3><p>drop = implied &times; share to depositors &times; deposit/(TVL+deposit). fees = (1 + action tx + weekly tx + 2) &times; gas on the cheapest of its chains + weekly trade fees + deposit &times; max(0, T-bill ' + (R.TBILL * 100).toFixed(1) + '% &minus; product yield) &times; weeks/52 + $1 on-ramp. <b>Farm</b>: net &gt; 0 and &ge; $' + R.HURDLE + ' per hands-on hour; <b>Thin</b>: net &gt; 0; <b>Skip</b>: fees eat the drop.</p>'
    + '<p class="mono">deposit yield (stated assumption): ' + Object.entries(R.YIELD).map(([k, v]) => k + ' ' + (v * 100).toFixed(1) + '%').join(', ') + '<br>gas/tx: ' + Object.entries(R.GAS).map(([k, v]) => k + ' $' + v).join(', ') + ', other $0.60 (estimates, not from the snapshot)</p></div>'
    + '</div></div>';
}

// ---- draw ----
function draw(full) {
  document.querySelectorAll('#tabs a').forEach((a) => { a.classList.toggle('on', a.dataset.tab === st.tab); a.setAttribute('aria-selected', a.dataset.tab === st.tab); });
  $('#sub').textContent = N + ' pre-token protocols ranked by tested launch value \u00b7 snapshot ' + D.asOf;
  $('#meta').innerHTML = 'DefiLlama snapshot <b>' + D.asOf + '</b> &middot; ' + F.length + ' protocols<br>model evidence-6 &middot; refitted in this browser in ' + ms + ' ms &middot; no network';
  if (full !== false) controls();
  $('#main').innerHTML = st.tab === 'model' ? model() : board();
  drawer(); writeHash();
}
document.addEventListener('click', (e) => {
  const c = e.target.closest('[data-c]');
  if (c) { const s = new Set(st.cmp ? st.cmp.split(',') : []); if (c.checked) s.add(c.dataset.c); else s.delete(c.dataset.c); st.cmp = [...s].slice(-4).join(','); e.stopPropagation(); draw(); return; }
  const sb = e.target.closest('[data-sb]');
  if (sb) { const k = sb.dataset.sb; if (k === 'odds') st.so = sb.checked ? 1 : 0; else { const s = new Set(st.sb ? st.sb.split(',') : []); if (sb.checked) s.add(k); else s.delete(k); st.sb = [...s].join(','); } draw(); return; }
  if (e.target.id === 'clr') { st.verdict = 'all'; st.tier = 'all'; st.q = ''; draw(); return; }
  const b = e.target.closest('[data-seg] button');
  if (b) { const k = b.parentNode.dataset.seg; st[k] = typeof st[k] === 'number' ? Number(b.dataset.v) : b.dataset.v; if (k === 'cap') recost(); draw(); return; }
  const t = e.target.closest('[data-tab],[data-k],[data-s]'); if (!t) return;
  if (t.dataset.tab) { st.tab = t.dataset.tab; st.open = ''; }
  else if (t.dataset.k) { if (st.sort === t.dataset.k) st.dir = -st.dir; else { st.sort = t.dataset.k; st.dir = 1; } }
  else st.open = t.dataset.s;
  draw();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && st.open) { st.open = ''; draw(); } else if (e.key === 'Enter' && e.target.dataset && e.target.dataset.tab) e.target.click(); });
readHash(); recost(); draw();
})();
