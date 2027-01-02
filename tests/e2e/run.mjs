// End-to-end browser test: a mobile shopper buys a print (test checkout), contacts support, and the owner uses the dashboard.
// Usage: npm run build && npm run e2e   (screenshots land in tests/e2e/shots/)
import assert from 'node:assert/strict';
import { mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from './pw.mjs';
import { startServer } from '../../server/dev.mjs';

const shots = new URL('./shots/', import.meta.url).pathname;
await mkdir(shots, { recursive: true });
const dbPath = join(tmpdir(), `tt-e2e-${Date.now()}.sqlite`);
const ADMIN = 'e2e-admin-token-0123456789';
const srv = await startServer({ port: 0, dbPath, env: { ADMIN_TOKEN: ADMIN } });
const base = `http://localhost:${srv.port}`;
const browser = await chromium.launch();
const errors = [];
const watch = page => { page.on('pageerror', e => errors.push(`${page.url()}: ${e}`)); page.on('console', m => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(`${page.url()}: ${m.text()}`)); page.on('response', r => r.status() >= 500 && errors.push(`${r.status()} ${r.url()}`)); };
let step = 0;
const ok = msg => console.log(`  ✓ ${String(++step).padStart(2)} ${msg}`);
try {
  // ---------- shopper on a phone ----------
  // A real phone user agent: the API deliberately ignores analytics from headless/bot user agents.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, acceptDownloads: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1' });
  const p = await phone.newPage(); watch(p);
  await p.goto(`${base}/?utm_source=pinterest&utm_medium=social&utm_campaign=e2e`, { waitUntil: 'networkidle' });
  assert.match(await p.title(), /Trig & Tarn/);
  assert.ok(await p.locator('.testbar').isVisible(), 'test-mode banner shown');
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'no horizontal scroll on mobile');
  assert.equal(await p.evaluate(() => document.cookie), '', 'no cookies set');
  ok('home loads on mobile: banner visible, no horizontal overflow, no cookies');

  await p.fill('#q', 'helv'); await p.click('.finder button');
  await p.waitForURL(/\/prints\/\?q=helv/);
  await p.waitForFunction(() => document.querySelectorAll('#grid .card:not([hidden])').length === 1);
  assert.equal(await p.locator('#result-count').textContent(), '1 print');
  ok('search finds Helvellyn');
  await p.fill('#f-q', ''); await p.selectOption('#f-country', 'Wales'); await p.selectOption('#f-height', '914-9999');
  await p.waitForFunction(() => document.querySelectorAll('#grid .card:not([hidden])').length === 3);
  ok('filters: Wales over 914 m gives 3 prints');
  await p.fill('#f-q', 'zzzz');
  await p.waitForSelector('#empty:not([hidden])');
  ok('empty state offers to draw a missing hill');
  await p.click('#clear-filters');
  await p.waitForFunction(() => document.querySelectorAll('#grid .card:not([hidden])').length === 36);
  await p.screenshot({ path: shots + 'mobile-collection.png' });

  await p.goto(`${base}/prints/tryfan/`, { waitUntil: 'networkidle' });
  await p.click('.seg label:has-text("Contour")');
  await p.waitForSelector('#poster .tt-contour');
  await p.click('.swatches label[title="Night Navigation"]');
  assert.equal(await p.locator('#cw-name').textContent(), 'Night Navigation');
  assert.equal((await p.locator('#poster svg').evaluate(el => el.style.getPropertyValue('--tt-bg'))).toUpperCase(), '#16233A');
  await p.fill('#personal', 'Adam to Eve, 3 May 2026 · Sam & Jo');
  assert.equal(await p.locator('#poster [data-tt="personal"]').textContent(), 'Adam to Eve, 3 May 2026 · Sam & Jo');
  await p.click('.formats label:has-text("A2 print")');
  assert.equal(await p.locator('#price').textContent(), '£36');
  ok('product page: view, colourway, personal line and format all update the live preview');
  await p.screenshot({ path: shots + 'mobile-product.png', fullPage: true });
  await p.click('#buy button[type=submit]');
  await p.waitForSelector('#added:not([hidden])');
  await p.click('.formats label:has-text("Digital download")');
  await p.click('#buy button[type=submit]');
  assert.equal(await p.locator('[data-basket-count]').first().textContent(), '2');
  ok('two lines added to the basket');

  await p.goto(`${base}/basket/`, { waitUntil: 'networkidle' });
  assert.equal(await p.locator('.line').count(), 2);
  assert.equal((await p.locator('.totals .grand span').last().textContent()).trim(), '£46.95'); // 36 + 7 = 43 < 45 so delivery applies
  await p.locator('.line').first().locator('[data-inc]').click();
  assert.equal((await p.locator('.totals .grand span').last().textContent()).trim(), '£79', 'free delivery over £45');
  await p.locator('.line').first().locator('[data-dec]').click();
  ok('basket totals and delivery threshold are right');
  await p.screenshot({ path: shots + 'mobile-basket.png', fullPage: true });

  await p.click('a[href="/checkout/"]');
  await p.waitForSelector('#checkout-summary .line');
  await p.click('#place-order');
  await p.waitForSelector('#checkout-error:not([hidden])');
  ok('checkout refuses an empty form with a clear message');
  await p.fill('#c-email', 'sam@example.com'); await p.fill('#c-name', 'Sam Walker'); await p.fill('#c-line1', '2 Fell Lane'); await p.fill('#c-city', 'Bethesda'); await p.fill('#c-postcode', 'LL57 3LZ');
  await p.check('input[name=agree]');
  await p.screenshot({ path: shots + 'mobile-checkout.png', fullPage: true });
  await p.click('#place-order');
  await p.waitForURL(/\/order\/\?ref=TT-/);
  await p.waitForSelector('.status-pill');
  const ref = new URL(p.url()).searchParams.get('ref');
  assert.equal((await p.locator('.status-pill').textContent()).trim(), 'Test order');
  assert.ok(await p.locator('text=No payment was taken').isVisible());
  assert.equal(await p.evaluate(() => localStorage.getItem('tt-basket-v1')), '[]', 'basket cleared after ordering');
  ok(`test order ${ref} placed; confirmation page says no payment was taken`);
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('a:has-text("Download vector file")')]);
  assert.match(dl.suggestedFilename(), /^trig-and-tarn-tryfan-contour-TT-.*\.svg$/);
  ok('digital download delivered as a vector file');
  await p.screenshot({ path: shots + 'mobile-order.png', fullPage: true });

  await p.goto(`${base}/order/`, { waitUntil: 'networkidle' });
  await p.fill('#l-ref', ref); await p.fill('#l-email', 'sam@example.com'); await p.click('#lookup-form button');
  await p.waitForSelector('.status-pill');
  ok('order can be found again with reference + email');

  await p.goto(`${base}/help/`, { waitUntil: 'networkidle' });
  await p.fill('#s-name', 'Sam Walker'); await p.fill('#s-email', 'sam@example.com'); await p.fill('#s-order', ref);
  await p.fill('#s-message', 'Hi, I made a typo in the names on my print. Can you change it to Sam & Joe please?');
  await p.click('#support-form button[type=submit]');
  await p.waitForSelector('#support-ok:not([hidden])');
  assert.match(await p.locator('#support-ok').textContent(), /TK-[2-9A-Z]{6}/);
  ok('support message accepted with a ticket reference');
  const nf = await p.goto(`${base}/no-such-page/`);
  assert.equal(nf.status(), 404); assert.ok(await p.locator('text=off the edge of the map').isVisible());
  ok('404 page is helpful');

  // tick-list poster: one fixed view, fewer formats, same basket, checkout and download path
  await p.goto(`${base}/prints/`, { waitUntil: 'networkidle' });
  await p.click('a.card[href="/prints/munros/"]');
  await p.waitForURL(/\/prints\/munros\/$/);
  assert.equal(await p.locator('#poster .tt-ticks circle').count(), 282, 'one circle per Munro');
  assert.equal(await p.locator('.formats input[value=a4]').count(), 0, 'A4 is not offered for 282 names');
  assert.equal(await p.locator('.seg').count(), 0, 'no view switch on a tick list');
  await p.click('.swatches label[title="Moss"]');
  assert.equal((await p.locator('#poster svg').evaluate(el => el.style.getPropertyValue('--tt-bg'))).toUpperCase(), '#E6EADB');
  await p.fill('#personal', '282 to go');
  assert.equal(await p.locator('#poster [data-tt="personal"]').textContent(), '282 to go');
  const spill = await p.locator('#poster svg').evaluate(svg => [...svg.querySelectorAll('.tt-names text, .tt-heads text, .tt-subs text, text.tt-mono, text.tt-alt')].filter(t => { const b = t.getBBox(); return b.x < 66 || b.x + b.width > 931; }).map(t => t.textContent));
  assert.deepEqual(spill, [], 'no poster text runs past the margins with the real fonts loaded');
  await p.click('.formats label:has-text("Digital download")');
  assert.equal(await p.locator('#price').textContent(), '£7');
  await p.screenshot({ path: shots + 'mobile-ticklist.png', fullPage: true });
  await p.click('#buy button[type=submit]');
  await p.waitForSelector('#added:not([hidden])');
  await p.goto(`${base}/basket/`, { waitUntil: 'networkidle' });
  assert.match(await p.locator('.line').first().textContent(), /The Munros[\s\S]*Tick-list poster · Moss · Digital download/);
  await p.click('a[href="/checkout/"]');
  await p.waitForSelector('#checkout-summary .line');
  assert.ok(await p.locator('#address-fields').isHidden(), 'a download needs no address');
  await p.fill('#c-email', 'sam@example.com'); await p.fill('#c-name', 'Sam Walker'); await p.check('input[name=agree]');
  await p.click('#place-order');
  await p.waitForURL(/\/order\/\?ref=TT-/);
  await p.waitForSelector('.status-pill');
  const [tl] = await Promise.all([p.waitForEvent('download'), p.click('a:has-text("Download vector file")')]);
  assert.match(tl.suggestedFilename(), /^trig-and-tarn-munros-ticklist-TT-.*\.svg$/);
  ok('tick-list poster: 282 circles, no A4, recolours, personal line, bought and downloaded as a vector file');
  await p.goto(`${base}/prints/wainwrights/`, { waitUntil: 'networkidle' });
  assert.equal(await p.locator('#poster .tt-ticks circle').count(), 214);
  assert.equal(await p.locator('.formats input[value=a4]').count(), 1);
  ok('Wainwrights poster: 214 circles, all four formats');

  // every page type at phone width, in a plain (non-emulated) narrow window, where stray wide elements show up as sideways scroll
  const narrow = await browser.newContext({ viewport: { width: 360, height: 780 }, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36' });
  const n = await narrow.newPage(); watch(n);
  for (const path of ['/', '/prints/', '/prints/helvellyn/', '/prints/buachaille-etive-mor/', '/prints/munros/', '/prints/wainwrights/', '/basket/', '/checkout/', '/help/', '/guides/gifts-for-munro-baggers/', '/guides/hill-lists-explained/', '/areas/lake-district/', '/delivery-returns/', '/credits/']) {
    await n.goto(base + path, { waitUntil: 'networkidle' });
    const over = await n.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(over <= 0, `${path} scrolls sideways by ${over}px at 360px wide`);
  }
  await narrow.close();
  ok('no page scrolls sideways at 360 px: home, collection, product, basket, checkout, help, guides, areas, policies');
  await phone.close();

  // ---------- a second visitor who only browses, so the funnel has a drop-off ----------
  const other = await browser.newContext({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64) e2e-second-visitor' });
  const q = await other.newPage(); watch(q);
  for (const path of ['/', '/prints/', '/prints/ben-nevis/', '/prints/suilven/', '/guides/hill-lists-explained/']) await q.goto(base + path, { waitUntil: 'networkidle' });
  await other.close();

  // ---------- owner on a laptop ----------
  const desk = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const a = await desk.newPage(); watch(a);
  for (const [path, name] of [['/', 'desktop-home'], ['/prints/', 'desktop-collection'], ['/prints/an-teallach/?view=contour', 'desktop-product'], ['/prints/wainwrights/', 'desktop-ticklist'], ['/guides/how-the-prints-are-drawn/', 'desktop-guide']]) {
    await a.goto(base + path, { waitUntil: 'networkidle' });
    await a.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 40)); } window.scrollTo(0, 0); });
    await a.waitForLoadState('networkidle');
    await a.screenshot({ path: `${shots}${name}.png`, fullPage: true });
  }
  ok('desktop pages render');
  await a.goto(`${base}/admin/`, { waitUntil: 'networkidle' });
  await a.fill('#tok', 'wrong-token'); await a.click('.login button');
  await a.waitForSelector('.form-error');
  ok('dashboard rejects a wrong token');
  await a.fill('#tok', ADMIN); await a.click('.login button');
  await a.waitForSelector('.tiles');
  const tiles = await a.locator('.tile b').allTextContents();
  assert.equal(tiles[0], '3', 'three visitors counted: phone, narrow-window sweep and desktop'); assert.equal(tiles[2], '0', 'no real orders'); assert.equal(tiles[3], '£0.00', 'no real profit claimed');
  assert.match(await a.locator('.panel', { hasText: 'Where visitors come from' }).textContent(), /pinterest/);
  ok('overview: 3 visitors, test order excluded from real revenue, Pinterest campaign attributed');
  await a.screenshot({ path: shots + 'admin-overview.png', fullPage: true });
  for (const [tab, expect, file] of [['orders', ref, 'admin-orders'], ['support', 'Drafted reply', 'admin-support'], ['catalogue', 'Formats and unit economics', 'admin-catalogue'], ['pricing', 'Price recommendations', 'admin-pricing'], ['viability', 'Can this reach', 'admin-viability'], ['research', 'Product opportunities', 'admin-research'], ['plan', 'Decisions', 'admin-plan']]) {
    await a.click(`[data-tab=${tab}]`);
    await a.waitForSelector(`#view :text("${expect}")`);
    await a.screenshot({ path: `${shots}${file}.png`, fullPage: true });
  }
  ok('every dashboard tab loads with data');
  await a.click('[data-tab=support]'); await a.waitForSelector('.ticket textarea');
  const draft = await a.locator('.ticket textarea').first().inputValue();
  assert.match(draft, /^Hi Sam,/); assert.match(draft, /hasn't gone to print yet/);
  ok('support draft uses the customer name and the order status');
  await a.click('[data-tab=orders]'); await a.waitForSelector('[data-move]');
  a.once('dialog', d => d.accept());
  await a.click(`[data-move="${ref}|cancelled"]`);
  await a.waitForSelector('.pill:text("cancelled")');
  ok('owner can cancel the test order from the dashboard');
  await desk.close();

  assert.deepEqual(errors, [], 'no console errors, page errors or 5xx responses');
  console.log(`\nE2E passed: ${step} checks, 0 browser errors. Screenshots in tests/e2e/shots/`);
} catch (e) {
  console.error('\nE2E FAILED at step', step + 1, '\n', e, '\nbrowser errors:', errors);
  process.exitCode = 1;
} finally {
  await browser.close(); await srv.close(); await rm(dbPath, { force: true });
}
