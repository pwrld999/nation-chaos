# Progress file

Last updated: 2026-12-27. Read this first when resuming.

## One-paragraph state

The business chosen after scoring 25 opportunities is **Trig & Tarn**: prints of British hills drawn by code from open elevation data, sold as a £7 digital download or a made-to-order print (A4 £18, A3 £26, A2 £36) through a UK print-on-demand partner. The store, order system, admin dashboard, automation and a month of marketing drafts are built and tested. **Nothing is public, no account has been created, no money has been spent and nothing has been sold.** Revenue and profit are £0.

## Done and verified

| Area | State | How it was checked |
|---|---|---|
| Market research | 25 opportunities scored against 47 cited sources; classic dropshipping ranked last | `npm run db report`; test asserts every evidence id resolves |
| Brand and artwork | 36 hills × 2 views × 5 colourways, personal summit line | Rendered and inspected; elevation cross-check per hill |
| Storefront | 58 pages: search and filters, 36 product pages, 4 area pages, basket, checkout, order page, downloads, help, policies, 6 guides | Browser test: 20 checks pass, 0 console errors, no sideways scroll at 360 px |
| Orders and payments | Test checkout end to end. Stripe code written, signature check unit-tested | API tests. **Never run against real Stripe** |
| Admin dashboard | Funnel, channels, orders, support inbox with drafts, pricing, viability, research, tasks | Browser test |
| Automation | Trend scan, competitor monitor, supply check, pricing, performance analysis, support digest, content generator, asset maker, fulfilment prep, weekly runner | 25 tests pass, including a seeded-store run |
| Marketing drafts | 30-day calendar, 20 video scripts, 30 pins with copy, 2 generated videos, community and search plan | Generated and reviewed; unpublished |
| Share images | 37 images in `site/assets/og/` | Generated; referenced by pages |

## Not done, and why

| Item | Reason |
|---|---|
| Live trend readings | Google Trends UK now works (10 trending terms on 2026-12-25, none about hills). Wikipedia page views are rate-limited for this network (HTTP 429). Behind this proxy, run automation with `NODE_USE_ENV_PROXY=1`. |
| Live competitor prices | Competitor sites are not on the network allowlist. Prices on file come from search results on 2026-12-25. |
| Hill heights fully verified | 34 of 36 confirmed by web search against independent sources (`db/verification.json`). Left: Roseberry Topping (not found) and Stac Pollaidh (612 m or 613 m depending on source). Summit positions are checked against elevation data only. |
| Anything on the owner's computer | No computer or folder is shared with this cloud session, so nothing can be run there. |
| Supplier costs | Estimates only. No supplier account exists. |
| Tick-list posters (second-ranked idea) | Needs the Database of British and Irish Hills, which could not be downloaded here. |
| Real photos or footage of a print | No print exists. Not simulated on purpose. |

## Waiting on the owner (nothing proceeds without these)

1. **Approve the direction** (t01): hill prints, print-on-demand plus digital.
2. **Cloudflare account and preview deploy** (t10): free; steps in README.
3. **Print-on-demand account and real quotes** (t03): free to open; replaces the cost estimates.
4. **Stripe account** (t04): free to open; needs identity and bank details, which only the owner can give.
5. **Legal basics** (t06, t07, t08): trade mark register check, trading name and address for the site, ICO fee self-assessment (may cost £52 a year).
6. **Sample prints** (t11): costs money, so outside the £0 rule. Owner's call.
7. **Approve marketing drafts and create social accounts** (t12).

Step-by-step instructions for each: [docs/OWNER_CHECKLIST.md](docs/OWNER_CHECKLIST.md). Full list with reasons: `npm run db list tasks`.

## Resuming

```sh
npm run build && npm test && npm run e2e   # confirm the tree is healthy
npm run db list tasks                      # what is open
npm run weekly                             # refresh every report
```

Next work that needs no approval, in order:

1. Confirm the last two hill heights and all summit positions against an OS map (t09).
2. Re-run `NODE_USE_ENV_PROXY=1 node automation/trend-scan.mjs` weekly; Wikipedia page views may work from another network.
3. Tick-list posters (t14) once the hill database CSV has been downloaded by hand.
4. More hills, led by the trend scan and by "can you draw…" requests.

## Rules in force

- Budget £0: no spending, no paid tools, no trials that need a card, no supplier orders.
- Approval required before: public launch, account creation, external communications, contracts.
- No invented research, reviews, statistics or customer stories. Costs and limits are stated, not hidden.

## Log

| Date | What |
|---|---|
| 2026-12-25 | Research; brand, artwork pipeline and catalogue; storefront; API and order system; admin dashboard; automation; marketing drafts and assets; tests; docs. Push blocked. |
| 2026-12-25 | Network opened for Wikipedia, Wikimedia, Google Trends, hill-bagging.co.uk. Live trend scan run. 32 hill heights confirmed by search; Sgùrr Alasdair position corrected. |
| 2026-12-27 | GitHub reconnected; all work pushed to `claude/gallant-mccarthy-miuwvb`. |
| 2026-12-27 | Elevation-data licences read and credited on site and in files (t05 done). Three gift guides and four area pages added. Fixed sideways scroll on phone product pages and added a test for it. 34 of 36 heights confirmed. Owner checklist and screenshots written. |
