# Viability: can this reach £5,000 a month net profit on a £0 budget?

Written 2026-12-25. Revisit whenever a number below is replaced by a measured one.

## Where things stand

| | |
|---|---|
| Revenue to date | £0 |
| Profit to date | £0 |
| Money spent | £0 |
| Customers | 0 |
| Store status | Built and tested locally. Not deployed, not public, test checkout only. |

Nothing has been sold. Every figure after this point is a model, not a result.

## What one order is worth

Using the prices in `catalog/config.json` and **unverified** supplier cost estimates (task t03):

| Format | Price | Est. print + postage cost | Card fee | Contribution |
|---|---|---|---|---|
| Digital download | £7.00 | £0 | £0.31 | £6.69 |
| A4 print (+£3.95 delivery) | £18.00 | £10.50 | £0.53 | £10.92 |
| A3 print (+£3.95 delivery) | £26.00 | £13.50 | £0.65 | £15.80 |
| A2 print (+£3.95 delivery) | £36.00 | £17.50 | £0.80 | £21.65 |

Assuming 70% of orders are an A3 print and 30% a download, an average order contributes about **£13.07**.

## What £5,000 a month requires

£5,000 ÷ £13.07 ≈ **383 orders a month** (about 13 a day). Visitors needed depend on the conversion rate, which is unknown for this shop:

| If conversion is | Visitors needed a month | A day |
|---|---|---|
| 0.5% | 76,500 | 2,550 |
| 1.0% | 38,300 | 1,280 |
| 1.5% | 25,500 | 850 |
| 3.0% | 12,800 | 425 |

Published benchmarks put small UK shops at roughly 1–2% overall and visitors from organic social nearer 0.7% (sources s25, s26, s43 in `db/sources.json`: agency and vendor blogs, so treat as rough). A new brand with no reviews should expect the low end, and this plan relies on organic social.

## Honest assessment

- **£5,000 a month is not a near-term outcome.** Reaching roughly 25,000–75,000 targeted visitors a month from organic content alone normally takes many months of consistent posting, and most shops never get there. There is no evidence yet that this one will.
- **A realistic first milestone** is 200 visitors and the first real order. A plausible first-year range, if content is posted consistently and the product resonates, is tens of orders a month, not hundreds. That is an opinion, not a forecast; no data from this shop exists to support any number.
- **The product is seasonal.** Gift prints sell mostly October to December and before Mother's Day and Father's Day. Monthly profit will be lumpy.
- **Scaling beyond hand-posted content** normally uses paid advertising, marketplaces that charge listing fees, or wholesale. All are outside the £0 rule today.

## Costs the £0 rule cannot remove

These are not hidden and none has been incurred. Each needs the owner's decision.

| Cost | Amount | Avoidable? |
|---|---|---|
| ICO data protection fee | £52 a year (if the self-assessment says it applies; it may be reduced or not apply) | Depends on the self-assessment (task t08) |
| Sample prints, one per size | About £30–£45 including postage (estimate) | Technically yes, but selling an unseen print is the biggest quality risk |
| Working capital | Supplier is paid when the order is placed; Stripe pays out days later. Decision d07 holds orders until payout, at the price of slower dispatch. | Yes, with slower delivery |
| Refunds and reprints | Lost or damaged prints are reprinted at the shop's cost unless the supplier accepts fault | No |
| Custom domain | About £5–£10 a year. The free `pages.dev` address works but looks less trustworthy. | Yes |
| Owner's time | About 5–6 hours a week for filming and posting, plus support | No |
| Tax | Income is taxable; the £1,000 trading allowance may cover early sales. Not advice. | No |

Card fees and print costs are only paid out of a sale that has already happened, so they never require spending first, with the working-capital exception above.

## Is classic dropshipping viable at £0?

No, and it was the lowest-scoring of the 25 options examined (30.3/100). Reselling overseas goods needs samples, carries UK product-safety liability for the importer, has long delivery times and high return rates, and competes with marketplaces on price. Print-on-demand plus digital downloads keeps the same "no stock" model without those problems, which is why it was chosen. Affiliate content (score 70.3) stays parked as a second line: it needs traffic first, and programme approval.

## What would change this assessment

1. Real supplier quotes (may move contribution per order by several pounds either way).
2. The first 200–500 visitors: real view-to-basket and basket-to-order rates.
3. Which channel sends buyers. `npm run weekly` reports this and says when a difference is statistically reliable.
4. If after 90 days of consistent posting there are fewer than 1,000 visitors a month, experiment e06 in `db/experiments.json` says to stop and reassess rather than keep going.
