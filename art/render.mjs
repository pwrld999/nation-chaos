// Poster renderer: elevation grid -> SVG. Two styles: 'ridgeline' (stacked profiles, looking north) and 'contour' (plan view).
// Colours are CSS custom properties so the storefront can recolour a print live; text hooks carry ids for personalisation.
import { osGridRef } from './osgrid.mjs';

export const COLOURWAYS = {
  ink:      { name: 'Ink on Paper', bg: '#F3EEE3', ink: '#1B2421', accent: '#D8492B', soft: '#8A8474' },
  night:    { name: 'Night Navigation', bg: '#16233A', ink: '#EFE9DC', accent: '#F2A65A', soft: '#7F8CA3' },
  moss:     { name: 'Moss', bg: '#E6EADB', ink: '#2C4433', accent: '#C2552D', soft: '#7C8A72' },
  heather:  { name: 'Heather', bg: '#EFE7EE', ink: '#4E3460', accent: '#B8473F', soft: '#9A8AA3' },
  dusk:     { name: 'Alpenglow', bg: '#2B1F2E', ink: '#F4B9A1', accent: '#FFE2A8', soft: '#8E6F7F' },
};
export const STYLES = { ridgeline: 'Ridgeline', contour: 'Contour' };

const W = 1000, H = 1414, AX0 = 70, AX1 = 930, AY0 = 90, AY1 = 1010;
const f1 = n => (Math.round(n * 10) / 10).toString();
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function blur(g, passes = 1) {
  let { cols, rows, data } = g;
  for (let p = 0; p < passes; p++) {
    const out = new Float32Array(data.length);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      let s = 0, w = 0;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || cc < 0 || rr >= rows || cc >= cols) continue;
        const k = (dr === 0 ? 2 : 1) * (dc === 0 ? 2 : 1);
        s += data[rr * cols + cc] * k; w += k;
      }
      out[r * cols + c] = s / w;
    }
    data = out;
  }
  return { ...g, data };
}

function ridgeline(g, detail) {
  const { cols, rows, data } = g;
  const rowStep = detail === 'thumb' ? 5 : 3, colStep = detail === 'thumb' ? 2 : 1;
  let min = Infinity, max = -Infinity;
  for (const v of data) { if (v < min) min = v; if (v > max) max = v; }
  const base = Math.max(min, 0), k = 250 / Math.max(max - base, 1), bottom = AY1 - 18;
  // Fixed vertical exaggeration; then find the highest baseline for the back row that keeps every line inside the frame.
  let top = AY0 + 40;
  for (let r = 0; r < rows - 1; r += rowStep) {
    const t = r / (rows - 1);
    let h = 0;
    for (let c = 0; c < cols; c++) h = Math.max(h, data[r * cols + c] - base);
    top = Math.max(top, (AY0 + 34 + h * k - t * bottom) / (1 - t));
  }
  const yb = r => top + (r / (rows - 1)) * (bottom - top);
  const x = c => AX0 + (c / (cols - 1)) * (AX1 - AX0);
  let paths = '';
  for (let r = 0; r < rows; r += rowStep) {
    let d = `M${AX0 - 30},${AY1 + 400}`;
    for (let c = 0; c < cols; c += colStep) d += `L${f1(x(c))},${f1(yb(r) - (Math.max(data[r * cols + c], base) - base) * k)}`;
    d += `L${AX1 + 30},${f1(yb(r))}L${AX1 + 30},${AY1 + 400}Z`;
    paths += `<path d="${d}"/>`;
  }
  const sr = Math.round((rows - 1) / 2), sc = Math.round((cols - 1) / 2);
  return { body: `<g class="tt-ridge">${paths}</g>`, summit: [x(sc), yb(sr) - (data[sr * cols + sc] - base) * k] };
}

function niceInterval(range) {
  for (const s of [10, 20, 25, 40, 50, 100, 200]) if (range / s <= 20) return s;
  return 250;
}

