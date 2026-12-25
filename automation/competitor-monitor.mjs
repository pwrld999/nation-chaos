#!/usr/bin/env node
// Competitor price monitor. Polite by design: checks robots.txt, one request per site per run, identifies itself.
// Prices are read from structured data only (JSON-LD offers, Open Graph price tags), never guessed from page text.
//   node automation/competitor-monitor.mjs [--fixtures <dir>]
import { readFileSync, existsSync } from 'node:fs';
import { loadDb, saveDb, fetchText, robotsAllows, today, arg, writeReport } from './lib.mjs';

export function extractPrice(html) {
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let data; try { data = JSON.parse(m[1]); } catch { continue; }
    const stack = [data];
    while (stack.length) {
      const n = stack.pop(); if (!n || typeof n !== 'object') continue;
      if (Array.isArray(n)) { stack.push(...n); continue; }
      const type = [].concat(n['@type'] || []);
      if (type.includes('Product') && n.offers) {
        // Lowest GBP offer on the product: comparable with our own "from" price.
        const found = [].concat(n.offers).map(o => ({ p: Number(o.price ?? o.lowPrice ?? o.priceSpecification?.price), cur: o.priceCurrency || o.priceSpecification?.priceCurrency, low: o.lowPrice != null && o.price == null })).filter(o => o.p > 0 && (!o.cur || o.cur === 'GBP')).sort((a, b) => a.p - b.p)[0];
        if (found) return { priceGBP: found.p, method: found.low ? 'json-ld lowPrice' : 'json-ld price' };
      }
      stack.push(...Object.values(n));
    }
  }
  const meta = html.match(/<meta[^>]+(?:property|name)=["'](?:product:price:amount|og:price:amount)["'][^>]+content=["']([\d.]+)["']/i) || html.match(/<meta[^>]+content=["']([\d.]+)["'][^>]+(?:property|name)=["'](?:product:price:amount|og:price:amount)["']/i);
  const cur = html.match(/(?:product:price:currency|og:price:currency)["'][^>]+content=["']([A-Z]{3})["']/i);
  if (meta && (!cur || cur[1] === 'GBP')) return { priceGBP: Number(meta[1]), method: 'meta price tag' };
  return null;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const fixtures = arg('fixtures'), competitors = loadDb('competitors', []), log = [];
  for (const c of competitors) {
    const u = new URL(c.url), last = c.observations.at(-1);
    let html;
    if (fixtures) { const f = `${fixtures}/${c.id}.html`; if (!existsSync(f)) { log.push({ id: c.id, name: c.name, result: 'no fixture' }); continue; } html = readFileSync(f, 'utf8'); }
    else {
      const robots = await fetchText(`${u.origin}/robots.txt`);
      if (robots.status === 0) { log.push({ id: c.id, name: c.name, result: `unreachable (${robots.error})` }); continue; }
      if (robots.ok && !robotsAllows(robots.text, u.pathname)) { log.push({ id: c.id, name: c.name, result: 'robots.txt disallows this page: skipped' }); continue; }
      const page = await fetchText(c.url);
      if (!page.ok) { log.push({ id: c.id, name: c.name, result: `page not readable (HTTP ${page.status || page.error})` }); continue; }
      html = page.text;
    }
    const found = extractPrice(html);
    if (!found) { log.push({ id: c.id, name: c.name, result: 'no structured price on page: check by hand' }); continue; }
    const change = last?.priceGBP ? (found.priceGBP - last.priceGBP) / last.priceGBP : null;
    if (last?.priceGBP !== found.priceGBP || last.date !== today()) c.observations.push({ date: today(), priceGBP: found.priceGBP, note: `Read automatically (${found.method}).`, source: 'monitor' });
    log.push({ id: c.id, name: c.name, result: `£${found.priceGBP}`, change: change == null ? 'first reading' : `${change >= 0 ? '+' : ''}${(change * 100).toFixed(1)}%`, alert: change != null && Math.abs(change) >= 0.05 });
  }
  if (!fixtures || arg('write')) saveDb('competitors', competitors);
  const alerts = log.filter(l => l.alert);
  const md = `# Competitor prices — ${today()}\n\n${alerts.length ? `**${alerts.length} price move(s) of 5% or more:** ${alerts.map(a => `${a.name} ${a.change}`).join('; ')}\n\n` : ''}| Seller | Result | Change |\n|---|---|---|\n${log.map(l => `| ${l.name} | ${l.result} | ${l.change || '—'} |`).join('\n')}\n\nReadings are taken from structured data only. "Unreachable" means the request never left this network; it says nothing about the competitor.\n`;
  console.log(`competitor-monitor: ${log.filter(l => /^£/.test(l.result)).length}/${competitors.length} prices read, ${alerts.length} alerts; report ${writeReport(`competitors-${today()}.md`, md)}`);
}
