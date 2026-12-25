// Local server: serves dist/ and runs the API on a SQLite file. `npm run build && npm run dev`
import { createServer } from 'node:http';
import { readFile, stat, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { openDb } from './d1-shim.mjs';
import { handle } from '../shared/api.mjs';

const root = new URL('../dist', import.meta.url).pathname;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };

async function staticFile(pathname) {
  let p = normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, '');
  let file = join(root, p);
  try { if ((await stat(file)).isDirectory()) file = join(file, 'index.html'); } catch { if (!extname(file)) file += '.html'; }
  try { return new Response(await readFile(file), { headers: { 'content-type': TYPES[extname(file)] || 'application/octet-stream' } }); }
  catch { return new Response(await readFile(join(root, '404.html')).catch(() => 'Not found'), { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } }); }
}

export async function startServer({ port = Number(process.env.PORT) || 8788, dbPath, env = {} } = {}) {
  if (!dbPath) { await mkdir(new URL('../data', import.meta.url).pathname, { recursive: true }); dbPath = new URL('../data/dev.sqlite', import.meta.url).pathname; }
  const fullEnv = { DB: openDb(dbPath), ASSETS: { fetch: u => staticFile(new URL(u).pathname) }, ADMIN_TOKEN: process.env.ADMIN_TOKEN || 'dev-admin-token-change-me', STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET, ...env };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const chunks = []; for await (const c of req) chunks.push(c);
    const request = new Request(url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) });
    const response = url.pathname.startsWith('/api/') ? await handle(request, fullEnv) : await staticFile(url.pathname);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  });
  await new Promise(r => server.listen(port, r));
  return { server, env: fullEnv, port: server.address().port, close: () => new Promise(r => server.close(r)) };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const s = await startServer();
  console.log(`Trig & Tarn dev server: http://localhost:${s.port}  (admin token: ${s.env.ADMIN_TOKEN})`);
}
