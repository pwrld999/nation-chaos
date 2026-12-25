import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { osGridRef } from '../art/osgrid.mjs';
import { renderPoster, COLOURWAYS } from '../art/render.mjs';
import { decodeGrid, decodePNG } from '../art/terrain.mjs';
import { unitEconomics, recommendPrices, viabilityModel, visitorsNeeded } from '../shared/pricing.mjs';
import { classify, draftReply } from '../shared/support.mjs';
import { scoreOpportunities } from '../scripts/bizdb.mjs';

const root = new URL('..', import.meta.url).pathname;
const cfg = JSON.parse(readFileSync(root + 'catalog/config.json', 'utf8'));
const peaks = JSON.parse(readFileSync(root + 'catalog/peaks.json', 'utf8'));

test('OS grid reference: Ben Nevis summit is NN 1667 7128', () => {
  assert.equal(osGridRef(56.7969, -5.0036, 8).ref, 'NN 1667 7128');
  assert.equal(osGridRef(54.4542, -3.2116, 4).ref.slice(0, 2), 'NY'); // Scafell Pike
  assert.equal(osGridRef(53.0685, -4.0763, 4).ref.slice(0, 2), 'SH'); // Yr Wyddfa
  assert.equal(osGridRef(60, 20), null); // outside the grid
});

test('catalogue: every peak has terrain, unique slug and a sane DEM cross-check', () => {
  const check = JSON.parse(readFileSync(root + 'catalog/terrain-check.json', 'utf8')).report;
  assert.equal(new Set(peaks.map(p => p.slug)).size, peaks.length);
  for (const p of peaks) {
    const g = decodeGrid(JSON.parse(readFileSync(`${root}catalog/terrain/${p.slug}.json`, 'utf8')));
    assert.equal(g.data.length, g.cols * g.rows, p.slug);
    const c = check.find(r => r.slug === p.slug);
    assert.ok(c, `no DEM check for ${p.slug}`);
    assert.ok(c.diff <= 15 && c.diff >= -80, `${p.slug}: DEM ${c.demMax} vs listed ${p.heightM}`);
    assert.ok(c.offsetM <= 450, `${p.slug}: summit moved ${c.offsetM} m`);
  }
});

test('renderer: both styles produce well-formed, escaped SVG with hooks for personalisation', () => {
  const p = { ...peaks[0], name: 'Test & <Hill>' };
  const g = decodeGrid(JSON.parse(readFileSync(`${root}catalog/terrain/${peaks[0].slug}.json`, 'utf8')));
  for (const style of ['ridgeline', 'contour']) {
    const svg = renderPoster(p, g, { style, colourway: 'night', watermark: true, personal: 'A "quote" & more' });
    assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'));
    assert.ok(svg.includes('Test &amp; &lt;Hill&gt;') && !svg.includes('<Hill>'));
    assert.ok(svg.includes(`--tt-bg:${COLOURWAYS.night.bg}`));
    assert.match(svg, /<text class="tt-personal" data-tt="personal"[^>]*>A &quot;quote&quot; &amp; more<\/text>/);
    assert.match(svg, /<g data-tt="wm">.*?<\/g>/);
    assert.ok(!/NaN|undefined/.test(svg), 'no NaN/undefined in output');
  }
});

test('PNG decoder rejects non-PNG input', () => { assert.throws(() => decodePNG(Buffer.alloc(64))); });

test('unit economics: A3 contribution adds up', () => {
  const a3 = cfg.formats.find(f => f.id === 'a3'), u = unitEconomics(a3, cfg);
  assert.equal(u.revenue, a3.price + cfg.shipping.flat);
  assert.equal(u.fee, Math.round(u.revenue * 0.015) + 20);
  assert.equal(u.contribution, u.revenue - u.fee - a3.cost - cfg.shipping.supplierCost);
  const d = unitEconomics(cfg.formats.find(f => f.id === 'digital'), cfg);
  assert.equal(d.cost, 0); assert.ok(d.marginPct > 90);
});

test('pricing: never recommends below the margin floor, and reacts to cost shocks', () => {
  const comp = JSON.parse(readFileSync(root + 'db/competitors.json', 'utf8'));
  for (const r of recommendPrices(cfg, comp)) if (r.format !== 'digital') assert.ok(r.after.marginPct >= 40, `${r.format} ${r.after.marginPct}`);
  const shock = structuredClone(cfg); shock.formats.find(f => f.id === 'a4').cost = 1400;
  const a4 = recommendPrices(shock, comp).find(r => r.format === 'a4');
  assert.equal(a4.action, 'raise'); assert.ok(a4.after.marginPct >= 40);
  const weak = recommendPrices(cfg, comp, { a3: { views: 1000, orders: 1 } }).find(r => r.format === 'a3');
  assert.ok(weak.reasons.some(x => /weak/.test(x)));
  const thin = recommendPrices(cfg, comp, { a3: { views: 20, orders: 5 } }).find(r => r.format === 'a3');
  assert.ok(thin.reasons.some(x => /Not enough traffic/.test(x)), 'small samples must not move prices');
});

test('viability model is internally consistent', () => {
  const need = visitorsNeeded(cfg, 500000, 1.5);
  const m = viabilityModel(cfg, { visitors: need, conversionPct: 1.5 });
  assert.ok(m.profitP >= 495000 && m.profitP <= 510000, String(m.profitP));
  assert.ok(viabilityModel(cfg, { visitors: 1000, conversionPct: 1, fixedCostsP: 5200 }).profitP < viabilityModel(cfg, { visitors: 1000, conversionPct: 1 }).profitP);
});

test('support: classification and drafts', () => {
  assert.equal(classify('Hi, where is my order? It has not arrived and I have no tracking').intent, 'where_is_order');
  assert.equal(classify('The print arrived creased and torn at the corner').intent, 'damaged');
  assert.equal(classify('I made a typo in the name, can you change it?').intent, 'change_order');
  assert.equal(classify('Can you make one for a different hill that is not listed?').intent, 'custom_hill');
  assert.equal(classify('asdf qwerty').intent, 'other');
  const paid = draftReply({ name: 'Anna Smith', message: 'please cancel my order', order: { ref: 'TT-ABC234', status: 'paid' }, cfg });
  assert.match(paid.draft, /^Hi Anna,/); assert.match(paid.draft, /cancel and refund it in full/);
  const printed = draftReply({ name: '', message: 'I want a refund', order: { ref: 'TT-ABC234', status: 'dispatched' }, cfg });
  assert.match(printed.draft, /can't be returned for a change of mind/); assert.ok(printed.flags.length);
  const dmg = draftReply({ name: 'Bo', message: 'it arrived damaged', order: null, cfg });
  assert.match(dmg.draft, /free reprint or a full refund/);
  const unk = draftReply({ name: 'Bo', message: 'hello there friend', order: null, cfg });
  assert.ok(unk.flags.some(f => /Low confidence/.test(f)));
});

test('research database: 20+ opportunities, every evidence id resolves, selected option ranks first', () => {
  const ranked = scoreOpportunities(), ids = new Set(JSON.parse(readFileSync(root + 'db/sources.json', 'utf8')).map(s => s.id));
  assert.ok(ranked.length >= 20);
  for (const o of ranked) for (const e of o.evidence) assert.ok(ids.has(e), `${o.id} cites missing source ${e}`);
  assert.equal(ranked[0].id, 'o01');
});
