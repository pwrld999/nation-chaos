/* Trig & Tarn storefront. No framework, no cookies. The basket lives in localStorage (strictly necessary for a shop to work). */
(() => {
  'use strict';
  const cfg = JSON.parse(document.getElementById('tt-config').textContent);
  const page = document.body.dataset.page;
  const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const money = p => '£' + (p % 100 === 0 ? String(p / 100) : (p / 100).toFixed(2));
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = id => cfg.formats.find(f => f.id === id);
  const params = new URLSearchParams(location.search);

  // ---- analytics beacon (cookieless; the server derives an anonymous daily visitor number)
  const track = (type, extra = {}) => {
    const body = JSON.stringify({ type, path: location.pathname, referrer: document.referrer, utm_source: params.get('utm_source'), utm_medium: params.get('utm_medium'), utm_campaign: params.get('utm_campaign'), ...extra });
    try { navigator.sendBeacon ? navigator.sendBeacon('/api/events', new Blob([body], { type: 'application/json' })) : fetch('/api/events', { method: 'POST', body, headers: { 'content-type': 'application/json' }, keepalive: true }); } catch {}
  };
  if (page !== 'admin') track('pageview');

  // ---- basket
  const KEY = 'tt-basket-v1';
  const basket = {
    read() { try { const b = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(b) ? b.filter(i => fmt(i.format)) : []; } catch { return []; } },
    write(items) { try { localStorage.setItem(KEY, JSON.stringify(items)); } catch {} basket.badge(); },
    add(item) {
      const items = basket.read(), same = items.find(i => ['slug', 'style', 'cw', 'format', 'personal'].every(k => i[k] === item[k]));
      if (same) same.qty = Math.min(10, same.qty + 1); else items.push({ ...item, qty: 1 });
      basket.write(items);
    },
    totals(items) {
      const subtotal = items.reduce((a, i) => a + fmt(i.format).price * i.qty, 0), ships = items.some(i => fmt(i.format).ship);
      const shipping = ships && subtotal < cfg.shipping.freeOver ? cfg.shipping.flat : 0;
      return { subtotal, shipping, total: subtotal + shipping, ships };
    },
    badge() { const n = basket.read().reduce((a, i) => a + i.qty, 0); $$('[data-basket-count]').forEach(el => { el.textContent = n; el.hidden = n === 0; }); },
  };
  basket.badge();
  const lineHtml = (i, editable) => `<div class="line" data-i="${i._i}">
    <img src="/art/thumb/${esc(i.slug)}.svg" alt="" width="76" height="107">
    <div><h3><a href="/prints/${esc(i.slug)}/">${esc(i.name)}</a></h3>
      <p>${esc(cfg.styles[i.style])} · ${esc(cfg.colourways[i.cw].name)} · ${esc(fmt(i.format).name)}</p>
      ${i.personal ? `<p class="personal">“${esc(i.personal)}”</p>` : ''}
      ${editable ? `<p><button class="link-btn" data-remove>Remove</button></p>` : `<p>Qty ${i.qty}</p>`}</div>
    <div class="line-end"><b>${money(fmt(i.format).price * i.qty)}</b>${editable ? `<span class="qty"><button type="button" data-dec aria-label="Decrease quantity">−</button><span>${i.qty}</span><button type="button" data-inc aria-label="Increase quantity">+</button></span>` : ''}</div></div>`;
  const totalsHtml = t => `<div class="totals"><div><span>Subtotal</span><span>${money(t.subtotal)}</span></div>
    <div><span>Delivery</span><span>${!t.ships ? 'Not needed' : t.shipping ? money(t.shipping) : 'Free'}</span></div>
    <div class="grand"><span>Total</span><span>${money(t.total)}</span></div></div>`;

  async function post(url, data) {
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || 'Something went wrong. Please try again.');
    return out;
  }
  const showError = (el, msg) => { el.textContent = msg; el.hidden = false; el.scrollIntoView({ block: 'center', behavior: 'smooth' }); };

  // ---- collection: filter, search and sort pre-rendered cards
  if (page === 'collection') {
    const form = $('#filters'), grid = $('#grid'), cards = $$('.card', grid), count = $('#result-count'), empty = $('#empty');
    for (const [k, v] of params) if (form.elements[k]) form.elements[k].value = v;
    const apply = () => {
      const f = Object.fromEntries(new FormData(form)), q = (f.q || '').trim().toLowerCase();
      const [lo, hi] = f.height ? f.height.split('-').map(Number) : [0, 1e5];
      let shown = 0;
      for (const c of cards) {
        const d = c.dataset, h = Number(d.height);
        const ok = (!q || d.name.includes(q)) && (!f.country || d.country === f.country) && (!f.region || d.region === f.region) && (!f.list || d.classes.split('|').includes(f.list)) && h >= lo && h < hi;
        c.hidden = !ok; if (ok) shown++;
      }
      const key = { height: c => -Number(c.dataset.height), az: c => c.dataset.name, north: c => -Number(c.dataset.lat) }[f.sort || 'height'];
      [...cards].sort((a, b) => (key(a) > key(b)) - (key(a) < key(b))).forEach(c => grid.appendChild(c));
      count.textContent = `${shown} ${shown === 1 ? 'print' : 'prints'}`;
      empty.hidden = shown > 0; grid.hidden = shown === 0;
      const qs = new URLSearchParams(Object.entries(f).filter(([k, v]) => v && !(k === 'sort' && v === 'height'))).toString();
      history.replaceState(null, '', qs ? `?${qs}` : location.pathname);
    };
    let timer;
    form.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { apply(); if (form.elements.q.value.trim().length > 2) track('search', { product: form.elements.q.value.trim().slice(0, 60) }); }, 200); });
    form.addEventListener('submit', e => e.preventDefault());
    $('#clear-filters').addEventListener('click', () => { form.reset(); apply(); });
    apply();
  }

  // ---- product page: live artwork, options, add to basket
  if (page === 'product') {
    const data = JSON.parse($('#product-data').textContent), poster = $('#poster'), form = $('#buy');
    const cache = { ridgeline: null }; // the default view is already in the page
    track('product_view', { product: data.slug });
    const state = () => Object.fromEntries(new FormData(form));
    const paint = () => {
      const s = state(), svg = $('svg', poster), cw = cfg.colourways[s.cw];
      if (!svg) return;
      for (const k of ['bg', 'ink', 'accent', 'soft']) svg.style.setProperty(`--tt-${k}`, cw[k]);
      const t = $('[data-tt="personal"]', svg); if (t) t.textContent = s.personal || '';
      $('#cw-name').textContent = cw.name;
      const f = fmt(s.format);
      $('#price').textContent = money(f.price);
      $('#price-note').textContent = f.ship ? `+ ${money(cfg.shipping.flat)} UK delivery, free over ${money(cfg.shipping.freeOver)}` : 'Instant download · no delivery charge';
      $('#personal-count').textContent = (s.personal || '').length;
    };
    const setStyle = async style => {
      if (!cache.ridgeline) cache.ridgeline = poster.innerHTML;
      if (!cache[style]) {
        poster.classList.add('loading');
        try { const r = await fetch(`/art/${data.slug}-${style}.svg`); if (!r.ok) throw 0; cache[style] = await r.text(); }
        catch { poster.classList.remove('loading'); return; }
      }
      poster.innerHTML = cache[style]; poster.classList.remove('loading'); paint();
    };
    form.addEventListener('change', e => { if (e.target.name === 'style') setStyle(e.target.value); else paint(); });
    form.addEventListener('input', e => { if (e.target.name === 'personal') paint(); });
    $$('[data-fill]', form).forEach(b => b.addEventListener('click', () => { form.elements.personal.value = b.dataset.fill; paint(); form.elements.personal.focus(); }));
    form.addEventListener('submit', e => {
      e.preventDefault();
      const s = state();
      basket.add({ slug: data.slug, name: data.name, style: s.style, cw: s.cw, format: s.format, personal: (s.personal || '').trim() });
      track('add_to_basket', { product: data.slug });
      const a = $('#added'); a.hidden = false;
    });
    if (data.kind !== 'list' && params.get('view') === 'contour') { form.elements.style.value = 'contour'; setStyle('contour'); }
    paint();
  }

  // ---- basket page
  if (page === 'basket') {
    const root = $('#basket-root');
    const render = () => {
      const items = basket.read().map((i, n) => ({ ...i, _i: n }));
      if (!items.length) { root.innerHTML = `<div class="empty"><h2>Your basket is empty</h2><p>Pick a hill and we'll draw it.</p><p><a class="btn btn-accent" href="/prints/">Browse the prints</a></p></div>`; return; }
      root.innerHTML = `<div>${items.map(i => lineHtml(i, true)).join('')}</div><div>${totalsHtml(basket.totals(items))}<p class="hint">Delivery to UK addresses. Each print is made to order.</p><p><a class="btn btn-accent btn-block" href="/checkout/">Checkout</a></p></div>`;
    };
    root.addEventListener('click', e => {
      const line = e.target.closest('.line'); if (!line) return;
      const items = basket.read(), i = Number(line.dataset.i);
      if (e.target.matches('[data-remove]')) items.splice(i, 1);
      else if (e.target.matches('[data-inc]')) items[i].qty = Math.min(10, items[i].qty + 1);
      else if (e.target.matches('[data-dec]')) { if (--items[i].qty < 1) items.splice(i, 1); }
      else return;
      basket.write(items); render();
    });
    render();
  }

  // ---- checkout
  if (page === 'checkout') {
    const items = basket.read().map((i, n) => ({ ...i, _i: n })), form = $('#checkout-form'), err = $('#checkout-error'), btn = $('#place-order');
    if (!items.length) { location.replace('/basket/'); return; }
    const t = basket.totals(items);
    $('#checkout-summary').innerHTML = `<h2>Your order</h2>${items.map(i => lineHtml(i, false)).join('')}${totalsHtml(t)}`;
    if (!t.ships) $('#address-fields').hidden = true;
    track('begin_checkout', { product: items[0].slug });
    form.addEventListener('submit', async e => {
      e.preventDefault(); err.hidden = true;
      const f = Object.fromEntries(new FormData(form));
      btn.disabled = true; const label = btn.textContent; btn.textContent = 'Placing order…';
      try {
        const out = await post('/api/orders', { items: items.map(({ slug, style, cw, format, personal, qty }) => ({ slug, style, cw, format, personal, qty })), customer: f, agree: f.agree === 'on' });
        if (out.test || !/stripe\.com/.test(out.redirect)) basket.write([]);
        location.href = out.redirect;
      } catch (ex) { showError(err, ex.message); btn.disabled = false; btn.textContent = label; }
    });
  }

  // ---- order status + downloads
  if (page === 'order') {
    const root = $('#order-root'), lookup = $('#lookup'), ref = params.get('ref'), token = params.get('t');
    const STATUS = { pending_payment: 'Awaiting payment', paid: 'Paid · queued for printing', paid_test: 'Test order', in_production: 'Being printed', dispatched: 'Dispatched', delivered: 'Delivered', fulfilled: 'Complete', cancelled: 'Cancelled', refunded: 'Refunded' };
    const date = s => new Date(s).toLocaleString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    const savePng = async (url, name, btn) => {
      const label = btn.textContent; btn.disabled = true; btn.textContent = 'Preparing…';
      try {
        const svg = await (await fetch(url)).text();
        const img = new Image(); img.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
        await img.decode();
        let blob = null;
        for (const [w, h] of [[3508, 4961], [2480, 3508]]) { // A3 then A4 at 300 dpi, for devices with small canvas limits
          const c = document.createElement('canvas'); c.width = w; c.height = h;
          const ctx = c.getContext('2d'); if (!ctx) continue;
          ctx.drawImage(img, 0, 0, w, h);
          blob = await new Promise(r => c.toBlob(r, 'image/png'));
          if (blob && blob.size > 50000) break;
        }
        if (!blob) throw 0;
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
      } catch { alert("Sorry, this device couldn't make the PNG. The vector file prints at any size, or try on a computer."); }
      btn.disabled = false; btn.textContent = label;
    };
    if (!ref || !token) { root.innerHTML = '<p>Enter your order reference and email to see your order.</p>'; lookup.hidden = false; }
    else fetch(`/api/orders/${encodeURIComponent(ref)}?t=${encodeURIComponent(token)}`).then(async r => {
      const o = await r.json(); if (!r.ok) throw new Error(o.error);
      $('#order-title').textContent = `Order ${o.ref}`;
      root.innerHTML = `<p><span class="status-pill">${esc(STATUS[o.status] || o.status)}</span></p>
        ${o.test ? `<p class="notice"><b>This was a test order.</b> No payment was taken and nothing will be printed or posted. Downloads carry a preview mark.</p>` : `<p>Thank you, ${esc(o.name.split(' ')[0])}. Bookmark this page to check progress.</p>`}
        <div class="checkout"><div><h2>What you ordered</h2>${o.items.map((l, i) => `<div class="line"><img src="/art/thumb/${esc(l.slug)}.svg" alt="" width="76" height="107"><div><h3>${esc(l.name)}</h3><p>${esc(cfg.styles[l.style])} · ${esc(cfg.colourways[l.cw].name)} · ${esc(l.formatName)} × ${l.qty}</p>${l.personal ? `<p class="personal">“${esc(l.personal)}”</p>` : ''}
          ${o.downloads.includes(i) ? `<p class="downloads"><a class="btn" href="/api/download?ref=${o.ref}&t=${token}&i=${i}">Download vector file</a><button class="btn btn-ghost" type="button" data-png="${i}" data-name="trig-and-tarn-${esc(l.slug)}.png">Save as PNG (A3, 300 dpi)</button></p>` : ''}</div><div class="line-end"><b>${money(l.unit_p * l.qty)}</b></div></div>`).join('')}
          ${totalsHtml({ subtotal: o.subtotal_p, shipping: o.shipping_p, total: o.total_p, ships: Boolean(o.address) })}
          ${o.address ? `<h2 style="margin-top:1.5em">Delivering to</h2><p>${[o.name, o.address.line1, o.address.line2, o.address.city, o.address.postcode].filter(Boolean).map(esc).join('<br>')}</p>` : ''}
          ${o.tracking ? `<p><b>Tracking:</b> ${esc(o.tracking)}</p>` : ''}</div>
        <aside><h2>Progress</h2><ol class="timeline">${o.timeline.map(e => `<li><b>${esc(STATUS[e.status] || e.status)}</b><br><span class="hint">${date(e.at)}${e.note ? ' · ' + esc(e.note) : ''}</span></li>`).join('')}</ol><p class="hint">Something not right? <a href="/help/#contact">Contact us</a> and quote ${o.ref}.</p></aside></div>`;
      root.addEventListener('click', e => { const b = e.target.closest('[data-png]'); if (b) savePng(`/api/download?ref=${o.ref}&t=${token}&i=${b.dataset.png}`, b.dataset.name, b); });
    }).catch(ex => { root.innerHTML = `<p class="form-error">${esc(ex.message || 'Order not found.')}</p>`; lookup.hidden = false; });
    $('#lookup-form').addEventListener('submit', async e => {
      e.preventDefault(); const err = $('#lookup-error'); err.hidden = true;
      try { location.href = (await post('/api/orders/lookup', Object.fromEntries(new FormData(e.target)))).redirect; } catch (ex) { showError(err, ex.message); }
    });
  }

  // ---- help: contact form
  if (page === 'help') {
    const form = $('#support-form'), err = $('#support-error'), ok = $('#support-ok');
    form.addEventListener('submit', async e => {
      e.preventDefault(); err.hidden = true;
      const btn = $('button[type=submit]', form); btn.disabled = true;
      try {
        const out = await post('/api/support', Object.fromEntries(new FormData(form)));
        form.reset(); ok.textContent = `Thanks. Your message is with us (reference ${out.ref}). We reply by email, usually within two working days.`; ok.hidden = false;
      } catch (ex) { showError(err, ex.message); }
      btn.disabled = false;
    });
  }
})();
