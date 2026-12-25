// Screenshot helper: node tests/e2e/shots.mjs <baseUrl> <outDir> path[:mobile|desktop][:full] ...
import { mkdir } from 'node:fs/promises';
import { chromium } from './pw.mjs';
const [base, outDir, ...targets] = process.argv.slice(2);
await mkdir(outDir, { recursive: true });
const browser = await chromium.launch();
for (const t of targets) {
  const [path, mode = 'desktop', full] = t.split(':');
  const ctx = await browser.newContext(mode === 'mobile' ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(base + path, { waitUntil: 'networkidle' });
  const name = (path.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'home') + '-' + mode + '.png';
  await page.screenshot({ path: `${outDir}/${name}`, fullPage: full === 'full' });
  console.log(name, errors.length ? 'ERRORS: ' + errors.join(' | ') : 'ok');
  await ctx.close();
}
await browser.close();
