// Shared helpers for the automation scripts. No dependencies.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
export const root = new URL('..', import.meta.url).pathname;
export const today = () => new Date().toISOString().slice(0, 10);
export const loadDb = (name, fallback) => existsSync(`${root}db/${name}.json`) ? JSON.parse(readFileSync(`${root}db/${name}.json`, 'utf8')) : fallback;
export const saveDb = (name, data) => writeFileSync(`${root}db/${name}.json`, JSON.stringify(data, null, 1) + '\n');
export const config = () => JSON.parse(readFileSync(root + 'catalog/config.json', 'utf8'));
export const peaks = () => JSON.parse(readFileSync(root + 'catalog/peaks.json', 'utf8'));
export function writeReport(name, md) { const dir = arg('report-dir', 'reports'); mkdirSync(root + dir, { recursive: true }); const f = `${dir}/${name}`; writeFileSync(root + f, md); return f; }
export const arg = (name, fallback = null) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };
export const UA = 'TrigAndTarnBot/0.1 (small UK print shop; price and trend monitoring; contact via site help form)';

/** Fetch text with a timeout. Never throws: returns {ok, status, text, error} so one dead source cannot stop a run. */
export async function fetchText(url, { timeout = 15000, headers = {} } = {}) {
  try {
    const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html,application/json;q=0.9,*/*;q=0.5', ...headers }, signal: AbortSignal.timeout(timeout), redirect: 'follow' });
    return { ok: res.ok, status: res.status, text: await res.text() };
  } catch (e) { return { ok: false, status: 0, text: '', error: e.cause?.code || e.name || String(e) }; }
}

/** Minimal robots.txt check for our user agent (falls back to the * group). Unknown or unreachable robots.txt = do not fetch. */
export function robotsAllows(robotsTxt, path, agent = 'trigandtarnbot') {
  const groups = []; let cur = null;
  for (const raw of robotsTxt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim(); if (!line) continue;
    const i = line.indexOf(':'); if (i < 0) continue;
    const k = line.slice(0, i).trim().toLowerCase(), v = line.slice(i + 1).trim();
    if (k === 'user-agent') { if (!cur || cur.rules.length) { cur = { agents: [], rules: [] }; groups.push(cur); } cur.agents.push(v.toLowerCase()); }
    else if ((k === 'allow' || k === 'disallow') && cur) cur.rules.push({ allow: k === 'allow', path: v });
  }
  const g = groups.find(x => x.agents.some(a => a !== '*' && agent.includes(a))) || groups.find(x => x.agents.includes('*'));
  if (!g) return true;
  let best = { len: -1, allow: true };
  for (const r of g.rules) {
    if (!r.path) continue;
    const re = new RegExp('^' + r.path.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'));
    if (re.test(path) && (r.path.length > best.len || (r.path.length === best.len && r.allow))) best = { len: r.path.length, allow: r.allow };
  }
  return best.allow;
}

/** Admin API client. Remote when ADMIN_URL + ADMIN_TOKEN are set (production); otherwise in-process against the local SQLite file. */
export async function adminClient() {
  if (process.env.ADMIN_URL && process.env.ADMIN_TOKEN) {
    const base = process.env.ADMIN_URL.replace(/\/$/, '');
    return { where: base, get: async path => { const r = await fetch(`${base}/api/admin/${path}`, { headers: { authorization: `Bearer ${process.env.ADMIN_TOKEN}` } }); if (!r.ok) throw new Error(`admin API ${path}: HTTP ${r.status}`); return r.headers.get('content-type')?.includes('json') ? r.json() : r.text(); } };
  }
  const dbFile = arg('db') || root + 'data/dev.sqlite';
  if (!existsSync(dbFile)) return null;
  if (!existsSync(root + 'shared/catalog.gen.mjs')) throw new Error('Run `npm run build` first.');
  const { openDb } = await import('../server/d1-shim.mjs'), { handle } = await import('../shared/api.mjs');
  const { readFile } = await import('node:fs/promises');
  const env = { DB: openDb(dbFile), ADMIN_TOKEN: 'in-process-automation-token', ASSETS: { fetch: async u => { try { return new Response(await readFile(root + 'dist' + new URL(u).pathname)); } catch { return new Response('', { status: 404 }); } } } };
  return { where: `local database ${dbFile.replace(root, '')}`, get: async path => { const r = await handle(new Request(`http://local/api/admin/${path}`, { headers: { authorization: `Bearer ${env.ADMIN_TOKEN}` } }), env); if (!r.ok) throw new Error(`admin API ${path}: HTTP ${r.status}`); return r.headers.get('content-type')?.includes('json') ? r.json() : r.text(); } };
}
export const gbp = p => '£' + (p / 100).toFixed(2);

/** Two-proportion z-test. Returns z and a plain verdict at 90% confidence (|z| >= 1.645). */
export function compareRates(a, b) {
  if (!a.n || !b.n) return { z: 0, verdict: 'no data' };
  const p1 = a.x / a.n, p2 = b.x / b.n, p = (a.x + b.x) / (a.n + b.n), se = Math.sqrt(p * (1 - p) * (1 / a.n + 1 / b.n));
  const z = se ? (p2 - p1) / se : 0;
  return { z: Math.round(z * 100) / 100, p1, p2, verdict: Math.abs(z) < 1.645 ? 'no reliable difference yet' : z > 0 ? 'B is better' : 'A is better' };
}
