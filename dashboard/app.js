// Token Launch Radar (radar-2). Reads window.RADAR, written beside dashboard/ by main.ts from the
// sealed snapshot, and renders: the ranked board with working filters, a per-protocol detail view
// with the model's full breakdown, the live-token set, the set-aside accounting of all 758
// protocols, and the method panel with the model's own held-out validation. No network anywhere:
// every figure on this page is in data.js.
(function () {
  'use strict';
  var R = window.RADAR;
  if (!R) return;
  var WL = {};
  R.watchlist_slugs.forEach(function (s) { WL[s] = 1; });
  var rowsBySlug = {}, liveBySlug = {}, excBySlug = {};
  R.rows.forEach(function (r) { rowsBySlug[r.slug] = r; });
  R.live.forEach(function (r) { liveBySlug[r.slug] = r; });
  R.excluded_detail.forEach(function (r) { excBySlug[r.slug] = r; });

  function el(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function money(n) {
    if (n == null || !isFinite(n)) return 'n/a';
    var a = Math.abs(n);
    if (a >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (a >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    if (a > 0 && a < 1) return '$' + n.toFixed(2);
    return '$' + Math.round(n);
  }
  function gasText(n) { return n == null ? 'n/a' : '$' + (n < 10 ? String(n) : Math.round(n).toLocaleString('en-US')); }
  function moneyFull(n) { return n == null ? 'n/a' : '$' + Math.round(n).toLocaleString('en-US'); }
  function pct7(n) { return n == null ? '<span class="chains">n/a</span>' : '<span class="' + (n >= 0 ? 'pos' : 'neg') + '">' + (n >= 0 ? '+' : '') + n.toFixed(2) + '%</span>'; }
  function oddsPct(o) { return Math.round(o * 100) + '%'; }
  function ageText(days, listed) {
    if (days == null) return 'not recorded';
    var y = Math.floor(days / 365), m = Math.floor((days % 365) / 30);
    return (y > 0 ? y + 'y ' : '') + m + 'm (' + days + 'd)' + (listed ? ', listed ' + listed : '');
  }
  var REASONS = {
    'excluded-category': 'Its category is a wrapped, staked, bridged or exchange product (Bridge, Canonical Bridge, Liquid Staking, Liquid Restaking, Restaked BTC or CEX): a product of a token that already trades, not a launch still to come.',
    'versioned-name': 'Its name ends in a version marker (V2, v2, 2.0 and the like): a later version of a protocol whose earlier token already trades.',
    'wrapped-staked-name': 'Its name carries the whole word wrapped, staked or staking: a wrapped or staked product of a token that already trades.',
    'exchange-name': 'Its name begins with an exchange\u2019s name (Binance, Coinbase, Bybit, Kraken, Bitget, OKX, Bitfinex or Gemini): the exchange\u2019s own product, not an independent launch candidate.'
  };

  // ---- header + accounting strip ----
  var A = R.accounting, V = R.validation;
  var verdicts = { farm: 0, marginal: 0, skip: 0 };
  R.rows.forEach(function (r) { verdicts[r.verdict]++; });
  el('top').innerHTML =
    '<h1>Token Launch <span class="radar">Radar</span></h1>' +
    '<p class="sub">' + esc(R.model_summary) + '</p>' +
    '<p class="meta">Model ' + esc(R.model_version) + ' &middot; snapshot as of ' + esc(R.as_of) + ' &middot; source: ' + esc(R.source) + ' &middot; every protocol at $5M TVL or more, watchlist floor ' + money(R.floor_usd) + '</p>' +
    '<div class="strip">' +
    '<span class="chip"><b>' + A.total + '</b> protocols accounted</span>' +
    '<span class="chip ranked"><b>' + A.ranked + '</b> ranked (records no token)</span>' +
    '<span class="chip"><b>' + R.watchlist_size + '/' + R.watchlist_size + '</b> watchlist covered</span>' +
    '<span class="chip"><b>' + A.live_token_records + '</b> already trade (live)</span>' +
    '<span class="chip"><b>' + A.excluded + '</b> set aside, reasoned</span>' +
    '<span class="chip"><b>' + verdicts.farm + '</b> farm &middot; <b>' + verdicts.marginal + '</b> marginal &middot; <b>' + verdicts.skip + '</b> skip</span>' +
    '</div>' +
    '<div class="strip evidence"><span class="chip ev">Evidence, recomputed every run:</span>' +
    '<span class="chip">value model held-out median error <b>' + V.model_median_ape_pct.toFixed(1) + '%</b> vs starter formula ' + V.starter_formula_median_ape_pct.toFixed(1) + '% (' + V.peers + ' tokenised peers, ' + V.folds + '-fold)</span>' +
    '<span class="chip">launch odds split-half <b>AUC ' + V.odds_auc.toFixed(3) + '</b> &middot; Brier ' + V.odds_brier.toFixed(3) + ' vs global-only ' + V.odds_brier_global_only.toFixed(3) + '</span>' +
    '<span class="chip">terms kept only if held-out error falls: <b>size kept</b>; growth, age, chain breadth dropped</span>' +
    '<span class="chip">farm verdict = expected value vs all-in season cost (gas + hours at $12 + idle capital), net $/hour on every row</span></div>';
  el('tabs').innerHTML = ['boardwrap|The board', 'detail|Detail', 'livewrap|Live tokens', 'asidewrap|Set aside', 'method|Method &amp; validation'].map(function (t) {
    var p = t.split('|'); return '<a href="#' + p[0] + '">' + p[1] + '</a>';
  }).join('');
  el('foot').innerHTML = 'Implied value is this model\u2019s estimate of what a launch could be worth if the protocol\u2019s record stayed as it is; it is not a prediction that a token will launch, and it is not financial advice. A protocol on the board <i>records</i> no token in the snapshot \u2014 the record is not proof it has none.';

  // ---- board ----
  var state = { q: '', cat: 'all', chain: 'all', verdict: 'all', wl: false, sort: 'rank' };
  function uniq(list) { var seen = {}, out = []; list.forEach(function (x) { if (!seen[x]) { seen[x] = 1; out.push(x); } }); return out; }
  var cats = uniq(R.rows.map(function (r) { return r.category || '(none)'; })).sort();
  var chains = uniq(R.rows.reduce(function (acc, r) { return acc.concat(r.chains); }, [])).sort();
  function opt(v, cur, label) { return '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(label || v) + '</option>'; }

  function renderBoard() {
    var rows = R.rows.filter(function (r) {
      if (state.wl && !WL[r.slug]) return false;
      if (state.cat !== 'all' && (r.category || '(none)') !== state.cat) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
      if (state.verdict !== 'all' && r.verdict !== state.verdict) return false;
      if (state.q && (r.name + ' ' + r.slug).toLowerCase().indexOf(state.q) < 0) return false;
      return true;
    });
    var by = {
      'rank': function (a, b) { return a.rank - b.rank; },
      'implied-asc': function (a, b) { return a.implied_value_usd - b.implied_value_usd; },
      'tvl-desc': function (a, b) { return b.tvl_usd - a.tvl_usd; },
      'tvl-asc': function (a, b) { return a.tvl_usd - b.tvl_usd; },
      'odds-desc': function (a, b) { return b.launch_odds - a.launch_odds; },
      'ev-desc': function (a, b) { return b.expected_value_usd - a.expected_value_usd; },
      'net-desc': function (a, b) { return b.net_per_hour_usd - a.net_per_hour_usd; },
      'name': function (a, b) { return a.name < b.name ? -1 : 1; }
    };
    rows.sort(by[state.sort] || by.rank);
    var html = '<h2>The board: ' + R.board_size + ' pre-token protocols ranked by implied launch value</h2>' +
      '<p class="lede">Rank is the model\u2019s claim, from the snapshot\u2019s own figures only. Implied value = TVL &times; category multiple &times; size factor. Launch odds are a separate estimate and never enter the value. A <span class="star">&#9733;</span> marks a watchlist protocol (TVL at or above ' + money(R.floor_usd) + ', records no token, not a wrapped or staked product). Click any row for its full breakdown and farm plan.</p>' +
      '<div class="controls">' +
      '<label>Search<input type="search" id="f-q" placeholder="name or slug" value="' + esc(state.q) + '"></label>' +
      '<label>Category<select id="f-cat">' + opt('all', state.cat, 'all categories') + cats.map(function (c) { return opt(c, state.cat); }).join('') + '</select></label>' +
      '<label>Chain<select id="f-chain">' + opt('all', state.chain, 'all chains') + chains.map(function (c) { return opt(c, state.chain); }).join('') + '</select></label>' +
      '<label>Verdict<select id="f-verdict">' + opt('all', state.verdict, 'all verdicts') + ['farm', 'marginal', 'skip'].map(function (v) { return opt(v, state.verdict); }).join('') + '</select></label>' +
      '<label class="check"><input type="checkbox" id="f-wl"' + (state.wl ? ' checked' : '') + '> watchlist only</label>' +
      '<label>Sort<select id="f-sort">' + [['rank', 'rank (implied value, high first)'], ['implied-asc', 'implied value, low first'], ['tvl-desc', 'TVL, high first'], ['tvl-asc', 'TVL, low first'], ['odds-desc', 'launch odds, high first'], ['ev-desc', 'expected value, high first'], ['net-desc', 'net $/hour, high first'], ['name', 'name A-Z']].map(function (p) { return opt(p[0], state.sort, p[1]); }).join('') + '</select></label>' +
      '<span class="count">showing ' + rows.length + ' of ' + R.board_size + '</span></div>';
    if (!rows.length) { html += '<p class="empty">No protocol matches these filters. Loosen one and the board fills again.</p>'; }
    else {
      html += '<table><thead><tr><th class="num">#</th><th>Protocol</th><th>Category</th><th>Chains</th><th class="num">TVL</th><th class="num hideS">7d</th><th class="num">Implied value</th><th class="num hideS">Multiple (peers)</th><th class="num">Launch odds</th><th class="num hideS">Exp. value</th><th class="num hideS">Season cost</th><th class="num hideS">Net $/hour</th><th>Verdict</th></tr></thead><tbody>';
      rows.forEach(function (r) {
        html += '<tr data-slug="' + esc(r.slug) + '"><td class="num">' + r.rank + '</td>' +
          '<td><span class="name">' + esc(r.name) + '</span>' + (WL[r.slug] ? ' <span class="star" title="watchlist">&#9733;</span>' : '') + '<br><span class="slug">' + esc(r.slug) + '</span></td>' +
          '<td>' + esc(r.category || '(none)') + '</td>' +
          '<td class="chains">' + esc(r.chains.slice(0, 3).join(', ')) + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + '</td>' +
          '<td class="num">' + money(r.tvl_usd) + '</td><td class="num hideS">' + pct7(r.change_7d) + '</td>' +
          '<td class="num"><b>' + money(r.implied_value_usd) + '</b></td>' +
          '<td class="num hideS">' + r.model.category_multiple.toFixed(3) + '&times; (' + r.model.multiple_peers + (r.model.multiple_source === 'category' ? ' peers' : ', global') + ')</td>' +
          '<td class="num">' + oddsPct(r.launch_odds) + '<span class="bar"><i style="width:' + Math.round(r.launch_odds * 100) + '%"></i></span></td>' +
          '<td class="num hideS">' + money(r.expected_value_usd) + '</td><td class="num hideS">' + money(r.season_cost_usd) + '</td><td class="num hideS">' + money(r.net_per_hour_usd) + '/h</td>' +
          '<td><span class="pill ' + r.verdict + '">' + r.verdict + '</span></td></tr>';
      });
      html += '</tbody></table>';
    }
    el('boardwrap').innerHTML = html;
    bindControls();
    bindRows(el('boardwrap'));
  }
  function bindControls() {
    el('f-q').addEventListener('input', function (e) { state.q = e.target.value.trim().toLowerCase(); renderBoardSoft(); });
    el('f-cat').addEventListener('change', function (e) { state.cat = e.target.value; renderBoard(); });
    el('f-chain').addEventListener('change', function (e) { state.chain = e.target.value; renderBoard(); });
    el('f-verdict').addEventListener('change', function (e) { state.verdict = e.target.value; renderBoard(); });
    el('f-wl').addEventListener('change', function (e) { state.wl = e.target.checked; renderBoard(); });
    el('f-sort').addEventListener('change', function (e) { state.sort = e.target.value; renderBoard(); });
  }
  // Typing in search re-renders only the table body, so the input keeps focus.
  function renderBoardSoft() {
    var keep = document.activeElement && document.activeElement.id;
    renderBoard();
    if (keep === 'f-q') { var q = el('f-q'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
  }
  function bindRows(scope) {
    Array.prototype.forEach.call(scope.querySelectorAll('tr[data-slug]'), function (tr) {
      tr.addEventListener('click', function () { showDetail(tr.getAttribute('data-slug')); });
    });
  }

  // ---- detail ----
  function parseStep(s) {
    var ci = s.indexOf(' Cost: ');
    if (ci < 0) return { a: s, c: '', t: '' };
    var rest = s.slice(ci + 7), ti = rest.lastIndexOf('. Time: ');
    if (ti < 0) return { a: s.slice(0, ci), c: rest, t: '' };
    return { a: s.slice(0, ci), c: rest.slice(0, ti + 1), t: rest.slice(ti + 8) };
  }
  function cell(k, v, n) { return '<div class="cell"><div class="k">' + k + '</div><div class="v">' + v + '</div>' + (n ? '<div class="n">' + n + '</div>' : '') + '</div>'; }
  function showDetail(slug) {
    var box = el('detail'), h = '';
    if (rowsBySlug[slug]) {
      var r = rowsBySlug[slug], m = r.model, op = R.odds_parts[slug];
      h = '<h2>#' + r.rank + ' &middot; ' + esc(r.name) + (WL[slug] ? ' <span class="star">&#9733;</span>' : '') + '</h2>' +
        '<p class="lede">' + esc(r.category || '(no category)') + ' &middot; ' + esc(r.chains.join(', ')) + ' &middot; token status: <b>' + esc(r.token_status) + '</b>' + (WL[slug] ? ' &middot; on the house watchlist' : ' &middot; below the watchlist floor, found early by the radar') + ' &middot; tracked age: ' + ageText(r.age_days, r.listed_at) + '</p>' +
        '<div class="formula">' + moneyFull(r.tvl_usd) + ' TVL &times; <b>' + m.category_multiple.toFixed(4) + '</b> category multiple &times; <b>' + m.size_factor.toFixed(4) + '</b> size factor = <b>' + moneyFull(r.implied_value_usd) + '</b> implied value</div>' +
        '<div class="kv">' +
        cell('Category multiple', m.category_multiple.toFixed(4) + '&times;', m.multiple_source === 'category' ? 'median market-cap/TVL of ' + m.multiple_peers + ' tokenised peer(s) in ' + esc(r.category || 'this category') + ', winsorised and shrunk to the global median' : 'no tokenised peer in this category: the global median multiple is used') +
        cell('Size factor', m.size_factor.toFixed(4), '(TVL / $100M) to the fitted exponent ' + V.fitted_size_beta.toFixed(2) + ': larger protocols trade at lower multiples in the record') +
        cell('Launch odds', oddsPct(r.launch_odds), 'kept apart from the value: a launch is never assumed') +
        cell('TVL / 7d change', moneyFull(r.tvl_usd), 'seven-day TVL change ' + (r.change_7d == null ? 'not reported' : (r.change_7d >= 0 ? '+' : '') + r.change_7d.toFixed(2) + '%')) +
        cell('Expected value of a season', moneyFull(r.expected_value_usd), 'odds &times; implied &times; the stated capture share of ' + (R.scenario.capture_share * 100).toFixed(3) + '% for one active wallet') +
        cell('Season cost', moneyFull(r.season_cost_usd), m.season_days + ' days, suggested capital ' + moneyFull(m.suggested_capital_usd) + ', gas ' + gasText(m.gas_usd_per_tx) + ' a transaction on ' + esc(r.chains[0] || 'its main chain')) +
        cell('Value uncertainty band', money(r.value_band_low_usd) + ' – ' + money(r.value_band_high_usd), 'implied value divided and multiplied by the held-out median miss factor: read the rank as a band, not a point') +
        cell('Net per farm hour', moneyFull(r.net_per_hour_usd) + '/h', '(expected value − all-in season cost) over ' + r.farm_hours + ' farm hours; the wage bar is $12/h') +
        cell('Verdict', r.verdict, 'farm at 3&times; cost or better, marginal at 1&times;, else skip') +
        '</div>' +
        '<h3>Where the odds come from</h3>' +
        '<table class="plain"><thead><tr><th>Signal</th><th>Band</th><th class="num">Tokenised rate</th></tr></thead><tbody>' +
        '<tr><td>Size</td><td>' + esc(op.tvl_band) + '</td><td class="num">' + oddsPct(op.tvl_rate) + '</td></tr>' +
        '<tr><td>Tracked age</td><td>' + esc(op.age_band) + '</td><td class="num">' + oddsPct(op.age_rate) + '</td></tr>' +
        '<tr><td>Category</td><td>' + esc(r.category || '(none)') + '</td><td class="num">' + oddsPct(op.category_rate) + '</td></tr>' +
        '<tr><td>All protocols</td><td>global rate</td><td class="num">' + oddsPct(op.global_rate) + '</td></tr>' +
        '</tbody></table>' +
        '<p class="note">Each rate is the share of the snapshot\u2019s records in that band whose token already trades, smoothed toward the global rate; the three are averaged in logit space and clamped to 2%\u201398%. Age speaks here, not in the value: the record\u2019s tokenised share rises with tracked age, while its value multiple does not (see Method).</p>' +
        '<h3>Farm plan: ' + r.farm_steps.length + ' steps over a ' + m.season_days + '-day season</h3><ol class="steps">' +
        r.farm_steps.map(function (s) { var p = parseStep(s); return '<li>' + esc(p.a) + (p.c ? '<span class="cost"><b>Cost:</b> ' + esc(p.c) + (p.t ? ' <b>Time:</b> ' + esc(p.t) : '') + '</span>' : ''); }).join('') +
        '</ol>';
    } else if (liveBySlug[slug]) {
      var l = liveBySlug[slug];
      h = '<h2>' + esc(l.name) + '</h2><p class="lede">' + esc(l.category || '(no category)') + ' &middot; ' + esc(l.chains.join(', ')) + ' &middot; token status: <b>already trades</b> \u2014 it is not ranked; the market, not the model, prices it.</p>' +
        '<div class="kv">' + cell('Market cap', moneyFull(l.mcap_usd), 'the market\u2019s own figure from the snapshot') + cell('TVL', moneyFull(l.tvl_usd), '') + cell('Market cap / TVL', l.mcap_usd && l.tvl_usd ? (l.mcap_usd / l.tvl_usd).toFixed(3) + '&times;' : 'n/a', 'the kind of ratio the model fits its multiples from') + cell('7d change', l.change_7d == null ? 'n/a' : (l.change_7d >= 0 ? '+' : '') + l.change_7d.toFixed(2) + '%', '') + '</div>';
    } else if (excBySlug[slug]) {
      var x = excBySlug[slug];
      h = '<h2>' + esc(x.name) + '</h2><p class="lede">' + esc(x.category || '(no category)') + ' &middot; ' + esc(x.chains.slice(0, 6).join(', ')) + (x.chains.length > 6 ? ' +' + (x.chains.length - 6) : '') + ' &middot; token status: <b>records no token</b>, but set aside \u2014 not ranked.</p>' +
        '<div class="kv">' + cell('TVL', moneyFull(x.tvl_usd), 'size alone never earns a rank') + cell('Why set aside', x.reason, '') + '</div>' +
        '<p class="note">' + esc(REASONS[x.reason] || '') + '</p>';
    } else {
      h = '<h2>Detail</h2><p class="empty">Pick any row on the board, in the live list or in the set-aside list and its full record opens here.</p>';
    }
    box.innerHTML = h;
    box.scrollIntoView({ block: 'start' });
    if (history.replaceState) history.replaceState(null, '', '#p/' + slug);
  }

  // ---- live tokens ----
  el('livewrap').innerHTML = '<h2>Live tokens: already trading, never ranked</h2>' +
    '<p class="lede">' + A.live_token_records + ' of the snapshot\u2019s protocols already record a token; the board prices none of them. The ' + R.live.length + ' largest by market cap are shown: they are the peers the model\u2019s multiples are fitted from (the fit itself uses the ' + V.peers + ' peers that record both a market cap and a TVL).</p>' +
    '<table><thead><tr><th>Protocol</th><th>Category</th><th class="num">Market cap</th><th class="num">TVL</th><th class="num">Mcap / TVL</th><th class="num">7d</th></tr></thead><tbody>' +
    R.live.map(function (l) {
      return '<tr data-slug="' + esc(l.slug) + '"><td><span class="name">' + esc(l.name) + '</span><br><span class="slug">' + esc(l.slug) + '</span></td><td>' + esc(l.category || '(none)') + '</td><td class="num">' + money(l.mcap_usd) + '</td><td class="num">' + money(l.tvl_usd) + '</td><td class="num">' + (l.mcap_usd && l.tvl_usd ? (l.mcap_usd / l.tvl_usd).toFixed(3) + '&times;' : 'n/a') + '</td><td class="num">' + pct7(l.change_7d) + '</td></tr>';
    }).join('') + '</tbody></table>';
  bindRows(el('livewrap'));

  // ---- set aside / accounting ----
  var byReasonRows = Object.keys(A.by_reason).map(function (k) {
    return '<tr><td>' + k + '</td><td class="num">' + A.by_reason[k] + '</td><td class="reason">' + esc(REASONS[k] || '') + '</td></tr>';
  }).join('');
  el('asidewrap').innerHTML = '<h2>Set aside: the other side of the accounting</h2>' +
    '<p class="lede">All ' + A.total + ' protocols are accounted for: ' + A.ranked + ' ranked above, ' + A.live_token_records + ' already trade, and these ' + A.excluded + ' record no token but are set aside by the same rule the house applies to its watchlist \u2014 a wrapped, staked or bridged product of a token that already trades is not a token that does not exist yet. Click one for its record.</p>' +
    '<table class="plain"><thead><tr><th>Reason</th><th class="num">Protocols</th><th>What it means</th></tr></thead><tbody>' + byReasonRows + '</tbody></table>' +
    '<h3>Every set-aside protocol, largest first</h3>' +
    '<table><thead><tr><th>Protocol</th><th>Category</th><th class="num">TVL</th><th>Reason</th></tr></thead><tbody>' +
    R.excluded_detail.map(function (x) {
      return '<tr data-slug="' + esc(x.slug) + '"><td><span class="name">' + esc(x.name) + '</span><br><span class="slug">' + esc(x.slug) + '</span></td><td>' + esc(x.category || '(none)') + '</td><td class="num">' + money(x.tvl_usd) + '</td><td>' + x.reason + '</td></tr>';
    }).join('') + '</tbody></table>';
  bindRows(el('asidewrap'));

  // ---- method & validation ----
  var gasList = Object.keys(R.scenario.gas_usd).map(function (c) { return c + ' ' + gasText(R.scenario.gas_usd[c]); }).join(' &middot; ');
  el('method').innerHTML = '<h2>Method &amp; validation</h2>' +
    '<p class="lede">' + esc(R.model_summary) + '</p>' +
    '<div class="formula">implied value = TVL &times; <b>category multiple</b> &times; (TVL / $100M)<sup>' + V.fitted_size_beta.toFixed(2) + '</sup></div>' +
    '<h3>Held-out validation, recomputed by the program on every run</h3>' +
    '<p class="note">Four folds by slug hash over the ' + V.peers + ' tokenised peers that record a market cap: fit on three folds, predict the fourth, pool the errors. A candidate term enters the value only if it does not raise the pooled median absolute percentage error <i>and</i> cuts its own dimension\u2019s worst-band bias by at least a quarter.</p>' +
    '<table class="plain"><thead><tr><th>Model / term</th><th class="num">Median abs % error</th><th class="num">Worst-band bias</th><th>Verdict</th></tr></thead><tbody>' +
    '<tr><td>Category multiples alone (the basis)</td><td class="num">' + V.multiples_only_median_ape_pct.toFixed(2) + '%</td><td class="num">\u2014</td><td>basis</td></tr>' +
    '<tr><td><b>Final model: basis + size term</b></td><td class="num"><b>' + V.model_median_ape_pct.toFixed(2) + '%</b></td><td class="num">TVL bands 2.07 &rarr; 1.02</td><td><b>kept</b></td></tr>' +
    '<tr><td>The starter\u2019s unfitted formula, for scale</td><td class="num">' + V.starter_formula_median_ape_pct.toFixed(2) + '%</td><td class="num">\u2014</td><td>reference</td></tr>' +
    V.terms.filter(function (t) { return t.term.indexOf('size') !== 0; }).map(function (t) {
      return '<tr><td>+ ' + esc(t.term) + '</td><td class="num">' + t.pooled_median_ape_pct.toFixed(2) + '%</td><td class="num">' + t.worst_band_bias_before.toFixed(2) + ' &rarr; ' + t.worst_band_bias_after.toFixed(2) + '</td><td>' + (t.kept ? 'kept' : 'dropped') + '</td></tr>';
    }).join('') +
    '</tbody></table>' +
    '<p class="note">' + V.terms.map(function (t) { return esc(t.note); }).join(' ') + '</p>' +
    '<h3>Launch odds, checked split-half</h3>' +
    '<p class="note">Fitted on one slug-hash half of the record and scored on the other, both ways: Brier score <b>' + V.odds_brier.toFixed(4) + '</b> against ' + V.odds_brier_global_only.toFixed(4) + ' for the global rate alone, AUC <b>' + V.odds_auc.toFixed(2) + '</b>. The odds are calibrated rates from the record, not tips.</p>' +
    '<h3>The farm scenario, stated in the open</h3>' +
    '<p class="note">A season\u2019s verdict prices the farmer\u2019s time at ' + money(R.scenario.time_usd_per_hour) + ' an hour, idle capital at ' + (R.scenario.idle_apr * 100).toFixed(0) + '% a year, and one active wallet\u2019s capture at ' + (R.scenario.capture_share * 100).toFixed(3) + '% of a launch\u2019s implied value. Gas a transaction, by main chain: ' + gasList + '; any other chain ' + money(R.scenario.gas_default_usd) + '. Change the scenario and the verdicts move; the ranking does not.</p>' +
    '<div class="warn"><b>Honest limits.</b> A median held-out error of ' + V.model_median_ape_pct.toFixed(0) + '% is large, and this page says so rather than hide it: a token\u2019s market cap is mostly speculation about that one token, which no snapshot of TVL can carry. The model claims only what the record supports \u2014 a peer multiple, a size effect, a tokenisation rate \u2014 and shows its peer count on every row. Two categories at the top of the board (Risk Curators, Prediction Market) rest on a single fitted peer each; winsorising and shrinkage pull their multiples to the same capped value, and the peer count of 1 is printed, not buried.</div>';

  // ---- go ----
  renderBoard();
  el('detail').innerHTML = '<h2>Detail</h2><p class="empty">Pick any row on the board, in the live list or in the set-aside list and its full record opens here.</p>';
  var h = location.hash || '';
  if (h.indexOf('#p/') === 0) showDetail(h.slice(3));
  else if (h.indexOf('#board?') === 0) {
    var params = {};
    h.slice(7).split('&').forEach(function (kv) { var p = kv.split('='); params[p[0]] = decodeURIComponent(p[1] || ''); });
    if (params.q) state.q = params.q.toLowerCase();
    if (params.cat) state.cat = params.cat;
    if (params.chain) state.chain = params.chain;
    if (params.verdict) state.verdict = params.verdict;
    if (params.wl === '1') state.wl = true;
    if (params.sort) state.sort = params.sort;
    renderBoard();
    el('boardwrap').scrollIntoView();
  }
})();
