#!/usr/bin/env node
// Listing pack: everything needed to sell the digital prints on a third-party storefront that hosts the files and
// takes the payment, without deploying the store. For each product it writes, under launch/:
//   <slug>/<slug>.zip        the customer's download: vector PDFs in every colourway, plus a read-me with the licence and data credits
//   <slug>/listing-1.jpg     main listing image (the artwork itself, not a mock-up of a physical print)
//   <slug>/listing-2.jpg     the five colourways side by side
//   <slug>/listing-3.jpg     the second view (contour) where there is one
//   <slug>/listing.txt       title, price, tags and description to paste
//   listings.csv             the same for every product in one sheet
// It publishes nothing and contacts nobody.
//   node automation/listing-pack.mjs                 the starter set (see STARTER below)
//   node automation/listing-pack.mjs --all           every hill in the catalogue
//   node automation/listing-pack.mjs --only ben-nevis,tryfan
// Needs `npm run build` first (for the embedded fonts) and Playwright's Chromium.
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { root, arg } from './lib.mjs';
import { chromium } from '../tests/e2e/pw.mjs';
import { renderPoster, posterFacts, COLOURWAYS, STYLES } from '../art/render.mjs';
import { decodeGrid } from '../art/terrain.mjs';
import { renderTickList, textSizeMm } from '../art/ticklist.mjs';

const read = p => JSON.parse(readFileSync(root + p, 'utf8'));
const cfg = read('catalog/config.json'), peaks = read('catalog/peaks.json');
if (!existsSync(root + 'shared/fonts.gen.mjs')) { console.error('listing-pack: run `npm run build` first.'); process.exit(1); }
const fontCss = (await import('../shared/fonts.gen.mjs')).default;
const brand = cfg.brand.name, cwIds = cfg.colourOrder, styleIds = Object.keys(STYLES);
const price = n => `£${(n / 100).toFixed(2)}`;

// The hills most people have heard of, and two bundles that match well-known challenges.
const STARTER = ['ben-nevis', 'yr-wyddfa', 'scafell-pike', 'helvellyn', 'catbells', 'pen-y-fan', 'ben-lomond', 'mam-tor', 'tryfan', 'blencathra', 'buachaille-etive-mor', 'suilven'];
const BUNDLES = [
  { slug: 'national-three-peaks', name: 'National Three Peaks', hills: ['ben-nevis', 'scafell-pike', 'yr-wyddfa'], price: 1500, note: 'The highest summits of Scotland, England and Wales' },
  { slug: 'yorkshire-three-peaks', name: 'Yorkshire Three Peaks', hills: ['pen-y-ghent', 'whernside', 'ingleborough'], price: 1500, note: 'The three hills of the Yorkshire Dales challenge walk' },
];

const CREDITS = `Drawn by ${brand} from the Terrain Tiles dataset (Mapzen; Registry of Open Data on AWS).
United Kingdom terrain data © Environment Agency copyright and/or database right 2015. All rights reserved. Used under the Open Government Licence v3.0.
Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers.
SRTM terrain data courtesy of the U.S. Geological Survey.
Typefaces: Fraunces, Hanken Grotesk and IBM Plex Mono, SIL Open Font License.`;

const readme = (title, files) => `${brand} — ${title}
${'='.repeat(brand.length + 3 + title.length)}

Thank you for buying this print.

WHAT IS IN THIS FOLDER
${files.map(f => '  ' + f).join('\n')}

Every file is a vector PDF in A-series proportions (the same shape as A4, A3 and A2).
It stays sharp at any size, so one file prints at A4 on a home printer or at A2 in a print shop.

PRINTING
  At home:      open the PDF, choose "Fit to page", and use the heaviest matte paper your printer takes.
  Print shop:   send them the PDF and ask for a matte or fine-art paper at A4, A3 or A2.
  Frames:       A-series frames are sold by most framers and high-street shops.
Colours on paper differ a little from colours on a screen. The dark colourways use a lot of ink.

LICENCE
  For your own personal use and for gifts. You may print it as many times as you like for yourself.
  Please do not resell the files or prints, or share the files publicly.

NOT A MAP
  Heights are exaggerated and fine detail is smoothed. These are pictures and must never be used for navigation.

DATA CREDITS
${CREDITS.split('\n').map(l => '  ' + l).join('\n')}
`;

