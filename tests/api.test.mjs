import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { openDb } from '../server/d1-shim.mjs';

const root = new URL('..', import.meta.url).pathname;
if (!existsSync(root + 'shared/catalog.gen.mjs')) execFileSync('node', [root + 'scripts/build.mjs']);
const { handle, priceBasket, verifyStripeSignature, hmacHex } = await import('../shared/api.mjs');

const ADMIN = 'test-admin-token-0123456789';
const art = '<svg xmlns="http://www.w3.org/2000/svg" style="--tt-bg:#fff;--tt-ink:#000;--tt-accent:#f00;--tt-soft:#888"><style>.x{}</style><g data-tt="wm"><text>PREVIEW</text></g><text class="tt-personal" data-tt="personal" x="1" y="1"></text></svg>';
const mkEnv = (extra = {}) => ({ DB: openDb(), ADMIN_TOKEN: ADMIN, ASSETS: { fetch: async () => new Response(art) }, ...extra });
const call = (env, path, { method = 'GET', body, headers = {}, ip = '203.0.113.5' } = {}) => handle(new Request('http://shop.test' + path, { method, headers: { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 test', 'x-forwarded-for': ip, ...headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), env);
const item = (o = {}) => ({ slug: 'ben-nevis', style: 'ridgeline', cw: 'ink', format: 'a3', personal: 'Summited 14 June 2026', qty: 1, ...o });
const customer = { email: 'Anna@Example.com', name: 'Anna Smith', line1: '1 High Street', city: 'Keswick', postcode: 'ca12 5aa' };
const admin = { authorization: `Bearer ${ADMIN}` };

test('basket pricing is server-side and enforces shipping rules', () => {
  const one = priceBasket([item()]);
  assert.deepEqual([one.subtotal, one.shipping, one.total], [2600, 395, 2995]);
  assert.equal(priceBasket([item({ format: 'a2' }), item({ format: 'a4' })]).shipping, 0, 'free delivery over £45');
  const dig = priceBasket([item({ format: 'digital', qty: 2 })]);
  assert.deepEqual([dig.total, dig.shipping, dig.needsShipping, dig.cost], [1400, 0, false, 0]);
  assert.throws(() => priceBasket([item({ slug: 'everest' })]));
  assert.throws(() => priceBasket([item({ qty: 0 })]));
  assert.throws(() => priceBasket([item({ qty: 99 })]));
  assert.throws(() => priceBasket([]));
  assert.equal(priceBasket([item({ personal: '<script>alert(1)</script>' + 'x'.repeat(100) })]).lines[0].personal.length, 60);
  assert.ok(!priceBasket([item({ personal: '<b>hi</b>' })]).lines[0].personal.includes('<'));
});

test('built site has the gift guides and area pages, each listing real prints', async () => {
  const { readFileSync } = await import('node:fs');
  for (const [path, mustLink] of [['guides/gifts-for-munro-baggers', '/prints/ben-nevis/'], ['guides/three-peaks-challenge-gifts', '/prints/whernside/'], ['guides/wainwright-completion-gifts', '/prints/catbells/'], ['areas/lake-district', '/prints/helvellyn/'], ['areas/eryri-snowdonia', '/prints/tryfan/'], ['areas/scottish-highlands-and-islands', '/prints/suilven/'], ['areas/yorkshire-dales-and-peak-district', '/prints/mam-tor/']]) {
    const html = readFileSync(`${root}dist/${path}/index.html`, 'utf8');
    assert.ok(html.includes(`href="${mustLink}"`), `${path} links ${mustLink}`);
    assert.ok(readFileSync(`${root}dist/sitemap.xml`, 'utf8').includes(`/${path}/`), `${path} is in the sitemap`);
  }
  assert.ok(!readFileSync(`${root}dist/guides/wainwright-completion-gifts/index.html`, 'utf8').includes('/prints/ben-nevis/"><'), 'Wainwright guide lists only Wainwrights');
  assert.match(readFileSync(`${root}dist/credits/index.html`, 'utf8'), /Environment Agency copyright and\/or database right 2015/);
});

test('order flow: create, read with token, lookup, download, admin transitions', async () => {
  const env = mkEnv();
  let r = await call(env, '/api/orders', { method: 'POST', body: { items: [item(), item({ format: 'digital', cw: 'night' })], customer, agree: true } });
  assert.equal(r.status, 200);
  const { ref, redirect, test: isTest } = await r.json();
  assert.match(ref, /^TT-[2-9A-Z]{6}$/); assert.equal(isTest, true);
  const token = new URL(redirect).searchParams.get('t');

  r = await call(env, `/api/orders/${ref}?t=${token}`);
  const o = await r.json();
  assert.equal(o.status, 'paid_test'); assert.equal(o.total_p, 2600 + 700 + 395); assert.deepEqual(o.downloads, [1]);
  assert.equal(o.address.postcode, 'CA12 5AA'); assert.ok(!('email' in o) && !('token' in o));
  assert.equal((await call(env, `/api/orders/${ref}?t=wrong`)).status, 404);
  assert.equal((await call(env, `/api/orders/${ref}`)).status, 404);

  r = await call(env, '/api/orders/lookup', { method: 'POST', body: { ref: ref.toLowerCase(), email: 'anna@example.com' } });
  assert.equal(r.status, 200);
  assert.equal((await call(env, '/api/orders/lookup', { method: 'POST', body: { ref, email: 'other@example.com' } })).status, 404);

  r = await call(env, `/api/download?ref=${ref}&t=${token}&i=1`);
  assert.equal(r.status, 200);
  const svg = await r.text();
  assert.ok(svg.includes('--tt-bg:#16233A'), 'colourway applied');
  assert.ok(svg.includes('@font-face'), 'fonts embedded');
  assert.ok(svg.includes('data-tt="wm"'), 'test orders keep the preview mark');
  assert.match(svg, /<desc>[^<]*Environment Agency[^<]*Copernicus[^<]*<\/desc>/, 'data credit travels with the delivered file');
  assert.equal((await call(env, `/api/download?ref=${ref}&t=${token}&i=0`)).status, 403, 'physical lines are not downloadable');
  assert.equal((await call(env, `/api/download?ref=${ref}&t=bad&i=1`)).status, 404);

  assert.equal((await call(env, '/api/admin/orders')).status, 401);
  assert.equal((await call(env, '/api/admin/orders', { headers: { authorization: 'Bearer nope' } })).status, 401);
  const list = await (await call(env, '/api/admin/orders', { headers: admin })).json();
  assert.equal(list.orders.length, 1); assert.deepEqual(list.orders[0].next, ['cancelled']);
  assert.equal((await call(env, `/api/admin/orders/${ref}`, { method: 'POST', headers: admin, body: { status: 'dispatched' } })).status, 400, 'illegal transition refused');
  assert.equal((await call(env, `/api/admin/orders/${ref}`, { method: 'POST', headers: admin, body: { status: 'cancelled' } })).status, 200);
  assert.equal((await (await call(env, `/api/orders/${ref}?t=${token}`)).json()).status, 'cancelled');
  const pf = await call(env, `/api/admin/printfile?ref=${ref}&i=0`, { headers: admin });
  assert.equal(pf.status, 200); assert.match(await pf.text(), />Summited 14 June 2026</);
});

test('order validation messages', async () => {
  const env = mkEnv(), post = body => call(env, '/api/orders', { method: 'POST', body });
  const msg = async body => (await (await post(body)).json()).error;
  assert.match(await msg({ items: [], customer, agree: true }), /basket is empty/);
  assert.match(await msg({ items: [item()], customer: { ...customer, email: 'nope' }, agree: true }), /valid email/);
  assert.match(await msg({ items: [item()], customer: { ...customer, postcode: '90210' }, agree: true }), /UK postcode/);
  assert.match(await msg({ items: [item()], customer, agree: false }), /made-to-order terms/);
  assert.equal((await post({ items: [item({ format: 'digital' })], customer: { email: 'a@b.co', name: 'Al B' }, agree: true })).status, 200, 'digital needs no address');
  assert.equal((await call(env, '/api/orders', { method: 'POST', body: '{not json' })).status, 400);
});

test('admin token must be configured and strong', async () => {
  assert.equal((await call(mkEnv({ ADMIN_TOKEN: '' }), '/api/admin/overview', { headers: { authorization: 'Bearer ' } })).status, 401);
  assert.equal((await call(mkEnv({ ADMIN_TOKEN: 'short' }), '/api/admin/overview', { headers: { authorization: 'Bearer short' } })).status, 401);
});

test('analytics: cookieless funnel, bots ignored, channel attribution carries to the order', async () => {
  const env = mkEnv(), ev = (b, o) => call(env, '/api/events', { method: 'POST', body: b, ...o });
  await ev({ type: 'pageview', path: '/', referrer: 'https://www.pinterest.co.uk/pin/1', utm_source: 'pinterest', utm_medium: 'social' });
  await ev({ type: 'product_view', path: '/prints/ben-nevis/', product: 'ben-nevis' });
  await ev({ type: 'add_to_basket', product: 'ben-nevis' });
  await ev({ type: 'begin_checkout', product: 'ben-nevis' });
  await ev({ type: 'pageview', path: '/' }, { ip: '198.51.100.9' });
  await ev({ type: 'pageview', path: '/' }, { headers: { 'user-agent': 'Googlebot/2.1' } });
  await ev({ type: 'made_up', path: '/' });
  await call(env, '/api/orders', { method: 'POST', body: { items: [item()], customer, agree: true } });
  const o = await (await call(env, '/api/admin/overview', { headers: admin })).json();
  assert.equal(o.visitors, 2);
  assert.deepEqual(o.funnel.map(s => s.n), [2, 1, 1, 1, 1]);
  assert.equal(o.conversionPct, 50);
  const pin = o.channels.find(c => c.channel === 'pinterest');
  assert.deepEqual([pin.visitors, pin.orders], [1, 1], 'order attributed to the campaign that brought the visitor');
  assert.equal(o.channels.find(c => c.channel === 'direct / unknown').visitors, 1, 'a visitor is counted in one channel only');
  assert.deepEqual([o.real.orders, o.real.profit_p, o.test.orders], [0, 0, 1], 'test orders never count as real revenue');
  const rows = await env.DB.prepare('SELECT * FROM events').all();
  assert.ok(rows.results.every(r => !JSON.stringify(r).includes('203.0.113.5')), 'no IP address stored');
  const orders = await (await call(env, '/api/admin/orders', { headers: admin })).json();
  assert.equal(orders.orders[0].utm_source, 'pinterest');
});

test('support: ticket stored with a drafted reply; order details only when the email matches', async () => {
  const env = mkEnv();
  const { ref } = await (await call(env, '/api/orders', { method: 'POST', body: { items: [item()], customer, agree: true } })).json();
  let r = await call(env, '/api/support', { method: 'POST', body: { name: 'Anna', email: 'anna@example.com', message: `Where is my order ${ref}? It has not arrived.` } });
  assert.equal(r.status, 200); assert.match((await r.json()).ref, /^TK-/);
  await call(env, '/api/support', { method: 'POST', body: { name: 'Eve', email: 'eve@example.com', order_ref: ref, message: 'Where is my order please, has it been dispatched?' } });
  assert.equal((await call(env, '/api/support', { method: 'POST', body: { email: 'x@y.zz', message: 'short' } })).status, 400);
  assert.equal((await (await call(env, '/api/support', { method: 'POST', body: { email: 'bot@spam.io', message: 'buy my seo services now', website: 'http://spam' } })).json()).ref, 'OK');
  const { tickets } = await (await call(env, '/api/admin/tickets', { headers: admin })).json();
  assert.equal(tickets.length, 2, 'honeypot submission dropped');
  const anna = tickets.find(t => t.email === 'anna@example.com'), eve = tickets.find(t => t.email === 'eve@example.com');
  assert.equal(anna.intent, 'where_is_order'); assert.ok(anna.draft.text.includes(ref));
  assert.ok(!eve.draft.text.includes('test order'), 'no order status leaked to a different email');
  await call(env, `/api/admin/tickets/${anna.ref}`, { method: 'POST', headers: admin, body: { status: 'answered', reply: 'Sent.' } });
  const after = await (await call(env, '/api/admin/tickets', { headers: admin })).json();
  assert.equal(after.tickets.find(t => t.ref === anna.ref).status, 'answered');
});

test('Stripe: webhook signature check and paid transition', async () => {
  const secret = 'whsec_test', t = Math.floor(Date.now() / 1000);
  const sign = async payload => `t=${t},v1=${await hmacHex(secret, `${t}.${payload}`)}`;
  assert.equal(await verifyStripeSignature('{}', await sign('{}'), secret), true);
  assert.equal(await verifyStripeSignature('{"x":1}', await sign('{}'), secret), false);
  assert.equal(await verifyStripeSignature('{}', `t=${t - 4000},v1=${await hmacHex(secret, `${t - 4000}.{}`)}`, secret), false, 'stale timestamps rejected');
  assert.equal(await verifyStripeSignature('{}', '', secret), false);

  const env = mkEnv({ STRIPE_WEBHOOK_SECRET: secret });
  await env.DB.prepare("INSERT INTO orders (ref, token, created_at, updated_at, email, name, items_json, subtotal_p, shipping_p, total_p, status, payment_mode) VALUES ('TT-ABC234','tok','2026-12-25','2026-12-25','a@b.co','A B',?,2600,395,2995,'pending_payment','stripe')").bind(JSON.stringify([{ slug: 'ben-nevis', format: 'a3', ship: true, qty: 1 }])).run();
  const hook = async (obj, sig) => { const payload = JSON.stringify({ type: 'checkout.session.completed', data: { object: obj } }); return call(env, '/api/stripe/webhook', { method: 'POST', body: payload, headers: { 'stripe-signature': sig ?? await sign(payload) } }); };
  assert.equal((await hook({ client_reference_id: 'TT-ABC234', payment_status: 'paid', amount_total: 2995 }, 't=1,v1=bad')).status, 400);
  await hook({ client_reference_id: 'TT-ABC234', payment_status: 'paid', amount_total: 100 });
  assert.equal(await env.DB.prepare("SELECT status FROM orders WHERE ref='TT-ABC234'").first('status'), 'pending_payment', 'amount mismatch must not mark paid');
  await hook({ client_reference_id: 'TT-ABC234', payment_status: 'paid', amount_total: 2995, payment_intent: 'pi_1' });
  assert.equal(await env.DB.prepare("SELECT status FROM orders WHERE ref='TT-ABC234'").first('status'), 'paid');
  assert.equal((await call(mkEnv(), '/api/stripe/webhook', { method: 'POST', body: '{}' })).status, 503);
});

test('admin: pricing, catalogue and business endpoints respond with complete data', async () => {
  const env = mkEnv();
  const p = await (await call(env, '/api/admin/pricing', { headers: admin })).json();
  assert.equal(p.recommendations.length, 4);
  const c = await (await call(env, '/api/admin/catalog', { headers: admin })).json();
  assert.equal(c.products.length, 38, '36 hill prints and 2 tick-list posters'); assert.ok(c.formats.every(f => typeof f.contribution === 'number'));
  assert.deepEqual(c.products.filter(p => ['munros', 'wainwrights'].includes(p.slug)).map(p => p.qa), ['ok', 'ok'], 'list data checks passed at build');
  const b = await (await call(env, '/api/admin/business', { headers: admin })).json();
  assert.ok(b.opportunities.length >= 20 && b.scenarios.length === 3 && b.decisions.length > 0);
  assert.equal((await call(env, '/api/admin/export?table=users', { headers: admin })).status, 400);
  assert.equal((await call(env, '/api/nope')).status, 404);
});

test('tick-list posters: priced server-side, one fixed view, Munros not sold at A4, real artwork delivered', async () => {
  const { readFileSync } = await import('node:fs');
  const tick = (o = {}) => ({ slug: 'munros', style: 'ticklist', cw: 'moss', format: 'a3', personal: '282 to go', qty: 1, ...o });
  const one = priceBasket([tick()]);
  assert.deepEqual([one.subtotal, one.shipping, one.total, one.lines[0].name], [2600, 395, 2995, 'The Munros']);
  assert.deepEqual([priceBasket([tick({ format: 'digital' })]).total, priceBasket([tick({ format: 'a2' })]).subtotal], [700, 3600], 'same prices as the hill prints');
  assert.throws(() => priceBasket([tick({ format: 'a4' })]), /no longer available/, 'the Munros are not offered at A4');
  assert.equal(priceBasket([tick({ slug: 'wainwrights', format: 'a4' })]).subtotal, 1800);
  assert.throws(() => priceBasket([tick({ style: 'ridgeline' })]), /no longer available/, 'a list has no ridgeline view');
  assert.throws(() => priceBasket([item({ style: 'ticklist' })]), /no longer available/, 'a hill has no tick-list view');
  assert.throws(() => priceBasket([tick({ style: 'constructor' })])); assert.throws(() => priceBasket([tick({ cw: 'toString' })]));

  // the delivered file is the built artwork, so serve dist/ as the asset store
  const env = mkEnv({ ASSETS: { fetch: async url => { try { return new Response(readFileSync(root + 'dist' + new URL(url).pathname)); } catch { return new Response('', { status: 404 }); } } } });
  let r = await call(env, '/api/orders', { method: 'POST', body: { items: [tick({ format: 'digital' }), item()], customer, agree: true } });
  assert.equal(r.status, 200);
  const { ref, redirect } = await r.json(), token = new URL(redirect).searchParams.get('t');
  const o = await (await call(env, `/api/orders/${ref}?t=${token}`)).json();
  assert.deepEqual(o.downloads, [0]); assert.equal(o.total_p, 700 + 2600 + 395);
  assert.deepEqual([o.items[0].name, o.items[0].style, o.items[0].formatName], ['The Munros', 'ticklist', 'Digital download']);
  r = await call(env, `/api/download?ref=${ref}&t=${token}&i=0`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-disposition'), new RegExp(`filename="trig-and-tarn-munros-ticklist-${ref}\\.svg"`));
  const svg = await r.text();
  assert.ok(svg.includes('--tt-bg:#E6EADB'), 'colourway applied'); assert.ok(svg.includes('@font-face'), 'fonts embedded');
  assert.match(svg, /<text class="tt-personal" data-tt="personal"[^>]*>282 to go<\/text>/);
  assert.equal(svg.match(/<g class="tt-ticks">(.*?)<\/g>/)[1].match(/<circle /g).length, 282);
  assert.match(svg, /<desc>[^<]*Database of British and Irish Hills[^<]*Wikipedia \(CC BY-SA 4\.0\)[^<]*Natural Earth[^<]*<\/desc>/, 'list credit, not the terrain credit');
  assert.ok(!/<desc>[^<]*Environment Agency/.test(svg));
  const hill = await (await call(env, `/api/admin/printfile?ref=${ref}&i=1`, { headers: admin })).text();
  assert.match(hill, /<desc>[^<]*Environment Agency/, 'hill prints keep the terrain credit');

  for (const [slug, n] of [['munros', 282], ['wainwrights', 214]]) {
    const html = readFileSync(`${root}dist/prints/${slug}/index.html`, 'utf8');
    assert.ok(html.includes('name="style" value="ticklist"') && html.includes(`${n} hills`) && html.includes('noindex, nofollow'), `${slug} page: fixed view, count, still hidden from search in test mode`);
    assert.equal(html.includes('value="a4"'), slug === 'wainwrights');
    assert.ok(readFileSync(`${root}dist/sitemap.xml`, 'utf8').includes(`/prints/${slug}/`));
    assert.ok(readFileSync(`${root}dist/prints/index.html`, 'utf8').includes(`href="/prints/${slug}/"`), 'listed on the collection page');
    assert.ok(readFileSync(`${root}dist/feeds/google-merchant.xml`, 'utf8').includes(`<g:id>TT-${slug}-a3</g:id>`));
  }
  assert.match(readFileSync(`${root}dist/credits/index.html`, 'utf8'), /Database of British and Irish Hills[\s\S]*Attribution-ShareAlike 4\.0/);
});
