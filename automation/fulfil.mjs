#!/usr/bin/env node
// Fulfilment preparation. For each paid physical order line it renders the print file (vector PDF + 300 dpi PNG)
// and writes the order payload the print partner's API expects. It is a DRY RUN by design: it never contacts a supplier,
// never spends money, and marks nothing as sent. Placing the supplier order stays a human step.
//   node automation/fulfil.mjs [--include-test] [--db file]
import { mkdirSync, writeFileSync } from 'node:fs';
import { root, adminClient, arg, today } from './lib.mjs';
import { chromium } from '../tests/e2e/pw.mjs';

const SIZES = { a4: [210, 297], a3: [297, 420], a2: [420, 594] }, SKUS = { a4: 'GLOBAL-FAP-A4', a3: 'GLOBAL-FAP-A3', a2: 'GLOBAL-FAP-A2' };
const api = await adminClient();
if (!api) { console.log('fulfil: no store database found.'); process.exit(0); }
const { orders } = await api.get('orders');
const due = orders.filter(o => o.status === 'paid' || (arg('include-test') && o.status === 'paid_test')).filter(o => o.items.some(l => l.ship));
if (!due.length) { console.log('fulfil: no paid physical orders waiting.'); process.exit(0); }
const outDir = `${root}${arg('out', 'out')}/fulfilment-${today()}/`; mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch();
for (const o of due) {
  const payload = { merchantReference: o.ref, shippingMethod: 'Standard', recipient: { name: o.name, email: o.email, address: { line1: o.address.line1, line2: o.address.line2 || undefined, townOrCity: o.address.city, postalOrZipCode: o.address.postcode, countryCode: 'GB' } }, items: [] };
  for (const [i, l] of o.items.entries()) {
    if (!l.ship) continue;
    const svg = await api.get(`printfile?ref=${o.ref}&i=${i}`), [w, h] = SIZES[l.format], name = `${o.ref}-${i}-${l.slug}-${l.style}-${l.format}`;
    const page = await browser.newPage({ viewport: { width: Math.round(w * 2.953), height: Math.round(h * 2.953) }, deviceScaleFactor: 4 }); // 2.953 css px per mm × 4 = 300 dpi
    await page.setContent(`<style>@page{size:${w}mm ${h}mm;margin:0}html,body{margin:0;overflow:hidden}svg{display:block;width:100vw;height:100vh}@media print{svg{width:${w}mm;height:${h - 0.3}mm}}</style>${svg}`);
    await page.evaluate(() => document.fonts.ready);
    await page.pdf({ path: `${outDir}${name}.pdf`, width: `${w}mm`, height: `${h}mm`, printBackground: true });
    if (l.format !== 'a2') await page.screenshot({ path: `${outDir}${name}.png` }); // A2 at 300 dpi exceeds the screenshot size limit; the vector PDF covers it
    await page.close();
    payload.items.push({ merchantReference: `${o.ref}-${i}`, sku: SKUS[l.format], copies: l.qty, sizing: 'fillPrintArea', assets: [{ printArea: 'default', url: `UPLOAD-REQUIRED:${name}.pdf` }] });
  }
  writeFileSync(`${outDir}${o.ref}.order.json`, JSON.stringify({ note: 'DRY RUN. Not sent. SKUs are candidates to confirm with the supplier; asset URLs must point at the uploaded print files.', test: o.payment_mode === 'test', payload }, null, 1));
  console.log(`  prepared ${o.ref}: ${payload.items.length} print file(s)`);
}
await browser.close();
console.log(`fulfil: ${due.length} order(s) prepared in ${outDir.replace(root, '')} — nothing was sent to any supplier.`);