const master = (peak, grid, style, cw) => renderPoster(peak, grid, { style, colourway: cw, sheet: peaks.indexOf(peak) + 1 })
  .replace(/<style>/, `<desc>${CREDITS.replace(/&/g, '&amp;').replace(/\n/g, ' ')} Not for navigation.</desc><style>${fontCss}`);

const tagsFor = peak => {
  const area = peak.region.replace(/\s*\(.*\)/, '').replace(/&/g, 'and');
  const t = [`${peak.name} print`, `${peak.name} wall art`, `${area} print`, 'mountain wall art', 'hillwalking gift', 'gift for walkers', 'printable wall art',
    'digital download', 'contour map art', 'topographic print', 'hiking gift', `${peak.country} print`.replace('Northern Ireland', 'N Ireland'),
    peak.classes?.includes('Munro') ? 'munro print' : peak.classes?.includes('Wainwright') ? 'wainwright print' : 'mountain print'];
  return [...new Set(t.map(s => s.toLowerCase()).filter(s => s.length <= 20))].slice(0, 13);   // common marketplace limits: 13 tags, 20 characters each
};

const listingFor = (peak, facts) => {
  const title = `${peak.name} Print, ${peak.region.replace(/\s*\(.*\)/, '')} | Printable Mountain Wall Art | Ridgeline and Contour | Digital Download A4 A3 A2`;
  const desc = `${peak.name}${peak.altName ? ` (${peak.altName})` : ''}, ${facts.heightLabel}, ${peak.region}, ${peak.country}. ${peak.blurb}

This is an instant digital download. No physical item is posted.

WHAT YOU GET
One zip file with ${styleIds.length * cwIds.length} print-ready vector PDFs:
- ${styleIds.length} drawings of the hill: ${styleIds.map(s => STYLES[s].toLowerCase()).join(' and ')}
- each in ${cwIds.length} colourways: ${cwIds.map(c => COLOURWAYS[c].name).join(', ')}
- a read-me with printing notes

The files are vector, so they stay sharp at any size. They are in A-series proportions and print at A4, A3 or A2 without cropping.

HOW IT IS MADE
Each print is drawn by code from open elevation data: the shape on the page is the measured shape of the hill, not a sketch. The ridgeline view looks north with heights exaggerated; the contour view is north-up like a map. The height${facts.gridRef ? ', coordinates and OS grid reference' : ' and coordinates'} of the summit are printed under the name.

GOOD TO KNOW
- For personal use and gifts. Not for resale.
- Colours on paper differ a little from colours on a screen.
- This is a picture, not a map, and must not be used for navigation.
- Terrain data © Environment Agency (Open Government Licence v3.0), Copernicus EU-DEM and USGS SRTM, via the Terrain Tiles dataset.`;
  return { title, desc, tags: tagsFor(peak), price: cfg.formats.find(f => f.id === 'digital').price };
};

const allLists = existsSync(root + 'catalog/lists') ? readdirSync(root + 'catalog/lists').filter(f => f.endsWith('.json')).sort().map(f => read(`catalog/lists/${f}`)) : [];
const only = arg('only') ? arg('only').split(',') : null;
const lists = only ? allLists.filter(l => only.includes(l.slug)) : allLists;
const want = only ? only.filter(s => !allLists.some(l => l.slug === s)) : arg('all') ? peaks.map(p => p.slug) : STARTER;
const bundles = arg('only') ? [] : BUNDLES;
const needed = [...new Set([...want, ...bundles.flatMap(b => b.hills)])];
const missing = needed.filter(s => !peaks.find(p => p.slug === s));
if (missing.length) { console.error('listing-pack: not in the catalogue: ' + missing.join(', ')); process.exit(1); }

const outRoot = `${root}${arg('out', 'launch')}/`;
const tmp = `${root}out/listing-pack-tmp/`;
rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1000, height: 1414 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const PAGE_CSS = 'html,body{margin:0;background:#fff}svg{display:block}';

