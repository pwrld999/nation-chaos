// Page templates. Plain template literals: no framework, no client-side rendering for content that search engines need.
import { COLOURWAYS, STYLES } from '../art/render.mjs';

const LIST_STYLE = 'ticklist', ALL_STYLES = { ...STYLES, [LIST_STYLE]: 'Tick-list poster' }; // the basket and order pages label lines by style

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const money = p => '£' + (p % 100 === 0 ? String(p / 100) : (p / 100).toFixed(2));
const trig = `<svg class="trig" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5 21.5 20h-19z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><circle cx="12" cy="14.2" r="1.7" fill="currentColor"/></svg>`;

export function layout(cfg, { title, desc, path, body, page, jsonld = [], image, noindex = false, wide = false }) {
  const url = cfg.brand.domain + path, test = cfg.mode !== 'live';
  const full = title.includes(cfg.brand.name) ? title : `${title} | ${cfg.brand.name}`;
  const clientCfg = { mode: cfg.mode, formats: cfg.formats.map(({ id, name, detail, price, ship }) => ({ id, name, detail, price, ship })), shipping: { flat: cfg.shipping.flat, freeOver: cfg.shipping.freeOver }, personalMax: cfg.personalMax, colourways: COLOURWAYS, styles: ALL_STYLES };
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(full)}</title>
<meta name="description" content="${esc(desc)}">
${noindex || test ? '<meta name="robots" content="noindex, nofollow">' : `<link rel="canonical" href="${esc(url)}">`}
<meta property="og:type" content="${page === 'product' ? 'product' : 'website'}">
<meta property="og:site_name" content="${esc(cfg.brand.name)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(cfg.brand.domain + (image || '/assets/og/home.jpg'))}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#F3EEE3">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/assets/fonts/fraunces.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/site.css">
${jsonld.map(j => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`).join('\n')}
</head>
<body data-page="${page}">
<a class="skip" href="#main">Skip to content</a>
${test ? `<p class="testbar" role="note"><span class="label">Preview</span> ${esc(cfg.modeNote)}</p>` : ''}
<header class="masthead">
  <a class="wordmark" href="/" aria-label="${esc(cfg.brand.name)} home">${trig}<span>Trig <i>&amp;</i> Tarn</span></a>
  <nav aria-label="Main">
    <a href="/prints/">Prints</a>
    <a href="/guides/how-the-prints-are-drawn/">How they're drawn</a>
    <a href="/help/">Help</a>
    <a class="basket-link" href="/basket/">Basket <span class="count" data-basket-count hidden>0</span></a>
  </nav>
</header>
<main id="main"${wide ? ' class="wide"' : ''}>
${body}
</main>
<footer class="colophon">
  <div class="colophon-grid">
    <div>
      <p class="wordmark">${trig}<span>Trig <i>&amp;</i> Tarn</span></p>
      <p>Prints of British hills, plotted line by line from open elevation data and made to order.</p>
    </div>
    <nav aria-label="Shop"><p class="label">Shop</p><a href="/prints/">All prints</a><a href="/prints/?country=Scotland">Scotland</a><a href="/prints/?country=England">England</a><a href="/prints/?country=Wales">Wales</a></nav>
    <nav aria-label="Read"><p class="label">Read</p><a href="/guides/how-the-prints-are-drawn/">How the prints are drawn</a><a href="/guides/hill-lists-explained/">Hill lists explained</a><a href="/guides/gifts-for-munro-baggers/">Gifts for Munro baggers</a><a href="/guides/three-peaks-challenge-gifts/">Three Peaks gifts</a><a href="/guides/wainwright-completion-gifts/">Wainwright gifts</a><a href="/guides/what-to-write-on-a-summit-print/">What to write on a print</a></nav>
    <nav aria-label="Help"><p class="label">Help</p><a href="/help/">Help &amp; contact</a><a href="/delivery-returns/">Delivery &amp; returns</a><a href="/privacy/">Privacy</a><a href="/terms/">Terms</a><a href="/credits/">Data credits</a></nav>
  </div>
  <p class="label legal">© ${new Date().getFullYear()} ${esc(cfg.brand.name)} · ${esc(cfg.legal?.tradingLine || 'Trading details will be published here before the store opens')}</p>
</footer>
<script id="tt-config" type="application/json">${JSON.stringify(clientCfg)}</script>
<script src="/assets/app.js" defer></script>
</body>
</html>`;
}

const facts = p => `${p.heightM.toLocaleString('en-GB')} m · ${esc(p.region)}`;
export const card = (p, cfg, lazy = true) => `<a class="card" href="/prints/${p.slug}/" data-name="${esc((p.name + ' ' + p.altName).toLowerCase())}" data-country="${esc(p.country)}" data-region="${esc(p.region)}" data-height="${p.heightM}" data-lat="${p.lat}" data-classes="${esc(p.classes.join('|'))}">
  <img src="/art/thumb/${p.slug}.svg" alt="${esc(`${p.name} ridgeline print`)}" width="500" height="707"${lazy ? ' loading="lazy"' : ''}>
  <span class="card-name">${esc(p.name)}</span>
  <span class="label">${facts(p)}</span>
  <span class="card-price">from ${money(Math.min(...cfg.formats.map(f => f.price)))}</span>
</a>`;

const listFormats = (cfg, l) => cfg.formats.filter(f => l.formats.includes(f.id));
export const listCard = (l, cfg, lazy = true) => `<a class="card" href="/prints/${l.slug}/">
  <img src="/art/thumb/${l.slug}.svg" alt="${esc(`${l.name} tick-list poster`)}" width="500" height="707"${lazy ? ' loading="lazy"' : ''}>
  <span class="card-name">${esc(l.name)}</span>
  <span class="label">${l.count} hills to tick off · ${esc(l.region)}</span>
  <span class="card-price">from ${money(Math.min(...listFormats(cfg, l).map(f => f.price)))}</span>
</a>`;
const listSection = (cfg, lists, id) => lists.length ? `
<section aria-labelledby="${id}">
  <div class="section-head"><h2 id="${id}">Tick-list posters</h2></div>
  <p>A whole hill list on one sheet, with a circle beside every summit to fill in as you go. ${lists.map(l => `${esc(l.name)}: ${l.count}`).join('. ')}.</p>
  <div class="grid">${lists.map(l => listCard(l, cfg)).join('')}</div>
</section>` : '';

export function home(cfg, products, lists = []) {
  const pick = slugs => slugs.map(s => products.find(p => p.slug === s)).filter(Boolean);
  const featured = pick(['ben-nevis', 'helvellyn', 'yr-wyddfa', 'suilven', 'scafell-pike', 'tryfan', 'buachaille-etive-mor', 'pen-y-fan']);
  const regions = [...new Set(products.map(p => p.region))];
  const body = `
<section class="hero">
  <div class="hero-copy">
    <p class="label">Sheet index · ${products.length} hills · 2 views · 5 colourways</p>
    <h1>The hill you stood on, drawn from the ground up.</h1>
    <p class="lede">Every print is plotted line by line from open elevation data, then finished with the summit height, grid reference and, if you like, the day you got to the top.</p>
    <p class="cta-row"><a class="btn btn-accent" href="/prints/">Browse the prints</a><a class="btn btn-ghost" href="/guides/how-the-prints-are-drawn/">See how they're drawn</a></p>
  </div>
  <div class="hero-art" aria-hidden="true">
    <img class="fan fan-a" src="/art/thumb/suilven.svg" alt="" width="500" height="707">
    <img class="fan fan-b" src="/art/thumb/helvellyn.svg" alt="" width="500" height="707">
    <img class="fan fan-c" src="/art/thumb/ben-nevis.svg" alt="" width="500" height="707">
  </div>
</section>

<section class="finder" aria-labelledby="finder-h">
  <h2 id="finder-h">Find your hill</h2>
  <form action="/prints/" method="get" role="search">
    <label class="label" for="q">Hill name</label>
    <div class="finder-row"><input id="q" name="q" type="search" placeholder="Helvellyn, Tryfan, Schiehallion…" autocomplete="off"><button class="btn" type="submit">Search</button></div>
  </form>
  <p class="chips">${AREAS.map(a => `<a class="chip" href="/areas/${a.slug}/">${esc(a.name)}</a>`).join('')}${regions.filter(r => !AREAS.some(a => a.name === r)).map(r => `<a class="chip" href="/prints/?region=${encodeURIComponent(r)}">${esc(r)}</a>`).join('')}</p>
</section>

<section aria-labelledby="feat-h">
  <div class="section-head"><h2 id="feat-h">Most-climbed, most-asked-for</h2><a class="more" href="/prints/">All ${products.length} prints</a></div>
  <div class="grid">${featured.map(p => card(p, cfg)).join('')}</div>
</section>

${listSection(cfg, lists, 'lists-h')}

<section class="steps" aria-labelledby="steps-h">
  <h2 id="steps-h">Three choices, one print</h2>
  <ol>
    <li><span class="label">01 · View</span><h3>Ridgeline or contour</h3><p>Ridgeline stacks west-to-east profiles as if you were looking north at the hill. Contour is the plan view a map reader will recognise.</p></li>
    <li><span class="label">02 · Colour</span><h3>Five colourways</h3><p>Ink on Paper, Night Navigation, Moss, Heather and Alpenglow. Switch between them on any print page and the artwork changes as you look at it.</p></li>
    <li><span class="label">03 · Yours</span><h3>Add a summit line</h3><p>A date, a name, a first Munro, a proposal. Up to ${cfg.personalMax} characters, set beneath the grid reference at no extra cost.</p></li>
  </ol>
</section>

<section class="plain" aria-labelledby="plain-h">
  <h2 id="plain-h">Plain facts before you buy</h2>
  <dl>
    <div><dt>Made to order</dt><dd>Nothing is printed until you order it, so a physical print takes longer to reach you than something off a shelf. The digital file is immediate.</dd></div>
    <div><dt>Shapes are real, heights are stretched</dt><dd>Ridgeline prints exaggerate height so the form of the hill reads on a wall. Contour prints are true to plan.</dd></div>
    <div><dt>We're new</dt><dd>There are no customer reviews here yet, and we won't invent any. If a print arrives damaged or wrong, we reprint or refund it.</dd></div>
  </dl>
</section>`;
  return layout(cfg, { title: `${cfg.brand.name} — prints of British hills drawn from elevation data`, desc: 'Ridgeline and contour prints of Ben Nevis, Helvellyn, Yr Wyddfa and more British hills, plotted from open elevation data. Add your summit date. Digital download or made-to-order print.', path: '/', page: 'home', body, wide: true,
    jsonld: [{ '@context': 'https://schema.org', '@type': 'Organization', name: cfg.brand.name, url: cfg.brand.domain, logo: cfg.brand.domain + '/assets/favicon.svg' }, { '@context': 'https://schema.org', '@type': 'WebSite', name: cfg.brand.name, url: cfg.brand.domain, potentialAction: { '@type': 'SearchAction', target: cfg.brand.domain + '/prints/?q={search_term_string}', 'query-input': 'required name=search_term_string' } }] });
}

export function collection(cfg, products, lists = []) {
  const countries = [...new Set(products.map(p => p.country))], regions = [...new Set(products.map(p => p.region))].sort();
  const classes = [...new Set(products.flatMap(p => p.classes))].sort();
  const opt = (v, l = v) => `<option value="${esc(v)}">${esc(l)}</option>`;
  const body = `
<div class="page-head">
  <p class="label">Sheet index</p>
  <h1>All prints</h1>
  <p class="lede">${products.length} British hills, each available as a ridgeline or contour print in five colourways.</p>
</div>
<form class="filters" id="filters" aria-label="Filter prints">
  <div class="field grow"><label class="label" for="f-q">Search</label><input id="f-q" name="q" type="search" placeholder="Hill name" autocomplete="off"></div>
  <div class="field"><label class="label" for="f-country">Country</label><select id="f-country" name="country">${opt('', 'All')}${countries.map(c => opt(c)).join('')}</select></div>
  <div class="field"><label class="label" for="f-region">Area</label><select id="f-region" name="region">${opt('', 'All')}${regions.map(r => opt(r)).join('')}</select></div>
  <div class="field"><label class="label" for="f-list">Hill list</label><select id="f-list" name="list">${opt('', 'Any')}${classes.map(c => opt(c)).join('')}</select></div>
  <div class="field"><label class="label" for="f-height">Height</label><select id="f-height" name="height">${opt('', 'Any')}${opt('0-600', 'Under 600 m')}${opt('600-914', '600–914 m')}${opt('914-9999', 'Over 914 m (3,000 ft)')}</select></div>
  <div class="field"><label class="label" for="f-sort">Sort</label><select id="f-sort" name="sort">${opt('height', 'Highest first')}${opt('az', 'A to Z')}${opt('north', 'North to south')}</select></div>
</form>
<p class="result-count label" id="result-count" aria-live="polite">${products.length} prints</p>
<div class="grid" id="grid">${[...products].sort((a, b) => b.heightM - a.heightM).map((p, i) => card(p, cfg, i > 3)).join('')}</div>
<div class="empty" id="empty" hidden>
  <h2>No hill by that name yet</h2>
  <p>We add hills on request. Tell us which one and we'll check the elevation data is good enough to do it justice.</p>
  <p><a class="btn" href="/help/#contact">Ask for a hill</a> <button class="btn btn-ghost" type="button" id="clear-filters">Clear filters</button></p>
</div>
${listSection(cfg, lists, 'lists-h')}`;
  return layout(cfg, { title: 'Prints of British hills — ridgeline and contour', desc: `Browse ${products.length} data-drawn prints of British hills: Munros, Wainwrights, the Welsh 3000s and the Yorkshire Three Peaks. Filter by area, height and hill list.`, path: '/prints/', page: 'collection', body, wide: true,
    jsonld: [{ '@context': 'https://schema.org', '@type': 'ItemList', itemListElement: [...products, ...lists].map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: `${cfg.brand.domain}/prints/${p.slug}/`, name: p.name })) }] });
}

