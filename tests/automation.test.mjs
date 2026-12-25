import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { robotsAllows, compareRates, root, today } from '../automation/lib.mjs';
import { extractPrice } from '../automation/competitor-monitor.mjs';
import { pinFor } from '../automation/content-gen.mjs';

const run = (file, ...args) => execFileSync('node', ['--disable-warning=ExperimentalWarning', `${root}automation/${file}`, ...args], { encoding: 'utf8' });
const fx = n => readFileSync(`${root}tests/fixtures/competitors/${n}.html`, 'utf8');

test('extractPrice reads structured data only, never loose page text', () => {
  assert.equal(extractPrice(fx('c01')).priceGBP, 17.5);
  assert.equal(extractPrice(fx('c02')).priceGBP, 24);
  assert.equal(extractPrice(fx('c03')), null);
  assert.equal(extractPrice('<script type="application/ld+json">{"@graph":[{"@type":"Product","offers":[{"price":30,"priceCurrency":"GBP"},{"price":"19.00","priceCurrency":"GBP"}]}]}</script>').priceGBP, 19);
  assert.equal(extractPrice('<script type="application/ld+json">{"@type":"Product","offers":{"price":"20","priceCurrency":"USD"}}</script>'), null);
  assert.equal(extractPrice('<script type="application/ld+json">{not json</script>'), null);
});

test('robotsAllows honours disallow, allow and the most specific agent', () => {
  const r = 'User-agent: *\nDisallow: /private/\nAllow: /private/ok\n\nUser-agent: trigandtarnbot\nDisallow: /';
  assert.equal(robotsAllows(r, '/anything'), false);
  assert.equal(robotsAllows(r, '/shop', 'otherbot'), true);
  assert.equal(robotsAllows(r, '/private/x', 'otherbot'), false);
  assert.equal(robotsAllows(r, '/private/ok', 'otherbot'), true);
  assert.equal(robotsAllows('', '/x'), true);
});

test('compareRates refuses to call a winner on thin data', () => {
  assert.equal(compareRates({ n: 40, x: 2 }, { n: 40, x: 4 }).verdict, 'no reliable difference yet');
  assert.equal(compareRates({ n: 4000, x: 40 }, { n: 4000, x: 100 }).verdict, 'B is better');
  assert.equal(compareRates({ n: 4000, x: 100 }, { n: 4000, x: 40 }).verdict, 'A is better');
  assert.equal(compareRates({ n: 0, x: 0 }, { n: 10, x: 1 }).verdict, 'no data');
});

