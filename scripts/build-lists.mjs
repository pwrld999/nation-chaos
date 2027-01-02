#!/usr/bin/env node
// Hill-list data for the tick-list posters. Parses the English Wikipedia list pages (which reproduce the Database of
// British and Irish Hills) into catalog/lists/*.json, and clips a Natural Earth coastline for the location maps.
//
//   node scripts/build-lists.mjs <dir>            parse <dir>/List_of_Munro_mountains.wiki etc. already saved there
//   node scripts/build-lists.mjs <dir> --fetch    download the pages (and Natural Earth land) into <dir> first
//
// Behind a proxy run with NODE_USE_ENV_PROXY=1. Nothing is guessed: a row that does not parse stops the run.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { osGridRef, parseGridRef } from '../art/osgrid.mjs';

const root = new URL('..', import.meta.url).pathname;
const dir = process.argv[2], fetchFirst = process.argv.includes('--fetch');
if (!dir) { console.error('usage: node scripts/build-lists.mjs <dir> [--fetch]'); process.exit(1); }
const RETRIEVED = process.env.LIST_DATE || new Date().toISOString().slice(0, 10);
const PAGES = { munros: 'List_of_Munro_mountains', wainwrights: 'List_of_Wainwrights' };
const NE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_land.geojson';
const wikiUrl = p => `https://en.wikipedia.org/wiki/${p}`;

