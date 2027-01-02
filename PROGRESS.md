# Progress file

Last updated: 2027-01-02. Read this first when resuming.

## One-paragraph state

The business chosen after scoring 25 opportunities is **Trig & Tarn**: prints of British hills drawn by code from open elevation data, sold as a £7 digital download or a made-to-order print (A4 £18, A3 £26, A2 £36) through a UK print-on-demand partner. The store, order system, admin dashboard, automation and a month of marketing drafts are built and tested. Since 2027-01-02 there are also two tick-list posters (Munros, Wainwrights), a pack of 16 products ready to upload to a hosted storefront (`launch/`), and a test of the trading bot's breakout rule on 50 years of currency data (`trading/`). **Nothing is public, no account has been created, no money has been spent and nothing has been sold.** Revenue and profit are £0.

## Done and verified

| Area | State | How it was checked |
|---|---|---|
| Market research | 25 opportunities scored against 47 cited sources; classic dropshipping ranked last | `npm run db report`; test asserts every evidence id resolves |
| Brand and artwork | 36 hills × 2 views × 5 colourways, personal summit line | Rendered and inspected; elevation cross-check per hill |
| Storefront | 60 pages: search and filters, 36 product pages, 4 area pages, basket, checkout, order page, downloads, help, policies, 6 guides | Browser test: 22 checks pass, 0 console errors, no sideways scroll at 360 px |
| Orders and payments | Test checkout end to end. Stripe code written, signature check unit-tested | API tests. **Never run against real Stripe** |
| Admin dashboard | Funnel, channels, orders, support inbox with drafts, pricing, viability, research, tasks | Browser test |
| Automation | Trend scan, competitor monitor, supply check, pricing, performance analysis, support digest, content generator, asset maker, fulfilment prep, weekly runner | 25 tests pass, including a seeded-store run |
| Marketing drafts | 30-day calendar, 20 video scripts, 30 pins with copy, 2 generated videos, community and search plan | Generated and reviewed; unpublished |
| Tick-list posters | The Munros (282) and the Wainwrights (214): poster renderer, product pages, same basket, checkout and download path. Munros not sold at A4 (names would be 1.9 mm) | Counts, height ranges and positions checked in tests; both posters rendered and inspected; a tick-list purchase is in the browser test. Data licence and trade marks need the owner's check (t14) |
| Listing pack | `launch/`: 12 hills, 2 three-peaks bundles, 2 tick lists. Each has the customer zip of vector PDFs, three listing images and the text to paste; `launch/START_HERE.md` has the steps | Zips opened, PDFs checked (one A3 page, fonts embedded), listing images inspected. Not uploaded anywhere |
| Trading edge study | `trading/REPORT.md`: 20-day breakout on seven major pairs lost money after costs from 2013 to 2026 (Sharpe -0.53; -0.28 before costs); walk-forward -0.34 | Real FRED data; one-day execution lag; results by era match the known history of currency trend following. Daily bars only: the bot's intraday stops and targets are not reproduced |
| Slow trend rule for the bot | `trading/TREND_REPORT.md`: average of 50, 100 and 200-day breakouts across 11 currency pairs, 2 crude oils and 2 share indices: Sharpe 0.20 after costs for 2013 to 2026 (95% range -0.41 to 0.78). `trading/strategy/slow_trend.py` is the rule as a standalone module; `trading/HANDOFF.md` says how to fit it to the bot | Rule fixed before results were seen and run once. 20 module tests pass, including agreement with the research code on real data. Not yet in the bot: its code is in another session, waiting for the owner to approve pushing it to `pwrld999/quantedge` |
| Trading bot changes | Repository `quantedge`, branch `claude/slow-trend-strategy`: slow trend strategy on daily bars, an exit when the signal turns, and a fix for entries on signals that were hours old. Off by default, demo only, refused on a live account. `trading/BOT_RULE_REPORT.md` tests the rule as the bot trades it | 20 new tests; bot's backend suite: 2,171 passed, 103 skipped (missing data files and network); detector matched the research code on 73,756 real daily bars. Never run against a real broker; the MT5 side is unchanged and still uncompiled |
| Share images | 37 images in `site/assets/og/` | Generated; referenced by pages |

## Not done, and why

| Item | Reason |
|---|---|
| Live trend readings | Google Trends UK now works (10 trending terms on 2026-12-25, none about hills). Wikipedia page views are rate-limited for this network (HTTP 429). Behind this proxy, run automation with `NODE_USE_ENV_PROXY=1`. |
| Live competitor prices | Competitor sites are not on the network allowlist. Prices on file come from search results on 2026-12-25. |
| Hill heights fully verified | 34 of 36 confirmed by web search against independent sources (`db/verification.json`). Left: Roseberry Topping (not found) and Stac Pollaidh (612 m or 613 m depending on source). Summit positions are checked against elevation data only. |
| Anything on the owner's computer | No computer or folder is shared with this cloud session, so nothing can be run there. |
| Supplier costs | Estimates only. No supplier account exists. |
| Tick-list data from the primary source | hills-database.co.uk and hill-bagging.co.uk refuse automated downloads, so the lists were read from English Wikipedia (CC BY-SA 4.0), which reproduces the database. A hand download of the database file (CC BY) and `npm run lists` would remove the share-alike question. The Wainwright table on Wikipedia is dated October 2018. |
| A trading strategy that makes money | None found. The bot's shipped rule loses after costs; the slow trend rule as the bot trades it tests at about zero (Sharpe -0.05, 95% range -0.59 to 0.49). The bot stays on a demo account. |
| Real photos or footage of a print | No print exists. Not simulated on purpose. |

## Waiting on the owner (nothing proceeds without these)

**Shortest route to a first sale:** follow [launch/START_HERE.md](launch/START_HERE.md). It needs one storefront account and the name check, not the whole list below.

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
3. Rebuild the tick lists from the hill database's own CSV once it has been downloaded by hand (t14); add Corbetts and the Welsh 3000s the same way.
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
| 2027-01-02 | Tick-list posters for the Munros and Wainwrights added as products. Listing pack of 16 products for hosted storefronts. Trading edge study on FRED currency data. Pushed to `claude/sharp-darwin-jycejn`. |
| 2027-01-02 | Private repos `quantedge`, `landlordos` and `adforge` created at the owner's request; their sessions were told. Multi-market trend test, strategy module with tests, and hand-off note added under `trading/`. |
| 2027-01-02 | Trading bot: slow trend strategy, signal exit and a stale-entry fix pushed to `quantedge` branch `claude/slow-trend-strategy` (commit 22fff4a). `trading/bot_rule_check.py` tests the rule as the bot trades it: about zero, no edge. |
