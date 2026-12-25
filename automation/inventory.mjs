#!/usr/bin/env node
// Supply monitor for a print-on-demand catalogue: there is no stock, so the things to watch are supplier price,
// availability and margin. With PRODIGI_API_KEY set it asks the supplier's quote endpoint; without it, it says so.
// It never creates an order.
//   node automation/inventory.mjs
import { config, loadDb, saveDb, today, writeReport, adminClient, gbp } from './lib.mjs';
import { unitEconomics } from '../shared/pricing.mjs';

const cfg = config(), supplier = loadDb('supplier', { checks: [] }), trends = loadDb('trends', null), lines = [], checks = [];
const SKUS = { a4: 'GLOBAL-FAP-A4', a3: 'GLOBAL-FAP-A3', a2: 'GLOBAL-FAP-A2' }; // candidate Prodigi fine-art SKUs: confirm in the supplier dashboard
const key = process.env.PRODIGI_API_KEY, base = process.env.PRODIGI_BASE || 'https://api.sandbox.prodigi.com/v4.0';
if (!key) checks.push({ name: 'Supplier quote', status: 'blocked', detail: 'No supplier API key configured, so costs and availability were not checked. Config costs remain unverified estimates.' });
else for (const f of cfg.formats.filter(f => f.ship)) {
  try {
    const r = await fetch(`${base}/quotes`, { method: 'POST', headers: { 'X-API-Key': key, 'content-type': 'application/json' }, body: JSON.stringify({ shippingMethod: 'Standard', destinationCountryCode: 'GB', currencyCode: 'GBP', items: [{ sku: SKUS[f.id], copies: 1, assets: [{ printArea: 'default' }] }] }), signal: AbortSignal.timeout(20000) });
    const j = await r.json();
    const q = j.quotes?.[0];
    if (!r.ok || !q) { checks.push({ name: `Quote ${f.name}`, status: 'warn', detail: `Supplier did not quote SKU ${SKUS[f.id]} (${j.outcome || r.status}). It may be withdrawn or renamed.` }); continue; }
    const item = Math.round(Number(q.costSummary.items.amount) * 100), ship = Math.round(Number(q.costSummary.shipping.amount) * 100);
    const drift = (item - f.cost) / f.cost;
    checks.push({ name: `Quote ${f.name}`, status: Math.abs(drift) > 0.05 ? 'warn' : 'ok', detail: `Supplier ${gbp(item)} + ${gbp(ship)} postage; config assumes ${gbp(f.cost)} + ${gbp(cfg.shipping.supplierCost)} (${drift >= 0 ? '+' : ''}${Math.round(drift * 100)}%).` });
  } catch (e) { checks.push({ name: `Quote ${f.name}`, status: 'warn', detail: `Quote request failed: ${e.message}` }); }
}
for (const f of cfg.formats) { const u = unitEconomics(f, cfg); checks.push({ name: `Margin ${f.name}`, status: u.marginPct >= 40 ? 'ok' : 'warn', detail: `${gbp(u.contribution)} contribution on ${gbp(u.revenue)} (${u.marginPct}%)${f.ship ? ', on unverified costs' : ''}.` }); }

// catalogue recommendations from interest data and the trend scan
try {
  const api = await adminClient();
  if (api) {
    const c = await api.get('catalog');
    const review = c.products.filter(p => /Review/.test(p.advice)), promote = c.products.filter(p => /Promote/.test(p.advice));
    lines.push(`- Prints to review (seen often, never bought): ${review.map(p => p.name).join(', ') || 'none'}`, `- Prints to promote (converting well): ${promote.map(p => p.name).join(', ') || 'none'}`, `- Prints with a data-check flag: ${c.products.filter(p => p.qa !== 'ok').map(p => p.name).join(', ') || 'none'}`);
  } else lines.push('- No store database found, so there is no interest data to act on.');
} catch (e) { lines.push(`- Catalogue data unavailable: ${e.message}`); }
lines.push(`- Hills to add next: ${trends?.candidates?.length ? trends.candidates.slice(0, 5).map(c => `${c.name} (${c.score})`).join(', ') : 'no trend signals yet'}`);

supplier.checks = [...supplier.checks.filter(c => !/^(Quote|Margin|Supplier quote)/.test(c.name)), ...checks];
supplier.lastRun = today(); saveDb('supplier', supplier);
const md = `# Supply and catalogue check — ${today()}\n\n| Check | Status | Detail |\n|---|---|---|\n${supplier.checks.map(c => `| ${c.name} | ${c.status} | ${c.detail} |`).join('\n')}\n\n## Catalogue recommendations\n\n${lines.join('\n')}\n`;
console.log(`inventory: ${checks.filter(c => c.status === 'ok').length} ok, ${checks.filter(c => c.status !== 'ok').length} need attention; report ${writeReport(`supply-${today()}.md`, md)}`);
