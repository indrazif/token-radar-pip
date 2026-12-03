/* Token Radar page. Reads window.RADAR (data.js, written by main.ts from the same board.json rows)
   and window.RadarModel (model.js). No framework, no network. State lives in the URL hash, so any
   view (a filter, a sort, an open protocol) can be linked and captured. */
(function () {
  'use strict';
  var D = window.RADAR, M = window.RadarModel, usd = M.usd;
  var $ = function (id) { return document.getElementById(id); };

  // ------------------------------------------------------------------ state
  var DEFAULTS = { tab: 'board', q: '', cat: '', chain: '', scope: 'all', grow: '', sort: 'rank', dir: 'asc', open: '' };
  var S = readHash();
  function readHash() {
    var s = Object.assign({}, DEFAULTS);
    location.hash.replace(/^#/, '').split('&').forEach(function (kv) {
      var i = kv.indexOf('=');
      if (i > 0) { var k = kv.slice(0, i); if (k in s) s[k] = decodeURIComponent(kv.slice(i + 1)); }
    });
    return s;
  }
  function writeHash() {
    var parts = Object.keys(S).filter(function (k) { return S[k] !== DEFAULTS[k]; }).map(function (k) { return k + '=' + encodeURIComponent(S[k]); });
    history.replaceState(null, '', parts.length ? '#' + parts.join('&') : location.pathname);
  }
  function set(patch) { Object.assign(S, patch); writeHash(); render(); }

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pct(n) { return n === null ? '<span class="psub">n/a</span>' : '<span class="' + (n >= 0 ? 'up' : 'down') + '">' + (n >= 0 ? '+' : '') + n.toFixed(2) + '%</span>'; }
  function age(d) { return d === null ? 'unknown' : d >= 365 ? (d / 365).toFixed(1) + 'y' : d + 'd'; }

  // ------------------------------------------------------------------ page check: recompute every row
  var fit = D.fit;
  var mismatches = D.rows.filter(function (r) { return M.valueOf(r, fit, D.as_of).implied_value_usd !== r.implied_value_usd; });
  var maxValue = D.rows[0].model.high_usd;

  // ------------------------------------------------------------------ header and hero
  $('meta').innerHTML = '<span>Snapshot <b>' + esc(D.as_of) + '</b></span><span>DefiLlama protocol index</span><span>Model <b>' + esc(D.model.name) + '</b></span>';
  $('hero').innerHTML =
    '<div><h1>' + D.counts.rows + ' pre-token protocols, priced against <em>' + D.counts.live + ' tokens that already trade</em></h1>' +
    '<p>Every protocol on the watchlist plus ' + D.counts.below_floor + ' pre-token protocols below its ' + usd(D.floor_usd) + ' floor. ' +
    'Implied value is what the market pays today for protocols of the same size and category, adjusted for 7-day growth and how long the protocol has run with no token. ' +
    'It is this model\'s estimate if the record stayed as it is, not a price and not a launch forecast.</p></div>' +
    '<div class="kpis">' +
    kpi('Watchlist covered', covered() + ' / ' + D.counts.watchlist, 'every slug ranked', covered() === D.counts.watchlist) +
    kpi('Comparables', D.fit.n, 'live tokens in the fit') +
    kpi('Slope b', D.fit.b.toFixed(3), 'ln mcap per ln TVL') +
    kpi('Page check', (D.rows.length - mismatches.length) + '/' + D.rows.length, mismatches.length ? 'values differ' : 'recomputed = board.json', !mismatches.length) +
    '</div>';
  function kpi(k, v, s, ok) { return '<div class="kpi"><div class="k">' + k + '</div><div class="v' + (ok ? ' ok' : '') + '">' + v + '</div><div class="s">' + s + '</div></div>'; }
  function covered() { var w = 0; D.rows.forEach(function (r) { if (r.on_watchlist) w++; }); return w; }

  // ------------------------------------------------------------------ board
  var cats = uniq(D.rows.map(function (r) { return r.category || 'Uncategorised'; }));
  var chains = uniq([].concat.apply([], D.rows.map(function (r) { return r.chains; })));
  function uniq(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }).sort(); }

  var COLS = [
    { k: 'rank', t: '#', n: true, v: function (r) { return r.rank; } },
    { k: 'name', t: 'Protocol', v: function (r) { return r.name.toLowerCase(); } },
    { k: 'tvl', t: 'TVL', n: true, v: function (r) { return r.tvl_usd; } },
    { k: 'g', t: '7d', n: true, v: function (r) { return r.change_7d === null ? -1e9 : r.change_7d; } },
    { k: 'age', t: 'No token for', n: true, v: function (r) { return r.model.age_days === null ? -1 : r.model.age_days; } },
    { k: 'value', t: 'Implied value', v: function (r) { return r.implied_value_usd; } },
    { k: 'vt', t: 'Value / TVL', n: true, v: function (r) { return r.model.value_to_tvl; } },
    { k: 'drop', t: 'Est. drop / $1k', n: true, v: function (r) { return r.model.drop_per_1k_usd; } },
    { k: 'farm', t: 'Farm on', v: function (r) { return r.plan.chain; } }
  ];

  function filtered() {
    var q = S.q.trim().toLowerCase();
    var rows = D.rows.filter(function (r) {
      if (S.scope === 'watch' && !r.on_watchlist) return false;
      if (S.scope === 'below' && r.on_watchlist) return false;
      if (S.cat && (r.category || 'Uncategorised') !== S.cat) return false;
      if (S.chain && r.chains.indexOf(S.chain) < 0) return false;
      if (S.grow && !(r.change_7d > 0)) return false;
      if (q && (r.name + ' ' + r.slug + ' ' + r.category + ' ' + r.chains.join(' ')).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var col = COLS.filter(function (c) { return c.k === S.sort; })[0] || COLS[0];
    var sign = S.dir === 'desc' ? -1 : 1;
    return rows.sort(function (a, b) { var x = col.v(a), y = col.v(b); return (x < y ? -1 : x > y ? 1 : a.rank - b.rank) * sign; });
  }

  function boardView() {
    var rows = filtered();
    var h = '<div class="controls">' +
      '<input id="q" type="search" placeholder="Search name, category or chain" value="' + esc(S.q) + '">' +
      '<select id="cat"><option value="">All categories</option>' + cats.map(function (c) { return '<option' + (c === S.cat ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select>' +
      '<select id="chain"><option value="">All chains</option>' + chains.map(function (c) { return '<option' + (c === S.chain ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select>' +
      '<div class="seg" id="scope">' + [['all', 'All'], ['watch', 'Watchlist'], ['below', 'Below floor']].map(function (o) { return '<button data-v="' + o[0] + '" class="' + (S.scope === o[0] ? 'on' : '') + '">' + o[1] + '</button>'; }).join('') + '</div>' +
      '<button class="chip' + (S.grow ? ' on' : '') + '" id="grow">Growing this week</button>' +
      '<span class="shown">' + rows.length + ' of ' + D.rows.length + ' rows</span></div>';
    h += '<div class="tablewrap"><table><thead><tr>' + COLS.map(function (c) {
      var on = S.sort === c.k;
      return '<th data-k="' + c.k + '" class="' + (c.n ? 'n ' : '') + (on ? 'sorted' : '') + '">' + c.t + (on ? (S.dir === 'asc' ? ' &#9650;' : ' &#9660;') : '') + '</th>';
    }).join('') + '</tr></thead><tbody>';
    h += rows.map(rowHtml).join('') + '</tbody></table></div>';
    h += '<p class="note">Rank is by implied value, highest first. Click a column to sort, a row for its value build-up and farm plan. ' +
      'Est. drop / $1k assumes ' + Math.round(D.model.drop_share * 100) + '% of the implied value is shared pro rata by TVL; it is a yardstick for comparing farms, not a promise.</p>';
    return h;
  }

  function rowHtml(r) {
    var m = r.model, w = function (v) { return (100 * Math.sqrt(v / maxValue)).toFixed(1) + '%'; };
    return '<tr data-slug="' + esc(r.slug) + '"' + (S.open === r.slug ? ' class="sel"' : '') + '>' +
      '<td class="n">' + r.rank + '</td>' +
      '<td><span class="pname">' + esc(r.name) + '</span>' + (r.on_watchlist ? '<span class="tag w">watchlist</span>' : '<span class="tag b">below floor</span>') +
      '<div class="psub">' + esc(r.category || 'Uncategorised') + ' &middot; ' + esc(r.chains.slice(0, 3).join(', ')) + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + '</div></td>' +
      '<td class="n">' + usd(r.tvl_usd) + '</td><td class="n">' + pct(r.change_7d) + '</td><td class="n">' + age(m.age_days) + '</td>' +
      '<td class="valcell"><span class="val">' + usd(r.implied_value_usd) + '</span> <span class="rng">' + usd(m.low_usd) + '&ndash;' + usd(m.high_usd) + '</span>' +
      '<div class="bar"><i style="left:' + w(m.low_usd) + ';width:calc(' + w(m.high_usd) + ' - ' + w(m.low_usd) + ')"></i><b style="left:' + w(r.implied_value_usd) + '"></b></div></td>' +
      '<td class="n">' + (m.value_to_tvl * 100).toFixed(1) + '%</td><td class="n">$' + m.drop_per_1k_usd.toFixed(2) + '</td>' +
      '<td>' + esc(r.plan.chain) + '</td></tr>';
  }

  // ------------------------------------------------------------------ detail drawer
  function detail(r) {
    var m = r.model, p = r.plan, again = M.valueOf(r, fit, D.as_of).implied_value_usd;
    var comps = D.live.filter(function (l) { return l.in_fit && l.category === r.category; }).slice(0, 5);
    var h = '<button class="close" id="close">Close</button>' +
      '<div class="eyebrow">Rank ' + r.rank + ' of ' + D.rows.length + ' &middot; ' + (r.on_watchlist ? 'watchlist' : 'below the floor') + ' &middot; records no token</div>' +
      '<h2>' + esc(r.name) + '</h2><div class="psub">' + esc(r.category || 'Uncategorised') + ' on ' + esc(r.chains.join(', ')) + '</div>';
    h += '<h3>How the value is built</h3><table class="wf">' +
      wf('Market fit at ' + usd(r.tvl_usd) + ' TVL', usd(m.market_fit_usd)) +
      wf('&times; ' + esc(r.category || 'Uncategorised') + ' multiple (' + m.category_n + ' comparable' + (m.category_n === 1 ? '' : 's') + ')', m.category_mult.toFixed(3)) +
      wf('&times; growth, 7d ' + (r.change_7d === null ? 'n/a' : (m.growth_pct >= 0 ? '+' : '') + m.growth_pct.toFixed(2) + '%'), m.growth_mult.toFixed(4)) +
      wf('&times; track record, ' + age(m.age_days) + ' with no token', m.track_mult.toFixed(4)) +
      '<tr class="total"><td>Implied value</td><td>' + usd(r.implied_value_usd) + '</td></tr></table>' +
      '<div class="psub">Interquartile range ' + usd(m.low_usd) + ' to ' + usd(m.high_usd) + ' &middot; ' + (m.value_to_tvl * 100).toFixed(1) + '% of TVL</div>' +
      '<div class="check' + (again === r.implied_value_usd ? '' : ' bad') + '">' + (again === r.implied_value_usd ? '&#10003; recomputed in this page: ' + usd(again) + ', the same whole-dollar figure board.json carries' : '&#10007; page computes ' + usd(again)) + '</div>';
    if (comps.length) {
      h += '<h3>Comparables that trade</h3><table class="comps"><tbody>' + comps.map(function (l) {
        return '<tr><td>' + esc(l.name) + ' <span class="psub">' + esc(l.symbol || '') + '</span></td><td class="n">' + usd(l.tvl_usd) + ' TVL</td><td class="n">' + usd(l.mcap_usd) + ' mcap</td><td class="n">' + l.mcap_to_tvl.toFixed(2) + '&times;</td></tr>';
      }).join('') + '</tbody></table>';
    } else {
      h += '<h3>Comparables that trade</h3><p class="psub">No token in this category trades in the snapshot, so the market-wide fit is used with no category adjustment.</p>';
    }
    h += '<h3>Farm plan</h3><div class="sum">' +
      '<div><div class="k">Position</div><div class="v">' + usd(p.deposit_usd) + ' on ' + esc(p.chain) + '</div></div>' +
      '<div><div class="k">Hold</div><div class="v">' + p.hold_days + ' days</div></div>' +
      '<div><div class="k">Gas, whole plan</div><div class="v">' + usd(p.gas_total_usd) + '</div></div></div><ol class="plan" style="margin-top:12px">' +
      p.steps.map(function (s) { return '<li>' + esc(s.do) + '<div class="meta2"><span class="pill c">Cost: ' + esc(s.cost) + '</span><span class="pill">Time: ' + esc(s.time) + '</span></div></li>'; }).join('') + '</ol>' +
      '<p class="note">Model estimate for this position: ' + usd(p.est_drop_usd) + ' if ' + Math.round(D.model.drop_share * 100) + '% of the implied value went to depositors pro rata. DefiLlama records no token for it, which is not proof it has none.</p>';
    return h;
  }
  function wf(a, b) { return '<tr><td>' + a + '</td><td>' + b + '</td></tr>'; }

  // ------------------------------------------------------------------ live comparables
  function liveView() {
    var h = '<div class="grid2"><div class="card"><h3>Tokens that already trade</h3><p>These ' + D.counts.trading + ' protocols record a market cap, so the board does not rank them. ' + D.counts.live + ' of them are the market prices the model is fitted on; exchanges, bridges and versioned deployments are shown but left out of the fit.</p>' +
      '<div class="tablewrap" style="max-height:560px;overflow:auto"><table><thead><tr><th>Protocol</th><th class="n">TVL</th><th class="n">Mcap</th><th class="n">Mcap/TVL</th><th class="n">Fitted</th><th>Fit</th></tr></thead><tbody>' +
      D.live.map(function (l) { return '<tr><td><span class="pname">' + esc(l.name) + '</span> <span class="psub">' + esc(l.symbol || '') + ' &middot; ' + esc(l.category || '') + '</span></td><td class="n">' + usd(l.tvl_usd) + '</td><td class="n">' + usd(l.mcap_usd) + '</td><td class="n">' + l.mcap_to_tvl.toFixed(2) + '</td><td class="n">' + usd(l.fitted_usd) + '</td><td>' + (l.in_fit ? '<span class="up">&#10003;</span>' : '<span class="psub">left out</span>') + '</td></tr>'; }).join('') +
      '</tbody></table></div></div><div class="card"><h3>The fit, on a log scale</h3>' + scatter() +
      '<div class="legend"><span><i style="background:var(--sky)"></i>trading token: TVL vs mcap</span><span><i style="background:var(--amber)"></i>pre-token: TVL vs implied value</span><span><i style="background:var(--radar)"></i>ln mcap = a + b ln TVL</span></div>' +
      '<p class="note">a = ' + D.fit.a.toFixed(3) + ', b = ' + D.fit.b.toFixed(3) + ', R&sup2; = ' + D.fit.r2.toFixed(3) + ', residual sd ' + D.fit.s.toFixed(2) + ' (ln). The spread is wide, so each row also carries its category\'s interquartile range.</p></div></div>';
    return h;
  }

  function scatter() {
    var W = 560, H = 380, P = 40, lx = Math.log(5e6), hx = Math.log(1e11), ly = Math.log(1e5), hy = Math.log(1e11);
    var X = function (v) { return P + (Math.log(v) - lx) / (hx - lx) * (W - P - 10); };
    var Y = function (v) { return H - P - (Math.log(v) - ly) / (hy - ly) * (H - P - 10); };
    var s = '<svg class="scatter" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Log-log scatter of TVL against value">';
    [1e7, 1e8, 1e9, 1e10].forEach(function (v) { s += '<line class="ax" x1="' + X(v) + '" x2="' + X(v) + '" y1="10" y2="' + (H - P) + '"/><text x="' + X(v) + '" y="' + (H - P + 14) + '" text-anchor="middle">' + usd(v) + '</text>'; });
    [1e6, 1e7, 1e8, 1e9, 1e10].forEach(function (v) { s += '<line class="ax" x1="' + P + '" x2="' + (W - 10) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/><text x="' + (P - 4) + '" y="' + (Y(v) + 3) + '" text-anchor="end">' + usd(v) + '</text>'; });
    var cl = function (v) { return Math.min(1e11, Math.max(1e5, v)); };
    D.live.forEach(function (l) { if (l.in_fit && l.tvl_usd >= 5e6) s += '<circle class="lv" r="3" cx="' + X(l.tvl_usd).toFixed(1) + '" cy="' + Y(cl(l.mcap_usd)).toFixed(1) + '"/>'; });
    D.rows.forEach(function (r) { s += '<circle class="pt" r="2.5" cx="' + X(r.tvl_usd).toFixed(1) + '" cy="' + Y(cl(r.implied_value_usd)).toFixed(1) + '"/>'; });
    var f = function (t) { return Math.exp(D.fit.a + D.fit.b * Math.log(t)); };
    s += '<line class="fitl" x1="' + X(5e6) + '" y1="' + Y(cl(f(5e6))) + '" x2="' + X(1e11) + '" y2="' + Y(cl(f(1e11))) + '"/>';
    s += '<text x="' + (W / 2) + '" y="' + (H - 6) + '" text-anchor="middle">TVL</text></svg>';
    return s;
  }

  // ------------------------------------------------------------------ method
  function methodView() {
    var k = D.model;
    return '<div class="grid2"><div class="card"><h3>The value model, ' + esc(k.name) + '</h3><ol>' +
      '<li>Every protocol in the snapshot with a market cap is a comparable, except exchanges, bridges and versioned deployments, whose token prices something larger: ' + D.fit.n + ' of ' + D.counts.trading + '.</li>' +
      '<li>Fit <code>ln mcap = a + b ln TVL</code> by least squares, clip points beyond ' + k.clip_sd + ' sd, refit: b = ' + D.fit.b.toFixed(3) + '.</li>' +
      '<li>Each category\'s mean residual, shrunk toward 0 by ' + k.shrink + ' pseudo-observations, becomes its multiple. A category with one comparable moves the value a little, not all the way.</li>' +
      '<li>Growth: 7-day TVL change clamped to ' + k.growth_floor + '%..+' + k.growth_cap + '%, multiplier <code>(1 + g)^' + k.growth_power + '</code>.</li>' +
      '<li>Track record: <code>' + k.track_floor + ' + ' + k.track_range + ' &times; min(age, ' + k.track_days + 'd) / ' + k.track_days + 'd</code>, age being days since DefiLlama listed it with no token; unknown age counts as ' + k.unknown_age_days + ' days.</li>' +
      '<li>Implied value = fit &times; category &times; growth &times; track record, in whole dollars; rank 1 is the largest.</li></ol>' +
      '<p>No protocol is named anywhere in the model: the same function prices every row, in model.js, which this page runs to recompute each value.</p></div>' +
      '<div class="card"><h3>What the board leaves out, and why</h3><ul>' +
      '<li>Protocols that record a token (gecko id, symbol or market cap): they trade, so they are comparables, not candidates.</li>' +
      '<li>CEX, bridges, liquid staking and restaking wrappers, and names that end in a version or say wrapped or staked: their value is another token\'s.</li>' +
      '<li>Watchlist protocols are always kept: ' + covered() + ' of ' + D.counts.watchlist + '.</li></ul>' +
      '<h3 style="margin-top:16px">Farm plans</h3><p>Each plan farms on the cheaper of the protocol\'s two main chains, sizes the position so gas stays small (' + usd(250) + ' on cheap chains, ' + usd(2000) + ' on Ethereum), holds 45 to 90 days by age, and states the cost and time of every step plus an exit rule tied to its own TVL.</p>' +
      '<p class="note">Source: ' + esc(D.source) + '. Implied values are this entry\'s estimates, not make.fun\'s.</p></div></div>';
  }

  // ------------------------------------------------------------------ render and events
  function render() {
    $('tabs').innerHTML = [['board', 'Pre-token board', D.rows.length], ['live', 'Live comparables', D.counts.trading], ['method', 'Method', '']].map(function (t) {
      return '<button role="tab" data-tab="' + t[0] + '" aria-selected="' + (S.tab === t[0]) + '">' + t[1] + (t[2] !== '' ? '<span class="count">' + t[2] + '</span>' : '') + '</button>';
    }).join('');
    $('view').innerHTML = S.tab === 'live' ? liveView() : S.tab === 'method' ? methodView() : boardView();
    var r = S.open && D.rows.filter(function (x) { return x.slug === S.open; })[0];
    $('drawer').innerHTML = r ? detail(r) : '';
    $('drawer').className = 'drawer' + (r ? ' open' : '');
    $('drawer').setAttribute('aria-hidden', r ? 'false' : 'true');
    $('scrim').className = 'scrim' + (r ? ' open' : '');
    bind();
  }

  function bind() {
    var q = $('q');
    if (q) q.oninput = function () { S.q = q.value; writeHash(); var at = q.selectionStart; render(); var n = $('q'); n.focus(); n.setSelectionRange(at, at); };
    if ($('cat')) $('cat').onchange = function (e) { set({ cat: e.target.value }); };
    if ($('chain')) $('chain').onchange = function (e) { set({ chain: e.target.value }); };
    if ($('grow')) $('grow').onclick = function () { set({ grow: S.grow ? '' : '1' }); };
    if ($('close')) $('close').onclick = function () { set({ open: '' }); };
  }

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-tab],[data-k],[data-slug],#scope button,#scrim');
    if (!t) return;
    if (t.id === 'scrim') return set({ open: '' });
    if (t.dataset.tab) return set({ tab: t.dataset.tab, open: '' });
    if (t.dataset.k) return set({ sort: t.dataset.k, dir: S.sort === t.dataset.k && S.dir === 'asc' ? 'desc' : 'asc' });
    if (t.dataset.slug) return set({ open: t.dataset.slug });
    if (t.dataset.v) return set({ scope: t.dataset.v });
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && S.open) set({ open: '' }); });
  window.addEventListener('hashchange', function () { S = readHash(); render(); });
  render();
})();
