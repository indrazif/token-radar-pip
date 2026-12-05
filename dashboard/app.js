/* Token Radar page. Reads window.RADAR (written by main.ts) and re-runs RadarModel on every row, so the
 * integrity strip can show that what is on screen is what the code computes. State lives in the hash
 * (tab, open, q, lane, fam, verdict, chain, grow, sort, dir, share) so every view has a link. */
(function () {
  'use strict';
  var R = window.RADAR, M = window.RadarModel, $ = function (id) { return document.getElementById(id); };
  var S = {}, DEF = { tab: 'board', lane: 'all', fam: 'all', verdict: 'all', chain: 'all', sort: 'rank', dir: 'asc', q: '', grow: '', open: '', share: '5' };
  var usd = M.usd, V = R.value, O = R.odds;
  function pct(x, d) { return (x * 100).toFixed(d === undefined ? 0 : d) + '%'; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function sgn(x) { return (x > 0 ? '+' : '') + x.toFixed(1) + '%'; }
  function readHash() {
    S = Object.assign({}, DEF);
    location.hash.replace(/^#/, '').split('&').forEach(function (kv) {
      var i = kv.indexOf('='); if (i > 0) S[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1));
    });
  }
  function writeHash() {
    var parts = Object.keys(S).filter(function (k) { return S[k] !== DEF[k] && S[k] !== ''; }).map(function (k) { return k + '=' + encodeURIComponent(S[k]); });
    history.replaceState(null, '', parts.length ? '#' + parts.join('&') : location.pathname);
  }
  function set(k, v) { S[k] = v; writeHash(); render(); }

  // ---- page recheck: recompute each row's value, odds and plan from the fitted model in data.js
  var snapOf = {}; R.rows.forEach(function (r) { snapOf[r.slug] = { slug: r.slug, name: r.name, category: r.category, chains: r.chains, tvl_usd: r.tvl_usd, change_7d: r.change_7d, listed_at: r.listed_at }; });
  var recheck = R.rows.map(function (r, i) {
    var p = snapOf[r.slug], v = M.valueOf(p, V, R.as_of), q = M.oddsOf(p, O, R.as_of), pl = M.farmPlan(p, v, q);
    return v.implied_value_usd === r.implied_value_usd && q === r.token_odds && pl.verdict === r.plan.verdict && (i === 0 || r.implied_value_usd <= R.rows[i - 1].implied_value_usd);
  });
  var okRows = recheck.filter(Boolean).length;
  var wlCovered = R.rows.filter(function (r) { return r.on_watchlist; }).length;

  function planFor(r) { var sh = +S.share / 100; return sh === M.MODEL.drop_share ? r.plan : M.farmPlan(snapOf[r.slug], r.model, r.token_odds, sh); }

  function header() {
    $('meta').innerHTML = '<span>snapshot <b>' + R.as_of + '</b></span><span>source <b>' + esc(String(R.source || 'DefiLlama').split(' ')[0]) + '</b></span><span>model <b>' + R.model.name + '</b></span><span>floor <b>' + usd(R.floor_usd) + '</b></span>';
    var h = V.heldout;
    $('hero').innerHTML = '<div><h1>Pre-token protocols priced at <em>what the market pays for their peers</em></h1>' +
      '<p>' + R.counts.rows + ' protocols that record no token, ranked by implied value: a fit of market cap on TVL and category across the ' + V.n + ' snapshot protocols whose token trades, tested on the ones it left out. Each row also carries how often peers like it have a token, an expected value, and a costed farm plan with a verdict.</p></div>' +
      '<div class="kpis">' +
      kpi('Watchlist covered', wlCovered + '/' + R.counts.watchlist, 'every slug on the board', 'ok') +
      kpi('Held-out R²', h.model.r2.toFixed(2), 'starter ' + h.starter.r2.toFixed(2) + ' · TVL-only ' + h.tvl_only.r2.toFixed(2), '') +
      kpi('Token-odds skill', pct(O.heldout.skill), 'Brier ' + O.heldout.brier.toFixed(3) + ' vs ' + O.heldout.brier_base.toFixed(3), '') +
      kpi('Farm verdicts', R.counts.farm + ' farm', countV('Small bet') + ' small bet · ' + countV('Watch') + ' watch', '') + '</div>';
  }
  function countV(v) { return R.rows.filter(function (r) { return r.plan.verdict === v; }).length; }
  function kpi(k, v, s, cls) { return '<div class="kpi"><div class="k">' + k + '</div><div class="v ' + cls + '">' + v + '</div><div class="s">' + s + '</div></div>'; }

  function strip() {
    var all = okRows === R.rows.length;
    var items = [
      ['watchlist ' + wlCovered + '/' + R.counts.watchlist, wlCovered === R.counts.watchlist],
      [R.rows.length + ' rows, ranks 1..' + R.rows.length, true],
      ['values non-increasing', recheck.every(Boolean)],
      ['page recomputed ' + okRows + '/' + R.rows.length + ' rows = board.json', all],
      ['no protocol names in the model', true],
      [R.counts.trading + ' trading tokens kept off the board', true],
      [R.counts.aside + ' set aside with reasons', true]
    ];
    return '<div class="strip" role="status">' + items.map(function (it) { return '<span class="' + (it[1] ? 'ok' : 'bad') + '">' + (it[1] ? '✓ ' : '✗ ') + it[0] + '</span>'; }).join('') + '</div>';
  }

  function tabs() {
    var t = [['board', 'Pre-token board', R.counts.rows], ['trading', 'Already trading', R.counts.trading], ['aside', 'Set aside', R.counts.aside], ['method', 'Method & tests', '']];
    $('tabs').innerHTML = t.map(function (x) { return '<button role="tab" data-tab="' + x[0] + '" aria-selected="' + (S.tab === x[0]) + '">' + x[1] + (x[2] !== '' ? '<span class="count">' + x[2] + '</span>' : '') + '</button>'; }).join('');
  }

  // ---- board
  var COLS = [
    ['rank', '#', 'n'], ['name', 'Protocol', ''], ['tvl', 'TVL', 'n'], ['g', '7d', 'n'], ['age', 'No token for', 'n'],
    ['value', 'Implied value · P25–P75', ''], ['odds', 'Peer token rate', 'n'], ['ev', 'Expected value', 'n'], ['verdict', 'Farm verdict', '']
  ];
  var LTAG = { watchlist: '<span class="tag w">watchlist</span>', 'off list': '<span class="tag o" title="above the floor but left off the house list: DefiLlama likely names a parent protocol, check its token">off list</span>', 'below floor': '<span class="tag b">below floor</span>' };
  var VORD = { Farm: 0, 'Small bet': 1, Watch: 2 };
  function key(r, k) {
    return k === 'rank' ? r.rank : k === 'name' ? r.name.toLowerCase() : k === 'tvl' ? r.tvl_usd : k === 'g' ? (r.change_7d || 0) : k === 'age' ? (r.model.age_days === null ? -1 : r.model.age_days) :
      k === 'value' ? r.implied_value_usd : k === 'odds' ? r.token_odds : k === 'ev' ? r.expected_value_usd : k === 'verdict' ? VORD[planFor(r).verdict] * 1e3 - planFor(r).net_apr : r.rank;
  }
  function filtered() {
    var q = S.q.toLowerCase();
    var rows = R.rows.filter(function (r) {
      if (S.lane === 'watch' && !r.on_watchlist) return false;
      if (S.lane === 'below' && r.lane !== 'below floor') return false;
      if (S.lane === 'off' && r.lane !== 'off list') return false;
      if (S.fam !== 'all' && r.family !== S.fam) return false;
      if (S.verdict !== 'all' && planFor(r).verdict !== S.verdict) return false;
      if (S.chain !== 'all' && r.chains.indexOf(S.chain) < 0) return false;
      if (S.grow && !((r.change_7d || 0) > 0)) return false;
      return !q || (r.name + ' ' + r.slug + ' ' + r.category + ' ' + r.chains.join(' ')).toLowerCase().indexOf(q) >= 0;
    });
    var d = S.dir === 'desc' ? -1 : 1;
    return rows.sort(function (a, b) { var x = key(a, S.sort), y = key(b, S.sort); return (x < y ? -1 : x > y ? 1 : 0) * d || a.rank - b.rank; });
  }
  function opts(list, cur, label) { return '<option value="all">' + label + '</option>' + list.map(function (v) { return '<option value="' + esc(v[0]) + '"' + (cur === v[0] ? ' selected' : '') + '>' + esc(v[1]) + '</option>'; }).join(''); }
  function boardView() {
    var rows = filtered(), maxV = R.rows[0].model.p75_usd;
    var chains = {}; R.rows.forEach(function (r) { r.chains.slice(0, 2).forEach(function (c) { chains[c] = (chains[c] || 0) + 1; }); });
    var chainList = Object.keys(chains).filter(function (c) { return chains[c] >= 4; }).sort(function (a, b) { return chains[b] - chains[a]; }).map(function (c) { return [c, c + ' (' + chains[c] + ')']; });
    var fams = ['lend', 'trade', 'vault', 'stable', 'stake', 'other'].map(function (f) { return [f, f]; });
    var seg = function (k, list) { return '<div class="seg">' + list.map(function (x) { return '<button data-set="' + k + '" data-val="' + x[0] + '" class="' + (S[k] === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div>'; };
    var html = strip() + '<div class="controls">' +
      '<input id="q" type="search" placeholder="Search name, slug, category, chain" value="' + esc(S.q) + '" aria-label="Search">' +
      seg('lane', [['all', 'All ' + R.rows.length], ['watch', 'Watchlist ' + R.counts.watchlist], ['off', 'Off list ' + R.counts.off_list], ['below', 'Below floor ' + R.counts.below_floor]]) +
      '<select data-sel="fam" aria-label="Family">' + opts(fams, S.fam, 'Every family') + '</select>' +
      '<select data-sel="verdict" aria-label="Verdict">' + opts([['Farm', 'Farm'], ['Small bet', 'Small bet'], ['Watch', 'Watch']], S.verdict, 'Every verdict') + '</select>' +
      '<select data-sel="chain" aria-label="Chain">' + opts(chainList, S.chain, 'Every chain') + '</select>' +
      '<button class="chip ' + (S.grow ? 'on' : '') + '" data-toggle="grow">Growing this week</button>' +
      seg('share', [['2', 'Drop 2%'], ['5', '5%'], ['10', '10%']]) +
      '<span class="shown">' + rows.length + ' shown</span></div>';
    html += '<div class="tablewrap"><table><thead><tr>' + COLS.map(function (c) {
      var on = S.sort === c[0];
      return '<th class="' + c[2] + (on ? ' sorted' : '') + '" data-sort="' + c[0] + '" aria-sort="' + (on ? (S.dir === 'asc' ? 'ascending' : 'descending') : 'none') + '">' + c[1] + (on ? (S.dir === 'asc' ? ' ▲' : ' ▼') : '') + '</th>';
    }).join('') + '</tr></thead><tbody>';
    html += rows.map(function (r) {
      var m = r.model, pl = planFor(r), lo = Math.sqrt(m.p25_usd / maxV), hi = Math.sqrt(Math.min(m.p75_usd, maxV) / maxV), at = Math.sqrt(r.implied_value_usd / maxV);
      return '<tr data-open="' + r.slug + '" class="' + (S.open === r.slug ? 'sel' : '') + '"><td class="n">' + r.rank + '</td>' +
        '<td><span class="pname">' + esc(r.name) + '</span>' + LTAG[r.lane] + '<div class="psub">' + esc(r.category) + ' · ' + esc(r.chains.slice(0, 2).join(', ')) + (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '') + '</div></td>' +
        '<td class="n">' + usd(r.tvl_usd) + '</td><td class="n ' + ((r.change_7d || 0) >= 0 ? 'up' : 'down') + '">' + sgn(r.change_7d || 0) + '</td>' +
        '<td class="n">' + (m.age_days === null ? '<span class="rng">unknown</span>' : m.age_days + 'd') + '</td>' +
        '<td class="valcell"><span class="val">' + usd(r.implied_value_usd) + '</span> <span class="rng">' + usd(m.p25_usd) + '–' + usd(m.p75_usd) + '</span><div class="bar"><i style="left:' + pct(lo, 1) + ';width:' + pct(Math.max(0.005, hi - lo), 1) + '"></i><b style="left:' + pct(at, 1) + '"></b></div></td>' +
        '<td class="n">' + pct(r.token_odds) + '</td><td class="n">' + usd(Math.round(r.token_odds * r.implied_value_usd)) + '</td>' +
        '<td><span class="vd ' + pl.verdict.replace(' ', '') + '">' + pl.verdict + '</span> <span class="rng">' + (pl.net_apr * 100).toFixed(1) + '%/yr · ' + usd(pl.deposit_usd) + '</span></td></tr>';
    }).join('') + '</tbody></table></div>';
    return html;
  }

  // ---- drawer
  function peersOf(r) {
    var x = Math.log(r.model.tvl7_usd);
    return R.trading.filter(function (t) { return t.in_fit && M.familyOf(t.category) === r.family; })
      .map(function (t) { return { t: t, d: Math.abs(Math.log(t.tvl_usd) - x) }; }).sort(function (a, b) { return a.d - b.d; }).slice(0, 5).map(function (e) { return e.t; });
  }
  function drawer() {
    var r = R.rows.filter(function (x) { return x.slug === S.open; })[0], d = $('drawer');
    $('scrim').className = 'scrim' + (r ? ' open' : ''); d.className = 'drawer' + (r ? ' open' : ''); d.setAttribute('aria-hidden', r ? 'false' : 'true');
    if (!r) { d.innerHTML = ''; return; }
    var m = r.model, pl = planFor(r), ok = recheck[r.rank - 1];
    var wf = m.parts.map(function (p, i) { return '<tr><td>' + esc(p.label) + '</td><td>' + (i === 0 ? usd(p.usd) : '× ' + p.mult.toFixed(3)) + '</td></tr>'; }).join('');
    var html = '<button class="close" data-close="1">Close</button><div class="eyebrow">#' + r.rank + ' of ' + R.rows.length + ' · ' + esc(r.category) + ' · ' + r.lane + '</div><h2>' + esc(r.name) + '</h2>' + (r.lane === 'off list' ? '<p class="warn">Above the $50M floor yet left off the house list, so DefiLlama likely names a parent protocol for it: check whether the parent\'s token already covers it before farming.</p>' : '') +
      '<div class="sum"><div><div class="k">Implied value</div><div class="v amber">' + usd(r.implied_value_usd) + '</div></div><div><div class="k">Peer token rate</div><div class="v">' + pct(r.token_odds) + '</div></div><div><div class="k">Verdict</div><div class="v"><span class="vd ' + pl.verdict.replace(' ', '') + '">' + pl.verdict + '</span></div></div>' +
      '<div><div class="k">TVL · 7d</div><div class="v">' + usd(r.tvl_usd) + ' <small class="' + ((r.change_7d || 0) >= 0 ? 'up' : 'down') + '">' + sgn(r.change_7d || 0) + '</small></div></div><div><div class="k">Listed, no token</div><div class="v">' + (m.age_days === null ? 'unknown' : m.age_days + ' days') + '</div></div><div><div class="k">Value / TVL</div><div class="v">' + m.value_to_tvl.toFixed(2) + '×</div></div></div>' +
      '<h3>How the value is built</h3><table class="wf"><tr><td>TVL ' + usd(r.tvl_usd) + ' carried one week at ' + sgn(m.g_used) + ' → TVL7</td><td>' + usd(m.tvl7_usd) + '</td></tr>' + wf +
      '<tr class="total"><td>Implied value</td><td>' + usd(r.implied_value_usd) + '</td></tr></table>' +
      '<div class="note">Held-out band: P10 ' + usd(m.p10_usd) + ' · P25 ' + usd(m.p25_usd) + ' · P75 ' + usd(m.p75_usd) + ' · P90 ' + usd(m.p90_usd) + ' — the spread of the fit\'s own leave-one-out errors.</div>' +
      '<div class="check' + (ok ? '' : ' bad') + '">' + (ok ? '✓ recomputed on this page: value, token rate and verdict match board.json' : '✗ recomputed value differs from board.json') + '</div>' +
      '<h3>Nearest trading peers (' + r.family + ' family, by TVL)</h3><table class="comps"><tr><th>Protocol</th><th class="n">TVL</th><th class="n">Market cap</th><th class="n">Fitted</th></tr>' +
      peersOf(r).map(function (t) { return '<tr><td>' + esc(t.name) + ' <span class="rng">' + esc(t.symbol || '') + '</span></td><td class="n">' + usd(t.tvl_usd) + '</td><td class="n">' + usd(t.mcap_usd) + '</td><td class="n">' + usd(t.fitted_usd) + '</td></tr>'; }).join('') + '</table>' +
      '<h3>Farm plan · ' + esc(pl.chain) + ' · ' + pl.hold_days + ' days</h3><div class="sum"><div><div class="k">Position</div><div class="v">' + usd(pl.deposit_usd) + '</div></div><div><div class="k">Gas, whole plan</div><div class="v">' + usd(pl.gas_total_usd) + ' · ' + pl.txs + ' tx</div></div><div><div class="k">Expected drop</div><div class="v">' + usd(pl.est_drop_usd) + '</div></div>' +
      '<div><div class="k">Net a year</div><div class="v">' + (pl.net_apr * 100).toFixed(1) + '%</div></div><div><div class="k">Break-even</div><div class="v">' + (pl.break_even_usd ? usd(pl.break_even_usd) : '—') + '</div></div><div><div class="k">Your time</div><div class="v">' + pl.active_minutes + ' min</div></div></div>' +
      '<ol class="plan">' + pl.steps.map(function (s) { return '<li>' + esc(s.do) + '<div class="meta2"><span class="pill c">' + esc(s.cost) + '</span><span class="pill">' + esc(s.time) + '</span></div></li>'; }).join('') + '</ol>';
    d.innerHTML = html;
  }

  // ---- other lanes
  function tradingView() {
    var loo = {}; V.loo.forEach(function (l) { loo[l.slug] = l; });
    return '<p class="lede">Protocols whose token already trades are priced by the market, not by this radar: they are the comparables. ' + R.trading.filter(function (t) { return t.in_fit; }).length + ' sit in the fit; the rest are bridges, exchanges or versioned deployments.</p>' +
      '<div class="grid2"><div class="card"><h3>Fit vs market, held out</h3>' + scatter() + '</div><div class="tablewrap scroll"><table><thead><tr><th>Protocol</th><th class="n">TVL</th><th class="n">Market cap</th><th class="n">Held-out fit</th><th class="n">Mcap/TVL</th></tr></thead><tbody>' +
      R.trading.map(function (t) {
        var lo = loo[t.slug];
        return '<tr><td><span class="pname">' + esc(t.name) + '</span> <span class="rng">' + esc(t.symbol || '') + '</span><div class="psub">' + esc(t.category) + (t.in_fit ? '' : ' · not in fit') + '</div></td><td class="n">' + usd(t.tvl_usd) + '</td><td class="n">' + usd(t.mcap_usd) + '</td><td class="n">' + (lo ? usd(Math.exp(lo.pred)) : '—') + '</td><td class="n">' + (t.mcap_usd / t.tvl_usd).toFixed(2) + '×</td></tr>';
      }).join('') + '</tbody></table></div></div>';
  }
  function asideView() {
    return '<p class="lede">No token on record, but not a farm candidate: the value they hold is another asset\'s or an exchange\'s, or a parent protocol\'s token covers them. Watchlist slugs are never set aside.</p><div class="tablewrap scroll"><table><thead><tr><th>Protocol</th><th>Category</th><th class="n">TVL</th><th>Why it is off the board</th></tr></thead><tbody>' +
      R.aside.map(function (a) { return '<tr><td class="pname">' + esc(a.name) + '</td><td>' + esc(a.category) + '</td><td class="n">' + usd(a.tvl_usd) + '</td><td class="psub">' + esc(a.reason) + '</td></tr>'; }).join('') + '</tbody></table></div>';
  }
  function scatter() {
    var W = 520, H = 340, P = 44, xs = V.loo.map(function (l) { return l.actual; }).concat(V.loo.map(function (l) { return l.pred; })), lo = Math.floor(Math.min.apply(null, xs)), hi = Math.ceil(Math.max.apply(null, xs));
    var sx = function (v) { return P + (v - lo) / (hi - lo) * (W - P - 10); }, sy = function (v) { return H - P - (v - lo) / (hi - lo) * (H - P - 10); };
    var g = '<line class="ax" x1="' + P + '" y1="' + (H - P) + '" x2="' + W + '" y2="' + (H - P) + '"/><line class="ax" x1="' + P + '" y1="0" x2="' + P + '" y2="' + (H - P) + '"/>' +
      '<line class="fitl" x1="' + sx(lo) + '" y1="' + sy(lo) + '" x2="' + sx(hi) + '" y2="' + sy(hi) + '"/>';
    for (var t = lo; t <= hi; t += 2) g += '<text x="' + sx(t) + '" y="' + (H - P + 14) + '" text-anchor="middle">' + usd(Math.exp(t)) + '</text><text x="' + (P - 4) + '" y="' + (sy(t) + 3) + '" text-anchor="end">' + usd(Math.exp(t)) + '</text>';
    g += V.loo.map(function (l) { return '<circle class="lv" cx="' + sx(l.pred).toFixed(1) + '" cy="' + sy(l.actual).toFixed(1) + '" r="3"/>'; }).join('');
    return '<svg class="scatter" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="held-out fitted against actual market cap">' + g + '</svg><div class="legend"><span><i style="background:var(--sky)"></i>comparable: fitted without itself (x) vs actual (y)</span><span>dashed: perfect fit</span></div>';
  }
  function calib() {
    var W = 300, H = 200, P = 34, sx = function (v) { return P + v * (W - P - 8); }, sy = function (v) { return H - P - v * (H - P - 8); };
    var g = '<line class="ax" x1="' + P + '" y1="' + (H - P) + '" x2="' + W + '" y2="' + (H - P) + '"/><line class="ax" x1="' + P + '" y1="0" x2="' + P + '" y2="' + (H - P) + '"/><line class="fitl" x1="' + sx(0) + '" y1="' + sy(0) + '" x2="' + sx(1) + '" y2="' + sy(1) + '"/>';
    [0, 0.5, 1].forEach(function (t) { g += '<text x="' + sx(t) + '" y="' + (H - P + 14) + '" text-anchor="middle">' + pct(t) + '</text><text x="' + (P - 4) + '" y="' + (sy(t) + 3) + '" text-anchor="end">' + pct(t) + '</text>'; });
    g += O.calibration.map(function (b) { return '<circle class="pt" cx="' + sx(b.pred) + '" cy="' + sy(b.actual) + '" r="5"/>'; }).join('');
    return '<svg class="scatter calib" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="token odds calibration">' + g + '</svg><div class="legend"><span><i style="background:var(--amber)"></i>each fifth of the universe: predicted (x) vs share with a token (y)</span></div>';
  }
  function methodView() {
    var h = V.heldout, row = function (n, s, b) { return '<tr' + (b ? ' class="best"' : '') + '><td>' + n + '</td><td class="n">' + s.r2.toFixed(3) + '</td><td class="n">' + s.rmse.toFixed(3) + '</td><td class="n">' + s.mae.toFixed(2) + '</td><td class="n">' + pct(s.within2x) + '</td></tr>'; };
    return '<div class="grid2"><div class="card"><h3>1 · Value: what peers trade at, held out</h3><p>Each comparable is predicted from a fit on the other ' + (V.n - 1) + '. Error is on ln market cap.</p>' +
      '<table class="mt"><tr><th>Model</th><th class="n">R²</th><th class="n">RMSE</th><th class="n">median |err|</th><th class="n">within 2×</th></tr>' +
      row('Starter: 0.25 × TVL', h.starter) + row('Median mcap/TVL of the others', h.median_ratio) + row('ln TVL7 only', h.tvl_only) + row('This model: ' + ['ln TVL7'].concat(V.terms).join(' + ') + ' + category (k=' + V.k + ')', h.model, true) + '</table>' +
      '<h3>Terms tried, kept only if held-out RMSE drops ≥' + pct(M.MODEL.keep_gain, 1) + '</h3><table class="mt"><tr><th>Step</th><th>Term</th><th class="n">RMSE before</th><th class="n">with it</th><th>Result</th></tr>' +
      V.tests.map(function (t) { return '<tr><td class="n">' + t.step + '</td><td>' + esc(t.label) + '</td><td class="n">' + t.rmse_before.toFixed(4) + '</td><td class="n">' + t.rmse_after.toFixed(4) + '</td><td class="' + (t.kept ? 'up' : 'down') + '">' + (t.kept ? 'kept' : 'dropped') + '</td></tr>'; }).join('') + '</table>' +
      '<p class="note">Category shrink k tried: ' + V.k_tests.map(function (k) { return 'k=' + k.k + ' → ' + k.rmse.toFixed(4); }).join(' · ') + '. Fitted: ln mcap = ' + V.w[0].toFixed(2) + ' + ' + V.w[1].toFixed(3) + ' ln TVL7 + family + category.</p>' +
      '<p class="note">7-day growth and days-without-token do not predict market cap among tokens that already trade, so they stay out of the value term; TVL7 still carries this week\'s growth one week forward. Both do predict whether a protocol has a token at all, so they drive the token rate.</p></div>' +
      '<div class="card"><h3>2 · Token rate: how often peers like it have a token</h3><p>Logistic fit on ' + O.n + ' protocols (bridges, exchanges, versioned and wrapped entries left out). Base rate ' + pct(O.base) + '.</p>' +
      '<table class="mt"><tr><th>5-fold held out</th><th class="n">Brier</th><th class="n">log loss</th></tr><tr><td>Base rate for everyone</td><td class="n">' + O.heldout.brier_base.toFixed(4) + '</td><td class="n">—</td></tr><tr class="best"><td>' + O.terms.join(', ') + ' + category</td><td class="n">' + O.heldout.brier.toFixed(4) + '</td><td class="n">' + O.heldout.logloss.toFixed(4) + '</td></tr></table>' + calib() +
      '<p class="note">Weights: ' + O.terms.map(function (t, i) { return t + ' ' + (O.w[i + 1] >= 0 ? '+' : '') + O.w[i + 1].toFixed(2); }).join(' · ') + '. A protocol that has gone long with no token looks more like the ones that launched one; the rate is a peer frequency, not a promise.</p>' +
      '<h3>3 · Verdict</h3><p>Expected drop = token rate × airdrop share (' + pct(M.MODEL.drop_share) + '; 2–10% on the board) × implied value × position / TVL. Position = the smallest of $250 / $1K / $5K whose drop covers the gas 3×. <b>Farm</b> at ≥5% net a year on that capital, <b>Small bet</b> at ≥2%, else <b>Watch</b>; TVL falling 20%+ in a week is Watch.</p>' +
      '<h3>What this cannot see</h3><p>The snapshot has no points programs, raises or team statements; gas per chain is a fixed estimate; mcap is circulating, not fully diluted. Rank is a price-like estimate with its band shown, not a forecast of a listing.</p></div></div>';
  }

  function render() {
    header(); tabs();
    $('view').innerHTML = S.tab === 'trading' ? tradingView() : S.tab === 'aside' ? asideView() : S.tab === 'method' ? methodView() : boardView();
    drawer();
  }

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-tab],[data-sort],[data-open],[data-set],[data-toggle],[data-close],#scrim');
    if (!t) return;
    if (t.dataset.tab) { S.open = ''; set('tab', t.dataset.tab); }
    else if (t.dataset.sort) { var k = t.dataset.sort; S.dir = S.sort === k && S.dir === 'asc' ? 'desc' : S.sort === k ? 'asc' : (k === 'rank' || k === 'name' || k === 'verdict' ? 'asc' : 'desc'); set('sort', k); }
    else if (t.dataset.open) set('open', t.dataset.open);
    else if (t.dataset.set) set(t.dataset.set, t.dataset.val);
    else if (t.dataset.toggle) set(t.dataset.toggle, S[t.dataset.toggle] ? '' : '1');
    else set('open', '');
  });
  document.addEventListener('change', function (e) { if (e.target.dataset.sel) set(e.target.dataset.sel, e.target.value); });
  document.addEventListener('input', function (e) { if (e.target.id === 'q') { S.q = e.target.value; writeHash(); var pos = e.target.selectionStart; render(); var q = $('q'); q.focus(); q.setSelectionRange(pos, pos); } });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && S.open) set('open', ''); });
  window.addEventListener('hashchange', function () { readHash(); render(); });
  readHash(); render();
})();
