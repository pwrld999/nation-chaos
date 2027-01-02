#!/usr/bin/env node
// Original marketing assets, rendered from the real artwork with headless Chromium:
//   --og      social share images for every product (site/assets/og/*.jpg, 1200×630)
//   --pins    Pinterest pins (marketing/pins/*.jpg, 1000×1500) for the hills in the calendar
//   --video   vertical "watch it draw" clips (marketing/video/*.webm + .mp4 if ffmpeg is installed, 1080×1920)
// Needs `npm run build` first. Usage: node automation/make-assets.mjs --og --pins --video ben-nevis,helvellyn
import { mkdirSync, readFileSync, existsSync, renameSync, readdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { root, config, peaks, arg } from './lib.mjs';
import { chromium } from '../tests/e2e/pw.mjs';
import { renderPoster, COLOURWAYS } from '../art/render.mjs';
import { renderTickList } from '../art/ticklist.mjs';
import { decodeGrid } from '../art/terrain.mjs';

const cfg = config(), all = peaks();
const fontCss = (await import('../shared/fonts.gen.mjs')).default;
const grid = slug => decodeGrid(JSON.parse(readFileSync(`${root}catalog/terrain/${slug}.json`, 'utf8')));
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const css = `${fontCss}@font-face{font-family:'IBM Plex Mono';font-weight:500;src:local('IBM Plex Mono')}*{box-sizing:border-box;margin:0}body{background:#F3EEE3;color:#1B2421;font-family:Fraunces,serif;overflow:hidden}
.mono{font:400 22px 'IBM Plex Mono',monospace;letter-spacing:.14em;text-transform:uppercase;color:#4B554F}.poster{box-shadow:0 30px 60px -30px rgba(27,36,33,.65);outline:1px solid rgba(27,36,33,.15)}.poster svg{display:block;width:100%;height:auto}
.gridbg{background-color:#E9E2D2;background-image:repeating-linear-gradient(0deg,transparent 0 49px,rgba(27,36,33,.07) 49px 50px),repeating-linear-gradient(90deg,transparent 0 49px,rgba(27,36,33,.07) 49px 50px)}`;
const page = body => `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${body}</body></html>`;
const browser = await chromium.launch();
const shot = async (html, w, h, file) => { const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 }); await p.setContent(html); await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: file, type: "jpeg", quality: 88 }); await p.close(); };
const from = '£' + Math.min(...cfg.formats.map(f => f.price)) / 100;
let made = 0;

if (arg('og')) {
  mkdirSync(root + 'site/assets/og', { recursive: true });
  for (const [i, p] of all.entries()) {
    const cw = cfg.thumbCycle[i % cfg.thumbCycle.length], svg = renderPoster(p, grid(p.slug), { style: 'ridgeline', colourway: cw, sheet: i + 1 });
    const size = Math.min(84, 1150 / p.name.length + 20);
    await shot(page(`<div style="display:flex;height:630px;align-items:center;gap:70px;padding:0 80px" class="gridbg"><div class="poster" style="width:392px;flex:none">${svg}</div><div><p class="mono" style="font-size:19px;color:#D8492B">Trig &amp; Tarn</p><h1 style="font:600 ${size}px/1.05 Fraunces;letter-spacing:-.02em;margin:18px 0 22px">${esc(p.name)}</h1><p class="mono" style="font-size:19px">${p.heightM.toLocaleString('en-GB')} m · ${esc(p.region)}</p><p style="font:400 30px/1.35 Fraunces;margin-top:34px;color:#4B554F">Ridgeline &amp; contour prints, drawn from elevation data. From ${from}.</p></div></div>`), 1200, 630, `${root}site/assets/og/${p.slug}.jpg`); made++;
  }
  // tick-list posters
  const listDir = root + 'catalog/lists/';
  for (const [i, f] of (existsSync(listDir) ? readdirSync(listDir).filter(f => f.endsWith('.json')).sort() : []).entries()) {
    const l = JSON.parse(readFileSync(listDir + f, 'utf8')), svg = renderTickList(l, { colourway: l.cw || cfg.thumbCycle[i % cfg.thumbCycle.length] });
    await shot(page(`<div style="display:flex;height:630px;align-items:center;gap:70px;padding:0 80px" class="gridbg"><div class="poster" style="width:392px;flex:none">${svg}</div><div><p class="mono" style="font-size:19px;color:#D8492B">Trig &amp; Tarn</p><h1 style="font:600 ${Math.min(84, 1150 / l.name.length + 20)}px/1.05 Fraunces;letter-spacing:-.02em;margin:18px 0 22px">${esc(l.name)}</h1><p class="mono" style="font-size:19px">${l.count} hills · ${esc(l.region)}</p><p style="font:400 30px/1.35 Fraunces;margin-top:34px;color:#4B554F">A tick-list poster with a circle to fill in for every summit. From ${from}.</p></div></div>`), 1200, 630, `${root}site/assets/og/${l.slug}.jpg`); made++;
  }
  const fan = ['suilven', 'ben-nevis', 'helvellyn'].map((s, i) => `<div class="poster" style="width:300px;position:absolute;left:${60 + i * 190}px;top:${[130, 70, 120][i]}px;transform:rotate(${[-6, 0, 6][i]}deg);z-index:${i === 1 ? 2 : 1}">${renderPoster(all.find(p => p.slug === s), grid(s), { colourway: ['moss', 'ink', 'dusk'][i], detail: 'thumb' })}</div>`).join('');
  await shot(page(`<div class="gridbg" style="height:630px;position:relative">${fan}<div style="position:absolute;left:790px;top:150px;width:360px"><p class="mono" style="font-size:19px;color:#D8492B">Trig &amp; Tarn</p><h1 style="font:600 58px/1.05 Fraunces;letter-spacing:-.02em;margin-top:18px">British hills, drawn from the ground up.</h1></div></div>`), 1200, 630, `${root}site/assets/og/home.jpg`); made++;
}