function contour(g, detail) {
  const step = detail === 'thumb' ? 3 : 1;
  const cols = Math.floor((g.cols - 1) / step) + 1, rows = Math.floor((g.rows - 1) / step) + 1;
  const at = (r, c) => g.data[(r * step) * g.cols + c * step];
  let min = Infinity, max = -Infinity;
  for (const v of g.data) { if (v < min) min = v; if (v > max) max = v; }
  const interval = niceInterval(max - Math.max(min, 0));
  const X = c => AX0 + (c / (cols - 1)) * (AX1 - AX0), Y = r => AY0 + (r / (rows - 1)) * (AY1 - AY0);
  let minor = '', major = '';
  for (let level = Math.ceil((Math.max(min, 0) + 1) / interval) * interval; level < max; level += interval) {
    // marching squares; endpoints keyed by the grid edge they sit on so segments chain into polylines
    const segs = [], byEdge = new Map();
    const pt = (r, c, horiz) => {
      const a = at(r, c), b = horiz ? at(r, c + 1) : at(r + 1, c), t = (level - a) / (b - a);
      return { key: `${r},${c},${horiz ? 'h' : 'v'}`, x: horiz ? X(c + t) : X(c), y: horiz ? Y(r) : Y(r + t) };
    };
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
      const tl = at(r, c) >= level, tr = at(r, c + 1) >= level, br = at(r + 1, c + 1) >= level, bl = at(r + 1, c) >= level;
      const idx = (tl ? 8 : 0) | (tr ? 4 : 0) | (br ? 2 : 0) | (bl ? 1 : 0);
      if (idx === 0 || idx === 15) continue;
      const T = () => pt(r, c, true), B = () => pt(r + 1, c, true), L = () => pt(r, c, false), Rt = () => pt(r, c + 1, false);
      const add = (p, q) => { const i = segs.push([p, q, false]) - 1; for (const e of [p, q]) { (byEdge.get(e.key) || byEdge.set(e.key, []).get(e.key)).push(i); } };
      switch (idx) {
        case 1: case 14: add(L(), B()); break;
        case 2: case 13: add(B(), Rt()); break;
        case 3: case 12: add(L(), Rt()); break;
        case 4: case 11: add(T(), Rt()); break;
        case 6: case 9: add(T(), B()); break;
        case 7: case 8: add(L(), T()); break;
        case 5: add(L(), T()); add(B(), Rt()); break;
        case 10: add(L(), B()); add(T(), Rt()); break;
      }
    }
    let d = '';
    const walk = (startSeg, fromEnd) => {
      const pts = []; let si = startSeg, end = fromEnd;
      for (;;) {
        const s = segs[si]; s[2] = true;
        const p = s[end]; pts.push(p);
        const next = (byEdge.get(p.key) || []).find(j => !segs[j][2]);
        if (next === undefined) break;
        si = next; end = segs[next][0].key === p.key ? 1 : 0;
      }
      return pts;
    };
    for (let i = 0; i < segs.length; i++) {
      if (segs[i][2]) continue;
      const fwd = walk(i, 1);
      segs[i][2] = false; // let the backward walk start from the same segment
      const back = walk(i, 0);
      const line = back.reverse().concat(fwd);
      if (line.length < 3) continue;
      d += 'M' + line.map(p => `${f1(p.x)},${f1(p.y)}`).join('L');
    }
    if (Math.round(level / interval) % 5 === 0) major += d; else minor += d;
  }
  const body = `<g class="tt-contour"><path class="tt-minor" d="${minor}"/><path class="tt-major" d="${major}"/></g>`;
  return { body, summit: [(AX0 + AX1) / 2, (AY0 + AY1) / 2], interval };
}

export function posterFacts(peak, g) {
  const lat = g?.lat ?? peak.lat, lon = g?.lon ?? peak.lon;
  const ft = Math.round(peak.heightM * 3.28084);
  const grid = peak.country === 'Northern Ireland' ? null : osGridRef(lat, lon, 8);
  const ll = `${Math.abs(lat).toFixed(4)}°${lat >= 0 ? 'N' : 'S'} ${Math.abs(lon).toFixed(4)}°${lon >= 0 ? 'E' : 'W'}`;
  return { ft, gridRef: grid?.ref ?? null, latlon: ll, heightLabel: `${peak.heightM.toLocaleString('en-GB')} m · ${ft.toLocaleString('en-GB')} ft` };
}

/**
 * @param peak catalogue entry  @param grid decoded elevation grid
 * @param opts {style, colourway, detail:'full'|'thumb', sheet:number, personal:string, standalone:boolean}
 */