export function product(cfg, p, products, inlineSvg) {
  const related = products.filter(x => x.slug !== p.slug && (x.region === p.region || x.country === p.country)).sort((a, b) => (b.region === p.region) - (a.region === p.region)).slice(0, 4);
  const lists = p.classes.length ? p.classes.join(', ') : null;
  const low = Math.min(...cfg.formats.map(f => f.price)), high = Math.max(...cfg.formats.map(f => f.price));
  const desc = `${p.name}${p.altName ? ` (${p.altName})` : ''}, ${p.heightM} m, ${p.region}: a ridgeline or contour print plotted from elevation data, with grid reference and your own summit line. From ${money(low)}.`;
  const body = `
<nav class="crumbs label" aria-label="Breadcrumb"><a href="/prints/">Prints</a> / <a href="/prints/?country=${encodeURIComponent(p.country)}">${esc(p.country)}</a> / <span>${esc(p.name)}</span></nav>
<div class="pdp">
  <div class="pdp-art">
    <div class="poster" id="poster" data-slug="${p.slug}">${inlineSvg}</div>
    <p class="label art-note">Preview mark is removed from your print · Sheet ${String(p.sheet).padStart(2, '0')}</p>
  </div>
  <div class="pdp-buy">
    <h1>${esc(p.name)}</h1>
    ${p.altName ? `<p class="alt">${esc(p.altName)}</p>` : ''}
    <p class="label facts">${p.heightM.toLocaleString('en-GB')} m · ${p.ft.toLocaleString('en-GB')} ft${p.gridRef ? ` · ${esc(p.gridRef)}` : ''}</p>
    <p class="blurb">${esc(p.blurb)}</p>

    <form id="buy" novalidate>
      <fieldset class="seg"><legend class="label">View</legend>
        ${Object.entries(STYLES).map(([id, name], i) => `<label><input type="radio" name="style" value="${id}"${i === 0 ? ' checked' : ''}><span>${name}</span></label>`).join('')}
      </fieldset>
      <fieldset class="swatches"><legend class="label">Colourway · <span id="cw-name">${COLOURWAYS[p.cw].name}</span></legend>
        ${cfg.colourOrder.map(id => `<label title="${esc(COLOURWAYS[id].name)}"><input type="radio" name="cw" value="${id}"${id === p.cw ? ' checked' : ''}><span class="swatch" style="--a:${COLOURWAYS[id].bg};--b:${COLOURWAYS[id].ink}"></span><span class="vh">${esc(COLOURWAYS[id].name)}</span></label>`).join('')}
      </fieldset>
      <fieldset class="formats"><legend class="label">Format</legend>
        ${cfg.formats.map(f => `<label><input type="radio" name="format" value="${f.id}"${f.id === cfg.defaultFormat ? ' checked' : ''}><span class="f-name">${esc(f.name)}<small>${esc(f.detail)}</small></span><span class="f-price">${money(f.price)}</span></label>`).join('')}
      </fieldset>
      <div class="field personal">
        <label class="label" for="personal">Your summit line <span class="opt">optional · free</span></label>
        <input id="personal" name="personal" type="text" maxlength="${cfg.personalMax}" placeholder="Summited 14 June 2026 · Anna &amp; Tom" autocomplete="off">
        <p class="hint"><span id="personal-count">0</span>/${cfg.personalMax} · Printed exactly as typed, so check the spelling.</p>
        <p class="chips small">${['Summited 14 June 2026', 'Our first Munro', 'Up before breakfast', "Dad's 60th"].map(t => `<button type="button" class="chip" data-fill="${esc(t)}">${esc(t)}</button>`).join('')}</p>
      </div>
      <div class="buybar">
        <p class="price" aria-live="polite"><span id="price">${money(cfg.formats.find(f => f.id === cfg.defaultFormat).price)}</span> <small id="price-note">+ ${money(cfg.shipping.flat)} UK delivery, free over ${money(cfg.shipping.freeOver)}</small></p>
        <button class="btn btn-accent" type="submit">Add to basket</button>
      </div>
      <p class="added" id="added" role="status" hidden>Added. <a href="/basket/">View basket</a></p>
    </form>

    <details open><summary>What you get</summary>
      <ul>
        <li><b>Print:</b> ${esc(cfg.paperSpec)} Unframed, in standard A sizes that fit off-the-shelf frames.</li>
        <li><b>Digital:</b> a vector file with fonts embedded, plus a one-click PNG at A3, 300 dpi. Print it yourself or take it to a print shop. For personal use.</li>
        <li>Summit height, coordinates${p.gridRef ? ', OS grid reference' : ''} and your own line set beneath the artwork.</li>
      </ul>
    </details>
    <details><summary>Delivery</summary><p>${esc(cfg.shipping.leadTime)} UK addresses only for now. ${money(cfg.shipping.flat)} per order, free over ${money(cfg.shipping.freeOver)}. Digital files are available from your order page straight after checkout.</p><p><a href="/delivery-returns/">Delivery &amp; returns in full</a></p></details>
    <details><summary>About this drawing</summary><p>The frame covers ${p.spanKm} km west to east, centred on the summit, which is marked with a triangle. ${lists ? `${esc(p.name)} is on these lists: ${esc(lists)}. ` : ''}Terrain is sampled from open elevation data at roughly 30 m resolution, so sharp crests are slightly smoothed. <a href="/guides/how-the-prints-are-drawn/">How the prints are drawn</a>.</p></details>
  </div>
</div>
<section aria-labelledby="rel-h"><div class="section-head"><h2 id="rel-h">Nearby on the map</h2><a class="more" href="/prints/?region=${encodeURIComponent(p.region)}">More from ${esc(p.region)}</a></div>
<div class="grid">${related.map(r => card(r, cfg)).join('')}</div></section>
<script id="product-data" type="application/json">${JSON.stringify({ slug: p.slug, name: p.name, cw: p.cw })}</script>`;
  return layout(cfg, { title: `${p.name} print — ridgeline & contour${p.altName ? ` (${p.altName})` : ''}`, desc, path: `/prints/${p.slug}/`, page: 'product', body, wide: true, image: `/assets/og/${p.slug}.jpg`,
    jsonld: [{ '@context': 'https://schema.org', '@type': 'Product', name: `${p.name} print`, description: desc, image: `${cfg.brand.domain}/assets/og/${p.slug}.jpg`, sku: `TT-${p.slug}`, brand: { '@type': 'Brand', name: cfg.brand.name }, category: 'Posters, Prints & Visual Artwork',
      offers: { '@type': 'AggregateOffer', priceCurrency: 'GBP', lowPrice: (low / 100).toFixed(2), highPrice: (high / 100).toFixed(2), offerCount: cfg.formats.length, availability: 'https://schema.org/' + (cfg.mode === 'live' ? 'InStock' : 'PreOrder'), url: `${cfg.brand.domain}/prints/${p.slug}/` } },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Prints', item: cfg.brand.domain + '/prints/' }, { '@type': 'ListItem', position: 2, name: p.name, item: `${cfg.brand.domain}/prints/${p.slug}/` }] }] });
}

/** Product page for a tick-list poster. Same form and hooks as a hill print, with one fixed view. */
export function listProduct(cfg, l, products, inlineSvg) {
  const formats = listFormats(cfg, l), def = formats.find(f => f.id === cfg.defaultFormat) || formats[0];
  const low = Math.min(...formats.map(f => f.price)), high = Math.max(...formats.map(f => f.price));
  const singular = l.name.replace(/^The /, '').replace(/s$/, ''), related = products.filter(p => p.classes.includes(singular)).sort((a, b) => b.heightM - a.heightM).slice(0, 4);
  const pt = mm => (mm / 0.3528).toFixed(1).replace(/\.0$/, ''), sizes = formats.filter(f => f.ship).map(f => `${f.name.replace(' print', '')}: ${l.textMm[f.id]} mm (${pt(l.textMm[f.id])} pt)`).join(' · ');
  const smallest = formats.filter(f => f.ship)[0];
  const desc = `${l.name} tick-list poster: all ${l.count} hills with a circle to fill in, heights in metres and a location map. Five colourways, your own line underneath. From ${money(low)}.`;
  const body = `
<nav class="crumbs label" aria-label="Breadcrumb"><a href="/prints/">Prints</a> / <a href="/prints/#lists-h">Tick-list posters</a> / <span>${esc(l.name)}</span></nav>
<div class="pdp">
  <div class="pdp-art">
    <div class="poster" id="poster" data-slug="${l.slug}">${inlineSvg}</div>
    <p class="label art-note">Preview mark is removed from your print · Tick list</p>
  </div>
  <div class="pdp-buy">
    <h1>${esc(l.name)} tick-list poster</h1>
    <p class="alt">${esc(l.definition)}</p>
    <p class="label facts">${l.count} hills · ${l.lowest.heightM.toLocaleString('en-GB')} m to ${l.highest.heightM.toLocaleString('en-GB')} m · ${esc(l.region)}</p>
    <p class="blurb">Every one of the ${l.count}, from ${esc(l.highest.name)} down to ${esc(l.lowest.name)}, each with an empty circle to fill in once you've stood on top. Names and heights are set in ${l.groups} groups${l.hasMap ? ', with a small map showing where the hills are' : ''}.</p>

    <form id="buy" novalidate>
      <input type="hidden" name="style" value="${LIST_STYLE}">
      <fieldset class="swatches"><legend class="label">Colourway · <span id="cw-name">${COLOURWAYS[l.cw].name}</span></legend>
        ${cfg.colourOrder.map(id => `<label title="${esc(COLOURWAYS[id].name)}"><input type="radio" name="cw" value="${id}"${id === l.cw ? ' checked' : ''}><span class="swatch" style="--a:${COLOURWAYS[id].bg};--b:${COLOURWAYS[id].ink}"></span><span class="vh">${esc(COLOURWAYS[id].name)}</span></label>`).join('')}
      </fieldset>
      <fieldset class="formats"><legend class="label">Format</legend>
        ${formats.map(f => `<label><input type="radio" name="format" value="${f.id}"${f.id === def.id ? ' checked' : ''}><span class="f-name">${esc(f.name)}<small>${esc(f.id === 'digital' && smallest && smallest.id !== 'a4' ? `Print-ready file, yours to print at ${smallest.name.replace(' print', '')} or A2` : f.detail)}</small></span><span class="f-price">${money(f.price)}</span></label>`).join('')}
      </fieldset>
      <div class="field personal">
        <label class="label" for="personal">Your line <span class="opt">optional · free</span></label>
        <input id="personal" name="personal" type="text" maxlength="${cfg.personalMax}" placeholder="Started on Ben Lomond, May 2019" autocomplete="off">
        <p class="hint"><span id="personal-count">0</span>/${cfg.personalMax} · Printed exactly as typed, so check the spelling.</p>
        <p class="chips small">${[`${l.count} to go`, `The ${singular}s · started 2026`, `${l.count} of ${l.count} · 14 June 2026`, "Dad's round"].map(t => `<button type="button" class="chip" data-fill="${esc(t)}">${esc(t)}</button>`).join('')}</p>
      </div>
      <div class="buybar">
        <p class="price" aria-live="polite"><span id="price">${money(def.price)}</span> <small id="price-note">${def.ship ? `+ ${money(cfg.shipping.flat)} UK delivery, free over ${money(cfg.shipping.freeOver)}` : 'Instant download · no delivery charge'}</small></p>
        <button class="btn btn-accent" type="submit">Add to basket</button>
      </div>
      <p class="added" id="added" role="status" hidden>Added. <a href="/basket/">View basket</a></p>
    </form>

    <details open><summary>What you get</summary>
      <ul>
        <li><b>Print:</b> ${esc(cfg.paperSpec)} Unframed, in standard A sizes that fit off-the-shelf frames.</li>
        <li><b>Digital:</b> a vector file with fonts embedded, plus a one-click PNG at A3, 300 dpi. Print it yourself or take it to a print shop. For personal use.</li>
        <li><b>How big the writing is:</b> hill names are set at ${esc(sizes)}.${l.formats.includes('a4') ? '' : ` With ${l.count} names on the sheet, A4 would be too small to read comfortably, so it isn't offered.`}</li>
        <li>The circles are open outlines. Whether pen or pencil takes well depends on the paper, which we have not yet been able to test on a real print.</li>
      </ul>
    </details>
    <details><summary>Delivery</summary><p>${esc(cfg.shipping.leadTime)} UK addresses only for now. ${money(cfg.shipping.flat)} per order, free over ${money(cfg.shipping.freeOver)}. Digital files are available from your order page straight after checkout.</p><p><a href="/delivery-returns/">Delivery &amp; returns in full</a></p></details>
    <details><summary>About this list</summary><p>Names, heights and grouping are taken from the Database of British and Irish Hills as reproduced in Wikipedia's <a href="${esc(l.source.url)}" rel="noopener">${esc(l.source.title.replace(' (English Wikipedia)', ''))}</a>, read on ${new Date(l.source.retrieved + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}. ${esc(l.groupLabel.replace(' · ', ', '))}. Heights are rounded to the nearest metre. Hill lists are revised when summits are resurveyed, so a poster is right as of that date and is not a navigation aid. <a href="/credits/">Data credits</a>.</p></details>
  </div>
</div>
${related.length ? `<section aria-labelledby="rel-h"><div class="section-head"><h2 id="rel-h">${esc(singular)}s drawn one at a time</h2><a class="more" href="/prints/?list=${encodeURIComponent(singular)}">All ${esc(singular)} prints</a></div>
<div class="grid">${related.map(r => card(r, cfg)).join('')}</div></section>` : ''}
<script id="product-data" type="application/json">${JSON.stringify({ slug: l.slug, name: l.name, cw: l.cw, kind: 'list' })}</script>`;
  const image = `/assets/og/${l.hasOg ? l.slug : 'home'}.jpg`;
  return layout(cfg, { title: `${l.name} tick-list poster — all ${l.count} to fill in`, desc, path: `/prints/${l.slug}/`, page: 'product', body, wide: true, image,
    jsonld: [{ '@context': 'https://schema.org', '@type': 'Product', name: `${l.name} tick-list poster`, description: desc, image: cfg.brand.domain + image, sku: `TT-${l.slug}`, brand: { '@type': 'Brand', name: cfg.brand.name }, category: 'Posters, Prints & Visual Artwork',
      offers: { '@type': 'AggregateOffer', priceCurrency: 'GBP', lowPrice: (low / 100).toFixed(2), highPrice: (high / 100).toFixed(2), offerCount: formats.length, availability: 'https://schema.org/' + (cfg.mode === 'live' ? 'InStock' : 'PreOrder'), url: `${cfg.brand.domain}/prints/${l.slug}/` } },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Prints', item: cfg.brand.domain + '/prints/' }, { '@type': 'ListItem', position: 2, name: `${l.name} tick-list poster`, item: `${cfg.brand.domain}/prints/${l.slug}/` }] }] });
}

export const basket = cfg => layout(cfg, { title: 'Your basket', desc: 'Your basket.', path: '/basket/', page: 'basket', noindex: true, body: `
<div class="page-head"><h1>Your basket</h1></div>
<div id="basket-root" class="basket"><p>Loading your basket…</p></div>
<noscript><p>The basket needs JavaScript. If you can't enable it, <a href="/help/#contact">send us your order</a> and we'll take it from there.</p></noscript>` });

export const checkout = cfg => layout(cfg, { title: 'Checkout', desc: 'Checkout.', path: '/checkout/', page: 'checkout', noindex: true, body: `
<div class="page-head"><h1>Checkout</h1>${cfg.mode !== 'live' ? `<p class="notice"><b>Test mode.</b> You can place an order to see how it works. No payment is taken, nothing is printed and nothing is posted.</p>` : ''}</div>
<div class="checkout">
  <form id="checkout-form" novalidate>
    <h2>Your details</h2>
    <div class="field"><label class="label" for="c-email">Email</label><input id="c-email" name="email" type="email" autocomplete="email" required><p class="hint">For your order confirmation and download link. No marketing unless you ask for it.</p></div>
    <div class="field"><label class="label" for="c-name">Full name</label><input id="c-name" name="name" autocomplete="name" required></div>
    <div id="address-fields">
      <h2>Delivery address</h2>
      <div class="field"><label class="label" for="c-line1">Address line 1</label><input id="c-line1" name="line1" autocomplete="address-line1"></div>
      <div class="field"><label class="label" for="c-line2">Address line 2 <span class="opt">optional</span></label><input id="c-line2" name="line2" autocomplete="address-line2"></div>
      <div class="field-row"><div class="field grow"><label class="label" for="c-city">Town or city</label><input id="c-city" name="city" autocomplete="address-level2"></div>
      <div class="field"><label class="label" for="c-postcode">Postcode</label><input id="c-postcode" name="postcode" autocomplete="postal-code"></div></div>
      <p class="hint">UK addresses only for now.</p>
    </div>
    <label class="check"><input type="checkbox" name="agree" required><span>I understand each print is personalised and made to order, so it can't be cancelled once printing starts, and that a digital file can't be returned once downloaded. Faulty or damaged prints are always replaced or refunded. <a href="/delivery-returns/" target="_blank" rel="noopener">Details</a></span></label>
    <p class="form-error" id="checkout-error" role="alert" hidden></p>
    <button class="btn btn-accent btn-block" type="submit" id="place-order">${cfg.mode === 'live' ? 'Continue to payment' : 'Place test order'}</button>
  </form>
  <aside class="summary" id="checkout-summary" aria-label="Order summary"></aside>
</div>` });

export const order = cfg => layout(cfg, { title: 'Your order', desc: 'Order status.', path: '/order/', page: 'order', noindex: true, body: `
<div class="page-head"><p class="label">Order</p><h1 id="order-title">Your order</h1></div>
<div id="order-root"><p>Looking up your order…</p></div>
<section class="lookup" id="lookup" hidden><h2>Find an order</h2>
  <form id="lookup-form" class="inline-form"><div class="field"><label class="label" for="l-ref">Order reference</label><input id="l-ref" name="ref" placeholder="TT-XXXXXX" required></div><div class="field grow"><label class="label" for="l-email">Email used to order</label><input id="l-email" name="email" type="email" required></div><button class="btn" type="submit">Find order</button></form>
  <p class="form-error" id="lookup-error" role="alert" hidden></p></section>` });

export function help(cfg) {
  const faqs = [
    ['How long does delivery take?', cfg.shipping.leadTime + ' Digital downloads are available as soon as checkout completes.'],
    ['Can I change my summit line after ordering?', "Yes, if the order hasn't gone to print. Send us your order reference and the corrected wording as soon as you can."],
    ['Can I return a print?', "Each print is personalised and made to order, so it can't be returned for a change of mind once printing has started. If it arrives damaged, faulty or not as described, we'll reprint it or refund you in full."],
    ['Do you frame prints?', 'Not yet. Prints come unframed in standard A sizes, which fit off-the-shelf frames.'],
    ["My hill isn't listed. Can you draw it?", "Usually, yes. Every print is plotted from elevation data, so we can add most hills in Britain. Use the form below and tell us which one."],
    ['How accurate are the drawings?', 'The terrain comes from open elevation data at roughly 30 m resolution. Shapes are faithful, though knife-edge ridges are slightly smoothed. Ridgeline prints stretch height for effect; contour prints are true plan views. They are artwork, not navigation aids.'],
    ['What do I get with the digital download?', 'A vector file with the fonts embedded and your personalisation in place, plus a button to save a PNG sized for A3 at 300 dpi. It is licensed for your personal use.'],
    ['Where do you deliver?', 'UK addresses only at the moment.'],
  ];
  const body = `
<div class="page-head"><p class="label">Help</p><h1>Help &amp; contact</h1><p class="lede">Answers to the usual questions, and a form that reaches a person.</p></div>
<div class="help">
  <section class="faq" aria-label="Frequently asked questions">${faqs.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}
    <p><a href="/order/">Track an order</a> · <a href="/delivery-returns/">Delivery &amp; returns</a></p></section>
  <section id="contact" aria-labelledby="contact-h"><h2 id="contact-h">Send us a message</h2>
    <form id="support-form" novalidate>
      <div class="field"><label class="label" for="s-name">Name</label><input id="s-name" name="name" autocomplete="name"></div>
      <div class="field"><label class="label" for="s-email">Email</label><input id="s-email" name="email" type="email" autocomplete="email" required></div>
      <div class="field"><label class="label" for="s-order">Order reference <span class="opt">if you have one</span></label><input id="s-order" name="order_ref" placeholder="TT-XXXXXX"></div>
      <div class="field"><label class="label" for="s-message">How can we help?</label><textarea id="s-message" name="message" rows="6" required></textarea></div>
      <div class="hp" aria-hidden="true"><label>Leave this empty <input name="website" tabindex="-1" autocomplete="off"></label></div>
      <p class="form-error" id="support-error" role="alert" hidden></p>
      <button class="btn" type="submit">Send message</button>
      <p class="form-ok" id="support-ok" role="status" hidden></p>
    </form></section>
</div>`;
  return layout(cfg, { title: 'Help & contact', desc: 'Delivery times, changes, returns and how to ask for a hill that is not listed yet.', path: '/help/', page: 'help', body,
    jsonld: [{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faqs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }] });
}

export const article = (cfg, { slug, title, desc, label, html, dir = 'guides', cards = [] }) => layout(cfg, { title, desc, path: dir ? `/${dir}/${slug}/` : `/${slug}/`, page: 'article', wide: cards.length > 0,
  body: `<article class="prose"><p class="label">${esc(label)}</p><h1>${esc(title)}</h1>${html}</article>${cards.length ? `<div class="grid">${cards.map(p => card(p, cfg)).join('')}</div><p class="cta-row"><a class="btn" href="/prints/">See all prints</a></p>` : ''}`,
  jsonld: dir === 'guides' ? [{ '@context': 'https://schema.org', '@type': 'Article', headline: title, description: desc, author: { '@type': 'Organization', name: cfg.brand.name }, publisher: { '@type': 'Organization', name: cfg.brand.name } }] : [] });

export const AREAS = [
  { slug: 'lake-district', name: 'Lake District', title: 'Lake District prints', match: p => p.region === 'Lake District', intro: 'The fells of Cumbria, from Scafell Pike, the highest ground in England, down to Catbells above Derwentwater. All of these are Wainwrights.' },
  { slug: 'eryri-snowdonia', name: 'Eryri (Snowdonia)', title: 'Eryri (Snowdonia) prints', match: p => p.region.startsWith('Eryri'), intro: 'The mountains of north-west Wales: Yr Wyddfa and the Glyderau, Tryfan above the Ogwen valley, Cadair Idris in the south and Cnicht above Croesor.' },
  { slug: 'scottish-highlands-and-islands', name: 'Scottish Highlands & Islands', title: 'Scottish mountain prints', match: p => p.country === 'Scotland', intro: 'Munros, Corbetts and the odd-shaped hills of the far north-west, from Ben Nevis and Glen Coe to Skye, Arran, Torridon and Assynt.' },
  { slug: 'yorkshire-dales-and-peak-district', name: 'Yorkshire Dales & Peak District', title: 'Yorkshire Three Peaks and Peak District prints', match: p => ['Yorkshire Dales', 'Peak District', 'North York Moors'].includes(p.region), intro: 'The Yorkshire Three Peaks, Kinder Scout and Mam Tor in the Dark Peak, and Roseberry Topping on the edge of the North York Moors.' },
];
export function area(cfg, a, products) {
  const list = products.filter(a.match).sort((x, y) => y.heightM - x.heightM);
  const body = `<div class="page-head"><p class="label">Area sheet</p><h1>${esc(a.title)}</h1><p class="lede">${esc(a.intro)}</p><p>${list.length} hills, each as a ridgeline or contour print in five colourways, with a line underneath for your own date.</p></div>
<div class="grid">${list.map((p, i) => card(p, cfg, i > 3)).join('')}</div>
<p class="cta-row"><a class="btn" href="/prints/">All prints</a><a class="btn btn-ghost" href="/help/#contact">Ask for a hill that isn't here</a></p>`;
  return layout(cfg, { title: `${a.title} — ridgeline and contour`, desc: `${list.length} data-drawn prints of hills in ${a.name}: ${list.slice(0, 5).map(p => p.name).join(', ')} and more. Add your own summit date.`, path: `/areas/${a.slug}/`, page: 'area', body, wide: true,
    jsonld: [{ '@context': 'https://schema.org', '@type': 'ItemList', itemListElement: list.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: `${cfg.brand.domain}/prints/${p.slug}/`, name: p.name })) }] });
}

export const notFound = cfg => layout(cfg, { title: 'Off the map', desc: 'Page not found.', path: '/404', page: 'notfound', noindex: true, body: `<div class="page-head"><p class="label">404 · No such sheet</p><h1>You've walked off the edge of the map.</h1><p class="lede">That page doesn't exist. The hills are this way.</p><p><a class="btn btn-accent" href="/prints/">Browse the prints</a></p></div>` });

export const adminPage = cfg => `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>Operations | ${esc(cfg.brand.name)}</title><link rel="stylesheet" href="/assets/site.css"><link rel="stylesheet" href="/assets/admin.css"></head>
<body data-page="admin"><div id="admin-root"></div><script src="/assets/admin.js" defer></script></body></html>`;
