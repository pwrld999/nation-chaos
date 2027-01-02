// WGS84 lat/lon -> OSGB36 National Grid reference (Helmert transform, ~5 m accuracy — fine for a 10-figure label rounded to 10 m).
const rad = d => d * Math.PI / 180;
function toCartesian(lat, lon, a, b) {
  const φ = rad(lat), λ = rad(lon), e2 = 1 - (b * b) / (a * a), ν = a / Math.sqrt(1 - e2 * Math.sin(φ) ** 2);
  return [ν * Math.cos(φ) * Math.cos(λ), ν * Math.cos(φ) * Math.sin(λ), ν * (1 - e2) * Math.sin(φ)];
}
function toLatLon([x, y, z], a, b) {
  const e2 = 1 - (b * b) / (a * a), p = Math.hypot(x, y);
  let φ = Math.atan2(z, p * (1 - e2)), φp;
  do { φp = φ; const ν = a / Math.sqrt(1 - e2 * Math.sin(φ) ** 2); φ = Math.atan2(z + e2 * ν * Math.sin(φ), p); } while (Math.abs(φ - φp) > 1e-12);
  return [φ, Math.atan2(y, x)];
}
export function osGridRef(lat, lon, digits = 8) {
  // WGS84 -> OSGB36 (Airy 1830)
  const [x, y, z] = toCartesian(lat, lon, 6378137, 6356752.314245);
  const tx = -446.448, ty = 125.157, tz = -542.06, s = 20.4894e-6;
  const rx = rad(-0.1502 / 3600), ry = rad(-0.247 / 3600), rz = rad(-0.8421 / 3600);
  const x2 = tx + (1 + s) * x - rz * y + ry * z, y2 = ty + rz * x + (1 + s) * y - rx * z, z2 = tz - ry * x + rx * y + (1 + s) * z;
  const a = 6377563.396, b = 6356256.909;
  const [φ, λ] = toLatLon([x2, y2, z2], a, b);
  const F0 = 0.9996012717, φ0 = rad(49), λ0 = rad(-2), N0 = -100000, E0 = 400000;
  const e2 = 1 - (b * b) / (a * a), n = (a - b) / (a + b), n2 = n * n, n3 = n * n * n;
  const sinφ = Math.sin(φ), cosφ = Math.cos(φ), tan2 = Math.tan(φ) ** 2;
  const ν = a * F0 / Math.sqrt(1 - e2 * sinφ * sinφ), ρ = a * F0 * (1 - e2) / (1 - e2 * sinφ * sinφ) ** 1.5, η2 = ν / ρ - 1;
  const Ma = (1 + n + 1.25 * n2 + 1.25 * n3) * (φ - φ0);
  const Mb = (3 * n + 3 * n2 + 2.625 * n3) * Math.sin(φ - φ0) * Math.cos(φ + φ0);
  const Mc = (1.875 * n2 + 1.875 * n3) * Math.sin(2 * (φ - φ0)) * Math.cos(2 * (φ + φ0));
  const Md = (35 / 24) * n3 * Math.sin(3 * (φ - φ0)) * Math.cos(3 * (φ + φ0));
  const M = b * F0 * (Ma - Mb + Mc - Md);
  const I = M + N0, II = (ν / 2) * sinφ * cosφ, III = (ν / 24) * sinφ * cosφ ** 3 * (5 - tan2 + 9 * η2);
  const IIIA = (ν / 720) * sinφ * cosφ ** 5 * (61 - 58 * tan2 + tan2 * tan2);
  const IV = ν * cosφ, V = (ν / 6) * cosφ ** 3 * (ν / ρ - tan2), VI = (ν / 120) * cosφ ** 5 * (5 - 18 * tan2 + tan2 * tan2 + 14 * η2 - 58 * tan2 * η2);
  const Δ = λ - λ0;
  const N = I + II * Δ ** 2 + III * Δ ** 4 + IIIA * Δ ** 6, E = E0 + IV * Δ + V * Δ ** 3 + VI * Δ ** 5;
  if (E < 0 || E >= 700000 || N < 0 || N >= 1300000) return null;
  const e100 = Math.floor(E / 100000), n100 = Math.floor(N / 100000);
  let l1 = (19 - n100) - (19 - n100) % 5 + Math.floor((e100 + 10) / 5), l2 = (19 - n100) * 5 % 25 + e100 % 5;
  if (l1 > 7) l1++; if (l2 > 7) l2++;
  const letters = String.fromCharCode(l1 + 65, l2 + 65), d = digits / 2, f = 10 ** (5 - d);
  const pad = v => String(Math.floor((v % 100000) / f)).padStart(d, '0');
  return { easting: Math.round(E), northing: Math.round(N), ref: `${letters} ${pad(E)} ${pad(N)}` };
}

const SQ = 'VWXYZQRSTULMNOPFGHJKABCDE'; // 500 km and 100 km square letters, south-west origin
/** 'NN166712' -> {easting, northing} at the centre of the 100 m square. */
export function parseGridRef(ref) {
  const m = /^([A-Z])([A-Z])(\d+)$/.exec(ref.replace(/\s+/g, ''));
  if (!m || m[3].length % 2) throw new Error(`bad grid reference: ${ref}`);
  const a = SQ.indexOf(m[1]), b = SQ.indexOf(m[2]);
  if (a < 0 || b < 0) throw new Error(`bad grid letters: ${ref}`);
  const e500 = (a % 5) - 2, n500 = Math.floor(a / 5) - 1; // 'S' is the 500 km square at the grid's false origin
  const d = m[3].length / 2, unit = 10 ** (5 - d);
  const e = e500 * 500000 + (b % 5) * 100000 + Number(m[3].slice(0, d)) * unit + unit / 2;
  const n = n500 * 500000 + Math.floor(b / 5) * 100000 + Number(m[3].slice(d)) * unit + unit / 2;
  return { easting: e, northing: n };
}
