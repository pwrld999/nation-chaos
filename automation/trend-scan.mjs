#!/usr/bin/env node
// Emerging-product scan: which hills should be drawn next?
// Signals, strongest first: (1) searches on our own site that found nothing, (2) "can you draw…" support messages,
// (3) Wikipedia page views for candidate hills (interest level and 30-day growth), (4) UK Google Trends daily feed mentions.
// Every source is optional: a blocked or dead source is reported, never guessed at.
//   node automation/trend-scan.mjs [--fixtures <dir>] [--db <sqlite file>]
import { readFileSync, existsSync } from 'node:fs';
import { loadDb, saveDb, peaks, fetchText, adminClient, today, arg, writeReport } from './lib.mjs';

const fixtures = arg('fixtures');
const fx = name => fixtures && existsSync(`${fixtures}/${name}`) ? readFileSync(`${fixtures}/${name}`, 'utf8') : null;
const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const catalogue = peaks(), { hills } = loadDb('candidates', { hills: [] });
const inCatalogue = t => catalogue.some(p => norm(p.name).includes(t) || norm(p.altName || '').includes(t) || t.includes(norm(p.name)));
const sources = [], cand = new Map(hills.map(h => [norm(h.name), { name: h.name, region: h.region, wiki: h.wiki, score: 0, signals: [] }]));
const bump = (key, name, pts, signal) => { const c = cand.get(key) || cand.set(key, { name, region: 'unknown', score: 0, signals: [] }).get(key); c.score += pts; c.signals.push(signal); };

// 1 + 2: first-party demand
try {
  const api = await adminClient();
  if (!api) sources.push({ name: 'Own site searches and support requests', ok: false, detail: 'no store database found' });
  else {
    const o = await api.get('overview?days=90');
    let n = 0;
    for (const s of o.searches || []) { const t = norm(s.term); if (t.length < 3 || inCatalogue(t)) continue; const key = [...cand.keys()].find(k => k.includes(t) || t.includes(k)) || t; bump(key, s.term, 12 * Math.min(s.n, 5), `${s.n} site search${s.n > 1 ? 'es' : ''} with no matching print`); n++; }
    const { tickets } = await api.get('tickets');
    for (const t of tickets.filter(t => t.intent === 'custom_hill')) { const m = norm(t.message); for (const [k, c] of cand) if (m.includes(k)) { bump(k, c.name, 25, `requested in support message ${t.ref}`); n++; } }
    sources.push({ name: 'Own site searches and support requests', ok: true, detail: `${n} signals from ${api.where}` });
  }
} catch (e) { sources.push({ name: 'Own site searches and support requests', ok: false, detail: e.message }); }

// 3: Wikipedia page views (official Wikimedia REST API, free, no key)
{
  const end = new Date(Date.now() - 864e5), start = new Date(end - 60 * 864e5), ymd = d => d.toISOString().slice(0, 10).replace(/-/g, '');
  let ok = 0, fail = 0, err = '';
  for (const h of hills) {
    const raw = fx(`wiki-${h.wiki}.json`);
    const r = raw ? { ok: true, text: raw } : fixtures ? { ok: false, error: 'no fixture' } : await fetchText(`https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/${encodeURIComponent(h.wiki)}/daily/${ymd(start)}/${ymd(end)}`);
    if (!r.ok) { fail++; err = r.error || `HTTP ${r.status}`; if (fail >= 3 && ok === 0) break; continue; }
    try {
      const v = JSON.parse(r.text).items.map(i => i.views), half = Math.floor(v.length / 2);
      const prev = v.slice(0, half).reduce((a, b) => a + b, 0), last = v.slice(half).reduce((a, b) => a + b, 0), growth = prev ? (last - prev) / prev : 0;
      const pts = Math.min(30, Math.log10(Math.max(last, 1)) * 7) + Math.max(-5, Math.min(15, growth * 30));
      bump(norm(h.name), h.name, Math.round(pts * 10) / 10, `${last.toLocaleString('en-GB')} Wikipedia views in 30 days (${growth >= 0 ? '+' : ''}${Math.round(growth * 100)}% vs previous 30)`); ok++;
    } catch { fail++; err = 'unexpected response'; }
  }
  sources.push({ name: 'Wikipedia page views', ok: ok > 0, detail: ok ? `${ok} hills read${fail ? `, ${fail} failed` : ''}` : `unreachable (${err})` });
}

// 4: Google Trends daily feed for the UK (public RSS)
{
  const raw = fx('trends.rss'), r = raw ? { ok: true, text: raw } : fixtures ? { ok: false, error: 'no fixture' } : await fetchText('https://trends.google.com/trending/rss?geo=GB');
  if (r.ok) {
    const titles = [...r.text.matchAll(/<item>\s*<title>([^<]+)<\/title>/g)].map(m => norm(m[1]));
    let n = 0;
    for (const t of titles) for (const [k, c] of cand) if (t.includes(k)) { bump(k, c.name, 20, 'trending on Google in the UK today'); n++; }
    const outdoors = titles.filter(t => /(munro|wainwright|hillwalk|hiking|snowdon|ben nevis|scafell|three peaks|mountain rescue)/.test(t));
    sources.push({ name: 'Google Trends UK daily feed', ok: true, detail: `${titles.length} trending terms, ${n} candidate matches${outdoors.length ? `; hill-related: ${outdoors.join(', ')}` : ''}` });
  } else sources.push({ name: 'Google Trends UK daily feed', ok: false, detail: `unreachable (${r.error || 'HTTP ' + r.status})` });
}

const candidates = [...cand.values()].filter(c => c.score > 0).map(c => ({ ...c, score: Math.round(c.score * 10) / 10 })).sort((a, b) => b.score - a.score);
const out = { generated: today(), sources, candidates };
if (!fixtures || arg('write')) saveDb('trends', out); // fixture runs are rehearsals: they never overwrite real findings
let md = `# New-hill candidates — ${out.generated}\n\n## Sources\n\n${sources.map(s => `- ${s.ok ? 'OK' : 'UNAVAILABLE'} — **${s.name}**: ${s.detail}`).join('\n')}\n\n`;
md += candidates.length ? `## Ranked candidates\n\n| # | Hill | Area | Score | Signals |\n|---|---|---|---|---|\n${candidates.slice(0, 25).map((c, i) => `| ${i + 1} | ${c.name} | ${c.region} | ${c.score} | ${c.signals.join('; ')} |`).join('\n')}\n\nTo add a hill: put its name, height and summit coordinates in catalog/peaks.json, then run \`npm run terrain -- <slug>\`, \`python3 scripts/outline-titles.py\` and \`npm run build\`.\n` : `## No candidates\n\nNo source produced a signal on this run. Nothing has been inferred or estimated in its place.\n`;
console.log(`trend-scan: ${candidates.length} candidates; sources ${sources.map(s => `${s.name}=${s.ok ? 'ok' : 'unavailable'}`).join(', ')}; report ${writeReport(`trends-${out.generated}.md`, md)}`);
