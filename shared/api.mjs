// Storefront API. Platform-neutral: takes a Web Request plus an env {DB (D1 interface), ASSETS, ADMIN_TOKEN, STRIPE_*}
// and returns a Web Response. Runs unchanged on Cloudflare Pages Functions and on the local Node dev server.
import catalog from './catalog.gen.mjs';
import business from './bizdb.gen.mjs';
import fontCss from './fonts.gen.mjs';
import { COLOURWAYS, STYLES } from '../art/render.mjs';
import { recommendPrices, unitEconomics, viabilityModel, visitorsNeeded } from './pricing.mjs';
import { draftReply } from './support.mjs';

const cfg = catalog.config;
const lists = catalog.lists || []; // tick-list posters: one fixed style each, and possibly fewer formats than a hill print
const STYLE_NAMES = { ...STYLES, ...Object.fromEntries(lists.map(l => [l.style, 'Tick-list poster'])) };
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });
const bad = (msg, status = 400) => json({ error: msg }, status);
const now = () => new Date().toISOString();
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}$/i;
const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|monitor|curl|wget|python-requests/i;
export const PAID = ['paid', 'in_production', 'dispatched', 'delivered', 'fulfilled'];
export const STATUSES = ['pending_payment', 'paid', 'paid_test', 'in_production', 'dispatched', 'delivered', 'fulfilled', 'cancelled', 'refunded'];
const NEXT = { pending_payment: ['paid', 'cancelled'], paid: ['in_production', 'fulfilled', 'cancelled', 'refunded'], paid_test: ['cancelled'], in_production: ['dispatched', 'refunded'], dispatched: ['delivered', 'refunded'], delivered: ['refunded'], fulfilled: ['refunded'], cancelled: [], refunded: [] };

function rand(len, alphabet) {
  const b = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(b, x => alphabet[x % alphabet.length]).join('');
}
const hex = buf => Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
async function sha256(s) { return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))); }
export async function hmacHex(secret, msg) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(msg)));
}
function safeEqual(a, b) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }

