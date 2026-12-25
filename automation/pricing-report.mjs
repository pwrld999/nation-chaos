#!/usr/bin/env node
// Price recommendations from costs, competitor prices on file and measured demand. Advice only: it never edits prices.
import { adminClient, today, writeReport, gbp, config, loadDb } from './lib.mjs';
import { recommendPrices } from '../shared/pricing.mjs';
const api = await adminClient();
const recs = api ? (await api.get('pricing')).recommendations : recommendPrices(config(), loadDb('competitors', []));
const cfg = config();
const md = `# Price recommendations — ${today()}\n\n> ${cfg.costStatus}\n\n| Format | Now | Suggested | Action | Margin now → after | Reasons |\n|---|---|---|---|---|---|\n${recs.map(r => `| ${r.name} | ${gbp(r.current)} | ${gbp(r.recommended)} | ${r.action} | ${r.now.marginPct}% → ${r.after.marginPct}% | ${r.reasons.join(' ')} |`).join('\n')}\n\nTo apply a change: edit \`price\` in catalog/config.json, record the decision with \`npm run db add decisions '{...}'\`, rebuild and redeploy.\n`;
console.log(`pricing-report: ${recs.filter(r => r.action !== 'hold').length} change(s) suggested; report ${writeReport(`pricing-${today()}.md`, md)}`);