if (arg('pins')) {
  mkdirSync(root + 'marketing/pins', { recursive: true });
  const csvFile = root + 'marketing/pins/pins.csv';
  const wanted = existsSync(csvFile) ? [...new Set([...readFileSync(csvFile, 'utf8').matchAll(/marketing\/pins\/([a-z0-9-]+)-(plain|personal)\.jpg/g)].map(m => `${m[1]}|${m[2]}`))] : ['ben-nevis|plain', 'ben-nevis|personal'];
  const lineFor = (p, n) => [`Summited 14 June 2026 · Anna & Tom`, p.classes.includes('Munro') ? 'Our first Munro · 3 May 2026' : p.classes.includes('Wainwright') ? 'Wainwright no. 1 of 214 · 3 May 2026' : 'Our first proper hill · 3 May 2026', "Dad's 60th · the whole family made it", 'No view whatsoever · 9 October 2026', 'She said yes at the top'][n % 5];
  for (const [n, w] of wanted.entries()) {
    const [slug, variant] = w.split('|'), p = all.find(x => x.slug === slug), i = all.indexOf(p);
    const cw = variant === 'personal' ? ['night', 'dusk', 'moss', 'heather'][n % 4] : 'ink';
    const svg = renderPoster(p, grid(slug), { style: 'ridgeline', colourway: cw, sheet: i + 1, personal: variant === 'personal' ? lineFor(p, n) : '' });
    await shot(page(`<div class="gridbg" style="height:1500px;padding:70px 110px 0;text-align:center"><p class="mono" style="color:#D8492B;margin-bottom:34px">Trig &amp; Tarn · drawn from elevation data</p><div class="poster" style="width:780px;margin:0 auto;text-align:left">${svg}</div><h1 style="font:600 54px/1.1 Fraunces;letter-spacing:-.02em;margin-top:52px">${variant === 'personal' ? 'Add the day you got to the top' : esc(p.name) + ', line by line'}</h1><p class="mono" style="margin-top:20px">${variant === 'personal' ? 'Your summit line · free' : `${p.heightM.toLocaleString('en-GB')} m · ${esc(p.region)}`}</p></div>`), 1000, 1500, `${root}marketing/pins/${slug}-${variant}.jpg`); made++;
  }
}

const video = arg('video');
if (video) {
  mkdirSync(root + 'marketing/video', { recursive: true });
  const tmp = root + '.cache/video-tmp'; rmSync(tmp, { recursive: true, force: true });
  let ffmpeg = false; try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); ffmpeg = true; } catch {}
  for (const slug of (video === true ? 'ben-nevis' : video).split(',')) {
    const p = all.find(x => x.slug === slug), svg = renderPoster(p, grid(slug), { style: 'ridgeline', colourway: 'ink', sheet: all.indexOf(p) + 1 });
    const ctx = await browser.newContext({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1, recordVideo: { dir: tmp, size: { width: 1080, height: 1920 } } });
    const pg = await ctx.newPage();
    await pg.setContent(page(`<style>.poster .tt-ridge path,.poster .tt-mark,.poster .tt-title,.poster .tt-alt,.poster .tt-mono,.poster .tt-frame,.poster .tt-ticks{opacity:0!important;transition:opacity .35s}.poster svg .on.on{opacity:1!important}#cap{position:absolute;left:0;right:0;top:150px;text-align:center;font:600 62px/1.1 Fraunces;letter-spacing:-.02em;padding:0 80px}#sub{position:absolute;left:0;right:0;bottom:170px;text-align:center}</style>
      <div class="gridbg" style="height:1920px;position:relative"><p id="cap">Every line is a slice through ${esc(p.name)}.</p><div class="poster" style="width:860px;position:absolute;left:110px;top:400px">${svg}</div><p id="sub" class="mono" style="font-size:30px">Drawn from elevation data</p></div>`));
    await pg.evaluate(() => document.fonts.ready);
    await pg.waitForTimeout(700);
    await pg.evaluate(async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms)), on = el => el.classList.add('on'), q = s => [...document.querySelectorAll(s)];
      q('.tt-frame,.tt-ticks').forEach(on); await wait(500);
      for (const row of q('.tt-ridge path')) { on(row); await wait(62); }
      await wait(300); q('.tt-mark').forEach(on); document.getElementById('cap').textContent = 'The triangle is the summit.'; await wait(900);
      q('.tt-title,.tt-alt,.tt-mono').forEach(on); await wait(900);
      document.getElementById('cap').textContent = 'The last line is yours.';
      const t = document.querySelector('[data-tt="personal"]'), line = 'Summited 14 June 2026 · Anna & Tom';
      for (let i = 1; i <= line.length; i++) { t.textContent = line.slice(0, i); await wait(55); }
      document.getElementById('sub').textContent = 'Trig & Tarn · add your own date'; await wait(1800);
    });
    await ctx.close();
    const rec = readdirSync(tmp).find(f => f.endsWith('.webm')), out = `${root}marketing/video/${slug}-draw`;
    renameSync(`${tmp}/${rec}`, out + '.webm');
    if (ffmpeg) try { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', out + '.webm', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '24', '-movflags', '+faststart', '-an', out + '.mp4']); rmSync(out + '.webm'); } catch { console.log('  (ffmpeg could not make an MP4; WebM kept)'); }
    made++;
  }
  rmSync(tmp, { recursive: true, force: true });
}
await browser.close();
console.log(`make-assets: ${made} files written`);