if (fetchFirst) {
  await mkdir(dir, { recursive: true });
  for (const p of Object.values(PAGES)) {
    const r = await fetch(`https://en.wikipedia.org/w/index.php?title=${p}&action=raw`, { headers: { 'user-agent': 'research-script/1.0' } });
    if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`);
    await writeFile(`${dir}/${p}.wiki`, await r.text());
    await new Promise(r => setTimeout(r, 3000)); // be polite
  }
  const r = await fetch(NE); if (!r.ok) throw new Error(`Natural Earth: HTTP ${r.status}`);
  await writeFile(`${dir}/ne_10m_land.geojson`, await r.text());
}

// ---- helpers
const link = cell => {
  const m = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]\s*(?:\(([^)]*)\))?/.exec(cell);
  if (!m) throw new Error(`no link in cell: ${cell}`);
  return { target: m[1].trim(), name: (m[2] || m[1]).trim(), alt: m[3]?.trim() || null };
};
const num = s => { const v = Number(String(s).replace(/,/g, '').trim()); if (!Number.isFinite(v)) throw new Error(`not a number: ${s}`); return v; };
const lastCell = c => c.replace(/^\s*(?:style="[^"]*"\s*)?\|?/, '').trim(); // first cell may carry a style attribute

// ---- Munros: one table, grouped by the DoBIH section given in each row
async function munros() {
  const w = await readFile(`${dir}/${PAGES.munros}.wiki`, 'utf8');
  const t = w.slice(w.indexOf('==Munro mountains by height=='), w.indexOf('==Munro Tops by height=='));
  const asOf = /downloaded from[^.]*? on (\d+ \w+ \d{4})/.exec(t)?.[1] ?? null;
  const hills = t.split('\n|-').filter(r => r.includes('{{gbm4ibx')).map(r => {
    const c = r.trim().replace(/^\|/, '').split('||');
    if (c.length !== 13) throw new Error(`Munro row has ${c.length} cells: ${r.slice(0, 80)}`);
    const { name, alt } = link(c[2]), sec = /^(\d\d)([A-Z]): (.+)$/.exec(c[4].trim());
    if (!sec) throw new Error(`bad section: ${c[4]}`);
    const gridRef = /\{\{gbm4ibx\|([A-Z]{2}\d+)\}\}/.exec(c[11])[1];
    return { rank: num(lastCell(c[0])), name, alt, heightM: num(c[6]), gridRef, ...parseGridRef(gridRef), sectionCode: sec[1] + sec[2], section: sec[3] };
  });
  // consecutive sub-sections that share a name (08A/08B Cairngorms) become one group
  const groups = [];
  for (const h of [...hills].sort((a, b) => a.sectionCode.localeCompare(b.sectionCode) || b.heightM - a.heightM)) {
    let g = groups.at(-1);
    if (!g || g.name !== h.section || g.code.slice(0, 2) !== h.sectionCode.slice(0, 2)) groups.push(g = { code: h.sectionCode, name: h.section, hills: [] });
    // the database names a summit on a named ridge as "Ridge - Summit"; the summit is the Munro
    const [range, summit] = h.name.includes(' - ') ? h.name.split(' - ') : [null, h.name];
    g.hills.push({ name: summit, range, alt: h.alt, heightM: h.heightM, gridRef: h.gridRef, easting: h.easting, northing: h.northing });
  }
  for (const g of groups) g.hills.sort((a, b) => b.heightM - a.heightM);
  return {
    slug: 'munros', name: 'The Munros', count: hills.length, country: 'Scotland', region: 'Scottish Highlands & Islands',
    definition: 'Scottish mountains over 3,000 feet on the Scottish Mountaineering Club’s list',
    groupLabel: 'By hill-database section, south to north · highest first in each',
    // 282 names only stay readable on a large sheet, so the smallest print size is not offered
    formats: ['digital', 'a3', 'a2'],
    source: { title: 'List of Munro mountains (English Wikipedia)', url: wikiUrl(PAGES.munros), retrieved: RETRIEVED, licence: 'CC BY-SA 4.0',
      upstream: `Database of British and Irish Hills${asOf ? `, as downloaded by the page's editors on ${asOf}` : ''}`, upstreamUrl: 'https://www.hills-database.co.uk', upstreamLicence: 'Creative Commons Attribution (the Wikipedia page cites CC BY 3.0 Unported; the database site now states CC BY 4.0)' },
    groups,
  };
}

// ---- Wainwrights: heights and positions from the table, grouping from the page's "by book" lists
// The page links nine fells to differently titled articles in its two sections. Pairs matched by hand (same fell, same
// or near-same height): by-book link target -> table link target.
const SAME_FELL = { 'Catstycam': 'Catstye Cam', 'Hartsop above How': 'Hartsop Above How', 'Harter Fell, Mardale': 'Harter Fell (Mardale)', 'Wansfell': 'Baystones',
  'High Raise, Langdale': 'High Raise (Langdale)', 'High Seat, Lake District': 'High Seat (Lake District)', 'Sca Fell': 'Scafell', 'Old Man of Coniston': 'The Old Man of Coniston', 'Dodd (Lake District)': 'Dodd (Skiddaw)' };
// The table names Wansfell's highest point, Baystones. The fell in Wainwright's guide is Wansfell.
const FELL_NAME = { Baystones: { name: 'Wansfell', alt: 'Baystones' } };
async function wainwrights() {
  const w = await readFile(`${dir}/${PAGES.wainwrights}.wiki`, 'utf8');
  const t = w.slice(w.indexOf('==Wainwrights by height=='), w.indexOf('==Wainwright Outlying Fells by height=='));
  const byTarget = new Map();
  for (const r of t.split('\n|-').filter(r => /\|\|\s*[A-Z]{2}\d{6}\s*\|\|/.test(r))) {
    const c = r.trim().replace(/^\|/, '').split('||');
    if (c.length !== 10) throw new Error(`Wainwright row has ${c.length} cells: ${r.slice(0, 80)}`);
    const { target, name } = link(c[1]), gridRef = c[8].trim();
    if (byTarget.has(target)) throw new Error(`duplicate ${target}`);
    byTarget.set(target, { name, range: null, alt: null, ...FELL_NAME[target], heightM: num(c[3]), gridRef, ...parseGridRef(gridRef) });
  }
  const books = w.slice(w.indexOf('==Wainwrights by book=='), w.indexOf('== Hills where the Wainwright summit is not the highest point =='));
  const groups = [], used = new Set(), mismatches = [];
  for (const part of books.split(/\n===\s*/).slice(1)) {
    const title = /^Book (\w+): The (.+?)\s*===/.exec(part);
    if (!title) throw new Error(`bad book heading: ${part.slice(0, 60)}`);
    const g = { code: `Book ${title[1]}`, name: title[2], hills: [] };
    for (const line of part.split('\n').filter(l => l.startsWith('#'))) {
      const t0 = link(line).target, target = SAME_FELL[t0] ?? t0, h = byTarget.get(target), listed = /,\s*([\d,]+)(?:&nbsp;|\s)m/.exec(line);
      if (!h) throw new Error(`"${target}" is in ${g.code} but not in the height table`);
      if (used.has(target)) throw new Error(`"${target}" appears in two books`);
      used.add(target);
      if (listed && Math.abs(num(listed[1]) - h.heightM) > 1) mismatches.push({ name: h.name, table: h.heightM, bookList: num(listed[1]) });
      g.hills.push(h);
    }
    g.hills.sort((a, b) => b.heightM - a.heightM);
    groups.push(g);
  }
  const missing = [...byTarget.keys()].filter(k => !used.has(k));
  if (missing.length) throw new Error(`in the height table but in no book: ${missing.join(', ')}`);
  return {
    slug: 'wainwrights', name: 'The Wainwrights', count: used.size, country: 'England', region: 'Lake District',
    definition: 'The Lake District fells described in Alfred Wainwright’s seven Pictorial Guides',
    groupLabel: 'By Pictorial Guide, books one to seven · highest first in each', groupPrefix: true,
    source: { title: 'List of Wainwrights (English Wikipedia)', url: wikiUrl(PAGES.wainwrights), retrieved: RETRIEVED, licence: 'CC BY-SA 4.0',
      upstream: 'Database of British and Irish Hills (the page gives October 2018 as the date of its table)', upstreamUrl: 'https://www.hills-database.co.uk', upstreamLicence: 'Creative Commons Attribution (the Wikipedia page cites CC BY 3.0 Unported; the database site now states CC BY 4.0)' },
    nameNotes: { note: 'Fells the page links under different article titles in its table and its by-book lists, paired by hand.', pairs: SAME_FELL, renamed: FELL_NAME },
    heightNotes: mismatches.length ? { note: 'The page gives these fells a different height in its by-book list than in its table. The table value is used.', fells: mismatches } : undefined,
    groups,
  };
}

// ---- coastline: Natural Earth 1:10m land, projected to the National Grid, clipped to a box and thinned
function pointInRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
async function coast(list, box, tol) {
  const file = `${dir}/ne_10m_land.geojson`;
  if (!existsSync(file)) return null;
  const land = JSON.parse(await readFile(file, 'utf8'));
  const [e0, n0, e1, n1] = box, rings = [];
  const walk = poly => {
    for (const ring of poly) { // outer ring and holes alike: both are drawn as outlines
      // only rings that come near Britain are worth projecting
      if (!ring.some(([lon, lat]) => lon > -9.5 && lon < 2.5 && lat > 49.5 && lat < 61.5)) continue;
      const pts = [];
      for (const [lon, lat] of ring) {
        if (lon < -11 || lon > 4 || lat < 48.5 || lat > 62) { pts.push(null); continue; }
        const g = osGridRef(lat, lon); pts.push(g ? [g.easting, g.northing] : null);
      }
      // split where the ring leaves the grid, then keep runs that touch the box (with a margin so outlines run off the edge)
      let run = [];
      const flush = () => { if (run.length > 2 && run.some(([e, n]) => e > e0 && e < e1 && n > n0 && n < n1)) rings.push(run); run = []; };
      for (const p of pts) { if (!p) { flush(); continue; } const m = 60000; if (p[0] < e0 - m || p[0] > e1 + m || p[1] < n0 - m || p[1] > n1 + m) { flush(); continue; } const q = run.at(-1); if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) >= tol) run.push(p); }
      flush();
    }
  };
  for (const f of land.features) { const g = f.geometry; if (g.type === 'Polygon') walk(g.coordinates); else for (const p of g.coordinates) walk(p); }
  // sanity check: every hill should be on land. Test against the full-resolution polygons.
  const offshore = [];
  const inWin = ([lon, lat]) => lon > -9.5 && lon < 2.5 && lat > 49.5 && lat < 61.5, polys = [];
  for (const f of land.features) { const g = f.geometry; for (const p of g.type === 'Polygon' ? [g.coordinates] : g.coordinates) if (p[0].every(inWin)) polys.push(p[0].map(([lon, lat]) => { const g2 = osGridRef(lat, lon); return g2 ? [g2.easting, g2.northing] : [-1e7, -1e7]; })); }
  for (const g of list.groups) for (const h of g.hills) if (!polys.some(r => pointInRing(h.easting, h.northing, r))) offshore.push(h.name);
  return { box, rings: rings.map(r => r.map(([e, n]) => [Math.round(e / 100), Math.round(n / 100)])), offshore,
    source: { title: 'Natural Earth 1:10m Land', url: 'https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-land/', retrieved: RETRIEVED, licence: 'Public domain' } };
}

// ---- checks (the run fails rather than write doubtful data)
function check(list, { count, minM, maxM, box }) {
  const hills = list.groups.flatMap(g => g.hills), [e0, n0, e1, n1] = box;
  if (hills.length !== count) throw new Error(`${list.slug}: ${hills.length} hills, expected ${count}`);
  for (const h of hills) {
    if (!(h.heightM >= minM && h.heightM <= maxM)) throw new Error(`${list.slug}: ${h.name} height ${h.heightM} outside ${minM}–${maxM}`);
    if (!(h.easting >= e0 && h.easting <= e1 && h.northing >= n0 && h.northing <= n1)) throw new Error(`${list.slug}: ${h.name} at ${h.gridRef} is outside the expected area`);
  }
  const hs = hills.map(h => h.heightM);
  return { count: hills.length, highest: Math.max(...hs), lowest: Math.min(...hs) };
}

const SPEC = {
  // Munros: 3,000 ft is 914.4 m; Ben Nevis is the highest. Box: mainland Highlands, Skye and Mull.
  munros: { count: 282, minM: 914.4, maxM: 1345, box: [120000, 690000, 350000, 980000], mapBox: [100000, 640000, 420000, 985000], tol: 900 },
  // Wainwrights: Castle Crag (290 m) to Scafell Pike (978 m). Box: Lake District National Park.
  wainwrights: { count: 214, minM: 285, maxM: 980, box: [300000, 490000, 355000, 545000], mapBox: [283000, 462000, 368000, 552000], tol: 250 },
};
if (import.meta.url === `file://${process.argv[1]}`) {
  await mkdir(root + 'catalog/lists', { recursive: true });
  for (const [slug, make] of [['munros', munros], ['wainwrights', wainwrights]]) {
    const list = await make(), spec = SPEC[slug], summary = check(list, spec);
    const c = await coast(list, spec.mapBox, spec.tol);
    if (c) { list.map = { box: c.box, unit: '100 m (National Grid eastings, northings)', rings: c.rings, source: c.source }; if (c.offshore.length) console.warn(`${slug}: not on Natural Earth land (coarse coastline or a real error): ${c.offshore.join(', ')}`); }
    list.checks = { ...summary, expectedCount: spec.count, heightRangeM: [spec.minM, spec.maxM], areaBox: spec.box, onLand: c ? (c.offshore.length ? `${list.count - c.offshore.length} of ${list.count}` : 'all') : 'not checked' };
    await writeFile(`${root}catalog/lists/${slug}.json`, JSON.stringify(list, null, 1).replace(/\[\s+(-?\d+),\s+(-?\d+)\s+\]/g, '[$1,$2]') + '\n');
    console.log(`${slug}: ${summary.count} hills in ${list.groups.length} groups, ${summary.lowest}–${summary.highest} m${c ? `, ${c.rings.length} coast runs, ${c.rings.reduce((a, r) => a + r.length, 0)} points` : ''}`);
  }
}
