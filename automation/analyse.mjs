#!/usr/bin/env node
// Performance analysis: conversion funnel, channels, products, what is not working, and what to do next.
// Says plainly when there is too little data to conclude anything.
//   node automation/analyse.mjs [--days 30] [--db file]
import { adminClient, today, arg, writeReport, gbp, loadDb, compareRates } from './lib.mjs';

const days = Number(arg('days', 30)), api = await adminClient();
if (!api) { console.log('analyse: no store database found; nothing to analyse.'); process.exit(0); }
const o = await api.get(`overview?days=${days}`), prev = await api.get(`overview?days=${days * 2}`);
const pct = (a, b) => b ? `${(a / b * 100).toFixed(1)}%` : '—';
const MIN = 200; // visitors before a rate is worth reading
const findings = [], actions = [];
const f = o.funnel, visitors = f[0].n;
if (visitors < MIN) findings.push(`Only ${visitors} visitors in ${days} days. Below ${MIN}, every rate here is noise: the job is traffic, not optimisation.`);
else {
  const steps = f.slice(1).map((s, i) => ({ from: f[i].label, to: s.label, rate: f[i].n ? s.n / f[i].n : 0 }));
  const worst = steps.reduce((a, b) => b.rate < a.rate ? b : a);
  findings.push(`Biggest drop: "${worst.from}" → "${worst.to}" keeps only ${(worst.rate * 100).toFixed(1)}%.`);
  if (worst.to === 'Viewed a print') actions.push('Landing pages are not leading people to a print: link pins and videos straight to product pages.');
  if (worst.to === 'Added to basket') actions.push('Product pages are not persuading: test price (experiment e01), lead view (e02), and add a real photo of a print on a wall once a sample exists.');
  if (worst.to === 'Started checkout') actions.push('Baskets are being abandoned before checkout: check the delivery charge message and basket page on mobile.');
  if (worst.to === 'Ordered') actions.push('Checkout is losing people: check form errors and consider enabling wallets (Apple Pay / Google Pay) in Stripe.');
}
const prevOnly = prev.visitors - o.visitors;
if (prevOnly > 0) findings.push(`Visitors: ${o.visitors} in the last ${days} days vs ${prevOnly} in the ${days} before (${o.visitors >= prevOnly ? '+' : ''}${Math.round((o.visitors - prevOnly) / prevOnly * 100)}%).`);
const dead = o.channels.filter(c => c.visitors >= MIN && c.orders === 0), good = o.channels.filter(c => c.visitors >= 50 && c.orders / c.visitors >= 0.02);
for (const c of dead) { findings.push(`Unsuccessful so far: ${c.channel} sent ${c.visitors} visitors and no orders.`); actions.push(`Stop adding effort to ${c.channel} until its landing pages or audience change; move that time to ${good[0]?.channel || 'search content'}.`); }
for (const c of good) findings.push(`Working: ${c.channel} converts at ${pct(c.orders, c.visitors)} (${c.orders} orders from ${c.visitors} visitors).`);
const flops = o.products.filter(p => p.views >= 150 && !p.orders), stars = o.products.filter(p => p.views >= 50 && p.orders / p.views >= 0.04);
for (const p of flops) findings.push(`${p.product}: ${p.views} views, no orders.`);
if (stars.length) actions.push(`Feature these in next week's content: ${stars.map(p => p.product).join(', ')}.`);
// Compare the two largest channels, and only when both have enough visitors for the comparison to mean anything.
const [c1, c2] = o.channels.filter(c => c.visitors >= 50).sort((a, b) => b.visitors - a.visitors);
if (c1 && c2 && c1.orders + c2.orders > 0) { const t = compareRates({ x: c2.orders, n: c2.visitors }, { x: c1.orders, n: c1.visitors }); findings.push(`${c1.channel} (${pct(c1.orders, c1.visitors)}) vs ${c2.channel} (${pct(c2.orders, c2.visitors)}) conversion: ${t.verdict === 'B is better' ? c1.channel + ' is reliably better' : t.verdict === 'A is better' ? c2.channel + ' is reliably better' : 'no reliable difference yet'} (z = ${t.z}). Do not reallocate effort on a difference that is not reliable.`); }
const running = loadDb('experiments', []).filter(e => e.status === 'running');
if (!actions.length) actions.push(visitors < MIN ? 'Publish the approved content calendar and get the first 200 visitors before changing anything on the site.' : 'No change indicated by this period\'s data. Keep going and re-run next week.');

const md = `# Performance — ${today()} (last ${days} days, ${api.where})\n\n${o.mode !== 'live' ? '> The store is in test mode. Orders below are test orders; real revenue and profit are £0.\n\n' : ''}| Measure | Value |\n|---|---|\n| Visitors | ${o.visitors} |\n| Conversion (visitor → order) | ${o.conversionPct ?? '—'}% |\n| Real orders / revenue / profit | ${o.real.orders} / ${gbp(o.real.revenue_p)} / ${gbp(o.real.profit_p)} |\n| Test orders (excluded) | ${o.test.orders} |\n| Open support messages | ${o.openTickets} |\n\n## Funnel\n\n| Step | Visitors | Of previous |\n|---|---|---|\n${f.map((s, i) => `| ${s.label} | ${s.n} | ${i ? pct(s.n, f[i - 1].n) : ''} |`).join('\n')}\n\n## Channels\n\n| Channel | Visitors | Orders | Conversion |\n|---|---|---|---|\n${o.channels.map(c => `| ${c.channel} | ${c.visitors} | ${c.orders} | ${pct(c.orders, c.visitors)} |`).join('\n') || '| none yet | | | |'}\n\n## Findings\n\n${findings.map(x => `- ${x}`).join('\n')}\n\n## Recommended next actions\n\n${actions.map(x => `- ${x}`).join('\n')}\n\n## Experiments\n\n${running.length ? running.map(e => `- ${e.id} running: ${e.question}`).join('\n') : 'None running. Planned experiments need real traffic first (see db/experiments.json).'}\n`;
console.log(`analyse: ${visitors} visitors, ${findings.length} findings, ${actions.length} actions; report ${writeReport(`performance-${today()}.md`, md)}`);