test('pin copy stays within Pinterest limits and makes no unverifiable claims', () => {
  const p = { slug: 'ben-nevis', name: 'Ben Nevis', region: 'Lochaber', heightM: 1345, classes: ['Munro'], blurb: 'The highest mountain in Britain. More.' };
  for (const v of ['plain', 'personal']) { const pin = pinFor(p, v); assert.ok(pin.title.length <= 100, pin.title); assert.ok(pin.description.length <= 500); assert.match(pin.link, /\/prints\/ben-nevis\/\?utm_source=pinterest/); assert.doesNotMatch(pin.title + pin.description, /best[- ]sell|#1|award|guarantee|\d+ ?% off|reviews?/i); }
});

test('trend scan ranks candidates from fixtures and reports dead sources honestly', () => {
  const out = run('trend-scan.mjs', '--fixtures', `${root}tests/fixtures/trends`, '--db', `${root}.cache/none.sqlite`, '--report-dir', '.cache/test-reports');
  const md = readFileSync(`${root}.cache/test-reports/trends-${today()}.md`, 'utf8');
  assert.match(out, /trend-scan/); assert.match(md, /Crib Goch/);
  assert.ok(md.indexOf('Crib Goch') < md.indexOf('Carnedd Llewelyn'), 'the faster-growing, trending hill ranks first');
});

test('competitor monitor records fixture prices without touching the database unless told to', () => {
  const before = readFileSync(`${root}db/competitors.json`, 'utf8');
  const out = run('competitor-monitor.mjs', '--fixtures', `${root}tests/fixtures/competitors`, '--report-dir', '.cache/test-reports');
  assert.equal(readFileSync(`${root}db/competitors.json`, 'utf8'), before);
  assert.match(out, /competitor/i); assert.ok(existsSync(`${root}.cache/test-reports/competitors-${today()}.md`));
});

test('reports, support digest and fulfilment prep run against a seeded store; nothing is sent anywhere', async () => {
  const { openDb } = await import('../server/d1-shim.mjs'), { handle } = await import('../shared/api.mjs');
  const { rmSync, readdirSync, mkdirSync } = await import('node:fs');
  mkdirSync(`${root}.cache`, { recursive: true });
  const file = `${root}.cache/auto-test.sqlite`; for (const s of ['', '-wal', '-shm']) rmSync(file + s, { force: true }); rmSync(`${root}.cache/auto-out`, { recursive: true, force: true });
  const art = readFileSync(`${root}dist/art/ben-nevis-ridgeline.svg`, 'utf8');
  const env = { DB: openDb(file), ADMIN_TOKEN: 'seed-admin-token-0123456789', ASSETS: { fetch: async () => new Response(art) } };
  const post = (path, body, ip, extra = {}) => handle(new Request('http://shop.test' + path, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 seed', 'x-forwarded-for': ip, ...extra }, body: JSON.stringify(body) }), env);
  // 260 visitors: 200 from Pinterest (2 orders), 60 from TikTok (0 orders, nobody opens a print)
  for (let i = 0; i < 260; i++) {
    const ip = `10.0.${Math.floor(i / 250)}.${i % 250}`, src = i < 200 ? 'pinterest' : 'tiktok';
    await post('/api/events', { type: 'pageview', path: '/', utm_source: src, utm_medium: 'social' }, ip);
    if (i < 120) await post('/api/events', { type: 'product_view', path: '/prints/ben-nevis/', product: 'ben-nevis' }, ip);
    if (i < 12) await post('/api/events', { type: 'add_to_basket', product: 'ben-nevis' }, ip);
    if (i < 4) await post('/api/events', { type: 'begin_checkout', product: 'ben-nevis' }, ip);
    if (i >= 250) await post('/api/events', { type: 'search', path: '/prints/', product: 'crib goch' }, ip);
  }
  const customer = { email: 'anna@example.com', name: 'Anna Smith', line1: '1 High Street', city: 'Keswick', postcode: 'CA12 5AA' };
  for (const [i, format] of ['a4', 'digital'].entries()) {
    const r = await post('/api/orders', { items: [{ slug: 'ben-nevis', style: 'ridgeline', cw: 'ink', format, personal: 'Summited 14 June 2026', qty: 1 }], customer, agree: true }, `10.0.0.${i}`);
    assert.equal(r.status, 200);
  }
  await post('/api/support', { name: 'Sam', email: 'sam@example.com', message: 'Could you draw Crib Goch for me? I would love a print of it.' }, '10.9.9.9');
  env.DB.close?.();

  const args = ['--db', file, '--report-dir', '.cache/test-reports'], rep = n => readFileSync(`${root}.cache/test-reports/${n}-${today()}.md`, 'utf8');
  run('analyse.mjs', ...args);
  const perf = rep('performance');
  assert.match(perf, /\| Visitors \| 261 \|/); assert.match(perf, /pinterest \(1\.0%\) vs tiktok \(0\.0%\) conversion: no reliable difference yet/); assert.match(perf, /pinterest/i); assert.match(perf, /tiktok/i);
  assert.match(perf, /real revenue and profit are £0/, 'test orders are never reported as income');
  run('support-digest.mjs', ...args);
  assert.match(rep('support'), /Crib Goch/); assert.match(rep('support'), /1 open message/);
  run('trend-scan.mjs', ...args, '--fixtures', `${root}tests/fixtures/trends`);
  assert.match(rep('trends'), /site search/); assert.match(rep('trends'), /requested in support message/);
  assert.match(run('fulfil.mjs', '--db', file, '--out', '.cache/auto-out'), /no paid physical orders/, 'test orders are not prepared for the supplier by default');
  const out = run('fulfil.mjs', '--db', file, '--out', '.cache/auto-out', '--include-test');
  assert.match(out, /nothing was sent to any supplier/);
  const files = readdirSync(`${root}.cache/auto-out/fulfilment-${today()}`);
  assert.equal(files.filter(f => f.endsWith('.pdf')).length, 1, 'one print file: the digital order is not sent to the printer');
  assert.equal(readFileSync(`${root}.cache/auto-out/fulfilment-${today()}/${files.find(f => f.endsWith('.pdf'))}`, 'latin1').match(/\/Type\s*\/Page\b/g).length, 1, 'print PDF is exactly one page');
  const order = JSON.parse(readFileSync(`${root}.cache/auto-out/fulfilment-${today()}/${files.find(f => f.endsWith('.order.json'))}`, 'utf8'));
  assert.equal(order.test, true); assert.equal(order.payload.recipient.address.postalOrZipCode, 'CA12 5AA'); assert.equal(order.payload.items.length, 1);
});