/** Daily-rotating anonymous visitor id. The IP address is hashed with a salt that is deleted after a day and is never stored. */
async function visitorId(request, env) {
  const day = now().slice(0, 10), key = `salt:${day}`;
  let salt = await env.DB.prepare('SELECT value FROM kv WHERE key = ?').bind(key).first('value');
  if (!salt) {
    salt = rand(32, 'abcdefghijklmnopqrstuvwxyz0123456789');
    await env.DB.prepare('INSERT OR IGNORE INTO kv (key, value) VALUES (?, ?)').bind(key, salt).run();
    await env.DB.prepare("DELETE FROM kv WHERE key LIKE 'salt:%' AND key < ?").bind(key).run();
    salt = await env.DB.prepare('SELECT value FROM kv WHERE key = ?').bind(key).first('value');
  }
  const ip = request.headers.get('cf-connecting-ip') || (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'local';
  return (await sha256(`${salt}|${ip}|${request.headers.get('user-agent') || ''}`)).slice(0, 16);
}
async function track(env, visitor, e) {
  await env.DB.prepare('INSERT INTO events (at, day, visitor, type, path, product, ref_domain, utm_source, utm_medium, utm_campaign, value_p) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
    .bind(now(), now().slice(0, 10), visitor, e.type, e.path ?? null, e.product ?? null, e.ref_domain ?? null, e.utm_source ?? null, e.utm_medium ?? null, e.utm_campaign ?? null, e.value_p ?? null).run();
}

/** Validate a basket against the catalogue and price it. The client never supplies prices. */
export function priceBasket(items) {
  if (!Array.isArray(items) || items.length === 0 || items.length > 20) throw new Error('Your basket is empty.');
  const lines = items.map(it => {
    const list = lists.find(l => l.slug === it.slug), product = list || catalog.products.find(p => p.slug === it.slug);
    const format = cfg.formats.find(f => f.id === it.format);
    const styleOk = list ? it.style === list.style : Object.hasOwn(STYLES, it.style), formatOk = format && (!list || list.formats.includes(format.id));
    if (!product || !formatOk || !styleOk || !Object.hasOwn(COLOURWAYS, it.cw)) throw new Error('One of the items in your basket is no longer available.');
    const qty = Math.floor(Number(it.qty));
    if (!(qty >= 1 && qty <= 10)) throw new Error('Quantity must be between 1 and 10.');
    return { slug: product.slug, name: product.name, style: it.style, cw: it.cw, format: format.id, formatName: format.name, personal: clean(it.personal, cfg.personalMax), qty, unit_p: format.price, cost_p: format.cost, ship: format.ship };
  });
  const subtotal = lines.reduce((a, l) => a + l.unit_p * l.qty, 0);
  const needsShipping = lines.some(l => l.ship);
  const shipping = needsShipping && subtotal < cfg.shipping.freeOver ? cfg.shipping.flat : 0;
  const cost = lines.reduce((a, l) => a + l.cost_p * l.qty, 0) + (needsShipping ? cfg.shipping.supplierCost : 0);
  return { lines, subtotal, shipping, total: subtotal + shipping, cost, needsShipping };
}

async function createOrder(request, env) {
  const body = await request.json().catch(() => null);
  if (!body) return bad('Invalid request.');
  let basket;
  try { basket = priceBasket(body.items); } catch (e) { return bad(e.message); }
  const c = body.customer || {};
  const email = clean(c.email, 200).toLowerCase(), name = clean(c.name, 100);
  if (!EMAIL.test(email)) return bad('Please enter a valid email address.');
  if (name.length < 2) return bad('Please enter your name.');
  if (!body.agree) return bad('Please confirm you have read the made-to-order terms.');
  let address = null;
  if (basket.needsShipping) {
    address = { line1: clean(c.line1, 120), line2: clean(c.line2, 120), city: clean(c.city, 80), postcode: clean(c.postcode, 10).toUpperCase(), country: 'GB' };
    if (address.line1.length < 3 || address.city.length < 2) return bad('Please enter your delivery address.');
    if (!POSTCODE.test(address.postcode)) return bad('Please enter a valid UK postcode. We currently deliver to UK addresses only.');
  }
  const visitor = await visitorId(request, env);
  const today = await env.DB.prepare('SELECT COUNT(*) AS n FROM orders WHERE visitor = ? AND created_at >= ?').bind(visitor, now().slice(0, 10)).first('n');
  if (today >= 20) return bad('Too many orders from this device today. Please contact us.', 429);
  // Attribute the order to the channel that first brought this (anonymous, same-day) visitor in.
  const src = await env.DB.prepare('SELECT utm_source, utm_medium, utm_campaign, ref_domain FROM events WHERE visitor = ? AND day = ? AND (utm_source IS NOT NULL OR ref_domain IS NOT NULL) ORDER BY id LIMIT 1').bind(visitor, now().slice(0, 10)).first();
  const ref = 'TT-' + rand(6, '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'), token = rand(32, '0123456789abcdef'), at = now();
  const stripeOn = Boolean(env.STRIPE_SECRET_KEY);
  const status = stripeOn ? 'pending_payment' : 'paid_test';
  await env.DB.prepare('INSERT INTO orders (ref, token, created_at, updated_at, email, name, address_json, items_json, subtotal_p, shipping_p, total_p, cost_p, status, payment_mode, utm_source, visitor) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind(ref, token, at, at, email, name, address ? JSON.stringify(address) : null, JSON.stringify(basket.lines), basket.subtotal, basket.shipping, basket.total, basket.cost, status, stripeOn ? 'stripe' : 'test', src?.utm_source ?? src?.ref_domain ?? null, visitor).run();
  await env.DB.prepare('INSERT INTO order_events (order_ref, at, status, note) VALUES (?,?,?,?)').bind(ref, at, status, stripeOn ? 'Order created; awaiting payment.' : 'Test order: no payment taken.').run();
  await track(env, visitor, { type: 'purchase', path: '/checkout/', utm_source: src?.utm_source ?? null, utm_medium: src?.utm_medium ?? null, utm_campaign: src?.utm_campaign ?? null, ref_domain: src?.ref_domain ?? null, value_p: basket.total, product: basket.lines[0].slug });
  const origin = new URL(request.url).origin, orderUrl = `${origin}/order/?ref=${ref}&t=${token}`;
  if (stripeOn) {
    try { return json({ ref, redirect: await stripeCheckout(env, { ref, email, basket, orderUrl, origin }) }); }
    catch (e) { return bad('Payment could not be started. You have not been charged. Please try again.', 502); }
  }
  return json({ ref, redirect: orderUrl, test: true });
}

async function stripeCheckout(env, { ref, email, basket, orderUrl, origin }) {
  const p = new URLSearchParams({ mode: 'payment', success_url: orderUrl, cancel_url: `${origin}/basket/`, customer_email: email, client_reference_id: ref, 'metadata[ref]': ref });
  basket.lines.forEach((l, i) => {
    p.set(`line_items[${i}][quantity]`, String(l.qty));
    p.set(`line_items[${i}][price_data][currency]`, 'gbp');
    p.set(`line_items[${i}][price_data][unit_amount]`, String(l.unit_p));
    p.set(`line_items[${i}][price_data][product_data][name]`, `${l.name} — ${STYLE_NAMES[l.style]}, ${COLOURWAYS[l.cw].name}, ${l.formatName}`);
  });
  if (basket.shipping) {
    p.set('shipping_options[0][shipping_rate_data][type]', 'fixed_amount');
    p.set('shipping_options[0][shipping_rate_data][display_name]', 'UK tracked delivery');
    p.set('shipping_options[0][shipping_rate_data][fixed_amount][amount]', String(basket.shipping));
    p.set('shipping_options[0][shipping_rate_data][fixed_amount][currency]', 'gbp');
  }
  const res = await fetch('https://api.stripe.com/v1/checkout/sessions', { method: 'POST', headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, 'content-type': 'application/x-www-form-urlencoded' }, body: p });
  const data = await res.json();
  if (!res.ok || !data.url) throw new Error(data.error?.message || 'stripe error');
  return data.url;
}

export async function verifyStripeSignature(payload, header, secret, toleranceSec = 300, nowSec = Math.floor(Date.now() / 1000)) {
  const parts = Object.fromEntries(String(header || '').split(',').map(kv => kv.split('=')));
  if (!parts.t || !parts.v1) return false;
  if (Math.abs(nowSec - Number(parts.t)) > toleranceSec) return false;
  return safeEqual(await hmacHex(secret, `${parts.t}.${payload}`), parts.v1);
}
async function stripeWebhook(request, env) {
  if (!env.STRIPE_WEBHOOK_SECRET) return bad('Stripe is not configured.', 503);
  const payload = await request.text();
  if (!await verifyStripeSignature(payload, request.headers.get('stripe-signature'), env.STRIPE_WEBHOOK_SECRET)) return bad('Bad signature.', 400);
  const event = JSON.parse(payload);
  if (event.type === 'checkout.session.completed' && event.data.object.payment_status === 'paid') {
    const ref = event.data.object.client_reference_id;
    const order = await env.DB.prepare('SELECT * FROM orders WHERE ref = ?').bind(ref).first();
    if (order && order.status === 'pending_payment' && event.data.object.amount_total === order.total_p) {
      const allDigital = JSON.parse(order.items_json).every(l => !l.ship);
      await setStatus(env, ref, allDigital ? 'fulfilled' : 'paid', 'Payment confirmed by Stripe.', { payment_ref: event.data.object.payment_intent });
    }
  }
  return json({ received: true });
}

async function setStatus(env, ref, status, note, extra = {}) {
  const at = now(), sets = ['status = ?', 'updated_at = ?'], vals = [status, at];
  for (const k of ['payment_ref', 'supplier_ref', 'tracking']) if (extra[k] != null) { sets.push(`${k} = ?`); vals.push(extra[k]); }
  await env.DB.prepare(`UPDATE orders SET ${sets.join(', ')} WHERE ref = ?`).bind(...vals, ref).run();
  await env.DB.prepare('INSERT INTO order_events (order_ref, at, status, note) VALUES (?,?,?,?)').bind(ref, at, status, note || null).run();
}

function publicOrder(o, events) {
  const items = JSON.parse(o.items_json);
  return { ref: o.ref, created_at: o.created_at, status: o.status, test: o.payment_mode === 'test', name: o.name, items, subtotal_p: o.subtotal_p, shipping_p: o.shipping_p, total_p: o.total_p, tracking: o.tracking, address: o.address_json ? JSON.parse(o.address_json) : null,
    downloads: [...PAID, 'paid_test'].includes(o.status) ? items.map((l, i) => l.format === 'digital' ? i : null).filter(i => i !== null) : [],
    timeline: events.map(e => ({ at: e.at, status: e.status, note: e.note })) };
}
async function getOrder(request, env, ref) {
  const t = new URL(request.url).searchParams.get('t') || '';
  const o = await env.DB.prepare('SELECT * FROM orders WHERE ref = ?').bind(ref).first();
  if (!o || !safeEqual(o.token, t)) return bad('Order not found. Check the link in your confirmation.', 404);
  const ev = await env.DB.prepare('SELECT at, status, note FROM order_events WHERE order_ref = ? ORDER BY id').bind(ref).all();
  return json(publicOrder(o, ev.results));
}
async function lookupOrder(request, env) {
  const b = await request.json().catch(() => ({}));
  const o = await env.DB.prepare('SELECT ref, token, email FROM orders WHERE ref = ?').bind(clean(b.ref, 12).toUpperCase()).first();
  if (!o || o.email !== clean(b.email, 200).toLowerCase()) return bad("We couldn't find an order with that reference and email.", 404);
  return json({ redirect: `/order/?ref=${o.ref}&t=${o.token}` });
}

/** Build the deliverable: a self-contained vector file with fonts embedded, chosen colourway and the personal line. */
export async function masterSvg(request, env, line, { watermark }) {
  const res = await env.ASSETS.fetch(new URL(`/art/${line.slug}-${line.style}.svg`, request.url));
  if (!res.ok) throw new Error('artwork missing');
  let svg = await res.text();
  const cw = COLOURWAYS[line.cw];
  svg = svg.replace(/style="--tt-bg:[^"]*"/, `style="--tt-bg:${cw.bg};--tt-ink:${cw.ink};--tt-accent:${cw.accent};--tt-soft:${cw.soft}"`);
  const personal = clean(line.personal, cfg.personalMax).replace(/&/g, '&amp;');
  svg = svg.replace(/(<text class="tt-personal"[^>]*>)[^<]*(<\/text>)/, `$1${personal}$2`);
  if (!watermark) svg = svg.replace(/<g data-tt="wm">.*?<\/g>/s, '');
  const isList = lists.some(l => l.slug === line.slug);
  const credit = isList ? '<desc>Drawn by Trig &amp; Tarn. Hill names, heights and positions from the Database of British and Irish Hills (Creative Commons Attribution), as reproduced on English Wikipedia (CC BY-SA 4.0). Coastline from Natural Earth (public domain). Not for navigation.</desc>' : '<desc>Drawn by Trig &amp; Tarn from Terrain Tiles (Mapzen, Registry of Open Data on AWS). United Kingdom terrain data © Environment Agency copyright and/or database right 2015, Open Government Licence v3.0. Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers. SRTM terrain data courtesy of the U.S. Geological Survey. Not for navigation.</desc>';
  return svg.replace(/<style>/, `${credit}<style>${fontCss}`);
}
async function download(request, env, admin = false) {
  const q = new URL(request.url).searchParams, ref = q.get('ref') || '', i = Number(q.get('i'));
  const o = await env.DB.prepare('SELECT * FROM orders WHERE ref = ?').bind(ref).first();
  if (!o || (!admin && !safeEqual(o.token, q.get('t') || ''))) return bad('Not found.', 404);
  const line = JSON.parse(o.items_json)[i];
  if (!line) return bad('Not found.', 404);
  if (!admin && (line.format !== 'digital' || ![...PAID, 'paid_test'].includes(o.status))) return bad('This download is not available.', 403);
  const svg = await masterSvg(request, env, line, { watermark: !PAID.includes(o.status) });
  return new Response(svg, { headers: { 'content-type': 'image/svg+xml; charset=utf-8', 'content-disposition': `attachment; filename="trig-and-tarn-${line.slug}-${line.style}-${o.ref}.svg"`, 'cache-control': 'private, no-store' } });
}

async function createTicket(request, env) {
  const b = await request.json().catch(() => null);
  if (!b) return bad('Invalid request.');
  if (b.website) return json({ ref: 'OK' }); // honeypot field: silently drop bots
  const email = clean(b.email, 200).toLowerCase(), message = String(b.message ?? '').replace(/[\u0000-\u0008\u000b-\u001f<>]/g, ' ').trim().slice(0, 4000);
  if (!EMAIL.test(email)) return bad('Please enter a valid email address.');
  if (message.length < 10) return bad('Please tell us a little more so we can help.');
  const visitor = await visitorId(request, env);
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM events WHERE visitor = ? AND type = 'support' AND day = ?").bind(visitor, now().slice(0, 10)).first('n');
  if (n >= 10) return bad('Too many messages today. Please email us instead.', 429);
  const orderRef = clean(b.order_ref, 12).toUpperCase() || (message.toUpperCase().match(/TT-[2-9A-Z]{6}/) || [])[0] || null;
  const order = orderRef ? await env.DB.prepare('SELECT ref, status, tracking, email FROM orders WHERE ref = ?').bind(orderRef).first() : null;
  // Only use order details in the draft when the email matches, so a guessed reference reveals nothing.
  const d = draftReply({ name: clean(b.name, 100), message, order: order && order.email === email ? order : null, cfg });
  const ref = 'TK-' + rand(6, '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'), at = now();
  await env.DB.prepare('INSERT INTO tickets (ref, created_at, updated_at, email, name, order_ref, message, intent, confidence, draft_reply, status) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
    .bind(ref, at, at, email, clean(b.name, 100) || null, orderRef, message, d.intent, d.confidence, JSON.stringify({ text: d.draft, flags: d.flags }), 'open').run();
  await track(env, visitor, { type: 'support', path: '/help/' });
  return json({ ref });
}

async function collectEvent(request, env) {
  if (BOT.test(request.headers.get('user-agent') || '')) return new Response(null, { status: 204 });
  const b = await request.json().catch(() => null);
  const types = ['pageview', 'product_view', 'add_to_basket', 'begin_checkout', 'search', 'outbound'];
  if (!b || !types.includes(b.type)) return new Response(null, { status: 204 });
  const visitor = await visitorId(request, env);
  let ref_domain = null;
  try { const h = new URL(b.referrer).hostname.replace(/^www\./, ''); if (h && h !== new URL(request.url).hostname.replace(/^www\./, '')) ref_domain = h.slice(0, 80); } catch {}
  await track(env, visitor, { type: b.type, path: clean(b.path, 200), product: clean(b.product, 60) || null, ref_domain, utm_source: clean(b.utm_source, 60) || null, utm_medium: clean(b.utm_medium, 60) || null, utm_campaign: clean(b.utm_campaign, 80) || null });
  return new Response(null, { status: 204 });
}

// ---------- admin ----------
function isAdmin(request, env) {
  const h = request.headers.get('authorization') || '';
  return Boolean(env.ADMIN_TOKEN) && env.ADMIN_TOKEN.length >= 16 && safeEqual(h, `Bearer ${env.ADMIN_TOKEN}`);
}
const all = async (env, sql, ...args) => (await env.DB.prepare(sql).bind(...args).all()).results;

export async function overview(env, days = 30) {
  const since = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  const funnelRows = await all(env, 'SELECT type, COUNT(DISTINCT visitor || day) AS visitors, COUNT(*) AS events FROM events WHERE day >= ? GROUP BY type', since);
  const f = Object.fromEntries(funnelRows.map(r => [r.type, r]));
  const visitors = await env.DB.prepare('SELECT COUNT(DISTINCT visitor || day) AS n FROM events WHERE day >= ?').bind(since).first('n');
  const step = t => f[t]?.visitors ?? 0;
  const funnel = [['Visited', visitors], ['Viewed a print', step('product_view')], ['Added to basket', step('add_to_basket')], ['Started checkout', step('begin_checkout')], ['Ordered', step('purchase')]].map(([label, n]) => ({ label, n }));
  const daily = await all(env, "SELECT day, COUNT(DISTINCT visitor) AS visitors, SUM(type = 'purchase') AS orders FROM events WHERE day >= ? GROUP BY day ORDER BY day", since);
  const products = await all(env, "SELECT product, SUM(type = 'product_view') AS views, SUM(type = 'add_to_basket') AS adds, SUM(type = 'purchase') AS orders FROM events WHERE day >= ? AND product IS NOT NULL AND type IN ('product_view','add_to_basket','purchase') GROUP BY product ORDER BY views DESC LIMIT 40", since);
  // First-touch attribution: each anonymous visitor-day belongs to the first campaign tag or referring site seen that day.
  const channels = await all(env, `WITH ft AS (SELECT e.visitor, e.day, MAX(e.type = 'purchase') AS ordered,
      (SELECT COALESCE(x.utm_source, x.ref_domain) FROM events x WHERE x.visitor = e.visitor AND x.day = e.day AND (x.utm_source IS NOT NULL OR x.ref_domain IS NOT NULL) ORDER BY x.id LIMIT 1) AS ch
      FROM events e WHERE e.day >= ? GROUP BY e.visitor, e.day)
    SELECT COALESCE(ch, 'direct / unknown') AS channel, COUNT(*) AS visitors, SUM(ordered) AS orders FROM ft GROUP BY channel ORDER BY visitors DESC LIMIT 15`, since);
  const searches = await all(env, "SELECT LOWER(product) AS term, COUNT(*) AS n FROM events WHERE day >= ? AND type = 'search' AND product IS NOT NULL GROUP BY term ORDER BY n DESC LIMIT 20", since);
  const money = await env.DB.prepare(`SELECT payment_mode, COUNT(*) AS orders, COALESCE(SUM(total_p),0) AS revenue_p, COALESCE(SUM(cost_p),0) AS cost_p FROM orders WHERE created_at >= ? AND status NOT IN ('cancelled','refunded','pending_payment') GROUP BY payment_mode`).bind(since).all();
  const m = Object.fromEntries(money.results.map(r => [r.payment_mode, r]));
  const live = m.stripe || { orders: 0, revenue_p: 0, cost_p: 0 }, test = m.test || { orders: 0, revenue_p: 0, cost_p: 0 };
  const fees = live.orders ? Math.round(live.revenue_p * cfg.fees.cardPct / 100) + live.orders * cfg.fees.cardFixed : 0;
  const openTickets = await env.DB.prepare("SELECT COUNT(*) AS n FROM tickets WHERE status = 'open'").first('n');
  const toFulfil = await env.DB.prepare("SELECT COUNT(*) AS n FROM orders WHERE status IN ('paid','in_production')").first('n');
  return { days, since, mode: cfg.mode, visitors, funnel, conversionPct: visitors ? Math.round((step('purchase') / visitors) * 10000) / 100 : null, daily, products, channels, searches,
    real: { orders: live.orders, revenue_p: live.revenue_p, supplier_cost_p: live.cost_p, card_fees_p: fees, profit_p: live.revenue_p - live.cost_p - fees },
    test: { orders: test.orders, value_p: test.revenue_p }, openTickets, toFulfil };
}

async function admin(request, env, path) {
  const url = new URL(request.url), method = request.method;
  if (path === 'overview') return json(await overview(env, Math.min(365, Number(url.searchParams.get('days')) || 30)));
  if (path === 'orders' && method === 'GET') {
    const rows = await all(env, 'SELECT ref, created_at, updated_at, email, name, address_json, items_json, subtotal_p, shipping_p, total_p, cost_p, status, payment_mode, supplier_ref, tracking, utm_source FROM orders ORDER BY id DESC LIMIT 200');
    return json({ orders: rows.map(o => ({ ...o, items: JSON.parse(o.items_json), address: o.address_json ? JSON.parse(o.address_json) : null, items_json: undefined, address_json: undefined, next: NEXT[o.status] })) });
  }
  let m;
  if ((m = path.match(/^orders\/(TT-[A-Z0-9]{6})$/)) && method === 'POST') {
    const b = await request.json().catch(() => ({}));
    const o = await env.DB.prepare('SELECT status FROM orders WHERE ref = ?').bind(m[1]).first();
    if (!o) return bad('No such order.', 404);
    if (!NEXT[o.status].includes(b.status)) return bad(`An order that is "${o.status}" cannot move to "${b.status}".`);
    await setStatus(env, m[1], b.status, clean(b.note, 300) || 'Updated in dashboard.', { supplier_ref: b.supplier_ref ? clean(b.supplier_ref, 60) : null, tracking: b.tracking ? clean(b.tracking, 60) : null });
    return json({ ok: true });
  }
  if (path === 'tickets' && method === 'GET') {
    const rows = await all(env, "SELECT * FROM tickets ORDER BY status = 'open' DESC, id DESC LIMIT 200");
    return json({ tickets: rows.map(t => ({ ...t, draft: t.draft_reply ? JSON.parse(t.draft_reply) : null, draft_reply: undefined })) });
  }
  if ((m = path.match(/^tickets\/(TK-[A-Z0-9]{6})$/)) && method === 'POST') {
    const b = await request.json().catch(() => ({}));
    if (!['open', 'answered', 'closed'].includes(b.status)) return bad('Bad status.');
    await env.DB.prepare('UPDATE tickets SET status = ?, reply = COALESCE(?, reply), updated_at = ? WHERE ref = ?').bind(b.status, b.reply ? String(b.reply).slice(0, 5000) : null, now(), m[1]).run();
    return json({ ok: true });
  }
  if (path === 'pricing') {
    const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    const views = await env.DB.prepare("SELECT COUNT(*) AS n FROM events WHERE type = 'product_view' AND day >= ?").bind(since).first('n');
    const orders = await all(env, "SELECT items_json FROM orders WHERE created_at >= ? AND status NOT IN ('cancelled','refunded','pending_payment')", since);
    const stats = Object.fromEntries(cfg.formats.map(f => [f.id, { views, orders: 0 }]));
    for (const o of orders) for (const l of JSON.parse(o.items_json)) stats[l.format].orders += l.qty;
    return json({ recommendations: recommendPrices(cfg, business.competitors, stats), competitors: business.competitors, costStatus: cfg.costStatus });
  }
  if (path === 'catalog') {
    const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    const perf = Object.fromEntries((await all(env, "SELECT product, SUM(type = 'product_view') AS views, SUM(type = 'add_to_basket') AS adds, SUM(type = 'purchase') AS orders FROM events WHERE day >= ? AND product IS NOT NULL GROUP BY product", since)).map(r => [r.product, r]));
    const qa = Object.fromEntries((business.terrainCheck?.report || []).map(r => [r.slug, r]));
    return json({
      formats: cfg.formats.map(f => ({ ...f, ...unitEconomics(f, cfg) })), costStatus: cfg.costStatus, supplier: business.supplier,
      products: [...catalog.products, ...lists].map(p => {
        const s = perf[p.slug] || { views: 0, adds: 0, orders: 0 };
        let advice = 'Keep';
        if (s.views >= 150 && s.orders === 0) advice = 'Review: seen often, never bought';
        else if (s.views >= 50 && s.orders / s.views >= 0.04) advice = 'Promote: converts well';
        else if (s.views < 10) advice = 'Not enough traffic to judge';
        return { slug: p.slug, name: p.name, region: p.region, views: s.views, adds: s.adds, orders: s.orders, advice, qa: qa[p.slug]?.flag ?? (p.count ? (p.checked ? 'ok' : 'check list data') : 'unknown'), demDiff: qa[p.slug]?.diff ?? null };
      }),
    });
  }
  if (path === 'business') {
    const scenarios = [1, 1.5, 3].map(cr => ({ conversionPct: cr, visitorsFor5k: visitorsNeeded(cfg, 500000, cr), at10kVisitors: viabilityModel(cfg, { visitors: 10000, conversionPct: cr }) }));
    return json({ ...business, scenarios });
  }
  if (path === 'printfile') return download(request, env, true);
  if (path === 'export') {
    const table = url.searchParams.get('table');
    if (!['orders', 'tickets', 'events', 'order_events'].includes(table)) return bad('Unknown table.');
    const since = url.searchParams.get('since') || '0000';
    const col = table === 'events' || table === 'order_events' ? 'at' : 'created_at';
    return json({ rows: await all(env, `SELECT * FROM ${table} WHERE ${col} >= ? ORDER BY id LIMIT 20000`, since) });
  }
  return bad('Not found.', 404);
}

export async function handle(request, env) {
  const url = new URL(request.url), path = url.pathname.replace(/^\/api\//, '').replace(/\/$/, ''), method = request.method;
  try {
    if (path === 'health') return json({ ok: true, mode: cfg.mode, stripe: Boolean(env.STRIPE_SECRET_KEY) });
    if (path === 'events' && method === 'POST') return await collectEvent(request, env);
    if (path === 'orders' && method === 'POST') return await createOrder(request, env);
    if (path === 'orders/lookup' && method === 'POST') return await lookupOrder(request, env);
    const m = path.match(/^orders\/(TT-[A-Z0-9]{6})$/);
    if (m && method === 'GET') return await getOrder(request, env, m[1]);
    if (path === 'download' && method === 'GET') return await download(request, env);
    if (path === 'support' && method === 'POST') return await createTicket(request, env);
    if (path === 'stripe/webhook' && method === 'POST') return await stripeWebhook(request, env);
    if (path.startsWith('admin/')) {
      if (!isAdmin(request, env)) return bad('Unauthorised.', 401);
      return await admin(request, env, path.slice(6));
    }
    return bad('Not found.', 404);
  } catch (e) {
    console.error('api error', path, e);
    return bad('Something went wrong on our side. Please try again.', 500);
  }
}
