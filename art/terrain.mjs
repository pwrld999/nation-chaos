// Terrain sampling from open "terrarium" elevation tiles (Mapzen/Tilezen terrain tiles on the AWS Open Data registry).
// Zero dependencies: tiny PNG decoder + bilinear sampler. Tiles are cached on disk so builds are repeatable offline.
import { inflateSync } from 'node:zlib';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const TILE_HOST = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';
const CACHE = new URL('../.cache/tiles/', import.meta.url).pathname;

export function decodePNG(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let pos = 8, width = 0, height = 0, bitDepth = 0, colorType = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('latin1', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9];
      if (data[12] !== 0) throw new Error('interlaced PNG unsupported');
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) throw new Error(`unsupported PNG type ${colorType}/${bitDepth}`);
  const bpp = colorType === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1, dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[dst + x - bpp] : 0;
      const b = y > 0 ? out[dst + x - stride] : 0;
      const c = x >= bpp && y > 0 ? out[dst + x - stride - bpp] : 0;
      let v = raw[src + x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[dst + x] = v & 255;
    }
  }
  return { width, height, bpp, data: out };
}

const tiles = new Map();
async function getTile(z, x, y) {
  const key = `${z}/${x}/${y}`;
  if (tiles.has(key)) return tiles.get(key);
  const file = join(CACHE, `${key}.png`);
  let buf;
  try { buf = await readFile(file); } catch {
    let lastErr;
    for (let attempt = 0; attempt < 4 && !buf; attempt++) {
      try {
        const res = await fetch(`${TILE_HOST}/${key}.png`);
        if (!res.ok) throw new Error(`tile ${key}: HTTP ${res.status}`);
        buf = Buffer.from(await res.arrayBuffer());
      } catch (e) { lastErr = e; await new Promise(r => setTimeout(r, 500 * 2 ** attempt)); }
    }
    if (!buf) throw lastErr;
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, buf);
  }
  const png = decodePNG(buf);
  tiles.set(key, png);
  return png;
}

const R = 6378137;
export const lonToMx = lon => (lon * Math.PI / 180) * R;
export const latToMy = lat => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI / 180) / 2)) * R;
export const myToLat = my => (2 * Math.atan(Math.exp(my / R)) - Math.PI / 2) * 180 / Math.PI;
export const mxToLon = mx => (mx / R) * 180 / Math.PI;

async function elevAtPixel(z, px, py) {
  const tx = Math.floor(px / 256), ty = Math.floor(py / 256);
  const t = await getTile(z, tx, ty);
  const i = ((py - ty * 256) * 256 + (px - tx * 256)) * t.bpp;
  return t.data[i] * 256 + t.data[i + 1] + t.data[i + 2] / 256 - 32768;
}

/** Sample a cols×rows elevation grid (metres) covering widthKm×heightKm of ground centred on lat/lon. Row 0 is north. */
export async function sampleGrid({ lat, lon, widthKm, heightKm, cols, rows, z = 12 }) {
  const k = 1 / Math.cos(lat * Math.PI / 180); // mercator metres per ground metre
  const cx = lonToMx(lon), cy = latToMy(lat);
  const halfW = widthKm * 500 * k, halfH = heightKm * 500 * k;
  const world = 2 * Math.PI * R, n = 256 * 2 ** z;
  const data = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    const my = cy + halfH - (r / (rows - 1)) * 2 * halfH;
    const fy = (0.5 - my / world) * n;
    for (let c = 0; c < cols; c++) {
      const mx = cx - halfW + (c / (cols - 1)) * 2 * halfW;
      const fx = (0.5 + mx / world) * n;
      const x0 = Math.floor(fx - 0.5), y0 = Math.floor(fy - 0.5);
      const dx = fx - 0.5 - x0, dy = fy - 0.5 - y0;
      const [a, b, c2, d] = await Promise.all([
        elevAtPixel(z, x0, y0), elevAtPixel(z, x0 + 1, y0), elevAtPixel(z, x0, y0 + 1), elevAtPixel(z, x0 + 1, y0 + 1),
      ]);
      data[r * cols + c] = a * (1 - dx) * (1 - dy) + b * dx * (1 - dy) + c2 * (1 - dx) * dy + d * dx * dy;
    }
  }
  return { cols, rows, widthKm, heightKm, lat, lon, data };
}

export function gridStats(g) {
  let min = Infinity, max = -Infinity, at = 0;
  for (let i = 0; i < g.data.length; i++) { const v = g.data[i]; if (v < min) min = v; if (v > max) { max = v; at = i; } }
  return { min, max, maxRow: Math.floor(at / g.cols), maxCol: at % g.cols };
}

export function encodeGrid(g) {
  const i16 = new Int16Array(g.data.length);
  for (let i = 0; i < i16.length; i++) i16[i] = Math.round(g.data[i]);
  const { data, ...meta } = g;
  return { ...meta, encoding: 'int16le-base64', data: Buffer.from(i16.buffer).toString('base64') };
}
export function decodeGrid(j) {
  const b = Buffer.from(j.data, 'base64');
  const i16 = new Int16Array(b.buffer, b.byteOffset, b.length / 2);
  return { ...j, data: Float32Array.from(i16) };
}
