/* Operations dashboard: reads the admin API with a bearer token held in memory for this tab only. */
(() => {
  'use strict';
  const root = document.getElementById('admin-root');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = p => (p < 0 ? '−' : '') + '£' + (Math.abs(p) / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const num = n => Number(n || 0).toLocaleString('en-GB');
  const date = s => new Date(s).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  let token = '', tab = 'overview', cache = {};
  const api = async (path, body) => {
    const res = await fetch('/api/admin/' + path, { method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + token, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(out.error || 'Request failed'), { status: res.status });
    return out;
  };
  const table = (heads, rows, empty = 'Nothing here yet.') => rows.length ? `<div class="scroll"><table><thead><tr>${heads.map(h => `<th${h.num ? ' class="num"' : ''}>${esc(h.t ?? h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td${heads[i].num ? ' class="num"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : `<p class="muted">${esc(empty)}</p>`;

  function login(msg) {
    root.innerHTML = `<form class="login"><p class="label">Trig &amp; Tarn · Operations</p><h1>Sign in</h1><div class="field"><label class="label" for="tok">Admin token</label><input id="tok" type="password" autocomplete="current-password" required></div>${msg ? `<p class="form-error">${esc(msg)}</p>` : ''}<button class="btn btn-block">Open dashboard</button><p class="hint">The token is the ADMIN_TOKEN secret set on the host. It is kept in memory only and never stored in the browser.</p></form>`;
    root.querySelector('form').addEventListener('submit', async e => { e.preventDefault(); token = root.querySelector('#tok').value.trim(); try { cache.overview = await api('overview'); shell(); } catch (ex) { login(ex.status === 401 ? 'That token was not accepted.' : ex.message); } });
  }

  const TABS = [['overview', 'Overview'], ['orders', 'Orders'], ['support', 'Support'], ['catalogue', 'Catalogue & supply'], ['pricing', 'Pricing'], ['viability', 'Viability'], ['research', 'Research'], ['plan', 'Decisions & tasks']];
  function shell() {
    const o = cache.overview;
    root.innerHTML = `<div class="adm"><div class="adm-top"><div><p class="label">Operations · ${esc(o.mode)} mode</p><h1>Trig &amp; Tarn</h1></div><a class="btn btn-ghost" href="/">View store</a></div>
      <div class="tabs" role="tablist">${TABS.map(([id, name]) => `<button role="tab" data-tab="${id}" aria-selected="${id === tab}">${name}${id === 'support' && o.openTickets ? `<span class="badge">${o.openTickets}</span>` : ''}${id === 'orders' && o.toFulfil ? `<span class="badge">${o.toFulfil}</span>` : ''}</button>`).join('')}</div><div id="view"></div></div>`;
    root.querySelector('.tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; shell(); } });
    render().catch(ex => { document.getElementById('view').innerHTML = `<p class="form-error">${esc(ex.message)}</p>`; });
  }

  function lineChart(daily) {
    if (daily.length < 2) return '<p class="muted">The daily chart appears once there are two days of visits.</p>';
    const W = 640, H = 200, L = 36, R = 12, T = 12, B = 26, max = Math.max(4, ...daily.map(d => d.visitors));
    const x = i => L + (i / (daily.length - 1)) * (W - L - R), y = v => T + (1 - v / max) * (H - T - B);
    const ticks = [0, .5, 1].map(f => Math.round(max * f));
    return `<div class="chart" data-chart='${esc(JSON.stringify(daily.map((d, i) => ({ x: x(i) / W, y: y(d.visitors) / H, t: `${d.day}: ${d.visitors} visitors, ${d.orders || 0} orders` }))))}'><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Daily visitors">
      ${ticks.map(t => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/><text class="axis" x="${L - 6}" y="${y(t) + 4}" text-anchor="end">${t}</text>`).join('')}
      <text class="axis" x="${L}" y="${H - 6}">${esc(daily[0].day.slice(5))}</text><text class="axis" x="${W - R}" y="${H - 6}" text-anchor="end">${esc(daily.at(-1).day.slice(5))}</text>
      <path class="line" d="M${daily.map((d, i) => `${x(i).toFixed(1)},${y(d.visitors).toFixed(1)}`).join('L')}"/>
      <line class="cross" y1="${T}" y2="${H - B}" hidden/><circle class="dot" r="5" hidden/></svg><div class="tip" hidden></div></div>`;
  }
  function wireCharts(el) {
    el.querySelectorAll('.chart[data-chart]').forEach(c => {
      const pts = JSON.parse(c.dataset.chart), svg = c.querySelector('svg'), tip = c.querySelector('.tip'), dot = c.querySelector('.dot'), cross = c.querySelector('.cross');
      const vb = svg.viewBox.baseVal;
      svg.addEventListener('pointermove', e => {
        const r = svg.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width;
        const p = pts.reduce((a, b) => Math.abs(b.x - fx) < Math.abs(a.x - fx) ? b : a);
        dot.setAttribute('cx', p.x * vb.width); dot.setAttribute('cy', p.y * vb.height); cross.setAttribute('x1', p.x * vb.width); cross.setAttribute('x2', p.x * vb.width);
        dot.hidden = cross.hidden = tip.hidden = false; dot.removeAttribute('hidden'); cross.removeAttribute('hidden');
        tip.textContent = p.t; tip.style.left = p.x * r.width + 'px'; tip.style.top = p.y * r.height + 'px';
      });
      svg.addEventListener('pointerleave', () => { tip.hidden = true; dot.setAttribute('hidden', ''); cross.setAttribute('hidden', ''); });
    });
  }

  async function render() {
    const view = document.getElementById('view');
    view.innerHTML = '<p class="muted">Loading…</p>';
    if (tab === 'overview') {
      const o = cache.overview = await api('overview'), top = o.funnel[0].n || 1;
      view.innerHTML = `${o.mode !== 'live' ? `<p class="notice"><b>The store is not live.</b> Figures below come from test activity. Real revenue and profit are zero.</p>` : ''}
      <div class="tiles">
        <div class="tile"><span class="label">Visitors · ${o.days} days</span><b>${num(o.visitors)}</b><small>Anonymous daily uniques</small></div>
        <div class="tile"><span class="label">Conversion</span><b>${o.conversionPct == null ? '—' : o.conversionPct + '%'}</b><small>Visitors who ordered${o.mode !== 'live' ? ' (test orders)' : ''}</small></div>
        <div class="tile"><span class="label">Real orders</span><b>${num(o.real.orders)}</b><small>${money(o.real.revenue_p)} revenue · ${num(o.test.orders)} test orders excluded</small></div>
        <div class="tile"><span class="label">Real profit</span><b>${money(o.real.profit_p)}</b><small>After ${money(o.real.supplier_cost_p)} print & post, ${money(o.real.card_fees_p)} card fees</small></div>
      </div>
      <div class="panels">
        <div class="panel"><h2>Where visitors drop off</h2><p class="sub">Each step counts visitors who reached it.</p><div class="funnel">${o.funnel.map((s, i) => `<div class="funnel-row" title="${esc(s.label)}: ${num(s.n)}"><span>${esc(s.label)}</span><div class="funnel-track"><div class="funnel-bar" style="width:${(s.n / top * 100).toFixed(1)}%"></div></div><span>${num(s.n)} <small>${i ? (o.funnel[i - 1].n ? Math.round(s.n / o.funnel[i - 1].n * 100) + '% of prev.' : '—') : ''}</small></span></div>`).join('')}</div></div>
        <div class="panel"><h2>Visitors per day</h2><p class="sub">Hover for the day's figures.</p>${lineChart(o.daily)}</div>
        <div class="panel"><h2>Where visitors come from</h2><p class="sub">First campaign tag or referring site seen that day.</p>${table(['Channel', { t: 'Visitors', num: 1 }, { t: 'Orders', num: 1 }, { t: 'Conv.', num: 1 }], o.channels.map(c => [esc(c.channel), num(c.visitors), num(c.orders), c.visitors ? (c.orders / c.visitors * 100).toFixed(1) + '%' : '—']), 'No visits recorded yet.')}</div>
        <div class="panel"><h2>What people searched for</h2><p class="sub">Searches on the prints page. Terms with no matching print are requests for new hills.</p>${table(['Search term', { t: 'Times', num: 1 }], o.searches.map(x => [esc(x.term), num(x.n)]), 'No searches yet.')}</div>
        <div class="panel"><h2>Prints by interest</h2><p class="sub">Last ${o.days} days.</p>${table(['Print', { t: 'Views', num: 1 }, { t: 'Added', num: 1 }, { t: 'Orders', num: 1 }], o.products.slice(0, 12).map(p => [esc(p.product), num(p.views), num(p.adds), num(p.orders)]), 'No product views recorded yet.')}</div>
      </div>`;
      wireCharts(view);
    }
    if (tab === 'orders') {
      const { orders } = await api('orders');
      view.innerHTML = `<div class="panel full"><h2>Orders</h2><p class="sub">Physical orders wait at “paid” until the payment has been paid out, then go to the print partner. Print files open the finished artwork for that line.</p>${table(['Order', 'Customer', 'Items', { t: 'Total', num: 1 }, 'Status', 'Move to'], orders.map(o => [
        `<b>${o.ref}</b><br><span class="muted">${date(o.created_at)}</span>${o.payment_mode === 'test' ? '<br><span class="pill warn">test</span>' : ''}`,
        `${esc(o.name)}<br><span class="muted">${esc(o.email)}</span>${o.address ? `<br><span class="muted">${esc([o.address.line1, o.address.city, o.address.postcode].join(', '))}</span>` : ''}`,
        o.items.map((l, i) => `${esc(l.name)} · ${esc(l.style)} · ${esc(l.cw)} · ${esc(l.formatName)} × ${l.qty}${l.personal ? `<br><i>“${esc(l.personal)}”</i>` : ''}<br><button class="link-btn" data-file="${o.ref}|${i}">Print file</button>`).join('<hr>'),
        money(o.total_p) + `<br><span class="muted">cost ${money(o.cost_p)}</span>`,
        `<span class="pill">${esc(o.status.replace('_', ' '))}</span>${o.tracking ? `<br><span class="muted">${esc(o.tracking)}</span>` : ''}`,
        o.next.map(s => `<button class="btn btn-ghost" data-move="${o.ref}|${s}">${esc(s.replace('_', ' '))}</button>`).join(' ') || '<span class="muted">—</span>',
      ]), 'No orders yet.')}</div>`;
      view.addEventListener('click', async e => {
        const mv = e.target.closest('[data-move]'), file = e.target.closest('[data-file]');
        if (mv) {
          const [ref, status] = mv.dataset.move.split('|'); let tracking = null;
          if (status === 'dispatched') tracking = prompt('Tracking number (optional)') || null;
          if (['cancelled', 'refunded'].includes(status) && !confirm(`Mark ${ref} as ${status}? This does not move money: refund in the payment dashboard first.`)) return;
          try { await api('orders/' + ref, { status, tracking }); render(); } catch (ex) { alert(ex.message); }
        }
        if (file) {
          const [ref, i] = file.dataset.file.split('|');
          const res = await fetch(`/api/admin/printfile?ref=${ref}&i=${i}`, { headers: { authorization: 'Bearer ' + token } });
          if (!res.ok) return alert('Could not build the print file.');
          window.open(URL.createObjectURL(new Blob([await res.text()], { type: 'image/svg+xml' })), '_blank');
        }
      }, { once: false });
    }
    if (tab === 'support') {
      const { tickets } = await api('tickets');
      view.innerHTML = `<div class="panel full"><h2>Support</h2><p class="sub">Replies are drafted automatically from the message and the order's status. Nothing is sent for you: check the draft, edit it, then send it from your own email.</p>${tickets.length ? tickets.map(t => `<div class="ticket" data-ref="${t.ref}"><div><p><b>${t.ref}</b> · ${esc(t.name || 'No name')} · <a href="mailto:${esc(t.email)}">${esc(t.email)}</a> · <span class="muted">${date(t.created_at)}</span></p><p><span class="pill ${t.status === 'open' ? 'warn' : 'good'}">${t.status}</span> <span class="pill">${esc((t.intent || 'other').replace(/_/g, ' '))} · ${Math.round((t.confidence || 0) * 100)}%</span>${t.order_ref ? ` <span class="pill">${esc(t.order_ref)}</span>` : ''}</p><blockquote>${esc(t.message)}</blockquote>${t.draft?.flags?.length ? `<ul class="flags">${t.draft.flags.map(f => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}</div>
        <div><label class="label" for="r-${t.ref}">${t.status === 'open' ? 'Drafted reply (edit before sending)' : 'Reply sent'}</label><textarea id="r-${t.ref}">${esc(t.reply || t.draft?.text || '')}</textarea><p style="margin-top:.6em"><button class="btn" data-mail>Open in email</button> <button class="btn btn-ghost" data-done>${t.status === 'open' ? 'Mark answered' : 'Reopen'}</button></p></div></div>`).join('') : '<p class="muted">No messages yet.</p>'}</div>`;
      view.addEventListener('click', async e => {
        const box = e.target.closest('.ticket'); if (!box) return;
        const t = tickets.find(x => x.ref === box.dataset.ref), text = box.querySelector('textarea').value;
        if (e.target.matches('[data-mail]')) location.href = `mailto:${t.email}?subject=${encodeURIComponent(`Your message to Trig & Tarn (${t.ref})`)}&body=${encodeURIComponent(text)}`;
        if (e.target.matches('[data-done]')) { await api('tickets/' + t.ref, { status: t.status === 'open' ? 'answered' : 'open', reply: text }); cache.overview = await api('overview'); shell(); }
      });
    }
    if (tab === 'catalogue') {
      const c = await api('catalog');
      view.innerHTML = `<p class="notice"><b>${esc(c.costStatus)}</b></p><div class="panels">
      <div class="panel full"><h2>Formats and unit economics</h2><p class="sub">Per single-item order, including the delivery charge and its cost.</p>${table(['Format', { t: 'Price', num: 1 }, { t: 'Customer pays', num: 1 }, { t: 'Print & post', num: 1 }, { t: 'Card fee', num: 1 }, { t: 'Contribution', num: 1 }, { t: 'Margin', num: 1 }], c.formats.map(f => [esc(f.name), money(f.price), money(f.revenue), money(f.cost), money(f.fee), `<b>${money(f.contribution)}</b>`, f.marginPct + '%']))}</div>
      <div class="panel full"><h2>Supply status</h2><p class="sub">Print-on-demand means there is no stock to count. What can go wrong is the supplier: price changes, a product withdrawn, slow dispatch.</p>${table(['Check', 'Status', 'Detail'], (c.supplier?.checks || []).map(k => [esc(k.name), `<span class="pill ${k.status === 'ok' ? 'good' : k.status === 'blocked' ? 'bad' : 'warn'}">${esc(k.status)}</span>`, esc(k.detail)]), 'No supplier checks recorded. Run: node automation/inventory.mjs')}</div>
      <div class="panel full"><h2>Catalogue</h2><p class="sub">Interest over the last 30 days and the data check for each drawing.</p>${table(['Print', 'Area', { t: 'Views', num: 1 }, { t: 'Added', num: 1 }, { t: 'Orders', num: 1 }, 'Advice', 'Data check'], c.products.map(p => [`<a href="/prints/${p.slug}/">${esc(p.name)}</a>`, esc(p.region), num(p.views), num(p.adds), num(p.orders), esc(p.advice), `<span class="pill ${p.qa === 'ok' ? 'good' : 'warn'}">${esc(p.qa)}</span> <span class="muted">${p.demDiff == null ? '' : (p.demDiff > 0 ? '+' : '') + p.demDiff + ' m'}</span>`]))}</div></div>`;
    }
    if (tab === 'pricing') {
      const p = await api('pricing');
      view.innerHTML = `<p class="notice"><b>${esc(p.costStatus)}</b> Recommendations are advice. Prices only change when catalog/config.json is edited and the site is rebuilt.</p><div class="panels">
      <div class="panel full"><h2>Price recommendations</h2>${table(['Format', { t: 'Now', num: 1 }, { t: 'Suggested', num: 1 }, 'Action', { t: 'Margin now → after', num: 1 }, 'Why'], p.recommendations.map(r => [esc(r.name), money(r.current), `<b>${money(r.recommended)}</b>`, `<span class="pill ${r.action === 'hold' ? 'good' : 'warn'}">${r.action}</span>`, `${r.now.marginPct}% → ${r.after.marginPct}%`, `<ul style="margin:0;padding-left:1.1em">${r.reasons.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`]))}</div>
      <div class="panel full"><h2>Competitor prices on file</h2><p class="sub">Updated by automation/competitor-monitor.mjs.</p>${table(['Seller', 'Product', { t: 'Latest price', num: 1 }, 'Seen', 'Note'], p.competitors.map(c => { const o = c.observations.at(-1); return [`<a href="${esc(c.url)}" rel="noopener noreferrer" target="_blank">${esc(c.name)}</a>`, esc(c.product), o.priceGBP == null ? '—' : money(o.priceGBP * 100), esc(o.date), esc(o.note)]; }))}</div></div>`;
    }
    if (tab === 'viability' || tab === 'research' || tab === 'plan') {
      const b = cache.business = cache.business || await api('business');
      const src = Object.fromEntries(b.sources.map(s => [s.id, s]));
      const cite = ids => (ids || []).map(i => src[i] ? `<a href="${esc(src[i].url)}" title="${esc(src[i].title)}" target="_blank" rel="noopener noreferrer">${i}</a>` : i).join(' ');
      if (tab === 'viability') {
        view.innerHTML = `<div class="panels"><div class="panel full"><h2>Can this reach £5,000 a month?</h2><p class="sub">A model, not a forecast. It uses unverified print costs and benchmark conversion rates. No sales have been made.</p>${table([{ t: 'Conversion' }, { t: 'Visitors needed per month for £5,000 profit', num: 1 }, { t: 'Orders at 10,000 visitors', num: 1 }, { t: 'Profit at 10,000 visitors', num: 1 }], b.scenarios.map(s => [s.conversionPct + '%', num(s.visitorsFor5k), num(s.at10kVisitors.orders), money(s.at10kVisitors.profitP)]))}
          <h3 style="margin-top:1.4em">Try your own numbers</h3><div class="calc"><div class="field"><label class="label" for="v-vis">Visitors / month</label><input id="v-vis" type="number" value="10000" min="0" step="500"></div><div class="field"><label class="label" for="v-cr">Conversion %</label><input id="v-cr" type="number" value="1.5" min="0" max="20" step="0.1"></div><div class="field"><label class="label" for="v-phys">Physical share %</label><input id="v-phys" type="number" value="70" min="0" max="100" step="5"></div><div class="field"><label class="label" for="v-fixed">Fixed costs £ / month</label><input id="v-fixed" type="number" value="0" min="0" step="1"></div></div><p id="v-out" class="notice"></p></div>
          <div class="panel full"><h2>Assumptions</h2>${table(['', 'Assumption', 'Value', 'Status', 'Basis and risk'], b.assumptions.map(a => [a.id, esc(a.name), esc(a.value), `<span class="pill ${/^verified/.test(a.status) ? 'good' : 'warn'}">${esc(a.status)}</span>`, esc(a.basis) + (a.risk ? `<br><span class="muted">Risk: ${esc(a.risk)}</span>` : '')]))}</div></div>`;
        const per = b.scenarios[0].at10kVisitors, a3c = per.contributionPerOrderP; // contribution at default mix; recompute for custom mix below
        const cat = await api('catalog'), a3 = cat.formats.find(f => f.id === 'a3'), dg = cat.formats.find(f => f.id === 'digital');
        const calc = () => { const g = id => Number(document.getElementById(id).value) || 0, ph = g('v-phys') / 100, orders = g('v-vis') * g('v-cr') / 100, profit = orders * (ph * a3.contribution + (1 - ph) * dg.contribution) - g('v-fixed') * 100;
          document.getElementById('v-out').innerHTML = `<b>${num(Math.round(orders))} orders</b> → about <b>${money(Math.round(profit))}</b> profit a month before tax (${money(Math.round(ph * a3.contribution + (1 - ph) * dg.contribution))} per order). ${profit >= 500000 ? 'This meets the £5,000 goal.' : `This is ${money(500000 - Math.round(profit))} short of the £5,000 goal.`}`; };
        view.querySelectorAll('.calc input').forEach(i => i.addEventListener('input', calc)); calc(); void a3c;
      }
      if (tab === 'research') view.innerHTML = `<div class="panel full"><h2>Product opportunities, ranked</h2><p class="sub">${b.opportunities.length} options scored on nine weighted criteria from web research on 2026-12-25. Source links open in a new tab.</p>${table([{ t: '#', num: 1 }, 'Opportunity', 'Model', { t: 'Score', num: 1 }, 'Confidence', 'Assessment', 'Sources'], b.opportunities.map((o, i) => [i + 1, `<b>${esc(o.name)}</b>`, esc(o.model), o.total, esc(o.confidence), esc(o.notes), cite(o.evidence)]))}</div>${b.trends ? `<div class="panel full" style="margin-top:1.2rem"><h2>Hills to add next</h2><p class="sub">From automation/trend-scan.mjs, ${esc(b.trends.generated)}.</p>${table(['Hill', { t: 'Score', num: 1 }, 'Signals'], b.trends.candidates.slice(0, 15).map(c => [esc(c.name), c.score, esc(c.signals.join('; '))]), 'No candidates yet.')}</div>` : ''}`;
      if (tab === 'plan') view.innerHTML = `<div class="panels">
        <div class="panel full"><h2>Outstanding tasks</h2>${table(['', 'Task', 'Owner', 'Status', 'Why it matters'], b.tasks.map(t => [t.id, esc(t.title), esc(t.owner), `<span class="pill ${t.status === 'done' ? 'good' : t.status === 'blocked' || t.blocksLaunch ? 'bad' : 'warn'}">${esc(t.status)}${t.blocksLaunch && t.status !== 'done' ? ' · blocks launch' : ''}</span>`, esc(t.why || '')]), 'No tasks.')}</div>
        <div class="panel full"><h2>Experiments</h2>${table(['', 'Question', 'Measure', 'Sample needed', 'Decision rule', 'Status'], b.experiments.map(e => [e.id, esc(e.question), esc(e.metric), esc(e.minSample), esc(e.decisionRule), `<span class="pill">${esc(e.status)}</span>`]))}<h3 style="margin-top:1.2em">Results</h3>${table(['', 'Date', 'Experiment', 'Finding'], b.results.map(r => [r.id, r.date, esc(r.experiment), esc(r.finding)]), 'No results yet: the store has had no real visitors.')}</div>
        <div class="panel full"><h2>Decisions</h2>${table(['', 'Decision', 'Why', 'Sources', 'Status'], b.decisions.map(d => [d.id, `<b>${esc(d.title)}</b><br>${esc(d.decision)}`, esc(d.why), cite(d.evidence), `<span class="pill">${esc(d.status)}</span>`]))}</div></div>`;
    }
  }
  login();
})();