export function renderPoster(peak, grid, opts = {}) {
  const style = opts.style || 'ridgeline', detail = opts.detail || 'full';
  const cw = COLOURWAYS[opts.colourway || 'ink'];
  const g = blur(grid, style === 'contour' ? 2 : 1);
  const art = style === 'contour' ? contour(g, detail) : ridgeline(g, detail);
  const facts = posterFacts(peak, grid);
  const [sx, sy] = art.summit;
  const titleSize = Math.max(50, Math.min(98, 1560 / peak.name.length));
  const kmPx = (AX1 - AX0) / grid.widthKm;
  let ticks = '';
  for (let km = 0; km <= grid.widthKm + 0.001; km++) ticks += `M${f1(AX0 + km * kmPx)},${AY1}v${km % 5 === 0 ? 14 : 8}`;
  const dataRow = [`${peak.heightM.toLocaleString('en-GB')} M`, `${facts.ft.toLocaleString('en-GB')} FT`, facts.latlon, facts.gridRef].filter(Boolean).join('  ·  ');
  const view = style === 'contour' ? `NORTH UP · CONTOURS EVERY ${art.interval} M` : 'LOOKING NORTH · HEIGHTS EXAGGERATED';
  const sheet = String(opts.sheet || 1).padStart(2, '0');
  const vars = `--tt-bg:${cw.bg};--tt-ink:${cw.ink};--tt-accent:${cw.accent};--tt-soft:${cw.soft}`;
  const css = `.tt-bg{fill:var(--tt-bg)}.tt-ridge path{fill:var(--tt-bg);stroke:var(--tt-ink);stroke-width:1.5;stroke-linejoin:round}`
    + `.tt-contour path{fill:none;stroke:var(--tt-ink);stroke-linejoin:round;stroke-linecap:round}.tt-minor{stroke-width:.8;opacity:.72}.tt-major{stroke-width:1.9}`
    + `.tt-frame{fill:none;stroke:var(--tt-ink);stroke-width:1.2}.tt-ticks{stroke:var(--tt-ink);stroke-width:1.2;fill:none}`
    + `.tt-mono{font-family:'IBM Plex Mono',ui-monospace,Menlo,monospace;fill:var(--tt-ink);font-size:17px;letter-spacing:.14em}`
    + `.tt-soft{fill:var(--tt-soft)}.tt-title{font-family:Fraunces,'Iowan Old Style',Georgia,serif;font-weight:600;fill:var(--tt-ink);letter-spacing:-.015em}`
    + `.tt-alt{font-family:Fraunces,Georgia,serif;font-style:italic;font-size:30px;fill:var(--tt-ink);opacity:.8}`
    + `.tt-personal{font-family:Fraunces,Georgia,serif;font-style:italic;font-size:27px;fill:var(--tt-accent)}`
    + `.tt-mark{fill:var(--tt-accent);stroke:var(--tt-bg);stroke-width:2.5;paint-order:stroke}`;
  const small = detail === 'thumb';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" class="tt-poster" style="${vars}" role="img" aria-label="${esc(`${STYLES[style]} print of ${peak.name}, ${peak.heightM} metres, ${peak.region}`)}">`
    + `<style>${css}</style><rect class="tt-bg" width="${W}" height="${H}"/>`
    + `<clipPath id="tt-clip-${peak.slug}-${style}"><rect x="${AX0}" y="${AY0}" width="${AX1 - AX0}" height="${AY1 - AY0}"/></clipPath>`
    + `<g clip-path="url(#tt-clip-${peak.slug}-${style})">${art.body}</g>`
    + (opts.watermark ? `<g data-tt="wm"><text x="500" y="520" text-anchor="middle" transform="rotate(-24 500 520)" style="font-family:'IBM Plex Mono',monospace;font-size:44px;letter-spacing:.3em;fill:var(--tt-ink);opacity:.13">TRIG &amp; TARN · PREVIEW</text></g>` : '')
    + `<path class="tt-mark" d="M${f1(sx)},${f1(sy - 26)}l9,16h-18z"/>`
    + `<rect class="tt-frame" x="${AX0}" y="${AY0}" width="${AX1 - AX0}" height="${AY1 - AY0}"/><path class="tt-ticks" d="${ticks}"/>`
    + (small ? '' : `<text class="tt-mono tt-soft" x="${AX0}" y="68" font-size="15">TRIG &amp; TARN  ·  SHEET ${sheet}</text>`
      + `<text class="tt-mono tt-soft" x="${AX1}" y="68" text-anchor="end" font-size="15">${view}</text>`
      + `<text class="tt-mono tt-soft" x="${AX0}" y="${AY1 + 38}" font-size="14">0</text><text class="tt-mono tt-soft" x="${AX1}" y="${AY1 + 38}" text-anchor="end" font-size="14">${grid.widthKm} KM</text>`)
    + (opts.titlePath
      ? `<path class="tt-title" transform="translate(${AX0 - 2},1172) scale(${f1(Math.min(titleSize, 860000 / opts.titlePath.w) / 10) / 100})" d="${opts.titlePath.d}"/>`
      : `<text class="tt-title" x="${AX0 - 4}" y="1172" font-size="${f1(titleSize)}">${esc(peak.name)}</text>`)
    + (peak.altName ? `<text class="tt-alt" x="${AX0}" y="1222">${esc(peak.altName)}</text>` : '')
    + `<text class="tt-mono" x="${AX0}" y="1284">${esc(dataRow)}</text>`
    + `<text class="tt-mono tt-soft" x="${AX0}" y="1314">${esc(`${peak.region}, ${peak.country}`.toUpperCase())}</text>`
    + `<text class="tt-personal" data-tt="personal" x="${AX0}" y="1362">${esc(opts.personal || '')}</text>`
    + `</svg>`;
}
