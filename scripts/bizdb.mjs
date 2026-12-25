#!/usr/bin/env node
// Persistent business database: plain JSON files in db/ (diffable, versioned in git).
// Usage: node scripts/bizdb.mjs <score|report|list|add|set> ...
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const root = new URL('..', import.meta.url).pathname;
export const load = name => JSON.parse(readFileSync(`${root}db/${name}.json`, 'utf8'));
export const save = (name, data) => writeFileSync(`${root}db/${name}.json`, JSON.stringify(data, null, 1) + '\n');
export const today = () => new Date().toISOString().slice(0, 10);

export function scoreOpportunities() {
  const { weights, items } = load('opportunities');
  const max = Object.values(weights).reduce((a, w) => a + w * 5, 0);
  return items.map(o => {
    const total = Object.entries(weights).reduce((a, [k, w]) => a + w * (o.scores[k] ?? 0), 0);
    return { ...o, total: Math.round((total / max) * 1000) / 10 };
  }).sort((a, b) => b.total - a.total);
}

export function researchReport() {
  const ranked = scoreOpportunities(), { method, weights } = load('opportunities');
  const src = Object.fromEntries(load('sources').map(s => [s.id, s]));
  const cite = ids => ids.map(i => `[${i}](${src[i].url})`).join(' ');
  let md = `# Market research — product opportunity evaluation\n\n_Generated from db/opportunities.json and db/sources.json by \`npm run db report\`. Research date: 2026-12-25._\n\n`;
  md += `## Method\n\n${method}\n\nWeights: ${Object.entries(weights).map(([k, w]) => `${k} ×${w}`).join(', ')}.\n\n`;
  md += `**Limits of this research.** Evidence came from web search only. Google Trends, Reddit, Wikipedia and Etsy were not reachable from the build environment, so search-volume and marketplace sales data are missing. Several sources are vendor or agency blogs; each source's quality is labelled in db/sources.json. No figure here is a forecast of this business's sales.\n\n`;
  md += `## Ranking (${ranked.length} opportunities)\n\n| # | Opportunity | Model | Score /100 | Confidence |\n|---|---|---|---|---|\n`;
  ranked.forEach((o, i) => { md += `| ${i + 1} | ${o.name} | ${o.model} | ${o.total} | ${o.confidence} |\n`; });
  md += `\n## Detail\n`;
  ranked.forEach((o, i) => {
    md += `\n### ${i + 1}. ${o.name} — ${o.total}\n\n${o.notes}\n\n`;
    md += `Scores: ${Object.entries(o.scores).map(([k, v]) => `${k} ${v}`).join(' · ')}\n\n`;
    md += o.evidence.length ? `Evidence: ${cite(o.evidence)}\n` : `Evidence: none found in this research pass.\n`;
  });
  md += `\n## Sources\n\n` + Object.values(src).map(s => `- **${s.id}** [${s.title}](${s.url}) — _${s.quality}_`).join('\n') + '\n';
  return md;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd, name, ...rest] = process.argv.slice(2);
  if (cmd === 'score') for (const o of scoreOpportunities()) console.log(String(o.total).padStart(5), o.id, o.name);
  else if (cmd === 'report') { mkdirSync(root + 'research', { recursive: true }); writeFileSync(root + 'research/MARKET_RESEARCH.md', researchReport()); console.log('wrote research/MARKET_RESEARCH.md'); }
  else if (cmd === 'list') console.table(load(name).map(r => ({ id: r.id, status: r.status, title: (r.title || r.name || r.question || '').slice(0, 80) })));
  else if (cmd === 'add') { const rows = load(name); const row = { id: `${name[0]}${String(rows.length + 1).padStart(2, '0')}`, date: today(), ...JSON.parse(rest.join(' ')) }; rows.push(row); save(name, rows); console.log('added', row.id); }
  else if (cmd === 'set') { const rows = load(name); const row = rows.find(r => r.id === rest[0]); if (!row) throw new Error('no such id'); Object.assign(row, JSON.parse(rest.slice(1).join(' ')), { updated: today() }); save(name, rows); console.log('updated', row.id); }
  else console.log('usage: bizdb score | report | list <table> | add <table> <json> | set <table> <id> <json>\ntables: decisions experiments results tasks assumptions competitors');
}
