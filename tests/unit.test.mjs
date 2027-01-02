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

// ---- tick-list posters
import { parseGridRef } from '../art/osgrid.mjs';
import { renderTickList, textSizeMm, textWidth, listFacts } from '../art/ticklist.mjs';
const list = slug => JSON.parse(readFileSync(`${root}catalog/lists/${slug}.json`, 'utf8'));
const hillsOf = l => l.groups.flatMap(g => g.hills);

test('grid reference parser agrees with the lat/lon conversion', () => {
  assert.deepEqual(parseGridRef('NN166712'), { easting: 216650, northing: 771250 }); // Ben Nevis, centre of the 100 m square
  for (const [lat, lon, ref] of [[56.7969, -5.0036, 'NN166712'], [54.4542, -3.2116, 'NY215072']]) {
    const a = osGridRef(lat, lon), b = parseGridRef(ref);
    assert.ok(Math.hypot(a.easting - b.easting, a.northing - b.northing) < 100, ref);
  }
  assert.throws(() => parseGridRef('NN16671')); assert.throws(() => parseGridRef('II123456')); assert.throws(() => parseGridRef('166712'));
});

test('hill lists: counts, height ranges, positions, sources', () => {
  const m = list('munros'), w = list('wainwrights'), mh = hillsOf(m), wh = hillsOf(w);
  assert.equal(mh.length, 282); assert.equal(m.count, 282);
  assert.equal(wh.length, 214); assert.equal(w.count, 214);
  assert.deepEqual(w.groups.map(g => g.hills.length), [35, 36, 27, 30, 24, 29, 33], 'fells per Pictorial Guide');
  assert.deepEqual(w.groups.map(g => g.name), ['Eastern Fells', 'Far Eastern Fells', 'Central Fells', 'Southern Fells', 'Northern Fells', 'North Western Fells', 'Western Fells']);
  for (const h of mh) {
    assert.ok(h.heightM >= 914.4 && h.heightM <= 1345, `${h.name} ${h.heightM}`); // 3,000 ft and up
    assert.ok(h.easting > 120000 && h.easting < 350000 && h.northing > 690000 && h.northing < 980000, `${h.name} ${h.gridRef} is in the Highlands or Islands`);
  }
  for (const h of wh) {
    assert.ok(h.heightM >= 285 && h.heightM <= 980, `${h.name} ${h.heightM}`);
    assert.ok(h.easting > 300000 && h.easting < 355000 && h.northing > 490000 && h.northing < 545000, `${h.name} ${h.gridRef} is in the Lake District`);
  }
  for (const l of [m, w]) {
    const hs = hillsOf(l);
    assert.equal(new Set(hs.map(h => h.gridRef)).size, hs.length, `${l.slug}: no two hills share a grid reference`);
    for (const h of hs) { assert.ok(h.name && !h.name.includes(' - ') && !/[[\]{}|]/.test(h.name), h.name); assert.deepEqual(parseGridRef(h.gridRef), { easting: h.easting, northing: h.northing }); }
    for (const g of l.groups) assert.deepEqual(g.hills.map(h => h.heightM), g.hills.map(h => h.heightM).sort((a, b) => b - a), `${l.slug} ${g.name}: highest first`);
    assert.match(l.source.url, /^https:\/\/en\.wikipedia\.org\/wiki\//); assert.match(l.source.retrieved, /^\d{4}-\d\d-\d\d$/); assert.equal(l.source.licence, 'CC BY-SA 4.0');
    assert.equal(l.checks.onLand, 'all'); assert.ok(l.map.rings.length > 0);
  }
  assert.deepEqual(listFacts(m).highest, { name: 'Ben Nevis', heightM: 1345 });
  assert.deepEqual([listFacts(w).highest.name, listFacts(w).lowest.name, listFacts(w).lowest.heightM], ['Scafell Pike', 'Castle Crag', 290]);
  assert.ok(ids().has('s51') && ids().has('s52') && ids().has('s53'), 'list sources are in the research database');
});
const ids = () => new Set(JSON.parse(readFileSync(root + 'db/sources.json', 'utf8')).map(s => s.id));

test('hill lists agree with the independently checked single-hill catalogue', () => {
  for (const [cls, slug] of [['Munro', 'munros'], ['Wainwright', 'wainwrights']]) {
    const hs = hillsOf(list(slug)), mine = peaks.filter(p => p.classes.includes(cls));
    assert.ok(mine.length >= 5);
    for (const p of mine) {
      const g = osGridRef(p.lat, p.lon), near = hs.map(h => ({ h, d: Math.hypot(h.easting - g.easting, h.northing - g.northing) })).sort((a, b) => a.d - b.d)[0];
      assert.ok(near.d < 200, `${p.name}: nearest ${cls} is ${Math.round(near.d)} m away`);
      assert.ok(Math.abs(near.h.heightM - p.heightM) <= 1.5, `${p.name}: ${p.heightM} m in the catalogue, ${near.h.heightM} m in the list`);
    }
  }
});

test('tick-list renderer: every hill drawn once, escaped, inside the sheet, with the shared hooks', () => {
  for (const slug of ['munros', 'wainwrights']) {
    const l = list(slug), hs = hillsOf(l);
    const svg = renderTickList(l, { colourway: 'night', watermark: true, personal: 'A "quote" & more' });
    assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'));
    assert.ok(!/NaN|undefined|Infinity/.test(svg), 'no NaN/undefined in output');
    assert.ok(svg.includes(`--tt-bg:${COLOURWAYS.night.bg}`));
    assert.match(svg, /style="--tt-bg:[^"]*"/); assert.match(svg, /<style>/); // what the download step rewrites
    assert.match(svg, /<text class="tt-personal" data-tt="personal"[^>]*>A &quot;quote&quot; &amp; more<\/text>/);
    assert.match(svg, /<g data-tt="wm">.*?<\/g>/);
    const ticks = svg.match(/<g class="tt-ticks">(.*?)<\/g>/)[1].match(/<circle /g);
    assert.equal(ticks.length, l.count, 'one circle per hill');
    const names = [...svg.match(/<g class="tt-names">(.*?)<\/g>/)[1].matchAll(/<text x="([\d.]+)" y="([\d.]+)"[^>]*>([^<]*)<\/text>/g)];
    assert.equal(names.length, l.count);
    const unesc = s => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    assert.deepEqual(names.map(n => unesc(n[3])).sort(), hs.map(h => h.name).sort(), 'every name appears exactly once');
    for (const [, x, y] of names) assert.ok(+x >= 70 && +x < 930 && +y > 360 && +y < 1330, `name at ${x},${y} is inside the list area`);
    assert.equal(new Set(names.map(n => `${n[1]},${n[2]}`)).size, names.length, 'no two names share a position');
    for (const h of hs) assert.ok(svg.includes(`>${Math.round(h.heightM).toLocaleString('en-GB')}<`), `${h.name} height`);
    assert.match(svg, /DATABASE OF BRITISH AND IRISH HILLS, VIA WIKIPEDIA \(CC BY-SA 4\.0\)/, 'attribution is on the sheet');
    const thumb = renderTickList(l, { detail: 'thumb' });
    assert.ok(!thumb.includes('<g class="tt-names">') && thumb.match(/<circle /g).length >= l.count && thumb.length < svg.length);
  }
  const odd = structuredClone(list('wainwrights')); odd.groups[0].hills[0].name = 'Test & <Fell>';
  const svg = renderTickList(odd); assert.ok(svg.includes('Test &amp; &lt;Fell&gt;') && !svg.includes('<Fell>'));
  assert.ok(textWidth('Mullach Coire Mhic Fhearchair') > textWidth('Ben More') * 2);
});

test('tick-list text stays readable at the sizes sold', () => {
  const m = list('munros'), w = list('wainwrights');
  assert.ok(textSizeMm(w, 297) >= 3, `Wainwrights at A3: ${textSizeMm(w, 297)} mm`);
  assert.ok(textSizeMm(w, 210) >= 2.3, `Wainwrights at A4: ${textSizeMm(w, 210)} mm`);
  assert.ok(textSizeMm(m, 420) >= 3.5, `Munros at A2: ${textSizeMm(m, 420)} mm`);
  assert.ok(textSizeMm(m, 297) >= 2.5, `Munros at A3: ${textSizeMm(m, 297)} mm`);
  assert.ok(!m.formats.includes('a4') && textSizeMm(m, 210) < 2.3, 'A4 is withheld for the Munros because the text would be too small');
});