async function pdf(svg, path) {
  await page.setContent(`<style>@page{size:297mm 420mm;margin:0}${PAGE_CSS}svg{width:297mm;height:419.7mm}</style>${svg}`);
  await page.evaluate(() => document.fonts.ready);
  await page.pdf({ path, width: '297mm', height: '420mm', printBackground: true });
}
async function shot(html, path, w, h) {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<style>${PAGE_CSS}</style>${html}`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path, type: 'jpeg', quality: 88 });
}
// A flat presentation of the artwork on a plain ground. Deliberately not a photo-style mock-up: no print exists to photograph.
const card = (svgs, cols, label) => `<div style="box-sizing:border-box;width:100vw;height:100vh;background:#E9E4D8;display:grid;grid-template-columns:repeat(${cols},1fr);gap:2.2vw;padding:${label ? '4vw 4vw 9vw' : '5vw'};align-items:center;justify-items:center;position:relative">`
  + svgs.map(s => `<div style="width:100%;max-height:100%;aspect-ratio:1000/1414;box-shadow:0 1.2vw 3vw rgba(30,25,15,.22)">${s.replace('style="--tt-bg', 'style="width:100%;height:100%;--tt-bg')}</div>`).join('')
  + (label ? `<div style="position:absolute;left:0;right:0;bottom:3vw;text-align:center;font:500 2vw 'IBM Plex Mono',monospace;letter-spacing:.16em;color:#1B2421">${label}</div>` : '') + `</div>`;

const built = {}, rows = [];
for (const slug of needed) {
  const peak = peaks.find(p => p.slug === slug), grid = decodeGrid(read(`catalog/terrain/${slug}.json`));
  const dir = `${tmp}${slug}/`; mkdirSync(dir, { recursive: true });
  const files = [];
  for (const style of styleIds) for (const cw of cwIds) {
    const name = `${slug}-${style}-${cw}.pdf`;
    await pdf(master(peak, grid, style, cw), dir + name);
    files.push(name);
  }
  built[slug] = { peak, grid, dir, files };
  process.stdout.write(`  drew ${slug}\n`);
}

function zip(zipPath, dir, names) { rmSync(zipPath, { force: true }); execFileSync('zip', ['-q', '-X', '-j', zipPath, ...names.map(n => dir + n)]); }

for (const slug of want) {
  const { peak, grid, dir, files } = built[slug], facts = posterFacts(peak, grid), L = listingFor(peak, facts);
  const out = `${outRoot}${slug}/`; rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
  writeFileSync(dir + 'READ-ME.txt', readme(peak.name, files));
  zip(`${out}${slug}.zip`, dir, [...files, 'READ-ME.txt']);
  await shot(card([master(peak, grid, 'ridgeline', 'ink')], 1), `${out}listing-1.jpg`, 1500, 2000);
  await shot(card(cwIds.map(c => master(peak, grid, 'ridgeline', c)), cwIds.length, `${cwIds.length} COLOURWAYS INCLUDED`), `${out}listing-2.jpg`, 2000, 860);
  await shot(card([master(peak, grid, 'contour', 'ink'), master(peak, grid, 'contour', 'night')], 2, 'CONTOUR VIEW INCLUDED'), `${out}listing-3.jpg`, 2000, 1600);
  writeFileSync(`${out}listing.txt`, `TITLE\n${L.title}\n\nPRICE\n${price(L.price)}\n\nTAGS\n${L.tags.join(', ')}\n\nDESCRIPTION\n${L.desc}\n`);
  rows.push({ slug, file: `${slug}/${slug}.zip`, ...L });
}
for (const b of bundles) {
  const out = `${outRoot}${b.slug}/`; rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
  const dir = `${tmp}${b.slug}/`; mkdirSync(dir, { recursive: true });
  const parts = b.hills.map(s => built[s]), files = parts.flatMap(p => p.files);
  writeFileSync(dir + 'READ-ME.txt', readme(b.name, files));
  rmSync(`${out}${b.slug}.zip`, { force: true });
  execFileSync('zip', ['-q', '-X', '-j', `${out}${b.slug}.zip`, ...parts.flatMap(p => p.files.map(f => p.dir + f)), dir + 'READ-ME.txt']);
  await shot(card(parts.map(p => master(p.peak, p.grid, 'ridgeline', 'ink')), 3, `${b.name.toUpperCase()} · SET OF THREE`), `${out}listing-1.jpg`, 2000, 1250);
  await shot(card(parts.map(p => master(p.peak, p.grid, 'ridgeline', 'night')), 3, `${cwIds.length} COLOURWAYS INCLUDED`), `${out}listing-2.jpg`, 2000, 1250);
  await shot(card(parts.map(p => master(p.peak, p.grid, 'contour', 'ink')), 3, 'CONTOUR VIEWS INCLUDED'), `${out}listing-3.jpg`, 2000, 1250);
  const names = parts.map(p => p.peak.name), single = cfg.formats.find(f => f.id === 'digital').price;
  const title = `${b.name} Print Set | ${names.join(', ')} | Printable Mountain Wall Art | Digital Download A4 A3 A2`;
  const desc = `${b.note}: ${parts.map(p => `${p.peak.name} (${p.peak.heightM.toLocaleString('en-GB')} m)`).join(', ')}.

This is an instant digital download. No physical item is posted.

WHAT YOU GET
One zip file with ${files.length} print-ready vector PDFs: for each of the three hills, ${styleIds.length} drawings (${styleIds.map(s => STYLES[s].toLowerCase()).join(' and ')}) in ${cwIds.length} colourways (${cwIds.map(c => COLOURWAYS[c].name).join(', ')}), plus a read-me with printing notes. Bought one at a time the three would be ${price(single * 3)}.

The files are vector, so they stay sharp at any size. They are in A-series proportions and print at A4, A3 or A2 without cropping. The three make a matching set for a wall.

HOW IT IS MADE
Each print is drawn by code from open elevation data: the shape on the page is the measured shape of the hill. The height and position of each summit are printed under its name.

GOOD TO KNOW
- For personal use and gifts. Not for resale.
- Colours on paper differ a little from colours on a screen.
- These are pictures, not maps, and must not be used for navigation.
- Terrain data © Environment Agency (Open Government Licence v3.0), Copernicus EU-DEM and USGS SRTM, via the Terrain Tiles dataset.`;
  const tags = [...new Set([`${b.name} print`.toLowerCase(), 'three peaks gift', 'three peaks print', 'mountain wall art', 'hillwalking gift', 'gift for walkers', 'printable wall art', 'digital download', 'contour map art', 'topographic print', 'hiking gift', 'set of 3 prints', 'challenge gift'].filter(s => s.length <= 20))].slice(0, 13);
  writeFileSync(`${out}listing.txt`, `TITLE\n${title}\n\nPRICE\n${price(b.price)}\n\nTAGS\n${tags.join(', ')}\n\nDESCRIPTION\n${desc}\n`);
  rows.push({ slug: b.slug, file: `${b.slug}/${b.slug}.zip`, title, desc, tags, price: b.price });
}

// ---- tick-list posters: one sheet per list, in every colourway
const LIST_CREDITS = `Drawn by ${brand}.
Hill names, heights and positions: Database of British and Irish Hills (Creative Commons Attribution), as reproduced on English Wikipedia (CC BY-SA 4.0).
Coastline: Natural Earth (public domain).
Typefaces: Fraunces, Hanken Grotesk and IBM Plex Mono, SIL Open Font License.`;
const listMaster = (l, cw) => renderTickList(l, { colourway: cw })
  .replace(/<style>/, `<desc>${LIST_CREDITS.replace(/&/g, '&amp;').replace(/\n/g, ' ')} Not for navigation.</desc><style>${fontCss}`);
for (const l of lists) {
  const out = `${outRoot}${l.slug}/`; rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
  const dir = `${tmp}${l.slug}/`; mkdirSync(dir, { recursive: true });
  const files = [];
  for (const cw of cwIds) { const name = `${l.slug}-tick-list-${cw}.pdf`; await pdf(listMaster(l, cw), dir + name); files.push(name); }
  const mm = { A4: textSizeMm(l, 210), A3: textSizeMm(l, 297), A2: textSizeMm(l, 420) };
  const smallest = Object.entries(mm).find(([, v]) => v >= 2.4)?.[0] || 'A2';   // below about 2.4 mm the names are too small to read comfortably
  const sizeNote = `Hill names print ${Object.entries(mm).map(([k, v]) => `${v} mm tall at ${k}`).join(', ')}. Print at ${smallest} or larger.`;
  writeFileSync(dir + 'READ-ME.txt', readme(`${l.name} tick list`, files).replace('PRINTING\n', `PRINTING\n  Size:         ${sizeNote}\n`)
    .replace('so one file prints at A4 on a home printer or at A2 in a print shop.', `so a print shop can make it at ${smallest} or any larger A size.`)
    .replace('ask for a matte or fine-art paper at A4, A3 or A2.', `ask for a matte paper you can write on, at ${smallest} or larger.`)
    .replace(/Heights are exaggerated and fine detail is smoothed\. These are pictures/, 'This is a checklist with a small location sketch. It is a picture')
    .replace(/DATA CREDITS\n[\s\S]*$/, `DATA CREDITS\n${LIST_CREDITS.split('\n').map(x => '  ' + x).join('\n')}\n`));
  zip(`${out}${l.slug}.zip`, dir, [...files, 'READ-ME.txt']);
  await shot(card([listMaster(l, 'ink')], 1), `${out}listing-1.jpg`, 1500, 2000);
  await shot(card(cwIds.map(c => listMaster(l, c)), cwIds.length, `${cwIds.length} COLOURWAYS INCLUDED`), `${out}listing-2.jpg`, 2000, 860);
  await shot(`<div style="width:100vw;height:100vh;overflow:hidden;background:#E9E4D8"><div style="width:108.7vw;margin:-60.9vw 0 0 -4.35vw">${listMaster(l, 'ink').replace('style="--tt-bg', 'style="width:100%;height:auto;display:block;--tt-bg')}</div></div>`, `${out}listing-3.jpg`, 2000, 1500);
  const hills = l.groups.flatMap(g => g.hills), hi = Math.max(...hills.map(h => h.heightM)), lo = Math.min(...hills.map(h => h.heightM));
  const short = l.name.replace(/^The /, ''), one = short.replace(/s$/, '');
  const title = `${short} Tick List Poster | All ${l.count} ${short} Checklist | ${one} Bagging Chart | Printable Digital Download | Hillwalking Gift`;
  const desc = `${l.name}: ${l.definition}. All ${l.count}, from ${Math.round(lo).toLocaleString('en-GB')} m to ${Math.round(hi).toLocaleString('en-GB')} m, each with a circle to fill in as you climb it, its height in metres, and a sketch map of where they are.

This is an instant digital download. No physical item is posted.

WHAT YOU GET
One zip file with ${files.length} print-ready vector PDFs, one in each colourway (${cwIds.map(c => COLOURWAYS[c].name).join(', ')}), plus a read-me with printing notes.

SIZE
${sizeNote} The files are vector and in A-series proportions, so a print shop can make them any A size without cropping.

GOOD TO KNOW
- For personal use and gifts. Not for resale.
- Use a pen that suits your paper: test it on a corner first.
- Colours on paper differ a little from colours on a screen.
- This is a checklist, not a map, and must not be used for navigation.
- Hill data: Database of British and Irish Hills, via English Wikipedia (CC BY-SA 4.0), read on ${l.source.retrieved}. Lists are revised from time to time as hills are re-surveyed.`;
  const tags = [...new Set([`${one} tick list`, `${one} poster`, `${one} bagging`, `${one} checklist`, `${one} chart`, `${short} print`, 'hillwalking gift', 'gift for walkers', 'printable wall art', 'digital download', 'hiking gift', `${l.country} print`, 'hill bagging'].map(x => x.toLowerCase()).filter(x => x.length <= 20))].slice(0, 13);
  const pr = cfg.formats.find(f => f.id === 'digital').price;
  writeFileSync(`${out}listing.txt`, `TITLE\n${title}\n\nPRICE\n${price(pr)}\n\nTAGS\n${tags.join(', ')}\n\nDESCRIPTION\n${desc}\n`);
  rows.push({ slug: l.slug, file: `${l.slug}/${l.slug}.zip`, title, desc, tags, price: pr });
  process.stdout.write(`  drew ${l.slug}\n`);
}
await browser.close();
rmSync(tmp, { recursive: true, force: true });

const q = s => `"${String(s).replace(/"/g, '""')}"`;
writeFileSync(`${outRoot}listings.csv`, ['slug,price_gbp,title,tags,file,images,description', ...rows.map(r =>
  [r.slug, (r.price / 100).toFixed(2), q(r.title), q(r.tags.join(', ')), r.file, q([1, 2, 3].map(i => `${r.slug}/listing-${i}.jpg`).join(' ')), q(r.desc)].join(','))].join('\n') + '\n');
console.log(`listing-pack: ${rows.length} product(s) written to ${outRoot.replace(root, '')} — nothing was published.`);
