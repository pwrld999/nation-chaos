// Downloads elevation tiles for every peak, cross-checks the catalogue against the DEM, and writes compact grids.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { sampleGrid, encodeGrid } from './terrain.mjs';

const root = new URL('..', import.meta.url).pathname;
const peaks = JSON.parse(await readFile(root + 'catalog/peaks.json', 'utf8'));
const only = process.argv.slice(2);
await mkdir(root + 'catalog/terrain', { recursive: true });
const report = [];
for (const p of peaks) {
  if (only.length && !only.includes(p.slug)) continue;
  // 1) Catalogue cross-check: highest DEM cell within ±1.5 km of the stated summit.
  const probe = await sampleGrid({ lat: p.lat, lon: p.lon, widthKm: 3, heightKm: 3, cols: 121, rows: 121, z: 13 });
  // Only snap within 450 m: small hills often have a higher neighbour inside the probe window.
  const s = { max: -Infinity, maxRow: 60, maxCol: 60 };
  for (let r = 0; r < 121; r++) for (let c = 0; c < 121; c++) {
    if (Math.hypot(c - 60, r - 60) * 25 > 450) continue;
    const v = probe.data[r * 121 + c];
    if (v > s.max) { s.max = v; s.maxRow = r; s.maxCol = c; }
  }
  const offE = (s.maxCol / 120 - 0.5) * 3000, offN = (0.5 - s.maxRow / 120) * 3000;
  const offsetM = Math.round(Math.hypot(offE, offN));
  const demMax = Math.round(s.max);
  // Re-centre on the DEM summit so the marker sits on the drawn high point.
  const lat = p.lat + offN / 111320, lon = p.lon + offE / (111320 * Math.cos(p.lat * Math.PI / 180));
  const grid = await sampleGrid({ lat, lon, widthKm: p.spanKm, heightKm: p.spanKm * 1.1, cols: 180, rows: 198, z: 12 });
  await writeFile(`${root}catalog/terrain/${p.slug}.json`, JSON.stringify(encodeGrid(grid)));
  const flag = demMax - p.heightM > 15 || demMax - p.heightM < -70 || offsetM > 400 ? 'REVIEW' : 'ok';
  report.push({ slug: p.slug, heightM: p.heightM, demMax, diff: demMax - p.heightM, offsetM, flag });
  console.log(`${flag.padEnd(6)} ${p.slug.padEnd(24)} listed ${p.heightM}  dem ${demMax}  Δ${demMax - p.heightM}  offset ${offsetM} m`);
}
if (!only.length) await writeFile(root + 'catalog/terrain-check.json', JSON.stringify({ generated: new Date().toISOString().slice(0, 10), note: 'DEM is ~20-30 m resolution so summits read low; the summit is snapped to the highest DEM cell within 450 m. flag = DEM >15 m above or >70 m below the listed height, or snapped >400 m.', report }, null, 1));
