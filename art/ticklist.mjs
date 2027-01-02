// Tick-list poster renderer: a hill list (catalog/lists/*.json) -> SVG. Every hill gets an empty circle to fill in, its
// name and height, grouped as the source groups them, with a small location map. Same conventions as render.mjs:
// colours are CSS custom properties, the personal line and preview mark carry data-tt hooks, and the output is pure
// (no browser needed), so text is laid out from measured glyph widths in glyph-widths.mjs.
import { COLOURWAYS } from './render.mjs';
import widths from './glyph-widths.mjs';

export const LIST_STYLE = 'ticklist';
const W = 1000, H = 1414, X0 = 70, X1 = 930, LIST_TOP = 370, LIST_BOTTOM = 1318, COL_GAP = 20;
const MAP = { x0: 690, y0: 90, x1: 930, y1: 336 };
const f1 = n => (Math.round(n * 10) / 10).toString();
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const metres = m => Math.round(m).toLocaleString('en-GB');

/** Width of a string in em. Unknown characters count as a wide letter, so a miss errs on the safe side. */
export function textWidth(s, face = 'serif', tracking = 0) {
  const t = widths[face];
  let w = 0;
  for (const c of String(s)) w += (t[c] ?? t['*'] ?? 0.75) + tracking;
  return w;
}
function wrap(text, face, size, tracking, max) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && textWidth(next, face, tracking) * size > max) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/** Rows each item takes, in units of one hill row. Headings are measured for the column width they will get. */
function items(list, colW, rowH) {
  const headSize = headFont(rowH), out = [];
  for (const g of list.groups) {
    const label = (list.groupPrefix ? `${g.code} · ` : '') + g.name;
    const lines = wrap(label.toUpperCase(), 'mono', headSize, 0.1, colW);
    out.push({ type: 'head', lines, rows: 0.55 + lines.length * 0.82, gap: 0.75 });
    for (const h of g.hills) { const sub = h.range || h.alt || null; out.push({ type: 'hill', hill: h, sub, rows: sub ? 1.66 : 1 }); }
  }
  return out;
}
const headFont = rowH => Math.min(rowH * 0.5, 9.5);
const nameFont = rowH => Math.min(rowH * 0.74, 15);

/** Flow items down `cols` columns no taller than `limit` rows. A heading is never left alone at the foot of a column. */
function flow(its, cols, limit) {
  const columns = [[]];
  let used = 0;
  for (let i = 0; i < its.length; i++) {
    const it = its[i], atTop = columns.at(-1).length === 0;
    let need = it.rows + (it.type === 'head' && !atTop ? it.gap : 0);
    if (it.type === 'head') need += (its[i + 1]?.rows ?? 0) + (its[i + 2]?.type === 'hill' ? its[i + 2].rows : 0); // keep two hills with it
    if (used + need > limit + 1e-9 && !atTop) { columns.push([]); used = 0; }
    const top = columns.at(-1).length === 0;
    used += it.type === 'head' && !top ? it.gap : 0;
    columns.at(-1).push({ ...it, at: used });
    used += it.rows;
  }
  return columns.length <= cols ? columns : null;
}

function layout(list) {
  const cols = list.columns || (list.count > 250 ? 5 : 4), colW = (X1 - X0 - COL_GAP * (cols - 1)) / cols;
  // Heading wraps depend on the font, which depends on the row height, which depends on the wraps: two passes settle it.
  let rowH = 14, columns, limit;
  for (let pass = 0; pass < 3; pass++) {
    const its = items(list, colW, rowH), total = its.reduce((a, i) => a + i.rows + (i.gap || 0), 0);
    for (limit = Math.ceil(total / cols); !(columns = flow(its, cols, limit)); limit += 0.5);
    rowH = Math.min((LIST_BOTTOM - LIST_TOP) / limit, 20);
  }
  return { cols, colW, rowH, columns };
}

function mapSvg(list, thumb) {
  if (!list.map) return '';
  const [e0, n0, e1, n1] = list.map.box, bw = MAP.x1 - MAP.x0, bh = MAP.y1 - MAP.y0;
  const k = Math.min(bw / (e1 - e0), bh / (n1 - n0)), mw = (e1 - e0) * k, mh = (n1 - n0) * k, ox = MAP.x1 - mw, oy = MAP.y0;
  const X = e => ox + (e - e0) * k, Y = n => oy + (n1 - n) * k;
  const coast = list.map.rings.map(r => 'M' + r.map(([e, n]) => `${f1(X(e * 100))},${f1(Y(n * 100))}`).join('L')).join('');
  const r = list.count > 250 ? 1.7 : 2.1;
  const dots = list.groups.flatMap(g => g.hills).map(h => `<circle cx="${f1(X(h.easting))}" cy="${f1(Y(h.northing))}" r="${r}"/>`).join('');
  return `<clipPath id="tt-clip-${list.slug}-map"><rect x="${f1(ox)}" y="${oy}" width="${f1(mw)}" height="${f1(mh)}"/></clipPath>`
    + `<g clip-path="url(#tt-clip-${list.slug}-map)"><path class="tt-coast" d="${coast}"/><g class="tt-dots">${dots}</g></g>`
    + `<rect class="tt-frame" x="${f1(ox)}" y="${oy}" width="${f1(mw)}" height="${f1(mh)}"/>`
    + (thumb ? '' : `<text class="tt-mono tt-soft" x="${f1(ox)}" y="${f1(oy + mh + 16)}" style="font-size:10px">${esc(`WHERE THEY ARE · ${Math.round((e1 - e0) / 1000)} KM ACROSS`)}</text>`);
}

