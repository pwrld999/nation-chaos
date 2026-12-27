# Owner checklist

Everything left needs something only the owner has: an identity, an email inbox, a bank account, or a decision to spend. Each step below says how long it takes, what it costs, and exactly what to hand back so the work can continue. Do them in this order; stop whenever you like.

## 1. Look at the store (5 minutes, free)

On a computer with Node 22 or later:

```sh
git clone https://github.com/pwrld999/nation-chaos && cd nation-chaos
git checkout claude/gallant-mccarthy-miuwvb
npm run build && npm run dev
```

Open http://localhost:8788. The admin dashboard is at `/admin/`; the token is printed in the terminal. If you'd rather not run anything, the screenshots in `docs/screens/` show the main pages.

**Hand back:** "go ahead" or what you'd change.

## 2. Check the name (10 minutes, free)

A web search found no shop or trade mark called "Trig & Tarn". The nearest thing is a different name in the same niche, TRIG BAGGING (hillwalking souvenirs). A web search is not a register search, so:

1. Search `trig` and then `tarn` at the UK IPO trade mark search (search "search for a trade mark" on GOV.UK). Look at classes 16 (prints) and 35 (retail).
2. Search "Trig and Tarn" on Companies House.

**Hand back:** "name is clear" or the conflicting entry. Renaming is a config change plus regenerated images, about an hour of work.

## 3. Put a preview online (15 minutes, free)

1. Create a Cloudflare account at dash.cloudflare.com (email and password; no card).
2. In a terminal in the project folder:

```sh
npx wrangler login                                   # opens your browser; approve
npx wrangler d1 create trigandtarn                   # copy the database_id it prints
```

3. Paste that id into `wrangler.toml` in place of `REPLACE_WITH_ID_FROM_wrangler_d1_create`, then:

```sh
npx wrangler d1 migrations apply trigandtarn --remote
npx wrangler pages project create trigandtarn --production-branch main
npx wrangler pages secret put ADMIN_TOKEN            # type a long random phrase; keep it
npm run build && npx wrangler pages deploy dist
```

The site is then at a `pages.dev` address, still in test mode and hidden from search engines.

**Hand back:** the `pages.dev` address. If it is not `trigandtarn.pages.dev`, the address in `catalog/config.json` needs changing so links and share images point at the right place.

If you share this project folder with the cloud session from the Claude desktop app (Settings, Claude Code, Remote Control), steps 2 and 3 can be run for you; you would only approve the Cloudflare login in your browser.

## 4. Get real print costs (20 minutes, free)

Open an account with one UK print-on-demand supplier that has an order API and no monthly fee (Prodigi is the first candidate; alternatives are in `db/supplier.json`). Look up, for A4, A3 and A2 fine art or enhanced matte prints: the unit price, UK postage, and the stated production time.

**Hand back:** those nine numbers. They replace the estimates in `catalog/config.json`; the price recommendations and the viability model update themselves. If the supplier gives you a sandbox API key, add it as `PRODIGI_API_KEY` and `automation/inventory.mjs` will check costs weekly.

## 5. Legal basics (30 minutes; may cost £52 a year)

1. Decide the trading identity: your own name as a sole trader, or a company. UK law requires a name and geographic address on the site.
2. Put it in `catalog/config.json` under `legal.tradingLine`, for example `"Trig & Tarn is a trading name of Jane Smith, 1 High Street, Keswick CA12 5AA"`.
3. Take the ICO's data protection fee self-assessment (search "ICO data protection fee self-assessment"). The store holds customer names, emails and addresses to fulfil orders. Whether a fee is due depends on your answers; if it is, the lowest tier was £52 a year at the last check. The ICO's site could not be read from the build environment, so confirm the figure there.
4. Tell HMRC if your trading income will pass £1,000 in a tax year.

**Hand back:** the trading line. None of this is legal or tax advice.

## 6. Decide on sample prints (costs about £30–£45)

This is the one step that needs money, so it is outside the £0 rule and is your call. Nobody has seen these on paper. Ordering one A4, A3 and A2 before selling is the difference between knowing and hoping.

**Hand back:** "ordered" or "skip". If skipped, the site keeps saying nothing about paper quality that hasn't been checked.

## 7. Take payments (20 minutes, free to open)

1. Open a Stripe account. It needs your identity and bank details; nobody else can or should enter those.
2. In test mode first: copy the secret key and create a webhook endpoint for `https://<your-site>/api/stripe/webhook` listening for `checkout.session.completed`.
3. `npx wrangler pages secret put STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`.

**Hand back:** "test keys are in". The Stripe path has unit tests but has never talked to Stripe, so it gets a full test-mode run before anything goes live.

## 8. Marketing (ongoing, about 5–6 hours a week)

1. Read `marketing/calendar.md`, `marketing/scripts/short-video-scripts.md` and `marketing/pins/pins.csv`. Strike anything you wouldn't say.
2. Create accounts on Pinterest, TikTok, Instagram and YouTube under the brand name.
3. Post from the calendar. The pins and two videos are ready in `marketing/`; more videos come from `node automation/make-assets.mjs --video <hill>`.

**Hand back:** nothing. `npm run weekly` reports what is working.

## Going live

Only after steps 2 to 7: set `"mode": "live"` in `catalog/config.json` and deploy. The build refuses if costs are still marked unverified or the trading line is missing.
