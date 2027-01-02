# Trig & Tarn

Prints of British hills, drawn by code from open elevation data. Sold as an instant digital download or a made-to-order print through a UK print-on-demand partner. No stock is held.

**Status: built and tested, not launched.** The store runs in test mode: no payment is taken, every page says so, and search engines are told not to index it. Nothing has been deployed, published or sold, and £0 has been spent. See [PROGRESS.md](PROGRESS.md) for what is done and what is waiting on the owner.

## Where to look

| What | Where |
|---|---|
| Current state, approvals needed, how to resume | [PROGRESS.md](PROGRESS.md) |
| **Fastest route to a first sale: 16 products ready to upload to a hosted storefront** | [launch/START_HERE.md](launch/START_HERE.md) |
| Does the trading bot's breakout rule have an edge? Test on 50 years of currency data | [trading/REPORT.md](trading/REPORT.md) |
| A slower rule across currencies, oil and indices; the same rule as the bot trades it; what was built in the bot | [trading/TREND_REPORT.md](trading/TREND_REPORT.md), [trading/BOT_RULE_REPORT.md](trading/BOT_RULE_REPORT.md), [trading/HANDOFF.md](trading/HANDOFF.md) |
| What only the owner can do, step by step | [docs/OWNER_CHECKLIST.md](docs/OWNER_CHECKLIST.md) |
| Screenshots of the store and dashboard | `docs/screens/` |
| Can it make £5,000 a month? The model and the costs | [docs/VIABILITY.md](docs/VIABILITY.md) |
| Market research: 25 opportunities scored, with sources | [research/MARKET_RESEARCH.md](research/MARKET_RESEARCH.md) |
| Business database: research, decisions, experiments, results, tasks | `db/*.json` (`npm run db list tasks`) |
| Marketing drafts for approval: calendar, 20 video scripts, 30 pins, 2 videos | `marketing/` |
| Weekly reports (trends, competitors, supply, pricing, performance, support) | `reports/` |

## Run it

Needs Node 22 or later. There are no npm dependencies to install.

```sh
npm run build     # catalogue, artwork and pages -> dist/
npm run dev       # store on http://localhost:8788, admin on /admin/ (token printed in the terminal)
npm test          # 31 unit, API and automation tests
npm run e2e       # browser test of the whole purchase path (needs Playwright + Chromium)
npm run weekly    # all monitors and reports, then a summary in reports/
npm run pack      # listing pack for hosted storefronts -> launch/ (needs Playwright + Chromium)
npm run lists     # re-read the Munro and Wainwright lists -> catalog/lists/
npm run study     # trading edge study -> trading/REPORT.md (needs Python with pandas)
```

## How it fits together

```
catalog/peaks.json ─┐                       ┌─ dist/ (static pages, artwork, sitemap, product feed)
catalog/config.json ├─ scripts/build.mjs ───┤
catalog/terrain/*   ┘   (art/render.mjs)    └─ shared/*.gen.mjs (catalogue + business data for the API)

browser ── site/assets/app.js ──> /api/*  = shared/api.mjs
                                             ├─ Cloudflare Pages Function (functions/api/[[path]].js) + D1 in production
                                             └─ server/dev.mjs + SQLite locally (same code, same schema)
```

- **Artwork** (`art/`): elevation tiles are sampled into a grid per hill (`npm run terrain`, results committed in `catalog/terrain/`), then drawn as a ridgeline or contour poster in SVG. Colourway and the personal line are changed live in the browser.
- **Tick-list posters** (`art/ticklist.mjs`, `catalog/lists/`): the Munros (282) and the Wainwrights (214), each hill with a circle to fill in, grouped by area, with a location sketch. Data from English Wikipedia's lists, which reproduce the Database of British and Irish Hills.
- **Storefront** (`site/`): home, filterable collection, 36 hill pages and 2 tick-list pages, four area pages, basket, checkout, order page with downloads, help and policies, six guides. Mobile-first, no frameworks, self-hosted fonts.
- **Orders** (`shared/api.mjs`, `migrations/`): server-side pricing, order status steps with an audit trail, token-protected order pages, digital delivery, Stripe Checkout and webhook verification (written and unit-tested, never run against Stripe).
- **Admin** (`/admin/`): visitors and funnel, channels, orders to fulfil, support inbox with drafted replies, catalogue checks, price recommendations, viability model, research and task list.
- **Analytics**: counted on the server with a daily-rotating hash. No cookies, no IP addresses stored, no third parties.
- **Automation** (`automation/`):

| Script | Does | Never does |
|---|---|---|
| `trend-scan.mjs` | Ranks hills to add next from site searches, customer requests, Wikipedia page views, Google Trends UK | Guess when a source is unreachable |
| `competitor-monitor.mjs` | Reads competitors' published prices from structured data, respecting robots.txt | Scrape loose page text or ignore robots.txt |
| `inventory.mjs` | Checks supplier costs and margins, flags prints to review or promote | Place or pay for an order |
| `pricing-report.mjs` | Recommends price changes within a margin floor | Change a price |
| `analyse.mjs` | Funnel, channels, what is not working, next actions; significance-tested | Call a winner on thin data |
| `support-digest.mjs` | Lists open messages with drafted replies | Send anything to a customer |
| `content-gen.mjs` | Writes the calendar, video scripts, pin copy and community plan | Post anything |
| `make-assets.mjs` | Renders share images, pins and draw-animation videos from the real artwork | Fake a photo of a physical print |
| `listing-pack.mjs` | Builds customer zips, listing images and listing text for a hosted storefront | Publish or upload anything |
| `fulfil.mjs` | Renders print-ready PDF/PNG and the supplier order payload | Contact the supplier |

## Deploying (needs the owner: creates accounts)

All on Cloudflare's free plan. None of this has been done.

1. Create a Cloudflare account. Install nothing permanently: `npx wrangler login`.
2. `npx wrangler d1 create trigandtarn`, paste the id into `wrangler.toml`, then `npx wrangler d1 migrations apply trigandtarn --remote`.
3. `npx wrangler pages project create trigandtarn --production-branch main`
4. `npx wrangler pages secret put ADMIN_TOKEN` (a long random string).
5. `npm run build && npx wrangler pages deploy dist`
6. Open the `pages.dev` address. It is still in test mode and still hidden from search engines.

Going live later means: verified supplier costs, legal identity in `catalog/config.json` (`legal.tradingLine`), Stripe keys, then `"mode": "live"`. The build refuses live mode while costs are unverified or the legal identity is missing.

### Scheduled automation

Copy `ops/github-workflows/weekly.yml` to `.github/workflows/`, add the repository variable `ADMIN_URL` and secret `ADMIN_TOKEN`. GitHub's free minutes cover it.

## Adding a hill

Add it to `catalog/peaks.json`, then `npm run terrain -- <slug>`, `python3 scripts/outline-titles.py`, `npm run build`. Check `catalog/terrain-check.json` for a REVIEW flag.

## Data and licences

Elevation: Terrain Tiles (Mapzen/AWS Open Data; SRTM, EU-DEM and others). UK coverage is Environment Agency LIDAR under the Open Government Licence v3.0, with EU-DEM (Copernicus) and SRTM (USGS). Each source's required credit is on the credits page and inside every delivered file. Fonts: Fraunces, Hanken Grotesk, IBM Plex Mono (SIL Open Font Licence).