/**
 * @param list a catalog/lists entry
 * @param opts {colourway, detail:'full'|'thumb', personal, watermark, titlePath}
 */
export function renderTickList(list, opts = {}) {
  const cw = COLOURWAYS[opts.colourway || 'ink'], thumb = opts.detail === 'thumb';
  const { cols, colW, rowH, columns } = layout(list);
  const nSize = nameFont(rowH), hSize = headFont(rowH), numSize = nSize * 0.74, subSize = nSize * 0.7;
  const r = Math.min(rowH * 0.31, 5.2), nameX = 2 * r + 5.5, numW = 5 * 0.6 * numSize, nameMax = colW - nameX - numW - 5;
  let circles = '', names = '', nums = '', subs = '', heads = '', rules = '', bars = '';
  columns.forEach((col, c) => {
    const x = X0 + c * (colW + COL_GAP);
    for (const it of col) {
      const y = LIST_TOP + it.at * rowH;
      if (it.type === 'head') {
        const top = y + 0.5 * rowH;
        rules += `M${f1(x)},${f1(top - hSize - 2)}h${f1(colW)}`;
        if (thumb) { bars += `M${f1(x)},${f1(top + 1)}h${f1(colW * 0.6)}`; continue; }
        it.lines.forEach((l, i) => { heads += `<text x="${f1(x)}" y="${f1(top + i * 0.82 * rowH)}">${esc(l)}</text>`; });
        continue;
      }
      const base = y + rowH * 0.74, cy = base - nSize * 0.31, h = it.hill;
      circles += `<circle cx="${f1(x + r)}" cy="${f1(cy)}" r="${f1(r)}"/>`;
      if (thumb) { bars += `M${f1(x + nameX)},${f1(cy)}h${f1(Math.min(textWidth(h.name) * nSize, nameMax))}`; continue; }
      // a long name is set smaller, and squeezed only if that is still not enough
      const w = textWidth(h.name) * nSize, size = w > nameMax ? Math.max(nSize * 0.84, nSize * nameMax / w) : nSize;
      const fit = textWidth(h.name) * size > nameMax ? ` textLength="${f1(nameMax)}" lengthAdjust="spacingAndGlyphs"` : '';
      names += `<text x="${f1(x + nameX)}" y="${f1(base)}"${size !== nSize ? ` style="font-size:${f1(size)}px"` : ''}${fit}>${esc(h.name)}</text>`;
      nums += `<text x="${f1(x + colW)}" y="${f1(base)}">${metres(h.heightM)}</text>`;
      if (it.sub) {
        const sw = textWidth(it.sub, 'serifItalic') * subSize, max = colW - nameX;
        subs += `<text x="${f1(x + nameX)}" y="${f1(base + rowH * 0.64)}"${sw > max ? ` textLength="${f1(max)}" lengthAdjust="spacingAndGlyphs"` : ''}>${esc(it.sub)}</text>`;
      }
    }
  });

  const hills = list.groups.flatMap(g => g.hills), hs = hills.map(h => h.heightM), top = hills.reduce((a, b) => (b.heightM > a.heightM ? b : a));
  const titleMax = MAP.x0 - X0 - 30, titleSize = Math.min(96, titleMax / textWidth(list.name, 'serifBold'));
  const defLines = wrap(list.definition, 'serifItalic', 24, 0, titleMax).slice(0, 2);
  const dataRow = `${list.count} SUMMITS  ·  ${metres(Math.min(...hs))} M TO ${metres(Math.max(...hs))} M`;
  const credit = `HILL DATA: DATABASE OF BRITISH AND IRISH HILLS, VIA WIKIPEDIA (CC BY-SA 4.0)${list.map ? '  ·  COASTLINE: NATURAL EARTH' : ''}  ·  HEIGHTS IN METRES  ·  NOT FOR NAVIGATION`;
  const vars = `--tt-bg:${cw.bg};--tt-ink:${cw.ink};--tt-accent:${cw.accent};--tt-soft:${cw.soft}`;
  const css = `.tt-bg{fill:var(--tt-bg)}.tt-frame{fill:none;stroke:var(--tt-ink);stroke-width:1.2}`
    + `.tt-mono{font-family:'IBM Plex Mono',ui-monospace,Menlo,monospace;fill:var(--tt-ink);font-size:17px;letter-spacing:.14em}`
    + `.tt-soft{fill:var(--tt-soft)}.tt-title{font-family:Fraunces,'Iowan Old Style',Georgia,serif;font-weight:600;fill:var(--tt-ink);letter-spacing:-.015em}`
    + `.tt-alt{font-family:Fraunces,Georgia,serif;font-style:italic;font-size:24px;fill:var(--tt-ink);opacity:.8}`
    + `.tt-personal{font-family:Fraunces,Georgia,serif;font-style:italic;font-size:27px;fill:var(--tt-accent)}`
    + `.tt-ticks circle{fill:none;stroke:var(--tt-ink);stroke-width:${f1(Math.max(0.7, r * 0.2))}}`
    + `.tt-names text{font-family:Fraunces,'Iowan Old Style',Georgia,serif;font-size:${f1(nSize)}px;fill:var(--tt-ink)}`
    + `.tt-nums text{font-family:'IBM Plex Mono',ui-monospace,Menlo,monospace;font-size:${f1(numSize)}px;fill:var(--tt-soft);text-anchor:end}`
    + `.tt-subs text{font-family:Fraunces,Georgia,serif;font-style:italic;font-size:${f1(subSize)}px;fill:var(--tt-soft)}`
    + `.tt-heads text{font-family:'IBM Plex Mono',ui-monospace,Menlo,monospace;font-size:${f1(hSize)}px;letter-spacing:.1em;fill:var(--tt-accent)}`
    + `.tt-rules{stroke:var(--tt-ink);stroke-width:.6;fill:none;opacity:.55}.tt-bars{stroke:var(--tt-soft);stroke-width:${f1(rowH * 0.22)};fill:none;opacity:.55}`
    + `.tt-coast{fill:none;stroke:var(--tt-soft);stroke-width:.8;stroke-linejoin:round}.tt-dots circle{fill:var(--tt-accent)}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" class="tt-poster" style="${vars}" role="img" aria-label="${esc(`Tick-list poster of ${list.name}: ${list.count} hills with a circle to fill in for each`)}">`
    + `<style>${css}</style><rect class="tt-bg" width="${W}" height="${H}"/>`
    + mapSvg(list, thumb)
    + (thumb ? '' : `<text class="tt-mono tt-soft" x="${X0}" y="68" style="font-size:15px">TRIG &amp; TARN  ·  TICK LIST</text>`
      + `<text class="tt-mono tt-soft" x="${X1}" y="68" text-anchor="end" style="font-size:15px">${esc(`${list.region}, ${list.country}`.toUpperCase())}</text>`)
    + (opts.titlePath
      ? `<path class="tt-title" transform="translate(${X0 - 2},186) scale(${(Math.min(titleSize, titleMax * 1000 / opts.titlePath.w) / 1000).toFixed(4)})" d="${opts.titlePath.d}"/>`
      : `<text class="tt-title" x="${X0 - 3}" y="186" font-size="${f1(titleSize)}">${esc(list.name)}</text>`)
    + (thumb ? '' : defLines.map((l, i) => `<text class="tt-alt" x="${X0}" y="${234 + i * 31}">${esc(l)}</text>`).join('')
      + `<text class="tt-mono" x="${X0}" y="312">${esc(dataRow)}</text>`
      + `<text class="tt-mono tt-soft" x="${X0}" y="336" style="font-size:11px">${esc(list.groupLabel.toUpperCase())}</text>`)
    + `<path class="tt-rules" d="${rules}"/>`
    + `<g class="tt-ticks">${circles}</g>`
    + (thumb ? `<path class="tt-bars" d="${bars}"/>` : `<g class="tt-heads">${heads}</g><g class="tt-names">${names}</g><g class="tt-nums">${nums}</g><g class="tt-subs">${subs}</g>`)
    + (opts.watermark ? `<g data-tt="wm"><text x="500" y="760" text-anchor="middle" transform="rotate(-24 500 760)" style="font-family:'IBM Plex Mono',monospace;font-size:44px;letter-spacing:.3em;fill:var(--tt-ink);opacity:.13">TRIG &amp; TARN · PREVIEW</text></g>` : '')
    + (thumb ? '' : `<text class="tt-personal" data-tt="personal" x="${X0}" y="1364">${esc(opts.personal || '')}</text>`
      + `<text class="tt-mono tt-soft" x="${X0}" y="1392" style="font-size:8.6px;letter-spacing:.08em">${esc(credit)}</text>`)
    + `</svg>`;
}

/** Smallest name text on the sheet, in millimetres of x-height-independent font size, at a given paper width. For the product page. */
export function textSizeMm(list, paperWidthMm) {
  const { rowH } = layout(list);
  return Math.round(nameFont(rowH) * (paperWidthMm / W) * 10) / 10;
}
export function listFacts(list) {
  const hills = list.groups.flatMap(g => g.hills), top = hills.reduce((a, b) => (b.heightM > a.heightM ? b : a)), low = hills.reduce((a, b) => (b.heightM < a.heightM ? b : a));
  return { highest: { name: top.name, heightM: Math.round(top.heightM) }, lowest: { name: low.name, heightM: Math.round(low.heightM) }, groups: list.groups.length };
}
